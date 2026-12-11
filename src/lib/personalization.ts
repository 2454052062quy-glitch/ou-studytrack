import { db } from '../db/localDb';

export type LocalMediaKey =
  | 'bg_image'
  | 'companion_avatar'
  | 'voice_remind'
  | 'voice_done';

export type BackgroundPosition = 'top' | 'center' | 'bottom';

export interface PersonalizationConfig {
  // Custom wallpaper (100% opt-in, default OFF)
  bgEnabled: boolean;
  bgBlur: number; // 0..16 px
  bgOverlayOpacity: number; // 20..85 %
  bgPosition: BackgroundPosition;
  bgGlassCards: boolean;

  // Companion / Idol widget & Voice (100% opt-in, default OFF)
  companionEnabled: boolean;
  companionName: string;
  remindQuote: string;
  doneQuote: string;
  autoPlayDoneVoice: boolean;

  // Optional Android/Desktop notification customization (mirrored to SW Cache Storage)
  personalizePush: boolean;
  notificationImageUrl: string; // Optional public https:// URL for Android/Desktop notification image
}

export const DEFAULT_PERSONALIZATION: PersonalizationConfig = {
  bgEnabled: false,
  bgBlur: 2,
  bgOverlayOpacity: 58,
  bgPosition: 'top',
  bgGlassCards: true,

  companionEnabled: false,
  companionName: '',
  remindQuote: 'Nhớ kiểm tra deadline hôm nay nha, cố lên!',
  doneQuote: 'Giỏi quá trời luôn, hoàn thành xong thêm một việc rồi!',
  autoPlayDoneVoice: true,

  personalizePush: true,
  notificationImageUrl: '',
};

const STORAGE_KEY = 'ou-track-personalization-v1';
export const SW_PERSONALIZATION_CACHE = 'ou-personalization-v1';
export const SW_PERSONALIZATION_URL = '/__ou_personalization.json';

type ConfigListener = (cfg: PersonalizationConfig) => void;
const listeners = new Set<ConfigListener>();
let activeAudio: HTMLAudioElement | null = null;
let activeAudioObjectUrl: string | null = null;

export function sanitizePersonalizationConfig(
  raw: unknown,
): PersonalizationConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PERSONALIZATION };
  }
  const obj = raw as Partial<PersonalizationConfig>;
  const blur =
    typeof obj.bgBlur === 'number' && Number.isFinite(obj.bgBlur)
      ? Math.max(0, Math.min(16, Math.round(obj.bgBlur)))
      : DEFAULT_PERSONALIZATION.bgBlur;
  const overlay =
    typeof obj.bgOverlayOpacity === 'number' && Number.isFinite(obj.bgOverlayOpacity)
      ? Math.max(20, Math.min(85, Math.round(obj.bgOverlayOpacity)))
      : DEFAULT_PERSONALIZATION.bgOverlayOpacity;
  const pos: BackgroundPosition =
    obj.bgPosition === 'top' || obj.bgPosition === 'bottom' || obj.bgPosition === 'center'
      ? obj.bgPosition
      : DEFAULT_PERSONALIZATION.bgPosition;

  const notifUrl =
    typeof obj.notificationImageUrl === 'string' &&
    /^https:\/\//i.test(obj.notificationImageUrl.trim())
      ? obj.notificationImageUrl.trim()
      : '';

  return {
    bgEnabled: Boolean(obj.bgEnabled),
    bgBlur: blur,
    bgOverlayOpacity: overlay,
    bgPosition: pos,
    bgGlassCards:
      typeof obj.bgGlassCards === 'boolean'
        ? obj.bgGlassCards
        : DEFAULT_PERSONALIZATION.bgGlassCards,
    companionEnabled: Boolean(obj.companionEnabled),
    companionName: typeof obj.companionName === 'string' ? obj.companionName.trim().slice(0, 40) : '',
    remindQuote:
      typeof obj.remindQuote === 'string' && obj.remindQuote.trim()
        ? obj.remindQuote.trim().slice(0, 140)
        : DEFAULT_PERSONALIZATION.remindQuote,
    doneQuote:
      typeof obj.doneQuote === 'string' && obj.doneQuote.trim()
        ? obj.doneQuote.trim().slice(0, 140)
        : DEFAULT_PERSONALIZATION.doneQuote,
    autoPlayDoneVoice:
      typeof obj.autoPlayDoneVoice === 'boolean'
        ? obj.autoPlayDoneVoice
        : DEFAULT_PERSONALIZATION.autoPlayDoneVoice,
    personalizePush:
      typeof obj.personalizePush === 'boolean'
        ? obj.personalizePush
        : DEFAULT_PERSONALIZATION.personalizePush,
    notificationImageUrl: notifUrl,
  };
}

