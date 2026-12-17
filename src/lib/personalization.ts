import { db, type LocalMediaItem } from '../db/localDb';

export type LocalMediaKey =
  | 'bg_image'
  | 'companion_avatar'
  | 'companion_avatar_raw'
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
  /** Monotonic version counter bumped on upload/delete so every tab & Android GPU compositor refreshes cleanly */
  bgVersion: number;

  // Companion / Idol widget & Voice (100% opt-in, default OFF)
  companionEnabled: boolean;
  companionName: string;
  remindQuote: string;
  doneQuote: string;
  autoPlayDoneVoice: boolean;
  avatarVersion: number;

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
  bgVersion: 0,

  companionEnabled: false,
  companionName: '',
  remindQuote: 'Nhớ kiểm tra deadline hôm nay nha, cố lên!',
  doneQuote: 'Giỏi quá trời luôn, hoàn thành xong thêm một việc rồi!',
  autoPlayDoneVoice: true,
  avatarVersion: 0,

  personalizePush: true,
  notificationImageUrl: '',
};

const STORAGE_KEY = 'ou-track-personalization-v1';
const BROADCAST_CHANNEL_NAME = 'ou-track-personalization-sync-v1';
export const SW_PERSONALIZATION_CACHE = 'ou-personalization-v1';
export const SW_PERSONALIZATION_URL = '/__ou_personalization.json';

type ConfigListener = (cfg: PersonalizationConfig) => void;
type MediaListener = (key: LocalMediaKey | 'all') => void;
const listeners = new Set<ConfigListener>();
const mediaListeners = new Set<MediaListener>();
let activeAudio: HTMLAudioElement | null = null;

let syncChannel: BroadcastChannel | null = null;
let crossTabInit = false;

function notifyConfigListeners(cfg: PersonalizationConfig): void {
  for (const fn of listeners) fn(cfg);
}

function notifyMediaListeners(key: LocalMediaKey | 'all'): void {
  for (const fn of mediaListeners) fn(key);
}

function ensureCrossTabSync(): void {
  if (crossTabInit || typeof window === 'undefined') return;
  crossTabInit = true;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      syncChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      syncChannel.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as
          | { type: 'config'; cfg: PersonalizationConfig }
          | { type: 'media'; key: LocalMediaKey | 'all' }
          | null;
        if (!msg) return;
        if (msg.type === 'config') {
          notifyConfigListeners(sanitizePersonalizationConfig(msg.cfg));
        } else if (msg.type === 'media') {
          notifyMediaListeners(msg.key);
        }
      };
    } catch {
      syncChannel = null;
    }
  }

  window.addEventListener('storage', (ev) => {
    if (ev.key !== STORAGE_KEY) return;
    notifyConfigListeners(loadPersonalizationConfig());
    notifyMediaListeners('all');
  });
}

function broadcastMessage(
  msg:
    | { type: 'config'; cfg: PersonalizationConfig }
    | { type: 'media'; key: LocalMediaKey | 'all' },
): void {
  ensureCrossTabSync();
  try {
    syncChannel?.postMessage(msg);
  } catch {
    // Ignore closed channel errors
  }
}

// Preloaded Object URLs for voice clips so audio.play() runs SYNCHRONOUSLY inside
// user tap/click gestures (critical for iOS Safari & macOS Safari autoplay policy!)
const preloadedVoiceUrls: Record<'voice_remind' | 'voice_done', string | null> = {
  voice_remind: null,
  voice_done: null,
};

function inferAudioMimeType(file: File): string {
  const name = file.name.toLowerCase();
  if (name.endsWith('.m4a') || name.endsWith('.mp4')) return 'audio/mp4';
  if (name.endsWith('.mp3')) return 'audio/mpeg';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.ogg')) return 'audio/ogg';
  if (name.endsWith('.aac')) return 'audio/aac';
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  return 'audio/mpeg';
}

