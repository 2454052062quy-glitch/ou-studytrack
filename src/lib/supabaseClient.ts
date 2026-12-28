import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

function normalizeSupabaseUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  return raw
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

const supabaseUrl = normalizeSupabaseUrl(
  import.meta.env.VITE_SUPABASE_URL as string | undefined,
);
const supabaseAnonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
)?.trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/**
 * Synchronous 0ms hint indicating whether a persisted Supabase auth session exists in localStorage,
 * preventing logged-in users from seeing a brief "Đăng nhập" / onboarding flash on initial paint.
 */
export function hasCachedSupabaseSession(): boolean {
  if (typeof window === 'undefined' || !isSupabaseConfigured) return false;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        const raw = window.localStorage.getItem(k);
        if (raw && raw.includes('access_token')) return true;
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return false;
}

export const supabaseDebugInfo = {
  url: supabaseUrl ?? '(chưa có)',
  keyPrefix: supabaseAnonKey ? `${supabaseAnonKey.slice(0, 18)}...` : '(chưa có)',
  keyLength: supabaseAnonKey?.length ?? 0,
};

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export async function getCurrentUser(): Promise<User | null> {
  if (!supabase) return null;
  try {
    // Use getSession() first so persisted sessions work offline and auto-refresh reliably on PWA wakeup
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (session?.user) {
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      const expiresAtMs = (session.expires_at ?? 0) * 1000;
      // Proactively refresh expired or soon-to-expire (<60s) JWTs before touching Postgres
      if (online && expiresAtMs > 0 && expiresAtMs <= Date.now() + 60_000) {
        const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
        if (!refreshErr && refreshed.session?.user) {
          return refreshed.session.user;
        }
      }
      return session.user;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
    const { data: userData } = await supabase.auth.getUser();
    return userData.user ?? null;
  } catch {
    return null;
  }
}

export async function getAccessToken(forceRefresh = false): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session) return null;

    const online = typeof navigator === 'undefined' ? true : navigator.onLine;
    const expiresAtMs = (session.expires_at ?? 0) * 1000;
    const needsRefresh =
      online &&
      (forceRefresh || (expiresAtMs > 0 && expiresAtMs <= Date.now() + 90_000));

    if (needsRefresh) {
      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr && refreshed.session?.access_token) {
        return refreshed.session.access_token;
      }
    }

    return session.access_token ?? null;
  } catch {
    return null;
  }
}
