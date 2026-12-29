import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  applyApiCors,
  getSupabaseAdmin,
  resolveOwnerUserId,
  sendPushToUser,
  verifyUserJwt,
  verifyUserJwtDetailed,
} from './_shared.js';

type FeedbackCategory = 'bug' | 'feature' | 'ui' | 'other';

const VALID_CATEGORIES = new Set<FeedbackCategory>(['bug', 'feature', 'ui', 'other']);
const CATEGORY_LABEL: Record<FeedbackCategory, string> = {
  bug: 'Báo lỗi',
  feature: 'Đề xuất',
  ui: 'Giao diện',
  other: 'Góp ý',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface StoredFeedbackDetails {
  category: FeedbackCategory;
  message: string;
  senderName: string;
  senderEmail: string;
  senderUserId?: string;
  device: string;
  appPath: string;
  resolved: boolean;
  resolvedAt?: string | null;
  notifiedAt?: string | null;
}

function parseDetails(raw: unknown, fallbackSummary: string): StoredFeedbackDetails {
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const p = JSON.parse(raw) as Partial<StoredFeedbackDetails>;
      const cat = VALID_CATEGORIES.has(p.category as FeedbackCategory)
        ? (p.category as FeedbackCategory)
        : 'other';
      return {
        category: cat,
        message: typeof p.message === 'string' && p.message.trim() ? p.message.trim() : fallbackSummary,
        senderName: typeof p.senderName === 'string' ? p.senderName.trim() : '',
        senderEmail: typeof p.senderEmail === 'string' ? p.senderEmail.trim() : '',
        senderUserId: typeof p.senderUserId === 'string' ? p.senderUserId.trim() : '',
        device: typeof p.device === 'string' ? p.device.trim() : '',
        appPath: typeof p.appPath === 'string' ? p.appPath.trim() : '',
        resolved: Boolean(p.resolved),
        resolvedAt: typeof p.resolvedAt === 'string' ? p.resolvedAt : null,
        notifiedAt: typeof p.notifiedAt === 'string' ? p.notifiedAt : null,
      };
    } catch {
      // Fall through to plain fallback
    }
  }
  return {
    category: 'other',
    message: typeof raw === 'string' && raw.trim() ? raw.trim() : fallbackSummary,
    senderName: '',
    senderEmail: '',
    senderUserId: '',
    device: '',
    appPath: '',
    resolved: false,
    resolvedAt: null,
    notifiedAt: null,
  };
}

async function resolveUserIdByEmail(
  admin: ReturnType<typeof getSupabaseAdmin>,
  email: string,
): Promise<string | null> {
  const target = email.trim().toLowerCase();
  if (!target) return null;
  try {
    for (let page = 1; page <= 5; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error || !data?.users?.length) break;
      const found = data.users.find((u) => (u.email || '').trim().toLowerCase() === target);
      if (found?.id) return found.id;
      if (data.users.length < 200) break;
    }
  } catch {
    // Best-effort lookup
  }
  return null;
}

function buildResolvedFeedbackPushPayload(
  category: FeedbackCategory,
  feedbackId: string,
): { title: string; body: string; url: string; tag: string } {
  if (category === 'bug') {
    return {
      title: '🎉 Admin đã sửa lỗi bạn báo!',
      body: 'Cảm ơn bạn, admin đã sửa xong lỗi của bạn rồi nhé! Cảm ơn bạn đã đóng góp cho OUMate, chúc bạn học thật tốt 💙',
      url: '/?tab=dashboard',
      tag: `ou-feedback-resolved-${feedbackId}`,
    };
  }
  return {
    title: '🎉 Góp ý của bạn đã được cập nhật!',
    body: 'Cảm ơn bạn, admin đã xử lý góp ý của bạn rồi nhé! Cảm ơn bạn đã đóng góp cho OUMate, chúc bạn học thật tốt 💙',
    url: '/?tab=dashboard',
    tag: `ou-feedback-resolved-${feedbackId}`,
  };
}

