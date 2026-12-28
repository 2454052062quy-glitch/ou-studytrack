import { Dexie, type EntityTable } from 'dexie';
import type {
  AppSettings,
  ClassSession,
  DrlActivity,
  GradeRecord,
  SemesterSummary,
  SyncLogItem,
  TaskItem,
} from '../types/models';
import { isTaskAutoPassed } from '../lib/taskHighlight';
import { DEFAULT_CUSTOM_HOURS } from '../lib/campusPresets';
import { DEFAULT_REMINDER_OFFSETS } from '../lib/reminderLogic';
import { planScheduleMerge } from '../lib/ouExcelParser';
import {
  planTranscriptMerge,
  type TranscriptMergeOptions,
} from '../lib/ouTranscriptParser';

export interface LocalMediaItem {
  key: string; // 'bg_image' | 'companion_avatar' | 'companion_avatar_raw' | 'voice_remind' | 'voice_done'
  blob: Blob;
  /** Pure in-memory byte copy so Android content:// File handles never break IndexedDB reads/deletes */
  data?: ArrayBuffer;
  mimeType: string;
  name: string;
  updatedAt: string;
}

export class OUStudyTrackDB extends Dexie {
  tasks!: EntityTable<TaskItem, 'id'>;
  classSessions!: EntityTable<ClassSession, 'id'>;
  settings!: EntityTable<AppSettings, 'id'>;
  syncLogs!: EntityTable<SyncLogItem, 'id'>;
  gradeRecords!: EntityTable<GradeRecord, 'id'>;
  semesterSummaries!: EntityTable<SemesterSummary, 'id'>;
  drlActivities!: EntityTable<DrlActivity, 'id'>;
  localMedia!: EntityTable<LocalMediaItem, 'key'>;

  constructor() {
    super('OUStudyTrackDB');
    this.version(1).stores({
      tasks: 'id, externalId, source, status, dueAt, courseCode, dirty, deletedAt',
      classSessions:
        'id, semesterKey, courseCode, date, startAt, isOnline, gcalSyncStatus, dirty, deletedAt',
      settings: 'id',
      syncLogs: 'id, createdAt, source',
    });
    this.version(2).stores({
      tasks: 'id, externalId, source, status, dueAt, courseCode, dirty, deletedAt',
      classSessions:
        'id, semesterKey, courseCode, date, startAt, isOnline, gcalSyncStatus, dirty, deletedAt',
      settings: 'id',
      syncLogs: 'id, createdAt, source',
      gradeRecords: 'id, semesterOrder, courseCode, inProgress, isExcludedFromGpa, dirty, deletedAt',
      semesterSummaries: 'id, semesterOrder, dirty',
      drlActivities: 'id, semesterKey, article, status, eventType, format, dirty, deletedAt',
    });
    this.version(3).stores({
      tasks: 'id, externalId, source, status, dueAt, courseCode, dirty, deletedAt',
      classSessions:
        'id, semesterKey, courseCode, date, startAt, isOnline, gcalSyncStatus, dirty, deletedAt',
      settings: 'id',
      syncLogs: 'id, createdAt, source',
      gradeRecords: 'id, semesterOrder, courseCode, inProgress, isExcludedFromGpa, dirty, deletedAt',
      semesterSummaries: 'id, semesterOrder, dirty',
      drlActivities: 'id, semesterKey, article, status, eventType, format, dirty, deletedAt',
      localMedia: 'key',
    });
  }
}

export const db = new OUStudyTrackDB();

export const DEFAULT_APP_SETTINGS: AppSettings = {
  id: 'default',
  campusPreset: 'nha_be',
  customHours: DEFAULT_CUSTOM_HOURS,
  customCampuses: [],
  defaultReminderOffsets: DEFAULT_REMINDER_OFFSETS,
  semesterKey: '20261',
  alertEmailLabel: 'Gmail cá nhân',
  lmsIcsUrl: '',
  courseLinks: {},
  theme: 'dark',
  eveningReportEnabled: true,
  eveningReportTime: '21:00',
  eveningReportEmail: false,
  settingsDirty: false,
  lastSyncedAt: null,
  pushEnabled: false,
};

export async function ensureDefaultSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('default');
  if (existing) return existing;
  await db.settings.put(DEFAULT_APP_SETTINGS);
  return DEFAULT_APP_SETTINGS;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await ensureDefaultSettings();
  const next: AppSettings = { ...current, ...patch, id: 'default' };
  await db.settings.put(next);
  return next;
}

