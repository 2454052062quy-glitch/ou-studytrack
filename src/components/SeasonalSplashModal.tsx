import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getSeasonalSplashConfig,
  type SeasonalThemeId,
  type SeasonalThemeSpec,
} from '../lib/seasonalTheme';
import {
  closeSeasonalAudio,
  loadSeasonalSoundMuted,
  playRocketLaunchSfx,
  playSeasonalOpening,
  playShellExplosionSfx,
  saveSeasonalSoundMuted,
} from '../lib/seasonalAudio';
import { SeasonalFireworksCanvas } from './SeasonalFireworksCanvas';

interface SeasonalSplashModalProps {
  theme: SeasonalThemeSpec | null;
  open: boolean;
  isPreview?: boolean;
  onClose: () => void;
}

interface BurstParticle {
  dx: number;
  dy: number;
  rot: number;
  size: number;
  delayMs: number;
  shape: 'circle' | 'diamond' | 'strip';
  colorIdx: number;
}

const BURST_PARTICLES: BurstParticle[] = Array.from({ length: 24 }, (_, idx) => {
  const angle = (idx / 24) * Math.PI * 2 + (idx % 2 === 0 ? 0.08 : -0.06);
  const radius = 85 + (idx % 4) * 32;
  return {
    dx: Math.round(Math.cos(angle) * radius),
    dy: Math.round(Math.sin(angle) * radius),
    rot: (idx % 2 === 0 ? 1 : -1) * (140 + (idx % 5) * 45),
    size: 7 + (idx % 3) * 3,
    delayMs: (idx % 4) * 35,
    shape: idx % 3 === 0 ? 'diamond' : idx % 3 === 1 ? 'strip' : 'circle',
    colorIdx: idx,
  };
});

function getSplashCardPalette(id: SeasonalThemeId): {
  bg: string;
  border: string;
  ring: string;
  ctaBg: string;
  ctaText: string;
} {
  switch (id) {
    case 'tet':
      return {
        bg: 'linear-gradient(160deg, #7f1d1d 0%, #450a0a 56%, #260608 100%)',
        border: 'rgba(250, 204, 21, 0.45)',
        ring: 'rgba(250, 204, 21, 0.4)',
        ctaBg: 'linear-gradient(135deg, #facc15 0%, #f59e0b 100%)',
        ctaText: '#450a0a',
      };
    case 'new_year':
      return {
        bg: 'linear-gradient(160deg, #172554 0%, #0f172a 58%, #090d1e 100%)',
        border: 'rgba(250, 204, 21, 0.4)',
        ring: 'rgba(56, 189, 248, 0.35)',
        ctaBg: 'linear-gradient(135deg, #f59e0b 0%, #eab308 100%)',
        ctaText: '#0f172a',
      };
    case 'christmas':
      return {
        bg: 'linear-gradient(160deg, #14362b 0%, #0f2030 58%, #09131e 100%)',
        border: 'rgba(125, 211, 252, 0.4)',
        ring: 'rgba(239, 68, 68, 0.35)',
        ctaBg: 'linear-gradient(135deg, #dc2626 0%, #b91c1c 100%)',
        ctaText: '#ffffff',
      };
    case 'mid_autumn':
      return {
        bg: 'linear-gradient(160deg, #431407 0%, #27102a 58%, #14091a 100%)',
        border: 'rgba(251, 191, 36, 0.42)',
        ring: 'rgba(251, 191, 36, 0.38)',
        ctaBg: 'linear-gradient(135deg, #fbbf24 0%, #f97316 100%)',
        ctaText: '#2c0d04',
      };
    default:
      return {
        bg: 'linear-gradient(160deg, #7f1d1d 0%, #3b0b12 58%, #1c070b 100%)',
        border: 'rgba(250, 204, 21, 0.42)',
        ring: 'rgba(250, 204, 21, 0.38)',
        ctaBg: 'linear-gradient(135deg, #facc15 0%, #eab308 100%)',
        ctaText: '#450a0a',
      };
  }
}

