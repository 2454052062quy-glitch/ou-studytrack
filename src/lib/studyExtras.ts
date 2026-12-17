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
    label: 'Kiểm tra giữa kỳ / Quiz',
    shortBadge: 'KIỂM TRA',
    bgHex: '#dc2626',
    borderHex: '#ef4444',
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

const MARKERS_KEY = 'ou-track-session-markers-v1';
const ATTENDANCE_KEY = 'ou-track-attendance-v1';

type MarkersListener = (map: Record<string, SessionMarker>) => void;
type AttendanceListener = (map: Record<string, AttendanceRecord>) => void;

const markerListeners = new Set<MarkersListener>();
const attendanceListeners = new Set<AttendanceListener>();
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
    summaryText = `Vượt 30% (${absentPercent}%) — nguy cơ CẤM THI!`;
  } else if (absentPercent >= 20 || remainingSafe === 0) {
    status = 'warning';
    summaryText =
      remainingSafe === 0
        ? `Chạm trần 30% (${safeAbsent}/${maxAllowedAbsences}) — không được nghỉ thêm!`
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
