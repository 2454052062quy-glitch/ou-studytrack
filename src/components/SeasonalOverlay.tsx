import { Sparkles, X } from 'lucide-react';
import type {
  SeasonalOrnamentKind,
  SeasonalParticleKind,
  SeasonalThemeSpec,
} from '../lib/seasonalTheme';

interface ParticleSlot {
  leftPct: number;
  size: number;
  durationSec: number;
  delaySec: number;
  swayPx: number;
  opacity: number;
  variant: number;
}

// 13 lightweight deterministic slots so SSR/hydration is stable and particles stay airy & uncluttered
const PARTICLE_SLOTS: ParticleSlot[] = [
  { leftPct: 4, size: 13, durationSec: 13, delaySec: -2, swayPx: 18, opacity: 0.62, variant: 0 },
  { leftPct: 12, size: 10, durationSec: 16, delaySec: -7, swayPx: -16, opacity: 0.48, variant: 1 },
  { leftPct: 21, size: 14, durationSec: 14, delaySec: -4, swayPx: 22, opacity: 0.56, variant: 2 },
  { leftPct: 30, size: 11, durationSec: 18, delaySec: -11, swayPx: -14, opacity: 0.45, variant: 0 },
  { leftPct: 39, size: 12, durationSec: 15, delaySec: -6, swayPx: 16, opacity: 0.52, variant: 1 },
  { leftPct: 48, size: 10, durationSec: 17, delaySec: -13, swayPx: -20, opacity: 0.42, variant: 2 },
  { leftPct: 57, size: 14, durationSec: 13.5, delaySec: -3, swayPx: 18, opacity: 0.58, variant: 0 },
  { leftPct: 66, size: 11, durationSec: 16.5, delaySec: -9, swayPx: -15, opacity: 0.46, variant: 1 },
  { leftPct: 74, size: 13, durationSec: 14.5, delaySec: -5, swayPx: 20, opacity: 0.55, variant: 2 },
  { leftPct: 82, size: 10, durationSec: 18.5, delaySec: -12, swayPx: -18, opacity: 0.44, variant: 0 },
  { leftPct: 89, size: 14, durationSec: 13.8, delaySec: -1, swayPx: 14, opacity: 0.6, variant: 1 },
  { leftPct: 95, size: 11, durationSec: 16, delaySec: -8, swayPx: -16, opacity: 0.5, variant: 2 },
];

function ParticleGlyph({ kind, size, variant }: { kind: SeasonalParticleKind; size: number; variant: number }) {
  if (kind === 'snow') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07"
          stroke={variant === 1 ? '#0ea5e9' : '#38bdf8'}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="12" cy="12" r="2.2" fill="#bae6fd" />
      </svg>
    );
  }

  if (kind === 'mai') {
    // 5-petal golden Southern Vietnamese apricot blossom (Hoa Mai)
    return (
      <svg width={size + 2} height={size + 2} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <g fill={variant === 1 ? '#fde047' : '#facc15'}>
          <ellipse cx="12" cy="5.5" rx="3.3" ry="4.2" />
          <ellipse cx="18.2" cy="10" rx="3.3" ry="4.2" transform="rotate(72 18.2 10)" />
          <ellipse cx="15.8" cy="17.2" rx="3.3" ry="4.2" transform="rotate(144 15.8 17.2)" />
          <ellipse cx="8.2" cy="17.2" rx="3.3" ry="4.2" transform="rotate(-144 8.2 17.2)" />
          <ellipse cx="5.8" cy="10" rx="3.3" ry="4.2" transform="rotate(-72 5.8 10)" />
        </g>
        <circle cx="12" cy="12" r="2.6" fill="#d97706" />
        <circle cx="12" cy="12" r="1.1" fill="#fef08a" />
      </svg>
    );
  }

  if (kind === 'blossom') {
    // Soft pastel pink petal
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M10 2C14.5 5 16 10.5 10 18C4 10.5 5.5 5 10 2Z"
          fill={variant === 1 ? '#fbcfe8' : '#f472b6'}
        />
      </svg>
    );
  }

  if (kind === 'lantern_star') {
    // Warm golden autumn star or crescent
    if (variant === 2) {
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M14.5 13.5A6 6 0 0 1 6.5 5.5a6 6 0 1 0 8 8Z"
            fill="#fbbf24"
          />
        </svg>
      );
    }
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M10 1.5l2.2 5.8L18 9.5l-5.8 2.2L10 17.5l-2.2-5.8L2 9.5l5.8-2.2L10 1.5Z"
          fill={variant === 0 ? '#fde047' : '#f59e0b'}
        />
      </svg>
    );
  }

  if (kind === 'confetti') {
    const colors = ['#ef4444', '#facc15', '#f97316'];
    return (
      <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
        {variant === 0 ? (
          <path
            d="M9 1.5l2.1 4.6 5 .5-3.8 3.3 1.1 4.9L9 12.2 4.6 14.8l1.1-4.9L1.9 6.6l5-.5L9 1.5Z"
            fill="#facc15"
          />
        ) : (
          <rect
            x="4"
            y="2"
            width="6"
            height="11"
            rx="2"
            transform="rotate(24 9 9)"
            fill={colors[variant % colors.length]}
          />
        )}
      </svg>
    );
  }

  // 'sparkle' (New Year champagne stars & glints)
  const fills = ['#fde047', '#38bdf8', '#f59e0b'];
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M10 1l2 6.2L18 9l-6 1.8L10 17l-2-6.2L2 9l6-1.8L10 1Z"
        fill={fills[variant % fills.length]}
      />
    </svg>
  );
}

