import type {
  CampusPresetId,
  CustomCampus,
  CustomScheduleHours,
} from '../types/models';

export interface PeriodSlot {
  start: string; // HH:mm
  end: string; // HH:mm
}

export type BuiltInCampusId = 'nha_be' | 'ly_thuong_kiet';

export interface CampusPreset {
  id: BuiltInCampusId;
  name: string;
  shortName: string;
  description: string;
  morningSummary: string;
  afternoonSummary: string;
  periods: Record<number, PeriodSlot>;
}

export interface SuggestedCampusTemplate {
  name: string;
  roomPrefixes: string[];
  morningStart: string;
  morningEnd: string;
  afternoonStart: string;
  afternoonEnd: string;
}

/** Quick-fill templates for additional OU campuses so students can add them with 1 tap */
export const OU_EXTRA_CAMPUS_SUGGESTIONS: SuggestedCampusTemplate[] = [
  {
    name: '97 Võ Văn Tần',
    roomPrefixes: ['VTT'],
    morningStart: '07:00',
    morningEnd: '11:30',
    afternoonStart: '13:00',
    afternoonEnd: '17:30',
  },
  {
    name: '35–37 Hồ Hảo Hớn',
    roomPrefixes: ['HH', 'HHH'],
    morningStart: '07:00',
    morningEnd: '11:30',
    afternoonStart: '13:00',
    afternoonEnd: '17:30',
  },
  {
    name: '02 Mai Thị Lựu',
    roomPrefixes: ['ML', 'MLA', 'MLB'],
    morningStart: '07:00',
    morningEnd: '11:30',
    afternoonStart: '13:00',
    afternoonEnd: '17:30',
  },
  {
    name: '371 Nguyễn Kiệm / Võ Thị Sáu',
    roomPrefixes: ['VTS', 'NK'],
    morningStart: '07:00',
    morningEnd: '11:30',
    afternoonStart: '13:00',
    afternoonEnd: '17:30',
  },
  {
    name: 'CS Long Bình Tân (Đồng Nai)',
    roomPrefixes: ['LBT', 'DN'],
    morningStart: '07:30',
    morningEnd: '11:50',
    afternoonStart: '13:00',
    afternoonEnd: '17:30',
  },
];

const AFTERNOON_AND_EVENING_PERIODS: Record<number, PeriodSlot> = {
  6: { start: '12:00', end: '12:50' },
  // Chiều Tiết 7-11: chính xác 13:00 - 17:30 (có giải lao 20 phút giữa tiết 8 & 9)
  7: { start: '13:00', end: '13:50' },
  8: { start: '13:50', end: '14:40' },
  9: { start: '15:00', end: '15:50' },
  10: { start: '15:50', end: '16:40' },
  11: { start: '16:40', end: '17:30' },
  // Tối (nếu có môn buổi tối)
  12: { start: '17:45', end: '18:35' },
  13: { start: '18:35', end: '19:25' },
  14: { start: '19:35', end: '20:25' },
  15: { start: '20:25', end: '21:15' },
  16: { start: '21:15', end: '22:05' },
};

export const CAMPUS_PRESETS: Record<BuiltInCampusId, CampusPreset> = {
  nha_be: {
    id: 'nha_be',
    name: 'Cơ sở Nhà Bè (Nhơn Đức)',
    shortName: 'Nhà Bè',
    description: 'Tiết 1–5: 07:30 – 11:50 • Tiết 7–11: 13:00 – 17:30',
    morningSummary: '07:30 – 11:50',
    afternoonSummary: '13:00 – 17:30',
    periods: {
      // Sáng Tiết 1-5: chính xác 07:30 - 11:50 (50p/tiết + 10p giải lao)
      1: { start: '07:30', end: '08:20' },
      2: { start: '08:20', end: '09:10' },
      3: { start: '09:20', end: '10:10' },
      4: { start: '10:10', end: '11:00' },
      5: { start: '11:00', end: '11:50' },
      ...AFTERNOON_AND_EVENING_PERIODS,
    },
  },
  ly_thuong_kiet: {
    id: 'ly_thuong_kiet',
    name: '283 Lý Thường Kiệt (Nội thành)',
    shortName: '283 Lý Thường Kiệt',
    description: 'Tiết 1–5: 07:00 – 11:30 • Tiết 7–11: 13:00 – 17:30',
    morningSummary: '07:00 – 11:30',
    afternoonSummary: '13:00 – 17:30',
    periods: {
      // Sáng Tiết 1-5: chính xác 07:00 - 11:30 (50p/tiết + 20p giải lao)
      1: { start: '07:00', end: '07:50' },
      2: { start: '07:50', end: '08:40' },
      3: { start: '09:00', end: '09:50' },
      4: { start: '09:50', end: '10:40' },
      5: { start: '10:40', end: '11:30' },
      ...AFTERNOON_AND_EVENING_PERIODS,
    },
  },
};

