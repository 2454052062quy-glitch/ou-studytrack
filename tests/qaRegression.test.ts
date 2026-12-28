import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readSheet } from 'read-excel-file/node';
import {
  applyTranscriptSemesterOverride,
  classifyAcademicGpa4,
  computeGpaAnalytics,
  parseOuTranscriptRows,
  planTranscriptMerge,
  reconcileSimulatorCourses,
  simulateGpa,
} from '../src/lib/ouTranscriptParser';
import {
  parseOuScheduleRows,
  planScheduleMerge,
} from '../src/lib/ouExcelParser';
import {
  detectRescheduledExamMatches,
  loadExams,
  parseOuExamRows,
  saveExams,
  toggleExamAmbiguousDate,
} from '../src/lib/ouExamParser';
import {
  evaluateLmsLinkHealth,
  saveLmsUrlUpdatedAt,
  saveLmsVerifyState,
  validateLmsCalendarUrl,
} from '../src/lib/lmsLinkHealth';
import {
  partitionSafeGradeDeletes,
  resolveSyncedSemesterKey,
} from '../src/lib/syncEngine';
import { DEFAULT_CUSTOM_HOURS } from '../src/lib/campusPresets';
import { SAMPLE_OU_TKB_ROWS } from '../src/lib/sampleOuData';
import { buildEveningReport } from '../src/lib/eveningReport';
import { formatDateTimeVN, toLocalDateKey } from '../src/lib/dateUtils';
import type {
  AppSettings,
  ClassSession,
  DrlActivity,
  GradeRecord,
  SemesterSummary,
  TaskItem,
} from '../src/types/models';
import {
  cleanupSimulatorStorageForGrades,
  loadPersistedSimState,
  savePersistedSimState,
} from '../src/lib/gradeSimStorage';
import { DEFAULT_APP_SETTINGS, db } from '../src/db/localDb';
import {
  confirmExamImportLocal,
  deleteExamsWithLinkedTasksLocal,
  restoreExamsWithLinkedTasksLocal,
} from '../src/lib/examTaskSync';
import {
  exportOumateBackup,
  restoreOumateBackup,
  validateOumateBackup,
} from '../src/lib/backupRestore';
import {
  getActiveProfileOwner,
  handleProfileLogoutCleanup,
  prepareWorkspaceForLogin,
  setActiveProfileOwner,
} from '../src/lib/profileIsolation';

// ============================================================================
// Locate QA_OUMate 35 real Excel fixtures (pass QA_OUMATE_DIR=/path/to/QA_OUMate)
// ============================================================================
const QA_FIXTURE_ROOT =
  process.env.QA_OUMATE_DIR || path.resolve(process.cwd(), '.qa_fixtures', 'QA_OUMate');

const HAS_QA_FIXTURES = fs.existsSync(path.join(QA_FIXTURE_ROOT, 'BangDiem', 'muon.xlsx'));

async function loadXlsxRows(folder: 'BangDiem' | 'TKB' | 'LichThi', fileName: string): Promise<unknown[][]> {
  const fullPath = path.join(QA_FIXTURE_ROOT, folder, fileName);
  const rows = await readSheet(fullPath);
  return rows as unknown[][];
}

// ============================================================================
// Lightweight In-Memory Browser Storage & Dexie Table Harness for Integration Tests
// (Verifies localDb transactions, examTaskSync, backupRestore & profileIsolation!)
// ============================================================================
class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

