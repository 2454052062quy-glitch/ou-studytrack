import { Dexie, type EntityTable } from 'dexie';
import type {
  AppSettings,
  ClassSession,
  SyncLogItem,
  TaskItem,
} from '../types/models';
import { DEFAULT_CUSTOM_HOURS } from '../lib/campusPresets';
import { DEFAULT_REMINDER_OFFSETS } from '../lib/reminderLogic';

export class OUStudyTrackDB extends Dexie {
  tasks!: EntityTable<TaskItem, 'id'>;
  classSessions!: EntityTable<ClassSession, 'id'>;
  settings!: EntityTable<AppSettings, 'id'>;
  syncLogs!: EntityTable<SyncLogItem, 'id'>;

  constructor() {
    super('OUStudyTrackDB');
    this.version(1).stores({
      tasks: 'id, externalId, source, status, dueAt, courseCode, dirty, deletedAt',
      classSessions:
        'id, semesterKey, courseCode, date, startAt, isOnline, gcalSyncStatus, dirty, deletedAt',
      settings: 'id',
      syncLogs: 'id, createdAt, source',
    });
  }
}

export const db = new OUStudyTrackDB();

export const DEFAULT_APP_SETTINGS: AppSettings = {
  id: 'default',
  campusPreset: 'nha_be',
  customHours: DEFAULT_CUSTOM_HOURS,
  defaultReminderOffsets: DEFAULT_REMINDER_OFFSETS,
  semesterKey: '20261',
  alertEmailLabel: 'Gmail cá nhân',
  lmsIcsUrl: '',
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
): Promise<void> {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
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