export const DEFAULT_CUSTOM_HOURS: CustomScheduleHours = {
  morningStart: '07:00',
  morningEnd: '11:30',
  afternoonStart: '13:00',
  afternoonEnd: '17:30',
};

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function sanitizeCustomCampuses(raw: unknown): CustomCampus[] {
  if (!Array.isArray(raw)) return [];
  const list: CustomCampus[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CustomCampus>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : '';
    if (!id || !name) continue;
    const prefixes = Array.isArray(obj.roomPrefixes)
      ? obj.roomPrefixes
          .map((p) => String(p).trim().toUpperCase())
          .filter(Boolean)
      : [];
    list.push({
      id,
      name,
      roomPrefixes: prefixes.length > 0 ? prefixes : undefined,
      morningStart: typeof obj.morningStart === 'string' && obj.morningStart ? obj.morningStart : '07:00',
      morningEnd: typeof obj.morningEnd === 'string' && obj.morningEnd ? obj.morningEnd : '11:30',
      afternoonStart: typeof obj.afternoonStart === 'string' && obj.afternoonStart ? obj.afternoonStart : '13:00',
      afternoonEnd: typeof obj.afternoonEnd === 'string' && obj.afternoonEnd ? obj.afternoonEnd : '17:30',
    });
  }
  return list;
}

/**
 * Matches a room code (e.g. "VTT.301", "MLA.12") against user-configured custom campus prefixes.
 * Returns the matched CustomCampus (longest prefix wins) or undefined.
 */
export function matchCustomCampusByRoom(
  room: string,
  customCampuses?: CustomCampus[],
): CustomCampus | undefined {
  if (!room || !customCampuses || customCampuses.length === 0) return undefined;
  const upperRoom = room.trim().toUpperCase();
  if (!upperRoom) return undefined;

  let best: { campus: CustomCampus; len: number } | null = null;
  for (const campus of customCampuses) {
    if (!campus.roomPrefixes || campus.roomPrefixes.length === 0) continue;
    for (const rawPref of campus.roomPrefixes) {
      const pref = rawPref.trim().toUpperCase();
      if (!pref) continue;
      if (upperRoom.startsWith(pref)) {
        if (!best || pref.length > best.len) {
          best = { campus, len: pref.length };
        }
      }
    }
  }
  return best?.campus;
}

function resolveCustomHoursRange(
  startPeriod: number,
  safeCount: number,
  endPeriod: number,
  hours: CustomScheduleHours,
): PeriodSlot | null {
  if (startPeriod === 1 && safeCount === 5) {
    return { start: hours.morningStart, end: hours.morningEnd };
  }
  if (startPeriod === 7 && safeCount === 5) {
    return { start: hours.afternoonStart, end: hours.afternoonEnd };
  }

  if (startPeriod >= 1 && endPeriod <= 5) {
    const mStart = hhmmToMinutes(hours.morningStart);
    const mEnd = hhmmToMinutes(hours.morningEnd);
    const perPeriod = (mEnd - mStart) / 5;
    return {
      start: minutesToHHMM(mStart + (startPeriod - 1) * perPeriod),
      end: minutesToHHMM(mStart + endPeriod * perPeriod),
    };
  }

  if (startPeriod >= 7 && endPeriod <= 11) {
    const aStart = hhmmToMinutes(hours.afternoonStart);
    const aEnd = hhmmToMinutes(hours.afternoonEnd);
    const perPeriod = (aEnd - aStart) / 5;
    return {
      start: minutesToHHMM(aStart + (startPeriod - 7) * perPeriod),
      end: minutesToHHMM(aStart + (endPeriod - 6) * perPeriod),
    };
  }

  return null;
}

/**
 * Resolves exact start/end HH:mm strings for a class block given OU startPeriod + periodCount.
 * Supports built-in presets ('nha_be', 'ly_thuong_kiet'), legacy 'custom', AND user-added CustomCampus IDs.
 */
export function resolvePeriodTimeRange(
  startPeriod: number,
  periodCount: number,
  presetId: CampusPresetId,
  customHours?: CustomScheduleHours,
  customCampuses?: CustomCampus[],
): PeriodSlot {
  const safeCount = Math.max(1, periodCount);
  const endPeriod = startPeriod + safeCount - 1;

  // 1. User-added custom campus ID
  const matchedCustomCampus =
    presetId !== 'nha_be' && presetId !== 'ly_thuong_kiet' && presetId !== 'custom'
      ? customCampuses?.find((c) => c.id === presetId)
      : undefined;

  if (matchedCustomCampus) {
    const resolved = resolveCustomHoursRange(
      startPeriod,
      safeCount,
      endPeriod,
      matchedCustomCampus,
    );
    if (resolved) return resolved;
  }

  // 2. Legacy generic 'custom' hours
  if (presetId === 'custom') {
    const resolved = resolveCustomHoursRange(
      startPeriod,
      safeCount,
      endPeriod,
      customHours ?? DEFAULT_CUSTOM_HOURS,
    );
    if (resolved) return resolved;
  }

  const builtIn: CampusPreset =
    presetId === 'nha_be'
      ? CAMPUS_PRESETS.nha_be
      : CAMPUS_PRESETS.ly_thuong_kiet;

  const firstSlot = builtIn.periods[startPeriod];
  const lastSlot = builtIn.periods[endPeriod];

  if (firstSlot && lastSlot) {
    return { start: firstSlot.start, end: lastSlot.end };
  }

  // Fallback for out-of-range periods: 50 minutes per period from start
  const fallbackStartMin = firstSlot
    ? hhmmToMinutes(firstSlot.start)
    : 7 * 60 + Math.max(0, startPeriod - 1) * 50;
  return {
    start: minutesToHHMM(fallbackStartMin),
    end: minutesToHHMM(fallbackStartMin + safeCount * 50),
  };
}
