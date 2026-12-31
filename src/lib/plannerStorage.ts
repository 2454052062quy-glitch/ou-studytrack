import {
  DEFAULT_PLANNER_FILTERS,
  inferSemesterSpan,
  type CourseRequirement,
  type PlannerCourseGroup,
  type PlannerFilterConfig,
} from './ouPlannerEngine';

export const PLANNER_STORAGE_KEY = 'ou-track-dkmh-planner-v1';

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
): PersistedPlannerState {
  const clean = sanitizePersistedPlannerState(state);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PLANNER_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage quota issues on huge faculty files
  }
  return clean;
}

export function hasPersistedPlannerData(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(PLANNER_STORAGE_KEY);
    if (!raw) return false;
    const parsed = sanitizePersistedPlannerState(JSON.parse(raw) as Partial<PersistedPlannerState>);
    return (
      parsed.catalog.length > 0 ||
      parsed.requirements.length > 0 ||
      parsed.filters.busySlots.length > 0 ||
      parsed.plans.some((p) => (p.groups?.length ?? p.groupIds.length) > 0)
    );
  } catch {
    return false;
  }
}
