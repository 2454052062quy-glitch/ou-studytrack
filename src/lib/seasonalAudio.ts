import type { SeasonalThemeId } from './seasonalTheme';

const MUTED_STORAGE_KEY = 'ou-track-seasonal-sound-muted-v1';

export function loadSeasonalSoundMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveSeasonalSoundMuted(muted: boolean): boolean {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MUTED_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
  }
  return muted;
}

type AudioContextCtor = typeof AudioContext;

function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = (window.AudioContext ||
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext) as
    | AudioContextCtor
    | undefined;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

interface SynthBus {
  ctx: AudioContext;
  dry: GainNode;
  wet: GainNode;
}

// Persistent shared audio bus unlocked inside user tap gesture so EVERY subsequent
// canvas firework launch & explosion plays in 100% real-time sync on iOS/Android/macOS!
let sharedBus: SynthBus | null = null;
let sharedCloseTimer: number | null = null;

function createSynthBus(ctx: AudioContext): SynthBus {
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-12, ctx.currentTime);
  compressor.knee.setValueAtTime(16, ctx.currentTime);
  compressor.ratio.setValueAtTime(6, ctx.currentTime);
  compressor.attack.setValueAtTime(0.004, ctx.currentTime);
  compressor.release.setValueAtTime(0.22, ctx.currentTime);
  compressor.connect(ctx.destination);

  const dry = ctx.createGain();
  dry.gain.setValueAtTime(0.92, ctx.currentTime);
  dry.connect(compressor);

  const wet = ctx.createGain();
  wet.gain.setValueAtTime(0.38, ctx.currentTime);

  try {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.floor(sampleRate * 1.4);
    const impulse = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const decay = Math.pow(1 - i / length, 2.6);
        data[i] = (Math.random() * 2 - 1) * decay * 0.55;
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse;
    wet.connect(convolver);
    convolver.connect(compressor);
  } catch {
    wet.connect(compressor);
  }

  return { ctx, dry, wet };
}

function scheduleBusAutoClose(): void {
  if (typeof window === 'undefined') return;
  if (sharedCloseTimer) window.clearTimeout(sharedCloseTimer);
  sharedCloseTimer = window.setTimeout(() => {
    sharedCloseTimer = null;
    if (sharedBus) {
      const toClose = sharedBus.ctx;
      sharedBus = null;
      void toClose.close().catch(() => {});
    }
  }, 6500);
}

/**
 * Unlocks (or reuses) the shared Web Audio stereo bus synchronously inside a user tap/click.
 */
export function unlockSeasonalAudio(): SynthBus | null {
  if (loadSeasonalSoundMuted()) return null;
  try {
    if (!sharedBus || sharedBus.ctx.state === 'closed') {
      const ctx = createAudioContext();
      if (!ctx) return null;
      sharedBus = createSynthBus(ctx);
    }
    if (sharedBus.ctx.state === 'suspended') {
      void sharedBus.ctx.resume();
    }
    scheduleBusAutoClose();
    return sharedBus;
  } catch {
    return null;
  }
}

export function closeSeasonalAudio(): void {
  if (sharedCloseTimer) {
    window.clearTimeout(sharedCloseTimer);
    sharedCloseTimer = null;
  }
  if (sharedBus) {
    const toClose = sharedBus.ctx;
    sharedBus = null;
    void toClose.close().catch(() => {});
  }
}

function connectWithPan(bus: SynthBus, node: AudioNode, pan: number, sendWet = 0.7): void {
  const ctx = bus.ctx;
  let out: AudioNode = node;
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, pan)), ctx.currentTime);
    node.connect(panner);
    out = panner;
  }
  out.connect(bus.dry);
  if (sendWet > 0) {
    const send = ctx.createGain();
    send.gain.setValueAtTime(sendWet, ctx.currentTime);
    out.connect(send);
    send.connect(bus.wet);
  }
}

function createNoiseBuffer(ctx: AudioContext, duration: number, decayPow = 1.8): AudioBuffer {
  const sr = ctx.sampleRate || 44100;
  const frames = Math.max(1, Math.floor(sr * duration));
  const buf = ctx.createBuffer(1, frames, sr);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    const env = Math.pow(1 - i / frames, decayPow);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  return buf;
}

