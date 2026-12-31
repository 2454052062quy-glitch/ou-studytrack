import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readSheet } from 'read-excel-file/node';
import type {
  AppSettings,
  ClassSession,
  DrlActivity,
  GradeRecord,
  ParsedDrlResult,
  SemesterSummary,
  TaskItem,
} from '../src/types/models';
import { DEFAULT_APP_SETTINGS } from '../src/db/localDb';

const { mockStorage, memTables, makeTable } = vi.hoisted(() => {
  const storage = new Map<string, string>();
  const tables = {
    tasks: new Map<string, TaskItem>(),
    classSessions: new Map<string, ClassSession>(),
    gradeRecords: new Map<string, GradeRecord>(),
    semesterSummaries: new Map<string, SemesterSummary>(),
    drlActivities: new Map<string, DrlActivity>(),
    settings: new Map<string, AppSettings>(),
  };

  function createTable<T extends { id: string }>(map: Map<string, T>) {
    return {
      toArray: async () => Array.from(map.values()),
      bulkPut: async (items: T[]) => {
        for (const item of items) map.set(item.id, structuredClone(item));
      },
      put: async (item: T) => {
        map.set(item.id, structuredClone(item));
      },
      get: async (id: string) => {
        const val = map.get(id);
        return val ? structuredClone(val) : undefined;
      },
      clear: async () => map.clear(),
    };
  }

  return { mockStorage: storage, memTables: tables, makeTable: createTable };
});

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => mockStorage.get(k) ?? null,
    setItem: (k: string, v: string) => mockStorage.set(k, String(v)),
    removeItem: (k: string) => mockStorage.delete(k),
    clear: () => mockStorage.clear(),
  },
});

vi.mock('../src/db/localDb', async () => {
  const actual = await vi.importActual<typeof import('../src/db/localDb')>('../src/db/localDb');
  return {
    ...actual,
    db: {
      tasks: makeTable(memTables.tasks),
      classSessions: makeTable(memTables.classSessions),
      gradeRecords: makeTable(memTables.gradeRecords),
      semesterSummaries: makeTable(memTables.semesterSummaries),
      drlActivities: makeTable(memTables.drlActivities),
      settings: makeTable(memTables.settings),
      transaction: async (_mode: string, _tables: unknown[], fn: () => Promise<void>) => fn(),
    },
    ensureDefaultSettings: async () => {
      const existing = memTables.settings.get('default');
      if (existing) return structuredClone(existing);
      const created = structuredClone(actual.DEFAULT_APP_SETTINGS);
      memTables.settings.set('default', created);
      return created;
    },
  };
});

import {
  exportOumateBackup,
  restoreOumateBackup,
  validateOumateBackup,
} from '../src/lib/backupRestore';
import {
  MANUAL_VIEW_PREF_KEY,
  saveManualViewPreference,
} from '../src/lib/manualPlannerView';
import {
  buildCleanLinesFromPdfRows,
  buildCommonOuSemesterKeys,
  computeCappedDrlTotal,
  extractPdfRowsFromPageItems,
  parseOuDrlText,
  planDrlImportMerge,
  rekeyParsedDrlResult,
  resolveDrlSemesterSuggestions,
} from '../src/lib/ouDrlParser';
import { parseOuScheduleRows, planScheduleMerge } from '../src/lib/ouExcelParser';
import {
  DEFAULT_PLANNER_FILTERS,
  parseOuCatalogRows,
  toggleManualGroupSelection,
  validatePlanReadiness,
} from '../src/lib/ouPlannerEngine';
import {
  computeGpaAnalytics,
  parseOuTranscriptRows,
  planTranscriptMerge,
} from '../src/lib/ouTranscriptParser';
import {
  loadPersistedPlannerState,
  PLANNER_STORAGE_KEY,
  savePersistedPlannerState,
} from '../src/lib/plannerStorage';
import { checkAndApplyPwaUpdate } from '../src/lib/pwaUpdate';
import {
  loadPlannerPalette,
  savePlannerPalette,
  TIMETABLE_PALETTE_PRESETS,
} from '../src/lib/timetablePalette';
import { DEFAULT_CUSTOM_HOURS } from '../src/lib/campusPresets';

const QA_IMPORT_DIEM_DIR =
  process.env.QA_IMPORT_DIEM_DIR || path.resolve(process.cwd(), '.qa_fixtures', 'QA_ImportDiem');
const QA_DRL_DIR =
  process.env.QA_DRL_DIR || path.resolve(process.cwd(), '.qa_fixtures', 'QA_DRL');
