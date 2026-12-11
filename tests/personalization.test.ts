import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PERSONALIZATION,
  sanitizePersonalizationConfig,
} from '../src/lib/personalization';

describe('personalization (Opt-in Wallpaper, Companion & Push config)', () => {
  it('defaults completely OFF so original app UI is untouched by default', () => {
    expect(DEFAULT_PERSONALIZATION.bgEnabled).toBe(false);
    expect(DEFAULT_PERSONALIZATION.companionEnabled).toBe(false);
    const sanitized = sanitizePersonalizationConfig(null);
    expect(sanitized.bgEnabled).toBe(false);
    expect(sanitized.companionEnabled).toBe(false);
  });

  it('clamps blur/overlay bounds and rejects non-HTTPS notification image URLs', () => {
    const clean = sanitizePersonalizationConfig({
      bgEnabled: true,
      bgBlur: 99,
      bgOverlayOpacity: 5,
      bgPosition: 'top',
      companionEnabled: true,
      companionName: '  Hanni  ',
      notificationImageUrl: 'http://insecure.example/img.jpg',
    });
    expect(clean.bgBlur).toBe(16);
    expect(clean.bgOverlayOpacity).toBe(20);
    expect(clean.companionName).toBe('Hanni');
    expect(clean.notificationImageUrl).toBe('');

    const httpsOk = sanitizePersonalizationConfig({
      notificationImageUrl: 'https://cdn.example.com/idol.jpg',
    });
    expect(httpsOk.notificationImageUrl).toBe('https://cdn.example.com/idol.jpg');
  });
});
