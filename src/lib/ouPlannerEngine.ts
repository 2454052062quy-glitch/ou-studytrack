import type { GradeRecord } from '../types/models';
import { isGradeExcludedFromGpa } from './ouTranscriptParser';

export type OuCampusId =
  | 'nha_be'
  | 'vo_van_tan'
  | 'vo_thi_sau'
  | 'mai_thi_luu'
  | 'trung_tam'
  | 'online'
  | 'other';

export interface PlannerSessionPattern {
  dayOfWeek: number; // 2=Mon .. 7=Sat, 8=Sun
  startPeriod: number;
  periodCount: number;
  room: string;
  campus: OuCampusId;
  isOnline: boolean;
  meetUrl: string;
  lecturer: string;
  dateRangeRaw: string;
  dates: string[]; // Concrete YYYY-MM-DD dates expanded from dateRangeRaw
}

export interface PlannerCourseGroup {
  /** Stable unique key: `${courseCode}|${groupCode}` */
  id: string;
  courseCode: string;
  courseName: string;
  groupCode: string;
  credits: number;
  className: string;
  lecturers: string[];
  campuses: OuCampusId[];
  hasLab: boolean;
  hasOnline: boolean;
  patterns: PlannerSessionPattern[];
  /** Concrete date -> period bitmask (bit p = period p, 1..16) for ultra-fast exact conflict checks */
  dateMasks: Record<string, number>;
  /** Concrete date -> list of physical campuses visited on that date */
  dateCampuses: Record<string, OuCampusId[]>;
  /** Concrete date -> morning/afternoon physical campuses */
  halfDayCampuses: Record<string, OuCampusId[]>;
  /** Weekday (2..8) -> union period bitmask across all dates */
  weekdayMasks: Record<number, number>;
  firstDate: string;
  lastDate: string;
}

export type CourseComponentRole = 'single' | 'lt' | 'th';

export interface CourseGroupStructureInfo {
  groupId: string;
  courseCode: string;
  groupCode: string;
  role: CourseComponentRole;
  courseHasSplitLtTh: boolean;
  parentGroupId: string | null;
  parentGroupCode: string | null;
  childGroupIds: string[];
  isMissingCompanion: boolean;
}

export interface CourseRegistrationUnit {
  /** Stable key: `${courseCode}|${groupCode}` or `${courseCode}|${lt}+${th}` */
  id: string;
  courseCode: string;
  courseName: string;
  credits: number;
  groups: PlannerCourseGroup[];
  ltGroup: PlannerCourseGroup | null;
  thGroup: PlannerCourseGroup | null;
  isPairedLtTh: boolean;
  lecturers: string[];
  campuses: OuCampusId[];
  dateMasks: Record<string, number>;
  dateCampuses: Record<string, OuCampusId[]>;
  halfDayCampuses: Record<string, OuCampusId[]>;
  weekdayMasks: Record<number, number>;
  totalSessions: number;
  totalPeriods: number;
  eveningSessionCount: number;
  hasInternalConflict: boolean;
}

export interface PlannerCourseCatalogItem {
  courseCode: string;
  courseName: string;
  credits: number;
  groups: PlannerCourseGroup[];
  hasSplitLtTh: boolean;
  validUnitCount: number;
}

export interface SkippedCatalogRow {
  rowNumber: number;
  courseCode: string;
  groupCode: string;
  reason: string;
}

export interface CatalogSemesterSpan {
  firstDate: string;
  lastDate: string;
  spanDays: number;
  termKey: string;
  termLabel: string;
}

export interface ParsedCatalogResult {
  groups: PlannerCourseGroup[];
  skippedCount: number;
  skippedRows: SkippedCatalogRow[];
  semesterSpan: CatalogSemesterSpan | null;
  sourceLabel: string;
}

export interface CourseRequirement {
  courseCode: string;
  preferredLecturer: string; // '' = any
  pinnedGroupId: string; // '' = any
}

export type PlannerSortMode =
  | 'most_days_off'
  | 'earliest_end'
  | 'latest_start'
  | 'fewest_gaps';

export type PlannerHalfDayMode =
  | 'any'
  | 'morning_free'
  | 'afternoon_free'
  | 'no_evening';

export type PlannerCampusMode =
  | 'any'
  | 'one_campus_per_day'
  | 'one_campus_per_halfday'
  | 'only_nha_be'
  | 'only_trung_tam'
  | 'only_vo_van_tan'
  | 'only_vo_thi_sau'
  | 'only_mai_thi_luu';

export interface PlannerFilterConfig {
  /** Set of `"${dayOfWeek}|${period}"` blocked slots */
  busySlots: string[];
  /** Group IDs explicitly excluded by user */
  excludedGroupIds: string[];
  /** Max gap periods between classes on the same day (null = unlimited; lunch period 6 excluded) */
  maxGapPeriods: number | null;
  halfDayMode: PlannerHalfDayMode;
  campusMode: PlannerCampusMode;
  sortMode: PlannerSortMode;
}

export interface ConflictDateEntry {
  date: string; // YYYY-MM-DD
  dayOfWeek: number; // 2..8
  periods: number[];
}

export interface GroupConflictDetail {
  groupA: PlannerCourseGroup;
  groupB: PlannerCourseGroup;
  roleA: CourseComponentRole;
  roleB: CourseComponentRole;
  firstDate: string;
  firstDayOfWeek: number;
  firstOverlappingPeriods: number[];
  allDates: ConflictDateEntry[];
  totalConflictCount: number;
  description: string;
}

export interface MissingCompanionIssue {
  courseCode: string;
  courseName: string;
  selectedGroup: PlannerCourseGroup;
  missingRole: 'lt' | 'th' | 'mismatch';
  suggestedGroups: PlannerCourseGroup[];
  message: string;
}

export interface PlanMetrics {
  courseCount: number;
  groupCount: number;
  totalCredits: number;
  totalSessions: number;
  totalPeriods: number;
  studyDatesCount: number;
  eveningSessionCount: number;
}

export interface PlanReadinessReport extends PlanMetrics {
  conflicts: GroupConflictDetail[];
  missingCompanions: MissingCompanionIssue[];
  isConflictFree: boolean;
  isComplete: boolean;
  isReadyToRegister: boolean;
}

export interface GeneratedScheduleOption {
  id: string;
  groups: PlannerCourseGroup[];
  units: CourseRegistrationUnit[];
  courseCount: number;
  groupCount: number;
  totalCredits: number;
  totalSessions: number;
  totalPeriods: number;
  studyDatesCount: number;
  eveningSessionCount: number;
  studyWeekdays: number[]; // distinct weekdays 2..8 that have at least 1 class
  daysOffCount: number; // 7 - studyWeekdays.length
  maxGap: number;
  avgEndPeriod: number;
  avgStartPeriod: number;
  campusSwitchDays: number;
  score: number;
}

export interface SolveSchedulesOutput {
  results: GeneratedScheduleOption[];
  totalValidFound: number;
  truncated: boolean;
  /** If 0 results, explains which constraint or exact pair conflict blocked solutions */
  hint: string | null;
  conflictDiagnostics: GroupConflictDetail[];
}

export interface CatalogRoomDiff {
  date: string;
  periods: string;
  oldRoom: string;
  newRoom: string;
}

export interface CatalogGroupChange {
  groupId: string;
  courseCode: string;
  courseName: string;
  groupCode: string;
  changeTypes: ('room_changed' | 'schedule_changed' | 'dates_extended' | 'cross_semester')[];
  summary: string;
  before: {
    rooms: string[];
    sessionCount: number;
    dateRange: string;
  };
  after: {
    rooms: string[];
    sessionCount: number;
    dateRange: string;
  };
  roomDiffs: CatalogRoomDiff[];
  previousGroup: PlannerCourseGroup;
  incomingGroup: PlannerCourseGroup;
}

export interface CatalogMergeAnalysis {
  hasIssues: boolean;
  semesterMismatch: {
    existingSpan: CatalogSemesterSpan;
    incomingSpan: CatalogSemesterSpan;
    gapDays: number;
    message: string;
  } | null;
  groupChanges: CatalogGroupChange[];
  exactDuplicateIds: string[];
  newGroupIds: string[];
}

export type CourseGradeAdvisoryStatus =
  | 'maxed'
  | 'failed_not_passed'
  | 'passed_after_retake'
  | 'improvable';

export interface CourseGradeAdvisory {
  courseCode: string;
  status: CourseGradeAdvisoryStatus;
  effectiveLetter: string;
  effectiveScore4: number;
  hadPriorFail: boolean;
  attemptCount: number;
  /** Empty string when status === 'maxed' (already reached 4.0) */
  badgeLabel: string;
}

export const OU_CAMPUS_LABELS: Record<OuCampusId, string> = {
  nha_be: 'CS Nhà Bè',
  trung_tam: 'CS Lý Thường Kiệt',
  vo_van_tan: '97 Võ Văn Tần',
  vo_thi_sau: '35–37 Hồ Hảo Hớn',
  mai_thi_luu: 'Mai Thị Lựu',
  online: 'Online',
  other: 'Cơ sở khác',
};

export const DEFAULT_PLANNER_FILTERS: PlannerFilterConfig = {
  busySlots: [],
  excludedGroupIds: [],
  maxGapPeriods: null,
  halfDayMode: 'any',
  campusMode: 'any',
  sortMode: 'most_days_off',
};

const DAY_NAMES_VI: Record<number, string> = {
  2: 'Thứ 2',
  3: 'Thứ 3',
  4: 'Thứ 4',
  5: 'Thứ 5',
  6: 'Thứ 6',
  7: 'Thứ 7',
  8: 'Chủ Nhật',
};

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

function cellStr(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).normalize('NFC').trim();
}