export async function saveTaskLocal(
  input: Omit<TaskItem, 'id' | 'updatedAt' | 'dirty'> & { id?: string },
): Promise<TaskItem> {
  const item: TaskItem = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
    updatedAt: new Date().toISOString(),
    dirty: true,
  };
  await db.tasks.put(item);
  return item;
}

export async function updateTaskProgressLocal(
  id: string,
  progress: number,
  allowComplete = false,
): Promise<void> {
  const maxAllowed = allowComplete ? 100 : 95;
  const clamped = Math.max(0, Math.min(maxAllowed, Math.round(progress)));
  const status = clamped >= 100 ? 'done' : clamped > 0 ? 'in_progress' : 'todo';
  await db.tasks.update(id, {
    progress: clamped,
    status,
    updatedAt: new Date().toISOString(),
    dirty: true,
  });
}

export async function toggleTaskDoneLocal(task: TaskItem): Promise<void> {
  const nextDone = task.status !== 'done';
  await db.tasks.update(task.id, {
    status: nextDone ? 'done' : task.progress > 0 && task.progress < 100 ? 'in_progress' : 'todo',
    progress: nextDone ? 100 : task.progress === 100 ? 0 : task.progress,
    updatedAt: new Date().toISOString(),
    dirty: true,
  });
}

export async function softDeleteTaskLocal(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db.tasks.update(id, {
    deletedAt: now,
    updatedAt: now,
    dirty: true,
  });
}

export async function markOverdueTasksDoneLocal(now: Date = new Date()): Promise<number> {
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const overdue = await db.tasks
    .filter(
      (t) =>
        !t.deletedAt &&
        t.status !== 'done' &&
        !isTaskAutoPassed(t, now) &&
        new Date(t.dueAt).getTime() < nowMs,
    )
    .toArray();

  if (overdue.length === 0) return 0;

  await db.tasks.bulkPut(
    overdue.map((t) => ({
      ...t,
      status: 'done' as const,
      progress: 100,
      updatedAt: nowIso,
      dirty: true,
    })),
  );

  return overdue.length;
}

/**
 * Imports class sessions into IndexedDB with safe merge semantics by default (T01):
 * - mode = 'merge' (default): additive upsert; NEVER soft-deletes existing sessions absent from the file,
 *   and skips dirty writes for completely unchanged sessions.
 * - mode = 'replace_semester': explicitly replaces only the target semester(s) present in `newSessions`.
 */
export async function importSemesterSessionsLocal(
  semesterKey: string,
  newSessions: ClassSession[],
  options?: { mode?: 'merge' | 'replace_semester' },
): Promise<{
  inserted: number;
  updated: number;
  unchanged: number;
  archivedOld: number;
}> {
  if (newSessions.length === 0) {
    return { inserted: 0, updated: 0, unchanged: 0, archivedOld: 0 };
  }

  const mode = options?.mode ?? 'merge';
  const now = new Date().toISOString();
  const normalizedIncoming = newSessions.map((s) => ({
    ...s,
    semesterKey: s.semesterKey || semesterKey,
  }));

  let inserted = 0;
  let updated = 0;
  let unchanged = 0;
  let archivedOld = 0;

  await db.transaction('rw', db.classSessions, async () => {
    const existing = await db.classSessions.toArray();
    const plan = planScheduleMerge(existing, normalizedIncoming, mode, now);

    inserted = plan.addedSessions.length;
    updated = plan.updatedSessions.length;
    unchanged = plan.unchangedSessions.length;
    archivedOld = plan.removedSessions.length;

    if (mode === 'replace_semester' && plan.removedSessions.length > 0) {
      for (const old of plan.removedSessions) {
        await db.classSessions.update(old.id, {
          deletedAt: now,
          gcalSyncStatus: 'deleted',
          updatedAt: now,
          dirty: true,
        });
      }
    }

    if (plan.sessionsToWrite.length > 0) {
      await db.classSessions.bulkPut(plan.sessionsToWrite);
    }
  });

  return { inserted, updated, unchanged, archivedOld };
}

/**
 * Imports transcript grades & semester summaries inside a single atomic IndexedDB transaction (G01, G02, G03):
 * - mode = 'merge' (default): NEVER soft-deletes existing grades absent from the file, NEVER overwrites
 *   finalized grades with blank rows, and avoids redundant dirty flags on identical re-imports!
 */
