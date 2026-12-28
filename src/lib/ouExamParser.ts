import type { TaskItem } from '../types/models';
import { formatTimeHHMM, toLocalDateKey } from './dateUtils';
import { touchExtrasSyncMeta } from './studyExtras';

export interface ExamRecord {
  id: string;
  examType: string; // e.g., "Thi kết thúc môn"
  courseCode: string;
  courseName: string;
  groupCode: string;
  seatCount?: number;
  examDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  startAt: string; // ISO 8601 +07:00
  room: string;
  location: string;
  note: string;
  isBanned: boolean;
  startPeriod?: number;
  /** Optional metadata for ambiguous Excel Date cells (E01) so preview shows source vs alternate date */
  rawExcelDateYmd?: string;
  altSwappedDateYmd?: string;
  isAmbiguousExcelDate?: boolean;
  wasAutoSwapped?: boolean;
}

export interface RescheduledExamMatch {
  incoming: ExamRecord;
  existing: ExamRecord;
  kind: 'same_slot_update' | 'rescheduled_date';
}

export interface ParsedExamResult {
  exams: ExamRecord[];
  warnings: string[];
}

export interface ExamCountdown {
  daysLeft: number;
  hoursLeft: number;
  label: string;
  urgency: 'past' | 'today' | 'soon' | 'upcoming';
}

const EXAMS_STORAGE_KEY = 'ou-track-exams-v1';
type ExamsListener = (exams: ExamRecord[]) => void;
const examListeners = new Set<ExamsListener>();
let examsStorageBound = false;

export function loadExams(): ExamRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(EXAMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExamRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveExams(
  exams: ExamRecord[],
  options?: { fromCloud?: boolean },
): ExamRecord[] {
  const sorted = [...exams].sort((a, b) => a.startAt.localeCompare(b.startAt));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(EXAMS_STORAGE_KEY, JSON.stringify(sorted));
    } catch {
      // Ignore quota errors
    }
  }
  if (!options?.fromCloud) {
    touchExtrasSyncMeta('exams');
  }
  for (const fn of examListeners) fn(sorted);
  return sorted;
}

export function subscribeExams(fn: ExamsListener): () => void {
  if (typeof window !== 'undefined' && !examsStorageBound) {
    examsStorageBound = true;
    window.addEventListener('storage', (ev) => {
      if (ev.key !== EXAMS_STORAGE_KEY) return;
      const latest = loadExams();
      for (const l of examListeners) l(latest);
    });
  }
  examListeners.add(fn);
  return () => {
    examListeners.delete(fn);
  };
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

function toYmd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseTimeCell(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const hh = String(raw.getUTCHours()).padStart(2, '0');
    const mm = String(raw.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  if (typeof raw === 'number' && raw >= 0 && raw < 1) {
    const totalMins = Math.round(raw * 24 * 60);
    const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
    const mm = String(totalMins % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  const str = String(raw ?? '').trim();
  const match = str.match(/(\d{1,2})[:hHgG](\d{2})/);
  if (match) {
    return `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`;
  }
  return '07:30';
}

interface RawDateCandidate {
  asIsYmd: string;
  swappedYmd?: string;
  isExcelDateObj: boolean;
}

function extractDateCandidate(raw: unknown): RawDateCandidate | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    // read-excel-file returns UTC midnight Dates for Excel date serials
    const y = raw.getUTCFullYear();
    const m = raw.getUTCMonth() + 1;
    const d = raw.getUTCDate();
    const asIsYmd = toYmd(y, m, d);
    // OU's Excel export writes DD/MM/YYYY strings that Excel US-locale parses as M/D/YYYY when DD <= 12!
    // So e.g. "10/01/2027" becomes Date(2027-10-01) -> swapped (y, d, m) = "2027-01-10"!
    const swappedYmd = m <= 12 && d <= 12 && m !== d ? toYmd(y, d, m) : undefined;
    return { asIsYmd, swappedYmd, isExcelDateObj: true };
  }

  const str = String(raw ?? '').trim();
  if (!str) return null;

  // ISO YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return {
      asIsYmd: toYmd(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3])),
      isExcelDateObj: false,
    };
  }

  // Vietnamese DD/MM/YYYY or DD/M/YYYY
  const vnMatch = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (vnMatch) {
    const d = Number(vnMatch[1]);
    const m = Number(vnMatch[2]);
    let y = Number(vnMatch[3]);
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return { asIsYmd: toYmd(y, m, d), isExcelDateObj: false };
    }
  }
  return null;
}

