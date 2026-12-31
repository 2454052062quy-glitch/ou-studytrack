import type {
  CourseComponentRole,
  CourseGroupStructureInfo,
  GroupConflictDetail,
  PlannerCourseGroup,
} from './ouPlannerEngine';

export type ManualPlannerViewMode = 'table' | 'cards';

/**
 * Device-local UI presentation preference key for Xếp Thủ Công (Part G.4).
 * Stores ONLY `'table'` or `'cards'`.
 * NEVER synced to Cloud, NEVER exported in JSON backup, NEVER holds student/course IDs.
 */
export const MANUAL_VIEW_PREF_KEY = 'oumate:dkmh:manual:view:v1';

/** Tailwind `md` breakpoint used across OUMate: < 768px defaults to Cards, >= 768px defaults to Table. */
export const MANUAL_VIEW_MOBILE_BREAKPOINT = 768;

export function parseManualViewMode(raw: unknown): ManualPlannerViewMode | null {
  if (raw === 'table' || raw === 'cards') return raw;
  return null;
}

export function resolveInitialManualViewMode(options?: {
  storage?: Pick<Storage, 'getItem'> | null;
  innerWidth?: number;
}): {
  mode: ManualPlannerViewMode;
  hasSavedPreference: boolean;
} {
  const storage =
    options && 'storage' in options
      ? options.storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.localStorage;
            } catch {
              return null;
            }
          })()
        : null;

  if (storage) {
    try {
      const saved = parseManualViewMode(storage.getItem(MANUAL_VIEW_PREF_KEY));
      if (saved) {
        return { mode: saved, hasSavedPreference: true };
      }
    } catch {
      // Blocked / corrupted storage -> gracefully fall back to viewport default
    }
  }

  const width =
    typeof options?.innerWidth === 'number'
      ? options.innerWidth
      : typeof window !== 'undefined'
        ? window.innerWidth
        : MANUAL_VIEW_MOBILE_BREAKPOINT;

  return {
    mode: width < MANUAL_VIEW_MOBILE_BREAKPOINT ? 'cards' : 'table',
    hasSavedPreference: false,
  };
}

/**
 * Writes ONLY `'table'` or `'cards'` to `MANUAL_VIEW_PREF_KEY`.
 * Never deletes any other storage key when quota is full; returns `false` on write failure
 * so the UI continues operating smoothly in memory (UI03).
 */
export function saveManualViewPreference(
  mode: ManualPlannerViewMode,
  storage?: Pick<Storage, 'setItem'> | null,
): boolean {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.localStorage;
            } catch {
              return null;
            }
          })()
        : null;

  if (!target) return false;
  try {
    target.setItem(MANUAL_VIEW_PREF_KEY, mode);
    return true;
  } catch {
    return false;
  }
}

export interface ManualRowStatusSummary {
  isPicked: boolean;
  info: CourseGroupStructureInfo | undefined;
  role: CourseComponentRole;
  directConflicts: GroupConflictDetail[];
  companionConflict: {
    companionGroup: PlannerCourseGroup;
    detail: GroupConflictDetail;
  } | null;
}

export interface ManualLtCluster {
  /** Stable key for React rendering (never an array index). */
  clusterKey: string;
  /** LT group if visible in filteredGroups; may be null for orphan THs or when LT was filtered out. */
  ltGroup: PlannerCourseGroup | null;
  /** Parent LT group from fullCatalog when LT exists in catalog but is currently hidden by filter. */
  hiddenLtGroup: PlannerCourseGroup | null;
  /** Compatible TH shifts currently visible in filteredGroups. */
  thGroups: PlannerCourseGroup[];
  /** Total compatible TH shifts in fullCatalog (for "Chọn 1 trong N ca" copy). */
  totalThInCatalog: number;
  /** Number of compatible TH shifts hidden by current search/campus filter. */
  hiddenThCount: number;
}

export interface ManualCourseCardModel {
  courseCode: string;
  courseName: string;
  credits: number;
  hasSplitLtTh: boolean;
  totalGroupsInCatalog: number;
  visibleGroupsCount: number;
  hiddenGroupsCount: number;
  /** True if a selected group requires a companion LT/TH that exists in catalog but is currently hidden by filter. */
  companionHiddenByFilter: boolean;
  selectedGroups: PlannerCourseGroup[];
  selectedLt: PlannerCourseGroup | null;
  selectedTh: PlannerCourseGroup | null;
  selectedSingles: PlannerCourseGroup[];
  /** Explicit status derived from full plan + full catalog (never solely from filtered view). */
  hasConflict: boolean;
  missingRole: 'lt' | 'th' | null;
  /** Suggested missing companion groups from full catalog for 1-tap "+ Chọn kèm" inside card. */
  missingCompanionSuggestions: PlannerCourseGroup[];
  /** Distinguishes "Đã đủ nhóm" (complete LT+TH) vs "Đã chọn" (standalone course) per G.5.1. */
  completionBadge: 'none' | 'conflict' | 'missing_th' | 'missing_lt' | 'complete_pair' | 'selected_single';
  ltClusters: ManualLtCluster[];
  standaloneGroups: PlannerCourseGroup[];
  /** Group IDs matching an exact or near-exact groupCode search query for highlight & auto-expand. */
  matchedGroupIds: string[];
}

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

