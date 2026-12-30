import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { ClassSession, TaskItem } from '../types/models';
import {
  dismissNightOwlForNight,
  isMascotUEnabled,
  isNightOwlDismissedForNight,
  resolveMascotUNightPrompt,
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

  const [readyToPeek, setReadyToPeek] = useState<boolean>(isPreview);
  const [docked, setDocked] = useState<boolean>(false);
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

  // Sync manual preview changes cleanly
  useEffect(() => {
    if (manualPreviewHour !== null) {
      setReadyToPeek(true);
      setDocked(false);
      setClosing(false);
      setOverrideMood(null);
      setOverrideMsg(null);
    }
  }, [manualPreviewHour]);

  useEffect(() => {
    return () => {
      if (startleTimerRef.current) window.clearTimeout(startleTimerRef.current);
      if (snoozeTimerRef.current) window.clearTimeout(snoozeTimerRef.current);
    };
  }, []);

  const isDismissed = Boolean(
    !isPreview &&
      prompt &&
      (dismissedNight === prompt.nightKey || isNightOwlDismissedForNight(prompt.nightKey)),
  );

  useEffect(() => {
    if (!prompt || isDismissed || suppressed || (!enabled && !isPreview)) {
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
  }, [prompt, isDismissed, suppressed, enabled, isPreview]);

  if (!prompt || isDismissed || suppressed || (!enabled && !isPreview) || !readyToPeek) {
    return null;
  }

  const activeMood: MascotUMood = overrideMood ?? prompt.mood;
  const activeMessage = overrideMsg ?? prompt.message;

  const triggerStartle = () => {
    if (closing) return;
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
    if (closing) return;
    if (startleTimerRef.current) window.clearTimeout(startleTimerRef.current);
    if (snoozeTimerRef.current) window.clearTimeout(snoozeTimerRef.current);
    setOverrideMood('happy');
    setOverrideMsg('Ngủ ngon nha! Mai gặp lại 🌙');
    window.setTimeout(() => {
      setClosing(true);
      window.setTimeout(() => {
        if (manualPreviewHour !== null) {
          onEndManualPreview?.();
        } else if (urlPreview.active) {
          // In preview mode, tuck cleanly into the right edge so the user can tap Ú back out anytime!
          setDocked(true);
          setDragOffset({ x: 0, y: 0 });
        } else {
          dismissNightOwlForNight(prompt.nightKey);
          setDismissedNight(prompt.nightKey);
        }
        setClosing(false);
        setOverrideMood(null);
        setOverrideMsg(null);
      }, 300);
    }, 680);
  };

  const handleSnoozeFiveMinutes = () => {
    if (closing) return;
    if (startleTimerRef.current) window.clearTimeout(startleTimerRef.current);
    setOverrideMood('nodding');
    setOverrideMsg('Hứa 5 phút thôi đó nha… Ú núp góc này đợi 🥱');
    window.setTimeout(() => {
      setDocked(true);
      setDragOffset({ x: 0, y: 0 });
      setOverrideMood(null);
      setOverrideMsg(null);
      if (snoozeTimerRef.current) window.clearTimeout(snoozeTimerRef.current);
      snoozeTimerRef.current = window.setTimeout(() => {
        setDocked(false);
      }, SNOOZE_MS);
    }, 760);
  };

  const handleWakeFromDock = () => {
    if (snoozeTimerRef.current) window.clearTimeout(snoozeTimerRef.current);
    setDocked(false);
    triggerStartle();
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
    const elW = containerRef.current?.offsetWidth ?? 300;
    const elH = containerRef.current?.offsetHeight ?? 110;

    // Clamp cleanly inside safe viewport (never goes below mobile bottom nav or off top/left/right)
    const minX = -(vw - elW - 16);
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

  // Docked right-edge peeking mode: Ú tucks neatly into the right border (zero obstruction!)
  if (docked) {
    return (
      <aside
        aria-label="Bé cú Ú đang núp bên mép phải"
        className="fixed right-0 bottom-[calc(70px+max(env(safe-area-inset-bottom,0px),4px))] md:bottom-8 z-[75] pointer-events-auto"
      >
        <button
          type="button"
          onClick={handleWakeFromDock}
          title="Chạm để gọi bé cú Ú ló ra!"
          aria-label="Chạm để gọi bé cú Ú ló ra"
          className="ou-u-dock-peek block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A99BEF] rounded-full"
        >
          <MascotUSvg mood={prompt.mood} className="w-[74px] h-[74px] md:w-[82px] md:h-[82px]" />
        </button>
      </aside>
    );
  }

  return (
    <aside
      ref={containerRef}
      aria-label="Ú — Linh vật OUMate nhắc ngủ sớm"
      style={{
        transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
      }}
      className={`fixed right-2 md:right-5 bottom-[calc(64px+max(env(safe-area-inset-bottom,0px),4px))] md:bottom-5 z-[75] max-w-[calc(100vw-1rem)] pointer-events-none ${
        isDragging ? '' : 'transition-transform duration-200 ease-out'
      }`}
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        title="Chạm để đánh thức Ú hoặc kéo để di chuyển"
        className={`pointer-events-auto flex items-end gap-0 touch-none select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${closing ? 'ou-u-fly-out' : 'ou-nightbot-peek'}`}
      >
        {/* Cozy Conversational Speech Bubble */}
        <div className="ou-u-bubble relative -mr-2.5 mb-2.5 max-w-[214px] sm:max-w-[244px] px-3.5 py-2.5 rounded-[20px] rounded-br-[6px] bg-[#162332] border border-[#2C5270]/70 shadow-[0_12px_30px_rgba(2,6,23,0.45)] space-y-2">
          <div className="space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold tracking-tight text-[#A99BEF]">
                  Ú
                </span>
                <span className="text-[10px] text-slate-400">
                  • OUMate
                </span>
              </div>
              <button
                type="button"
                data-u-action="true"
                onClick={() => {
                  setDocked(true);
                  setDragOffset({ x: 0, y: 0 });
                }}
                title="Thu gọn Ú vào mép phải"
                aria-label="Thu gọn Ú vào mép phải"
                className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 cursor-pointer"
              >
                Núp »
              </button>
            </div>
            <p className="text-[12.5px] sm:text-[13px] text-[#F1F6FC] leading-snug font-medium">
              {activeMessage}
            </p>
          </div>

          {/* Two compact, calm pill actions */}
          <div className="flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              data-u-action="true"
              onClick={handleSleepNow}
              className="ou-u-btn-sleep px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#245477] hover:bg-[#2C658F] text-[#EAF4FF] transition cursor-pointer"
            >
              Ngủ đây
            </button>
            <button
              type="button"
              data-u-action="true"
              onClick={handleSnoozeFiveMinutes}
              className="ou-u-btn-snooze px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-800/80 hover:bg-slate-700/90 text-slate-300 border border-slate-700/70 transition cursor-pointer"
            >
              5 phút nữa
            </button>
          </div>

          {/* Soft tail pointing right into Ú */}
          <span
            aria-hidden="true"
            className="ou-u-tail absolute -right-1.5 bottom-3 w-3 h-3 rotate-45 bg-[#162332] border-r border-t border-[#2C5270]/70"
          />
        </div>

        {/* Mascot Ú perched cleanly on top of the bottom navigation ledge */}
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
          <MascotUSvg mood={activeMood} className="w-[96px] h-[96px] md:w-[106px] md:h-[106px]" />
        </div>
      </div>
    </aside>
  );
}