function ymdToMs(ymd: string): number {
  return new Date(`${ymd}T00:00:00+07:00`).getTime();
}

/**
 * Parses OU Exam Schedule rows from `tienichsv.ou.edu.vn` -> Xem lịch thi -> Xuất Excel.
 * Automatically heals Excel's US-locale M/D/YYYY swap on days 1..12 (e.g., 10/1/2027 parsed as Oct 1 -> Jan 10).
 */
export function parseOuExamRows(rows: unknown[][]): ParsedExamResult {
  const warnings: string[] = [];
  if (!rows || rows.length === 0) {
    return { exams: [], warnings: ['File trống hoặc không có dòng dữ liệu.'] };
  }

  // Locate header row
  let headerIdx = -1;
  const col = {
    code: 1,
    name: 2,
    group: 3,
    seats: 4,
    date: 5,
    time: 6,
    room: 7,
    location: 8,
    note: 9,
    banned: 10,
    period: 11,
  };

  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const row = rows[i] ?? [];
    const norm = row.map(normalizeHeader);
    const codeIdx = norm.findIndex((c) => c === 'ma mh' || c.includes('ma mon'));
    const dateIdx = norm.findIndex((c) => c.includes('ngay thi'));
    if (codeIdx !== -1 && dateIdx !== -1) {
      headerIdx = i;
      col.code = codeIdx;
      col.date = dateIdx;
      const findCol = (preds: string[], fallback: number) => {
        const idx = norm.findIndex((c) => preds.some((p) => c.includes(p)));
        return idx !== -1 ? idx : fallback;
      };
      col.name = findCol(['ten mon'], codeIdx + 1);
      col.group = findCol(['nhom thi', 'nhom'], codeIdx + 2);
      col.seats = findCol(['si so'], -1);
      col.time = findCol(['gio bat dau', 'gio thi'], dateIdx + 1);
      col.room = findCol(['phong thi', 'phong'], dateIdx + 2);
      col.location = findCol(['dia diem', 'co so'], -1);
      col.note = findCol(['gc du thi', 'ghi chu'], -1);
      col.banned = findCol(['cam thi'], -1);
      col.period = findCol(['tiet bat dau', 'tiet'], -1);
      break;
    }
  }

  if (headerIdx === -1) {
    return {
      exams: [],
      warnings: [
        'Không tìm thấy tiêu đề bảng Lịch thi chuẩn OU (cần cột "Mã MH" và "Ngày thi").',
      ],
    };
  }

  interface PendingExamRow {
    examType: string;
    courseCode: string;
    courseName: string;
    groupCode: string;
    seatCount?: number;
    dateCand: RawDateCandidate;
    startTime: string;
    room: string;
    location: string;
    note: string;
    isBanned: boolean;
    startPeriod?: number;
  }

  let currentExamType = 'Thi kết thúc môn';
  const pending: PendingExamRow[] = [];

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const firstNonEmpty = row.find((cell) => String(cell ?? '').trim().length > 0);
    if (!firstNonEmpty) continue;

    const firstStr = String(firstNonEmpty).trim();
    if (/^kỳ thi\s*:/i.test(firstStr) || /^ky thi\s*:/i.test(normalizeHeader(firstStr))) {
      const cleaned = firstStr.replace(/^[^:]+:\s*/, '').trim();
      if (cleaned) currentExamType = cleaned;
      continue;
    }

    const courseCode = String(row[col.code] ?? '').trim().toUpperCase();
    const courseName = String(row[col.name] ?? '').trim();
    if (!courseCode || !courseName) continue;

    const dateCand = extractDateCandidate(row[col.date]);
    if (!dateCand) {
      warnings.push(`Bỏ qua dòng ${r + 1} (${courseCode}): Không đọc được ngày thi.`);
      continue;
    }

    const groupCode = String(row[col.group] ?? '').trim();
    const seatRaw = col.seats >= 0 ? Number(row[col.seats]) : NaN;
    const periodRaw = col.period >= 0 ? Number(row[col.period]) : NaN;
    const bannedStr = col.banned >= 0 ? normalizeHeader(row[col.banned]) : '';
    const isBanned =
      Boolean(bannedStr) &&
      bannedStr !== '0' &&
      bannedStr !== 'khong' &&
      bannedStr !== 'false' &&
      bannedStr !== 'no';

    pending.push({
      examType: currentExamType,
      courseCode,
      courseName,
      groupCode,
      seatCount: Number.isFinite(seatRaw) && seatRaw > 0 ? seatRaw : undefined,
      dateCand,
      startTime: parseTimeCell(row[col.time]),
      room: String(row[col.room] ?? '').trim(),
      location: col.location >= 0 ? String(row[col.location] ?? '').trim() : '',
      note: col.note >= 0 ? String(row[col.note] ?? '').trim() : '',
      isBanned,
      startPeriod: Number.isFinite(periodRaw) && periodRaw > 0 ? periodRaw : undefined,
    });
  }

  // Build anchor timestamps from unambiguous Vietnamese DD/MM/YYYY string rows
  const anchorTimes = pending
    .filter((p) => !p.dateCand.isExcelDateObj)
    .map((p) => ymdToMs(p.dateCand.asIsYmd))
    .sort((a, b) => a - b);

  const medianAnchor =
    anchorTimes.length > 0 ? anchorTimes[Math.floor(anchorTimes.length / 2)] : null;

  // E01: Heal Excel M/D/YYYY swapped dates ONLY when unambiguous text-date anchor rows
  // prove a large locale-swap discrepancy (>35 days closer to the exam period median).
  // NEVER blindly swap a genuine Excel Date object (e.g., 2027-01-05) when no text anchor exists!
  const exams: ExamRecord[] = pending.map((p) => {
    let resolvedYmd = p.dateCand.asIsYmd;
    let wasAutoSwapped = false;
    const isAmbiguousExcelDate = Boolean(p.dateCand.isExcelDateObj && p.dateCand.swappedYmd);

    if (isAmbiguousExcelDate && p.dateCand.swappedYmd && medianAnchor !== null) {
      const diffAsIs = Math.abs(ymdToMs(p.dateCand.asIsYmd) - medianAnchor);
      const diffSwapped = Math.abs(ymdToMs(p.dateCand.swappedYmd) - medianAnchor);
      const THIRTY_FIVE_DAYS_MS = 35 * 86_400_000;
      if (diffSwapped < diffAsIs && diffAsIs - diffSwapped > THIRTY_FIVE_DAYS_MS) {
        resolvedYmd = p.dateCand.swappedYmd;
        wasAutoSwapped = true;
      }
    }

    const startAt = `${resolvedYmd}T${p.startTime}:00+07:00`;
    const id = `exam-${p.courseCode}-${resolvedYmd}-${p.startTime.replace(':', '')}-${p.groupCode || '0'}`;

    return {
      id,
      examType: p.examType,
      courseCode: p.courseCode,
      courseName: p.courseName,
      groupCode: p.groupCode,
      seatCount: p.seatCount,
      examDate: resolvedYmd,
      startTime: p.startTime,
      startAt,
      room: p.room,
      location: p.location,
      note: p.note,
      isBanned: p.isBanned,
      startPeriod: p.startPeriod,
      ...(isAmbiguousExcelDate
        ? {
            rawExcelDateYmd: p.dateCand.asIsYmd,
            altSwappedDateYmd: p.dateCand.swappedYmd,
            isAmbiguousExcelDate: true,
            wasAutoSwapped,
          }
        : {}),
    };
  });

  // Deduplicate by ID and sort chronologically
  const dedup = new Map<string, ExamRecord>();
  for (const ex of exams) dedup.set(ex.id, ex);

  return {
    exams: Array.from(dedup.values()).sort((a, b) => a.startAt.localeCompare(b.startAt)),
    warnings,
  };
}

