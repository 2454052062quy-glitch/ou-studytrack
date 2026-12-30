import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readSheet } from 'read-excel-file/node';
import {
  buildGradeBusinessKey,
  computeGpaAnalytics,
  parseOuTranscriptRows,
  planTranscriptMerge,
} from '../src/lib/ouTranscriptParser';
import { buildSessionBusinessKey, planScheduleMerge } from '../src/lib/ouExcelParser';
import type {
  AppSettings,
  ClassSession,
  DrlActivity,
  GradeRecord,
  SemesterSummary,
  TaskItem,
} from '../src/types/models';

const FP_FIXTURE_DIR =
  process.env.QA_IMPORT_DIEM_DIR || path.resolve(process.cwd(), '.qa_fixtures', 'QA_ImportDiem');
const HAS_FP_FIXTURES = fs.existsSync(path.join(FP_FIXTURE_DIR, 'FP01.xlsx'));

async function loadFpRows(name: string): Promise<unknown[][]> {
  return (await readSheet(path.join(FP_FIXTURE_DIR, `${name}.xlsx`))) as unknown[][];
}

async function loadFp(name: string) {
  return parseOuTranscriptRows(await loadFpRows(name));
}

// ============================================================================
// Mock Supabase Backend (full Device A <-> Cloud <-> Device B simulator)
// ============================================================================
const mockRemote = {
  userId: 'bbbbbbbb-2222-4222-8222-222222222222',
  failTableOnce: null as string | null,
  upserts: [] as { table: string; rows: any[] }[],
  tables: {
    tasks: new Map<string, any>(),
    class_sessions: new Map<string, any>(),
    grade_records: new Map<string, any>(),
    semester_summaries: new Map<string, any>(),
    drl_activities: new Map<string, any>(),
    user_settings: new Map<string, any>(),
    sync_logs: new Map<string, any>(),
  } as Record<string, Map<string, any>>,
};

function resetMockRemote() {
  mockRemote.failTableOnce = null;
  mockRemote.upserts = [];
  for (const m of Object.values(mockRemote.tables)) m.clear();
}

function makeQueryBuilder(tableName: string) {
  const filters: Array<(row: any) => boolean> = [];
  let singleMode = false;

  const execSelect = () => {
    const map = mockRemote.tables[tableName] ?? new Map();
    const rows = Array.from(map.values())
      .filter((r) => filters.every((f) => f(r)))
      .map((r) => structuredClone(r));
    if (singleMode) {
      return Promise.resolve({ data: rows[0] ?? null, error: null });
    }
    return Promise.resolve({ data: rows, error: null });
  };

  const builder: any = {
    select() {
      return builder;
    },
    eq(col: string, val: unknown) {
      filters.push((r) => r[col] === val);
      return builder;
    },
    neq(col: string, val: unknown) {
      filters.push((r) => r[col] !== val);
      return builder;
    },
    not(col: string, op: string, val: unknown) {
      if (op === 'in' && typeof val === 'string') {
        const items = new Set(
          val
            .replace(/^\(|\)$/g, '')
            .split(',')
            .map((s) => s.trim()),
        );
        filters.push((r) => !items.has(String(r[col] ?? '')));
      }
      return builder;
    },
    order() {
      return builder;
    },
    limit() {
      return builder;
    },
    maybeSingle() {
      singleMode = true;
      return execSelect();
    },
    upsert(payload: any | any[], opts?: { onConflict?: string }) {
      const rows = Array.isArray(payload) ? payload : [payload];
      if (mockRemote.failTableOnce === tableName) {
        mockRemote.failTableOnce = null;
        return Promise.resolve({
          data: null,
          error: { message: 'Network failed while upserting ' + tableName },
        });
      }
      mockRemote.upserts.push({ table: tableName, rows: structuredClone(rows) });
      const pk = opts?.onConflict || (tableName === 'user_settings' ? 'user_id' : 'id');
      const map = mockRemote.tables[tableName];
      for (const r of rows) {
        const key = String(r[pk]);
        const prev = map.get(key) ?? {};
        map.set(key, structuredClone({ ...prev, ...r }));
      }
      return Promise.resolve({ data: rows, error: null });
    },
    then(resolve: any, reject: any) {
      return execSelect().then(resolve, reject);
    },
  };
  return builder;
}

vi.mock('../src/lib/supabaseClient', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: (table: string) => makeQueryBuilder(table),
  },
  getCurrentUser: async () => ({ id: mockRemote.userId, email: 'qa-fp@ou.edu.vn' }),
  getAccessToken: async () => 'mock-jwt-token',
}));

import {
  db,
  DEFAULT_APP_SETTINGS,
  importDrlActivitiesLocal,
  importSemesterSessionsLocal,
  importTranscriptLocal,
  updateSettings,
} from '../src/db/localDb';
import { syncWithCloud } from '../src/lib/syncEngine';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  key(i: number) {
    return Array.from(this.map.keys())[i] ?? null;
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
}

function createInMemoryTable<T extends Record<string, any>>(pk: keyof T = 'id') {
  const store = new Map<string, T>();
  return {
    async toArray() {
      return Array.from(store.values()).map((v) => structuredClone(v));
    },
    async get(key: string) {
      const val = store.get(key);
      return val ? structuredClone(val) : undefined;
    },
    async put(item: T) {
      store.set(String(item[pk]), structuredClone(item));
      return item[pk];
    },
    async bulkPut(items: T[]) {
      for (const item of items) store.set(String(item[pk]), structuredClone(item));
    },
    async update(key: string, patch: Partial<T>) {
      const cur = store.get(key);
      if (!cur) return 0;
      store.set(key, structuredClone({ ...cur, ...patch }));
      return 1;
    },
    async bulkDelete(keys: string[]) {
      for (const k of keys) store.delete(k);
    },
    async clear() {
      store.clear();
    },
    filter(pred: (item: T) => boolean) {
      return {
        async toArray() {
          return Array.from(store.values())
            .filter(pred)
            .map((v) => structuredClone(v));
        },
      };
    },
  };
}