function FestiveEnvelopeIllustration({ id }: { id: SeasonalThemeId }) {
  if (id === 'tet') {
    // Handcrafted Vietnamese Red & Gold Bao Lì Xì with 5-petal Hoa Mai seal
    return (
      <svg width="136" height="156" viewBox="0 0 136 156" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="ouLixiBody" x1="18" y1="12" x2="118" y2="148" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ef4444" />
            <stop offset="0.55" stopColor="#dc2626" />
            <stop offset="1" stopColor="#991b1b" />
          </linearGradient>
          <linearGradient id="ouLixiFlap" x1="68" y1="10" x2="68" y2="66" gradientUnits="userSpaceOnUse">
            <stop stopColor="#f87171" />
            <stop offset="1" stopColor="#b91c1c" />
          </linearGradient>
        </defs>
        {/* Envelope body */}
        <rect x="18" y="12" width="100" height="134" rx="16" fill="url(#ouLixiBody)" stroke="#facc15" strokeWidth="3" />
        {/* Inner gold frame */}
        <rect x="26" y="20" width="84" height="118" rx="10" stroke="#fde047" strokeWidth="1.2" strokeOpacity="0.55" strokeDasharray="4 3" />
        {/* Curved top flap */}
        <path d="M19 28C19 19 26 13 35 13H101C110 13 117 19 117 28V44C102 60 85 68 68 68C51 68 34 60 19 44V28Z" fill="url(#ouLixiFlap)" stroke="#facc15" strokeWidth="2.2" />
        {/* Gold coin seal with 5-petal Hoa Mai */}
        <circle cx="68" cy="68" r="22" fill="#facc15" stroke="#fef08a" strokeWidth="2.5" />
        <circle cx="68" cy="68" r="17" fill="#dc2626" />
        <g transform="translate(68 68)">
          <ellipse cx="0" cy="-7" rx="3.8" ry="5" fill="#fde047" />
          <ellipse cx="6.7" cy="-2.2" rx="3.8" ry="5" fill="#facc15" transform="rotate(72 6.7 -2.2)" />
          <ellipse cx="4.1" cy="5.7" rx="3.8" ry="5" fill="#fde047" transform="rotate(144 4.1 5.7)" />
          <ellipse cx="-4.1" cy="5.7" rx="3.8" ry="5" fill="#facc15" transform="rotate(-144 -4.1 5.7)" />
          <ellipse cx="-6.7" cy="-2.2" rx="3.8" ry="5" fill="#fde047" transform="rotate(-72 -6.7 -2.2)" />
          <circle cx="0" cy="0" r="3" fill="#b45309" />
        </g>
        {/* Bottom decorative gold motif */}
        <path d="M46 116H90" stroke="#fde047" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
        <circle cx="68" cy="126" r="3.5" fill="#fde047" />
        <circle cx="56" cy="126" r="2" fill="#facc15" opacity="0.8" />
        <circle cx="80" cy="126" r="2" fill="#facc15" opacity="0.8" />
        {/* Outer sparkles */}
        <path d="M10 30l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z" fill="#fde047" />
        <path d="M126 106l1.8 4.4 4.4 1.8-4.4 1.8-1.8 4.4-1.8-4.4-4.4-1.8 4.4-1.8 1.8-4.4Z" fill="#fde047" />
      </svg>
    );
  }

  if (id === 'christmas') {
    // Handcrafted Red & Gold Christmas Gift Box with Ribbon Bow
    return (
      <svg width="144" height="144" viewBox="0 0 144 144" fill="none" aria-hidden="true">
        {/* Ribbon bow loops */}
        <path d="M72 44C54 20 34 26 42 42C48 52 64 49 72 44Z" fill="#facc15" stroke="#fef08a" strokeWidth="2" />
        <path d="M72 44C90 20 110 26 102 42C96 52 80 49 72 44Z" fill="#facc15" stroke="#fef08a" strokeWidth="2" />
        {/* Box lid */}
        <rect x="20" y="44" width="104" height="24" rx="8" fill="#ef4444" stroke="#fca5a5" strokeWidth="2" />
        {/* Box body */}
        <rect x="28" y="68" width="88" height="62" rx="10" fill="#dc2626" stroke="#fca5a5" strokeWidth="2" />
        {/* Vertical & horizontal gold ribbon */}
        <rect x="63" y="44" width="18" height="86" fill="#facc15" />
        <rect x="28" y="92" width="88" height="13" fill="#facc15" />
        {/* Bow center knot */}
        <circle cx="72" cy="44" r="8" fill="#eab308" stroke="#fef08a" strokeWidth="2" />
        {/* Frosty snow glints */}
        <path d="M16 26v12M10 32h12" stroke="#bae6fd" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M128 24v12M122 30h12" stroke="#7dd3fc" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="126" cy="110" r="3" fill="#e0f2fe" />
      </svg>
    );
  }

  if (id === 'mid_autumn') {
    // Handcrafted Red & Gold Vietnamese Mid-Autumn Lantern + Crescent Moon
    return (
      <svg width="144" height="152" viewBox="0 0 144 152" fill="none" aria-hidden="true">
        {/* Hanging cord */}
        <line x1="72" y1="8" x2="72" y2="28" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" />
        {/* Top cap */}
        <rect x="52" y="26" width="40" height="10" rx="4" fill="#f59e0b" />
        {/* Lantern glowing oval */}
        <ellipse cx="72" cy="74" rx="44" ry="40" fill="#dc2626" stroke="#facc15" strokeWidth="3" />
        <ellipse cx="72" cy="74" rx="26" ry="39" stroke="#fde047" strokeWidth="1.6" strokeOpacity="0.65" />
        <line x1="72" y1="35" x2="72" y2="113" stroke="#fde047" strokeWidth="1.5" strokeOpacity="0.55" />
        {/* Glowing gold star inside */}
        <path d="M72 52l5.2 12.2 13.2 1.2-10 8.8 3 13-11.4-6.8-11.4 6.8 3-13-10-8.8 13.2-1.2L72 52Z" fill="#fde047" />
        {/* Bottom cap & tassel */}
        <rect x="54" y="112" width="36" height="9" rx="4" fill="#f59e0b" />
        <line x1="72" y1="121" x2="72" y2="144" stroke="#facc15" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="65" y1="121" x2="62" y2="139" stroke="#fbbf24" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="79" y1="121" x2="82" y2="139" stroke="#fbbf24" strokeWidth="2.2" strokeLinecap="round" />
        {/* Crescent moon accent */}
        <path d="M124 22a11 11 0 1 0 9 16 9 9 0 1 1-9-16Z" fill="#fde047" />
      </svg>
    );
  }

  if (id === 'new_year') {
    // Handcrafted Champagne Gold & Sky Firework Emblem
    return (
      <svg width="144" height="144" viewBox="0 0 144 144" fill="none" aria-hidden="true">
        <circle cx="72" cy="72" r="52" fill="rgba(250, 204, 21, 0.12)" stroke="#facc15" strokeWidth="2" strokeDasharray="5 5" />
        {/* Firework rays */}
        <g stroke="#facc15" strokeWidth="3.2" strokeLinecap="round">
          <line x1="72" y1="16" x2="72" y2="34" />
          <line x1="72" y1="110" x2="72" y2="128" />
          <line x1="16" y1="72" x2="34" y2="72" />
          <line x1="110" y1="72" x2="128" y2="72" />
          <line x1="32" y1="32" x2="46" y2="46" />
          <line x1="98" y1="98" x2="112" y2="112" />
          <line x1="112" y1="32" x2="98" y2="46" />
          <line x1="46" y1="98" x2="32" y2="112" />
        </g>
        {/* Inner glowing gold medallion + 4-point star */}
        <circle cx="72" cy="72" r="30" fill="#1e3a8a" stroke="#fde047" strokeWidth="2.8" />
        <path d="M72 47l5.8 19.2L97 72l-19.2 5.8L72 97l-5.8-19.2L47 72l19.2-5.8L72 47Z" fill="#fde047" />
        <circle cx="28" cy="48" r="3.5" fill="#38bdf8" />
        <circle cx="116" cy="96" r="3.5" fill="#38bdf8" />
        <circle cx="104" cy="24" r="2.8" fill="#fde047" />
      </svg>
    );
  }

  // 30/4 - 1/5 & 2/9: Authentic proud waving Vietnamese National Flag (Cờ Đỏ Sao Vàng) on golden flagpole
  return (
    <svg width="148" height="148" viewBox="0 0 148 148" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="ouSplashVnFlag" x1="26" y1="22" x2="132" y2="90" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ef4444" />
          <stop offset="0.5" stopColor="#dc2626" />
          <stop offset="0.78" stopColor="#b91c1c" />
          <stop offset="1" stopColor="#dc2626" />
        </linearGradient>
      </defs>
      {/* Pedestal & golden flagpole */}
      <rect x="14" y="132" width="26" height="7" rx="3.5" fill="#ca8a04" stroke="#fde047" strokeWidth="1.2" />
      <rect x="24" y="18" width="6" height="116" rx="3" fill="#eab308" />
      <circle cx="27" cy="14" r="6" fill="#facc15" stroke="#fef08a" strokeWidth="1.5" />

      {/* Waving red flag cloth (3:2 ratio) with sunlit fold depth */}
      <path
        d="M30 24C52 16 74 32 98 24C112 19 124 21 134 26V88C124 83 112 81 98 86C74 94 52 78 30 86V24Z"
        fill="url(#ouSplashVnFlag)"
        stroke="#fca5a5"
        strokeWidth="1.2"
        strokeOpacity="0.45"
      />
      <path d="M50 22C58 22 65 25 72 27V87C65 85 58 83 50 83V22Z" fill="#ffffff" opacity="0.14" />
      <path d="M94 25C101 23 108 21.5 114 22V84C108 83.5 101 85 94 87V25Z" fill="#7f1d1d" opacity="0.22" />

      {/* Centered brilliant 5-point golden star */}
      <path
        d="M82 37L86.7 50.4L100.8 50.7L89.6 59.2L93.7 72.7L82 64.6L70.3 72.7L74.4 59.2L63.2 50.7L77.3 50.4L82 37Z"
        fill="#facc15"
        stroke="#fef08a"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path d="M124 102l2.2 5.4 5.4 2.2-5.4 2.2-2.2 5.4-2.2-5.4-5.4-2.2 5.4-2.2 2.2-5.4Z" fill="#fde047" />
      <circle cx="102" cy="108" r="2.6" fill="#facc15" />
    </svg>
  );
}

