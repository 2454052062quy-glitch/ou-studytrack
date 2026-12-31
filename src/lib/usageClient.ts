import { isStandaloneDisplayMode } from './pwaInstall';
import { getAccessToken } from './supabaseClient';

const ANON_DEVICE_ID_KEY = 'ou-track-anon-device-v1';
const LAST_PING_STATE_KEY = 'ou-track-usage-ping-state-v1';

export interface DailyActivityBucket {
  dayKey: string;
  label: string;
  weekdayLabel?: string;
  devices: number;
  newDevices?: number;
  returningDevices?: number;
  returnedFromPrevDay?: number;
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
    todayNew?: number;
    todayReturning?: number;
    todayGuests: number;
    todaySignedIn: number;
    yesterdayUnique?: number;
    returnedFromYesterday?: number;
    last7DaysUnique: number;
    last7DaysNew?: number;
    last7DaysReturning?: number;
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

export function getVnDateKeyLocal(date: Date = new Date()): string {
  const vnMs = date.getTime() + 7 * 3_600_000;
  return new Date(vnMs).toISOString().slice(0, 10);
}

export function getOrCreateAnonDeviceId(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.localStorage.getItem(ANON_DEVICE_ID_KEY);
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(ANON_DEVICE_ID_KEY, created);
    return created;
  } catch {
    return '';
  }
}

export function detectClientDeviceMeta(): {
  deviceType: 'mobile' | 'desktop';
  os: 'ios' | 'android' | 'mac' | 'windows' | 'other';
  pwa: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { deviceType: 'desktop', os: 'other', pwa: false };
  }
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIos || isAndroid || /Mobile/i.test(ua);
  const os: 'ios' | 'android' | 'mac' | 'windows' | 'other' = isIos
    ? 'ios'
    : isAndroid
      ? 'android'
      : /Macintosh|Mac OS X/i.test(ua)
        ? 'mac'
        : /Windows/i.test(ua)
          ? 'windows'
          : 'other';

  return {
    deviceType: isMobile ? 'mobile' : 'desktop',
    os,
    pwa: isStandaloneDisplayMode(),
  };
}

function isLocalDevelopmentHost(): boolean {
  if (typeof window === 'undefined') return true;
  const host = (window.location?.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0';
}

export function shouldSendUsagePing(
  dayKey: string,
  signedIn: boolean,
  pwa: boolean,
): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(LAST_PING_STATE_KEY);
    if (!raw) return true;
    const prev = JSON.parse(raw) as {
      dayKey?: string;
      signedIn?: boolean;
      pwa?: boolean;
    };
    if (prev.dayKey !== dayKey) return true;
    if (signedIn && !prev.signedIn) return true;
    if (pwa && !prev.pwa) return true;
    return false;
  } catch {
    return true;
  }
}

function markUsagePingSent(dayKey: string, signedIn: boolean, pwa: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LAST_PING_STATE_KEY,
      JSON.stringify({ dayKey, signedIn, pwa }),
    );
  } catch {
    // Ignore quota errors
  }
}

/**
 * Sends at most 1 privacy-safe anonymous daily heartbeat per device (plus 1 upgrade if user signs in).
 * Skips localhost/offline cleanly and never blocks app startup.
 */
export async function sendDailyUsagePing(params: {
  signedIn: boolean;
  allowLocalhost?: boolean;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!params.allowLocalhost && isLocalDevelopmentHost()) return false;

  const deviceId = getOrCreateAnonDeviceId();
  if (!deviceId) return false;

  const meta = detectClientDeviceMeta();
  const dayKey = getVnDateKeyLocal();
  if (!shouldSendUsagePing(dayKey, params.signedIn, meta.pwa)) {
    return false;
  }

  try {
    const res = await fetch('/api/usage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'ping',
        deviceId,
        deviceType: meta.deviceType,
        os: meta.os,
        pwa: meta.pwa,
        signedIn: params.signedIn,
      }),
    });
    if (res.ok) {
      markUsagePingSent(dayKey, params.signedIn, meta.pwa);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Notifies `/api/usage` right after a successful new account signup so the owner
 * receives an instant Push alert (verified server-side against Supabase Auth).
 */
export async function notifyNewAccountSignup(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (isLocalDevelopmentHost()) return;

  try {
    await fetch('/api/usage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'signup' }),
    });
  } catch {
    // Never interrupt signup UX
  }
}

export async function fetchOwnerUsageStats(): Promise<{
  isAdmin: boolean;
  stats: OwnerUsageStats | null;
  error?: string;
}> {
  const token = await getAccessToken();
  if (!token) return { isAdmin: false, stats: null };

  try {
    const res = await fetch(`/api/usage?_t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
    });
    const text = await res.text();
    let data: {
      ok?: boolean;
      isAdmin?: boolean;
      stats?: OwnerUsageStats | null;
      error?: string;
    } = {};
    try {
      data = text ? (JSON.parse(text) as typeof data) : {};
    } catch {
      return {
        isAdmin: false,
        stats: null,
        error: `Phản hồi máy chủ không hợp lệ (HTTP ${res.status}).`,
      };
    }

    if (!res.ok) {
      return {
        isAdmin: false,
        stats: null,
        error: data.error || `Không tải được thống kê (HTTP ${res.status}).`,
      };
    }

    return {
      isAdmin: Boolean(data.isAdmin),
      stats: data.stats ?? null,
    };
  } catch {
    return {
      isAdmin: false,
      stats: null,
      error: 'Không kết nối được máy chủ thống kê.',
    };
  }
}

export async function triggerWeeklyDigestTest(): Promise<{
  ok: boolean;
  message: string;
}> {
  const token = await getAccessToken();
  if (!token) {
    return { ok: false, message: 'Bạn cần đăng nhập tài khoản quản trị.' };
  }

  try {
    const res = await fetch('/api/usage', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ event: 'weekly_digest_test' }),
    });
    const text = await res.text();
    let data: { ok?: boolean; message?: string; error?: string } = {};
    try {
      data = text ? (JSON.parse(text) as typeof data) : {};
    } catch {
      return { ok: false, message: `Lỗi máy chủ (HTTP ${res.status}).` };
    }
    if (!res.ok || !data.ok) {
      return { ok: false, message: data.error || data.message || `HTTP ${res.status}` };
    }
    return { ok: true, message: data.message || 'Đã gửi Push tổng kết tuần!' };
  } catch {
    return { ok: false, message: 'Không gọi được /api/usage.' };
  }
}