function scheduleFilteredNoise(
  bus: SynthBus,
  startAt: number,
  duration: number,
  volume: number,
  freq: number,
  filterType: BiquadFilterType,
  pan = 0,
  decayPow = 2.0,
  q = 1.0,
  sendWet = 0.65,
): void {
  const { ctx } = bus;
  const src = ctx.createBufferSource();
  src.buffer = createNoiseBuffer(ctx, duration, decayPow);

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, startAt);
  filter.Q.setValueAtTime(q, startAt);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.max(0.0002, volume), startAt);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  src.connect(filter);
  filter.connect(gain);
  connectWithPan(bus, gain, pan, sendWet);
  src.start(startAt);
  src.stop(startAt + duration + 0.03);
}

function scheduleShimmerBell(
  bus: SynthBus,
  freq: number,
  startAt: number,
  duration: number,
  volume: number,
  pan = 0,
): void {
  const { ctx } = bus;
  for (const d of [-4, 4]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startAt);
    osc.detune.setValueAtTime(d, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(volume * 0.55, startAt + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    osc.connect(gain);
    connectWithPan(bus, gain, pan, 0.85);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.03);
  }

  const over = ctx.createOscillator();
  const overGain = ctx.createGain();
  over.type = 'sine';
  over.frequency.setValueAtTime(freq * 2, startAt);
  overGain.gain.setValueAtTime(0.0001, startAt);
  overGain.gain.exponentialRampToValueAtTime(volume * 0.22, startAt + 0.008);
  overGain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration * 0.55);
  over.connect(overGain);
  connectWithPan(bus, overGain, -pan * 0.5, 0.95);
  over.start(startAt);
  over.stop(startAt + duration * 0.6);
}

/**
 * Plays a deep, thunderous opening shockwave boom (rumble + resonant sky thunder + crackles)
 * right at the moment the user taps to open!
 */
function scheduleThunderBoom(
  bus: SynthBus,
  startAt: number,
  pan = 0,
  intensity = 1,
  crackleCount = 12,
): void {
  const { ctx } = bus;

  // Deep chest-thumping sub-bass drop
  const subOsc = ctx.createOscillator();
  const subGain = ctx.createGain();
  subOsc.type = 'sine';
  subOsc.frequency.setValueAtTime(125 * (0.94 + Math.random() * 0.12), startAt);
  subOsc.frequency.exponentialRampToValueAtTime(26, startAt + 0.42);
  subGain.gain.setValueAtTime(0.44 * intensity, startAt);
  subGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.48);
  subOsc.connect(subGain);
  connectWithPan(bus, subGain, pan, 0.9);
  subOsc.start(startAt);
  subOsc.stop(startAt + 0.5);

  // Rolling low-end thunder roar + crisp initial crack
  scheduleFilteredNoise(bus, startAt, 0.68, 0.38 * intensity, 290, 'lowpass', pan, 2.1, 0.85, 1.0);
  scheduleFilteredNoise(bus, startAt, 0.13, 0.3 * intensity, 1400, 'bandpass', pan, 2.8, 0.75, 0.75);

  // Sparkling high-frequency crackle shower spreading stereo left/right
  for (let i = 0; i < crackleCount; i++) {
    const delay = 0.09 + i * 0.048 + (i % 3) * 0.015;
    const sparkPan = Math.max(
      -0.9,
      Math.min(0.9, pan + (i % 2 === 0 ? 1 : -1) * (0.14 + (i % 4) * 0.12)),
    );
    const sparkFreq = 2500 + (i % 5) * 680;
    scheduleFilteredNoise(
      bus,
      startAt + delay,
      0.045,
      Math.max(0.03, (0.13 - i * 0.006) * intensity),
      sparkFreq,
      'highpass',
      sparkPan,
      3.1,
      1.1,
      0.75,
    );
  }
}

/**
 * Plays a real-time rocket launch whistle + mortar thump synced to the exact canvas rocket launch!
 */
