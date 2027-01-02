export type SessionMarkerKind = 'normal' | 'exam' | 'presentation' | 'report' | 'cancelled';

export interface SessionMarker {
  sessionId: string;
  kind: Exclude<SessionMarkerKind, 'normal'>;
  note?: string;
  linkedTaskId?: string;
  updatedAt: string;
}

export interface SessionMarkerMeta {
  kind: Exclude<SessionMarkerKind, 'normal'>;
  label: string;
  shortBadge: string;
  /** Prominent highlight background hex (Red strictly for exams, Amber for presentation, Violet for major report) */
  bgHex: string;
  borderHex: string;
  textHex: string;
}

export const SESSION_MARKER_META: Record<
  Exclude<SessionMarkerKind, 'normal'>,
  SessionMarkerMeta
> = {
  exam: {
    kind: 'exam',
    label: 'Kiểm tra giữa kỳ',
    shortBadge: 'KIỂM TRA',
    bgHex: '#b34c58',
    borderHex: '#d47984',
    textHex: '#ffffff',
  },
  presentation: {
    kind: 'presentation',
    label: 'Thuyết trình',
    shortBadge: 'THUYẾT TRÌNH',
    bgHex: '#d97706',
    borderHex: '#f59e0b',
    textHex: '#ffffff',
  },
  report: {
    kind: 'report',
    label: 'Báo cáo BTL / Đồ án',
    shortBadge: 'BÁO CÁO BTL',
    bgHex: '#7c3aed',
    borderHex: '#8b5cf6',
    textHex: '#ffffff',
  },
  cancelled: {
    kind: 'cancelled',
    label: 'Nghỉ học / Dời buổi',
    shortBadge: 'NGHỈ',
    bgHex: '#475569',
    borderHex: '#64748b',
    textHex: '#e2e8f0',
  },
};

export interface AttendanceRecord {
  absentCount: number;
  note?: string;
  updatedAt: string;
}

export interface AttendanceStatus {
  absentCount: number;
  totalSessions: number;
  absentPercent: number; // 0..100 (1 decimal)
  maxAllowedAbsences: number; // floor(totalSessions * 0.3)
  remainingSafe: number;
  status: 'safe' | 'warning' | 'danger';
  summaryText: string;
}

export interface CourseNote {
  courseCode: string;
  text: string;
  updatedAt: string;
}

const MARKERS_KEY = 'ou-track-session-markers-v1';
const ATTENDANCE_KEY = 'ou-track-attendance-v1';
const COURSE_NOTES_KEY = 'ou-track-course-notes-v1';
const EXTRAS_META_KEY = 'ou-track-extras-sync-meta-v1';

export interface ExtrasSyncMeta {
  examsUpdatedAt: string;
  markersUpdatedAt: string;
  attendanceUpdatedAt: string;
  notesUpdatedAt: string;
  lmsUrlUpdatedAt?: string;
  plannerUpdatedAt?: string;
  plannerPaletteUpdatedAt?: string;
  gradeSimUpdatedAt?: string;
  lastSyncedAt?: string;
  dirty: boolean;
}

const DEFAULT_EXTRAS_META: ExtrasSyncMeta = {
  examsUpdatedAt: '',
  markersUpdatedAt: '',
  attendanceUpdatedAt: '',
  notesUpdatedAt: '',
  lmsUrlUpdatedAt: '',
  plannerUpdatedAt: '',
  plannerPaletteUpdatedAt: '',
  gradeSimUpdatedAt: '',
  lastSyncedAt: '',
  dirty: false,
};

export function loadExtrasSyncMeta(): ExtrasSyncMeta {
  if (typeof window === 'undefined') return { ...DEFAULT_EXTRAS_META };
  try {
    const raw = window.localStorage.getItem(EXTRAS_META_KEY);
    if (!raw) return { ...DEFAULT_EXTRAS_META };
    const obj = JSON.parse(raw) as Partial<ExtrasSyncMeta>;
    return {
      examsUpdatedAt: typeof obj.examsUpdatedAt === 'string' ? obj.examsUpdatedAt : '',
      markersUpdatedAt: typeof obj.markersUpdatedAt === 'string' ? obj.markersUpdatedAt : '',
      attendanceUpdatedAt:
        typeof obj.attendanceUpdatedAt === 'string' ? obj.attendanceUpdatedAt : '',
      notesUpdatedAt: typeof obj.notesUpdatedAt === 'string' ? obj.notesUpdatedAt : '',
      lmsUrlUpdatedAt: typeof obj.lmsUrlUpdatedAt === 'string' ? obj.lmsUrlUpdatedAt : '',
      plannerUpdatedAt: typeof obj.plannerUpdatedAt === 'string' ? obj.plannerUpdatedAt : '',
      plannerPaletteUpdatedAt:
        typeof obj.plannerPaletteUpdatedAt === 'string' ? obj.plannerPaletteUpdatedAt : '',
      gradeSimUpdatedAt:
        typeof obj.gradeSimUpdatedAt === 'string' ? obj.gradeSimUpdatedAt : '',
      lastSyncedAt: typeof obj.lastSyncedAt === 'string' ? obj.lastSyncedAt : '',
      dirty: Boolean(obj.dirty),
    };
  } catch {
    return { ...DEFAULT_EXTRAS_META };
  }
}