/**
 * Zero-migration User Feedback endpoint backed by `public.sync_logs` (`source = 'feedback'`):
 * - POST: Any user (guest or signed-in) submits feedback + triggers instant Web Push to the owner.
 * - GET ?mine=1: Returns strictly the caller's own resolved feedback thank-you notices (zero PII).
 * - GET / PATCH / DELETE: Strictly owner-only admin inbox management (+ thanks notification on resolve).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyApiCors(req, res)) return;
  try {
    const admin = getSupabaseAdmin();
    const ownerId = await resolveOwnerUserId(admin);
    if (!ownerId) {
      return res.status(503).json({
        ok: false,
        error: 'Chưa xác định được tài khoản quản trị để lưu góp ý.',
      });
    }

    // ------------------------------------------------------------------------
    // POST /api/feedback — Public submission (guest or authenticated user)
    // ------------------------------------------------------------------------
    if (req.method === 'POST') {
      const body =
        req.body && typeof req.body === 'object'
          ? (req.body as {
              category?: string;
              message?: string;
              senderName?: string;
              device?: string;
              appPath?: string;
            })
          : {};

      const category: FeedbackCategory = VALID_CATEGORIES.has(body.category as FeedbackCategory)
        ? (body.category as FeedbackCategory)
        : 'other';
      const message = String(body.message ?? '').trim().slice(0, 1500);
      const senderName = String(body.senderName ?? '').trim().slice(0, 80);
      const device = String(body.device ?? '').trim().slice(0, 60);
      const appPath = String(body.appPath ?? '').trim().slice(0, 120);

      if (message.length < 3) {
        return res.status(400).json({
          ok: false,
          error: 'Vui lòng nhập nội dung góp ý từ 3 ký tự trở lên.',
        });
      }

      // Light anti-spam: reject > 10 submissions in the last 10 minutes
      const tenMinsAgo = new Date(Date.now() - 10 * 60_000).toISOString();
      const { data: recentRows } = await admin
        .from('sync_logs')
        .select('id, summary, created_at')
        .eq('user_id', ownerId)
        .eq('source', 'feedback')
        .gte('created_at', tenMinsAgo)
        .limit(12);

      if (recentRows && recentRows.length >= 10) {
        return res.status(429).json({
          ok: false,
          error: 'Hệ thống đang nhận nhiều góp ý liên tiếp. Vui lòng thử lại sau ít phút nhé!',
        });
      }

      // Optionally attach verified email & userId if caller is signed in
      const caller = await verifyUserJwt(req).catch(() => null);
      const senderEmail = caller?.email ? caller.email.trim() : '';
      const senderUserId = caller?.id ? caller.id.trim() : '';

      const detailsObj: StoredFeedbackDetails = {
        category,
        message,
        senderName,
        senderEmail,
        senderUserId,
        device,
        appPath,
        resolved: false,
        resolvedAt: null,
        notifiedAt: null,
      };

      const preview = message.replace(/\s+/g, ' ').slice(0, 90);
      const summary = `[${CATEGORY_LABEL[category]}] ${preview}${message.length > 90 ? '…' : ''}`;

      const { data: inserted, error: insertErr } = await admin
        .from('sync_logs')
        .insert({
          user_id: ownerId,
          source: 'feedback',
          status: 'ok',
          summary,
          details: JSON.stringify(detailsObj),
        })
        .select('id, created_at')
        .single();

      if (insertErr) throw insertErr;

      // Best-effort instant Web Push alert to the developer's devices
      try {
        const who = senderName || senderEmail || 'Người dùng OUMate';
        const shortSnippet = message.replace(/\s+/g, ' ').slice(0, 110);
        await sendPushToUser(ownerId, {
          title: `💬 Góp ý • ${CATEGORY_LABEL[category]}`,
          body: `${who}: ${shortSnippet}${message.length > 110 ? '…' : ''}`,
          url: '/?tab=settings&section=feedback',
          tag: `ou-feedback-${inserted?.id || Date.now()}`,
        });
      } catch {
        // Non-blocking: feedback is already persisted safely
      }

      return res.status(200).json({
        ok: true,
        id: inserted?.id ?? null,
        message: 'Cảm ơn bạn! Góp ý đã được gửi tới Nhan Pham.',
      });
    }

    // ------------------------------------------------------------------------
    // GET /api/feedback?mine=1 — Sender's own resolved feedback thank-you notices
    // Strictly scoped to caller's own account OR caller's own unguessable local UUIDs.
    // Returns ZERO PII (no emails, no names, no other users' feedback).
    // ------------------------------------------------------------------------
    if (req.method === 'GET' && String(req.query?.mine ?? '') === '1') {
      const caller = await verifyUserJwt(req).catch(() => null);
      const rawIds = typeof req.query?.ids === 'string' ? req.query.ids : '';
      const validIds = Array.from(
        new Set(
          rawIds
            .split(',')
            .map((s) => s.trim())
            .filter((s) => UUID_RE.test(s)),
        ),
      ).slice(0, 25);

      if (!caller && validIds.length === 0) {
        return res.status(200).json({ ok: true, resolvedFeedbacks: [] });
      }

      const { data: rows, error: listErr } = await admin
        .from('sync_logs')
        .select('id, summary, details, created_at')
        .eq('user_id', ownerId)
        .eq('source', 'feedback')
        .order('created_at', { ascending: false })
        .limit(120);

      if (listErr) throw listErr;

      const callerEmailLower = (caller?.email ?? '').trim().toLowerCase();
      const idSet = new Set(validIds);
      const resolvedFeedbacks: {
        id: string;
        category: FeedbackCategory;
        resolvedAt: string;
        snippet: string;
      }[] = [];

      for (const row of rows ?? []) {
        const rowId = String(row.id);
        const d = parseDetails(row.details, String(row.summary ?? ''));
        if (!d.resolved) continue;

        const matchesUser =
          Boolean(caller?.id && d.senderUserId && d.senderUserId === caller.id) ||
          Boolean(
            callerEmailLower &&
              d.senderEmail &&
              d.senderEmail.trim().toLowerCase() === callerEmailLower,
          );
        const matchesLocalId = idSet.has(rowId);

        if (!matchesUser && !matchesLocalId) continue;

        const cleanMsg = d.message.replace(/\s+/g, ' ').trim();
        resolvedFeedbacks.push({
          id: rowId,
          category: d.category,
          resolvedAt: d.resolvedAt || String(row.created_at),
          snippet: cleanMsg.slice(0, 75) + (cleanMsg.length > 75 ? '…' : ''),
        });
      }

      return res.status(200).json({ ok: true, resolvedFeedbacks });
    }

    // ------------------------------------------------------------------------
    // Owner-only Admin Inbox endpoints (GET / PATCH / DELETE)
    // ------------------------------------------------------------------------
    const auth = await verifyUserJwtDetailed(req);
    const caller = auth.user;
    if (!caller) {
      if (req.method === 'GET' && auth.reason === 'missing_header') {
        return res.status(200).json({ ok: true, isAdmin: false, items: [] });
      }
      return res.status(401).json({
        ok: false,
        authExpired: auth.reason === 'invalid_token',
        isAdmin: false,
        items: [],
        error: `Phiên đăng nhập đã hết hạn${auth.detail ? ` (${auth.detail})` : ''} — đang tự làm mới.`,
      });
    }

    const isAdmin = caller.id === ownerId;
    if (!isAdmin) {
      if (req.method === 'GET') {
        return res.status(200).json({ ok: true, isAdmin: false, items: [] });
      }
      return res.status(403).json({ ok: false, error: 'Chỉ quản trị viên mới có quyền thao tác mục này.' });
    }

    if (req.method === 'GET') {
      const { data: rows, error: listErr } = await admin
        .from('sync_logs')
        .select('id, summary, details, created_at')
        .eq('user_id', ownerId)
        .eq('source', 'feedback')
        .order('created_at', { ascending: false })
        .limit(100);

      if (listErr) throw listErr;

      const items = (rows ?? []).map((row) => {
        const d = parseDetails(row.details, String(row.summary ?? ''));
        return {
          id: String(row.id),
          createdAt: String(row.created_at),
          ...d,
        };
      });

      return res.status(200).json({ ok: true, isAdmin: true, items });
    }

    if (req.method === 'PATCH') {
      const body =
        req.body && typeof req.body === 'object'
          ? (req.body as { id?: string; resolved?: boolean })
          : {};
      const id = String(body.id ?? '').trim();
      if (!id) {
        return res.status(400).json({ ok: false, error: 'Thiếu mã góp ý.' });
      }

      const { data: existing, error: getErr } = await admin
        .from('sync_logs')
        .select('id, summary, details')
        .eq('id', id)
        .eq('user_id', ownerId)
        .eq('source', 'feedback')
        .maybeSingle();

      if (getErr) throw getErr;
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Không tìm thấy góp ý này.' });
      }

      const current = parseDetails(existing.details, String(existing.summary ?? ''));
      const nextResolved = Boolean(body.resolved);
      const nowIso = new Date().toISOString();

      let targetUserId = current.senderUserId || '';
      if (nextResolved && !targetUserId && current.senderEmail) {
        targetUserId = (await resolveUserIdByEmail(admin, current.senderEmail)) || '';
      }

      const shouldSendPush = nextResolved && !current.notifiedAt && Boolean(targetUserId);
      let notifiedPush = 0;

      if (shouldSendPush) {
        try {
          const pushRes = await sendPushToUser(
            targetUserId,
            buildResolvedFeedbackPushPayload(current.category, id),
          );
          notifiedPush = pushRes.sent;
        } catch {
          // Non-blocking: user will still see the in-app thank-you notification!
        }
      }

      const updatedDetails: StoredFeedbackDetails = {
        ...current,
        senderUserId: targetUserId || current.senderUserId || '',
        resolved: nextResolved,
        resolvedAt: nextResolved ? nowIso : null,
        notifiedAt: nextResolved ? (current.notifiedAt || nowIso) : current.notifiedAt,
      };

      const { error: updErr } = await admin
        .from('sync_logs')
        .update({ details: JSON.stringify(updatedDetails) })
        .eq('id', id)
        .eq('user_id', ownerId)
        .eq('source', 'feedback');

      if (updErr) throw updErr;

      return res.status(200).json({
        ok: true,
        id,
        resolved: nextResolved,
        notifiedPush,
        hasUserTarget: Boolean(targetUserId),
      });
    }

    if (req.method === 'DELETE') {
      const body =
        req.body && typeof req.body === 'object' ? (req.body as { id?: string }) : {};
      const id = String(body.id ?? req.query?.id ?? '').trim();
      if (!id) {
        return res.status(400).json({ ok: false, error: 'Thiếu mã góp ý.' });
      }

      const { error: delErr } = await admin
        .from('sync_logs')
        .delete()
        .eq('id', id)
        .eq('user_id', ownerId)
        .eq('source', 'feedback');

      if (delErr) throw delErr;
      return res.status(200).json({ ok: true, id });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lỗi xử lý góp ý.';
    return res.status(500).json({ ok: false, error: message });
  }
}
