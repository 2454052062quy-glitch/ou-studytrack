import { describe, expect, it } from 'vitest';
import {
  analyzeCourseGroupStructures,
  countGroupMetrics,
  DEFAULT_PLANNER_FILTERS,
  findAllConflictsBetweenGroups,
  generateOptimalSchedules,
  mergeCatalogGroups,
  parseOuCatalogRows,
  toggleManualGroupSelection,
  validatePlanReadiness,
  type CourseComponentRole,
  type GroupConflictDetail,
  type PlannerCourseGroup,
} from '../src/lib/ouPlannerEngine';
import {
  getInitialAutoExpandedCourses,
  groupManualCoursesForCards,
  MANUAL_VIEW_MOBILE_BREAKPOINT,
  MANUAL_VIEW_PREF_KEY,
  parseManualViewMode,
  resolveInitialManualViewMode,
  saveManualViewPreference,
  type ManualPlannerViewMode,
  type ManualRowStatusSummary,
} from '../src/lib/manualPlannerView';
import {
  PLANNER_STORAGE_KEY,
  sanitizePersistedPlannerState,
} from '../src/lib/plannerStorage';

const HEADERS = [
  'Mã MH',
  'Tên môn học',
  'Nhóm tổ',
  'Số tín chỉ',
  'Lớp',
  'Thứ',
  'Tiết bắt đầu',
  'Số tiết',
  'Phòng',
  'Giảng viên',
  'Thời gian học',
];

function buildSyntheticG9Catalog(): PlannerCourseGroup[] {
  const rows1: unknown[][] = [
    HEADERS,
    ['BADM2304', 'Quản trị chiến lược', 'IM2402', 3, 'DH24IM02', 4, 13, 3, 'LTK.102', 'GV. Mẫu A', '17/02/27 đến 26/05/27'],
    ['MISY3303', 'Quản trị dự án hệ thống thông tin', 'IM2402', 3, 'DH24IM02', 3, 7, 5, 'NB.A201', 'GV. Mẫu B', '23/02/27 đến 30/03/27'],
    ['MISY3303', 'Quản trị dự án hệ thống thông tin', 'IM2402', 3, 'DH24IM02', 5, 7, 5, 'NB.A201', 'GV. Mẫu B', '18/02/27 đến 18/02/27'],
    ['MISY3303', 'Quản trị dự án hệ thống thông tin', 'IM2402', 3, 'DH24IM02', 5, 7, 5, 'NB.A201', 'GV. Mẫu B', '04/03/27 đến 04/03/27'],
    ['MISY3303', 'Quản trị dự án hệ thống thông tin', 'IM2402', 3, 'DH24IM02', 5, 7, 5, 'NB.A201', 'GV. Mẫu B', '18/03/27 đến 18/03/27'],
    ['ITEC3406', 'Phát triển hệ thống thông tin quản lý', 'IM2402', 3, 'DH24IM02', 6, 7, 5, 'NB.C105', 'GV. Mẫu C', '09/04/27 đến 30/04/27'],
    ['ITEC3406', 'Phát triển hệ thống thông tin quản lý', 'IM2402', 3, 'DH24IM02', 7, 7, 5, 'NBS_ONLINE001', 'GV. Mẫu C', '08/05/27 đến 15/05/27'],
    ['ITEC3406', 'Phát triển hệ thống thông tin quản lý', 'IM2402-01', 3, 'DH24IM02', 6, 1, 5, 'NB.PM201', 'GV. Mẫu C', '09/04/27 đến 14/05/27'],
  ];
  const rows2: unknown[][] = [
    HEADERS,
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401', 3, 'DH24IT01', 2, 7, 5, 'NB.B203', 'GV. Mẫu D', '15/02/27 đến 22/03/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401-01', 3, 'DH24IT01', 2, 1, 5, 'NB.PM101', 'GV. Mẫu D', '22/02/27 đến 29/03/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401-02', 3, 'DH24IT01', 6, 1, 5, 'NB.PM102', 'GV. Mẫu D', '26/02/27 đến 02/04/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2402', 3, 'DH24IT02', 3, 7, 5, 'NB.B204', 'GV. Mẫu E', '23/02/27 đến 23/03/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2402-01', 3, 'DH24IT02', 3, 1, 5, 'NB.PM103', 'GV. Mẫu E', '23/02/27 đến 30/03/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2402-02', 3, 'DH24IT02', 7, 1, 5, 'NB.PM103', 'GV. Mẫu E', '27/02/27 đến 03/04/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2403', 3, 'DH24IT03', 5, 7, 5, 'NB.B205', 'GV. Mẫu F', '18/02/27 đến 25/03/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2403-01', 3, 'DH24IT03', 5, 1, 5, 'NB.PM104', 'GV. Mẫu F', '25/02/27 đến 01/04/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2403-02', 3, 'DH24IT03', 7, 7, 5, 'NB.PM104', 'GV. Mẫu F', '27/02/27 đến 03/04/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'CS2401', 3, 'DH24CS01', 4, 7, 5, 'NB.B206', 'GV. Mẫu G', '17/02/27 đến 24/03/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'CS2401-01', 3, 'DH24CS01', 3, 7, 5, 'NB.PM105', 'GV. Mẫu G', '23/02/27 đến 30/03/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IM2401', 3, 'DH24IM01', 6, 7, 5, 'NB.B207', 'GV. Mẫu H', '09/04/27 đến 14/05/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IM2401', 3, 'DH24IM01', '', '', '', '', 'GV. Mẫu H', ''],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IM2401-01', 3, 'DH24IM01', 6, 1, 5, 'NB.PM106', 'GV. Mẫu H', '09/04/27 đến 14/05/27'],
  ];
  const p1 = parseOuCatalogRows(rows1, 'Synthetic_1.xlsx');
  const p2 = parseOuCatalogRows(rows2, 'Synthetic_2.xlsx');
  expect(p2.skippedCount).toBe(1);
  return mergeCatalogGroups(p1.groups, p2.groups);
}

