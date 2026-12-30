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
import {
  buildDrlActivityMatchKey,
  detectDrlEventType,
  normalizeDrlComparisonText,
  planDrlImportMerge,
  validateOuSemesterKey,
  type DrlMergeOptions,
  type DrlMergePlan,
} from '../lib/ouDrlParser';
import {
  loadDrlImportBatches,
  saveDrlImportBatch,
  updateDrlImportBatch,
  type DrlImportBatchRecord,
} from '../lib/drlImportBatches';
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
 * Imports transcript grades & semester summaries inside a single atomic IndexedDB transaction (G01, G02, G03, FP-A..D):
 * - mode = 'merge' (default): NEVER soft-deletes existing grades absent from the file, NEVER overwrites
 *   finalized grades with blank rows, matches existing synced rows by business key (preserving Cloud UUIDs),
 *   and avoids redundant dirty flags on identical re-imports!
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
  summaryUpdatedCount: number;
  protectedSummaryCount: number;
}> {
  const hasActionableSummary = semesters.some(
    (s) =>
      s.termGpa4 !== null ||
      s.termCredits !== null ||
      s.cumGpa4 !== null ||
      s.cumCredits !== null ||
      s.drlScore !== null ||
      s.cumDrlScore !== null ||
      Boolean(s.drlRank) ||
      Boolean(s.academicRank),
  );

  if (grades.length === 0 && !hasActionableSummary) {
    return {
      gradeCount: 0,
      semesterCount: 0,
      addedCount: 0,
      updatedCount: 0,
      keptCount: 0,
      protectedFinalCount: 0,
      removedCount: 0,
      summaryUpdatedCount: 0,
      protectedSummaryCount: 0,
    };
  }

  const now = new Date().toISOString();
  const mode = options?.mode ?? 'merge';

  let addedCount = 0;
  let updatedCount = 0;
  let keptCount = 0;
  let protectedFinalCount = 0;
  let removedCount = 0;
  let summaryUpdatedCount = 0;
  let protectedSummaryCount = 0;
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
    summaryUpdatedCount = plan.summaryUpdates.length;
    protectedSummaryCount = plan.protectedSummaryOrders.length;
    totalActiveGrades = plan.mergedActiveGrades.length;
    totalSummaries = plan.mergedSummaries.length;

    // FP-A self-heal: remove any stale local-only un-synced duplicate collapsed into its synced canonical row
    if (plan.duplicateLocalIdsToDelete.length > 0) {
      await db.gradeRecords.bulkDelete(plan.duplicateLocalIdsToDelete);
    }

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
    summaryUpdatedCount,
    protectedSummaryCount,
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

function buildDrlActivityBusinessKey(
  a: Pick<DrlActivity, 'semesterKey' | 'status' | 'article' | 'eventName' | 'evidenceDetail' | 'occurrenceIndex'>,
): string {
  const rawSem = (a.semesterKey || '').trim();
  const check = validateOuSemesterKey(rawSem);
  const sem = check.valid && check.normalized ? check.normalized : rawSem;
  return `${sem}|${a.status}|${a.article}|${normalizeDrlComparisonText(a.eventName)}|${normalizeDrlComparisonText(a.evidenceDetail)}|${a.occurrenceIndex ?? 0}`;
}

export interface DrlBatchCommitResult {
  semesterKey: string;
  addedCount: number;
  updatedCount: number;
  removedCount: number;
  unchangedCount: number;
  writtenCount: number;
  afterCount: number;
  afterCappedScore: number;
  afterRawScore: number;
  batchId: string | null;
  plan: DrlMergePlan;
}

/**
 * Atomic single-transaction DRL import using the exact same `planDrlImportMerge` logic as Preview
 * (DR03–DR17, Section 4):
 * - Strictly validates `targetSemesterKey` (blocks empty / 269 / abc — DR11).
 * - Blocks regulation-conflicting writes unless explicitly overridden (DR06, DR07).
 * - Produces 0 DB writes and 0 dirty flags when re-importing identical files (DR03, DR17).
 * - Records an exact before/after batch ledger enabling safe 1-click Undo or Move-Semester!
 */
export async function importDrlMergePlanLocal(
  parsed: import('../types/models').ParsedDrlResult,
  targetSemesterKey: string,
  options?: DrlMergeOptions & {
    sourceName?: string;
    allowRegulationOverride?: boolean;
  },
): Promise<DrlBatchCommitResult> {
  const semCheck = validateOuSemesterKey(targetSemesterKey);
  if (!semCheck.valid || !semCheck.normalized) {
    throw new Error(semCheck.reason || `Mã học kỳ "${targetSemesterKey}" không hợp lệ.`);
  }
  const validSem = semCheck.normalized;
  const now = options?.nowIso ?? new Date().toISOString();
  const batchId =
    options?.batchId ?? `drl-batch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  let committedPlan!: DrlMergePlan;
  let batchRecord: DrlImportBatchRecord | null = null;

  await db.transaction('rw', db.drlActivities, async () => {
    const allExisting = await db.drlActivities.toArray();
    const existingById = new Map(allExisting.map((a) => [a.id, a]));

    const plan = planDrlImportMerge(allExisting, parsed, validSem, {
      ...options,
      batchId,
      nowIso: now,
    });

    if (
      !options?.allowRegulationOverride &&
      plan.regulationCompatibility.severity === 'conflict'
    ) {
      throw new Error(plan.regulationCompatibility.message);
    }

    committedPlan = plan;

    const allTouched = [...plan.itemsToWrite, ...plan.itemsToSoftDelete];
    if (allTouched.length === 0) {
      return; // Zero changes -> zero IndexedDB writes & zero dirty flags (DR03, DR17)!
    }

    const beforeSnapshots: Record<string, DrlActivity | null> = {};
    const afterSnapshots: Record<string, DrlActivity> = {};
    const createdIds: string[] = [];

    for (const item of allTouched) {
      const prev = existingById.get(item.id) ?? null;
      beforeSnapshots[item.id] = prev ? structuredClone(prev) : null;
      afterSnapshots[item.id] = structuredClone(item);
      if (!prev) createdIds.push(item.id);
    }

    await db.drlActivities.bulkPut(allTouched);

    batchRecord = {
      id: batchId,
      createdAt: now,
      semesterKey: validSem,
      sourceName: options?.sourceName || parsed.sourceFileName || (parsed.origin === 'paste' ? 'Dán văn bản' : 'File PDF ĐRL'),
      origin: parsed.origin === 'paste' ? 'paste' : 'pdf',
      addedCount: plan.addedItems.length,
      updatedCount: plan.updatedItems.length,
      removedCount: plan.itemsToSoftDelete.length,
      unchangedCount: plan.unchangedItems.length,
      createdIds,
      beforeSnapshots,
      afterSnapshots,
      rolledBackAt: null,
      movedToSemesterKey: null,
    };
  });

  if (batchRecord) {
    saveDrlImportBatch(batchRecord);
  }

  return {
    semesterKey: validSem,
    addedCount: committedPlan.addedItems.length,
    updatedCount: committedPlan.updatedItems.length,
    removedCount: committedPlan.itemsToSoftDelete.length,
    unchangedCount: committedPlan.unchangedItems.length,
    writtenCount: committedPlan.itemsToWrite.length + committedPlan.itemsToSoftDelete.length,
    afterCount: committedPlan.afterCount,
    afterCappedScore: committedPlan.afterCappedScore,
    afterRawScore: committedPlan.afterRawScore,
    batchId: batchRecord ? batchId : null,
    plan: committedPlan,
  };
}

/**
 * Surgically rolls back ONLY the records created or modified by a specific DRL import batch (Section 4).
 * Skips any record that was edited after this batch so later manual edits are NEVER clobbered!
 */
export async function rollbackDrlImportBatchLocal(batchId: string): Promise<{
  ok: boolean;
  restoredCount: number;
  deletedCount: number;
  skippedConflictIds: string[];
  semesterKey: string;
}> {
  const batch = loadDrlImportBatches().find((b) => b.id === batchId);
  if (!batch || batch.rolledBackAt) {
    return {
      ok: false,
      restoredCount: 0,
      deletedCount: 0,
      skippedConflictIds: [],
      semesterKey: batch?.semesterKey ?? '',
    };
  }

  const now = new Date().toISOString();
  let restoredCount = 0;
  let deletedCount = 0;
  const skippedConflictIds: string[] = [];

  await db.transaction('rw', db.drlActivities, async () => {
    const allCurrent = await db.drlActivities.toArray();
    const byId = new Map<string, DrlActivity>(allCurrent.map((a) => [a.id, a]));
    const byBizKey = new Map<string, DrlActivity>();
    for (const a of allCurrent) {
      const bk = buildDrlActivityBusinessKey(a);
      const prev = byBizKey.get(bk);
      if (!prev || (prev.deletedAt && !a.deletedAt)) byBizKey.set(bk, a);
    }

    const toPut: DrlActivity[] = [];
    for (const [id, afterSnap] of Object.entries(batch.afterSnapshots)) {
      const current = byId.get(id) ?? byBizKey.get(buildDrlActivityBusinessKey(afterSnap));
      // Detect post-batch modification conflict numerically (safe across JS "Z" vs Postgres "+00:00"!)
      const curMs = current ? Date.parse(current.updatedAt) : NaN;
      const afterMs = Date.parse(afterSnap.updatedAt);
      if (current && Number.isFinite(curMs) && Number.isFinite(afterMs) && curMs > afterMs) {
        skippedConflictIds.push(current.id);
        continue;
      }

      const beforeSnap = batch.beforeSnapshots[id] ?? null;
      if (!beforeSnap) {
        // Row was created by this batch -> soft-delete so Cloud sync also removes it cleanly
        if (current && !current.deletedAt) {
          toPut.push({
            ...current,
            deletedAt: now,
            updatedAt: now,
            dirty: true,
          });
          deletedCount += 1;
        }
      } else {
        // Row existed before this batch -> restore exact pre-batch state under current authoritative ID
        toPut.push({
          ...beforeSnap,
          id: current?.id ?? beforeSnap.id,
          updatedAt: now,
          dirty: true,
        });
        restoredCount += 1;
      }
    }

    if (toPut.length > 0) {
      await db.drlActivities.bulkPut(toPut);
    }
  });

  updateDrlImportBatch(batchId, { rolledBackAt: now });
  return {
    ok: true,
    restoredCount,
    deletedCount,
    skippedConflictIds,
    semesterKey: batch.semesterKey,
  };
}

/**
 * Safely moves a mistakenly imported DRL batch to the intended semester (DR08 recovery):
 * - Validates `targetSemesterKey` strictly.
 * - Rolls back the mistaken batch in its old semester AND imports its records cleanly into `targetSemesterKey`.
 */
export async function moveDrlImportBatchSemesterLocal(
  batchId: string,
  targetSemesterKey: string,
): Promise<{
  ok: boolean;
  fromSemester: string;
  toSemester: string;
  movedCount: number;
  skippedConflictIds: string[];
}> {
  const semCheck = validateOuSemesterKey(targetSemesterKey);
  if (!semCheck.valid || !semCheck.normalized) {
    throw new Error(semCheck.reason || `Mã học kỳ đích "${targetSemesterKey}" không hợp lệ.`);
  }
  const toSem = semCheck.normalized;
  const batch = loadDrlImportBatches().find((b) => b.id === batchId);
  if (!batch || batch.rolledBackAt || batch.semesterKey === toSem) {
    return {
      ok: false,
      fromSemester: batch?.semesterKey ?? '',
      toSemester: toSem,
      movedCount: 0,
      skippedConflictIds: [],
    };
  }

  // Collect active items that were created by this batch to replay into `toSem`
  const itemsToReplay: DrlActivity[] = [];
  for (const id of batch.createdIds) {
    const snap = batch.afterSnapshots[id];
    if (snap && !snap.deletedAt) itemsToReplay.push(snap);
  }

  const rollbackRes = await rollbackDrlImportBatchLocal(batchId);
  if (!rollbackRes.ok) {
    return {
      ok: false,
      fromSemester: batch.semesterKey,
      toSemester: toSem,
      movedCount: 0,
      skippedConflictIds: rollbackRes.skippedConflictIds,
    };
  }

  let movedCount = 0;
  if (itemsToReplay.length > 0) {
    const syntheticParsed: import('../types/models').ParsedDrlResult = {
      semesterKey: toSem,
      origin: batch.origin,
      sourceFileName: `${batch.sourceName} (chuyển từ ${batch.semesterKey})`,
      articles: [],
      activities: itemsToReplay,
      totalScore: 0,
    };
    const commitRes = await importDrlMergePlanLocal(syntheticParsed, toSem, {
      sourceName: `${batch.sourceName} (chuyển kỳ)`,
      allowRegulationOverride: true,
    });
    movedCount = commitRes.addedCount + commitRes.updatedCount + commitRes.unchangedCount;
  }

  updateDrlImportBatch(batchId, { movedToSemesterKey: toSem });
  return {
    ok: true,
    fromSemester: batch.semesterKey,
    toSemester: toSem,
    movedCount,
    skippedConflictIds: rollbackRes.skippedConflictIds,
  };
}

export async function importDrlActivitiesLocal(
  semesterKey: string,
  activities: DrlActivity[],
  options?: { mode?: 'merge' | 'replace_semester' },
): Promise<{ imported: number; addedCount: number; updatedCount: number; unchangedCount: number }> {
  if (activities.length === 0) {
    return { imported: 0, addedCount: 0, updatedCount: 0, unchangedCount: 0 };
  }
  const semCheck = validateOuSemesterKey(semesterKey);
  if (!semCheck.valid || !semCheck.normalized) {
    throw new Error(semCheck.reason || `Mã học kỳ "${semesterKey}" không hợp lệ.`);
  }
  const mode = options?.mode ?? 'merge';
  const now = new Date().toISOString();
  const normalizedSem = semCheck.normalized;
  const shortAlias = normalizedSem.length === 5 ? normalizedSem.slice(2) : normalizedSem;

  let addedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  await db.transaction('rw', db.drlActivities, async () => {
    const all = await db.drlActivities.toArray();
    const existing = all.filter(
      (a) => a.semesterKey === normalizedSem || a.semesterKey === shortAlias,
    );

    const existingById = new Map<string, DrlActivity>();
    const existingByBizKey = new Map<string, DrlActivity>();
    for (const item of existing) {
      existingById.set(item.id, item);
      const bk = buildDrlActivityBusinessKey(item);
      const cur = existingByBizKey.get(bk);
      if (!cur || (cur.deletedAt && !item.deletedAt) || (cur.dirty && !item.dirty)) {
        existingByBizKey.set(bk, item);
      }
    }

    const matchedIds = new Set<string>();
    const toWrite: DrlActivity[] = [];
    for (const inc of activities) {
      const normalizedInc: DrlActivity = {
        ...inc,
        semesterKey: normalizedSem,
        matchKey: inc.matchKey ?? buildDrlActivityMatchKey(inc),
      };
      const prev =
        existingById.get(normalizedInc.id) ??
        existingByBizKey.get(buildDrlActivityBusinessKey(normalizedInc));
      const targetId = prev?.id ?? normalizedInc.id;
      matchedIds.add(targetId);

      // Never auto-resurrect intentionally soft-deleted activities
      if (prev && prev.deletedAt) {
        unchangedCount += 1;
        continue;
      }

      // Avoid rewriting identical synced rows when nothing changed
      if (
        prev &&
        !prev.deletedAt &&
        prev.semesterKey === normalizedSem &&
        prev.article === normalizedInc.article &&
        prev.eventName === normalizedInc.eventName &&
        prev.evidenceDetail === normalizedInc.evidenceDetail &&
        prev.score === normalizedInc.score &&
        prev.maxScore === normalizedInc.maxScore &&
        prev.status === normalizedInc.status
      ) {
        unchangedCount += 1;
        continue;
      }

      if (prev) updatedCount += 1;
      else addedCount += 1;

      toWrite.push({
        ...normalizedInc,
        id: targetId,
        eventName: prev?.manualTitleEdited ? prev.eventName : normalizedInc.eventName,
        rawEventName: normalizedInc.rawEventName ?? prev?.rawEventName,
        manualTitleEdited: prev?.manualTitleEdited,
        origin: prev?.origin ?? normalizedInc.origin ?? 'pdf',
        updatedAt: now,
        deletedAt: null,
        dirty: true,
      });
    }

    // X11 / Section 2 #1: Default 'merge' preserves previously earned DRL records absent from partial imports.
    if (mode === 'replace_semester') {
      for (const old of existing) {
        if (old.status === 'earned' && old.origin !== 'manual' && !matchedIds.has(old.id) && !old.deletedAt) {
          await db.drlActivities.update(old.id, {
            deletedAt: now,
            updatedAt: now,
            dirty: true,
          });
        }
      }
    }

    if (toWrite.length > 0) {
      await db.drlActivities.bulkPut(toWrite);
    }
  });

  return { imported: activities.length, addedCount, updatedCount, unchangedCount };
}

export async function saveDrlActivityLocal(
  input: Omit<DrlActivity, 'id' | 'updatedAt' | 'dirty'> & { id?: string },
): Promise<DrlActivity> {
  const semCheck = validateOuSemesterKey(input.semesterKey);
  if (!semCheck.valid || !semCheck.normalized) {
    throw new Error(semCheck.reason || `Mã học kỳ "${input.semesterKey}" không hợp lệ.`);
  }
  const item: DrlActivity = {
    ...input,
    semesterKey: semCheck.normalized,
    id: input.id ?? crypto.randomUUID(),
    origin: input.origin ?? 'manual',
    matchKey: buildDrlActivityMatchKey(input),
    updatedAt: new Date().toISOString(),
    dirty: true,
  };
  await db.drlActivities.put(item);
  return item;
}

/**
 * Allows the user to manually refine an activity's display name while preserving `rawEventName`
 * so subsequent PDF re-imports keep their custom edit intact (Section 3)!
 */
export async function updateDrlActivityTitleLocal(
  id: string,
  nextEventName: string,
): Promise<void> {
  const trimmed = nextEventName.normalize('NFC').trim();
  if (!trimmed) return;
  const existing = await db.drlActivities.get(id);
  if (!existing) return;
  await db.drlActivities.update(id, {
    eventName: trimmed,
    rawEventName: existing.rawEventName ?? existing.eventName,
    manualTitleEdited: true,
    eventType: detectDrlEventType(trimmed),
    matchKey: buildDrlActivityMatchKey({ ...existing, eventName: trimmed }),
    updatedAt: new Date().toISOString(),
    dirty: true,
  });
}

export async function softDeleteDrlActivityLocal(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db.drlActivities.update(id, {
    deletedAt: now,
    updatedAt: now,
    dirty: true,
  });
}
