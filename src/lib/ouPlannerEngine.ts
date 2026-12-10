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

export interface PlannerCourseCatalogItem {
  courseCode: string;
  courseName: string;
  credits: number;
  groups: PlannerCourseGroup[];
}

export interface ParsedCatalogResult {
  groups: PlannerCourseGroup[];
  skippedCount: number;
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

export interface GeneratedScheduleOption {
  id: string;
  groups: PlannerCourseGroup[];
  totalCredits: number;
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
  /** If 0 results, explains which constraint likely blocked solutions */
  hint: string | null;
}

export const OU_CAMPUS_LABELS: Record<OuCampusId, string> = {
  nha_be: 'CS Nhà Bè',
  trung_tam: 'CS Trung tâm / LTK',
  vo_van_tan: '97 Võ Văn Tần',
  vo_thi_sau: 'Võ Thị Sáu / HHH',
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
    if (/\.?PM[A-Z0-9]*/i.test(pat.room) || pat.room.toUpperCase().includes('LAB')) {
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
      continue;
    }

    const dayOfWeek = parseDayOfWeek(row[colDay]);
    const startPeriod = Math.round(cellNum(row[colStart]));
    const periodCount = Math.round(cellNum(row[colCount]));
    const dateRangeRaw = cellStr(row[colDateRange]);

    if (!dayOfWeek || startPeriod <= 0 || periodCount <= 0 || !dateRangeRaw) {
      skippedCount++;
      continue;
    }

    const dates = expandDatesForWeekday(dateRangeRaw, dayOfWeek);
    if (dates.length === 0) {
      skippedCount++;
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

  return { groups, skippedCount, sourceLabel };
}

export async function parseOuCatalogExcelFile(file: File): Promise<ParsedCatalogResult> {
  const { readSheet } = await import('read-excel-file/browser');
  const rows = await readSheet(file);
  return parseOuCatalogRows(rows as unknown[][], file.name);
}

/**
 * Merges newly imported groups into an existing catalog, combining multi-row sessions
 * cleanly when the same (courseCode, groupCode) appears across multiple Excel exports.
 */
export function mergeCatalogGroups(
  existing: PlannerCourseGroup[],
  incoming: PlannerCourseGroup[],
): PlannerCourseGroup[] {
  const map = new Map<string, PlannerCourseGroup>();
  for (const g of existing) {
    map.set(g.id, g);
  }
  for (const inc of incoming) {
    const prev = map.get(inc.id);
    if (!prev) {
      map.set(inc.id, inc);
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
  const map = new Map<string, PlannerCourseCatalogItem>();
  for (const g of groups) {
    let item = map.get(g.courseCode);
    if (!item) {
      item = {
        courseCode: g.courseCode,
        courseName: g.courseName,
        credits: g.credits,
        groups: [],
      };
      map.set(g.courseCode, item);
    }
    item.groups.push(g);
  }
  return Array.from(map.values()).sort((a, b) =>
    a.courseCode.localeCompare(b.courseCode),
  );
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
  const aDates = Object.keys(a.dateMasks);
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

export function groupsConflict(a: PlannerCourseGroup, b: PlannerCourseGroup): boolean {
  return findFirstConflict(a, b) !== null;
}

function groupPassesSingleFilters(
  g: PlannerCourseGroup,
  busySlotSet: Set<string>,
  filters: PlannerFilterConfig,
): boolean {
  if (filters.excludedGroupIds.includes(g.id)) return false;

  // Busy slots matrix check
  if (busySlotSet.size > 0) {
    for (const [dayStr, mask] of Object.entries(g.weekdayMasks)) {
      for (let p = 1; p <= 16; p++) {
        if ((mask & (1 << p)) && busySlotSet.has(`${dayStr}|${p}`)) {
          return false;
        }
      }
    }
  }

  // Half-day / evening restriction
  if (filters.halfDayMode !== 'any') {
    const morningMask = (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5);
    const afternoonMask = (1 << 7) | (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11);
    const eveningMask = (1 << 12) | (1 << 13) | (1 << 14) | (1 << 15) | (1 << 16);

    for (const mask of Object.values(g.weekdayMasks)) {
      if (filters.halfDayMode === 'morning_free' && (mask & morningMask) !== 0) return false;
      if (filters.halfDayMode === 'afternoon_free' && (mask & afternoonMask) !== 0) return false;
      if (filters.halfDayMode === 'no_evening' && (mask & eveningMask) !== 0) return false;
    }
  }

  // Restrict to a single specific physical campus (Online sessions always allowed!)
  if (filters.campusMode.startsWith('only_')) {
    const allowedCampus = filters.campusMode.replace('only_', '') as OuCampusId;
    for (const c of g.campuses) {
      if (c !== 'online' && c !== allowedCampus) return false;
    }
  }

  return true;
}

/**
 * Evaluates full-combination constraints (gaps, campus switches per day/half-day)
 * and computes ranking metrics for a conflict-free set of course groups.
 */
function evaluateCombination(
  chosen: PlannerCourseGroup[],
  filters: PlannerFilterConfig,
): GeneratedScheduleOption | null {
  const combinedDateMasks: Record<string, number> = {};
  const combinedDateCampuses: Record<string, Set<OuCampusId>> = {};
  const combinedHalfDayCampuses: Record<string, Set<OuCampusId>> = {};
  const studyWeekdaySet = new Set<number>();

  let totalCredits = 0;
  let startPeriodSum = 0;
  let endPeriodSum = 0;
  let patternCount = 0;

  for (const g of chosen) {
    totalCredits += g.credits;
    for (const p of g.patterns) {
      studyWeekdaySet.add(p.dayOfWeek);
      startPeriodSum += p.startPeriod;
      endPeriodSum += p.startPeriod + p.periodCount - 1;
      patternCount += 1;
    }

    for (const [d, mask] of Object.entries(g.dateMasks)) {
      combinedDateMasks[d] = (combinedDateMasks[d] ?? 0) | mask;
    }
    for (const [d, list] of Object.entries(g.dateCampuses)) {
      if (!combinedDateCampuses[d]) combinedDateCampuses[d] = new Set();
      for (const c of list) combinedDateCampuses[d].add(c);
    }
    for (const [k, list] of Object.entries(g.halfDayCampuses)) {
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

  const studyWeekdays = Array.from(studyWeekdaySet).sort((a, b) => a - b);
  const daysOffCount = Math.max(0, 7 - studyWeekdays.length);
  const avgStartPeriod = patternCount > 0 ? startPeriodSum / patternCount : 1;
  const avgEndPeriod = patternCount > 0 ? endPeriodSum / patternCount : 5;

  let score = 0;
  if (filters.sortMode === 'most_days_off') {
    score = daysOffCount * 1000 - campusSwitchDays * 120 - maxGap * 30 - avgEndPeriod * 5;
  } else if (filters.sortMode === 'earliest_end') {
    score = -avgEndPeriod * 1000 + daysOffCount * 80 - campusSwitchDays * 50 - maxGap * 20;
  } else if (filters.sortMode === 'latest_start') {
    score = avgStartPeriod * 1000 + daysOffCount * 80 - campusSwitchDays * 50 - maxGap * 20;
  } else {
    // fewest_gaps
    score = -maxGap * 1000 + daysOffCount * 100 - campusSwitchDays * 80 - avgEndPeriod * 5;
  }

  return {
    id: chosen.map((g) => g.id).sort().join('__'),
    groups: chosen,
    totalCredits,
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
 * Generates conflict-free optimal schedules via MRV-ordered backtracking
 * (picks courses with fewest candidate groups first for near-instant solving).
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
    };
  }

  const busySlotSet = new Set(filters.busySlots);

  // Build candidate group pools per required course
  const pools: { req: CourseRequirement; candidates: PlannerCourseGroup[] }[] = [];

  for (const req of requirements) {
    const courseGroups = catalogGroups.filter((g) => g.courseCode === req.courseCode);
    let filtered = courseGroups;

    if (req.pinnedGroupId) {
      filtered = filtered.filter((g) => g.id === req.pinnedGroupId);
    }
    if (req.preferredLecturer) {
      filtered = filtered.filter((g) => g.lecturers.includes(req.preferredLecturer));
    }

    filtered = filtered.filter((g) => groupPassesSingleFilters(g, busySlotSet, filters));

    if (filtered.length === 0) {
      return {
        results: [],
        totalValidFound: 0,
        truncated: false,
        hint: `Môn ${req.courseCode} không còn nhóm tổ nào thỏa mãn bộ lọc hiện tại (hãy kiểm tra lại Tiết bận, Giảng viên hoặc Cơ sở).`,
      };
    }

    pools.push({ req, candidates: filtered });
  }

  // Minimum Remaining Values heuristic: sort courses with fewest valid groups first
  pools.sort((a, b) => a.candidates.length - b.candidates.length);

  const MAX_RAW_SOLUTIONS = 2500;
  const collected: GeneratedScheduleOption[] = [];
  let totalValidFound = 0;
  let truncated = false;

  const chosen: PlannerCourseGroup[] = [];
  const usedDateMasks: Record<string, number> = {};

  const dfs = (depth: number) => {
    if (totalValidFound >= MAX_RAW_SOLUTIONS) {
      truncated = true;
      return;
    }

    if (depth === pools.length) {
      const evaluated = evaluateCombination([...chosen], filters);
      if (evaluated) {
        totalValidFound += 1;
        collected.push(evaluated);
      }
      return;
    }

    const candidates = pools[depth].candidates;
    for (let i = 0; i < candidates.length; i++) {
      const g = candidates[i];

      // Fast conflict check against currently accumulated date bitmasks
      let hasConflict = false;
      const gDates = Object.keys(g.dateMasks);
      for (let dIdx = 0; dIdx < gDates.length; dIdx++) {
        const d = gDates[dIdx];
        if ((usedDateMasks[d] ?? 0) & g.dateMasks[d]) {
          hasConflict = true;
          break;
        }
      }
      if (hasConflict) continue;

      // Apply
      chosen.push(g);
      for (let dIdx = 0; dIdx < gDates.length; dIdx++) {
        const d = gDates[dIdx];
        usedDateMasks[d] = (usedDateMasks[d] ?? 0) | g.dateMasks[d];
      }

      dfs(depth + 1);

      // Backtrack (XOR works cleanly because no bits overlapped!)
      chosen.pop();
      for (let dIdx = 0; dIdx < gDates.length; dIdx++) {
        const d = gDates[dIdx];
        usedDateMasks[d] ^= g.dateMasks[d];
        if (usedDateMasks[d] === 0) delete usedDateMasks[d];
      }

      if (truncated) return;
    }
  };

  dfs(0);

  if (collected.length === 0) {
    return {
      results: [],
      totalValidFound: 0,
      truncated: false,
      hint: 'Không tìm thấy tổ hợp lịch nào không bị trùng giờ với bộ lọc hiện tại. Hãy thử nới lỏng bộ lọc Tiết bận, Cơ sở hoặc Số tiết trống tối đa.',
    };
  }

  collected.sort((a, b) => b.score - a.score);

  return {
    results: collected.slice(0, maxReturned),
    totalValidFound,
    truncated,
    hint: null,
  };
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
