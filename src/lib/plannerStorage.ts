import {
  DEFAULT_PLANNER_FILTERS,
  inferSemesterSpan,
  type CourseRequirement,
  type PlannerCourseGroup,
  type PlannerFilterConfig,
} from './ouPlannerEngine';
import { touchExtrasSyncMeta } from './studyExtras';

export const PLANNER_STORAGE_KEY = 'ou-track-dkmh-planner-v1';

type PlannerStateListener = (state: PersistedPlannerState) => void;
const plannerListeners = new Set<PlannerStateListener>();
let plannerStorageBound = false;

export interface SavedPlan {
  id: string;
  name: string;
  groupIds: string[];
  /** Immutable snapshot of selected groups at save time (DK08/DK09). */
  groups?: PlannerCourseGroup[];
  semesterLabel?: string;
  /** null/undefined = auto-expand when plan contains evening sessions (DK05). */
  showEvening?: boolean | null;
  savedAt?: string;
}

export interface PersistedPlannerState {
  catalog: PlannerCourseGroup[];
  sources: string[];
  catalogSemesterLabel: string;
  requirements: CourseRequirement[];
  filters: PlannerFilterConfig;
  plans: SavedPlan[];
  activePlanId: string;
  solverShowEveningOverride: boolean | null;
}

export function createEmptyPlannerState(): PersistedPlannerState {
  return {
    catalog: [],
    sources: [],
    catalogSemesterLabel: '',
    requirements: [],
    filters: {
      ...DEFAULT_PLANNER_FILTERS,
      busySlots: [...DEFAULT_PLANNER_FILTERS.busySlots],
      excludedGroupIds: [...DEFAULT_PLANNER_FILTERS.excludedGroupIds],
    },
    plans: [{ id: 'plan-1', name: 'PA 1', groupIds: [], groups: [], showEvening: null }],
    activePlanId: 'plan-1',
    solverShowEveningOverride: null,
  };
}

export function sanitizePersistedPlannerState(
  raw: Partial<PersistedPlannerState> | null | undefined,
): PersistedPlannerState {
  const fallback = createEmptyPlannerState();
  if (!raw || typeof raw !== 'object') return fallback;

  const catalog = Array.isArray(raw.catalog) ? raw.catalog : [];
  const catalogMap = new Map(catalog.map((g) => [g.id, g]));

  const rawPlans =
    Array.isArray(raw.plans) && raw.plans.length > 0 ? raw.plans : fallback.plans;

  // Non-destructively snapshot legacy v1 plans that only stored groupIds
  const plans: SavedPlan[] = rawPlans.map((p, idx) => {
    const groupIds = Array.isArray(p?.groupIds) ? p.groupIds.map(String) : [];
    const groups = Array.isArray(p?.groups)
      ? p.groups
      : groupIds
          .map((id) => catalogMap.get(id))
          .filter((g): g is PlannerCourseGroup => Boolean(g));
    return {
      ...p,
      id: typeof p?.id === 'string' && p.id.trim() ? p.id : `plan-${idx + 1}`,
      name: typeof p?.name === 'string' && p.name.trim() ? p.name : `PA ${idx + 1}`,
      groupIds: groups.length > 0 ? groups.map((g) => g.id) : groupIds,
      groups,
      showEvening: typeof p?.showEvening === 'boolean' ? p.showEvening : null,
    };
  });

  const inferredLabel =
    (typeof raw.catalogSemesterLabel === 'string' ? raw.catalogSemesterLabel : '') ||
    inferSemesterSpan(catalog)?.termLabel ||
    '';

  const rawFilters: Partial<PlannerFilterConfig> =
    raw.filters && typeof raw.filters === 'object' ? raw.filters : {};
  const filters: PlannerFilterConfig = {
    ...DEFAULT_PLANNER_FILTERS,
    ...rawFilters,
    busySlots: Array.isArray(rawFilters.busySlots)
      ? Array.from(new Set(rawFilters.busySlots.map(String)))
      : [],
    excludedGroupIds: Array.isArray(rawFilters.excludedGroupIds)
      ? Array.from(new Set(rawFilters.excludedGroupIds.map(String)))
      : [],
  };

  return {
    catalog,
    sources: Array.isArray(raw.sources) ? raw.sources.map(String) : [],
    catalogSemesterLabel: inferredLabel,
    requirements: Array.isArray(raw.requirements) ? raw.requirements : [],
    filters,
    plans,
    activePlanId:
      typeof raw.activePlanId === 'string' && plans.some((p) => p.id === raw.activePlanId)
        ? raw.activePlanId
        : plans[0].id,
    solverShowEveningOverride:
      typeof raw.solverShowEveningOverride === 'boolean'
        ? raw.solverShowEveningOverride
        : null,
  };
}

