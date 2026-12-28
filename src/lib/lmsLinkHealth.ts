export type LmsPresetTime =
  | 'recentupcoming'
  | 'custom'
  | 'monthnow'
  | 'weeknow'
  | 'unknown';

export type LmsLinkHealthStatus =
  | 'missing'
  | 'invalid_url'
  | 'unverified'
  | 'verify_error'
  | 'ok'
  | 'short_preset'
  | 'expiring'
  | 'expired'
  | 'semester_mismatch';

export interface LmsVerifyState {
  url: string;
  status: 'unverified' | 'verified' | 'error';
  checkedAt: string;
  message?: string;
}

export interface LmsLinkHealth {
  status: LmsLinkHealthStatus;
  presetTime: LmsPresetTime;
  maxDays: number;
  daysUsed: number | null;
  daysLeft: number | null;
  urlSemesterShort: string | null;
  activeSemesterShort: string | null;
  badge: string;
  title: string;
  detail: string;
}

const LMS_URL_UPDATED_KEY = 'ou-track-lms-url-updated-at-v1';
const LMS_VERIFY_STATE_KEY = 'ou-track-lms-verify-v1';
type LmsUpdatedListener = (iso: string) => void;
type LmsVerifyListener = (state: LmsVerifyState | null) => void;
const listeners = new Set<LmsUpdatedListener>();
const verifyListeners = new Set<LmsVerifyListener>();

