import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import readXlsxFile from 'read-excel-file/node';
import type { GradeRecord } from '../src/types/models';
import {
  analyzeCatalogMerge,
  analyzeCourseGroupStructures,
  buildCourseGradeAdvisoryMap,
  buildCourseRegistrationUnits,
  countGroupMetrics,
  DEFAULT_PLANNER_FILTERS,
  generateOptimalSchedules,
  mergeCatalogGroups,
  parseOuCatalogRows,
  toggleManualGroupSelection,
  validatePlanReadiness,
  type PlannerCourseGroup,
} from '../src/lib/ouPlannerEngine';

const REAL_FILE_1 =
  process.env.DKMH_FILE_1 || '/Users/nphm_206/Downloads/Export_TKB (1).xlsx';
const REAL_FILE_2 =
  process.env.DKMH_FILE_2 || '/Users/nphm_206/Downloads/Export_TKB (2).xlsx';

async function readNodeXlsxRows(filePath: string): Promise<unknown[][]> {
  const sheets = await readXlsxFile(filePath);
  // read-excel-file/node v8 returns [{ sheet, data }] or raw rows in older versions
  if (
    Array.isArray(sheets) &&
    sheets.length > 0 &&
    sheets[0] &&
    typeof sheets[0] === 'object' &&
    !Array.isArray(sheets[0]) &&
    'data' in sheets[0]
  ) {
    return (sheets[0] as { data: unknown[][] }).data;
  }
  return sheets as unknown as unknown[][];
}