export function SeasonalSplashModal({
  theme,
  open,
  onClose,
}: SeasonalSplashModalProps) {
  const [opened, setOpened] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [drawSeed, setDrawSeed] = useState(() => Math.floor(Math.random() * 1000));
  const [muted, setMuted] = useState<boolean>(() => loadSeasonalSoundMuted());

  useEffect(() => {
    if (open) {
      setOpened(false);
      setBurstKey(0);
      setDrawSeed(Math.floor(Math.random() * 1000));
    }
  }, [open, theme?.id]);

  useEffect(() => {
    if (!open) {
      closeSeasonalAudio();
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleRocketLaunch = useCallback(
    (pan: number) => {
      if (!muted) playRocketLaunchSfx(pan);
    },
    [muted],
  );

  const handleShellExplode = useCallback(
    (pan: number, intensity: number) => {
      if (!muted && theme) playShellExplosionSfx(pan, intensity, theme.id);
    },
    [muted, theme],
  );

  const splash = useMemo(
    () => (theme ? getSeasonalSplashConfig(theme, drawSeed) : null),
    [theme, drawSeed],
  );

  if (!open || !theme || !splash) return null;

  const palette = getSplashCardPalette(theme.id);

  const handleToggleMute = () => {
    const next = saveSeasonalSoundMuted(!muted);
    setMuted(next);
    if (next) closeSeasonalAudio();
  };

  const handleOpenGift = () => {
    // Fire deep opening boom + unlock persistent stereo Web Audio bus synchronously inside click gesture!
    if (!muted) {
      playSeasonalOpening(theme.id);
    }
    setOpened(true);
    setBurstKey((k) => k + 1);
  };

  const handleRedraw = () => {
    setDrawSeed((s) => s + 1);
    setBurstKey((k) => k + 1);
    if (!muted) {
      playSeasonalOpening(theme.id);
    }
  };

  return createPortal(
    <div
      style={{
        background:
          theme.id === 'tet' || theme.id === 'reunification' || theme.id === 'national_day'
            ? 'radial-gradient(circle at 50% 20%, rgba(45, 10, 18, 0.84) 0%, rgba(6, 7, 16, 0.94) 100%)'
            : 'radial-gradient(circle at 50% 20%, rgba(15, 23, 52, 0.84) 0%, rgba(3, 6, 18, 0.94) 100%)',
      }}
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 backdrop-blur-md"
      onClick={onClose}
    >
      {/* Full-Screen 60fps Fireworks & Festive Light Show (1:1 synced with live stereo SFX!) */}
      <SeasonalFireworksCanvas
        themeId={theme.id}
        salvoKey={burstKey}
        active={open}
        onRocketLaunch={handleRocketLaunch}
        onShellExplode={handleShellExplode}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ou-seasonal-splash-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: palette.bg,
          borderColor: palette.border,
          boxShadow: `0 25px 60px -12px rgba(0,0,0,0.75), 0 0 42px -8px ${palette.ring}`,
        }}
        className="ou-splash-dialog relative z-[115] w-full max-w-md rounded-3xl border overflow-hidden p-5 sm:p-6 text-center"
      >
        {/* Top Utility Bar: Audio Toggle + Instant Skip */}
        <div className="relative z-20 flex items-center justify-between gap-2 mb-3">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Bật âm thanh lễ hội' : 'Tắt âm thanh lễ hội'}
            title={muted ? 'Đang tắt tiếng' : 'Đang bật âm thanh'}
            style={{ backgroundColor: 'rgba(255,255,255,0.1)', borderColor: 'rgba(255,255,255,0.18)' }}
            className="ou-splash-text-soft inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold border hover:opacity-90 transition cursor-pointer"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{muted ? 'Tắt tiếng' : 'Có nhạc'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Bỏ qua màn hình chào lễ"
            style={{ backgroundColor: 'rgba(255,255,255,0.1)', borderColor: 'rgba(255,255,255,0.18)' }}
            className="ou-splash-text-soft inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold border hover:opacity-90 transition cursor-pointer"
          >
            <span>Bỏ qua</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Radial Celebration Burst (renders right when user opens the gift!) */}
        {burstKey > 0 && (
          <div
            key={`burst-${burstKey}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
          >
            {BURST_PARTICLES.map((p, idx) => {
              const color = splash.burstColors[p.colorIdx % splash.burstColors.length];
              return (
                <span
                  key={idx}
                  className="ou-splash-burst-dot"
                  style={
                    {
                      width: p.shape === 'strip' ? `${p.size * 1.4}px` : `${p.size}px`,
                      height: p.shape === 'strip' ? `${Math.max(4, p.size * 0.45)}px` : `${p.size}px`,
                      borderRadius: p.shape === 'circle' ? '9999px' : '2px',
                      backgroundColor: color,
                      animationDelay: `${p.delayMs}ms`,
                      '--bx': `${p.dx}px`,
                      '--by': `${p.dy}px`,
                      '--brot': `${p.rot}deg`,
                    } as React.CSSProperties
                  }
                />
              );
            })}
          </div>
        )}

        {/* STEP 1: Unopened Interactive Shaking Gift / Bao Lì Xì / Firework */}
        {!opened ? (
          <div className="relative z-20 flex flex-col items-center py-2 space-y-4">
            <span
              style={{
                backgroundColor: 'rgba(255,255,255,0.12)',
                borderColor: 'rgba(253,224,71,0.35)',
              }}
              className="ou-splash-text-gold inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              {splash.promptBadge}
            </span>

            <button
              type="button"
              onClick={handleOpenGift}
              aria-label={splash.ctaOpenLabel}
              className="relative my-1 flex items-center justify-center rounded-3xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 active:scale-95 transition cursor-pointer group"
            >
              <span
                aria-hidden="true"
                style={{ borderColor: palette.ring }}
                className="ou-splash-pulse-ring absolute inset-2 rounded-full border-2"
              />
              <div className="ou-splash-wiggle relative z-10 drop-shadow-2xl group-hover:scale-105 transition-transform">
                <FestiveEnvelopeIllustration id={theme.id} />
              </div>
            </button>

            <div className="space-y-1.5 px-1">
              <h2
                id="ou-seasonal-splash-title"
                className="ou-splash-text-white text-lg sm:text-xl font-extrabold tracking-tight leading-snug"
              >
                {splash.unopenedTitle}
              </h2>
              <p className="ou-splash-text-soft text-xs sm:text-sm leading-relaxed">
                {splash.unopenedSubtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={handleOpenGift}
              style={{
                background: palette.ctaBg,
                color: palette.ctaText,
              }}
              className="w-full py-3 px-5 rounded-2xl text-sm font-extrabold shadow-lg active:scale-[0.98] hover:brightness-105 transition cursor-pointer"
            >
              {splash.ctaOpenLabel}
            </button>
          </div>
        ) : (
          /* STEP 2: Opened Greeting Card + Tết Lucky Card */
          <div className="ou-splash-reveal relative z-20 flex flex-col items-center py-1 space-y-4">
            <span
              style={{
                backgroundColor: 'rgba(255,255,255,0.12)',
                borderColor: 'rgba(253,224,71,0.38)',
              }}
              className="ou-splash-text-gold inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              {splash.promptBadge}
            </span>

            <div className="space-y-1.5 px-1">
              <h2
                id="ou-seasonal-splash-title"
                className="ou-splash-text-white text-lg sm:text-xl font-extrabold tracking-tight leading-snug text-balance"
              >
                {splash.openedHeadline}
              </h2>
              <p className="ou-splash-text-soft text-xs sm:text-sm leading-relaxed">
                {splash.openedMessage}
              </p>
            </div>

            {/* Special Lucky Study Card for Tết Nguyên Đán */}
            {splash.luckyCard && (
              <div
                style={{
                  backgroundColor: 'rgba(250, 204, 21, 0.12)',
                  borderColor: 'rgba(250, 204, 21, 0.45)',
                }}
                className="w-full p-4 rounded-2xl border space-y-1.5 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="ou-splash-text-gold text-[11px] font-bold uppercase tracking-wider">
                    🧧 {splash.luckyCard.badge}
                  </span>
                  <span className="ou-splash-text-gold text-xs">✨</span>
                </div>
                <div className="ou-splash-text-white text-base sm:text-lg font-extrabold leading-snug">
                  {splash.luckyCard.title}
                </div>
                <p className="ou-splash-text-soft text-xs leading-relaxed">
                  {splash.luckyCard.wish}
                </p>
              </div>
            )}

            <div className="w-full space-y-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                style={{
                  background: palette.ctaBg,
                  color: palette.ctaText,
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl text-sm font-extrabold shadow-lg active:scale-[0.98] hover:brightness-105 transition cursor-pointer"
              >
                <span>{splash.ctaContinueLabel}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={handleRedraw}
                style={{
                  backgroundColor: 'rgba(255,255,255,0.09)',
                  borderColor: 'rgba(255,255,255,0.18)',
                }}
                className="ou-splash-text-soft w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl text-xs font-semibold border hover:opacity-90 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {theme.id === 'tet'
                    ? 'Rút quẻ khác & bắn pháo hoa lại'
                    : theme.id === 'christmas'
                      ? 'Phát lại hiệu ứng & nhạc Noel'
                      : 'Bắn pháo hoa lại lần nữa'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