export function inferImageMimeType(file: File): string {
  if (file.type && file.type.startsWith('image/')) return file.type;
  const name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.avif')) return 'image/avif';
  if (name.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
}

/**
 * Android Gallery / Samsung / Xiaomi / Zalo pickers frequently deliver images with
 * empty `file.type` (`""`) or `application/octet-stream`. Accept by MIME or extension,
 * and reject only clearly non-image MIME types (e.g. `application/pdf`, `video/*`, `audio/*`).
 */
export function isLikelyImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  if (/\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name)) return true;
  if (!mime || mime === 'application/octet-stream') return true;
  return false;
}

/**
 * Reconstructs a clean Blob from a stored LocalMediaItem.
 * Preferring the detached `ArrayBuffer` avoids Android `content://` Blob handle bugs.
 */
export function extractMediaBlob(item?: LocalMediaItem | null): Blob | null {
  if (!item) return null;
  const mime = item.mimeType || item.blob?.type || 'application/octet-stream';
  if (item.data && item.data.byteLength > 0) {
    return new Blob([item.data], { type: mime });
  }
  if (item.blob && item.blob.size > 0) {
    return item.blob;
  }
  return null;
}

function setCachedVoiceUrl(key: 'voice_remind' | 'voice_done', blob: Blob | null): void {
  const prev = preloadedVoiceUrls[key];
  if (prev) URL.revokeObjectURL(prev);
  preloadedVoiceUrls[key] = blob ? URL.createObjectURL(blob) : null;
}

/**
 * Warms in-memory Object URLs for saved local voice clips at app startup
 * so Safari (iPhone & Mac) can play them synchronously on tap without losing gesture activation.
 */
export async function preloadLocalVoices(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const [remind, done] = await Promise.all([
      db.localMedia.get('voice_remind'),
      db.localMedia.get('voice_done'),
    ]);
    setCachedVoiceUrl('voice_remind', extractMediaBlob(remind));
    setCachedVoiceUrl('voice_done', extractMediaBlob(done));
  } catch {
    // Ignore IndexedDB unavailability
  }
}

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

  const bgVersion =
    typeof obj.bgVersion === 'number' && Number.isFinite(obj.bgVersion) && obj.bgVersion >= 0
      ? Math.floor(obj.bgVersion)
      : 0;
  const avatarVersion =
    typeof obj.avatarVersion === 'number' &&
    Number.isFinite(obj.avatarVersion) &&
    obj.avatarVersion >= 0
      ? Math.floor(obj.avatarVersion)
      : 0;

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
    bgVersion,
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
    avatarVersion,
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
    broadcastMessage({ type: 'config', cfg: next });
  }
  notifyConfigListeners(next);
  return next;
}

export function subscribePersonalization(fn: ConfigListener): () => void {
  ensureCrossTabSync();
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function subscribeLocalMedia(fn: MediaListener): () => void {
  ensureCrossTabSync();
  mediaListeners.add(fn);
  return () => {
    mediaListeners.delete(fn);
  };
}

async function compressViaHtmlImage(
  sourceBlob: Blob,
  maxDimension: number,
  quality: number,
): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  const tempUrl = URL.createObjectURL(sourceBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không đọc được dữ liệu hình ảnh.'));
      el.src = tempUrl;
    });
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return null;
    const scale = Math.min(1, maxDimension / Math.max(natW, natH));
    const width = Math.max(1, Math.round(natW * scale));
    const height = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(tempUrl);
  }
}

/**
 * Compresses an uploaded image file locally via Canvas so wallpapers & avatars stay crisp
 * yet lightweight (~100-250KB) in IndexedDB.
 * Reads raw bytes into a detached Blob FIRST so Android `content://` handles never break.
 */
