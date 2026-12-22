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
 * Replaces a semester's class sessions locally, marking old ones deleted for GCal cleanup
 * and new ones pending for Google Calendar sync via Apps Script.
 */
export async function importSemesterSessionsLocal(
  semesterKey: string,
  newSessions: ClassSession[],
): Promise<{ inserted: number; archivedOld: number }> {
  const now = new Date().toISOString();
  const newIdSet = new Set(newSessions.map((s) => s.id));

  let archivedOld = 0;

  await db.transaction('rw', db.classSessions, async () => {
    const existing = await db.classSessions
      .where('semesterKey')
      .equals(semesterKey)
      .toArray();

    for (const old of existing) {
      if (!newIdSet.has(old.id) && !old.deletedAt) {
        archivedOld += 1;
        await db.classSessions.update(old.id, {
          deletedAt: now,
          gcalSyncStatus: 'deleted',
          updatedAt: now,
          dirty: true,
        });
      }
    }

    // Preserve existing googleEventId when re-importing identical sessions
    const existingMap = new Map(existing.map((e) => [e.id, e]));
    const merged: ClassSession[] = newSessions.map((s) => {
      const prev = existingMap.get(s.id);
      const timeUnchanged =
        prev &&
        !prev.deletedAt &&
        prev.startAt === s.startAt &&
        prev.endAt === s.endAt &&
        prev.room === s.room;

      return {
        ...s,
        googleEventId: prev?.googleEventId ?? null,
        gcalSyncStatus: timeUnchanged ? prev.gcalSyncStatus : 'pending',
        updatedAt: now,
        dirty: true,
      };
    });

    await db.classSessions.bulkPut(merged);
  });

  return { inserted: newSessions.length, archivedOld };
}

export async function importTranscriptLocal(
  grades: GradeRecord[],
  semesters: SemesterSummary[],
): Promise<{ gradeCount: number; semesterCount: number }> {
  const now = new Date().toISOString();
  const newGradeIds = new Set(grades.map((g) => g.id));

  await db.transaction('rw', [db.gradeRecords, db.semesterSummaries], async () => {
    const existingGrades = await db.gradeRecords.toArray();
    for (const old of existingGrades) {
      if (!newGradeIds.has(old.id) && !old.deletedAt) {
        await db.gradeRecords.update(old.id, {
          deletedAt: now,
          updatedAt: now,
          dirty: true,
        });
      }
    }

    await db.gradeRecords.bulkPut(
      grades.map((g) => ({ ...g, updatedAt: now, deletedAt: null, dirty: true })),
    );
    await db.semesterSummaries.bulkPut(
      semesters.map((s) => ({ ...s, updatedAt: now, dirty: true })),
    );
  });

  return { gradeCount: grades.length, semesterCount: semesters.length };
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
): Promise<{ imported: number }> {
  const now = new Date().toISOString();
  const normalizedSem =
    /^\d{3}$/.test(semesterKey.trim()) ? `20${semesterKey.trim()}` : semesterKey.trim();
  const shortAlias = normalizedSem.length === 5 ? normalizedSem.slice(2) : normalizedSem;
  const newIds = new Set(activities.map((a) => a.id));

  await db.transaction('rw', db.drlActivities, async () => {
    // Only replace previously earned items for this semester (including legacy 3-digit alias like '253' vs '20253'; preserve upcoming events!)
    const all = await db.drlActivities.toArray();
    const existing = all.filter(
      (a) => a.semesterKey === normalizedSem || a.semesterKey === shortAlias,
    );

    for (const old of existing) {
      if (old.status === 'earned' && !newIds.has(old.id) && !old.deletedAt) {
        await db.drlActivities.update(old.id, {
          deletedAt: now,
          updatedAt: now,
          dirty: true,
        });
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
