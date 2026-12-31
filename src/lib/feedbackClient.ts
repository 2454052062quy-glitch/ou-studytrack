import { getAccessToken } from './supabaseClient';

export type FeedbackCategory = 'bug' | 'feature' | 'ui' | 'other';
export type FeedbackStatus = 'open' | 'resolved' | 'acknowledged' | 'has_feature' | 'declined';
export type FeedbackUserConfirm = 'confirmed' | 'reopened';

export interface FeedbackItem {
  id: string;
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
  userConfirm?: FeedbackUserConfirm | null;
  userFollowUp?: string;
  userConfirmedAt?: string | null;
  createdAt: string;
}

export interface ResolvedFeedbackNotice {
  id: string;
  category: FeedbackCategory;
  status?: FeedbackStatus;
  resolvedAt: string;
  repliedAt?: string;
  adminReply?: string;
  snippet: string;
  userConfirm?: FeedbackUserConfirm | null;
  userFollowUp?: string;
  userConfirmedAt?: string | null;
}

export function getFeedbackNoticeSeenKey(notice: ResolvedFeedbackNotice): string {
  const ver = notice.repliedAt || notice.resolvedAt || '';
  return ver ? `${notice.id}@${ver}` : notice.id;
}

export function normalizeFeedbackStatus(
  raw: unknown,
  fallbackResolved = false,
): FeedbackStatus {
  if (
    raw === 'open' ||
    raw === 'resolved' ||
    raw === 'acknowledged' ||
    raw === 'has_feature' ||
    raw === 'declined'
  ) {
    return raw;
  }
  return fallbackResolved ? 'resolved' : 'open';
}

export const FEEDBACK_STATUS_META: Record<
  FeedbackStatus,
  { label: string; shortLabel: string; badgeCls: string; quickReply: string }
> = {
  open: {
    label: 'Chưa xử lý',
    shortLabel: 'Chưa xử lý',
    badgeCls: 'bg-slate-800 text-slate-300 border border-slate-700',
    quickReply: '',
  },
  resolved: {
    label: 'Đã sửa / Cập nhật',
    shortLabel: 'Đã sửa',
    badgeCls: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35',
    quickReply: 'Mình đã sửa và cập nhật xong rồi nhé, bạn tải lại trang hoặc cập nhật app để kiểm tra nha!',
  },
  acknowledged: {
    label: 'Đã ghi nhận',
    shortLabel: 'Ghi nhận',
    badgeCls: 'bg-sky-500/15 text-sky-300 border border-sky-500/35',
    quickReply: 'Cảm ơn bạn đã góp ý! Mình đã ghi nhận và đưa vào danh sách nâng cấp sắp tới nhé.',
  },
  has_feature: {
    label: 'Đã có sẵn tính năng',
    shortLabel: 'Đã có sẵn',
    badgeCls: 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/35',
    quickReply: 'Tính năng này đã có sẵn trên OUMate rồi nhé! Bạn mở mục Hướng dẫn trong app để xem cách dùng chi tiết nha.',
  },
  declined: {
    label: 'Từ chối nhẹ nhàng',
    shortLabel: 'Từ chối',
    badgeCls: 'bg-amber-500/15 text-amber-300 border border-amber-500/35',
    quickReply: 'Cảm ơn bạn đã đóng góp ý kiến! Hiện tại tính năng này chưa phù hợp để triển khai trên OUMate, mong bạn thông cảm nhé.',
  },
};

const MY_FEEDBACK_IDS_KEY = 'ou-track-my-feedback-ids-v1';
const SEEN_RESOLVED_FEEDBACK_IDS_KEY = 'ou-track-seen-resolved-fb-v1';

export function loadMySubmittedFeedbackIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MY_FEEDBACK_IDS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map(String).filter(Boolean).slice(-25) : [];
  } catch {
    return [];
  }
}

