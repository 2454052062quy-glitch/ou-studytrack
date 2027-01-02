import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  applyApiCors,
  getSupabaseAdmin,
  resolveOwnerUserId,
  sendPushToUser,
  verifyUserJwtDetailed,
} from './_shared.js';

const USAGE_PING_SOURCE = 'usage_ping';
const USAGE_SIGNUP_NOTIFIED_SOURCE = 'usage_signup_notified';
const USAGE_SIGNUP_BATCH_PUSH_SOURCE = 'usage_signup_batch_push';
const USAGE_SIGNUP_PENDING_SOURCE = 'usage_signup_pending';
const USAGE_WEEKLY_DIGEST_SOURCE = 'usage_weekly_digest';

export const SIGNUP_BATCH_WINDOW_MS = 10 * 60_000; // Batch & rate-limit signup pushes to at most 1 per 10 minutes
export const QUIET_HOURS_START_VN_MINUTES = 22 * 60 + 30; // 22:30 Asia/Ho_Chi_Minh
export const QUIET_HOURS_END_VN_MINUTES = 7 * 60; // 07:00 Asia/Ho_Chi_Minh
const SIGNUP_LOOKBACK_MS = 24 * 60 * 60_000; // Catch trailing signups within 24h so none are ever dropped

type DeviceType = 'mobile' | 'desktop';
type DeviceOs = 'ios' | 'android' | 'mac' | 'windows' | 'other';

interface StoredPingDetails {
  deviceHash: string;
  dayKey: string;
  deviceType: DeviceType;
  os: DeviceOs;
  pwa: boolean;
  signedIn: boolean;
}

export interface DailyActivityBucket {
  dayKey: string; // YYYY-MM-DD (Asia/Ho_Chi_Minh)
  label: string; // DD/MM
  weekdayLabel: string; // T2..T7, CN
  devices: number;
  newDevices: number; // First-ever day this deviceHash used OUMate
  returningDevices: number; // Device used OUMate on an earlier day before dayKey
  returnedFromPrevDay: number; // Subset of returningDevices also active on dayKey - 1
  guests: number;
  signedIn: number;
}

export interface OwnerUsageStats {
  generatedAt: string;
  todayKey: string;
  accounts: {
    total: number;
    newToday: number;
    newLast7Days: number;
    activeLast7Days: number;
  };
  devices: {
    totalUnique: number;
    todayUnique: number;
    todayNew: number;
    todayReturning: number;
    todayGuests: number;
    todaySignedIn: number;
    yesterdayUnique: number;
    returnedFromYesterday: number;
    last7DaysUnique: number;
    last7DaysNew: number;
    last7DaysReturning: number;
    last7DaysGuests: number;
    last7DaysSignedIn: number;
    mobileSharePct: number;
    pwaInstalledUnique: number;
  };
  adoption: {
    withSchedule: number;
    withGrades: number;
    withPush: number;
    withLms: number;
  };
  dailyTrend: DailyActivityBucket[];
}

function hashAnonId(raw: string): string {
  return crypto.createHash('sha256').update(raw.trim()).digest('hex').slice(0, 16);
}

/**
 * Generates a deterministic RFC 4122 UUID (version 5 / variant 1) from any namespace seed.
 * Used to enforce ACID primary-key uniqueness on `sync_logs.id` without extra SQL migrations,
 * guaranteeing that concurrent serverless requests NEVER double-fire batched signup Pushes.
 */
export function deterministicUuid(seed: string): string {
  const bytes = crypto.createHash('sha256').update(seed).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // version 5
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: unknown; message?: unknown; details?: unknown };
  if (String(rec.code || '') === '23505') return true;
  const combined = `${String(rec.message || '')} ${String(rec.details || '')}`.toLowerCase();
  return combined.includes('duplicate key') || combined.includes('unique constraint');
}

/** Formats a UTC timestamp into `YYYY-MM-DD` in Vietnam time (UTC+7). */
export function toVnDateKey(date: Date = new Date()): string {
  const vnMs = date.getTime() + 7 * 3_600_000;
  return new Date(vnMs).toISOString().slice(0, 10);
}