/**
 * Ultra-lightweight pointer-events-none seasonal particles floating gently across the viewport.
 * Auto-pauses in Pomodoro Focus Mode and honors OS prefers-reduced-motion.
 */
export function SeasonalAmbientLayer({
  theme,
  paused = false,
}: {
  theme: SeasonalThemeSpec | null;
  paused?: boolean;
}) {
  if (!theme || paused) return null;

  return (
    <div
      aria-hidden="true"
      className="ou-seasonal-ambient fixed inset-0 z-[15] pointer-events-none overflow-hidden select-none"
    >
      {PARTICLE_SLOTS.map((slot, idx) => (
        <span
          key={`${theme.id}-${idx}`}
          className="ou-seasonal-particle"
          style={
            {
              left: `${slot.leftPct}%`,
              opacity: slot.opacity,
              animationDuration: `${slot.durationSec}s`,
              animationDelay: `${slot.delaySec}s`,
              '--ou-sway': `${slot.swayPx}px`,
            } as React.CSSProperties
          }
        >
          <ParticleGlyph kind={theme.particleKind} size={slot.size} variant={slot.variant} />
        </span>
      ))}
    </div>
  );
}

/**
 * Tiny handcrafted SVG badge perched cleanly on the top-right corner of the OUMate app logo.
 */
