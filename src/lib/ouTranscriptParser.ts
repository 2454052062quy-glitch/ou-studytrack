import type {
  GradeRecord,
  LetterGrade,
  ParsedTranscriptResult,
  SemesterSummary,
  SkippedExcelRow,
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

export function classifyAcademicGpa4(gpa4: number): string {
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

function cellNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = cellStr(v).replace(',', '.');
  if (!s) return null;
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

function deterministicUuid(seed: string): string {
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

function parseSemesterOrder(name: string): number {
  const norm = normalizeText(name);
  if (norm.includes('bao luu')) return 0;
  const match = norm.match(/hoc ky\s*(\d+)\s*[-–]\s*nam hoc\s*(\d{4})/);
  if (match) {
    const term = Number(match[1]);
    const startYear = Number(match[2]);
    return startYear * 10 + term;
  }
  const yearMatch = norm.match(/(\d{4})/);
  return yearMatch ? Number(yearMatch[1]) * 10 : 1;
}

function isSemesterBanner(firstCell: string): boolean {
  const norm = normalizeText(firstCell);
  return /^hoc ky\s*\d+\s*[-–]\s*nam hoc/i.test(norm) || norm === 'bao luu';
}

function isNonCourseCode(code: string): boolean {
  const up = code.toUpperCase();
  return up.startsWith('_') || up.startsWith('TEST');
}

/**
 * OU official rule: GDQP (DEDU*) and GDTC (PEDU*) are required pass/fail credits
 * and are excluded from GPA & accumulated credit count.
 */
export function isExcludedFromOuGpa(courseCode: string, credits: number): boolean {
  const up = courseCode.toUpperCase();
  if (credits <= 0) return true;
  if (up.startsWith('DEDU') || up.startsWith('PEDU')) return true;
  if (isNonCourseCode(up)) return true;
  return false;
}

function normalizeLetterGrade(raw: string): LetterGrade {
  const up = raw.trim().toUpperCase();
  const valid: LetterGrade[] = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D', 'F', 'M'];
  return (valid.includes(up as LetterGrade) ? up : '') as LetterGrade;
}

/**
 * Pure parser for OU "Xem điểm -> Xuất Excel" (.xlsx) rows.
 */
export function parseOuTranscriptRows(rows: unknown[][]): ParsedTranscriptResult {
  const grades: GradeRecord[] = [];
  const summaryMap = new Map<string, SemesterSummary>();
  const skippedRows: SkippedExcelRow[] = [];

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
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'Không tìm thấy dòng tiêu đề chuẩn Bảng điểm OU (Mã MH, Tên môn học, Số tín chỉ, Điểm TK).',
    );
  }

  let currentSemester = 'Chưa phân học kỳ';
  let currentOrder = 1;
  const nowIso = new Date().toISOString();

  const ensureSummary = (semName: string, semOrder: number): SemesterSummary => {
    let existing = summaryMap.get(semName);
    if (!existing) {
      existing = {
        id: deterministicUuid(`sem|${semOrder}|${semName}`),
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
      summaryMap.set(semName, existing);
    }
    return existing;
  };

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row) || row.every((c) => cellStr(c) === '')) continue;

    const firstCell = cellStr(row[0]);
    const secondCell = cellStr(row[1]);

    // 1. Semester banner row
    if (isSemesterBanner(firstCell)) {
      currentSemester = firstCell;
      currentOrder = parseSemesterOrder(firstCell);
      ensureSummary(currentSemester, currentOrder);
      continue;
    }

    // 2. Semester summary rows (individual key-value or merged line starting with "-")
    if (firstCell.startsWith('-')) {
      const summary = ensureSummary(currentSemester, currentOrder);
      const normFirst = normalizeText(firstCell);

      // Merged single-cell summary banner contains 2+ summary segments (e.g., "- Điểm TB...- Số tín chỉ...")
      const segmentMatches = normFirst.match(/-\s*(diem|so tin chi|xep loai|phan loai)/g);
      if ((segmentMatches?.length ?? 0) >= 2) {
        const grabNum = (pattern: RegExp) => {
          const m = firstCell.match(pattern);
          return m ? cellNum(m[1]) : null;
        };
        const tGpa = grabNum(/Điểm trung bình học kỳ hệ 4\s*:\s*([0-9.,]+)/i);
        if (tGpa !== null) summary.termGpa4 = tGpa;
        const tCr = grabNum(/Số tín chỉ đạt học kỳ\s*:\s*([0-9.,]+)/i);
        if (tCr !== null) summary.termCredits = tCr;
        const drl = grabNum(/Điểm rèn luyện học kỳ\s*:\s*([0-9.,]+)/i);
        if (drl !== null) summary.drlScore = drl;
        const cGpa = grabNum(/Điểm trung bình tích lũy hệ 4\s*:\s*([0-9.,]+)/i);
        if (cGpa !== null) summary.cumGpa4 = cGpa;
        const cCr = grabNum(/Số tín chỉ tích lũy\s*:\s*([0-9.,]+)/i);
        if (cCr !== null) summary.cumCredits = cCr;
        const cDrl = grabNum(/Điểm rèn luyện tích lũy\s*:\s*([0-9.,]+)/i);
        if (cDrl !== null) summary.cumDrlScore = cDrl;

        const drlRankM = firstCell.match(/Xếp loại điểm rèn luyện\s*:\s*([^-]+)/i);
        if (drlRankM && drlRankM[1].trim()) summary.drlRank = drlRankM[1].normalize('NFC').trim();
        const acadRankM = firstCell.match(/Phân loại điểm trung bình HK\s*:\s*([^-]+)/i);
        if (acadRankM && acadRankM[1].trim()) summary.academicRank = acadRankM[1].normalize('NFC').trim();
        continue;
      }

      // Individual key-value summary line (label in col A, value in col B)
      const valNum = cellNum(row[1]);
      if (normFirst.includes('diem trung binh hoc ky he 4') && valNum !== null) {
        summary.termGpa4 = valNum;
      } else if (normFirst.includes('so tin chi dat hoc ky') && valNum !== null) {
        summary.termCredits = valNum;
      } else if (normFirst.includes('diem ren luyen hoc ky') && valNum !== null) {
        summary.drlScore = valNum;
      } else if (normFirst.includes('xep loai diem ren luyen') && secondCell) {
        summary.drlRank = secondCell;
      } else if (normFirst.includes('diem trung binh tich luy he 4') && valNum !== null) {
        summary.cumGpa4 = valNum;
      } else if (normFirst.includes('so tin chi tich luy') && valNum !== null) {
        summary.cumCredits = valNum;
      } else if (normFirst.includes('diem ren luyen tich luy') && valNum !== null) {
        summary.cumDrlScore = valNum;
      } else if (normFirst.includes('phan loai diem trung binh') && secondCell) {
        summary.academicRank = secondCell;
      }
      continue;
    }

    // 3. Course grade row (first cell is numeric STT)
    const sttNum = cellNum(row[0]);
    const courseCode = cellStr(row[colCode]);
    const courseName = cellStr(row[colName]);
    if (sttNum === null || !courseCode) continue;

    const credits = cellNum(row[colCredits]) ?? 0;
    if (isNonCourseCode(courseCode)) {
      skippedRows.push({
        rowNumber: i + 1,
        courseCode,
        courseName,
        reason: 'Khoản thu / lịch xếp lớp (không phải môn học)',
      });
      continue;
    }

    const groupCode = cellStr(row[colGroup]);
    const processScore = cellNum(row[colProcess]);
    const examScore = cellNum(row[colExam]);
    const score10Raw = cellStr(row[colScore10]);
    const score10 = cellNum(row[colScore10]);
    const score4Raw = cellNum(row[colScore4]);
    const letterRaw = normalizeLetterGrade(cellStr(row[colLetter]));

    const isExempt =
      currentOrder === 0 ||
      letterRaw === 'M' ||
      score10Raw.toUpperCase() === 'M';

    let score4 = score4Raw;
    let letterGrade: LetterGrade = letterRaw;
    if (!isExempt && score10 !== null && (score4 === null || !letterGrade)) {
      const converted = score10ToOuGrade(score10);
      if (score4 === null) score4 = converted.score4;
      if (!letterGrade) letterGrade = converted.letter;
    }

    const isExcludedFromGpa =
      isExempt || isExcludedFromOuGpa(courseCode, credits);

    const inProgress =
      !isExempt &&
      score10 === null &&
      score4 === null &&
      !letterGrade;

    grades.push({
      id: deterministicUuid(`grade|${currentOrder}|${courseCode}|${groupCode}`),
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
    });
  }

  const semesters = Array.from(summaryMap.values())
    .filter((s) => s.semesterOrder > 0)
    .sort((a, b) => a.semesterOrder - b.semesterOrder);

  return { grades, semesters, skippedRows };
}

