import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PERSONALIZATION,
  extractMediaBlob,
  isLikelyImageFile,
  sanitizePersonalizationConfig,
} from '../src/lib/personalization';

describe('personalization (Opt-in Wallpaper, Companion & Push config)', () => {
  it('defaults completely OFF so original app UI is untouched by default', () => {
    expect(DEFAULT_PERSONALIZATION.bgEnabled).toBe(false);
    expect(DEFAULT_PERSONALIZATION.companionEnabled).toBe(false);
    const sanitized = sanitizePersonalizationConfig(null);
    expect(sanitized.bgEnabled).toBe(false);
    expect(sanitized.companionEnabled).toBe(false);
    expect(sanitized.bgVersion).toBe(0);
    expect(sanitized.avatarVersion).toBe(0);
  });

  it('clamps blur/overlay bounds and rejects non-HTTPS notification image URLs', () => {
    const clean = sanitizePersonalizationConfig({
      bgEnabled: true,
      bgBlur: 99,
      bgOverlayOpacity: 5,
      bgPosition: 'top',
      bgVersion: 12345.9,
      companionEnabled: true,
      companionName: '  Hanni  ',
      notificationImageUrl: 'http://insecure.example/img.jpg',
    });
    expect(clean.bgBlur).toBe(16);
    expect(clean.bgOverlayOpacity).toBe(20);
    expect(clean.bgVersion).toBe(12345);
    expect(clean.companionName).toBe('Hanni');
    expect(clean.notificationImageUrl).toBe('');

    const httpsOk = sanitizePersonalizationConfig({
      notificationImageUrl: 'https://cdn.example.com/idol.jpg',
    });
    expect(httpsOk.notificationImageUrl).toBe('https://cdn.example.com/idol.jpg');
  });

  it('accepts Android gallery images even when file.type is empty or octet-stream', () => {
    const emptyMime = new File([new Uint8Array([1, 2, 3])], 'IMG_20261217.jpg', { type: '' });
    const octetMime = new File([new Uint8Array([1, 2, 3])], 'photo.webp', {
      type: 'application/octet-stream',
    });
    const pdfFile = new File([new Uint8Array([1, 2, 3])], 'doc.pdf', {
      type: 'application/pdf',
    });
    const videoFile = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', {
      type: 'video/mp4',
    });

    expect(isLikelyImageFile(emptyMime)).toBe(true);
    expect(isLikelyImageFile(octetMime)).toBe(true);
    expect(isLikelyImageFile(pdfFile)).toBe(false);
    expect(isLikelyImageFile(videoFile)).toBe(false);
  });

  it('prefers detached ArrayBuffer data when reconstructing blobs for Android IndexedDB safety', () => {
    const bytes = new Uint8Array([137, 80, 78, 71]);
    const item = {
      key: 'bg_image',
      blob: new Blob([]),
      data: bytes.buffer,
      mimeType: 'image/png',
      name: 'wall.png',
      updatedAt: new Date().toISOString(),
    };
    const out = extractMediaBlob(item);
    expect(out).not.toBeNull();
    expect(out?.size).toBe(4);
    expect(out?.type).toBe('image/png');
  });
});
