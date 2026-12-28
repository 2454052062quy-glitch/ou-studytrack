import { describe, expect, it } from 'vitest';
import {
  buildSeasonalThemeSpec,
  detectAutoSeasonalTheme,
  getSeasonalSplashConfig,
  isSeasonalSplashEligible,
  resolveSeasonalTheme,
  TET_LUCKY_CARDS,
  VN_MID_AUTUMN_DATES,
  VN_TET_DATES,
} from '../src/lib/seasonalTheme';

describe('seasonalTheme (Vietnamese holiday calendar & preference resolver)', () => {
  it('detects all 8 Vietnamese holiday windows accurately including exact VN Lunar dates', () => {
    // 1. New Year (28/12 -> 03/01)
    expect(detectAutoSeasonalTheme(new Date(2026, 11, 28, 10, 0))).toBe('new_year');
    expect(detectAutoSeasonalTheme(new Date(2027, 0, 1, 9, 0))).toBe('new_year');
    expect(detectAutoSeasonalTheme(new Date(2027, 0, 3, 21, 0))).toBe('new_year');
    expect(detectAutoSeasonalTheme(new Date(2027, 0, 4, 9, 0))).toBeNull();

    // 2. Tết Nguyên Đán 2027 (Mùng 1 = 2027-02-06, window -7..+6 days)
    expect(VN_TET_DATES[2027]).toBe('2027-02-06');
    expect(detectAutoSeasonalTheme(new Date(2027, 0, 30, 10, 0))).toBe('tet'); // 23 tháng Chạp
    expect(detectAutoSeasonalTheme(new Date(2027, 1, 6, 9, 0))).toBe('tet'); // Mùng 1 Tết
    expect(detectAutoSeasonalTheme(new Date(2027, 1, 12, 18, 0))).toBe('tet'); // Mùng 7 Tết
    expect(detectAutoSeasonalTheme(new Date(2027, 1, 13, 9, 0))).toBeNull();

    // 3. Tết Trung Thu 2027 (15/8 Âm lịch = 2027-09-15, window -4..+1 days)
    expect(VN_MID_AUTUMN_DATES[2027]).toBe('2027-09-15');
    expect(detectAutoSeasonalTheme(new Date(2027, 8, 11, 12, 0))).toBe('mid_autumn');
    expect(detectAutoSeasonalTheme(new Date(2027, 8, 15, 20, 0))).toBe('mid_autumn');
    expect(detectAutoSeasonalTheme(new Date(2027, 8, 16, 12, 0))).toBe('mid_autumn');
    expect(detectAutoSeasonalTheme(new Date(2027, 8, 17, 12, 0))).toBeNull();

    // 4. Giáng Sinh (15/12 -> 26/12)
    expect(detectAutoSeasonalTheme(new Date(2026, 11, 15, 8, 0))).toBe('christmas');
    expect(detectAutoSeasonalTheme(new Date(2026, 11, 24, 19, 0))).toBe('christmas');
    expect(detectAutoSeasonalTheme(new Date(2026, 11, 26, 20, 0))).toBe('christmas');
    expect(detectAutoSeasonalTheme(new Date(2026, 11, 27, 10, 0))).toBeNull();

    // 5. Women's Day (7–8/3 & 19–20/10)
    expect(detectAutoSeasonalTheme(new Date(2027, 2, 8, 9, 0))).toBe('womens_day');
    expect(detectAutoSeasonalTheme(new Date(2027, 9, 20, 9, 0))).toBe('womens_day');

    // 6. 30/4 - 1/5 (29/04 -> 02/05)
    expect(detectAutoSeasonalTheme(new Date(2027, 3, 30, 9, 0))).toBe('reunification');
    expect(detectAutoSeasonalTheme(new Date(2027, 4, 1, 9, 0))).toBe('reunification');

    // 7. National Day 2/9 (01/09 -> 03/09)
    expect(detectAutoSeasonalTheme(new Date(2027, 8, 2, 9, 0))).toBe('national_day');

    // 8. Teachers' Day 20/11 (19/11 -> 20/11)
    expect(detectAutoSeasonalTheme(new Date(2027, 10, 20, 9, 0))).toBe('teachers_day');
  });

  it('respects off and explicit live preview overrides cleanly', () => {
    const regularDay = new Date(2027, 5, 10, 10, 0); // June 10 (no holiday)
    const newYearEveWindow = new Date(2026, 11, 28, 10, 0);

    // Off disables even on active holiday
    expect(resolveSeasonalTheme(newYearEveWindow, 'off')).toBeNull();

    // Auto returns null on regular day, and New Year 2027 spec on 28/12/2026
    expect(resolveSeasonalTheme(regularDay, 'auto')).toBeNull();
    const ny = resolveSeasonalTheme(newYearEveWindow, 'auto');
    expect(ny?.id).toBe('new_year');
    expect(ny?.name).toContain('2027');

    // Live preview works on any day of the year
    const previewTet = resolveSeasonalTheme(regularDay, 'tet');
    expect(previewTet?.id).toBe('tet');
    expect(previewTet?.particleKind).toBe('mai');
    expect(previewTet?.ornamentKind).toBe('mai_branch');
  });

  it('enables interactive greeting splash ONLY for New Year, Tết, and Christmas and builds Tết lucky study cards', () => {
    // Only the 3 gift / firework / lucky-card holidays show the interactive splash modal
    expect(isSeasonalSplashEligible('new_year')).toBe(true);
    expect(isSeasonalSplashEligible('tet')).toBe(true);
    expect(isSeasonalSplashEligible('christmas')).toBe(true);

    // National holidays, Mid-Autumn, 8/3, 20/10, and 20/11 stay clean & dignified (no splash popup)
    expect(isSeasonalSplashEligible('mid_autumn')).toBe(false);
    expect(isSeasonalSplashEligible('reunification')).toBe(false);
    expect(isSeasonalSplashEligible('national_day')).toBe(false);
    expect(isSeasonalSplashEligible('womens_day')).toBe(false);
    expect(isSeasonalSplashEligible('teachers_day')).toBe(false);

    // Tết splash includes a lucky study card drawn from TET_LUCKY_CARDS
    const tetSpec = buildSeasonalThemeSpec('tet', new Date(2027, 1, 6));
    const splash0 = getSeasonalSplashConfig(tetSpec, 0);
    const splash1 = getSeasonalSplashConfig(tetSpec, 1);
    expect(splash0.luckyCard).toEqual(TET_LUCKY_CARDS[0]);
    expect(splash1.luckyCard).toEqual(TET_LUCKY_CARDS[1]);
    expect(splash0.ctaOpenLabel).toContain('Khui lì xì');

    // New Year & Christmas splashes omit luckyCard and keep tailored opening prompts
    const nySplash = getSeasonalSplashConfig(
      buildSeasonalThemeSpec('new_year', new Date(2026, 11, 28)),
    );
    expect(nySplash.luckyCard).toBeUndefined();
    expect(nySplash.ctaOpenLabel).toContain('pháo');

    const xmasSplash = getSeasonalSplashConfig(
      buildSeasonalThemeSpec('christmas', new Date(2026, 11, 24)),
    );
    expect(xmasSplash.luckyCard).toBeUndefined();
    expect(xmasSplash.ctaOpenLabel).toContain('Giáng Sinh');

    // Never leave a lowercase Vietnamese letter immediately after a colon in any greeting/lucky card
    const lowercaseAfterColon = /:\s+[a-zàáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/;
    for (const card of TET_LUCKY_CARDS) {
      expect(card.wish).not.toMatch(lowercaseAfterColon);
      expect(card.title).not.toMatch(lowercaseAfterColon);
    }
    for (const id of ['new_year', 'tet', 'mid_autumn', 'christmas', 'reunification', 'national_day', 'womens_day', 'teachers_day'] as const) {
      const spec = buildSeasonalThemeSpec(id, new Date(2026, 11, 28));
      expect(spec.headline).not.toMatch(lowercaseAfterColon);
      expect(spec.greeting).not.toMatch(lowercaseAfterColon);
      const sp = getSeasonalSplashConfig(spec, 0);
      expect(sp.openedHeadline).not.toMatch(lowercaseAfterColon);
      expect(sp.openedMessage).not.toMatch(lowercaseAfterColon);
    }
  });
});
