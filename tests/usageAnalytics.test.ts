import { describe, expect, it } from 'vitest';
import {
  shouldSendUsagePing,
  type OwnerUsageStats,
} from '../src/lib/usageClient';

interface UsageApiModule {
  toVnDateKey: (date?: Date) => string;
  toVnIsoWeekKey: (date?: Date) => string;
  aggregateOwnerUsageStats: (params: {
    now?: Date;
    authUsers: Array<{
      id: string;
      created_at?: string | null;
      last_sign_in_at?: string | null;
    }>;
    pingRows: Array<{ summary: string; details: string | null }>;
    scheduleUserIds: string[];
    gradeUserIds: string[];
    pushUserIds: string[];
    lmsUserIds: string[];
  }) => OwnerUsageStats;
  buildWeeklyDigestPush: (stats: OwnerUsageStats) => {
    title: string;
    body: string;
  };
  isVnQuietHours: (nowMs?: number) => boolean;
  evaluateSignupBatchDecision: (params: {
    nowMs: number;
    lastPushMs: number | null;
    unnotifiedCount: number;
    pendingSinceMs?: number | null;
    batchWindowMs?: number;
  }) => {
    shouldSend: boolean;
    waitMsRemaining: number;
    isQuietHours: boolean;
  };
  buildBatchedSignupPush: (params: {
    newCount: number;
    totalAccounts: number;
    windowMinutes?: number;
    wasOvernight?: boolean;
  }) => {
    title: string;
    body: string;
  };
  deterministicUuid: (seed: string) => string;
}

async function loadUsageApi(): Promise<UsageApiModule> {
  const apiPath = ['..', 'api', 'usage.ts'].join('/');
  return (await import(/* @vite-ignore */ apiPath)) as UsageApiModule;
}

