import { describe, expect, it } from 'vitest';
import {
  deterministicUserUuid,
  EXTRAS_ENVELOPE_KEY,
  extractCourseLinksAndExtras,
  extractErrorMessage,
  mergeSyncedStudyExtras,
  packCourseLinksWithExtras,
  reconcileDirtyTasksForUpsert,
  reconcileUserScopedRecords,
  resolveMergedLmsIcsUrl,
  type SyncedStudyExtrasEnvelope,
} from '../src/lib/syncEngine';
import type { ExamRecord } from '../src/lib/ouExamParser';
import type { TaskItem } from '../src/types/models';

function makeTask(overrides: Partial<TaskItem> = {}): TaskItem {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    externalId: null,
    title: 'Thi Phân tích dữ liệu',
    description: '',
    courseCode: 'ITEC2303',
    source: 'manual',
    status: 'todo',
    progress: 0,
    priority: 'high',
    dueAt: '2027-01-14T15:20:00+07:00',
    reminderOffsets: [1440, 120],
    sentReminders: [],
    updatedAt: '2026-12-17T10:00:00.000Z',
    deletedAt: null,
    dirty: true,
    ...overrides,
  };
}

describe('syncEngine (Error formatting & external_id conflict reconciliation)', () => {
  it('extracts clear messages from plain Supabase PostgrestError objects instead of unknown errors', () => {
    const pgDup = {
      code: '23505',
      message: 'duplicate key value violates unique constraint "idx_tasks_user_external_id"',
      details: 'Key (user_id, external_id)=(u1, oumate-exam-1) already exists.',
    };
    const dupMsg = extractErrorMessage(pgDup, 'fallback');
    expect(dupMsg).toContain('23505');
    expect(dupMsg).not.toBe('fallback');

    const jwtErr = { code: 'PGRST301', message: 'JWT expired' };
    expect(extractErrorMessage(jwtErr, 'fallback')).toContain('hết hạn');

    const rlsErr = { code: '42501', message: 'permission denied for table tasks' };
    expect(extractErrorMessage(rlsErr, 'fallback')).toContain('42501');

    const netErr = new TypeError('Failed to fetch');
    expect(extractErrorMessage(netErr, 'fallback')).toContain('máy chủ Cloud');
  });

  it('re-keys dirty local tasks whose externalId already exists remotely to prevent 23505 crashes', () => {
    const remoteId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const localNewId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    const dirty = [
      makeTask({
        id: localNewId,
        externalId: 'oumate-exam-ITEC2303',
        title: 'Thi Phân tích dữ liệu (Phòng NB.B203)',
      }),
    ];

    const { tasksToPush, rekeyedOldIds } = reconcileDirtyTasksForUpsert(dirty, [
      { id: remoteId, external_id: 'oumate-exam-ITEC2303' },
    ]);

    expect(tasksToPush).toHaveLength(1);
    expect(tasksToPush[0].id).toBe(remoteId);
    expect(tasksToPush[0].externalId).toBe('oumate-exam-ITEC2303');
    expect(rekeyedOldIds).toContain(localNewId);
  });

  it('deduplicates multiple local dirty tasks sharing the same externalId and replaces non-UUID ids', () => {
    const { tasksToPush, rekeyedOldIds } = reconcileDirtyTasksForUpsert(
      [
        makeTask({
          id: 'not-a-valid-uuid',
          externalId: 'oumate-session-1',
          updatedAt: '2026-12-17T08:00:00.000Z',
        }),
        makeTask({
          id: '22222222-2222-4222-8222-222222222222',
          externalId: 'oumate-session-1',
          title: 'Bản mới hơn',
          updatedAt: '2026-12-17T09:00:00.000Z',
        }),
      ],
      [],
    );

    expect(tasksToPush).toHaveLength(1);
    expect(tasksToPush[0].id).toBe('22222222-2222-4222-8222-222222222222');
    expect(tasksToPush[0].title).toBe('Bản mới hơn');
    expect(rekeyedOldIds.length).toBeGreaterThanOrEqual(1);
  });

  it('scopes deterministic session/GPA/DRL IDs per userId so classmates never hit RLS 42501 conflicts', () => {
    const sharedKey = 'sess|20261|ITEC2303|2026-12-17|1|NB.A209';
    const userA = 'aaaaaaaa-1111-4111-8111-111111111111';
    const userB = 'bbbbbbbb-2222-4222-8222-222222222222';

    const idA = deterministicUserUuid(userA, sharedKey);
    const idB = deterministicUserUuid(userB, sharedKey);
    expect(idA).not.toBe(idB);
    expect(idA).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);

    // Existing legacy ID already owned by userA remotely stays untouched (zero GCal churn)
    const legacyId = '99999999-9999-4999-8999-999999999999';
    const legacyRes = reconcileUserScopedRecords(
      [{ id: legacyId, updatedAt: '2026-12-17T10:00:00Z', deletedAt: null }],
      new Set([legacyId]),
      userA,
      () => sharedKey,
    );
    expect(legacyRes.itemsToPush[0].id).toBe(legacyId);
    expect(legacyRes.rekeyedOldIds).toHaveLength(0);

    // Friend (userB) importing the exact same class gets userB-scoped ID and re-keys cleanly
    const friendRes = reconcileUserScopedRecords(
      [{ id: legacyId, updatedAt: '2026-12-17T10:00:00Z', deletedAt: null }],
      new Set(),
      userB,
      () => sharedKey,
    );
    expect(friendRes.itemsToPush[0].id).toBe(idB);
    expect(friendRes.rekeyedOldIds).toEqual([legacyId]);

    // Re-importing same schedule when old scoped row was soft-deleted prefers the active row
    const reimportRes = reconcileUserScopedRecords(
      [
        { id: idB, updatedAt: '2026-12-17T10:05:00Z', deletedAt: '2026-12-17T10:05:00Z' },
        { id: legacyId, updatedAt: '2026-12-17T10:05:00Z', deletedAt: null },
      ],
      new Set([idB]),
      userB,
      () => sharedKey,
    );
    expect(reimportRes.itemsToPush).toHaveLength(1);
    expect(reimportRes.itemsToPush[0].id).toBe(idB);
    expect(reimportRes.itemsToPush[0].deletedAt).toBeNull();
    expect(reimportRes.rekeyMap[legacyId]).toBe(idB);
  });

  it('packs & extracts study extras inside course_links without leaking envelope keys into UI links', () => {
    const sampleExam: ExamRecord = {
      id: 'exam-ITEC2303-2027-01-14-1520-01',
      examType: 'Thi kết thúc môn',
      courseCode: 'ITEC2303',
      courseName: 'Phân tích dữ liệu',
      groupCode: '01',
      examDate: '2027-01-14',
      startTime: '15:20',
      startAt: '2027-01-14T15:20:00+07:00',
      room: 'NB.B203',
      location: 'Cơ sở Nhà Bè',
      note: '',
      isBanned: false,
    };

    const envelope: SyncedStudyExtrasEnvelope = {
      version: 1,
      exams: [sampleExam],
      examsUpdatedAt: '2026-12-19T10:00:00.000Z',
      sessionMarkers: {
        'sess-1': {
          sessionId: 'sess-1',
          kind: 'exam',
          note: 'Thi giữa kỳ',
          updatedAt: '2026-12-19T10:01:00.000Z',
        },
      },
      markersUpdatedAt: '2026-12-19T10:01:00.000Z',
      attendance: {
        '20261::ITEC2303': {
          absentCount: 2,
          updatedAt: '2026-12-19T10:02:00.000Z',
        },
      },
      attendanceUpdatedAt: '2026-12-19T10:02:00.000Z',
      courseNotes: {
        ITEC2303: {
          courseCode: 'ITEC2303',
          text: '40% QT - 60% CK https://zalo.me/g/test',
          updatedAt: '2026-12-19T10:03:00.000Z',
        },
      },
      notesUpdatedAt: '2026-12-19T10:03:00.000Z',
    };

    const packed = packCourseLinksWithExtras(
      {
        ITEC2303: 'https://meet.google.com/abc-defg-hij',
        [EXTRAS_ENVELOPE_KEY]: 'should-be-overwritten',
      },
      envelope,
    );

    const { cleanLinks, extras } = extractCourseLinksAndExtras(packed);
    expect(cleanLinks).toEqual({ ITEC2303: 'https://meet.google.com/abc-defg-hij' });
    expect(cleanLinks[EXTRAS_ENVELOPE_KEY]).toBeUndefined();
    expect(extras?.exams).toHaveLength(1);
    expect(extras?.courseNotes.ITEC2303?.text).toContain('zalo.me');
    expect(extras?.attendance['20261::ITEC2303']?.absentCount).toBe(2);
    expect(extras?.sessionMarkers['sess-1']?.kind).toBe('exam');
  });

  it('merges study extras cleanly across Laptop <-> Phone (initial pull, concurrent edits, deletions, and empty fresh phone safety)', () => {
    const emptyMeta = {
      examsUpdatedAt: '',
      markersUpdatedAt: '',
      attendanceUpdatedAt: '',
      notesUpdatedAt: '',
      dirty: false,
    };

    // 1. Fresh empty phone syncing before laptop has pushed must NOT push an empty envelope
    const freshEmpty = mergeSyncedStudyExtras(
      { exams: [], sessionMarkers: {}, attendance: {}, courseNotes: {}, meta: emptyMeta },
      null,
      '2026-12-19T10:00:00.000Z',
    );
    expect(freshEmpty.shouldPush).toBe(false);
    expect(freshEmpty.localChanged).toBe(false);

    // 2. Laptop with pre-existing local data (no meta timestamps yet) seeds Cloud on first sync
    const examA: ExamRecord = {
      id: 'exam-1',
      examType: 'Thi kết thúc môn',
      courseCode: 'ITEC2303',
      courseName: 'Phân tích dữ liệu',
      groupCode: '01',
      examDate: '2027-01-14',
      startTime: '15:20',
      startAt: '2027-01-14T15:20:00+07:00',
      room: 'NB.B203',
      location: 'Cơ sở Nhà Bè',
      note: '',
      isBanned: false,
    };
    const laptopSeed = mergeSyncedStudyExtras(
      {
        exams: [examA],
        sessionMarkers: {},
        attendance: { '20261::ITEC2303': { absentCount: 1, updatedAt: '2026-12-19T09:00:00.000Z' } },
        courseNotes: {
          ITEC2303: {
            courseCode: 'ITEC2303',
            text: 'Pass LMS: 1234',
            updatedAt: '2026-12-19T09:05:00.000Z',
          },
        },
        meta: emptyMeta,
      },
      null,
      '2026-12-19T10:00:00.000Z',
    );
    expect(laptopSeed.shouldPush).toBe(true);
    expect(laptopSeed.merged.examsUpdatedAt).toBe('2026-12-19T10:00:00.000Z');
    expect(laptopSeed.merged.notesUpdatedAt).toBe('2026-12-19T09:05:00.000Z');

    // 3. Fresh phone pulls Laptop's seeded Cloud envelope
    const phonePull = mergeSyncedStudyExtras(
      { exams: [], sessionMarkers: {}, attendance: {}, courseNotes: {}, meta: emptyMeta },
      laptopSeed.merged,
      '2026-12-19T10:05:00.000Z',
    );
    expect(phonePull.localChanged).toBe(true);
    expect(phonePull.shouldPush).toBe(false);
    expect(phonePull.merged.exams).toHaveLength(1);
    expect(phonePull.merged.courseNotes.ITEC2303?.text).toBe('Pass LMS: 1234');
    expect(phonePull.merged.attendance['20261::ITEC2303']?.absentCount).toBe(1);

    // 4. Phone clears exams at 11:00 -> Laptop (not dirty, at 10:00) pulls deletion cleanly
    const cloudAfterDelete: SyncedStudyExtrasEnvelope = {
      ...laptopSeed.merged,
      exams: [],
      examsUpdatedAt: '2026-12-19T11:00:00.000Z',
      courseNotes: {},
      notesUpdatedAt: '2026-12-19T11:00:00.000Z',
    };
    const laptopPullDelete = mergeSyncedStudyExtras(
      {
        exams: [examA],
        sessionMarkers: {},
        attendance: laptopSeed.merged.attendance,
        courseNotes: laptopSeed.merged.courseNotes,
        meta: {
          examsUpdatedAt: '2026-12-19T10:00:00.000Z',
          markersUpdatedAt: '',
          attendanceUpdatedAt: '2026-12-19T09:00:00.000Z',
          notesUpdatedAt: '2026-12-19T09:05:00.000Z',
          dirty: false,
        },
      },
      cloudAfterDelete,
      '2026-12-19T11:05:00.000Z',
    );
    expect(laptopPullDelete.localChanged).toBe(true);
    expect(laptopPullDelete.merged.exams).toHaveLength(0);
    expect(Object.keys(laptopPullDelete.merged.courseNotes)).toHaveLength(0);

    // 5. Concurrent offline edits on two different courses after lastSyncedAt (10:00) preserve BOTH!
    const concurrent = mergeSyncedStudyExtras(
      {
        exams: [],
        sessionMarkers: {},
        attendance: {},
        courseNotes: {
          MISY3301: {
            courseCode: 'MISY3301',
            text: 'Ghi chú từ điện thoại',
            updatedAt: '2026-12-19T12:15:00.000Z',
          },
        },
        meta: {
          examsUpdatedAt: '',
          markersUpdatedAt: '',
          attendanceUpdatedAt: '',
          notesUpdatedAt: '2026-12-19T12:15:00.000Z',
          lastSyncedAt: '2026-12-19T10:00:00.000Z',
          dirty: true,
        },
      },
      {
        version: 1,
        exams: [],
        examsUpdatedAt: '',
        sessionMarkers: {},
        markersUpdatedAt: '',
        attendance: {},
        attendanceUpdatedAt: '',
        courseNotes: {
          ITEC2303: {
            courseCode: 'ITEC2303',
            text: 'Ghi chú từ laptop',
            updatedAt: '2026-12-19T12:10:00.000Z',
          },
        },
        notesUpdatedAt: '2026-12-19T12:10:00.000Z',
      },
      '2026-12-19T12:20:00.000Z',
    );
    expect(concurrent.merged.courseNotes.ITEC2303?.text).toBe('Ghi chú từ laptop');
    expect(concurrent.merged.courseNotes.MISY3301?.text).toBe('Ghi chú từ điện thoại');
    expect(concurrent.localChanged).toBe(true);
    expect(concurrent.shouldPush).toBe(true);

    // 6. Genuine local deletion (item older than lastSyncedAt) does NOT get resurrected on push!
    const localDelete = mergeSyncedStudyExtras(
      {
        exams: [],
        sessionMarkers: {},
        attendance: {},
        courseNotes: {},
        meta: {
          examsUpdatedAt: '',
          markersUpdatedAt: '',
          attendanceUpdatedAt: '',
          notesUpdatedAt: '2026-12-19T12:30:00.000Z',
          lastSyncedAt: '2026-12-19T10:00:00.000Z',
          dirty: true,
        },
      },
      {
        version: 1,
        exams: [],
        examsUpdatedAt: '',
        sessionMarkers: {},
        markersUpdatedAt: '',
        attendance: {},
        attendanceUpdatedAt: '',
        courseNotes: {
          ITEC2303: {
            courseCode: 'ITEC2303',
            text: 'Ghi chú cũ trước khi xóa',
            updatedAt: '2026-12-19T09:00:00.000Z',
          },
        },
        notesUpdatedAt: '2026-12-19T09:00:00.000Z',
      },
      '2026-12-19T12:35:00.000Z',
    );
    expect(Object.keys(localDelete.merged.courseNotes)).toHaveLength(0);
    expect(localDelete.shouldPush).toBe(true);
  });

  it('never wipes a saved Cloud LMS .ics URL when logging in on a fresh device (even with dirty local settings)', () => {
    const cloudUrl = 'https://lms.ou.edu.vn/261/calendar/export_execute.php?userid=1529&authtoken=abc';
    const newerUrl = 'https://lms.ou.edu.vn/262/calendar/export_execute.php?userid=1529&authtoken=xyz';

    // Fresh device (empty localUrl) with settingsDirty=false -> restores Cloud URL
    expect(resolveMergedLmsIcsUrl('', cloudUrl, false)).toBe(cloudUrl);

    // Fresh device (empty localUrl) with settingsDirty=true (e.g. user toggled campus before login) -> STILL preserves Cloud URL!
    expect(resolveMergedLmsIcsUrl('', cloudUrl, true)).toBe(cloudUrl);

    // Device explicitly saved a newer semester URL -> local dirty URL wins
    expect(resolveMergedLmsIcsUrl(newerUrl, cloudUrl, true)).toBe(newerUrl);

    // Non-dirty device still holding old URL pulls newer Cloud URL cleanly
    expect(resolveMergedLmsIcsUrl(cloudUrl, newerUrl, false)).toBe(newerUrl);
  });
});
