import { describe, expect, it } from 'vitest';
import {
  deterministicUserUuid,
  extractErrorMessage,
  reconcileDirtyTasksForUpsert,
  reconcileUserScopedRecords,
} from '../src/lib/syncEngine';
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
  });
});