export function rememberSubmittedFeedbackId(id: string): void {
  if (typeof window === 'undefined' || !id.trim()) return;
  try {
    const prev = loadMySubmittedFeedbackIds();
    const next = Array.from(new Set([...prev, id.trim()])).slice(-25);
    window.localStorage.setItem(MY_FEEDBACK_IDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSeenResolvedFeedbackIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SEEN_RESOLVED_FEEDBACK_IDS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function markResolvedFeedbacksSeen(ids: string[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return;
  try {
    const prev = loadSeenResolvedFeedbackIds();
    for (const id of ids) prev.add(id);
    window.localStorage.setItem(
      SEEN_RESOLVED_FEEDBACK_IDS_KEY,
      JSON.stringify(Array.from(prev).slice(-60)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function buildFeedbackResolvedNoticeCopy(notice: ResolvedFeedbackNotice): {
  title: string;
  body: string;
  badge: string;
} {
  const quote = notice.snippet ? ` ("${notice.snippet}")` : '';
  const status = normalizeFeedbackStatus(notice.status, true);
  const reply = (notice.adminReply ?? '').trim();
  const replyLine = reply ? `\nPhản hồi từ Admin: ${reply}` : '';

  if (status === 'acknowledged') {
    return {
      title: '💙 Admin đã ghi nhận góp ý của bạn!',
      body: reply
        ? `Về góp ý của bạn${quote}:\n${reply}`
        : `Cảm ơn bạn đã đóng góp cho OUMate${quote}! Admin đã ghi nhận và sẽ xem xét bổ sung trong các bản cập nhật tới nhé.`,
      badge: 'Admin đã ghi nhận',
    };
  }
  if (status === 'has_feature') {
    return {
      title: '✨ Tính năng bạn hỏi đã có sẵn trên OUMate!',
      body: reply
        ? `Về góp ý của bạn${quote}:\n${reply}`
        : `Tính năng bạn đề xuất${quote} hiện đã có sẵn trên OUMate rồi nhé! Bạn mở mục Hướng dẫn trong app để xem cách dùng chi tiết.`,
      badge: 'Tính năng đã có sẵn',
    };
  }
  if (status === 'declined') {
    return {
      title: '💬 Phản hồi về góp ý của bạn',
      body: reply
        ? `Cảm ơn bạn đã góp ý${quote}:\n${reply}`
        : `Cảm ơn bạn đã góp ý cho OUMate${quote}! Hiện tại đề xuất này chưa phù hợp để triển khai, mong bạn thông cảm và tiếp tục đồng hành nhé.`,
      badge: 'Phản hồi từ Admin',
    };
  }
  if (notice.category === 'bug') {
    return {
      title: '🎉 Admin đã sửa lỗi bạn báo!',
      body: `Cảm ơn bạn, admin đã sửa xong lỗi của bạn rồi nhé${quote}.${replyLine || ' Cảm ơn bạn đã đóng góp cho OUMate, chúc bạn học thật tốt 💙'}`,
      badge: 'Phản hồi từ Admin',
    };
  }
  return {
    title: '🎉 Góp ý của bạn đã được cập nhật!',
    body: `Cảm ơn bạn, admin đã xử lý góp ý của bạn rồi nhé${quote}.${replyLine || ' Cảm ơn bạn đã đóng góp cho OUMate, chúc bạn học thật tốt 💙'}`,
    badge: 'Phản hồi từ Admin',
  };
}

export const FEEDBACK_CATEGORY_META: Record<
  FeedbackCategory,
  { label: string; shortLabel: string; badgeCls: string }
> = {
  bug: {
    label: 'Báo lỗi',
    shortLabel: 'Báo lỗi',
    badgeCls: 'bg-rose-500/15 text-rose-300 border border-rose-500/35',
  },
  feature: {
    label: 'Đề xuất tính năng',
    shortLabel: 'Đề xuất',
    badgeCls: 'bg-sky-500/15 text-sky-300 border border-sky-500/35',
  },
  ui: {
    label: 'Giao diện',
    shortLabel: 'Giao diện',
    badgeCls: 'bg-violet-500/15 text-violet-300 border border-violet-500/35',
  },
  other: {
    label: 'Góp ý khác',
    shortLabel: 'Khác',
    badgeCls: 'bg-slate-800 text-slate-300 border border-slate-700',
  },
};

export function normalizeFeedbackCategory(raw: unknown): FeedbackCategory {
  if (raw === 'bug' || raw === 'feature' || raw === 'ui' || raw === 'other') {
    return raw;
  }
  return 'other';
}

export function detectFeedbackDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows';
  return 'Web';
}

export function parseFeedbackPayload(
  rawDetails: string | null | undefined,
  fallbackSummary = '',
): Omit<FeedbackItem, 'id' | 'createdAt'> {
  if (typeof rawDetails === 'string' && rawDetails.trim().startsWith('{')) {
    try {
      const p = JSON.parse(rawDetails) as Partial<FeedbackItem>;
      const status = normalizeFeedbackStatus(p.status, Boolean(p.resolved));
      return {
        category: normalizeFeedbackCategory(p.category),
        status,
        message:
          typeof p.message === 'string' && p.message.trim()
            ? p.message.trim()
            : fallbackSummary,
        senderName: typeof p.senderName === 'string' ? p.senderName.trim() : '',
        senderEmail: typeof p.senderEmail === 'string' ? p.senderEmail.trim() : '',
        senderUserId: typeof p.senderUserId === 'string' ? p.senderUserId.trim() : '',
        device: typeof p.device === 'string' ? p.device.trim() : '',
        appPath: typeof p.appPath === 'string' ? p.appPath.trim() : '',
        resolved: status !== 'open',
        resolvedAt: typeof p.resolvedAt === 'string' ? p.resolvedAt : null,
        adminReply: typeof p.adminReply === 'string' ? p.adminReply.trim() : '',
        repliedAt: typeof p.repliedAt === 'string' ? p.repliedAt : null,
        userConfirm:
          p.userConfirm === 'confirmed' || p.userConfirm === 'reopened'
            ? p.userConfirm
            : null,
        userFollowUp: typeof p.userFollowUp === 'string' ? p.userFollowUp.trim() : '',
        userConfirmedAt: typeof p.userConfirmedAt === 'string' ? p.userConfirmedAt : null,
      };
    } catch {
      // Fallback below
    }
  }
  return {
    category: 'other',
    status: 'open',
    message:
      typeof rawDetails === 'string' && rawDetails.trim()
        ? rawDetails.trim()
        : fallbackSummary,
    senderName: '',
    senderEmail: '',
    senderUserId: '',
    device: '',
    appPath: '',
    resolved: false,
    resolvedAt: null,
    adminReply: '',
    repliedAt: null,
    userConfirm: null,
    userFollowUp: '',
    userConfirmedAt: null,
  };
}

export async function submitUserFeedback(input: {
  category: FeedbackCategory;
  message: string;
  senderName?: string;
}): Promise<{ ok: boolean; message: string }> {
  const cleanMessage = input.message.trim();
  if (cleanMessage.length < 3) {
    return { ok: false, message: 'Vui lòng nhập nội dung góp ý từ 3 ký tự trở lên.' };
  }

  try {
    const token = await getAccessToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        category: input.category,
        message: cleanMessage,
        senderName: (input.senderName ?? '').trim(),
        device: detectFeedbackDeviceLabel(),
        appPath:
          typeof window !== 'undefined'
            ? `${window.location.pathname}${window.location.search}`
            : '/',
      }),
    });

    const raw = await res.text();
    let data: { ok?: boolean; id?: string | null; message?: string; error?: string } = {};
    try {
      data = raw ? (JSON.parse(raw) as typeof data) : {};
    } catch {
      return {
        ok: false,
        message: `Không gửi được góp ý (HTTP ${res.status}). Hãy kiểm tra kết nối mạng.`,
      };
    }

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        message: data.error || data.message || `Không gửi được góp ý (HTTP ${res.status}).`,
      };
    }

    if (typeof data.id === 'string' && data.id.trim()) {
      rememberSubmittedFeedbackId(data.id);
    }

    return {
      ok: true,
      message: data.message || 'Cảm ơn bạn! Góp ý đã được gửi thành công.',
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Lỗi kết nối: ${err.message}`
          : 'Không thể gửi góp ý khi đang ngoại tuyến.',
    };
  }
}

export async function fetchAdminFeedback(): Promise<{
  isAdmin: boolean;
  items: FeedbackItem[];
  error?: string;
}> {
  try {
    const token = await getAccessToken();
    if (!token) return { isAdmin: false, items: [] };

    const doGet = (jwt: string) =>
      fetch('/api/feedback', {
        method: 'GET',
        headers: { Authorization: `Bearer ${jwt}` },
      });

    let res = await doGet(token);
    if (res.status === 401) {
      const freshToken = await getAccessToken(true);
      if (freshToken && freshToken !== token) {
        res = await doGet(freshToken);
      }
    }

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        isAdmin: false,
        items: [],
        error: errData.error || `Không tải được hộp thư góp ý (HTTP ${res.status}).`,
      };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      isAdmin?: boolean;
      items?: FeedbackItem[];
    };
    return {
      isAdmin: Boolean(data.isAdmin),
      items: Array.isArray(data.items) ? data.items : [],
    };
  } catch (err) {
    return {
      isAdmin: false,
      items: [],
      error: err instanceof Error ? err.message : 'Lỗi kết nối khi tải hộp thư góp ý.',
    };
  }
}

export async function fetchMyResolvedFeedbacks(): Promise<ResolvedFeedbackNotice[]> {
  try {
    const token = await getAccessToken();
    const localIds = loadMySubmittedFeedbackIds();
    if (!token && localIds.length === 0) return [];

    const qs = new URLSearchParams({ mine: '1' });
    if (localIds.length > 0) qs.set('ids', localIds.join(','));

    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`/api/feedback?${qs.toString()}`, {
      method: 'GET',
      headers,
    });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      resolvedFeedbacks?: ResolvedFeedbackNotice[];
    };
    return Array.isArray(data.resolvedFeedbacks) ? data.resolvedFeedbacks : [];
  } catch {
    return [];
  }
}

export async function confirmFeedbackResolution(input: {
  id: string;
  outcome: FeedbackUserConfirm;
  followUp?: string;
}): Promise<{ ok: boolean; message: string }> {
  const cleanFollowUp = (input.followUp ?? '').trim();
  if (input.outcome === 'reopened' && cleanFollowUp.length < 3) {
    return {
      ok: false,
      message: 'Vui lòng nhập mô tả ngắn lỗi còn gặp (từ 3 ký tự trở lên).',
    };
  }

  try {
    const token = await getAccessToken();
    const doPost = (jwt: string | null) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (jwt) headers.Authorization = `Bearer ${jwt}`;
      return fetch('/api/feedback', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'confirm',
          id: input.id,
          outcome: input.outcome,
          ...(input.outcome === 'reopened' ? { followUp: cleanFollowUp } : {}),
        }),
      });
    };

    let res = await doPost(token);
    if (res.status === 401 && token) {
      const freshToken = await getAccessToken(true);
      if (freshToken && freshToken !== token) {
        res = await doPost(freshToken);
      }
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        message: data.error || data.message || `Không gửi được xác nhận (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      message:
        data.message ||
        (input.outcome === 'confirmed'
          ? 'Cảm ơn bạn đã xác nhận!'
          : 'Đã gửi mô tả thêm cho Admin!'),
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Lỗi kết nối: ${err.message}`
          : 'Không thể gửi xác nhận khi đang ngoại tuyến.',
    };
  }
}

export async function respondAdminFeedback(input: {
  id: string;
  status: FeedbackStatus;
  adminReply?: string;
}): Promise<{
  ok: boolean;
  status?: FeedbackStatus;
  resolved?: boolean;
  adminReply?: string;
  repliedAt?: string | null;
  notifiedPush?: number;
  hasUserTarget?: boolean;
  error?: string;
}> {
  try {
    const token = await getAccessToken();
    if (!token) return { ok: false, error: 'Chưa đăng nhập.' };

    const doPatch = (jwt: string) =>
      fetch('/api/feedback', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${jwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: input.id,
          status: input.status,
          resolved: input.status !== 'open',
          ...(input.adminReply !== undefined ? { adminReply: input.adminReply } : {}),
        }),
      });

    let res = await doPatch(token);
    if (res.status === 401) {
      const freshToken = await getAccessToken(true);
      if (freshToken && freshToken !== token) {
        res = await doPatch(freshToken);
      }
    }
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: FeedbackStatus;
      resolved?: boolean;
      adminReply?: string;
      repliedAt?: string | null;
      notifiedPush?: number;
      hasUserTarget?: boolean;
      error?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      status: data.status,
      resolved: data.resolved,
      adminReply: data.adminReply,
      repliedAt: data.repliedAt ?? null,
      notifiedPush: typeof data.notifiedPush === 'number' ? data.notifiedPush : 0,
      hasUserTarget: Boolean(data.hasUserTarget),
      error: data.error,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Lỗi mạng.' };
  }
}

export async function setAdminFeedbackResolved(
  id: string,
  resolved: boolean,
): Promise<{
  ok: boolean;
  notifiedPush?: number;
  hasUserTarget?: boolean;
  error?: string;
}> {
  return respondAdminFeedback({
    id,
    status: resolved ? 'resolved' : 'open',
  });
}

export async function deleteAdminFeedback(
  id: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const token = await getAccessToken();
    if (!token) return { ok: false, error: 'Chưa đăng nhập.' };

    const doDelete = (jwt: string) =>
      fetch('/api/feedback', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${jwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id }),
      });

    let res = await doDelete(token);
    if (res.status === 401) {
      const freshToken = await getAccessToken(true);
      if (freshToken && freshToken !== token) {
        res = await doDelete(freshToken);
      }
    }
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return { ok: Boolean(res.ok && data.ok), error: data.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Lỗi mạng.' };
  }
}
