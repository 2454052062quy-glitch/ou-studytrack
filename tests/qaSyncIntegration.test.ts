import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readSheet } from 'read-excel-file/node';
import { DEFAULT_CUSTOM_HOURS } from '../src/lib/campusPresets';
import { evaluateLmsLinkHealth } from '../src/lib/lmsLinkHealth';
import { parseOuScheduleRows } from '../src/lib/ouExcelParser';
import {
  computeGpaAnalytics,
  parseOuTranscriptRows,
  planTranscriptMerge,
} from '../src/lib/ouTranscriptParser';
import type {
  AppSettings,
  ClassSession,
  DrlActivity,
  GradeRecord,
  SemesterSummary,
  TaskItem,
} from '../src/types/models';

const QA_FIXTURE_ROOT =
  process.env.QA_OUMATE_DIR || path.resolve(process.cwd(), '.qa_fixtures', 'QA_OUMate');
const HAS_QA_FIXTURES = fs.existsSync(path.join(QA_FIXTURE_ROOT, 'BangDiem', 'muon.xlsx'));

async function loadXlsxRows(folder: 'BangDiem' | 'TKB', fileName: string): Promise<unknown[][]> {
  return (await readSheet(path.join(QA_FIXTURE_ROOT, folder, fileName))) as unknown[][];
}

// ============================================================================
// Mock Supabase Backend (tracks every upsert payload for K35 / C01 / X03 / X04)
// ============================================================================
const mockRemote = {
  userId: 'aaaaaaaa-1111-4111-8111-111111111111',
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
  getCurrentUser: async () => ({ id: mockRemote.userId, email: 'qa@ou.edu.vn' }),
  getAccessToken: async () => 'mock-jwt-token',
}));

// Import modules AFTER vi.mock so syncEngine binds to mock supabase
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