export function SeasonalLogoBadge({ theme }: { theme: SeasonalThemeSpec | null }) {
  if (!theme) return null;

  if (theme.id === 'christmas') {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="absolute -top-2 -right-1.5 pointer-events-none drop-shadow-sm ou-seasonal-sway-gentle"
      >
        <path d="M4 16C6 8 13 4 20 8L16 17H4Z" fill="#dc2626" />
        <rect x="3" y="15.5" width="14.5" height="3.5" rx="1.75" fill="#ffffff" />
        <circle cx="20.2" cy="8.2" r="2.4" fill="#ffffff" />
      </svg>
    );
  }

  if (theme.id === 'tet') {
    return (
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="absolute -top-1.5 -right-1.5 pointer-events-none drop-shadow-sm ou-seasonal-twinkle"
      >
        <g fill="#facc15">
          <ellipse cx="12" cy="5.5" rx="3.4" ry="4.2" />
          <ellipse cx="18.2" cy="10" rx="3.4" ry="4.2" transform="rotate(72 18.2 10)" />
          <ellipse cx="15.8" cy="17.2" rx="3.4" ry="4.2" transform="rotate(144 15.8 17.2)" />
          <ellipse cx="8.2" cy="17.2" rx="3.4" ry="4.2" transform="rotate(-144 8.2 17.2)" />
          <ellipse cx="5.8" cy="10" rx="3.4" ry="4.2" transform="rotate(-72 5.8 10)" />
        </g>
        <circle cx="12" cy="12" r="2.7" fill="#dc2626" />
      </svg>
    );
  }

  if (theme.id === 'mid_autumn') {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="absolute -top-1.5 -right-1.5 pointer-events-none drop-shadow-sm ou-seasonal-sway-gentle"
      >
        <line x1="12" y1="2" x2="12" y2="5" stroke="#fbbf24" strokeWidth="1.8" />
        <ellipse cx="12" cy="12" rx="6.5" ry="6.2" fill="#ef4444" stroke="#facc15" strokeWidth="1.5" />
        <path d="M12 6v12" stroke="#fde047" strokeWidth="1.2" opacity="0.7" />
        <line x1="12" y1="18.2" x2="12" y2="22" stroke="#facc15" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }

  if (theme.id === 'womens_day' || theme.id === 'teachers_day') {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="absolute -top-1.5 -right-1.5 pointer-events-none drop-shadow-sm ou-seasonal-twinkle"
      >
        <g fill="#f472b6">
          <circle cx="12" cy="6.5" r="3.8" />
          <circle cx="17.2" cy="10.5" r="3.8" />
          <circle cx="15.2" cy="16.8" r="3.8" />
          <circle cx="8.8" cy="16.8" r="3.8" />
          <circle cx="6.8" cy="10.5" r="3.8" />
        </g>
        <circle cx="12" cy="12" r="2.8" fill="#fef08a" />
      </svg>
    );
  }

  if (theme.id === 'reunification' || theme.id === 'national_day') {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="absolute -top-1.5 -right-1.5 pointer-events-none drop-shadow-sm ou-seasonal-twinkle"
      >
        <circle cx="12" cy="12" r="10" fill="#dc2626" />
        <path
          d="M12 5.2l1.8 4.1 4.5.4-3.4 2.9 1 4.4L12 14.6 8.1 17l1-4.4-3.4-2.9 4.5-.4L12 5.2Z"
          fill="#facc15"
        />
      </svg>
    );
  }

  // New Year gold star glint
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="absolute -top-1.5 -right-1.5 pointer-events-none drop-shadow-sm ou-seasonal-twinkle"
    >
      <path
        d="M12 1.5l2.5 7.5L22 11.5l-7.5 2.5L12 21.5l-2.5-7.5L2 11.5l7.5-2.5L12 1.5Z"
        fill="#fde047"
      />
    </svg>
  );
}

/**
 * Swaying seasonal branch / hanging lantern / firework corner ornament rendered inside header or greeting card.
 */