export function saveExtrasSyncMeta(meta: ExtrasSyncMeta): ExtrasSyncMeta {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(EXTRAS_META_KEY, JSON.stringify(meta));
    } catch {
      // Ignore quota errors
    }
  }
  return meta;
}

export type ExtrasSyncSection =
  | 'exams'
  | 'markers'
  | 'attendance'
  | 'notes'
  | 'lms'
  | 'planner'
  | 'plannerPalette'
  | 'gradeSim';

export function touchExtrasSyncMeta(
  section: ExtrasSyncSection,
  iso = new Date().toISOString(),
): ExtrasSyncMeta {
  const cur = loadExtrasSyncMeta();
  const next: ExtrasSyncMeta = { ...cur, dirty: true };
  if (section === 'exams') next.examsUpdatedAt = iso;
  else if (section === 'markers') next.markersUpdatedAt = iso;
  else if (section === 'attendance') next.attendanceUpdatedAt = iso;
  else if (section === 'notes') next.notesUpdatedAt = iso;
  else if (section === 'lms') next.lmsUrlUpdatedAt = iso;
  else if (section === 'planner') next.plannerUpdatedAt = iso;
  else if (section === 'plannerPalette') next.plannerPaletteUpdatedAt = iso;
  else if (section === 'gradeSim') next.gradeSimUpdatedAt = iso;
  return saveExtrasSyncMeta(next);
}

export function clearExtrasSyncDirty(): ExtrasSyncMeta {
  const cur = loadExtrasSyncMeta();
  return saveExtrasSyncMeta({ ...cur, dirty: false });
}

type MarkersListener = (map: Record<string, SessionMarker>) => void;
type AttendanceListener = (map: Record<string, AttendanceRecord>) => void;
type CourseNotesListener = (map: Record<string, CourseNote>) => void;

const markerListeners = new Set<MarkersListener>();
const attendanceListeners = new Set<AttendanceListener>();
const courseNotesListeners = new Set<CourseNotesListener>();
let extrasStorageBound = false;

function ensureExtrasStorageSync(): void {
  if (extrasStorageBound || typeof window === 'undefined') return;
  extrasStorageBound = true;
  window.addEventListener('storage', (ev) => {
    if (ev.key === MARKERS_KEY) {
      const latest = loadSessionMarkers();
      for (const l of markerListeners) l(latest);
    } else if (ev.key === ATTENDANCE_KEY) {
      const latest = loadAttendanceMap();
      for (const l of attendanceListeners) l(latest);
    } else if (ev.key === COURSE_NOTES_KEY) {
      const latest = loadCourseNotes();
      for (const l of courseNotesListeners) l(latest);
    }
  });
}

export function loadSessionMarkers(): Record<string, SessionMarker> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(MARKERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, SessionMarker>) : {};
  } catch {
    return {};
  }
}

export function saveSessionMarkersMap(
  map: Record<string, SessionMarker>,
): Record<string, SessionMarker> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MARKERS_KEY, JSON.stringify(map));
    } catch {
      // Ignore quota errors
    }
  }
  for (const fn of markerListeners) fn(map);
  return map;
}

export function saveSessionMarker(
  sessionId: string,
  marker: Omit<SessionMarker, 'sessionId' | 'updatedAt'> | null,
): Record<string, SessionMarker> {
  const next = { ...loadSessionMarkers() };
  if (!marker) {
    delete next[sessionId];
  } else {
    next[sessionId] = {
      sessionId,
      kind: marker.kind,
      note: marker.note?.trim() || undefined,
      linkedTaskId: marker.linkedTaskId,
      updatedAt: new Date().toISOString(),
    };
  }
  touchExtrasSyncMeta('markers');
  return saveSessionMarkersMap(next);
}

export function subscribeSessionMarkers(fn: MarkersListener): () => void {
  ensureExtrasStorageSync();
  markerListeners.add(fn);
  return () => {
    markerListeners.delete(fn);
  };
}

export function makeAttendanceKey(semesterKey: string, courseCode: string): string {
  return `${(semesterKey || 'default').trim()}::${courseCode.trim().toUpperCase()}`;
}

export function loadAttendanceMap(): Record<string, AttendanceRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ATTENDANCE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, AttendanceRecord>) : {};
  } catch {
    return {};
  }
}