function createInMemoryTable<T extends Record<string, any>>(pk: keyof T = 'id') {
  const store = new Map<string, T>();
  return {
    _store: store,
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
      for (const item of items) {
        store.set(String(item[pk]), structuredClone(item));
      }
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

function installTestEnv() {
  const storage = new MemoryStorage();
  const winMock = {
    localStorage: storage,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  (globalThis as any).window = winMock;
  (globalThis as any).localStorage = storage;

  const tables = {
    tasks: createInMemoryTable<TaskItem>('id'),
    classSessions: createInMemoryTable<ClassSession>('id'),
    gradeRecords: createInMemoryTable<GradeRecord>('id'),
    semesterSummaries: createInMemoryTable<SemesterSummary>('id'),
    drlActivities: createInMemoryTable<DrlActivity>('id'),
    settings: createInMemoryTable<AppSettings>('id'),
    syncLogs: createInMemoryTable<any>('id'),
  };
  void tables.settings.put({ ...DEFAULT_APP_SETTINGS });

  (db as any).tasks = tables.tasks;
  (db as any).classSessions = tables.classSessions;
  (db as any).gradeRecords = tables.gradeRecords;
  (db as any).semesterSummaries = tables.semesterSummaries;
  (db as any).drlActivities = tables.drlActivities;
  (db as any).settings = tables.settings;
  (db as any).syncLogs = tables.syncLogs;
  (db as any).transaction = async (_mode: string, _tables: unknown, fn: () => Promise<any>) => fn();

  return { storage, tables };
}

// ============================================================================
// PART 1: All 35 Real Excel Fixture Regression Tests (G01-G10, T01-T05, E01-E04, K05-K25)
// ============================================================================
describe.skipIf(!HAS_QA_FIXTURES)('QA_OUMate 35-Fixture Regression Suite', () => {
  beforeEach(() => {
    installTestEnv();
  });

  it('verifies all 35 QA_OUMate .xlsx fixtures are present and readable', async () => {
    const bangDiem = fs.readdirSync(path.join(QA_FIXTURE_ROOT, 'BangDiem')).filter((f) => f.endsWith('.xlsx'));
    const tkb = fs.readdirSync(path.join(QA_FIXTURE_ROOT, 'TKB')).filter((f) => f.endsWith('.xlsx'));
    const lichThi = fs.readdirSync(path.join(QA_FIXTURE_ROOT, 'LichThi')).filter((f) => f.endsWith('.xlsx'));
    expect(bangDiem).toHaveLength(22);
    expect(tkb).toHaveLength(9);
    expect(lichThi).toHaveLength(4);
    expect(bangDiem.length + tkb.length + lichThi.length).toBe(35);
  });

  // --------------------------------------------------------------------------
  // G01 & K35: New-semester transcript NEVER deletes old courses or emits deleted_at
  // --------------------------------------------------------------------------
  it('G01 & K35 (P0): importing muon.xlsx then k2.xlsx preserves HK1 courses, GPA 3.50, 6 TC, and sends 0 deleted_at flags', async () => {
    const muon = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'muon.xlsx'));
    const k2 = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'k2.xlsx'));

    const step1 = planTranscriptMerge([], [], muon);
    expect(step1.afterStats.gpa4).toBe(3.5);
    expect(step1.afterStats.accumulatedCredits).toBe(6);
    expect(step1.mergedActiveGrades).toHaveLength(3);

    // Import k2.xlsx twice (Section 5 Step 5 & G01)
    const step2 = planTranscriptMerge(step1.mergedActiveGrades, step1.mergedSummaries, k2);
    expect(step2.removedGrades).toHaveLength(0);
    expect(step2.mergedActiveGrades).toHaveLength(3);
    expect(step2.afterStats.gpa4).toBe(3.5);
    expect(step2.afterStats.accumulatedCredits).toBe(6);
    expect(step2.afterStats.inProgressCredits).toBe(3);

    // K35 inverted expectation: 0 records marked with deletedAt!
    const deletedFlags = step2.gradesToWrite.filter((g) => Boolean(g.deletedAt));
    expect(deletedFlags).toHaveLength(0);

    // Second identical import of k2.xlsx produces 0 redundant dirty writes!
    const step3 = planTranscriptMerge(
      step2.mergedActiveGrades.map((g) => ({ ...g, dirty: false })),
      step2.mergedSummaries.map((s) => ({ ...s, dirty: false })),
      k2,
    );
    expect(step3.gradesToWrite).toHaveLength(0);
    expect(step3.mergedActiveGrades).toHaveLength(3);
  });

  // --------------------------------------------------------------------------
  // G02: Older/blank transcript NEVER overwrites finalized official grades
  // --------------------------------------------------------------------------
  it('G02 (P0): importing muon.xlsx then older daydu.xlsx protects finalized ITEC1002 (3.0) and keeps GPA 3.50 & 6 TC', async () => {
    const muon = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'muon.xlsx'));
    const daydu = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'daydu.xlsx'));

    const afterMuon = planTranscriptMerge([], [], muon);
    const afterDaydu = planTranscriptMerge(
      afterMuon.mergedActiveGrades,
      afterMuon.mergedSummaries,
      daydu,
    );

    expect(afterDaydu.protectedFinalGrades.map((g) => g.courseCode)).toContain('ITEC1002');
    expect(afterDaydu.afterStats.gpa4).toBe(3.5);
    expect(afterDaydu.afterStats.accumulatedCredits).toBe(6);
    const itec1002 = afterDaydu.mergedActiveGrades.find((g) => g.courseCode === 'ITEC1002');
    expect(itec1002?.score4).toBe(3.0);
    expect(itec1002?.inProgress).toBe(false);
  });

  // --------------------------------------------------------------------------
  // G03: Duplicate keys inside same file (trung.xlsx & trung2.xlsx)
  // --------------------------------------------------------------------------
  it('G03 (P1): detects identical duplicates in trung.xlsx & conflicting duplicate keys in trung2.xlsx with preview === saved GPA', async () => {
    const trung = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'trung.xlsx'));
    expect(trung.grades).toHaveLength(2); // ITEC1001 + deduplicated ITEC1002
    expect(trung.duplicateCount).toBe(1);
    expect(trung.conflicts ?? []).toHaveLength(0);

    const trung2 = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'trung2.xlsx'));
    expect(trung2.grades).toHaveLength(1);
    expect(trung2.conflicts ?? []).toHaveLength(1);
    expect(trung2.conflicts?.[0].courseCode).toBe('ITEC1001');
    expect(trung2.conflicts?.[0].kept.score4).toBe(4.0);
    expect(trung2.conflicts?.[0].alternate.inProgress).toBe(true);

    // Default merge plan matches preview 100%: 1 finalized course, GPA 4.00, 3 TC
    const plan = planTranscriptMerge([], [], trung2);
    expect(plan.mergedActiveGrades).toHaveLength(1);
    expect(plan.afterStats.gpa4).toBe(4.0);
    expect(plan.afterStats.accumulatedCredits).toBe(3);
  });

  // --------------------------------------------------------------------------
  // G04 & K10: Unrated khongdiem.xlsx -> null GPA ("Chưa xếp loại") vs khong.xlsx (real 0/F -> 0.00 / Kém)
  // --------------------------------------------------------------------------
  it('G04 & K10 (P1): returns null GPA for khongdiem.xlsx while keeping real 0.00/Kém for khong.xlsx', async () => {
    const khongdiem = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'khongdiem.xlsx'));
    const statsEmpty = computeGpaAnalytics(khongdiem.grades, khongdiem.semesters);
    expect(statsEmpty.hasGpa).toBe(false);
    expect(statsEmpty.gpa4).toBeNull();
    expect(statsEmpty.gpa10).toBeNull();
    expect(statsEmpty.gradedCredits).toBe(0);
    expect(statsEmpty.academicRank).toBe('Chưa xếp loại');
    expect(classifyAcademicGpa4(null)).toBe('Chưa xếp loại');

    const khong = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'khong.xlsx'));
    const statsFail = computeGpaAnalytics(khong.grades, khong.semesters);
    expect(statsFail.hasGpa).toBe(true);
    expect(statsFail.gpa4).toBe(0);
    expect(statsFail.gradedCredits).toBe(3);
    expect(statsFail.accumulatedCredits).toBe(0);
    expect(statsFail.academicRank).toBe('Kém');
  });

  // --------------------------------------------------------------------------
  // G05: Separates pending credits by semester (never lumps 2 semesters as "+6 TC đang học kỳ này")
  // --------------------------------------------------------------------------
  it('G05 (P1): breaks down in-progress/pending credits separately per semester in daydu.xlsx', async () => {
    const daydu = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'daydu.xlsx'));
    const stats = computeGpaAnalytics(daydu.grades, daydu.semesters);
    expect(stats.gpa4).toBe(4.0);
    expect(stats.accumulatedCredits).toBe(3);
    expect(stats.inProgressBySemester).toHaveLength(2);
    expect(stats.inProgressBySemester[0]).toMatchObject({
      semesterOrder: 20261,
      credits: 3,
      count: 1,
    });
    expect(stats.inProgressBySemester[1]).toMatchObject({
      semesterOrder: 20262,
      credits: 3,
      count: 1,
    });
  });

  // --------------------------------------------------------------------------
  // G06 & G07: TKB simulator course migrates on transcript import (no 2x count) and clears when finalized
  // --------------------------------------------------------------------------
  it('G06 & G07 (P1): never double-counts TKB simulator course (3.67 on 9 TC) and clears stale prediction after chot2.xlsx (3.33 on 9 TC)', async () => {
    const tkb2 = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb2.xlsx'), {
      campusPreset: 'nha_be',
      customHours: DEFAULT_CUSTOM_HOURS,
    });
    const muon = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'muon.xlsx'));
    const chot2 = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'chot2.xlsx'));

    // Student loaded ITEC2001 from TKB into simulator and typed QT=9, Final=9 (score4 = 4.0)
    const tkbSession = tkb2.sessions[0];
    savePersistedSimState({
      courseEdits: {},
      customCourses: [
        {
          id: 'tkb-20262-ITEC2001',
          courseCode: tkbSession.courseCode,
          courseName: tkbSession.courseName,
          credits: 3,
          processWeight: 40,
          processScore: '9',
          finalScore: '9',
          semesterKey: '20262',
          semesterOrder: 20262,
          source: 'tkb',
        },
      ],
    });

    // When muon.xlsx arrives (ITEC2001 inProgress in HK2), custom course reconciles cleanly into simCourseEdits!
    const afterMuon = cleanupSimulatorStorageForGrades(muon.grades);
    expect(afterMuon.customCourses).toHaveLength(0);
    const itec2001 = muon.grades.find((g) => g.courseCode === 'ITEC2001')!;
    expect(afterMuon.courseEdits[itec2001.id]?.processScore).toBe('9');
    expect(afterMuon.courseEdits[itec2001.id]?.finalScore).toBe('9');

    // Simulated GPA with single ITEC2001 = 4.0: (4*3 + 3*3 + 4*3) / 9 = 3.67 on 9 TC (NOT 3.75 on 12 TC!)
    const simBeforeFinal = simulateGpa(muon.grades, { [itec2001.id]: 4.0 });
    expect(simBeforeFinal.simulatedCredits).toBe(9);
    expect(simBeforeFinal.simulatedGpa4).toBe(3.67);

    // G07: When chot2.xlsx finalizes ITEC2001 = 3.0, stale prediction is purged from localStorage!
    const mergedFinal = planTranscriptMerge(muon.grades, muon.semesters, chot2);
    const afterChot2 = cleanupSimulatorStorageForGrades(mergedFinal.mergedActiveGrades);
    expect(afterChot2.customCourses).toHaveLength(0);
    expect(afterChot2.courseEdits[itec2001.id]).toBeUndefined();
    expect(loadPersistedSimState().customCourses).toHaveLength(0);

    const simAfterFinal = simulateGpa(mergedFinal.mergedActiveGrades, {});
    expect(simAfterFinal.baseGpa4).toBe(3.33);
    expect(simAfterFinal.simulatedGpa4).toBe(3.33);
    expect(simAfterFinal.simulatedCredits).toBe(9);
  });

  // --------------------------------------------------------------------------
  // G08 & K18: Retake GPA matches between top KPI card (4.00) and trend chart cumulative line (4.00)
  // --------------------------------------------------------------------------
  it('G08 & K18 (P1): hoclai.xlsx KPI cumulative GPA and HK2 trend cumulative GPA both equal 4.00', async () => {
    const hoclai = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'hoclai.xlsx'));
    const stats = computeGpaAnalytics(hoclai.grades, hoclai.semesters);
    expect(stats.gpa4).toBe(4.0);
    expect(stats.accumulatedCredits).toBe(3);
    expect(stats.semesterTrends).toHaveLength(2);
    // HK1 had F (0.00) -> does NOT leak future HK2 grade backward into HK1!
    expect(stats.semesterTrends[0].cumGpa4).toBe(0);
    // HK2 retook to 4.00 -> cumulative GPA at HK2 matches KPI card (4.00, NOT 2.00!)
    expect(stats.semesterTrends[1].cumGpa4).toBe(4.0);
  });

  // --------------------------------------------------------------------------
  // G09: Out-of-range grades in loi.xlsx (12/10, 5/4) rejected into invalidRows
  // --------------------------------------------------------------------------
  it('G09 (P1): rejects out-of-range scores in loi.xlsx (12/10 & 5/4) and blocks saving', async () => {
    const loi = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'loi.xlsx'));
    expect(loi.grades).toHaveLength(0);
    expect((loi.invalidRows ?? []).length).toBeGreaterThanOrEqual(1);
    expect(loi.invalidRows?.[0].courseCode).toBe('ITEC1001');
  });

  // --------------------------------------------------------------------------
  // G10: Non-standard semester header (khac.xlsx) & missing semester header (thieuky.xlsx)
  // --------------------------------------------------------------------------
  it('G10 (P1): recognizes "HK2 2026-2027" in khac.xlsx and flags missing semester in thieuky.xlsx until confirmed', async () => {
    const khac = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'khac.xlsx'));
    const itec1001 = khac.grades.find((g) => g.courseCode === 'ITEC1001');
    const itec2001 = khac.grades.find((g) => g.courseCode === 'ITEC2001');
    expect(itec1001?.semesterOrder).toBe(20261);
    expect(itec2001?.semesterOrder).toBe(20262);

    const thieuky = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'thieuky.xlsx'));
    expect(thieuky.hasUnresolvedSemester).toBe(true);
    expect(thieuky.grades[0].semesterOrder).toBe(-1); // Never assigned bogus semesterOrder = 1!

    const resolved = applyTranscriptSemesterOverride(thieuky, 20262);
    expect(resolved.hasUnresolvedSemester).toBe(false);
    expect(resolved.grades[0].semesterOrder).toBe(20262);
    expect(resolved.grades[1].semesterOrder).toBe(20262);
  });

  // --------------------------------------------------------------------------
  // Remaining BangDiem Fixtures (K09, K11, K12, K13, K14, K15, K16, K17)
  // --------------------------------------------------------------------------
  it('K09–K17: handles thi, phay, mien, daoky, nam, drl, trong, chuky, sai fixtures accurately', async () => {
    // K09: thi.xlsx (QT=7, Exam=7, blank total -> must stay ungraded!)
    const thi = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'thi.xlsx'));
    const thiStats = computeGpaAnalytics(thi.grades, thi.semesters);
    expect(thiStats.gpa4).toBe(4.0);
    expect(thi.grades.find((g) => g.courseCode === 'ITEC1002')?.inProgress).toBe(true);

    // K11: phay.xlsx ("8,5", "3,5")
    const phay = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'phay.xlsx'));
    const phayStats = computeGpaAnalytics(phay.grades, phay.semesters);
    expect(phayStats.gpa10).toBe(8.5);
    expect(phayStats.gpa4).toBe(3.5);

    // K12: mien.xlsx (PEDU F + ENGL M excluded from GPA)
    const mien = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'mien.xlsx'));
    const mienStats = computeGpaAnalytics(mien.grades, mien.semesters);
    expect(mienStats.gpa4).toBe(4.0);
    expect(mienStats.exemptCredits).toBe(3);
    expect(mienStats.conditionCredits).toBe(2);

    // K13: daoky.xlsx (HK2 before HK1)
    const daoky = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'daoky.xlsx'));
    const daokyStats = computeGpaAnalytics(daoky.grades, daoky.semesters);
    expect(daokyStats.gpa4).toBe(3.5);
    expect(daoky.semesters.map((s) => s.semesterOrder)).toEqual([20261, 20262]);

    // K14: nam.xlsx (HK3 2025-2026 -> 20253 & HK1 2026-2027 -> 20261)
    const nam = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'nam.xlsx'));
    const namStats = computeGpaAnalytics(nam.grades, nam.semesters);
    expect(nam.semesters.map((s) => s.semesterOrder)).toEqual([20253, 20261]);
    expect(namStats.gpa4).toBe(3.5);

    // K15: drl.xlsx (DRL = 88)
    const drl = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'drl.xlsx'));
    const drlStats = computeGpaAnalytics(drl.grades, drl.semesters);
    expect(drlStats.latestCumDrl).toBe(88);

    // K16: trong.xlsx & chuky.xlsx -> 0 grades
    const trong = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'trong.xlsx'));
    const chuky = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'chuky.xlsx'));
    expect(trong.grades).toHaveLength(0);
    expect(chuky.grades).toHaveLength(0);

    // K17: sai.xlsx -> throws structure error
    const saiRows = await loadXlsxRows('BangDiem', 'sai.xlsx');
    expect(() => parseOuTranscriptRows(saiRows)).toThrow();
  });

  // --------------------------------------------------------------------------
  // T01–T05 & K19–K23: All 9 TKB Excel fixtures
  // --------------------------------------------------------------------------
  it('T01–T05 & K20–K23: preserves sessions on partial TKB import, splits tkb12, flags tkb2jan, blocks tkb0, isolates sample', async () => {
    const opts = { campusPreset: 'nha_be' as const, customHours: DEFAULT_CUSTOM_HOURS };

    // K20: tkb1.xlsx spans New Year (22/12/26, 29/12/26, 05/01/27) -> all stay in 20261!
    const tkb1 = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb1.xlsx'), opts);
    expect(tkb1.semesterKey).toBe('20261');
    expect(tkb1.sessions).toHaveLength(3);
    expect(tkb1.sessions.map((s) => s.date)).toEqual(['2026-12-22', '2026-12-29', '2027-01-05']);

    // T01 (P0): tkb1du (6 sessions) -> tkb1them (3 sessions) default merge keeps ALL 6 sessions!
    const tkb1du = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb1du.xlsx'), opts);
    const tkb1them = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb1them.xlsx'), opts);
    expect(tkb1du.sessions).toHaveLength(6);
    const t01Plan = planScheduleMerge(tkb1du.sessions, tkb1them.sessions, 'merge');
    expect(t01Plan.removedSessions).toHaveLength(0);
    expect(t01Plan.keptOtherSessions).toHaveLength(3);
    expect(t01Plan.unchangedSessions).toHaveLength(3);
    expect(t01Plan.sessionsToWrite).toHaveLength(0); // zero redundant dirty churn!

    // tkb1loi.xlsx flags hasRowErrors so replace_semester is locked in UI
    const tkb1loi = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb1loi.xlsx'), opts);
    expect(tkb1loi.sessions).toHaveLength(3);
    expect(tkb1loi.hasRowErrors).toBe(true);

    // T02: tkb12.xlsx separates Dec-Jan (20261) and Mar (20262) instead of lumping all into 20261!
    const tkb2 = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb2.xlsx'), opts);
    const tkb12 = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb12.xlsx'), opts);
    expect(tkb12.semesterGroups).toHaveLength(2);
    expect(tkb12.sessions.filter((s) => s.semesterKey === '20261')).toHaveLength(3);
    expect(tkb12.sessions.filter((s) => s.semesterKey === '20262')).toHaveLength(3);
    // Merging tkb12 after tkb2 does NOT duplicate March 2027 sessions!
    const t02Merge = planScheduleMerge(tkb2.sessions, tkb12.sessions, 'merge');
    expect(t02Merge.addedSessions).toHaveLength(3); // only the 3 HK1 sessions
    expect(t02Merge.unchangedSessions).toHaveLength(3); // the 3 HK2 sessions already exist

    // K23: tkb2 -> tkb2lap deduplicates cleanly with 0 new sessions and 0 dirty churn
    const tkb2lap = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb2lap.xlsx'), opts);
    expect(tkb2lap.sessions).toHaveLength(3);
    const k23Merge = planScheduleMerge(tkb2.sessions, tkb2lap.sessions, 'merge');
    expect(k23Merge.sessionsToWrite).toHaveLength(0);

    // T03: tkb2jan.xlsx flags January ambiguity & allows overriding group to 20262!
    const tkb2janRows = await loadXlsxRows('TKB', 'tkb2jan.xlsx');
    const tkb2jan = parseOuScheduleRows(tkb2janRows, opts);
    expect(tkb2jan.semesterGroups?.[0].isJanuaryAmbiguous).toBe(true);
    const tkb2janOverride = parseOuScheduleRows(tkb2janRows, {
      ...opts,
      groupSemesterOverrides: { [tkb2jan.semesterGroups![0].groupId]: '20262' },
    });
    expect(tkb2janOverride.semesterKey).toBe('20262');
    expect(tkb2janOverride.sessions.every((s) => s.semesterKey === '20262')).toBe(true);

    // T04: tkb0.xlsx produces 0 sessions and empty semesterKey
    const tkb0 = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb0.xlsx'), opts);
    expect(tkb0.sessions).toHaveLength(0);
    expect(tkb0.semesterKey).toBe('');
    expect(tkb0.hasRowErrors).toBe(true);

    // T05 & K30: Sample TKB parses cleanly for non-destructive preview without modifying user sessions
    const sample = parseOuScheduleRows(SAMPLE_OU_TKB_ROWS, opts);
    expect(sample.sessions.length).toBeGreaterThan(20);
    expect(sample.semesterKey).toBe('20261');
    const emptyEvening = buildEveningReport([], [], new Date('2026-12-29T21:00:00+07:00'));
    const sampleEvening = buildEveningReport([], sample.sessions, new Date('2026-12-29T21:00:00+07:00'));
    expect(emptyEvening.hasImportedSchedule).toBe(false);
    expect(sampleEvening.hasImportedSchedule).toBe(true);
  });

  // --------------------------------------------------------------------------
  // E01–E04 & K25: All 4 LichThi fixtures + Linked Reminder Task Consistency + Undo
  // --------------------------------------------------------------------------
  it('E01–E04 & K25: preserves thingay.xlsx date 2027-01-05, updates room on task, handles reschedule & deletes/restores linked tasks', async () => {
    const thi1 = parseOuExamRows(await loadXlsxRows('LichThi', 'thi1.xlsx'));
    const thiphong = parseOuExamRows(await loadXlsxRows('LichThi', 'thiphong.xlsx'));
    const thidoi = parseOuExamRows(await loadXlsxRows('LichThi', 'thidoi.xlsx'));
    const thingay = parseOuExamRows(await loadXlsxRows('LichThi', 'thingay.xlsx'));

    // E01 (P0): thingay.xlsx Date cell 2027-01-05 MUST remain 2027-01-05 (NOT swapped to 2027-05-01!)
    expect(thingay.exams).toHaveLength(1);
    expect(thingay.exams[0].examDate).toBe('2027-01-05');
    expect(thingay.exams[0].isAmbiguousExcelDate).toBe(true);
    expect(thingay.exams[0].rawExcelDateYmd).toBe('2027-01-05');
    expect(thingay.exams[0].altSwappedDateYmd).toBe('2027-05-01');
    // User can still toggle explicitly in UI if needed
    const toggled = toggleExamAmbiguousDate(thingay.exams[0]);
    expect(toggled.examDate).toBe('2027-05-01');

    // Step 1: Import thi1 (15/01, NB.A101) twice -> K25: 1 exam, 1 task
    await confirmExamImportLocal(thi1.exams, true);
    await confirmExamImportLocal(thi1.exams, true);
    expect(loadExams()).toHaveLength(1);
    let activeTasks = (await db.tasks.toArray()).filter((t) => !t.deletedAt);
    expect(activeTasks).toHaveLength(1);
    expect(activeTasks[0].title).toContain('NB.A101');

    // E02 (P1): Import thiphong (15/01, NB.B202) -> updates SAME task room to NB.B202 while preserving status/progress!
    await db.tasks.update(activeTasks[0].id, { progress: 40, sentReminders: [10080] });
    const roomMatches = detectRescheduledExamMatches(loadExams(), thiphong.exams);
    expect(roomMatches[0]?.kind).toBe('same_slot_update');
    await confirmExamImportLocal(thiphong.exams, true);
    activeTasks = (await db.tasks.toArray()).filter((t) => !t.deletedAt);
    expect(activeTasks).toHaveLength(1);
    expect(activeTasks[0].title).toContain('NB.B202');
    expect(activeTasks[0].progress).toBe(40);
    expect(activeTasks[0].sentReminders).toEqual([10080]); // unchanged dueAt preserves sentReminders!

    // E03 (P1): Import thidoi (16/01, NB.B202) -> detects rescheduled_date; confirming reschedule leaves 1 exam & 1 task on 16/01 with reset sentReminders!
    const reschedMatches = detectRescheduledExamMatches(loadExams(), thidoi.exams);
    expect(reschedMatches).toHaveLength(1);
    expect(reschedMatches[0].kind).toBe('rescheduled_date');
    await confirmExamImportLocal(thidoi.exams, true, {
      replaceExamIds: { [reschedMatches[0].incoming.id]: reschedMatches[0].existing.id },
    });
    expect(loadExams()).toHaveLength(1);
    expect(loadExams()[0].examDate).toBe('2027-01-16');
    activeTasks = (await db.tasks.toArray()).filter((t) => !t.deletedAt);
    expect(activeTasks).toHaveLength(1);
    expect(activeTasks[0].dueAt).toContain('2027-01-16');
    expect(activeTasks[0].sentReminders).toEqual([]); // dueAt changed -> resets sentReminders!

    // E04 (P1): Add thingay (05/01), add an unrelated manual task, then delete 16/01 exam -> linked task soft-deleted, manual task untouched; Undo restores BOTH with 0 duplicates!
    await confirmExamImportLocal(thingay.exams, true);
    await db.tasks.put({
      id: 'manual-keep-1',
      externalId: null,
      title: 'Tự ôn bài độc lập',
      description: '',
      courseCode: 'ITEC1002',
      source: 'manual',
      status: 'todo',
      progress: 0,
      priority: 'medium',
      dueAt: '2027-01-10T20:00:00+07:00',
      reminderOffsets: [1440],
      sentReminders: [],
      updatedAt: '2026-12-29T00:00:00Z',
      deletedAt: null,
      dirty: true,
    });
    expect(loadExams()).toHaveLength(2);

    const exam16 = loadExams().find((e) => e.examDate === '2027-01-16')!;
    const delRes = await deleteExamsWithLinkedTasksLocal([exam16.id]);
    expect(delRes.nextExams).toHaveLength(1);
    expect(delRes.removedTasksSnapshot).toHaveLength(1);
    activeTasks = (await db.tasks.toArray()).filter((t) => !t.deletedAt);
    expect(activeTasks.map((t) => t.id)).toContain('manual-keep-1');
    expect(activeTasks.some((t) => t.externalId === `oumate-exam-${exam16.id}`)).toBe(false);

    // Undo restores BOTH exam and linked task with zero duplicates
    await restoreExamsWithLinkedTasksLocal(delRes.prevExams, delRes.removedTasksSnapshot);
    expect(loadExams()).toHaveLength(2);
    activeTasks = (await db.tasks.toArray()).filter((t) => !t.deletedAt);
    expect(activeTasks.filter((t) => t.externalId === `oumate-exam-${exam16.id}`)).toHaveLength(1);
  });

  // --------------------------------------------------------------------------
  // MANDATORY 9-STEP SEMESTER TRANSITION SCENARIO (Section 5, clock 29/12/2026 VN)
  // --------------------------------------------------------------------------
  it('Section 5 Mandatory 9-Step Semester Transition (29/12/2026 VN) + Reversed Order Variants', async () => {
    const testNow = new Date('2026-12-29T08:00:00+07:00');
    const todayKey = toLocalDateKey(testNow);
    expect(todayKey).toBe('2026-12-29');
    const opts = { campusPreset: 'nha_be' as const, customHours: DEFAULT_CUSTOM_HOURS };

    const cho = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'cho.xlsx'));
    const tkb1 = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb1.xlsx'), opts);
    const tkb2 = parseOuScheduleRows(await loadXlsxRows('TKB', 'tkb2.xlsx'), opts);
    const daydu = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'daydu.xlsx'));
    const muon = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'muon.xlsx'));
    const k2 = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'k2.xlsx'));
    const chot2 = parseOuTranscriptRows(await loadXlsxRows('BangDiem', 'chot2.xlsx'));

    // Step 1: Import cho.xlsx + tkb1.xlsx
    let grades = planTranscriptMerge([], [], cho).mergedActiveGrades;
    let summaries = planTranscriptMerge([], [], cho).mergedSummaries;
    let sessions = planScheduleMerge([], tkb1.sessions, 'merge').sessionsToWrite;
    let stats = computeGpaAnalytics(grades, summaries);
    expect(stats.gpa4).toBe(4.0);
    expect(stats.accumulatedCredits).toBe(3);
    expect(sessions.filter((s) => s.semesterKey === '20261')).toHaveLength(3);

    // Step 2: Import tkb2.xlsx -> keeps 3 HK1 + adds 3 HK2, today 29/12 still has HK1 class, GPA 4.00, 3 TC
    const s2Plan = planScheduleMerge(sessions, tkb2.sessions, 'merge');
    sessions = [...sessions, ...s2Plan.addedSessions];
    expect(sessions.filter((s) => s.semesterKey === '20261')).toHaveLength(3);
    expect(sessions.filter((s) => s.semesterKey === '20262')).toHaveLength(3);
    expect(sessions.filter((s) => s.date === todayKey)).toHaveLength(1);
    expect(computeGpaAnalytics(grades, summaries).gpa4).toBe(4.0);

    // Step 3: Import daydu.xlsx -> HK1 missing ITEC1002, HK2 missing ITEC2001, separated buckets, GPA 4.00
    const p3 = planTranscriptMerge(grades, summaries, daydu);
    grades = p3.mergedActiveGrades;
    summaries = p3.mergedSummaries;
    stats = computeGpaAnalytics(grades, summaries);
    expect(stats.gpa4).toBe(4.0);
    expect(stats.inProgressBySemester.map((b) => [b.semesterOrder, b.credits])).toEqual([
      [20261, 3],
      [20262, 3],
    ]);

    // Step 4: Import muon.xlsx -> ITEC1002 = 3.0, GPA 3.50, 6 TC
    const p4 = planTranscriptMerge(grades, summaries, muon);
    grades = p4.mergedActiveGrades;
    summaries = p4.mergedSummaries;
    stats = computeGpaAnalytics(grades, summaries);
    expect(stats.gpa4).toBe(3.5);
    expect(stats.accumulatedCredits).toBe(6);

    // Step 5: Import k2.xlsx twice -> still 3 courses across 2 semesters, 6 TC, GPA 3.50, 0 deletedAt!
    const p5a = planTranscriptMerge(grades, summaries, k2);
    expect(p5a.removedGrades).toHaveLength(0);
    expect(p5a.gradesToWrite.filter((g) => Boolean(g.deletedAt))).toHaveLength(0);
    grades = p5a.mergedActiveGrades.map((g) => ({ ...g, dirty: false }));
    summaries = p5a.mergedSummaries.map((s) => ({ ...s, dirty: false }));
    const p5b = planTranscriptMerge(grades, summaries, k2);
    expect(p5b.gradesToWrite).toHaveLength(0);
    expect(p5b.afterStats.gpa4).toBe(3.5);
    expect(p5b.afterStats.accumulatedCredits).toBe(6);

    // Step 6: Re-import daydu.xlsx then cho.xlsx -> HK1 finalized grades & HK2 course fully preserved, GPA still 3.50!
    const p6a = planTranscriptMerge(grades, summaries, daydu);
    grades = p6a.mergedActiveGrades;
    summaries = p6a.mergedSummaries;
    const p6b = planTranscriptMerge(grades, summaries, cho);
    grades = p6b.mergedActiveGrades;
    summaries = p6b.mergedSummaries;
    expect(grades).toHaveLength(3);
    expect(computeGpaAnalytics(grades, summaries).gpa4).toBe(3.5);
    expect(computeGpaAnalytics(grades, summaries).accumulatedCredits).toBe(6);

    // Step 7: Simulate ITEC2001 = 4.0 -> 9 TC & GPA 3.67 (real GPA stays 3.50, never 12 TC / 3.75)
    const itec2001 = grades.find((g) => g.courseCode === 'ITEC2001')!;
    const sim7 = simulateGpa(grades, { [itec2001.id]: 4.0 });
    expect(sim7.simulatedCredits).toBe(9);
    expect(sim7.simulatedGpa4).toBe(3.67);
    expect(sim7.baseGpa4).toBe(3.5);

    // Step 8: Import chot2.xlsx -> ITEC2001 = 3.0 -> 9 TC, real GPA 3.33, old prediction cleared
    const p8 = planTranscriptMerge(grades, summaries, chot2);
    grades = p8.mergedActiveGrades;
    summaries = p8.mergedSummaries;
    const cleaned = reconcileSimulatorCourses(
      [
        {
          id: 'tkb-20262-ITEC2001',
          courseCode: 'ITEC2001',
          courseName: 'Học máy',
          credits: 3,
          processWeight: 40,
          processScore: '9',
          finalScore: '9',
          semesterOrder: 20262,
        },
      ],
      { [itec2001.id]: { processScore: '9', finalScore: '9' } },
      grades,
    );
    expect(cleaned.customCourses).toHaveLength(0);
    expect(cleaned.simCourseEdits[itec2001.id]).toBeUndefined();
    expect(computeGpaAnalytics(grades, summaries).gpa4).toBe(3.33);
    expect(computeGpaAnalytics(grades, summaries).accumulatedCredits).toBe(9);

    // Reversed-order variant: HK2 arrives BEFORE HK1, then late HK1 arrives!
    const rev1 = planTranscriptMerge([], [], k2);
    expect(rev1.afterStats.gpa4).toBeNull(); // Empty HK2 only -> "Chưa có GPA"
    const rev2 = planTranscriptMerge(rev1.mergedActiveGrades, rev1.mergedSummaries, cho);
    expect(rev2.mergedActiveGrades).toHaveLength(3);
    expect(rev2.afterStats.gpa4).toBe(4.0);
    expect(rev2.afterStats.accumulatedCredits).toBe(3);
  });
});