function cellNum(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const cleaned = cellStr(value).replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseDayOfWeek(value: unknown): number | null {
  const raw = normalizeText(value);
  if (!raw) return null;
  if (raw === 'cn' || raw === 'chu nhat' || raw === '8') return 8;
  const n = Number(raw.replace(/^thu\s*/, ''));
  return Number.isInteger(n) && n >= 2 && n <= 8 ? n : null;
}

function parseVnDate(raw: string): { year: number; month: number; day: number } | null {
  const match = raw.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  let year = Number(match[3]);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function formatYmdUtc(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatYmdToVnFull(ymd: string): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return d && m && y ? `${d}/${m}/${y}` : ymd;
}

function formatYmdToVnShort(ymd: string): string {
  if (!ymd) return '';
  const [, m, d] = ymd.split('-');
  return d && m ? `${d}/${m}` : ymd;
}

function ymdToDayOfWeek(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return 2;
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return jsDay === 0 ? 8 : jsDay + 1;
}

function diffDaysYmd(a: string, b: string): number {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  const ta = Date.UTC(ya, ma - 1, da);
  const tb = Date.UTC(yb, mb - 1, db);
  return Math.round((tb - ta) / 86400000);
}

export function formatPeriodList(periods: number[]): string {
  if (periods.length === 0) return '';
  const sorted = [...periods].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
  return `Tiết ${ranges.join(', ')}`;
}

export function formatGroupRoleLabel(
  group: PlannerCourseGroup,
  role: CourseComponentRole,
): string {
  if (role === 'lt') return `${group.courseCode} (LT ${group.groupCode})`;
  if (role === 'th') return `${group.courseCode} (TH ${group.groupCode})`;
  return `${group.courseCode} (${group.groupCode})`;
}

function expandDatesForWeekday(dateRangeRaw: string, dayOfWeek: number): string[] {
  const cleaned = dateRangeRaw.trim();
  if (!cleaned) return [];
  const parts = cleaned.split(/\s*(?:đến|den|->|–|-)\s*/i).filter(Boolean);
  const start = parseVnDate(parts[0] ?? '');
  const end = parseVnDate(parts[1] ?? parts[0] ?? '');
  if (!start || !end) return [];

  const targetJsDay = dayOfWeek === 8 ? 0 : dayOfWeek - 1;
  const startUtc = new Date(Date.UTC(start.year, start.month - 1, start.day));
  const endUtc = new Date(Date.UTC(end.year, end.month - 1, end.day));
  if (endUtc.getTime() < startUtc.getTime()) return [];

  const dates: string[] = [];
  const cursor = new Date(startUtc.getTime());
  while (cursor.getTime() <= endUtc.getTime()) {
    if (cursor.getUTCDay() === targetJsDay) {
      dates.push(formatYmdUtc(cursor));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  if (dates.length === 0 && startUtc.getTime() === endUtc.getTime()) {
    dates.push(formatYmdUtc(startUtc));
  }
  return dates;
}

export function extractRoomAndMeet(rawRoom: string): {
  room: string;
  meetUrl: string;
  isOnline: boolean;
  campus: OuCampusId;
} {
  const trimmed = rawRoom.trim();
  const urlMatch = trimmed.match(/https?:\/\/\S+/i);
  const meetUrl = urlMatch ? urlMatch[0].replace(/[),.;]+$/, '') : '';
  const roomClean = trimmed.replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim();
  const up = roomClean.toUpperCase();

  const isOnline =
    up.includes('ONLINE') || up.includes('LMS') || Boolean(meetUrl);

  let campus: OuCampusId = 'other';
  if (isOnline) {
    campus = 'online';
  } else if (/^(NB\.|NBC|NBS|NHABE)/.test(up)) {
    campus = 'nha_be';
  } else if (/^(VTT|VVT)/.test(up)) {
    campus = 'vo_van_tan';
  } else if (/^(VTS|HHH)/.test(up)) {
    campus = 'vo_thi_sau';
  } else if (/^ML/.test(up)) {
    campus = 'mai_thi_luu';
  } else if (/^(A\.|B\.|C\.|LTK|NK|CS1|CS2|PM|P\.)/.test(up)) {
    campus = 'trung_tam';
  }

  return {
    room: roomClean || (isOnline ? 'ONLINE' : 'Chưa xếp phòng'),
    meetUrl,
    isOnline,
    campus,
  };
}

function periodBitmask(startPeriod: number, periodCount: number): number {
  let mask = 0;
  const end = Math.min(16, startPeriod + periodCount - 1);
  for (let p = Math.max(1, startPeriod); p <= end; p++) {
    mask |= 1 << p;
  }
  return mask;
}

function patternIsLabRoom(pat: PlannerSessionPattern): boolean {
  return (
    !pat.isOnline &&
    (/\.?PM[A-Z0-9]*/i.test(pat.room) || pat.room.toUpperCase().includes('LAB'))
  );
}

function finalizeGroup(
  courseCode: string,
  courseName: string,
  groupCode: string,
  credits: number,
  className: string,
  patterns: PlannerSessionPattern[],
): PlannerCourseGroup {
  const dateMasks: Record<string, number> = {};
  const dateCampusesSet: Record<string, Set<OuCampusId>> = {};
  const halfDaySet: Record<string, Set<OuCampusId>> = {};
  const weekdayMasks: Record<number, number> = {};
  const lecturersSet = new Set<string>();
  const campusesSet = new Set<OuCampusId>();
  let hasLab = false;
  let hasOnline = false;
  let firstDate = '';
  let lastDate = '';

  // Deduplicate identical pattern entries (in case overlapping Excel files are merged)
  const uniquePatterns: PlannerSessionPattern[] = [];
  const seenPat = new Set<string>();

  for (const pat of patterns) {
    const patKey = `${pat.dayOfWeek}|${pat.startPeriod}|${pat.periodCount}|${pat.room.toUpperCase()}|${pat.dateRangeRaw}`;
    if (seenPat.has(patKey)) continue;
    seenPat.add(patKey);
    uniquePatterns.push(pat);

    if (pat.lecturer) lecturersSet.add(pat.lecturer);
    campusesSet.add(pat.campus);
    if (pat.isOnline) hasOnline = true;
    if (patternIsLabRoom(pat)) {
      hasLab = true;
    }

    const mask = periodBitmask(pat.startPeriod, pat.periodCount);
    weekdayMasks[pat.dayOfWeek] = (weekdayMasks[pat.dayOfWeek] ?? 0) | mask;

    const halfKeySuffix =
      pat.startPeriod <= 5 ? 'AM' : pat.startPeriod <= 11 ? 'PM' : 'EV';

    for (const d of pat.dates) {
      dateMasks[d] = (dateMasks[d] ?? 0) | mask;
      if (!firstDate || d < firstDate) firstDate = d;
      if (!lastDate || d > lastDate) lastDate = d;

      if (!pat.isOnline && pat.campus !== 'online') {
        if (!dateCampusesSet[d]) dateCampusesSet[d] = new Set();
        dateCampusesSet[d].add(pat.campus);

        const hdKey = `${d}|${halfKeySuffix}`;
        if (!halfDaySet[hdKey]) halfDaySet[hdKey] = new Set();
        halfDaySet[hdKey].add(pat.campus);
      }
    }
  }

  const dateCampuses: Record<string, OuCampusId[]> = {};
  for (const [d, s] of Object.entries(dateCampusesSet)) {
    dateCampuses[d] = Array.from(s);
  }
  const halfDayCampuses: Record<string, OuCampusId[]> = {};
  for (const [k, s] of Object.entries(halfDaySet)) {
    halfDayCampuses[k] = Array.from(s);
  }

  return {
    id: `${courseCode}|${groupCode}`,
    courseCode,
    courseName,
    groupCode,
    credits,
    className,
    lecturers: Array.from(lecturersSet),
    campuses: Array.from(campusesSet),
    hasLab,
    hasOnline,
    patterns: uniquePatterns,
    dateMasks,
    dateCampuses,
    halfDayCampuses,
    weekdayMasks,
    firstDate,
    lastDate,
  };
}

/**
 * Infers academic term & date range span from any catalog or subset of groups.
 */
export function inferSemesterSpan(
  groups: PlannerCourseGroup[],
): CatalogSemesterSpan | null {
  let firstDate = '';
  let lastDate = '';
  for (const g of groups) {
    if (g.firstDate && (!firstDate || g.firstDate < firstDate)) {
      firstDate = g.firstDate;
    }
    if (g.lastDate && (!lastDate || g.lastDate > lastDate)) {
      lastDate = g.lastDate;
    }
  }
  if (!firstDate || !lastDate) return null;

  const [yStart, mStart] = firstDate.split('-').map(Number);
  let termKey = `${yStart}-HK`;
  let termName = `Năm ${yStart}`;
  if (mStart >= 1 && mStart <= 5) {
    termKey = `${yStart - 1}-${yStart}-HK2`;
    termName = `HK2 ${yStart - 1}–${yStart}`;
  } else if (mStart >= 6 && mStart <= 8) {
    termKey = `${yStart - 1}-${yStart}-HK3`;
    termName = `HK3/Hè ${yStart - 1}–${yStart}`;
  } else {
    termKey = `${yStart}-${yStart + 1}-HK1`;
    termName = `HK1 ${yStart}–${yStart + 1}`;
  }

  const spanDays = Math.max(0, diffDaysYmd(firstDate, lastDate));
  const termLabel = `${termName} (${formatYmdToVnShort(firstDate)}–${formatYmdToVnShort(lastDate)})`;
  return { firstDate, lastDate, spanDays, termKey, termLabel };
}

/**
 * Pure parser for ANY of the 5 OU "Thời khóa biểu dạng học kỳ" Excel exports:
 * - Thời khóa biểu khoa quản lý sinh viên
 * - Thời khóa biểu môn học
 * - Thời khóa biểu lớp xếp TKB / lớp sinh viên
 * - Thời khóa biểu cá nhân
 */
export function parseOuCatalogRows(
  rows: unknown[][],
  sourceLabel = 'Excel OU',
): ParsedCatalogResult {
  let headerIdx = -1;
  let colCode = -1;
  let colName = -1;
  let colGroup = -1;
  let colCredits = -1;
  let colClass = -1;
  let colDay = -1;
  let colStart = -1;
  let colCount = -1;
  let colRoom = -1;
  let colLecturer = -1;
  let colDateRange = -1;

  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const norm = row.map(normalizeText);
    const cCode = norm.findIndex((c) => c === 'ma mh' || c.includes('ma mon'));
    const cName = norm.findIndex((c) => c.includes('ten mon'));
    const cDay = norm.findIndex((c) => c === 'thu');
    const cStart = norm.findIndex((c) => c.includes('tiet bat dau') || c === 'tiet bd');
    const cDate = norm.findIndex((c) => c.includes('thoi gian'));

    if (cCode !== -1 && cName !== -1 && cDay !== -1 && cStart !== -1 && cDate !== -1) {
      headerIdx = r;
      colCode = cCode;
      colName = cName;
      colGroup = norm.findIndex((c) => c.includes('nhom'));
      colCredits = norm.findIndex((c) => c.includes('tin chi') || c === 'stc');
      colClass = norm.findIndex((c) => c === 'lop' || c.includes('ma lop'));
      colDay = cDay;
      colStart = cStart;
      colCount = norm.findIndex((c) => c.includes('so tiet'));
      if (colCount === -1) colCount = cStart + 1;
      colRoom = norm.findIndex((c) => c.includes('phong'));
      colLecturer = norm.findIndex((c) => c.includes('giang vien') || c === 'gv');
      colDateRange = cDate;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      'Không tìm thấy dòng tiêu đề chuẩn TKB OU (Mã MH, Tên môn học, Nhóm tổ, Thứ, Tiết bắt đầu, Thời gian học).',
    );
  }

  let carryCode = '';
  let carryName = '';
  let carryGroup = '';
  let carryCredits = 0;
  let carryClass = '';
  let skippedCount = 0;
  const skippedRows: SkippedCatalogRow[] = [];

  const groupBuckets = new Map<
    string,
    {
      courseCode: string;
      courseName: string;
      groupCode: string;
      credits: number;
      className: string;
      patterns: PlannerSessionPattern[];
    }
  >();

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || row.every((c) => cellStr(c) === '')) continue;

    const rawCode = cellStr(row[colCode]);
    const rawName = cellStr(row[colName]);
    const rawGroup = colGroup !== -1 ? cellStr(row[colGroup]) : '';
    const rawCredits = colCredits !== -1 ? cellNum(row[colCredits]) : 0;
    const rawClass = colClass !== -1 ? cellStr(row[colClass]) : '';

    if (rawCode) {
      carryCode = rawCode.toUpperCase();
      carryName = rawName || carryName;
      carryGroup = rawGroup || '01';
      carryCredits = rawCredits > 0 ? rawCredits : 0;
      carryClass = rawClass;
    } else if (rawGroup && rawGroup !== carryGroup) {
      carryGroup = rawGroup;
      if (rawCredits > 0) carryCredits = rawCredits;
      if (rawClass) carryClass = rawClass;
    }

    const courseCode = carryCode;
    const courseName = carryName;
    const groupCode = carryGroup || '01';
    const credits = carryCredits;

    if (!courseCode || courseCode.startsWith('_') || courseCode.startsWith('TEST')) {
      skippedCount++;
      skippedRows.push({
        rowNumber: r + 1,
        courseCode: courseCode || '(trống)',
        groupCode,
        reason: 'Mã môn thử nghiệm hoặc không hợp lệ',
      });
      continue;
    }

    const dayOfWeek = parseDayOfWeek(row[colDay]);
    const startPeriod = Math.round(cellNum(row[colStart]));
    const periodCount = Math.round(cellNum(row[colCount]));
    const dateRangeRaw = cellStr(row[colDateRange]);

    if (!dayOfWeek || startPeriod <= 0 || periodCount <= 0 || !dateRangeRaw) {
      skippedCount++;
      const missingParts: string[] = [];
      if (!dayOfWeek) missingParts.push('Thứ');
      if (startPeriod <= 0 || periodCount <= 0) missingParts.push('Tiết học');
      if (!dateRangeRaw) missingParts.push('Thời gian học');
      skippedRows.push({
        rowNumber: r + 1,
        courseCode,
        groupCode,
        reason: `Thiếu ${missingParts.join(', ')}`,
      });
      continue;
    }

    const dates = expandDatesForWeekday(dateRangeRaw, dayOfWeek);
    if (dates.length === 0) {
      skippedCount++;
      skippedRows.push({
        rowNumber: r + 1,
        courseCode,
        groupCode,
        reason: `Thời gian học không khớp ${DAY_NAMES_VI[dayOfWeek] ?? `Thứ ${dayOfWeek}`} (${dateRangeRaw})`,
      });
      continue;
    }

    const rawRoom = colRoom !== -1 ? cellStr(row[colRoom]) : '';
    const lecturer = colLecturer !== -1 ? cellStr(row[colLecturer]) : '';
    const { room, meetUrl, isOnline, campus } = extractRoomAndMeet(rawRoom);

    const key = `${courseCode}|${groupCode}`;
    let bucket = groupBuckets.get(key);
    if (!bucket) {
      bucket = {
        courseCode,
        courseName,
        groupCode,
        credits: credits > 0 ? credits : 3,
        className: carryClass,
        patterns: [],
      };
      groupBuckets.set(key, bucket);
    }

    bucket.patterns.push({
      dayOfWeek,
      startPeriod,
      periodCount,
      room,
      campus,
      isOnline,
      meetUrl,
      lecturer,
      dateRangeRaw,
      dates,
    });
  }

  const groups: PlannerCourseGroup[] = [];
  for (const b of groupBuckets.values()) {
    groups.push(
      finalizeGroup(
        b.courseCode,
        b.courseName,
        b.groupCode,
        b.credits,
        b.className,
        b.patterns,
      ),
    );
  }

  groups.sort(
    (a, b) =>
      a.courseCode.localeCompare(b.courseCode) ||
      a.groupCode.localeCompare(b.groupCode),
  );

  return {
    groups,
    skippedCount,
    skippedRows,
    semesterSpan: inferSemesterSpan(groups),
    sourceLabel,
  };
}

