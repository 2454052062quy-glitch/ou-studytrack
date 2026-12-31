import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readSheet } from 'read-excel-file/node';
import { DEFAULT_CUSTOM_HOURS } from '../src/lib/campusPresets';
import {
  loadDrlImportBatches,
  loadSavedDrlViewedSemester,
  saveDrlViewedSemester,
} from '../src/lib/drlImportBatches';
import {
  buildCleanLinesFromPdfRows,
  buildCommonOuSemesterKeys,
  checkDrlRegulationCompatibility,
  classifyDrlScore,
  computeCappedDrlTotal,
  computeDrlSemesterBreakdown,
  detectDrlEventType,
  extractPdfRowsFromPageItems,
  isValidOuSemesterKey,
  normalizeOuSemesterKey,
  parseOuDrlText,
  planDrlImportMerge,
  rekeyParsedDrlResult,
  resolveDrlSemesterSuggestions,
  smartJoinWrappedText,
  validateOuSemesterKey,
} from '../src/lib/ouDrlParser';
import { parseOuScheduleRows } from '../src/lib/ouExcelParser';
import { computeGpaAnalytics, parseOuTranscriptRows } from '../src/lib/ouTranscriptParser';
import type {
  AppSettings,
  ClassSession,
  DrlActivity,
  GradeRecord,
  ParsedDrlResult,
  SemesterSummary,
  TaskItem,
} from '../src/types/models';

const QA_DRL_DIR =
  process.env.QA_DRL_DIR || path.resolve(process.cwd(), '.qa_fixtures', 'QA_DRL');
const HAS_DRL_FIXTURES = fs.existsSync(path.join(QA_DRL_DIR, 'R00_253.pdf'));

async function parsePdfFixture(fileName: string, semesterKey: string): Promise<ParsedDrlResult> {
  const data = new Uint8Array(fs.readFileSync(path.join(QA_DRL_DIR, fileName)));
  const pdf = await pdfjsLib.getDocument({ data, useSystemFonts: true }).promise;
  const pages: Array<Array<{ str?: unknown; transform?: number[]; width?: number }>> = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    pages.push(content.items as Array<{ str?: unknown; transform?: number[]; width?: number }>);
  }
  const rows = extractPdfRowsFromPageItems(pages);
  const cleanLines = buildCleanLinesFromPdfRows(rows);
  return parseOuDrlText(cleanLines.join('\n'), semesterKey, {
    origin: 'pdf',
    fileName,
    pageCount: pdf.numPages,
  });
}

// ============================================================================
// Mock Supabase Backend for DRL Two-Device & Offline Sync Tests
// ============================================================================
const mockRemote = {
  userId: 'cccccccc-3333-4333-8333-333333333333',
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
    if (singleMode) return Promise.resolve({ data: rows[0] ?? null, error: null });
    return Promise.resolve({ data: rows, error: null });
  };

  const builder: any = {
    select() { return builder; },
    eq(col: string, val: unknown) { filters.push((r) => r[col] === val); return builder; },
    neq(col: string, val: unknown) { filters.push((r) => r[col] !== val); return builder; },
    not() { return builder; },
    order() { return builder; },
    limit() { return builder; },
    maybeSingle() { singleMode = true; return execSelect(); },
    upsert(payload: any | any[], opts?: { onConflict?: string }) {
      const rows = Array.isArray(payload) ? payload : [payload];
      if (mockRemote.failTableOnce === tableName) {
        mockRemote.failTableOnce = null;
        return Promise.resolve({ data: null, error: { message: 'Simulated network drop on ' + tableName } });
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
    then(resolve: any, reject: any) { return execSelect().then(resolve, reject); },
  };
  return builder;
}

vi.mock('../src/lib/supabaseClient', () => ({
  isSupabaseConfigured: true,
  supabase: { from: (table: string) => makeQueryBuilder(table) },
  getCurrentUser: async () => ({ id: mockRemote.userId, email: 'qa-drl@ou.edu.vn' }),
  getAccessToken: async () => 'mock-jwt-token',
}));

import {
  db,
  DEFAULT_APP_SETTINGS,
  importDrlMergePlanLocal,
  importSemesterSessionsLocal,
  importTranscriptLocal,
  moveDrlImportBatchSemesterLocal,
  rollbackDrlImportBatchLocal,
  saveDrlActivityLocal,
  softDeleteDrlActivityLocal,
  updateDrlActivityTitleLocal,
  updateSettings,
} from '../src/db/localDb';
import { syncWithCloud } from '../src/lib/syncEngine';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  key(i: number) { return Array.from(this.map.keys())[i] ?? null; }
  removeItem(k: string) { this.map.delete(k); }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
}

