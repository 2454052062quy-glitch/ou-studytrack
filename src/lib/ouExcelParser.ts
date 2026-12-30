import type {
  CampusPresetId,
  ClassSession,
  CourseSummary,
  CustomCampus,
  CustomScheduleHours,
  ParsedOuExcelResult,
  ScheduleSemesterGroup,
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
  /** Per-group semester key overrides (keyed by ScheduleSemesterGroup.groupId) */
  groupSemesterOverrides?: Record<string, string>;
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
  // Validate actual calendar date (reject 31/02, etc.)
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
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

/**
 * Infers OU 5-digit semester key from a date range (without splitting HK1 across New Year Jan 1!).
 * OU convention:
 * - HK1: Sep..Jan (Dec–Jan range belongs to HK1 of the previous academic start year, e.g., 20261)
 * - HK2: Feb..May (e.g., Mar 2027 -> 20262)
 * - HK3: Jun..Aug (e.g., Jul 2026 -> 20253)
 */
export function inferSemesterKeyFromDateRange(startDateYmd: string, endDateYmd: string): {
  semesterKey: string;
  isJanuaryAmbiguous: boolean;
  reason: string;
} {
  const [sy, sm] = startDateYmd.split('-').map(Number);
  const [ey, em] = endDateYmd.split('-').map(Number);

  // Range starting in January (e.g. 12/01/27 - 26/01/27): could be tail of HK1 OR start of HK2 (T03)!
  if (sm === 1) {
    // If it extends into February or later, strongly suggests HK2; if confined to January, suggest HK1 but flag ambiguous!
    if (em >= 2 && ey === sy) {
      return {
        semesterKey: `${sy - 1}2`,
        isJanuaryAmbiguous: true,
        reason: `Bắt đầu tháng 1 và kéo sang tháng ${em} — gợi ý HK2 (có thể đổi nếu là lịch bù HK1)`,
      };
    }
    return {
      semesterKey: `${sy - 1}1`,
      isJanuaryAmbiguous: true,
      reason: 'Bắt đầu trong tháng 1 — có thể là cuối HK1 hoặc đầu HK2, hãy xác nhận lại học kỳ',
    };
  }

  if (sm >= 9) {
    return {
      semesterKey: `${sy}1`,
      isJanuaryAmbiguous: false,
      reason: `Lịch bắt đầu tháng ${sm}/${sy} (HK1)`,
    };
  }
  if (sm >= 2 && sm <= 5) {
    return {
      semesterKey: `${sy - 1}2`,
      isJanuaryAmbiguous: false,
      reason: `Lịch bắt đầu tháng ${sm}/${sy} (HK2)`,
    };
  }
  return {
    semesterKey: `${sy - 1}3`,
    isJanuaryAmbiguous: false,
    reason: `Lịch bắt đầu tháng ${sm}/${sy} (HK3)`,
  };
}

export function deterministicSessionId(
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
 * - Splits multi-semester files into separate semesterGroups (T02) without splitting HK1 across New Year!
 * - Flags January-starting schedules so user can confirm HK1 vs HK2 (T03)
 * - Returns empty semesterKey (`""`) and `hasRowErrors` when 0 valid sessions exist (T04)
 */
export function parseOuScheduleRows(
  rows: unknown[][],
  options: ParseOuOptions,
): ParsedOuExcelResult {
  const skippedRows: SkippedExcelRow[] = [];
  const warnings: string[] = [];
  let hasRowErrors = false;

  const headerInfo = findHeaderRow(rows);
  if (!headerInfo) {
    throw new Error(
      'Không tìm thấy dòng tiêu đề chuẩn TKB OU (Mã MH, Tên môn học, Thứ, Tiết bắt đầu, Thời gian học).',
    );
  }

  const { headerIndex, cols } = headerInfo;
  const nowIso = new Date().toISOString();

  interface RawSessionWithGroup {
    session: Omit<ClassSession, 'id' | 'semesterKey'>;
    suggestedSem: string;
    isJanuaryAmbiguous: boolean;
    reason: string;
  }

  const rawEntries: RawSessionWithGroup[] = [];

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
      hasRowErrors = true;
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
      hasRowErrors = true;
      skippedRows.push({
        rowNumber,
        courseCode,
        courseName,
        reason: `Không có Thứ ${dayOfWeek} hợp lệ trong khoảng "${dateRangeRaw}"`,
      });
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
    const rowSemInfo = inferSemesterKeyFromDateRange(
      expandedDates[0],
      expandedDates[expandedDates.length - 1],
    );

    for (const date of expandedDates) {
      rawEntries.push({
        session: {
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
        },
        suggestedSem: rowSemInfo.semesterKey,
        isJanuaryAmbiguous: rowSemInfo.isJanuaryAmbiguous,
        reason: rowSemInfo.reason,
      });
    }
  }

  // T04: Return empty semesterKey when 0 valid sessions parsed!
  if (rawEntries.length === 0) {
    return {
      sessions: [],
      courses: [],
      skippedRows,
      warnings,
      semesterKey: '',
      semesterGroups: [],
      hasRowErrors: hasRowErrors || skippedRows.length > 0,
    };
  }

  // Group entries by inferred semester cluster so multi-semester files (e.g., tkb12.xlsx) separate cleanly!
  // Note: When a single course spans Oct..Jan (like SAMPLE_OU_TKB_ROWS where ITEC2303 has Nov-Dec + 08/01/27),
  // keep the January tail attached to the same course's HK1 semester instead of fragmenting one course!
  const courseMainSem = new Map<string, string>();
  for (const entry of rawEntries) {
    if (!entry.isJanuaryAmbiguous) {
      const code = entry.session.courseCode.toUpperCase();
      const existing = courseMainSem.get(code);
      if (!existing || entry.suggestedSem < existing) {
        courseMainSem.set(code, entry.suggestedSem);
      }
    }
  }
  for (const entry of rawEntries) {
    if (entry.isJanuaryAmbiguous) {
      const mainSem = courseMainSem.get(entry.session.courseCode.toUpperCase());
      if (mainSem) {
        entry.suggestedSem = mainSem;
        entry.isJanuaryAmbiguous = false;
      }
    }
  }

  const groupBucketMap = new Map<
    string,
    {
      groupId: string;
      suggestedSem: string;
      dates: string[];
      courseCodes: Set<string>;
      count: number;
      isJanuaryAmbiguous: boolean;
      reason: string;
    }
  >();

  for (const entry of rawEntries) {
    const groupId = entry.suggestedSem;
    let bucket = groupBucketMap.get(groupId);
    if (!bucket) {
      bucket = {
        groupId,
        suggestedSem: entry.suggestedSem,
        dates: [],
        courseCodes: new Set(),
        count: 0,
        isJanuaryAmbiguous: entry.isJanuaryAmbiguous,
        reason: entry.reason,
      };
      groupBucketMap.set(groupId, bucket);
    }
    bucket.dates.push(entry.session.date);
    bucket.courseCodes.add(entry.session.courseCode);
    bucket.count += 1;
    if (entry.isJanuaryAmbiguous) bucket.isJanuaryAmbiguous = true;
  }

  const overrides = options.groupSemesterOverrides ?? {};
  const explicitGlobalSem = options.semesterKey?.trim() || '';

  // Deduplicate by deterministic session ID (using each group's resolved semesterKey!)
  const dedupMap = new Map<string, ClassSession>();
  for (const entry of rawEntries) {
    const resolvedSem =
      overrides[entry.suggestedSem]?.trim() ||
      explicitGlobalSem ||
      entry.suggestedSem;

    const id = deterministicSessionId(
      resolvedSem,
      entry.session.courseCode,
      entry.session.date,
      entry.session.startPeriod,
      entry.session.room,
    );
    dedupMap.set(id, {
      ...entry.session,
      id,
      semesterKey: resolvedSem,
    });
  }

  const sessions = Array.from(dedupMap.values()).sort((a, b) =>
    a.startAt.localeCompare(b.startAt),
  );

  // Build semesterGroups metadata (with deduplicated counts)
  const semesterGroups: ScheduleSemesterGroup[] = Array.from(groupBucketMap.values())
    .map((b) => {
      const sorted = [...b.dates].sort();
      const resolvedSem = overrides[b.groupId]?.trim() || explicitGlobalSem || b.suggestedSem;
      const dedupCount = sessions.filter(
        (s) => s.semesterKey === resolvedSem && b.courseCodes.has(s.courseCode),
      ).length;
      return {
        groupId: b.groupId,
        suggestedSemesterKey: resolvedSem,
        startDate: sorted[0],
        endDate: sorted[sorted.length - 1],
        courseCodes: Array.from(b.courseCodes).sort(),
        sessionCount: dedupCount,
        isJanuaryAmbiguous: b.isJanuaryAmbiguous,
        reason: b.reason,
      };
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  // Primary semesterKey = latest semester among imported groups (or single group)
  const distinctSemKeys = Array.from(new Set(sessions.map((s) => s.semesterKey))).sort();
  const primarySemesterKey = distinctSemKeys[distinctSemKeys.length - 1] ?? '';

  // Build course summary
  const courseMap = new Map<string, CourseSummary>();
  for (const s of sessions) {
    const key = `${s.semesterKey}|${s.courseCode}`;
    const existing = courseMap.get(key);
    if (!existing) {
      courseMap.set(key, {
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
    semesterKey: primarySemesterKey,
    semesterGroups,
    hasRowErrors,
  };
}

// ============================================================================
// Schedule Safe Merge Planner (T01 — Additive Merge Default, Scoped Replace)
// ============================================================================

export interface ScheduleMergePlan {
  mode: 'merge' | 'replace_semester';
  targetSemesters: string[];
  addedSessions: ClassSession[];
  updatedSessions: ClassSession[];
  unchangedSessions: ClassSession[];
  keptOtherSessions: ClassSession[];
  removedSessions: ClassSession[];
  sessionsToWrite: ClassSession[];
}

function isSameScheduleContent(a: ClassSession, b: ClassSession): boolean {
  return (
    a.semesterKey === b.semesterKey &&
    a.courseCode === b.courseCode &&
    a.courseName === b.courseName &&
    a.groupCode === b.groupCode &&
    a.credits === b.credits &&
    a.className === b.className &&
    a.dayOfWeek === b.dayOfWeek &&
    a.startPeriod === b.startPeriod &&
    a.periodCount === b.periodCount &&
    a.date === b.date &&
    a.startAt === b.startAt &&
    a.endAt === b.endAt &&
    a.room === b.room &&
    a.isOnline === b.isOnline &&
    a.lecturer === b.lecturer &&
    a.campusPreset === b.campusPreset
  );
}

export function buildSessionBusinessKey(
  s: Pick<ClassSession, 'semesterKey' | 'courseCode' | 'groupCode' | 'date' | 'startPeriod'>,
): string {
  return `${(s.semesterKey || '').trim()}|${(s.courseCode || '').trim().toUpperCase()}|${(s.groupCode || '').trim().toUpperCase()}|${s.date}|${s.startPeriod}`;
}

/**
 * Computes an exact merge plan between existing class sessions and incoming parsed sessions.
 * - Default `'merge'`: NEVER soft-deletes existing sessions absent from the incoming file (fixes T01!).
 * - Matches existing sessions by `id` OR canonical business key (preserving user-scoped Cloud UUIDs after sync!).
 * - Zero dirty writes when re-importing identical sessions (`tkb2` -> `tkb2lap`).
 * - `'replace_semester'`: strictly scoped to semesters present in `incomingSessions`.
 */
export function planScheduleMerge(
  existingSessions: ClassSession[],
  incomingSessions: ClassSession[],
  mode: 'merge' | 'replace_semester' = 'merge',
  nowIso = new Date().toISOString(),
): ScheduleMergePlan {
  const targetSemesters = Array.from(
    new Set(incomingSessions.map((s) => s.semesterKey).filter(Boolean)),
  ).sort();
  const targetSemSet = new Set(targetSemesters);

  const existingById = new Map<string, ClassSession>();
  const existingByBizKey = new Map<string, ClassSession>();
  for (const s of existingSessions) {
    existingById.set(s.id, s);
    const bk = buildSessionBusinessKey(s);
    const cur = existingByBizKey.get(bk);
    if (!cur || (cur.deletedAt && !s.deletedAt) || (cur.dirty && !s.dirty)) {
      existingByBizKey.set(bk, s);
    }
  }

  const matchedExistingIds = new Set<string>();
  const addedSessions: ClassSession[] = [];
  const updatedSessions: ClassSession[] = [];
  const unchangedSessions: ClassSession[] = [];
  const sessionsToWrite: ClassSession[] = [];

  for (const inc of incomingSessions) {
    const prev = existingById.get(inc.id) ?? existingByBizKey.get(buildSessionBusinessKey(inc));

    if (!prev || prev.deletedAt) {
      const targetId = prev?.id ?? inc.id;
      matchedExistingIds.add(targetId);
      const nextRec: ClassSession = {
        ...inc,
        id: targetId,
        googleEventId: prev?.googleEventId ?? null,
        gcalSyncStatus: 'pending',
        updatedAt: nowIso,
        deletedAt: null,
        dirty: true,
      };
      addedSessions.push(nextRec);
      sessionsToWrite.push(nextRec);
      continue;
    }

    matchedExistingIds.add(prev.id);
    if (isSameScheduleContent(prev, inc)) {
      unchangedSessions.push(prev);
      continue;
    }

    const timeOrRoomChanged =
      prev.startAt !== inc.startAt ||
      prev.endAt !== inc.endAt ||
      prev.room !== inc.room;

    const nextRec: ClassSession = {
      ...inc,
      id: prev.id,
      googleEventId: prev.googleEventId ?? null,
      gcalSyncStatus: timeOrRoomChanged ? 'pending' : prev.gcalSyncStatus,
      updatedAt: nowIso,
      deletedAt: null,
      dirty: true,
    };
    updatedSessions.push(nextRec);
    sessionsToWrite.push(nextRec);
  }

  const keptOtherSessions: ClassSession[] = [];
  const removedSessions: ClassSession[] = [];

  for (const prev of existingSessions) {
    if (prev.deletedAt || matchedExistingIds.has(prev.id)) continue;
    if (mode === 'replace_semester' && targetSemSet.has(prev.semesterKey)) {
      removedSessions.push(prev);
    } else {
      keptOtherSessions.push(prev);
    }
  }

  return {
    mode,
    targetSemesters,
    addedSessions,
    updatedSessions,
    unchangedSessions,
    keptOtherSessions,
    removedSessions,
    sessionsToWrite,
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