export async function parseOuCatalogExcelFile(file: File): Promise<ParsedCatalogResult> {
  const { readSheet } = await import('read-excel-file/browser');
  const rows = await readSheet(file);
  return parseOuCatalogRows(rows as unknown[][], file.name);
}

/**
 * Extracts the parent Theory (LT) group code from an OU Practice (TH) group code.
 * Generic across all OU majors, cohorts, and semesters:
 *   IM2402-01 -> IM2402
 *   IT2401-02 -> IT2401
 *   01-01     -> 01
 *   KT2501-TH1 -> KT2501
 */
export function parsePracticeParentGroupCode(groupCode: string): string | null {
  const trimmed = groupCode.trim();
  const match = trimmed.match(/^(.+?)-(?:(\d{1,2})|(TH\d{1,2}))$/i);
  if (!match) return null;
  const base = match[1].trim();
  return base.length > 0 ? base : null;
}

/**
 * Generic OU LT/TH structure analyzer across all courses in a catalog.
 *
 * Rules (zero course-prefix hardcoding):
 * 1. Within each courseCode, a group `G-XX` whose parent `G` ALSO exists in the same course
 *    forms a mandatory Split LT + TH pair (`G` = LT, `G-XX` = TH).
 * 2. If `G` is missing from the catalog, but >= 2 sibling shifts (`G-01`, `G-02`, ...) share the
 *    same base `G`, the course is STILL recognized as Split LT + TH with missing companion LT `G`.
 * 3. Courses without split links (e.g., standalone `BADM2304|IM2402`, or already-combined
 *    single-group `ITEC2303|IM2402-01` where no parent `IM2402` or sibling `-02` exists)
 *    are classified as `'single'` (1 selectable registration group).
 */
export function analyzeCourseGroupStructures(
  catalogGroups: PlannerCourseGroup[],
): Map<string, CourseGroupStructureInfo> {
  const result = new Map<string, CourseGroupStructureInfo>();
  const byCourse = new Map<string, PlannerCourseGroup[]>();

  for (const g of catalogGroups) {
    const list = byCourse.get(g.courseCode) ?? [];
    list.push(g);
    byCourse.set(g.courseCode, list);
  }

  for (const [courseCode, groups] of byCourse.entries()) {
    const byCodeUpper = new Map<string, PlannerCourseGroup>();
    for (const g of groups) {
      byCodeUpper.set(g.groupCode.toUpperCase(), g);
    }

    const childrenByParentUpper = new Map<string, PlannerCourseGroup[]>();
    const parsedParentUpperByGroupId = new Map<string, string>();
    let hasDirectParentChildLink = false;

    for (const g of groups) {
      const parentRaw = parsePracticeParentGroupCode(g.groupCode);
      if (!parentRaw) continue;
      const parentUpper = parentRaw.toUpperCase();
      parsedParentUpperByGroupId.set(g.id, parentUpper);
      const bucket = childrenByParentUpper.get(parentUpper) ?? [];
      bucket.push(g);
      childrenByParentUpper.set(parentUpper, bucket);
      if (byCodeUpper.has(parentUpper)) {
        hasDirectParentChildLink = true;
      }
    }

    let hasMultipleSiblingShifts = false;
    for (const kids of childrenByParentUpper.values()) {
      if (kids.length >= 2) {
        hasMultipleSiblingShifts = true;
        break;
      }
    }

    const courseHasSplitLtTh = hasDirectParentChildLink || hasMultipleSiblingShifts;

    if (!courseHasSplitLtTh) {
      for (const g of groups) {
        result.set(g.id, {
          groupId: g.id,
          courseCode,
          groupCode: g.groupCode,
          role: 'single',
          courseHasSplitLtTh: false,
          parentGroupId: null,
          parentGroupCode: null,
          childGroupIds: [],
          isMissingCompanion: false,
        });
      }
      continue;
    }

    for (const g of groups) {
      const codeUpper = g.groupCode.toUpperCase();
      const parentUpper = parsedParentUpperByGroupId.get(g.id);

      if (parentUpper) {
        const parentGroup = byCodeUpper.get(parentUpper) ?? null;
        const parentCodeRaw = parsePracticeParentGroupCode(g.groupCode);
        result.set(g.id, {
          groupId: g.id,
          courseCode,
          groupCode: g.groupCode,
          role: 'th',
          courseHasSplitLtTh: true,
          parentGroupId: parentGroup ? parentGroup.id : null,
          parentGroupCode: parentGroup ? parentGroup.groupCode : parentCodeRaw,
          childGroupIds: [],
          isMissingCompanion: !parentGroup,
        });
        continue;
      }

      const children = (childrenByParentUpper.get(codeUpper) ?? []).sort((a, b) =>
        a.groupCode.localeCompare(b.groupCode),
      );

      if (children.length > 0) {
        result.set(g.id, {
          groupId: g.id,
          courseCode,
          groupCode: g.groupCode,
          role: 'lt',
          courseHasSplitLtTh: true,
          parentGroupId: null,
          parentGroupCode: null,
          childGroupIds: children.map((c) => c.id),
          isMissingCompanion: false,
        });
      } else {
        // Group without dash-suffix inside a split LT+TH course that has no child TH yet.
        // If it already combines both lecture/non-lab AND lab sessions, treat as standalone;
        // otherwise mark as LT missing its mandatory TH companion.
        const hasNonLab = g.patterns.some((p) => !patternIsLabRoom(p));
        const selfContained = g.hasLab && hasNonLab;
        result.set(g.id, {
          groupId: g.id,
          courseCode,
          groupCode: g.groupCode,
          role: selfContained ? 'single' : 'lt',
          courseHasSplitLtTh: !selfContained,
          parentGroupId: null,
          parentGroupCode: null,
          childGroupIds: [],
          isMissingCompanion: !selfContained,
        });
      }
    }
  }

  return result;
}

export function countGroupMetrics(groups: PlannerCourseGroup[]): PlanMetrics {
  const creditsByCourse = new Map<string, number>();
  const distinctDates = new Set<string>();
  let totalSessions = 0;
  let totalPeriods = 0;
  let eveningSessionCount = 0;

  for (const g of groups) {
    if (!creditsByCourse.has(g.courseCode)) {
      creditsByCourse.set(g.courseCode, g.credits);
    }
    for (const pat of g.patterns) {
      const count = pat.dates.length;
      totalSessions += count;
      totalPeriods += count * pat.periodCount;
      if (pat.startPeriod + pat.periodCount - 1 >= 12) {
        eveningSessionCount += count;
      }
      for (const d of pat.dates) {
        distinctDates.add(d);
      }
    }
  }

  let totalCredits = 0;
  for (const tc of creditsByCourse.values()) {
    totalCredits += tc;
  }

  return {
    courseCount: creditsByCourse.size,
    groupCount: groups.length,
    totalCredits,
    totalSessions,
    totalPeriods,
    studyDatesCount: distinctDates.size,
    eveningSessionCount,
  };
}

