import type { CSSProperties } from 'react';
import type { TimetablePalette } from '../types/models';
import { touchExtrasSyncMeta } from './studyExtras';

export interface TimetablePalettePreset {
  id: string;
  name: string;
  subtitle: string;
  mode: 'default' | 'custom';
  courses: string[];
  lab: string;
  online: string;
}

export const TIMETABLE_PALETTE_PRESETS: TimetablePalettePreset[] = [
  {
    id: 'default',
    name: 'Chuẩn cổng OU (Xanh – Đỏ)',
    subtitle: 'Xanh dương Lý thuyết • Đỏ Thực hành • Xanh ngọc Online',
    mode: 'default',
    courses: ['#16375B', '#16375B', '#16375B', '#16375B', '#16375B', '#16375B'],
    lab: '#9F1239',
    online: '#0F766E',
  },
  {
    id: 'multicolor',
    name: 'Đa sắc dịu mắt (6 màu)',
    subtitle: 'Phân màu riêng từng môn học theo 6 tông trầm dịu mắt',
    mode: 'custom',
    courses: ['#1B3B5A', '#184A45', '#36305E', '#2A4732', '#543B1B', '#522B42'],
    lab: '#881337',
    online: '#0F766E',
  },
  {
    id: 'minimal',
    name: 'Minimal Workspace',
    subtitle: 'Đơn sắc xám chì tối giản chuẩn monochrome',
    mode: 'custom',
    courses: ['#262E36', '#4A4E52', '#6C6D74', '#9DA3A7', '#B3B7BA', '#D3D1CE'],
    lab: '#090F15',
    online: '#E8E9EA',
  },
  {
    id: 'matcha',
    name: 'Matcha & Sage',
    subtitle: 'Xanh matcha dịu mắt, nhẹ nhàng',
    mode: 'custom',
    courses: ['#385240', '#52735B', '#73937A', '#9AB39D', '#C1D1BE', '#DDE7D9'],
    lab: '#1E2E23',
    online: '#EDF2EA',
  },
  {
    id: 'ocean',
    name: 'Ocean Slate',
    subtitle: 'Xanh biển đậm đến pastel sáng',
    mode: 'custom',
    courses: ['#163A5F', '#1D5687', '#2E7BB0', '#5B9FD1', '#91C2E6', '#C5E0F5'],
    lab: '#0D2137',
    online: '#E6F2FA',
  },
  {
    id: 'latte',
    name: 'Warm Latte',
    subtitle: 'Nâu cà phê & kem ấm áp',
    mode: 'custom',
    courses: ['#4F382B', '#755644', '#9C7862', '#BC9B85', '#D8C0AE', '#EDE0D6'],
    lab: '#2F1F17',
    online: '#F6EFEA',
  },
  {
    id: 'macaron',
    name: 'Pastel Macaron',
    subtitle: 'Tươi tắn, dễ phân biệt môn',
    mode: 'custom',
    courses: ['#6D597A', '#B56576', '#E56B6F', '#EAAC8B', '#84A59D', '#F2CC8F'],
    lab: '#355070',
    online: '#F4EDE8',
  },
  {
    id: 'nord',
    name: 'Nordic Frost',
    subtitle: 'Xám xanh Bắc Âu tối giản',
    mode: 'custom',
    courses: ['#2E3440', '#4C566A', '#5E81AC', '#81A1C1', '#88C0D0', '#A3BE8C'],
    lab: '#1E222A',
    online: '#ECEFF4',
  },
];

export const DEFAULT_TIMETABLE_PALETTE: TimetablePalette = {
  mode: 'default',
  presetId: 'default',
  courses: [...TIMETABLE_PALETTE_PRESETS[0].courses],
  lab: TIMETABLE_PALETTE_PRESETS[0].lab,
  online: TIMETABLE_PALETTE_PRESETS[0].online,
  perCourse: {},
};

export const PLANNER_PALETTE_STORAGE_KEY = 'ou-track-planner-palette-v1';

type PlannerPaletteListener = (palette: TimetablePalette) => void;
const plannerPaletteListeners = new Set<PlannerPaletteListener>();
let plannerPaletteStorageBound = false;

/**
 * Loads the independent palette used exclusively by Xếp ĐKMH (CoursePlannerPanel).
 * Always defaults to official OU Blue / Red / Teal regardless of TKB chính customization.
 */
