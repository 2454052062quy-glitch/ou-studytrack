import { useEffect, useState, type ReactNode } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  CloudOff,
  Download,
  GraduationCap,
  LayoutDashboard,
  LogIn,
  MessageSquarePlus,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  Wifi,
} from 'lucide-react';
import {
  canPromptNativeInstall,
  subscribePwaInstall,
  triggerNativePwaInstall,
} from '../lib/pwaInstall';
import {
  getLocalMediaBlob,
  loadPersonalizationConfig,
  subscribeLocalMedia,
  subscribePersonalization,
  type PersonalizationConfig,
} from '../lib/personalization';
import type { SeasonalThemeSpec } from '../lib/seasonalTheme';
import { OumateLogo } from './OumateLogo';
import { SeasonalLogoBadge } from './SeasonalOverlay';

export type NavTab = 'dashboard' | 'schedule' | 'tasks' | 'grades' | 'drl' | 'settings';

interface LayoutProps {
  activeTab: NavTab;
  onChangeTab: (tab: NavTab) => void;
  effectiveTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  seasonalTheme?: SeasonalThemeSpec | null;
  isOnline: boolean;
  isLoggedIn: boolean;
  isSyncing: boolean;
  syncError?: string | null;
  dirtyCount: number;
  urgentCount: number;
  unreadNotifCount: number;
  onOpenNotifications: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onOpenGuide: () => void;
  onOpenFeedback: () => void;
  onSyncNow: () => void;
  topBanner?: ReactNode;
  children: ReactNode;
}

const SIDEBAR_ITEMS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Hôm nay', icon: LayoutDashboard },
  { id: 'schedule', label: 'Lịch học (TKB)', icon: CalendarDays },
  { id: 'tasks', label: 'Deadlines & Công việc', icon: CheckSquare },
  { id: 'grades', label: 'Bảng điểm & GPA', icon: GraduationCap },
  { id: 'drl', label: 'Điểm rèn luyện', icon: Award },
  { id: 'settings', label: 'Cài đặt & Sync', icon: Settings },
];

const MOBILE_BOTTOM_ITEMS: { id: NavTab; shortLabel: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', shortLabel: 'Hôm nay', icon: LayoutDashboard },
  { id: 'schedule', shortLabel: 'Lịch học', icon: CalendarDays },
  { id: 'tasks', shortLabel: 'Công việc', icon: CheckSquare },
  { id: 'grades', shortLabel: 'GPA', icon: GraduationCap },
  { id: 'drl', shortLabel: 'ĐRL', icon: Award },
];

