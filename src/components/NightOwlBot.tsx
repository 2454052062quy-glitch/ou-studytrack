import { useEffect, useMemo, useState } from 'react';
import { Moon, X } from 'lucide-react';
import type { ClassSession } from '../types/models';
import {
  dismissNightOwlForNight,
  isNightOwlDismissedForNight,
  resolveNightOwlPrompt,
} from '../lib/nightOwlBot';

interface NightOwlBotProps {
  sessions: ClassSession[];
  now: Date;
  suppressed?: boolean;
}

const TAP_REACTIONS = [
  'Ngoan lắm, ngủ ngon nhé! 🌙',
  'Chúc bạn mơ đẹp, mai học thật tốt! ✨',
  'Đừng lướt điện thoại thêm nữa nha 💤',
];

function CuteMiniBotSvg({ wiggling }: { wiggling: boolean }) {
  return (
    <svg
      viewBox="0 0 88 88"
      className={`w-16 h-16 sm:w-[70px] sm:h-[70px] drop-shadow-[0_6px_14px_rgba(3,38,61,0.45)] select-none ${
        wiggling ? 'ou-nightbot-wiggle' : 'ou-buddy-bob'
      }`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ouBotBody" x1="0%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor="#053856" />
          <stop offset="60%" stopColor="#075773" />
          <stop offset="100%" stopColor="#0B7294" />
        </linearGradient>
        <linearGradient id="ouBotVisor" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#021827" />
          <stop offset="100%" stopColor="#062B43" />
        </linearGradient>
      </defs>

      {/* Floating sleepy Zzz */}
      <g className="ou-buddy-float" fill="#7DD3FC" fontFamily="system-ui, sans-serif" fontWeight="800">
        <text x="67" y="21" fontSize="9.5" opacity="0.92">z</text>
        <text x="74" y="13" fontSize="11.5" opacity="0.78">Z</text>
      </g>

      {/* Swaying antenna with OUMate 4-point cyan star tip */}
      <g className="ou-buddy-sway" style={{ transformOrigin: '44px 25px' }}>
        <line
          x1="44"
          y1="25"
          x2="44"
          y2="14"
          stroke="#7DD3FC"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          fill="#00D9EE"
          d="M44 5 C45 10 46 11 51 12 C46 13 45 14 44 19 C43 14 42 13 37 12 C42 11 43 10 44 5 Z"
        />
      </g>

      {/* Cute little ear pods */}
      <rect x="10" y="40" width="7" height="16" rx="3.5" fill="#0B7294" stroke="#38BDF8" strokeWidth="1" />
      <rect x="71" y="40" width="7" height="16" rx="3.5" fill="#0B7294" stroke="#38BDF8" strokeWidth="1" />

      {/* Main rounded robot head */}
      <rect
        x="16"
        y="24"
        width="56"
        height="46"
        rx="20"
        fill="url(#ouBotBody)"
        stroke="#38BDF8"
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />

      {/* Glossy top highlight */}
      <path
        d="M27 30 C35 27.5 53 27.5 61 30"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.22"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Dark visor face screen */}
      <rect
        x="23"
        y="34"
        width="42"
        height="27"
        rx="12"
        fill="url(#ouBotVisor)"
        stroke="#00D9EE"
        strokeOpacity="0.3"
        strokeWidth="1"
      />

      {/* Cute blinking cyan eyes */}
      <g className="ou-buddy-blink" style={{ transformOrigin: '44px 46px' }}>
        <ellipse cx="34.5" cy="46" rx="4.2" ry="4.6" fill="#00D9EE" />
        <circle cx="33.2" cy="44.3" r="1.4" fill="#FFFFFF" />
        <ellipse cx="53.5" cy="46" rx="4.2" ry="4.6" fill="#00D9EE" />
        <circle cx="52.2" cy="44.3" r="1.4" fill="#FFFFFF" />
      </g>

      {/* Soft rosy cheeks */}
      <ellipse cx="28.5" cy="52" rx="3.2" ry="1.8" fill="#FB7185" opacity="0.45" />
      <ellipse cx="59.5" cy="52" rx="3.2" ry="1.8" fill="#FB7185" opacity="0.45" />

      {/* Warm little smile */}
      <path
        d="M39.5 52.5 Q44 56.5 48.5 52.5"
        fill="none"
        stroke="#67E8F9"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Tiny peeking paws gripping the bottom edge */}
      <rect x="25" y="66" width="12" height="8" rx="4" fill="#0E7490" stroke="#7DD3FC" strokeOpacity="0.5" strokeWidth="1" />
      <rect x="51" y="66" width="12" height="8" rx="4" fill="#0E7490" stroke="#7DD3FC" strokeOpacity="0.5" strokeWidth="1" />
    </svg>
  );
}