export function saveAttendanceMap(
  map: Record<string, AttendanceRecord>,
): Record<string, AttendanceRecord> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(map));
    } catch {
      // Ignore quota errors
    }
  }
  for (const fn of attendanceListeners) fn(map);
  return map;
}

export function updateCourseAttendance(
  semesterKey: string,
  courseCode: string,
  absentCount: number,
  note?: string,
): Record<string, AttendanceRecord> {
  const key = makeAttendanceKey(semesterKey, courseCode);
  const next = { ...loadAttendanceMap() };
  const clamped = Math.max(0, Math.round(absentCount));
  if (clamped === 0 && !note?.trim()) {
    delete next[key];
  } else {
    next[key] = {
      absentCount: clamped,
      note: note?.trim() || next[key]?.note,
      updatedAt: new Date().toISOString(),
    };
  }
  touchExtrasSyncMeta('attendance');
  return saveAttendanceMap(next);
}

export function subscribeAttendance(fn: AttendanceListener): () => void {
  ensureExtrasStorageSync();
  attendanceListeners.add(fn);
  return () => {
    attendanceListeners.delete(fn);
  };
}

/**
 * OU attendance rule: absent > 30% of total sessions -> exam ban (cấm thi).
 * - > 30%: danger (Cấm thi / Vượt 30%)
 * - >= 20%: warning (Sắp chạm ngưỡng 30%)
 * - < 20%: safe
 */
export function computeAttendanceStatus(
  absentCount: number,
  totalSessions: number,
): AttendanceStatus {
  const safeTotal = Math.max(0, Math.round(totalSessions));
  const safeAbsent = Math.max(0, Math.round(absentCount));
  if (safeTotal === 0) {
    return {
      absentCount: safeAbsent,
      totalSessions: 0,
      absentPercent: 0,
      maxAllowedAbsences: 0,
      remainingSafe: 0,
      status: 'safe',
      summaryText: 'Chưa có tổng buổi',
    };
  }

  const absentPercent = Math.round((safeAbsent / safeTotal) * 1000) / 10;
  // Max integer sessions allowed so absent / total <= 0.30
  const maxAllowedAbsences = Math.floor(safeTotal * 0.3 + 1e-9);
  const remainingSafe = Math.max(0, maxAllowedAbsences - safeAbsent);

  let status: AttendanceStatus['status'] = 'safe';
  let summaryText = `An toàn • còn nghỉ tối đa ${remainingSafe} buổi`;
  if (absentPercent > 30) {
    status = 'danger';
    summaryText = `Vượt 30% (${absentPercent}%): Nguy cơ CẤM THI!`;
  } else if (absentPercent >= 20 || remainingSafe === 0) {
    status = 'warning';
    summaryText =
      remainingSafe === 0
        ? `Chạm trần 30% (${safeAbsent}/${maxAllowedAbsences}): Không được nghỉ thêm!`
        : `Cận ngưỡng 30% • chỉ còn nghỉ được ${remainingSafe} buổi`;
  }

  return {
    absentCount: safeAbsent,
    totalSessions: safeTotal,
    absentPercent,
    maxAllowedAbsences,
    remainingSafe,
    status,
    summaryText,
  };
}

export function normalizeCourseNoteCode(courseCode: string): string {
  return courseCode.trim().toUpperCase();
}

export function loadCourseNotes(): Record<string, CourseNote> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(COURSE_NOTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, CourseNote>) : {};
  } catch {
    return {};
  }
}

export function saveCourseNotesMap(map: Record<string, CourseNote>): Record<string, CourseNote> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(COURSE_NOTES_KEY, JSON.stringify(map));
    } catch {
      // Ignore quota errors
    }
  }
  for (const fn of courseNotesListeners) fn(map);
  return map;
}

export function saveCourseNote(courseCode: string, rawText: string): Record<string, CourseNote> {
  const code = normalizeCourseNoteCode(courseCode);
  const next = { ...loadCourseNotes() };
  const clean = rawText.trim().slice(0, 600);
  if (!code) return next;
  if (!clean) {
    delete next[code];
  } else {
    next[code] = {
      courseCode: code,
      text: clean,
      updatedAt: new Date().toISOString(),
    };
  }
  touchExtrasSyncMeta('notes');
  return saveCourseNotesMap(next);
}

export function subscribeCourseNotes(fn: CourseNotesListener): () => void {
  ensureExtrasStorageSync();
  courseNotesListeners.add(fn);
  return () => {
    courseNotesListeners.delete(fn);
  };
}

/**
 * Extracts up to 3 clean http/https URLs from a course note (e.g. Zalo group, Drive, LMS).
 */
export function extractUrlsFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi);
  if (!matches) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[),.;!?]+$/, '');
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
      if (out.length >= 3) break;
    }
  }
  return out;
}
