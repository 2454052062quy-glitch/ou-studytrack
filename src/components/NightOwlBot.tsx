import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { ClassSession, TaskItem } from '../types/models';
import {
  dismissNightOwlForNight,
  isMascotUEnabled,
  isNightOwlDismissedForNight,
  loadNightOwlSnoozeUntil,
  resolveMascotUNightPrompt,
  saveNightOwlSnoozeUntil,
  subscribeMascotUEnabled,
  type MascotUMood,
} from '../lib/nightOwlBot';
import { MascotUSvg } from './MascotUSvg';

interface NightOwlBotProps {
  sessions: ClassSession[];
  tasks: TaskItem[];
  now: Date;
  suppressed?: boolean;
  /** Optional manual preview hour (22, 23, 0, 1, 2, 3) triggered from Settings */
  manualPreviewHour?: number | null;
  onEndManualPreview?: () => void;
}

const SNOOZE_MS = 5 * 60_000; // "5 phút nữa"

const PREVIEW_HOURS = new Set([22, 23, 0, 1, 2, 3]);
const PREVIEW_MOODS = new Set<MascotUMood>([
  'rubbing',
  'yawning',
  'nodding',
  'dozing',
  'blanket',
  'startled',
  'happy',
]);

function readUrlPreviewConfig(): { active: boolean; hour: number; mood: MascotUMood | null } {
  if (typeof window === 'undefined') return { active: false, hour: 23, mood: null };
  const params = new URLSearchParams(window.location.search);
  const p = params.get('preview');
  if (p !== 'nightbot' && p !== 'u') return { active: false, hour: 23, mood: null };
  const hRaw = params.get('hour');
  const parsedH = hRaw !== null ? Number(hRaw) : 23;
  const hour = Number.isInteger(parsedH) && PREVIEW_HOURS.has(parsedH) ? parsedH : 23;
  const mRaw = params.get('mood') as MascotUMood | null;
  const mood = mRaw && PREVIEW_MOODS.has(mRaw) ? mRaw : null;
  return { active: true, hour, mood };
}