function buildRegistrationUnit(
  ltGroup: PlannerCourseGroup | null,
  thGroup: PlannerCourseGroup | null,
  singleGroup: PlannerCourseGroup | null,
): CourseRegistrationUnit {
  const groups = singleGroup
    ? [singleGroup]
    : [ltGroup, thGroup].filter((g): g is PlannerCourseGroup => Boolean(g));
  const primary = groups[0];

  const dateMasks: Record<string, number> = {};
  const dateCampusesSet: Record<string, Set<OuCampusId>> = {};
  const halfDaySet: Record<string, Set<OuCampusId>> = {};
  const weekdayMasks: Record<number, number> = {};
  const lecturersSet = new Set<string>();
  const campusesSet = new Set<OuCampusId>();

  let hasInternalConflict = false;
  if (ltGroup && thGroup) {
    hasInternalConflict = findFirstConflict(ltGroup, thGroup) !== null;
  }

  for (const g of groups) {
    for (const lec of g.lecturers) {
      if (lec) lecturersSet.add(lec);
    }
    for (const c of g.campuses) {
      campusesSet.add(c);
    }
    for (const [d, mask] of Object.entries(g.dateMasks)) {
      dateMasks[d] = (dateMasks[d] ?? 0) | mask;
    }
    for (const [w, mask] of Object.entries(g.weekdayMasks)) {
      const wn = Number(w);
      weekdayMasks[wn] = (weekdayMasks[wn] ?? 0) | mask;
    }
    for (const [d, list] of Object.entries(g.dateCampuses)) {
      if (!dateCampusesSet[d]) dateCampusesSet[d] = new Set();
      for (const c of list) dateCampusesSet[d].add(c);
    }
    for (const [k, list] of Object.entries(g.halfDayCampuses)) {
      if (!halfDaySet[k]) halfDaySet[k] = new Set();
      for (const c of list) halfDaySet[k].add(c);
    }
  }

  const dateCampuses: Record<string, OuCampusId[]> = {};
  for (const [d, s] of Object.entries(dateCampusesSet)) {
    dateCampuses[d] = Array.from(s);
  }
  const halfDayCampuses: Record<string, OuCampusId[]> = {};
  for (const [k, s] of Object.entries(halfDaySet)) {
    halfDayCampuses[k] = Array.from(s);
  }

  const metrics = countGroupMetrics(groups);

  return {
    id:
      ltGroup && thGroup
        ? `${primary.courseCode}|${ltGroup.groupCode}+${thGroup.groupCode}`
        : primary.id,
    courseCode: primary.courseCode,
    courseName: primary.courseName,
    credits: primary.credits,
    groups,
    ltGroup,
    thGroup,
    isPairedLtTh: Boolean(ltGroup && thGroup),
    lecturers: Array.from(lecturersSet),
    campuses: Array.from(campusesSet),
    dateMasks,
    dateCampuses,
    halfDayCampuses,
    weekdayMasks,
    totalSessions: metrics.totalSessions,
    totalPeriods: metrics.totalPeriods,
    eveningSessionCount: metrics.eveningSessionCount,
    hasInternalConflict,
  };
}

/**
 * Builds all valid registration units for a single courseCode:
 * - Single-component course -> 1 unit per group
 * - Split LT+TH course -> 1 unit per valid (LT, matching TH) pair
 */
export function buildCourseRegistrationUnits(
  catalogGroups: PlannerCourseGroup[],
  courseCode: string,
  structureMap?: Map<string, CourseGroupStructureInfo>,
): {
  units: CourseRegistrationUnit[];
  hasSplitLtTh: boolean;
  orphanGroups: PlannerCourseGroup[];
} {
  const structures = structureMap ?? analyzeCourseGroupStructures(catalogGroups);
  const courseGroups = catalogGroups.filter((g) => g.courseCode === courseCode);
  const groupById = new Map(courseGroups.map((g) => [g.id, g]));

  const units: CourseRegistrationUnit[] = [];
  const orphanGroups: PlannerCourseGroup[] = [];
  let hasSplitLtTh = false;

  for (const g of courseGroups) {
    const info = structures.get(g.id);
    if (!info || info.role === 'single') {
      units.push(buildRegistrationUnit(null, null, g));
      continue;
    }

    hasSplitLtTh = true;

    if (info.role === 'lt') {
      if (info.childGroupIds.length === 0) {
        orphanGroups.push(g);
      } else {
        for (const childId of info.childGroupIds) {
          const child = groupById.get(childId);
          if (child) {
            units.push(buildRegistrationUnit(g, child, null));
          }
        }
      }
    } else if (info.role === 'th' && !info.parentGroupId) {
      orphanGroups.push(g);
    }
  }

  units.sort((a, b) => a.id.localeCompare(b.id));
  return { units, hasSplitLtTh, orphanGroups };
}

function getPatternSignature(pat: PlannerSessionPattern): string {
  return `${pat.dayOfWeek}|${pat.startPeriod}|${pat.periodCount}|${pat.room.toUpperCase()}|${pat.dateRangeRaw}`;
}

function getGroupRooms(g: PlannerCourseGroup): string[] {
  return Array.from(new Set(g.patterns.map((p) => p.room))).sort();
}

function getGroupSessionCount(g: PlannerCourseGroup): number {
  return g.patterns.reduce((sum, p) => sum + p.dates.length, 0);
}

/**
 * Analyzes an incoming catalog against the existing catalog BEFORE merging
 * so cross-semester imports and room/schedule edits are surfaced for comparison
 * instead of silently mixing rooms or stretching a group into another semester.
 */
export function analyzeCatalogMerge(
  existing: PlannerCourseGroup[],
  incoming: PlannerCourseGroup[],
): CatalogMergeAnalysis {
  if (existing.length === 0 || incoming.length === 0) {
    return {
      hasIssues: false,
      semesterMismatch: null,
      groupChanges: [],
      exactDuplicateIds: [],
      newGroupIds: incoming.map((g) => g.id),
    };
  }

  const existingSpan = inferSemesterSpan(existing);
  const incomingSpan = inferSemesterSpan(incoming);
  let semesterMismatch: CatalogMergeAnalysis['semesterMismatch'] = null;

  if (existingSpan && incomingSpan) {
    const disjointAfter = incomingSpan.firstDate > existingSpan.lastDate;
    const disjointBefore = incomingSpan.lastDate < existingSpan.firstDate;
    const gapDays = disjointAfter
      ? diffDaysYmd(existingSpan.lastDate, incomingSpan.firstDate)
      : disjointBefore
        ? diffDaysYmd(incomingSpan.lastDate, existingSpan.firstDate)
        : 0;

    if (
      (gapDays > 45) ||
      (existingSpan.termKey !== incomingSpan.termKey && gapDays > 21)
    ) {
      semesterMismatch = {
        existingSpan,
        incomingSpan,
        gapDays,
        message: `File mới có khoảng ngày ${formatYmdToVnFull(incomingSpan.firstDate)}–${formatYmdToVnFull(incomingSpan.lastDate)} (${incomingSpan.termLabel}), lệch ${gapDays} ngày so với kho hiện tại (${existingSpan.termLabel}).`,
      };
    }
  }

  const existingMap = new Map(existing.map((g) => [g.id, g]));
  const groupChanges: CatalogGroupChange[] = [];
  const exactDuplicateIds: string[] = [];
  const newGroupIds: string[] = [];

  for (const inc of incoming) {
    const prev = existingMap.get(inc.id);
    if (!prev) {
      newGroupIds.push(inc.id);
      continue;
    }

    const prevSigSet = new Set(prev.patterns.map(getPatternSignature));
    const allIncomingAlreadyPresent = inc.patterns.every((p) =>
      prevSigSet.has(getPatternSignature(p)),
    );
    if (allIncomingAlreadyPresent) {
      exactDuplicateIds.push(inc.id);
      continue;
    }

    // Check same-date overlapping-period room or time changes
    const roomDiffs: CatalogRoomDiff[] = [];
    const seenDiff = new Set<string>();
    const changeTypes = new Set<CatalogGroupChange['changeTypes'][number]>();

    for (const incPat of inc.patterns) {
      const incMask = periodBitmask(incPat.startPeriod, incPat.periodCount);
      for (const prevPat of prev.patterns) {
        const prevMask = periodBitmask(prevPat.startPeriod, prevPat.periodCount);
        const overlapMask = incMask & prevMask;
        if (overlapMask === 0) continue;

        const prevDatesSet = new Set(prevPat.dates);
        for (const d of incPat.dates) {
          if (!prevDatesSet.has(d)) continue;
          if (incPat.room.toUpperCase() !== prevPat.room.toUpperCase()) {
            const periods: number[] = [];
            for (let p = 1; p <= 16; p++) {
              if (overlapMask & (1 << p)) periods.push(p);
            }
            const diffKey = `${d}|${prevPat.room}|${incPat.room}`;
            if (!seenDiff.has(diffKey)) {
              seenDiff.add(diffKey);
              roomDiffs.push({
                date: d,
                periods: formatPeriodList(periods),
                oldRoom: prevPat.room,
                newRoom: incPat.room,
              });
            }
            changeTypes.add('room_changed');
          } else if (
            incPat.startPeriod !== prevPat.startPeriod ||
            incPat.periodCount !== prevPat.periodCount
          ) {
            changeTypes.add('schedule_changed');
          }
        }
      }
    }

    // Check date extension / cross-semester jump for this specific group
    if (prev.lastDate && inc.firstDate && diffDaysYmd(prev.lastDate, inc.firstDate) > 45) {
      changeTypes.add('cross_semester');
      changeTypes.add('dates_extended');
    } else if (
      prev.firstDate &&
      inc.lastDate &&
      diffDaysYmd(inc.lastDate, prev.firstDate) > 45
    ) {
      changeTypes.add('cross_semester');
      changeTypes.add('dates_extended');
    } else if (
      (prev.lastDate && inc.lastDate && inc.lastDate > prev.lastDate) ||
      (prev.firstDate && inc.firstDate && inc.firstDate < prev.firstDate)
    ) {
      changeTypes.add('dates_extended');
    }

    if (changeTypes.size === 0) {
      changeTypes.add('schedule_changed');
    }

    const parts: string[] = [];
    if (roomDiffs.length > 0) {
      const first = roomDiffs[0];
      parts.push(
        `Đổi phòng ${first.oldRoom} → ${first.newRoom} (${formatYmdToVnFull(first.date)}, ${first.periods}${roomDiffs.length > 1 ? ` và ${roomDiffs.length - 1} buổi khác` : ''})`,
      );
    }
    if (changeTypes.has('cross_semester')) {
      parts.push(
        `Khác học kỳ / lệch dài ngày (${formatYmdToVnFull(prev.firstDate)}–${formatYmdToVnFull(prev.lastDate)} vs ${formatYmdToVnFull(inc.firstDate)}–${formatYmdToVnFull(inc.lastDate)})`,
      );
    } else if (changeTypes.has('dates_extended')) {
      parts.push(
        `Thay đổi số buổi / khoảng ngày (${getGroupSessionCount(prev)} buổi → ${getGroupSessionCount(inc)} buổi trong file mới)`,
      );
    } else if (changeTypes.has('schedule_changed')) {
      parts.push('Thay đổi khung giờ / lịch học của nhóm');
    }

    groupChanges.push({
      groupId: inc.id,
      courseCode: inc.courseCode,
      courseName: inc.courseName || prev.courseName,
      groupCode: inc.groupCode,
      changeTypes: Array.from(changeTypes),
      summary: parts.join('; '),
      before: {
        rooms: getGroupRooms(prev),
        sessionCount: getGroupSessionCount(prev),
        dateRange: `${formatYmdToVnFull(prev.firstDate)}–${formatYmdToVnFull(prev.lastDate)}`,
      },
      after: {
        rooms: getGroupRooms(inc),
        sessionCount: getGroupSessionCount(inc),
        dateRange: `${formatYmdToVnFull(inc.firstDate)}–${formatYmdToVnFull(inc.lastDate)}`,
      },
      roomDiffs,
      previousGroup: prev,
      incomingGroup: inc,
    });
  }

  return {
    hasIssues: Boolean(semesterMismatch) || groupChanges.length > 0,
    semesterMismatch,
    groupChanges,
    exactDuplicateIds,
    newGroupIds,
  };
}

