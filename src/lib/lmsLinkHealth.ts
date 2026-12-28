export type LmsPresetTime =
  | 'recentupcoming'
  | 'custom'
  | 'monthnow'
  | 'weeknow'
  | 'unknown';

export type LmsLinkHealthStatus =
  | 'missing'
  | 'ok'
  | 'short_preset'
  | 'expiring'
  | 'expired'
  | 'semester_mismatch';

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
type LmsUpdatedListener = (iso: string) => void;
const listeners = new Set<LmsUpdatedListener>();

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
 * Evaluates the freshness / expiry risk of a saved Moodle LMS `.ics` URL:
 * - Detects semester mismatch (`/261/` link when TKB is `20262`)
 * - Detects short export windows (`weeknow` = 7d, `monthnow` = 30d)
 * - Tracks 60-day refresh cycle for `recentupcoming` and 365-day (~1 year) cycle for `custom` ("Khoảng tùy chọn")
 */
export function evaluateLmsLinkHealth(params: {
  lmsIcsUrl?: string | null;
  lmsUrlUpdatedAt?: string | null;
  semesterKey?: string | null;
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
      detail: `Link LMS hiện trỏ về kỳ /${urlSemesterShort}/ trong khi TKB đang ở kỳ ${activeSemesterShort}. Hãy vào LMS kỳ mới lấy lại link .ics rồi dán vào Cài đặt nhé!`,
    };
  }

  // 2. Expired (>= maxDays)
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

  // 3. Expiring soon (<= 7 days left for 60d, <= 5d for 30d, <= 2d for 7d)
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

  // 4. User accidentally exported a 7-day "Tuần này" link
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