/**
 * Switches an ambiguous Excel-date ExamRecord between its raw Excel Date and swapped DD/MM <-> MM/DD date,
 * recomputing deterministic `id`, `examDate`, and `startAt`.
 */
export function toggleExamAmbiguousDate(exam: ExamRecord): ExamRecord {
  if (!exam.rawExcelDateYmd || !exam.altSwappedDateYmd) return exam;
  const nextYmd =
    exam.examDate === exam.rawExcelDateYmd
      ? exam.altSwappedDateYmd
      : exam.rawExcelDateYmd;
  const startAt = `${nextYmd}T${exam.startTime}:00+07:00`;
  const id = `exam-${exam.courseCode}-${nextYmd}-${exam.startTime.replace(':', '')}-${exam.groupCode || '0'}`;
  return {
    ...exam,
    id,
    examDate: nextYmd,
    startAt,
    wasAutoSwapped: nextYmd === exam.altSwappedDateYmd,
  };
}

/**
 * Detects both exact-slot updates (E02: room/location changed) and rescheduled exam dates (E03:
 * same courseCode + groupCode + examType within 90 days whose date/time moved).
 */
export function detectRescheduledExamMatches(
  existingExams: ExamRecord[],
  incomingExams: ExamRecord[],
): RescheduledExamMatch[] {
  const existingById = new Map(existingExams.map((e) => [e.id, e]));
  const matches: RescheduledExamMatch[] = [];
  const NINETY_DAYS_MS = 90 * 86_400_000;

  for (const inc of incomingExams) {
    const exact = existingById.get(inc.id);
    if (exact) {
      const changed =
        exact.room !== inc.room ||
        exact.location !== inc.location ||
        exact.note !== inc.note ||
        exact.courseName !== inc.courseName;
      if (changed) {
        matches.push({ incoming: inc, existing: exact, kind: 'same_slot_update' });
      }
      continue;
    }

    const incMs = new Date(inc.startAt).getTime();
    const candidate = existingExams.find((ex) => {
      if (ex.courseCode.toUpperCase() !== inc.courseCode.toUpperCase()) return false;
      if ((ex.groupCode || '').toUpperCase() !== (inc.groupCode || '').toUpperCase()) return false;
      if (normalizeHeader(ex.examType) !== normalizeHeader(inc.examType)) return false;
      if (ex.examDate === inc.examDate && ex.startTime === inc.startTime) return false;
      const exMs = new Date(ex.startAt).getTime();
      if (Number.isNaN(incMs) || Number.isNaN(exMs)) return true;
      return Math.abs(incMs - exMs) <= NINETY_DAYS_MS;
    });

    if (candidate) {
      matches.push({ incoming: inc, existing: candidate, kind: 'rescheduled_date' });
    }
  }

  return matches;
}

