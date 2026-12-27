import type {
  CampusPresetId,
  ClassSession,
  CourseSummary,
  CustomCampus,
  CustomScheduleHours,
  ParsedOuExcelResult,
  SkippedExcelRow,
} from '../types/models';
import {
  matchCustomCampusByRoom,
  resolvePeriodTimeRange,
} from './campusPresets';

export interface ParseOuOptions {
  campusPreset: CampusPresetId;
  customHours?: CustomScheduleHours;
  customCampuses?: CustomCampus[];
  semesterKey?: string;
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function cellToNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const cleaned = cellToString(value).replace(',', '.');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseDayOfWeek(value: unknown): number | null {
  const raw = normalizeHeader(value);
  if (!raw) return null;
  if (raw === 'cn' || raw === 'chu nhat' || raw === '8') return 8;
  const num = Number(raw.replace(/^thu\s*/, ''));
  if (Number.isInteger(num) && num >= 2 && num <= 8) return num;
  return null;
}

function parseVnDate(raw: string): { year: number; month: number; day: number } | null {
  const match = raw.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  let year = Number(match[3]);
  if (year < 100) {
    year += 2000;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function parseDateRange(
  raw: string,
): {
  start: { year: number; month: number; day: number };
  end: { year: number; month: number; day: number };
} | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const parts = cleaned.split(/\s*(?:đến|den|->|–|-)\s*/i).filter(Boolean);
  if (parts.length === 1) {
    const single = parseVnDate(parts[0]);
    return single ? { start: single, end: single } : null;
  }
  if (parts.length >= 2) {
    const start = parseVnDate(parts[0]);
    const end = parseVnDate(parts[1]);
    if (start && end) return { start, end };
  }
  return null;
}

function formatYMD(dateUtc: Date): string {
  const y = dateUtc.getUTCFullYear();
  const m = String(dateUtc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateUtc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Expands a Vietnamese date range into concrete YYYY-MM-DD dates matching Vietnamese dayOfWeek (2=Mon..7=Sat, 8=Sun).
 */
function expandDatesForDayOfWeek(
  start: { year: number; month: number; day: number },
  end: { year: number; month: number; day: number },
  dayOfWeek: number,
): string[] {
  const targetJsDay = dayOfWeek === 8 ? 0 : dayOfWeek - 1; // Mon=1..Sat=6, Sun=0
  const startUtc = new Date(Date.UTC(start.year, start.month - 1, start.day));
  const endUtc = new Date(Date.UTC(end.year, end.month - 1, end.day));
  const dates: string[] = [];

  if (endUtc.getTime() < startUtc.getTime()) {
    return dates;
  }

  const cursor = new Date(startUtc.getTime());
  while (cursor.getTime() <= endUtc.getTime()) {
    if (cursor.getUTCDay() === targetJsDay) {
      dates.push(formatYMD(cursor));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  // Fallback for single-day entry if school portal had a minor weekday mismatch
  if (dates.length === 0 && startUtc.getTime() === endUtc.getTime()) {
    dates.push(formatYMD(startUtc));
  }

  return dates;
}

function inferSemesterKey(sessions: ClassSession[]): string {
  if (sessions.length === 0) {
    const now = new Date();
    return `${now.getFullYear()}`;
  }
  const sortedDates = sessions.map((s) => s.date).sort();
  const firstDate = sortedDates[0]; // YYYY-MM-DD
  const [yearStr, monthStr] = firstDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  // OU academic semester convention: HK1 (Sep-Jan), HK2 (Feb-May), HK3 (Jun-Aug)
  if (month >= 9 || month <= 1) {
    const academicYear = month === 1 ? year - 1 : year;
    return `${academicYear}1`;
  }
  if (month >= 2 && month <= 5) {
    return `${year - 1}2`;
  }
  return `${year - 1}3`;
}

function deterministicSessionId(
  semesterKey: string,
  courseCode: string,
  date: string,
  startPeriod: number,
  room: string,
): string {
  // Deterministic UUID-like v5-style hex string so re-importing the same Excel never creates duplicates
  const input = `${semesterKey}|${courseCode}|${date}|${startPeriod}|${room}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  let h3 = 0x9e3779b9;
  let h4 = 0x85ebca6b;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ ch, 2246822519);
    h4 = Math.imul(h4 ^ ch, 3266489917);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  const raw = `${hex(h1)}${hex(h2)}${hex(h3)}${hex(h4)}`;
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-4${raw.slice(13, 16)}-a${raw.slice(17, 20)}-${raw.slice(20, 32)}`;
}

interface ColumnMap {
  courseCode: number;
  courseName: number;
  groupCode: number;
  credits: number;
  className: number;
  dayOfWeek: number;
  startPeriod: number;
  periodCount: number;
  room: number;
  lecturer: number;
  dateRange: number;
}

function findHeaderRow(rows: unknown[][]): { headerIndex: number; cols: ColumnMap } | null {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const normalized = row.map(normalizeHeader);
    const courseCode = normalized.findIndex((c) => c === 'ma mh' || c.includes('ma mon'));
    const courseName = normalized.findIndex((c) => c.includes('ten mon'));
    const dayOfWeek = normalized.findIndex((c) => c === 'thu');
    const startPeriod = normalized.findIndex((c) => c.includes('tiet bat dau') || c === 'tiet bd');
    const periodCount = normalized.findIndex((c) => c.includes('so tiet'));
    const dateRange = normalized.findIndex((c) => c.includes('thoi gian'));

    if (courseCode !== -1 && courseName !== -1 && dayOfWeek !== -1 && startPeriod !== -1 && dateRange !== -1) {
      return {
        headerIndex: r,
        cols: {
          courseCode,
          courseName,
          groupCode: normalized.findIndex((c) => c.includes('nhom')),
          credits: normalized.findIndex((c) => c.includes('tin chi') || c === 'stc'),
          className: normalized.findIndex((c) => c === 'lop' || c.includes('ma lop')),
          dayOfWeek,
          startPeriod,
          periodCount: periodCount !== -1 ? periodCount : startPeriod + 1,
          room: normalized.findIndex((c) => c.includes('phong')),
          lecturer: normalized.findIndex((c) => c.includes('giang vien') || c === 'gv'),
          dateRange,
        },
      };
    }
  }
  return null;
}

/**
 * Pure parser for OU TKB rows (works in both Browser and Vitest Node tests).
 */
export function parseOuScheduleRows(
  rows: unknown[][],
  options: ParseOuOptions,
): ParsedOuExcelResult {
  const skippedRows: SkippedExcelRow[] = [];
  const warnings: string[] = [];

  const headerInfo = findHeaderRow(rows);
  if (!headerInfo) {
    throw new Error(
      'Không tìm thấy dòng tiêu đề chuẩn TKB OU (Mã MH, Tên môn học, Thứ, Tiết bắt đầu, Thời gian học).',
    );
  }

  const { headerIndex, cols } = headerInfo;
  const nowIso = new Date().toISOString();
  const rawSessions: Omit<ClassSession, 'id' | 'semesterKey'>[] = [];

  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row) || row.every((cell) => cellToString(cell) === '')) {
      continue;
    }

    const rowNumber = i + 1;
    const courseCode = cellToString(row[cols.courseCode]);
    const courseName = cellToString(row[cols.courseName]);
    const groupCode = cols.groupCode >= 0 ? cellToString(row[cols.groupCode]) : '';
    const credits = cols.credits >= 0 ? cellToNumber(row[cols.credits]) : 0;
    const className = cols.className >= 0 ? cellToString(row[cols.className]) : '';
    const dayOfWeek = parseDayOfWeek(row[cols.dayOfWeek]);
    const startPeriod = cellToNumber(row[cols.startPeriod]);
    const periodCount = cellToNumber(row[cols.periodCount]);
    const room = cols.room >= 0 ? cellToString(row[cols.room]) : '';
    const lecturer = cols.lecturer >= 0 ? cellToString(row[cols.lecturer]) : '';
    const dateRangeRaw = cellToString(row[cols.dateRange]);

    // Filter out non-schedule rows (e.g., _BHYT12T insurance fees or zero-period rows)
    if (
      courseCode.startsWith('_') ||
      dayOfWeek === null ||
      startPeriod <= 0 ||
      periodCount <= 0 ||
      !dateRangeRaw
    ) {
      skippedRows.push({
        rowNumber,
        courseCode: courseCode || '(Trống)',
        courseName: courseName || '(Không tên)',
        reason: courseCode.startsWith('_')
          ? 'Khoản mục không phải môn học (VD: BHYT)'
          : 'Không có lịch học (Thứ / Tiết / Thời gian trống)',
      });
      continue;
    }

    const parsedRange = parseDateRange(dateRangeRaw);
    if (!parsedRange) {
      skippedRows.push({
        rowNumber,
        courseCode,
        courseName,
        reason: `Không đọc được khoảng thời gian "${dateRangeRaw}"`,
      });
      warnings.push(`Dòng ${rowNumber} (${courseCode}): Định dạng thời gian lạ "${dateRangeRaw}".`);
      continue;
    }

    const expandedDates = expandDatesForDayOfWeek(
      parsedRange.start,
      parsedRange.end,
      dayOfWeek,
    );
    if (expandedDates.length === 0) {
      warnings.push(
        `Dòng ${rowNumber} (${courseCode}): Không có Thứ ${dayOfWeek} trong khoảng ${dateRangeRaw}.`,
      );
      continue;
    }

    const roomMatchedCampus = matchCustomCampusByRoom(room, options.customCampuses);
    const effectivePreset = roomMatchedCampus ? roomMatchedCampus.id : options.campusPreset;
    const timeRange = resolvePeriodTimeRange(
      startPeriod,
      periodCount,
      effectivePreset,
      options.customHours,
      options.customCampuses,
    );
    const isOnline = /online/i.test(room);

    for (const date of expandedDates) {
      rawSessions.push({
        courseCode,
        courseName,
        groupCode,
        credits,
        className,
        dayOfWeek,
        startPeriod,
        periodCount,
        date,
        startAt: `${date}T${timeRange.start}:00+07:00`,
        endAt: `${date}T${timeRange.end}:00+07:00`,
        room: room || 'Chưa xếp phòng',
        isOnline,
        lecturer,
        campusPreset: effectivePreset,
        googleEventId: null,
        gcalSyncStatus: 'pending',
        updatedAt: nowIso,
        deletedAt: null,
        dirty: true,
      });
    }
  }

  const tempForSemester = rawSessions.map((s) => ({ ...s, id: '', semesterKey: '' }));
  const semesterKey = options.semesterKey?.trim() || inferSemesterKey(tempForSemester);

  // Deduplicate by deterministic session ID
  const dedupMap = new Map<string, ClassSession>();
  for (const s of rawSessions) {
    const id = deterministicSessionId(
      semesterKey,
      s.courseCode,
      s.date,
      s.startPeriod,
      s.room,
    );
    dedupMap.set(id, {
      ...s,
      id,
      semesterKey,
    });
  }

  const sessions = Array.from(dedupMap.values()).sort((a, b) =>
    a.startAt.localeCompare(b.startAt),
  );

  // Build course summary
  const courseMap = new Map<string, CourseSummary>();
  for (const s of sessions) {
    const existing = courseMap.get(s.courseCode);
    if (!existing) {
      courseMap.set(s.courseCode, {
        courseCode: s.courseCode,
        courseName: s.courseName,
        credits: s.credits,
        className: s.className,
        lecturer: s.lecturer,
        totalSessions: 1,
        onlineSessions: s.isOnline ? 1 : 0,
        offlineSessions: s.isOnline ? 0 : 1,
      });
    } else {
      existing.totalSessions += 1;
      if (s.isOnline) existing.onlineSessions += 1;
      else existing.offlineSessions += 1;
    }
  }

  return {
    sessions,
    courses: Array.from(courseMap.values()).sort((a, b) =>
      a.courseCode.localeCompare(b.courseCode),
    ),
    skippedRows,
    warnings,
    semesterKey,
  };
}

/**
 * Reads an OU .xlsx File in the browser using read-excel-file/browser.
 */
export async function parseOuExcelFile(
  file: File,
  options: ParseOuOptions,
): Promise<ParsedOuExcelResult> {
  const { readSheet } = await import('read-excel-file/browser');
  const rows = await readSheet(file);
  return parseOuScheduleRows(rows as unknown[][], options);
}