export function NightOwlBot({
  sessions,
  tasks,
  now,
  suppressed = false,
  manualPreviewHour = null,
  onEndManualPreview,
}: NightOwlBotProps) {
  const urlPreview = useMemo(() => readUrlPreviewConfig(), []);
  const isPreview = urlPreview.active || manualPreviewHour !== null;

  const [enabled, setEnabled] = useState<boolean>(() => isMascotUEnabled());
  useEffect(() => subscribeMascotUEnabled(setEnabled), []);

  const effectiveNow = useMemo(() => {
    if (!isPreview) return now;
    const h = manualPreviewHour !== null ? manualPreviewHour : urlPreview.hour;
    const d = new Date(now.getTime());
    d.setHours(h, 25, 0, 0);
    return d;
  }, [isPreview, manualPreviewHour, urlPreview.hour, now]);

  const prompt = useMemo(
    () => resolveMascotUNightPrompt(effectiveNow, sessions, tasks),
    [effectiveNow, sessions, tasks],
  );

  const [dismissedNight, setDismissedNight] = useState<string | null>(() => {
    if (isPreview) return null;
    const p = resolveMascotUNightPrompt(effectiveNow, sessions, tasks);
    return p && isNightOwlDismissedForNight(p.nightKey) ? p.nightKey : null;
  });

  const [snoozedUntil, setSnoozedUntil] = useState<number>(() =>
    isPreview ? 0 : loadNightOwlSnoozeUntil(),
  );
  const [previewHidden, setPreviewHidden] = useState(false);
  const [readyToPeek, setReadyToPeek] = useState<boolean>(isPreview);
  const [farewell, setFarewell] = useState<'sleep' | 'snooze' | null>(null);
  const [closing, setClosing] = useState(false);
  const [overrideMood, setOverrideMood] = useState<MascotUMood | null>(urlPreview.mood);
  const [overrideMsg, setOverrideMsg] = useState<string | null>(null);

  // Drag offset (delta from default bottom-right anchor, clamped to viewport safe zone)
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const containerRef = useRef<HTMLElement | null>(null);
  const startleTimerRef = useRef<number | null>(null);
  const snoozeTimerRef = useRef<number | null>(null);
  const farewellTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearFarewellTimers = () => {
    if (farewellTimerRef.current) {
      window.clearTimeout(farewellTimerRef.current);
      farewellTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  // Sync manual preview changes cleanly
  useEffect(() => {
    if (manualPreviewHour !== null) {
      clearFarewellTimers();
      setPreviewHidden(false);
      setReadyToPeek(true);
      setFarewell(null);
      setClosing(false);
      setOverrideMood(null);
      setOverrideMsg(null);
      setSnoozedUntil(0);
    }
  }, [manualPreviewHour]);

  useEffect(() => {
    return () => {
      if (startleTimerRef.current) window.clearTimeout(startleTimerRef.current);
      if (snoozeTimerRef.current) window.clearTimeout(snoozeTimerRef.current);
      clearFarewellTimers();
    };
  }, []);

  const isDismissed = Boolean(
    !isPreview &&
      prompt &&
      (dismissedNight === prompt.nightKey || isNightOwlDismissedForNight(prompt.nightKey)),
  );
  const snoozeRemainingMs = Math.max(0, snoozedUntil - Date.now());
  const isSnoozed = snoozeRemainingMs > 0;

  // Schedule wake-up timer automatically if a persisted or active 5-minute snooze is ticking
  useEffect(() => {
    if (!isSnoozed) return;
    if (snoozeTimerRef.current) window.clearTimeout(snoozeTimerRef.current);
    snoozeTimerRef.current = window.setTimeout(() => {
      setSnoozedUntil(0);
      if (!isPreview) saveNightOwlSnoozeUntil(0);
      setPreviewHidden(false);
      setReadyToPeek(true);
    }, snoozeRemainingMs + 50);
    return () => {
      if (snoozeTimerRef.current) {
        window.clearTimeout(snoozeTimerRef.current);
        snoozeTimerRef.current = null;
      }
    };
  }, [isSnoozed, snoozeRemainingMs, isPreview]);

  useEffect(() => {
    if (
      !prompt ||
      isDismissed ||
      isSnoozed ||
      previewHidden ||
      suppressed ||
      (!enabled && !isPreview)
    ) {
      setReadyToPeek(false);
      return;
    }
    if (isPreview) {
      setReadyToPeek(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setReadyToPeek(true);
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [prompt, isDismissed, isSnoozed, previewHidden, suppressed, enabled, isPreview]);

  if (
    !prompt ||
    isDismissed ||
    isSnoozed ||
    previewHidden ||
    suppressed ||
    (!enabled && !isPreview) ||
    !readyToPeek
  ) {
    return null;
  }

  const activeMood: MascotUMood = overrideMood ?? prompt.mood;
  const activeMessage = overrideMsg ?? prompt.message;

  const isResponding = farewell !== null || closing;

  const triggerStartle = () => {
    if (isResponding) return;
    if (startleTimerRef.current) window.clearTimeout(startleTimerRef.current);
    setOverrideMood('startled');
    setOverrideMsg(prompt.startledMessage);
    startleTimerRef.current = window.setTimeout(() => {
      setOverrideMood(null);
      setOverrideMsg(null);
      startleTimerRef.current = null;
    }, 2800);
  };

  const handleSleepNow = () => {
    if (isResponding) return;
    if (startleTimerRef.current) window.clearTimeout(startleTimerRef.current);
    if (snoozeTimerRef.current) window.clearTimeout(snoozeTimerRef.current);
    clearFarewellTimers();
    setFarewell('sleep');
    setOverrideMood('happy');
    setOverrideMsg('Ngủ ngon nha! Mai gặp lại 🌙');
    farewellTimerRef.current = window.setTimeout(() => {
      farewellTimerRef.current = null;
      setClosing(true);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        if (manualPreviewHour !== null) {
          onEndManualPreview?.();
        } else if (urlPreview.active) {
          setPreviewHidden(true);
        } else {
          dismissNightOwlForNight(prompt.nightKey);
          setDismissedNight(prompt.nightKey);
        }
        setFarewell(null);
        setClosing(false);
        setOverrideMood(null);
        setOverrideMsg(null);
        setDragOffset({ x: 0, y: 0 });
      }, 320);
    }, 850);
  };

  const handleSnoozeFiveMinutes = () => {
    if (isResponding) return;
    if (startleTimerRef.current) window.clearTimeout(startleTimerRef.current);
    clearFarewellTimers();
    setFarewell('snooze');
    setOverrideMood('nodding');
    setOverrideMsg('Hứa 5 phút thôi đó nha… 🥱');
    farewellTimerRef.current = window.setTimeout(() => {
      farewellTimerRef.current = null;
      setClosing(true);
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        const wakeAt = Date.now() + SNOOZE_MS;
        if (!isPreview) {
          saveNightOwlSnoozeUntil(wakeAt);
        }
        setSnoozedUntil(wakeAt);
        setReadyToPeek(false);
        setFarewell(null);
        setClosing(false);
        setOverrideMood(null);
        setOverrideMsg(null);
        setDragOffset({ x: 0, y: 0 });
        if (manualPreviewHour !== null) {
          onEndManualPreview?.();
        }
      }, 320);
    }, 850);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Let buttons inside the speech bubble handle clicks directly without triggering drag
    if ((e.target as HTMLElement).closest('button[data-u-action="true"]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: dragOffset.x,
      originY: dragOffset.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startClientX;
    const dy = e.clientY - d.startClientY;
    if (!d.moved && Math.hypot(dx, dy) >= 6) {
      d.moved = true;
      setIsDragging(true);
    }
    if (!d.moved) return;

    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    const elW = containerRef.current?.offsetWidth ?? 280;
    const elH = containerRef.current?.offsetHeight ?? 95;

    // Clamp cleanly inside safe viewport (never goes below mobile bottom nav or off top/left/right)
    const minX = -(vw - elW - 14);
    const maxX = 4;
    const minY = -(vh - elH - 160);
    const maxY = 0;

    setDragOffset({
      x: Math.min(maxX, Math.max(minX, d.originX + dx)),
      y: Math.min(maxY, Math.max(minY, d.originY + dy)),
    });
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const wasDrag = d.moved;
    dragRef.current = null;
    setIsDragging(false);
    if (!wasDrag) {
      triggerStartle();
    }
  };

  return (
    <aside
      ref={containerRef}
      aria-label="Ú — Linh vật OUMate nhắc ngủ sớm"
      style={{
        transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
      }}
      className={`fixed right-2 md:right-5 bottom-[calc(66px+max(env(safe-area-inset-bottom,0px),4px))] md:bottom-5 z-[75] max-w-[calc(100vw-1rem)] pointer-events-none ${
        isDragging ? '' : 'transition-transform duration-200 ease-out'
      }`}
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        title="Chạm để đánh thức Ú hoặc kéo để di chuyển"
        className={`pointer-events-auto flex items-end gap-2.5 touch-none select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${closing ? 'ou-u-fly-out' : 'ou-nightbot-peek'}`}
      >
        {/* Cozy Conversational Speech Bubble */}
        <div className="ou-u-bubble relative z-20 mb-2 max-w-[206px] sm:max-w-[234px] px-3 py-2.5 rounded-[18px] rounded-br-[6px] bg-[#162332] border border-[#2C5270]/70 shadow-[0_12px_30px_rgba(2,6,23,0.45)] space-y-2">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold tracking-tight text-[#A99BEF]">
                Ú
              </span>
              <span className="text-[10px] text-slate-400">
                • OUMate
              </span>
            </div>
            <p className="text-[12px] sm:text-[12.5px] text-[#F1F6FC] leading-snug font-medium">
              {activeMessage}
            </p>
          </div>

          {/* Two compact, calm pill actions — hidden immediately once user responds so only Ú's reply shows */}
          {!isResponding && (
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                data-u-action="true"
                onClick={handleSleepNow}
                className="ou-u-btn-sleep px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#245477] hover:bg-[#2C658F] text-[#EAF4FF] whitespace-nowrap transition cursor-pointer"
              >
                Ngủ đây
              </button>
              <button
                type="button"
                data-u-action="true"
                onClick={handleSnoozeFiveMinutes}
                className="ou-u-btn-snooze px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-800/80 hover:bg-slate-700/90 text-slate-300 border border-slate-700/70 whitespace-nowrap transition cursor-pointer"
              >
                5 phút nữa
              </button>
            </div>
          )}

          {/* Soft tail pointing cleanly toward Ú without ever colliding during sway */}
          <span
            aria-hidden="true"
            className="ou-u-tail absolute -right-1.5 bottom-5 w-3 h-3 rotate-45 bg-[#162332] border-r border-t border-[#2C5270]/70"
          />
        </div>

        {/* Mascot Ú perched compactly on top of the bottom navigation ledge */}
        <div
          role="button"
          tabIndex={0}
          aria-label="Bé cú Ú của OUMate — chạm để đánh thức"
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              triggerStartle();
            }
          }}
          className="relative z-10 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A99BEF] rounded-full"
        >
          <MascotUSvg mood={activeMood} className="w-[78px] h-[78px] md:w-[86px] md:h-[86px]" />
        </div>
      </div>
    </aside>
  );
}