export function loadPersistedPlannerState(): PersistedPlannerState {
  try {
    if (typeof localStorage === 'undefined') return createEmptyPlannerState();
    const raw = localStorage.getItem(PLANNER_STORAGE_KEY);
    if (!raw) return createEmptyPlannerState();
    return sanitizePersistedPlannerState(JSON.parse(raw) as Partial<PersistedPlannerState>);
  } catch {
    return createEmptyPlannerState();
  }
}

export function savePersistedPlannerState(
  state: Partial<PersistedPlannerState>,
  options?: { fromCloud?: boolean; notifyListeners?: boolean },
): PersistedPlannerState {
  const clean = sanitizePersistedPlannerState(state);
  const nextJson = JSON.stringify(clean);
  let changed = true;
  try {
    if (typeof localStorage !== 'undefined') {
      const prevJson = localStorage.getItem(PLANNER_STORAGE_KEY);
      changed = prevJson !== nextJson;
      if (changed) {
        localStorage.setItem(PLANNER_STORAGE_KEY, nextJson);
      }
    }
  } catch {
    // Ignore storage quota issues on huge faculty files
  }
  if (changed && !options?.fromCloud) {
    touchExtrasSyncMeta('planner');
  }
  if (options?.fromCloud || options?.notifyListeners) {
    for (const fn of plannerListeners) fn(clean);
  }
  return clean;
}

export function subscribePlannerState(fn: PlannerStateListener): () => void {
  if (typeof window !== 'undefined' && !plannerStorageBound) {
    plannerStorageBound = true;
    window.addEventListener('storage', (ev) => {
      if (ev.key !== PLANNER_STORAGE_KEY) return;
      const latest = loadPersistedPlannerState();
      for (const l of plannerListeners) l(latest);
    });
  }
  plannerListeners.add(fn);
  return () => {
    plannerListeners.delete(fn);
  };
}

export function hasPlannerMeaningfulData(state: PersistedPlannerState | null | undefined): boolean {
  if (!state) return false;
  return (
    state.catalog.length > 0 ||
    state.requirements.length > 0 ||
    state.filters.busySlots.length > 0 ||
    state.plans.some((p) => (p.groups?.length ?? p.groupIds.length) > 0) ||
    state.plans.length > 1
  );
}

/**
 * Ensures the cloud-synced planner envelope stays comfortably lightweight for JSONB REST upserts:
 * - Normal catalogs (up to ~400+ groups / 420 KB JSON) sync 100% intact.
 * - If a user ever loads an ultra-large multi-faculty dump > 420 KB, keeps 100% of `plans` (which carry
 *   self-contained `groups` snapshots!), `requirements`, `filters`, and prioritizes groups belonging to
 *   selected courses + plans up to the budget so Cloud Sync never fails on payload size.
 */
export function compactPlannerStateForCloud(
  state: PersistedPlannerState,
  maxCatalogChars = 420_000,
): PersistedPlannerState {
  const clean = sanitizePersistedPlannerState(state);
  if (clean.catalog.length === 0) return clean;
  try {
    const rawCatalogJson = JSON.stringify(clean.catalog);
    if (rawCatalogJson.length <= maxCatalogChars) return clean;
  } catch {
    return clean;
  }

  const priorityCourses = new Set<string>(clean.requirements.map((r) => r.courseCode));
  for (const p of clean.plans) {
    for (const g of p.groups ?? []) priorityCourses.add(g.courseCode);
  }
  const prioritized = [
    ...clean.catalog.filter((g) => priorityCourses.has(g.courseCode)),
    ...clean.catalog.filter((g) => !priorityCourses.has(g.courseCode)),
  ];

  const kept: PlannerCourseGroup[] = [];
  let charBudget = 2;
  for (const g of prioritized) {
    const len = JSON.stringify(g).length + 1;
    if (charBudget + len > maxCatalogChars && kept.length > 0) break;
    kept.push(g);
    charBudget += len;
  }
  return {
    ...clean,
    catalog: kept,
  };
}

export function hasPersistedPlannerData(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(PLANNER_STORAGE_KEY);
    if (!raw) return false;
    const parsed = sanitizePersistedPlannerState(JSON.parse(raw) as Partial<PersistedPlannerState>);
    return hasPlannerMeaningfulData(parsed);
  } catch {
    return false;
  }
}