export async function parseOuExamExcelFile(file: File): Promise<ParsedExamResult> {
  const { readSheet } = await import('read-excel-file/browser');
  const rows = await readSheet(file);
  return parseOuExamRows(rows as unknown[][]);
}

export function formatExamCountdown(exam: Pick<ExamRecord, 'startAt'>, now = new Date()): ExamCountdown {
  const diffMs = new Date(exam.startAt).getTime() - now.getTime();
  if (Number.isNaN(diffMs) || diffMs < -90 * 60_000) {
    return { daysLeft: -1, hoursLeft: -1, label: 'Đã thi', urgency: 'past' };
  }
  if (diffMs <= 0) {
    return { daysLeft: 0, hoursLeft: 0, label: 'Đang diễn ra', urgency: 'today' };
  }
  const totalHours = Math.ceil(diffMs / 3_600_000);
  const daysLeft = Math.floor(diffMs / 86_400_000);
  if (totalHours < 24) {
    const label = totalHours <= 1 ? 'Còn < 1 giờ' : `Còn ${totalHours} giờ`;
    return { daysLeft: 0, hoursLeft: totalHours, label, urgency: 'today' };
  }
  if (daysLeft <= 3) {
    return { daysLeft, hoursLeft: totalHours, label: `Còn ${daysLeft} ngày`, urgency: 'soon' };
  }
  return { daysLeft, hoursLeft: totalHours, label: `Còn ${daysLeft} ngày`, urgency: 'upcoming' };
}