export function Layout({
  activeTab,
  onChangeTab,
  effectiveTheme,
  onToggleTheme,
  seasonalTheme,
  isOnline,
  isLoggedIn,
  isSyncing,
  syncError,
  dirtyCount,
  urgentCount,
  unreadNotifCount,
  onOpenNotifications,
  onOpenAuth,
  onOpenGuide,
  onOpenFeedback,
  onSyncNow,
  topBanner,
  children,
}: LayoutProps) {
  const [canInstallApp, setCanInstallApp] = useState(() => canPromptNativeInstall());
  const [pConfig, setPConfig] = useState<PersonalizationConfig>(() =>
    loadPersonalizationConfig(),
  );
  const [bgMediaTick, setBgMediaTick] = useState(0);
  const [bgObjectUrl, setBgObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    return subscribePwaInstall(() => {
      setCanInstallApp(canPromptNativeInstall());
    });
  }, []);

  useEffect(() => {
    const unsubCfg = subscribePersonalization((next) => setPConfig(next));
    const unsubMedia = subscribeLocalMedia((key) => {
      if (key === 'bg_image' || key === 'all') {
        setBgMediaTick((n) => n + 1);
      }
    });
    return () => {
      unsubCfg();
      unsubMedia();
    };
  }, []);

  useEffect(() => {
    if (!pConfig.bgEnabled) {
      setBgObjectUrl(null);
      return;
    }
    let cancelled = false;
    let createdUrl: string | null = null;

    void getLocalMediaBlob('bg_image')
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setBgObjectUrl(null);
          return;
        }
        createdUrl = URL.createObjectURL(blob);
        setBgObjectUrl(createdUrl);
      })
      .catch(() => {
        if (!cancelled) setBgObjectUrl(null);
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [pConfig.bgEnabled, pConfig.bgVersion, bgMediaTick]);

  const hasCustomBg = Boolean(pConfig.bgEnabled && bgObjectUrl);

  useEffect(() => {
    const root = document.documentElement;
    if (hasCustomBg) {
      root.dataset.customBg = pConfig.bgGlassCards ? 'glass' : 'solid';
    } else {
      delete root.dataset.customBg;
    }
    return () => {
      delete root.dataset.customBg;
    };
  }, [hasCustomBg, pConfig.bgGlassCards]);

  // iOS Safari / PWA guard: when dismissing the software keyboard after focusing an input,
  // WebKit can leave window.scrollY > 0 even when html/body are overflow:hidden; snap back cleanly.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let timer: number | null = null;
    const resetWindowScrollIfMobile = () => {
      if (window.innerWidth >= 768) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const active = document.activeElement;
        const isInputFocused =
          active instanceof HTMLElement &&
          (active.tagName === 'INPUT' ||
            active.tagName === 'TEXTAREA' ||
            active.tagName === 'SELECT' ||
            active.isContentEditable);
        if (!isInputFocused && (window.scrollY !== 0 || window.scrollX !== 0)) {
          window.scrollTo(0, 0);
        }
      }, 80);
    };
    window.addEventListener('focusout', resetWindowScrollIfMobile);
    window.addEventListener('orientationchange', resetWindowScrollIfMobile);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('focusout', resetWindowScrollIfMobile);
      window.removeEventListener('orientationchange', resetWindowScrollIfMobile);
    };
  }, []);

  const handleQuickInstall = () => {
    void triggerNativePwaInstall();
  };

  return (
    <div className="ou-app-shell max-md:fixed max-md:inset-0 max-md:overflow-hidden md:relative md:min-h-svh isolate bg-slate-950 text-slate-100 flex flex-col md:flex-row">
      {/* Optional Custom Wallpaper Layer (100% opt-in, stored locally in IndexedDB) */}
      {hasCustomBg && bgObjectUrl && (
        <div
          key={`bg-wrap-${pConfig.bgVersion}-${bgObjectUrl}`}
          aria-hidden="true"
          className="fixed inset-0 -z-10 pointer-events-none overflow-hidden"
        >
          <img
            key={`bg-img-${pConfig.bgVersion}-${bgObjectUrl}`}
            src={bgObjectUrl}
            alt=""
            className="w-full h-full object-cover"
            style={{
              objectPosition:
                pConfig.bgPosition === 'top'
                  ? 'center top'
                  : pConfig.bgPosition === 'bottom'
                    ? 'center bottom'
                    : 'center center',
              filter: pConfig.bgBlur > 0 ? `blur(${pConfig.bgBlur}px)` : undefined,
              transform: pConfig.bgBlur > 0 ? 'scale(1.04)' : undefined,
            }}
          />
          <div
            className="absolute inset-0 transition-opacity duration-200"
            style={{
              backgroundColor:
                effectiveTheme === 'light' ? 'rgba(241, 245, 249, 1)' : 'rgba(2, 6, 23, 1)',
              opacity: pConfig.bgOverlayOpacity / 100,
            }}
          />
        </div>
      )}

      {/* Desktop Sidebar (Mac) */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:fixed md:inset-y-0 z-20 border-r border-slate-800/80 bg-slate-900/70 backdrop-blur-xl">
        <div
          className="p-5 flex items-center justify-between gap-2 border-b border-slate-800/70"
          style={
            seasonalTheme
              ? { borderBottomColor: `${seasonalTheme.accentHex}45` }
              : undefined
          }
        >
          <button
            type="button"
            onClick={() => onChangeTab('dashboard')}
            title="Về trang Tổng quan hôm nay"
            aria-label="Về trang Tổng quan OUMate"
            className="flex items-center gap-3 min-w-0 text-left rounded-xl p-1 -m-1 hover:bg-slate-800/50 active:scale-95 transition cursor-pointer"
          >
            <div className="relative w-10 h-10 shrink-0">
              <OumateLogo className="w-full h-full block" />
              <SeasonalLogoBadge theme={seasonalTheme ?? null} />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-base tracking-tight text-white truncate">
                OUMate
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                {seasonalTheme ? `${seasonalTheme.emoji} ${seasonalTheme.shortLabel}` : 'Trợ lý sinh viên OU'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={effectiveTheme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
            aria-label="Đổi giao diện Sáng / Tối"
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/70 transition cursor-pointer shrink-0"
          >
            {effectiveTheme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-400" />
            )}
          </button>
        </div>

        {/* Desktop Notification Center Quick Trigger */}
        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={onOpenNotifications}
            title="Trung tâm Thông báo (Deadline, Lịch học & Thời tiết)"
            aria-label="Mở Trung tâm Thông báo"
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium bg-slate-950/70 hover:bg-slate-800/70 text-slate-200 border border-slate-800 transition cursor-pointer"
          >
            <span className="flex items-center gap-3">
              <Bell className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Thông báo</span>
            </span>
            {unreadNotifCount > 0 ? (
              <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-rose-500 text-white">
                {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
              </span>
            ) : (
              <span className="text-[11px] text-slate-500">Trống</span>
            )}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.id === 'tasks' && urgentCount > 0 && (
                  <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40">
                    {urgentCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/70 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                isOnline ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <CloudOff className="w-3.5 h-3.5" />}
              {isOnline ? 'Trực tuyến' : 'Chế độ Offline'}
            </span>
            {dirtyCount > 0 && (
              <span className="text-slate-400">{dirtyCount} chờ sync</span>
            )}
          </div>
          {syncError && isOnline && (
            <p className="text-[11px] text-rose-400 leading-snug" role="status">
              Lỗi đồng bộ: {syncError}
            </p>
          )}
          {isLoggedIn ? (
            <button
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing || !isOnline}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700/80 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Đang đồng bộ...' : 'Đồng bộ Cloud ngay'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-sm transition cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              Đăng nhập / Đăng ký
            </button>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onOpenGuide}
              className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-xl text-[11px] font-medium bg-slate-950/60 hover:bg-slate-800/80 text-slate-300 border border-slate-800 whitespace-nowrap transition cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              Hướng dẫn
            </button>
            <button
              type="button"
              onClick={onOpenFeedback}
              className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-xl text-[11px] font-medium bg-slate-950/60 hover:bg-slate-800/80 text-slate-300 border border-slate-800 whitespace-nowrap transition cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              Góp ý
            </button>
          </div>
          {canInstallApp && (
            <button
              type="button"
              onClick={handleQuickInstall}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Cài App lên máy
            </button>
          )}
          <div className="pt-1 text-center text-[10.5px] text-slate-500 leading-snug">
            Phát triển bởi <span className="font-semibold text-slate-400">Nhan Pham</span>
          </div>
        </div>
      </aside>

      {/* Mobile Header (Android & iPhone — flex shrink-0 top bar inside locked shell, never scrolls away!) */}
      <header
        className="md:hidden shrink-0 z-30 safe-top bg-slate-950/95 backdrop-blur-md border-b border-slate-800/80"
        style={
          seasonalTheme
            ? { borderBottomColor: `${seasonalTheme.accentHex}45` }
            : undefined
        }
      >
        <div className="px-2.5 sm:px-3.5 py-2 flex items-center justify-between gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onChangeTab('dashboard')}
            aria-label="Về trang Tổng quan OUMate"
            className="flex items-center gap-2 text-left rounded-xl p-0.5 -m-0.5 active:scale-95 transition cursor-pointer shrink-0"
          >
            <div className="relative w-8 h-8 sm:w-9 sm:h-9 shrink-0">
              <OumateLogo className="w-full h-full block" />
              <SeasonalLogoBadge theme={seasonalTheme ?? null} />
            </div>
            <div className="flex flex-col justify-center">
              <h1 className="font-extrabold text-[15px] sm:text-base tracking-tight text-white leading-none whitespace-nowrap">
                OUMate
              </h1>
              <span
                className={`mt-1 inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-medium leading-none whitespace-nowrap ${
                  syncError && isOnline
                    ? 'text-rose-400'
                    : isOnline
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                }`}
              >
                {isOnline ? <Wifi className="w-3 h-3 shrink-0" /> : <CloudOff className="w-3 h-3 shrink-0" />}
                <span>
                  {syncError && isOnline ? 'Lỗi sync' : isOnline ? 'Online' : 'Offline'}
                  {dirtyCount > 0 ? ` (${dirtyCount})` : ''}
                </span>
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {canInstallApp && (
              <button
                type="button"
                onClick={handleQuickInstall}
                aria-label="Cài đặt ứng dụng OUMate"
                className="min-w-[36px] min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold active:scale-95 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden min-[400px]:inline">Cài</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Mở Trung tâm Thông báo"
              className="relative min-w-[38px] min-h-[38px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl bg-slate-900 border border-slate-800 text-slate-300 active:scale-95 cursor-pointer"
            >
              <Bell className="w-4 h-4 text-sky-400" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 flex items-center justify-center text-[10px] font-bold rounded-full bg-rose-500 text-white">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>
            {isLoggedIn ? (
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncing || !isOnline}
                aria-label="Đồng bộ Cloud"
                className="min-w-[38px] min-h-[38px] sm:min-w-[42px] sm:min-h-[42px] flex items-center justify-center rounded-xl bg-slate-900 border border-slate-800 text-slate-300 active:scale-95 disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin text-sky-400' : ''}`} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                aria-label="Đăng nhập tài khoản OUMate"
                title="Đăng nhập tài khoản OUMate"
                className="min-w-[38px] min-h-[38px] sm:min-h-[42px] inline-flex items-center justify-center gap-1 px-2 min-[380px]:px-2.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold whitespace-nowrap active:scale-95 transition cursor-pointer shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden min-[380px]:inline">Đăng nhập</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onChangeTab('settings')}
              aria-label="Cài đặt"
              className={`min-w-[38px] min-h-[38px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center rounded-xl border active:scale-95 cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                  : 'bg-slate-900 border-slate-800 text-slate-300'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content: dedicated vertical scroll pane on mobile (<768px) strictly between Header & Bottom Nav; normal document flow on desktop */}
      <main
        id="ou-main-scroll"
        className="flex-1 min-w-0 min-h-0 max-md:overflow-y-auto max-md:overflow-x-hidden ou-mobile-main-scroll md:pl-64 flex flex-col"
      >
        <div className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-4 pb-6 sm:py-7 md:pb-8">
          {topBanner && <div className="mb-3 space-y-2">{topBanner}</div>}
          {children}
          <footer className="md:hidden mt-8 pt-4 border-t border-slate-800/60 text-center text-[11px] text-slate-500">
            Ứng dụng được phát triển bởi{' '}
            <span className="font-semibold text-slate-400">Nhan Pham</span>
            {' • '}
            <button
              type="button"
              onClick={onOpenFeedback}
              className="font-semibold text-sky-400 hover:underline cursor-pointer"
            >
              Góp ý
            </button>
          </footer>
        </div>
      </main>

      {/* Mobile Bottom Nav Bar: flex shrink-0 sibling BELOW scrolling <main> — structurally impossible to float mid-screen on iOS PWA! */}
      <nav className="md:hidden shrink-0 z-30 safe-bottom bg-slate-900/95 backdrop-blur-md border-t border-slate-800/90">
        <div className="grid grid-cols-5 px-1.5 py-1.5">
          {MOBILE_BOTTOM_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (active) {
                    const mainEl = document.getElementById('ou-main-scroll');
                    if (mainEl) mainEl.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                  onChangeTab(item.id);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1 min-h-[52px] rounded-2xl text-[10.5px] font-medium active:scale-95 transition select-none cursor-pointer ${
                  active ? 'text-sky-400 font-semibold' : 'text-slate-400'
                }`}
              >
                <div
                  className={`relative px-3 py-1 rounded-full transition-colors ${
                    active ? 'bg-sky-500/15' : ''
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {item.id === 'tasks' && urgentCount > 0 && (
                    <span className="absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 flex items-center justify-center text-[10px] font-bold rounded-full bg-rose-500 text-white">
                      {urgentCount}
                    </span>
                  )}
                </div>
                <span className="leading-tight">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