export function loadPersonalizationConfig(): PersonalizationConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_PERSONALIZATION };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSONALIZATION };
    return sanitizePersonalizationConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PERSONALIZATION };
  }
}

async function mirrorConfigToSwCache(cfg: PersonalizationConfig): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(SW_PERSONALIZATION_CACHE);
    const swPayload = {
      enabled: cfg.companionEnabled && cfg.personalizePush,
      companionName: cfg.companionName,
      notificationImageUrl: cfg.notificationImageUrl,
    };
    await cache.put(
      SW_PERSONALIZATION_URL,
      new Response(JSON.stringify(swPayload), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  } catch {
    // Cache Storage unavailable in private browsing; ignore gracefully
  }
}

export function savePersonalizationConfig(
  patch: Partial<PersonalizationConfig>,
): PersonalizationConfig {
  const next = sanitizePersonalizationConfig({
    ...loadPersonalizationConfig(),
    ...patch,
  });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    void mirrorConfigToSwCache(next);
  }
  for (const fn of listeners) fn(next);
  return next;
}

export function subscribePersonalization(fn: ConfigListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Compresses an uploaded image file locally via Canvas so wallpapers & avatars stay crisp
 * yet lightweight (~100-250KB) in IndexedDB.
 */
export async function compressImageFile(
  file: File,
  maxDimension: number,
  quality = 0.84,
): Promise<Blob> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
    return compressed ?? file;
  } catch {
    return file;
  }
}

export async function saveLocalMediaImage(
  key: 'bg_image' | 'companion_avatar',
  file: File,
): Promise<{ name: string; sizeKb: number }> {
  const maxDim = key === 'bg_image' ? 1920 : 320;
  const blob = await compressImageFile(file, maxDim, key === 'bg_image' ? 0.84 : 0.88);
  await db.localMedia.put({
    key,
    blob,
    mimeType: blob.type || file.type || 'image/jpeg',
    name: file.name,
    updatedAt: new Date().toISOString(),
  });
  return { name: file.name, sizeKb: Math.max(1, Math.round(blob.size / 1024)) };
}

const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // 5 MB cap per voice clip

export async function saveLocalMediaAudio(
  key: 'voice_remind' | 'voice_done',
  file: File,
): Promise<{ name: string; sizeKb: number }> {
  if (file.size > MAX_AUDIO_BYTES) {
    throw new Error('File âm thanh vượt quá 5MB. Hãy chọn đoạn voice ngắn (2–20 giây, định dạng .mp3 / .m4a).');
  }
  const mime = file.type || 'audio/mpeg';
  await db.localMedia.put({
    key,
    blob: file,
    mimeType: mime,
    name: file.name,
    updatedAt: new Date().toISOString(),
  });
  return { name: file.name, sizeKb: Math.max(1, Math.round(file.size / 1024)) };
}

export async function deleteLocalMedia(key: LocalMediaKey): Promise<void> {
  await db.localMedia.delete(key);
}

export async function getLocalMediaBlob(key: LocalMediaKey): Promise<Blob | null> {
  const item = await db.localMedia.get(key);
  return item?.blob ?? null;
}

export function stopActiveVoice(): void {
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // Ignore
    }
    activeAudio = null;
  }
  if (activeAudioObjectUrl) {
    URL.revokeObjectURL(activeAudioObjectUrl);
    activeAudioObjectUrl = null;
  }
}

export async function playLocalVoice(
  key: 'voice_remind' | 'voice_done',
  onEnd?: () => void,
): Promise<boolean> {
  const blob = await getLocalMediaBlob(key);
  if (!blob) return false;

  stopActiveVoice();

  const url = URL.createObjectURL(blob);
  activeAudioObjectUrl = url;
  const audio = new Audio(url);
  audio.volume = 0.9;
  activeAudio = audio;

  const cleanup = () => {
    if (activeAudio === audio) activeAudio = null;
    if (activeAudioObjectUrl === url) {
      URL.revokeObjectURL(url);
      activeAudioObjectUrl = null;
    }
    onEnd?.();
  };

  audio.addEventListener('ended', cleanup, { once: true });
  audio.addEventListener('error', cleanup, { once: true });

  try {
    await audio.play();
    return true;
  } catch {
    cleanup();
    return false;
  }
}
