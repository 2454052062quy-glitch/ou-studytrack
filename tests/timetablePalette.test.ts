import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIMETABLE_PALETTE,
  PLANNER_PALETTE_STORAGE_KEY,
  TIMETABLE_PALETTE_PRESETS,
  getContrastInk,
  loadPlannerPalette,
  normalizeHexColor,
  parseHexPaletteDetailed,
  parseHexPaletteString,
  resolveCustomSlotHex,
  sanitizeTimetablePalette,
  savePlannerPalette,
} from '../src/lib/timetablePalette';

describe('timetablePalette', () => {
  it('normalizes 3-digit and 6-digit hex codes and extracts palettes from text, Coolors, or ColorHunt URLs', () => {
    expect(normalizeHexColor('abc')).toBe('#AABBCC');
    expect(normalizeHexColor('#385240')).toBe('#385240');
    expect(normalizeHexColor('invalid')).toBeNull();
    expect(normalizeHexColor('#12345')).toBeNull();
    expect(normalizeHexColor('#1234567')).toBeNull();

    expect(
      parseHexPaletteString('#385240, #52735B #73937A\n9AB39D'),
    ).toEqual(['#385240', '#52735B', '#73937A', '#9AB39D']);

    expect(
      parseHexPaletteString('#385240#52735B#73937A'),
    ).toEqual(['#385240', '#52735B', '#73937A']);

    expect(
      parseHexPaletteString('https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51'),
    ).toEqual(['#264653', '#2A9D8F', '#E9C46A', '#F4A261', '#E76F51']);

    expect(
      parseHexPaletteString('https://colorhunt.co/palette/222831393e4600adb5eeeeee'),
    ).toEqual(['#222831', '#393E46', '#00ADB5', '#EEEEEE']);
  });

  it('strictly reports invalid tokens in bulk hex input & Coolors URLs instead of silently ignoring them', () => {
    const mixed = parseHexPaletteDetailed('#385240, #12345, #GGGGGG, red, bad, #abc');
    expect(mixed.colors).toEqual(['#385240', '#AABBCC']);
    expect(mixed.invalidTokens).toEqual(['#12345', '#GGGGGG', 'red', 'bad']);

    const badCoolors = parseHexPaletteDetailed('https://coolors.co/264653-zzzzzz-e9c46a');
    expect(badCoolors.colors).toEqual(['#264653', '#E9C46A']);
    expect(badCoolors.invalidTokens).toEqual(['zzzzzz']);

    const garbage = parseHexPaletteDetailed('xin chao #1234567');
    expect(garbage.colors).toEqual([]);
    expect(garbage.invalidTokens).toEqual(['xin', 'chao', '#1234567']);
  });

  it('applies Minimal Workspace as a real custom monochrome preset while keeping Default OUMate adaptive', () => {
    const defaultPreset = TIMETABLE_PALETTE_PRESETS.find((p) => p.id === 'default')!;
    const minimalPreset = TIMETABLE_PALETTE_PRESETS.find((p) => p.id === 'minimal')!;
    expect(defaultPreset.mode).toBe('default');
    expect(minimalPreset.mode).toBe('custom');

    // Selecting Minimal Workspace MUST resolve to its monochrome hex colors (never null!)
    const minimalPalette = {
      mode: minimalPreset.mode,
      presetId: minimalPreset.id,
      courses: [...minimalPreset.courses],
      lab: minimalPreset.lab,
      online: minimalPreset.online,
      perCourse: {},
    };
    expect(resolveCustomSlotHex(minimalPalette, { courseIndex: 0, courseCode: 'ITEC2303' })).toBe('#262E36');
    expect(resolveCustomSlotHex(minimalPalette, { isLab: true, courseIndex: 0 })).toBe('#090F15');
    expect(resolveCustomSlotHex(minimalPalette, { isOnline: true, courseIndex: 0 })).toBe('#E8E9EA');

    // Legacy { mode: 'default', presetId: 'minimal' } stays adaptive default cleanly
    expect(
      sanitizeTimetablePalette({ mode: 'default', presetId: 'minimal' }),
    ).toMatchObject({ mode: 'default', presetId: 'default' });
  });

  it('picks readable WCAG contrast ink and respects default vs custom & per-course overrides', () => {
    expect(getContrastInk('#090F15')).toBe('#FFFFFF');
    expect(getContrastInk('#385240')).toBe('#FFFFFF');
    expect(getContrastInk('#E8E9EA')).toBe('#090F15');
    expect(getContrastInk('#DDE7D9')).toBe('#090F15');

    // Default mode returns null (uses adaptive CSS classes) unless per-course override exists
    expect(
      resolveCustomSlotHex(DEFAULT_TIMETABLE_PALETTE, {
        courseIndex: 0,
        courseCode: 'ITEC2303',
      }),
    ).toBeNull();

    expect(
      resolveCustomSlotHex(
        {
          ...DEFAULT_TIMETABLE_PALETTE,
          perCourse: { ITEC2303: '#385240' },
        },
        { courseIndex: 0, courseCode: 'ITEC2303' },
      ),
    ).toBe('#385240');

    // Explicit per-course color MUST also apply for Online / Lab sessions of that course!
    expect(
      resolveCustomSlotHex(
        {
          ...DEFAULT_TIMETABLE_PALETTE,
          perCourse: { ITEC2303: '#385240' },
        },
        { courseIndex: 0, courseCode: 'ITEC2303', isLab: true },
      ),
    ).toBe('#385240');

    expect(
      resolveCustomSlotHex(
        {
          ...DEFAULT_TIMETABLE_PALETTE,
          perCourse: { ITEC2303: '#385240' },
        },
        { courseIndex: 0, courseCode: 'ITEC2303', isOnline: true },
      ),
    ).toBe('#385240');
  });

  it('persists Xếp ĐKMH palette independently of TKB chính and defaults to OU Blue/Red/Teal', () => {
    const store = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
    try {
      expect(loadPlannerPalette().mode).toBe('default');
      expect(loadPlannerPalette().presetId).toBe('default');

      const matcha = TIMETABLE_PALETTE_PRESETS.find((p) => p.id === 'matcha')!;
      savePlannerPalette({
        mode: matcha.mode,
        presetId: matcha.id,
        courses: [...matcha.courses],
        lab: matcha.lab,
        online: matcha.online,
        perCourse: {},
      });

      expect(store.has(PLANNER_PALETTE_STORAGE_KEY)).toBe(true);
      const reloaded = loadPlannerPalette();
      expect(reloaded.mode).toBe('custom');
      expect(reloaded.presetId).toBe('matcha');
      expect(reloaded.courses[0]).toBe('#385240');
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });
});
