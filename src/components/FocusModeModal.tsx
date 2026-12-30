import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  CloudRain,
  Lock,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Timer,
  Unlock,
  Video,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import type { TaskItem } from '../types/models';
import {
  ambientSoundEngine,
  buildYouTubeEmbedUrl,
  extractYouTubeVideoId,
  loadFocusPreferences,
  playPomodoroCompleteChime,
  saveFocusPreferences,
  type AmbientSoundKind,
  type FocusBuddyKind,
} from '../lib/focusAudio';
import { loadPersonalizationConfig, playLocalVoice } from '../lib/personalization';
import { FocusBuddy } from './FocusBuddy';

interface FocusModeModalProps {
  open: boolean;
  task?: TaskItem | null;
  onUpdateTaskProgress?: (taskId: string, nextProgress: number) => Promise<void> | void;
  onClose: () => void;
}

const PRESET_MINUTES = [
  { label: '25p', mins: 25, isBreak: false },
  { label: '45p', mins: 45, isBreak: false },
  { label: '60p', mins: 60, isBreak: false },
  { label: '5p nghỉ', mins: 5, isBreak: true },
  { label: '15p nghỉ', mins: 15, isBreak: true },
];

const AMBIENT_CHOICES: { kind: AmbientSoundKind; label: string }[] = [
  { kind: 'off', label: 'Tắt' },
  { kind: 'rain', label: 'Mưa rơi' },
  { kind: 'brown', label: 'Brown Noise' },
  { kind: 'breeze', label: 'Gió dịu' },
];

const BUDDY_CHOICES: { kind: FocusBuddyKind; label: string }[] = [
  { kind: 'sprout', label: 'Cây mầm' },
  { kind: 'mochi', label: 'Mochi' },
  { kind: 'tomato', label: 'Cà chua' },
  { kind: 'none', label: 'Tắt' },
];

const HOLD_UNLOCK_MS = 3000;

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function canUseFullscreenApi(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement as FullscreenEl;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
}

function getIsFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDoc;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

async function enterFullscreenSafe(): Promise<void> {
  if (typeof document === 'undefined' || getIsFullscreen()) return;
  const el = document.documentElement as FullscreenEl;
  try {
    if (el.requestFullscreen) {
      await el.requestFullscreen();
    } else if (el.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
    }
  } catch {
    // Gracefully ignored on browsers that restrict fullscreen (e.g. iOS Safari non-PWA)
  }
}