export function playRocketLaunchSfx(pan = 0): void {
  if (loadSeasonalSoundMuted()) return;
  const bus = sharedBus;
  if (!bus || bus.ctx.state !== 'running') return;
  scheduleBusAutoClose();

  try {
    const { ctx } = bus;
    const t0 = ctx.currentTime + 0.005;

    // Soft mortar thump
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(145, t0);
    thump.frequency.exponentialRampToValueAtTime(46, t0 + 0.09);
    thumpGain.gain.setValueAtTime(0.14, t0);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
    thump.connect(thumpGain);
    connectWithPan(bus, thumpGain, pan * 0.6, 0.35);
    thump.start(t0);
    thump.stop(t0 + 0.12);

    // Rising rocket whistle + air streak
    const whistle = ctx.createOscillator();
    const whistleGain = ctx.createGain();
    whistle.type = 'sine';
    const baseHz = 390 + Math.abs(pan) * 160;
    whistle.frequency.setValueAtTime(baseHz, t0 + 0.01);
    whistle.frequency.exponentialRampToValueAtTime(baseHz * 3.1, t0 + 0.34);
    whistleGain.gain.setValueAtTime(0.0001, t0 + 0.01);
    whistleGain.gain.exponentialRampToValueAtTime(0.036, t0 + 0.09);
    whistleGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);
    whistle.connect(whistleGain);
    connectWithPan(bus, whistleGain, pan * 0.85, 0.55);
    whistle.start(t0 + 0.01);
    whistle.stop(t0 + 0.38);

    scheduleFilteredNoise(bus, t0 + 0.01, 0.28, 0.048, 1750, 'bandpass', pan * 0.85, 1.2, 2.2, 0.4);
  } catch {
    // Ignore transient audio scheduling error
  }
}

/**
 * Plays a real-time firework explosion boom + stereo crackles synced to the EXACT frame a canvas shell bursts!
 */
export function playShellExplosionSfx(
  pan = 0,
  intensity = 0.85,
  themeId: SeasonalThemeId = 'new_year',
): void {
  if (loadSeasonalSoundMuted()) return;
  const bus = sharedBus;
  if (!bus || bus.ctx.state !== 'running') return;
  scheduleBusAutoClose();

  try {
    const t0 = bus.ctx.currentTime + 0.005;
    if (themeId === 'christmas') {
      // Soft magical starburst pop + crystalline snowbell shimmer for Noel bursts
      scheduleThunderBoom(bus, t0, pan, intensity * 0.65, 6);
      const bellPool = [1046.5, 1174.66, 1318.5, 1567.98];
      const f = bellPool[Math.floor(Math.random() * bellPool.length)];
      scheduleShimmerBell(bus, f, t0 + 0.03, 0.42, 0.075 * intensity, pan);
    } else {
      scheduleThunderBoom(bus, t0, pan, intensity, Math.round(7 + intensity * 6));
    }
  } catch {
    // Ignore transient audio scheduling error
  }
}

/**
 * Fires the dramatic opening rumble + holiday musical flourish synchronously on tap!
 * All subsequent visual shell explosions in SeasonalFireworksCanvas then trigger
 * `playRocketLaunchSfx` & `playShellExplosionSfx` in 1:1 frame sync!
 */