export function loadPlannerPalette(): TimetablePalette {
  try {
    if (typeof localStorage === 'undefined') {
      return sanitizeTimetablePalette(DEFAULT_TIMETABLE_PALETTE);
    }
    const raw = localStorage.getItem(PLANNER_PALETTE_STORAGE_KEY);
    if (!raw) return sanitizeTimetablePalette(DEFAULT_TIMETABLE_PALETTE);
    return sanitizeTimetablePalette(JSON.parse(raw) as Partial<TimetablePalette>);
  } catch {
    return sanitizeTimetablePalette(DEFAULT_TIMETABLE_PALETTE);
  }
}

export function savePlannerPalette(
  palette: TimetablePalette,
  options?: { fromCloud?: boolean },
): TimetablePalette {
  const clean = sanitizeTimetablePalette(palette);
  const nextJson = JSON.stringify(clean);
  let changed = true;
  try {
    if (typeof localStorage !== 'undefined') {
      const prevJson = localStorage.getItem(PLANNER_PALETTE_STORAGE_KEY);
      changed = prevJson !== nextJson;
      if (changed) {
        localStorage.setItem(PLANNER_PALETTE_STORAGE_KEY, nextJson);
      }
    }
  } catch {
    // Ignore storage quota issues
  }
  if (changed && !options?.fromCloud) {
    touchExtrasSyncMeta('plannerPalette');
  }
  for (const fn of plannerPaletteListeners) fn(clean);
  return clean;
}

export function subscribePlannerPalette(fn: PlannerPaletteListener): () => void {
  if (typeof window !== 'undefined' && !plannerPaletteStorageBound) {
    plannerPaletteStorageBound = true;
    window.addEventListener('storage', (ev) => {
      if (ev.key !== PLANNER_PALETTE_STORAGE_KEY) return;
      const latest = loadPlannerPalette();
      for (const l of plannerPaletteListeners) l(latest);
    });
  }
  plannerPaletteListeners.add(fn);
  return () => {
    plannerPaletteListeners.delete(fn);
  };
}

/**
 * Normalizes any valid hex input ("#abc", "abc", "#1F2328", "1f2328") to uppercase "#RRGGBB".
 */
