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
 * Lush, handcrafted swaying seasonal corner tree / branch anchored cleanly to the screen's top-right corner
 * (below mobile sticky header, right at top-right on desktop) + delicate desktop bottom-left accent.
 * 100% pointer-events-none so it adds genuine festive warmth across every tab without blocking any button.
 */
function SeasonalScreenCornerTree({ theme }: { theme: SeasonalThemeSpec }) {
  if (theme.id === 'tet') {
    // Iconic swaying Southern Vietnamese Golden Hoa Mai branch with buds, spring leaves & hanging mini Bao Lì Xì!
    return (
      <>
        <svg
          viewBox="0 0 220 175"
          fill="none"
          aria-hidden="true"
          className="fixed top-[56px] md:top-0 right-0 z-[16] w-[124px] sm:w-[162px] lg:w-[114px] 2xl:w-[215px] h-auto pointer-events-none select-none ou-seasonal-sway origin-top-right opacity-90 lg:opacity-80 2xl:opacity-90 drop-shadow-sm"
        >
          {/* Main curved dark-wood mai trunk & sub-twigs */}
          <path
            d="M220 4C185 18 158 34 114 48C86 57 58 64 26 60"
            stroke="#78350f"
            strokeWidth="4.6"
            strokeLinecap="round"
          />
          <path
            d="M178 24C160 52 146 78 118 106"
            stroke="#92400e"
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <path
            d="M138 42C120 26 98 18 76 16"
            stroke="#92400e"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d="M150 68C168 82 184 96 196 118"
            stroke="#92400e"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Tender spring leaves */}
          <ellipse cx="192" cy="14" rx="10" ry="4.2" transform="rotate(-24 192 14)" fill="#22c55e" opacity="0.85" />
          <ellipse cx="94" cy="52" rx="9" ry="3.8" transform="rotate(20 94 52)" fill="#4ade80" opacity="0.85" />
          <ellipse cx="164" cy="56" rx="8.5" ry="3.6" transform="rotate(-48 164 56)" fill="#22c55e" opacity="0.8" />
          <ellipse cx="136" cy="90" rx="8" ry="3.5" transform="rotate(30 136 90)" fill="#4ade80" opacity="0.8" />
          {/* Hanging mini red-gold Bao Lì Xì swaying softly from the lower twig */}
          <g className="ou-seasonal-sway-gentle" style={{ transformOrigin: '164px 72px' }}>
            <line x1="164" y1="72" x2="164" y2="88" stroke="#facc15" strokeWidth="1.6" />
            <rect x="155" y="88" width="18" height="25" rx="3.5" fill="#dc2626" stroke="#facc15" strokeWidth="1.4" />
            <circle cx="164" cy="98" r="3.6" fill="#fde047" />
            <line x1="164" y1="113" x2="164" y2="124" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
          </g>
          {/* 7 Blooming 5-petal Golden Hoa Mai Blossoms */}
          {[
            [184, 28, 1.12],
            [140, 44, 1.05],
            [106, 52, 0.92],
            [62, 60, 0.85],
            [124, 96, 0.95],
            [86, 20, 0.8],
            [192, 112, 0.78],
          ].map(([cx, cy, sc], idx) => (
            <g key={idx} transform={`translate(${cx} ${cy}) scale(${sc})`}>
              <ellipse cx="0" cy="-7" rx="3.8" ry="5" fill="#facc15" />
              <ellipse cx="6.7" cy="-2.2" rx="3.8" ry="5" fill="#fde047" transform="rotate(72 6.7 -2.2)" />
              <ellipse cx="4.1" cy="5.7" rx="3.8" ry="5" fill="#facc15" transform="rotate(144 4.1 5.7)" />
              <ellipse cx="-4.1" cy="5.7" rx="3.8" ry="5" fill="#fde047" transform="rotate(-144 -4.1 5.7)" />
              <ellipse cx="-6.7" cy="-2.2" rx="3.8" ry="5" fill="#facc15" transform="rotate(-72 -6.7 -2.2)" />
              <circle cx="0" cy="0" r="3.1" fill="#d97706" />
            </g>
          ))}
          {/* Unopened golden mai buds */}
          <circle cx="34" cy="58" r="3.5" fill="#fde047" />
          <circle cx="108" cy="112" r="3.2" fill="#facc15" />
          <circle cx="72" cy="14" r="3" fill="#fde047" />
        </svg>

        {/* Lush desktop bottom-right swaying golden Hoa Mai corner tree (never blocks header buttons on 1280px Mac!) */}
        <svg
          viewBox="0 0 180 140"
          fill="none"
          aria-hidden="true"
          className="hidden lg:block fixed bottom-0 right-0 z-[16] w-[156px] xl:w-[185px] h-auto pointer-events-none select-none ou-seasonal-sway-gentle origin-bottom-right opacity-85 drop-shadow-sm"
        >
          <path d="M180 138C144 114 114 96 66 86" stroke="#78350f" strokeWidth="4.2" strokeLinecap="round" />
          <path d="M132 104C116 76 104 54 84 34" stroke="#92400e" strokeWidth="3" strokeLinecap="round" />
          <path d="M148 118C156 92 162 72 170 50" stroke="#92400e" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="152" cy="124" rx="9.5" ry="3.8" transform="rotate(30 152 124)" fill="#22c55e" opacity="0.85" />
          <ellipse cx="96" cy="92" rx="8.5" ry="3.5" transform="rotate(-20 96 92)" fill="#4ade80" opacity="0.85" />
          {[
            [128, 100, 1.08],
            [86, 88, 0.96],
            [92, 46, 0.92],
            [164, 62, 0.85],
            [148, 86, 0.88],
          ].map(([cx, cy, sc], idx) => (
            <g key={idx} transform={`translate(${cx} ${cy}) scale(${sc})`}>
              <ellipse cx="0" cy="-6.8" rx="3.7" ry="4.8" fill="#facc15" />
              <ellipse cx="6.5" cy="-2.1" rx="3.7" ry="4.8" fill="#fde047" transform="rotate(72 6.5 -2.1)" />
              <ellipse cx="4" cy="5.5" rx="3.7" ry="4.8" fill="#facc15" transform="rotate(144 4 5.5)" />
              <ellipse cx="-4" cy="5.5" rx="3.7" ry="4.8" fill="#fde047" transform="rotate(-144 -4 5.5)" />
              <ellipse cx="-6.5" cy="-2.1" rx="3.7" ry="4.8" fill="#facc15" transform="rotate(-72 -6.5 -2.1)" />
              <circle cx="0" cy="0" r="2.9" fill="#d97706" />
            </g>
          ))}
          <circle cx="62" cy="84" r="3.2" fill="#fde047" />
          <circle cx="80" cy="30" r="3" fill="#facc15" />
        </svg>

        {/* Subtle desktop bottom-left companion golden mai sprig */}
        <svg
          viewBox="0 0 130 96"
          fill="none"
          aria-hidden="true"
          className="hidden xl:block fixed bottom-0 left-64 z-[16] w-[124px] h-auto pointer-events-none select-none ou-seasonal-sway-gentle origin-bottom-left opacity-70"
        >
          <path d="M0 94C28 74 52 60 94 52" stroke="#78350f" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M40 68C54 46 66 32 82 22" stroke="#92400e" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="26" cy="76" rx="8" ry="3.4" transform="rotate(-30 26 76)" fill="#22c55e" opacity="0.8" />
          {[
            [52, 62, 0.9],
            [88, 52, 0.8],
            [78, 24, 0.78],
          ].map(([cx, cy, sc], idx) => (
            <g key={idx} transform={`translate(${cx} ${cy}) scale(${sc})`}>
              <ellipse cx="0" cy="-6.5" rx="3.5" ry="4.5" fill="#facc15" />
              <ellipse cx="6.2" cy="-2" rx="3.5" ry="4.5" fill="#fde047" transform="rotate(72 6.2 -2)" />
              <ellipse cx="3.8" cy="5.3" rx="3.5" ry="4.5" fill="#facc15" transform="rotate(144 3.8 5.3)" />
              <ellipse cx="-3.8" cy="5.3" rx="3.5" ry="4.5" fill="#fde047" transform="rotate(-144 -3.8 5.3)" />
              <ellipse cx="-6.2" cy="-2" rx="3.5" ry="4.5" fill="#facc15" transform="rotate(-72 -6.2 -2)" />
              <circle cx="0" cy="0" r="2.7" fill="#d97706" />
            </g>
          ))}
        </svg>
      </>
    );
  }

  if (theme.id === 'christmas') {
    // Cozy illustrated 3-tier Snow-Capped Christmas Tree with warm fairy lights, star & mini gift box
    // (No awkward dangling pine branches!)
    const renderCozyTreeSvg = (className: string, gradPrefix: string) => (
      <svg
        viewBox="0 0 120 148"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <defs>
          <linearGradient id={`${gradPrefix}T1`} x1="60" y1="18" x2="60" y2="62" gradientUnits="userSpaceOnUse">
            <stop stopColor="#4ade80" />
            <stop offset="1" stopColor="#16a34a" />
          </linearGradient>
          <linearGradient id={`${gradPrefix}T2`} x1="60" y1="40" x2="60" y2="92" gradientUnits="userSpaceOnUse">
            <stop stopColor="#22c55e" />
            <stop offset="1" stopColor="#15803d" />
          </linearGradient>
          <linearGradient id={`${gradPrefix}T3`} x1="60" y1="66" x2="60" y2="124" gradientUnits="userSpaceOnUse">
            <stop stopColor="#16a34a" />
            <stop offset="1" stopColor="#14532d" />
          </linearGradient>
        </defs>

        {/* Soft starlight halo */}
        <circle cx="60" cy="17" r="15" fill="#fde047" opacity="0.22" className="ou-seasonal-twinkle" />

        {/* Wooden trunk */}
        <rect x="52" y="118" width="16" height="19" rx="4" fill="#92400e" />
        <rect x="52" y="118" width="6" height="19" rx="3" fill="#b45309" opacity="0.55" />

        {/* Tier 3 (Bottom lush pine foliage) */}
        <path
          d="M60 66C41 84 22 104 16 116C14 120.5 18.5 123.5 25 122.5C37 120.5 48 124 60 124C72 124 83 120.5 95 122.5C101.5 123.5 106 120.5 104 116C98 104 79 84 60 66Z"
          fill={`url(#${gradPrefix}T3)`}
        />
        {/* Soft snow drape on Tier 3 */}
        <path
          d="M23 117C32 114 40 119 50 117C60 115 68 119 78 117C86 115 92 118 97 116"
          stroke="#e0f2fe"
          strokeWidth="3.2"
          strokeLinecap="round"
          opacity="0.88"
        />

        {/* Tier 2 (Middle pine foliage) */}
        <path
          d="M60 40C44 57 29 73 24 84C22 88.5 26.5 91.5 33 90.5C43 89 51 92 60 92C69 92 77 89 87 90.5C93.5 91.5 98 88.5 96 84C91 73 76 57 60 40Z"
          fill={`url(#${gradPrefix}T2)`}
        />
        {/* Soft snow drape on Tier 2 */}
        <path
          d="M31 85C39 82 46 87 55 85C65 83 72 87 82 85C86 84 89 85 90 85"
          stroke="#f0f9ff"
          strokeWidth="2.8"
          strokeLinecap="round"
          opacity="0.9"
        />

        {/* Tier 1 (Top pine crown) */}
        <path
          d="M60 19C49 33 38 46 34 55C32 59 36 62 42 61C49 59.8 54 62 60 62C66 62 71 59.8 78 61C84 62 88 59 86 55C82 46 71 33 60 19Z"
          fill={`url(#${gradPrefix}T1)`}
        />
        <path
          d="M41 55C47 53 53 56 60 55C67 54 73 56 79 55"
          stroke="#ffffff"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.9"
        />

        {/* Delicate golden fairy-light garlands swept across the tree */}
        <path d="M40 50C51 55 67 54 78 48" stroke="#fde047" strokeWidth="1.5" strokeLinecap="round" opacity="0.75" />
        <path d="M31 77C47 84 71 83 88 75" stroke="#fde047" strokeWidth="1.6" strokeLinecap="round" opacity="0.75" />
        <path d="M24 106C45 114 75 113 95 104" stroke="#fde047" strokeWidth="1.7" strokeLinecap="round" opacity="0.75" />

        {/* Tucked-in glossy round ornaments nestled cleanly on the tree */}
        <circle cx="52" cy="46" r="4.2" fill="#ef4444" />
        <circle cx="50.7" cy="44.7" r="1.2" fill="#ffffff" opacity="0.7" />
        <circle cx="69" cy="52" r="3.6" fill="#facc15" />

        <circle cx="43" cy="74" r="4.5" fill="#facc15" />
        <circle cx="41.7" cy="72.7" r="1.2" fill="#ffffff" opacity="0.7" />
        <circle cx="63" cy="78" r="4.8" fill="#ef4444" />
        <circle cx="61.5" cy="76.5" r="1.3" fill="#ffffff" opacity="0.7" />
        <circle cx="79" cy="73" r="4" fill="#38bdf8" />
        <circle cx="77.8" cy="71.8" r="1.1" fill="#ffffff" opacity="0.7" />

        <circle cx="37" cy="103" r="5" fill="#ef4444" />
        <circle cx="35.5" cy="101.5" r="1.4" fill="#ffffff" opacity="0.7" />
        <circle cx="57" cy="108" r="4.4" fill="#38bdf8" />
        <circle cx="55.8" cy="106.8" r="1.2" fill="#ffffff" opacity="0.7" />
        <circle cx="78" cy="104" r="5" fill="#facc15" />
        <circle cx="76.5" cy="102.5" r="1.4" fill="#ffffff" opacity="0.7" />

        {/* Warm twinkling fairy-light dots */}
        <g fill="#fef08a" className="ou-seasonal-twinkle">
          <circle cx="61" cy="37" r="1.8" />
          <circle cx="54" cy="69" r="1.9" />
          <circle cx="71" cy="84" r="1.8" />
          <circle cx="47" cy="96" r="2" />
          <circle cx="68" cy="112" r="1.9" />
        </g>

        {/* Brilliant golden topper star */}
        <path
          d="M60 4l2.9 6.6 7.2.6-5.5 4.7 1.7 7L60 19.2l-6.3 3.7 1.7-7-5.5-4.7 7.2-.6L60 4Z"
          fill="#facc15"
          stroke="#fef08a"
          strokeWidth="1"
          strokeLinejoin="round"
        />

        {/* Mini red & gold gift box nestled neatly beside trunk */}
        <rect x="74" y="121" width="21" height="16" rx="3" fill="#dc2626" />
        <rect x="83" y="121" width="3.5" height="16" fill="#facc15" />
        <rect x="74" y="127.5" width="21" height="3" fill="#facc15" />
        <path d="M84.5 121c-2.5-3.5-6-2.5-4.8 0M84.8 121c2.5-3.5 6-2.5 4.8 0" stroke="#fde047" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );

    return renderCozyTreeSvg(
      'fixed bottom-[64px] md:bottom-2 right-1.5 md:right-3 z-[16] w-[62px] sm:w-[74px] lg:w-[112px] xl:w-[132px] h-auto pointer-events-none select-none ou-seasonal-sway-gentle origin-bottom opacity-92 drop-shadow-md',
      'ouTreeCorner',
    );
  }

  if (theme.id === 'mid_autumn') {
    // Swaying bamboo sprig + glowing pair of Mid-Autumn lanterns & crescent moon!
    return (
      <svg
        viewBox="0 0 200 165"
        fill="none"
        aria-hidden="true"
        className="fixed top-[56px] md:top-0 right-0 z-[16] w-[114px] sm:w-[150px] lg:w-[108px] 2xl:w-[195px] h-auto pointer-events-none select-none ou-seasonal-sway origin-top-right opacity-90 lg:opacity-80 2xl:opacity-90 drop-shadow-sm"
      >
        <path d="M200 8C164 16 130 24 88 22" stroke="#15803d" strokeWidth="3.6" strokeLinecap="round" />
        <ellipse cx="174" cy="14" rx="11" ry="3.5" transform="rotate(-20 174 14)" fill="#22c55e" opacity="0.85" />
        <ellipse cx="110" cy="24" rx="10" ry="3.2" transform="rotate(18 110 24)" fill="#4ade80" opacity="0.8" />
        {/* Crescent moon */}
        <path d="M72 26a13 13 0 1 0 11 19 10.5 10.5 0 1 1-11-19Z" fill="#fde047" opacity="0.92" />
        {/* Primary red-gold lantern */}
        <g className="ou-seasonal-sway-gentle" style={{ transformOrigin: '152px 16px' }}>
          <line x1="152" y1="16" x2="152" y2="38" stroke="#fbbf24" strokeWidth="1.8" />
          <rect x="142" y="36" width="20" height="5" rx="2" fill="#f59e0b" />
          <ellipse cx="152" cy="60" rx="20" ry="19" fill="#dc2626" stroke="#facc15" strokeWidth="1.8" />
          <ellipse cx="152" cy="60" rx="10" ry="18.5" stroke="#fde047" strokeWidth="1.2" opacity="0.65" />
          <path d="M152 50l2.2 5.2 5.6.5-4.3 3.7 1.3 5.5-4.8-2.9-4.8 2.9 1.3-5.5-4.3-3.7 5.6-.5L152 50Z" fill="#fde047" />
          <rect x="143" y="78" width="18" height="4.5" rx="2" fill="#f59e0b" />
          <line x1="152" y1="83" x2="152" y2="104" stroke="#facc15" strokeWidth="2.2" strokeLinecap="round" />
        </g>
        {/* Smaller companion lantern */}
        <g className="ou-seasonal-sway-gentle" style={{ transformOrigin: '112px 22px' }}>
          <line x1="112" y1="22" x2="112" y2="46" stroke="#fbbf24" strokeWidth="1.5" />
          <ellipse cx="112" cy="60" rx="13" ry="12" fill="#ea580c" stroke="#fde047" strokeWidth="1.5" />
          <line x1="112" y1="72" x2="112" y2="86" stroke="#facc15" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      </svg>
    );
  }

  if (theme.id === 'new_year') {
    // Sparkling champagne firework burst & gold ribbons in the top-right sky
    return (
      <svg
        viewBox="0 0 190 140"
        fill="none"
        aria-hidden="true"
        className="fixed top-[56px] md:top-0 right-0 z-[16] w-[108px] sm:w-[140px] lg:w-[106px] 2xl:w-[180px] h-auto pointer-events-none select-none ou-seasonal-twinkle origin-top-right opacity-85 lg:opacity-75 2xl:opacity-85"
      >
        <g stroke="#facc15" strokeWidth="2.4" strokeLinecap="round">
          <line x1="138" y1="14" x2="138" y2="30" />
          <line x1="138" y1="54" x2="138" y2="70" />
          <line x1="110" y1="42" x2="126" y2="42" />
          <line x1="150" y1="42" x2="166" y2="42" />
          <line x1="118" y1="22" x2="129" y2="33" />
          <line x1="147" y1="51" x2="158" y2="62" />
          <line x1="158" y1="22" x2="147" y2="33" />
          <line x1="129" y1="51" x2="118" y2="62" />
        </g>
        <circle cx="138" cy="42" r="4.5" fill="#fde047" />
        <path d="M90 22l2.6 7.4L100 32l-7.4 2.6L90 42l-2.6-7.4L80 32l7.4-2.6L90 22Z" fill="#38bdf8" />
        <path d="M164 84l2.2 6.2 6.2 2.2-6.2 2.2-2.2 6.2-2.2-6.2-6.2-2.2 6.2-2.2 2.2-6.2Z" fill="#fde047" />
        <circle cx="114" cy="78" r="2.8" fill="#f59e0b" />
        <circle cx="174" cy="18" r="2.5" fill="#38bdf8" />
      </svg>
    );
  }

  if (theme.id === 'reunification' || theme.id === 'national_day') {
    // Festive crimson ribbon & brilliant golden stars waving from the top-right corner
    return (
      <svg
        viewBox="0 0 190 140"
        fill="none"
        aria-hidden="true"
        className="fixed top-[56px] md:top-0 right-0 z-[16] w-[112px] sm:w-[144px] lg:w-[108px] 2xl:w-[184px] h-auto pointer-events-none select-none ou-seasonal-sway origin-top-right opacity-85 lg:opacity-75 2xl:opacity-85"
      >
        <path d="M190 6C156 26 128 24 88 46" stroke="#ef4444" strokeWidth="6" strokeLinecap="round" opacity="0.88" />
        <path d="M190 16C162 42 146 56 124 82" stroke="#facc15" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
        <path d="M142 30l4.6 10.8 11.7 1-8.9 7.7 2.7 11.4-10.1-6-10.1 6 2.7-11.4-8.9-7.7 11.7-1L142 30Z" fill="#facc15" />
        <path d="M98 48l2.5 5.8 6.3.5-4.8 4.2 1.4 6.1-5.4-3.2-5.4 3.2 1.4-6.1-4.8-4.2 6.3-.5L98 48Z" fill="#fde047" />
      </svg>
    );
  }

  // 8/3, 20/10 & 20/11: Soft swaying pastel blossom branch
  return (
    <svg
      viewBox="0 0 200 150"
      fill="none"
      aria-hidden="true"
      className="fixed top-[56px] md:top-0 right-0 z-[16] w-[116px] sm:w-[150px] lg:w-[110px] 2xl:w-[192px] h-auto pointer-events-none select-none ou-seasonal-sway origin-top-right opacity-88 lg:opacity-75 2xl:opacity-88"
    >
      <path d="M200 8C166 24 134 38 78 46" stroke="#9d174d" strokeWidth="3.6" strokeLinecap="round" opacity="0.72" />
      <path d="M164 26C152 50 140 72 118 92" stroke="#be185d" strokeWidth="2.6" strokeLinecap="round" opacity="0.68" />
      {[
        [174, 24, 1.05],
        [134, 40, 0.96],
        [94, 46, 0.85],
        [124, 82, 0.9],
      ].map(([cx, cy, sc], idx) => (
        <g key={idx} transform={`translate(${cx} ${cy}) scale(${sc})`}>
          <circle cx="0" cy="-6.5" r="4.5" fill="#f472b6" />
          <circle cx="6.2" cy="-2" r="4.5" fill="#fbcfe8" />
          <circle cx="3.8" cy="5.3" r="4.5" fill="#f472b6" />
          <circle cx="-3.8" cy="5.3" r="4.5" fill="#fbcfe8" />
          <circle cx="-6.2" cy="-2" r="4.5" fill="#f472b6" />
          <circle cx="0" cy="0" r="2.8" fill="#fde047" />
        </g>
      ))}
    </svg>
  );
}