const HAS_H2_FIXTURES =
  fs.existsSync(path.join(QA_IMPORT_DIEM_DIR, 'FP01.xlsx')) &&
  fs.existsSync(path.join(QA_IMPORT_DIEM_DIR, 'FP07.xlsx')) &&
  fs.existsSync(path.join(QA_DRL_DIR, 'R00_253.pdf')) &&
  fs.existsSync(path.join(QA_DRL_DIR, 'R02_261.pdf')) &&
  fs.existsSync(path.join(QA_DRL_DIR, 'tkb2.xlsx'));

async function parsePdf(filePath: string, semKey: string, overrideName?: string): Promise<ParsedDrlResult> {
  const bytes = new Uint8Array(fs.readFileSync(filePath));
  const pdf = await pdfjsLib.getDocument({ data: bytes, useSystemFonts: true }).promise;
  const pages: Array<Array<{ str?: unknown; transform?: number[]; width?: number }>> = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    pages.push(content.items as Array<{ str?: unknown; transform?: number[]; width?: number }>);
  }
  const rows = extractPdfRowsFromPageItems(pages);
  const cleanLines = buildCleanLinesFromPdfRows(rows);
  return parseOuDrlText(cleanLines.join('\n'), semKey, {
    origin: 'pdf',
    fileName: overrideName ?? path.basename(filePath),
    pageCount: pdf.numPages,
  });
}

function resetProfile() {
  mockStorage.clear();
  memTables.tasks.clear();
  memTables.classSessions.clear();
  memTables.gradeRecords.clear();
  memTables.semesterSummaries.clear();
  memTables.drlActivities.clear();
  memTables.settings.clear();
  memTables.settings.set('default', structuredClone(DEFAULT_APP_SETTINGS));
}