export async function parseOuTranscriptExcelFile(
  file: File,
): Promise<ParsedTranscriptResult> {
  const { readSheet } = await import('read-excel-file/browser');
  const rows = await readSheet(file);
  return parseOuTranscriptRows(rows as unknown[][]);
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

export interface GpaAnalytics {
  gpa4: number;
  gpa10: number;
  accumulatedCredits: number;
  inProgressCredits: number;
  exemptCredits: number;
  conditionCredits: number;
  academicRank: string;
  letterCounts: Record<Exclude<LetterGrade, '' | 'M'>, number>;
  semesterTrends: SemesterTrendPoint[];
  latestCumDrl: number | null;
  bestCourses: GradeRecord[];
  lowestGpaCourses: GradeRecord[];
}

function formatShortSemesterLabel(semesterOrder: number, fallback: string): string {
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
function getEffectiveGpaGrades(
  grades: GradeRecord[],
  overrides?: Record<string, number>,
): { grade: GradeRecord; effectiveScore4: number; effectiveScore10: number }[] {
  const byCourse = new Map<
    string,
    { grade: GradeRecord; effectiveScore4: number; effectiveScore10: number }
  >();

  for (const g of grades) {
    if (g.deletedAt || g.isExcludedFromGpa || g.isExempt) continue;

    const hasOverride = overrides && Object.prototype.hasOwnProperty.call(overrides, g.id);
    if (g.inProgress && !hasOverride) continue;

    const eff4 = hasOverride ? overrides[g.id] : g.score4;
    if (eff4 === null || eff4 === undefined) continue;

    const eff10 = hasOverride
      ? (OU_GRADE_SCALE.find((e) => e.score4 === eff4)?.min10 ?? eff4 * 2.5)
      : (g.score10 ?? eff4 * 2.5);

    const existing = byCourse.get(g.courseCode);
    if (!existing || eff4 > existing.effectiveScore4) {
      byCourse.set(g.courseCode, {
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
  let totalCredits = 0;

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
    totalCredits += cr;
    const lg = item.grade.letterGrade;
    if (lg && lg !== 'M' && lg in letterCounts) {
      letterCounts[lg as Exclude<LetterGrade, '' | 'M'>] += 1;
    }
  }

  const gpa4 = totalCredits > 0 ? Math.round((weighted4 / totalCredits) * 100) / 100 : 0;
  const gpa10 = totalCredits > 0 ? Math.round((weighted10 / totalCredits) * 100) / 100 : 0;

  const passedCredits = effective
    .filter((e) => e.effectiveScore4 > 0)
    .reduce((acc, e) => acc + e.grade.credits, 0);

  const inProgressCredits = active
    .filter((g) => g.inProgress && !g.isExcludedFromGpa)
    .reduce((acc, g) => acc + g.credits, 0);

  const exemptCredits = active
    .filter((g) => g.isExempt)
    .reduce((acc, g) => acc + g.credits, 0);

  const conditionCredits = active
    .filter((g) => g.isExcludedFromGpa && !g.isExempt && g.credits > 0)
    .reduce((acc, g) => acc + g.credits, 0);

  // Build chronological semester trends
  const summaryByOrder = new Map(summaries.map((s) => [s.semesterOrder, s]));
  const orders = Array.from(
    new Set([
      ...active.filter((g) => g.semesterOrder > 0).map((g) => g.semesterOrder),
      ...summaries.filter((s) => s.semesterOrder > 0).map((s) => s.semesterOrder),
    ]),
  ).sort((a, b) => a - b);

  let runningWeighted4 = 0;
  let runningCredits = 0;
  const semesterTrends: SemesterTrendPoint[] = [];

  for (const order of orders) {
    const semGrades = active.filter(
      (g) => g.semesterOrder === order && !g.isExcludedFromGpa && !g.isExempt && !g.inProgress && g.score4 !== null,
    );
    const semSummary = summaryByOrder.get(order);
    const semName =
      semSummary?.semesterName || semGrades[0]?.semesterName || `HK ${order}`;

    const semCredits = semGrades.reduce((a, g) => a + g.credits, 0);
    const semWeighted4 = semGrades.reduce((a, g) => a + (g.score4 ?? 0) * g.credits, 0);

    let termGpa4 = semSummary?.termGpa4 ?? null;
    if (termGpa4 === null && semCredits > 0) {
      termGpa4 = Math.round((semWeighted4 / semCredits) * 100) / 100;
    }

    if (semCredits > 0) {
      runningWeighted4 += semWeighted4;
      runningCredits += semCredits;
    }

    const cumGpa4 =
      semSummary?.cumGpa4 ??
      (runningCredits > 0 ? Math.round((runningWeighted4 / runningCredits) * 100) / 100 : null);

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

  const sortedByScore = effective.map((e) => e.grade).sort((a, b) => (b.score10 ?? 0) - (a.score10 ?? 0));
  const bestCourses = sortedByScore.slice(0, 5);
  const lowestGpaCourses = [...effective]
    .map((e) => e.grade)
    .filter((g) => (g.score4 ?? 4) < 4.0)
    .sort((a, b) => (a.score4 ?? 0) - (b.score4 ?? 0) || b.credits - a.credits);

  return {
    gpa4,
    gpa10,
    accumulatedCredits: passedCredits,
    inProgressCredits,
    exemptCredits,
    conditionCredits,
    academicRank: classifyAcademicGpa4(gpa4),
    letterCounts,
    semesterTrends,
    latestCumDrl,
    bestCourses,
    lowestGpaCourses,
  };
}

export interface ExtraSimulatedCourse {
  credits: number;
  score4: number;
  score10: number;
}

export interface SimulationResult {
  baseGpa4: number;
  simulatedGpa4: number;
  delta: number;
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
    baseCredits > 0 ? Math.round((baseWeighted / baseCredits) * 100) / 100 : 0;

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
    simCredits > 0 ? Math.round((simWeighted / simCredits) * 100) / 100 : 0;

  return {
    baseGpa4,
    simulatedGpa4,
    delta: Math.round((simulatedGpa4 - baseGpa4) * 100) / 100,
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
  currentGpa4: number;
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
    currentCredits > 0 ? Math.round((currentWeighted / currentCredits) * 100) / 100 : 0;

  const remainingCredits = Math.max(0, totalProgramCredits - currentCredits);

  let requiredAvgGpa4: number | null = null;
  let status: GoalPlanResult['status'] = 'comfortable';

  if (remainingCredits === 0) {
    status = currentGpa4 >= targetGpa4 ? 'achieved' : 'needs_retake';
  } else {
    const neededPoints = targetGpa4 * totalProgramCredits - currentWeighted;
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

  const denom = Math.max(currentCredits, totalProgramCredits);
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