export async function compressImageFile(
  file: File,
  maxDimension: number,
  quality = 0.84,
): Promise<Blob> {
  const mime = inferImageMimeType(file);
  let detachedBlob: Blob = file;
  try {
    const rawBuffer = await file.arrayBuffer();
    if (rawBuffer.byteLength > 0) {
      detachedBlob = new Blob([rawBuffer], { type: mime });
    }
  } catch {
    detachedBlob = file;
  }

  if (typeof document === 'undefined') {
    return detachedBlob;
  }

  // Primary: createImageBitmap (fast hardware decode)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(detachedBlob);
      const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, width, height);
        bitmap.close();
        const compressed = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', quality),
        );
        if (compressed && compressed.size > 0) return compressed;
      } else {
        bitmap.close();
      }
    } catch {
      // Fall through to HTMLImageElement decoder (handles Android EXIF / WebView quirks)
    }
  }

  // Fallback: HTMLImageElement + Canvas
  const fallbackCompressed = await compressViaHtmlImage(detachedBlob, maxDimension, quality);
  if (fallbackCompressed && fallbackCompressed.size > 0) {
    return fallbackCompressed;
  }

  return detachedBlob;
}

export async function saveLocalMediaImage(
  key: 'bg_image' | 'companion_avatar' | 'companion_avatar_raw',
  file: File,
): Promise<{ name: string; sizeKb: number }> {
  // Cap wallpaper at 1600px so Android GPU compositor stays silky-smooth with zero OOM
  const maxDim = key === 'companion_avatar' ? 320 : 1600;
  const blob = await compressImageFile(file, maxDim, key === 'bg_image' ? 0.82 : 0.88);
  const data = await blob.arrayBuffer();
  const mimeType = blob.type || inferImageMimeType(file);
  const cleanBlob = new Blob([data], { type: mimeType });

  await db.localMedia.put({
    key,
    blob: cleanBlob,
    data,
    mimeType,
    name: file.name,
    updatedAt: new Date().toISOString(),
  });
  notifyMediaListeners(key);
  broadcastMessage({ type: 'media', key });
  return { name: file.name, sizeKb: Math.max(1, Math.round(data.byteLength / 1024)) };
}

export async function saveCroppedAvatarBlob(
  blob: Blob,
  fileName = 'avatar-cropped.jpg',
): Promise<{ sizeKb: number }> {
  const data = await blob.arrayBuffer();
  const mimeType = blob.type || 'image/jpeg';
  const cleanBlob = new Blob([data], { type: mimeType });

  await db.localMedia.put({
    key: 'companion_avatar',
    blob: cleanBlob,
    data,
    mimeType,
    name: fileName,
    updatedAt: new Date().toISOString(),
  });
  notifyMediaListeners('companion_avatar');
  broadcastMessage({ type: 'media', key: 'companion_avatar' });
  return { sizeKb: Math.max(1, Math.round(data.byteLength / 1024)) };
}

const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // 5 MB cap per voice clip

export async function saveLocalMediaAudio(
  key: 'voice_remind' | 'voice_done',
  file: File,
): Promise<{ name: string; sizeKb: number }> {
  if (file.size > MAX_AUDIO_BYTES) {
    throw new Error('File âm thanh vượt quá 5MB. Hãy chọn đoạn voice ngắn (2–20 giây, định dạng .mp3 / .m4a).');
  }
  const mime = inferAudioMimeType(file);
  const data = await file.arrayBuffer();
  // Re-wrap blob with normalized Safari-safe MIME type (especially .m4a -> audio/mp4)
  const normalizedBlob = new Blob([data], { type: mime });
  await db.localMedia.put({
    key,
    blob: normalizedBlob,
    data,
    mimeType: mime,
    name: file.name,
    updatedAt: new Date().toISOString(),
  });
  setCachedVoiceUrl(key, normalizedBlob);
  notifyMediaListeners(key);
  broadcastMessage({ type: 'media', key });
  return { name: file.name, sizeKb: Math.max(1, Math.round(data.byteLength / 1024)) };
}

export async function deleteLocalMedia(key: LocalMediaKey): Promise<void> {
  try {
    await db.localMedia.delete(key);
  } finally {
    if (key === 'voice_remind' || key === 'voice_done') {
      setCachedVoiceUrl(key, null);
    }
    notifyMediaListeners(key);
    broadcastMessage({ type: 'media', key });
  }
}