function resetLocalDevice() {
  const storage = new MemoryStorage();
  (globalThis as any).window = {
    localStorage: storage,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  (globalThis as any).localStorage = storage;
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: true },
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

describe.skipIf(!HAS_QA_FIXTURES)('End-to-End localDb + Two-Device Cloud Sync Integration (K35, C01, X03, X04, X11)', () => {
  beforeEach(() => {
    resetMockRemote();
    resetLocalDevice();
  });

  it('K35 inverted + C01: Device A imports muon + k2 + tkb2 + LMS /261/ -> sends 0 deleted_at flags; Device B converges to 20262 with identical LMS mismatch alert', async () => {
    const muon = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'muon.xlsx'));
    const k2 = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'k2.xlsx'));
    const tkb2 = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb2.xlsx'), {
      campusPreset: 'nha_be',
      customHours: DEFAULT_CUSTOM_HOURS,
    });

    // --- Device A ---
    const lms261 =
      'https://lms.ou.edu.vn/261/calendar/export_execute.php?userid=999999&authtoken=mocktoken&preset_what=all&preset_time=recentupcoming';
    await updateSettings({ lmsIcsUrl: lms261, semesterKey: '20262', settingsDirty: true });
    await importSemesterSessionsLocal(tkb2.semesterKey, tkb2.sessions, { mode: 'merge' });
    await importTranscriptLocal(muon.grades, muon.semesters);

    const syncA1 = await syncWithCloud();
    expect(syncA1.ok).toBe(true);

    // Import k2.xlsx on Device A and sync again (K35 scenario!)
    await importTranscriptLocal(k2.grades, k2.semesters);
    const syncA2 = await syncWithCloud();
    expect(syncA2.ok).toBe(true);

    // K35 inverted assertion: ZERO deleted_at flags were EVER pushed to grade_records!
    const allGradeUpserts = mockRemote.upserts
      .filter((u) => u.table === 'grade_records')
      .flatMap((u) => u.rows);
    expect(allGradeUpserts.some((r) => r.deleted_at !== null)).toBe(false);

    // All 3 grades remain active remotely
    const remoteGrades = Array.from(mockRemote.tables.grade_records.values());
    expect(remoteGrades.filter((r) => !r.deleted_at)).toHaveLength(3);

    // --- Device B (brand-new device starting on default semesterKey '20261') ---
    resetLocalDevice();
    expect((await db.settings.get('default'))?.semesterKey).toBe('20261');

    const syncB = await syncWithCloud();
    expect(syncB.ok).toBe(true);

    const settingsB = (await db.settings.get('default'))!;
    const sessionsB = (await db.classSessions.toArray()).filter((s) => !s.deletedAt);
    const gradesB = (await db.gradeRecords.toArray()).filter((g) => !g.deletedAt);
    const summariesB = await db.semesterSummaries.toArray();

    // C01: Device B converges cleanly to semesterKey = '20262', 3 HK2 sessions, 3 grades, GPA 3.50, 6 TC!
    expect(settingsB.semesterKey).toBe('20262');
    expect(sessionsB).toHaveLength(3);
    expect(gradesB).toHaveLength(3);
    expect(computeGpaAnalytics(gradesB, summariesB).gpa4).toBe(3.5);
    expect(computeGpaAnalytics(gradesB, summariesB).accumulatedCredits).toBe(6);

    // Device B shows the EXACT SAME LMS /261/ mismatch alert as Device A!
    const healthB = evaluateLmsLinkHealth({
      lmsIcsUrl: settingsB.lmsIcsUrl,
      semesterKey: settingsB.semesterKey,
    });
    expect(healthB.status).toBe('semester_mismatch');
    expect(healthB.badge).toContain('/261/');
    expect(healthB.badge).toContain('262');
  });

  it('X03 & X04: keeps dirty flags on failed grade push, recovers cleanly on retry, and blocks remote blank row from downgrading finalized local grade', async () => {
    const muon = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'muon.xlsx'));
    await importTranscriptLocal(muon.grades, muon.semesters);

    // X04: Simulate network failure on grade_records upsert
    mockRemote.failTableOnce = 'grade_records';
    const resFail = await syncWithCloud();
    expect(resFail.message).toContain('GPA chưa sync');
    // Local grades MUST stay dirty so next sync retries safely!
    const stillDirty = (await db.gradeRecords.toArray()).filter((g) => g.dirty);
    expect(stillDirty).toHaveLength(3);

    // Retry succeeds cleanly with 0 duplicates and clears dirty flags
    const resRetry = await syncWithCloud();
    expect(resRetry.ok).toBe(true);
    expect((await db.gradeRecords.toArray()).filter((g) => g.dirty)).toHaveLength(0);
    expect(mockRemote.tables.grade_records.size).toBe(3);

    // X03: Simulate an outdated device pushing a blank grade with a NEWER clock timestamp onto Cloud for ITEC1002
    const remoteItec1002 = Array.from(mockRemote.tables.grade_records.values()).find(
      (r) => r.course_code === 'ITEC1002',
    );
    expect(remoteItec1002).toBeDefined();
    mockRemote.tables.grade_records.set(remoteItec1002.id, {
      ...remoteItec1002,
      score_10: null,
      score_4: null,
      letter_grade: '',
      in_progress: true,
      updated_at: '2099-01-01T00:00:00.000Z',
    });

    // Sync pulls -> bidirectional G02 guard MUST protect local finalized 3.0!
    await syncWithCloud();
    const localItec1002 = (await db.gradeRecords.toArray()).find(
      (g) => g.courseCode === 'ITEC1002',
    );
    expect(localItec1002?.score4).toBe(3.0);
    expect(localItec1002?.inProgress).toBe(false);
  });

  it('X11 & Section 3.3 edge variants: preserves earned DRL on partial import, supports grade review decrease when confirmed, and keeps intentionally soft-deleted rows deleted', async () => {
    // X11: Partial DRL import merges without wiping existing earned activities
    await importDrlActivitiesLocal('20261', [
      {
        id: 'drl-1',
        semesterKey: '20261',
        article: 1,
        eventName: 'Hội thảo AI',
        evidenceDetail: 'Tham gia đầy đủ',
        score: 5,
        maxScore: 20,
        status: 'earned',
        eventType: 'Workshop',
        format: 'online',
        campus: 'Online',
        updatedAt: '2026-12-01T00:00:00Z',
        deletedAt: null,
        dirty: true,
      },
    ]);
    await importDrlActivitiesLocal('20261', [
      {
        id: 'drl-2',
        semesterKey: '20261',
        article: 2,
        eventName: 'Hiến máu tình nguyện',
        evidenceDetail: 'Giấy chứng nhận',
        score: 8,
        maxScore: 25,
        status: 'earned',
        eventType: 'Khác',
        format: 'offline',
        campus: 'Nhà Bè',
        updatedAt: '2026-12-10T00:00:00Z',
        deletedAt: null,
        dirty: true,
      },
    ]);
    const activeDrl = (await db.drlActivities.toArray()).filter((d) => !d.deletedAt);
    expect(activeDrl.map((d) => d.id).sort()).toEqual(['drl-1', 'drl-2']);

    // Section 3.3: Finalized score decrease after phúc khảo requires explicit confirmation
    const muon = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'muon.xlsx'));
    const existing = planTranscriptMerge([], [], muon).mergedActiveGrades;
    const target = existing.find((g) => g.courseCode === 'ITEC1001')!;
    const loweredIncoming = {
      ...muon,
      grades: muon.grades.map((g) =>
        g.courseCode === 'ITEC1001'
          ? { ...g, score10: 7.5, score4: 3.0, letterGrade: 'B' as const }
          : g,
      ),
    };

    // Without confirmation -> flagged as scoreConflict & keeps existing 4.0!
    const unconfirmed = planTranscriptMerge(existing, muon.semesters, loweredIncoming);
    expect(unconfirmed.scoreConflicts).toHaveLength(1);
    expect(
      unconfirmed.mergedActiveGrades.find((g) => g.courseCode === 'ITEC1001')?.score4,
    ).toBe(4.0);

    // With explicit confirmation -> updates smoothly to 3.0 (supports phúc khảo decrease!)
    const confirmed = planTranscriptMerge(existing, muon.semesters, loweredIncoming, {
      acceptedScoreConflictIds: new Set([target.id]),
    });
    expect(confirmed.scoreConflicts).toHaveLength(0);
    expect(
      confirmed.mergedActiveGrades.find((g) => g.courseCode === 'ITEC1001')?.score4,
    ).toBe(3.0);

    // Section 3.3: Intentionally soft-deleted course does NOT silently resurrect on re-import
    const withIntentionalDelete = existing.map((g) =>
      g.courseCode === 'ITEC1001' ? { ...g, deletedAt: '2026-12-28T00:00:00Z' } : g,
    );
    const reimported = planTranscriptMerge(withIntentionalDelete, muon.semesters, muon);
    expect(reimported.mergedActiveGrades.some((g) => g.courseCode === 'ITEC1001')).toBe(false);
  });
});