function makeGrade(overrides: Partial<GradeRecord>): GradeRecord {
  return {
    id: overrides.id ?? `g-${Math.random().toString(36).slice(2)}`,
    semesterName: overrides.semesterName ?? 'Học kỳ 1 - Năm học 2025 - 2026',
    semesterOrder: overrides.semesterOrder ?? 20251,
    courseCode: overrides.courseCode ?? 'ITEC4415',
    groupCode: overrides.groupCode ?? 'IT2401',
    courseName: overrides.courseName ?? 'Kiểm thử phần mềm',
    credits: overrides.credits ?? 3,
    processScore: overrides.processScore ?? null,
    examScore: overrides.examScore ?? null,
    score10: overrides.score10 ?? 0,
    score4: overrides.score4 ?? 0,
    letterGrade: overrides.letterGrade ?? 'F',
    isExempt: overrides.isExempt ?? false,
    isExcludedFromGpa: overrides.isExcludedFromGpa ?? false,
    inProgress: overrides.inProgress ?? false,
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

describe('OUMate Xếp ĐKMH QA Regression (DK01–DK12 & Generic OU LT+TH)', () => {
  const hasRealFixtures = fs.existsSync(REAL_FILE_1) && fs.existsSync(REAL_FILE_2);

  it.skipIf(!hasRealFixtures)(
    'DK01 & DK12 (Real Excel fixtures): yields exact 4 courses, 17 groups, 114 group-dates and EXACTLY 2 valid options (6 groups, 12 TC, 48 sessions, 210 periods)',
    async () => {
      const rows1 = await readNodeXlsxRows(REAL_FILE_1);
      const rows2 = await readNodeXlsxRows(REAL_FILE_2);

      const parsed1 = parseOuCatalogRows(rows1, 'Export_TKB (1).xlsx');
      const parsed2 = parseOuCatalogRows(rows2, 'Export_TKB (2).xlsx');

      // DK12: Row 21 of Export_TKB (2).xlsx has blank schedule -> skipped with reason, IM2401 valid rows preserved!
      expect(parsed1.groups).toHaveLength(4);
      expect(parsed1.skippedCount).toBe(0);
      expect(parsed2.groups).toHaveLength(13);
      expect(parsed2.skippedCount).toBe(1);
      expect(parsed2.skippedRows[0]).toMatchObject({
        rowNumber: 21,
        courseCode: 'ITEC4415',
        groupCode: 'IM2401',
      });
      const im2401 = parsed2.groups.find((g) => g.id === 'ITEC4415|IM2401')!;
      expect(Object.keys(im2401.dateMasks)).toHaveLength(6);

      // Merging in both orders and re-importing duplicates yields identical 4 courses, 17 groups, 114 group-date entries
      const merged12 = mergeCatalogGroups(parsed1.groups, parsed2.groups);
      const merged21 = mergeCatalogGroups(parsed2.groups, parsed1.groups);
      const mergedDup = mergeCatalogGroups(merged12, parsed1.groups);

      for (const catalog of [merged12, merged21, mergedDup]) {
        expect(new Set(catalog.map((g) => g.courseCode)).size).toBe(4);
        expect(catalog).toHaveLength(17);
        const totalGroupDates = catalog.reduce(
          (sum, g) => sum + Object.keys(g.dateMasks).length,
          0,
        );
        expect(totalGroupDates).toBe(114);
      }

      // Merging Export_TKB (2) into Export_TKB (1) in same semester triggers NO false merge warnings
      const normalMergeCheck = analyzeCatalogMerge(parsed1.groups, parsed2.groups);
      expect(normalMergeCheck.hasIssues).toBe(false);

      // Verify LT+TH registration units: ITEC3406 -> 1 pair, ITEC4415 -> 8 pairs
      const itec3406Units = buildCourseRegistrationUnits(merged12, 'ITEC3406');
      expect(itec3406Units.hasSplitLtTh).toBe(true);
      expect(itec3406Units.units).toHaveLength(1);

      const itec4415Units = buildCourseRegistrationUnits(merged12, 'ITEC4415');
      expect(itec4415Units.hasSplitLtTh).toBe(true);
      expect(itec4415Units.units).toHaveLength(8);

      // DK01: Solve 4 courses, no pins -> EXACTLY 2 valid options!
      const reqs = [
        { courseCode: 'BADM2304', preferredLecturer: '', pinnedGroupId: '' },
        { courseCode: 'MISY3303', preferredLecturer: '', pinnedGroupId: '' },
        { courseCode: 'ITEC3406', preferredLecturer: '', pinnedGroupId: '' },
        { courseCode: 'ITEC4415', preferredLecturer: '', pinnedGroupId: '' },
      ];
      const solved = generateOptimalSchedules(merged12, reqs, DEFAULT_PLANNER_FILTERS);

      expect(solved.hint).toBeNull();
      expect(solved.totalValidFound).toBe(2);
      expect(solved.results).toHaveLength(2);

      // Option A (IT2401-01, 39 study days) & Option B (IT2401-02, 44 study days)
      const [optA, optB] = solved.results;

      expect(optA.courseCount).toBe(4);
      expect(optA.groupCount).toBe(6);
      expect(optA.groups).toHaveLength(6);
      expect(optA.totalCredits).toBe(12);
      expect(optA.totalSessions).toBe(48);
      expect(optA.totalPeriods).toBe(210);
      expect(optA.studyDatesCount).toBe(39);
      expect(optA.eveningSessionCount).toBe(15);
      expect(optA.groups.map((g) => g.id)).toEqual([
        'BADM2304|IM2402',
        'ITEC3406|IM2402',
        'ITEC3406|IM2402-01',
        'ITEC4415|IT2401',
        'ITEC4415|IT2401-01',
        'MISY3303|IM2402',
      ]);

      expect(optB.courseCount).toBe(4);
      expect(optB.groupCount).toBe(6);
      expect(optB.groups).toHaveLength(6);
      expect(optB.totalCredits).toBe(12);
      expect(optB.totalSessions).toBe(48);
      expect(optB.totalPeriods).toBe(210);
      expect(optB.studyDatesCount).toBe(44);
      expect(optB.eveningSessionCount).toBe(15);
      expect(optB.groups.map((g) => g.id)).toEqual([
        'BADM2304|IM2402',
        'ITEC3406|IM2402',
        'ITEC3406|IM2402-01',
        'ITEC4415|IT2401',
        'ITEC4415|IT2401-02',
        'MISY3303|IM2402',
      ]);

      // Validate readiness on both options
      expect(validatePlanReadiness(optA.groups, merged12).isReadyToRegister).toBe(true);
      expect(validatePlanReadiness(optB.groups, merged12).isReadyToRegister).toBe(true);
    },
  );

  it.skipIf(!hasRealFixtures)(
    'DK02, DK03, DK04, DK05, DK06 (Real Excel fixtures): Manual LT+TH, Pinned TH companion conflict, Evening detection & Whole-day busy block',
    async () => {
      const catalog = mergeCatalogGroups(
        parseOuCatalogRows(await readNodeXlsxRows(REAL_FILE_1)).groups,
        parseOuCatalogRows(await readNodeXlsxRows(REAL_FILE_2)).groups,
      );
      const byId = new Map<string, PlannerCourseGroup>(catalog.map((g) => [g.id, g]));

      // DK02 Case 1: Manual ITEC3406 IM2402 -> IM2402-01 keeps BOTH & counts 3 TC once
      let plan: PlannerCourseGroup[] = [];
      plan = toggleManualGroupSelection(plan, byId.get('ITEC3406|IM2402')!, catalog).nextGroups;
      expect(validatePlanReadiness(plan, catalog).isComplete).toBe(false); // missing TH
      plan = toggleManualGroupSelection(plan, byId.get('ITEC3406|IM2402-01')!, catalog).nextGroups;
      expect(plan.map((g) => g.id).sort()).toEqual(['ITEC3406|IM2402', 'ITEC3406|IM2402-01']);
      const r1 = validatePlanReadiness(plan, catalog);
      expect(r1.totalCredits).toBe(3);
      expect(r1.isReadyToRegister).toBe(true);

      // DK02 Case 2: Manual ITEC4415 IT2401 -> IT2401-01 -> IT2401-02 swaps ONLY TH, keeps LT IT2401!
      plan = toggleManualGroupSelection(plan, byId.get('ITEC4415|IT2401')!, catalog).nextGroups;
      plan = toggleManualGroupSelection(plan, byId.get('ITEC4415|IT2401-01')!, catalog).nextGroups;
      expect(plan.map((g) => g.id).sort()).toEqual([
        'ITEC3406|IM2402',
        'ITEC3406|IM2402-01',
        'ITEC4415|IT2401',
        'ITEC4415|IT2401-01',
      ]);
      plan = toggleManualGroupSelection(plan, byId.get('ITEC4415|IT2401-02')!, catalog).nextGroups;
      expect(plan.map((g) => g.id).sort()).toEqual([
        'ITEC3406|IM2402',
        'ITEC3406|IM2402-01',
        'ITEC4415|IT2401',
        'ITEC4415|IT2401-02',
      ]);
      const r2 = validatePlanReadiness(plan, catalog);
      expect(r2.totalCredits).toBe(6); // 3 + 3, NOT 12!
      expect(r2.isReadyToRegister).toBe(true);

      // DK02 Case 3: Picking TH before LT triggers immediate companion reminder & draft warning
      const thFirst = toggleManualGroupSelection([], byId.get('ITEC4415|IT2401-01')!, catalog);
      expect(thFirst.notice?.type).toBe('warning');
      expect(thFirst.notice?.suggestedGroups?.[0]?.id).toBe('ITEC4415|IT2401');
      const rDraft = validatePlanReadiness(thFirst.nextGroups, catalog);
      expect(rDraft.isComplete).toBe(false);
      expect(rDraft.isReadyToRegister).toBe(false);

      // DK03: MISY3303 IM2402 + pinned ITEC4415 IT2403-01 MUST detect companion LT IT2403 conflict!
      const pinnedThSolve = generateOptimalSchedules(
        catalog,
        [
          { courseCode: 'MISY3303', preferredLecturer: '', pinnedGroupId: 'MISY3303|IM2402' },
          { courseCode: 'ITEC4415', preferredLecturer: '', pinnedGroupId: 'ITEC4415|IT2403-01' },
        ],
        DEFAULT_PLANNER_FILTERS,
      );
      expect(pinnedThSolve.totalValidFound).toBe(0);
      expect(pinnedThSolve.results).toHaveLength(0);
      expect(pinnedThSolve.conflictDiagnostics.length).toBeGreaterThan(0);
      const diag = pinnedThSolve.conflictDiagnostics[0];
      expect([diag.groupA.id, diag.groupB.id].sort()).toEqual([
        'ITEC4415|IT2403',
        'MISY3303|IM2402',
      ]);
      expect(diag.firstDate).toBe('2027-02-18');
      expect(diag.firstOverlappingPeriods).toEqual([7, 8, 9, 10, 11]);
      expect(diag.totalConflictCount).toBe(3);
      expect(diag.allDates.map((d) => d.date)).toEqual([
        '2027-02-18',
        '2027-03-04',
        '2027-03-18',
      ]);
      expect(pinnedThSolve.hint).toContain('18/02/2027');
      expect(pinnedThSolve.hint).toContain('3 buổi');

      // DK03: Pinning LT IT2401 returns BOTH valid pairs (IT2401-01 & IT2401-02)
      const pinnedLtSolve = generateOptimalSchedules(
        catalog,
        [
          { courseCode: 'MISY3303', preferredLecturer: '', pinnedGroupId: '' },
          { courseCode: 'ITEC4415', preferredLecturer: '', pinnedGroupId: 'ITEC4415|IT2401' },
        ],
        DEFAULT_PLANNER_FILTERS,
      );
      expect(pinnedLtSolve.totalValidFound).toBe(2);

      // DK04: Conflicting manual plan MISY3303 IM2402 + ITEC4415 IT2403 is flagged NOT ready to register
      const conflictReport = validatePlanReadiness(
        [byId.get('MISY3303|IM2402')!, byId.get('ITEC4415|IT2403')!],
        catalog,
      );
      expect(conflictReport.isConflictFree).toBe(false);
      expect(conflictReport.isComplete).toBe(false);
      expect(conflictReport.isReadyToRegister).toBe(false);
      expect(conflictReport.conflicts).toHaveLength(1);
      expect(conflictReport.conflicts[0].firstDate).toBe('2027-02-18');

      // DK05: BADM2304 evening sessions detected cleanly (15 evening sessions)
      const badmMetrics = countGroupMetrics([byId.get('BADM2304|IM2402')!]);
      expect(badmMetrics.eveningSessionCount).toBe(15);
      expect(badmMetrics.totalSessions).toBe(15);
      expect(badmMetrics.totalPeriods).toBe(45);

      // DK06: Whole-day busy block on Wednesday (periods 1..16) excludes BADM2304 (Wed Tiết 13–15)
      const wedFullDayBusy = Array.from({ length: 16 }, (_, i) => `4|${i + 1}`);
      const blockedWed = generateOptimalSchedules(
        catalog,
        [{ courseCode: 'BADM2304', preferredLecturer: '', pinnedGroupId: '' }],
        { ...DEFAULT_PLANNER_FILTERS, busySlots: wedFullDayBusy },
      );
      expect(blockedWed.totalValidFound).toBe(0);
      expect(blockedWed.hint).toContain('BADM2304');
    },
  );

  it('DK01–DK06 & DK12 (Synthetic G.9 4-course/17-group fixture — Always Runs): exact 2 options (6 groups, 12 TC, 48 sessions, 210 periods, 39 & 44 days), manual LT+TH, companion conflict & Wed evening block', () => {
    const H = ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'];
    const r1: unknown[][] = [
      H,
      ['BADM2304', 'Quản trị chiến lược', 'IM2402', 3, 'DH24IM02', 4, 13, 3, 'LTK.102', 'GV. A', '17/02/27 đến 26/05/27'],
      ['MISY3303', 'Quản trị dự án HTTT', 'IM2402', 3, 'DH24IM02', 3, 7, 5, 'NB.A201', 'GV. B', '23/02/27 đến 30/03/27'],
      ['MISY3303', 'Quản trị dự án HTTT', 'IM2402', 3, 'DH24IM02', 5, 7, 5, 'NB.A201', 'GV. B', '18/02/27 đến 18/02/27'],
      ['MISY3303', 'Quản trị dự án HTTT', 'IM2402', 3, 'DH24IM02', 5, 7, 5, 'NB.A201', 'GV. B', '04/03/27 đến 04/03/27'],
      ['MISY3303', 'Quản trị dự án HTTT', 'IM2402', 3, 'DH24IM02', 5, 7, 5, 'NB.A201', 'GV. B', '18/03/27 đến 18/03/27'],
      ['ITEC3406', 'Phát triển HTTT quản lý', 'IM2402', 3, 'DH24IM02', 6, 7, 5, 'NB.C105', 'GV. C', '09/04/27 đến 30/04/27'],
      ['ITEC3406', 'Phát triển HTTT quản lý', 'IM2402', 3, 'DH24IM02', 7, 7, 5, 'NBS_ONLINE001', 'GV. C', '08/05/27 đến 15/05/27'],
      ['ITEC3406', 'Phát triển HTTT quản lý', 'IM2402-01', 3, 'DH24IM02', 6, 1, 5, 'NB.PM201', 'GV. C', '09/04/27 đến 14/05/27'],
    ];
    const r2: unknown[][] = [
      H,
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401', 3, 'DH24IT01', 2, 7, 5, 'NB.B203', 'GV. D', '15/02/27 đến 22/03/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401-01', 3, 'DH24IT01', 2, 1, 5, 'NB.PM101', 'GV. D', '22/02/27 đến 29/03/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401-02', 3, 'DH24IT01', 6, 1, 5, 'NB.PM102', 'GV. D', '26/02/27 đến 02/04/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2402', 3, 'DH24IT02', 3, 7, 5, 'NB.B204', 'GV. E', '23/02/27 đến 23/03/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2402-01', 3, 'DH24IT02', 3, 1, 5, 'NB.PM103', 'GV. E', '23/02/27 đến 30/03/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2402-02', 3, 'DH24IT02', 7, 1, 5, 'NB.PM103', 'GV. E', '27/02/27 đến 03/04/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2403', 3, 'DH24IT03', 5, 7, 5, 'NB.B205', 'GV. F', '18/02/27 đến 25/03/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2403-01', 3, 'DH24IT03', 5, 1, 5, 'NB.PM104', 'GV. F', '25/02/27 đến 01/04/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2403-02', 3, 'DH24IT03', 7, 7, 5, 'NB.PM104', 'GV. F', '27/02/27 đến 03/04/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'CS2401', 3, 'DH24CS01', 4, 7, 5, 'NB.B206', 'GV. G', '17/02/27 đến 24/03/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'CS2401-01', 3, 'DH24CS01', 3, 7, 5, 'NB.PM105', 'GV. G', '23/02/27 đến 30/03/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IM2401', 3, 'DH24IM01', 6, 7, 5, 'NB.B207', 'GV. H', '09/04/27 đến 14/05/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IM2401', 3, 'DH24IM01', '', '', '', '', 'GV. H', ''],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IM2401-01', 3, 'DH24IM01', 6, 1, 5, 'NB.PM106', 'GV. H', '09/04/27 đến 14/05/27'],
    ];

    const p1 = parseOuCatalogRows(r1, 'Synthetic_1.xlsx');
    const p2 = parseOuCatalogRows(r2, 'Synthetic_2.xlsx');
    expect(p1.groups).toHaveLength(4);
    expect(p2.groups).toHaveLength(13);
    expect(p2.skippedCount).toBe(1);

    const catalog = mergeCatalogGroups(p1.groups, p2.groups);
    const byId = new Map(catalog.map((g) => [g.id, g]));
    expect(catalog).toHaveLength(17);

    // DK01: Exact 2 options (6 groups, 12 TC, 48 sessions, 210 periods, 39 & 44 study days)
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
    expect(solved.results).toHaveLength(2);
    for (const opt of solved.results) {
      expect(opt.courseCount).toBe(4);
      expect(opt.groupCount).toBe(6);
      expect(opt.totalCredits).toBe(12);
      expect(opt.totalSessions).toBe(48);
      expect(opt.totalPeriods).toBe(210);
      expect(opt.eveningSessionCount).toBe(15);
    }
    expect(solved.results.map((r) => r.studyDatesCount).sort((a, b) => a - b)).toEqual([39, 44]);

    // DK02: Swap TH keeps LT & counts 3 TC once
    let plan = toggleManualGroupSelection([], byId.get('ITEC4415|IT2401')!, catalog).nextGroups;
    plan = toggleManualGroupSelection(plan, byId.get('ITEC4415|IT2401-01')!, catalog).nextGroups;
    plan = toggleManualGroupSelection(plan, byId.get('ITEC4415|IT2401-02')!, catalog).nextGroups;
    expect(plan.map((g) => g.id).sort()).toEqual(['ITEC4415|IT2401', 'ITEC4415|IT2401-02']);
    expect(validatePlanReadiness(plan, catalog).totalCredits).toBe(3);

    // DK03: Pinned TH IT2403-01 catches companion LT IT2403 conflict with MISY3303 on 18/02, 04/03, 18/03
    const pinnedConflict = generateOptimalSchedules(
      catalog,
      [
        { courseCode: 'MISY3303', preferredLecturer: '', pinnedGroupId: 'MISY3303|IM2402' },
        { courseCode: 'ITEC4415', preferredLecturer: '', pinnedGroupId: 'ITEC4415|IT2403-01' },
      ],
      DEFAULT_PLANNER_FILTERS,
    );
    expect(pinnedConflict.totalValidFound).toBe(0);
    expect(pinnedConflict.conflictDiagnostics[0].allDates.map((d) => d.date)).toEqual([
      '2027-02-18',
      '2027-03-04',
      '2027-03-18',
    ]);

    // DK05 & DK06: BADM2304 15 evening sessions excluded by full-day Wed busy block (periods 1..16)
    expect(countGroupMetrics([byId.get('BADM2304|IM2402')!]).eveningSessionCount).toBe(15);
    const blockedWed = generateOptimalSchedules(
      catalog,
      [{ courseCode: 'BADM2304', preferredLecturer: '', pinnedGroupId: '' }],
      { ...DEFAULT_PLANNER_FILTERS, busySlots: Array.from({ length: 16 }, (_, i) => `4|${i + 1}`) },
    );
    expect(blockedWed.totalValidFound).toBe(0);
  });

  it('Generic LT+TH algorithm works for arbitrary OU majors, cohorts, numeric codes, -TH suffixes, and orphan groups (no hardcoding)', () => {
    const genericRows: unknown[][] = [
      ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
      // PHYS1201: numeric base '01' with 3 TH shifts '01-01', '01-02', '01-03'
      ['PHYS1201', 'Vật lý đại cương', '01', 4, 'DH25VL01', 2, 1, 5, 'NB.A101', 'GV.A', '01/03/27 đến 22/03/27'],
      ['PHYS1201', 'Vật lý đại cương', '01-01', 4, 'DH25VL01', 3, 1, 5, 'NB.LAB01', 'GV.A', '02/03/27 đến 23/03/27'],
      ['PHYS1201', 'Vật lý đại cương', '01-02', 4, 'DH25VL01', 4, 1, 5, 'NB.LAB01', 'GV.A', '03/03/27 đến 24/03/27'],
      ['PHYS1201', 'Vật lý đại cương', '01-03', 4, 'DH25VL01', 5, 1, 5, 'NB.LAB01', 'GV.A', '04/03/27 đến 25/03/27'],
      // ACCT3301: -TH1 suffix
      ['ACCT3301', 'Kế toán máy', 'KT2501', 3, 'DH25KT01', 3, 1, 5, 'A.201', 'GV.B', '02/03/27 đến 23/03/27'],
      ['ACCT3301', 'Kế toán máy', 'KT2501-TH1', 3, 'DH25KT01', 6, 7, 5, 'A.PM101', 'GV.B', '05/03/27 đến 26/03/27'],
      // ECON1101: single-component standalone course
      ['ECON1101', 'Kinh tế vi mô', 'EC2501', 3, 'DH25EC01', 4, 1, 5, 'A.302', 'GV.C', '03/03/27 đến 24/03/27'],
      // SE3302: orphan sibling THs without parent LT SE2401 in catalog
      ['SE3302', 'Công nghệ phần mềm', 'SE2401-01', 3, 'DH24SE01', 7, 1, 5, 'LTK.PM01', 'GV.D', '06/03/27 đến 27/03/27'],
      ['SE3302', 'Công nghệ phần mềm', 'SE2401-02', 3, 'DH24SE01', 7, 7, 5, 'LTK.PM01', 'GV.D', '06/03/27 đến 27/03/27'],
    ];

    const parsed = parseOuCatalogRows(genericRows);
    const structures = analyzeCourseGroupStructures(parsed.groups);

    expect(structures.get('PHYS1201|01')?.role).toBe('lt');
    expect(structures.get('PHYS1201|01-03')?.role).toBe('th');
    expect(structures.get('ACCT3301|KT2501')?.role).toBe('lt');
    expect(structures.get('ACCT3301|KT2501-TH1')?.role).toBe('th');
    expect(structures.get('ECON1101|EC2501')?.role).toBe('single');
    expect(structures.get('SE3302|SE2401-01')?.role).toBe('th');
    expect(structures.get('SE3302|SE2401-01')?.isMissingCompanion).toBe(true);

    // Solve PHYS1201 + ACCT3301 + ECON1101:
    // PHYS 01-01 (Tue) clashes with ACCT LT (Tue), PHYS 01-02 (Wed) clashes with ECON (Wed)
    // ONLY PHYS 01 + 01-03 (Thu) + ACCT KT2501 + KT2501-TH1 + ECON EC2501 survives!
    const solved = generateOptimalSchedules(parsed.groups, [
      { courseCode: 'PHYS1201', preferredLecturer: '', pinnedGroupId: '' },
      { courseCode: 'ACCT3301', preferredLecturer: '', pinnedGroupId: '' },
      { courseCode: 'ECON1101', preferredLecturer: '', pinnedGroupId: '' },
    ]);

    expect(solved.totalValidFound).toBe(1);
    const opt = solved.results[0];
    expect(opt.courseCount).toBe(3);
    expect(opt.groupCount).toBe(5);
    expect(opt.totalCredits).toBe(10); // 4 + 3 + 3
    expect(opt.groups.map((g) => g.id)).toEqual([
      'ACCT3301|KT2501',
      'ACCT3301|KT2501-TH1',
      'ECON1101|EC2501',
      'PHYS1201|01',
      'PHYS1201|01-03',
    ]);

    // Attempting to solve SE3302 (missing parent LT) fails with explicit missing-companion hint
    const orphanSolve = generateOptimalSchedules(parsed.groups, [
      { courseCode: 'SE3302', preferredLecturer: '', pinnedGroupId: '' },
    ]);
    expect(orphanSolve.totalValidFound).toBe(0);
    expect(orphanSolve.hint).toContain('thiếu phần LT hoặc TH');
  });

  it('DK08: Detects room changes on same date & cross-semester date extensions without blindly mixing rooms', () => {
    const baseRows: unknown[][] = [
      ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
      ['BADM2304', 'Quản trị Marketing', 'IM2402', 3, 'DH24IM02', 4, 13, 3, 'LTK.102', '', '24/02/27 đến 07/04/27'],
    ];
    const changedRoomRows: unknown[][] = [
      ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
      ['BADM2304', 'Quản trị Marketing', 'IM2402', 3, 'DH24IM02', 4, 13, 3, 'LTK.999', '', '24/02/27 đến 07/04/27'],
    ];
    const crossSemesterRows: unknown[][] = [
      ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
      ['BADM2304', 'Quản trị Marketing', 'IM2402', 3, 'DH24IM02', 4, 13, 3, 'LTK.102', '', '22/09/27 đến 29/09/27'],
    ];

    const existing = parseOuCatalogRows(baseRows).groups;
    const changedRoom = parseOuCatalogRows(changedRoomRows).groups;
    const crossSem = parseOuCatalogRows(crossSemesterRows).groups;

    // 1. Room changed on same dates -> surfaced cleanly
    const roomAnalysis = analyzeCatalogMerge(existing, changedRoom);
    expect(roomAnalysis.hasIssues).toBe(true);
    expect(roomAnalysis.groupChanges).toHaveLength(1);
    expect(roomAnalysis.groupChanges[0].changeTypes).toContain('room_changed');
    expect(roomAnalysis.groupChanges[0].roomDiffs[0]).toMatchObject({
      date: '2027-02-24',
      oldRoom: 'LTK.102',
      newRoom: 'LTK.999',
    });

    // Applying replace_changed keeps ONLY LTK.999 (never mixes LTK.102 + LTK.999 simultaneously!)
    const replaced = mergeCatalogGroups(existing, changedRoom, 'replace_changed');
    expect(replaced[0].patterns).toHaveLength(1);
    expect(replaced[0].patterns[0].room).toBe('LTK.999');

    // 2. Cross-semester rows (Sep 2027 vs Feb–Apr 2027) -> flagged as semesterMismatch & cross_semester!
    const semAnalysis = analyzeCatalogMerge(existing, crossSem);
    expect(semAnalysis.hasIssues).toBe(true);
    expect(semAnalysis.semesterMismatch).not.toBeNull();
    expect(semAnalysis.semesterMismatch!.gapDays).toBeGreaterThan(150);
    expect(semAnalysis.groupChanges[0].changeTypes).toContain('cross_semester');

    // Applying keep_existing leaves existing 7-session group intact
    const kept = mergeCatalogGroups(existing, crossSem, 'keep_existing');
    expect(Object.keys(kept[0].dateMasks)).toHaveLength(7);
    expect(kept[0].lastDate).toBe('2027-04-07');
  });

  it('DK11: Retake grade advisory computes effective best grade across ALL attempts (F then 4.0 never suggests Cải thiện F)', () => {
    const grades: GradeRecord[] = [
      // ITEC4415: Failed F in HK1, retook and scored 4.0 (A) in HK2 -> NO improve badge!
      makeGrade({ courseCode: 'ITEC4415', semesterOrder: 20251, score10: 3.0, score4: 0.0, letterGrade: 'F' }),
      makeGrade({ courseCode: 'ITEC4415', semesterOrder: 20252, score10: 9.0, score4: 4.0, letterGrade: 'A' }),
      // MISY3303: Only failed F so far -> Học lại (F)
      makeGrade({ courseCode: 'MISY3303', semesterOrder: 20251, score10: 2.5, score4: 0.0, letterGrade: 'F' }),
      // ITEC3406: Failed F then retook to C+ (2.5) -> Cải thiện (C+ • đã học lại)
      makeGrade({ courseCode: 'ITEC3406', semesterOrder: 20251, score10: 3.5, score4: 0.0, letterGrade: 'F' }),
      makeGrade({ courseCode: 'ITEC3406', semesterOrder: 20252, score10: 6.8, score4: 2.5, letterGrade: 'C+' }),
      // BADM2304: Passed once with B (3.0) -> Cải thiện (B)
      makeGrade({ courseCode: 'BADM2304', semesterOrder: 20252, score10: 7.5, score4: 3.0, letterGrade: 'B' }),
    ];

    const map = buildCourseGradeAdvisoryMap(grades);

    expect(map.get('ITEC4415')?.status).toBe('maxed');
    expect(map.get('ITEC4415')?.badgeLabel).toBe('');

    expect(map.get('MISY3303')?.status).toBe('failed_not_passed');
    expect(map.get('MISY3303')?.badgeLabel).toBe('Học lại (F)');

    expect(map.get('ITEC3406')?.status).toBe('passed_after_retake');
    expect(map.get('ITEC3406')?.badgeLabel).toBe('Cải thiện (C+ • đã học lại)');

    expect(map.get('BADM2304')?.status).toBe('improvable');
    expect(map.get('BADM2304')?.badgeLabel).toBe('Cải thiện (B)');
  });

  it('DK12: Valid header with zero valid scheduled rows returns 0 groups and detailed skippedRows', () => {
    const emptyScheduleRows: unknown[][] = [
      ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
      ['BADM2304', 'Quản trị Marketing', 'IM2402', 3, 'DH24IM02', 4, 13, 3, 'LTK.102', '', ''],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401', 3, 'DH24IT01', null, 0, 0, null, null, null],
    ];

    const parsed = parseOuCatalogRows(emptyScheduleRows, 'empty_time.xlsx');
    expect(parsed.groups).toHaveLength(0);
    expect(parsed.skippedCount).toBe(2);
    expect(parsed.skippedRows).toHaveLength(2);
    expect(parsed.skippedRows[0]).toMatchObject({
      rowNumber: 2,
      courseCode: 'BADM2304',
      groupCode: 'IM2402',
    });
    expect(parsed.skippedRows[0].reason).toContain('Thời gian học');
    expect(parsed.skippedRows[1]).toMatchObject({
      rowNumber: 3,
      courseCode: 'ITEC4415',
      groupCode: 'IT2401',
    });
  });
});