/**
 * Self-heals missing ExamRecord entries from synced `oumate-exam-*` tasks in IndexedDB/Supabase
 * (e.g. when logging in on a new phone or recovering legacy exams imported before cloud extras sync).
 */
export function reconstructExamsFromTasks(tasks: TaskItem[]): ExamRecord[] {
  const byId = new Map<string, ExamRecord>();

  for (const t of tasks) {
    if (t.deletedAt || !t.externalId || !t.externalId.startsWith('oumate-exam-')) continue;
    const examId = t.externalId.slice('oumate-exam-'.length).trim();
    if (!examId) continue;

    const due = new Date(t.dueAt);
    if (Number.isNaN(due.getTime())) continue;
    const examDate = toLocalDateKey(due);
    const startTime = formatTimeHHMM(t.dueAt);
    const startAt = `${examDate}T${startTime}:00+07:00`;

    // Parse title: "Thi Dự báo trong kinh doanh (NB.C207)"
    let rawTitle = (t.title || '').trim();
    let room = '';
    const roomMatch = rawTitle.match(/\(([^()]+)\)\s*$/);
    if (roomMatch) {
      const candidateRoom = roomMatch[1].trim();
      room = /^xem phòng$/i.test(candidateRoom) ? '' : candidateRoom;
      rawTitle = rawTitle.slice(0, roomMatch.index).trim();
    }
    const courseName =
      rawTitle
        .replace(/^\s*\[(THI CUỐI KỲ|THI)\]\s*/i, '')
        .replace(/^thi\s+/i, '')
        .trim() || rawTitle;

    // Parse description lines created by handleConfirmExamImport
    let examType = 'Thi kết thúc môn';
    let groupCode = '';
    let location = '';
    let note = '';
    const lines = String(t.description ?? '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^địa điểm\s*:/i.test(line)) {
        location = line.replace(/^địa điểm\s*:/i, '').trim();
      } else if (/^ghi chú\s*:/i.test(line)) {
        note = line.replace(/^ghi chú\s*:/i, '').trim();
      } else if (i === 0) {
        const parts = line.split('•').map((p) => p.trim());
        if (parts[0]) examType = parts[0];
        const grpPart = parts.find((p) => /^nhóm\s+/i.test(p));
        if (grpPart) groupCode = grpPart.replace(/^nhóm\s+/i, '').trim();
      }
    }

    byId.set(examId, {
      id: examId,
      examType,
      courseCode: (t.courseCode ?? '').trim().toUpperCase(),
      courseName,
      groupCode,
      examDate,
      startTime,
      startAt,
      room,
      location,
      note,
      isBanned: false,
    });
  }

  return Array.from(byId.values()).sort((a, b) => a.startAt.localeCompare(b.startAt));
}
