import type { DrlActivity } from '../types/models';
import { validateOuSemesterKey } from './ouDrlParser';

const DRL_BATCHES_STORAGE_KEY = 'oumate_drl_import_batches_v1';
const DRL_VIEWED_SEMESTER_KEY = 'oumate_drl_viewed_semester_v1';
const MAX_STORED_BATCHES = 20;

export interface DrlImportBatchRecord {
  id: string;
  createdAt: string;
  semesterKey: string;
  sourceName: string;
  origin: 'pdf' | 'paste';
  addedCount: number;
  updatedCount: number;
  removedCount: number;
  unchangedCount: number;
  createdIds: string[];
  /** Snapshot of every record BEFORE this batch touched it (`null` means newly created) */
  beforeSnapshots: Record<string, DrlActivity | null>;
  /** Snapshot of every record AFTER this batch wrote or soft-deleted it */
  afterSnapshots: Record<string, DrlActivity>;
  rolledBackAt?: string | null;
  movedToSemesterKey?: string | null;
}

export function loadDrlImportBatches(): DrlImportBatchRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(DRL_BATCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DrlImportBatchRecord[]) : [];
  } catch {
    return [];
  }
}

function persistDrlImportBatches(batches: DrlImportBatchRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      DRL_BATCHES_STORAGE_KEY,
      JSON.stringify(batches.slice(0, MAX_STORED_BATCHES)),
    );
  } catch {
    // Ignore storage quota issues safely
  }
}

export function saveDrlImportBatch(batch: DrlImportBatchRecord): void {
  const existing = loadDrlImportBatches().filter((b) => b.id !== batch.id);
  persistDrlImportBatches([batch, ...existing]);
}

export function updateDrlImportBatch(
  batchId: string,
  patch: Partial<DrlImportBatchRecord>,
): void {
  const batches = loadDrlImportBatches();
  const next = batches.map((b) => (b.id === batchId ? { ...b, ...patch } : b));
  persistDrlImportBatches(next);
}

/**
 * Migrates stored DRL batch ledger IDs whenever Cloud Sync re-keys local parser UUIDs
 * (`P_id`) to user-scoped Cloud UUIDs (`S_id`), so Undo & Move-Semester work seamlessly
 * even AFTER syncing to Supabase!
 */
export function migrateDrlImportBatchIds(rekeyMap: Record<string, string>): void {
  const keys = Object.keys(rekeyMap);
  if (keys.length === 0) return;
  const batches = loadDrlImportBatches();
  if (batches.length === 0) return;

  let changed = false;
  const next = batches.map((b) => {
    let batchChanged = false;
    const nextCreatedIds = b.createdIds.map((id) => {
      const mapped = rekeyMap[id];
      if (mapped && mapped !== id) {
        batchChanged = true;
        return mapped;
      }
      return id;
    });

    const nextBefore: Record<string, DrlActivity | null> = {};
    for (const [id, snap] of Object.entries(b.beforeSnapshots)) {
      const mapped = rekeyMap[id] ?? id;
      if (mapped !== id) batchChanged = true;
      nextBefore[mapped] = snap ? { ...snap, id: mapped } : null;
    }

    const nextAfter: Record<string, DrlActivity> = {};
    for (const [id, snap] of Object.entries(b.afterSnapshots)) {
      const mapped = rekeyMap[id] ?? id;
      if (mapped !== id) batchChanged = true;
      nextAfter[mapped] = { ...snap, id: mapped };
    }

    if (!batchChanged) return b;
    changed = true;
    return {
      ...b,
      createdIds: nextCreatedIds,
      beforeSnapshots: nextBefore,
      afterSnapshots: nextAfter,
    };
  });

  if (changed) {
    persistDrlImportBatches(next);
  }
}

/**
 * Persists the user's independently viewed DRL semester so importing a new TKB semester
 * (e.g. tkb2.xlsx -> 20262) NEVER hijacks the DRL tab or import modal target semester (DR08)!
 */
export function loadSavedDrlViewedSemester(): string {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  try {
    const raw = window.localStorage.getItem(DRL_VIEWED_SEMESTER_KEY) ?? '';
    return raw.trim();
  } catch {
    return '';
  }
}

export function saveDrlViewedSemester(semesterKey: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const check = validateOuSemesterKey(semesterKey);
  if (!check.valid || !check.normalized) return;
  try {
    window.localStorage.setItem(DRL_VIEWED_SEMESTER_KEY, check.normalized);
  } catch {
    // Ignore storage errors
  }
}