async function exitFullscreenSafe(): Promise<void> {
  if (typeof document === 'undefined' || !getIsFullscreen()) return;
  const doc = document as FullscreenDoc;
  try {
    if (doc.exitFullscreen) {
      await doc.exitFullscreen();
    } else if (doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore
  }
}

export function FocusModeModal({
  open,
  task,
  onUpdateTaskProgress,
  onClose,
}: FocusModeModalProps) {
  const [prefs, setPrefs] = useState(() => loadFocusPreferences());
  const [totalSeconds, setTotalSeconds] = useState(prefs.defaultMinutes * 60);
  const [remainingSeconds, setRemainingSeconds] = useState(prefs.defaultMinutes * 60);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [distractions, setDistractions] = useState(0);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // Focus Lock: opt-in so users are never trapped unexpectedly on first launch
  const [lockEnabled, setLockEnabled] = useState(false);
  const [sessionLocked, setSessionLocked] = useState(false);
  const [lockHint, setLockHint] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(() => getIsFullscreen());
  const supportsFullscreen = canUseFullscreenApi();

  const [ytInput, setYtInput] = useState(prefs.youtubeUrl);
  const [ytActiveId, setYtActiveId] = useState<string | null>(() =>
    extractYouTubeVideoId(prefs.youtubeUrl),
  );
  const [ytError, setYtError] = useState<string | null>(null);
  const [ambientKind, setAmbientKind] = useState<AmbientSoundKind>(prefs.ambientSound);
  const [ambientVolume, setAmbientVolume] = useState<number>(prefs.ambientVolume);

  // Mobile-safe Hold-3s-to-unlock state
  const [holdPct, setHoldPct] = useState(0);
  const [holdSecLeft, setHoldSecLeft] = useState<number | null>(null);
  const holdingRef = useRef(false);
  const holdStartMsRef = useRef(0);
  const holdIntervalRef = useRef<number | null>(null);
  const lockHintTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const backGuardPushedRef = useRef(false);

  const isLocked = sessionLocked && !finished;

  const flashLockHint = useCallback((msg: string) => {
    setLockHint(msg);
    if (lockHintTimerRef.current) window.clearTimeout(lockHintTimerRef.current);
    lockHintTimerRef.current = window.setTimeout(() => {
      setLockHint(null);
      lockHintTimerRef.current = null;
    }, 3600);
  }, []);

  const clearHoldTimer = useCallback(() => {
    holdingRef.current = false;
    if (holdIntervalRef.current) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setHoldPct(0);
    setHoldSecLeft(null);
  }, []);

  const closeCleanly = useCallback(() => {
    clearHoldTimer();
    ambientSoundEngine.stop();
    setRunning(false);
    setSessionLocked(false);
    setLockHint(null);
    void exitFullscreenSafe();
    onClose();
  }, [clearHoldTimer, onClose]);

  // Reset state cleanly when modal opens/closes
  useEffect(() => {
    if (!open) {
      clearHoldTimer();
      ambientSoundEngine.stop();
      void wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLockActive(false);
      setRunning(false);
      setSessionLocked(false);
      setLockHint(null);
      void exitFullscreenSafe();
      return;
    }
    const fresh = loadFocusPreferences();
    setPrefs(fresh);
    setTotalSeconds(fresh.defaultMinutes * 60);
    setRemainingSeconds(fresh.defaultMinutes * 60);
    setRunning(false);
    setFinished(false);
    setSessionLocked(false);
    setLockHint(null);
    setDistractions(0);
    setYtInput(fresh.youtubeUrl);
    setYtActiveId(extractYouTubeVideoId(fresh.youtubeUrl));
    setAmbientKind(fresh.ambientSound);
    setAmbientVolume(fresh.ambientVolume);
    setIsFullscreen(getIsFullscreen());
  }, [open, task?.id, clearHoldTimer]);

  // Sync fullscreen state with browser events
  useEffect(() => {
    if (!open) return;
    const onFsChange = () => setIsFullscreen(getIsFullscreen());
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [open]);

  // Android Back-button / swipe-back guard while Focus Lock is active
  useEffect(() => {
    if (!open || !isLocked) {
      backGuardPushedRef.current = false;
      return;
    }
    const pushGuard = () => {
      try {
        const curState = (window.history.state as Record<string, unknown> | null) ?? {};
        window.history.pushState({ ...curState, ouFocusLock: true }, '', window.location.href);
        backGuardPushedRef.current = true;
      } catch {
        // Ignore restricted history contexts
      }
    };
    if (!backGuardPushedRef.current) {
      pushGuard();
    }
    const onPopState = () => {
      pushGuard();
      flashLockHint('Đang bật Khóa tập trung — nhấn giữ nút "Giữ 3s để thoát" đủ 3 giây để mở khóa!');
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [open, isLocked, flashLockHint]);

  // Countdown tick
  useEffect(() => {
    if (!open || !running) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setRunning(false);
          setFinished(true);
          setSessionLocked(false);
          ambientSoundEngine.stop();
          playPomodoroCompleteChime();
          const pCfg = loadPersonalizationConfig();
          if (pCfg.companionEnabled && pCfg.autoPlayDoneVoice) {
            void playLocalVoice('voice_done');
          }
          const updated = saveFocusPreferences({
            completedSessions: loadFocusPreferences().completedSessions + 1,
          });
          setPrefs(updated);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, running]);

  // Keep screen awake with Screen Wake Lock API while timer is running
  useEffect(() => {
    if (!open || !running) {
      void wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLockActive(false);
      return;
    }
    let cancelled = false;
    const requestWake = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        };
        if (nav.wakeLock?.request) {
          const sentinel = await nav.wakeLock.request('screen');
          if (cancelled) {
            await sentinel.release();
          } else {
            wakeLockRef.current = sentinel;
            setWakeLockActive(true);
          }
        }
      } catch {
        setWakeLockActive(false);
      }
    };
    void requestWake();

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setDistractions((n) => n + 1);
      } else if (document.visibilityState === 'visible') {
        void requestWake();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [open, running]);

  useEffect(
    () => () => {
      clearHoldTimer();
      if (lockHintTimerRef.current) window.clearTimeout(lockHintTimerRef.current);
    },
    [clearHoldTimer],
  );

  // Sync ambient sound loop with running state / selection
  const handleSelectAmbient = (kind: AmbientSoundKind) => {
    setAmbientKind(kind);
    saveFocusPreferences({ ambientSound: kind });
    if (kind === 'off') {
      ambientSoundEngine.stop();
    } else {
      ambientSoundEngine.start(kind, ambientVolume);
    }
  };

  const handleVolumeChange = (v: number) => {
    setAmbientVolume(v);
    saveFocusPreferences({ ambientVolume: v });
    ambientSoundEngine.setVolume(v);
  };

  const handleTogglePlay = () => {
    if (finished) {
      setRemainingSeconds(totalSeconds);
      setFinished(false);
    }
    const nextRunning = !running;
    setRunning(nextRunning);
    if (nextRunning) {
      if (lockEnabled) {
        setSessionLocked(true);
        void enterFullscreenSafe();
      }
      if (ambientKind !== 'off' && ambientSoundEngine.getActiveKind() === 'off') {
        ambientSoundEngine.start(ambientKind, ambientVolume);
      }
    } else {
      ambientSoundEngine.stop();
    }
  };

  const handleToggleFullscreen = () => {
    if (getIsFullscreen()) {
      void exitFullscreenSafe();
    } else {
      void enterFullscreenSafe();
    }
  };

  const handleSelectPreset = (mins: number) => {
    setRunning(false);
    setFinished(false);
    ambientSoundEngine.stop();
    setTotalSeconds(mins * 60);
    setRemainingSeconds(mins * 60);
    saveFocusPreferences({ defaultMinutes: mins });
  };

  const handleApplyYoutube = () => {
    setYtError(null);
    const trimmed = ytInput.trim();
    if (!trimmed) {
      setYtActiveId(null);
      saveFocusPreferences({ youtubeUrl: '' });
      return;
    }
    const vid = extractYouTubeVideoId(trimmed);
    if (!vid) {
      setYtError('Link YouTube chưa đúng (hỗ trợ youtube.com/watch?v=..., youtu.be/..., youtube.com/live/...).');
      return;
    }
    setYtActiveId(vid);
    saveFocusPreferences({ youtubeUrl: trimmed });
  };

  const handleToggleYoutubeLoop = () => {
    const next = saveFocusPreferences({ youtubeLoop: !prefs.youtubeLoop });
    setPrefs(next);
  };

  const handleSelectBuddy = (buddy: FocusBuddyKind) => {
    const next = saveFocusPreferences({ buddy });
    setPrefs(next);
  };

  // Mobile-proof Hold 3 seconds to unlock & exit (blocks iOS/Android long-press cancel + captures pointer!)
  const handleHoldPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (!isLocked) {
      closeCleanly();
      return;
    }
    if (holdingRef.current) return;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture isn't available
    }

    holdingRef.current = true;
    holdStartMsRef.current = Date.now();
    setHoldPct(2);
    setHoldSecLeft(3.0);

    if (holdIntervalRef.current) window.clearInterval(holdIntervalRef.current);
    holdIntervalRef.current = window.setInterval(() => {
      if (!holdingRef.current) return;
      const elapsed = Date.now() - holdStartMsRef.current;
      const pct = Math.min(100, Math.round((elapsed / HOLD_UNLOCK_MS) * 100));
      const leftSec = Math.max(0, Math.ceil((HOLD_UNLOCK_MS - elapsed) / 100) / 10);
      setHoldPct(pct);
      setHoldSecLeft(leftSec);
      if (elapsed >= HOLD_UNLOCK_MS) {
        closeCleanly();
      }
    }, 40);
  };

  const handleHoldPointerEnd = () => {
    if (!holdingRef.current) return;
    const elapsed = Date.now() - holdStartMsRef.current;
    clearHoldTimer();
    if (elapsed < HOLD_UNLOCK_MS && isLocked) {
      flashLockHint('Nhấn giữ chặt nút "Giữ 3s để thoát" đủ 3 giây để mở khóa và thoát!');
    }
  };

  if (!open) return null;

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const pctDone =
    totalSeconds > 0 ? Math.round(((totalSeconds - remainingSeconds) / totalSeconds) * 100) : 0;

  return createPortal(
    <div className="fixed inset-0 z-[120] bg-slate-950 text-slate-100 flex flex-col overflow-hidden safe-top safe-bottom">
      {/* Top Lock Bar */}
      <div className="shrink-0 px-3 sm:px-6 py-3 border-b border-slate-800/80 flex items-center justify-between gap-2 bg-slate-900/90 backdrop-blur">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-xl bg-sky-600/20 border border-sky-500/40 flex items-center justify-center shrink-0">
            {isLocked ? (
              <Lock className="w-4 h-4 text-emerald-400" />
            ) : (
              <Timer className="w-4 h-4 text-sky-400" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5 min-w-0">
              <span className="truncate">OUMate Focus</span>
              {isLocked && (
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/35 whitespace-nowrap shrink-0">
                  Đang khóa tập trung
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 truncate flex items-center gap-1.5">
              <span className="sm:hidden inline-flex items-center gap-1 min-w-0 truncate">
                {isLocked ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Đang khóa
                  </span>
                ) : (
                  <span className="truncate">
                    {wakeLockActive ? 'Giữ sáng • ' : ''}
                    {prefs.completedSessions} phiên
                  </span>
                )}
              </span>
              <span className="hidden sm:inline truncate">
                {wakeLockActive
                  ? 'Đã giữ sáng màn hình • Hoàn thành '
                  : 'Đã hoàn thành '}
                {prefs.completedSessions} phiên Pomodoro
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* True Fullscreen toggle button (Android Chrome, Mac, Desktop) */}
          {supportsFullscreen && (
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? 'Thu nhỏ khỏi toàn màn hình' : 'Bật toàn màn hình'}
              aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Bật toàn màn hình'}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer shrink-0"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {/* Exit button: Hold 3s while locked (stays locked even when paused!), instant when unlocked */}
          {isLocked ? (
            <button
              type="button"
              onPointerDown={handleHoldPointerDown}
              onPointerUp={handleHoldPointerEnd}
              onPointerCancel={handleHoldPointerEnd}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                WebkitTouchCallout: 'none',
                WebkitUserSelect: 'none',
                userSelect: 'none',
                touchAction: 'none',
              }}
              className="relative overflow-hidden inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-[11px] sm:text-xs font-semibold bg-slate-800 text-slate-100 border border-slate-700 select-none touch-none cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span
                className="absolute inset-y-0 left-0 bg-rose-600/80 transition-[width] duration-75"
                style={{ width: `${holdPct}%` }}
              />
              <Lock className="w-3.5 h-3.5 relative z-10 shrink-0" />
              <span className="relative z-10 font-mono">
                {holdSecLeft !== null
                  ? `Giữ ${holdSecLeft.toFixed(1)}s...`
                  : 'Giữ 3s để thoát'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={closeCleanly}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <X className="w-4 h-4" />
              Đóng
            </button>
          )}
        </div>
      </div>

      {/* Live Focus Lock Hint Banner (shown if user quick-taps exit or swipes Back on Android) */}
      {lockHint && (
        <div className="shrink-0 px-4 py-2 bg-amber-500/15 border-b border-amber-500/30 text-center text-[11.5px] font-medium text-amber-200">
          {lockHint}
        </div>
      )}

      {/* Main Focus Content (hidden scrollbar on all platforms for distraction-free focus) */}
      <div className="flex-1 overflow-y-auto no-scrollbar overscroll-contain">
        <div className="min-h-full w-full max-w-xl mx-auto px-4 sm:px-6 py-4 sm:py-5 flex flex-col justify-between gap-3.5 sm:gap-4">
        {/* Active Task Pill */}
        {task && (
          <div className="p-3 sm:p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-[10.5px] sm:text-[11px] text-sky-400 font-semibold uppercase tracking-wider">
                Đang tập trung vào Task
              </div>
              <div className="text-sm font-bold text-white truncate mt-0.5">{task.title}</div>
            </div>
            {task.courseCode && !task.courseCode.startsWith('PERSONAL:') ? (
              <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] font-bold text-sky-300 whitespace-nowrap shrink-0">
                {task.courseCode}
              </span>
            ) : task.progress > 0 ? (
              <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 font-mono text-xs font-bold text-sky-300 whitespace-nowrap shrink-0">
                {task.progress}%
              </span>
            ) : null}
          </div>
        )}

        {/* Timer Display */}
        <div className="p-4 sm:p-6 rounded-3xl bg-slate-900/85 border border-slate-800 text-center space-y-3.5 sm:space-y-4">
          {/* Duration Presets (strictly single horizontal row — never drops 15p nghỉ lonely onto row 2) */}
          <div className="flex flex-nowrap items-center justify-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar">
            {PRESET_MINUTES.map((p) => {
              const active = totalSeconds === p.mins * 60;
              return (
                <button
                  key={p.label}
                  type="button"
                  disabled={running || isLocked}
                  onClick={() => handleSelectPreset(p.mins)}
                  className={`px-2 sm:px-3 py-1 rounded-xl text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer disabled:opacity-40 ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Animated Cute Focus Buddy + Compact Single-Row Selector */}
          <div className="space-y-2">
            <FocusBuddy
              kind={prefs.buddy}
              running={running}
              finished={finished}
              progressPct={pctDone}
            />
            <div className="flex flex-nowrap items-center justify-center gap-1 overflow-x-auto no-scrollbar">
              {BUDDY_CHOICES.map((b) => {
                const active = prefs.buddy === b.kind;
                return (
                  <button
                    key={b.kind}
                    type="button"
                    onClick={() => handleSelectBuddy(b.kind)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                      active
                        ? 'bg-emerald-600/20 text-emerald-300 ring-1 ring-emerald-500/40'
                        : 'bg-slate-950/70 text-slate-400 hover:text-slate-200 border border-slate-800'
                    }`}
                  >
                    {b.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Big Clock */}
          <div className="space-y-2.5">
            <div className="text-6xl sm:text-7xl font-mono font-extrabold tracking-tight text-white">
              {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </div>
            <div className="w-full h-2 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-500"
                style={{ width: `${pctDone}%` }}
              />
            </div>
          </div>

          {/* Visible Focus Lock 3s Toggle (visible BEFORE starting so users clearly see & control it!) */}
          {!isLocked && !finished && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setLockEnabled((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                  lockEnabled
                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {lockEnabled ? (
                  <Lock className="w-3 h-3 shrink-0" />
                ) : (
                  <Unlock className="w-3 h-3 shrink-0" />
                )}
                <span>
                  Khóa tập trung (giữ 3s để thoát): {lockEnabled ? 'Bật' : 'Tắt'}
                </span>
              </button>
            </div>
          )}

          {distractions > 0 && (
            <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-300 leading-snug text-balance">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>Đã rời màn hình {distractions} lần — cố giữ tập trung nhé!</span>
            </div>
          )}

          {/* Finished Celebration + 1-tap Task Progress Boost */}
          {finished && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 space-y-2.5">
              <div className="text-sm font-bold text-emerald-300 flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Tuyệt vời! Bạn đã hoàn thành trọn phiên tập trung!
              </div>
              {task && onUpdateTaskProgress && task.progress < 100 && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.min(90, task.progress + 25);
                      void onUpdateTaskProgress(task.id, next);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
                  >
                    +25% tiến độ Task
                  </button>
                  <button
                    type="button"
                    onClick={() => void onUpdateTaskProgress(task.id, 100)}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                  >
                    Đánh dấu xong (100%)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Primary Play / Pause + Reset Controls */}
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleTogglePlay}
              className={`inline-flex items-center gap-2 px-7 py-3 rounded-2xl text-sm font-bold text-white shadow-lg transition cursor-pointer ${
                running
                  ? 'bg-amber-600 hover:bg-amber-500'
                  : 'bg-sky-600 hover:bg-sky-500'
              }`}
            >
              {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {running ? 'Tạm dừng' : finished ? 'Chạy phiên mới' : 'Bắt đầu tập trung'}
            </button>

            <button
              type="button"
              onClick={() => {
                setRunning(false);
                setFinished(false);
                ambientSoundEngine.stop();
                setRemainingSeconds(totalSeconds);
                setDistractions(0);
              }}
              title="Đặt lại đồng hồ"
              className="p-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Audio Lounge: Offline Ambient Sound Loop + YouTube Relaxing Music Player */}
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
          {/* 1. Offline Ambient Sound Loop */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Music className="w-4 h-4 text-indigo-400" />
                Âm thanh nền lặp lại (Sound Loop • 100% Offline)
              </span>
              {ambientKind !== 'off' && (
                <div className="flex items-center gap-1.5 w-28">
                  <Volume2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={ambientVolume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    className="w-full progress-slider cursor-pointer"
                    aria-label="Âm lượng âm thanh nền"
                  />
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {AMBIENT_CHOICES.map((ch) => {
                const active = ambientKind === ch.kind;
                return (
                  <button
                    key={ch.kind}
                    type="button"
                    onClick={() => handleSelectAmbient(ch.kind)}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 sm:py-1.5 px-2.5 rounded-xl text-xs sm:text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {ch.kind === 'off' ? (
                      <VolumeX className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                    ) : ch.kind === 'rain' ? (
                      <CloudRain className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                    ) : (
                      <Wind className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                    )}
                    <span>{ch.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. YouTube Music / Lofi Paste & Loop Embed */}
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5 min-w-0">
                <Video className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="truncate">Nhạc YouTube (Lofi / Study)</span>
              </span>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 whitespace-nowrap shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.youtubeLoop}
                  onChange={handleToggleYoutubeLoop}
                  className="rounded accent-rose-600"
                />
                Lặp lại (Loop)
              </label>
            </div>

            <div className="flex gap-2">
              <input
                type="url"
                value={ytInput}
                onChange={(e) => setYtInput(e.target.value)}
                placeholder="Dán link YouTube (VD: https://youtu.be/jfKfPfyJRdk)"
                className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={handleApplyYoutube}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer shrink-0"
              >
                Phát
              </button>
            </div>

            {ytError && (
              <p className="text-[11px] text-rose-300 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {ytError}
              </p>
            )}

            {ytActiveId && (
              <div className="rounded-xl overflow-hidden border border-slate-800 bg-black aspect-video max-h-48 w-full">
                <iframe
                  key={`${ytActiveId}-${prefs.youtubeLoop}`}
                  src={buildYouTubeEmbedUrl(ytActiveId, prefs.youtubeLoop)}
                  title="OUMate Focus YouTube Music"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            )}
          </div>
        </div>

        {/* Helpful OS Lock Tip */}
        <p className="text-[10.5px] text-slate-500 text-center leading-relaxed pb-1">
          Mẹo khóa cứng cả nút Home ngoài trình duyệt: Trên <strong>iPhone</strong> bật <em>Cài đặt → Trợ năng → Truy cập được hướng dẫn</em>; trên <strong>Android</strong> bật <em>Ghim ứng dụng (App Pinning)</em>.
        </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
