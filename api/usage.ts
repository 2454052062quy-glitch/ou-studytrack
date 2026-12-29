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
const USAGE_WEEKLY_DIGEST_SOURCE = 'usage_weekly_digest';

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
  devices: number;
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
    todayGuests: number;
    todaySignedIn: number;
    last7DaysUnique: number;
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
  const last7Keys = Array.from({ length: 7 }, (_, i) => shiftDateKey(todayKey, i - 6));
  const last7Set = new Set(last7Keys);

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

  // Deduplicate pings per (dayKey, deviceHash), upgrading signedIn/pwa if any ping that day had true
  const allDevices = new Map<string, { deviceType: DeviceType; pwa: boolean }>();
  const byDay = new Map<string, Map<string, { signedIn: boolean }>>();
  const last7Devices = new Map<string, { signedIn: boolean }>();

  for (const row of params.pingRows) {
    const p = parsePingDetails(row.details, row.summary);
    if (!p) continue;

    const prevDev = allDevices.get(p.deviceHash);
    allDevices.set(p.deviceHash, {
      deviceType: p.deviceType === 'mobile' || prevDev?.deviceType === 'mobile' ? 'mobile' : 'desktop',
      pwa: Boolean(p.pwa || prevDev?.pwa),
    });

    if (last7Set.has(p.dayKey)) {
      let dayMap = byDay.get(p.dayKey);
      if (!dayMap) {
        dayMap = new Map();
        byDay.set(p.dayKey, dayMap);
      }
      const prevDayEntry = dayMap.get(p.deviceHash);
      dayMap.set(p.deviceHash, {
        signedIn: Boolean(p.signedIn || prevDayEntry?.signedIn),
      });

      const prev7 = last7Devices.get(p.deviceHash);
      last7Devices.set(p.deviceHash, {
        signedIn: Boolean(p.signedIn || prev7?.signedIn),
      });
    }
  }

  const todayMap = byDay.get(todayKey) ?? new Map<string, { signedIn: boolean }>();
  let todaySignedIn = 0;
  let todayGuests = 0;
  for (const entry of todayMap.values()) {
    if (entry.signedIn) todaySignedIn += 1;
    else todayGuests += 1;
  }

  let last7SignedIn = 0;
  let last7Guests = 0;
  for (const entry of last7Devices.values()) {
    if (entry.signedIn) last7SignedIn += 1;
    else last7Guests += 1;
  }

  let mobileCount = 0;
  let pwaCount = 0;
  for (const dev of allDevices.values()) {
    if (dev.deviceType === 'mobile') mobileCount += 1;
    if (dev.pwa) pwaCount += 1;
  }

  const dailyTrend: DailyActivityBucket[] = last7Keys.map((dk) => {
    const m = byDay.get(dk);
    let guests = 0;
    let signedIn = 0;
    if (m) {
      for (const e of m.values()) {
        if (e.signedIn) signedIn += 1;
        else guests += 1;
      }
    }
    const [, mm, dd] = dk.split('-');
    return {
      dayKey: dk,
      label: `${dd}/${mm}`,
      devices: guests + signedIn,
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
      todayGuests,
      todaySignedIn,
      last7DaysUnique: last7Devices.size,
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

async function computeLiveStats(
  admin: SupabaseClient,
  ownerId: string,
): Promise<OwnerUsageStats> {
  const [usersRes, pingsRes, sessRes, gradeRes, pushRes, setRes] = await Promise.all([
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    admin
      .from('sync_logs')
      .select('summary, details')
      .eq('user_id', ownerId)
      .eq('source', USAGE_PING_SOURCE)
      .order('created_at', { ascending: false })
      .limit(2000),
    admin.from('class_sessions').select('user_id').is('deleted_at', null),
    admin.from('grade_records').select('user_id').is('deleted_at', null),
    admin.from('push_subscriptions').select('user_id'),
    admin.from('user_settings').select('user_id, lms_ics_url'),
  ]);

  const authUsers = ((usersRes.data?.users ?? []) as Array<{
    id: string;
    created_at?: string | null;
    last_sign_in_at?: string | null;
  }>);

  const lmsUserIds = ((setRes.data ?? []) as Array<{ user_id: string; lms_ics_url?: string | null }>)
    .filter((r) => typeof r.lms_ics_url === 'string' && r.lms_ics_url.trim().length > 0)
    .map((r) => r.user_id);

  return aggregateOwnerUsageStats({
    authUsers,
    pingRows: (pingsRes.data ?? []) as Array<{ summary: string; details: string | null }>,
    scheduleUserIds: ((sessRes.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id),
    gradeUserIds: ((gradeRes.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id),
    pushUserIds: ((pushRes.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id),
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

    // 2. Owner-only Stats Dashboard read
    if (req.method === 'GET') {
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

        return res.status(200).json({ ok: true, recorded: true, dayKey });
      }

      // 3C. Verified instant Push notification to owner when a genuinely new account signs up!
      if (event === 'signup') {
        const { data: usersData, error: listErr } = await admin.auth.admin.listUsers({
          page: 1,
          perPage: 1000,
        });
        if (listErr) throw listErr;
        const allUsers = (usersData?.users ?? []) as Array<{
          id: string;
          created_at?: string | null;
        }>;

        const nowMs = Date.now();
        const TEN_MINUTES_MS = 10 * 60_000;
        const recentUsers = allUsers.filter((u) => {
          if (u.id === ownerId || !u.created_at) return false;
          const createdMs = Date.parse(u.created_at);
          return Number.isFinite(createdMs) && nowMs - createdMs >= 0 && nowMs - createdMs <= TEN_MINUTES_MS;
        });

        if (recentUsers.length === 0) {
          return res.status(200).json({ ok: true, notified: 0 });
        }

        const { data: alreadyRows } = await admin
          .from('sync_logs')
          .select('summary')
          .eq('user_id', ownerId)
          .eq('source', USAGE_SIGNUP_NOTIFIED_SOURCE)
          .order('created_at', { ascending: false })
          .limit(200);
        const alreadySet = new Set(
          ((alreadyRows ?? []) as Array<{ summary: string }>).map((r) => r.summary),
        );

        const unnotified = recentUsers.filter((u) => !alreadySet.has(hashAnonId(u.id)));
        if (unnotified.length === 0) {
          return res.status(200).json({ ok: true, notified: 0 });
        }

        // Insert idempotency markers BEFORE sending Push so concurrent calls never duplicate
        await admin.from('sync_logs').insert(
          unnotified.map((u) => ({
            user_id: ownerId,
            source: USAGE_SIGNUP_NOTIFIED_SOURCE,
            status: 'ok',
            summary: hashAnonId(u.id),
            details: `signup|${toVnDateKey()}`,
          })),
        );

        const totalAccounts = allUsers.length;
        const countNew = unnotified.length;
        try {
          await sendPushToUser(ownerId, {
            title:
              countNew > 1
                ? `🎉 OUMate có ${countNew} thành viên mới đăng ký!`
                : '🎉 OUMate có thành viên mới đăng ký!',
            body: `Tổng cộng hiện có ${totalAccounts} tài khoản trên OUMate. Chạm để xem thống kê người dùng trong Cài đặt.`,
            url: '/?tab=settings&section=stats',
            tag: `oumate-new-signup-${hashAnonId(unnotified[0].id)}`,
          });
        } catch {
          // Never break user signup flow if Push delivery fails
        }

        return res.status(200).json({ ok: true, notified: countNew, totalAccounts });
      }

      return res.status(400).json({ ok: false, error: 'Unsupported event type.' });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Usage stats API error';
    return res.status(500).json({ ok: false, error: message });
  }
}