export function normalizeHexColor(raw: string): string | null {
  const cleaned = String(raw ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [r, g, b] = cleaned.split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`.toUpperCase();
  }
  return null;
}

export interface ParsedHexPaletteDetail {
  colors: string[];
  invalidTokens: string[];
  source: 'empty' | 'coolors' | 'colorhunt' | 'list';
}

/**
 * Strictly parses hex color lists, Coolors.co URLs, or ColorHunt.co URLs and reports
 * BOTH valid normalized `#RRGGBB` colors AND any invalid tokens so bad input is never silently ignored.
 */
export function parseHexPaletteDetailed(raw: string): ParsedHexPaletteDetail {
  const text = String(raw ?? '').trim();
  if (!text) return { colors: [], invalidTokens: [], source: 'empty' };

  // 1. Coolors.co palette URL (e.g. https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51)
  const coolorsUrlMatch = text.match(
    /coolors\.co\/(?:palette\/)?([^?\s#/]+)/i,
  );
  if (coolorsUrlMatch) {
    const rawSegs = coolorsUrlMatch[1].split('-').filter(Boolean);
    const colors: string[] = [];
    const invalidTokens: string[] = [];
    for (const seg of rawSegs) {
      if (/^[0-9a-fA-F]{6}$/.test(seg)) {
        const hex = `#${seg.toUpperCase()}`;
        if (!colors.includes(hex)) colors.push(hex);
      } else {
        invalidTokens.push(seg);
      }
    }
    return { colors, invalidTokens, source: 'coolors' };
  }

  // 2. ColorHunt.co palette URL (e.g. https://colorhunt.co/palette/222831393e4600adb5eeeeee)
  const colorHuntMatch = text.match(/colorhunt\.co\/palette\/([^?\s#/]+)/i);
  if (colorHuntMatch) {
    const slug = colorHuntMatch[1];
    if (/^[0-9a-fA-F]{6,}$/.test(slug) && slug.length % 6 === 0) {
      const colors: string[] = [];
      for (let i = 0; i < slug.length; i += 6) {
        const hex = `#${slug.slice(i, i + 6).toUpperCase()}`;
        if (!colors.includes(hex)) colors.push(hex);
      }
      return { colors, invalidTokens: [], source: 'colorhunt' };
    }
    return { colors: [], invalidTokens: [slug], source: 'colorhunt' };
  }

  // 3. Manual list: split on whitespace / commas / semicolons / pipes / slashes,
  //    and separate back-to-back hashes like "#385240#52735B" -> "#385240 #52735B"
  const separated = text
    .replace(/([0-9a-zA-Z])#/g, '$1 #')
    .replace(/[\[\]"'()]/g, ' ');
  const tokens = separated
    .split(/[\s,;|/]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const colors: string[] = [];
  const invalidTokens: string[] = [];

  for (const tok of tokens) {
    // Allow #RGB, #RRGGBB, or bare 6-char RRGGBB (require # for 3-char so words like "bad"/"add" fail!)
    const isExplicitHex = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(tok);
    const isBareSixHex = /^[0-9a-fA-F]{6}$/.test(tok);
    if (isExplicitHex || isBareSixHex) {
      const norm = normalizeHexColor(tok);
      if (norm && !colors.includes(norm)) {
        colors.push(norm);
      }
    } else {
      invalidTokens.push(tok);
    }
  }

  return { colors, invalidTokens, source: 'list' };
}

/**
 * Extracts valid hex color codes from text, comma/space lists, Coolors or ColorHunt URLs.
 */
export function parseHexPaletteString(raw: string): string[] {
  return parseHexPaletteDetailed(raw).colors;
}

function hexToRgb(hex: string): [number, number, number] {
  const norm = normalizeHexColor(hex) ?? '#4A4E52';
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  return [r, g, b];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Computes WCAG 2.1 relative luminance (0 = black, 1 = white).
 */
export function getRelativeLuminance(hex: string): number {
  const [r8, g8, b8] = hexToRgb(hex);
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r8) + 0.7152 * toLin(g8) + 0.0722 * toLin(b8);
}

/**
 * Returns crisp dark or pure white foreground text color based on background luminance.
 */
export function getContrastInk(hex: string): '#090F15' | '#FFFFFF' {
  return getRelativeLuminance(hex) > 0.32 ? '#090F15' : '#FFFFFF';
}

/**
 * Derives a tasteful contrasting border color for any custom hex fill.
 */
export function deriveBorderColor(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const lum = getRelativeLuminance(hex);
  if (lum > 0.32) {
    // Light background -> darken border by 20%
    return rgbToHex(r * 0.8, g * 0.8, b * 0.8);
  }
  // Dark background -> lighten border by 22%
  return rgbToHex(r + (255 - r) * 0.24, g + (255 - g) * 0.24, b + (255 - b) * 0.24);
}

export function sanitizeTimetablePalette(
  raw?: Partial<TimetablePalette> | null,
): TimetablePalette {
  const fallback = DEFAULT_TIMETABLE_PALETTE;
  if (!raw || typeof raw !== 'object') {
    return {
      ...fallback,
      courses: [...fallback.courses],
      perCourse: {},
    };
  }
  const courses: string[] = [];
  for (let i = 0; i < 6; i++) {
    const candidate = Array.isArray(raw.courses) ? raw.courses[i] : undefined;
    courses.push(normalizeHexColor(candidate ?? '') ?? fallback.courses[i]);
  }
  const perCourse: Record<string, string> = {};
  if (raw.perCourse && typeof raw.perCourse === 'object') {
    for (const [code, color] of Object.entries(raw.perCourse)) {
      const norm = normalizeHexColor(color);
      if (code.trim() && norm) perCourse[code.trim()] = norm;
    }
  }
  const safeMode = raw.mode === 'custom' ? 'custom' : 'default';
  const normalizedPresetId =
    safeMode === 'default'
      ? 'default'
      : typeof raw.presetId === 'string' && raw.presetId
        ? raw.presetId
        : 'custom';
  return {
    mode: safeMode,
    presetId: normalizedPresetId,
    courses,
    lab: normalizeHexColor(raw.lab ?? '') ?? fallback.lab,
    online: normalizeHexColor(raw.online ?? '') ?? fallback.online,
    perCourse,
  };
}

/**
 * Resolves the hex background color for a slot when custom mode or per-course override is active.
 * Returns null if default adaptive Light/Dark Minimal Workspace CSS classes should be used.
 */
export function resolveCustomSlotHex(
  palette: TimetablePalette | undefined,
  opts: { isOnline?: boolean; isLab?: boolean; courseIndex: number; courseCode?: string },
): string | null {
  const safe = sanitizeTimetablePalette(palette);
  const code = opts.courseCode?.trim();

  // Explicit per-course hex override ALWAYS takes priority when the user picked a color for that subject
  if (code && safe.perCourse?.[code]) {
    return safe.perCourse[code];
  }

  if (safe.mode !== 'custom') return null;

  if (opts.isLab) return safe.lab;
  if (opts.isOnline) return safe.online;
  return safe.courses[((opts.courseIndex % 6) + 6) % 6];
}

export function buildCustomSlotStyle(hex: string | null): CSSProperties | undefined {
  if (!hex) return undefined;
  return {
    backgroundColor: hex,
    border: `1.5px solid ${deriveBorderColor(hex)}`,
    color: getContrastInk(hex),
  };
}
