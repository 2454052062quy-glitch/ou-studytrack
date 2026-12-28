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

/**
 * Builds a master compressor + stereo night-sky algorithmic reverb bus
 * so procedural fireworks and chimes sound spacious, warm, and crisp without clipping.
 */
function createSynthBus(ctx: AudioContext): SynthBus {
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-14, ctx.currentTime);
  compressor.knee.setValueAtTime(18, ctx.currentTime);
  compressor.ratio.setValueAtTime(6, ctx.currentTime);
  compressor.attack.setValueAtTime(0.005, ctx.currentTime);
  compressor.release.setValueAtTime(0.2, ctx.currentTime);
  compressor.connect(ctx.destination);

  const dry = ctx.createGain();
  dry.gain.setValueAtTime(0.88, ctx.currentTime);
  dry.connect(compressor);

  const wet = ctx.createGain();
  wet.gain.setValueAtTime(0.36, ctx.currentTime);

  try {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.floor(sampleRate * 1.45);
    const impulse = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const decay = Math.pow(1 - i / length, 2.7);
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

/**
 * Realistic multi-stage sky firework: mortar thump -> whistling rocket ->
 * deep sub-bass sky boom -> stereo sparkling crackle shower!
 */
function scheduleSkyFirework(bus: SynthBus, startAt: number, pan = 0, intensity = 1): void {
  const { ctx } = bus;

  // 1. Subtle mortar launch thump + ascending rocket whistle
  const launchOsc = ctx.createOscillator();
  const launchGain = ctx.createGain();
  launchOsc.type = 'sine';
  launchOsc.frequency.setValueAtTime(140, startAt);
  launchOsc.frequency.exponentialRampToValueAtTime(44, startAt + 0.1);
  launchGain.gain.setValueAtTime(0.14 * intensity, startAt);
  launchGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.12);
  launchOsc.connect(launchGain);
  connectWithPan(bus, launchGain, pan * 0.5, 0.35);
  launchOsc.start(startAt);
  launchOsc.stop(startAt + 0.13);

  const whistleOsc = ctx.createOscillator();
  const whistleGain = ctx.createGain();
  whistleOsc.type = 'sine';
  whistleOsc.frequency.setValueAtTime(420 + Math.abs(pan) * 140, startAt + 0.02);
  whistleOsc.frequency.exponentialRampToValueAtTime(1450, startAt + 0.34);
  whistleGain.gain.setValueAtTime(0.0001, startAt + 0.02);
  whistleGain.gain.exponentialRampToValueAtTime(0.045 * intensity, startAt + 0.1);
  whistleGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.35);
  whistleOsc.connect(whistleGain);
  connectWithPan(bus, whistleGain, pan * 0.8, 0.6);
  whistleOsc.start(startAt + 0.02);
  whistleOsc.stop(startAt + 0.37);

  // Air swoosh accompanying rocket
  scheduleFilteredNoise(bus, startAt + 0.02, 0.3, 0.06 * intensity, 1600, 'bandpass', pan * 0.8, 1.1, 2.2, 0.4);

  // 2. Deep resonant sky explosion BOOM
  const boomAt = startAt + 0.36;
  const subOsc = ctx.createOscillator();
  const subGain = ctx.createGain();
  subOsc.type = 'sine';
  subOsc.frequency.setValueAtTime(118, boomAt);
  subOsc.frequency.exponentialRampToValueAtTime(29, boomAt + 0.34);
  subGain.gain.setValueAtTime(0.36 * intensity, boomAt);
  subGain.gain.exponentialRampToValueAtTime(0.0001, boomAt + 0.38);
  subOsc.connect(subGain);
  connectWithPan(bus, subGain, pan, 0.85);
  subOsc.start(boomAt);
  subOsc.stop(boomAt + 0.4);

  // Full-bodied roar + mid snap
  scheduleFilteredNoise(bus, boomAt, 0.55, 0.32 * intensity, 340, 'lowpass', pan, 2.3, 0.9, 1.0);
  scheduleFilteredNoise(bus, boomAt, 0.14, 0.24 * intensity, 1300, 'bandpass', pan, 2.8, 0.8, 0.7);

  // 3. Stereo sparkling crackle cascade (12 randomized crisp sparks!)
  for (let i = 0; i < 12; i++) {
    const delay = 0.12 + i * 0.052 + (i % 3) * 0.018;
    const sparkPan = Math.max(-0.9, Math.min(0.9, pan + ((i % 2 === 0 ? 1 : -1) * (0.15 + (i % 4) * 0.14))));
    const sparkFreq = 2600 + (i % 5) * 650;
    scheduleFilteredNoise(
      bus,
      boomAt + delay,
      0.048,
      (0.11 - i * 0.005) * intensity,
      sparkFreq,
      'highpass',
      sparkPan,
      3.0,
      1.1,
      0.75,
    );
  }
}