/**
 * Ultra-lightweight pointer-events-none seasonal particles + swaying corner seasonal tree/branch.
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
    <>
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
      <SeasonalScreenCornerTree theme={theme} />
    </>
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
    // Cozy illustrated Christmas Wreath with crimson ribbon bow & golden lights (clean, zero dangling wires!)
    return (
      <svg
        width="50"
        height="50"
        viewBox="0 0 56 56"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ou-seasonal-sway-gentle origin-center ${className}`}
      >
        {/* Plush layered green wreath ring */}
        <circle cx="28" cy="29" r="15.5" stroke="#15803d" strokeWidth="7.5" />
        <circle cx="28" cy="29" r="15.5" stroke="#22c55e" strokeWidth="4" strokeDasharray="6 4" strokeLinecap="round" />
        {/* Warm golden fairy lights + ruby holly berries */}
        <circle cx="16" cy="20" r="2.1" fill="#fde047" />
        <circle cx="40" cy="20" r="2.1" fill="#fde047" />
        <circle cx="13" cy="31" r="2.3" fill="#ef4444" />
        <circle cx="43" cy="31" r="2.3" fill="#ef4444" />
        <circle cx="21" cy="43" r="2" fill="#fde047" />
        <circle cx="35" cy="43" r="2" fill="#fde047" />
        <circle cx="28" cy="44.5" r="2.3" fill="#ef4444" />
        {/* Crisp crimson satin bow perched on top */}
        <path d="M28 14C22 8 15 11 18 16C20 19 25 17 28 14Z" fill="#ef4444" />
        <path d="M28 14C34 8 41 11 38 16C36 19 31 17 28 14Z" fill="#ef4444" />
        <path d="M25.5 16l-3.5 7M30.5 16l3.5 7" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="28" cy="14.5" r="3" fill="#b91c1c" stroke="#fca5a5" strokeWidth="0.9" />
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
        className="absolute top-0 right-11 opacity-90"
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