export async function importTranscriptLocal(
  grades: GradeRecord[],
  semesters: SemesterSummary[],
  options?: TranscriptMergeOptions,
): Promise<{
  gradeCount: number;
  semesterCount: number;
  addedCount: number;
  updatedCount: number;
  keptCount: number;
  protectedFinalCount: number;
  removedCount: number;
}> {
  if (grades.length === 0) {
    return {
      gradeCount: 0,
      semesterCount: 0,
      addedCount: 0,
      updatedCount: 0,
      keptCount: 0,
      protectedFinalCount: 0,
      removedCount: 0,
    };
  }

  const now = new Date().toISOString();
  const mode = options?.mode ?? 'merge';

  let addedCount = 0;
  let updatedCount = 0;
  let keptCount = 0;
  let protectedFinalCount = 0;
  let removedCount = 0;
  let totalActiveGrades = 0;
  let totalSummaries = 0;

  await db.transaction('rw', [db.gradeRecords, db.semesterSummaries], async () => {
    const [existingGrades, existingSummaries] = await Promise.all([
      db.gradeRecords.toArray(),
      db.semesterSummaries.toArray(),
    ]);

    const plan = planTranscriptMerge(
      existingGrades,
      existingSummaries,
      { grades, semesters, skippedRows: [] },
      { ...options, mode, nowIso: now },
    );

    addedCount = plan.addedGrades.length;
    updatedCount = plan.updatedGrades.length;
    keptCount = plan.keptGrades.length;
    protectedFinalCount = plan.protectedFinalGrades.length;
    removedCount = plan.removedGrades.length;
    totalActiveGrades = plan.mergedActiveGrades.length;
    totalSummaries = plan.mergedSummaries.length;

    if (mode === 'replace' && plan.removedGrades.length > 0) {
      for (const old of plan.removedGrades) {
        await db.gradeRecords.update(old.id, {
          deletedAt: now,
          updatedAt: now,
          dirty: true,
        });
      }
    }

    if (plan.gradesToWrite.length > 0) {
      await db.gradeRecords.bulkPut(plan.gradesToWrite);
    }
    if (plan.summariesToWrite.length > 0) {
      await db.semesterSummaries.bulkPut(plan.summariesToWrite);
    }
  });

  return {
    gradeCount: totalActiveGrades,
    semesterCount: totalSummaries,
    addedCount,
    updatedCount,
    keptCount,
    protectedFinalCount,
    removedCount,
  };
}

export async function saveGradeRecordLocal(
  input: Omit<GradeRecord, 'id' | 'updatedAt' | 'dirty'> & { id?: string },
): Promise<GradeRecord> {
  const item: GradeRecord = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
    updatedAt: new Date().toISOString(),
    dirty: true,
  };
  await db.gradeRecords.put(item);
  return item;
}

export async function importDrlActivitiesLocal(
  semesterKey: string,
  activities: DrlActivity[],
  options?: { mode?: 'merge' | 'replace_semester' },
): Promise<{ imported: number }> {
  if (activities.length === 0) return { imported: 0 };
  const mode = options?.mode ?? 'merge';
  const now = new Date().toISOString();
  const normalizedSem =
    /^\d{3}$/.test(semesterKey.trim()) ? `20${semesterKey.trim()}` : semesterKey.trim();
  const shortAlias = normalizedSem.length === 5 ? normalizedSem.slice(2) : normalizedSem;
  const newIds = new Set(activities.map((a) => a.id));

  await db.transaction('rw', db.drlActivities, async () => {
    const all = await db.drlActivities.toArray();
    const existing = all.filter(
      (a) => a.semesterKey === normalizedSem || a.semesterKey === shortAlias,
    );

    // X11 / Section 2 #1: Default 'merge' preserves previously earned DRL records absent from partial imports.
    if (mode === 'replace_semester') {
      for (const old of existing) {
        if (old.status === 'earned' && !newIds.has(old.id) && !old.deletedAt) {
          await db.drlActivities.update(old.id, {
            deletedAt: now,
            updatedAt: now,
            dirty: true,
          });
        }
      }
    }

    await db.drlActivities.bulkPut(
      activities.map((a) => ({
        ...a,
        semesterKey: normalizedSem,
        updatedAt: now,
        deletedAt: null,
        dirty: true,
      })),
    );
  });

  return { imported: activities.length };
}

export async function saveDrlActivityLocal(
  input: Omit<DrlActivity, 'id' | 'updatedAt' | 'dirty'> & { id?: string },
): Promise<DrlActivity> {
  const item: DrlActivity = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
    updatedAt: new Date().toISOString(),
    dirty: true,
  };
  await db.drlActivities.put(item);
  return item;
}

export async function softDeleteDrlActivityLocal(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db.drlActivities.update(id, {
    deletedAt: now,
    updatedAt: now,
    dirty: true,
  });
}
