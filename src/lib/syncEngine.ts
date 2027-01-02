import { db, ensureDefaultSettings, updateSettings } from '../db/localDb';
import { sanitizeCustomCampuses } from './campusPresets';
import {
  cleanupSimulatorStorageForGrades,
  hasSimMeaningfulData,
  loadPersistedSimState,
  sanitizePersistedSimState,
  savePersistedSimState,
  type PersistedSimState,
} from './gradeSimStorage';
import {
  loadLmsUrlUpdatedAt,
  saveLmsUrlUpdatedAt,
  saveLmsVerifyState,
  validateLmsCalendarUrl,
} from './lmsLinkHealth';
import {
  loadExams,
  reconstructExamsFromTasks,
  saveExams,
  type ExamRecord,
} from './ouExamParser';
import {
  compactPlannerStateForCloud,
  createEmptyPlannerState,
  hasPlannerMeaningfulData,
  loadPersistedPlannerState,
  sanitizePersistedPlannerState,
  savePersistedPlannerState,
  type PersistedPlannerState,
  type SavedPlan,
} from './plannerStorage';
import { migrateDrlImportBatchIds } from './drlImportBatches';
import {
  normalizeDrlComparisonText,
  validateOuSemesterKey,
} from './ouDrlParser';
import { buildSessionBusinessKey } from './ouExcelParser';
import { buildGradeBusinessKey, isGradeFinalized } from './ouTranscriptParser';
import {
  loadAttendanceMap,
  loadCourseNotes,
  loadExtrasSyncMeta,
  loadSessionMarkers,
  saveAttendanceMap,
  saveCourseNotesMap,
  saveExtrasSyncMeta,
  saveSessionMarkersMap,
  touchExtrasSyncMeta,
  type AttendanceRecord,
  type CourseNote,
  type ExtrasSyncMeta,
  type SessionMarker,
} from './studyExtras';
import {
  DEFAULT_TIMETABLE_PALETTE,
  loadPlannerPalette,
  sanitizeTimetablePalette,
  savePlannerPalette,
} from './timetablePalette';
import type {
  ClassSession,
  DrlActivity,
  GradeRecord,
  SemesterSummary,
  SyncLogItem,
  TaskItem,
  TimetablePalette,
} from '../types/models';
import { getAccessToken, getCurrentUser, supabase } from './supabaseClient';

export interface SyncResult {
  ok: boolean;
  message: string;
  pushedTasks: number;
  pulledTasks: number;
  pushedSessions: number;
  pulledSessions: number;
}

interface RemoteTaskRow {
  id: string;
  user_id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  course_code: string | null;
  source: TaskItem['source'];
  status: TaskItem['status'];
  progress: number;
  priority: TaskItem['priority'];
  due_at: string;
  source_url: string | null;
  reminder_offsets: number[] | null;
  sent_reminders: number[] | null;
  google_event_id: string | null;
  updated_at: string;
  deleted_at: string | null;
}

interface RemoteSessionRow {
  id: string;
  user_id: string;
  semester_key: string;
  course_code: string;
  course_name: string;
  group_code: string | null;
  credits: number;
  class_name: string | null;
  day_of_week: number;
  start_period: number;
  period_count: number;
  date: string;
  start_at: string;
  end_at: string;
  room: string | null;
  is_online: boolean;
  lecturer: string | null;
  campus_preset: ClassSession['campusPreset'];
  google_event_id: string | null;
  gcal_sync_status: ClassSession['gcalSyncStatus'];
  updated_at: string;
  deleted_at: string | null;
}

