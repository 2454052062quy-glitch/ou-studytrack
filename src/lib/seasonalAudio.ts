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

function getAudioContext(): AudioContext | null {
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

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startAt: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'triangle',
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.02);
}

function scheduleNoiseBurst(
  ctx: AudioContext,
  startAt: number,
  duration: number,
  volume: number,
  filterFreq: number,
  filterType: BiquadFilterType = 'bandpass',
): void {
  const sampleRate = ctx.sampleRate || 44100;
  const frames = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, frames, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    // Exponential envelope right in the buffer for crisp pop/crackle
    const decay = Math.pow(1 - i / frames, 1.8);
    data[i] = (Math.random() * 2 - 1) * decay;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(filterFreq, startAt);
  filter.Q.setValueAtTime(1.2, startAt);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.max(0.0002, volume), startAt);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(startAt);
  src.stop(startAt + duration + 0.02);
}

function scheduleFireworkRocket(ctx: AudioContext, startAt: number): void {
  // Subtle ascending whistle -> warm boom -> high crackle sparkles
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(340, startAt);
  osc.frequency.exponentialRampToValueAtTime(1180, startAt + 0.24);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(0.055, startAt + 0.06);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.26);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + 0.28);

  // Soft low boom
  const boomAt = startAt + 0.25;
  scheduleNoiseBurst(ctx, boomAt, 0.28, 0.22, 180, 'lowpass');
  // Sparkling crackle cascade
  scheduleNoiseBurst(ctx, boomAt + 0.05, 0.12, 0.11, 2400, 'highpass');
  scheduleNoiseBurst(ctx, boomAt + 0.14, 0.11, 0.09, 3200, 'highpass');
  scheduleNoiseBurst(ctx, boomAt + 0.24, 0.1, 0.08, 2800, 'highpass');
}

/**
 * Plays a lightweight, 100% offline Web Audio API festive sound effect
 * synchronously inside a user tap/click gesture (works cleanly on iOS/Android/macOS).
 */
export function playSeasonalSound(id: SeasonalThemeId): void {
  if (loadSeasonalSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const t0 = ctx.currentTime + 0.02;

    if (id === 'tet') {
      // Crisp celebratory firecracker pops + bright Vietnamese pentatonic spring chimes (C5 D5 E5 G5 A5 C6)
      const popOffsets = [0, 0.075, 0.15, 0.23, 0.31];
      for (const off of popOffsets) {
        scheduleNoiseBurst(ctx, t0 + off, 0.065, 0.16, 1500 + off * 2000, 'bandpass');
      }
      const notes = [
        [523.25, 0.18, 0.22], // C5
        [587.33, 0.3, 0.22],  // D5
        [659.25, 0.42, 0.24], // E5
        [783.99, 0.54, 0.26], // G5
        [880.0, 0.68, 0.28],  // A5
        [1046.5, 0.84, 0.55], // C6
      ];
      for (const [freq, off, dur] of notes) {
        scheduleTone(ctx, freq, t0 + off, dur, 0.11, 'triangle');
        scheduleTone(ctx, freq * 2, t0 + off, dur * 0.65, 0.03, 'sine');
      }
    } else if (id === 'new_year') {
      // Two festive fireworks + bright champagne celebration chord
      scheduleFireworkRocket(ctx, t0);
      scheduleFireworkRocket(ctx, t0 + 0.38);
      const chord = [
        [523.25, 0.56, 0.45], // C5
        [659.25, 0.64, 0.48], // E5
        [783.99, 0.72, 0.52], // G5
        [1046.5, 0.82, 0.65], // C6
      ];
      for (const [freq, off, dur] of chord) {
        scheduleTone(ctx, freq, t0 + off, dur, 0.095, 'triangle');
      }
    } else if (id === 'christmas') {
      // Gentle crystalline Jingle Bells phrase (E5 E5 E5 — E5 G5 C5 D5 E5)
      const jingle = [
        [659.25, 0.0, 0.16],
        [659.25, 0.17, 0.16],
        [659.25, 0.34, 0.3],
        [659.25, 0.68, 0.18],
        [783.99, 0.86, 0.18],
        [523.25, 1.04, 0.22],
        [587.33, 1.24, 0.18],
        [659.25, 1.42, 0.55],
      ];
      for (const [freq, off, dur] of jingle) {
        scheduleTone(ctx, freq, t0 + off, dur, 0.09, 'sine');
        scheduleTone(ctx, freq * 2, t0 + off, dur * 0.5, 0.035, 'triangle');
      }
    } else if (id === 'mid_autumn') {
      // Soft festive lion-dance drum pulse + warm pentatonic lantern chimes
      for (const off of [0, 0.16, 0.32]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(145, t0 + off);
        osc.frequency.exponentialRampToValueAtTime(58, t0 + off + 0.12);
        gain.gain.setValueAtTime(0.18, t0 + off);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0 + off);
        osc.stop(t0 + off + 0.17);
      }
      const lanternChime = [
        [587.33, 0.36, 0.25], // D5
        [659.25, 0.5, 0.25],  // E5
        [880.0, 0.64, 0.35],  // A5
        [1174.66, 0.82, 0.55], // D6
      ];
      for (const [freq, off, dur] of lanternChime) {
        scheduleTone(ctx, freq, t0 + off, dur, 0.095, 'triangle');
      }
    } else {
      // 30/4 - 1/5 & 2/9: Firework pop + bright celebratory fanfare
      scheduleFireworkRocket(ctx, t0);
      const fanfare = [
        [523.25, 0.32, 0.18],
        [659.25, 0.46, 0.18],
        [783.99, 0.6, 0.2],
        [1046.5, 0.76, 0.55],
      ];
      for (const [freq, off, dur] of fanfare) {
        scheduleTone(ctx, freq, t0 + off, dur, 0.1, 'triangle');
      }
    }

    // Close AudioContext cleanly after playback finishes so browser never leaks audio nodes
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 2600);
  } catch {
    void ctx.close().catch(() => {});
  }
}