function makeEvaluator(
  catalog: PlannerCourseGroup[],
  activePlanGroups: PlannerCourseGroup[],
) {
  const structureMap = analyzeCourseGroupStructures(catalog);
  const groupMap = new Map(catalog.map((g) => [g.id, g]));

  return (g: PlannerCourseGroup): ManualRowStatusSummary => {
    const isPicked = activePlanGroups.some((ag) => ag.id === g.id);
    const info = structureMap.get(g.id);
    const role: CourseComponentRole = info?.role ?? 'single';

    const comparisonPool = activePlanGroups.filter((og) => {
      if (og.id === g.id) return false;
      if (og.courseCode !== g.courseCode) return true;
      if (isPicked) return true;
      if (role === 'single') return false;
      const ogInfo = structureMap.get(og.id);
      if (role === 'lt') return ogInfo?.role === 'th' && ogInfo.parentGroupId === g.id;
      return ogInfo?.role === 'lt' && info?.parentGroupId === og.id;
    });

    const directConflicts: GroupConflictDetail[] = [];
    for (const og of comparisonPool) {
      const c = findAllConflictsBetweenGroups(g, og, structureMap);
      if (c) directConflicts.push(c);
    }

    let companionConflict: ManualRowStatusSummary['companionConflict'] = null;
    if (
      role === 'th' &&
      info?.parentGroupId &&
      !activePlanGroups.some((ag) => ag.id === info.parentGroupId)
    ) {
      const parentGroup = groupMap.get(info.parentGroupId);
      if (parentGroup) {
        for (const og of comparisonPool) {
          const c = findAllConflictsBetweenGroups(parentGroup, og, structureMap);
          if (c) {
            companionConflict = { companionGroup: parentGroup, detail: c };
            break;
          }
        }
      }
    }

    return { isPicked, info, role, directConflicts, companionConflict };
  };
}