export function loadLmsUrlUpdatedAt(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(LMS_URL_UPDATED_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveLmsUrlUpdatedAt(iso: string): string {
  const clean = iso.trim();
  if (typeof window !== 'undefined') {
    try {
      if (clean) window.localStorage.setItem(LMS_URL_UPDATED_KEY, clean);
      else window.localStorage.removeItem(LMS_URL_UPDATED_KEY);
    } catch {
      // Ignore quota errors
    }
  }
  for (const fn of listeners) fn(clean);
  return clean;
}

export function subscribeLmsUrlUpdatedAt(fn: LmsUpdatedListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function loadLmsVerifyState(): LmsVerifyState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LMS_VERIFY_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LmsVerifyState>;
    if (
      typeof parsed.url === 'string' &&
      (parsed.status === 'unverified' ||
        parsed.status === 'verified' ||
        parsed.status === 'error')
    ) {
      return {
        url: parsed.url,
        status: parsed.status,
        checkedAt: typeof parsed.checkedAt === 'string' ? parsed.checkedAt : '',
        message: typeof parsed.message === 'string' ? parsed.message : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLmsVerifyState(state: LmsVerifyState | null): LmsVerifyState | null {
  if (typeof window !== 'undefined') {
    try {
      if (state) window.localStorage.setItem(LMS_VERIFY_STATE_KEY, JSON.stringify(state));
      else window.localStorage.removeItem(LMS_VERIFY_STATE_KEY);
    } catch {
      // Ignore quota errors
    }
  }
  for (const fn of verifyListeners) fn(state);
  return state;
}

export function subscribeLmsVerifyState(fn: LmsVerifyListener): () => void {
  verifyListeners.add(fn);
  return () => {
    verifyListeners.delete(fn);
  };
}

/**
 * Validates that a user-provided LMS URL is a genuine HTTPS calendar/ICS export URL
 * (rejects non-calendar URLs like `https://example.invalid/` or arbitrary websites — C03).
 */
export function validateLmsCalendarUrl(rawUrl: string): {
  ok: boolean;
  reason?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: true };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      reason: 'Link không đúng định dạng URL hợp lệ.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      reason: 'Link lịch LMS (.ics) phải bắt đầu bằng https://',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.invalid') ||
    host.endsWith('.local') ||
    host.endsWith('.test') ||
    host === 'example.com' ||
    host === 'example.org' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
  ) {
    return {
      ok: false,
      reason:
        'Tên miền không phải địa chỉ lịch LMS/iCalendar hợp lệ (ví dụ: lms.ou.edu.vn).',
    };
  }

  const pathLower = parsed.pathname.toLowerCase();
  const isMoodleExport =
    pathLower.includes('/calendar/export_execute.php') &&
    (parsed.searchParams.has('userid') || parsed.searchParams.has('authtoken'));
  const isIcsFile = /\.ics$/i.test(pathLower) || /[?&](format|type)=ics\b/i.test(parsed.search);
  const isCalendarFeed =
    (pathLower.includes('calendar') || pathLower.includes('ical')) &&
    (parsed.search.length > 1 || pathLower.endsWith('.ics'));

  if (!isMoodleExport && !isIcsFile && !isCalendarFeed) {
    return {
      ok: false,
      reason:
        'URL này không phải link Xuất lịch (.ics / export_execute.php) của LMS OU. Vào LMS OU → Lịch → Xuất lịch → Lấy URL lịch.',
    };
  }

  return { ok: true };
}

/**
 * Normalizes OU semester codes (`20261` -> `261`, `261` -> `261`).
 */
export function toShortOuSemester(raw?: string | null): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 5 && digits.startsWith('20')) return digits.slice(2);
  if (digits.length === 3) return digits;
  return null;
}

/**
 * Extracts the OU semester path segment from an LMS URL (e.g. `https://lms.ou.edu.vn/261/...` -> `261`).
 */
export function extractLmsSemesterCode(url?: string | null): string | null {
  const raw = String(url ?? '').trim();
  if (!raw) return null;
  const m = raw.match(/lms\.ou\.edu\.vn\/(20\d{3}|\d{3})\//i);
  return m ? toShortOuSemester(m[1]) : null;
}

export function detectLmsPresetTime(url?: string | null): LmsPresetTime {
  const raw = String(url ?? '').trim();
  if (!raw) return 'unknown';
  try {
    const u = new URL(raw);
    const p = (u.searchParams.get('preset_time') ?? '').trim().toLowerCase();
    if (p === 'recentupcoming') return 'recentupcoming';
    if (p === 'custom') return 'custom';
    if (p === 'monthnow') return 'monthnow';
    if (p === 'weeknow') return 'weeknow';
  } catch {
    const m = raw.match(/[?&]preset_time=([^&#]+)/i);
    const p = (m?.[1] ?? '').toLowerCase();
    if (p === 'recentupcoming' || p === 'custom' || p === 'monthnow' || p === 'weeknow') {
      return p;
    }
  }
  return 'unknown';
}

/**
 * Evaluates the validity, verification status, and freshness/expiry risk of a saved Moodle LMS `.ics` URL:
 * - Rejects invalid/non-calendar URLs (`invalid_url` — C03)
 * - Detects semester mismatch (`/261/` link when TKB is `20262` — C01)
 * - Detects short export windows (`weeknow` = 7d, `monthnow` = 30d)
 * - Tracks 60-day refresh cycle for `recentupcoming` and 365-day cycle for `custom`
 * - Distinguishes `unverified` (saved but not yet fetched successfully) & `verify_error` from `ok` (verified)
 */
export function evaluateLmsLinkHealth(params: {
  lmsIcsUrl?: string | null;
  lmsUrlUpdatedAt?: string | null;
  semesterKey?: string | null;
  verifyState?: LmsVerifyState | null;
  requireVerification?: boolean;
  now?: Date;
}): LmsLinkHealth {
  const url = String(params.lmsIcsUrl ?? '').trim();
  const now = params.now ?? new Date();
  const activeSemesterShort = toShortOuSemester(params.semesterKey);

  if (!url) {
    return {
      status: 'missing',
      presetTime: 'unknown',
      maxDays: 60,
      daysUsed: null,
      daysLeft: null,
      urlSemesterShort: null,
      activeSemesterShort,
      badge: 'Chưa gắn link LMS',
      title: 'Chưa gắn link lịch LMS OU',
      detail: 'Dán link Xuất lịch (.ics) từ LMS OU để tự động nhận deadline mới.',
    };
  }

  // 0. Check URL calendar format (C03)
  const formatCheck = validateLmsCalendarUrl(url);
  if (!formatCheck.ok) {
    return {
      status: 'invalid_url',
      presetTime: 'unknown',
      maxDays: 60,
      daysUsed: null,
      daysLeft: null,
      urlSemesterShort: null,
      activeSemesterShort,
      badge: 'Link không đúng định dạng lịch (.ics)',
      title: 'Link LMS không phải file lịch hợp lệ',
      detail:
        formatCheck.reason ??
        'Hãy dán đúng link Xuất lịch (.ics / export_execute.php) từ LMS OU.',
    };
  }

  const presetTime = detectLmsPresetTime(url);
  const maxDays =
    presetTime === 'weeknow'
      ? 7
      : presetTime === 'monthnow'
        ? 30
        : presetTime === 'custom'
          ? 365
          : 60;
  const warnThresholdDays =
    presetTime === 'weeknow'
      ? 2
      : presetTime === 'monthnow'
        ? 5
        : presetTime === 'custom'
          ? 14
          : 7;
  const urlSemesterShort = extractLmsSemesterCode(url);

  const updatedMs = params.lmsUrlUpdatedAt ? Date.parse(params.lmsUrlUpdatedAt) : Number.NaN;
  const daysUsed = Number.isFinite(updatedMs)
    ? Math.max(0, Math.floor((now.getTime() - updatedMs) / 86_400_000))
    : null;
  const daysLeft = daysUsed !== null ? maxDays - daysUsed : null;

  // 1. Semester mismatch (e.g. old /261/ link while active TKB is /262/)
  if (urlSemesterShort && activeSemesterShort && urlSemesterShort !== activeSemesterShort) {
    return {
      status: 'semester_mismatch',
      presetTime,
      maxDays,
      daysUsed,
      daysLeft,
      urlSemesterShort,
      activeSemesterShort,
      badge: `Lệch kỳ (/${urlSemesterShort}/ ≠ ${activeSemesterShort})`,
      title: 'Link lịch LMS đang ở học kỳ cũ',
      detail: `Link LMS hiện trỏ về kỳ /${urlSemesterShort}/ trong khi TKB đang ở kỳ ${activeSemesterShort}. Các bài cũ chưa hoàn thành vẫn được giữ nguyên; hãy vào LMS kỳ mới lấy link .ics để cập nhật deadline kỳ ${activeSemesterShort}.`,
    };
  }

  // 2. Last server verification returned an error (X07 / C03)
  const matchingVerify =
    params.verifyState && params.verifyState.url === url ? params.verifyState : null;
  if (matchingVerify?.status === 'error') {
    return {
      status: 'verify_error',
      presetTime,
      maxDays,
      daysUsed,
      daysLeft,
      urlSemesterShort,
      activeSemesterShort,
      badge: 'Quét LMS lỗi — cần kiểm tra lại link',
      title: 'Không đọc được lịch từ link LMS này',
      detail:
        matchingVerify.message ||
        'Lần quét gần nhất thất bại (link hết hạn, yêu cầu đăng nhập hoặc lỗi mạng). Các deadline đã lưu trước đó vẫn được bảo toàn.',
    };
  }

  // 3. Expired (>= maxDays)
  if (daysLeft !== null && daysLeft <= 0) {
    return {
      status: 'expired',
      presetTime,
      maxDays,
      daysUsed,
      daysLeft,
      urlSemesterShort,
      activeSemesterShort,
      badge: `Đã quá ${maxDays} ngày — cần cập nhật`,
      title: 'Link lịch LMS OU có thể đã hết hạn!',
      detail: `Link LMS này đã dùng ${daysUsed} ngày (vượt mốc ${maxDays} ngày). Vui lòng vào LMS OU → Lịch → Xuất lịch lấy link mới và dán lại trong Cài đặt để không bỏ sót deadline!`,
    };
  }

  // 4. Expiring soon
  if (daysLeft !== null && daysLeft <= warnThresholdDays) {
    return {
      status: 'expiring',
      presetTime,
      maxDays,
      daysUsed,
      daysLeft,
      urlSemesterShort,
      activeSemesterShort,
      badge: `Sắp hết hạn • Còn ${daysLeft} ngày`,
      title: `Link lịch LMS OU sắp hết hạn (còn ${daysLeft} ngày)`,
      detail: `Link LMS đã lưu được ${daysUsed}/${maxDays} ngày. Bạn nhớ vào LMS OU copy cập nhật lại URL lịch mới trong Cài đặt → Cloud Sync & LMS OU kẻo bị gián đoạn nhắc bài nhé!`,
    };
  }

  // 5. User accidentally exported a 7-day "Tuần này" link
  if (presetTime === 'weeknow') {
    return {
      status: 'short_preset',
      presetTime,
      maxDays,
      daysUsed,
      daysLeft,
      urlSemesterShort,
      activeSemesterShort,
      badge: 'Link ngắn hạn (chỉ 7 ngày)',
      title: 'Link LMS đang chọn "Tuần này" (hết hạn nhanh)',
      detail:
        'Link này chỉ có hiệu lực 7 ngày. Hãy vào LMS OU → Xuất lịch chọn lại "Sắp tới và gần đây (60 ngày)" để dùng lâu và ổn định hơn nhé!',
    };
  }

  // 6. Saved format-valid URL not yet verified by an actual LMS scan (C03)
  if (
    matchingVerify?.status === 'unverified' ||
    (params.requireVerification && matchingVerify?.status !== 'verified')
  ) {
    return {
      status: 'unverified',
      presetTime,
      maxDays,
      daysUsed,
      daysLeft,
      urlSemesterShort,
      activeSemesterShort,
      badge: 'Đã lưu link • Chưa xác minh lịch',
      title: 'Link đã lưu — cần quét thử để xác minh',
      detail:
        'Bấm "Quét LMS OU" để xác minh server đọc được nội dung lịch (.ics) thực tế trước khi coi là đang hoạt động.',
    };
  }

  const presetLabel = presetTime === 'custom' ? 'Khoảng tùy chọn • ' : '';

  return {
    status: 'ok',
    presetTime,
    maxDays,
    daysUsed,
    daysLeft,
    urlSemesterShort,
    activeSemesterShort,
    badge:
      daysUsed !== null
        ? `Còn hiệu lực • ${presetLabel}${daysUsed}/${maxDays} ngày`
        : `Đang kết nối (${presetLabel}${maxDays} ngày)`,
    title: 'Link lịch LMS OU đang hoạt động tốt',
    detail:
      daysLeft !== null
        ? `Còn khoảng ${daysLeft} ngày trước chu kỳ làm mới ${maxDays} ngày.`
        : 'Link LMS hợp lệ — hệ thống sẽ nhắc bạn làm mới trước khi hết hạn.',
  };
}