function resetLocalDevice(online = true) {
  const storage = new MemoryStorage();
  (globalThis as any).window = {
    localStorage: storage,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  (globalThis as any).localStorage = storage;
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: online },
    configurable: true,
    writable: true,
  });

  (db as any).tasks = createInMemoryTable<TaskItem>('id');
  (db as any).classSessions = createInMemoryTable<ClassSession>('id');
  (db as any).gradeRecords = createInMemoryTable<GradeRecord>('id');
  (db as any).semesterSummaries = createInMemoryTable<SemesterSummary>('id');
  (db as any).drlActivities = createInMemoryTable<DrlActivity>('id');
  (db as any).settings = createInMemoryTable<AppSettings>('id');
  (db as any).syncLogs = createInMemoryTable<any>('id');
  (db as any).transaction = async (_m: string, _t: unknown, fn: () => Promise<any>) => fn();
  void db.settings.put({ ...DEFAULT_APP_SETTINGS });
}

function setOnline(online: boolean) {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: online },
    configurable: true,
    writable: true,
  });
}

function snapshotByBusinessKey(grades: GradeRecord[]) {
  const map = new Map<
    string,
    {
      score10: number | null;
      score4: number | null;
      letterGrade: string;
      inProgress: boolean;
      credits: number;
    }
  >();
  for (const g of grades.filter((x) => !x.deletedAt)) {
    map.set(buildGradeBusinessKey(g), {
      score10: g.score10,
      score4: g.score4,
      letterGrade: g.letterGrade,
      inProgress: g.inProgress,
      credits: g.credits,
    });
  }
  return map;
}