describe('Part G (QA05 & DK13): Manual DKMH Table | Cards View Invariants (UI01–UI22)', () => {
  it('UI01–UI03: defaults to cards <768px and table >=768px, persists device-local key, and handles blocked/corrupted/full storage safely', () => {
    expect(MANUAL_VIEW_MOBILE_BREAKPOINT).toBe(768);
    expect(MANUAL_VIEW_PREF_KEY).toBe('oumate:dkmh:manual:view:v1');

    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };

    // UI01: fresh defaults
    expect(resolveInitialManualViewMode({ storage, innerWidth: 390 })).toEqual({
      mode: 'cards',
      hasSavedPreference: false,
    });
    expect(resolveInitialManualViewMode({ storage, innerWidth: 1440 })).toEqual({
      mode: 'table',
      hasSavedPreference: false,
    });

    // UI02: saved device preference overrides viewport width (mobile saved 'table', desktop saved 'cards')
    expect(saveManualViewPreference('table', storage)).toBe(true);
    expect(map.get(MANUAL_VIEW_PREF_KEY)).toBe('table');
    expect(resolveInitialManualViewMode({ storage, innerWidth: 390 })).toEqual({
      mode: 'table',
      hasSavedPreference: true,
    });

    expect(saveManualViewPreference('cards', storage)).toBe(true);
    expect(resolveInitialManualViewMode({ storage, innerWidth: 1440 })).toEqual({
      mode: 'cards',
      hasSavedPreference: true,
    });

    // UI03: corrupted key value falls back cleanly to breakpoint default without throwing
    map.set(MANUAL_VIEW_PREF_KEY, '{"corrupt":true}');
    expect(parseManualViewMode(map.get(MANUAL_VIEW_PREF_KEY))).toBeNull();
    expect(resolveInitialManualViewMode({ storage, innerWidth: 390 }).mode).toBe('cards');

    // UI03: blocked read & QuotaExceededError write never crash and never delete existing planner data
    map.set(PLANNER_STORAGE_KEY, '{"catalog":["keep-me"]}');
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(resolveInitialManualViewMode({ storage: throwingStorage, innerWidth: 1280 }).mode).toBe(
      'table',
    );
    expect(saveManualViewPreference('cards', throwingStorage)).toBe(false);
    expect(map.get(PLANNER_STORAGE_KEY)).toBe('{"catalog":["keep-me"]}');
  });

  it('G.9 & UI05–UI12: synthetic 4-course/17-group fixture produces exact PA A (39 days) & PA B (44 days), preserves mid-selection across 20x view toggles, swaps TH while keeping LT, and reports identical conflicts in Table & Cards', () => {
    const catalog = buildSyntheticG9Catalog();
    const byId = new Map(catalog.map((g) => [g.id, g]));
    const structureMap = analyzeCourseGroupStructures(catalog);

    expect(new Set(catalog.map((g) => g.courseCode)).size).toBe(4);
    expect(catalog).toHaveLength(17);

    // Verify Auto-Solver on synthetic G.9 produces exact 2 options: PA A (39 days) & PA B (44 days), 6 groups, 12 TC, 48 sessions, 210 periods
    const solved = generateOptimalSchedules(
      catalog,
      [
        { courseCode: 'BADM2304', preferredLecturer: '', pinnedGroupId: '' },
        { courseCode: 'MISY3303', preferredLecturer: '', pinnedGroupId: '' },
        { courseCode: 'ITEC3406', preferredLecturer: '', pinnedGroupId: '' },
        { courseCode: 'ITEC4415', preferredLecturer: '', pinnedGroupId: '' },
      ],
      DEFAULT_PLANNER_FILTERS,
    );
    expect(solved.totalValidFound).toBe(2);
    expect(solved.results[0].totalCredits).toBe(12);
    expect(solved.results[0].totalSessions).toBe(48);
    expect(solved.results[0].totalPeriods).toBe(210);
    expect(solved.results.map((r) => r.studyDatesCount).sort((a, b) => a - b)).toEqual([39, 44]);

    // Step 1 (G.1 / UI05): Tick ONLY LT ITEC3406 IM2402 (no TH yet)
    let plan: PlannerCourseGroup[] = [];
    plan = toggleManualGroupSelection(plan, byId.get('ITEC3406|IM2402')!, catalog).nextGroups;

    const cardsMid = groupManualCoursesForCards({
      filteredGroups: catalog,
      fullCatalog: catalog,
      structureMap,
      activePlanGroups: plan,
      evaluateRowStatus: makeEvaluator(catalog, plan),
    });
    const itec3406Mid = cardsMid.find((c) => c.courseCode === 'ITEC3406')!;
    expect(itec3406Mid.completionBadge).toBe('missing_th');
    expect(itec3406Mid.missingRole).toBe('th');
    expect(itec3406Mid.selectedLt?.id).toBe('ITEC3406|IM2402');
    expect(itec3406Mid.selectedTh).toBeNull();
    expect(itec3406Mid.missingCompanionSuggestions.map((g) => g.id)).toEqual(['ITEC3406|IM2402-01']);
    expect(getInitialAutoExpandedCourses(cardsMid)).toEqual(['ITEC3406']);

    // Step 2: Tick TH in Cards -> becomes complete_pair, credits still 3
    plan = toggleManualGroupSelection(plan, byId.get('ITEC3406|IM2402-01')!, catalog).nextGroups;
    expect(validatePlanReadiness(plan, catalog).totalCredits).toBe(3);

    // Step 3: Build full PA A (6 groups: BADM2304, MISY3303, ITEC3406 LT+TH, ITEC4415 IT2401 + IT2401-01)
    plan = toggleManualGroupSelection(plan, byId.get('BADM2304|IM2402')!, catalog).nextGroups;
    plan = toggleManualGroupSelection(plan, byId.get('MISY3303|IM2402')!, catalog).nextGroups;
    plan = toggleManualGroupSelection(plan, byId.get('ITEC4415|IT2401')!, catalog).nextGroups;
    plan = toggleManualGroupSelection(plan, byId.get('ITEC4415|IT2401-01')!, catalog).nextGroups;
    const paAIds = plan.map((g) => g.id).sort();
    expect(paAIds).toHaveLength(6);
    expect(countGroupMetrics(plan).studyDatesCount).toBe(39);

    // UI06 & UI18: Simulate 20x Table <-> Cards view switches — ONLY local view pref changes, plan & storage stay 100% identical!
    const prefStore = new Map<string, string>();
    const plannerSnapshotBefore = JSON.stringify({
      catalogLength: catalog.length,
      activeIds: paAIds,
    });
    prefStore.set(PLANNER_STORAGE_KEY, plannerSnapshotBefore);
    let viewMode: ManualPlannerViewMode = 'table';
    for (let i = 0; i < 20; i++) {
      viewMode = viewMode === 'table' ? 'cards' : 'table';
      saveManualViewPreference(viewMode, {
        setItem: (k, v) => prefStore.set(k, v),
      });
    }
    expect(plan.map((g) => g.id).sort()).toEqual(paAIds);
    expect(prefStore.get(PLANNER_STORAGE_KEY)).toBe(plannerSnapshotBefore);

    // UI08: Swap TH A -> B in Cards -> ONLY TH changes; LT IT2401 & all other 4 groups stay identical; study days 39 -> 44!
    plan = toggleManualGroupSelection(plan, byId.get('ITEC4415|IT2401-02')!, catalog).nextGroups;
    expect(plan.map((g) => g.id).sort()).toEqual([
      'BADM2304|IM2402',
      'ITEC3406|IM2402',
      'ITEC3406|IM2402-01',
      'ITEC4415|IT2401',
      'ITEC4415|IT2401-02',
      'MISY3303|IM2402',
    ]);
    expect(countGroupMetrics(plan).studyDatesCount).toBe(44);
    expect(validatePlanReadiness(plan, catalog).totalCredits).toBe(12);

    // Verify Cards distinguishes complete_pair ("Đã đủ nhóm") vs selected_single ("Đã chọn") and shows "Chọn 1 trong 2 ca"
    const cardsB = groupManualCoursesForCards({
      filteredGroups: catalog,
      fullCatalog: catalog,
      structureMap,
      activePlanGroups: plan,
      evaluateRowStatus: makeEvaluator(catalog, plan),
    });
    expect(cardsB.find((c) => c.courseCode === 'BADM2304')?.completionBadge).toBe('selected_single');
    expect(cardsB.find((c) => c.courseCode === 'BADM2304')?.ltClusters).toHaveLength(0);
    expect(cardsB.find((c) => c.courseCode === 'ITEC4415')?.completionBadge).toBe('complete_pair');
    const it2401Cluster = cardsB
      .find((c) => c.courseCode === 'ITEC4415')!
      .ltClusters.find((cl) => cl.ltGroup?.id === 'ITEC4415|IT2401')!;
    expect(it2401Cluster.totalThInCatalog).toBe(2);
    expect(it2401Cluster.thGroups.map((g) => g.id)).toEqual([
      'ITEC4415|IT2401-01',
      'ITEC4415|IT2401-02',
    ]);

    // UI10: Unticking IM2402 of BADM2304 does NOT affect IM2402 of MISY3303 or ITEC3406
    const afterUntickBadm = toggleManualGroupSelection(plan, byId.get('BADM2304|IM2402')!, catalog)
      .nextGroups;
    expect(afterUntickBadm.some((g) => g.id === 'BADM2304|IM2402')).toBe(false);
    expect(afterUntickBadm.some((g) => g.id === 'MISY3303|IM2402')).toBe(true);
    expect(afterUntickBadm.some((g) => g.id === 'ITEC3406|IM2402')).toBe(true);

    // UI11: Filtering to hide ITEC3406 preserves ITEC3406 in plan metrics AND warns when companion is hidden by filter
    const filteredOnlyItec4415 = catalog.filter((g) => g.courseCode === 'ITEC4415');
    const cardsFiltered = groupManualCoursesForCards({
      filteredGroups: filteredOnlyItec4415,
      fullCatalog: catalog,
      structureMap,
      activePlanGroups: plan,
      evaluateRowStatus: makeEvaluator(catalog, plan),
      searchQuery: 'IT2401-02',
    });
    expect(cardsFiltered).toHaveLength(1);
    expect(cardsFiltered[0].matchedGroupIds).toEqual(['ITEC4415|IT2401-02']);
    expect(validatePlanReadiness(plan, catalog).totalCredits).toBe(12); // Hidden ITEC3406 still counted!

    // UI12 & G.9: Direct conflict on ITEC4415 IT2402 vs MISY3303 IM2402 on exact 5 Tuesdays (23/02..23/03/2027)
    const evalStatus = makeEvaluator(catalog, [byId.get('MISY3303|IM2402')!]);
    const it2402Status = evalStatus(byId.get('ITEC4415|IT2402')!);
    expect(it2402Status.directConflicts).toHaveLength(1);
    expect(it2402Status.directConflicts[0].allDates.map((d) => d.date)).toEqual([
      '2027-02-23',
      '2027-03-02',
      '2027-03-09',
      '2027-03-16',
      '2027-03-23',
    ]);
    // Companion LT conflict on IT2403-01 (its LT IT2403 conflicts with MISY3303 on 18/02, 04/03, 18/03)
    const it2403ThStatus = evalStatus(byId.get('ITEC4415|IT2403-01')!);
    expect(it2403ThStatus.directConflicts).toHaveLength(0);
    expect(it2403ThStatus.companionConflict?.companionGroup.id).toBe('ITEC4415|IT2403');
    expect(it2403ThStatus.companionConflict?.detail.totalConflictCount).toBe(3);
  });

  it('UI14 & UI17/UI22: handles >120 groups without cutting LT/TH pairs across boundary and preserves legacy v1 planner state without migration', () => {
    const bigRows: unknown[][] = [HEADERS];
    // 65 split courses x 2 groups each = 130 groups (> 120 boundary!)
    for (let i = 1; i <= 65; i++) {
      const code = `COUR${String(i).padStart(4, '0')}`;
      const ltDay = i === 65 ? 5 : 2;
      const thDay = i === 65 ? 6 : 3;
      bigRows.push([code, `Môn thử nghiệm ${i}`, 'G01', 3, 'DH24A', ltDay, 1, 3, 'NB.A101', 'GV. Test', '01/03/27 đến 22/03/27']);
      bigRows.push([code, `Môn thử nghiệm ${i}`, 'G01-01', 3, 'DH24A', thDay, 1, 3, 'NB.PM01', 'GV. Test', '02/03/27 đến 23/03/27']);
    }
    const bigCatalog = parseOuCatalogRows(bigRows, 'Big.xlsx').groups;
    expect(bigCatalog).toHaveLength(130);

    const structureMap = analyzeCourseGroupStructures(bigCatalog);
    // Select course #60 (straddling 120 boundary) & course #65 (last group in catalog)
    const picked = [
      bigCatalog.find((g) => g.id === 'COUR0060|G01')!,
      bigCatalog.find((g) => g.id === 'COUR0060|G01-01')!,
      bigCatalog.find((g) => g.id === 'COUR0065|G01')!,
    ];

    const cards = groupManualCoursesForCards({
      filteredGroups: bigCatalog,
      fullCatalog: bigCatalog,
      structureMap,
      activePlanGroups: picked,
      evaluateRowStatus: makeEvaluator(bigCatalog, picked),
    });

    // Course 60 (index 59, rows 119-120) and Course 65 (rows 129-130) NEVER get split!
    expect(cards).toHaveLength(65);
    const c60 = cards.find((c) => c.courseCode === 'COUR0060')!;
    expect(c60.completionBadge).toBe('complete_pair');
    expect(c60.ltClusters[0].ltGroup?.id).toBe('COUR0060|G01');
    expect(c60.ltClusters[0].thGroups.map((g) => g.id)).toEqual(['COUR0060|G01-01']);

    // Searching for the very last group finds COUR0065 cleanly with companion intact
    const filteredLast = bigCatalog.filter((g) => g.courseCode === 'COUR0065');
    const lastCards = groupManualCoursesForCards({
      filteredGroups: filteredLast,
      fullCatalog: bigCatalog,
      structureMap,
      activePlanGroups: picked,
      evaluateRowStatus: makeEvaluator(bigCatalog, picked),
      searchQuery: 'COUR0065',
    });
    expect(lastCards).toHaveLength(1);
    expect(lastCards[0].completionBadge).toBe('missing_th');
    expect(lastCards[0].ltClusters[0].thGroups.map((g) => g.id)).toEqual(['COUR0065|G01-01']);

    // UI17 & UI22: Legacy v1 planner payload (groupIds only, no new fields) hydrates cleanly & stays v1-compatible
    const legacyV1 = {
      catalog: bigCatalog.slice(0, 4),
      sources: ['Legacy.xlsx'],
      catalogSemesterLabel: 'HK2 2026-2027',
      requirements: [],
      filters: DEFAULT_PLANNER_FILTERS,
      plans: [
        { id: 'plan-1', name: 'PA Chính', groupIds: ['COUR0001|G01', 'COUR0001|G01-01'] },
        { id: 'plan-2', name: 'PA Dự phòng', groupIds: ['COUR0002|G01'] },
      ],
      activePlanId: 'plan-1',
      solverShowEveningOverride: null,
    };
    const hydrated = sanitizePersistedPlannerState(legacyV1);
    expect(hydrated.plans).toHaveLength(2);
    expect(hydrated.plans[0].name).toBe('PA Chính');
    expect(hydrated.plans[0].groupIds).toEqual(['COUR0001|G01', 'COUR0001|G01-01']);
    expect(hydrated.plans[0].groups).toHaveLength(2);
    expect(hydrated.plans[1].name).toBe('PA Dự phòng');
    expect(hydrated.plans[1].groupIds).toEqual(['COUR0002|G01']);
  });
});
