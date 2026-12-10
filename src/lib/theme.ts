import type { ThemeMode } from '../types/models';

const STORAGE_KEY = 'ou-track-theme';

export function getSavedThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return 'dark';
}

export function resolveEffectiveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

export function applyThemeMode(mode: ThemeMode): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'dark';
  window.localStorage.setItem(STORAGE_KEY, mode);
  const effective = resolveEffectiveTheme(mode);
  document.documentElement.dataset.theme = effective;
  document.documentElement.style.colorScheme = effective;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', effective === 'light' ? '#ffffff' : '#0f172a');
  }
  return effective;
}