// ============================================================================
// PART 1: Always-on Synthetic Unit Tests (0 vs blank vs parse error, empty
// semester banners, group-code reconciliation, TKB business-key preservation)
// ============================================================================
describe('Transcript Import & Sync Core Invariants (Synthetic — Always Runs)', () => {
  const HEADER = [
    'Stt',
    'Mã MH',
    'Nhóm/tổ môn học',
    'Tên môn học',
    'Số tín chỉ',
    'Bài tập',
    'Quá trình',
    'Điểm thi',
    'T2',
    'Điểm TK (10)',
    'Điểm TK (4)',
    'Điểm TK (C)',
  ];

  it('FP-C: strictly distinguishes 0, blank/dash, and malformed/out-of-range DRL/summary values', () => {
    // 1. Valid 0 DRL vs blank cumDrl (individual rows)
    const zeroRows: unknown[][] = [
      HEADER,
      ['Học kỳ 1 - Năm học 2026 - 2027'],
      [1, 'ITEC101', 'G01', 'Môn mẫu', 3, null, 8, 8, null, 8, 3.5, 'B+'],
      ['- Điểm rèn luyện học kỳ:', 0],
      ['- Điểm rèn luyện tích lũy:', '-'],
    ];
    const parsedZero = parseOuTranscriptRows(zeroRows);
    expect(parsedZero.invalidRows ?? []).toHaveLength(0);
    expect(parsedZero.semesters[0].drlScore).toBe(0);
    expect(parsedZero.semesters[0].cumDrlScore).toBeNull();

    // 2. Malformed & out-of-range DRL values must produce invalidRows (never silently turned into 0 or ignored!)
    const badRows: unknown[][] = [
      HEADER,
      ['Học kỳ 1 - Năm học 2026 - 2027'],
      [1, 'ITEC101', 'G01', 'Môn mẫu', 3, null, 8, 8, null, 8, 3.5, 'B+'],
      ['- Điểm rèn luyện học kỳ:', 'abc'],
      ['- Điểm rèn luyện tích lũy:', 125],
      ['- Điểm trung bình học kỳ hệ 4:', -1],
    ];
    const parsedBad = parseOuTranscriptRows(badRows);
    expect(parsedBad.invalidRows?.length).toBe(3);
    expect(parsedBad.semesters[0].drlScore).toBeNull();
    expect(parsedBad.semesters[0].cumDrlScore).toBeNull();
    expect(parsedBad.semesters[0].termGpa4).toBeNull();

    // 3. Merged single-line OU summary format: 0 valid, blank valid, invalid flagged
    const mergedLineRows: unknown[][] = [
      HEADER,
      ['Học kỳ 1 - Năm học 2026 - 2027'],
      [1, 'ITEC101', 'G01', 'Môn mẫu', 3, null, 8, 8, null, 8, 3.5, 'B+'],
      [
        '- Điểm trung bình học kỳ hệ 4:3.5- Số tín chỉ đạt học kỳ:3- Điểm rèn luyện học kỳ:0- Xếp loại điểm rèn luyện:- Điểm trung bình tích lũy hệ 4:3.5- Số tín chỉ tích lũy:3- Điểm rèn luyện tích lũy:bad',
      ],
    ];
    const parsedMerged = parseOuTranscriptRows(mergedLineRows);
    expect(parsedMerged.semesters[0].drlScore).toBe(0);
    expect(parsedMerged.semesters[0].cumDrlScore).toBeNull();
    expect(parsedMerged.invalidRows).toHaveLength(1);
    expect(parsedMerged.invalidRows?.[0].value).toBe('bad');
  });

  it('FP-D: empty-course semester banner is reported as planned_empty and NOT counted as a finalized semester', () => {
    const rows: unknown[][] = [
      HEADER,
      ['Học kỳ 2 - Năm học 2026 - 2027'],
      ['- Điểm trung bình học kỳ hệ 4:', null],
      ['- Số tín chỉ đạt học kỳ:', null],
      ['- Điểm trung bình tích lũy hệ 4:', 3.77],
      ['- Số tín chỉ tích lũy:', 109],
      ['Học kỳ 1 - Năm học 2026 - 2027'],
      [1, 'ITEC101', 'G01', 'Môn mẫu 1', 3, null, 8, 8, null, 8, 3.5, 'B+'],
      ['- Điểm trung bình học kỳ hệ 4:', 3.5],
      ['- Số tín chỉ đạt học kỳ:', 3],
    ];
    const parsed = parseOuTranscriptRows(rows);
    expect(parsed.semesters.map((s) => s.semesterOrder)).toEqual([20261]);
    expect(parsed.emptySemesters).toEqual([
      {
        semesterOrder: 20262,
        semesterName: 'Học kỳ 2 - Năm học 2026-2027',
        status: 'planned_empty',
      },
    ]);
  });

  it('FP-D: same-semester group-code change triggers conflict (keep/update/add_separate) while cross-semester stays independent', () => {
    const base = parseOuTranscriptRows([
      HEADER,
      ['Học kỳ 1 - Năm học 2026 - 2027'],
      [1, 'QANEW1', 'G01', 'Môn thử 1', 3, null, 8, 8, null, 8, 3.5, 'B+'],
    ]);
    const step1 = planTranscriptMerge([], [], base);

    // Incoming changes group G01 -> G02 in SAME semester 20261
    const changedGroup = parseOuTranscriptRows([
      HEADER,
      ['Học kỳ 1 - Năm học 2026 - 2027'],
      [1, 'QANEW1', 'G02', 'Môn thử 1', 3, null, null, null, null, null, null, null],
    ]);

    // Default ('keep_existing'): 1 conflict surfaced, stays 1 record (no silent 2nd duplicate!)
    const defPlan = planTranscriptMerge(step1.mergedActiveGrades, step1.mergedSummaries, changedGroup);
    expect(defPlan.groupChangeConflicts).toHaveLength(1);
    expect(defPlan.mergedActiveGrades).toHaveLength(1);
    expect(defPlan.mergedActiveGrades[0].groupCode).toBe('G01');
    expect(defPlan.mergedActiveGrades[0].score4).toBe(3.5);

    const conflictKey = defPlan.groupChangeConflicts[0].key;

    // 'update_group': updates groupCode to G02 in-place, preserves ID AND protects finalized score 3.5!
    const updatePlan = planTranscriptMerge(step1.mergedActiveGrades, step1.mergedSummaries, changedGroup, {
      groupChangeChoices: { [conflictKey]: 'update_group' },
    });
    expect(updatePlan.mergedActiveGrades).toHaveLength(1);
    expect(updatePlan.mergedActiveGrades[0].id).toBe(step1.mergedActiveGrades[0].id);
    expect(updatePlan.mergedActiveGrades[0].groupCode).toBe('G02');
    expect(updatePlan.mergedActiveGrades[0].score4).toBe(3.5);

    // 'add_separate': explicitly keeps both rows (2 records)
    const addPlan = planTranscriptMerge(step1.mergedActiveGrades, step1.mergedSummaries, changedGroup, {
      groupChangeChoices: { [conflictKey]: 'add_separate' },
    });
    expect(addPlan.mergedActiveGrades).toHaveLength(2);

    // Cross-semester same course (20262 QANEW1 G02): NEVER merged & 0 groupChangeConflicts!
    const nextSem = parseOuTranscriptRows([
      HEADER,
      ['Học kỳ 2 - Năm học 2026 - 2027'],
      [1, 'QANEW1', 'G02', 'Môn thử 1', 3, null, null, null, null, null, null, null],
    ]);
    const crossSemPlan = planTranscriptMerge(step1.mergedActiveGrades, step1.mergedSummaries, nextSem);
    expect(crossSemPlan.groupChangeConflicts).toHaveLength(0);
    expect(crossSemPlan.mergedActiveGrades).toHaveLength(2);
    expect(crossSemPlan.mergedActiveGrades.map((g) => g.semesterOrder).sort()).toEqual([20261, 20262]);
  });

  it('TKB planScheduleMerge matches synced user-scoped sessions by business key without creating duplicates', () => {
    const syncedSession: ClassSession = {
      id: 'user-scoped-cloud-uuid-0001',
      semesterKey: '20262',
      courseCode: 'ITEC2303',
      courseName: 'Phân tích dữ liệu',
      groupCode: 'IM2402',
      credits: 3,
      className: 'DH24IM02',
      dayOfWeek: 2,
      startPeriod: 1,
      periodCount: 3,
      date: '2027-02-15',
      startAt: '2027-02-15T07:30:00+07:00',
      endAt: '2027-02-15T10:00:00+07:00',
      room: 'NB.A209',
      isOnline: false,
      lecturer: 'H.H.Thiên',
      campusPreset: 'nha_be',
      googleEventId: 'gcal-ev-1',
      gcalSyncStatus: 'synced',
      updatedAt: '2027-01-10T00:00:00.000Z',
      deletedAt: null,
      dirty: false,
    };
    const reimportedLocal: ClassSession = {
      ...syncedSession,
      id: 'local-parser-uuid-9999',
      googleEventId: null,
      gcalSyncStatus: 'pending',
      dirty: true,
    };
    expect(buildSessionBusinessKey(syncedSession)).toBe(buildSessionBusinessKey(reimportedLocal));
    const plan = planScheduleMerge([syncedSession], [reimportedLocal], 'merge');
    expect(plan.addedSessions).toHaveLength(0);
    expect(plan.updatedSessions).toHaveLength(0);
    expect(plan.unchangedSessions).toHaveLength(1);
    expect(plan.unchangedSessions[0].id).toBe('user-scoped-cloud-uuid-0001');
  });
});