export async function getLocalMediaBlob(key: LocalMediaKey): Promise<Blob | null> {
  const item = await db.localMedia.get(key);
  return extractMediaBlob(item);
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
}

const SILENT_UNLOCK_WAV =
  'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQIAAAAAAA==';

export interface DeferredVoicePlayer {
  playAfterDispatch: () => Promise<boolean>;
  cancel: () => void;
}

/**
 * Unlocks an HTMLAudioElement SYNCHRONOUSLY inside a click/tap gesture using a silent WAV
 * so Safari (iOS & macOS) allows playing the real idol voice AFTER async network Push arrives!
 */
export function prepareDeferredVoice(
  key: 'voice_remind' | 'voice_done',
  onEnd?: () => void,
): DeferredVoicePlayer | null {
  const voiceUrl = preloadedVoiceUrls[key];
  if (!voiceUrl || typeof Audio === 'undefined') return null;

  stopActiveVoice();

  const audio = new Audio();
  audio.preload = 'auto';
  audio.muted = true;
  audio.src = SILENT_UNLOCK_WAV;

  try {
    const p = audio.play();
    if (p) {
      void p
        .then(() => {
          if (activeAudio !== audio) {
            audio.pause();
          }
        })
        .catch(() => {});
    }
  } catch {
    // Ignore unlock errors on restricted browsers
  }

  let cancelled = false;

  return {
    cancel: () => {
      cancelled = true;
      try {
        audio.pause();
      } catch {}
    },
    playAfterDispatch: async () => {
      if (cancelled) return false;
      stopActiveVoice();
      const targetUrl = preloadedVoiceUrls[key] ?? voiceUrl;
      audio.muted = false;
      audio.volume = 1.0;
      audio.src = targetUrl;
      audio.currentTime = 0;
      activeAudio = audio;

      const cleanup = () => {
        if (activeAudio === audio) activeAudio = null;
        onEnd?.();
      };
      audio.addEventListener('ended', cleanup, { once: true });
      audio.addEventListener('error', cleanup, { once: true });

      try {
        const playPromise = audio.play();
        if (playPromise) await playPromise;
        return true;
      } catch {
        cleanup();
        return false;
      }
    },
  };
}

/**
 * Plays a locally saved voice clip.
 * Uses preloaded Object URL synchronously inside the caller's gesture stack so
 * iOS Safari & macOS Safari NEVER reject playback with NotAllowedError.
 */
export async function playLocalVoice(
  key: 'voice_remind' | 'voice_done',
  onEnd?: () => void,
): Promise<{ ok: boolean; error?: string }> {
  stopActiveVoice();

  let url = preloadedVoiceUrls[key];
  let tempUrl: string | null = null;

  if (!url) {
    // Fallback if voice wasn't preloaded yet
    const blob = await getLocalMediaBlob(key);
    if (!blob) return { ok: false, error: 'Chưa có file âm thanh.' };
    tempUrl = URL.createObjectURL(blob);
    url = tempUrl;
    preloadedVoiceUrls[key] = tempUrl;
    tempUrl = null;
  }

  const audio = new Audio();
  audio.preload = 'auto';
  audio.volume = 1.0;
  audio.src = url;
  activeAudio = audio;

  const cleanup = () => {
    if (activeAudio === audio) activeAudio = null;
    if (tempUrl) URL.revokeObjectURL(tempUrl);
    onEnd?.();
  };

  audio.addEventListener('ended', cleanup, { once: true });
  audio.addEventListener('error', cleanup, { once: true });

  try {
    // Call play() immediately (synchronously when preloaded!) to preserve Safari user gesture token
    const playPromise = audio.play();
    if (playPromise) await playPromise;
    return { ok: true };
  } catch (err) {
    cleanup();
    const msg =
      err instanceof Error
        ? err.message
        : 'Trình duyệt chặn phát âm thanh hoặc không hỗ trợ định dạng file này.';
    return { ok: false, error: msg };
  }
}