export function SeasonalCornerOrnament({
  kind,
  className = '',
}: {
  kind: SeasonalOrnamentKind;
  className?: string;
}) {
  if (kind === 'mai_branch') {
    // Graceful swaying golden apricot blossom branch (Cành hoa mai vàng)
    return (
      <svg
        width="74"
        height="50"
        viewBox="0 0 84 56"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ou-seasonal-sway origin-top-right ${className}`}
      >
        <path
          d="M82 3C65 10 49 20 26 24C16 26 9 30 4 36"
          stroke="#92400e"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M52 17C46 27 42 35 35 42"
          stroke="#92400e"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Leaf buds */}
        <ellipse cx="64" cy="11" rx="4" ry="2" transform="rotate(-25 64 11)" fill="#4ade80" />
        <ellipse cx="32" cy="21" rx="3.6" ry="1.8" transform="rotate(15 32 21)" fill="#4ade80" />
        {/* Blossom 1 */}
        <g transform="translate(55 15) scale(0.72)">
          <circle cx="0" cy="-6" r="4.2" fill="#facc15" />
          <circle cx="5.7" cy="-1.8" r="4.2" fill="#fde047" />
          <circle cx="3.5" cy="4.8" r="4.2" fill="#facc15" />
          <circle cx="-3.5" cy="4.8" r="4.2" fill="#fde047" />
          <circle cx="-5.7" cy="-1.8" r="4.2" fill="#facc15" />
          <circle cx="0" cy="0" r="2.6" fill="#d97706" />
        </g>
        {/* Blossom 2 */}
        <g transform="translate(26 25) scale(0.84)">
          <circle cx="0" cy="-6" r="4.2" fill="#fde047" />
          <circle cx="5.7" cy="-1.8" r="4.2" fill="#facc15" />
          <circle cx="3.5" cy="4.8" r="4.2" fill="#fde047" />
          <circle cx="-3.5" cy="4.8" r="4.2" fill="#facc15" />
          <circle cx="-5.7" cy="-1.8" r="4.2" fill="#fde047" />
          <circle cx="0" cy="0" r="2.7" fill="#dc2626" />
        </g>
        {/* Blossom 3 */}
        <g transform="translate(38 40) scale(0.66)">
          <circle cx="0" cy="-6" r="4.2" fill="#facc15" />
          <circle cx="5.7" cy="-1.8" r="4.2" fill="#fde047" />
          <circle cx="3.5" cy="4.8" r="4.2" fill="#facc15" />
          <circle cx="-3.5" cy="4.8" r="4.2" fill="#fde047" />
          <circle cx="-5.7" cy="-1.8" r="4.2" fill="#facc15" />
          <circle cx="0" cy="0" r="2.5" fill="#d97706" />
        </g>
      </svg>
    );
  }

  if (kind === 'lantern') {
    // Swinging Mid-Autumn lantern + crescent moon
    return (
      <svg
        width="56"
        height="54"
        viewBox="0 0 56 54"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ou-seasonal-sway origin-top ${className}`}
      >
        <line x1="34" y1="0" x2="34" y2="11" stroke="#f59e0b" strokeWidth="1.8" />
        <rect x="28" y="10" width="12" height="3.2" rx="1.4" fill="#fbbf24" />
        <ellipse cx="34" cy="24" rx="11.5" ry="11" fill="#dc2626" stroke="#fbbf24" strokeWidth="1.6" />
        <path d="M29 14c-2.5 5-2.5 15 0 20M39 14c2.5 5 2.5 15 0 20M34 13v22" stroke="#fde047" strokeWidth="1.1" opacity="0.65" />
        <rect x="29" y="34.5" width="10" height="3" rx="1.2" fill="#fbbf24" />
        <path d="M34 38v11M31.5 38l-1 8M36.5 38l1 8" stroke="#f59e0b" strokeWidth="1.4" strokeLinecap="round" />
        {/* Crescent moon beside */}
        <path d="M16 14a6.5 6.5 0 0 1-8.5-8.5 6.5 6.5 0 1 0 8.5 8.5Z" fill="#fde047" opacity="0.9" />
      </svg>
    );
  }

  if (kind === 'snow_pine') {
    // Christmas pine twig + red bauble + snowflake
    return (
      <svg
        width="64"
        height="48"
        viewBox="0 0 64 48"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ou-seasonal-sway origin-top-right ${className}`}
      >
        <path d="M62 4C48 9 36 14 20 14" stroke="#15803d" strokeWidth="3" strokeLinecap="round" />
        <path d="M46 9l-5-6M36 12l-5-6M28 14l-5-5M42 11l-4 7M30 14l-4 7" stroke="#22c55e" strokeWidth="2" strokeLinecap="round" />
        <line x1="36" y1="13" x2="36" y2="23" stroke="#e2e8f0" strokeWidth="1.4" />
        <circle cx="36" cy="29" r="7.5" fill="#dc2626" />
        <circle cx="33.5" cy="26.5" r="2" fill="#fca5a5" opacity="0.7" />
        <path d="M14 26v10M9 31h10M10.5 27.5l7 7M17.5 27.5l-7 7" stroke="#7dd3fc" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }

  if (kind === 'firework') {
    // New Year golden sparkle burst
    return (
      <svg
        width="62"
        height="46"
        viewBox="0 0 62 46"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ou-seasonal-twinkle ${className}`}
      >
        <g stroke="#fbbf24" strokeWidth="1.8" strokeLinecap="round">
          <line x1="38" y1="5" x2="38" y2="12" />
          <line x1="38" y1="24" x2="38" y2="31" />
          <line x1="25" y1="18" x2="32" y2="18" />
          <line x1="44" y1="18" x2="51" y2="18" />
          <line x1="29" y1="9" x2="34" y2="14" />
          <line x1="42" y1="22" x2="47" y2="27" />
          <line x1="47" y1="9" x2="42" y2="14" />
          <line x1="34" y1="22" x2="29" y2="27" />
        </g>
        <circle cx="38" cy="18" r="2.6" fill="#fde047" />
        <path d="M16 14l1.7 4.8L22.5 20.5l-4.8 1.7L16 27l-1.7-4.8-4.8-1.7 4.8-1.7L16 14Z" fill="#38bdf8" />
        <circle cx="54" cy="34" r="2" fill="#fde047" />
      </svg>
    );
  }

  if (kind === 'blossom') {
    return (
      <svg
        width="62"
        height="46"
        viewBox="0 0 62 46"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ou-seasonal-sway origin-top-right ${className}`}
      >
        <path d="M60 4C46 11 33 18 14 21" stroke="#be185d" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
        <g transform="translate(38 14) scale(0.7)">
          <circle cx="0" cy="-5.5" r="4" fill="#f472b6" />
          <circle cx="5.2" cy="-1.7" r="4" fill="#fbcfe8" />
          <circle cx="3.2" cy="4.5" r="4" fill="#f472b6" />
          <circle cx="-3.2" cy="4.5" r="4" fill="#fbcfe8" />
          <circle cx="-5.2" cy="-1.7" r="4" fill="#f472b6" />
          <circle cx="0" cy="0" r="2.4" fill="#fde047" />
        </g>
        <g transform="translate(18 22) scale(0.58)">
          <circle cx="0" cy="-5.5" r="4" fill="#fbcfe8" />
          <circle cx="5.2" cy="-1.7" r="4" fill="#f472b6" />
          <circle cx="3.2" cy="4.5" r="4" fill="#fbcfe8" />
          <circle cx="-3.2" cy="4.5" r="4" fill="#f472b6" />
          <circle cx="-5.2" cy="-1.7" r="4" fill="#fbcfe8" />
          <circle cx="0" cy="0" r="2.4" fill="#fde047" />
        </g>
      </svg>
    );
  }

  // 'star_ribbon' (30/4 - 1/5 & 2/9)
  return (
    <svg
      width="56"
      height="44"
      viewBox="0 0 56 44"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ou-seasonal-sway origin-top-right ${className}`}
    >
      <path d="M52 4C42 12 34 10 22 18" stroke="#ef4444" strokeWidth="3.2" strokeLinecap="round" opacity="0.85" />
      <path d="M40 16l2.2 5 5.4.5-4.1 3.5 1.2 5.3L40 27.5l-4.7 2.8 1.2-5.3-4.1-3.5 5.4-.5L40 16Z" fill="#facc15" />
      <path d="M18 14l1.2 2.8 3 .3-2.3 2 .7 3-2.6-1.6-2.6 1.6.7-3-2.3-2 3-.3L18 14Z" fill="#fde047" />
    </svg>
  );
}

/**
 * Tasteful, dismissible Seasonal Greeting Card shown at the top of `Hôm nay` during active holidays.
 */
export function SeasonalGreetingBanner({
  theme,
  onDismiss,
}: {
  theme: SeasonalThemeSpec;
  onDismiss: () => void;
}) {
  return (
    <section
      className={`relative overflow-hidden p-4 sm:p-5 rounded-2xl border space-y-1.5 ${theme.surfaceClass}`}
    >
      <SeasonalCornerOrnament
        kind={theme.ornamentKind}
        className="absolute top-0 right-8 opacity-90"
      />
      <div className="relative z-10 flex items-start justify-between gap-2.5">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${theme.badgeClass}`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          {theme.badge}
        </span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Ẩn lời chúc mùa lễ"
          title="Ẩn lời chúc này"
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60 transition cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="relative z-10 text-sm sm:text-base font-bold text-white leading-snug pr-12">
        {theme.headline}
      </div>
      <p className="relative z-10 text-xs text-slate-300 leading-relaxed pr-6">
        {theme.greeting}
      </p>
    </section>
  );
}