describe.skipIf(!HAS_H2_FIXTURES)('Part H2 Mandatory End-to-End Combined Chain', () => {
  beforeEach(() => {
    resetProfile();
  });

  it('executes full H2 chain on fresh profile: mid-tick PA -> Table/Cards -> save PA -> TKB 262 while 261 pending -> finalized 261 transcript -> PDF 253 & 261 -> re-import old file -> JSON restore on new profile -> PWA offline reload', async () => {
    // 1. Create mid-tick DKMH PA, switch Table <-> Cards without mutating planner storage, finish & save PA (6 groups, 12 TC) + Warm Latte palette
    const dkmhRows: unknown[][] = [
      ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
      ['BADM2304', 'Quản trị chiến lược', 'IM2402', 3, 'DH24IM02', 4, 13, 3, 'LTK.102', 'GV. A', '17/02/27 đến 26/05/27'],
      ['MISY3303', 'Quản trị dự án HTTT', 'IM2402', 3, 'DH24IM02', 3, 7, 5, 'NB.A201', 'GV. B', '23/02/27 đến 30/03/27'],
      ['ITEC3406', 'Phát triển HTTT quản lý', 'IM2402', 3, 'DH24IM02', 6, 7, 5, 'NB.C105', 'GV. C', '09/04/27 đến 30/04/27'],
      ['ITEC3406', 'Phát triển HTTT quản lý', 'IM2402-01', 3, 'DH24IM02', 6, 1, 5, 'NB.PM201', 'GV. C', '09/04/27 đến 14/05/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401', 3, 'DH24IT01', 2, 7, 5, 'NB.B203', 'GV. D', '15/02/27 đến 22/03/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401-01', 3, 'DH24IT01', 2, 1, 5, 'NB.PM101', 'GV. D', '22/02/27 đến 29/03/27'],
      ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401-02', 3, 'DH24IT01', 6, 1, 5, 'NB.PM102', 'GV. D', '26/02/27 đến 02/04/27'],
    ];
    const catalog = parseOuCatalogRows(dkmhRows, 'Synthetic_H2.xlsx').groups;
    const byId = new Map(catalog.map((g) => [g.id, g]));

    // Mid-tick LT ITEC3406 only
    let draft = toggleManualGroupSelection([], byId.get('ITEC3406|IM2402')!, catalog).nextGroups;
    savePersistedPlannerState({
      catalog,
      sources: ['Synthetic_H2.xlsx'],
      catalogSemesterLabel: 'HK2 2026-2027',
      filters: DEFAULT_PLANNER_FILTERS,
      plans: [{ id: 'pa-h2', name: 'PA H2', groupIds: draft.map((g) => g.id), groups: draft, showEvening: true }],
      activePlanId: 'pa-h2',
    });
    const plannerRawBeforeSwitch = mockStorage.get(PLANNER_STORAGE_KEY);
    saveManualViewPreference('cards');
    saveManualViewPreference('table');
    expect(mockStorage.get(PLANNER_STORAGE_KEY)).toBe(plannerRawBeforeSwitch);

    // Finish all 6 groups & swap TH IT2401-01 -> IT2401-02
    draft = toggleManualGroupSelection(draft, byId.get('ITEC3406|IM2402-01')!, catalog).nextGroups;
    draft = toggleManualGroupSelection(draft, byId.get('BADM2304|IM2402')!, catalog).nextGroups;
    draft = toggleManualGroupSelection(draft, byId.get('MISY3303|IM2402')!, catalog).nextGroups;
    draft = toggleManualGroupSelection(draft, byId.get('ITEC4415|IT2401')!, catalog).nextGroups;
    draft = toggleManualGroupSelection(draft, byId.get('ITEC4415|IT2401-01')!, catalog).nextGroups;
    draft = toggleManualGroupSelection(draft, byId.get('ITEC4415|IT2401-02')!, catalog).nextGroups;
    expect(validatePlanReadiness(draft, catalog).isReadyToRegister).toBe(true);
    expect(validatePlanReadiness(draft, catalog).totalCredits).toBe(12);

    const latte = TIMETABLE_PALETTE_PRESETS.find((p) => p.id === 'latte')!;
    savePlannerPalette({
      mode: 'custom',
      presetId: 'latte',
      courses: [...latte.courses],
      lab: latte.lab,
      online: latte.online,
      perCourse: {},
    });
    savePersistedPlannerState({
      catalog,
      sources: ['Synthetic_H2.xlsx'],
      catalogSemesterLabel: 'HK2 2026-2027',
      filters: DEFAULT_PLANNER_FILTERS,
      plans: [{ id: 'pa-h2', name: 'PA H2', groupIds: draft.map((g) => g.id), groups: draft, showEvening: true }],
      activePlanId: 'pa-h2',
    });
    const savedPlannerSnapshot = mockStorage.get(PLANNER_STORAGE_KEY);

    // 2. Import FP01 (261 pending) + TKB 262 (`tkb2.xlsx`)
    const fp01 = parseOuTranscriptRows(await readSheet(path.join(QA_IMPORT_DIEM_DIR, 'FP01.xlsx')));
    const planFp01 = planTranscriptMerge([], [], fp01);
    for (const g of planFp01.gradesToWrite) memTables.gradeRecords.set(g.id, g);
    for (const s of planFp01.summariesToWrite) memTables.semesterSummaries.set(s.id, s);

    const tkb2 = parseOuScheduleRows(
      await readSheet(path.join(QA_DRL_DIR, 'tkb2.xlsx')),
      { campusPreset: 'nha_be', customHours: DEFAULT_CUSTOM_HOURS },
    );
    const planTkb2 = planScheduleMerge([], tkb2.sessions);
    for (const s of planTkb2.sessionsToWrite) memTables.classSessions.set(s.id, s);
    expect(memTables.classSessions.size).toBe(3);

    // 3. Import finalized 261 transcript (FP07: 50 courses, 8 sems, GPA 3.77, 109 TC, DRL 261 = 90, cum DRL = 84)
    const fp07 = parseOuTranscriptRows(await readSheet(path.join(QA_IMPORT_DIEM_DIR, 'FP07.xlsx')));
    const planFp07 = planTranscriptMerge(
      Array.from(memTables.gradeRecords.values()),
      Array.from(memTables.semesterSummaries.values()),
      fp07,
    );
    for (const g of planFp07.gradesToWrite) memTables.gradeRecords.set(g.id, g);
    for (const s of planFp07.summariesToWrite) memTables.semesterSummaries.set(s.id, s);
    const analyticsAfterFp07 = computeGpaAnalytics(
      Array.from(memTables.gradeRecords.values()),
      Array.from(memTables.semesterSummaries.values()),
    );
    expect(analyticsAfterFp07.gpa4).toBe(3.77);
    expect(analyticsAfterFp07.accumulatedCredits).toBe(109);

    // 4. Import PDF 253 & PDF 261 (with generic filename) -> verify ZERO 271 created!
    const pdf253 = await parsePdf(path.join(QA_DRL_DIR, 'R00_253.pdf'), '20253');
    const drlPlan253 = planDrlImportMerge([], pdf253, '20253');
    for (const a of drlPlan253.itemsToWrite) memTables.drlActivities.set(a.id, a);

    const pdf261GenericOn253 = await parsePdf(
      path.join(QA_DRL_DIR, 'R02_261.pdf'),
      '20253',
      'InKetQuaRenLuyen.pdf',
    );
    const conflictPlan = planDrlImportMerge(
      Array.from(memTables.drlActivities.values()),
      pdf261GenericOn253,
      '20253',
    );
    expect(conflictPlan.regulationCompatibility.severity).toBe('conflict');
    const sugg = resolveDrlSemesterSuggestions({
      parsed: pdf261GenericOn253,
      mergePlan: conflictPlan,
      targetSemesterKey: '20253',
      commonSemesters: buildCommonOuSemesterKeys('20253', ['20261', '20262']),
      availableContextSemesters: ['20253', '20261', '20262'],
      activeTkbSemesterKey: '20261',
      fileName: 'InKetQuaRenLuyen.pdf',
    });
    expect(sugg.directSuggestion).toBeNull();
    expect(sugg.compatibleChoices.map((c) => c.semesterKey)).not.toContain('20271');
    expect(sugg.compatibleChoices[0]?.semesterKey).toBe('20261');

    // User explicitly selects 20261
    const pdf261 = rekeyParsedDrlResult(pdf261GenericOn253, '20261');
    const drlPlan261 = planDrlImportMerge(
      Array.from(memTables.drlActivities.values()),
      pdf261,
      '20261',
    );
    for (const a of drlPlan261.itemsToWrite) memTables.drlActivities.set(a.id, a);

    // 5. Re-import old FP01 transcript -> finalized 261 grades, GPA 3.77, 109 TC, DRL 253/261, PA H2 & TKB 262 MUST remain 100% intact!
    const planOldFp01 = planTranscriptMerge(
      Array.from(memTables.gradeRecords.values()),
      Array.from(memTables.semesterSummaries.values()),
      fp01,
    );
    for (const g of planOldFp01.gradesToWrite) memTables.gradeRecords.set(g.id, g);
    for (const s of planOldFp01.summariesToWrite) memTables.semesterSummaries.set(s.id, s);

    const allDrl = Array.from(memTables.drlActivities.values()).filter((a) => !a.deletedAt);
    expect(allDrl.some((a) => a.semesterKey === '20271')).toBe(false);
    expect(computeCappedDrlTotal(allDrl.filter((a) => a.semesterKey === '20253'), '20253')).toBe(85);
    expect(computeCappedDrlTotal(allDrl.filter((a) => a.semesterKey === '20261'), '20261')).toBe(15);
    expect(memTables.classSessions.size).toBe(3); // TKB untouched by PA or transcripts!
    expect(mockStorage.get(PLANNER_STORAGE_KEY)).toBe(savedPlannerSnapshot); // PA untouched!
    const analyticsAfterOld = computeGpaAnalytics(
      Array.from(memTables.gradeRecords.values()),
      Array.from(memTables.semesterSummaries.values()),
    );
    expect(analyticsAfterOld.gpa4).toBe(3.77);
    expect(analyticsAfterOld.accumulatedCredits).toBe(109);

    // 6. Export JSON backup -> Restore on a completely clean second profile -> verify exact PA, grades, TKB, DRL & planner palette!
    const exportedJson = JSON.stringify(await exportOumateBackup());
    expect(exportedJson).not.toContain(MANUAL_VIEW_PREF_KEY);

    resetProfile();
    const parsedBackup = validateOumateBackup(JSON.parse(exportedJson))!;
    const restoreCounts = await restoreOumateBackup(parsedBackup);
    expect(restoreCounts.sessions).toBe(3);
    expect(restoreCounts.grades).toBe(50);
    expect(restoreCounts.drl).toBe(44); // 37 (253) + 7 (261)
    expect(restoreCounts.plannerGroups).toBe(7);
    expect(restoreCounts.plannerPlans).toBe(1);

    const restoredPlanner = loadPersistedPlannerState();
    expect(restoredPlanner.plans[0].name).toBe('PA H2');
    expect(restoredPlanner.plans[0].groupIds.sort()).toEqual([
      'BADM2304|IM2402',
      'ITEC3406|IM2402',
      'ITEC3406|IM2402-01',
      'ITEC4415|IT2401',
      'ITEC4415|IT2401-02',
      'MISY3303|IM2402',
    ]);
    expect(loadPlannerPalette().presetId).toBe('latte');

    // 7. Verify PWA update check preserves offline precache & local data
    const cacheKeys = new Set(['workbox-precache-v2-https://oumate.vercel.app/', 'ou-personalization-v1']);
    const pwaRes = await checkAndApplyPwaUpdate({
      isOnline: () => true,
      fetchProbe: async () => ({ ok: true }) as Response,
      cachesApi: {
        keys: async () => Array.from(cacheKeys),
        delete: async (k) => cacheKeys.delete(k),
      },
      serviceWorker: {
        getRegistrations: async () => [
          {
            active: { state: 'activated' },
            installing: null,
            waiting: null,
            update: async () => undefined,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
          } as unknown as ServiceWorkerRegistration,
        ],
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
      reload: () => undefined,
    });
    expect(pwaRes.status).toBe('up_to_date');
    expect(cacheKeys.has('workbox-precache-v2-https://oumate.vercel.app/')).toBe(true);
  });
});