/** Returns ISO week key `YYYY-Www` in Vietnam time for idempotent weekly digests. */
export function toVnIsoWeekKey(date: Date = new Date()): string {
  const vnMs = date.getTime() + 7 * 3_600_000;
  const d = new Date(vnMs);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function shiftDateKey(dayKey: string, deltaDays: number): string {
  const ms = Date.parse(`${dayKey}T00:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

const VN_WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

function getVnWeekdayShort(dayKey: string): string {
  const ms = Date.parse(`${dayKey}T00:00:00Z`);
  if (!Number.isFinite(ms)) return '';
  return VN_WEEKDAY_SHORT[new Date(ms).getUTCDay()] ?? '';
}

function sanitizeDeviceType(raw: unknown): DeviceType {
  return raw === 'mobile' ? 'mobile' : 'desktop';
}

function sanitizeDeviceOs(raw: unknown): DeviceOs {
  if (raw === 'ios' || raw === 'android' || raw === 'mac' || raw === 'windows') {
    return raw;
  }
  return 'other';
}

function parsePingDetails(raw: unknown, fallbackSummary: string): StoredPingDetails | null {
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const obj = JSON.parse(raw) as Partial<StoredPingDetails>;
      if (obj.deviceHash && obj.dayKey) {
        return {
          deviceHash: String(obj.deviceHash),
          dayKey: String(obj.dayKey),
          deviceType: sanitizeDeviceType(obj.deviceType),
          os: sanitizeDeviceOs(obj.os),
          pwa: Boolean(obj.pwa),
          signedIn: Boolean(obj.signedIn),
        };
      }
    } catch {
      // Fall through
    }
  }
  const parts = String(fallbackSummary || '').split('|');
  if (parts.length >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(parts[0])) {
    return {
      dayKey: parts[0],
      deviceHash: parts[1],
      deviceType: 'desktop',
      os: 'other',
      pwa: false,
      signedIn: false,
    };
  }
  return null;
}

/**
 * Pure aggregator for Owner Usage Stats (fully unit-testable, zero PII exposed).
 */
export function aggregateOwnerUsageStats(params: {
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
}): OwnerUsageStats {
  const now = params.now ?? new Date();
  const todayKey = toVnDateKey(now);
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const last7Keys = Array.from({ length: 7 }, (_, i) => shiftDateKey(todayKey, i - 6));
  const last7StartKey = last7Keys[0];
  const last7Set = new Set(last7Keys);
  // Keep 8 days (today-7 .. today) in byDay so day-over-day retention works for all 7 bars
  const trackedDaySet = new Set([shiftDateKey(todayKey, -7), ...last7Keys]);

  let newToday = 0;
  let newLast7Days = 0;
  let activeLast7Days = 0;
  for (const u of params.authUsers) {
    if (u.created_at) {
      const createdKey = toVnDateKey(new Date(u.created_at));
      if (createdKey === todayKey) newToday += 1;
      if (last7Set.has(createdKey)) newLast7Days += 1;
    }
    const lastSeenIso = u.last_sign_in_at || u.created_at;
    if (lastSeenIso) {
      const seenKey = toVnDateKey(new Date(lastSeenIso));
      if (last7Set.has(seenKey)) activeLast7Days += 1;
    }
  }

  // Deduplicate pings per (dayKey, deviceHash), tracking each device's earliest firstSeenDayKey across ALL history
  const allDevices = new Map<
    string,
    { deviceType: DeviceType; pwa: boolean; firstSeenDayKey: string }
  >();
  const byDay = new Map<string, Map<string, { signedIn: boolean }>>();
  const last7Devices = new Map<string, { signedIn: boolean }>();

  for (const row of params.pingRows) {
    const p = parsePingDetails(row.details, row.summary);
    if (!p) continue;
    // Guard against malformed or future-clock day keys beyond todayKey
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dayKey) || p.dayKey > todayKey) continue;

    const prevDev = allDevices.get(p.deviceHash);
    const earliestDay =
      prevDev && prevDev.firstSeenDayKey < p.dayKey ? prevDev.firstSeenDayKey : p.dayKey;
    allDevices.set(p.deviceHash, {
      deviceType:
        p.deviceType === 'mobile' || prevDev?.deviceType === 'mobile' ? 'mobile' : 'desktop',
      pwa: Boolean(p.pwa || prevDev?.pwa),
      firstSeenDayKey: earliestDay,
    });

    if (trackedDaySet.has(p.dayKey)) {
      let dayMap = byDay.get(p.dayKey);
      if (!dayMap) {
        dayMap = new Map();
        byDay.set(p.dayKey, dayMap);
      }
      const prevDayEntry = dayMap.get(p.deviceHash);
      dayMap.set(p.deviceHash, {
        signedIn: Boolean(p.signedIn || prevDayEntry?.signedIn),
      });
    }

    if (last7Set.has(p.dayKey)) {
      const prev7 = last7Devices.get(p.deviceHash);
      last7Devices.set(p.deviceHash, {
        signedIn: Boolean(p.signedIn || prev7?.signedIn),
      });
    }
  }

  const todayMap = byDay.get(todayKey) ?? new Map<string, { signedIn: boolean }>();
  const yesterdayMap = byDay.get(yesterdayKey) ?? new Map<string, { signedIn: boolean }>();

  let todaySignedIn = 0;
  let todayGuests = 0;
  let todayNew = 0;
  let todayReturning = 0;
  let returnedFromYesterday = 0;
  for (const [devHash, entry] of todayMap.entries()) {
    if (entry.signedIn) todaySignedIn += 1;
    else todayGuests += 1;
    const firstDay = allDevices.get(devHash)?.firstSeenDayKey ?? todayKey;
    if (firstDay === todayKey) todayNew += 1;
    else todayReturning += 1;
    if (yesterdayMap.has(devHash)) returnedFromYesterday += 1;
  }

  let last7SignedIn = 0;
  let last7Guests = 0;
  let last7New = 0;
  let last7Returning = 0;
  for (const [devHash, entry] of last7Devices.entries()) {
    if (entry.signedIn) last7SignedIn += 1;
    else last7Guests += 1;
    const firstDay = allDevices.get(devHash)?.firstSeenDayKey ?? todayKey;
    if (firstDay >= last7StartKey) last7New += 1;
    else last7Returning += 1;
  }

  let mobileCount = 0;
  let pwaCount = 0;
  for (const dev of allDevices.values()) {
    if (dev.deviceType === 'mobile') mobileCount += 1;
    if (dev.pwa) pwaCount += 1;
  }

  const dailyTrend: DailyActivityBucket[] = last7Keys.map((dk) => {
    const m = byDay.get(dk);
    const prevM = byDay.get(shiftDateKey(dk, -1));
    let guests = 0;
    let signedIn = 0;
    let newDevices = 0;
    let returningDevices = 0;
    let returnedFromPrevDay = 0;
    if (m) {
      for (const [devHash, e] of m.entries()) {
        if (e.signedIn) signedIn += 1;
        else guests += 1;
        const firstDay = allDevices.get(devHash)?.firstSeenDayKey ?? dk;
        if (firstDay === dk) newDevices += 1;
        else returningDevices += 1;
        if (prevM?.has(devHash)) returnedFromPrevDay += 1;
      }
    }
    const [, mm, dd] = dk.split('-');
    return {
      dayKey: dk,
      label: `${dd}/${mm}`,
      weekdayLabel: getVnWeekdayShort(dk),
      devices: guests + signedIn,
      newDevices,
      returningDevices,
      returnedFromPrevDay,
      guests,
      signedIn,
    };
  });

  return {
    generatedAt: now.toISOString(),
    todayKey,
    accounts: {
      total: params.authUsers.length,
      newToday,
      newLast7Days,
      activeLast7Days,
    },
    devices: {
      totalUnique: allDevices.size,
      todayUnique: todayMap.size,
      todayNew,
      todayReturning,
      todayGuests,
      todaySignedIn,
      yesterdayUnique: yesterdayMap.size,
      returnedFromYesterday,
      last7DaysUnique: last7Devices.size,
      last7DaysNew: last7New,
      last7DaysReturning: last7Returning,
      last7DaysGuests: last7Guests,
      last7DaysSignedIn: last7SignedIn,
      mobileSharePct:
        allDevices.size > 0 ? Math.round((mobileCount / allDevices.size) * 100) : 0,
      pwaInstalledUnique: pwaCount,
    },
    adoption: {
      withSchedule: new Set(params.scheduleUserIds).size,
      withGrades: new Set(params.gradeUserIds).size,
      withPush: new Set(params.pushUserIds).size,
      withLms: new Set(params.lmsUserIds).size,
    },
    dailyTrend,
  };
}

export function buildWeeklyDigestPush(stats: OwnerUsageStats): {
  title: string;
  body: string;
} {
  const newAccText =
    stats.accounts.newLast7Days > 0
      ? ` (+${stats.accounts.newLast7Days} mới)`
      : '';
  const guestText =
    stats.devices.last7DaysGuests > 0
      ? ` • ${stats.devices.last7DaysGuests} khách chưa đăng nhập`
      : '';
  return {
    title: '📊 Tổng kết tuần OUMate',
    body: `${stats.devices.last7DaysUnique} thiết bị hoạt động 7 ngày qua (${stats.accounts.total} tài khoản${newAccText}${guestText}). Cài PWA: ${stats.devices.pwaInstalledUnique} • Bật Push: ${stats.adoption.withPush}.`,
  };
}

/** Returns true during owner sleep/quiet hours in Vietnam time (22:30 – 07:00). */
export function isVnQuietHours(nowMs: number = Date.now()): boolean {
  const vnTotalMins = Math.floor((nowMs + 7 * 3_600_000) / 60_000);
  const minuteOfDay = ((vnTotalMins % 1440) + 1440) % 1440;
  return (
    minuteOfDay >= QUIET_HOURS_START_VN_MINUTES ||
    minuteOfDay < QUIET_HOURS_END_VN_MINUTES
  );
}

/**
 * Pure decision helper for 10-minute batched signup notifications with VN Quiet Hours
 * (22:30–07:00):
 * - Suppresses overnight wake-up Pushes and flushes accumulated signups in the morning.
 * - When `pendingSinceMs` is provided, enforces a true trailing-edge 10-minute collection
 *   window from the first pending signup (instead of firing immediately at t=0s on count=1).
 */
export function evaluateSignupBatchDecision(params: {
  nowMs: number;
  lastPushMs: number | null;
  unnotifiedCount: number;
  pendingSinceMs?: number | null;
  batchWindowMs?: number;
}): {
  shouldSend: boolean;
  waitMsRemaining: number;
  isQuietHours: boolean;
} {
  const windowMs = params.batchWindowMs ?? SIGNUP_BATCH_WINDOW_MS;
  if (params.unnotifiedCount <= 0) {
    return { shouldSend: false, waitMsRemaining: 0, isQuietHours: false };
  }
  if (isVnQuietHours(params.nowMs)) {
    return { shouldSend: false, waitMsRemaining: windowMs, isQuietHours: true };
  }

  let waitForPending = 0;
  if (params.pendingSinceMs !== undefined) {
    if (params.pendingSinceMs === null || !Number.isFinite(params.pendingSinceMs)) {
      return { shouldSend: false, waitMsRemaining: windowMs, isQuietHours: false };
    }
    const pendingElapsed = params.nowMs - params.pendingSinceMs;
    if (pendingElapsed < windowMs) {
      waitForPending = Math.max(0, windowMs - pendingElapsed);
    }
  }

  let waitForCooldown = 0;
  if (params.lastPushMs !== null && Number.isFinite(params.lastPushMs)) {
    const pushElapsed = params.nowMs - params.lastPushMs;
    if (pushElapsed < windowMs) {
      waitForCooldown = Math.max(0, windowMs - pushElapsed);
    }
  }

  const waitMsRemaining = Math.max(waitForPending, waitForCooldown);
  if (waitMsRemaining > 0) {
    return {
      shouldSend: false,
      waitMsRemaining,
      isQuietHours: false,
    };
  }
  return { shouldSend: true, waitMsRemaining: 0, isQuietHours: false };
}

function extractEarliestPendingMs(
  rows: Array<{ details?: unknown; created_at?: unknown }> | null | undefined,
): number | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  let earliest: number | null = null;
  for (const row of rows) {
    let candidateMs: number | null = null;
    if (typeof row.details === 'string') {
      const pipeIdx = row.details.indexOf('|');
      if (pipeIdx >= 0) {
        const parsed = Date.parse(row.details.slice(pipeIdx + 1).trim());
        if (Number.isFinite(parsed)) candidateMs = parsed;
      }
    }
    if (candidateMs === null && typeof row.created_at === 'string') {
      const parsed = Date.parse(row.created_at);
      if (Number.isFinite(parsed)) candidateMs = parsed;
    }
    if (candidateMs !== null && (earliest === null || candidateMs < earliest)) {
      earliest = candidateMs;
    }
  }
  return earliest;
}

export function buildBatchedSignupPush(params: {
  newCount: number;
  totalAccounts: number;
  windowMinutes?: number;
  wasOvernight?: boolean;
}): {
  title: string;
  body: string;
} {
  const mins = params.windowMinutes ?? 10;
  if (params.wasOvernight) {
    return {
      title: `🌅 Chào buổi sáng! Đêm qua có +${params.newCount} thành viên mới`,
      body: `Trong khung giờ nghỉ đêm (22:30–07:00) có ${params.newCount} sinh viên đăng ký mới (tổng hiện tại: ${params.totalAccounts} tài khoản). Chạm để xem thống kê.`,
    };
  }
  if (params.newCount <= 1) {
    return {
      title: '🎉 OUMate có 1 thành viên mới đăng ký!',
      body: `Tổng cộng hiện có ${params.totalAccounts} tài khoản trên OUMate. Chạm để xem thống kê người dùng.`,
    };
  }
  return {
    title: `🎉 OUMate có +${params.newCount} thành viên mới!`,
    body: `Trong ${mins} phút vừa qua có ${params.newCount} sinh viên đăng ký mới (tổng hiện tại: ${params.totalAccounts} tài khoản). Chạm để xem thống kê.`,
  };
}

/**
 * Batches new-account signup Push notifications into at most 1 Push every 10 minutes:
 * - During the 10-minute cooldown, records a lightweight pending marker & sends 0 Pushes.
 * - Once >= 10 minutes have elapsed since the previous signup Push, atomically claims the
 *   10-minute slot, marks all accumulated new accounts notified, and sends 1 summary Push.
 */
async function handleSignupBatchPush(
  admin: SupabaseClient,
  ownerId: string,
  options: { fromSignupEvent: boolean },
): Promise<{ sent: boolean; count: number; pending: boolean }> {
  const nowMs = Date.now();

  // For background ping/GET triggers, only run if there is an explicit pending signup marker
  let hadOvernightPending = false;
  const { data: pendingRows } = await admin
    .from('sync_logs')
    .select('id, details, created_at')
    .eq('user_id', ownerId)
    .eq('source', USAGE_SIGNUP_PENDING_SOURCE)
    .limit(10);

  if (pendingRows && pendingRows.length > 0) {
    hadOvernightPending = pendingRows.some(
      (r) => typeof r.details === 'string' && r.details.startsWith('overnight|'),
    );
  } else if (!options.fromSignupEvent) {
    return { sent: false, count: 0, pending: false };
  }

  const pendingSinceMs = extractEarliestPendingMs(pendingRows);

  // Check last signup push timestamp (checks BOTH new batch marker and legacy per-signup rows for seamless transition!)
  const { data: lastPushRows } = await admin
    .from('sync_logs')
    .select('created_at')
    .eq('user_id', ownerId)
    .in('source', [USAGE_SIGNUP_BATCH_PUSH_SOURCE, USAGE_SIGNUP_NOTIFIED_SOURCE])
    .order('created_at', { ascending: false })
    .limit(1);

  const lastPushIso = lastPushRows?.[0]?.created_at as string | undefined;
  const lastPushMs = lastPushIso ? Date.parse(lastPushIso) : null;

  const decision = evaluateSignupBatchDecision({
    nowMs,
    lastPushMs,
    pendingSinceMs,
    unnotifiedCount: 1, // Require BOTH 10m trailing collection window AND 10m cooldown + non-quiet hours
  });

  if (!decision.shouldSend) {
    // Inside quiet hours (22:30–07:00 VN) or 10-minute batching window -> keep pending marker & send 0 Pushes
    if (options.fromSignupEvent) {
      const markerPrefix = decision.isQuietHours ? 'overnight' : 'pending';
      if (!pendingRows || pendingRows.length === 0) {
        await admin.from('sync_logs').insert({
          user_id: ownerId,
          source: USAGE_SIGNUP_PENDING_SOURCE,
          status: 'ok',
          summary: 'pending',
          details: `${markerPrefix}|${new Date(nowMs).toISOString()}`,
        });
      } else if (decision.isQuietHours && !hadOvernightPending) {
        await admin
          .from('sync_logs')
          .update({ details: `overnight|${new Date(nowMs).toISOString()}` })
          .eq('id', pendingRows[0].id);
      }
    }
    return { sent: false, count: 0, pending: true };
  }

  // Cooldown expired -> load ALL registered accounts & filter recent unnotified within 24h
  const allUsers = await listAllAuthUsers(admin);

  const recentUsers = allUsers.filter((u) => {
    if (u.id === ownerId || !u.created_at) return false;
    const createdMs = Date.parse(u.created_at);
    return (
      Number.isFinite(createdMs) &&
      nowMs - createdMs >= 0 &&
      nowMs - createdMs <= SIGNUP_LOOKBACK_MS
    );
  });

  if (recentUsers.length === 0) {
    await admin
      .from('sync_logs')
      .delete()
      .eq('user_id', ownerId)
      .eq('source', USAGE_SIGNUP_PENDING_SOURCE);
    return { sent: false, count: 0, pending: false };
  }

  const { data: alreadyRows } = await admin
    .from('sync_logs')
    .select('id, summary')
    .eq('user_id', ownerId)
    .eq('source', USAGE_SIGNUP_NOTIFIED_SOURCE)
    .order('created_at', { ascending: false })
    .limit(1000);
  const alreadySummarySet = new Set(
    ((alreadyRows ?? []) as Array<{ id: string; summary: string }>).map((r) => r.summary),
  );
  const alreadyIdSet = new Set(
    ((alreadyRows ?? []) as Array<{ id: string; summary: string }>).map((r) => r.id),
  );

  const unnotified = recentUsers.filter((u) => {
    const hash = hashAnonId(u.id);
    const detId = deterministicUuid(`oumate:signup-notified:${ownerId}:${u.id}`);
    return !alreadySummarySet.has(hash) && !alreadyIdSet.has(detId);
  });
  if (unnotified.length === 0) {
    await admin
      .from('sync_logs')
      .delete()
      .eq('user_id', ownerId)
      .eq('source', USAGE_SIGNUP_PENDING_SOURCE);
    return { sent: false, count: 0, pending: false };
  }

  // Atomic ACID mutex via deterministic primary key on sync_logs.id for this 10-minute slot.
  // Postgres enforces UNIQUE(id) atomically: among N concurrent requests, EXACTLY ONE succeeds
  // and all others immediately receive 23505 (zero race window!).
  const slotNumber = Math.floor(nowMs / SIGNUP_BATCH_WINDOW_MS);
  const slotKey = `slot|${slotNumber}`;
  const slotLockId = deterministicUuid(`oumate:signup-batch-slot:${ownerId}:${slotNumber}`);

  const { error: lockErr } = await admin.from('sync_logs').insert({
    id: slotLockId,
    user_id: ownerId,
    source: USAGE_SIGNUP_BATCH_PUSH_SOURCE,
    status: 'ok',
    summary: slotKey,
    details: `count=${unnotified.length}`,
  });

  if (lockErr) {
    if (isDuplicateKeyError(lockErr)) {
      // Another concurrent invocation already claimed this 10-minute slot -> leave pending for next slot if needed
      return { sent: false, count: 0, pending: false };
    }
    throw lockErr;
  }

  // Boundary guard: verify no adjacent previous slot (e.g., xx:09:59 vs xx:10:00) committed < 10 min ago
  const { data: prevBatchRows } = await admin
    .from('sync_logs')
    .select('id, created_at')
    .eq('user_id', ownerId)
    .eq('source', USAGE_SIGNUP_BATCH_PUSH_SOURCE)
    .neq('id', slotLockId)
    .order('created_at', { ascending: false })
    .limit(1);

  const prevBatchIso = prevBatchRows?.[0]?.created_at as string | undefined;
  const prevBatchMs = prevBatchIso ? Date.parse(prevBatchIso) : null;
  if (prevBatchMs && Number.isFinite(prevBatchMs) && nowMs - prevBatchMs < SIGNUP_BATCH_WINDOW_MS) {
    await admin.from('sync_logs').delete().eq('id', slotLockId);
    if (!pendingRows || pendingRows.length === 0) {
      await admin.from('sync_logs').insert({
        user_id: ownerId,
        source: USAGE_SIGNUP_PENDING_SOURCE,
        status: 'ok',
        summary: 'pending',
        details: `pending|${new Date(nowMs).toISOString()}`,
      });
    }
    return { sent: false, count: 0, pending: true };
  }

  // Atomically claim each unnotified user via deterministic primary key (ignoreDuplicates returns ONLY newly claimed rows!)
  const claimPayloads = unnotified.map((u) => ({
    id: deterministicUuid(`oumate:signup-notified:${ownerId}:${u.id}`),
    user_id: ownerId,
    source: USAGE_SIGNUP_NOTIFIED_SOURCE,
    status: 'ok',
    summary: hashAnonId(u.id),
    details: `signup|${toVnDateKey()}`,
  }));

  const { data: claimedRows, error: claimErr } = await admin
    .from('sync_logs')
    .upsert(claimPayloads, { onConflict: 'id', ignoreDuplicates: true })
    .select('id');

  if (claimErr) {
    await admin.from('sync_logs').delete().eq('id', slotLockId);
    throw claimErr;
  }

  const claimedCount = Array.isArray(claimedRows) ? claimedRows.length : 0;

  // Clear pending marker regardless; if 0 users were genuinely newly claimed, release lock & skip Push!
  await admin
    .from('sync_logs')
    .delete()
    .eq('user_id', ownerId)
    .eq('source', USAGE_SIGNUP_PENDING_SOURCE);

  if (claimedCount <= 0) {
    await admin.from('sync_logs').delete().eq('id', slotLockId);
    return { sent: false, count: 0, pending: false };
  }

  const copy = buildBatchedSignupPush({
    newCount: claimedCount,
    totalAccounts: allUsers.length,
    windowMinutes: 10,
    wasOvernight: hadOvernightPending,
  });

  try {
    await sendPushToUser(ownerId, {
      title: copy.title,
      body: copy.body,
      url: '/?tab=settings&section=stats',
      // Constant tag + RFC 8030 topic collapses queued offline notifications into ONE latest summary banner
      tag: 'oumate-signup-digest',
      topic: 'oumate-signup-digest',
    });
  } catch {
    // Never interrupt signup or ping flow if Push delivery fails
  }

  return { sent: true, count: claimedCount, pending: false };
}

async function listAllAuthUsers(admin: SupabaseClient): Promise<
  Array<{
    id: string;
    created_at?: string | null;
    last_sign_in_at?: string | null;
  }>
> {
  const all: Array<{
    id: string;
    created_at?: string | null;
    last_sign_in_at?: string | null;
  }> = [];
  const perPage = 1000;
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) break;
    const chunk = (data?.users ?? []) as Array<{
      id: string;
      created_at?: string | null;
      last_sign_in_at?: string | null;
    }>;
    all.push(...chunk);
    if (chunk.length < perPage) break;
  }
  return all;
}

/**
 * Paginates beyond PostgREST's default 1,000-row cap deterministically so counts
 * never randomly drop yesterday's pings or fluctuate across refreshes.
 */
async function fetchAllPaginatedRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
  maxPages = 40,
): Promise<T[]> {
  const pageSize = 1000;
  const all: T[] = [];
  for (let p = 0; p < maxPages; p += 1) {
    const from = p * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage(from, to);
    if (error || !Array.isArray(data) || data.length === 0) break;
    all.push(...(data as T[]));
    if (data.length < pageSize) break;
  }
  return all;
}

async function computeLiveStats(
  admin: SupabaseClient,
  ownerId: string,
): Promise<OwnerUsageStats> {
  const [authUsers, pingRows, sessRows, gradeRows, pushRows, setRows] = await Promise.all([
    listAllAuthUsers(admin),
    fetchAllPaginatedRows<{ summary: string; details: string | null }>((from, to) =>
      admin
        .from('sync_logs')
        .select('summary, details')
        .eq('user_id', ownerId)
        .eq('source', USAGE_PING_SOURCE)
        .order('id', { ascending: true })
        .range(from, to),
    ),
    fetchAllPaginatedRows<{ user_id: string }>((from, to) =>
      admin
        .from('class_sessions')
        .select('user_id')
        .is('deleted_at', null)
        .order('id', { ascending: true })
        .range(from, to),
    ),
    fetchAllPaginatedRows<{ user_id: string }>((from, to) =>
      admin
        .from('grade_records')
        .select('user_id')
        .is('deleted_at', null)
        .order('id', { ascending: true })
        .range(from, to),
    ),
    fetchAllPaginatedRows<{ user_id: string }>((from, to) =>
      admin
        .from('push_subscriptions')
        .select('user_id')
        .order('id', { ascending: true })
        .range(from, to),
    ),
    fetchAllPaginatedRows<{ user_id: string; lms_ics_url?: string | null }>((from, to) =>
      admin
        .from('user_settings')
        .select('user_id, lms_ics_url')
        .order('user_id', { ascending: true })
        .range(from, to),
    ),
  ]);

  const lmsUserIds = setRows
    .filter((r) => typeof r.lms_ics_url === 'string' && r.lms_ics_url.trim().length > 0)
    .map((r) => r.user_id);

  return aggregateOwnerUsageStats({
    authUsers,
    pingRows,
    scheduleUserIds: sessRows.map((r) => r.user_id),
    gradeUserIds: gradeRows.map((r) => r.user_id),
    pushUserIds: pushRows.map((r) => r.user_id),
    lmsUserIds,
  });
}

async function runWeeklyDigest(
  admin: SupabaseClient,
  ownerId: string,
  options: { force?: boolean } = {},
): Promise<{
  ok: boolean;
  sent: number;
  skipped?: boolean;
  message: string;
  weekKey: string;
}> {
  const weekKey = toVnIsoWeekKey();
  const markerSummary = `weekly|${weekKey}`;

  if (!options.force) {
    const { data: existing } = await admin
      .from('sync_logs')
      .select('id')
      .eq('user_id', ownerId)
      .eq('source', USAGE_WEEKLY_DIGEST_SOURCE)
      .eq('summary', markerSummary)
      .limit(1);
    if (existing && existing.length > 0) {
      return {
        ok: true,
        sent: 0,
        skipped: true,
        weekKey,
        message: `Đã gửi tổng kết tuần ${weekKey} trước đó.`,
      };
    }
  }

  const stats = await computeLiveStats(admin, ownerId);
  const digest = buildWeeklyDigestPush(stats);

  let sent = 0;
  try {
    const pushRes = await sendPushToUser(ownerId, {
      title: digest.title,
      body: digest.body,
      url: '/?tab=settings&section=stats',
      tag: options.force ? `oumate-weekly-test-${Date.now()}` : `oumate-weekly-${weekKey}`,
    });
    sent = pushRes.sent;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Không gửi được Push tổng kết tuần.';
    return { ok: false, sent: 0, weekKey, message: msg };
  }

  if (!options.force && sent > 0) {
    await admin.from('sync_logs').insert({
      user_id: ownerId,
      source: USAGE_WEEKLY_DIGEST_SOURCE,
      status: 'ok',
      summary: markerSummary,
      details: digest.body,
    });
  }

  return {
    ok: true,
    sent,
    weekKey,
    message:
      sent > 0
        ? `Đã gửi Push tổng kết tuần ${weekKey} tới ${sent} thiết bị của bạn!`
        : 'Chưa có thiết bị Push nào được bật cho tài khoản chủ dự án.',
  };
}

/**
 * Privacy-safe OUMate Usage Analytics & Owner Notification API (zero SQL migrations):
 * - POST { event: 'ping' }: Records 1 anonymous device heartbeat per VN day (counts Guest + Signed-in).
 * - POST { event: 'signup' }: Verifies genuine recent Supabase Auth signup & pushes instant alert to owner (deduplicated).
 * - GET (owner JWT): Returns aggregated owner-only usage dashboard stats.
 * - GET ?cron=weekly (Vercel Cron Sunday 20:00 VN) / POST { event: 'weekly_digest_test' } (owner JWT):
 *   Sends idempotent weekly summary Push to owner.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyApiCors(req, res)) return;

  try {
    const admin = getSupabaseAdmin();
    const ownerId = await resolveOwnerUserId(admin);
    if (!ownerId) {
      return res.status(503).json({
        ok: false,
        error: 'Chưa xác định được tài khoản quản trị dự án.',
      });
    }

    // 1. Scheduled Weekly Summary Cron (Vercel Cron every Sunday 13:00 UTC = 20:00 VN)
    if (req.method === 'GET' && String(req.query?.cron || '') === 'weekly') {
      const cronSecret = process.env.CRON_SECRET?.trim();
      const webhookSecret = process.env.PUSH_WEBHOOK_SECRET?.trim();
      const authHeader = String(req.headers.authorization || '');
      const ua = String(req.headers['user-agent'] || '').toLowerCase();

      const authorizedByCronSecret = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
      const authorizedByWebhookSecret = Boolean(
        webhookSecret && authHeader === `Bearer ${webhookSecret}`,
      );
      const isVercelCron = !cronSecret && ua.startsWith('vercel-cron/');

      if (!authorizedByCronSecret && !authorizedByWebhookSecret && !isVercelCron) {
        return res.status(401).json({ ok: false, error: 'Unauthorized cron request.' });
      }

      const result = await runWeeklyDigest(admin, ownerId, { force: false });
      return res.status(result.ok ? 200 : 500).json(result);
    }

    // 2. Owner-only Stats Dashboard read (never cache HTTP responses so counts never jump back to stale values!)
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      const authCheck = await verifyUserJwtDetailed(req);
      if (!authCheck.user) {
        return res.status(401).json({
          ok: false,
          isAdmin: false,
          error:
            authCheck.reason === 'missing_header'
              ? 'Chưa đăng nhập.'
              : 'Phiên đăng nhập đã hết hạn.',
        });
      }
      if (authCheck.user.id !== ownerId) {
        return res.status(200).json({ ok: true, isAdmin: false, stats: null });
      }

      // Also flush any due 10-minute batched signup push if pending
      await handleSignupBatchPush(admin, ownerId, { fromSignupEvent: false }).catch(() => {});

      const stats = await computeLiveStats(admin, ownerId);
      return res.status(200).json({ ok: true, isAdmin: true, stats });
    }

    // 3. POST actions: anonymous daily ping, verified new-signup Push, or owner manual weekly digest test
    if (req.method === 'POST') {
      const body = (req.body ?? {}) as {
        event?: string;
        deviceId?: string;
        deviceType?: string;
        os?: string;
        pwa?: boolean;
        signedIn?: boolean;
        secret?: string;
      };
      const event = String(body.event || 'ping').trim();

      // 3A. Owner-only manual "Gửi thử tổng kết tuần" button (or GAS webhook with PUSH_WEBHOOK_SECRET)
      if (event === 'weekly_digest_test' || event === 'weekly_digest') {
        const webhookSecret = process.env.PUSH_WEBHOOK_SECRET?.trim();
        const isWebhookAuthorized = Boolean(
          webhookSecret && typeof body.secret === 'string' && body.secret === webhookSecret,
        );
        if (!isWebhookAuthorized) {
          const authCheck = await verifyUserJwtDetailed(req);
          if (!authCheck.user || authCheck.user.id !== ownerId) {
            return res.status(403).json({
              ok: false,
              error: 'Chỉ tài khoản quản trị mới có quyền gửi báo cáo tổng kết.',
            });
          }
        }
        const result = await runWeeklyDigest(admin, ownerId, {
          force: event === 'weekly_digest_test',
        });
        return res.status(result.ok ? 200 : 500).json(result);
      }

      // 3B. Anonymous daily device ping (deduplicated per deviceHash + VN date)
      if (event === 'ping') {
        const rawDeviceId = String(body.deviceId || '').trim();
        if (rawDeviceId.length < 8 || rawDeviceId.length > 120) {
          return res.status(400).json({ ok: false, error: 'Invalid anonymous deviceId.' });
        }

        const deviceHash = hashAnonId(rawDeviceId);
        const dayKey = toVnDateKey();
        const summaryKey = `${dayKey}|${deviceHash}`;

        const detailsObj: StoredPingDetails = {
          deviceHash,
          dayKey,
          deviceType: sanitizeDeviceType(body.deviceType),
          os: sanitizeDeviceOs(body.os),
          pwa: Boolean(body.pwa),
          signedIn: Boolean(body.signedIn),
        };

        const { data: existingRows } = await admin
          .from('sync_logs')
          .select('id, details')
          .eq('user_id', ownerId)
          .eq('source', USAGE_PING_SOURCE)
          .eq('summary', summaryKey)
          .limit(1);

        if (existingRows && existingRows.length > 0) {
          const prev = parsePingDetails(existingRows[0].details, summaryKey);
          const upgraded =
            prev &&
            ((!prev.signedIn && detailsObj.signedIn) || (!prev.pwa && detailsObj.pwa));
          if (upgraded) {
            await admin
              .from('sync_logs')
              .update({
                details: JSON.stringify({
                  ...prev,
                  signedIn: prev.signedIn || detailsObj.signedIn,
                  pwa: prev.pwa || detailsObj.pwa,
                }),
              })
              .eq('id', existingRows[0].id);
          }
          // Trailing-edge flush: if >= 10 min passed since last batched signup push, flush accumulated signups now
          await handleSignupBatchPush(admin, ownerId, { fromSignupEvent: false }).catch(() => {});
          return res.status(200).json({ ok: true, recorded: false, dayKey });
        }

        const { error: insErr } = await admin.from('sync_logs').insert({
          user_id: ownerId,
          source: USAGE_PING_SOURCE,
          status: 'ok',
          summary: summaryKey,
          details: JSON.stringify(detailsObj),
        });
        if (insErr) throw insErr;

        // Trailing-edge flush for any pending batched signups whose 10-minute window has matured
        await handleSignupBatchPush(admin, ownerId, { fromSignupEvent: false }).catch(() => {});

        return res.status(200).json({ ok: true, recorded: true, dayKey });
      }

      // 3C. 10-minute batched Push notification to owner for new account signups (anti-spam!)
      if (event === 'signup') {
        await handleSignupBatchPush(admin, ownerId, { fromSignupEvent: true });
        return res.status(200).json({ ok: true });
      }

      // 3D. Scheduled flush of pending 10-minute / overnight batched signups (called by 5-min GAS trigger)
      if (event === 'flush_signups') {
        const webhookSecret = process.env.PUSH_WEBHOOK_SECRET?.trim();
        const isWebhookAuthorized = Boolean(
          webhookSecret && typeof body.secret === 'string' && body.secret === webhookSecret,
        );
        if (!isWebhookAuthorized) {
          const authCheck = await verifyUserJwtDetailed(req);
          if (!authCheck.user || authCheck.user.id !== ownerId) {
            return res.status(403).json({ ok: false, error: 'Unauthorized flush request.' });
          }
        }
        const flushRes = await handleSignupBatchPush(admin, ownerId, { fromSignupEvent: false });
        return res.status(200).json({ ok: true, ...flushRes });
      }

      return res.status(400).json({ ok: false, error: 'Unsupported event type.' });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Usage stats API error';
    return res.status(500).json({ ok: false, error: message });
  }
}