/**
 * Groups filtered manual rows into course cards while preserving full LT+TH relationships
 * from `fullCatalog` (so filtering or pagination NEVER cuts an LT/TH pair in half or falsely
 * reports a missing companion — Part G.5.2 & UI14).
 */
export function groupManualCoursesForCards(params: {
  filteredGroups: PlannerCourseGroup[];
  fullCatalog: PlannerCourseGroup[];
  structureMap: Map<string, CourseGroupStructureInfo>;
  activePlanGroups: PlannerCourseGroup[];
  evaluateRowStatus: (g: PlannerCourseGroup) => ManualRowStatusSummary;
  searchQuery?: string;
}): ManualCourseCardModel[] {
  const {
    filteredGroups,
    fullCatalog,
    structureMap,
    activePlanGroups,
    evaluateRowStatus,
    searchQuery = '',
  } = params;

  const normalizedQuery = normalizeToken(searchQuery);
  const fullByCourse = new Map<string, PlannerCourseGroup[]>();
  const fullById = new Map<string, PlannerCourseGroup>();
  for (const g of fullCatalog) {
    fullById.set(g.id, g);
    const list = fullByCourse.get(g.courseCode) ?? [];
    list.push(g);
    fullByCourse.set(g.courseCode, list);
  }

  const filteredByCourse = new Map<string, PlannerCourseGroup[]>();
  const courseOrder: string[] = [];
  for (const g of filteredGroups) {
    if (!filteredByCourse.has(g.courseCode)) {
      filteredByCourse.set(g.courseCode, []);
      courseOrder.push(g.courseCode);
    }
    filteredByCourse.get(g.courseCode)!.push(g);
  }

  const activeByCourse = new Map<string, PlannerCourseGroup[]>();
  for (const g of activePlanGroups) {
    const list = activeByCourse.get(g.courseCode) ?? [];
    list.push(g);
    activeByCourse.set(g.courseCode, list);
  }

  const cards: ManualCourseCardModel[] = [];

  for (const courseCode of courseOrder) {
    const visibleGroups = filteredByCourse.get(courseCode) ?? [];
    const visibleIdSet = new Set(visibleGroups.map((g) => g.id));
    const catalogGroups = fullByCourse.get(courseCode) ?? visibleGroups;
    const first = catalogGroups[0] ?? visibleGroups[0];
    if (!first) continue;

    const hasSplitLtTh = catalogGroups.some((g) => {
      const info = structureMap.get(g.id);
      return Boolean(info?.courseHasSplitLtTh || info?.role === 'lt' || info?.role === 'th');
    });

    const selectedGroups = activeByCourse.get(courseCode) ?? [];
    let selectedLt: PlannerCourseGroup | null = null;
    let selectedTh: PlannerCourseGroup | null = null;
    const selectedSingles: PlannerCourseGroup[] = [];

    for (const sg of selectedGroups) {
      const role = structureMap.get(sg.id)?.role ?? 'single';
      if (role === 'lt') selectedLt = sg;
      else if (role === 'th') selectedTh = sg;
      else selectedSingles.push(sg);
    }

    // Evaluate conflicts across ALL selected groups of this course (even if hidden by filter!)
    let hasConflict = false;
    for (const sg of selectedGroups) {
      const st = evaluateRowStatus(sg);
      if (st.directConflicts.length > 0) {
        hasConflict = true;
        break;
      }
    }

    // Determine missing companion strictly from FULL catalog structure (never from filtered list!)
    let missingRole: 'lt' | 'th' | null = null;
    const missingCompanionSuggestions: PlannerCourseGroup[] = [];
    let companionHiddenByFilter = false;

    if (selectedLt && !selectedTh) {
      const ltInfo = structureMap.get(selectedLt.id);
      const childIds = ltInfo?.childGroupIds ?? [];
      if (childIds.length > 0) {
        missingRole = 'th';
        for (const cid of childIds) {
          const cg = fullById.get(cid);
          if (cg) {
            missingCompanionSuggestions.push(cg);
            if (!visibleIdSet.has(cg.id)) companionHiddenByFilter = true;
          }
        }
      }
    } else if (selectedTh && !selectedLt) {
      const thInfo = structureMap.get(selectedTh.id);
      if (thInfo?.parentGroupId) {
        const parent = fullById.get(thInfo.parentGroupId);
        if (parent) {
          missingRole = 'lt';
          missingCompanionSuggestions.push(parent);
          if (!visibleIdSet.has(parent.id)) companionHiddenByFilter = true;
        }
      }
    } else if (selectedLt && selectedTh) {
      const thInfo = structureMap.get(selectedTh.id);
      if (thInfo?.parentGroupId && thInfo.parentGroupId !== selectedLt.id) {
        missingRole = 'th';
      }
    }

    let completionBadge: ManualCourseCardModel['completionBadge'] = 'none';
    if (selectedGroups.length > 0) {
      if (hasConflict) completionBadge = 'conflict';
      else if (missingRole === 'th') completionBadge = 'missing_th';
      else if (missingRole === 'lt') completionBadge = 'missing_lt';
      else if (hasSplitLtTh && selectedLt && selectedTh) completionBadge = 'complete_pair';
      else completionBadge = 'selected_single';
    }

    // Build LT+TH clusters & standalone groups cleanly
    const ltClusters: ManualLtCluster[] = [];
    const standaloneGroups: PlannerCourseGroup[] = [];
    const consumedIds = new Set<string>();

    // First, iterate catalog LT groups in order so parent->child order is always deterministic
    const catalogLts = catalogGroups.filter((g) => structureMap.get(g.id)?.role === 'lt');
    for (const lt of catalogLts) {
      const ltInfo = structureMap.get(lt.id);
      const allChildGroups = (ltInfo?.childGroupIds ?? [])
        .map((cid) => fullById.get(cid))
        .filter((cg): cg is PlannerCourseGroup => Boolean(cg));
      const visibleChildren = allChildGroups.filter((cg) => visibleIdSet.has(cg.id));
      const ltVisible = visibleIdSet.has(lt.id);

      if (!ltVisible && visibleChildren.length === 0) continue;

      if (ltVisible) consumedIds.add(lt.id);
      for (const vc of visibleChildren) consumedIds.add(vc.id);

      if (!ltVisible && visibleChildren.length > 0) {
        companionHiddenByFilter = true;
      }

      ltClusters.push({
        clusterKey: `lt:${lt.id}`,
        ltGroup: ltVisible ? lt : null,
        hiddenLtGroup: ltVisible ? null : lt,
        thGroups: visibleChildren,
        totalThInCatalog: allChildGroups.length,
        hiddenThCount: Math.max(0, allChildGroups.length - visibleChildren.length),
      });
    }

    // Any remaining visible groups: orphan THs (no parent LT in catalog) vs true standalone single groups
    const orphanThs: PlannerCourseGroup[] = [];
    for (const g of visibleGroups) {
      if (consumedIds.has(g.id)) continue;
      const role = structureMap.get(g.id)?.role ?? 'single';
      if (role === 'th') {
        orphanThs.push(g);
      } else {
        standaloneGroups.push(g);
      }
      consumedIds.add(g.id);
    }

    if (orphanThs.length > 0) {
      ltClusters.push({
        clusterKey: `orphan:${courseCode}`,
        ltGroup: null,
        hiddenLtGroup: null,
        thGroups: orphanThs,
        totalThInCatalog: orphanThs.length,
        hiddenThCount: 0,
      });
    }

    // Identify exact/strong groupCode search matches so Cards can highlight & auto-open them (G.5.1)
    const matchedGroupIds = normalizedQuery
      ? visibleGroups
          .filter((g) => normalizeToken(g.groupCode).includes(normalizedQuery))
          .map((g) => g.id)
      : [];

    cards.push({
      courseCode,
      courseName: first.courseName,
      credits: first.credits,
      hasSplitLtTh,
      totalGroupsInCatalog: catalogGroups.length,
      visibleGroupsCount: visibleGroups.length,
      hiddenGroupsCount: Math.max(0, catalogGroups.length - visibleGroups.length),
      companionHiddenByFilter,
      selectedGroups,
      selectedLt,
      selectedTh,
      selectedSingles,
      hasConflict,
      missingRole,
      missingCompanionSuggestions,
      completionBadge,
      ltClusters,
      standaloneGroups,
      matchedGroupIds,
    });
  }

  return cards;
}

/**
 * Picks which course card (if any) should start expanded on first entry to Cards view (G.5.1):
 * 1. Exact group-code search match(es)
 * 2. First course with an incomplete (in-progress) selection (missing LT/TH or conflict)
 */
export function getInitialAutoExpandedCourses(cards: ManualCourseCardModel[]): string[] {
  const exactMatched = cards.filter((c) => c.matchedGroupIds.length > 0).map((c) => c.courseCode);
  if (exactMatched.length > 0) return exactMatched;

  const firstIncomplete = cards.find(
    (c) => c.missingRole !== null || c.hasConflict,
  );
  if (firstIncomplete) return [firstIncomplete.courseCode];

  return [];
}
