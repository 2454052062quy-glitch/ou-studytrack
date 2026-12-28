import { db } from '../db/localDb';
import type { TaskItem } from '../types/models';
import { loadExams, saveExams, type ExamRecord } from './ouExamParser';
import { getDefaultMilestoneReminders } from './taskHighlight';

export interface ConfirmExamImportOptions {
  /** Maps incoming rescheduled exam.id -> old exam.id to replace cleanly (E03) */
  replaceExamIds?: Record<string, string>;
  nowIso?: string;
}

export interface ConfirmExamImportResult {
  savedExams: ExamRecord[];
  createdTaskCount: number;
  updatedTaskCount: number;
  removedOldExamIds: string[];
}

function buildExamTaskTitle(ex: ExamRecord): string {
  return `Thi ${ex.courseName} (${ex.room || 'Xem phòng'})`;
}

function buildExamTaskDescription(ex: ExamRecord): string {
  return `${ex.examType}${ex.groupCode ? ` • Nhóm ${ex.groupCode}` : ''}${
    ex.location ? `\nĐịa điểm: ${ex.location}` : ''
  }${ex.note ? `\nGhi chú: ${ex.note}` : ''}`;
}

/**
 * Atomically saves/updates imported exam schedules AND keeps linked `oumate-exam-*`
 * reminder tasks synchronized:
 * - E02: Updates existing task title/room/description when room or exam info changes, preserving user status/progress.
 * - E03: Replaces old rescheduled exam IDs and migrates their linked task to the new date/time (resetting `sentReminders`).
 */
export async function confirmExamImportLocal(
  incoming: ExamRecord[],
  createReminderTasks: boolean,
  options?: ConfirmExamImportOptions,
): Promise<ConfirmExamImportResult> {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const replaceMap = options?.replaceExamIds ?? {};
  const removedOldExamIds = Array.from(new Set(Object.values(replaceMap).filter(Boolean)));
  const removedOldSet = new Set(removedOldExamIds);

  const currentExams = loadExams();
  const merged = new Map<string, ExamRecord>();
  for (const ex of currentExams) {
    if (!removedOldSet.has(ex.id)) {
      merged.set(ex.id, ex);
    }
  }
  for (const ex of incoming) {
    merged.set(ex.id, ex);
  }
  const savedExams = saveExams(Array.from(merged.values()));

  let createdTaskCount = 0;
  let updatedTaskCount = 0;

  await db.transaction('rw', db.tasks, async () => {
    const allTasks = await db.tasks.toArray();
    const byExtId = new Map<string, TaskItem>();
    for (const t of allTasks) {
      if (t.externalId) byExtId.set(t.externalId, t);
    }

    const toPut: TaskItem[] = [];

    for (const ex of incoming) {
      const newExtId = `oumate-exam-${ex.id}`;
      const oldExamId = replaceMap[ex.id];
      const oldExtId = oldExamId ? `oumate-exam-${oldExamId}` : null;

      const existingNewTask = byExtId.get(newExtId);
      const existingOldTask = oldExtId ? byExtId.get(oldExtId) : undefined;
      const targetTask = existingNewTask ?? existingOldTask;

      // If both old and new linked tasks exist separately, soft-delete the stale old one
      if (existingNewTask && existingOldTask && existingOldTask.id !== existingNewTask.id && !existingOldTask.deletedAt) {
        toPut.push({
          ...existingOldTask,
          deletedAt: nowIso,
          updatedAt: nowIso,
          dirty: true,
        });
      }

      const nextTitle = buildExamTaskTitle(ex);
      const nextDesc = buildExamTaskDescription(ex);

      if (targetTask) {
        // When user opted out of creating new tasks, still keep already-active linked tasks accurate on room/date change!
        if (!createReminderTasks && targetTask.deletedAt) {
          continue;
        }
        const dueChanged =
          Date.parse(targetTask.dueAt) !== Date.parse(ex.startAt);
        const wasDeleted = Boolean(targetTask.deletedAt);
        const changed =
          wasDeleted ||
          targetTask.externalId !== newExtId ||
          targetTask.title !== nextTitle ||
          targetTask.description !== nextDesc ||
          targetTask.courseCode !== ex.courseCode ||
          dueChanged;

        if (changed) {
          toPut.push({
            ...targetTask,
            externalId: newExtId,
            title: nextTitle,
            description: nextDesc,
            courseCode: ex.courseCode,
            dueAt: ex.startAt,
            // Preserve user's personal status/progress/priority/reminderOffsets on active tasks
            status: wasDeleted ? 'todo' : targetTask.status,
            progress: wasDeleted ? 0 : targetTask.progress,
            priority: wasDeleted ? 'high' : targetTask.priority,
            reminderOffsets:
              targetTask.reminderOffsets && targetTask.reminderOffsets.length > 0
                ? targetTask.reminderOffsets
                : getDefaultMilestoneReminders('final_exam'),
            sentReminders: dueChanged || wasDeleted ? [] : targetTask.sentReminders,
            deletedAt: null,
            updatedAt: nowIso,
            dirty: true,
          });
          updatedTaskCount += 1;
        }
      } else if (createReminderTasks) {
        const fresh: TaskItem = {
          id: crypto.randomUUID(),
          externalId: newExtId,
          title: nextTitle,
          description: nextDesc,
          courseCode: ex.courseCode,
          source: 'manual',
          status: 'todo',
          progress: 0,
          priority: 'high',
          dueAt: ex.startAt,
          reminderOffsets: getDefaultMilestoneReminders('final_exam'),
          sentReminders: [],
          updatedAt: nowIso,
          deletedAt: null,
          dirty: true,
        };
        toPut.push(fresh);
        byExtId.set(newExtId, fresh);
        createdTaskCount += 1;
      }
    }

    if (toPut.length > 0) {
      await db.tasks.bulkPut(toPut);
    }
  });

  return {
    savedExams,
    createdTaskCount,
    updatedTaskCount,
    removedOldExamIds,
  };
}