/**
 * Shimmering detuned bell/celesta note with harmonic overtone & lush stereo reverb.
 */
function scheduleShimmerBell(
  bus: SynthBus,
  freq: number,
  startAt: number,
  duration: number,
  volume: number,
  pan = 0,
): void {
  const { ctx } = bus;
  const detunes = [-4, 4];
  for (const d of detunes) {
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

  // Bright bell overtone (2x & 3x shimmer)
  const over = ctx.createOscillator();
  const overGain = ctx.createGain();
  over.type = 'sine';
  over.frequency.setValueAtTime(freq * 2, startAt);
  overGain.gain.setValueAtTime(0.0001, startAt);
  overGain.gain.exponentialRampToValueAtTime(volume * 0.24, startAt + 0.008);
  overGain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration * 0.55);
  over.connect(overGain);
  connectWithPan(bus, overGain, -pan * 0.5, 0.95);
  over.start(startAt);
  over.stop(startAt + duration * 0.6);
}

/**
 * Plays rich, layered, 100% offline Web Audio API fireworks & festive music
 * synchronously inside a user tap/click gesture (works smoothly on iOS/Android/macOS).
 */
export function playSeasonalSound(id: SeasonalThemeId): void {
  if (loadSeasonalSoundMuted()) return;
  const ctx = createAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const bus = createSynthBus(ctx);
    const t0 = ctx.currentTime + 0.02;

    if (id === 'tet') {
      // 1. Rapid stereo Vietnamese firecracker string ("tràng pháo Tết") leading into a grand sky firework!
      for (let i = 0; i < 12; i++) {
        const popAt = t0 + i * 0.068 + (i % 2 === 0 ? 0 : 0.014);
        const popPan = (i % 2 === 0 ? -0.45 : 0.45) * (0.6 + (i % 3) * 0.2);
        scheduleFilteredNoise(bus, popAt, 0.05, 0.2, 1650 + (i % 4) * 420, 'bandpass', popPan, 3.2, 1.3, 0.55);
      }
      scheduleSkyFirework(bus, t0 + 0.55, 0, 1.05);
      scheduleSkyFirework(bus, t0 + 1.12, 0.42, 0.85);

      // 2. Joyful Vietnamese pentatonic spring melody (G4 A4 C5 D5 E5 G5 A5 C6)
      const springNotes: [number, number, number, number][] = [
        [392.0, 0.18, 0.32, -0.3],  // G4
        [440.0, 0.28, 0.32, -0.2],  // A4
        [523.25, 0.38, 0.36, -0.1], // C5
        [587.33, 0.49, 0.36, 0.0],  // D5
        [659.25, 0.6, 0.4, 0.1],    // E5
        [783.99, 0.72, 0.45, 0.2],  // G5
        [880.0, 0.86, 0.5, 0.3],    // A5
        [1046.5, 1.02, 0.9, 0.0],   // C6 grand finish
        [523.25, 1.02, 0.85, -0.35],
        [783.99, 1.02, 0.85, 0.35],
      ];
      for (const [freq, off, dur, pan] of springNotes) {
        scheduleShimmerBell(bus, freq, t0 + off, dur, 0.11, pan);
      }
    } else if (id === 'new_year') {
      // 3-shell cinematic midnight fireworks salvo (left -> right -> grand center finale!)
      scheduleSkyFirework(bus, t0, -0.5, 0.95);
      scheduleSkyFirework(bus, t0 + 0.42, 0.52, 0.95);
      scheduleSkyFirework(bus, t0 + 0.95, 0, 1.15);

      // Shimmering triumphant New Year chord cascade
      const fanfare: [number, number, number, number][] = [
        [523.25, 0.46, 0.55, -0.35], // C5
        [659.25, 0.56, 0.58, -0.15], // E5
        [783.99, 0.66, 0.62, 0.15],  // G5
        [987.77, 0.76, 0.68, 0.35],  // B5
        [1046.5, 0.88, 1.05, 0.0],   // C6
        [1318.5, 1.02, 1.05, 0.25],  // E6
      ];
      for (const [freq, off, dur, pan] of fanfare) {
        scheduleShimmerBell(bus, freq, t0 + off, dur, 0.095, pan);
      }
    } else if (id === 'christmas') {
      // Sparkling celesta Jingle Bells + delicate stereo sleigh-bell shakes!
      const jingle: [number, number, number, number][] = [
        [659.25, 0.04, 0.24, -0.25],
        [659.25, 0.22, 0.24, 0.25],
        [659.25, 0.4, 0.42, 0.0],
        [659.25, 0.76, 0.24, -0.2],
        [783.99, 0.96, 0.28, 0.2],
        [523.25, 1.16, 0.34, -0.15],
        [587.33, 1.38, 0.28, 0.15],
        [659.25, 1.58, 0.95, 0.0],
        [523.25, 1.58, 0.9, -0.35],
        [783.99, 1.58, 0.9, 0.35],
      ];
      for (const [freq, off, dur, pan] of jingle) {
        scheduleShimmerBell(bus, freq, t0 + off, dur, 0.11, pan);
      }
      // Subtle sleigh bells on beats
      for (const beat of [0.04, 0.4, 0.76, 1.16, 1.58]) {
        scheduleFilteredNoise(bus, t0 + beat, 0.14, 0.065, 5800, 'highpass', beat % 0.8 < 0.4 ? -0.35 : 0.35, 2.2, 1.5, 0.8);
      }
    } else if (id === 'mid_autumn') {
      // Authentic Múa Lân festive drum cadence ("tùng tùng tùng — cắc — tùng!") + glowing lantern chimes
      const drumHits: [number, number, number][] = [
        [0.0, 155, 0.24],
        [0.16, 150, 0.22],
        [0.32, 165, 0.28],
        [0.64, 145, 0.32],
      ];
      for (const [off, startHz, vol] of drumHits) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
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
      // Crisp cymbal / chũm chọe accent
      scheduleFilteredNoise(bus, t0 + 0.48, 0.22, 0.12, 4200, 'highpass', 0.3, 2.1, 1.0, 0.8);
      scheduleSkyFirework(bus, t0 + 0.72, 0, 0.8);

      const lanternNotes: [number, number, number, number][] = [
        [587.33, 0.44, 0.42, -0.3],
        [659.25, 0.58, 0.44, -0.1],
        [880.0, 0.72, 0.55, 0.15],
        [1174.66, 0.9, 0.95, 0.0],
      ];
      for (const [freq, off, dur, pan] of lanternNotes) {
        scheduleShimmerBell(bus, freq, t0 + off, dur, 0.105, pan);
      }
    } else {
      // 30/4 - 1/5 & 2/9: Grand twin sky fireworks + bright celebratory fanfare
      scheduleSkyFirework(bus, t0, -0.45, 1.0);
      scheduleSkyFirework(bus, t0 + 0.48, 0.45, 1.05);
      const chord: [number, number, number, number][] = [
        [523.25, 0.36, 0.45, -0.3],
        [659.25, 0.5, 0.48, -0.1],
        [783.99, 0.64, 0.54, 0.15],
        [1046.5, 0.8, 0.95, 0.0],
      ];
      for (const [freq, off, dur, pan] of chord) {
        scheduleShimmerBell(bus, freq, t0 + off, dur, 0.105, pan);
      }
    }

    // Release AudioContext cleanly after reverb tails finish
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 3600);
  } catch {
    void ctx.close().catch(() => {});
  }
}