export type CatalogMergeStrategy =
  | 'append_non_conflicting'
  | 'replace_changed'
  | 'keep_existing'
  | 'replace_all';

/**
 * Merges newly imported groups into an existing catalog with explicit conflict strategy.
 * - 'append_non_conflicting' (default): appends new patterns only when they don't overwrite a room
 *   on the same date & overlapping period; if a room changed on the same date+period, keeps latest
 *   or use analyzeCatalogMerge() first to prompt the user.
 * - 'replace_changed': replaces any matching (courseCode, groupCode) cleanly with the incoming group.
 * - 'keep_existing': only adds brand-new group IDs, leaving existing groups untouched.
 * - 'replace_all': starts a fresh catalog from incoming groups (used when switching to a new semester).
 */
export function mergeCatalogGroups(
  existing: PlannerCourseGroup[],
  incoming: PlannerCourseGroup[],
  strategy: CatalogMergeStrategy = 'append_non_conflicting',
): PlannerCourseGroup[] {
  if (strategy === 'replace_all') {
    return [...incoming].sort(
      (a, b) =>
        a.courseCode.localeCompare(b.courseCode) ||
        a.groupCode.localeCompare(b.groupCode),
    );
  }

  const map = new Map<string, PlannerCourseGroup>();
  for (const g of existing) {
    map.set(g.id, g);
  }
  for (const inc of incoming) {
    const prev = map.get(inc.id);
    if (!prev) {
      map.set(inc.id, inc);
      continue;
    }

    if (strategy === 'keep_existing') {
      continue;
    }

    if (strategy === 'replace_changed') {
      map.set(inc.id, inc);
      continue;
    }

    // append_non_conflicting: never silently mix two different rooms on the exact same date+period
    const prevSigSet = new Set(prev.patterns.map(getPatternSignature));
    const hasExactSameRoomCollision = inc.patterns.some((incPat) => {
      const incMask = periodBitmask(incPat.startPeriod, incPat.periodCount);
      return prev.patterns.some((prevPat) => {
        const prevMask = periodBitmask(prevPat.startPeriod, prevPat.periodCount);
        if ((incMask & prevMask) === 0) return false;
        const prevDateSet = new Set(prevPat.dates);
        const sameDate = incPat.dates.some((d) => prevDateSet.has(d));
        return sameDate && incPat.room.toUpperCase() !== prevPat.room.toUpperCase();
      });
    });

    if (hasExactSameRoomCollision) {
      // Do not keep both old and new rooms simultaneously on the same date!
      map.set(inc.id, inc);
    } else if (inc.patterns.every((p) => prevSigSet.has(getPatternSignature(p)))) {
      // Exact duplicate — keep prev as-is
      map.set(inc.id, prev);
    } else {
      map.set(
        inc.id,
        finalizeGroup(
          inc.courseCode,
          inc.courseName || prev.courseName,
          inc.groupCode,
          inc.credits || prev.credits,
          inc.className || prev.className,
          [...prev.patterns, ...inc.patterns],
        ),
      );
    }
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      a.courseCode.localeCompare(b.courseCode) ||
      a.groupCode.localeCompare(b.groupCode),
  );
}

export function groupCatalogByCourse(
  groups: PlannerCourseGroup[],
): PlannerCourseCatalogItem[] {
  const structures = analyzeCourseGroupStructures(groups);
  const map = new Map<string, PlannerCourseCatalogItem>();
  for (const g of groups) {
    let item = map.get(g.courseCode);
    if (!item) {
      item = {
        courseCode: g.courseCode,
        courseName: g.courseName,
        credits: g.credits,
        groups: [],
        hasSplitLtTh: false,
        validUnitCount: 0,
      };
      map.set(g.courseCode, item);
    }
    item.groups.push(g);
  }
  for (const item of map.values()) {
    const built = buildCourseRegistrationUnits(groups, item.courseCode, structures);
    item.hasSplitLtTh = built.hasSplitLtTh;
    item.validUnitCount = built.units.length;
  }
  return Array.from(map.values()).sort((a, b) =>
    a.courseCode.localeCompare(b.courseCode),
  );
}

/**
 * Returns the set of courseCodes that genuinely have at least 2 internally conflict-free
 * registration units in the loaded catalog (so 1/1 single-group courses and 1/1 LT+TH pairs
 * never display a dead "Đổi nhóm" button).
 */
export function getSwappableCourseCodes(
  groups: PlannerCourseGroup[],
  structureMap?: Map<string, CourseGroupStructureInfo>,
): Set<string> {
  const structures = structureMap ?? analyzeCourseGroupStructures(groups);
  const distinctCodes = new Set(groups.map((g) => g.courseCode));
  const swappable = new Set<string>();
  for (const code of distinctCodes) {
    const { units } = buildCourseRegistrationUnits(groups, code, structures);
    const validCount = units.filter((u) => !u.hasInternalConflict).length;
    if (validCount > 1) {
      swappable.add(code);
    }
  }
  return swappable;
}

/**
 * Exact date + period conflict check between two OU course groups.
 * Crucially supports OU sequential half-semester courses ("học cuốn chiếu"):
 * Same weekday & periods on DIFFERENT calendar dates will NOT conflict!
 */
export function findFirstConflict(
  a: PlannerCourseGroup,
  b: PlannerCourseGroup,
): { date: string; overlappingPeriods: number[] } | null {
  const aDates = Object.keys(a.dateMasks).sort();
  for (let i = 0; i < aDates.length; i++) {
    const d = aDates[i];
    const maskB = b.dateMasks[d];
    if (!maskB) continue;
    const overlap = a.dateMasks[d] & maskB;
    if (overlap !== 0) {
      const periods: number[] = [];
      for (let p = 1; p <= 16; p++) {
        if (overlap & (1 << p)) periods.push(p);
      }
      return { date: d, overlappingPeriods: periods };
    }
  }
  return null;
}

export function findAllConflictsBetweenGroups(
  a: PlannerCourseGroup,
  b: PlannerCourseGroup,
  structureMap?: Map<string, CourseGroupStructureInfo>,
): GroupConflictDetail | null {
  const aDates = Object.keys(a.dateMasks).sort();
  const allDates: ConflictDateEntry[] = [];

  for (let i = 0; i < aDates.length; i++) {
    const d = aDates[i];
    const maskB = b.dateMasks[d];
    if (!maskB) continue;
    const overlap = a.dateMasks[d] & maskB;
    if (overlap !== 0) {
      const periods: number[] = [];
      for (let p = 1; p <= 16; p++) {
        if (overlap & (1 << p)) periods.push(p);
      }
      allDates.push({
        date: d,
        dayOfWeek: ymdToDayOfWeek(d),
        periods,
      });
    }
  }

  if (allDates.length === 0) return null;

  const roleA = structureMap?.get(a.id)?.role ?? 'single';
  const roleB = structureMap?.get(b.id)?.role ?? 'single';
  const first = allDates[0];
  const labelA = formatGroupRoleLabel(a, roleA);
  const labelB = formatGroupRoleLabel(b, roleB);
  const dayLabel = DAY_NAMES_VI[first.dayOfWeek] ?? `Thứ ${first.dayOfWeek}`;

  return {
    groupA: a,
    groupB: b,
    roleA,
    roleB,
    firstDate: first.date,
    firstDayOfWeek: first.dayOfWeek,
    firstOverlappingPeriods: first.periods,
    allDates,
    totalConflictCount: allDates.length,
    description: `${labelA} trùng ${labelB} từ ${dayLabel} ${formatYmdToVnFull(first.date)}, ${formatPeriodList(first.periods)} (tổng ${allDates.length} buổi trùng).`,
  };
}

export function findConflictsInGroupList(
  groups: PlannerCourseGroup[],
  structureMap?: Map<string, CourseGroupStructureInfo>,
): GroupConflictDetail[] {
  const conflicts: GroupConflictDetail[] = [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const detail = findAllConflictsBetweenGroups(groups[i], groups[j], structureMap);
      if (detail) conflicts.push(detail);
    }
  }
  return conflicts;
}

export function groupsConflict(a: PlannerCourseGroup, b: PlannerCourseGroup): boolean {
  return findFirstConflict(a, b) !== null;
}

/**
 * Validates whether a saved or manual plan is conflict-free AND has complete LT + TH pairs.
 * Used consistently across Manual mode, Save validation, and Copy mã ĐKMH guards.
 */