/**
 * Deletes the specified exam IDs AND soft-deletes their linked `oumate-exam-*`
 * reminder tasks cleanly (E04), returning snapshots so 1-tap Undo restores BOTH
 * exams and tasks without creating duplicates.
 */
export async function deleteExamsWithLinkedTasksLocal(
  examIdsToDelete: string[],
  nowIso = new Date().toISOString(),
): Promise<{
  prevExams: ExamRecord[];
  nextExams: ExamRecord[];
  removedTasksSnapshot: TaskItem[];
}> {
  const prevExams = loadExams();
  const idSet = new Set(examIdsToDelete);
  const nextExams = saveExams(prevExams.filter((e) => !idSet.has(e.id)));

  const targetExtIds = new Set(examIdsToDelete.map((id) => `oumate-exam-${id}`));
  const removedTasksSnapshot: TaskItem[] = [];

  if (targetExtIds.size > 0) {
    await db.transaction('rw', db.tasks, async () => {
      const allTasks = await db.tasks.toArray();
      const linkedActive = allTasks.filter(
        (t) => !t.deletedAt && t.externalId && targetExtIds.has(t.externalId),
      );
      if (linkedActive.length > 0) {
        removedTasksSnapshot.push(...linkedActive);
        await db.tasks.bulkPut(
          linkedActive.map((t) => ({
            ...t,
            deletedAt: nowIso,
            updatedAt: nowIso,
            dirty: true,
          })),
        );
      }
    });
  }

  return { prevExams, nextExams, removedTasksSnapshot };
}

/**
 * Restores both exams and their previously soft-deleted linked reminder tasks on Undo (E04).
 */
export async function restoreExamsWithLinkedTasksLocal(
  prevExams: ExamRecord[],
  removedTasksSnapshot: TaskItem[],
  nowIso = new Date().toISOString(),
): Promise<ExamRecord[]> {
  const restoredExams = saveExams(prevExams);
  if (removedTasksSnapshot.length > 0) {
    await db.transaction('rw', db.tasks, async () => {
      await db.tasks.bulkPut(
        removedTasksSnapshot.map((t) => ({
          ...t,
          deletedAt: null,
          updatedAt: nowIso,
          dirty: true,
        })),
      );
    });
  }
  return restoredExams;
}