function createInMemoryTable<T extends Record<string, any>>(pk: keyof T = 'id') {
  const store = new Map<string, T>();
  return {
    async toArray() { return Array.from(store.values()).map((v) => structuredClone(v)); },
    async get(key: string) { const v = store.get(key); return v ? structuredClone(v) : undefined; },
    async put(item: T) { store.set(String(item[pk]), structuredClone(item)); return item[pk]; },
    async bulkPut(items: T[]) { for (const i of items) store.set(String(i[pk]), structuredClone(i)); },
    async update(key: string, patch: Partial<T>) {
      const cur = store.get(key);
      if (!cur) return 0;
      store.set(key, structuredClone({ ...cur, ...patch }));
      return 1;
    },
    async bulkDelete(keys: string[]) { for (const k of keys) store.delete(k); },
    async clear() { store.clear(); },
    filter(pred: (item: T) => boolean) {
      return {
        async toArray() {
          return Array.from(store.values()).filter(pred).map((v) => structuredClone(v));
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

// ============================================================================
// PART 1: Always-on Synthetic Invariants (DR10, DR11, DR13, Section 3, 4, 5)
// ============================================================================
describe('DRL Core Invariants (Synthetic — Always Runs)', () => {
  it('DR10 & DR11: strict semester validation rejects 269/abc/empty, preserves abnormal keys, and steps 20253 -> 20261', () => {
    expect(validateOuSemesterKey('253')).toEqual({ valid: true, normalized: '20253' });
    expect(validateOuSemesterKey('20253')).toEqual({ valid: true, normalized: '20253' });
    expect(validateOuSemesterKey('261')).toEqual({ valid: true, normalized: '20261' });
    expect(validateOuSemesterKey('269').valid).toBe(false);
    expect(validateOuSemesterKey('abc').valid).toBe(false);
    expect(validateOuSemesterKey('').valid).toBe(false);
    expect(validateOuSemesterKey('261abc').valid).toBe(false);

    // Preserves legacy abnormal keys untouched (never silently converts to 20261!)
    expect(normalizeOuSemesterKey('269')).toBe('269');
    expect(normalizeOuSemesterKey('abc')).toBe('abc');
    expect(isValidOuSemesterKey('269')).toBe(false);

    // DR10: From 253 (20253), adjacent terms across academic year include 20261 & 20262!
    const from253 = buildCommonOuSemesterKeys('20253');
    expect(from253).toContain('20261');
    expect(from253).toContain('20262');
    expect(from253).toContain('20253');
  });

  it('Section 3: contextual event classification, mid-word wrap join, soft-hyphen, scanned PDF & mismatch diagnostics', () => {
    // Must NOT classify "Sinh viên chấp hành quy chế thi tại trường" as "Cuộc thi"!
    expect(detectDrlEventType('Sinh viên chấp hành quy chế thi tại trường')).toBe('Khác');
    expect(detectDrlEventType('Cuộc thi trực tuyến “Tìm hiểu về Đoàn – Hội các cấp”')).toBe('Cuộc thi');
    expect(detectDrlEventType('MINIGAME “Nhịp điệu mùa hè”')).toBe('Minigame');

    // Smart Vietnamese mid-word wrap join (repairs "nghi" + "ệp" -> "nghiệp", keeps normal inter-word spaces!)
    expect(smartJoinWrappedText(['Chuyên đề hướng nghi', 'ệp và kỹ năng']).display).toBe(
      'Chuyên đề hướng nghiệp và kỹ năng',
    );
    expect(smartJoinWrappedText(['Chuyên đề hướng', 'nghiệp và kỹ năng']).display).toBe(
      'Chuyên đề hướng nghiệp và kỹ năng',
    );
    expect(smartJoinWrappedText(['Hoạt động học', 'ở trường']).display).toBe(
      'Hoạt động học ở trường',
    );
    expect(smartJoinWrappedText(['Khảo sát hướng\u00AD', 'nghiệp']).display).toBe(
      'Khảo sát hướngnghiệp',
    );

    // Protects numbers at end of titles ("năm 2026", "nhóm 3", "lần 2")
    const parsedNum = parseOuDrlText(
      `Điều 2: Hoạt động nhóm 2 2 20\nHội thảo sáng tạo năm 2026\n3\n1 Tham gia 2\nTổng cộng: 2`,
      '20261',
    );
    expect(parsedNum.activities[0].eventName).toBe('Hội thảo sáng tạo năm 2026');
    expect(parsedNum.activities[0].maxScore).toBe(3);

    // Empty / scanned PDF detected cleanly (never valid empty!)
    const scanned = parseOuDrlText('   ', '20261', { origin: 'pdf', pageCount: 2 });
    expect(scanned.activities).toHaveLength(0);
    expect(scanned.diagnostics?.isLikelyScannedOrEmpty).toBe(true);

    // Printed-vs-summed article mismatch & total mismatch surfaced in diagnostics
    const mismatched = parseOuDrlText(
      `Điều 2: Hoạt động 10 20\nHoạt động X 3\n1 Tham gia 2\nTổng cộng: 10`,
      '20261',
    );
    expect(mismatched.diagnostics?.articleMismatches).toEqual([
      { article: 2, printedEarned: 10, summedActivities: 2 },
    ]);
    expect(mismatched.diagnostics?.totalMismatch).toBe(true);

    // Two distinct real activities with the EXACT SAME name in one PDF stay separate (occurrenceIndex 0 & 1)!
    const dupSameName = parseOuDrlText(
      `Điều 3: Hoạt động 4 20\nHiến máu nhân đạo 2\n1 Tham gia 2\nHiến máu nhân đạo 2\n2 Tham gia 2\nTổng cộng: 4`,
      '20261',
    );
    expect(dupSameName.activities).toHaveLength(2);
    expect(dupSameName.activities[0].id).not.toBe(dupSameName.activities[1].id);
    expect(dupSameName.activities[0].occurrenceIndex).toBe(0);
    expect(dupSameName.activities[1].occurrenceIndex).toBe(1);

    // Scaled / shifted PDF column geometry (2x scale & offset margins) parses cleanly via header calibration!
    const scaledLines = buildCleanLinesFromPdfRows([
      {
        minX: 120,
        text: 'STT MINH CHỨNG ĐIỂM SV ĐIỂM TỐI ĐA',
        runs: [
          { x: 120, y: 760, w: 30, str: 'STT' },
          { x: 350, y: 760, w: 100, str: 'MINH CHỨNG' },
          { x: 700, y: 760, w: 70, str: 'ĐIỂM SV' },
          { x: 880, y: 760, w: 90, str: 'ĐIỂM TỐI ĐA' },
        ],
      },
      { minX: 96, text: 'Điều 2: Tinh thần học' },
      { minX: 720, text: '2 20' },
      { minX: 96, text: 'tập' },
      { minX: 135, text: 'Hội thảo kỹ năng 3' },
      { minX: 126, text: '1 Tham gia 2' },
    ]);
    const parsedScaled = parseOuDrlText(scaledLines.join('\n'), '20261');
    expect(parsedScaled.activities).toHaveLength(1);
    expect(parsedScaled.activities[0].eventName).toBe('Hội thảo kỹ năng');
    expect(parsedScaled.activities[0].score).toBe(2);

    // Partial PDF containing only shared-cap Điều 3 (20đ in both eras) reports insufficient regulation signal!
    const partialArt3 = parseOuDrlText(
      `Điều 3: Hoạt động chung 3 20\nHoạt động mẫu 3\n1 Tham gia 3\nTổng cộng: 3`,
      '20261',
    );
    expect(partialArt3.regulationSignals?.detectedEra).toBe('insufficient');
    expect(checkDrlRegulationCompatibility(partialArt3, '20261').severity).toBe('warning');
  });

  it('QA02 (P1): 253 -> 261 with generic PDF filename NEVER auto-suggests 271; surfaces compatible choices with active TKB 261 first and leaves historical 271 untouched', () => {
    const sampleNewRegText = [
      'ĐIỂM RÈN LUYỆN SINH VIÊN',
      'Điều 2: Trách nhiệm, tinh thần và thái độ trong học tập 4 20',
      'Tham gia sinh hoạt công dân đầu năm 4',
      '1 Tham gia 4',
      'Điều 3: Trách nhiệm tham gia các hoạt động chính trị - xã hội 8 20',
      'Tham gia ngày hội việc làm 8',
      '2 Tham gia 8',
      'Điều 4: Trách nhiệm công dân trong quan hệ cộng đồng 3 15',
      'Hiến máu nhân đạo tại cơ sở 3',
      '3 Tham gia 3',
      'Tổng cộng: 15',
    ].join('\n');

    // User is on 253 and uploads a 261 PDF whose filename has NO semester code
    const parsedOn253 = parseOuDrlText(sampleNewRegText, '20253', {
      origin: 'pdf',
      fileName: 'InKetQuaRenLuyen.pdf',
    });
    const mergePlan253 = planDrlImportMerge([], parsedOn253, '20253');
    expect(mergePlan253.regulationCompatibility.severity).toBe('conflict');

    // commonSemesters contains 20271 from +3 step — QA02 MUST NOT auto-suggest 20271!
    const common = buildCommonOuSemesterKeys('20253', ['20261']);
    expect(common).toContain('20271');

    const suggestion253To261 = resolveDrlSemesterSuggestions({
      parsed: parsedOn253,
      mergePlan: mergePlan253,
      targetSemesterKey: '20253',
      commonSemesters: common,
      availableContextSemesters: ['20253', '20261'],
      activeTkbSemesterKey: '20261',
      fileName: 'InKetQuaRenLuyen.pdf',
    });

    expect(suggestion253To261.directSuggestion).toBeNull();
    expect(suggestion253To261.requiresManualChoice).toBe(true);
    expect(suggestion253To261.compatibleChoices.map((c) => c.semesterKey)).not.toContain('20271');
    expect(suggestion253To261.compatibleChoices[0]).toEqual({
      semesterKey: '20261',
      isActiveTkb: true,
      isInUserContext: true,
    });
    expect(suggestion253To261.compatibleChoices.map((c) => c.semesterKey)).toContain('20262');

    // 261 -> 262 transition: compatible regulation, no auto-creation of 271
    const parsedOn262 = rekeyParsedDrlResult(parsedOn253, '20262');
    const mergePlan262 = planDrlImportMerge([], parsedOn262, '20262');
    expect(mergePlan262.regulationCompatibility.severity).toBe('ok');
    const suggestion261To262 = resolveDrlSemesterSuggestions({
      parsed: parsedOn262,
      mergePlan: mergePlan262,
      targetSemesterKey: '20262',
      commonSemesters: buildCommonOuSemesterKeys('20262', ['20261', '20262']),
      availableContextSemesters: ['20261', '20262'],
      activeTkbSemesterKey: '20262',
      fileName: 'InKetQuaRenLuyen.pdf',
    });
    expect(suggestion261To262.directSuggestion).toBeNull();
    expect(suggestion261To262.compatibleChoices.map((c) => c.semesterKey)).not.toContain('20271');
  });
});

// ============================================================================
// PART 2: Full DR01–DR17 Regression Suite Using Real QA_DRL PDFs & Excels
// ============================================================================
describe.skipIf(!HAS_DRL_FIXTURES)('OUMate QA DRL Full Regression Suite (DR01–DR17)', () => {
  beforeEach(() => {
    resetMockRemote();
    resetLocalDevice(true);
  });

  it('DR01 & DR02: 253 (37/85) & 261 (7/15) stay isolated across re-imports & reload; DRL never creates GPA summaries', async () => {
    const r00 = await parsePdfFixture('R00_253.pdf', '253');
    expect(r00.activities).toHaveLength(37);
    expect(r00.totalScore).toBe(85);

    const c1 = await importDrlMergePlanLocal(r00, '253');
    expect(c1.semesterKey).toBe('20253');
    expect(c1.afterCount).toBe(37);
    expect(c1.afterCappedScore).toBe(85);
    expect(classifyDrlScore(c1.afterCappedScore, '20253').label).toBe('Tốt');

    // Re-import using 20253 -> 0 writes, single key 20253
    const c1b = await importDrlMergePlanLocal(r00, '20253');
    expect(c1b.writtenCount).toBe(0);
    const uniqueKeys1 = new Set((await db.drlActivities.toArray()).map((a) => a.semesterKey));
    expect(Array.from(uniqueKeys1)).toEqual(['20253']);

    // DR02: Import 261 (7/15) and re-import both
    const r02 = await parsePdfFixture('R02_261.pdf', '261');
    const c2 = await importDrlMergePlanLocal(r02, '20261');
    expect(c2.afterCount).toBe(7);
    expect(c2.afterCappedScore).toBe(15);

    const c1c = await importDrlMergePlanLocal(r00, '20253');
    const c2b = await importDrlMergePlanLocal(r02, '20261');
    expect(c1c.writtenCount).toBe(0);
    expect(c2b.writtenCount).toBe(0);

    const all = (await db.drlActivities.toArray()).filter((a) => !a.deletedAt);
    expect(all.filter((a) => a.semesterKey === '20253')).toHaveLength(37);
    expect(all.filter((a) => a.semesterKey === '20261')).toHaveLength(7);
    expect(await db.semesterSummaries.toArray()).toHaveLength(0); // DRL never fabricates GPA summaries!
  });

  it('DR03, DR04, DR05 & DR17: R01->R02->R03->R03 (0 writes on repeat), R02->R04 (15->16), R04->R02 (guarded 16 unless confirmed)', async () => {
    const [r01, r02, r03, r04] = await Promise.all([
      parsePdfFixture('R01_261.pdf', '20261'),
      parsePdfFixture('R02_261.pdf', '20261'),
      parsePdfFixture('R03_261.pdf', '20261'),
      parsePdfFixture('R04_261.pdf', '20261'),
    ]);

    // DR03: R01 -> R02 -> R03 -> R03
    const s1 = await importDrlMergePlanLocal(r01, '20261');
    expect([s1.afterCount, s1.afterCappedScore]).toEqual([2, 4]);
    const s2 = await importDrlMergePlanLocal(r02, '20261');
    expect([s2.afterCount, s2.afterCappedScore]).toEqual([7, 15]);
    const s3 = await importDrlMergePlanLocal(r03, '20261');
    expect([s3.afterCount, s3.afterCappedScore]).toEqual([8, 17]);

    // DR17: Repeat R03 -> exact 0 DB writes, 0 added, 0 updated, 8 unchanged!
    const s3Repeat = await importDrlMergePlanLocal(r03, '20261');
    expect(s3Repeat.writtenCount).toBe(0);
    expect(s3Repeat.addedCount).toBe(0);
    expect(s3Repeat.updatedCount).toBe(0);
    expect(s3Repeat.unchangedCount).toBe(8);
    expect(s3Repeat.batchId).toBeNull();

    // Fresh DB for DR04 & DR05
    resetLocalDevice(true);
    await importDrlMergePlanLocal(r02, '20261');

    // DR04: R02 -> R04 (first activity 2 -> 3, total 15 -> 16)
    const s4 = await importDrlMergePlanLocal(r04, '20261');
    expect(s4.afterCount).toBe(7);
    expect(s4.afterCappedScore).toBe(16);
    expect(s4.updatedCount).toBe(1);

    // DR05: R04 -> older R02 (3 -> 2): MUST flag scoreConflict & keep 16 by default!
    const planDrop = planDrlImportMerge(await db.drlActivities.toArray(), r02, '20261');
    expect(planDrop.scoreConflicts).toHaveLength(1);
    expect(planDrop.scoreConflicts[0].existingScore).toBe(3);
    expect(planDrop.scoreConflicts[0].incomingScore).toBe(2);
    expect(planDrop.afterCappedScore).toBe(16);

    const unconfirmedDrop = await importDrlMergePlanLocal(r02, '20261');
    expect(unconfirmedDrop.afterCappedScore).toBe(16);
    expect(unconfirmedDrop.writtenCount).toBe(0);

    // Explicit user confirmation accepts decrease (16 -> 15)!
    const conflictId = planDrop.scoreConflicts[0].existingId;
    const confirmedDrop = await importDrlMergePlanLocal(r02, '20261', {
      acceptedScoreConflictIds: new Set([conflictId]),
    });
    expect(confirmedDrop.afterCappedScore).toBe(15);
    expect(confirmedDrop.updatedCount).toBe(1);
  });

  it('DR06, DR07 & DR09 (P0/P1): hard-blocks cross-regulation mismatch (253<->261) and recomputes score live when switching target semester', async () => {
    const r00 = await parsePdfFixture('R00_253.pdf', '20261'); // parsed while modal was on 261
    const r02 = await parsePdfFixture('R02_261.pdf', '20261');

    // DR06 (P0): Importing 253 PDF into 261 MUST be blocked by regulation compatibility check!
    await importDrlMergePlanLocal(r02, '20261');
    const planDr06 = planDrlImportMerge(await db.drlActivities.toArray(), r00, '20261');
    expect(planDr06.regulationCompatibility.severity).toBe('conflict');
    expect(planDr06.regulationCompatibility.mismatchedArticles.length).toBeGreaterThanOrEqual(3);
    await expect(importDrlMergePlanLocal(r00, '20261')).rejects.toThrow(/Xung đột quy chế/i);
    // 261 remains untouched at 7/15!
    const active261 = (await db.drlActivities.toArray()).filter((a) => !a.deletedAt && a.semesterKey === '20261');
    expect(active261).toHaveLength(7);
    expect(computeCappedDrlTotal(active261, '20261')).toBe(15);

    // DR09 (P1): Switching target semester from 261 -> 253 immediately recalculates preview totalScore from 79 -> 85!
    expect(r00.totalScore).toBe(79); // was initially capped under wrong 261
    const switched253 = rekeyParsedDrlResult(r00, '253');
    expect(switched253.semesterKey).toBe('20253');
    expect(switched253.totalScore).toBe(85);
    expect(switched253.diagnostics?.totalMismatch).toBe(false);
    const saved253 = await importDrlMergePlanLocal(r00, '253');
    expect(saved253.afterCount).toBe(37);
    expect(saved253.afterCappedScore).toBe(85);

    // DR07 (P0): Importing 261 PDF into 253 MUST be blocked by regulation compatibility check!
    const planDr07 = planDrlImportMerge(await db.drlActivities.toArray(), r02, '20253');
    expect(planDr07.regulationCompatibility.severity).toBe('conflict');
    await expect(importDrlMergePlanLocal(r02, '20253')).rejects.toThrow(/Xung đột quy chế/i);
    const active253 = (await db.drlActivities.toArray()).filter((a) => !a.deletedAt && a.semesterKey === '20253');
    expect(active253).toHaveLength(37);
    expect(computeCappedDrlTotal(active253, '20253')).toBe(85);
  });

  it('DR08 (P0) + Batch Rollback & Move-Semester: TKB 262 does NOT hijack DRL viewed semester, cross-semester overlap warns, and wrong-semester batch can be moved/undone cleanly', async () => {
    const r01 = await parsePdfFixture('R01_261.pdf', '20261');
    const r02 = await parsePdfFixture('R02_261.pdf', '20261');
    const tkb2Rows = (await readSheet(path.join(QA_DRL_DIR, 'tkb2.xlsx'))) as unknown[][];
    const tkb2 = parseOuScheduleRows(tkb2Rows, {
      campusPreset: 'nha_be',
      customHours: DEFAULT_CUSTOM_HOURS,
    });

    // Step 1: Import R01 into 20261 and persist viewed DRL semester independently
    await importDrlMergePlanLocal(r01, '20261');
    saveDrlViewedSemester('20261');

    // Step 2: Import TKB HK2 (20262) -> updates settings.semesterKey to 20262
    await importSemesterSessionsLocal(tkb2.semesterKey, tkb2.sessions, { mode: 'merge' });
    await updateSettings({ semesterKey: tkb2.semesterKey });
    expect((await db.settings.get('default'))?.semesterKey).toBe('20262');

    // Reload simulation: saved DRL viewed semester MUST still be '20261', NOT hijacked to '20262'!
    expect(loadSavedDrlViewedSemester()).toBe('20261');

    // Even if user manually picks 20262 for R02, cross-semester overlap immediately flags 2 matching items in 20261!
    const wrongSemPlan = planDrlImportMerge(await db.drlActivities.toArray(), r02, '20262');
    expect(wrongSemPlan.crossSemesterOverlaps).toHaveLength(1);
    expect(wrongSemPlan.crossSemesterOverlaps[0].otherSemesterKey).toBe('20261');
    expect(wrongSemPlan.crossSemesterOverlaps[0].matchedCount).toBe(2);

    // Suppose user still accidentally saved a batch into 20262 -> Move-Semester recovers 20262 cleanly to 0 and merges into 20261 (7/15)!
    const accidental = await importDrlMergePlanLocal(r02, '20262', { sourceName: 'R02_261.pdf' });
    expect(accidental.batchId).toBeTruthy();
    expect(loadDrlImportBatches()).toHaveLength(2);

    const moved = await moveDrlImportBatchSemesterLocal(accidental.batchId!, '20261');
    expect(moved.ok).toBe(true);
    const activeAll = (await db.drlActivities.toArray()).filter((a) => !a.deletedAt);
    expect(activeAll.filter((a) => a.semesterKey === '20262')).toHaveLength(0);
    expect(activeAll.filter((a) => a.semesterKey === '20261')).toHaveLength(7);
    expect(computeCappedDrlTotal(activeAll.filter((a) => a.semesterKey === '20261'), '20261')).toBe(15);

    // Rollback test with post-batch manual edit conflict guard!
    const r03 = await parsePdfFixture('R03_261.pdf', '20261');
    const batch3 = await importDrlMergePlanLocal(r03, '20261', { sourceName: 'R03_261.pdf' });
    expect(batch3.addedCount).toBe(1);
    const newId = batch3.plan.addedItems[0].id;
    // User manually edits that item's display title after batch
    await new Promise((r) => setTimeout(r, 5));
    await updateDrlActivityTitleLocal(newId, 'Tên tự chỉnh sửa');
    const rb = await rollbackDrlImportBatchLocal(batch3.batchId!);
    expect(rb.skippedConflictIds).toContain(newId); // Never clobbers post-batch manual edit!
    expect((await db.drlActivities.get(newId))?.eventName).toBe('Tên tự chỉnh sửa');
  });

  it('DR11 DB-layer guard: rejects empty, 269, abc at write time', async () => {
    const r01 = await parsePdfFixture('R01_261.pdf', '20261');
    await expect(importDrlMergePlanLocal(r01, '')).rejects.toThrow(/không được để trống/i);
    await expect(importDrlMergePlanLocal(r01, '269')).rejects.toThrow(/không hợp lệ/i);
    await expect(importDrlMergePlanLocal(r01, 'abc')).rejects.toThrow(/không đúng định dạng/i);
    expect(await db.drlActivities.toArray()).toHaveLength(0);
  });

  it('DR12 & DR13: R02 -> R05 (!) -> R06 (Hoàn thành) -> R10 (nghi ệp) keeps exact 7/15 with 0 silent duplicates & preserves manual title edits', async () => {
    const [r02, r05, r06, r10] = await Promise.all([
      parsePdfFixture('R02_261.pdf', '20261'),
      parsePdfFixture('R05_261.pdf', '20261'),
      parsePdfFixture('R06_261.pdf', '20261'),
      parsePdfFixture('R10_261.pdf', '20261'),
    ]);

    // DR13: R10 PDF mid-word split ("nghi" + "ệp") repaired cleanly to "nghiệp"!
    expect(r10.activities[0].eventName).toBe('Chuyên đề hướng nghiệp và kỹ năng thuyết trình');
    expect(r10.activities[0].rawEventName).toContain('nghi ệp');

    await importDrlMergePlanLocal(r02, '20261');

    // DR12a: R02 -> R05 (added "!") triggers nearMatchConflict & defaults to keeping 7/15 (NOT 8/16!)
    const plan5 = planDrlImportMerge(await db.drlActivities.toArray(), r05, '20261');
    expect(plan5.nearMatchConflicts).toHaveLength(1);
    expect(plan5.afterCount).toBe(7);
    expect(plan5.afterCappedScore).toBe(15);
    await importDrlMergePlanLocal(r05, '20261');

    // DR12b: R05 -> R06 (evidence detail "Tham gia" -> "Hoàn thành") triggers nearMatchConflict & stays 7/15 (NOT 9/17!)
    const plan6 = planDrlImportMerge(await db.drlActivities.toArray(), r06, '20261');
    expect(plan6.nearMatchConflicts).toHaveLength(1);
    expect(plan6.nearMatchConflicts[0].diffKind).toBe('evidence_detail');
    expect(plan6.afterCount).toBe(7);
    expect(plan6.afterCappedScore).toBe(15);
    await importDrlMergePlanLocal(r06, '20261');

    // DR13: R06 -> R10 stays 7/15 (NOT 8/17!)
    const res10 = await importDrlMergePlanLocal(r10, '20261');
    expect(res10.afterCount).toBe(7);
    expect(res10.afterCappedScore).toBe(15);

    // Manual title edit survives future PDF re-import!
    const first = (await db.drlActivities.toArray()).find((a) => a.article === 2)!;
    await updateDrlActivityTitleLocal(first.id, 'Tên do SV đặt riêng');
    await importDrlMergePlanLocal(r02, '20261');
    expect((await db.drlActivities.get(first.id))?.eventName).toBe('Tên do SV đặt riêng');
  });

  it('DR14: R02 -> R07 exposes missing PDF item, keeps by default, allows opt-in removal, protects manual/upcoming items & never resurrects deleted rows', async () => {
    const r02 = await parsePdfFixture('R02_261.pdf', '20261');
    const r07 = await parsePdfFixture('R07_261.pdf', '20261');

    await importDrlMergePlanLocal(r02, '20261');
    // Add 1 manual earned event + 1 upcoming event -> MUST NEVER appear in missingFromFile!
    const manualItem = await saveDrlActivityLocal({
      semesterKey: '20261',
      article: 4,
      eventName: 'Hoạt động tự nhập tay',
      evidenceDetail: 'Giấy xác nhận',
      score: 2,
      maxScore: 2,
      status: 'earned',
      eventType: 'Khác',
      format: 'offline',
      campus: 'Nhà Bè',
    });
    const upcomingItem = await saveDrlActivityLocal({
      semesterKey: '20261',
      article: 3,
      eventName: 'Sự kiện săn slot sắp tới',
      evidenceDetail: 'Mở đăng ký tuần sau',
      score: 3,
      maxScore: 3,
      status: 'upcoming',
      eventType: 'Workshop',
      format: 'online',
      campus: 'Online',
    });

    // R07 has 6/14 (1 PDF item withdrawn)
    const plan7 = planDrlImportMerge(await db.drlActivities.toArray(), r07, '20261');
    expect(plan7.missingFromFile).toHaveLength(1);
    expect(plan7.missingFromFile[0].id).not.toBe(manualItem.id);
    expect(plan7.missingFromFile[0].id).not.toBe(upcomingItem.id);
    // Default keeps all (7 PDF + 1 manual = 8 earned)
    expect(plan7.afterCount).toBe(8);

    // Opt-in confirm removing the withdrawn PDF item
    const withdrawnId = plan7.missingFromFile[0].id;
    const resDel = await importDrlMergePlanLocal(r07, '20261', {
      acceptedMissingDeleteIds: new Set([withdrawnId]),
    });
    expect(resDel.removedCount).toBe(1);
    expect(resDel.afterCount).toBe(7); // 6 PDF + 1 manual!
    expect((await db.drlActivities.get(manualItem.id))?.deletedAt).toBeFalsy();
    expect((await db.drlActivities.get(upcomingItem.id))?.deletedAt).toBeFalsy();

    // Re-importing older R02 MUST NOT resurrect the intentionally deleted item!
    const reR02 = await importDrlMergePlanLocal(r02, '20261');
    expect(reR02.plan.skippedSoftDeletedItems.map((x) => x.id)).toContain(withdrawnId);
    expect((await db.drlActivities.get(withdrawnId))?.deletedAt).toBeTruthy();
  });

  it('DR15: R02 -> R08 -> R09 per-article missing-base estimator gives 55 -> 55 -> 55 (NEVER 80!) with independent PDF totals 15 -> 40 -> 55', async () => {
    const [r02, r08, r09, r00] = await Promise.all([
      parsePdfFixture('R02_261.pdf', '20261'),
      parsePdfFixture('R08_261.pdf', '20261'),
      parsePdfFixture('R09_261.pdf', '20261'),
      parsePdfFixture('R00_253.pdf', '20253'),
    ]);

    const b2 = computeDrlSemesterBreakdown(r02.activities, '20261');
    expect(b2.activityCappedTotal).toBe(15);
    expect(b2.hasConductBase).toBe(false);
    expect(b2.hasAcademicBase).toBe(false);
    expect(b2.projectedTotal).toBe(55); // 15 + 25 (Điều 1) + 15 (Điều 2)

    const b8 = computeDrlSemesterBreakdown(r08.activities, '20261');
    expect(b8.activityCappedTotal).toBe(40);
    expect(b8.hasConductBase).toBe(true); // Điều 1 = 25 already present!
    expect(b8.hasAcademicBase).toBe(false);
    expect(b8.missingConductEstimate).toBe(0);
    expect(b8.missingAcademicEstimate).toBe(15);
    expect(b8.projectedTotal).toBe(55); // 40 + 0 + 15 = 55 (NEVER 80!)

    const b9 = computeDrlSemesterBreakdown(r09.activities, '20261');
    expect(b9.activityCappedTotal).toBe(55);
    expect(b9.hasConductBase).toBe(true);
    expect(b9.hasAcademicBase).toBe(true);
    expect(b9.hasCompleteBase).toBe(true);
    expect(b9.projectedTotal).toBe(55);

    const b0 = computeDrlSemesterBreakdown(r00.activities, '20253');
    expect(b0.rawActivityTotal).toBe(100);
    expect(b0.activityCappedTotal).toBe(85);
    expect(b0.hasCompleteBase).toBe(true);
    expect(b0.projectedTotal).toBe(85);
  });

  it('DR16 + Two-Device Cloud Sync + Offline + Retry + Soft-Delete Guard: preserves FP07 official DRL 90/84 and converges 45 rows across Device A & Device B', async () => {
    const [r00, r01, r02, r03] = await Promise.all([
      parsePdfFixture('R00_253.pdf', '20253'),
      parsePdfFixture('R01_261.pdf', '20261'),
      parsePdfFixture('R02_261.pdf', '20261'),
      parsePdfFixture('R03_261.pdf', '20261'),
    ]);
    const fp07Rows = (await readSheet(path.join(QA_DRL_DIR, 'FP07.xlsx'))) as unknown[][];
    const fp07 = parseOuTranscriptRows(fp07Rows);

    // Device A: R01 -> R02 -> R03 -> repeat R03 + R00 (253) + FP07 transcript
    await importDrlMergePlanLocal(r01, '20261');
    await importDrlMergePlanLocal(r02, '20261');
    await importDrlMergePlanLocal(r03, '20261');
    expect((await importDrlMergePlanLocal(r03, '20261')).writtenCount).toBe(0);
    await importDrlMergePlanLocal(r00, '20253');
    await importTranscriptLocal(fp07.grades, fp07.semesters);

    // Re-import 261 & 253 PDFs after FP07 -> official transcript 90 / 84 MUST stay untouched!
    await importDrlMergePlanLocal(r03, '20261');
    await importDrlMergePlanLocal(r00, '20253');
    const sums = await db.semesterSummaries.toArray();
    expect(sums.find((s) => s.semesterOrder === 20261)?.drlScore).toBe(90);
    const analyticsA = computeGpaAnalytics(await db.gradeRecords.toArray(), sums);
    expect(analyticsA.latestCumDrl).toBe(84);
    expect(analyticsA.latestCumDrlSemesterOrder).toBe(20261);

    // Simulate transient network drop on drl_activities push -> retry succeeds cleanly with 45 active rows!
    mockRemote.failTableOnce = 'drl_activities';
    const failRes = await syncWithCloud();
    expect(failRes.message).toContain('ĐRL chưa sync');
    const okRes = await syncWithCloud();
    expect(okRes.ok).toBe(true);

    const activeAfterSyncA = (await db.drlActivities.toArray()).filter((a) => !a.deletedAt);
    expect(activeAfterSyncA).toHaveLength(45); // 8 (20261) + 37 (20253)

    // Offline re-import after Cloud ID re-keying -> 0 duplicates, 0 writes!
    setOnline(false);
    const offlineRepeat = await importDrlMergePlanLocal(r03, '20261');
    expect(offlineRepeat.writtenCount).toBe(0);
    expect((await db.drlActivities.toArray()).filter((a) => !a.deletedAt)).toHaveLength(45);

    // Soft-delete 1 item offline -> reconnect -> sync -> verify Device B sees 44 active items (deleted item NOT resurrected!)
    const itemToDelete = activeAfterSyncA.find((a) => a.semesterKey === '20261')!;
    await softDeleteDrlActivityLocal(itemToDelete.id);
    setOnline(true);
    expect((await syncWithCloud()).ok).toBe(true);

    // Post-sync batch rollback test: import R02 again after deleting or add a manual/batch item, sync (rekeys P_id -> S_id!), then rollback MUST succeed!
    const r08 = await parsePdfFixture('R08_261.pdf', '20261');
    const batchPostSync = await importDrlMergePlanLocal(r08, '20261', { sourceName: 'R08_261.pdf' });
    expect(batchPostSync.addedCount).toBe(1);
    expect((await syncWithCloud()).ok).toBe(true);
    const rbAfterSync = await rollbackDrlImportBatchLocal(batchPostSync.batchId!);
    expect(rbAfterSync.ok).toBe(true);
    expect(rbAfterSync.deletedCount).toBe(1);
    expect((await syncWithCloud()).ok).toBe(true);

    // Device B fresh login & pull
    resetLocalDevice(true);
    expect((await syncWithCloud()).ok).toBe(true);
    const drlB = (await db.drlActivities.toArray()).filter((a) => !a.deletedAt);
    const sumsB = await db.semesterSummaries.toArray();
    const gradesB = (await db.gradeRecords.toArray()).filter((g) => !g.deletedAt);
    expect(drlB).toHaveLength(44); // 7 in 20261 + 37 in 20253
    expect(drlB.filter((a) => a.semesterKey === '20253')).toHaveLength(37);
    expect(computeCappedDrlTotal(drlB.filter((a) => a.semesterKey === '20253'), '20253')).toBe(85);
    expect(sumsB.find((s) => s.semesterOrder === 20261)?.drlScore).toBe(90);
    expect(gradesB).toHaveLength(50);
    expect(computeGpaAnalytics(gradesB, sumsB).gpa4).toBe(3.77);
  });

  it('QA02 (Real PDF R02_261 with generic filename): on 253 blocks conflict & suggests 261/262 choices without 271', async () => {
    const r02Raw = await parsePdfFixture('R02_261.pdf', '20253');
    // Simulate default portal filename without semester code (InKetQuaRenLuyen.pdf)
    const r02Generic: ParsedDrlResult = {
      ...r02Raw,
      sourceFileName: 'InKetQuaRenLuyen.pdf',
      regulationSignals: r02Raw.regulationSignals
        ? { ...r02Raw.regulationSignals, suggestedSemesterFromFileName: null }
        : undefined,
    };
    const plan = planDrlImportMerge([], r02Generic, '20253');
    expect(plan.regulationCompatibility.severity).toBe('conflict');
    const suggestion = resolveDrlSemesterSuggestions({
      parsed: r02Generic,
      mergePlan: plan,
      targetSemesterKey: '20253',
      commonSemesters: buildCommonOuSemesterKeys('20253', ['20261']),
      availableContextSemesters: ['20253', '20261'],
      activeTkbSemesterKey: '20261',
      fileName: 'InKetQuaRenLuyen.pdf',
    });
    expect(suggestion.directSuggestion).toBeNull();
    expect(suggestion.requiresManualChoice).toBe(true);
    expect(suggestion.compatibleChoices.map((c) => c.semesterKey)).not.toContain('20271');
    expect(suggestion.compatibleChoices[0]?.semesterKey).toBe('20261');
    expect(suggestion.compatibleChoices[0]?.isActiveTkb).toBe(true);
  });
});
