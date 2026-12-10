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
    // Use getSession() first so persisted sessions work offline and auto-refresh reliably on iPhone PWA wakeup
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) return data.session.user;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
    const { data: userData } = await supabase.auth.getUser();
    return userData.user ?? null;
  } catch {
    return null;
  }
}

export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}
