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
  children,
}: LayoutProps) {
  const [canInstallApp, setCanInstallApp] = useState(() => canPromptNativeInstall());
  const [pConfig, setPConfig] = useState<PersonalizationConfig>(() =>
    loadPersonalizationConfig(),
  );
  const [bgMediaTick, setBgMediaTick] = useState(0);
  const [bgObjectUrl, setBgObjectUrl] = useState<string | null>(null);
  const [legacyDomainBannerDismissed, setLegacyDomainBannerDismissed] = useState(false);
  const isLegacyStudyTrackDomain =
    typeof window !== 'undefined' &&
    window.location.hostname.toLowerCase() === 'ou-studytrack.vercel.app';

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

  const handleQuickInstall = () => {
    void triggerNativePwaInstall();
  };

  return (
    <div className="ou-app-shell relative isolate min-h-dvh bg-slate-950 text-slate-100 flex flex-col md:flex-row">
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

      {/* Mobile Header (Android & iPhone) */}
      <header
        className="md:hidden sticky top-0 z-30 safe-top bg-slate-950/90 backdrop-blur-xl border-b border-slate-800/80"
        style={
          seasonalTheme
            ? { borderBottomColor: `${seasonalTheme.accentHex}45` }
            : undefined
        }
      >
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChangeTab('dashboard')}
            aria-label="Về trang Tổng quan OUMate"
            className="flex items-center gap-2.5 text-left rounded-xl p-1 -m-1 active:scale-95 transition cursor-pointer min-w-0"
          >
            <div className="relative w-9 h-9 shrink-0">
              <OumateLogo className="w-full h-full block" />
              <SeasonalLogoBadge theme={seasonalTheme ?? null} />
            </div>
            <div className="flex flex-col justify-center min-w-0">
              <h1 className="font-extrabold text-base tracking-tight text-white leading-none truncate">
                OUMate
              </h1>
              <span
                className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium leading-none truncate ${
                  syncError && isOnline
                    ? 'text-rose-400'
                    : isOnline
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                }`}
              >
                {isOnline ? <Wifi className="w-3 h-3 shrink-0" /> : <CloudOff className="w-3 h-3 shrink-0" />}
                <span className="truncate">
                  {syncError && isOnline ? 'Lỗi sync' : isOnline ? 'Online' : 'Offline'}
                  {dirtyCount > 0 ? ` (${dirtyCount})` : ''}
                </span>
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1 sm:gap-1.5">
            {canInstallApp && (
              <button
                type="button"
                onClick={handleQuickInstall}
                aria-label="Cài đặt ứng dụng OUMate"
                className="inline-flex items-center gap-1 px-2 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold active:scale-95 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Cài</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Mở Trung tâm Thông báo"
              className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-900 border border-slate-800 text-slate-300 active:scale-95 cursor-pointer"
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
                className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-slate-900 border border-slate-800 text-slate-300 active:scale-95 disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin text-sky-400' : ''}`} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                aria-label="Đăng nhập tài khoản OUMate"
                className="min-h-[42px] inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold whitespace-nowrap active:scale-95 transition cursor-pointer shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>Đăng nhập</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onChangeTab('settings')}
              aria-label="Cài đặt"
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border active:scale-95 cursor-pointer ${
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

      {/* Main Content (min-w-0 prevents wide tables from stretching flex layout on 1024px Mac; NO z-index so modals never trap!) */}
      <main className="flex-1 min-w-0 md:pl-64 pb-24 md:pb-8 flex flex-col">
        <div className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
          {isLegacyStudyTrackDomain && !legacyDomainBannerDismissed && (
            <div className="mb-4 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/35 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
              <span className="leading-snug">
                OUMate đã chuyển sang địa chỉ mới{' '}
                <strong className="text-white">oumate.vercel.app</strong>. Hãy đồng bộ Cloud rồi mở địa chỉ mới để Push &amp; Góp ý chạy ổn định nhé!
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`https://oumate.vercel.app${typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'}`}
                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold whitespace-nowrap"
                >
                  Mở oumate.vercel.app
                </a>
                <button
                  type="button"
                  onClick={() => setLegacyDomainBannerDismissed(true)}
                  className="px-2 py-1 rounded-lg text-amber-300/80 hover:text-white cursor-pointer"
                >
                  Ẩn
                </button>
              </div>
            </div>
          )}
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

      {/* Mobile Bottom Nav Bar (Android Material & iPhone PWA — 5 clean primary tabs) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 safe-bottom bg-slate-900/95 backdrop-blur-xl border-t border-slate-800/90">
        <div className="grid grid-cols-5 px-1.5 py-1.5">
          {MOBILE_BOTTOM_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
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
