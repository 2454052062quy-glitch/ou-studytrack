import type { CampusPresetId, CustomScheduleHours } from '../types/models';

export interface PeriodSlot {
  start: string; // HH:mm
  end: string; // HH:mm
}

export interface CampusPreset {
  id: CampusPresetId;
  name: string;
  shortName: string;
  description: string;
  morningSummary: string;
  afternoonSummary: string;
  periods: Record<number, PeriodSlot>;
}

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

export const CAMPUS_PRESETS: Record<Exclude<CampusPresetId, 'custom'>, CampusPreset> = {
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

/**
 * Resolves exact start/end HH:mm strings for a class block given OU startPeriod + periodCount.
 */
export function resolvePeriodTimeRange(
  startPeriod: number,
  periodCount: number,
  presetId: CampusPresetId,
  customHours?: CustomScheduleHours,
): PeriodSlot {
  const safeCount = Math.max(1, periodCount);
  const endPeriod = startPeriod + safeCount - 1;

  if (presetId === 'custom') {
    const hours = customHours ?? DEFAULT_CUSTOM_HOURS;

    // Exact match for standard 5-period morning & afternoon blocks
    if (startPeriod === 1 && safeCount === 5) {
      return { start: hours.morningStart, end: hours.morningEnd };
    }
    if (startPeriod === 7 && safeCount === 5) {
      return { start: hours.afternoonStart, end: hours.afternoonEnd };
    }

    // Proportional interpolation within morning (1..5) or afternoon (7..11)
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
  }

  const preset =
    presetId === 'custom'
      ? CAMPUS_PRESETS.ly_thuong_kiet
      : CAMPUS_PRESETS[presetId];

  const firstSlot = preset.periods[startPeriod];
  const lastSlot = preset.periods[endPeriod];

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
