import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIMETABLE_PALETTE,
  getContrastInk,
  normalizeHexColor,
  parseHexPaletteString,
  resolveCustomSlotHex,
} from '../src/lib/timetablePalette';

describe('timetablePalette', () => {
  it('normalizes 3-digit and 6-digit hex codes and extracts palettes from text or Coolors URLs', () => {
    expect(normalizeHexColor('abc')).toBe('#AABBCC');
    expect(normalizeHexColor('#385240')).toBe('#385240');
    expect(normalizeHexColor('invalid')).toBeNull();

    expect(
      parseHexPaletteString('#385240, #52735B #73937A\n9AB39D'),
    ).toEqual(['#385240', '#52735B', '#73937A', '#9AB39D']);

    expect(
      parseHexPaletteString('https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51'),
    ).toEqual(['#264653', '#2A9D8F', '#E9C46A', '#F4A261', '#E76F51']);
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
  });
});
