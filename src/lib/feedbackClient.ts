import { getAccessToken } from './supabaseClient';

export type FeedbackCategory = 'bug' | 'feature' | 'ui' | 'other';

export interface FeedbackItem {
  id: string;
  category: FeedbackCategory;
  message: string;
  senderName: string;
  senderEmail: string;
  device: string;
  appPath: string;
  resolved: boolean;
  resolvedAt?: string | null;
  createdAt: string;
}

export interface ResolvedFeedbackNotice {
  id: string;
  category: FeedbackCategory;
  resolvedAt: string;
  snippet: string;
}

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
} {
  const quote = notice.snippet ? ` ("${notice.snippet}")` : '';
  if (notice.category === 'bug') {
    return {
      title: '🎉 Admin đã sửa lỗi bạn báo!',
      body: `Cảm ơn bạn, admin đã sửa xong lỗi của bạn rồi nhé${quote}. Cảm ơn bạn đã đóng góp cho OUMate, chúc bạn học thật tốt 💙`,
    };
  }
  return {
    title: '🎉 Góp ý của bạn đã được cập nhật!',
    body: `Cảm ơn bạn, admin đã xử lý góp ý của bạn rồi nhé${quote}. Cảm ơn bạn đã đóng góp cho OUMate, chúc bạn học thật tốt 💙`,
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
      return {
        category: normalizeFeedbackCategory(p.category),
        message:
          typeof p.message === 'string' && p.message.trim()
            ? p.message.trim()
            : fallbackSummary,
        senderName: typeof p.senderName === 'string' ? p.senderName.trim() : '',
        senderEmail: typeof p.senderEmail === 'string' ? p.senderEmail.trim() : '',
        device: typeof p.device === 'string' ? p.device.trim() : '',
        appPath: typeof p.appPath === 'string' ? p.appPath.trim() : '',
        resolved: Boolean(p.resolved),
        resolvedAt: typeof p.resolvedAt === 'string' ? p.resolvedAt : null,
      };
    } catch {
      // Fallback below
    }
  }
  return {
    category: 'other',
    message:
      typeof rawDetails === 'string' && rawDetails.trim()
        ? rawDetails.trim()
        : fallbackSummary,
    senderName: '',
    senderEmail: '',
    device: '',
    appPath: '',
    resolved: false,
    resolvedAt: null,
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

export async function setAdminFeedbackResolved(
  id: string,
  resolved: boolean,
): Promise<{
  ok: boolean;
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
        body: JSON.stringify({ id, resolved }),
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
      notifiedPush?: number;
      hasUserTarget?: boolean;
      error?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      notifiedPush: typeof data.notifiedPush === 'number' ? data.notifiedPush : 0,
      hasUserTarget: Boolean(data.hasUserTarget),
      error: data.error,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Lỗi mạng.' };
  }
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
