export type AmbientSoundKind = 'off' | 'rain' | 'brown' | 'breeze';
export type FocusBuddyKind = 'sprout' | 'mochi' | 'tomato' | 'none';

export interface FocusPreferences {
  defaultMinutes: number;
  breakMinutes: number;
  youtubeUrl: string;
  youtubeLoop: boolean;
  ambientSound: AmbientSoundKind;
  ambientVolume: number; // 0.05..1.0
  buddy: FocusBuddyKind;
  completedSessions: number;
}

const FOCUS_STORAGE_KEY = 'ou-track-focus-prefs-v1';

export const DEFAULT_FOCUS_PREFS: FocusPreferences = {
  defaultMinutes: 25,
  breakMinutes: 5,
  youtubeUrl: '',
  youtubeLoop: true,
  ambientSound: 'off',
  ambientVolume: 0.35,
  buddy: 'sprout',
  completedSessions: 0,
};

export function loadFocusPreferences(): FocusPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_FOCUS_PREFS };
  try {
    const raw = window.localStorage.getItem(FOCUS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FOCUS_PREFS };
    const obj = JSON.parse(raw) as Partial<FocusPreferences>;
    return {
      defaultMinutes:
        typeof obj.defaultMinutes === 'number' && obj.defaultMinutes >= 5 && obj.defaultMinutes <= 120
          ? Math.round(obj.defaultMinutes)
          : 25,
      breakMinutes:
        typeof obj.breakMinutes === 'number' && obj.breakMinutes >= 1 && obj.breakMinutes <= 30
          ? Math.round(obj.breakMinutes)
          : 5,
      youtubeUrl: typeof obj.youtubeUrl === 'string' ? obj.youtubeUrl.trim() : '',
      youtubeLoop: typeof obj.youtubeLoop === 'boolean' ? obj.youtubeLoop : true,
      ambientSound:
        obj.ambientSound === 'rain' ||
        obj.ambientSound === 'brown' ||
        obj.ambientSound === 'breeze'
          ? obj.ambientSound
          : 'off',
      ambientVolume:
        typeof obj.ambientVolume === 'number' && Number.isFinite(obj.ambientVolume)
          ? Math.max(0.05, Math.min(1, obj.ambientVolume))
          : 0.35,
      buddy:
        obj.buddy === 'mochi' || obj.buddy === 'tomato' || obj.buddy === 'none'
          ? obj.buddy
          : 'sprout',
      completedSessions:
        typeof obj.completedSessions === 'number' && obj.completedSessions >= 0
          ? Math.floor(obj.completedSessions)
          : 0,
    };
  } catch {
    return { ...DEFAULT_FOCUS_PREFS };
  }
}

export function saveFocusPreferences(patch: Partial<FocusPreferences>): FocusPreferences {
  const next = { ...loadFocusPreferences(), ...patch };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

/**
 * Extracts a clean 11-character YouTube Video ID from watch, share, live, shorts, or embed URLs.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0];
      return seg && /^[A-Za-z0-9_-]{11}$/.test(seg) ? seg : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'embed' || parts[0] === 'live' || parts[0] === 'shorts') &&
        /^[A-Za-z0-9_-]{11}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function buildYouTubeEmbedUrl(videoId: string, loop = true): string {
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  if (loop) {
    params.set('loop', '1');
    params.set('playlist', videoId);
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

/**
 * 100% Offline Web Audio API Ambient Sound Loop generator (Rain, Brown Noise, Soft Breeze).
 * Uses zero network bandwidth and zero MP3 downloads.
 */
class AmbientLoopEngine {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private lfo: OscillatorNode | null = null;
  private activeKind: AmbientSoundKind = 'off';

  start(kind: AmbientSoundKind, volume = 0.35): boolean {
    if (kind === 'off') {
      this.stop();
      return true;
    }
    if (typeof window === 'undefined') return false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    this.stop();

    try {
      const ctx = new AudioCtx();
      const sampleRate = ctx.sampleRate;
      const durationSec = 4;
      const length = sampleRate * durationSec;
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);

      // Synthesize smooth noise buffer
      let lastOut = 0;
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        if (kind === 'brown') {
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 3.0;
        } else {
          // Smooth pink-ish noise for rain & breeze
          b0 = 0.99765 * b0 + white * 0.099046;
          b1 = 0.963 * b1 + white * 0.2965164;
          b2 = 0.57 * b2 + white * 1.0526913;
          data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08;
        }
      }

      // Crossfade edges for seamless infinite loop
      const fadeSamples = Math.floor(sampleRate * 0.15);
      for (let i = 0; i < fadeSamples; i++) {
        const t = i / fadeSamples;
        data[i] = data[i] * t + data[length - fadeSamples + i] * (1 - t);
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      if (kind === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.value = 1100;
        filter.Q.value = 0.55;
      } else if (kind === 'brown') {
        filter.type = 'lowpass';
        filter.frequency.value = 340;
      } else {
        filter.type = 'lowpass';
        filter.frequency.value = 520;
      }

      const gain = ctx.createGain();
      gain.gain.value = Math.max(0.02, Math.min(0.8, volume * 0.55));

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      // Gentle swell LFO for breeze/ocean vibe
      if (kind === 'breeze') {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 0.14;
        lfoGain.gain.value = 180;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        this.lfo = lfo;
      }

      source.start();
      this.ctx = ctx;
      this.source = source;
      this.gainNode = gain;
      this.activeKind = kind;
      return true;
    } catch {
      this.stop();
      return false;
    }
  }

  setVolume(volume: number): void {
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(
        Math.max(0.02, Math.min(0.8, volume * 0.55)),
        this.ctx.currentTime,
        0.05,
      );
    }
  }

  stop(): void {
    try {
      this.lfo?.stop();
    } catch {}
    try {
      this.source?.stop();
    } catch {}
    try {
      void this.ctx?.close();
    } catch {}
    this.lfo = null;
    this.source = null;
    this.gainNode = null;
    this.ctx = null;
    this.activeKind = 'off';
  }

  getActiveKind(): AmbientSoundKind {
    return this.activeKind;
  }
}

export const ambientSoundEngine = new AmbientLoopEngine();

/**
 * Plays a gentle 3-note completion chime via Web Audio API when a Pomodoro finishes.
 */
export function playPomodoroCompleteChime(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const startAt = ctx.currentTime + idx * 0.14;
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.16, startAt + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.5);
    });
    window.setTimeout(() => void ctx.close(), 1200);
  } catch {
    // Ignore audio context blocks
  }
}