export function validatePlanReadiness(
  planGroups: PlannerCourseGroup[],
  catalogGroups: PlannerCourseGroup[],
): PlanReadinessReport {
  // Combine catalog + planGroups so even after catalog is cleared, snapshotted groups are still analyzed
  const combinedMap = new Map<string, PlannerCourseGroup>();
  for (const g of catalogGroups) combinedMap.set(g.id, g);
  for (const g of planGroups) combinedMap.set(g.id, g);
  const combinedCatalog = Array.from(combinedMap.values());

  const structures = analyzeCourseGroupStructures(combinedCatalog);
  const conflicts = findConflictsInGroupList(planGroups, structures);
  const missingCompanions: MissingCompanionIssue[] = [];

  // Group selected items by courseCode
  const selectedByCourse = new Map<string, PlannerCourseGroup[]>();
  for (const g of planGroups) {
    const list = selectedByCourse.get(g.courseCode) ?? [];
    list.push(g);
    selectedByCourse.set(g.courseCode, list);
  }

  for (const [courseCode, selected] of selectedByCourse.entries()) {
    const courseCatalogGroups = combinedCatalog.filter(
      (g) => g.courseCode === courseCode,
    );
    const lts = selected.filter((g) => structures.get(g.id)?.role === 'lt');
    const ths = selected.filter((g) => structures.get(g.id)?.role === 'th');
    const hasSplit = selected.some((g) => structures.get(g.id)?.courseHasSplitLtTh);

    if (!hasSplit) continue;

    // LT picked without its matching TH
    for (const lt of lts) {
      const info = structures.get(lt.id);
      const matchingSelectedTh = ths.find(
        (th) => structures.get(th.id)?.parentGroupId === lt.id,
      );
      if (!matchingSelectedTh) {
        const suggested = (info?.childGroupIds ?? [])
          .map((id) => combinedMap.get(id))
          .filter((g): g is PlannerCourseGroup => Boolean(g));
        missingCompanions.push({
          courseCode,
          courseName: lt.courseName,
          selectedGroup: lt,
          missingRole: 'th',
          suggestedGroups: suggested,
          message:
            suggested.length > 0
              ? `${courseCode} đã chọn LT ${lt.groupCode} nhưng thiếu ca TH đi kèm (${suggested.map((s) => s.groupCode).join(' hoặc ')}).`
              : `${courseCode} đã chọn LT ${lt.groupCode} nhưng chưa có ca TH đi kèm trong kho.`,
        });
      }
    }

    // TH picked without its matching parent LT
    for (const th of ths) {
      const info = structures.get(th.id);
      const expectedParentId = info?.parentGroupId;
      const expectedParentCode =
        info?.parentGroupCode ?? parsePracticeParentGroupCode(th.groupCode) ?? '';
      const hasMatchingLt = expectedParentId
        ? lts.some((lt) => lt.id === expectedParentId)
        : false;

      if (!hasMatchingLt) {
        const parentGroup = expectedParentId
          ? combinedMap.get(expectedParentId) ??
            courseCatalogGroups.find(
              (g) => g.groupCode.toUpperCase() === expectedParentCode.toUpperCase(),
            )
          : undefined;
        missingCompanions.push({
          courseCode,
          courseName: th.courseName,
          selectedGroup: th,
          missingRole: lts.length > 0 ? 'mismatch' : 'lt',
          suggestedGroups: parentGroup ? [parentGroup] : [],
          message:
            lts.length > 0
              ? `${courseCode} đang chọn TH ${th.groupCode} không khớp với LT ${lts.map((l) => l.groupCode).join(', ')} (cần LT ${expectedParentCode}).`
              : `${courseCode} đã chọn TH ${th.groupCode} nhưng thiếu nhóm LT ${expectedParentCode} đi kèm.`,
        });
      }
    }
  }

  const metrics = countGroupMetrics(planGroups);
  const isConflictFree = conflicts.length === 0;
  const isComplete = missingCompanions.length === 0;

  return {
    ...metrics,
    conflicts,
    missingCompanions,
    isConflictFree,
    isComplete,
    isReadyToRegister: planGroups.length > 0 && isConflictFree && isComplete,
  };
}

export interface ManualToggleResult {
  nextGroups: PlannerCourseGroup[];
  notice: {
    type: 'info' | 'warning';
    text: string;
    suggestedGroups?: PlannerCourseGroup[];
  } | null;
}

/**
 * OU-accurate manual group toggle transition (DK02):
 * - Single-component course: toggles / switches group within courseCode.
 * - Split LT+TH course:
 *   - Allows ticking LT and TH separately.
 *   - Switching TH (-01 -> -02) replaces ONLY TH and preserves matching LT!
 *   - Picking TH before LT reminds immediately & suggests its matching LT.
 *   - Picking LT before TH reminds & suggests its matching TH shifts.
 */
export function toggleManualGroupSelection(
  currentGroups: PlannerCourseGroup[],
  clickedGroup: PlannerCourseGroup,
  catalogGroups: PlannerCourseGroup[],
): ManualToggleResult {
  const combinedMap = new Map<string, PlannerCourseGroup>();
  for (const g of catalogGroups) combinedMap.set(g.id, g);
  for (const g of currentGroups) combinedMap.set(g.id, g);
  const combinedCatalog = Array.from(combinedMap.values());

  const structures = analyzeCourseGroupStructures(combinedCatalog);
  const isAlreadySelected = currentGroups.some((g) => g.id === clickedGroup.id);

  if (isAlreadySelected) {
    const nextGroups = currentGroups.filter((g) => g.id !== clickedGroup.id);
    return { nextGroups, notice: null };
  }

  const clickedInfo = structures.get(clickedGroup.id);
  const role: CourseComponentRole = clickedInfo?.role ?? 'single';

  if (role === 'single') {
    const nextGroups = [
      ...currentGroups.filter((g) => g.courseCode !== clickedGroup.courseCode),
      clickedGroup,
    ];
    return { nextGroups, notice: null };
  }

  if (role === 'lt') {
    // Keep all groups of OTHER courses, plus any already-selected TH that belongs to THIS LT
    const kept = currentGroups.filter((g) => {
      if (g.courseCode !== clickedGroup.courseCode) return true;
      const info = structures.get(g.id);
      return info?.role === 'th' && info.parentGroupId === clickedGroup.id;
    });
    const nextGroups = [...kept, clickedGroup];
    const hasMatchingTh = kept.some(
      (g) =>
        g.courseCode === clickedGroup.courseCode &&
        structures.get(g.id)?.role === 'th',
    );
    if (!hasMatchingTh) {
      const childGroups = (clickedInfo?.childGroupIds ?? [])
        .map((id) => combinedMap.get(id))
        .filter((g): g is PlannerCourseGroup => Boolean(g));
      return {
        nextGroups,
        notice:
          childGroups.length > 0
            ? {
                type: 'info',
                text: `Đã chọn LT ${clickedGroup.groupCode} (${clickedGroup.courseCode}). Hãy chọn thêm 1 ca TH đi kèm (${childGroups.map((c) => c.groupCode).join(' / ')}) để đủ cặp ĐKMH.`,
                suggestedGroups: childGroups,
              }
            : null,
      };
    }
    return { nextGroups, notice: null };
  }

  // role === 'th'
  const expectedParentId = clickedInfo?.parentGroupId ?? null;
  const expectedParentCode =
    clickedInfo?.parentGroupCode ?? parsePracticeParentGroupCode(clickedGroup.groupCode);

  // Keep all groups of OTHER courses + keep matching parent LT if already selected (swap ONLY TH!)
  const kept = currentGroups.filter((g) => {
    if (g.courseCode !== clickedGroup.courseCode) return true;
    const info = structures.get(g.id);
    // Replace any previous TH of this course; keep LT ONLY if it matches this TH's parent
    if (info?.role === 'lt' && expectedParentId && g.id === expectedParentId) {
      return true;
    }
    return false;
  });

  const nextGroups = [...kept, clickedGroup];
  const hasMatchingLt = expectedParentId
    ? kept.some((g) => g.id === expectedParentId)
    : false;

  if (!hasMatchingLt) {
    const parentGroup = expectedParentId ? combinedMap.get(expectedParentId) : undefined;
    return {
      nextGroups,
      notice: {
        type: 'warning',
        text: parentGroup
          ? `Bạn vừa chọn ca TH ${clickedGroup.groupCode} (${clickedGroup.courseCode}). Đừng quên chọn kèm nhóm LT ${parentGroup.groupCode} tương ứng!`
          : `Bạn vừa chọn ca TH ${clickedGroup.groupCode} (${clickedGroup.courseCode}) nhưng kho hiện chưa có nhóm LT ${expectedParentCode ?? ''} đi kèm.`,
        suggestedGroups: parentGroup ? [parentGroup] : [],
      },
    };
  }

  return { nextGroups, notice: null };
}

function unitPassesSingleFilters(
  u: CourseRegistrationUnit,
  busySlotSet: Set<string>,
  filters: PlannerFilterConfig,
): { ok: boolean; reason?: string } {
  if (u.hasInternalConflict) {
    return { ok: false, reason: 'trùng giờ nội bộ giữa LT và TH' };
  }

  if (u.groups.some((g) => filters.excludedGroupIds.includes(g.id))) {
    return { ok: false, reason: 'bị loại khỏi danh sách chọn' };
  }

  // Busy slots matrix check across ALL component groups (both LT and TH!)
  if (busySlotSet.size > 0) {
    for (const [dayStr, mask] of Object.entries(u.weekdayMasks)) {
      for (let p = 1; p <= 16; p++) {
        if ((mask & (1 << p)) && busySlotSet.has(`${dayStr}|${p}`)) {
          return { ok: false, reason: 'Tiết bận / Ngày nghỉ' };
        }
      }
    }
  }

  // Half-day / evening restriction across ALL component groups
  if (filters.halfDayMode !== 'any') {
    const morningMask = (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5);
    const afternoonMask = (1 << 7) | (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11);
    const eveningMask = (1 << 12) | (1 << 13) | (1 << 14) | (1 << 15) | (1 << 16);

    for (const mask of Object.values(u.weekdayMasks)) {
      if (filters.halfDayMode === 'morning_free' && (mask & morningMask) !== 0) {
        return { ok: false, reason: 'bộ lọc Nghỉ buổi Sáng' };
      }
      if (filters.halfDayMode === 'afternoon_free' && (mask & afternoonMask) !== 0) {
        return { ok: false, reason: 'bộ lọc Nghỉ buổi Chiều' };
      }
      if (filters.halfDayMode === 'no_evening' && (mask & eveningMask) !== 0) {
        return { ok: false, reason: 'bộ lọc Không học tối' };
      }
    }
  }

  // Restrict to a single specific physical campus (Online sessions always allowed!)
  if (filters.campusMode.startsWith('only_')) {
    const allowedCampus = filters.campusMode.replace('only_', '') as OuCampusId;
    for (const c of u.campuses) {
      if (c !== 'online' && c !== allowedCampus) {
        return { ok: false, reason: `bộ lọc Cơ sở (${OU_CAMPUS_LABELS[allowedCampus]})` };
      }
    }
  }

  return { ok: true };
}

/**
 * Evaluates full-combination constraints (gaps, campus switches per day/half-day)
 * and computes ranking metrics for a conflict-free set of course registration units.
 */
