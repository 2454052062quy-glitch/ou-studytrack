import type { GradeRecord } from '../types/models';
import {
  reconcileSimulatorCourses,
  type CustomSimCourseLike,
  type SimCourseEditLike,
} from './ouTranscriptParser';

export const SIM_STORAGE_KEY = 'ou-track-grade-sim-v1';

export type SimCourseEdit = SimCourseEditLike;
export type CustomSimCourse = CustomSimCourseLike;

export interface PersistedSimState {
  courseEdits: Record<string, SimCourseEdit>;
  customCourses: CustomSimCourse[];
}

export function loadPersistedSimState(): PersistedSimState {
  if (typeof window === 'undefined') {
    return { courseEdits: {}, customCourses: [] };
  }
  try {
    const raw = window.localStorage.getItem(SIM_STORAGE_KEY);
    if (!raw) return { courseEdits: {}, customCourses: [] };
    const parsed = JSON.parse(raw) as Partial<PersistedSimState>;
    return {
      courseEdits:
        parsed.courseEdits && typeof parsed.courseEdits === 'object'
          ? parsed.courseEdits
          : {},
      customCourses: Array.isArray(parsed.customCourses)
        ? parsed.customCourses
        : [],
    };
  } catch {
    return { courseEdits: {}, customCourses: [] };
  }
}

export function savePersistedSimState(state: PersistedSimState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIM_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearPersistedSimState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SIM_STORAGE_KEY);
  } catch {
    // Ignore storage quota errors
  }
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
    courseEdits: reconciled.simCourseEdits,
    customCourses: reconciled.customCourses,
  };
  if (reconciled.changed) {
    savePersistedSimState(next);
  }
  return next;
}
