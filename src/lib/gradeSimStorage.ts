import type { GradeRecord } from '../types/models';
import {
  reconcileSimulatorCourses,
  type CustomSimCourseLike,
  type SimCourseEditLike,
} from './ouTranscriptParser';
import { touchExtrasSyncMeta } from './studyExtras';

export const SIM_STORAGE_KEY = 'ou-track-grade-sim-v1';

export type SimCourseEdit = SimCourseEditLike;
export type CustomSimCourse = CustomSimCourseLike;

export interface PersistedSimState {
  courseEdits: Record<string, SimCourseEdit>;
  customCourses: CustomSimCourse[];
  targetGpa?: number;
  totalProgramCredits?: number;
}

type SimStateListener = (state: PersistedSimState) => void;
const simListeners = new Set<SimStateListener>();
let simStorageBound = false;

export function sanitizePersistedSimState(raw: unknown): PersistedSimState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { courseEdits: {}, customCourses: [] };
  }
  const parsed = raw as Partial<PersistedSimState>;
  const targetGpa =
    typeof parsed.targetGpa === 'number' &&
    Number.isFinite(parsed.targetGpa) &&
    parsed.targetGpa >= 0 &&
    parsed.targetGpa <= 4
      ? Math.round(parsed.targetGpa * 100) / 100
      : undefined;
  const totalProgramCredits =
    typeof parsed.totalProgramCredits === 'number' &&
    Number.isFinite(parsed.totalProgramCredits) &&
    parsed.totalProgramCredits >= 1 &&
    parsed.totalProgramCredits <= 300
      ? Math.round(parsed.totalProgramCredits * 10) / 10
      : undefined;

  return {
    courseEdits:
      parsed.courseEdits && typeof parsed.courseEdits === 'object' && !Array.isArray(parsed.courseEdits)
        ? parsed.courseEdits
        : {},
    customCourses: Array.isArray(parsed.customCourses) ? parsed.customCourses : [],
    ...(targetGpa !== undefined ? { targetGpa } : {}),
    ...(totalProgramCredits !== undefined ? { totalProgramCredits } : {}),
  };
}

export function hasSimMeaningfulData(state: PersistedSimState | null | undefined): boolean {
  if (!state) return false;
  return (
    Object.keys(state.courseEdits).length > 0 ||
    state.customCourses.length > 0 ||
    (state.targetGpa !== undefined && state.targetGpa !== 3.85) ||
    (state.totalProgramCredits !== undefined && state.totalProgramCredits !== 125)
  );
}

export function loadPersistedSimState(): PersistedSimState {
  if (typeof window === 'undefined') {
    return { courseEdits: {}, customCourses: [] };
  }
  try {
    const raw = window.localStorage.getItem(SIM_STORAGE_KEY);
    if (!raw) return { courseEdits: {}, customCourses: [] };
    return sanitizePersistedSimState(JSON.parse(raw));
  } catch {
    return { courseEdits: {}, customCourses: [] };
  }
}

export function savePersistedSimState(
  state: PersistedSimState,
  options?: { fromCloud?: boolean; silent?: boolean },
): PersistedSimState {
  const clean = sanitizePersistedSimState(state);
  if (typeof window === 'undefined') return clean;
  const nextJson = JSON.stringify(clean);
  let changed = true;
  try {
    const prevJson = window.localStorage.getItem(SIM_STORAGE_KEY);
    changed = prevJson !== nextJson;
    if (changed) {
      window.localStorage.setItem(SIM_STORAGE_KEY, nextJson);
    }
  } catch {
    // Ignore storage quota errors
  }
  if (changed && !options?.fromCloud && !options?.silent) {
    touchExtrasSyncMeta('gradeSim');
  }
  if (options?.fromCloud) {
    for (const fn of simListeners) fn(clean);
  }
  return clean;
}

export function clearPersistedSimState(options?: { fromCloud?: boolean }): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SIM_STORAGE_KEY);
  } catch {
    // Ignore storage quota errors
  }
  if (options?.fromCloud) {
    const empty: PersistedSimState = { courseEdits: {}, customCourses: [] };
    for (const fn of simListeners) fn(empty);
  }
}

export function subscribeSimState(fn: SimStateListener): () => void {
  if (typeof window !== 'undefined' && !simStorageBound) {
    simStorageBound = true;
    window.addEventListener('storage', (ev) => {
      if (ev.key !== SIM_STORAGE_KEY) return;
      const latest = loadPersistedSimState();
      for (const l of simListeners) l(latest);
    });
  }
  simListeners.add(fn);
  return () => {
    simListeners.delete(fn);
  };
}

/**
 * Cleans up & reconciles persisted simulator predictions in `ou-track-grade-sim-v1`
 * immediately after a transcript import or cloud sync (G06, G07).
 */
export function cleanupSimulatorStorageForGrades(
  grades: GradeRecord[],
): PersistedSimState {
  const current = loadPersistedSimState();
  const reconciled = reconcileSimulatorCourses(
    current.customCourses,
    current.courseEdits,
    grades,
  );
  const next: PersistedSimState = {
    ...current,
    courseEdits: reconciled.simCourseEdits,
    customCourses: reconciled.customCourses,
  };
  if (reconciled.changed) {
    savePersistedSimState(next, { silent: true });
  }
  return next;
}