function evaluateUnitCombination(
  chosenUnits: CourseRegistrationUnit[],
  filters: PlannerFilterConfig,
): GeneratedScheduleOption | null {
  const combinedDateMasks: Record<string, number> = {};
  const combinedDateCampuses: Record<string, Set<OuCampusId>> = {};
  const combinedHalfDayCampuses: Record<string, Set<OuCampusId>> = {};
  const studyWeekdaySet = new Set<number>();

  const chosenGroups: PlannerCourseGroup[] = [];
  let startPeriodSum = 0;
  let endPeriodSum = 0;
  let patternCount = 0;

  for (const u of chosenUnits) {
    for (const g of u.groups) {
      chosenGroups.push(g);
      for (const p of g.patterns) {
        studyWeekdaySet.add(p.dayOfWeek);
        startPeriodSum += p.startPeriod;
        endPeriodSum += p.startPeriod + p.periodCount - 1;
        patternCount += 1;
      }
    }

    for (const [d, mask] of Object.entries(u.dateMasks)) {
      combinedDateMasks[d] = (combinedDateMasks[d] ?? 0) | mask;
    }
    for (const [d, list] of Object.entries(u.dateCampuses)) {
      if (!combinedDateCampuses[d]) combinedDateCampuses[d] = new Set();
      for (const c of list) combinedDateCampuses[d].add(c);
    }
    for (const [k, list] of Object.entries(u.halfDayCampuses)) {
      if (!combinedHalfDayCampuses[k]) combinedHalfDayCampuses[k] = new Set();
      for (const c of list) combinedHalfDayCampuses[k].add(c);
    }
  }

  // Campus switching check across dates / half-days
  let campusSwitchDays = 0;
  for (const campusSet of Object.values(combinedDateCampuses)) {
    if (campusSet.size > 1) {
      campusSwitchDays += 1;
      if (filters.campusMode === 'one_campus_per_day') return null;
    }
  }
  if (filters.campusMode === 'one_campus_per_halfday') {
    for (const hdSet of Object.values(combinedHalfDayCampuses)) {
      if (hdSet.size > 1) return null;
    }
  }

  // Max gap periods inside a single calendar day (ignoring lunch slot 6 between morning & afternoon)
  let maxGap = 0;
  for (const mask of Object.values(combinedDateMasks)) {
    let prevOccupied = -1;
    for (let p = 1; p <= 16; p++) {
      if (mask & (1 << p)) {
        if (prevOccupied !== -1) {
          let gap = p - prevOccupied - 1;
          // Lunch break (period 6) between morning (<=5) and afternoon (>=7) is NOT counted as a wasted gap
          if (prevOccupied <= 5 && p >= 7) {
            gap = Math.max(0, gap - 1);
          }
          if (gap > maxGap) maxGap = gap;
        }
        prevOccupied = p;
      }
    }
  }

  if (filters.maxGapPeriods !== null && maxGap > filters.maxGapPeriods) {
    return null;
  }

  const metrics = countGroupMetrics(chosenGroups);
  const studyWeekdays = Array.from(studyWeekdaySet).sort((a, b) => a - b);
  const daysOffCount = Math.max(0, 7 - studyWeekdays.length);
  const avgStartPeriod = patternCount > 0 ? startPeriodSum / patternCount : 1;
  const avgEndPeriod = patternCount > 0 ? endPeriodSum / patternCount : 5;

  let score = 0;
  if (filters.sortMode === 'most_days_off') {
    score =
      daysOffCount * 1000 -
      metrics.studyDatesCount * 2 -
      campusSwitchDays * 120 -
      maxGap * 30 -
      avgEndPeriod * 5;
  } else if (filters.sortMode === 'earliest_end') {
    score =
      -avgEndPeriod * 1000 +
      daysOffCount * 80 -
      metrics.studyDatesCount * 2 -
      campusSwitchDays * 50 -
      maxGap * 20;
  } else if (filters.sortMode === 'latest_start') {
    score =
      avgStartPeriod * 1000 +
      daysOffCount * 80 -
      metrics.studyDatesCount * 2 -
      campusSwitchDays * 50 -
      maxGap * 20;
  } else {
    // fewest_gaps
    score =
      -maxGap * 1000 +
      daysOffCount * 100 -
      metrics.studyDatesCount * 2 -
      campusSwitchDays * 80 -
      avgEndPeriod * 5;
  }

  // Sort groups predictably by courseCode then LT before TH
  const orderedGroups = [...chosenGroups].sort(
    (a, b) =>
      a.courseCode.localeCompare(b.courseCode) ||
      a.groupCode.localeCompare(b.groupCode),
  );

  return {
    id: orderedGroups.map((g) => g.id).join('__'),
    groups: orderedGroups,
    units: [...chosenUnits].sort((a, b) => a.courseCode.localeCompare(b.courseCode)),
    courseCount: metrics.courseCount,
    groupCount: metrics.groupCount,
    totalCredits: metrics.totalCredits,
    totalSessions: metrics.totalSessions,
    totalPeriods: metrics.totalPeriods,
    studyDatesCount: metrics.studyDatesCount,
    eveningSessionCount: metrics.eveningSessionCount,
    studyWeekdays,
    daysOffCount,
    maxGap,
    avgEndPeriod,
    avgStartPeriod,
    campusSwitchDays,
    score,
  };
}

/**
 * Generates conflict-free optimal schedules via MRV-ordered backtracking over
 * complete OU CourseRegistrationUnits (automatically pairing LT + matching TH
 * for split courses, never returning incomplete LT-only or TH-only schedules!).
 */
export function generateOptimalSchedules(
  catalogGroups: PlannerCourseGroup[],
  requirements: CourseRequirement[],
  filters: PlannerFilterConfig = DEFAULT_PLANNER_FILTERS,
  maxReturned = 60,
): SolveSchedulesOutput {
  if (requirements.length === 0) {
    return {
      results: [],
      totalValidFound: 0,
      truncated: false,
      hint: 'Hãy thêm ít nhất 1 môn học trước khi tìm lịch tối ưu.',
      conflictDiagnostics: [],
    };
  }

  const structures = analyzeCourseGroupStructures(catalogGroups);
  const busySlotSet = new Set(filters.busySlots);

  const pools: { req: CourseRequirement; candidates: CourseRegistrationUnit[] }[] = [];

  for (const req of requirements) {
    const built = buildCourseRegistrationUnits(catalogGroups, req.courseCode, structures);

    if (built.units.length === 0) {
      const orphanHint =
        built.orphanGroups.length > 0
          ? `Môn ${req.courseCode} trong kho hiện thiếu phần LT hoặc TH đi kèm (${built.orphanGroups.map((g) => g.groupCode).join(', ')}). Hãy nạp thêm file TKB đủ cả LT và TH.`
          : `Môn ${req.courseCode} không có nhóm tổ nào trong kho hiện tại.`;
      return {
        results: [],
        totalValidFound: 0,
        truncated: false,
        hint: orphanHint,
        conflictDiagnostics: [],
      };
    }

    let filtered = built.units;

    if (req.pinnedGroupId) {
      filtered = filtered.filter((u) =>
        u.groups.some((g) => g.id === req.pinnedGroupId),
      );
      if (filtered.length === 0) {
        const orphanMatch = built.orphanGroups.find((g) => g.id === req.pinnedGroupId);
        return {
          results: [],
          totalValidFound: 0,
          truncated: false,
          hint: orphanMatch
            ? `Nhóm ghim ${orphanMatch.courseCode} (${orphanMatch.groupCode}) bị thiếu nhóm LT/TH đi kèm trong kho nên chưa thể tạo tổ hợp đủ điều kiện ĐKMH.`
            : `Nhóm ghim của môn ${req.courseCode} không tồn tại trong kho hiện tại.`,
          conflictDiagnostics: [],
        };
      }
    }

    if (req.preferredLecturer) {
      filtered = filtered.filter((u) => u.lecturers.includes(req.preferredLecturer));
      if (filtered.length === 0) {
        return {
          results: [],
          totalValidFound: 0,
          truncated: false,
          hint: `Môn ${req.courseCode} không có cặp nhóm nào do giảng viên ${req.preferredLecturer} phụ trách khớp với nhóm đã ghim.`,
          conflictDiagnostics: [],
        };
      }
    }

    const rejectReasons = new Set<string>();
    const afterFilters: CourseRegistrationUnit[] = [];
    for (const u of filtered) {
      const verdict = unitPassesSingleFilters(u, busySlotSet, filters);
      if (verdict.ok) {
        afterFilters.push(u);
      } else if (verdict.reason) {
        rejectReasons.add(verdict.reason);
      }
    }

    if (afterFilters.length === 0) {
      const reasonStr =
        rejectReasons.size > 0
          ? ` (bị loại bởi ${Array.from(rejectReasons).join(', ')})`
          : '';
      return {
        results: [],
        totalValidFound: 0,
        truncated: false,
        hint: `Môn ${req.courseCode} không còn tổ hợp LT/TH nào thỏa mãn bộ lọc hiện tại${reasonStr}.`,
        conflictDiagnostics: [],
      };
    }

    pools.push({ req, candidates: afterFilters });
  }

  // Minimum Remaining Values heuristic: sort courses with fewest valid units first
  pools.sort((a, b) => a.candidates.length - b.candidates.length);

  const MAX_RAW_SOLUTIONS = 2500;
  const collected: GeneratedScheduleOption[] = [];
  let totalValidFound = 0;
  let truncated = false;
  let conflictFreeBeforePostFilters = 0;

  const chosenUnits: CourseRegistrationUnit[] = [];
  const usedDateMasks: Record<string, number> = {};

  const dfs = (depth: number) => {
    if (totalValidFound >= MAX_RAW_SOLUTIONS) {
      truncated = true;
      return;
    }

    if (depth === pools.length) {
      conflictFreeBeforePostFilters += 1;
      const evaluated = evaluateUnitCombination([...chosenUnits], filters);
      if (evaluated) {
        totalValidFound += 1;
        collected.push(evaluated);
      }
      return;
    }

    const candidates = pools[depth].candidates;
    for (let i = 0; i < candidates.length; i++) {
      const u = candidates[i];

      // Fast conflict check against currently accumulated date bitmasks (checks BOTH LT & TH!)
      let hasConflict = false;
      const uDates = Object.keys(u.dateMasks);
      for (let dIdx = 0; dIdx < uDates.length; dIdx++) {
        const d = uDates[dIdx];
        if ((usedDateMasks[d] ?? 0) & u.dateMasks[d]) {
          hasConflict = true;
          break;
        }
      }
      if (hasConflict) continue;

      chosenUnits.push(u);
      for (let dIdx = 0; dIdx < uDates.length; dIdx++) {
        const d = uDates[dIdx];
        usedDateMasks[d] = (usedDateMasks[d] ?? 0) | u.dateMasks[d];
      }

      dfs(depth + 1);

      chosenUnits.pop();
      for (let dIdx = 0; dIdx < uDates.length; dIdx++) {
        const d = uDates[dIdx];
        usedDateMasks[d] ^= u.dateMasks[d];
        if (usedDateMasks[d] === 0) delete usedDateMasks[d];
      }

      if (truncated) return;
    }
  };

  dfs(0);

  if (collected.length === 0) {
    if (conflictFreeBeforePostFilters > 0) {
      return {
        results: [],
        totalValidFound: 0,
        truncated: false,
        hint: `Có ${conflictFreeBeforePostFilters} tổ hợp không trùng giờ nhưng bị loại bởi điều kiện Cơ sở (đổi cơ sở trong ngày/buổi) hoặc Số tiết trống tối đa. Hãy thử nới lỏng bộ lọc.`,
        conflictDiagnostics: [],
      };
    }

    // Diagnostic pass: locate concrete pairwise conflicts (especially when user pinned a group or small pool!)
    const diagnostics: GroupConflictDetail[] = [];
    const seenDiag = new Set<string>();

    for (let i = 0; i < pools.length; i++) {
      for (let j = i + 1; j < pools.length; j++) {
        const poolA = pools[i];
        const poolB = pools[j];
        // Check if EVERY combination between poolA and poolB conflicts
        let anyCompatible = false;
        const pairConflicts: GroupConflictDetail[] = [];

        outer: for (const uA of poolA.candidates) {
          for (const uB of poolB.candidates) {
            let pairHasConflict = false;
            for (const gA of uA.groups) {
              for (const gB of uB.groups) {
                const detail = findAllConflictsBetweenGroups(gA, gB, structures);
                if (detail) {
                  pairHasConflict = true;
                  const key = `${gA.id}|${gB.id}`;
                  if (!seenDiag.has(key) && pairConflicts.length < 4) {
                    seenDiag.add(key);
                    pairConflicts.push(detail);
                  }
                }
              }
            }
            if (!pairHasConflict) {
              anyCompatible = true;
              break outer;
            }
          }
        }

        if (!anyCompatible && pairConflicts.length > 0) {
          diagnostics.push(...pairConflicts);
        }
      }
    }

    let hint =
      'Không tìm thấy tổ hợp lịch nào không bị trùng giờ (bao gồm cả nhóm LT và TH đi kèm). Hãy kiểm tra lại nhóm đã ghim hoặc nới lỏng bộ lọc.';

    if (diagnostics.length > 0) {
      const top = diagnostics[0];
      // Add companion context if user pinned the sibling group (e.g. pinned TH IT2403-01 while LT IT2403 conflicted!)
      const reqForA = requirements.find((r) => r.courseCode === top.groupA.courseCode);
      const reqForB = requirements.find((r) => r.courseCode === top.groupB.courseCode);
      let companionNote = '';
      if (reqForA?.pinnedGroupId && reqForA.pinnedGroupId !== top.groupA.id) {
        const pinnedCode = reqForA.pinnedGroupId.split('|')[1] ?? reqForA.pinnedGroupId;
        companionNote = ` (nhóm bắt buộc đi kèm với ${pinnedCode})`;
      } else if (reqForB?.pinnedGroupId && reqForB.pinnedGroupId !== top.groupB.id) {
        const pinnedCode = reqForB.pinnedGroupId.split('|')[1] ?? reqForB.pinnedGroupId;
        companionNote = ` (nhóm bắt buộc đi kèm với ${pinnedCode})`;
      }
      hint = `Không tìm thấy lịch hợp lệ: ${top.description}${companionNote}`;
    }

    return {
      results: [],
      totalValidFound: 0,
      truncated: false,
      hint,
      conflictDiagnostics: diagnostics.slice(0, 6),
    };
  }

  collected.sort((a, b) => b.score - a.score);

  return {
    results: collected.slice(0, maxReturned),
    totalValidFound,
    truncated,
    hint: null,
    conflictDiagnostics: [],
  };
}

