import { updateSettings } from '../db/localDb';
import { getAccessToken, getCurrentUser, supabase } from './supabaseClient';

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
const LAST_PUSH_ENDPOINT_KEY = 'ou-track-push-endpoint-v1';

export interface RegisteredPushDevice {
  id: string;
  endpoint: string;
  deviceLabel: string;
  createdAt: string;
  lastUsedAt: string;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    Boolean(nav.standalone)
  );
}

export function isIosNeedsInstallForPush(): boolean {
  return isIosDevice() && !isStandalonePwa();
}

export async function getCurrentBrowserPushEndpoint(): Promise<string | null> {
  if (!isPushSupported()) return null;
  if (Notification.permission !== 'granted') return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.pushManager) return null;
    const sub = await registration.pushManager.getSubscription();
    return sub?.endpoint ?? null;
  } catch {
    return null;
  }
}

export async function hasLocalPushSubscription(): Promise<boolean> {
  return Boolean(await getCurrentBrowserPushEndpoint());
}

export async function listRegisteredPushDevices(): Promise<RegisteredPushDevice[]> {
  if (!supabase) return [];
  const user = await getCurrentUser();
  if (!user) return [];
  try {
    const { data, error } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, device_label, created_at, last_used_at')
      .eq('user_id', user.id)
      .order('last_used_at', { ascending: false });
    if (error || !Array.isArray(data)) return [];
    return data.map((row) => ({
      id: String(row.id),
      endpoint: String(row.endpoint),
      deviceLabel: String(row.device_label || 'Thiết bị'),
      createdAt: String(row.created_at || ''),
      lastUsedAt: String(row.last_used_at || row.created_at || ''),
    }));
  } catch {
    return [];
  }
}

export async function removeRegisteredPushDevice(id: string): Promise<boolean> {
  if (!supabase || !id) return false;
  const user = await getCurrentUser();
  if (!user) return false;
  try {
    const { error } = await supabase
      .from('push_subscriptions')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);
    return !error;
  } catch {
    return false;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectBrowserName(ua: string): string {
  if (/edg\//i.test(ua)) return 'Edge';
  if (/firefox|fxios/i.test(ua)) return 'Firefox';
  if (/chrome|crios/i.test(ua)) return 'Chrome';
  if (/safari/i.test(ua)) return 'Safari';
  return 'Web';
}

function detectDeviceLabel(): string {
  const ua = navigator.userAgent;
  const standalone = isStandalonePwa();
  const browser = detectBrowserName(ua);
  if (/iphone/i.test(ua)) return standalone ? 'iPhone (App)' : `iPhone (${browser})`;
  if (/ipad/i.test(ua)) return standalone ? 'iPad (App)' : `iPad (${browser})`;
  if (/android/i.test(ua)) return standalone ? 'Android (App)' : `Android (${browser})`;
  if (/macintosh|mac os x/i.test(ua)) return standalone ? 'MacBook (App)' : `MacBook (${browser})`;
  if (/windows/i.test(ua)) return standalone ? 'Windows (App)' : `Windows (${browser})`;
  return `Trình duyệt (${browser})`;
}

export async function subscribeWebPush(): Promise<{ ok: boolean; message: string }> {
  if (isIosNeedsInstallForPush()) {
    return {
      ok: false,
      message:
        'Trên iPhone, hãy bấm Chia sẻ -> Thêm vào MH chính (Add to Home Screen) rồi mở app từ màn hình chính để bật Push Notification.',
    };
  }

  if (!isPushSupported()) {
    return {
      ok: false,
      message: 'Trình duyệt này chưa hỗ trợ Web Push Notification.',
    };
  }

  if (!VAPID_PUBLIC_KEY) {
    return {
      ok: false,
      message: 'Thiếu biến môi trường VITE_VAPID_PUBLIC_KEY (xem SETUP.md).',
    };
  }

  if (!supabase) {
    return {
      ok: false,
      message: 'Cần cấu hình & đăng nhập Supabase trước để lưu thiết bị nhận Push.',
    };
  }

  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      message: 'Hãy đăng nhập Cloud Sync trước khi bật Push Notification.',
    };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return {
        ok: false,
        message: 'Bạn đã từ chối quyền Thông báo. Hãy bật lại trong Cài đặt trình duyệt / iOS.',
      };
    }

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }

    const subJson = subscription.toJSON();
    const p256dh = subJson.keys?.p256dh;
    const auth = subJson.keys?.auth;

    if (!subJson.endpoint || !p256dh || !auth) {
      return {
        ok: false,
        message: 'Không lấy được khóa mã hóa Push Subscription từ trình duyệt.',
      };
    }

    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        user_id: user.id,
        endpoint: subJson.endpoint,
        p256dh,
        auth,
        device_label: detectDeviceLabel(),
        last_used_at: new Date().toISOString(),
      },
      { onConflict: 'endpoint' },
    );

    if (error) throw error;

    // Auto-clean rotated endpoint from this exact browser so re-subscribing never leaves duplicates
    try {
      const prevEndpoint = window.localStorage.getItem(LAST_PUSH_ENDPOINT_KEY);
      if (prevEndpoint && prevEndpoint !== subJson.endpoint) {
        await supabase
          .from('push_subscriptions')
          .delete()
          .eq('user_id', user.id)
          .eq('endpoint', prevEndpoint);
      }
      window.localStorage.setItem(LAST_PUSH_ENDPOINT_KEY, subJson.endpoint);
    } catch {
      // Ignore storage / cleanup errors
    }

    await updateSettings({ pushEnabled: true });
    try {
      window.dispatchEvent(new Event('ou-push-status-changed'));
    } catch {
      // Ignore non-browser environments
    }

    return {
      ok: true,
      message: `Đã bật Push Notification thành công trên ${detectDeviceLabel()}!`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Lỗi khi đăng ký Push Notification.',
    };
  }
}

export async function sendTestPushNotification(customPayload?: {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  icon?: string;
  image?: string;
  sendEmail?: boolean;
  emailHtml?: string;
}): Promise<{ ok: boolean; message: string }> {
  const token = await getAccessToken();
  if (!token) {
    return {
      ok: false,
      message: 'Cần đăng nhập Cloud Sync để gửi Push thử nghiệm.',
    };
  }

  const doPost = (jwt: string) =>
    fetch('/api/push-test', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(customPayload ?? {}),
    });

  try {
    let res = await doPost(token);
    // Auto-refresh expired JWT once and retry seamlessly
    if (res.status === 401) {
      const freshToken = await getAccessToken(true);
      if (freshToken && freshToken !== token) {
        res = await doPost(freshToken);
      }
    }

    const rawText = await res.text();
    let data: { ok?: boolean; message?: string; error?: string } = {};
    try {
      data = rawText ? (JSON.parse(rawText) as typeof data) : {};
    } catch {
      return {
        ok: false,
        message: `Server trả lỗi (HTTP ${res.status}): ${rawText.slice(0, 140)}`,
      };
    }
    if (!res.ok || data.ok === false) {
      return { ok: false, message: data.error || data.message || `HTTP ${res.status}` };
    }
    return {
      ok: true,
      message: data.message || 'Đã gửi Thông báo thử nghiệm tới các thiết bị đã đăng ký!',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Không gọi được /api/push-test.',
    };
  }
}
