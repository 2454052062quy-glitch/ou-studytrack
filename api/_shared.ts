import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const ALLOWED_ORIGINS = new Set(['https://oumate.vercel.app']);

/**
 * Applies safe CORS headers for OUMate origins and responds to OPTIONS preflight requests with 204.
 */
export function applyApiCors(req: VercelRequest, res: VercelResponse): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  if (origin && (ALLOWED_ORIGINS.has(origin) || isLocalOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function getSupabaseAdmin(): SupabaseClient {
  const rawUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const url = rawUrl
    ?.trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars.');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function verifyUserJwtDetailed(
  req: VercelRequest,
): Promise<{
  user: User | null;
  reason: 'ok' | 'missing_header' | 'invalid_token';
  detail?: string;
}> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return { user: null, reason: 'missing_header' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return { user: null, reason: 'missing_header' };
  }

  const admin = getSupabaseAdmin();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) {
    return {
      user: null,
      reason: 'invalid_token',
      detail: error?.message || 'Token rejected by Supabase Auth',
    };
  }
  return { user: data.user, reason: 'ok' };
}

export async function verifyUserJwt(req: VercelRequest): Promise<User | null> {
  const res = await verifyUserJwtDetailed(req);
  return res.user;
}

/**
 * Resolves the single app-owner admin user_id without requiring extra SQL tables or mandatory env vars:
 * 1. Explicit FEEDBACK_ADMIN_USER_ID / SUPABASE_OWNER_USER_ID / SUPABASE_USER_ID if configured on Vercel
 * 2. Matching FEEDBACK_ADMIN_EMAIL / OWNER_EMAIL in Supabase Auth
 * 3. Fallback: earliest registered user account in Supabase Auth (the project creator)
 */
export async function resolveOwnerUserId(admin: SupabaseClient): Promise<string | null> {
  const explicitId = (
    process.env.FEEDBACK_ADMIN_USER_ID ||
    process.env.SUPABASE_OWNER_USER_ID ||
    process.env.SUPABASE_USER_ID ||
    ''
  ).trim();
  if (explicitId) return explicitId;

  const explicitEmail = (
    process.env.FEEDBACK_ADMIN_EMAIL ||
    process.env.OWNER_EMAIL ||
    ''
  )
    .trim()
    .toLowerCase();

  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const users = (data?.users ?? []) as Array<{
    id: string;
    email?: string | null;
    created_at?: string | null;
  }>;
  if (error || users.length === 0) return null;

  if (explicitEmail) {
    const matched = users.find(
      (u) => (u.email || '').trim().toLowerCase() === explicitEmail,
    );
    if (matched) return matched.id;
  }

  const sorted = [...users].sort((a, b) =>
    String(a.created_at || '').localeCompare(String(b.created_at || '')),
  );
  return sorted[0]?.id ?? null;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  /** RFC 8030 Web Push Topic (<= 32 URL-safe chars) so APNs/FCM collapses queued offline notifications into 1 latest banner */
  topic?: string;
  icon?: string;
  image?: string;
  requireInteraction?: boolean;
}

export async function sendPushToUser(
  userId: string,
  payload: WebPushPayload,
): Promise<{
  total: number;
  sent: number;
  failed: number;
  removed: number;
  lastError?: string;
  lastStatusCode?: number;
}> {
  const vapidPublic = process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:alerts@oumate.local';

  if (!vapidPublic || !vapidPrivate) {
    throw new Error('Missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY env vars.');
  }

  // web-push v4 is pure ESM with named exports only (no default export)
  const { setVapidDetails, sendNotification } = await import('web-push');
  setVapidDetails(vapidSubject, vapidPublic.trim(), vapidPrivate.trim());

  const admin = getSupabaseAdmin();
  const { data: subs, error } = await admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', userId);

  if (error) throw error;
  if (!subs || subs.length === 0) {
    return { total: 0, sent: 0, failed: 0, removed: 0 };
  }

  let sent = 0;
  let failed = 0;
  let removed = 0;
  let lastError: string | undefined;
  let lastStatusCode: number | undefined;
  const payloadStr = JSON.stringify(payload);

  const pushOptions =
    payload.topic && /^[A-Za-z0-9_-]{1,32}$/.test(payload.topic)
      ? { topic: payload.topic }
      : undefined;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint as string,
            keys: {
              p256dh: sub.p256dh as string,
              auth: sub.auth as string,
            },
          },
          payloadStr,
          pushOptions,
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        const errBody =
          typeof err === 'object' && err !== null && 'body' in err && typeof (err as { body?: unknown }).body === 'string'
            ? (err as { body: string }).body.trim()
            : '';
        const errMsg = err instanceof Error ? err.message : String(err);
        if (statusCode) lastStatusCode = statusCode;
        lastError = errBody ? `${errMsg} (${errBody.slice(0, 120)})` : errMsg;

        // Auto-clean expired/uninstalled/wrong-VAPID device subscriptions
        if (statusCode === 404 || statusCode === 410) {
          await admin.from('push_subscriptions').delete().eq('id', sub.id);
          removed += 1;
        }
      }
    }),
  );

  return { total: subs.length, sent, failed, removed, lastError, lastStatusCode };
}
