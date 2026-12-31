import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AppSettings,
  ClassSession,
  DrlActivity,
  GradeRecord,
  SemesterSummary,
  TaskItem,
} from '../src/types/models';
import { DEFAULT_APP_SETTINGS } from '../src/db/localDb';

// In-memory localStorage + fake Dexie tables for clean Node-side round-trip testing
const mockStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => mockStorage.get(k) ?? null,
    setItem: (k: string, v: string) => mockStorage.set(k, String(v)),
    removeItem: (k: string) => mockStorage.delete(k),
    clear: () => mockStorage.clear(),
  },
});

const { memTables, makeTable } = vi.hoisted(() => {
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

  return { memTables: tables, makeTable: createTable };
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
  type OumateBackupPayload,
} from '../src/lib/backupRestore';
import {
  loadPersistedPlannerState,
  PLANNER_STORAGE_KEY,
  savePersistedPlannerState,
} from '../src/lib/plannerStorage';
import { DEFAULT_PERSONALIZATION } from '../src/lib/personalization';
import { parseOuCatalogRows, DEFAULT_PLANNER_FILTERS } from '../src/lib/ouPlannerEngine';
import {
  loadPlannerPalette,
  PLANNER_PALETTE_STORAGE_KEY,
  savePlannerPalette,
  TIMETABLE_PALETTE_PRESETS,
} from '../src/lib/timetablePalette';

function resetDeviceState() {
  mockStorage.clear();
  memTables.tasks.clear();
  memTables.classSessions.clear();
  memTables.gradeRecords.clear();
  memTables.semesterSummaries.clear();
  memTables.drlActivities.clear();
  memTables.settings.clear();
  memTables.settings.set('default', structuredClone(DEFAULT_APP_SETTINGS));
}

function buildSampleCatalog() {
  const rows: unknown[][] = [
    ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
    ['BADM2304', 'Quản trị chiến lược', 'IM2402', 3, 'DH24IM02', 4, 13, 3, 'LTK.102', 'GV. A', '17/02/27 đến 26/05/27'],
    ['MISY3303', 'Quản trị dự án HTTT', 'IM2402', 3, 'DH24IM02', 3, 7, 5, 'NB.A201', 'GV. B', '23/02/27 đến 30/03/27'],
    ['ITEC3406', 'Phát triển HTTT quản lý', 'IM2402', 3, 'DH24IM02', 6, 7, 5, 'NB.C105', 'GV. C', '09/04/27 đến 14/05/27'],
    ['ITEC3406', 'Phát triển HTTT quản lý', 'IM2402-01', 3, 'DH24IM02', 6, 1, 5, 'NB.PM201', 'GV. C', '09/04/27 đến 14/05/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401', 3, 'DH24IT01', 2, 7, 5, 'NB.B203', 'GV. D', '15/02/27 đến 22/03/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401-01', 3, 'DH24IT01', 2, 1, 5, 'NB.PM101', 'GV. D', '22/02/27 đến 29/03/27'],
    ['ITEC4415', 'Kiểm thử phần mềm', 'IT2401-02', 3, 'DH24IT01', 6, 1, 5, 'NB.PM102', 'GV. D', '26/02/27 đến 02/04/27'],
  ];
  return parseOuCatalogRows(rows, 'Synthetic.xlsx').groups;
}

describe('backupRestore (Offline JSON Backup Schema Validation & QA03)', () => {
  beforeEach(() => {
    resetDeviceState();
  });

  it('accepts valid OUMate v1 backups and rejects corrupted payloads', () => {
    expect(validateOumateBackup(null)).toBeNull();
    expect(validateOumateBackup({ app: 'WrongApp', version: 1 })).toBeNull();

    const valid = validateOumateBackup({
      app: 'OUMate',
      version: 1,
      exportedAt: '2026-12-17T00:00:00Z',
      db: {
        tasks: [],
        classSessions: [],
        gradeRecords: [],
        semesterSummaries: [],
        drlActivities: [],
        settings: { id: 'default' },
      },
      extras: {
        exams: [],
        sessionMarkers: {},
        attendance: {},
        homeAddress: '',
        personalization: {},
      },
    });
    expect(valid).not.toBeNull();
    expect(valid?.app).toBe('OUMate');
  });

  it('QA03: exports & restores DKMH catalog, 6-group saved plan, busySlots, and Warm Latte planner palette independently of TKB palette, without leaking secrets or UI view preference', async () => {
    const catalog = buildSampleCatalog();
    const sixGroups = catalog.slice(0, 6);
    const matchaPreset = TIMETABLE_PALETTE_PRESETS.find((p) => p.id === 'matcha')!;
    const lattePreset = TIMETABLE_PALETTE_PRESETS.find((p) => p.id === 'latte')!;

    // Seed Device A: TKB = Matcha, DKMH = Warm Latte, LMS URL with secret authtoken, device-local view pref = 'cards'
    memTables.settings.set('default', {
      ...DEFAULT_APP_SETTINGS,
      lmsIcsUrl: 'https://lms.ou.edu.vn/261/calendar/export_execute.php?userid=1&authtoken=SUPER_SECRET_TOKEN',
      timetablePalette: {
        mode: 'custom',
        presetId: 'matcha',
        courses: [...matchaPreset.courses],
        lab: matchaPreset.lab,
        online: matchaPreset.online,
        perCourse: {},
      },
    });
    savePlannerPalette({
      mode: 'custom',
      presetId: 'latte',
      courses: [...lattePreset.courses],
      lab: lattePreset.lab,
      online: lattePreset.online,
      perCourse: {},
    });
    savePersistedPlannerState({
      catalog,
      sources: ['Synthetic.xlsx'],
      catalogSemesterLabel: 'HK2 2026-2027',
      requirements: [{ courseCode: 'ITEC4415', preferredLecturer: '', pinnedGroupId: 'ITEC4415|IT2401' }],
      filters: {
        ...DEFAULT_PLANNER_FILTERS,
        busySlots: ['4|1', '4|2'],
        campusMode: 'one_campus_per_day',
      },
      plans: [
        {
          id: 'plan-pa1',
          name: 'PA Chốt 6 nhóm',
          groupIds: sixGroups.map((g) => g.id),
          groups: sixGroups,
          showEvening: true,
        },
      ],
      activePlanId: 'plan-pa1',
      solverShowEveningOverride: true,
    });
    mockStorage.set('oumate:dkmh:manual:view:v1', 'cards');

    const exported = await exportOumateBackup();
    const serialized = JSON.stringify(exported);

    // Must contain DKMH catalog, 6-group plan, Warm Latte palette
    expect(serialized).toContain('ITEC4415');
    expect(serialized).toContain('latte');
    expect(exported.extras.dkmhPlanner?.schemaVersion).toBe(1);
    expect(exported.extras.dkmhPlanner?.state.catalog).toHaveLength(7);
    expect(exported.extras.dkmhPlanner?.state.plans[0]?.groupIds).toHaveLength(6);
    expect(exported.extras.dkmhPlanner?.state.filters.busySlots).toEqual(['4|1', '4|2']);

    // Security & local-UI invariants: NEVER leak secret authtoken or device-local view preference
    expect(serialized).not.toContain('SUPER_SECRET_TOKEN');
    expect(exported.db.settings.lmsIcsUrl).toBe('');
    expect(serialized).not.toContain('oumate:dkmh:manual:view:v1');

    // Restore onto fresh Device B (which prefers 'table' locally and has its own LMS URL)
    resetDeviceState();
    mockStorage.set('oumate:dkmh:manual:view:v1', 'table');
    memTables.settings.set('default', {
      ...DEFAULT_APP_SETTINGS,
      lmsIcsUrl: 'https://lms.ou.edu.vn/261/calendar/export_execute.php?userid=2&authtoken=DEVICE_B_TOKEN',
    });

    const parsed = validateOumateBackup(JSON.parse(serialized))!;
    const summary1 = await restoreOumateBackup(parsed);
    expect(summary1.plannerGroups).toBe(7);
    expect(summary1.plannerPlans).toBe(1);

    // Idempotent second restore
    const summary2 = await restoreOumateBackup(parsed);
    expect(summary2.plannerGroups).toBe(7);
    expect(summary2.plannerPlans).toBe(1);

    // Verify restored planner state & independent palettes
    const restoredPlanner = loadPersistedPlannerState();
    expect(restoredPlanner.catalog).toHaveLength(7);
    expect(restoredPlanner.plans).toHaveLength(1);
    expect(restoredPlanner.plans[0].groupIds).toHaveLength(6);
    expect(restoredPlanner.filters.busySlots).toEqual(['4|1', '4|2']);
    expect(restoredPlanner.catalogSemesterLabel).toBe('HK2 2026-2027');

    // Palettes remain independent: Planner = latte, TKB = matcha
    expect(loadPlannerPalette().presetId).toBe('latte');
    expect(memTables.settings.get('default')?.timetablePalette?.presetId).toBe('matcha');

    // Device B's local view preference & private LMS URL remain intact
    expect(mockStorage.get('oumate:dkmh:manual:view:v1')).toBe('table');
    expect(memTables.settings.get('default')?.lmsIcsUrl).toContain('DEVICE_B_TOKEN');
  });

  it('QA03 backward compatibility: restoring an old JSON backup lacking extras.dkmhPlanner preserves existing target planner data & palette', async () => {
    const existingCatalog = buildSampleCatalog();
    const lattePreset = TIMETABLE_PALETTE_PRESETS.find((p) => p.id === 'latte')!;
    savePersistedPlannerState({
      catalog: existingCatalog,
      sources: ['Existing.xlsx'],
      plans: [
        {
          id: 'plan-keep',
          name: 'PA Đích',
          groupIds: existingCatalog.slice(0, 4).map((g) => g.id),
          groups: existingCatalog.slice(0, 4),
          showEvening: null,
        },
      ],
      activePlanId: 'plan-keep',
    });
    savePlannerPalette({
      mode: 'custom',
      presetId: 'latte',
      courses: [...lattePreset.courses],
      lab: lattePreset.lab,
      online: lattePreset.online,
      perCourse: {},
    });

    const beforePlannerRaw = mockStorage.get(PLANNER_STORAGE_KEY);
    const beforePaletteRaw = mockStorage.get(PLANNER_PALETTE_STORAGE_KEY);

    const legacyPayload: OumateBackupPayload = {
      app: 'OUMate',
      version: 1,
      exportedAt: '2026-12-20T00:00:00Z',
      db: {
        tasks: [],
        classSessions: [],
        gradeRecords: [],
        semesterSummaries: [],
        drlActivities: [],
        settings: structuredClone(DEFAULT_APP_SETTINGS),
      },
      extras: {
        exams: [],
        sessionMarkers: {},
        attendance: {},
        homeAddress: '123 Test',
        personalization: structuredClone(DEFAULT_PERSONALIZATION),
      },
    };

    const res = await restoreOumateBackup(legacyPayload);
    expect(res.plannerGroups).toBe(0);
    expect(res.plannerPlans).toBe(0);
    expect(mockStorage.get(PLANNER_STORAGE_KEY)).toBe(beforePlannerRaw);
    expect(mockStorage.get(PLANNER_PALETTE_STORAGE_KEY)).toBe(beforePaletteRaw);
  });
});