/**
 * Evaluates a student's effective grade across ALL finalized attempts per courseCode
 * before suggesting retake or grade improvement (DK11).
 *
 * - Effective best >= 4.0 (even if failed F in an earlier attempt): status = 'maxed', NO improve badge!
 * - Effective best === 0.0 (F): status = 'failed_not_passed', badge = 'Học lại (F)'
 * - 0 < effective best < 4.0 with a prior F attempt: status = 'passed_after_retake', badge = 'Cải thiện (X • đã học lại)'
 * - 0 < effective best < 4.0 without prior F: status = 'improvable', badge = 'Cải thiện (X)'
 */
export function buildCourseGradeAdvisoryMap(
  grades: GradeRecord[],
): Map<string, CourseGradeAdvisory> {
  const byCourse = new Map<
    string,
    {
      bestScore4: number;
      bestLetter: string;
      hadPriorFail: boolean;
      attemptCount: number;
    }
  >();

  for (const g of grades) {
    if (g.deletedAt || g.inProgress || isGradeExcludedFromGpa(g)) continue;
    if (g.score4 === null || g.score4 === undefined) continue;

    const code = g.courseCode.trim().toUpperCase();
    if (!code) continue;

    const isFail = g.score4 <= 0 || g.letterGrade.trim().toUpperCase() === 'F';
    const existing = byCourse.get(code);
    if (!existing) {
      byCourse.set(code, {
        bestScore4: g.score4,
        bestLetter: g.letterGrade || (isFail ? 'F' : ''),
        hadPriorFail: isFail,
        attemptCount: 1,
      });
    } else {
      existing.attemptCount += 1;
      if (isFail) existing.hadPriorFail = true;
      if (g.score4 > existing.bestScore4) {
        existing.bestScore4 = g.score4;
        existing.bestLetter = g.letterGrade || existing.bestLetter;
      }
    }
  }

  const result = new Map<string, CourseGradeAdvisory>();
  for (const [code, info] of byCourse.entries()) {
    if (info.bestScore4 >= 4.0) {
      result.set(code, {
        courseCode: code,
        status: 'maxed',
        effectiveLetter: info.bestLetter || 'A',
        effectiveScore4: info.bestScore4,
        hadPriorFail: info.hadPriorFail,
        attemptCount: info.attemptCount,
        badgeLabel: '',
      });
    } else if (info.bestScore4 <= 0) {
      result.set(code, {
        courseCode: code,
        status: 'failed_not_passed',
        effectiveLetter: info.bestLetter || 'F',
        effectiveScore4: info.bestScore4,
        hadPriorFail: true,
        attemptCount: info.attemptCount,
        badgeLabel: 'Học lại (F)',
      });
    } else if (info.hadPriorFail) {
      result.set(code, {
        courseCode: code,
        status: 'passed_after_retake',
        effectiveLetter: info.bestLetter,
        effectiveScore4: info.bestScore4,
        hadPriorFail: true,
        attemptCount: info.attemptCount,
        badgeLabel: `Cải thiện (${info.bestLetter} • đã học lại)`,
      });
    } else {
      result.set(code, {
        courseCode: code,
        status: 'improvable',
        effectiveLetter: info.bestLetter,
        effectiveScore4: info.bestScore4,
        hadPriorFail: false,
        attemptCount: info.attemptCount,
        badgeLabel: `Cải thiện (${info.bestLetter})`,
      });
    }
  }

  return result;
}

/**
 * Sample multi-group OU future-semester catalog (including sequential half-semester
 * "học cuốn chiếu" blocks + Lab + Online + multiple campuses) for instant demo/testing.
 */
export const SAMPLE_OU_CATALOG_ROWS: unknown[][] = [
  ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
  // ITEC2303: 2 groups (morning Thu 6 + Lab Thu 6 vs morning Thu 3 + Lab Thu 3)
  ['ITEC2303', 'Phân tích dữ liệu', 'IM2402-01', 3, 'DH24IM02', 6, 1, 5, 'NB.A209', 'H.H.Thiên', '23/02/27 đến 27/03/27'],
  ['', '', '', '', '', 6, 7, 5, 'NB.PMA408', 'H.H.Thiên', '23/02/27 đến 27/03/27'],
  ['ITEC2303', 'Phân tích dữ liệu', 'IM2401-01', 3, 'DH24IM01', 3, 1, 5, 'A.205', 'N.V.Bình', '23/02/27 đến 27/03/27'],
  ['', '', '', '', '', 3, 7, 5, 'A.PM308', 'N.V.Bình', '23/02/27 đến 27/03/27'],
  // ITEC4402: 2 groups
  ['ITEC4402', 'Quản trị hệ cơ sở dữ liệu', 'IT2401-01', 3, 'DH24IT01', 5, 7, 5, 'NB.PMA408', 'H.Q.Khải', '25/02/27 đến 01/04/27'],
  ['', '', '', '', '', 5, 1, 5, 'NBS_ONLINE002 https://meet.google.com/abc-defg-hij', 'H.Q.Khải', '25/02/27 đến 18/03/27'],
  ['ITEC4402', 'Quản trị hệ cơ sở dữ liệu', 'IT2402-01', 3, 'DH24IT02', 4, 7, 5, 'A.PM308', 'T.M.Tuấn', '24/02/27 đến 31/03/27'],
  ['', '', '', '', '', 4, 1, 5, 'A.301', 'T.M.Tuấn', '24/02/27 đến 17/03/27'],
  // Sequential half-semester courses (học cuốn chiếu: FINA5331 finishes 24/03, FINA5346 starts 31/03 on SAME Thu 4 Tiết 1-5!)
  ['FINA5331', 'Tài chính quốc tế', 'FN2403C', 3, 'DH24FN03C', 4, 1, 5, 'A.205', 'P.T.M.Huệ', '24/02/27 đến 24/03/27'],
  ['', '', '', '', '', 7, 1, 5, 'VTS_ONLINE007 https://meet.google.com/uim-asyo-jdr', 'P.T.M.Huệ', '27/02/27 đến 20/03/27'],
  ['FINA5346', 'Hoạch định tài chính cá nhân', 'FN2403C', 3, 'DH24FN03C', 4, 1, 5, 'A.205', 'P.N.T.Nhàn', '31/03/27 đến 28/04/27'],
  ['', '', '', '', '', 7, 1, 5, 'VTS_ONLINE007 https://meet.google.com/uim-asyo-jdr', 'P.N.T.Nhàn', '03/04/27 đến 24/04/27'],
  // GLAW1315: 3 groups across different days & campuses
  ['GLAW1315', 'Pháp luật đại cương', 'IT2401', 3, 'DH24IT01', 3, 1, 5, 'NB.B303', 'L.X.Hoàng', '23/02/27 đến 30/03/27'],
  ['GLAW1315', 'Pháp luật đại cương', 'IM2402', 3, 'DH24IM02', 2, 1, 5, 'A.301', 'L.X.Hoàng', '22/02/27 đến 29/03/27'],
  ['GLAW1315', 'Pháp luật đại cương', 'EC2401', 3, 'DH24EC01', 5, 1, 5, 'VTT_ONLINE004 https://meet.google.com/vvv-heuy-zuc', 'N.T.Lan', '25/02/27 đến 01/04/27'],
  // Junk row that must be skipped cleanly
  ['_GENG001', 'Tiếng Anh cấp độ 1', 'EC2600', 3, 'DH26EC00', '', 0, 0, '', '', ''],
];