export function playSeasonalOpening(id: SeasonalThemeId): void {
  if (loadSeasonalSoundMuted()) return;
  const bus = unlockSeasonalAudio();
  if (!bus) return;

  try {
    const t0 = bus.ctx.currentTime + 0.01;

    if (id === 'tet') {
      // Big thunderous opening boom + rapid Vietnamese firecracker string ("tràng pháo Tết") + spring pentatonic bells
      scheduleThunderBoom(bus, t0, -0.25, 1.15, 14);
      scheduleThunderBoom(bus, t0 + 0.14, 0.25, 0.95, 10);
      for (let i = 0; i < 10; i++) {
        const popAt = t0 + 0.06 + i * 0.062;
        const popPan = (i % 2 === 0 ? -0.5 : 0.5) * (0.65 + (i % 3) * 0.15);
        scheduleFilteredNoise(bus, popAt, 0.048, 0.19, 1700 + (i % 4) * 420, 'bandpass', popPan, 3.2, 1.3, 0.55);
      }
      const springNotes: [number, number, number, number][] = [
        [523.25, 0.24, 0.34, -0.25],
        [587.33, 0.36, 0.34, -0.1],
        [659.25, 0.48, 0.38, 0.05],
        [783.99, 0.6, 0.42, 0.2],
        [880.0, 0.74, 0.46, 0.3],
        [1046.5, 0.9, 0.95, 0.0],
        [783.99, 0.9, 0.85, 0.35],
      ];
      for (const [freq, off, dur, pan] of springNotes) {
        scheduleShimmerBell(bus, freq, t0 + off, dur, 0.105, pan);
      }
    } else if (id === 'new_year') {
      // Massive twin thunderous New Year opening boom + shimmering celebration chord
      scheduleThunderBoom(bus, t0, -0.35, 1.2, 14);
      scheduleThunderBoom(bus, t0 + 0.12, 0.35, 1.1, 14);
      const fanfare: [number, number, number, number][] = [
        [523.25, 0.22, 0.55, -0.35],
        [659.25, 0.34, 0.58, -0.15],
        [783.99, 0.46, 0.62, 0.15],
        [987.77, 0.58, 0.68, 0.35],
        [1046.5, 0.72, 1.05, 0.0],
      ];
      for (const [freq, off, dur, pan] of fanfare) {
        scheduleShimmerBell(bus, freq, t0 + off, dur, 0.09, pan);
      }
    } else if (id === 'christmas') {
      // Soft magical burst + celesta Jingle Bells + sleigh bells
      scheduleThunderBoom(bus, t0, 0, 0.75, 8);
      const jingle: [number, number, number, number][] = [
        [659.25, 0.05, 0.24, -0.25],
        [659.25, 0.23, 0.24, 0.25],
        [659.25, 0.41, 0.42, 0.0],
        [659.25, 0.77, 0.24, -0.2],
        [783.99, 0.97, 0.28, 0.2],
        [523.25, 1.17, 0.34, -0.15],
        [587.33, 1.39, 0.28, 0.15],
        [659.25, 1.59, 0.95, 0.0],
      ];
      for (const [freq, off, dur, pan] of jingle) {
        scheduleShimmerBell(bus, freq, t0 + off, dur, 0.105, pan);
      }
      for (const beat of [0.05, 0.41, 0.77, 1.17, 1.59]) {
        scheduleFilteredNoise(bus, t0 + beat, 0.14, 0.065, 5800, 'highpass', beat % 0.8 < 0.4 ? -0.35 : 0.35, 2.2, 1.5, 0.8);
      }
    } else if (id === 'mid_autumn') {
      // Opening boom + Múa Lân drum cadence + lantern chimes
      scheduleThunderBoom(bus, t0, 0, 0.95, 10);
      const drumHits: [number, number, number][] = [
        [0.08, 155, 0.24],
        [0.24, 150, 0.22],
        [0.4, 165, 0.28],
        [0.72, 145, 0.32],
      ];
      for (const [off, startHz, vol] of drumHits) {
        const osc = bus.ctx.createOscillator();
        const gain = bus.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(startHz, t0 + off);
        osc.frequency.exponentialRampToValueAtTime(52, t0 + off + 0.16);
        gain.gain.setValueAtTime(vol, t0 + off);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.22);
        osc.connect(gain);
        connectWithPan(bus, gain, 0, 0.65);
        osc.start(t0 + off);
        osc.stop(t0 + off + 0.24);
      }
      scheduleFilteredNoise(bus, t0 + 0.56, 0.22, 0.12, 4200, 'highpass', 0.3, 2.1, 1.0, 0.8);
      const lanternNotes: [number, number, number, number][] = [
        [587.33, 0.48, 0.42, -0.3],
        [659.25, 0.62, 0.44, -0.1],
        [880.0, 0.76, 0.55, 0.15],
        [1174.66, 0.94, 0.95, 0.0],
      ];
      for (const [freq, off, dur, pan] of lanternNotes) {
        scheduleShimmerBell(bus, freq, t0 + off, dur, 0.1, pan);
      }
    } else {
      // 30/4 - 1/5 & 2/9: Grand opening twin thunder booms + bright fanfare
      scheduleThunderBoom(bus, t0, -0.35, 1.15, 12);
      scheduleThunderBoom(bus, t0 + 0.14, 0.35, 1.05, 12);
      const chord: [number, number, number, number][] = [
        [523.25, 0.26, 0.45, -0.3],
        [659.25, 0.4, 0.48, -0.1],
        [783.99, 0.54, 0.54, 0.15],
        [1046.5, 0.7, 0.95, 0.0],
      ];
      for (const [freq, off, dur, pan] of chord) {
        scheduleShimmerBell(bus, freq, t0 + off, dur, 0.1, pan);
      }
    }
  } catch {
    // Ignore audio errors
  }
}

/** Backwards-compatible alias */
export function playSeasonalSound(id: SeasonalThemeId): void {
  playSeasonalOpening(id);
}