interface RemoteSyncLogRow {
  id: string;
  source: string;
  status: 'ok' | 'error';
  summary: string;
  details: string | null;
  created_at: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_TASK_SOURCES = new Set<TaskItem['source']>(['lms', 'manual', 'drl', 'mail']);
const VALID_TASK_STATUSES = new Set<TaskItem['status']>(['todo', 'in_progress', 'done']);
const VALID_TASK_PRIORITIES = new Set<TaskItem['priority']>(['low', 'medium', 'high']);

/**
 * Deterministic RFC-4122-shaped UUID scoped to a specific `userId` + natural key.
 * Prevents multi-user primary-key / RLS (42501) collisions when two OU students in the
 * same class, semester, or ĐRL event sync to the same Supabase database.
 */
export function deterministicUserUuid(userId: string, naturalKey: string): string {
  const seed = `${userId.trim().toLowerCase()}|${naturalKey}`;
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
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-4${raw.slice(13, 16)}-a${raw.slice(17, 20)}-${raw.slice(20, 32)}`;
}

/**
 * Reconciles dirty local records for tables with deterministic IDs (`class_sessions`,
 * `grade_records`, `semester_summaries`, `drl_activities`):
 * - Preserves existing legacy IDs already owned by `userId` in `remoteIds` (zero churn / GCal safe).
 * - Assigns a `userId`-scoped deterministic UUID for new/un-synced rows so friends taking the same
 *   OU classes or ĐRL events never collide on Supabase primary keys / RLS.
 * - When a re-import produces both a soft-deleted scoped row and a new active un-scoped row for the
 *   same natural key, keeps the active row cleanly.
 */
export function reconcileUserScopedRecords<
  T extends { id: string; updatedAt: string; deletedAt?: string | null },
>(
  dirtyItems: T[],
  remoteIds: Set<string>,
  userId: string,
  buildNaturalKey: (item: T) => string,
  options?: {
    remoteIdByNaturalKey?: Map<string, string>;
    preferCandidate?: (existing: T, candidate: T) => boolean;
  },
): {
  itemsToPush: T[];
  rekeyedOldIds: string[];
  rekeyMap: Record<string, string>;
} {
  const byTargetId = new Map<string, T>();
  const rekeyedOldIds: string[] = [];
  const rekeyMap: Record<string, string> = {};
  const remoteIdByKey = options?.remoteIdByNaturalKey;
  const preferCandidate = options?.preferCandidate;

  for (const item of dirtyItems) {
    const naturalKey = buildNaturalKey(item);
    const scopedId = deterministicUserUuid(userId, naturalKey);
    let targetId: string;
    if (remoteIds.has(item.id)) {
      targetId = item.id;
    } else if (remoteIdByKey?.has(naturalKey)) {
      targetId = remoteIdByKey.get(naturalKey)!;
    } else if (remoteIds.has(scopedId)) {
      targetId = scopedId;
    } else {
      targetId = scopedId;
    }

    if (targetId !== item.id) {
      rekeyedOldIds.push(item.id);
      rekeyMap[item.id] = targetId;
    }

    const candidate: T = { ...item, id: targetId };
    const existing = byTargetId.get(targetId);
    if (!existing) {
      byTargetId.set(targetId, candidate);
    } else if (preferCandidate) {
      if (preferCandidate(existing, candidate)) {
        byTargetId.set(targetId, candidate);
      }
    } else {
      // If one is active and the other was soft-deleted during re-import, keep the active one!
      const existingDeleted = Boolean(existing.deletedAt);
      const candidateDeleted = Boolean(candidate.deletedAt);
      if (existingDeleted && !candidateDeleted) {
        byTargetId.set(targetId, candidate);
      } else if (
        existingDeleted === candidateDeleted &&
        candidate.updatedAt >= existing.updatedAt
      ) {
        byTargetId.set(targetId, candidate);
      }
    }
  }

  return {
    itemsToPush: Array.from(byTargetId.values()),
    rekeyedOldIds: Array.from(new Set(rekeyedOldIds)).filter((id) => !byTargetId.has(id)),
    rekeyMap,
  };
}

function buildDrlSyncBusinessKey(
  d: Pick<DrlActivity, 'semesterKey' | 'status' | 'article' | 'eventName' | 'evidenceDetail' | 'occurrenceIndex'>,
): string {
  const rawSem = (d.semesterKey || '').trim();
  const check = validateOuSemesterKey(rawSem);
  const sem = check.valid && check.normalized ? check.normalized : rawSem;
  return `${sem}|${d.status}|${d.article}|${normalizeDrlComparisonText(d.eventName)}|${normalizeDrlComparisonText(d.evidenceDetail)}|${d.occurrenceIndex ?? 0}`;
}

function mergeSummaryNonRegressively(
  base: SemesterSummary,
  incoming: SemesterSummary,
  preferIncomingOnConflict: boolean,
): { merged: SemesterSummary; changedFromBase: boolean } {
  const baseHasTerm = base.termGpa4 !== null || base.termCredits !== null;
  const incHasTerm = incoming.termGpa4 !== null || incoming.termCredits !== null;
  // Never let a blank-term summary downgrade a finalized-term summary's academic metrics
  const incomingIsBlankOverFinal = baseHasTerm && !incHasTerm;

  const pickAcademic = <K extends 'termGpa4' | 'termCredits' | 'cumGpa4' | 'cumCredits'>(
    key: K,
  ): SemesterSummary[K] => {
    const bVal = base[key];
    const iVal = incoming[key];
    if (iVal === null) return bVal;
    if (bVal === null) return incomingIsBlankOverFinal ? bVal : iVal;
    if (incomingIsBlankOverFinal) return bVal;
    return preferIncomingOnConflict ? iVal : bVal;
  };

  const pickDrlNum = <K extends 'drlScore' | 'cumDrlScore'>(key: K): SemesterSummary[K] => {
    const bVal = base[key];
    const iVal = incoming[key];
    if (iVal === null) return bVal;
    if (bVal === null) return iVal;
    return preferIncomingOnConflict ? iVal : bVal;
  };

  const pickStr = <K extends 'drlRank' | 'academicRank'>(
    key: K,
    isAcademic: boolean,
  ): string => {
    const bVal = (base[key] || '').trim();
    const iVal = (incoming[key] || '').trim();
    if (!iVal) return bVal;
    if (!bVal) return isAcademic && incomingIsBlankOverFinal ? bVal : iVal;
    if (isAcademic && incomingIsBlankOverFinal) return bVal;
    return preferIncomingOnConflict ? iVal : bVal;
  };

  const merged: SemesterSummary = {
    ...base,
    semesterName: base.semesterName || incoming.semesterName,
    semesterOrder: base.semesterOrder || incoming.semesterOrder,
    termGpa4: pickAcademic('termGpa4'),
    termCredits: pickAcademic('termCredits'),
    cumGpa4: pickAcademic('cumGpa4'),
    cumCredits: pickAcademic('cumCredits'),
    academicRank: pickStr('academicRank', true),
    drlScore: pickDrlNum('drlScore'),
    drlRank: pickStr('drlRank', false),
    cumDrlScore: pickDrlNum('cumDrlScore'),
    updatedAt:
      preferIncomingOnConflict && incoming.updatedAt > base.updatedAt
        ? incoming.updatedAt
        : base.updatedAt,
  };

  const changedFromBase =
    merged.termGpa4 !== base.termGpa4 ||
    merged.termCredits !== base.termCredits ||
    merged.cumGpa4 !== base.cumGpa4 ||
    merged.cumCredits !== base.cumCredits ||
    merged.academicRank !== base.academicRank ||
    merged.drlScore !== base.drlScore ||
    merged.drlRank !== base.drlRank ||
    merged.cumDrlScore !== base.cumDrlScore;

  return { merged, changedFromBase };
}

/**
 * Extracts a human-readable error message from both native `Error` instances
 * and Supabase/PostgREST plain error objects (`{ code, message, details, hint }`).
 */
export function extractErrorMessage(err: unknown, fallback: string): string {
  let rawMessage = '';
  let code = '';
  let details = '';

  if (err instanceof Error) {
    rawMessage = err.message || '';
  } else if (err && typeof err === 'object') {
    const obj = err as {
      message?: unknown;
      error_description?: unknown;
      error?: unknown;
      code?: unknown;
      details?: unknown;
    };
    if (typeof obj.message === 'string' && obj.message.trim()) {
      rawMessage = obj.message.trim();
    } else if (typeof obj.error_description === 'string' && obj.error_description.trim()) {
      rawMessage = obj.error_description.trim();
    } else if (typeof obj.error === 'string' && obj.error.trim()) {
      rawMessage = obj.error.trim();
    }
    if (typeof obj.code === 'string' && obj.code.trim()) {
      code = obj.code.trim();
    }
    if (typeof obj.details === 'string' && obj.details.trim()) {
      details = obj.details.trim();
    }
  } else if (typeof err === 'string' && err.trim()) {
    rawMessage = err.trim();
  }

  const lower = `${code} ${rawMessage} ${details}`.toLowerCase();
  if (lower.includes('jwt expired') || lower.includes('pgrst301') || lower.includes('invalid jwt')) {
    return 'Phiên đăng nhập Cloud đã hết hạn. Vào Cài đặt bấm Đăng xuất rồi Đăng nhập lại nhé.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('load failed')) {
    return 'Không kết nối được tới máy chủ Cloud (mạng yếu hoặc bị chặn). Dữ liệu vẫn an toàn trên máy.';
  }
  if (code === '42501' || lower.includes('permission denied') || lower.includes('row-level security')) {
    return `Thiếu quyền đồng bộ trên Supabase (${code || 'RLS'}). Hãy đăng nhập lại hoặc kiểm tra quyền bảng.`;
  }
  if (code === '23505' || lower.includes('duplicate key')) {
    return `Dữ liệu bị trùng khóa trên Cloud (${code || '23505'}): ${rawMessage || details}`;
  }
  if (rawMessage) {
    return code ? `Lỗi Cloud (${code}): ${rawMessage}` : rawMessage;
  }
  return fallback;
}

function sanitizeIsoTimestamp(raw: string | null | undefined, fallbackIso: string): string {
  if (!raw || Number.isNaN(Date.parse(raw))) return fallbackIso;
  return raw;
}

/**
 * Reconciles dirty local tasks against existing remote tasks before upserting to Supabase:
 * 1) Ensures every task has a valid UUID `id` and valid fields matching Postgres CHECK constraints.
 * 2) If a dirty local task has a non-empty `externalId` that ALREADY exists remotely under a
 *    different `id` (e.g. exam/session tasks created on two devices or recreated after soft-delete),
 *    re-keys it to the remote `id` so Postgres unique index `idx_tasks_user_external_id` never fails (23505).
 * 3) Deduplicates duplicate `id` / `externalId` rows within the same batch.
 */
export function reconcileDirtyTasksForUpsert(
  dirtyTasks: TaskItem[],
  existingRemoteTasks: Pick<RemoteTaskRow, 'id' | 'external_id'>[],
): {
  tasksToPush: TaskItem[];
  rekeyedOldIds: string[];
} {
  const nowIso = new Date().toISOString();
  const remoteIdByExtId = new Map<string, string>();
  for (const r of existingRemoteTasks) {
    if (r.external_id) {
      remoteIdByExtId.set(r.external_id, r.id);
    }
  }

  const rekeyedOldIds: string[] = [];
  const byId = new Map<string, TaskItem>();
  const idByExt = new Map<string, string>();

  // Sort oldest -> newest so newer local edits win if two local rows share the same externalId
  const ordered = [...dirtyTasks].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));

  for (const rawTask of ordered) {
    const extId = rawTask.externalId?.trim() || null;
    let targetId = UUID_RE.test(rawTask.id) ? rawTask.id : crypto.randomUUID();

    if (extId) {
      const remoteExistingId = remoteIdByExtId.get(extId);
      if (remoteExistingId && remoteExistingId !== targetId) {
        rekeyedOldIds.push(rawTask.id);
        targetId = remoteExistingId;
      } else {
        const localDupId = idByExt.get(extId);
        if (localDupId && localDupId !== targetId) {
          rekeyedOldIds.push(localDupId);
          byId.delete(localDupId);
        }
      }
      idByExt.set(extId, targetId);
    }

    if (targetId !== rawTask.id && !rekeyedOldIds.includes(rawTask.id)) {
      rekeyedOldIds.push(rawTask.id);
    }

    const sanitized: TaskItem = {
      ...rawTask,
      id: targetId,
      externalId: extId,
      title: (rawTask.title || 'Công việc không tiêu đề').trim(),
      description: rawTask.description ?? '',
      courseCode: rawTask.courseCode ?? '',
      source: VALID_TASK_SOURCES.has(rawTask.source) ? rawTask.source : 'manual',
      status: VALID_TASK_STATUSES.has(rawTask.status) ? rawTask.status : 'todo',
      progress: Math.max(0, Math.min(100, Math.round(Number(rawTask.progress) || 0))),
      priority: VALID_TASK_PRIORITIES.has(rawTask.priority) ? rawTask.priority : 'medium',
      dueAt: sanitizeIsoTimestamp(rawTask.dueAt, nowIso),
      reminderOffsets: Array.isArray(rawTask.reminderOffsets)
        ? rawTask.reminderOffsets.map((n) => Math.round(Number(n))).filter((n) => Number.isFinite(n))
        : [1440, 360, 120, 30],
      sentReminders: Array.isArray(rawTask.sentReminders)
        ? rawTask.sentReminders.map((n) => Math.round(Number(n))).filter((n) => Number.isFinite(n))
        : [],
      updatedAt: sanitizeIsoTimestamp(rawTask.updatedAt, nowIso),
      deletedAt: rawTask.deletedAt ? sanitizeIsoTimestamp(rawTask.deletedAt, nowIso) : null,
    };

    byId.set(targetId, sanitized);
  }

  return {
    tasksToPush: Array.from(byId.values()),
    rekeyedOldIds: Array.from(new Set(rekeyedOldIds)),
  };
}

function toRemoteTask(task: TaskItem, userId: string): RemoteTaskRow {
  return {
    id: task.id,
    user_id: userId,
    external_id: task.externalId ?? null,
    title: task.title,
    description: task.description ?? null,
    course_code: task.courseCode ?? null,
    source: task.source,
    status: task.status,
    progress: Math.max(0, Math.min(100, Math.round(Number(task.progress) || 0))),
    priority: task.priority,
    due_at: task.dueAt,
    source_url: task.sourceUrl ?? null,
    reminder_offsets: (task.reminderOffsets ?? []).map((n) => Math.round(Number(n) || 0)),
    sent_reminders: (task.sentReminders ?? []).map((n) => Math.round(Number(n) || 0)),
    google_event_id: task.googleEventId ?? null,
    updated_at: task.updatedAt,
    deleted_at: task.deletedAt ?? null,
  };
}

function fromRemoteTask(row: RemoteTaskRow): TaskItem {
  return {
    id: row.id,
    externalId: row.external_id,
    title: row.title,
    description: row.description ?? '',
    courseCode: row.course_code ?? '',
    source: row.source,
    status: row.status,
    progress: row.progress ?? 0,
    priority: row.priority ?? 'medium',
    dueAt: row.due_at,
    sourceUrl: row.source_url ?? undefined,
    reminderOffsets: row.reminder_offsets ?? [1440, 360, 120, 30],
    sentReminders: row.sent_reminders ?? [],
    googleEventId: row.google_event_id,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    dirty: false,
  };
}

function toRemoteSession(session: ClassSession, userId: string): RemoteSessionRow {
  return {
    id: session.id,
    user_id: userId,
    semester_key: session.semesterKey,
    course_code: session.courseCode,
    course_name: session.courseName,
    group_code: session.groupCode || null,
    credits: session.credits,
    class_name: session.className || null,
    day_of_week: session.dayOfWeek,
    start_period: session.startPeriod,
    period_count: session.periodCount,
    date: session.date,
    start_at: session.startAt,
    end_at: session.endAt,
    room: session.room || null,
    is_online: session.isOnline,
    lecturer: session.lecturer || null,
    campus_preset: session.campusPreset,
    google_event_id: session.googleEventId ?? null,
    gcal_sync_status: session.gcalSyncStatus,
    updated_at: session.updatedAt,
    deleted_at: session.deletedAt ?? null,
  };
}

function fromRemoteSession(row: RemoteSessionRow): ClassSession {
  const parsedCredits = Number(row.credits ?? 0);
  return {
    id: row.id,
    semesterKey: row.semester_key,
    courseCode: row.course_code,
    courseName: row.course_name,
    groupCode: row.group_code ?? '',
    credits: Number.isFinite(parsedCredits) ? parsedCredits : 0,
    className: row.class_name ?? '',
    dayOfWeek: row.day_of_week,
    startPeriod: row.start_period,
    periodCount: row.period_count,
    date: row.date,
    startAt: row.start_at,
    endAt: row.end_at,
    room: row.room ?? '',
    isOnline: Boolean(row.is_online),
    lecturer: row.lecturer ?? '',
    campusPreset: row.campus_preset ?? 'nha_be',
    googleEventId: row.google_event_id,
    gcalSyncStatus: row.gcal_sync_status ?? 'pending',
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    dirty: false,
  };
}

function isRemoteNewerOrEqual(remoteIso: string, localIso: string): boolean {
  const r = Date.parse(remoteIso);
  const l = Date.parse(localIso);
  if (Number.isNaN(r) || Number.isNaN(l)) return remoteIso >= localIso;
  return r >= l;
}

function isStrictlyNewer(aIso: string | undefined, bIso: string | undefined): boolean {
  if (!aIso) return false;
  if (!bIso) return true;
  const a = Date.parse(aIso);
  const b = Date.parse(bIso);
  if (Number.isNaN(a) || Number.isNaN(b)) return aIso > bIso;
  return a > b;
}

/**
 * Reserved JSONB key stored inside `user_settings.course_links` on Supabase so
 * Lịch thi, Đánh dấu buổi học, Chuyên cần 30% & Ghi chú môn sync automatically
 * across devices for every signed-in account with ZERO SQL migrations.
 */
export const EXTRAS_ENVELOPE_KEY = '__oumate_extras_v1__';

export interface SyncedStudyExtrasEnvelope {
  version: 1;
  exams: ExamRecord[];
  examsUpdatedAt: string;
  sessionMarkers: Record<string, SessionMarker>;
  markersUpdatedAt: string;
  attendance: Record<string, AttendanceRecord>;
  attendanceUpdatedAt: string;
  courseNotes: Record<string, CourseNote>;
  notesUpdatedAt: string;
  lmsUrlUpdatedAt?: string;
  dkmhPlanner?: PersistedPlannerState | null;
  plannerUpdatedAt?: string;
  plannerPalette?: TimetablePalette | null;
  plannerPaletteUpdatedAt?: string;
  gradeSim?: PersistedSimState | null;
  gradeSimUpdatedAt?: string;
}

function sanitizePlainRecord<T>(raw: unknown): Record<string, T> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return { ...(raw as Record<string, T>) };
}

function hasPlannerPaletteMeaningfulData(
  palette: TimetablePalette | null | undefined,
): boolean {
  if (!palette) return false;
  return (
    palette.mode !== 'default' || Object.keys(palette.perCourse ?? {}).length > 0
  );
}

function sanitizeExtrasEnvelope(raw: unknown): SyncedStudyExtrasEnvelope | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<SyncedStudyExtrasEnvelope>;
  return {
    version: 1,
    exams: Array.isArray(obj.exams) ? (obj.exams as ExamRecord[]) : [],
    examsUpdatedAt: typeof obj.examsUpdatedAt === 'string' ? obj.examsUpdatedAt : '',
    sessionMarkers: sanitizePlainRecord<SessionMarker>(obj.sessionMarkers),
    markersUpdatedAt: typeof obj.markersUpdatedAt === 'string' ? obj.markersUpdatedAt : '',
    attendance: sanitizePlainRecord<AttendanceRecord>(obj.attendance),
    attendanceUpdatedAt:
      typeof obj.attendanceUpdatedAt === 'string' ? obj.attendanceUpdatedAt : '',
    courseNotes: sanitizePlainRecord<CourseNote>(obj.courseNotes),
    notesUpdatedAt: typeof obj.notesUpdatedAt === 'string' ? obj.notesUpdatedAt : '',
    lmsUrlUpdatedAt: typeof obj.lmsUrlUpdatedAt === 'string' ? obj.lmsUrlUpdatedAt : '',
    dkmhPlanner:
      obj.dkmhPlanner && typeof obj.dkmhPlanner === 'object' && !Array.isArray(obj.dkmhPlanner)
        ? compactPlannerStateForCloud(sanitizePersistedPlannerState(obj.dkmhPlanner))
        : null,
    plannerUpdatedAt: typeof obj.plannerUpdatedAt === 'string' ? obj.plannerUpdatedAt : '',
    plannerPalette:
      obj.plannerPalette &&
      typeof obj.plannerPalette === 'object' &&
      !Array.isArray(obj.plannerPalette)
        ? sanitizeTimetablePalette(obj.plannerPalette)
        : null,
    plannerPaletteUpdatedAt:
      typeof obj.plannerPaletteUpdatedAt === 'string' ? obj.plannerPaletteUpdatedAt : '',
    gradeSim:
      obj.gradeSim && typeof obj.gradeSim === 'object' && !Array.isArray(obj.gradeSim)
        ? sanitizePersistedSimState(obj.gradeSim)
        : null,
    gradeSimUpdatedAt:
      typeof obj.gradeSimUpdatedAt === 'string' ? obj.gradeSimUpdatedAt : '',
  };
}

/**
 * Separates pure `courseCode -> URL` links from the embedded `__oumate_extras_v1__` envelope
 * so UI components always receive a clean `Record<string, string>`.
 */
export function extractCourseLinksAndExtras(rawCourseLinks: unknown): {
  cleanLinks: Record<string, string>;
  extras: SyncedStudyExtrasEnvelope | null;
} {
  const cleanLinks: Record<string, string> = {};
  let extras: SyncedStudyExtrasEnvelope | null = null;
  if (!rawCourseLinks || typeof rawCourseLinks !== 'object' || Array.isArray(rawCourseLinks)) {
    return { cleanLinks, extras };
  }
  for (const [key, val] of Object.entries(rawCourseLinks as Record<string, unknown>)) {
    if (key === EXTRAS_ENVELOPE_KEY) {
      extras = sanitizeExtrasEnvelope(val);
      continue;
    }
    if (key.startsWith('__')) continue;
    if (typeof val === 'string' && val.trim()) {
      cleanLinks[key] = val.trim();
    }
  }
  return { cleanLinks, extras };
}

export function packCourseLinksWithExtras(
  cleanLinks: Record<string, string>,
  extras: SyncedStudyExtrasEnvelope,
): Record<string, unknown> {
  const packed: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(cleanLinks)) {
    if (key.startsWith('__')) continue;
    if (typeof val === 'string' && val.trim()) {
      packed[key] = val.trim();
    }
  }
  packed[EXTRAS_ENVELOPE_KEY] = extras;
  return packed;
}

function hasAnyExtrasData(env: SyncedStudyExtrasEnvelope): boolean {
  return (
    env.exams.length > 0 ||
    Object.keys(env.sessionMarkers).length > 0 ||
    Object.keys(env.attendance).length > 0 ||
    Object.keys(env.courseNotes).length > 0 ||
    Boolean(env.lmsUrlUpdatedAt) ||
    hasPlannerMeaningfulData(env.dkmhPlanner) ||
    hasPlannerPaletteMeaningfulData(env.plannerPalette) ||
    hasSimMeaningfulData(env.gradeSim)
  );
}

function mergeUntimestampedPlannerStates(
  localPlanner: PersistedPlannerState,
  remotePlanner: PersistedPlannerState,
): PersistedPlannerState {
  const catalogById = new Map(localPlanner.catalog.map((g) => [g.id, g]));
  for (const g of remotePlanner.catalog) catalogById.set(g.id, g);

  const reqByCode = new Map(localPlanner.requirements.map((r) => [r.courseCode, r]));
  for (const r of remotePlanner.requirements) reqByCode.set(r.courseCode, r);

  const planById = new Map<string, SavedPlan>();
  for (const p of localPlanner.plans) {
    if ((p.groups?.length ?? p.groupIds.length) > 0 || localPlanner.plans.length === 1) {
      planById.set(p.id, p);
    }
  }
  for (const p of remotePlanner.plans) {
    const existing = planById.get(p.id);
    const rLen = p.groups?.length ?? p.groupIds.length;
    const lLen = existing ? existing.groups?.length ?? existing.groupIds.length : 0;
    if (!existing || rLen >= lLen) {
      planById.set(p.id, p);
    }
  }
  const mergedPlans =
    planById.size > 0 ? Array.from(planById.values()) : remotePlanner.plans;

  return compactPlannerStateForCloud({
    catalog: Array.from(catalogById.values()),
    sources: Array.from(new Set([...localPlanner.sources, ...remotePlanner.sources])),
    catalogSemesterLabel:
      remotePlanner.catalogSemesterLabel || localPlanner.catalogSemesterLabel,
    requirements: Array.from(reqByCode.values()),
    filters:
      remotePlanner.filters.busySlots.length >= localPlanner.filters.busySlots.length
        ? remotePlanner.filters
        : localPlanner.filters,
    plans: mergedPlans,
    activePlanId: mergedPlans.some((p) => p.id === remotePlanner.activePlanId)
      ? remotePlanner.activePlanId
      : mergedPlans[0]?.id ?? 'plan-1',
    solverShowEveningOverride:
      remotePlanner.solverShowEveningOverride ?? localPlanner.solverShowEveningOverride,
  });
}

function hasNewerLocalExtrasMutation(
  snapshot: ExtrasSyncMeta,
  live: ExtrasSyncMeta,
): boolean {
  const keys: Array<keyof ExtrasSyncMeta> = [
    'examsUpdatedAt',
    'markersUpdatedAt',
    'attendanceUpdatedAt',
    'notesUpdatedAt',
    'lmsUrlUpdatedAt',
    'plannerUpdatedAt',
    'plannerPaletteUpdatedAt',
    'gradeSimUpdatedAt',
  ];
  return keys.some((k) => {
    const snapVal = typeof snapshot[k] === 'string' ? (snapshot[k] as string) : '';
    const liveVal = typeof live[k] === 'string' ? (live[k] as string) : '';
    return Boolean(liveVal && isStrictlyNewer(liveVal, snapVal));
  });
}

function reconcileMetaWithLiveTimestamps(
  target: ExtrasSyncMeta,
  snapshot: ExtrasSyncMeta,
  live: ExtrasSyncMeta,
): { meta: ExtrasSyncMeta; hadMidFlightEdit: boolean } {
  const hadMidFlightEdit = hasNewerLocalExtrasMutation(snapshot, live);
  const pick = (mergedAt?: string, liveAt?: string): string => {
    const m = mergedAt ?? '';
    const l = liveAt ?? '';
    return l && isStrictlyNewer(l, m) ? l : m;
  };
  return {
    hadMidFlightEdit,
    meta: {
      examsUpdatedAt: pick(target.examsUpdatedAt, live.examsUpdatedAt),
      markersUpdatedAt: pick(target.markersUpdatedAt, live.markersUpdatedAt),
      attendanceUpdatedAt: pick(target.attendanceUpdatedAt, live.attendanceUpdatedAt),
      notesUpdatedAt: pick(target.notesUpdatedAt, live.notesUpdatedAt),
      lmsUrlUpdatedAt: pick(target.lmsUrlUpdatedAt, live.lmsUrlUpdatedAt),
      plannerUpdatedAt: pick(target.plannerUpdatedAt, live.plannerUpdatedAt),
      plannerPaletteUpdatedAt: pick(
        target.plannerPaletteUpdatedAt,
        live.plannerPaletteUpdatedAt,
      ),
      gradeSimUpdatedAt: pick(target.gradeSimUpdatedAt, live.gradeSimUpdatedAt),
      lastSyncedAt: target.lastSyncedAt,
      dirty: target.dirty || hadMidFlightEdit,
    },
  };
}

function latestEntryTimestamp<T extends { updatedAt?: string }>(map: Record<string, T>): string {
  let latest = '';
  for (const item of Object.values(map)) {
    if (item?.updatedAt && isStrictlyNewer(item.updatedAt, latest)) {
      latest = item.updatedAt;
    }
  }
  return latest;
}

function mergeTimedMap<T extends { updatedAt?: string }>(
  localMap: Record<string, T>,
  localSectionAt: string,
  remoteMap: Record<string, T>,
  remoteSectionAt: string,
  localDirty: boolean,
  lastSyncedAt: string,
  fallbackIso: string,
): { merged: Record<string, T>; updatedAt: string } {
  // Neither side has section timestamps yet (e.g. legacy local data before upgrade)
  if (!localSectionAt && !remoteSectionAt) {
    const merged: Record<string, T> = { ...localMap };
    for (const [k, rItem] of Object.entries(remoteMap)) {
      const lItem = merged[k];
      if (!lItem || isRemoteNewerOrEqual(rItem.updatedAt ?? '', lItem.updatedAt ?? '')) {
        merged[k] = rItem;
      }
    }
    const maxAt = latestEntryTimestamp(merged);
    return {
      merged,
      updatedAt: maxAt || (Object.keys(merged).length > 0 ? fallbackIso : ''),
    };
  }

  const remoteWins =
    Boolean(remoteSectionAt) &&
    (!localSectionAt || isRemoteNewerOrEqual(remoteSectionAt, localSectionAt));

  // Fast path: local has no pending edits and remote is newer/equal -> remote is strictly authoritative (deletions propagate cleanly)
  if (remoteWins && !localDirty) {
    return { merged: { ...remoteMap }, updatedAt: remoteSectionAt };
  }

  // 3-way merge using `lastSyncedAt` watermark so concurrent offline edits on different keys
  // survive on both devices while genuine deletions (items older than `lastSyncedAt`) never resurrect!
  if (remoteWins) {
    const merged: Record<string, T> = { ...remoteMap };
    let updatedAt = remoteSectionAt;
    for (const [k, lItem] of Object.entries(localMap)) {
      const rItem = merged[k];
      if (rItem) {
        if (isStrictlyNewer(lItem.updatedAt, rItem.updatedAt)) {
          merged[k] = lItem;
          if (lItem.updatedAt && isStrictlyNewer(lItem.updatedAt, updatedAt)) {
            updatedAt = lItem.updatedAt;
          }
        }
      } else if (!lastSyncedAt || isStrictlyNewer(lItem.updatedAt, lastSyncedAt)) {
        merged[k] = lItem;
        if (lItem.updatedAt && isStrictlyNewer(lItem.updatedAt, updatedAt)) {
          updatedAt = lItem.updatedAt;
        }
      }
    }
    return { merged, updatedAt };
  }

  // Local section timestamp is strictly newer
  const merged: Record<string, T> = { ...localMap };
  let updatedAt = localSectionAt;
  for (const [k, rItem] of Object.entries(remoteMap)) {
    const lItem = merged[k];
    if (lItem) {
      if (isStrictlyNewer(rItem.updatedAt, lItem.updatedAt)) {
        merged[k] = rItem;
        if (rItem.updatedAt && isStrictlyNewer(rItem.updatedAt, updatedAt)) {
          updatedAt = rItem.updatedAt;
        }
      }
    } else if (!lastSyncedAt || isStrictlyNewer(rItem.updatedAt, lastSyncedAt)) {
      merged[k] = rItem;
      if (rItem.updatedAt && isStrictlyNewer(rItem.updatedAt, updatedAt)) {
        updatedAt = rItem.updatedAt;
      }
    }
  }
  return { merged, updatedAt };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableJson(v)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function mergeSyncedStudyExtras(
  local: {
    exams: ExamRecord[];
    sessionMarkers: Record<string, SessionMarker>;
    attendance: Record<string, AttendanceRecord>;
    courseNotes: Record<string, CourseNote>;
    dkmhPlanner?: PersistedPlannerState | null;
    plannerPalette?: TimetablePalette | null;
    gradeSim?: PersistedSimState | null;
    meta: ExtrasSyncMeta;
  },
  remote: SyncedStudyExtrasEnvelope | null,
  nowIso = new Date().toISOString(),
): {
  merged: SyncedStudyExtrasEnvelope;
  localChanged: boolean;
  shouldPush: boolean;
} {
  const localPlannerAt = local.meta.plannerUpdatedAt ?? '';
  const localPlannerHasData = hasPlannerMeaningfulData(local.dkmhPlanner);
  const normalizedLocalPlanner: PersistedPlannerState | null =
    local.dkmhPlanner && (localPlannerHasData || localPlannerAt)
      ? compactPlannerStateForCloud(local.dkmhPlanner)
      : null;

  const localPaletteAt = local.meta.plannerPaletteUpdatedAt ?? '';
  const localPaletteHasData = hasPlannerPaletteMeaningfulData(local.plannerPalette);
  const normalizedLocalPalette: TimetablePalette | null =
    local.plannerPalette && (localPaletteHasData || localPaletteAt)
      ? sanitizeTimetablePalette(local.plannerPalette)
      : null;

  const localSimAt = local.meta.gradeSimUpdatedAt ?? '';
  const localSimHasData = hasSimMeaningfulData(local.gradeSim);
  const normalizedLocalSim: PersistedSimState | null =
    local.gradeSim && (localSimHasData || localSimAt)
      ? sanitizePersistedSimState(local.gradeSim)
      : null;

  const localEnv: SyncedStudyExtrasEnvelope = {
    version: 1,
    exams: local.exams,
    examsUpdatedAt: local.meta.examsUpdatedAt,
    sessionMarkers: local.sessionMarkers,
    markersUpdatedAt: local.meta.markersUpdatedAt,
    attendance: local.attendance,
    attendanceUpdatedAt: local.meta.attendanceUpdatedAt,
    courseNotes: local.courseNotes,
    notesUpdatedAt: local.meta.notesUpdatedAt,
    lmsUrlUpdatedAt: local.meta.lmsUrlUpdatedAt ?? '',
    dkmhPlanner: normalizedLocalPlanner,
    plannerUpdatedAt: localPlannerAt,
    plannerPalette: normalizedLocalPalette,
    plannerPaletteUpdatedAt: localPaletteAt,
    gradeSim: normalizedLocalSim,
    gradeSimUpdatedAt: localSimAt,
  };

  if (!remote) {
    const hasData = hasAnyExtrasData(localEnv);
    if (!hasData && !local.meta.dirty) {
      return { merged: localEnv, localChanged: false, shouldPush: false };
    }
    const seeded: SyncedStudyExtrasEnvelope = {
      version: 1,
      exams: localEnv.exams,
      examsUpdatedAt:
        localEnv.examsUpdatedAt || (localEnv.exams.length > 0 ? nowIso : ''),
      sessionMarkers: localEnv.sessionMarkers,
      markersUpdatedAt:
        localEnv.markersUpdatedAt ||
        latestEntryTimestamp(localEnv.sessionMarkers) ||
        (Object.keys(localEnv.sessionMarkers).length > 0 ? nowIso : ''),
      attendance: localEnv.attendance,
      attendanceUpdatedAt:
        localEnv.attendanceUpdatedAt ||
        latestEntryTimestamp(localEnv.attendance) ||
        (Object.keys(localEnv.attendance).length > 0 ? nowIso : ''),
      courseNotes: localEnv.courseNotes,
      notesUpdatedAt:
        localEnv.notesUpdatedAt ||
        latestEntryTimestamp(localEnv.courseNotes) ||
        (Object.keys(localEnv.courseNotes).length > 0 ? nowIso : ''),
      lmsUrlUpdatedAt: localEnv.lmsUrlUpdatedAt ?? '',
      dkmhPlanner: localEnv.dkmhPlanner ?? null,
      plannerUpdatedAt:
        localPlannerAt || (localPlannerHasData ? nowIso : ''),
      plannerPalette: localEnv.plannerPalette ?? null,
      plannerPaletteUpdatedAt:
        localPaletteAt || (localPaletteHasData ? nowIso : ''),
      gradeSim: localEnv.gradeSim ?? null,
      gradeSimUpdatedAt:
        localSimAt || (localSimHasData ? nowIso : ''),
    };
    return { merged: seeded, localChanged: false, shouldPush: true };
  }

  // Merge exams (array without per-item timestamp)
  let mergedExams: ExamRecord[];
  let mergedExamsAt: string;
  if (!localEnv.examsUpdatedAt && !remote.examsUpdatedAt) {
    if (localEnv.exams.length > 0 && remote.exams.length === 0) {
      mergedExams = localEnv.exams;
      mergedExamsAt = nowIso;
    } else if (remote.exams.length > 0 && localEnv.exams.length === 0) {
      mergedExams = remote.exams;
      mergedExamsAt = nowIso;
    } else {
      const byId = new Map<string, ExamRecord>();
      for (const e of localEnv.exams) byId.set(e.id, e);
      for (const e of remote.exams) byId.set(e.id, e);
      mergedExams = Array.from(byId.values()).sort((a, b) => a.startAt.localeCompare(b.startAt));
      mergedExamsAt = mergedExams.length > 0 ? nowIso : '';
    }
  } else if (
    remote.examsUpdatedAt &&
    (!localEnv.examsUpdatedAt || isRemoteNewerOrEqual(remote.examsUpdatedAt, localEnv.examsUpdatedAt))
  ) {
    mergedExams = remote.exams;
    mergedExamsAt = remote.examsUpdatedAt;
  } else {
    mergedExams = localEnv.exams;
    mergedExamsAt = localEnv.examsUpdatedAt;
  }

  // Merge Xếp ĐKMH planner (catalog + requirements + filters + saved plans PA 1, PA 2...)
  const remotePlannerAt = remote.plannerUpdatedAt ?? '';
  const remotePlannerHasData = hasPlannerMeaningfulData(remote.dkmhPlanner);
  const normalizedRemotePlanner: PersistedPlannerState | null =
    remote.dkmhPlanner && (remotePlannerHasData || remotePlannerAt)
      ? compactPlannerStateForCloud(remote.dkmhPlanner)
      : null;

  let mergedPlanner: PersistedPlannerState | null = null;
  let mergedPlannerAt = '';
  if (!localPlannerAt && !remotePlannerAt) {
    if (localPlannerHasData && !remotePlannerHasData && normalizedLocalPlanner) {
      mergedPlanner = normalizedLocalPlanner;
      mergedPlannerAt = nowIso;
    } else if (remotePlannerHasData && !localPlannerHasData && normalizedRemotePlanner) {
      mergedPlanner = normalizedRemotePlanner;
      mergedPlannerAt = nowIso;
    } else if (
      localPlannerHasData &&
      remotePlannerHasData &&
      normalizedLocalPlanner &&
      normalizedRemotePlanner
    ) {
      mergedPlanner = mergeUntimestampedPlannerStates(
        normalizedLocalPlanner,
        normalizedRemotePlanner,
      );
      mergedPlannerAt = nowIso;
    }
  } else if (
    remotePlannerAt &&
    (!localPlannerAt || isRemoteNewerOrEqual(remotePlannerAt, localPlannerAt))
  ) {
    mergedPlanner = normalizedRemotePlanner ?? createEmptyPlannerState();
    mergedPlannerAt = remotePlannerAt;
  } else {
    mergedPlanner = normalizedLocalPlanner ?? createEmptyPlannerState();
    mergedPlannerAt = localPlannerAt;
  }

  // Merge independent ĐKMH palette
  const remotePaletteAt = remote.plannerPaletteUpdatedAt ?? '';
  const remotePaletteHasData = hasPlannerPaletteMeaningfulData(remote.plannerPalette);
  const normalizedRemotePalette: TimetablePalette | null =
    remote.plannerPalette && (remotePaletteHasData || remotePaletteAt)
      ? sanitizeTimetablePalette(remote.plannerPalette)
      : null;

  let mergedPlannerPalette: TimetablePalette | null = null;
  let mergedPlannerPaletteAt = '';
  if (!localPaletteAt && !remotePaletteAt) {
    if (localPaletteHasData && !remotePaletteHasData && normalizedLocalPalette) {
      mergedPlannerPalette = normalizedLocalPalette;
      mergedPlannerPaletteAt = nowIso;
    } else if (remotePaletteHasData && normalizedRemotePalette) {
      mergedPlannerPalette = normalizedRemotePalette;
      mergedPlannerPaletteAt = nowIso;
    }
  } else if (
    remotePaletteAt &&
    (!localPaletteAt || isRemoteNewerOrEqual(remotePaletteAt, localPaletteAt))
  ) {
    mergedPlannerPalette = normalizedRemotePalette ?? DEFAULT_TIMETABLE_PALETTE;
    mergedPlannerPaletteAt = remotePaletteAt;
  } else {
    mergedPlannerPalette = normalizedLocalPalette ?? DEFAULT_TIMETABLE_PALETTE;
    mergedPlannerPaletteAt = localPaletteAt;
  }

  // Merge GPA Simulator & Target GPA / Total Credits
  const remoteSimAt = remote.gradeSimUpdatedAt ?? '';
  const remoteSimHasData = hasSimMeaningfulData(remote.gradeSim);
  const normalizedRemoteSim: PersistedSimState | null =
    remote.gradeSim && (remoteSimHasData || remoteSimAt)
      ? sanitizePersistedSimState(remote.gradeSim)
      : null;

  let mergedGradeSim: PersistedSimState | null = null;
  let mergedGradeSimAt = '';
  if (!localSimAt && !remoteSimAt) {
    if (localSimHasData && !remoteSimHasData && normalizedLocalSim) {
      mergedGradeSim = normalizedLocalSim;
      mergedGradeSimAt = nowIso;
    } else if (remoteSimHasData && normalizedRemoteSim) {
      mergedGradeSim = normalizedRemoteSim;
      mergedGradeSimAt = nowIso;
    }
  } else if (
    remoteSimAt &&
    (!localSimAt || isRemoteNewerOrEqual(remoteSimAt, localSimAt))
  ) {
    mergedGradeSim = normalizedRemoteSim ?? { courseEdits: {}, customCourses: [] };
    mergedGradeSimAt = remoteSimAt;
  } else {
    mergedGradeSim = normalizedLocalSim ?? { courseEdits: {}, customCourses: [] };
    mergedGradeSimAt = localSimAt;
  }

  const watermark = local.meta.lastSyncedAt ?? '';
  const markersRes = mergeTimedMap(
    localEnv.sessionMarkers,
    localEnv.markersUpdatedAt,
    remote.sessionMarkers,
    remote.markersUpdatedAt,
    local.meta.dirty,
    watermark,
    nowIso,
  );
  const attRes = mergeTimedMap(
    localEnv.attendance,
    localEnv.attendanceUpdatedAt,
    remote.attendance,
    remote.attendanceUpdatedAt,
    local.meta.dirty,
    watermark,
    nowIso,
  );
  const notesRes = mergeTimedMap(
    localEnv.courseNotes,
    localEnv.notesUpdatedAt,
    remote.courseNotes,
    remote.notesUpdatedAt,
    local.meta.dirty,
    watermark,
    nowIso,
  );

  const localLmsAt = localEnv.lmsUrlUpdatedAt ?? '';
  const remoteLmsAt = remote.lmsUrlUpdatedAt ?? '';
  const mergedLmsAt =
    remoteLmsAt && (!localLmsAt || isRemoteNewerOrEqual(remoteLmsAt, localLmsAt))
      ? remoteLmsAt
      : localLmsAt;

  const merged: SyncedStudyExtrasEnvelope = {
    version: 1,
    exams: mergedExams,
    examsUpdatedAt: mergedExamsAt,
    sessionMarkers: markersRes.merged,
    markersUpdatedAt: markersRes.updatedAt,
    attendance: attRes.merged,
    attendanceUpdatedAt: attRes.updatedAt,
    courseNotes: notesRes.merged,
    notesUpdatedAt: notesRes.updatedAt,
    lmsUrlUpdatedAt: mergedLmsAt,
    dkmhPlanner: mergedPlanner,
    plannerUpdatedAt: mergedPlannerAt,
    plannerPalette: mergedPlannerPalette,
    plannerPaletteUpdatedAt: mergedPlannerPaletteAt,
    gradeSim: mergedGradeSim,
    gradeSimUpdatedAt: mergedGradeSimAt,
  };

  const localChanged =
    stableJson({
      exams: localEnv.exams,
      sessionMarkers: localEnv.sessionMarkers,
      attendance: localEnv.attendance,
      courseNotes: localEnv.courseNotes,
      lmsUrlUpdatedAt: localLmsAt,
      dkmhPlanner: localEnv.dkmhPlanner ?? null,
      plannerPalette: localEnv.plannerPalette ?? null,
      gradeSim: localEnv.gradeSim ?? null,
    }) !==
    stableJson({
      exams: merged.exams,
      sessionMarkers: merged.sessionMarkers,
      attendance: merged.attendance,
      courseNotes: merged.courseNotes,
      lmsUrlUpdatedAt: mergedLmsAt,
      dkmhPlanner: merged.dkmhPlanner ?? null,
      plannerPalette: merged.plannerPalette ?? null,
      gradeSim: merged.gradeSim ?? null,
    });

  const remoteChanged =
    stableJson({
      exams: remote.exams,
      sessionMarkers: remote.sessionMarkers,
      attendance: remote.attendance,
      courseNotes: remote.courseNotes,
      lmsUrlUpdatedAt: remoteLmsAt,
      dkmhPlanner: normalizedRemotePlanner ?? null,
      plannerPalette: normalizedRemotePalette ?? null,
      gradeSim: normalizedRemoteSim ?? null,
    }) !==
    stableJson({
      exams: merged.exams,
      sessionMarkers: merged.sessionMarkers,
      attendance: merged.attendance,
      courseNotes: merged.courseNotes,
      lmsUrlUpdatedAt: mergedLmsAt,
      dkmhPlanner: merged.dkmhPlanner ?? null,
      plannerPalette: merged.plannerPalette ?? null,
      gradeSim: merged.gradeSim ?? null,
    });

  const shouldPush = local.meta.dirty || remoteChanged;
  return { merged, localChanged, shouldPush };
}

/**
 * Safely resolves the merged LMS .ics URL during bidirectional settings sync:
 * - When not dirty, prefers the latest non-empty Cloud URL (falling back to local).
 * - When local settings are dirty (e.g. user changed campus/palette on a fresh device before login),
 *   never overwrites a non-empty Cloud URL with an empty string `""`.
 *   (Explicit URL removal is handled directly by saveLmsIcsUrl('').)
 */
export function resolveMergedLmsIcsUrl(
  localUrl: string | undefined | null,
  remoteUrl: string | undefined | null,
  settingsDirty: boolean,
): string {
  const localClean = (localUrl ?? '').trim();
  const remoteClean = (remoteUrl ?? '').trim();
  if (!settingsDirty) {
    return remoteClean || localClean;
  }
  return localClean || remoteClean;
}

/**
 * Resolves the authoritative `semesterKey` for device B during Cloud Sync (C01):
 * 1. If local has unsynced settings changes, keep local `semesterKey`.
 * 2. Otherwise prefer valid 5-digit `remoteSemesterKey` from `user_settings`.
 * 3. If `remoteSemesterKey` is missing/default AND there are no active sessions in it,
 *    while synced sessions exist in a newer semester (e.g., `20262`), adopt the newest synced semester
 *    so device B matches device A and triggers LMS `/261/` mismatch warnings consistently.
 */
export function resolveSyncedSemesterKey(params: {
  localSemesterKey: string;
  remoteSemesterKey?: string | null;
  settingsDirty: boolean;
  activeSessions: ClassSession[];
}): string {
  const validFive = (v?: string | null) =>
    typeof v === 'string' && /^\d{5}$/.test(v.trim()) ? v.trim() : '';

  const localSem = validFive(params.localSemesterKey) || params.localSemesterKey;
  if (params.settingsDirty) return localSem;

  const remoteSem = validFive(params.remoteSemesterKey);
  const nonDeleted = params.activeSessions.filter((s) => !s.deletedAt && validFive(s.semesterKey));
  const semSet = Array.from(new Set(nonDeleted.map((s) => s.semesterKey.trim()))).sort();

  // If remote explicitly set a semester that has sessions (or is newer than local), honor it directly
  if (remoteSem && (semSet.includes(remoteSem) || remoteSem !== localSem)) {
    // Only override remoteSem when remoteSem is still legacy default '20261' with ZERO sessions while a newer semester exists
    if (
      remoteSem === '20261' &&
      !semSet.includes(remoteSem) &&
      semSet.length > 0 &&
      semSet[semSet.length - 1] > remoteSem
    ) {
      return semSet[semSet.length - 1];
    }
    return remoteSem;
  }

  // Fallback when remote_settings had no semester_key yet: pick newest synced semester if local has no sessions
  if (semSet.length > 0 && !semSet.includes(localSem)) {
    const newest = semSet[semSet.length - 1];
    if (!localSem || newest > localSem) return newest;
  }

  return remoteSem || localSem;
}

/**
 * Safeguard against legacy pre-fix bulk-delete wipes propagating to Cloud (Section 2 #6):
 * If >= 2 dirty soft-deleted `gradeRecords` share the exact same `deletedAt` timestamp
 * while active grades remain in another semester, quarantine those suspicious delete flags
 * instead of silently deleting historical courses on Cloud!
 */
export function partitionSafeGradeDeletes(
  dirtyGrades: GradeRecord[],
  allLocalGrades: GradeRecord[],
): {
  safeToPush: GradeRecord[];
  quarantinedDeletes: GradeRecord[];
} {
  const deletedDirty = dirtyGrades.filter((g) => Boolean(g.deletedAt));
  if (deletedDirty.length < 2) {
    return { safeToPush: dirtyGrades, quarantinedDeletes: [] };
  }

  // Count how many dirty deletes share the exact same deletedAt timestamp
  const byStamp = new Map<string, GradeRecord[]>();
  for (const g of deletedDirty) {
    const stamp = g.deletedAt ?? '';
    const arr = byStamp.get(stamp) ?? [];
    arr.push(g);
    byStamp.set(stamp, arr);
  }

  const activeSemesters = new Set(
    allLocalGrades
      .filter((g) => !g.deletedAt && g.semesterOrder > 0)
      .map((g) => g.semesterOrder),
  );

  const suspiciousIds = new Set<string>();
  for (const batch of byStamp.values()) {
    if (batch.length >= 2) {
      const batchSemesters = new Set(batch.map((g) => g.semesterOrder));
      const affectsOtherSemester =
        activeSemesters.size > 0 &&
        Array.from(batchSemesters).some((ord) => !activeSemesters.has(ord));
      if (affectsOtherSemester) {
        for (const g of batch) suspiciousIds.add(g.id);
      }
    }
  }

  if (suspiciousIds.size === 0) {
    return { safeToPush: dirtyGrades, quarantinedDeletes: [] };
  }

  return {
    safeToPush: dirtyGrades.filter((g) => !suspiciousIds.has(g.id)),
    quarantinedDeletes: dirtyGrades.filter((g) => suspiciousIds.has(g.id)),
  };
}

let syncInFlight: Promise<SyncResult> | null = null;
let syncFollowUpQueued = false;

/**
 * Bidirectional Local-First Sync between IndexedDB (Dexie) and Supabase.
 * Coalesces concurrent triggers into a single active flight (plus at most one
 * clean follow-up pass if new local edits arrive mid-flight) so Android IndexedDB
 * never experiences write contention or stale-settings overwrites.
 */
export async function syncWithCloud(): Promise<SyncResult> {
  if (syncInFlight) {
    syncFollowUpQueued = true;
    await syncInFlight;
    if (syncFollowUpQueued) {
      syncFollowUpQueued = false;
      return syncWithCloud();
    }
    return {
      ok: true,
      message: 'Đã đồng bộ Cloud mới nhất.',
      pushedTasks: 0,
      pulledTasks: 0,
      pushedSessions: 0,
      pulledSessions: 0,
    };
  }

  const run = runSyncWithCloudInternal();
  syncInFlight = run;
  try {
    return await run;
  } finally {
    if (syncInFlight === run) {
      syncInFlight = null;
    }
  }
}

async function runSyncWithCloudInternal(): Promise<SyncResult> {
  if (!supabase) {
    return {
      ok: false,
      message: 'Đang chạy ở chế độ Offline cục bộ (chưa cấu hình Supabase).',
      pushedTasks: 0,
      pulledTasks: 0,
      pushedSessions: 0,
      pulledSessions: 0,
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      message: 'Đang mất mạng, mọi thay đổi đã lưu an toàn trên máy.',
      pushedTasks: 0,
      pulledTasks: 0,
      pushedSessions: 0,
      pulledSessions: 0,
    };
  }

  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      message: 'Chưa đăng nhập Cloud Sync. Vào Cài đặt để đăng nhập.',
      pushedTasks: 0,
      pulledTasks: 0,
      pushedSessions: 0,
      pulledSessions: 0,
    };
  }

  let pushedTasks = 0;
  let pulledTasks = 0;
  let pushedSessions = 0;
  let pulledSessions = 0;
  let pushedGrades = 0;
  let pulledGrades = 0;
  let pushedDrl = 0;
  let pulledDrl = 0;
  let syncedExtras = false;
  let extraTableWarning = '';

  try {
    // 1. Pre-fetch remote tasks BEFORE pushing dirty ones so external_id conflicts (23505) auto-reconcile cleanly!
    const { data: preRemoteTasks, error: preTaskErr } = await supabase
      .from('tasks')
      .select('id, external_id')
      .eq('user_id', user.id);
    if (preTaskErr) throw preTaskErr;

    const dirtyTasks = await db.tasks.filter((t) => Boolean(t.dirty)).toArray();
    if (dirtyTasks.length > 0) {
      const { tasksToPush, rekeyedOldIds } = reconcileDirtyTasksForUpsert(
        dirtyTasks,
        (preRemoteTasks ?? []) as Pick<RemoteTaskRow, 'id' | 'external_id'>[],
      );
      if (tasksToPush.length > 0) {
        const payload = tasksToPush.map((t) => toRemoteTask(t, user.id));
        const { error } = await supabase
          .from('tasks')
          .upsert(payload, { onConflict: 'id' });
        if (error) throw error;
        pushedTasks = tasksToPush.length;
        if (rekeyedOldIds.length > 0) {
          await db.tasks.bulkDelete(rekeyedOldIds);
        }
        await db.tasks.bulkPut(tasksToPush.map((t) => ({ ...t, dirty: false })));
      }
    }

    // 2. Fetch existing remote class sessions BEFORE pushing dirty ones so we never wipe google_event_id / 'synced' set by Apps Script!
    const { data: existingRemoteSessions, error: preSessErr } = await supabase
      .from('class_sessions')
      .select('*')
      .eq('user_id', user.id);
    if (preSessErr) throw preSessErr;

    const remoteSessMap = new Map(
      ((existingRemoteSessions ?? []) as RemoteSessionRow[]).map((r) => [r.id, r]),
    );
    const remoteSessIds = new Set(remoteSessMap.keys());

    const dirtySessions = await db.classSessions
      .filter((s) => Boolean(s.dirty))
      .toArray();
    if (dirtySessions.length > 0) {
      const nowIso = new Date().toISOString();
      const {
        itemsToPush: scopedSessions,
        rekeyedOldIds: rekeyedSessOldIds,
        rekeyMap: sessRekeyMap,
      } = reconcileUserScopedRecords(
        dirtySessions,
        remoteSessIds,
        user.id,
        (s) =>
          `sess|${(s.semesterKey || '').trim()}|${(s.courseCode || '').trim().toUpperCase()}|${s.date}|${s.startPeriod}|${(s.room || '').trim().toUpperCase()}`,
      );

      const preserved: ClassSession[] = scopedSessions.map((local) => {
        const startAt = sanitizeIsoTimestamp(local.startAt, nowIso);
        const endAt = sanitizeIsoTimestamp(local.endAt, nowIso);
        const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(local.date || '')
          ? local.date
          : startAt.slice(0, 10);
        const safeGcal: ClassSession['gcalSyncStatus'] =
          local.gcalSyncStatus === 'synced' || local.gcalSyncStatus === 'deleted'
            ? local.gcalSyncStatus
            : 'pending';
        const base: ClassSession = {
          ...local,
          date: safeDate,
          dayOfWeek: Math.max(2, Math.min(8, Math.round(Number(local.dayOfWeek) || 2))),
          startPeriod: Math.max(1, Math.round(Number(local.startPeriod) || 1)),
          periodCount: Math.max(1, Math.round(Number(local.periodCount) || 1)),
          startAt,
          endAt,
          gcalSyncStatus: safeGcal,
          updatedAt: sanitizeIsoTimestamp(local.updatedAt, nowIso),
          deletedAt: local.deletedAt ? sanitizeIsoTimestamp(local.deletedAt, nowIso) : null,
        };
        const remote = remoteSessMap.get(base.id);
        if (
          remote &&
          !base.deletedAt &&
          remote.gcal_sync_status === 'synced' &&
          Date.parse(remote.start_at) === Date.parse(base.startAt) &&
          Date.parse(remote.end_at) === Date.parse(base.endAt) &&
          (remote.room ?? '') === base.room
        ) {
          return {
            ...base,
            googleEventId: remote.google_event_id,
            gcalSyncStatus: 'synced' as const,
          };
        }
        return base;
      });

      if (preserved.length > 0) {
        const payload = preserved.map((s) => toRemoteSession(s, user.id));
        let { error } = await supabase
          .from('class_sessions')
          .upsert(payload, { onConflict: 'id' });
        // Graceful fallback for older Supabase DBs where class_sessions.credits is still `integer`
        // (OU GDTC courses like PEDU0201 have 1.5 credits -> Postgres 22P02 invalid input syntax for type integer)
        if (
          error &&
          (error.code === '22P02' ||
            /invalid input syntax for type integer/i.test(error.message || ''))
        ) {
          const integerSafePayload = payload.map((row) => ({
            ...row,
            credits: Math.round(Number(row.credits) || 0),
          }));
          const retry = await supabase
            .from('class_sessions')
            .upsert(integerSafePayload, { onConflict: 'id' });
          error = retry.error;
        }
        if (error) throw error;
        pushedSessions = preserved.length;
        if (rekeyedSessOldIds.length > 0) {
          await db.classSessions.bulkDelete(rekeyedSessOldIds);
        }
        // Migrate any local SessionMarkers whose sessionId was re-keyed to the user-scoped UUID
        if (Object.keys(sessRekeyMap).length > 0) {
          const curMarkers = loadSessionMarkers();
          let migratedAny = false;
          const nextMarkers = { ...curMarkers };
          for (const [oldId, newId] of Object.entries(sessRekeyMap)) {
            const oldMarker = nextMarkers[oldId];
            if (oldMarker) {
              if (!nextMarkers[newId]) {
                nextMarkers[newId] = { ...oldMarker, sessionId: newId };
              }
              delete nextMarkers[oldId];
              migratedAny = true;
            }
          }
          if (migratedAny) {
            saveSessionMarkersMap(nextMarkers);
            touchExtrasSyncMeta('markers');
          }
        }
        await db.classSessions.bulkPut(
          preserved.map((s) => ({ ...s, dirty: false })),
        );
      }
    }

    // 3. Pull remote tasks
    const { data: remoteTasks, error: taskErr } = await supabase
      .from('tasks')
      .select('*')
      .eq('user_id', user.id);
    if (taskErr) throw taskErr;

    if (remoteTasks) {
      const localTaskMap = new Map(
        (await db.tasks.toArray()).map((t) => [t.id, t]),
      );
      const mergedTasks: TaskItem[] = [];
      for (const row of remoteTasks as RemoteTaskRow[]) {
        const local = localTaskMap.get(row.id);
        const remote = fromRemoteTask(row);
        if (!local || (!local.dirty && isRemoteNewerOrEqual(remote.updatedAt, local.updatedAt))) {
          mergedTasks.push(remote);
        }
      }
      if (mergedTasks.length > 0) {
        await db.tasks.bulkPut(mergedTasks);
        pulledTasks = mergedTasks.length;
      }
    }

    // 4. Pull remote class sessions (picks up google_event_id & gcal_sync_status from Apps Script)
    const { data: remoteSessions, error: sessErr } = await supabase
      .from('class_sessions')
      .select('*')
      .eq('user_id', user.id);
    if (sessErr) throw sessErr;

    if (remoteSessions) {
      const localSessAll = await db.classSessions.toArray();
      const localSessById = new Map(localSessAll.map((s) => [s.id, s]));
      const localSessByBizKey = new Map<string, ClassSession>();
      for (const s of localSessAll) {
        const bk = buildSessionBusinessKey(s);
        const cur = localSessByBizKey.get(bk);
        if (!cur || (cur.deletedAt && !s.deletedAt) || (cur.dirty && !s.dirty)) {
          localSessByBizKey.set(bk, s);
        }
      }
      const mergedSessions: ClassSession[] = [];
      const obsoleteLocalSessIds: string[] = [];
      for (const row of remoteSessions as RemoteSessionRow[]) {
        const remote = fromRemoteSession(row);
        const local =
          localSessById.get(row.id) ?? localSessByBizKey.get(buildSessionBusinessKey(remote));
        if (
          !local ||
          (!local.dirty &&
            (isRemoteNewerOrEqual(remote.updatedAt, local.updatedAt) ||
              (local.gcalSyncStatus === 'pending' && remote.gcalSyncStatus === 'synced')))
        ) {
          mergedSessions.push(remote);
          if (local && local.id !== remote.id && !local.dirty) {
            obsoleteLocalSessIds.push(local.id);
          }
        }
      }
      if (obsoleteLocalSessIds.length > 0) {
        await db.classSessions.bulkDelete(Array.from(new Set(obsoleteLocalSessIds)));
      }
      if (mergedSessions.length > 0) {
        await db.classSessions.bulkPut(mergedSessions);
        pulledSessions = mergedSessions.length;
      }
    }

    // 5. Sync user_settings + embedded study extras (Lịch thi, Đánh dấu buổi học, Chuyên cần 30%, Ghi chú môn)
    const { data: remoteSettings, error: remoteSettingsErr } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    // Re-read local settings AFTER the network fetch so edits made mid-flight (e.g. saving a new
    // timetablePalette on Android while Cloud Sync was already running) are NEVER overwritten by stale remote state!
    const localSettings = await ensureDefaultSettings();

    const { cleanLinks: localCleanLinks } = extractCourseLinksAndExtras(
      localSettings.courseLinks ?? {},
    );
    const { cleanLinks: remoteCleanLinks, extras: remoteExtras } = extractCourseLinksAndExtras(
      remoteSettings?.course_links,
    );

    const rawLocalMeta = loadExtrasSyncMeta();
    const localLmsAt = rawLocalMeta.lmsUrlUpdatedAt || loadLmsUrlUpdatedAt();
    const snapshotExtrasMeta: ExtrasSyncMeta = {
      ...rawLocalMeta,
      lmsUrlUpdatedAt: localLmsAt,
    };
    const localExtrasInput = {
      exams: loadExams(),
      sessionMarkers: loadSessionMarkers(),
      attendance: loadAttendanceMap(),
      courseNotes: loadCourseNotes(),
      dkmhPlanner: loadPersistedPlannerState(),
      plannerPalette: loadPlannerPalette(),
      gradeSim: loadPersistedSimState(),
      meta: snapshotExtrasMeta,
    };
    const {
      merged: mergedExtras,
      localChanged: initialExtrasLocalChanged,
      shouldPush: initialExtrasShouldPush,
    } = mergeSyncedStudyExtras(localExtrasInput, remoteExtras);

    let extrasLocalChanged = initialExtrasLocalChanged;
    let extrasShouldPush = initialExtrasShouldPush;

    // Self-heal exams from synced `oumate-exam-*` tasks when neither local nor cloud has an explicit exam list yet
    if (mergedExtras.exams.length === 0 && !mergedExtras.examsUpdatedAt) {
      const allLocalTasks = await db.tasks.toArray();
      const recovered = reconstructExamsFromTasks(allLocalTasks);
      if (recovered.length > 0) {
        mergedExtras.exams = recovered;
        mergedExtras.examsUpdatedAt = new Date().toISOString();
        extrasLocalChanged = true;
        extrasShouldPush = true;
      }
    }

    if (extrasLocalChanged) {
      const liveMetaBeforeApply = loadExtrasSyncMeta();
      if (
        !isStrictlyNewer(liveMetaBeforeApply.examsUpdatedAt, snapshotExtrasMeta.examsUpdatedAt) &&
        stableJson(localExtrasInput.exams) !== stableJson(mergedExtras.exams)
      ) {
        saveExams(mergedExtras.exams, { fromCloud: true });
      }
      if (
        !isStrictlyNewer(
          liveMetaBeforeApply.markersUpdatedAt,
          snapshotExtrasMeta.markersUpdatedAt,
        ) &&
        stableJson(localExtrasInput.sessionMarkers) !== stableJson(mergedExtras.sessionMarkers)
      ) {
        saveSessionMarkersMap(mergedExtras.sessionMarkers);
      }
      if (
        !isStrictlyNewer(
          liveMetaBeforeApply.attendanceUpdatedAt,
          snapshotExtrasMeta.attendanceUpdatedAt,
        ) &&
        stableJson(localExtrasInput.attendance) !== stableJson(mergedExtras.attendance)
      ) {
        saveAttendanceMap(mergedExtras.attendance);
      }
      if (
        !isStrictlyNewer(liveMetaBeforeApply.notesUpdatedAt, snapshotExtrasMeta.notesUpdatedAt) &&
        stableJson(localExtrasInput.courseNotes) !== stableJson(mergedExtras.courseNotes)
      ) {
        saveCourseNotesMap(mergedExtras.courseNotes);
      }
      if (
        mergedExtras.lmsUrlUpdatedAt &&
        !isStrictlyNewer(
          liveMetaBeforeApply.lmsUrlUpdatedAt ?? '',
          snapshotExtrasMeta.lmsUrlUpdatedAt ?? '',
        )
      ) {
        saveLmsUrlUpdatedAt(mergedExtras.lmsUrlUpdatedAt);
      }
      if (
        mergedExtras.dkmhPlanner &&
        !isStrictlyNewer(
          liveMetaBeforeApply.plannerUpdatedAt ?? '',
          snapshotExtrasMeta.plannerUpdatedAt ?? '',
        ) &&
        stableJson(compactPlannerStateForCloud(localExtrasInput.dkmhPlanner)) !==
          stableJson(mergedExtras.dkmhPlanner)
      ) {
        savePersistedPlannerState(mergedExtras.dkmhPlanner, { fromCloud: true });
      }
      if (
        mergedExtras.plannerPalette &&
        !isStrictlyNewer(
          liveMetaBeforeApply.plannerPaletteUpdatedAt ?? '',
          snapshotExtrasMeta.plannerPaletteUpdatedAt ?? '',
        ) &&
        stableJson(sanitizeTimetablePalette(localExtrasInput.plannerPalette)) !==
          stableJson(mergedExtras.plannerPalette)
      ) {
        savePlannerPalette(mergedExtras.plannerPalette, { fromCloud: true });
      }
      if (
        mergedExtras.gradeSim &&
        !isStrictlyNewer(
          liveMetaBeforeApply.gradeSimUpdatedAt ?? '',
          snapshotExtrasMeta.gradeSimUpdatedAt ?? '',
        ) &&
        stableJson(sanitizePersistedSimState(localExtrasInput.gradeSim)) !==
          stableJson(mergedExtras.gradeSim)
      ) {
        savePersistedSimState(mergedExtras.gradeSim, { fromCloud: true });
      }
      syncedExtras = true;
    }
    if (extrasLocalChanged || (remoteExtras && !localExtrasInput.meta.dirty)) {
      const liveMeta = loadExtrasSyncMeta();
      const { meta: safeMeta, hadMidFlightEdit } = reconcileMetaWithLiveTimestamps(
        {
          examsUpdatedAt: mergedExtras.examsUpdatedAt,
          markersUpdatedAt: mergedExtras.markersUpdatedAt,
          attendanceUpdatedAt: mergedExtras.attendanceUpdatedAt,
          notesUpdatedAt: mergedExtras.notesUpdatedAt,
          lmsUrlUpdatedAt: mergedExtras.lmsUrlUpdatedAt ?? '',
          plannerUpdatedAt: mergedExtras.plannerUpdatedAt ?? '',
          plannerPaletteUpdatedAt: mergedExtras.plannerPaletteUpdatedAt ?? '',
          gradeSimUpdatedAt: mergedExtras.gradeSimUpdatedAt ?? '',
          lastSyncedAt: extrasShouldPush
            ? localExtrasInput.meta.lastSyncedAt
            : new Date().toISOString(),
          dirty: extrasShouldPush,
        },
        snapshotExtrasMeta,
        liveMeta,
      );
      saveExtrasSyncMeta(safeMeta);
      if (hadMidFlightEdit) {
        syncFollowUpQueued = true;
      }
    }

    const mergedCleanLinks: Record<string, string> = localSettings.settingsDirty
      ? localCleanLinks
      : Object.keys(remoteCleanLinks).length > 0
        ? remoteCleanLinks
        : localCleanLinks;

    const mergedLmsIcsUrl = resolveMergedLmsIcsUrl(
      localSettings.lmsIcsUrl,
      typeof remoteSettings?.lms_ics_url === 'string' ? remoteSettings.lms_ics_url : '',
      Boolean(localSettings.settingsDirty),
    );

    let effectiveSettings = {
      ...localSettings,
      courseLinks: mergedCleanLinks,
      lmsIcsUrl: mergedLmsIcsUrl,
    };

    // Always restore a non-empty Cloud LMS .ics URL onto a fresh device even if another local setting was dirty!
    if (
      mergedLmsIcsUrl &&
      mergedLmsIcsUrl !== (localSettings.lmsIcsUrl ?? '').trim() &&
      localSettings.settingsDirty
    ) {
      await updateSettings({ lmsIcsUrl: mergedLmsIcsUrl });
    }

    if (!localSettings.settingsDirty) {
      const patch: Partial<typeof localSettings> = {};
      const allSyncedSessions = await db.classSessions.toArray();
      const resolvedSem = resolveSyncedSemesterKey({
        localSemesterKey: localSettings.semesterKey,
        remoteSemesterKey:
          typeof remoteSettings?.semester_key === 'string'
            ? remoteSettings.semester_key
            : null,
        settingsDirty: Boolean(localSettings.settingsDirty),
        activeSessions: allSyncedSessions,
      });
      if (resolvedSem && resolvedSem !== localSettings.semesterKey) {
        patch.semesterKey = resolvedSem;
      }

      if (remoteSettings) {
        if (
          typeof remoteSettings.campus_preset === 'string' &&
          remoteSettings.campus_preset.trim() &&
          remoteSettings.campus_preset.trim() !== localSettings.campusPreset
        ) {
          patch.campusPreset = remoteSettings.campus_preset.trim() as typeof localSettings.campusPreset;
        }
        if (mergedLmsIcsUrl !== (localSettings.lmsIcsUrl ?? '').trim()) {
          patch.lmsIcsUrl = mergedLmsIcsUrl;
        }
        if (stableJson(mergedCleanLinks) !== stableJson(localSettings.courseLinks ?? {})) {
          patch.courseLinks = mergedCleanLinks;
        }
        if (typeof remoteSettings.evening_report_enabled === 'boolean') {
          patch.eveningReportEnabled = remoteSettings.evening_report_enabled;
        }
        if (
          typeof remoteSettings.evening_report_time === 'string' &&
          remoteSettings.evening_report_time
        ) {
          patch.eveningReportTime = remoteSettings.evening_report_time;
        }
        if (typeof remoteSettings.evening_report_email === 'boolean') {
          patch.eveningReportEmail = remoteSettings.evening_report_email;
        }
        if (
          remoteSettings.timetable_palette &&
          typeof remoteSettings.timetable_palette === 'object'
        ) {
          patch.timetablePalette = sanitizeTimetablePalette(
            remoteSettings.timetable_palette as Partial<
              NonNullable<typeof localSettings.timetablePalette>
            >,
          );
        }
        if (Array.isArray(remoteSettings.custom_campuses)) {
          patch.customCampuses = sanitizeCustomCampuses(remoteSettings.custom_campuses);
        }
      }
      if (Object.keys(patch).length > 0) {
        await updateSettings({ ...patch, settingsDirty: false });
        effectiveSettings = { ...effectiveSettings, ...patch };
      }
    }

    if (!remoteSettingsErr && (localSettings.settingsDirty || extrasShouldPush)) {
      const packedCourseLinks = packCourseLinksWithExtras(mergedCleanLinks, mergedExtras);
      const safeLmsUrlToPush = (effectiveSettings.lmsIcsUrl ?? '').trim();
      const basePayload: Record<string, unknown> = {
        user_id: user.id,
        campus_preset: effectiveSettings.campusPreset,
        semester_key: effectiveSettings.semesterKey,
        updated_at: new Date().toISOString(),
        // Only write lms_ics_url when non-empty (explicit clearing happens solely via saveLmsIcsUrl(''))
        ...(safeLmsUrlToPush ? { lms_ics_url: safeLmsUrlToPush } : {}),
      };
      const extendedPayload = {
        ...basePayload,
        course_links: packedCourseLinks,
        evening_report_enabled: effectiveSettings.eveningReportEnabled ?? true,
        evening_report_time: effectiveSettings.eveningReportTime ?? '21:00',
        evening_report_email: effectiveSettings.eveningReportEmail ?? false,
        timetable_palette: effectiveSettings.timetablePalette ?? null,
        custom_campuses: effectiveSettings.customCampuses ?? [],
      };
      let pushedWithCourseLinks = false;
      let pushedBaseOnly = false;
      const { error: settingsPushErr } = await supabase
        .from('user_settings')
        .upsert(extendedPayload, { onConflict: 'user_id' });
      if (!settingsPushErr) {
        pushedWithCourseLinks = true;
      } else {
        // Fallback if custom_campuses / timetable_palette / evening_report_* / course_links columns haven't been added on Supabase yet
        const { error: paletteErr } = await supabase
          .from('user_settings')
          .upsert(
            {
              ...basePayload,
              course_links: packedCourseLinks,
              evening_report_enabled: effectiveSettings.eveningReportEnabled ?? true,
              evening_report_time: effectiveSettings.eveningReportTime ?? '21:00',
              evening_report_email: effectiveSettings.eveningReportEmail ?? false,
              timetable_palette: effectiveSettings.timetablePalette ?? null,
            },
            { onConflict: 'user_id' },
          );
        if (!paletteErr) {
          pushedWithCourseLinks = true;
        } else {
          const { error: eveningOnlyErr } = await supabase
            .from('user_settings')
            .upsert(
              {
                ...basePayload,
                course_links: packedCourseLinks,
                evening_report_enabled: effectiveSettings.eveningReportEnabled ?? true,
                evening_report_time: effectiveSettings.eveningReportTime ?? '21:00',
                evening_report_email: effectiveSettings.eveningReportEmail ?? false,
              },
              { onConflict: 'user_id' },
            );
          if (!eveningOnlyErr) {
            pushedWithCourseLinks = true;
          } else {
            const { error: midErr } = await supabase
              .from('user_settings')
              .upsert(
                { ...basePayload, course_links: packedCourseLinks },
                { onConflict: 'user_id' },
              );
            if (!midErr) {
              pushedWithCourseLinks = true;
            } else {
              const { error: fallbackErr } = await supabase
                .from('user_settings')
                .upsert(basePayload, { onConflict: 'user_id' });
              if (!fallbackErr) pushedBaseOnly = true;
            }
          }
        }
      }

      if (pushedWithCourseLinks || pushedBaseOnly) {
        if (localSettings.settingsDirty) {
          // Only clear settingsDirty if the user didn't modify timetablePalette or other settings while the upsert was in-flight
          const latestAfterPush = await ensureDefaultSettings();
          const paletteChangedMidPush =
            stableJson(latestAfterPush.timetablePalette ?? null) !==
            stableJson(effectiveSettings.timetablePalette ?? null);
          const campusChangedMidPush =
            latestAfterPush.campusPreset !== effectiveSettings.campusPreset ||
            latestAfterPush.semesterKey !== effectiveSettings.semesterKey;
          if (!paletteChangedMidPush && !campusChangedMidPush) {
            await updateSettings({ courseLinks: mergedCleanLinks, settingsDirty: false });
          } else {
            syncFollowUpQueued = true;
          }
        }
        if (pushedWithCourseLinks && extrasShouldPush) {
          const liveMetaAfterPush = loadExtrasSyncMeta();
          const { meta: safeMetaAfterPush, hadMidFlightEdit } =
            reconcileMetaWithLiveTimestamps(
              {
                examsUpdatedAt: mergedExtras.examsUpdatedAt,
                markersUpdatedAt: mergedExtras.markersUpdatedAt,
                attendanceUpdatedAt: mergedExtras.attendanceUpdatedAt,
                notesUpdatedAt: mergedExtras.notesUpdatedAt,
                lmsUrlUpdatedAt: mergedExtras.lmsUrlUpdatedAt ?? '',
                plannerUpdatedAt: mergedExtras.plannerUpdatedAt ?? '',
                plannerPaletteUpdatedAt: mergedExtras.plannerPaletteUpdatedAt ?? '',
                gradeSimUpdatedAt: mergedExtras.gradeSimUpdatedAt ?? '',
                lastSyncedAt: new Date().toISOString(),
                dirty: false,
              },
              snapshotExtrasMeta,
              liveMetaAfterPush,
            );
          saveExtrasSyncMeta(safeMetaAfterPush);
          if (hadMidFlightEdit) {
            syncFollowUpQueued = true;
          }
          syncedExtras = true;
        }
      }
    }

    // 6. Sync grade_records, semester_summaries & drl_activities (user-scoped UUIDs + FP-A/B/C business-key guards)
    try {
      const { data: remoteGrades, error: gPullErr } = await supabase
        .from('grade_records')
        .select('*')
        .eq('user_id', user.id);
      if (gPullErr && !extraTableWarning) {
        extraTableWarning = `GPA chưa sync (${gPullErr.message})`;
      }

      const parsedRemoteGrades: GradeRecord[] = ((remoteGrades ?? []) as Record<string, unknown>[]).map(
        (r) => ({
          id: r.id as string,
          semesterName: r.semester_name as string,
          semesterOrder: Number(r.semester_order),
          courseCode: r.course_code as string,
          groupCode: (r.group_code as string) ?? '',
          courseName: r.course_name as string,
          credits: Number(r.credits),
          processScore: r.process_score !== null ? Number(r.process_score) : null,
          examScore: r.exam_score !== null ? Number(r.exam_score) : null,
          score10: r.score_10 !== null ? Number(r.score_10) : null,
          score4: r.score_4 !== null ? Number(r.score_4) : null,
          letterGrade: (r.letter_grade as GradeRecord['letterGrade']) ?? '',
          isExempt: Boolean(r.is_exempt),
          isExcludedFromGpa: Boolean(r.is_excluded_from_gpa),
          inProgress: Boolean(r.in_progress),
          updatedAt: r.updated_at as string,
          deletedAt: (r.deleted_at as string | null) ?? null,
          dirty: false,
        }),
      );

      const remoteGradeIds = new Set<string>(parsedRemoteGrades.map((r) => r.id));
      const remoteGradeById = new Map<string, GradeRecord>(parsedRemoteGrades.map((r) => [r.id, r]));
      const remoteGradeByBizKey = new Map<string, GradeRecord>();
      const remoteGradeIdByNaturalKey = new Map<string, string>();
      for (const rg of parsedRemoteGrades) {
        const bk = buildGradeBusinessKey(rg);
        const cur = remoteGradeByBizKey.get(bk);
        if (
          !cur ||
          (cur.deletedAt && !rg.deletedAt) ||
          (!cur.deletedAt && !rg.deletedAt && !isGradeFinalized(cur) && isGradeFinalized(rg))
        ) {
          remoteGradeByBizKey.set(bk, rg);
        }
        const natKey = `grade|${rg.semesterOrder}|${rg.courseCode}|${rg.groupCode}`;
        if (!remoteGradeIdByNaturalKey.has(natKey) || !rg.deletedAt) {
          remoteGradeIdByNaturalKey.set(natKey, rg.id);
        }
      }

      const allLocalGrades = await db.gradeRecords.toArray();
      // Index non-dirty active local grades by business key (FP-A defense if a stale dirty twin exists locally)
      const localCleanByBizKey = new Map<string, GradeRecord>();
      for (const lg of allLocalGrades) {
        if (lg.dirty || lg.deletedAt) continue;
        const bk = buildGradeBusinessKey(lg);
        const cur = localCleanByBizKey.get(bk);
        if (!cur || (!isGradeFinalized(cur) && isGradeFinalized(lg))) {
          localCleanByBizKey.set(bk, lg);
        }
      }

      const rawDirtyGrades = allLocalGrades.filter((g) => Boolean(g.dirty));
      const { safeToPush: dirtyGrades, quarantinedDeletes } = partitionSafeGradeDeletes(
        rawDirtyGrades,
        allLocalGrades,
      );
      if (quarantinedDeletes.length > 0 && !extraTableWarning) {
        extraTableWarning = `Đã chặn đẩy ${quarantinedDeletes.length} cờ xóa bảng điểm bất thường lên Cloud để bảo toàn lịch sử`;
      }
      if (!gPullErr && dirtyGrades.length > 0) {
        const { itemsToPush: reconciledGrades, rekeyedOldIds: rekeyedGradeOldIds } =
          reconcileUserScopedRecords(
            dirtyGrades,
            remoteGradeIds,
            user.id,
            (g) => `grade|${g.semesterOrder}|${g.courseCode}|${g.groupCode}`,
            {
              remoteIdByNaturalKey: remoteGradeIdByNaturalKey,
              preferCandidate: (existing, candidate) => {
                const exDel = Boolean(existing.deletedAt);
                const caDel = Boolean(candidate.deletedAt);
                if (exDel && !caDel) return true;
                if (!exDel && caDel) return false;
                // FP-A guard: finalized grade ALWAYS beats blank/in-progress row regardless of timestamp!
                const exFin = isGradeFinalized(existing);
                const caFin = isGradeFinalized(candidate);
                if (!exFin && caFin) return true;
                if (exFin && !caFin) return false;
                return candidate.updatedAt >= existing.updatedAt;
              },
            },
          );

        // FP-A CRITICAL PUSH GUARD: Never push a blank/in-progress row over an already-finalized
        // Cloud or clean local record for the same business key!
        const safeGradesToPush: GradeRecord[] = [];
        const healedLocalGrades: GradeRecord[] = [];
        const blockedLocalIdsToDelete: string[] = [...rekeyedGradeOldIds];

        for (const candidate of reconciledGrades) {
          const bk = buildGradeBusinessKey(candidate);
          const remotePeer = remoteGradeById.get(candidate.id) ?? remoteGradeByBizKey.get(bk);
          const cleanLocalPeer = localCleanByBizKey.get(bk);
          const finalizedPeer =
            remotePeer && !remotePeer.deletedAt && isGradeFinalized(remotePeer)
              ? remotePeer
              : cleanLocalPeer && !cleanLocalPeer.deletedAt && isGradeFinalized(cleanLocalPeer)
                ? cleanLocalPeer
                : null;

          if (finalizedPeer && !candidate.deletedAt && !isGradeFinalized(candidate)) {
            // Preserve finalized scores; only push if candidate genuinely enriches missing QT/Exam
            const enrichedProcess = finalizedPeer.processScore ?? candidate.processScore;
            const enrichedExam = finalizedPeer.examScore ?? candidate.examScore;
            const enrichesAux =
              enrichedProcess !== finalizedPeer.processScore ||
              enrichedExam !== finalizedPeer.examScore;
            if (enrichesAux) {
              safeGradesToPush.push({
                ...finalizedPeer,
                processScore: enrichedProcess,
                examScore: enrichedExam,
                updatedAt: candidate.updatedAt,
              });
            } else {
              healedLocalGrades.push({ ...finalizedPeer, dirty: false });
              if (candidate.id !== finalizedPeer.id) {
                blockedLocalIdsToDelete.push(candidate.id);
              }
            }
            continue;
          }

          // Preserve existing remote ID if business key already lives on Cloud under another UUID
          const targetId = remotePeer ? remotePeer.id : candidate.id;
          if (targetId !== candidate.id) {
            blockedLocalIdsToDelete.push(candidate.id);
          }
          safeGradesToPush.push({ ...candidate, id: targetId });
        }

        const safePushIdSet = new Set(safeGradesToPush.map((g) => g.id));
        const healedIdSet = new Set(healedLocalGrades.map((g) => g.id));
        const finalIdsToDelete = Array.from(new Set(blockedLocalIdsToDelete)).filter(
          (id) => !safePushIdSet.has(id) && !healedIdSet.has(id),
        );

        if (safeGradesToPush.length > 0) {
          const { error: gPushErr } = await supabase.from('grade_records').upsert(
            safeGradesToPush.map((g) => ({
              id: g.id,
              user_id: user.id,
              semester_name: g.semesterName,
              semester_order: g.semesterOrder,
              course_code: g.courseCode,
              group_code: g.groupCode,
              course_name: g.courseName,
              credits: g.credits,
              process_score: g.processScore,
              exam_score: g.examScore,
              score_10: g.score10,
              score_4: g.score4,
              letter_grade: g.letterGrade,
              is_exempt: g.isExempt,
              is_excluded_from_gpa: g.isExcludedFromGpa,
              in_progress: g.inProgress,
              updated_at: g.updatedAt,
              deleted_at: g.deletedAt ?? null,
            })),
            { onConflict: 'id' },
          );
          if (!gPushErr) {
            pushedGrades = safeGradesToPush.length;
            if (finalIdsToDelete.length > 0) {
              await db.gradeRecords.bulkDelete(finalIdsToDelete);
            }
            const cleanToWrite = [
              ...safeGradesToPush.map((g) => ({ ...g, dirty: false })),
              ...healedLocalGrades,
            ];
            if (cleanToWrite.length > 0) {
              await db.gradeRecords.bulkPut(cleanToWrite);
            }
          } else if (!extraTableWarning) {
            extraTableWarning = `GPA chưa sync (${gPushErr.message})`;
          }
        } else if (healedLocalGrades.length > 0 || finalIdsToDelete.length > 0) {
          // Blocked all stale blank pushes cleanly without touching Cloud -> heal local IndexedDB!
          if (finalIdsToDelete.length > 0) {
            await db.gradeRecords.bulkDelete(finalIdsToDelete);
          }
          if (healedLocalGrades.length > 0) {
            await db.gradeRecords.bulkPut(healedLocalGrades);
          }
        }
      }

      if (!gPullErr && parsedRemoteGrades.length > 0) {
        const localAfterPush = await db.gradeRecords.toArray();
        const localById = new Map<string, GradeRecord>(localAfterPush.map((g) => [g.id, g]));
        const localByBizKey = new Map<string, GradeRecord>();
        for (const lg of localAfterPush) {
          const bk = buildGradeBusinessKey(lg);
          const cur = localByBizKey.get(bk);
          if (
            !cur ||
            (cur.deletedAt && !lg.deletedAt) ||
            (!isGradeFinalized(cur) && isGradeFinalized(lg)) ||
            (cur.dirty && !lg.dirty)
          ) {
            localByBizKey.set(bk, lg);
          }
        }

        const merged: GradeRecord[] = [];
        const obsoleteLocalIds: string[] = [];
        for (const remote of parsedRemoteGrades) {
          const bk = buildGradeBusinessKey(remote);
          const local = localById.get(remote.id) ?? localByBizKey.get(bk);
          // G02 & FP-A bidirectional guard: never let a blank remote row overwrite a finalized local grade!
          const remoteIsBlankOverLocalFinal =
            Boolean(local) &&
            !local!.deletedAt &&
            isGradeFinalized(local!) &&
            !isGradeFinalized(remote) &&
            !remote.deletedAt;

          const remoteFinalBeatsLocalBlank =
            Boolean(local) &&
            !local!.deletedAt &&
            !isGradeFinalized(local!) &&
            isGradeFinalized(remote) &&
            !remote.deletedAt;

          if (
            !remoteIsBlankOverLocalFinal &&
            (!local ||
              remoteFinalBeatsLocalBlank ||
              (!local.dirty && isRemoteNewerOrEqual(remote.updatedAt, local.updatedAt)))
          ) {
            merged.push(remote);
            if (local && local.id !== remote.id) {
              obsoleteLocalIds.push(local.id);
            }
          }
        }
        const mergedIdSet = new Set(merged.map((g) => g.id));
        const safeObsoleteIds = Array.from(new Set(obsoleteLocalIds)).filter(
          (id) => !mergedIdSet.has(id),
        );
        if (safeObsoleteIds.length > 0) {
          await db.gradeRecords.bulkDelete(safeObsoleteIds);
        }
        if (merged.length > 0) {
          await db.gradeRecords.bulkPut(merged);
          pulledGrades = merged.length;
        }
        // G07: Keep local simulator predictions reconciled after Cloud grade sync
        const latestLocalGrades = await db.gradeRecords.toArray();
        cleanupSimulatorStorageForGrades(latestLocalGrades);
      }

      const { data: remoteSummaries, error: sPullErr } = await supabase
        .from('semester_summaries')
        .select('*')
        .eq('user_id', user.id);

      const parsedRemoteSummaries: SemesterSummary[] = (
        (remoteSummaries ?? []) as Record<string, unknown>[]
      ).map((r) => ({
        id: r.id as string,
        semesterName: r.semester_name as string,
        semesterOrder: Number(r.semester_order),
        termGpa4: r.term_gpa_4 !== null ? Number(r.term_gpa_4) : null,
        termCredits: r.term_credits !== null ? Number(r.term_credits) : null,
        cumGpa4: r.cum_gpa_4 !== null ? Number(r.cum_gpa_4) : null,
        cumCredits: r.cum_credits !== null ? Number(r.cum_credits) : null,
        drlScore: r.drl_score !== null ? Number(r.drl_score) : null,
        drlRank: (r.drl_rank as string) ?? '',
        cumDrlScore: r.cum_drl_score !== null ? Number(r.cum_drl_score) : null,
        academicRank: (r.academic_rank as string) ?? '',
        updatedAt: r.updated_at as string,
        dirty: false,
      }));

      const remoteSummaryIds = new Set<string>(parsedRemoteSummaries.map((s) => s.id));
      const remoteSummaryById = new Map<string, SemesterSummary>(
        parsedRemoteSummaries.map((s) => [s.id, s]),
      );
      const remoteSummaryByOrder = new Map<number, SemesterSummary>();
      const remoteSummaryIdByOrderKey = new Map<string, string>();
      for (const rs of parsedRemoteSummaries) {
        const cur = remoteSummaryByOrder.get(rs.semesterOrder);
        if (!cur || rs.updatedAt >= cur.updatedAt) {
          remoteSummaryByOrder.set(rs.semesterOrder, rs);
          if (rs.semesterOrder > 0) {
            remoteSummaryIdByOrderKey.set(`sem|${rs.semesterOrder}`, rs.id);
          }
        }
      }

      const dirtySummaries = await db.semesterSummaries.filter((s) => Boolean(s.dirty)).toArray();
      if (!sPullErr && dirtySummaries.length > 0) {
        const { itemsToPush: reconciledSums, rekeyedOldIds: rekeyedSumOldIds } =
          reconcileUserScopedRecords(
            dirtySummaries,
            remoteSummaryIds,
            user.id,
            (s) => (s.semesterOrder > 0 ? `sem|${s.semesterOrder}` : `sem|${s.semesterOrder}|${s.semesterName}`),
            {
              remoteIdByNaturalKey: remoteSummaryIdByOrderKey,
            },
          );

        // FP-B & FP-C Cloud push guard: merge non-regressively against remote peer so blank/older summaries never downgrade Cloud
        const safeSumsToPush: SemesterSummary[] = [];
        const healedLocalSums: SemesterSummary[] = [];
        const sumIdsToDelete: string[] = [...rekeyedSumOldIds];

        for (const candidate of reconciledSums) {
          const remotePeer =
            remoteSummaryById.get(candidate.id) ??
            remoteSummaryByOrder.get(candidate.semesterOrder);
          if (!remotePeer) {
            safeSumsToPush.push(candidate);
            continue;
          }
          const { merged, changedFromBase } = mergeSummaryNonRegressively(
            remotePeer,
            candidate,
            candidate.updatedAt >= remotePeer.updatedAt,
          );
          if (candidate.id !== remotePeer.id) {
            sumIdsToDelete.push(candidate.id);
          }
          if (changedFromBase) {
            safeSumsToPush.push({ ...merged, id: remotePeer.id });
          } else {
            healedLocalSums.push({ ...remotePeer, dirty: false });
          }
        }

        const safeSumIds = new Set(safeSumsToPush.map((s) => s.id));
        const healedSumIds = new Set(healedLocalSums.map((s) => s.id));
        const finalSumDeleteIds = Array.from(new Set(sumIdsToDelete)).filter(
          (id) => !safeSumIds.has(id) && !healedSumIds.has(id),
        );

        if (safeSumsToPush.length > 0) {
          const { error: sPushErr } = await supabase.from('semester_summaries').upsert(
            safeSumsToPush.map((s) => ({
              id: s.id,
              user_id: user.id,
              semester_name: s.semesterName,
              semester_order: s.semesterOrder,
              term_gpa_4: s.termGpa4,
              term_credits: s.termCredits,
              cum_gpa_4: s.cumGpa4,
              cum_credits: s.cumCredits,
              drl_score: s.drlScore,
              drl_rank: s.drlRank,
              cum_drl_score: s.cumDrlScore,
              academic_rank: s.academicRank,
              updated_at: s.updatedAt,
            })),
            { onConflict: 'id' },
          );
          if (!sPushErr) {
            if (finalSumDeleteIds.length > 0) {
              await db.semesterSummaries.bulkDelete(finalSumDeleteIds);
            }
            await db.semesterSummaries.bulkPut([
              ...safeSumsToPush.map((s) => ({ ...s, dirty: false })),
              ...healedLocalSums,
            ]);
          }
        } else if (healedLocalSums.length > 0 || finalSumDeleteIds.length > 0) {
          if (finalSumDeleteIds.length > 0) {
            await db.semesterSummaries.bulkDelete(finalSumDeleteIds);
          }
          if (healedLocalSums.length > 0) {
            await db.semesterSummaries.bulkPut(healedLocalSums);
          }
        }
      }

      if (!sPullErr && parsedRemoteSummaries.length > 0) {
        const localSumsAfterPush = await db.semesterSummaries.toArray();
        const localSumById = new Map<string, SemesterSummary>(
          localSumsAfterPush.map((s) => [s.id, s]),
        );
        const localSumByOrder = new Map<number, SemesterSummary>();
        for (const ls of localSumsAfterPush) {
          const cur = localSumByOrder.get(ls.semesterOrder);
          if (!cur || (cur.dirty && !ls.dirty)) {
            localSumByOrder.set(ls.semesterOrder, ls);
          }
        }

        const merged: SemesterSummary[] = [];
        const obsoleteSumIds: string[] = [];
        for (const remote of parsedRemoteSummaries) {
          const local =
            localSumById.get(remote.id) ?? localSumByOrder.get(remote.semesterOrder);
          if (!local) {
            merged.push(remote);
          } else if (!local.dirty) {
            const { merged: safeSum } = mergeSummaryNonRegressively(
              local,
              remote,
              isRemoteNewerOrEqual(remote.updatedAt, local.updatedAt),
            );
            merged.push({ ...safeSum, id: remote.id, dirty: false });
            if (local.id !== remote.id) {
              obsoleteSumIds.push(local.id);
            }
          }
        }
        const mergedSumIdSet = new Set(merged.map((s) => s.id));
        const safeObsoleteSumIds = Array.from(new Set(obsoleteSumIds)).filter(
          (id) => !mergedSumIdSet.has(id),
        );
        if (safeObsoleteSumIds.length > 0) {
          await db.semesterSummaries.bulkDelete(safeObsoleteSumIds);
        }
        if (merged.length > 0) await db.semesterSummaries.bulkPut(merged);
      }

      const { data: remoteDrl, error: dPullErr } = await supabase
        .from('drl_activities')
        .select('*')
        .eq('user_id', user.id);
      if (dPullErr && !extraTableWarning) {
        extraTableWarning = `ĐRL chưa sync (${dPullErr.message})`;
      }
      const parsedRemoteDrl: DrlActivity[] = ((remoteDrl ?? []) as Record<string, unknown>[]).map(
        (r) => ({
          id: r.id as string,
          semesterKey: r.semester_key as string,
          article: Number(r.article),
          eventName: r.event_name as string,
          evidenceDetail: (r.evidence_detail as string) ?? '',
          score: Number(r.score),
          maxScore: Number(r.max_score),
          status: r.status as DrlActivity['status'],
          eventType: (r.event_type as DrlActivity['eventType']) ?? 'Khác',
          format: (r.format as DrlActivity['format']) ?? 'online',
          campus: (r.campus as string) ?? 'Online',
          registerDeadline: (r.register_deadline as string | null) ?? null,
          sourceUrl: (r.source_url as string | null) ?? undefined,
          updatedAt: r.updated_at as string,
          deletedAt: (r.deleted_at as string | null) ?? null,
          dirty: false,
        }),
      );
      const remoteDrlIds = new Set<string>(parsedRemoteDrl.map((d) => d.id));
      const remoteDrlById = new Map<string, DrlActivity>(parsedRemoteDrl.map((d) => [d.id, d]));
      const remoteDrlByBizKey = new Map<string, DrlActivity>();
      const remoteDrlIdByNaturalKey = new Map<string, string>();
      for (const rd of parsedRemoteDrl) {
        const bk = buildDrlSyncBusinessKey(rd);
        const cur = remoteDrlByBizKey.get(bk);
        if (!cur || (cur.deletedAt && !rd.deletedAt) || rd.updatedAt >= cur.updatedAt) {
          remoteDrlByBizKey.set(bk, rd);
        }
        const natKey = `drl|${rd.semesterKey}|${rd.status}|${rd.article}|${rd.eventName}|${rd.evidenceDetail}`;
        if (!remoteDrlIdByNaturalKey.has(natKey) || !rd.deletedAt) {
          remoteDrlIdByNaturalKey.set(natKey, rd.id);
        }
        if (!remoteDrlIdByNaturalKey.has(bk) || !rd.deletedAt) {
          remoteDrlIdByNaturalKey.set(bk, rd.id);
        }
      }

      const dirtyDrl = await db.drlActivities.filter((d) => Boolean(d.dirty)).toArray();
      if (!dPullErr && dirtyDrl.length > 0) {
        const {
          itemsToPush: reconciledDrl,
          rekeyedOldIds: rekeyedDrlOldIds,
          rekeyMap: drlRekeyMap,
        } = reconcileUserScopedRecords(
          dirtyDrl,
          remoteDrlIds,
          user.id,
          (d) => `drl|${d.semesterKey}|${d.status}|${d.article}|${d.eventName}|${d.evidenceDetail}`,
          { remoteIdByNaturalKey: remoteDrlIdByNaturalKey },
        );

        // Preserve existing remote ID by canonical business key & never revive a newer deleted remote row with an older local row
        const drlToPush: DrlActivity[] = [];
        const healedLocalDrl: DrlActivity[] = [];
        const extraRekeyDeletes: string[] = [...rekeyedDrlOldIds];
        const fullDrlRekeyMap: Record<string, string> = { ...drlRekeyMap };
        for (const candidate of reconciledDrl) {
          const bk = buildDrlSyncBusinessKey(candidate);
          const remotePeer = remoteDrlById.get(candidate.id) ?? remoteDrlByBizKey.get(bk);
          if (
            remotePeer &&
            remotePeer.deletedAt &&
            !candidate.deletedAt &&
            remotePeer.updatedAt > candidate.updatedAt
          ) {
            healedLocalDrl.push({ ...remotePeer, dirty: false });
            if (candidate.id !== remotePeer.id) {
              extraRekeyDeletes.push(candidate.id);
              fullDrlRekeyMap[candidate.id] = remotePeer.id;
            }
            continue;
          }
          const targetId = remotePeer ? remotePeer.id : candidate.id;
          if (targetId !== candidate.id) {
            extraRekeyDeletes.push(candidate.id);
            fullDrlRekeyMap[candidate.id] = targetId;
          }
          drlToPush.push({ ...candidate, id: targetId });
        }

        const safePushDrlIds = new Set(drlToPush.map((d) => d.id));
        const healedDrlIds = new Set(healedLocalDrl.map((d) => d.id));
        const finalDrlDeletes = Array.from(new Set(extraRekeyDeletes)).filter(
          (id) => !safePushDrlIds.has(id) && !healedDrlIds.has(id),
        );

        if (drlToPush.length > 0) {
          const { error: dPushErr } = await supabase.from('drl_activities').upsert(
            drlToPush.map((d) => ({
              id: d.id,
              user_id: user.id,
              semester_key: d.semesterKey,
              article: d.article,
              event_name: d.eventName,
              evidence_detail: d.evidenceDetail,
              score: d.score,
              max_score: d.maxScore,
              status: d.status,
              event_type: d.eventType,
              format: d.format,
              campus: d.campus,
              register_deadline: d.registerDeadline ?? null,
              source_url: d.sourceUrl ?? null,
              updated_at: d.updatedAt,
              deleted_at: d.deletedAt ?? null,
            })),
            { onConflict: 'id' },
          );
          if (!dPushErr) {
            pushedDrl = drlToPush.length;
            if (finalDrlDeletes.length > 0) {
              await db.drlActivities.bulkDelete(finalDrlDeletes);
            }
            await db.drlActivities.bulkPut([
              ...drlToPush.map((d) => ({ ...d, dirty: false })),
              ...healedLocalDrl,
            ]);
            migrateDrlImportBatchIds(fullDrlRekeyMap);
          } else if (!extraTableWarning) {
            extraTableWarning = `ĐRL chưa sync (${dPushErr.message})`;
          }
        } else if (healedLocalDrl.length > 0 || finalDrlDeletes.length > 0) {
          if (finalDrlDeletes.length > 0) await db.drlActivities.bulkDelete(finalDrlDeletes);
          if (healedLocalDrl.length > 0) await db.drlActivities.bulkPut(healedLocalDrl);
          migrateDrlImportBatchIds(fullDrlRekeyMap);
        }
      }
      if (!dPullErr && parsedRemoteDrl.length > 0) {
        const localDrlAfterPush = await db.drlActivities.toArray();
        const localDrlById = new Map<string, DrlActivity>(
          localDrlAfterPush.map((d) => [d.id, d]),
        );
        const localDrlByBizKey = new Map<string, DrlActivity>();
        for (const ld of localDrlAfterPush) {
          const bk = buildDrlSyncBusinessKey(ld);
          const cur = localDrlByBizKey.get(bk);
          if (!cur || (cur.deletedAt && !ld.deletedAt) || (cur.dirty && !ld.dirty)) {
            localDrlByBizKey.set(bk, ld);
          }
        }

        const merged: DrlActivity[] = [];
        const obsoleteDrlIds: string[] = [];
        for (const remote of parsedRemoteDrl) {
          const local =
            localDrlById.get(remote.id) ?? localDrlByBizKey.get(buildDrlSyncBusinessKey(remote));
          // Never let an older non-deleted remote record revive a locally soft-deleted item!
          const remoteRevivesLocalDelete =
            Boolean(local?.deletedAt) &&
            !remote.deletedAt &&
            !isRemoteNewerOrEqual(remote.updatedAt, local!.updatedAt);
          if (
            !remoteRevivesLocalDelete &&
            (!local || (!local.dirty && isRemoteNewerOrEqual(remote.updatedAt, local.updatedAt)))
          ) {
            merged.push({
              ...remote,
              rawEventName: local?.rawEventName ?? remote.rawEventName,
              origin: local?.origin ?? remote.origin,
              manualTitleEdited: local?.manualTitleEdited ?? remote.manualTitleEdited,
              occurrenceIndex: local?.occurrenceIndex ?? remote.occurrenceIndex,
              lastImportBatchId: local?.lastImportBatchId ?? remote.lastImportBatchId,
            });
            if (local && local.id !== remote.id && !local.dirty) {
              obsoleteDrlIds.push(local.id);
            }
          }
        }
        const mergedDrlIdSet = new Set(merged.map((d) => d.id));
        const safeObsoleteDrlIds = Array.from(new Set(obsoleteDrlIds)).filter(
          (id) => !mergedDrlIdSet.has(id),
        );
        if (safeObsoleteDrlIds.length > 0) {
          await db.drlActivities.bulkDelete(safeObsoleteDrlIds);
        }
        if (merged.length > 0) {
          await db.drlActivities.bulkPut(merged);
          pulledDrl = merged.length;
        }
      }
    } catch (extraErr) {
      if (!extraTableWarning) {
        extraTableWarning =
          extraErr instanceof Error ? extraErr.message : 'Chưa chạy SQL tạo bảng GPA/ĐRL trên Supabase';
      }
    }

    // 7. Pull recent Apps Script sync logs (excluding feedback & internal owner usage/digest entries)
    const { data: remoteLogs } = await supabase
      .from('sync_logs')
      .select('*')
      .eq('user_id', user.id)
      .not(
        'source',
        'in',
        '(feedback,usage_ping,usage_signup_notified,usage_signup_batch_push,usage_signup_pending,usage_weekly_digest)',
      )
      .order('created_at', { ascending: false })
      .limit(20);

    if (remoteLogs) {
      const mappedLogs: SyncLogItem[] = (remoteLogs as RemoteSyncLogRow[]).map((l) => ({
        id: l.id,
        source: l.source,
        status: l.status,
        summary: l.summary,
        details: l.details ?? undefined,
        createdAt: l.created_at,
      }));
      await db.syncLogs.clear();
      await db.syncLogs.bulkPut(mappedLogs);
    }

    await updateSettings({ lastSyncedAt: new Date().toISOString() });

    const statsParts: string[] = [];
    if (pushedTasks + pulledTasks > 0) {
      statsParts.push(`Task ↑${pushedTasks}/↓${pulledTasks}`);
    }
    if (pushedSessions + pulledSessions > 0) {
      statsParts.push(`TKB ↑${pushedSessions}/↓${pulledSessions}`);
    }
    if (pushedGrades + pulledGrades > 0) {
      statsParts.push(`GPA ↑${pushedGrades}/↓${pulledGrades}`);
    }
    if (pushedDrl + pulledDrl > 0) {
      statsParts.push(`ĐRL ↑${pushedDrl}/↓${pulledDrl}`);
    }
    if (syncedExtras) {
      statsParts.push('Lịch thi/Ghi chú ✓');
    }
    const baseMsg =
      statsParts.length > 0
        ? `Đồng bộ xong (${statsParts.join(' • ')}).`
        : 'Đã đồng bộ Cloud mới nhất.';

    return {
      ok: true,
      message: extraTableWarning
        ? `${baseMsg} Lưu ý: ${extraTableWarning}`
        : baseMsg,
      pushedTasks,
      pulledTasks,
      pushedSessions,
      pulledSessions,
    };
  } catch (err) {
    const msg = extractErrorMessage(err, 'Không thể đồng bộ Cloud, vui lòng thử lại.');
    return {
      ok: false,
      message: msg,
      pushedTasks,
      pulledTasks,
      pushedSessions,
      pulledSessions,
    };
  }
}

/**
 * Saves the Moodle LMS .ics export URL locally and syncs it to Supabase user_settings
 * so both Vercel API and Google Apps Script immediately pick up new semesters.
 */
export async function saveLmsIcsUrl(rawUrl: string): Promise<{
  ok: boolean;
  message: string;
}> {
  const trimmed = rawUrl.trim();
  if (trimmed) {
    const valid = validateLmsCalendarUrl(trimmed);
    if (!valid.ok) {
      return {
        ok: false,
        message: valid.reason ?? 'Link lịch LMS (.ics) không hợp lệ.',
      };
    }
  }

  const nowIso = new Date().toISOString();
  const nextLmsUpdatedAt = trimmed ? nowIso : '';
  saveLmsUrlUpdatedAt(nextLmsUpdatedAt);
  // C03: Mark newly saved link as unverified until an actual LMS scan succeeds!
  saveLmsVerifyState(
    trimmed ? { url: trimmed, status: 'unverified', checkedAt: nowIso } : null,
  );
  touchExtrasSyncMeta('lms', nextLmsUpdatedAt);
  await updateSettings({ lmsIcsUrl: trimmed, settingsDirty: true });

  if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return {
      ok: true,
      message: 'Đã lưu tạm trên máy, sẽ tự đẩy lên Cloud khi có mạng & đăng nhập.',
    };
  }

  const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(label)), ms);
      promise.then(
        (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        },
      );
    });

  try {
    const user = await withTimeout(
      getCurrentUser(),
      12_000,
      'Kết nối Supabase quá lâu (mạng chậm hoặc bị chặn). Link đã lưu trên máy, thử bấm lại khi mạng ổn định hơn.',
    );
    if (!user) {
      return {
        ok: true,
        message: 'Đã lưu trên máy. Hãy đăng nhập Cloud Sync để đồng bộ sang Apps Script.',
      };
    }

    const current = await ensureDefaultSettings();
    const { error } = await withTimeout(
      Promise.resolve(
        supabase.from('user_settings').upsert(
          {
            user_id: user.id,
            lms_ics_url: trimmed,
            campus_preset: current.campusPreset,
            semester_key: current.semesterKey,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        ),
      ),
      12_000,
      'Lưu lên Cloud quá 12 giây (mạng yếu). Link đã được lưu tạm trên máy, thử lại bằng 4G hoặc Wi-Fi khác nhé.',
    );

    if (error) {
      return {
        ok: false,
        message: `Lưu lên Supabase thất bại (${error.message}). Hãy chắc chắn đã chạy bảng user_settings trong schema.sql.`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      message: extractErrorMessage(
        err,
        'Không thể kết nối Cloud (timeout). Link đã lưu trên máy, vui lòng thử lại.',
      ),
    };
  }

  await updateSettings({ settingsDirty: false });
  // Push updated `lmsUrlUpdatedAt` timestamp inside `course_links` envelope so Apps Script resets the refresh timer immediately
  void syncWithCloud();
  return {
    ok: true,
    message: trimmed
      ? 'Đã lưu link LMS lên Cloud (chưa xác minh nội dung lịch, hãy bấm "Quét LMS OU" để kiểm tra kết nối thực tế).'
      : 'Đã xóa link LMS trong Cài đặt Cloud (sẽ quay lại dùng biến dự phòng nếu có).',
  };
}

/**
 * Triggers immediate server-side LMS .ics sync via Vercel API (/api/lms-sync)
 * and pulls the freshly synced deadlines into IndexedDB.
 */
export async function triggerImmediateLmsSync(): Promise<{
  ok: boolean;
  message: string;
}> {
  const token = await getAccessToken();
  if (!token) {
    return {
      ok: false,
      message: 'Cần đăng nhập Cloud Sync trước khi quét LMS từ server.',
    };
  }

  const currentSettings = await ensureDefaultSettings();
  const currentUrl = (currentSettings.lmsIcsUrl ?? '').trim();

  try {
    const res = await fetch('/api/lms-sync', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    const rawText = await res.text();
    let data: { ok?: boolean; message?: string; error?: string } = {};
    try {
      data = rawText ? (JSON.parse(rawText) as typeof data) : {};
    } catch {
      const errMsg = `Server trả lỗi (HTTP ${res.status}): ${rawText.slice(0, 140)}`;
      if (currentUrl) {
        saveLmsVerifyState({
          url: currentUrl,
          status: 'error',
          checkedAt: new Date().toISOString(),
          message: errMsg,
        });
      }
      return { ok: false, message: errMsg };
    }
    if (!res.ok) {
      const errMsg = data.error || data.message || `HTTP ${res.status}`;
      if (currentUrl) {
        saveLmsVerifyState({
          url: currentUrl,
          status: 'error',
          checkedAt: new Date().toISOString(),
          message: errMsg,
        });
      }
      return { ok: false, message: errMsg };
    }
    if (currentUrl) {
      saveLmsVerifyState({
        url: currentUrl,
        status: 'verified',
        checkedAt: new Date().toISOString(),
        message: data.message,
      });
    }
    await syncWithCloud();
    return { ok: true, message: data.message || 'Đã quét & xác minh lịch LMS OU thành công!' };
  } catch (err) {
    const errMsg = extractErrorMessage(
      err,
      'Không thể gọi /api/lms-sync (kiểm tra triển khai Vercel).',
    );
    if (currentUrl) {
      saveLmsVerifyState({
        url: currentUrl,
        status: 'error',
        checkedAt: new Date().toISOString(),
        message: errMsg,
      });
    }
    return { ok: false, message: errMsg };
  }
}
