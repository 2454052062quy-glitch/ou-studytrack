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
type FeedbackStatus = 'open' | 'resolved' | 'acknowledged' | 'has_feature' | 'declined';
type FeedbackUserConfirm = 'confirmed' | 'reopened';

const VALID_CATEGORIES = new Set<FeedbackCategory>(['bug', 'feature', 'ui', 'other']);
const VALID_STATUSES = new Set<FeedbackStatus>([
  'open',
  'resolved',
  'acknowledged',
  'has_feature',
  'declined',
]);
const CATEGORY_LABEL: Record<FeedbackCategory, string> = {
  bug: 'Báo lỗi',
  feature: 'Đề xuất',
  ui: 'Giao diện',
  other: 'Góp ý',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface StoredFeedbackDetails {
  category: FeedbackCategory;
  status: FeedbackStatus;
  message: string;
  senderName: string;
  senderEmail: string;
  senderUserId?: string;
  device: string;
  appPath: string;
  resolved: boolean;
  resolvedAt?: string | null;
  adminReply?: string;
  repliedAt?: string | null;
  notifiedAt?: string | null;
  userConfirm?: FeedbackUserConfirm | null;
  userFollowUp?: string;
  userConfirmedAt?: string | null;
}

function normalizeUserConfirm(raw: unknown): FeedbackUserConfirm | null {
  if (raw === 'confirmed' || raw === 'reopened') return raw;
  return null;
}

function normalizeStatus(raw: unknown, fallbackResolved: boolean): FeedbackStatus {
  if (typeof raw === 'string' && VALID_STATUSES.has(raw as FeedbackStatus)) {
    return raw as FeedbackStatus;
  }
  return fallbackResolved ? 'resolved' : 'open';
}

function parseDetails(raw: unknown, fallbackSummary: string): StoredFeedbackDetails {
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const p = JSON.parse(raw) as Partial<StoredFeedbackDetails>;
      const cat = VALID_CATEGORIES.has(p.category as FeedbackCategory)
        ? (p.category as FeedbackCategory)
        : 'other';
      const status = normalizeStatus(p.status, Boolean(p.resolved));
      const resolved = status !== 'open';
      return {
        category: cat,
        status,
        message: typeof p.message === 'string' && p.message.trim() ? p.message.trim() : fallbackSummary,
        senderName: typeof p.senderName === 'string' ? p.senderName.trim() : '',
        senderEmail: typeof p.senderEmail === 'string' ? p.senderEmail.trim() : '',
        senderUserId: typeof p.senderUserId === 'string' ? p.senderUserId.trim() : '',
        device: typeof p.device === 'string' ? p.device.trim() : '',
        appPath: typeof p.appPath === 'string' ? p.appPath.trim() : '',
        resolved,
        resolvedAt: typeof p.resolvedAt === 'string' ? p.resolvedAt : null,
        adminReply: typeof p.adminReply === 'string' ? p.adminReply.trim() : '',
        repliedAt: typeof p.repliedAt === 'string' ? p.repliedAt : null,
        notifiedAt: typeof p.notifiedAt === 'string' ? p.notifiedAt : null,
        userConfirm: normalizeUserConfirm(p.userConfirm),
        userFollowUp: typeof p.userFollowUp === 'string' ? p.userFollowUp.trim() : '',
        userConfirmedAt: typeof p.userConfirmedAt === 'string' ? p.userConfirmedAt : null,
      };
    } catch {
      // Fall through to plain fallback
    }
  }
  return {
    category: 'other',
    status: 'open',
    message: typeof raw === 'string' && raw.trim() ? raw.trim() : fallbackSummary,
    senderName: '',
    senderEmail: '',
    senderUserId: '',
    device: '',
    appPath: '',
    resolved: false,
    resolvedAt: null,
    adminReply: '',
    repliedAt: null,
    notifiedAt: null,
    userConfirm: null,
    userFollowUp: '',
    userConfirmedAt: null,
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

function buildFeedbackReplyPushPayload(
  category: FeedbackCategory,
  status: FeedbackStatus,
  adminReply: string,
  feedbackId: string,
): { title: string; body: string; url: string; tag: string } {
  const cleanReply = adminReply.trim().slice(0, 220);
  const replySuffix = cleanReply ? ` Phản hồi: ${cleanReply}` : '';
  const tag = `ou-feedback-${status}-${feedbackId}`;

  if (status === 'acknowledged') {
    return {
      title: '💙 Admin đã ghi nhận góp ý của bạn!',
      body: cleanReply
        ? `Admin đã ghi nhận góp ý của bạn: ${cleanReply}`
        : 'Cảm ơn bạn đã góp ý cho OUMate! Admin đã ghi nhận và sẽ xem xét bổ sung trong bản cập nhật tới nhé.',
      url: '/?tab=dashboard',
      tag,
    };
  }
  if (status === 'has_feature') {
    return {
      title: '✨ Tính năng bạn hỏi đã có sẵn trên OUMate!',
      body: cleanReply
        ? `Tính năng này đã có sẵn trên OUMate: ${cleanReply}`
        : 'Tính năng bạn đề xuất hiện đã có sẵn trên OUMate rồi nhé! Bạn mở mục Hướng dẫn trong app để xem cách dùng ngay.',
      url: '/?tab=dashboard',
      tag,
    };
  }
  if (status === 'declined') {
    return {
      title: '💬 Phản hồi từ Admin OUMate',
      body: cleanReply
        ? `Cảm ơn bạn đã góp ý: ${cleanReply}`
        : 'Cảm ơn bạn đã đóng góp ý kiến cho OUMate! Hiện tại đề xuất này chưa phù hợp để triển khai, mong bạn thông cảm và tiếp tục đồng hành nhé.',
      url: '/?tab=dashboard',
      tag,
    };
  }
  if (category === 'bug') {
    return {
      title: '🎉 Admin đã sửa lỗi bạn báo!',
      body: `Cảm ơn bạn, admin đã sửa xong lỗi của bạn rồi nhé!${replySuffix || ' Cảm ơn bạn đã đóng góp cho OUMate, chúc bạn học thật tốt 💙'}`,
      url: '/?tab=dashboard',
      tag,
    };
  }
  return {
    title: '🎉 Góp ý của bạn đã được cập nhật!',
    body: `Cảm ơn bạn, admin đã xử lý góp ý của bạn rồi nhé!${replySuffix || ' Cảm ơn bạn đã đóng góp cho OUMate, chúc bạn học thật tốt 💙'}`,
    url: '/?tab=dashboard',
    tag,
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
    // POST /api/feedback — Public submission OR sender verification (action: 'confirm')
    // ------------------------------------------------------------------------
    if (req.method === 'POST') {
      const body =
        req.body && typeof req.body === 'object'
          ? (req.body as {
              action?: string;
              id?: string;
              outcome?: string;
              followUp?: string;
              category?: string;
              message?: string;
              senderName?: string;
              device?: string;
              appPath?: string;
            })
          : {};

      // 1A. Sender verification loop: "Đã ổn rồi" or "Chưa ổn / Mô tả thêm"
      if (body.action === 'confirm') {
        const id = String(body.id ?? '').trim();
        const outcome = body.outcome === 'confirmed' || body.outcome === 'reopened' ? body.outcome : null;
        if (!UUID_RE.test(id) || !outcome) {
          return res.status(400).json({ ok: false, error: 'Yêu cầu xác nhận không hợp lệ.' });
        }

        const followUp = String(body.followUp ?? '').trim().slice(0, 800);
        if (outcome === 'reopened' && followUp.length < 3) {
          return res.status(400).json({
            ok: false,
            error: 'Vui lòng mô tả ngắn lỗi còn gặp (từ 3 ký tự trở lên) để Admin kiểm tra nhé.',
          });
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

        // Strict sender ownership check: signed-in feedback requires matching JWT; anonymous requires exact UUID
        const hasAccountOwner = Boolean(current.senderUserId || current.senderEmail);
        if (hasAccountOwner) {
          const caller = await verifyUserJwt(req).catch(() => null);
          const callerEmailLower = (caller?.email ?? '').trim().toLowerCase();
          const matchesOwner =
            Boolean(caller?.id && current.senderUserId && caller.id === current.senderUserId) ||
            Boolean(
              callerEmailLower &&
                current.senderEmail &&
                callerEmailLower === current.senderEmail.trim().toLowerCase(),
            );
          if (!matchesOwner) {
            return res.status(403).json({
              ok: false,
              error: 'Bạn chỉ có thể xác nhận các góp ý do chính tài khoản mình gửi.',
            });
          }
        }

        if (current.status !== 'resolved' && current.status !== 'has_feature') {
          return res.status(409).json({
            ok: false,
            error: 'Góp ý này hiện không ở trạng thái chờ xác nhận.',
          });
        }

        const nowIso = new Date().toISOString();
        const isReopened = outcome === 'reopened';
        const updatedDetails: StoredFeedbackDetails = {
          ...current,
          status: isReopened ? 'open' : current.status,
          resolved: isReopened ? false : current.resolved,
          userConfirm: outcome,
          userFollowUp: isReopened ? followUp : current.userFollowUp ?? '',
          userConfirmedAt: nowIso,
        };

        const { error: updErr } = await admin
          .from('sync_logs')
          .update({ details: JSON.stringify(updatedDetails) })
          .eq('id', id)
          .eq('user_id', ownerId)
          .eq('source', 'feedback');

        if (updErr) throw updErr;

        // Notify owner immediately when a user reports the issue still persists
        if (isReopened) {
          try {
            const who = current.senderName || current.senderEmail || 'Người dùng OUMate';
            const shortFollowUp = followUp.replace(/\s+/g, ' ').slice(0, 120);
            await sendPushToUser(ownerId, {
              title: '🔁 Người dùng báo vẫn còn lỗi',
              body: `${who}: ${shortFollowUp}${followUp.length > 120 ? '…' : ''}`,
              url: '/?tab=settings&section=feedback',
              tag: `ou-feedback-reopen-${id}`,
            });
          } catch {
            // Non-blocking
          }
        }

        return res.status(200).json({
          ok: true,
          id,
          outcome,
          status: updatedDetails.status,
          message: isReopened
            ? 'Đã gửi mô tả thêm cho Admin, cảm ơn bạn đã báo lại nhé!'
            : 'Cảm ơn bạn đã xác nhận! Chúc bạn học thật tốt cùng OUMate 💙',
        });
      }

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
        status: 'open',
        message,
        senderName,
        senderEmail,
        senderUserId,
        device,
        appPath,
        resolved: false,
        resolvedAt: null,
        adminReply: '',
        repliedAt: null,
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
        status: FeedbackStatus;
        resolvedAt: string;
        repliedAt: string;
        adminReply: string;
        snippet: string;
        userConfirm: FeedbackUserConfirm | null;
        userFollowUp: string;
        userConfirmedAt: string | null;
      }[] = [];

      for (const row of rows ?? []) {
        const rowId = String(row.id);
        const d = parseDetails(row.details, String(row.summary ?? ''));
        if (d.status === 'open') continue;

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
        const ts = d.repliedAt || d.resolvedAt || String(row.created_at);
        resolvedFeedbacks.push({
          id: rowId,
          category: d.category,
          status: d.status,
          resolvedAt: d.resolvedAt || ts,
          repliedAt: ts,
          adminReply: d.adminReply || '',
          snippet: cleanMsg.slice(0, 75) + (cleanMsg.length > 75 ? '…' : ''),
          userConfirm: d.userConfirm ?? null,
          userFollowUp: d.userFollowUp ?? '',
          userConfirmedAt: d.userConfirmedAt ?? null,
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
        error: `Phiên đăng nhập đã hết hạn${auth.detail ? ` (${auth.detail})` : ''}, đang tự làm mới.`,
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
          ? (req.body as {
              id?: string;
              resolved?: boolean;
              status?: FeedbackStatus;
              adminReply?: string;
            })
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
      const nextStatus: FeedbackStatus =
        typeof body.status === 'string' && VALID_STATUSES.has(body.status as FeedbackStatus)
          ? (body.status as FeedbackStatus)
          : body.resolved !== undefined
            ? body.resolved
              ? 'resolved'
              : 'open'
            : current.status;
      const nextResolved = nextStatus !== 'open';
      const hasReplyArg = typeof body.adminReply === 'string';
      const nextAdminReply = hasReplyArg
        ? body.adminReply!.trim().slice(0, 800)
        : (current.adminReply ?? '');
      const nowIso = new Date().toISOString();

      let targetUserId = current.senderUserId || '';
      if (nextResolved && !targetUserId && current.senderEmail) {
        targetUserId = (await resolveUserIdByEmail(admin, current.senderEmail)) || '';
      }

      const statusChanged = nextStatus !== current.status;
      const replyChanged = nextAdminReply !== (current.adminReply ?? '');
      const shouldSendPush =
        nextResolved &&
        Boolean(targetUserId) &&
        (!current.notifiedAt || statusChanged || replyChanged);
      let notifiedPush = 0;

      if (shouldSendPush) {
        try {
          const pushRes = await sendPushToUser(
            targetUserId,
            buildFeedbackReplyPushPayload(current.category, nextStatus, nextAdminReply, id),
          );
          notifiedPush = pushRes.sent;
        } catch {
          // Non-blocking: user will still see the in-app notification!
        }
      }

      const nextRepliedAt = nextResolved
        ? statusChanged || replyChanged || !current.repliedAt
          ? nowIso
          : current.repliedAt
        : null;

      // When Admin pushes a new fix/reply for a reopened or updated item, reset userConfirm so user can verify the new fix
      const resetConfirm =
        nextResolved && (statusChanged || replyChanged || current.userConfirm === 'reopened');

      const updatedDetails: StoredFeedbackDetails = {
        ...current,
        senderUserId: targetUserId || current.senderUserId || '',
        status: nextStatus,
        resolved: nextResolved,
        resolvedAt: nextResolved ? current.resolvedAt || nowIso : null,
        adminReply: nextAdminReply,
        repliedAt: nextRepliedAt,
        notifiedAt:
          nextResolved && (statusChanged || replyChanged || !current.notifiedAt)
            ? nowIso
            : current.notifiedAt,
        userConfirm: resetConfirm ? null : current.userConfirm ?? null,
        userConfirmedAt: resetConfirm ? null : current.userConfirmedAt ?? null,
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
        status: nextStatus,
        resolved: nextResolved,
        adminReply: nextAdminReply,
        repliedAt: nextRepliedAt,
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