describe('usageAnalytics (Privacy-safe Owner Usage Stats & Weekly Digest)', () => {
  it('handles Asia/Ho_Chi_Minh (+07:00) calendar day and ISO week boundaries accurately', async () => {
    const { toVnDateKey, toVnIsoWeekKey } = await loadUsageApi();
    // 17:30 UTC on Dec 28 = 00:30 VN on Dec 29!
    const utcEvening = new Date('2026-12-28T17:30:00.000Z');
    expect(toVnDateKey(utcEvening)).toBe('2026-12-29');
    expect(toVnIsoWeekKey(utcEvening)).toMatch(/^2026-W\d{2}$/);
  });

  it('aggregates registered accounts, anonymous guest devices, adoption counts, and deduplicates daily upgrades', async () => {
    const { aggregateOwnerUsageStats, buildWeeklyDigestPush } = await loadUsageApi();
    const now = new Date('2026-12-29T15:00:00+07:00');
    const stats = aggregateOwnerUsageStats({
      now,
      authUsers: [
        { id: 'u1', created_at: '2026-12-01T08:00:00+07:00', last_sign_in_at: '2026-12-29T08:00:00+07:00' },
        { id: 'u2', created_at: '2026-12-26T10:00:00+07:00', last_sign_in_at: '2026-12-27T10:00:00+07:00' },
        { id: 'u3', created_at: '2026-12-29T12:00:00+07:00', last_sign_in_at: '2026-12-29T12:00:00+07:00' },
      ],
      pingRows: [
        // Device A opened as guest then signed in on same day -> counted ONCE as signedIn!
        {
          summary: '2026-12-29|dev-aaa',
          details: JSON.stringify({
            deviceHash: 'dev-aaa',
            dayKey: '2026-12-29',
            deviceType: 'mobile',
            os: 'ios',
            pwa: true,
            signedIn: false,
          }),
        },
        {
          summary: '2026-12-29|dev-aaa',
          details: JSON.stringify({
            deviceHash: 'dev-aaa',
            dayKey: '2026-12-29',
            deviceType: 'mobile',
            os: 'ios',
            pwa: true,
            signedIn: true,
          }),
        },
        // Device B is an anonymous Guest on mobile today
        {
          summary: '2026-12-29|dev-bbb',
          details: JSON.stringify({
            deviceHash: 'dev-bbb',
            dayKey: '2026-12-29',
            deviceType: 'mobile',
            os: 'android',
            pwa: false,
            signedIn: false,
          }),
        },
        // Device C visited 3 days ago on desktop, AND returned yesterday (28/12) + today (29/12)
        {
          summary: '2026-12-26|dev-ccc',
          details: JSON.stringify({
            deviceHash: 'dev-ccc',
            dayKey: '2026-12-26',
            deviceType: 'desktop',
            os: 'mac',
            pwa: false,
            signedIn: true,
          }),
        },
        {
          summary: '2026-12-28|dev-ccc',
          details: JSON.stringify({
            deviceHash: 'dev-ccc',
            dayKey: '2026-12-28',
            deviceType: 'desktop',
            os: 'mac',
            pwa: false,
            signedIn: true,
          }),
        },
        {
          summary: '2026-12-29|dev-ccc',
          details: JSON.stringify({
            deviceHash: 'dev-ccc',
            dayKey: '2026-12-29',
            deviceType: 'desktop',
            os: 'mac',
            pwa: false,
            signedIn: true,
          }),
        },
        // Device D visited 20 days ago (counts in totalUnique, not in last 7 days)
        {
          summary: '2026-12-09|dev-ddd',
          details: JSON.stringify({
            deviceHash: 'dev-ddd',
            dayKey: '2026-12-09',
            deviceType: 'desktop',
            os: 'windows',
            pwa: false,
            signedIn: false,
          }),
        },
      ],
      scheduleUserIds: ['u1', 'u1', 'u2'],
      gradeUserIds: ['u1', 'u2', 'u3'],
      pushUserIds: ['u1', 'u2'],
      lmsUserIds: ['u1'],
    });

    expect(stats.accounts).toEqual({
      total: 3,
      newToday: 1,
      newLast7Days: 2,
      activeLast7Days: 3,
    });
    expect(stats.devices).toEqual({
      totalUnique: 4,
      todayUnique: 3,
      todayNew: 2, // dev-aaa & dev-bbb first seen on 2026-12-29
      todayReturning: 1, // dev-ccc first seen on 2026-12-26
      todayGuests: 1,
      todaySignedIn: 2,
      yesterdayUnique: 1, // dev-ccc on 2026-12-28
      returnedFromYesterday: 1, // dev-ccc returned from 28/12 -> 29/12
      last7DaysUnique: 3,
      last7DaysNew: 3,
      last7DaysReturning: 0,
      last7DaysGuests: 1,
      last7DaysSignedIn: 2,
      mobileSharePct: 50,
      pwaInstalledUnique: 1,
    });
    expect(stats.adoption).toEqual({
      withSchedule: 2,
      withGrades: 3,
      withPush: 2,
      withLms: 1,
    });
    expect(stats.dailyTrend).toHaveLength(7);
    expect(stats.dailyTrend[5]).toMatchObject({
      dayKey: '2026-12-28',
      label: '28/12',
      devices: 1,
      newDevices: 0,
      returningDevices: 1,
      returnedFromPrevDay: 0,
    });
    expect(stats.dailyTrend[6]).toMatchObject({
      dayKey: '2026-12-29',
      label: '29/12',
      devices: 3,
      newDevices: 2,
      returningDevices: 1,
      returnedFromPrevDay: 1,
      guests: 1,
      signedIn: 2,
    });

    const digest = buildWeeklyDigestPush(stats);
    expect(digest.title).toContain('Tổng kết tuần OUMate');
    expect(digest.body).toContain('3 thiết bị hoạt động 7 ngày qua');
    expect(digest.body).toContain('3 tài khoản (+2 mới)');
    expect(digest.body).toContain('1 khách chưa đăng nhập');
  });

  it('deduplicates daily client pings while allowing same-day upgrade when signing in', () => {
    const store = new Map<string, string>();
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    };

    expect(shouldSendUsagePing('2026-12-29', false, false)).toBe(true);
    store.set(
      'ou-track-usage-ping-state-v1',
      JSON.stringify({ dayKey: '2026-12-29', signedIn: false, pwa: false }),
    );
    // Repeat guest visit same day -> skip
    expect(shouldSendUsagePing('2026-12-29', false, false)).toBe(false);
    // User logs in later same day -> upgrade once
    expect(shouldSendUsagePing('2026-12-29', true, false)).toBe(true);
    // Next day -> send fresh ping
    expect(shouldSendUsagePing('2026-12-30', false, false)).toBe(true);
  });

  it('batches signup Push notifications into at most 1 push per 10 minutes with VN Quiet Hours (22:30–07:00)', async () => {
    const { isVnQuietHours, evaluateSignupBatchDecision, buildBatchedSignupPush } =
      await loadUsageApi();
    const baseMs = Date.parse('2026-12-29T20:00:00+07:00');

    // Quiet hours boundaries in Vietnam time (22:30–07:00)
    expect(isVnQuietHours(Date.parse('2026-12-29T22:29:00+07:00'))).toBe(false);
    expect(isVnQuietHours(Date.parse('2026-12-29T22:30:00+07:00'))).toBe(true);
    expect(isVnQuietHours(Date.parse('2026-12-30T01:45:00+07:00'))).toBe(true);
    expect(isVnQuietHours(Date.parse('2026-12-30T06:59:00+07:00'))).toBe(true);
    expect(isVnQuietHours(Date.parse('2026-12-30T07:00:00+07:00'))).toBe(false);

    // No previous push during daytime -> allowed
    expect(
      evaluateSignupBatchDecision({ nowMs: baseMs, lastPushMs: null, unnotifiedCount: 1 }),
    ).toEqual({ shouldSend: true, waitMsRemaining: 0, isQuietHours: false });

    // During quiet hours (01:15 VN) -> NEVER wakes owner up even if > 10 minutes elapsed!
    expect(
      evaluateSignupBatchDecision({
        nowMs: Date.parse('2026-12-30T01:15:00+07:00'),
        lastPushMs: baseMs,
        unnotifiedCount: 9,
      }),
    ).toMatchObject({ shouldSend: false, isQuietHours: true });

    // 4 minutes after last push -> throttled (0 push sent; waits remaining 6 mins)
    const duringWindow = evaluateSignupBatchDecision({
      nowMs: baseMs + 4 * 60_000,
      lastPushMs: baseMs,
      unnotifiedCount: 12,
    });
    expect(duringWindow).toEqual({
      shouldSend: false,
      waitMsRemaining: 6 * 60_000,
      isQuietHours: false,
    });

    // Exactly 10 minutes after last push -> flushes all accumulated signups in 1 push!
    const afterWindow = evaluateSignupBatchDecision({
      nowMs: baseMs + 10 * 60_000,
      lastPushMs: baseMs,
      unnotifiedCount: 14,
    });
    expect(afterWindow).toEqual({
      shouldSend: true,
      waitMsRemaining: 0,
      isQuietHours: false,
    });

    // Copy for batched multi-signup, single signup, and overnight morning summary
    const batchCopy = buildBatchedSignupPush({ newCount: 14, totalAccounts: 32, windowMinutes: 10 });
    expect(batchCopy.title).toContain('+14 thành viên mới');
    expect(batchCopy.body).toContain('10 phút vừa qua có 14 sinh viên đăng ký mới');
    expect(batchCopy.body).toContain('32 tài khoản');

    const singleCopy = buildBatchedSignupPush({ newCount: 1, totalAccounts: 18, windowMinutes: 10 });
    expect(singleCopy.title).toContain('1 thành viên mới');
    expect(singleCopy.body).toContain('18 tài khoản');

    const overnightCopy = buildBatchedSignupPush({
      newCount: 7,
      totalAccounts: 45,
      wasOvernight: true,
    });
    expect(overnightCopy.title).toContain('Chào buổi sáng');
    expect(overnightCopy.title).toContain('+7 thành viên mới');
    expect(overnightCopy.body).toContain('22:30–07:00');

    // Trailing-edge 10-minute collection window: first signup opens pending window (pendingSinceMs=null -> wait 10m)
    expect(
      evaluateSignupBatchDecision({
        nowMs: baseMs,
        lastPushMs: null,
        pendingSinceMs: null,
        unnotifiedCount: 1,
      }),
    ).toEqual({
      shouldSend: false,
      waitMsRemaining: 10 * 60_000,
      isQuietHours: false,
    });

    // 3 minutes into pending collection window -> still collecting signups (0 push sent!)
    expect(
      evaluateSignupBatchDecision({
        nowMs: baseMs + 3 * 60_000,
        lastPushMs: null,
        pendingSinceMs: baseMs,
        unnotifiedCount: 4,
      }),
    ).toEqual({
      shouldSend: false,
      waitMsRemaining: 7 * 60_000,
      isQuietHours: false,
    });

    // Full 10 minutes after first pending signup AND >= 10 minutes since last push -> flushes 1 combined summary!
    expect(
      evaluateSignupBatchDecision({
        nowMs: baseMs + 10 * 60_000,
        lastPushMs: baseMs - 20 * 60_000,
        pendingSinceMs: baseMs,
        unnotifiedCount: 4,
      }),
    ).toEqual({
      shouldSend: true,
      waitMsRemaining: 0,
      isQuietHours: false,
    });
  });

  it('produces valid deterministic RFC 4122 UUIDs for atomic Postgres PK mutex locking', async () => {
    const { deterministicUuid } = await loadUsageApi();
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

    const slotA1 = deterministicUuid('oumate:signup-batch-slot:owner-1:299797');
    const slotA2 = deterministicUuid('oumate:signup-batch-slot:owner-1:299797');
    const slotB = deterministicUuid('oumate:signup-batch-slot:owner-1:299798');
    const user1 = deterministicUuid('oumate:signup-notified:owner-1:user-abc');
    const user2 = deterministicUuid('oumate:signup-notified:owner-1:user-def');

    expect(slotA1).toMatch(uuidRegex);
    expect(slotA1).toBe(slotA2); // Identical seed -> exact same PK -> Postgres 23505 blocks races atomically!
    expect(slotA1).not.toBe(slotB);
    expect(user1).toMatch(uuidRegex);
    expect(user1).not.toBe(user2);
  });
});