// ============================================================================
// PART 2: Real FP01–FP10 Fixture End-to-End Regression Suite
// ============================================================================
describe.skipIf(!HAS_FP_FIXTURES)('OUMate_ImportDiem Full Fixture Regression Suite (FP01–FP10)', () => {
  beforeEach(() => {
    resetMockRemote();
    resetLocalDevice(true);
  });

  it('Guest Milestone Table (6 rows): FP01 (x2) -> FP02 -> FP03 -> FP04 -> FP05 -> FP07 matches every exact metric', async () => {
    const [fp01, fp02, fp03, fp04, fp05, fp07] = await Promise.all([
      loadFp('FP01'),
      loadFp('FP02'),
      loadFp('FP03'),
      loadFp('FP04'),
      loadFp('FP05'),
      loadFp('FP07'),
    ]);

    // Row 1: FP01 imported twice (idempotent, 7 sems, 47 recs, 3.81 / 94, cumDrl 83 from 20252)
    await importTranscriptLocal(fp01.grades, fp01.semesters);
    const re1 = await importTranscriptLocal(fp01.grades, fp01.semesters);
    expect(re1.addedCount).toBe(0);
    expect(re1.updatedCount).toBe(0);
    let g = (await db.gradeRecords.toArray()).filter((x) => !x.deletedAt);
    let s = await db.semesterSummaries.toArray();
    let a = computeGpaAnalytics(g, s);
    expect(g).toHaveLength(47);
    expect(g.filter((x) => x.isExempt)).toHaveLength(6); // Bảo lưu separate, not 8th semester
    expect(s).toHaveLength(7);
    expect(a.gpa4).toBe(3.81);
    expect(a.accumulatedCredits).toBe(94);
    expect(s.find((x) => x.semesterOrder === 20261)?.drlScore).toBeNull();
    expect(a.latestCumDrl).toBe(83);
    expect(a.latestCumDrlSemesterOrder).toBe(20252);

    // Row 2: FP02 (1 HK1 course 3 TC = 3.0 -> GPA 3.79, 97 TC — legitimate decrease!)
    await importTranscriptLocal(fp02.grades, fp02.semesters);
    g = (await db.gradeRecords.toArray()).filter((x) => !x.deletedAt);
    s = await db.semesterSummaries.toArray();
    a = computeGpaAnalytics(g, s);
    expect(s).toHaveLength(7);
    expect(g).toHaveLength(47);
    expect(a.gpa4).toBe(3.79);
    expect(a.accumulatedCredits).toBe(97);
    expect(a.officialCumGpa4).toBe(3.79);
    expect(a.officialCumCredits).toBe(97);
    expect(a.latestCumDrl).toBe(83);

    // Row 3: FP03 (all 5 HK1 courses finalized -> GPA 3.77, 109 TC, termGpa4 = 3.50)
    await importTranscriptLocal(fp03.grades, fp03.semesters);
    g = (await db.gradeRecords.toArray()).filter((x) => !x.deletedAt);
    s = await db.semesterSummaries.toArray();
    a = computeGpaAnalytics(g, s);
    expect(s).toHaveLength(7);
    expect(a.gpa4).toBe(3.77);
    expect(a.accumulatedCredits).toBe(109);
    expect(a.officialCumGpa4).toBe(3.77);
    expect(a.officialCumCredits).toBe(109);
    expect(s.find((x) => x.semesterOrder === 20261)?.termGpa4).toBe(3.5);
    expect(s.find((x) => x.semesterOrder === 20261)?.drlScore).toBeNull();
    expect(a.latestCumDrl).toBe(83);

    // Row 4: FP04 (adds HK1 DRL = 90 / Xuất sắc; cumDrl still 83 from 20252)
    const r4 = await importTranscriptLocal(fp04.grades, fp04.semesters);
    expect(r4.summaryUpdatedCount).toBe(1);
    s = await db.semesterSummaries.toArray();
    a = computeGpaAnalytics((await db.gradeRecords.toArray()).filter((x) => !x.deletedAt), s);
    expect(s.find((x) => x.semesterOrder === 20261)?.drlScore).toBe(90);
    expect(s.find((x) => x.semesterOrder === 20261)?.drlRank).toBe('Xuất sắc');
    expect(a.latestCumDrl).toBe(83);
    expect(a.latestCumDrlSemesterOrder).toBe(20252);

    // Row 5: FP05 (adds HK1 cumDrl = 84)
    const r5 = await importTranscriptLocal(fp05.grades, fp05.semesters);
    expect(r5.summaryUpdatedCount).toBe(1);
    s = await db.semesterSummaries.toArray();
    a = computeGpaAnalytics((await db.gradeRecords.toArray()).filter((x) => !x.deletedAt), s);
    expect(s.find((x) => x.semesterOrder === 20261)?.drlScore).toBe(90);
    expect(a.latestCumDrl).toBe(84);
    expect(a.latestCumDrlSemesterOrder).toBe(20261);

    // Row 6: FP07 (adds 3 pending HK2 courses -> 8 sems, 50 recs, GPA 3.77, 109 TC, DRL 90 / 84)
    await importTranscriptLocal(fp07.grades, fp07.semesters);
    g = (await db.gradeRecords.toArray()).filter((x) => !x.deletedAt);
    s = await db.semesterSummaries.toArray();
    a = computeGpaAnalytics(g, s);
    expect(s).toHaveLength(8);
    expect(g).toHaveLength(50);
    expect(g.filter((x) => x.semesterOrder === 20261 && !x.inProgress)).toHaveLength(5);
    expect(g.filter((x) => x.semesterOrder === 20262 && x.inProgress)).toHaveLength(3);
    expect(a.gpa4).toBe(3.77);
    expect(a.accumulatedCredits).toBe(109);
    expect(a.officialCumGpa4).toBe(3.77);
    expect(a.officialCumCredits).toBe(109);
    expect(s.find((x) => x.semesterOrder === 20261)?.drlScore).toBe(90);
    expect(a.latestCumDrl).toBe(84);
  });

  it('FP-A (P0): FP05 -> Sync -> Offline FP01 -> Reconnect Sync -> Device B preserves every single course grade, 0 duplicates, 0 wiped scores', async () => {
    const fp05 = await loadFp('FP05');
    const fp01 = await loadFp('FP01');

    // Step 1: Device A imports FP05 and syncs cleanly to Cloud
    await importTranscriptLocal(fp05.grades, fp05.semesters);
    const sync1 = await syncWithCloud();
    expect(sync1.ok).toBe(true);

    const gradesAfterSync1 = (await db.gradeRecords.toArray()).filter((g) => !g.deletedAt);
    const sumsAfterSync1 = await db.semesterSummaries.toArray();
    const expectedRecordSnapshot = snapshotByBusinessKey(gradesAfterSync1);
    const statsAfterSync1 = computeGpaAnalytics(gradesAfterSync1, sumsAfterSync1);
    expect(gradesAfterSync1).toHaveLength(47);
    expect(sumsAfterSync1).toHaveLength(7);
    expect(statsAfterSync1.gpa4).toBe(3.77);
    expect(statsAfterSync1.accumulatedCredits).toBe(109);
    expect(statsAfterSync1.inProgressCredits).toBe(0);

    // Step 2: Go OFFLINE and re-import FP01 (older blank HK1 file)
    setOnline(false);
    const previewOffline = planTranscriptMerge(gradesAfterSync1, sumsAfterSync1, fp01);
    expect(previewOffline.addedGrades).toHaveLength(0);
    expect(previewOffline.updatedGrades).toHaveLength(0);
    expect(previewOffline.protectedFinalGrades).toHaveLength(5);
    expect(previewOffline.gradesToWrite).toHaveLength(0);
    expect(previewOffline.summariesToWrite).toHaveLength(0);
    expect(previewOffline.mergedActiveGrades).toHaveLength(47);
    expect(previewOffline.summaryConflicts).toHaveLength(1);
    expect(previewOffline.summaryConflicts[0].isStaleSnapshot).toBe(true);

    // Persist using exact same merge plan
    const importRes = await importTranscriptLocal(fp01.grades, fp01.semesters);
    expect(importRes.addedCount).toBe(0);
    expect(importRes.protectedFinalCount).toBe(5);
    expect(importRes.protectedSummaryCount).toBe(1);

    const localOfflineGrades = (await db.gradeRecords.toArray()).filter((g) => !g.deletedAt);
    expect(localOfflineGrades).toHaveLength(47); // NEVER 94!
    expect(localOfflineGrades.filter((g) => g.dirty)).toHaveLength(0);
    expect(snapshotByBusinessKey(localOfflineGrades)).toEqual(expectedRecordSnapshot);

    // Step 3: Reconnect and sync again
    setOnline(true);
    mockRemote.upserts = [];
    const sync2 = await syncWithCloud();
    expect(sync2.ok).toBe(true);

    // Cloud received ZERO blank pushes and ZERO delete flags!
    const gradeUpserts = mockRemote.upserts
      .filter((u) => u.table === 'grade_records')
      .flatMap((u) => u.rows);
    expect(gradeUpserts).toHaveLength(0);

    // Verify per-record equality on Device A after reconnect
    const localFinalGrades = (await db.gradeRecords.toArray()).filter((g) => !g.deletedAt);
    const localFinalSums = await db.semesterSummaries.toArray();
    const localFinalStats = computeGpaAnalytics(localFinalGrades, localFinalSums);
    expect(localFinalGrades).toHaveLength(47);
    expect(snapshotByBusinessKey(localFinalGrades)).toEqual(expectedRecordSnapshot);
    expect(localFinalStats.gpa4).toBe(3.77);
    expect(localFinalStats.accumulatedCredits).toBe(109);
    expect(localFinalStats.officialCumGpa4).toBe(3.77);
    expect(localFinalStats.officialCumCredits).toBe(109);
    expect(localFinalStats.inProgressCredits).toBe(0);
    expect(localFinalStats.latestCumDrl).toBe(84);

    // Step 4: Device B fresh login & sync — verify per-record equality!
    resetLocalDevice(true);
    const syncB = await syncWithCloud();
    expect(syncB.ok).toBe(true);
    const gradesB = (await db.gradeRecords.toArray()).filter((g) => !g.deletedAt);
    const sumsB = await db.semesterSummaries.toArray();
    const statsB = computeGpaAnalytics(gradesB, sumsB);
    expect(gradesB).toHaveLength(47);
    expect(sumsB).toHaveLength(7);
    expect(snapshotByBusinessKey(gradesB)).toEqual(expectedRecordSnapshot);
    expect(statsB.gpa4).toBe(3.77);
    expect(statsB.accumulatedCredits).toBe(109);
    expect(statsB.officialCumGpa4).toBe(3.77);
    expect(statsB.officialCumCredits).toBe(109);
    expect(statsB.latestCumDrl).toBe(84);
    expect(sumsB.find((s) => s.semesterOrder === 20261)?.drlScore).toBe(90);
  });

  it('FP-A edge cases: double FP01 with sync in between (never 94 rows), network retry, and syncEngine push-guard self-healing dirty blank twin', async () => {
    const fp01 = await loadFp('FP01');
    const fp05 = await loadFp('FP05');

    // Case 1: FP01 -> Sync -> FP01 -> Sync (never temporarily 94 rows!)
    await importTranscriptLocal(fp01.grades, fp01.semesters);
    expect((await syncWithCloud()).ok).toBe(true);

    const preview2 = planTranscriptMerge(
      await db.gradeRecords.toArray(),
      await db.semesterSummaries.toArray(),
      fp01,
    );
    expect(preview2.addedGrades).toHaveLength(0);
    expect(preview2.mergedActiveGrades).toHaveLength(47);

    await importTranscriptLocal(fp01.grades, fp01.semesters);
    expect((await db.gradeRecords.toArray()).filter((g) => !g.deletedAt)).toHaveLength(47);
    mockRemote.upserts = [];
    expect((await syncWithCloud()).ok).toBe(true);
    expect(mockRemote.upserts.filter((u) => u.table === 'grade_records')).toHaveLength(0);

    // Case 2: Upgrade to FP05 with simulated transient network failure -> retry succeeds cleanly
    await importTranscriptLocal(fp05.grades, fp05.semesters);
    mockRemote.failTableOnce = 'grade_records';
    const failSync = await syncWithCloud();
    expect(failSync.message).toContain('GPA chưa sync');
    // Retry succeeds
    const retrySync = await syncWithCloud();
    expect(retrySync.ok).toBe(true);
    expect(
      (await db.gradeRecords.toArray()).filter((g) => g.semesterOrder === 20261 && !g.inProgress),
    ).toHaveLength(5);

    // Case 3: Defense-in-depth — simulate an old buggy client that injected 5 dirty blank P_id twins into IndexedDB!
    const blankHk1FromFp01 = fp01.grades
      .filter((g) => g.semesterOrder === 20261)
      .map((g) => ({ ...g, updatedAt: '2099-01-01T00:00:00.000Z', dirty: true }));
    await db.gradeRecords.bulkPut(blankHk1FromFp01);
    expect((await db.gradeRecords.toArray()).length).toBe(52); // 47 synced + 5 dirty blank twins

    mockRemote.upserts = [];
    const healSync = await syncWithCloud();
    expect(healSync.ok).toBe(true);

    // Cloud MUST NOT receive any blank overwrite, AND local IndexedDB must self-heal back to 47 finalized!
    const pushedBlankHk1 = mockRemote.upserts
      .filter((u) => u.table === 'grade_records')
      .flatMap((u) => u.rows)
      .filter((r) => r.semester_order === 20261 && r.in_progress);
    expect(pushedBlankHk1).toHaveLength(0);

    const healedLocal = (await db.gradeRecords.toArray()).filter((g) => !g.deletedAt);
    expect(healedLocal).toHaveLength(47);
    expect(healedLocal.filter((g) => g.semesterOrder === 20261 && !g.inProgress)).toHaveLength(5);
    expect(computeGpaAnalytics(healedLocal, await db.semesterSummaries.toArray()).gpa4).toBe(3.77);
  });

  it('FP-B (P1): FP05 -> FP01 and FP06 -> FP09 protect official GPA, credits, and cumulative trend chart', async () => {
    const [fp01, fp05, fp06, fp09] = await Promise.all([
      loadFp('FP01'),
      loadFp('FP05'),
      loadFp('FP06'),
      loadFp('FP09'),
    ]);

    // Subcase 1: FP05 -> FP01 (persisted in IndexedDB + reloaded)
    await importTranscriptLocal(fp05.grades, fp05.semesters);
    await importTranscriptLocal(fp01.grades, fp01.semesters);
    const statsAfter51 = computeGpaAnalytics(
      await db.gradeRecords.toArray(),
      await db.semesterSummaries.toArray(),
    );
    expect(statsAfter51.gpa4).toBe(3.77);
    expect(statsAfter51.accumulatedCredits).toBe(109);
    expect(statsAfter51.officialCumGpa4).toBe(3.77);
    expect(statsAfter51.officialCumCredits).toBe(109);
    expect(statsAfter51.officialGpaDiff).toBe(0);
    expect(statsAfter51.officialCreditsDiff).toBe(0);
    expect(statsAfter51.semesterTrends.find((t) => t.semesterOrder === 20261)?.cumGpa4).toBe(3.77);

    // Subcase 2: Fresh profile -> FP06 -> FP09 -> Sync -> Device B
    resetMockRemote();
    resetLocalDevice(true);
    await importTranscriptLocal(fp06.grades, fp06.semesters);
    await importTranscriptLocal(fp09.grades, fp09.semesters);
    const statsAfter69 = computeGpaAnalytics(
      await db.gradeRecords.toArray(),
      await db.semesterSummaries.toArray(),
    );
    expect(statsAfter69.gpa4).toBe(3.77);
    expect(statsAfter69.accumulatedCredits).toBe(109);
    expect(statsAfter69.officialCumGpa4).toBe(3.77);
    expect(statsAfter69.officialCumCredits).toBe(109);
    expect(statsAfter69.officialSummarySemesterOrder).toBe(20261);
    expect(statsAfter69.semesterTrends.find((t) => t.semesterOrder === 20261)?.cumGpa4).toBe(3.77);
    expect(statsAfter69.semesterTrends.find((t) => t.semesterOrder === 20262)?.cumGpa4).toBe(3.77);

    // Sync to Cloud & verify Device B agrees 100%
    expect((await syncWithCloud()).ok).toBe(true);
    resetLocalDevice(true);
    expect((await syncWithCloud()).ok).toBe(true);
    const statsB69 = computeGpaAnalytics(
      await db.gradeRecords.toArray(),
      await db.semesterSummaries.toArray(),
    );
    expect(statsB69.gpa4).toBe(3.77);
    expect(statsB69.accumulatedCredits).toBe(109);
    expect(statsB69.officialCumGpa4).toBe(3.77);
    expect(statsB69.officialCumCredits).toBe(109);
  });

  it('FP-C (P1): FP05 -> FP08 flags DRL diff without silent overwrite, supports opt-in confirmation (decrease & increase)', async () => {
    const [fp05, fp08] = await Promise.all([loadFp('FP05'), loadFp('FP08')]);

    // Default FP05 -> FP08: conflict surfaced, 90 / Xuất sắc / 84 kept by default!
    await importTranscriptLocal(fp05.grades, fp05.semesters);
    const planUnconfirmed = planTranscriptMerge(
      await db.gradeRecords.toArray(),
      await db.semesterSummaries.toArray(),
      fp08,
    );
    expect(planUnconfirmed.updatedGrades).toHaveLength(0);
    expect(planUnconfirmed.summaryConflicts).toHaveLength(1);
    expect(planUnconfirmed.summaryConflicts[0].semesterOrder).toBe(20261);
    expect(planUnconfirmed.summaryConflicts[0].diffs.map((d) => d.field)).toEqual(
      expect.arrayContaining(['drlScore', 'drlRank', 'cumDrlScore']),
    );
    expect(planUnconfirmed.summariesToWrite).toHaveLength(0);

    await importTranscriptLocal(fp08.grades, fp08.semesters);
    let s20261 = (await db.semesterSummaries.toArray()).find((s) => s.semesterOrder === 20261);
    expect(s20261?.drlScore).toBe(90);
    expect(s20261?.drlRank).toBe('Xuất sắc');
    expect(s20261?.cumDrlScore).toBe(84);

    // Explicitly confirmed decrease (90 -> 82, Xuất sắc -> Tốt, 84 -> 83): updates cleanly!
    await importTranscriptLocal(fp08.grades, fp08.semesters, {
      acceptedSummaryConflictOrders: new Set([20261]),
    });
    s20261 = (await db.semesterSummaries.toArray()).find((s) => s.semesterOrder === 20261);
    expect(s20261?.drlScore).toBe(82);
    expect(s20261?.drlRank).toBe('Tốt');
    expect(s20261?.cumDrlScore).toBe(83);

    // Reverse (FP08 -> FP05 increase 82 -> 90, 83 -> 84): also guarded by default, applies on confirmation!
    const planInc = planTranscriptMerge(
      await db.gradeRecords.toArray(),
      await db.semesterSummaries.toArray(),
      fp05,
    );
    expect(planInc.summaryConflicts).toHaveLength(1);
    await importTranscriptLocal(fp05.grades, fp05.semesters, {
      acceptedSummaryConflictOrders: new Set([20261]),
    });
    s20261 = (await db.semesterSummaries.toArray()).find((s) => s.semesterOrder === 20261);
    expect(s20261?.drlScore).toBe(90);
    expect(s20261?.drlRank).toBe('Xuất sắc');
    expect(s20261?.cumDrlScore).toBe(84);
  });

  it('FP-D (P1): FP01 -> FP10 -> FP09 -> FP07 -> FP07 yields exact 8 sems, 50 recs, 5 HK1 final, 3 HK2 pending, preserves TKB HK2 + DRL evidence + Device B', async () => {
    const [fp01, fp07, fp09, fp10] = await Promise.all([
      loadFp('FP01'),
      loadFp('FP07'),
      loadFp('FP09'),
      loadFp('FP10'),
    ]);

    // Pre-existing TKB HK2 (semesterKey = '20262') & saved DRL evidence BEFORE HK1 finalizes
    await updateSettings({ semesterKey: '20262', settingsDirty: true });
    await importSemesterSessionsLocal('20262', [
      {
        id: 'sess-hk2-1',
        semesterKey: '20262',
        courseCode: 'QANEW21',
        courseName: 'Môn thử 21',
        groupCode: 'G01',
        credits: 3,
        className: 'DH24QA',
        dayOfWeek: 3,
        startPeriod: 1,
        periodCount: 3,
        date: '2027-02-16',
        startAt: '2027-02-16T07:30:00+07:00',
        endAt: '2027-02-16T10:00:00+07:00',
        room: 'NB.A101',
        isOnline: false,
        lecturer: 'GV Mẫu',
        campusPreset: 'nha_be',
        googleEventId: null,
        gcalSyncStatus: 'pending',
        updatedAt: '2027-01-05T00:00:00.000Z',
        deletedAt: null,
        dirty: true,
      },
    ]);
    await importDrlActivitiesLocal('20261', [
      {
        id: 'drl-ev-1',
        semesterKey: '20261',
        article: 3,
        eventName: 'Hội thảo sinh viên OU',
        evidenceDetail: 'Tham gia ngày 12/11/2026',
        score: 5,
        maxScore: 5,
        status: 'earned',
        eventType: 'Khác',
        format: 'offline',
        campus: 'Nhà Bè',
        updatedAt: '2026-11-12T10:00:00.000Z',
        deletedAt: null,
        dirty: true,
      },
    ]);

    // Execute exact FP-D chain: FP01 -> FP10 -> FP09 -> FP07 -> FP07
    await importTranscriptLocal(fp01.grades, fp01.semesters);
    await importTranscriptLocal(fp10.grades, fp10.semesters);
    await importTranscriptLocal(fp09.grades, fp09.semesters);
    await importTranscriptLocal(fp07.grades, fp07.semesters);
    const repeat7 = await importTranscriptLocal(fp07.grades, fp07.semesters);
    expect(repeat7.addedCount).toBe(0);
    expect(repeat7.updatedCount).toBe(0);

    // Importing older FP01 afterward MUST NOT change settings.semesterKey ('20262') or regress anything!
    await importTranscriptLocal(fp01.grades, fp01.semesters);
    expect((await db.settings.get('default'))?.semesterKey).toBe('20262');

    const gradesA = (await db.gradeRecords.toArray()).filter((g) => !g.deletedAt);
    const sumsA = await db.semesterSummaries.toArray();
    const statsA = computeGpaAnalytics(gradesA, sumsA);
    expect(sumsA).toHaveLength(8);
    expect(gradesA).toHaveLength(50);
    expect(gradesA.filter((g) => g.semesterOrder === 20261 && !g.inProgress)).toHaveLength(5);
    expect(gradesA.filter((g) => g.semesterOrder === 20262 && g.inProgress)).toHaveLength(3);
    expect(statsA.gpa4).toBe(3.77);
    expect(statsA.accumulatedCredits).toBe(109);
    expect(statsA.officialCumGpa4).toBe(3.77);
    expect(statsA.officialCumCredits).toBe(109);
    expect(sumsA.find((s) => s.semesterOrder === 20261)?.drlScore).toBe(90);
    expect(statsA.latestCumDrl).toBe(84);

    // Sync to Cloud + switch to Device B
    expect((await syncWithCloud()).ok).toBe(true);
    resetLocalDevice(true);
    expect((await syncWithCloud()).ok).toBe(true);

    const gradesB = (await db.gradeRecords.toArray()).filter((g) => !g.deletedAt);
    const sumsB = await db.semesterSummaries.toArray();
    const sessionsB = (await db.classSessions.toArray()).filter((s) => !s.deletedAt);
    const drlB = (await db.drlActivities.toArray()).filter((d) => !d.deletedAt);
    const settingsB = (await db.settings.get('default'))!;
    const statsB = computeGpaAnalytics(gradesB, sumsB);

    expect(settingsB.semesterKey).toBe('20262');
    expect(sessionsB).toHaveLength(1);
    expect(sessionsB[0].courseCode).toBe('QANEW21');
    expect(drlB).toHaveLength(1);
    expect(drlB[0].eventName).toBe('Hội thảo sinh viên OU');
    expect(sumsB).toHaveLength(8);
    expect(gradesB).toHaveLength(50);
    expect(snapshotByBusinessKey(gradesB)).toEqual(snapshotByBusinessKey(gradesA));
    expect(statsB.gpa4).toBe(3.77);
    expect(statsB.accumulatedCredits).toBe(109);
    expect(statsB.latestCumDrl).toBe(84);

    // Re-importing same DRL activity on Device B after sync produces 0 duplicates!
    await importDrlActivitiesLocal('20261', [
      {
        id: 'new-local-drl-id',
        semesterKey: '20261',
        article: 3,
        eventName: 'Hội thảo sinh viên OU',
        evidenceDetail: 'Tham gia ngày 12/11/2026',
        score: 5,
        maxScore: 5,
        status: 'earned',
        eventType: 'Khác',
        format: 'offline',
        campus: 'Nhà Bè',
        updatedAt: '2026-11-12T10:00:00.000Z',
        deletedAt: null,
        dirty: true,
      },
    ]);
    expect((await db.drlActivities.toArray()).filter((d) => !d.deletedAt)).toHaveLength(1);
  });

  it('FP-D banner separator normalization: changing "-" to "–" in FP05 semester headers keeps exact 47 recs & 7 sems', async () => {
    const fp05Rows = await loadFpRows('FP05');
    const fp05 = parseOuTranscriptRows(fp05Rows);
    await importTranscriptLocal(fp05.grades, fp05.semesters);
    expect((await syncWithCloud()).ok).toBe(true);

    // Replace hyphen with en-dash in semester headers
    const altRows = fp05Rows.map((r) =>
      r.map((cell, idx) =>
        idx === 0 && typeof cell === 'string' && cell.startsWith('Học kỳ')
          ? cell.replaceAll('-', '–')
          : cell,
      ),
    );
    const altParsed = parseOuTranscriptRows(altRows);
    const plan = planTranscriptMerge(
      await db.gradeRecords.toArray(),
      await db.semesterSummaries.toArray(),
      altParsed,
    );
    expect(plan.addedGrades).toHaveLength(0);
    expect(plan.updatedGrades).toHaveLength(0);
    expect(plan.mergedActiveGrades).toHaveLength(47);
    expect(plan.mergedSummaries).toHaveLength(7);
  });
});