// ============================================================================
// PART 2: C01–C03, X02, K27, K31, Legacy Delete Guard & Backup/Restore Verification
// ============================================================================
describe('QA_OUMate Sync, Profile Isolation, LMS Validation & Backup Integrity (C01–C03, X02, K27, K31)', () => {
  beforeEach(() => {
    installTestEnv();
  });

  it('C01 (P1): syncs semesterKey=20262 onto Device B so LMS /261/ mismatch alert matches Device A', () => {
    const hk2Sessions: ClassSession[] = [
      {
        id: 'sess-hk2-1',
        semesterKey: '20262',
        courseCode: 'ITEC2001',
        courseName: 'Học máy',
        groupCode: '01',
        credits: 3,
        className: 'DH24IT01',
        dayOfWeek: 3,
        startPeriod: 1,
        periodCount: 3,
        date: '2027-03-02',
        startAt: '2027-03-02T07:30:00+07:00',
        endAt: '2027-03-02T10:10:00+07:00',
        room: 'NB.A101',
        isOnline: false,
        lecturer: 'GV A',
        campusPreset: 'nha_be',
        googleEventId: null,
        gcalSyncStatus: 'pending',
        updatedAt: '2026-12-29T01:00:00Z',
        deletedAt: null,
        dirty: false,
      },
    ];

    // Case A: Remote user_settings has semester_key = '20262'
    const semA = resolveSyncedSemesterKey({
      localSemesterKey: '20261',
      remoteSemesterKey: '20262',
      settingsDirty: false,
      activeSessions: hk2Sessions,
    });
    expect(semA).toBe('20262');

    // Case B: Even if remote user_settings still has default '20261' with 0 HK1 sessions while HK2 sessions synced
    const semB = resolveSyncedSemesterKey({
      localSemesterKey: '20261',
      remoteSemesterKey: '20261',
      settingsDirty: false,
      activeSessions: hk2Sessions,
    });
    expect(semB).toBe('20262');

    // LMS health on Device B now shows the exact same semester mismatch as Device A!
    const lms261 =
      'https://lms.ou.edu.vn/261/calendar/export_execute.php?userid=999999&authtoken=mocktoken&preset_what=all&preset_time=recentupcoming';
    const healthB = evaluateLmsLinkHealth({
      lmsIcsUrl: lms261,
      lmsUrlUpdatedAt: '2026-12-20T08:00:00+07:00',
      semesterKey: semB,
      now: new Date('2026-12-29T08:00:00+07:00'),
    });
    expect(healthB.status).toBe('semester_mismatch');
    expect(healthB.badge).toContain('/261/');
    expect(healthB.badge).toContain('262');
  });

  it('C02 & X02 (P1): isolates workspace on logout (clean Guest) and Account A -> Account B switch while preserving unsynced edits in private vault', async () => {
    const userA = '11111111-1111-4111-8111-111111111111';
    const userB = '22222222-2222-4222-8222-222222222222';

    setActiveProfileOwner(userA);
    await db.gradeRecords.put({
      id: 'grade-a-1',
      semesterName: 'Học kỳ 1 - Năm học 2026-2027',
      semesterOrder: 20261,
      courseCode: 'ITEC1001',
      groupCode: '01',
      courseName: 'Lập trình cơ bản',
      credits: 3,
      processScore: 9,
      examScore: 9,
      score10: 9,
      score4: 4,
      letterGrade: 'A+',
      isExempt: false,
      isExcludedFromGpa: false,
      inProgress: false,
      updatedAt: '2026-12-29T01:00:00Z',
      deletedAt: null,
      dirty: true, // unsynced edit!
    });
    saveExams([
      {
        id: 'exam-a-1',
        examType: 'Thi kết thúc môn',
        courseCode: 'ITEC1001',
        courseName: 'Lập trình cơ bản',
        groupCode: '01',
        examDate: '2027-01-15',
        startTime: '08:00',
        startAt: '2027-01-15T08:00:00+07:00',
        room: 'NB.A101',
        location: '',
        note: '',
        isBanned: false,
      },
    ]);
    savePersistedSimState({
      courseEdits: {},
      customCourses: [
        {
          id: 'sim-a',
          courseCode: 'ITEC2001',
          courseName: 'Học máy',
          credits: 3,
          processWeight: 40,
          processScore: '9',
          finalScore: '9',
        },
      ],
    });

    // Logout Account A -> active workspace is wiped to clean Guest, unsynced data stashed safely for A!
    const logoutRes = await handleProfileLogoutCleanup(userA);
    expect(logoutRes.clearedWorkspace).toBe(true);
    expect(logoutRes.stashedUnsynced).toBe(true);
    expect(getActiveProfileOwner()).toBe('guest');
    expect(await db.gradeRecords.toArray()).toHaveLength(0);
    expect(loadExams()).toHaveLength(0);
    expect(loadPersistedSimState().customCourses).toHaveLength(0);

    // Account B logs in -> sees ZERO data from Account A!
    await prepareWorkspaceForLogin(userB, 'separate_guest');
    expect(getActiveProfileOwner()).toBe(userB);
    expect(await db.gradeRecords.toArray()).toHaveLength(0);
    expect(loadExams()).toHaveLength(0);

    // Account A logs back in later -> A's stashed unsynced data is restored intact (0 data loss!)
    const loginBackA = await prepareWorkspaceForLogin(userA, 'separate_guest');
    expect(loginBackA.restoredVault).toBe(true);
    const restoredGrades = await db.gradeRecords.toArray();
    expect(restoredGrades).toHaveLength(1);
    expect(restoredGrades[0].courseCode).toBe('ITEC1001');
    expect(loadExams()).toHaveLength(1);
    expect(loadPersistedSimState().customCourses).toHaveLength(1);
  });

  it('C03 (P2): rejects non-calendar URLs (abc, https://example.invalid/) and distinguishes unverified vs verified vs error', () => {
    expect(validateLmsCalendarUrl('abc').ok).toBe(false);
    expect(validateLmsCalendarUrl('http://lms.ou.edu.vn/261/calendar/export_execute.php?userid=1').ok).toBe(false);
    expect(validateLmsCalendarUrl('https://example.invalid/').ok).toBe(false);
    expect(validateLmsCalendarUrl('https://google.com/').ok).toBe(false);

    const validMoodleUrl =
      'https://lms.ou.edu.vn/262/calendar/export_execute.php?userid=999999&authtoken=mocktoken&preset_what=all&preset_time=recentupcoming';
    expect(validateLmsCalendarUrl(validMoodleUrl).ok).toBe(true);

    // Saved URL before first successful scan MUST report 'unverified', NOT 'ok'!
    const unverified = evaluateLmsLinkHealth({
      lmsIcsUrl: validMoodleUrl,
      lmsUrlUpdatedAt: '2026-12-29T01:00:00+07:00',
      semesterKey: '20262',
      verifyState: { url: validMoodleUrl, status: 'unverified', checkedAt: '2026-12-29T01:00:00+07:00' },
      requireVerification: true,
      now: new Date('2026-12-29T02:00:00+07:00'),
    });
    expect(unverified.status).toBe('unverified');
    expect(unverified.badge).toContain('Chưa xác minh');

    // Invalid URL saved previously in storage is flagged as 'invalid_url'
    const invalidHealth = evaluateLmsLinkHealth({
      lmsIcsUrl: 'https://example.invalid/',
      lmsUrlUpdatedAt: '2026-12-29T01:00:00+07:00',
      semesterKey: '20262',
      requireVerification: true,
    });
    expect(invalidHealth.status).toBe('invalid_url');

    // Failed scan reports 'verify_error'
    const errHealth = evaluateLmsLinkHealth({
      lmsIcsUrl: validMoodleUrl,
      lmsUrlUpdatedAt: '2026-12-29T01:00:00+07:00',
      semesterKey: '20262',
      verifyState: { url: validMoodleUrl, status: 'error', checkedAt: '2026-12-29T02:00:00+07:00', message: 'HTTP 403' },
      requireVerification: true,
    });
    expect(errHealth.status).toBe('verify_error');

    // Verified scan reports 'ok'
    const okHealth = evaluateLmsLinkHealth({
      lmsIcsUrl: validMoodleUrl,
      lmsUrlUpdatedAt: '2026-12-29T01:00:00+07:00',
      semesterKey: '20262',
      verifyState: { url: validMoodleUrl, status: 'verified', checkedAt: '2026-12-29T02:00:00+07:00' },
      requireVerification: true,
      now: new Date('2026-12-29T03:00:00+07:00'),
    });
    expect(okHealth.status).toBe('ok');
  });

  it('Section 2 #6: quarantines suspicious legacy bulk grade deletes instead of pushing them to Cloud', () => {
    const bulkStamp = '2026-12-28T10:00:00.000Z';
    const allGrades: GradeRecord[] = [
      {
        id: 'g-hk1-a',
        semesterName: 'HK1',
        semesterOrder: 20261,
        courseCode: 'ITEC1001',
        groupCode: '01',
        courseName: 'Môn 1',
        credits: 3,
        processScore: 9,
        examScore: 9,
        score10: 9,
        score4: 4,
        letterGrade: 'A+',
        isExempt: false,
        isExcludedFromGpa: false,
        inProgress: false,
        updatedAt: bulkStamp,
        deletedAt: bulkStamp,
        dirty: true,
      },
      {
        id: 'g-hk1-b',
        semesterName: 'HK1',
        semesterOrder: 20261,
        courseCode: 'ITEC1002',
        groupCode: '01',
        courseName: 'Môn 2',
        credits: 3,
        processScore: 7,
        examScore: 8,
        score10: 7.5,
        score4: 3,
        letterGrade: 'B',
        isExempt: false,
        isExcludedFromGpa: false,
        inProgress: false,
        updatedAt: bulkStamp,
        deletedAt: bulkStamp,
        dirty: true,
      },
      {
        id: 'g-hk2-a',
        semesterName: 'HK2',
        semesterOrder: 20262,
        courseCode: 'ITEC2001',
        groupCode: '01',
        courseName: 'Học máy',
        credits: 3,
        processScore: null,
        examScore: null,
        score10: null,
        score4: null,
        letterGrade: '',
        isExempt: false,
        isExcludedFromGpa: false,
        inProgress: true,
        updatedAt: bulkStamp,
        deletedAt: null,
        dirty: true,
      },
    ];

    const res = partitionSafeGradeDeletes(allGrades, allGrades);
    expect(res.quarantinedDeletes).toHaveLength(2);
    expect(res.safeToPush.map((g) => g.id)).toEqual(['g-hk2-a']);
  });

  it('K27 & K31 & Section 2 #4: formats midnight VN deadline accurately and restores full JSON backup record-by-record', async () => {
    // K27: 31/12/2026 00:00 VN
    expect(formatDateTimeVN('2026-12-31T00:00:00+07:00')).toContain('00:00');
    expect(formatDateTimeVN('2026-12-31T00:00:00+07:00')).toContain('31/12');

    // K31 + Section 2 #4: full record-by-record backup/restore equality (including soft-deleted, dirty, exams, simulator & LMS timestamp)
    await db.gradeRecords.bulkPut([
      {
        id: 'g1',
        semesterName: 'Học kỳ 1 - Năm học 2026-2027',
        semesterOrder: 20261,
        courseCode: 'ITEC1001',
        groupCode: '01',
        courseName: 'Môn 1',
        credits: 3,
        processScore: 9,
        examScore: 9,
        score10: 9,
        score4: 4,
        letterGrade: 'A+',
        isExempt: false,
        isExcludedFromGpa: false,
        inProgress: false,
        updatedAt: '2026-12-29T00:00:00Z',
        deletedAt: null,
        dirty: true,
      },
      {
        id: 'g-deleted',
        semesterName: 'Học kỳ 1 - Năm học 2026-2027',
        semesterOrder: 20261,
        courseCode: 'OLD9999',
        groupCode: '01',
        courseName: 'Môn đã xóa chủ đích',
        credits: 2,
        processScore: null,
        examScore: null,
        score10: null,
        score4: null,
        letterGrade: '',
        isExempt: false,
        isExcludedFromGpa: false,
        inProgress: true,
        updatedAt: '2026-12-28T00:00:00Z',
        deletedAt: '2026-12-28T00:00:00Z',
        dirty: false,
      },
    ]);
    saveExams([
      {
        id: 'exam-bak-1',
        examType: 'Thi kết thúc môn',
        courseCode: 'ITEC1001',
        courseName: 'Môn 1',
        groupCode: '01',
        examDate: '2027-01-15',
        startTime: '08:00',
        startAt: '2027-01-15T08:00:00+07:00',
        room: 'NB.A101',
        location: '',
        note: '',
        isBanned: false,
      },
    ]);
    saveLmsUrlUpdatedAt('2026-12-20T00:00:00Z');
    saveLmsVerifyState({ url: 'https://lms.ou.edu.vn/261/calendar/export_execute.php?userid=1', status: 'verified', checkedAt: '2026-12-20T00:00:00Z' });
    savePersistedSimState({
      courseEdits: { g1: { processWeight: 40 } },
      customCourses: [],
    });

    const exported = await exportOumateBackup();
    const validated = validateOumateBackup(JSON.parse(JSON.stringify(exported)));
    expect(validated).not.toBeNull();

    // Restore into a completely fresh environment & verify exact record-by-record equality!
    installTestEnv();
    const counts = await restoreOumateBackup(validated!);
    expect(counts.grades).toBe(1);
    expect(counts.exams).toBe(1);

    const restoredGrades = await db.gradeRecords.toArray();
    expect(restoredGrades).toHaveLength(2);
    expect(restoredGrades.find((g) => g.id === 'g1')?.score4).toBe(4);
    expect(restoredGrades.find((g) => g.id === 'g-deleted')?.deletedAt).toBe('2026-12-28T00:00:00Z');
    expect(loadExams()).toEqual(exported.extras.exams);
    expect(loadPersistedSimState()).toEqual(exported.extras.gradeSim);
  });
});