export function NightOwlBot({ sessions, now, suppressed = false }: NightOwlBotProps) {
  const isForcePreview = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('preview') === 'nightbot';
  }, []);

  const effectiveNow = useMemo(() => {
    if (!isForcePreview) return now;
    const d = new Date(now.getTime());
    d.setHours(23, 30, 0, 0);
    return d;
  }, [isForcePreview, now]);

  const prompt = useMemo(
    () => resolveNightOwlPrompt(effectiveNow, sessions),
    [effectiveNow, sessions],
  );
  const [dismissedNight, setDismissedNight] = useState<string | null>(() => {
    if (isForcePreview) return null;
    const p = resolveNightOwlPrompt(effectiveNow, sessions);
    return p && isNightOwlDismissedForNight(p.nightKey) ? p.nightKey : null;
  });
  const [readyToPeek, setReadyToPeek] = useState<boolean>(isForcePreview);
  const [closing, setClosing] = useState(false);
  const [tapCount, setTapCount] = useState(0);
  const [wiggling, setWiggling] = useState(false);

  const isDismissed = Boolean(
    !isForcePreview &&
      prompt &&
      (dismissedNight === prompt.nightKey || isNightOwlDismissedForNight(prompt.nightKey)),
  );

  useEffect(() => {
    if (!prompt || isDismissed || suppressed) {
      setReadyToPeek(false);
      return;
    }
    if (isForcePreview) {
      setReadyToPeek(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setReadyToPeek(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [prompt, isDismissed, suppressed, isForcePreview]);

  if (!prompt || isDismissed || suppressed || !readyToPeek) {
    return null;
  }

  const handleDismiss = () => {
    setClosing(true);
    window.setTimeout(() => {
      if (!isForcePreview) {
        dismissNightOwlForNight(prompt.nightKey);
      }
      setDismissedNight(prompt.nightKey);
      setClosing(false);
      if (isForcePreview) setReadyToPeek(false);
    }, 240);
  };

  const handleBotTap = () => {
    setTapCount((c) => c + 1);
    setWiggling(true);
    window.setTimeout(() => setWiggling(false), 650);
  };

  const activeMessage =
    tapCount > 0
      ? TAP_REACTIONS[(tapCount - 1) % TAP_REACTIONS.length]
      : prompt.message;

  return (
    <aside
      aria-label="OUMate nhắc ngủ sớm"
      className={`fixed right-3 sm:right-5 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:bottom-5 z-[75] flex items-end gap-2 max-w-[calc(100vw-1.5rem)] pointer-events-none ${
        closing ? 'ou-nightbot-leave' : 'ou-nightbot-peek'
      }`}
    >
      {/* Speech Bubble */}
      <div className="pointer-events-auto relative max-w-[232px] sm:max-w-[264px] p-3 rounded-2xl bg-slate-900 border border-sky-500/45 shadow-[0_14px_38px_rgba(2,6,23,0.82)] space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-[10px] font-bold text-indigo-300">
            <Moon className="w-2.5 h-2.5 shrink-0" />
            <span>{prompt.badge}</span>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Đóng nhắc ngủ sớm"
            className="p-0.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-0.5">
          <div className="text-xs font-bold text-white leading-snug">
            {prompt.headline}
          </div>
          <p className="text-[11.5px] text-slate-300 leading-relaxed">
            {activeMessage}
          </p>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          className="w-full py-1.5 px-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold transition cursor-pointer"
        >
          {prompt.dismissLabel}
        </button>

        {/* Subtle speech bubble pointer towards the mini-bot */}
        <span
          aria-hidden="true"
          className="hidden sm:block absolute -right-1.5 bottom-5 w-3 h-3 rotate-45 bg-slate-900 border-r border-t border-sky-500/35"
        />
      </div>

      {/* Peeking Mini-Bot */}
      <button
        type="button"
        onClick={handleBotTap}
        aria-label="Chạm vào bé bot OUMate"
        title="Chạm nhẹ vào bé bot!"
        className="pointer-events-auto shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-2xl"
      >
        <CuteMiniBotSvg wiggling={wiggling} />
      </button>
    </aside>
  );
}
