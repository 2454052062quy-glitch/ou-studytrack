import type {
  GradeRecord,
  InvalidTranscriptRow,
  LetterGrade,
  ParsedTranscriptResult,
  SemesterSummary,
  SkippedExcelRow,
  TranscriptRowConflict,
} from '../types/models';

export interface GradeScaleEntry {
  letter: Exclude<LetterGrade, '' | 'M'>;
  score4: number;
  min10: number;
  label: string;
}

/**
 * Official HCMCOU (OU) 10-point to 4-point & letter grade conversion table.
 */
export const OU_GRADE_SCALE: GradeScaleEntry[] = [
  { letter: 'A+', score4: 4.0, min10: 9.0, label: 'A+ (4.0)' },
  { letter: 'A', score4: 4.0, min10: 8.5, label: 'A (4.0)' },
  { letter: 'B+', score4: 3.5, min10: 8.0, label: 'B+ (3.5)' },
  { letter: 'B', score4: 3.0, min10: 7.0, label: 'B (3.0)' },
  { letter: 'C+', score4: 2.5, min10: 6.5, label: 'C+ (2.5)' },
  { letter: 'C', score4: 2.0, min10: 5.5, label: 'C (2.0)' },
  { letter: 'D+', score4: 1.5, min10: 5.0, label: 'D+ (1.5)' },
  { letter: 'D', score4: 1.0, min10: 4.0, label: 'D (1.0)' },
  { letter: 'F', score4: 0.0, min10: 0.0, label: 'F (0.0)' },
];

export function score10ToOuGrade(score10: number): { score4: number; letter: LetterGrade } {
  for (const entry of OU_GRADE_SCALE) {
    if (score10 >= entry.min10) {
      return { score4: entry.score4, letter: entry.letter };
    }
  }
  return { score4: 0, letter: 'F' };
}

export interface WeightedOuScoreResult {
  raw10: number;
  score10: number;
  score4: number;
  letter: LetterGrade;
}

/**
 * Official OU weighted course score:
 * total = (processScore * processWeightPct + finalScore * (100 - processWeightPct)) / 100
 * rounded half-up to 1 decimal place (e.g. 8.45 -> 8.5 = A, 8.95 -> 9.0 = A+).
 */
export function calculateOuWeightedScore(
  processScore: number,
  finalScore: number,
  processWeightPct: number,
): WeightedOuScoreResult {
  const qt = Math.min(10, Math.max(0, processScore));
  const thi = Math.min(10, Math.max(0, finalScore));
  const wQt = Math.min(100, Math.max(0, processWeightPct));
  const wThi = 100 - wQt;

  const raw10 = (qt * wQt + thi * wThi) / 100;
  const score10 = Math.round((raw10 + 1e-9) * 10) / 10;
  const { score4, letter } = score10ToOuGrade(score10);

  return { raw10, score10, score4, letter };
}

/**
 * Exact minimum final exam score (step 0.1 in 0..10) needed to reach `targetMin10`
 * (e.g. 8.5 for A, 9.0 for A+, 8.0 for B+, 7.0 for B) under OU 1-decimal rounding.
 * Returns `null` if impossible even with 10.0, or `0` if already guaranteed.
 */
export function requiredFinalScoreForTarget(
  processScore: number,
  processWeightPct: number,
  targetMin10: number,
): number | null {
  for (let tenth = 0; tenth <= 100; tenth++) {
    const exam = tenth / 10;
    const res = calculateOuWeightedScore(processScore, exam, processWeightPct);
    if (res.score10 + 1e-9 >= targetMin10) {
      return exam;
    }
  }
  return null;
}

export function classifyAcademicGpa4(gpa4: number | null): string {
  if (gpa4 === null || !Number.isFinite(gpa4)) return 'Chưa xếp loại';
  if (gpa4 >= 3.6) return 'Xuất sắc';
  if (gpa4 >= 3.2) return 'Giỏi';
  if (gpa4 >= 2.5) return 'Khá';
  if (gpa4 >= 2.0) return 'Trung bình';
  if (gpa4 >= 1.0) return 'Yếu';
  return 'Kém';
}

function cellStr(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).normalize('NFC').trim();
}

function isEmptyOrDash(raw: string): boolean {
  const t = raw.trim();
  return t === '' || t === '-' || t === '–' || t === '—' || t === '--';
}

function cellNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = cellStr(v).replace(',', '.');
  if (isEmptyOrDash(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normalizeText(v: unknown): string {
  return cellStr(v)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

export function deterministicTranscriptUuid(seed: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  let h3 = 0x9e3779b9;
  let h4 = 0x85ebca6b;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ ch, 2246822519);
    h4 = Math.imul(h4 ^ ch, 3266489917);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  const raw = `${hex(h1)}${hex(h2)}${hex(h3)}${hex(h4)}`;
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-4${raw.slice(13, 16)}-b${raw.slice(17, 20)}-${raw.slice(20, 32)}`;
}

export function formatCanonicalSemesterName(semesterOrder: number): string {
  if (semesterOrder === 0) return 'Bảo lưu';
  if (semesterOrder >= 20001) {
    const year = Math.floor(semesterOrder / 10);
    const term = semesterOrder % 10;
    return `Học kỳ ${term} - Năm học ${year}-${year + 1}`;
  }
  return 'Chưa phân học kỳ';
}

export function parseSemesterHeader(firstCell: string): {
  recognized: boolean;
  semesterName: string;
  semesterOrder: number;
  isUnrecognizedSeparator: boolean;
} {
  const norm = normalizeText(firstCell);
  if (!norm) {
    return { recognized: false, semesterName: '', semesterOrder: 1, isUnrecognizedSeparator: false };
  }
  if (norm === 'bao luu' || norm.startsWith('bao luu')) {
    return { recognized: true, semesterName: 'Bảo lưu', semesterOrder: 0, isUnrecognizedSeparator: false };
  }

  // Standard OU: "Học kỳ 1 - Năm học 2026-2027" / "Học kỳ 2 năm học 2026 - 2027"
  const fullMatch = norm.match(/^hoc\s*ky\s*([123]|he)\s*(?:[-–/:]\s*)?(?:nam\s*hoc\s*)?(\d{4})\s*[-–/]\s*(\d{4})/);
  if (fullMatch) {
    const term = fullMatch[1] === 'he' ? 3 : Number(fullMatch[1]);
    const startYear = Number(fullMatch[2]);
    return {
      recognized: true,
      semesterName: formatCanonicalSemesterName(startYear * 10 + term),
      semesterOrder: startYear * 10 + term,
      isUnrecognizedSeparator: false,
    };
  }

  // Compact / shorthand OU: "HK2 2026-2027", "HK 2 - 2026-2027", "HK3/2025-2026", "HK Hè 2025-2026"
  const shortMatch = norm.match(/^(?:hk|ky)\s*([123]|he)\s*(?:[-–/:]\s*)?(?:nam\s*hoc\s*)?(\d{4})\s*[-–/]\s*(\d{4})/);
  if (shortMatch) {
    const term = shortMatch[1] === 'he' ? 3 : Number(shortMatch[1]);
    const startYear = Number(shortMatch[2]);
    return {
      recognized: true,
      semesterName: formatCanonicalSemesterName(startYear * 10 + term),
      semesterOrder: startYear * 10 + term,
      isUnrecognizedSeparator: false,
    };
  }

  // 5-digit semester code e.g. "HK 20262" or "Học kỳ 20262"
  const codeMatch = norm.match(/^(?:hoc\s*ky|hk|ky)\s*(20\d{2})([123])\b/);
  if (codeMatch) {
    const startYear = Number(codeMatch[1]);
    const term = Number(codeMatch[2]);
    return {
      recognized: true,
      semesterName: formatCanonicalSemesterName(startYear * 10 + term),
      semesterOrder: startYear * 10 + term,
      isUnrecognizedSeparator: false,
    };
  }

  // Looks like a semester separator line we couldn't parse cleanly -> MUST break inheritance (G10)!
  const looksLikeBanner =
    !firstCell.startsWith('-') &&
    /^(hoc\s*ky|hk\b|ky\s*\d|ky\s*he|nam\s*hoc|semester|term\b)/i.test(norm);
  return {
    recognized: false,
    semesterName: firstCell,
    semesterOrder: 1,
    isUnrecognizedSeparator: looksLikeBanner,
  };
}

function isNonCourseCode(code: string): boolean {
  const up = code.toUpperCase();
  return up.startsWith('_') || up.startsWith('TEST');
}

const OU_EXCLUDED_COURSE_NAME_PATTERN =
  /\b(tieng anh can ban|anh van can ban|ngoai ngu can ban|giao duc quoc phong|gdqp|giao duc the chat|gdtc|sinh hoat cong dan|chuan dau ra|khong tich luy|khong tinh diem)\b/;

/**
 * Official HCMCOU (OU) non-accumulated / condition course rules:
 * Excluded from GPA & accumulated credits:
 * - Credits <= 0 or non-course entries (`_*`, `TEST*`)
 * - GDQP (`DEDU*`), GDTC (`PEDU*`), Sinh hoạt công dân (`SHCD*`)
 * - Preparatory non-major foreign language basics (`GENG0311..GENG0315` / `GENG0*`,
 *   new 9-char `GEEN03010..GEEN03050`, `GFRE0*`, `GCHI0*`, `GJAP0*`, `GKOR0*`)
 *   NOTE: `GENG1311..GENG1315` & `GEEN03060..GEEN03100` (Tiếng Anh nâng cao 1–5)
 *   and normal 9-char courses (`ACCO03010`, `PSYC03010`, `GLAW03220`) ARE included!
 * - Course names explicitly naming basic English / GDQP / GDTC / SHCD / Chuẩn đầu ra / Không tích lũy.
 */
export function isExcludedFromOuGpa(
  courseCode: string,
  credits: number,
  courseName = '',
): boolean {
  const up = (courseCode || '').trim().toUpperCase();
  if (credits <= 0) return true;
  if (
    up.startsWith('DEDU') ||
    up.startsWith('PEDU') ||
    up.startsWith('SHCD') ||
    isNonCourseCode(up)
  ) {
    return true;
  }
  if (
    /^G(ENG|FRE|CHI|JAP|KOR|GER|RUS)0\d+/.test(up) ||
    /^GEEN030[1-5]0$/.test(up)
  ) {
    return true;
  }
  if (courseName) {
    const normName = normalizeText(courseName);
    if (OU_EXCLUDED_COURSE_NAME_PATTERN.test(normName)) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates effective GPA exclusion dynamically on any GradeRecord,
 * so previously synced records self-heal immediately without requiring re-import.
 */
export function isGradeExcludedFromGpa(
  g: Pick<GradeRecord, 'courseCode' | 'credits' | 'courseName' | 'isExcludedFromGpa' | 'isExempt'>,
): boolean {
  return Boolean(
    g.isExcludedFromGpa ||
      g.isExempt ||
      isExcludedFromOuGpa(g.courseCode, g.credits, g.courseName),
  );
}

// Official HCMCOU non-numeric cell tokens that legitimately appear on Edusoft transcripts:
const OU_FAIL_STATUS_TOKENS = new Set(['VT', 'V', 'CT', 'K', 'KD', 'KDAT', 'KĐ']);
const OU_PENDING_STATUS_TOKENS = new Set(['H', 'HT', 'I']);
const OU_WITHDRAWN_STATUS_TOKENS = new Set(['W', 'R', 'RM']);
const OU_EXEMPT_STATUS_TOKENS = new Set(['M', 'BL', 'MT']);
const OU_PASS_STATUS_TOKENS = new Set(['P', 'Đ', 'DAT']);

function isKnownOuStatusToken(raw: string): boolean {
  const up = raw.trim().toUpperCase();
  return (
    OU_FAIL_STATUS_TOKENS.has(up) ||
    OU_PENDING_STATUS_TOKENS.has(up) ||
    OU_WITHDRAWN_STATUS_TOKENS.has(up) ||
    OU_EXEMPT_STATUS_TOKENS.has(up) ||
    OU_PASS_STATUS_TOKENS.has(up)
  );
}

function normalizeLetterGrade(raw: string): LetterGrade {
  const up = raw.trim().toUpperCase();
  const valid: LetterGrade[] = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D', 'F', 'M'];
  return (valid.includes(up as LetterGrade) ? up : '') as LetterGrade;
}

export function isGradeFinalized(g: Pick<GradeRecord, 'inProgress' | 'score10' | 'score4' | 'letterGrade' | 'isExempt'>): boolean {
  if (g.isExempt) return true;
  return !g.inProgress && (g.score4 !== null || g.score10 !== null || Boolean(g.letterGrade));
}

function gradesHaveIdenticalAcademicValues(a: GradeRecord, b: GradeRecord): boolean {
  return (
    a.semesterOrder === b.semesterOrder &&
    a.courseCode.toUpperCase() === b.courseCode.toUpperCase() &&
    a.groupCode.toUpperCase() === b.groupCode.toUpperCase() &&
    a.courseName === b.courseName &&
    a.credits === b.credits &&
    a.processScore === b.processScore &&
    a.examScore === b.examScore &&
    a.score10 === b.score10 &&
    a.score4 === b.score4 &&
    a.letterGrade === b.letterGrade &&
    a.isExempt === b.isExempt &&
    a.isExcludedFromGpa === b.isExcludedFromGpa &&
    a.inProgress === b.inProgress
  );
}

export const UNRESOLVED_SEMESTER_ORDER = -1;

/**
 * Re-assigns unresolved semester rows (`semesterOrder === -1`) to a user-confirmed OU semester (G10).
 */
export function applyTranscriptSemesterOverride(
  parsed: ParsedTranscriptResult,
  targetSemesterOrder: number,
  targetSemesterName?: string,
): ParsedTranscriptResult {
  const semName = targetSemesterName?.trim() || formatCanonicalSemesterName(targetSemesterOrder);
  const updatedGrades = parsed.grades.map((g) => {
    if (g.semesterOrder !== UNRESOLVED_SEMESTER_ORDER && g.semesterOrder !== 1) return g;
    return {
      ...g,
      semesterName: semName,
      semesterOrder: targetSemesterOrder,
      id: deterministicTranscriptUuid(`grade|${targetSemesterOrder}|${g.courseCode}|${g.groupCode}`),
    };
  });

  // Deduplicate if re-keying caused an overlap
  const byId = new Map<string, GradeRecord>();
  for (const g of updatedGrades) {
    const prev = byId.get(g.id);
    if (!prev || (!isGradeFinalized(prev) && isGradeFinalized(g))) {
      byId.set(g.id, g);
    }
  }

  const semMap = new Map<number, SemesterSummary>();
  for (const s of parsed.semesters) {
    if (s.semesterOrder === UNRESOLVED_SEMESTER_ORDER || s.semesterOrder === 1) {
      semMap.set(targetSemesterOrder, {
        ...s,
        id: deterministicTranscriptUuid(`sem|${targetSemesterOrder}|${semName}`),
        semesterOrder: targetSemesterOrder,
        semesterName: semName,
      });
    } else {
      semMap.set(s.semesterOrder, s);
    }
  }
  if (!semMap.has(targetSemesterOrder)) {
    semMap.set(targetSemesterOrder, {
      id: deterministicTranscriptUuid(`sem|${targetSemesterOrder}|${semName}`),
      semesterName: semName,
      semesterOrder: targetSemesterOrder,
      termGpa4: null,
      termCredits: null,
      cumGpa4: null,
      cumCredits: null,
      drlScore: null,
      drlRank: '',
      cumDrlScore: null,
      academicRank: '',
      updatedAt: new Date().toISOString(),
      dirty: true,
    });
  }

  return {
    ...parsed,
    grades: Array.from(byId.values()),
    semesters: Array.from(semMap.values())
      .filter((s) => s.semesterOrder > 0)
      .sort((a, b) => a.semesterOrder - b.semesterOrder),
    hasUnresolvedSemester: false,
    unresolvedSemesterCount: 0,
  };
}

/**
 * Pure parser for OU "Xem điểm -> Xuất Excel" (.xlsx) rows.
 * - Recognizes standard & shorthand semester banners (`G10`), breaks inheritance on unknown banners, flags missing semester
 * - Rejects out-of-range / malformed score & credit cells (`G09`)
 * - Deduplicates identical rows and surfaces intra-file key conflicts (`G03`) before preview/save
 */
export function parseOuTranscriptRows(rows: unknown[][]): ParsedTranscriptResult {
  const gradeMap = new Map<string, { record: GradeRecord; rowNumber: number }>();
  const summaryMap = new Map<string, SemesterSummary>();
  const skippedRows: SkippedExcelRow[] = [];
  const invalidRows: InvalidTranscriptRow[] = [];
  const conflicts: TranscriptRowConflict[] = [];
  let duplicateCount = 0;

  // Find column indices dynamically from header row
  let headerRowIdx = -1;
  let colCode = 1;
  let colGroup = 2;
  let colName = 3;
  let colCredits = 4;
  let colProcess = 6;
  let colExam = 7;
  let colScore10 = 9;
  let colScore4 = 10;
  let colLetter = 11;
  let colResult = -1;
  let colNote = -1;
  let colNoGpa = -1;
  let colAccumFlag = -1;

  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    const norm = row.map(normalizeText);
    const foundCode = norm.findIndex((c) => c === 'ma mh' || c.includes('ma mon'));
    const foundName = norm.findIndex((c) => c.includes('ten mon'));
    if (foundCode !== -1 && foundName !== -1) {
      headerRowIdx = i;
      colCode = foundCode;
      colName = foundName;
      const gIdx = norm.findIndex((c) => c.includes('nhom'));
      if (gIdx !== -1) colGroup = gIdx;
      const crIdx = norm.findIndex((c) => c.includes('tin chi') || c === 'stc');
      if (crIdx !== -1) colCredits = crIdx;
      const pIdx = norm.findIndex((c) => c.includes('qua trinh'));
      if (pIdx !== -1) colProcess = pIdx;
      const eIdx = norm.findIndex((c) => c.includes('diem thi'));
      if (eIdx !== -1) colExam = eIdx;
      const s10Idx = norm.findIndex((c) => c.includes('tk (10)') || c.includes('he 10'));
      if (s10Idx !== -1) colScore10 = s10Idx;
      const s4Idx = norm.findIndex((c) => c.includes('tk (4)') || c.includes('he 4'));
      if (s4Idx !== -1) colScore4 = s4Idx;
      const lIdx = norm.findIndex((c) => c.includes('tk (c)') || c.includes('diem chu'));
      if (lIdx !== -1) colLetter = lIdx;
      const rIdx = norm.findIndex((c) => c === 'ket qua' || c.includes('ket qua'));
      if (rIdx !== -1) colResult = rIdx;
      const nIdx = norm.findIndex((c) => c.includes('ghi chu'));
      if (nIdx !== -1) colNote = nIdx;
      const noGpaIdx = norm.findIndex(
        (c) => c.includes('khong tinh') || c.includes('khong tich luy'),
      );
      if (noGpaIdx !== -1) colNoGpa = noGpaIdx;
      const accumIdx = norm.findIndex(
        (c) => c === 'tich luy' || c === 'tinh dtb' || c === 'tinh gpa',
      );
      if (accumIdx !== -1) colAccumFlag = accumIdx;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Không tìm thấy dòng tiêu đề chuẩn Bảng điểm OU (Mã MH, Tên môn học, Số tín chỉ, Điểm TK).',
    );
  }

  let currentSemester = 'Chưa phân học kỳ';
  let currentOrder = UNRESOLVED_SEMESTER_ORDER;
  const nowIso = new Date().toISOString();

  const ensureSummary = (semName: string, semOrder: number): SemesterSummary => {
    const key = semOrder > 0 ? String(semOrder) : semName;
    let existing = summaryMap.get(key);
    if (!existing) {
      existing = {
        id: deterministicTranscriptUuid(`sem|${semOrder}|${semName}`),
        semesterName: semName,
        semesterOrder: semOrder,
        termGpa4: null,
        termCredits: null,
        cumGpa4: null,
        cumCredits: null,
        drlScore: null,
        drlRank: '',
        cumDrlScore: null,
        academicRank: '',
        updatedAt: nowIso,
        dirty: true,
      };
      summaryMap.set(key, existing);
    }
    return existing;
  };

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row) || row.every((c) => cellStr(c) === '')) continue;

    const firstCell = cellStr(row[0]);
    const secondCell = cellStr(row[1]);
    const sttNum = cellNum(row[0]);

    // 1. Semester banner row (including shorthand "HK2 2026-2027" and breaking inheritance on unrecognized separators)
    if (sttNum === null && !firstCell.startsWith('-')) {
      const semInfo = parseSemesterHeader(firstCell);
      if (semInfo.recognized) {
        currentSemester = semInfo.semesterName;
        currentOrder = semInfo.semesterOrder;
        if (currentOrder > 0) ensureSummary(currentSemester, currentOrder);
        continue;
      }
      if (semInfo.isUnrecognizedSeparator) {
        currentSemester = 'Chưa phân học kỳ';
        currentOrder = UNRESOLVED_SEMESTER_ORDER;
        continue;
      }
    }

    // 2. Semester summary rows (individual key-value or merged line starting with "-")
    if (firstCell.startsWith('-')) {
      const summary = ensureSummary(currentSemester, currentOrder);
      const normFirst = normalizeText(firstCell);

      const segmentMatches = normFirst.match(/-\s*(diem|so tin chi|xep loai|phan loai)/g);
      if ((segmentMatches?.length ?? 0) >= 2) {
        const grabNum = (pattern: RegExp) => {
          const m = firstCell.match(pattern);
          return m ? cellNum(m[1]) : null;
        };
        const tGpa = grabNum(/Điểm trung bình học kỳ hệ 4\s*:\s*([0-9.,]+)/i);
        if (tGpa !== null && tGpa >= 0 && tGpa <= 4) summary.termGpa4 = tGpa;
        const tCr = grabNum(/Số tín chỉ đạt học kỳ\s*:\s*([0-9.,]+)/i);
        if (tCr !== null && tCr >= 0) summary.termCredits = tCr;
        const drl = grabNum(/Điểm rèn luyện học kỳ\s*:\s*([0-9.,]+)/i);
        if (drl !== null && drl >= 0 && drl <= 100) summary.drlScore = drl;
        const cGpa = grabNum(/Điểm trung bình tích lũy hệ 4\s*:\s*([0-9.,]+)/i);
        if (cGpa !== null && cGpa >= 0 && cGpa <= 4) summary.cumGpa4 = cGpa;
        const cCr = grabNum(/Số tín chỉ tích lũy\s*:\s*([0-9.,]+)/i);
        if (cCr !== null && cCr >= 0) summary.cumCredits = cCr;
        const cDrl = grabNum(/Điểm rèn luyện tích lũy\s*:\s*([0-9.,]+)/i);
        if (cDrl !== null && cDrl >= 0 && cDrl <= 100) summary.cumDrlScore = cDrl;

        const drlRankM = firstCell.match(/Xếp loại điểm rèn luyện\s*:\s*([^-]+)/i);
        if (drlRankM && drlRankM[1].trim()) summary.drlRank = drlRankM[1].normalize('NFC').trim();
        const acadRankM = firstCell.match(/Phân loại điểm trung bình HK\s*:\s*([^-]+)/i);
        if (acadRankM && acadRankM[1].trim()) summary.academicRank = acadRankM[1].normalize('NFC').trim();
        continue;
      }

      const valNum = cellNum(row[1]);
      if (normFirst.includes('diem trung binh hoc ky he 4') && valNum !== null && valNum >= 0 && valNum <= 4) {
        summary.termGpa4 = valNum;
      } else if (normFirst.includes('so tin chi dat hoc ky') && valNum !== null && valNum >= 0) {
        summary.termCredits = valNum;
      } else if (normFirst.includes('diem ren luyen hoc ky') && valNum !== null && valNum >= 0 && valNum <= 100) {
        summary.drlScore = valNum;
      } else if (normFirst.includes('xep loai diem ren luyen') && secondCell) {
        summary.drlRank = secondCell;
      } else if (normFirst.includes('diem trung binh tich luy he 4') && valNum !== null && valNum >= 0 && valNum <= 4) {
        summary.cumGpa4 = valNum;
      } else if (normFirst.includes('so tin chi tich luy') && valNum !== null && valNum >= 0) {
        summary.cumCredits = valNum;
      } else if (normFirst.includes('diem ren luyen tich luy') && valNum !== null && valNum >= 0 && valNum <= 100) {
        summary.cumDrlScore = valNum;
      } else if (normFirst.includes('phan loai diem trung binh') && secondCell) {
        summary.academicRank = secondCell;
      }
      continue;
    }

    // 3. Course grade row (first cell is numeric STT)
    const courseCode = cellStr(row[colCode]);
    const courseName = cellStr(row[colName]);
    if (sttNum === null || !courseCode) continue;

    const rowNumber = i + 1;
    const rawCreditsStr = cellStr(row[colCredits]);
    const creditsParsed = cellNum(row[colCredits]);

    if (isNonCourseCode(courseCode)) {
      skippedRows.push({
        rowNumber,
        courseCode,
        courseName,
        reason: 'Khoản thu / lịch xếp lớp (không phải môn học)',
      });
      continue;
    }

    // Validate credits & score bounds (G09: reject out-of-range or malformed scores — never turn errors into 0!)
    const rowValidationErrors: { column: string; value: string; reason: string }[] = [];

    if (!isEmptyOrDash(rawCreditsStr) && (creditsParsed === null || creditsParsed < 0 || creditsParsed > 30)) {
      rowValidationErrors.push({
        column: 'Số tín chỉ',
        value: rawCreditsStr,
        reason: 'Số tín chỉ phải nằm trong khoảng 0–30',
      });
    }

    const processRaw = cellStr(row[colProcess]);
    const examRaw = cellStr(row[colExam]);
    const score10Raw = cellStr(row[colScore10]);
    const score4RawStr = cellStr(row[colScore4]);
    const letterRawStr = cellStr(row[colLetter]);
    const resultNorm = colResult >= 0 ? normalizeText(row[colResult]) : '';
    const noteNorm = colNote >= 0 ? normalizeText(row[colNote]) : '';
    const noGpaRaw = colNoGpa >= 0 ? normalizeText(row[colNoGpa]) : '';
    const accumRaw = colAccumFlag >= 0 ? normalizeText(row[colAccumFlag]) : '';

    const processUp = processRaw.toUpperCase();
    const examUp = examRaw.toUpperCase();
    const score10Up = score10Raw.toUpperCase();
    const score4Up = score4RawStr.toUpperCase();
    const letterUp = letterRawStr.toUpperCase();

    const processScore = cellNum(row[colProcess]);
    const examScore = cellNum(row[colExam]);
    let score10 = cellNum(row[colScore10]);
    const score4Raw = cellNum(row[colScore4]);
    const letterRaw = normalizeLetterGrade(letterRawStr);

    const metaNote = `${resultNorm} ${noteNorm}`.trim();
    const hasExplicitExemptNote =
      score10 === null &&
      score4Raw === null &&
      /\b(mien hoc|mien thi|bao luu|chuyen diem)\b/.test(metaNote);

    const isExempt =
      currentOrder === 0 ||
      letterRaw === 'M' ||
      OU_EXEMPT_STATUS_TOKENS.has(letterUp) ||
      OU_EXEMPT_STATUS_TOKENS.has(score10Up) ||
      hasExplicitExemptNote;

    const isWithdrawn =
      OU_WITHDRAWN_STATUS_TOKENS.has(letterUp) ||
      OU_WITHDRAWN_STATUS_TOKENS.has(score10Up) ||
      /\b(rut mon|huy mon)\b/.test(metaNote);

    const isPassFailTokenOnly =
      score10 === null &&
      score4Raw === null &&
      (OU_PASS_STATUS_TOKENS.has(letterUp) || OU_PASS_STATUS_TOKENS.has(score10Up));

    const isExcludedByMetaColumn =
      /\b(khong tinh diem|khong tinh dtb|khong tinh gpa|khong tich luy)\b/.test(metaNote) ||
      (colNoGpa >= 0 && ['x', '1', 'co', 'true', '✓', '✔'].includes(noGpaRaw)) ||
      (colAccumFlag >= 0 && ['0', 'khong', 'false', 'no', 'k'].includes(accumRaw));

    if (!isExempt) {
      if (!isEmptyOrDash(processRaw) && !isKnownOuStatusToken(processRaw)) {
        if (processScore === null || processScore < 0 || processScore > 10) {
          rowValidationErrors.push({
            column: 'Điểm quá trình',
            value: processRaw,
            reason: 'Điểm quá trình phải nằm trong thang 0–10',
          });
        }
      }
      if (!isEmptyOrDash(examRaw) && !isKnownOuStatusToken(examRaw)) {
        if (examScore === null || examScore < 0 || examScore > 10) {
          rowValidationErrors.push({
            column: 'Điểm thi',
            value: examRaw,
            reason: 'Điểm thi phải nằm trong thang 0–10',
          });
        }
      }
      if (!isEmptyOrDash(score10Raw) && !isKnownOuStatusToken(score10Raw)) {
        if (score10 === null || score10 < 0 || score10 > 10) {
          rowValidationErrors.push({
            column: 'Điểm TK (10)',
            value: score10Raw,
            reason: 'Điểm tổng kết hệ 10 phải nằm trong khoảng 0–10',
          });
        }
      }
      if (!isEmptyOrDash(score4RawStr) && !isKnownOuStatusToken(score4RawStr)) {
        if (score4Raw === null || score4Raw < 0 || score4Raw > 4) {
          rowValidationErrors.push({
            column: 'Điểm TK (4)',
            value: score4RawStr,
            reason: 'Điểm tổng kết hệ 4 phải nằm trong khoảng 0–4',
          });
        }
      }
      if (!isEmptyOrDash(letterRawStr) && !letterRaw && !isKnownOuStatusToken(letterRawStr)) {
        rowValidationErrors.push({
          column: 'Điểm TK (C)',
          value: letterRawStr,
          reason: `Điểm chữ "${letterRawStr}" không thuộc thang chuẩn OU (A+..F, M)`,
        });
      }
      // Detect severe scale contradiction (e.g., score10 = 9.0 -> 4.0/A, but score4 says 1.0)
      if (score10 !== null && score4Raw !== null && score10 >= 0 && score10 <= 10 && score4Raw >= 0 && score4Raw <= 4) {
        const expected = score10ToOuGrade(score10);
        if (Math.abs(expected.score4 - score4Raw) > 0.6) {
          rowValidationErrors.push({
            column: 'Điểm TK (10) / (4)',
            value: `${score10Raw} vs ${score4RawStr}`,
            reason: `Mâu thuẫn điểm hệ 10 (${score10}) với hệ 4 (${score4Raw})`,
          });
        }
      }
    }

    if (rowValidationErrors.length > 0) {
      for (const err of rowValidationErrors) {
        invalidRows.push({
          rowNumber,
          courseCode,
          courseName,
          column: err.column,
          value: err.value,
          reason: err.reason,
        });
      }
      continue;
    }

    const credits = creditsParsed ?? 0;
    const groupCode = cellStr(row[colGroup]);

    let score4 = score4Raw;
    let letterGrade: LetterGrade = letterRaw;

    // Handle explicit OU fail tokens (VT = Vắng thi, CT = Cấm thi) when total cells carry token instead of numeric 0/F
    const isFailTokenInTotal =
      !isExempt &&
      !isWithdrawn &&
      (OU_FAIL_STATUS_TOKENS.has(score10Up) ||
        OU_FAIL_STATUS_TOKENS.has(score4Up) ||
        OU_FAIL_STATUS_TOKENS.has(letterUp));
    if (isFailTokenInTotal) {
      if (score10 === null) score10 = 0;
      if (score4 === null) score4 = 0;
      if (!letterGrade) letterGrade = 'F';
    }

    if (!isExempt && score10 !== null && (score4 === null || !letterGrade)) {
      const converted = score10ToOuGrade(score10);
      if (score4 === null) score4 = converted.score4;
      if (!letterGrade) letterGrade = converted.letter;
    }

    const isPendingDeferred =
      !isExempt &&
      score10 === null &&
      score4 === null &&
      !letterGrade &&
      (OU_PENDING_STATUS_TOKENS.has(examUp) ||
        OU_PENDING_STATUS_TOKENS.has(processUp) ||
        OU_PENDING_STATUS_TOKENS.has(score10Up) ||
        OU_PENDING_STATUS_TOKENS.has(letterUp));

    const isExcludedFromGpa =
      isExempt ||
      isWithdrawn ||
      isPassFailTokenOnly ||
      isExcludedByMetaColumn ||
      isExcludedFromOuGpa(courseCode, credits, courseName);

    const inProgress =
      !isExempt &&
      !isWithdrawn &&
      !isPassFailTokenOnly &&
      (isPendingDeferred || (score10 === null && score4 === null && !letterGrade));

    const id = deterministicTranscriptUuid(`grade|${currentOrder}|${courseCode}|${groupCode}`);
    const record: GradeRecord = {
      id,
      semesterName: currentSemester,
      semesterOrder: currentOrder,
      courseCode,
      groupCode,
      courseName,
      credits,
      processScore,
      examScore,
      score10,
      score4,
      letterGrade: isExempt ? 'M' : letterGrade,
      isExempt,
      isExcludedFromGpa,
      inProgress,
      updatedAt: nowIso,
      deletedAt: null,
      dirty: true,
    };

    // Deduplicate & detect intra-file conflicts (G03)
    const prevEntry = gradeMap.get(id);
    if (!prevEntry) {
      gradeMap.set(id, { record, rowNumber });
    } else if (gradesHaveIdenticalAcademicValues(prevEntry.record, record)) {
      duplicateCount += 1;
    } else {
      const prevFin = isGradeFinalized(prevEntry.record);
      const nextFin = isGradeFinalized(record);
      let kept: GradeRecord;
      let alternate: GradeRecord;
      let requiresManualChoice = false;
      let reason = '';

      if (prevFin && !nextFin) {
        kept = {
          ...prevEntry.record,
          processScore: prevEntry.record.processScore ?? record.processScore,
          examScore: prevEntry.record.examScore ?? record.examScore,
        };
        alternate = record;
        reason = 'Dòng trùng trong file có 1 dòng đã có điểm tổng kết và 1 dòng để trống — tạm giữ dòng có điểm';
      } else if (!prevFin && nextFin) {
        kept = {
          ...record,
          processScore: record.processScore ?? prevEntry.record.processScore,
          examScore: record.examScore ?? prevEntry.record.examScore,
        };
        alternate = prevEntry.record;
        reason = 'Dòng trùng trong file có 1 dòng trống và 1 dòng đã có điểm tổng kết — tạm giữ dòng có điểm';
      } else {
        kept = prevEntry.record;
        alternate = record;
        requiresManualChoice = true;
        reason = 'Hai dòng trùng mã/kỳ/nhóm trong cùng file nhưng khác điểm số — cần đối chiếu trước khi lưu';
      }

      gradeMap.set(id, { record: kept, rowNumber: prevEntry.rowNumber });
      conflicts.push({
        key: id,
        courseCode,
        courseName: kept.courseName || alternate.courseName,
        semesterName: kept.semesterName,
        semesterOrder: kept.semesterOrder,
        rowNumbers: [prevEntry.rowNumber, rowNumber],
        kept,
        alternate,
        requiresManualChoice,
        reason,
      });
    }
  }

  const grades = Array.from(gradeMap.values()).map((e) => e.record);
  const unresolvedSemesterCount = grades.filter(
    (g) => g.semesterOrder === UNRESOLVED_SEMESTER_ORDER,
  ).length;

  const semesters = Array.from(summaryMap.values())
    .filter((s) => s.semesterOrder > 0)
    .sort((a, b) => a.semesterOrder - b.semesterOrder);

  return {
    grades,
    semesters,
    skippedRows,
    invalidRows,
    duplicateCount,
    conflicts,
    hasUnresolvedSemester: unresolvedSemesterCount > 0,
    unresolvedSemesterCount,
  };
}

export async function parseOuTranscriptExcelFile(
  file: File,
): Promise<ParsedTranscriptResult> {
  const { readSheet } = await import('read-excel-file/browser');
  const rows = await readSheet(file);
  return parseOuTranscriptRows(rows as unknown[][]);
}

// ============================================================================
// Transcript Safe Merge Planner (G01, G02, G03 — Single Source of Truth!)
// ============================================================================

export interface TranscriptScoreConflict {
  id: string;
  courseCode: string;
  courseName: string;
  semesterName: string;
  semesterOrder: number;
  existing: GradeRecord;
  incoming: GradeRecord;
  reason: string;
}

export interface TranscriptMergePlan {
  mode: 'merge' | 'replace';
  addedGrades: GradeRecord[];
  updatedGrades: GradeRecord[];
  keptGrades: GradeRecord[];
  protectedFinalGrades: GradeRecord[];
  scoreConflicts: TranscriptScoreConflict[];
  removedGrades: GradeRecord[];
  /** Only the grades that actually changed vs existing DB (avoids redundant dirty sync!) */
  gradesToWrite: GradeRecord[];
  /** Full post-merge active grades list (for exact preview GPA/credits!) */
  mergedActiveGrades: GradeRecord[];
  /** Only the summaries that actually changed vs existing DB */
  summariesToWrite: SemesterSummary[];
  /** Full post-merge semester summaries */
  mergedSummaries: SemesterSummary[];
  beforeStats: GpaAnalytics;
  afterStats: GpaAnalytics;
}

export interface TranscriptMergeOptions {
  mode?: 'merge' | 'replace';
  /** IDs of score-conflict records that the user explicitly confirmed replacing (e.g., phúc khảo) */
  acceptedScoreConflictIds?: Set<string>;
  /** Intra-file conflict resolutions: key -> 'kept' | 'alternate' */
  intraFileChoices?: Record<string, 'kept' | 'alternate'>;
  nowIso?: string;
}

function mergeTwoSummaries(
  existing: SemesterSummary | undefined,
  incoming: SemesterSummary,
  nowIso: string,
): { merged: SemesterSummary; changed: boolean } {
  if (!existing) {
    return { merged: { ...incoming, updatedAt: nowIso, dirty: true }, changed: true };
  }
  const merged: SemesterSummary = {
    ...existing,
    semesterName: existing.semesterName || incoming.semesterName,
    semesterOrder: existing.semesterOrder || incoming.semesterOrder,
    termGpa4: incoming.termGpa4 ?? existing.termGpa4,
    termCredits: incoming.termCredits ?? existing.termCredits,
    cumGpa4: incoming.cumGpa4 ?? existing.cumGpa4,
    cumCredits: incoming.cumCredits ?? existing.cumCredits,
    drlScore: incoming.drlScore ?? existing.drlScore,
    drlRank: incoming.drlRank || existing.drlRank,
    cumDrlScore: incoming.cumDrlScore ?? existing.cumDrlScore,
    academicRank: incoming.academicRank || existing.academicRank,
  };
  const changed =
    merged.termGpa4 !== existing.termGpa4 ||
    merged.termCredits !== existing.termCredits ||
    merged.cumGpa4 !== existing.cumGpa4 ||
    merged.cumCredits !== existing.cumCredits ||
    merged.drlScore !== existing.drlScore ||
    merged.drlRank !== existing.drlRank ||
    merged.cumDrlScore !== existing.cumDrlScore ||
    merged.academicRank !== existing.academicRank;

  return {
    merged: changed ? { ...merged, updatedAt: nowIso, dirty: true } : existing,
    changed,
  };
}

/**
 * Computes an exact, deterministic merge plan between existing local transcript records
 * and incoming parsed Excel rows.
 * - Default `'merge'` NEVER deletes courses absent from the file (fixes G01 & K35).
 * - Never overwrites a finalized official grade with blank/missing values (fixes G02).
 * - Surfaces score changes on already-finalized courses as explicit conflicts (fúc khảo).
 * - Never resurrects intentionally soft-deleted records unless explicitly opted in.
 */
export function planTranscriptMerge(
  existingGrades: GradeRecord[],
  existingSummaries: SemesterSummary[],
  incoming: ParsedTranscriptResult,
  options: TranscriptMergeOptions = {},
): TranscriptMergePlan {
  const mode = options.mode ?? 'merge';
  const acceptedConflicts = options.acceptedScoreConflictIds ?? new Set<string>();
  const intraFileChoices = options.intraFileChoices ?? {};
  const nowIso = options.nowIso ?? new Date().toISOString();

  // Apply any manual intra-file conflict overrides cleanly
  const incomingGrades = incoming.grades.map((g) => {
    const choice = intraFileChoices[g.id];
    if (choice === 'alternate') {
      const conflict = (incoming.conflicts ?? []).find((c) => c.key === g.id);
      if (conflict) return conflict.alternate;
    }
    return g;
  });

  const existingById = new Map<string, GradeRecord>();
  for (const g of existingGrades) existingById.set(g.id, g);

  const incomingIds = new Set<string>();
  const addedGrades: GradeRecord[] = [];
  const updatedGrades: GradeRecord[] = [];
  const keptGrades: GradeRecord[] = [];
  const protectedFinalGrades: GradeRecord[] = [];
  const scoreConflicts: TranscriptScoreConflict[] = [];
  const gradesToWrite: GradeRecord[] = [];
  const resultMap = new Map<string, GradeRecord>();

  // Seed active existing records first
  for (const g of existingGrades) {
    if (!g.deletedAt) {
      resultMap.set(g.id, g);
    }
  }

  for (const inc of incomingGrades) {
    incomingIds.add(inc.id);
    const prev = existingById.get(inc.id);

    // Preserve intentionally soft-deleted record (don't silently resurrect!)
    if (prev && prev.deletedAt) {
      continue;
    }

    if (!prev) {
      const nextRec: GradeRecord = { ...inc, updatedAt: nowIso, deletedAt: null, dirty: true };
      addedGrades.push(nextRec);
      gradesToWrite.push(nextRec);
      resultMap.set(nextRec.id, nextRec);
      continue;
    }

    const prevFin = isGradeFinalized(prev);
    const incFin = isGradeFinalized(inc);

    // G02: Existing course already finalized, incoming row is blank -> PROTECT existing finalized score!
    if (prevFin && !incFin) {
      const enriched: GradeRecord = {
        ...prev,
        courseName: prev.courseName || inc.courseName,
        processScore: prev.processScore ?? inc.processScore,
        examScore: prev.examScore ?? inc.examScore,
      };
      const auxChanged =
        enriched.processScore !== prev.processScore ||
        enriched.examScore !== prev.examScore ||
        enriched.courseName !== prev.courseName;
      protectedFinalGrades.push(prev);
      if (auxChanged) {
        const nextRec = { ...enriched, updatedAt: nowIso, dirty: true };
        updatedGrades.push(nextRec);
        gradesToWrite.push(nextRec);
        resultMap.set(nextRec.id, nextRec);
      } else {
        keptGrades.push(prev);
      }
      continue;
    }

    // Both finalized, check if scores differ (e.g., grade review / phúc khảo)
    if (prevFin && incFin) {
      const scoreDiffers =
        prev.score10 !== inc.score10 ||
        prev.score4 !== inc.score4 ||
        prev.letterGrade !== inc.letterGrade ||
        prev.isExempt !== inc.isExempt;

      if (scoreDiffers && !acceptedConflicts.has(prev.id)) {
        scoreConflicts.push({
          id: prev.id,
          courseCode: prev.courseCode,
          courseName: prev.courseName,
          semesterName: prev.semesterName,
          semesterOrder: prev.semesterOrder,
          existing: prev,
          incoming: inc,
          reason: `Điểm thay đổi từ ${prev.score4 ?? prev.letterGrade} sang ${inc.score4 ?? inc.letterGrade} — cần xác nhận trước khi ghi đè`,
        });
        keptGrades.push(prev);
        continue;
      }
    }

    // Field-level safe merge (preserve existing non-null QT/Exam scores when incoming omits them)
    const candidate: GradeRecord = {
      ...prev,
      semesterName: inc.semesterName || prev.semesterName,
      semesterOrder: inc.semesterOrder || prev.semesterOrder,
      courseCode: inc.courseCode || prev.courseCode,
      groupCode: inc.groupCode || prev.groupCode,
      courseName: inc.courseName || prev.courseName,
      credits: inc.credits > 0 ? inc.credits : prev.credits,
      processScore: inc.processScore ?? prev.processScore,
      examScore: inc.examScore ?? prev.examScore,
      score10: inc.score10 ?? prev.score10,
      score4: inc.score4 ?? prev.score4,
      letterGrade: inc.letterGrade || prev.letterGrade,
      isExempt: inc.isExempt,
      isExcludedFromGpa: inc.isExcludedFromGpa,
      inProgress: inc.inProgress,
      deletedAt: null,
    };

    // If user explicitly confirmed a score conflict (even decreasing grade after phúc khảo), take incoming scores strictly
    if (prevFin && incFin && acceptedConflicts.has(prev.id)) {
      candidate.score10 = inc.score10;
      candidate.score4 = inc.score4;
      candidate.letterGrade = inc.letterGrade;
      candidate.processScore = inc.processScore ?? prev.processScore;
      candidate.examScore = inc.examScore ?? prev.examScore;
    }

    if (gradesHaveIdenticalAcademicValues(prev, candidate)) {
      keptGrades.push(prev);
    } else {
      const nextRec: GradeRecord = { ...candidate, updatedAt: nowIso, dirty: true };
      updatedGrades.push(nextRec);
      gradesToWrite.push(nextRec);
      resultMap.set(nextRec.id, nextRec);
    }
  }

  // Handle records absent from the incoming file:
  // - Default 'merge': ALWAYS KEEP (0 deletions!)
  // - Explicit 'replace': mark removed for preview/confirmation
  const removedGrades: GradeRecord[] = [];
  for (const prev of existingGrades) {
    if (prev.deletedAt || incomingIds.has(prev.id)) continue;
    if (mode === 'replace') {
      removedGrades.push(prev);
      resultMap.delete(prev.id);
    } else {
      keptGrades.push(prev);
    }
  }

  // Merge semester summaries without wiping existing DRL / GPA fields
  const existingSemByOrder = new Map<number, SemesterSummary>();
  for (const s of existingSummaries) existingSemByOrder.set(s.semesterOrder, s);

  const mergedSemMap = new Map<number, SemesterSummary>(existingSemByOrder);
  const summariesToWrite: SemesterSummary[] = [];
  for (const incSem of incoming.semesters) {
    const prevSem = existingSemByOrder.get(incSem.semesterOrder);
    const { merged, changed } = mergeTwoSummaries(prevSem, incSem, nowIso);
    mergedSemMap.set(merged.semesterOrder, merged);
    if (changed) summariesToWrite.push(merged);
  }

  const mergedActiveGrades = Array.from(resultMap.values());
  const mergedSummaries = Array.from(mergedSemMap.values()).sort(
    (a, b) => a.semesterOrder - b.semesterOrder,
  );

  const beforeStats = computeGpaAnalytics(existingGrades, existingSummaries);
  const afterStats = computeGpaAnalytics(mergedActiveGrades, mergedSummaries);

  return {
    mode,
    addedGrades,
    updatedGrades,
    keptGrades,
    protectedFinalGrades,
    scoreConflicts,
    removedGrades,
    gradesToWrite,
    mergedActiveGrades,
    summariesToWrite,
    mergedSummaries,
    beforeStats,
    afterStats,
  };
}

// ============================================================================
// GPA Analytics, What-If Simulator & Goal Planner
// ============================================================================

export interface SemesterTrendPoint {
  semesterName: string;
  shortLabel: string;
  semesterOrder: number;
  termGpa4: number | null;
  cumGpa4: number | null;
  termCredits: number;
  drlScore: number | null;
  drlRank: string;
}

export interface InProgressSemesterBucket {
  semesterOrder: number;
  semesterName: string;
  shortLabel: string;
  credits: number;
  count: number;
}

export interface GpaAnalytics {
  gpa4: number | null;
  gpa10: number | null;
  hasGpa: boolean;
  gradedCredits: number;
  accumulatedCredits: number;
  inProgressCredits: number;
  inProgressBySemester: InProgressSemesterBucket[];
  exemptCredits: number;
  exemptAccumulatedCredits: number;
  conditionCredits: number;
  academicRank: string;
  letterCounts: Record<Exclude<LetterGrade, '' | 'M'>, number>;
  semesterTrends: SemesterTrendPoint[];
  latestCumDrl: number | null;
  bestCourses: GradeRecord[];
  lowestGpaCourses: GradeRecord[];
  officialCumGpa4: number | null;
  officialCumCredits: number | null;
  officialGpaDiff: number | null;
  officialCreditsDiff: number | null;
}

function computeExemptAccumulatedCredits(
  activeGrades: GradeRecord[],
  alreadyPassedCodes: Set<string>,
): number {
  const exemptByCode = new Map<string, number>();
  for (const g of activeGrades) {
    if (g.deletedAt || !g.isExempt || g.credits <= 0) continue;
    // Preparatory / non-accumulated exempt courses (e.g. GENG0311..0315, GENG4001) do NOT add to accumulatedCredits;
    // Curriculum exempt courses (e.g. GENG1313..1315 Tiếng Anh nâng cao 3-5) DO count toward accumulatedCredits in OU!
    if (isExcludedFromOuGpa(g.courseCode, g.credits, g.courseName)) continue;
    const codeKey = g.courseCode.trim().toUpperCase();
    if (!codeKey || alreadyPassedCodes.has(codeKey)) continue;
    const prev = exemptByCode.get(codeKey) ?? 0;
    if (g.credits > prev) exemptByCode.set(codeKey, g.credits);
  }
  let total = 0;
  for (const cr of exemptByCode.values()) total += cr;
  return total;
}

export function formatShortSemesterLabel(semesterOrder: number, fallback: string): string {
  if (semesterOrder >= 20000) {
    const year = Math.floor(semesterOrder / 10);
    const term = semesterOrder % 10;
    return `HK${term} ${String(year).slice(-2)}-${String(year + 1).slice(-2)}`;
  }
  return fallback;
}

/**
 * Deduplicates retaken courses by keeping the highest GPA score per courseCode
 * (matches OU credit system regulation).
 */
export function getEffectiveGpaGrades(
  grades: GradeRecord[],
  overrides?: Record<string, number>,
): { grade: GradeRecord; effectiveScore4: number; effectiveScore10: number }[] {
  const byCourse = new Map<
    string,
    { grade: GradeRecord; effectiveScore4: number; effectiveScore10: number }
  >();

  for (const g of grades) {
    if (g.deletedAt || isGradeExcludedFromGpa(g)) continue;

    const hasOverride = overrides && Object.prototype.hasOwnProperty.call(overrides, g.id);
    if (g.inProgress && !hasOverride) continue;

    const eff4 = hasOverride ? overrides[g.id] : g.score4;
    if (eff4 === null || eff4 === undefined) continue;

    const eff10 = hasOverride
      ? (OU_GRADE_SCALE.find((e) => e.score4 === eff4)?.min10 ?? eff4 * 2.5)
      : (g.score10 ?? eff4 * 2.5);

    const codeKey = g.courseCode.toUpperCase();
    const existing = byCourse.get(codeKey);
    if (!existing || eff4 > existing.effectiveScore4) {
      byCourse.set(codeKey, {
        grade: g,
        effectiveScore4: eff4,
        effectiveScore10: eff10,
      });
    }
  }

  return Array.from(byCourse.values());
}

export function computeGpaAnalytics(
  grades: GradeRecord[],
  summaries: SemesterSummary[],
): GpaAnalytics {
  const active = grades.filter((g) => !g.deletedAt);
  const effective = getEffectiveGpaGrades(active);

  let weighted4 = 0;
  let weighted10 = 0;
  let gradedCredits = 0;

  const letterCounts: Record<Exclude<LetterGrade, '' | 'M'>, number> = {
    'A+': 0,
    A: 0,
    'B+': 0,
    B: 0,
    'C+': 0,
    C: 0,
    'D+': 0,
    D: 0,
    F: 0,
  };

  for (const item of effective) {
    const cr = item.grade.credits;
    // Failed courses (F / 0.0) don't count toward accumulated credits in OU, but affect GPA if unretaken
    weighted4 += item.effectiveScore4 * cr;
    weighted10 += item.effectiveScore10 * cr;
    gradedCredits += cr;
    const lg = item.grade.letterGrade;
    if (lg && lg !== 'M' && lg in letterCounts) {
      letterCounts[lg as Exclude<LetterGrade, '' | 'M'>] += 1;
    }
  }

  // G04: Return null GPA (not 0.00 / "Kém") when denominator (gradedCredits) is 0!
  const hasGpa = gradedCredits > 0;
  const gpa4 = hasGpa ? Math.round((weighted4 / gradedCredits) * 100) / 100 : null;
  const gpa10 = hasGpa ? Math.round((weighted10 / gradedCredits) * 100) / 100 : null;

  const passedItems = effective.filter((e) => e.effectiveScore4 > 0);
  const passedCredits = passedItems.reduce((acc, e) => acc + e.grade.credits, 0);
  const passedCourseCodes = new Set(
    passedItems.map((e) => e.grade.courseCode.trim().toUpperCase()),
  );
  const exemptAccumulatedCredits = computeExemptAccumulatedCredits(
    active,
    passedCourseCodes,
  );
  const accumulatedCredits = passedCredits + exemptAccumulatedCredits;

  // G05: Track in-progress / ungraded credits broken down per semester (never lump two semesters together!)
  const inProgressBucketMap = new Map<number, InProgressSemesterBucket>();
  for (const g of active) {
    if (!g.inProgress || isGradeExcludedFromGpa(g)) continue;
    const existing = inProgressBucketMap.get(g.semesterOrder);
    if (!existing) {
      inProgressBucketMap.set(g.semesterOrder, {
        semesterOrder: g.semesterOrder,
        semesterName: g.semesterName,
        shortLabel: formatShortSemesterLabel(g.semesterOrder, g.semesterName),
        credits: g.credits,
        count: 1,
      });
    } else {
      existing.credits += g.credits;
      existing.count += 1;
    }
  }
  const inProgressBySemester = Array.from(inProgressBucketMap.values()).sort(
    (a, b) => a.semesterOrder - b.semesterOrder,
  );
  const inProgressCredits = inProgressBySemester.reduce((acc, b) => acc + b.credits, 0);

  const exemptCredits = active
    .filter((g) => g.isExempt)
    .reduce((acc, g) => acc + g.credits, 0);

  const conditionCredits = active
    .filter((g) => isGradeExcludedFromGpa(g) && !g.isExempt && g.credits > 0)
    .reduce((acc, g) => acc + g.credits, 0);

  // Build chronological semester trends (G08: cumulative GPA uses SAME best-attempt rule up to each term!)
  const summaryByOrder = new Map(summaries.map((s) => [s.semesterOrder, s]));
  const orders = Array.from(
    new Set([
      ...active.filter((g) => g.semesterOrder > 0).map((g) => g.semesterOrder),
      ...summaries.filter((s) => s.semesterOrder > 0).map((s) => s.semesterOrder),
    ]),
  ).sort((a, b) => a - b);

  const semesterTrends: SemesterTrendPoint[] = [];

  for (const order of orders) {
    const semGrades = active.filter(
      (g) => g.semesterOrder === order && !isGradeExcludedFromGpa(g) && !g.inProgress && g.score4 !== null,
    );
    const semSummary = summaryByOrder.get(order);
    const semName =
      semSummary?.semesterName ||
      semGrades[0]?.semesterName ||
      active.find((g) => g.semesterOrder === order)?.semesterName ||
      `HK ${order}`;

    const semCredits = semGrades.reduce((a, g) => a + g.credits, 0);
    const semWeighted4 = semGrades.reduce((a, g) => a + (g.score4 ?? 0) * g.credits, 0);

    let termGpa4 = semSummary?.termGpa4 ?? null;
    if (termGpa4 === null && semCredits > 0) {
      termGpa4 = Math.round((semWeighted4 / semCredits) * 100) / 100;
    }

    // Compute cumulative GPA strictly from courses up to `order` using unified retake deduplication (G08)
    const historyUpToOrder = active.filter((g) => g.semesterOrder > 0 && g.semesterOrder <= order);
    const effUpToOrder = getEffectiveGpaGrades(historyUpToOrder);
    const cumCr = effUpToOrder.reduce((acc, e) => acc + e.grade.credits, 0);
    const cumW4 = effUpToOrder.reduce((acc, e) => acc + e.effectiveScore4 * e.grade.credits, 0);
    const computedCumGpa4 = cumCr > 0 ? Math.round((cumW4 / cumCr) * 100) / 100 : null;

    const cumGpa4 = semSummary?.cumGpa4 ?? computedCumGpa4;

    semesterTrends.push({
      semesterName: semName,
      shortLabel: formatShortSemesterLabel(order, semName),
      semesterOrder: order,
      termGpa4,
      cumGpa4,
      termCredits: semSummary?.termCredits ?? semCredits,
      drlScore: semSummary?.drlScore ?? null,
      drlRank: semSummary?.drlRank ?? '',
    });
  }

  const drlWithScores = [...summaries]
    .filter((s) => s.cumDrlScore !== null)
    .sort((a, b) => b.semesterOrder - a.semesterOrder);
  const latestCumDrl = drlWithScores[0]?.cumDrlScore ?? null;

  // Official OU cumulative summary cross-check (only when summary is at least as recent as the latest finalized grade)
  const latestFinalizedOrder = effective.reduce(
    (max, e) => (e.grade.semesterOrder > max ? e.grade.semesterOrder : max),
    0,
  );
  const latestOfficialSummary = [...summaries]
    .filter((s) => s.cumGpa4 !== null || s.cumCredits !== null)
    .sort((a, b) => b.semesterOrder - a.semesterOrder)[0];
  const isOfficialSummaryCurrent =
    Boolean(latestOfficialSummary) &&
    (latestFinalizedOrder === 0 || latestOfficialSummary.semesterOrder >= latestFinalizedOrder);

  const officialCumGpa4 = isOfficialSummaryCurrent ? (latestOfficialSummary?.cumGpa4 ?? null) : null;
  const officialCumCredits = isOfficialSummaryCurrent ? (latestOfficialSummary?.cumCredits ?? null) : null;
  const officialGpaDiff =
    officialCumGpa4 !== null && gpa4 !== null
      ? Math.round((gpa4 - officialCumGpa4) * 100) / 100
      : null;
  const officialCreditsDiff =
    officialCumCredits !== null ? accumulatedCredits - officialCumCredits : null;

  const sortedByScore = effective.map((e) => e.grade).sort((a, b) => (b.score10 ?? 0) - (a.score10 ?? 0));
  const bestCourses = sortedByScore.slice(0, 5);
  const lowestGpaCourses = [...effective]
    .map((e) => e.grade)
    .filter((g) => (g.score4 ?? 4) < 4.0)
    .sort((a, b) => (a.score4 ?? 0) - (b.score4 ?? 0) || b.credits - a.credits);

  return {
    gpa4,
    gpa10,
    hasGpa,
    gradedCredits,
    accumulatedCredits,
    inProgressCredits,
    inProgressBySemester,
    exemptCredits,
    exemptAccumulatedCredits,
    conditionCredits,
    academicRank: classifyAcademicGpa4(gpa4),
    letterCounts,
    semesterTrends,
    latestCumDrl,
    bestCourses,
    lowestGpaCourses,
    officialCumGpa4,
    officialCumCredits,
    officialGpaDiff,
    officialCreditsDiff,
  };
}

export interface ExtraSimulatedCourse {
  credits: number;
  score4: number;
  score10: number;
}

export interface SimulationResult {
  baseGpa4: number | null;
  simulatedGpa4: number | null;
  delta: number | null;
  baseCredits: number;
  simulatedCredits: number;
  baseRank: string;
  simulatedRank: string;
}

export function simulateGpa(
  grades: GradeRecord[],
  overrides: Record<string, number>,
  extraCourses: ExtraSimulatedCourse[] = [],
  creditOverrides: Record<string, number> = {},
): SimulationResult {
  const active = grades.filter((g) => !g.deletedAt);
  const baseEff = getEffectiveGpaGrades(active);
  const simEff = getEffectiveGpaGrades(active, overrides);

  const baseCredits = baseEff.reduce((a, e) => a + e.grade.credits, 0);
  const baseWeighted = baseEff.reduce((a, e) => a + e.effectiveScore4 * e.grade.credits, 0);
  const baseGpa4 =
    baseCredits > 0 ? Math.round((baseWeighted / baseCredits) * 100) / 100 : null;

  let simCredits = 0;
  let simWeighted = 0;
  for (const e of simEff) {
    const cr =
      Object.prototype.hasOwnProperty.call(creditOverrides, e.grade.id)
        ? Math.max(0, creditOverrides[e.grade.id])
        : e.grade.credits;
    simCredits += cr;
    simWeighted += e.effectiveScore4 * cr;
  }

  for (const extra of extraCourses) {
    if (extra.credits > 0) {
      simCredits += extra.credits;
      simWeighted += extra.score4 * extra.credits;
    }
  }

  const simulatedGpa4 =
    simCredits > 0 ? Math.round((simWeighted / simCredits) * 100) / 100 : null;

  const delta =
    baseGpa4 !== null && simulatedGpa4 !== null
      ? Math.round((simulatedGpa4 - baseGpa4) * 100) / 100
      : null;

  return {
    baseGpa4,
    simulatedGpa4,
    delta,
    baseCredits,
    simulatedCredits: simCredits,
    baseRank: classifyAcademicGpa4(baseGpa4),
    simulatedRank: classifyAcademicGpa4(simulatedGpa4),
  };
}

export interface RetakeRecommendation {
  courseCode: string;
  courseName: string;
  credits: number;
  currentScore4: number;
  letterGrade: LetterGrade;
  gpaBoostIfA: number;
}

export interface GoalPlanResult {
  currentGpa4: number | null;
  currentCredits: number;
  remainingCredits: number;
  requiredAvgGpa4: number | null;
  status: 'achieved' | 'comfortable' | 'challenging' | 'needs_retake';
  retakeRecommendations: RetakeRecommendation[];
}

export function planGpaGoal(
  grades: GradeRecord[],
  targetGpa4: number,
  totalProgramCredits: number,
): GoalPlanResult {
  const active = grades.filter((g) => !g.deletedAt);
  const eff = getEffectiveGpaGrades(active);

  const currentCredits = eff.reduce((a, e) => a + e.grade.credits, 0);
  const currentWeighted = eff.reduce((a, e) => a + e.effectiveScore4 * e.grade.credits, 0);
  const currentGpa4 =
    currentCredits > 0 ? Math.round((currentWeighted / currentCredits) * 100) / 100 : null;

  const passedCodes = new Set(
    eff
      .filter((e) => e.effectiveScore4 > 0)
      .map((e) => e.grade.courseCode.trim().toUpperCase()),
  );
  const exemptAccumCredits = computeExemptAccumulatedCredits(active, passedCodes);
  const remainingCredits = Math.max(0, totalProgramCredits - currentCredits - exemptAccumCredits);
  const totalGradedTargetCredits = currentCredits + remainingCredits;

  let requiredAvgGpa4: number | null = null;
  let status: GoalPlanResult['status'] = 'comfortable';

  if (remainingCredits === 0) {
    status = currentGpa4 !== null && currentGpa4 >= targetGpa4 ? 'achieved' : 'needs_retake';
  } else {
    const neededPoints = targetGpa4 * totalGradedTargetCredits - currentWeighted;
    requiredAvgGpa4 = Math.round((neededPoints / remainingCredits) * 100) / 100;

    if (requiredAvgGpa4 <= 0) {
      requiredAvgGpa4 = 0;
      status = 'achieved';
    } else if (requiredAvgGpa4 > 4.0) {
      status = 'needs_retake';
    } else if (requiredAvgGpa4 >= 3.6) {
      status = 'challenging';
    } else {
      status = 'comfortable';
    }
  }

  const denom = Math.max(currentCredits, totalGradedTargetCredits);
  const retakeRecommendations: RetakeRecommendation[] = eff
    .filter((e) => e.effectiveScore4 < 4.0)
    .map((e) => ({
      courseCode: e.grade.courseCode,
      courseName: e.grade.courseName,
      credits: e.grade.credits,
      currentScore4: e.effectiveScore4,
      letterGrade: e.grade.letterGrade,
      gpaBoostIfA:
        denom > 0
          ? Math.round((((4.0 - e.effectiveScore4) * e.grade.credits) / denom) * 1000) / 1000
          : 0,
    }))
    .sort((a, b) => b.gpaBoostIfA - a.gpaBoostIfA);

  return {
    currentGpa4,
    currentCredits,
    remainingCredits,
    requiredAvgGpa4,
    status,
    retakeRecommendations,
  };
}

// ============================================================================
// Simulator Course Reconciliation (G06 & G07 — Never Double-Count or Keep Ghosts)
// ============================================================================

export interface SimCourseEditLike {
  credits?: number;
  processWeight?: number;
  processScore?: string;
  finalScore?: string;
  customWeightOpen?: boolean;
}

export interface CustomSimCourseLike {
  id: string;
  courseCode: string;
  courseName: string;
  credits: number;
  processWeight: number;
  processScore: string;
  finalScore: string;
  customWeightOpen?: boolean;
  semesterOrder?: number;
  semesterKey?: string;
  groupCode?: string;
  source?: 'tkb' | 'manual';
}

/**
 * Reconciles temporary TKB/custom simulator courses against real transcript grades:
 * - G06: When a TKB-imported custom course now appears as an `inProgress` transcript grade
 *   in the same semester, migrates any typed scores into `simCourseEdits[grade.id]` and removes the duplicate.
 * - G07: When a matching course is finalized (`!inProgress && score4 !== null`), removes the
 *   stale temporary prediction from `customCourses` and clears finalized edits from `simCourseEdits`
 *   so official GPA is never inflated by old predictions!
 */
export function reconcileSimulatorCourses<
  TCustom extends CustomSimCourseLike,
  TEdit extends SimCourseEditLike,
>(
  customCourses: TCustom[],
  simCourseEdits: Record<string, TEdit>,
  activeGrades: GradeRecord[],
): {
  customCourses: TCustom[];
  simCourseEdits: Record<string, TEdit>;
  changed: boolean;
} {
  const active = activeGrades.filter((g) => !g.deletedAt && !isGradeExcludedFromGpa(g));
  const nextEdits: Record<string, TEdit> = { ...simCourseEdits };
  const nextCustom: TCustom[] = [];
  let changed = false;

  // Clean up simCourseEdits for grades that are now finalized (G07)
  for (const g of active) {
    if (!g.inProgress && isGradeFinalized(g) && Object.prototype.hasOwnProperty.call(nextEdits, g.id)) {
      delete nextEdits[g.id];
      changed = true;
    }
  }

  for (const custom of customCourses) {
    const normCode = custom.courseCode.trim().toUpperCase();
    if (!normCode) {
      nextCustom.push(custom);
      continue;
    }

    const customOrder =
      custom.semesterOrder ??
      (custom.semesterKey && /^\d{5}$/.test(custom.semesterKey)
        ? Number(custom.semesterKey)
        : undefined);

    const sameCodeGrades = active.filter(
      (g) => g.courseCode.trim().toUpperCase() === normCode,
    );

    // Match strictly by semesterOrder when known; for legacy stored custom courses without semesterOrder,
    // prefer inProgress grade or latest finalized grade of the same courseCode (unless custom explicitly belongs to another future semester).
    const matchingGrades =
      customOrder !== undefined
        ? sameCodeGrades.filter((g) => g.semesterOrder === customOrder)
        : sameCodeGrades;

    if (matchingGrades.length === 0) {
      nextCustom.push(custom);
      continue;
    }

    const inProgMatch = matchingGrades.find((g) => g.inProgress);
    if (inProgMatch) {
      // G06: Migrate typed prediction onto the official in-progress transcript row & drop duplicate!
      const prevEdit = nextEdits[inProgMatch.id];
      const hasUserInput = Boolean(
        custom.processScore.trim() || custom.finalScore.trim(),
      );
      if (hasUserInput && (!prevEdit || (!prevEdit.processScore && !prevEdit.finalScore))) {
        nextEdits[inProgMatch.id] = {
          ...(prevEdit ?? {}),
          credits: custom.credits,
          processWeight: custom.processWeight,
          processScore: custom.processScore,
          finalScore: custom.finalScore,
          customWeightOpen: custom.customWeightOpen,
        } as TEdit;
      }
      changed = true;
      continue;
    }

    const finalizedMatch = matchingGrades.find((g) => isGradeFinalized(g));
    if (finalizedMatch) {
      // G07: Course has been officially finalized -> drop obsolete temporary prediction!
      changed = true;
      continue;
    }

    nextCustom.push(custom);
  }

  return {
    customCourses: nextCustom,
    simCourseEdits: nextEdits,
    changed,
  };
}
