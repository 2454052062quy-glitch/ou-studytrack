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
 * Reusable, storybook-quality seasonal miniature illustration for all 8 Vietnamese holidays.
 * Uses `idPrefix` so multiple responsive instances never collide on SVG gradient IDs in Safari/iOS.
 */
export function SeasonalCornerArt({
  theme,
  className = '',
  idPrefix = 'sc',
}: {
  theme: SeasonalThemeSpec;
  className?: string;
  idPrefix?: string;
}) {
  if (theme.id === 'tet') {
    // Potted Southern Vietnamese Golden Hoa Mai Tree (Chậu Mai Vàng Ngày Tết) with lucky red ceramic pot & mini Bao Lì Xì!
    return (
      <svg viewBox="0 0 132 152" fill="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={`${idPrefix}MaiPot`} x1="66" y1="104" x2="66" y2="146" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ef4444" />
            <stop offset="1" stopColor="#991b1b" />
          </linearGradient>
        </defs>

        {/* Woody gnarled mai trunk & graceful upward branches */}
        <path d="M66 112C65 94 61 82 54 68C48 56 38 46 26 42" stroke="#78350f" strokeWidth="5.2" strokeLinecap="round" />
        <path d="M64 102C70 84 82 70 100 58" stroke="#78350f" strokeWidth="4.4" strokeLinecap="round" />
        <path d="M60 80C66 60 72 42 74 22" stroke="#92400e" strokeWidth="3.8" strokeLinecap="round" />
        <path d="M48 60C44 46 46 34 52 24" stroke="#92400e" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M82 70C92 74 102 74 112 68" stroke="#92400e" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M52 72C40 76 30 76 20 70" stroke="#92400e" strokeWidth="2.4" strokeLinecap="round" />

        {/* Tender green spring leaves */}
        <ellipse cx="44" cy="48" rx="7.5" ry="3.2" transform="rotate(-32 44 48)" fill="#22c55e" />
        <ellipse cx="86" cy="54" rx="7.5" ry="3.2" transform="rotate(26 86 54)" fill="#4ade80" />
        <ellipse cx="64" cy="36" rx="7" ry="3" transform="rotate(-18 64 36)" fill="#22c55e" />
        <ellipse cx="96" cy="76" rx="6.5" ry="2.8" transform="rotate(14 96 76)" fill="#4ade80" />
        <ellipse cx="36" cy="74" rx="6.5" ry="2.8" transform="rotate(-15 36 74)" fill="#22c55e" />

        {/* Two cute tiny red-gold Bao Lì Xì hanging from side branches */}
        <g>
          <line x1="34" y1="60" x2="34" y2="72" stroke="#facc15" strokeWidth="1.4" />
          <rect x="27" y="72" width="14" height="19" rx="2.8" fill="#dc2626" stroke="#facc15" strokeWidth="1.2" />
          <circle cx="34" cy="80" r="2.7" fill="#fde047" />
        </g>
        <g>
          <line x1="98" y1="64" x2="98" y2="75" stroke="#facc15" strokeWidth="1.4" />
          <rect x="91" y="75" width="14" height="19" rx="2.8" fill="#dc2626" stroke="#facc15" strokeWidth="1.2" />
          <circle cx="98" cy="83" r="2.7" fill="#fde047" />
        </g>

        {/* 9 Lush 5-petal Golden Hoa Mai Blossoms */}
        {[
          [74, 22, 1.04],
          [52, 27, 0.96],
          [94, 42, 0.94],
          [32, 43, 0.96],
          [66, 48, 1.08],
          [106, 61, 0.9],
          [48, 64, 0.92],
          [82, 66, 0.95],
          [22, 68, 0.82],
        ].map(([cx, cy, sc], idx) => (
          <g key={idx} transform={`translate(${cx} ${cy}) scale(${sc})`}>
            <ellipse cx="0" cy="-6.2" rx="3.4" ry="4.5" fill="#facc15" />
            <ellipse cx="5.9" cy="-1.9" rx="3.4" ry="4.5" fill="#fde047" transform="rotate(72 5.9 -1.9)" />
            <ellipse cx="3.6" cy="5" rx="3.4" ry="4.5" fill="#facc15" transform="rotate(144 3.6 5)" />
            <ellipse cx="-3.6" cy="5" rx="3.4" ry="4.5" fill="#fde047" transform="rotate(-144 -3.6 5)" />
            <ellipse cx="-5.9" cy="-1.9" rx="3.4" ry="4.5" fill="#facc15" transform="rotate(-72 -5.9 -1.9)" />
            <circle cx="0" cy="0" r="2.7" fill="#d97706" />
          </g>
        ))}

        {/* Golden buds */}
        <circle cx="66" cy="12" r="2.8" fill="#fde047" />
        <circle cx="114" cy="54" r="2.6" fill="#facc15" />
        <circle cx="20" cy="40" r="2.6" fill="#fde047" />

        {/* Traditional Crimson & Gold Vietnamese Ceramic Pot */}
        <ellipse cx="66" cy="109" rx="28" ry="5.5" fill="#451a03" />
        <path d="M36 108C36 105 40 103 44 103H88C92 103 96 105 96 108L94 114H38L36 108Z" fill="#dc2626" stroke="#facc15" strokeWidth="1.8" />
        <path d="M40 114H92L86 142C85 145 82 147 78 147H54C50 147 47 145 46 142L40 114Z" fill={`url(#${idPrefix}MaiPot)`} stroke="#facc15" strokeWidth="1.8" />
        {/* Gold diamond emblem on the pot */}
        <rect x="60.5" y="123.5" width="11" height="11" rx="1.8" transform="rotate(45 66 129)" fill="#facc15" stroke="#fef08a" strokeWidth="1" />
        <circle cx="66" cy="129" r="2.4" fill="#b91c1c" />
      </svg>
    );
  }

  if (theme.id === 'christmas') {
    // Cozy illustrated 3-tier Snow-Capped Christmas Tree with warm fairy lights, star & mini gift box
    return (
      <svg viewBox="0 0 120 148" fill="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={`${idPrefix}TreeT1`} x1="60" y1="18" x2="60" y2="62" gradientUnits="userSpaceOnUse">
            <stop stopColor="#4ade80" />
            <stop offset="1" stopColor="#16a34a" />
          </linearGradient>
          <linearGradient id={`${idPrefix}TreeT2`} x1="60" y1="40" x2="60" y2="92" gradientUnits="userSpaceOnUse">
            <stop stopColor="#22c55e" />
            <stop offset="1" stopColor="#15803d" />
          </linearGradient>
          <linearGradient id={`${idPrefix}TreeT3`} x1="60" y1="66" x2="60" y2="124" gradientUnits="userSpaceOnUse">
            <stop stopColor="#16a34a" />
            <stop offset="1" stopColor="#14532d" />
          </linearGradient>
        </defs>

        <circle cx="60" cy="17" r="15" fill="#fde047" opacity="0.22" className="ou-seasonal-twinkle" />
        <rect x="52" y="118" width="16" height="19" rx="4" fill="#92400e" />
        <rect x="52" y="118" width="6" height="19" rx="3" fill="#b45309" opacity="0.55" />

        <path
          d="M60 66C41 84 22 104 16 116C14 120.5 18.5 123.5 25 122.5C37 120.5 48 124 60 124C72 124 83 120.5 95 122.5C101.5 123.5 106 120.5 104 116C98 104 79 84 60 66Z"
          fill={`url(#${idPrefix}TreeT3)`}
        />
        <path
          d="M23 117C32 114 40 119 50 117C60 115 68 119 78 117C86 115 92 118 97 116"
          stroke="#e0f2fe"
          strokeWidth="3.2"
          strokeLinecap="round"
          opacity="0.88"
        />

        <path
          d="M60 40C44 57 29 73 24 84C22 88.5 26.5 91.5 33 90.5C43 89 51 92 60 92C69 92 77 89 87 90.5C93.5 91.5 98 88.5 96 84C91 73 76 57 60 40Z"
          fill={`url(#${idPrefix}TreeT2)`}
        />
        <path
          d="M31 85C39 82 46 87 55 85C65 83 72 87 82 85C86 84 89 85 90 85"
          stroke="#f0f9ff"
          strokeWidth="2.8"
          strokeLinecap="round"
          opacity="0.9"
        />

        <path
          d="M60 19C49 33 38 46 34 55C32 59 36 62 42 61C49 59.8 54 62 60 62C66 62 71 59.8 78 61C84 62 88 59 86 55C82 46 71 33 60 19Z"
          fill={`url(#${idPrefix}TreeT1)`}
        />
        <path
          d="M41 55C47 53 53 56 60 55C67 54 73 56 79 55"
          stroke="#ffffff"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.9"
        />

        <path d="M40 50C51 55 67 54 78 48" stroke="#fde047" strokeWidth="1.5" strokeLinecap="round" opacity="0.75" />
        <path d="M31 77C47 84 71 83 88 75" stroke="#fde047" strokeWidth="1.6" strokeLinecap="round" opacity="0.75" />
        <path d="M24 106C45 114 75 113 95 104" stroke="#fde047" strokeWidth="1.7" strokeLinecap="round" opacity="0.75" />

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

        <g fill="#fef08a" className="ou-seasonal-twinkle">
          <circle cx="61" cy="37" r="1.8" />
          <circle cx="54" cy="69" r="1.9" />
          <circle cx="71" cy="84" r="1.8" />
          <circle cx="47" cy="96" r="2" />
          <circle cx="68" cy="112" r="1.9" />
        </g>

        <path
          d="M60 4l2.9 6.6 7.2.6-5.5 4.7 1.7 7L60 19.2l-6.3 3.7 1.7-7-5.5-4.7 7.2-.6L60 4Z"
          fill="#facc15"
          stroke="#fef08a"
          strokeWidth="1"
          strokeLinejoin="round"
        />

        <rect x="74" y="121" width="21" height="16" rx="3" fill="#dc2626" />
        <rect x="83" y="121" width="3.5" height="16" fill="#facc15" />
        <rect x="74" y="127.5" width="21" height="3" fill="#facc15" />
        <path d="M84.5 121c-2.5-3.5-6-2.5-4.8 0M84.8 121c2.5-3.5 6-2.5 4.8 0" stroke="#fde047" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (theme.id === 'reunification' || theme.id === 'national_day') {
    // Authentic proud waving Vietnamese National Flag (Cờ Đỏ Sao Vàng) on a golden flagpole & pedestal!
    return (
      <svg viewBox="0 0 132 146" fill="none" aria-hidden="true" className={className}>
        <defs>
          <linearGradient id={`${idPrefix}VnFlag`} x1="28" y1="22" x2="118" y2="78" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ef4444" />
            <stop offset="0.48" stopColor="#dc2626" />
            <stop offset="0.76" stopColor="#b91c1c" />
            <stop offset="1" stopColor="#dc2626" />
          </linearGradient>
          <linearGradient id={`${idPrefix}VnPole`} x1="22" y1="16" x2="28" y2="16" gradientUnits="userSpaceOnUse">
            <stop stopColor="#fde047" />
            <stop offset="0.5" stopColor="#eab308" />
            <stop offset="1" stopColor="#a16207" />
          </linearGradient>
        </defs>

        <path d="M12 140C12 136 16 133 25 133C34 133 38 136 38 140V143H12V140Z" fill="#ca8a04" stroke="#fde047" strokeWidth="1.4" />
        <rect x="17" y="129" width="16" height="5" rx="2" fill="#eab308" />

        <rect x="22.5" y="18" width="5" height="113" rx="2.5" fill={`url(#${idPrefix}VnPole)`} />
        <circle cx="25" cy="15" r="5.2" fill="#facc15" stroke="#fef08a" strokeWidth="1.2" />

        <path
          d="M27.5 23C46 16 66 30 88 23C101 19 112 20 120 24V80C111 76 100 75 88 79C66 86 46 72 27.5 79V23Z"
          fill={`url(#${idPrefix}VnFlag)`}
          stroke="#991b1b"
          strokeWidth="1"
        />
        <path d="M44 21.5C52 21.5 58 24 64 25.5V79.5C58 78 52 76 44 76V21.5Z" fill="#ffffff" opacity="0.12" />
        <path d="M84 24C90 22.5 96 21 102 21V77C96 77 90 78.5 84 80V24Z" fill="#7f1d1d" opacity="0.22" />

        <path
          d="M73 35L77.1 46.8L89.6 47.1L79.7 54.6L83.3 66.6L73 59.5L62.7 66.6L66.3 54.6L56.4 47.1L68.9 46.8L73 35Z"
          fill="#facc15"
          stroke="#fef08a"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />

        <path d="M114 96l1.8 4.4 4.4 1.8-4.4 1.8-1.8 4.4-1.8-4.4-4.4-1.8 4.4-1.8 1.8-4.4Z" fill="#fde047" className="ou-seasonal-twinkle" />
        <circle cx="96" cy="96" r="2.2" fill="#facc15" opacity="0.85" />
      </svg>
    );
  }

  if (theme.id === 'mid_autumn') {
    // Iconic Vietnamese Mid-Autumn Scene: Glowing Full Moon + 5-point Red-Gold Star Lantern (Đèn Ông Sao) + Soft Clouds
    return (
      <svg viewBox="0 0 132 146" fill="none" aria-hidden="true" className={className}>
        <defs>
          <radialGradient id={`${idPrefix}MoonHalo`} cx="0.5" cy="0.5" r="0.5">
            <stop stopColor="#fef08a" stopOpacity="0.95" />
            <stop offset="0.65" stopColor="#facc15" stopOpacity="0.5" />
            <stop offset="1" stopColor="#facc15" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="68" cy="52" r="46" fill={`url(#${idPrefix}MoonHalo)`} />
        <circle cx="68" cy="52" r="28" fill="#fef08a" />
        <circle cx="58" cy="44" r="5" fill="#fde047" opacity="0.65" />
        <circle cx="78" cy="60" r="3.5" fill="#fde047" opacity="0.6" />

        <g transform="translate(68 78)">
          <circle cx="0" cy="0" r="28" stroke="#facc15" strokeWidth="2.4" fill="rgba(220,38,38,0.16)" />
          <path
            d="M0 -27L7.2 -8.2L27.2 -7.4L11.5 4.8L17 24.4L0 13.2L-17 24.4L-11.5 4.8L-27.2 -7.4L-7.2 -8.2L0 -27Z"
            fill="#dc2626"
            stroke="#fde047"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="1" r="7.5" fill="#fef08a" opacity="0.9" className="ou-seasonal-twinkle" />
          <rect x="-2.2" y="28" width="4.4" height="24" rx="2" fill="#b45309" />
          <line x1="0" y1="28" x2="-9" y2="44" stroke="#facc15" strokeWidth="2" strokeLinecap="round" />
          <line x1="0" y1="28" x2="9" y2="44" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
        </g>

        <path
          d="M22 134C22 128 27 124 33 124C36 118 44 116 50 120C54 116 62 117 65 122C71 122 76 127 76 134H22Z"
          fill="#fef3c7"
          opacity="0.88"
        />
        <path
          d="M72 138C72 133 77 129 83 129C86 124 94 123 99 127C105 127 110 132 110 138H72Z"
          fill="#fde68a"
          opacity="0.82"
        />
      </svg>
    );
  }

  if (theme.id === 'new_year') {
    // Airy layered champagne gold & cyan firework bursts (no chunky base!)
    return (
      <svg viewBox="0 0 132 132" fill="none" aria-hidden="true" className={className}>
        <defs>
          <radialGradient id={`${idPrefix}NyGlow`} cx="0.5" cy="0.5" r="0.5">
            <stop stopColor="#fde047" stopOpacity="0.55" />
            <stop offset="0.6" stopColor="#38bdf8" stopOpacity="0.18" />
            <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="72" cy="64" r="46" fill={`url(#${idPrefix}NyGlow)`} />

        <g transform="translate(72 64)">
          {Array.from({ length: 12 }, (_, idx) => {
            const deg = idx * 30;
            const isMajor = idx % 2 === 0;
            return (
              <g key={idx} transform={`rotate(${deg})`}>
                <line
                  x1="0"
                  y1={isMajor ? '-12' : '-10'}
                  x2="0"
                  y2={isMajor ? '-36' : '-24'}
                  stroke={isMajor ? '#facc15' : '#38bdf8'}
                  strokeWidth={isMajor ? '2.5' : '1.9'}
                  strokeLinecap="round"
                />
                <circle
                  cx="0"
                  cy={isMajor ? '-40' : '-28'}
                  r={isMajor ? '2.4' : '1.7'}
                  fill={isMajor ? '#fef08a' : '#bae6fd'}
                />
              </g>
            );
          })}
          <circle cx="0" cy="0" r="6.5" fill="#fde047" className="ou-seasonal-twinkle" />
          <circle cx="0" cy="0" r="3.2" fill="#ffffff" />
        </g>

        <path d="M24 38l2.2 6.2 6.2 2.2-6.2 2.2-2.2 6.2-2.2-6.2-6.2-2.2 6.2-2.2 2.2-6.2Z" fill="#38bdf8" className="ou-seasonal-twinkle" />
        <path d="M106 102l2 5.4 5.4 2-5.4 2-2 5.4-2-5.4-5.4-2 5.4-2 2-5.4Z" fill="#fde047" className="ou-seasonal-twinkle" />
      </svg>
    );
  }

  if (theme.id === 'teachers_day') {
    // Warm Vietnamese 20/11 Tribute Sunflower Bouquet (Bó Hoa Hướng Dương Tri Ân)
    return (
      <svg viewBox="0 0 132 146" fill="none" aria-hidden="true" className={className}>
        <path d="M36 74L66 140L96 74L66 64L36 74Z" fill="#fef3c7" stroke="#d97706" strokeWidth="2" strokeLinejoin="round" />
        <path d="M42 78L66 134L90 78" fill="#fde68a" opacity="0.7" />
        <ellipse cx="42" cy="60" rx="12" ry="5.5" transform="rotate(-38 42 60)" fill="#16a34a" />
        <ellipse cx="90" cy="60" rx="12" ry="5.5" transform="rotate(38 90 60)" fill="#22c55e" />

        <g transform="translate(66 52)">
          {Array.from({ length: 12 }, (_, idx) => (
            <ellipse
              key={idx}
              cx="0"
              cy="-19"
              rx="5"
              ry="9.5"
              fill={idx % 2 === 0 ? '#facc15' : '#f59e0b'}
              transform={`rotate(${idx * 30})`}
            />
          ))}
          <circle cx="0" cy="0" r="11.5" fill="#78350f" stroke="#b45309" strokeWidth="2" />
          <circle cx="-3" cy="-3" r="1.8" fill="#f59e0b" opacity="0.6" />
          <circle cx="3.5" cy="1.5" r="1.5" fill="#f59e0b" opacity="0.6" />
        </g>

        <g transform="translate(40 68) scale(0.75)">
          <circle cx="0" cy="-7" r="5.5" fill="#fb7185" />
          <circle cx="6.6" cy="-2.2" r="5.5" fill="#fda4af" />
          <circle cx="4.1" cy="5.7" r="5.5" fill="#fb7185" />
          <circle cx="-4.1" cy="5.7" r="5.5" fill="#fda4af" />
          <circle cx="-6.6" cy="-2.2" r="5.5" fill="#fb7185" />
          <circle cx="0" cy="0" r="3.5" fill="#fde047" />
        </g>
        <g transform="translate(92 68) scale(0.75)">
          <circle cx="0" cy="-7" r="5.5" fill="#fda4af" />
          <circle cx="6.6" cy="-2.2" r="5.5" fill="#fb7185" />
          <circle cx="4.1" cy="5.7" r="5.5" fill="#fda4af" />
          <circle cx="-4.1" cy="5.7" r="5.5" fill="#fb7185" />
          <circle cx="-6.6" cy="-2.2" r="5.5" fill="#fda4af" />
          <circle cx="0" cy="0" r="3.5" fill="#fde047" />
        </g>

        <path d="M66 106C56 100 49 104 53 110C56 113 62 110 66 106Z" fill="#dc2626" />
        <path d="M66 106C76 100 83 104 79 110C76 113 70 110 66 106Z" fill="#dc2626" />
        <circle cx="66" cy="106" r="3.5" fill="#facc15" />
      </svg>
    );
  }

  // 8/3 & 20/10 (womens_day): Soft Aesthetic Pastel Pink Rose Bouquet (Bó Hoa Pastel)
  return (
    <svg viewBox="0 0 132 146" fill="none" aria-hidden="true" className={className}>
      <path d="M36 74L66 140L96 74L66 64L36 74Z" fill="#fdf2f8" stroke="#f472b6" strokeWidth="2" strokeLinejoin="round" />
      <path d="M43 79L66 133L89 79" fill="#fce7f3" opacity="0.85" />
      <ellipse cx="38" cy="56" rx="12" ry="5" transform="rotate(-40 38 56)" fill="#4ade80" />
      <ellipse cx="94" cy="56" rx="12" ry="5" transform="rotate(40 94 56)" fill="#22c55e" />
      <ellipse cx="66" cy="30" rx="7" ry="12" fill="#4ade80" />

      {[
        [66, 52, 1.1],
        [44, 66, 0.88],
        [88, 66, 0.88],
      ].map(([cx, cy, sc], idx) => (
        <g key={idx} transform={`translate(${cx} ${cy}) scale(${sc})`}>
          <circle cx="0" cy="-8" r="6.5" fill="#f472b6" />
          <circle cx="7.6" cy="-2.5" r="6.5" fill="#fbcfe8" />
          <circle cx="4.7" cy="6.5" r="6.5" fill="#f472b6" />
          <circle cx="-4.7" cy="6.5" r="6.5" fill="#fbcfe8" />
          <circle cx="-7.6" cy="-2.5" r="6.5" fill="#f472b6" />
          <circle cx="0" cy="0" r="4.5" fill="#ec4899" />
          <circle cx="0" cy="0" r="2.2" fill="#fef08a" />
        </g>
      ))}

      <path d="M66 106C56 100 49 104 53 110C56 113 62 110 66 106Z" fill="#ec4899" />
      <path d="M66 106C76 100 83 104 79 110C76 113 70 110 66 106Z" fill="#ec4899" />
      <circle cx="66" cy="106" r="3.4" fill="#fbcfe8" />
    </svg>
  );
}

/**
 * Soft, flowing, edge-anchored header accent designed specifically for the inline slot
 * right beside "THỨ HAI / Tổng quan hôm nay" on Mobile & Tablet.
 * Uses graceful curving branches, drifting celestial motifs, and silky breeze motion —
 * NEVER places flat-bottomed pots, tree trunks, or pedestals floating awkwardly in mid-air!
 */
export function SeasonalHeaderAccent({
  theme,
  className = '',
}: {
  theme: SeasonalThemeSpec;
  className?: string;
}) {
  const baseCls = `pointer-events-none select-none ou-seasonal-breeze origin-right ${className}`;

  if (theme.id === 'tet') {
    // Graceful, slender golden Hoa Mai branch sweeping organically from the right edge (no floating pot!)
    return (
      <svg viewBox="0 0 128 84" fill="none" aria-hidden="true" className={baseCls}>
        {/* Flowing S-curve dark-amber branch emerging from right edge */}
        <path
          d="M128 16C106 20 88 30 62 40C44 47 28 50 14 48"
          stroke="#92400e"
          strokeWidth="2.6"
          strokeLinecap="round"
          opacity="0.82"
        />
        <path
          d="M96 27C84 44 74 56 58 67"
          stroke="#a16207"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.75"
        />
        <path
          d="M78 34C68 23 56 17 42 15"
          stroke="#a16207"
          strokeWidth="1.7"
          strokeLinecap="round"
          opacity="0.72"
        />
        {/* Delicate spring leaves */}
        <ellipse cx="106" cy="18" rx="6.5" ry="2.6" transform="rotate(-18 106 18)" fill="#22c55e" opacity="0.82" />
        <ellipse cx="52" cy="45" rx="6" ry="2.4" transform="rotate(16 52 45)" fill="#4ade80" opacity="0.8" />
        <ellipse cx="82" cy="48" rx="5.5" ry="2.3" transform="rotate(-38 82 48)" fill="#22c55e" opacity="0.75" />

        {/* Airy 5-petal Golden Hoa Mai blossoms */}
        {[
          [102, 26, 0.92],
          [72, 36, 1.02],
          [38, 46, 0.88],
          [66, 60, 0.84],
          [52, 18, 0.72],
        ].map(([cx, cy, sc], idx) => (
          <g key={idx} transform={`translate(${cx} ${cy}) scale(${sc})`}>
            <ellipse cx="0" cy="-6" rx="3.3" ry="4.4" fill="#facc15" />
            <ellipse cx="5.7" cy="-1.9" rx="3.3" ry="4.4" fill="#fde047" transform="rotate(72 5.7 -1.9)" />
            <ellipse cx="3.5" cy="4.9" rx="3.3" ry="4.4" fill="#facc15" transform="rotate(144 3.5 4.9)" />
            <ellipse cx="-3.5" cy="4.9" rx="3.3" ry="4.4" fill="#fde047" transform="rotate(-144 -3.5 4.9)" />
            <ellipse cx="-5.7" cy="-1.9" rx="3.3" ry="4.4" fill="#facc15" transform="rotate(-72 -5.7 -1.9)" />
            <circle cx="0" cy="0" r="2.5" fill="#d97706" />
          </g>
        ))}

        {/* Soft floating petal & tiny buds */}
        <circle cx="18" cy="48" r="2.6" fill="#fde047" />
        <circle cx="54" cy="68" r="2.3" fill="#facc15" />
        <ellipse cx="26" cy="64" rx="3.4" ry="2.2" transform="rotate(-24 26 64)" fill="#fde047" opacity="0.85" />
      </svg>
    );
  }

  if (theme.id === 'christmas') {
    // Ethereal crystalline snowflakes + soft crimson-bow holly sprig (graceful & airy — no hovering tree trunk!)
    return (
      <svg viewBox="0 0 120 82" fill="none" aria-hidden="true" className={baseCls}>
        <defs>
          <radialGradient id="hdrXmasGlow" cx="0.65" cy="0.45" r="0.5">
            <stop stopColor="#bae6fd" stopOpacity="0.42" />
            <stop offset="1" stopColor="#bae6fd" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="78" cy="38" r="36" fill="url(#hdrXmasGlow)" />

        {/* Soft evergreen holly leaves curving gently from right */}
        <path d="M120 22C102 28 88 32 72 34" stroke="#15803d" strokeWidth="2.4" strokeLinecap="round" opacity="0.75" />
        <ellipse cx="102" cy="24" rx="9" ry="4.2" transform="rotate(-22 102 24)" fill="#16a34a" opacity="0.88" />
        <ellipse cx="94" cy="37" rx="8.5" ry="4" transform="rotate(24 94 37)" fill="#22c55e" opacity="0.88" />
        <ellipse cx="78" cy="32" rx="7.5" ry="3.5" transform="rotate(-12 78 32)" fill="#16a34a" opacity="0.85" />
        {/* Glossy ruby holly berries cluster */}
        <circle cx="90" cy="30" r="3.4" fill="#ef4444" />
        <circle cx="96" cy="33" r="3.1" fill="#dc2626" />
        <circle cx="92" cy="36" r="2.9" fill="#ef4444" />
        <circle cx="89" cy="29" r="0.9" fill="#ffffff" opacity="0.7" />

        {/* Delicate sky-blue crystalline snowflakes drifting gracefully */}
        <g transform="translate(50 28)" stroke="#38bdf8" strokeWidth="1.9" strokeLinecap="round">
          <path d="M0 -13v26M-13 0h26M-9.2 -9.2l18.4 18.4M9.2 -9.2l-18.4 18.4" />
          <circle cx="0" cy="0" r="2.4" fill="#bae6fd" stroke="none" />
        </g>
        <g transform="translate(26 52)" stroke="#0ea5e9" strokeWidth="1.5" strokeLinecap="round" opacity="0.82">
          <path d="M0 -8v16M-8 0h16M-5.6 -5.6l11.2 11.2M5.6 -5.6l-11.2 11.2" />
        </g>
        {/* Warm twinkling star glint */}
        <path d="M74 58l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8 1.8-5Z" fill="#facc15" className="ou-seasonal-twinkle" />
      </svg>
    );
  }

  if (theme.id === 'reunification' || theme.id === 'national_day') {
    // Graceful waving Vietnamese Red Flag sweeping gently from a slender diagonal gold pole (no floating blocky pedestal!)
    return (
      <svg viewBox="0 0 120 82" fill="none" aria-hidden="true" className={baseCls}>
        <defs>
          <linearGradient id="hdrVnFlag" x1="42" y1="14" x2="108" y2="54" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ef4444" />
            <stop offset="0.52" stopColor="#dc2626" />
            <stop offset="0.8" stopColor="#b91c1c" />
            <stop offset="1" stopColor="#dc2626" />
          </linearGradient>
        </defs>
        {/* Soft flowing golden wind ribbon behind */}
        <path d="M120 66C92 64 70 72 34 68" stroke="#facc15" strokeWidth="1.8" strokeLinecap="round" opacity="0.45" />
        {/* Slender tilted gold staff anchored organically toward bottom-right */}
        <line x1="44" y1="14" x2="36" y2="74" stroke="#eab308" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="44.3" cy="12" r="3.4" fill="#facc15" stroke="#fef08a" strokeWidth="1" />

        {/* Authentic 3:2 waving Vietnamese Red Flag */}
        <path
          d="M45 17C61 11 76 23 93 17C102 14 109 15 114 18V56C108 53 101 52 93 55C76 61 61 49 45 55V17Z"
          fill="url(#hdrVnFlag)"
          stroke="#991b1b"
          strokeWidth="0.9"
        />
        <path d="M58 16C64 16 69 18 73 19V55C69 54 64 52 58 52V16Z" fill="#ffffff" opacity="0.14" />
        <path d="M88 18C93 17 98 16 102 16V54C98 54 93 55 88 56V18Z" fill="#7f1d1d" opacity="0.2" />

        {/* Centered 5-point Golden Star */}
        <path
          d="M79 25.5L81.9 33.7L90.6 33.9L83.7 39.1L86.2 47.4L79 42.5L71.8 47.4L74.3 39.1L67.4 33.9L76.1 33.7L79 25.5Z"
          fill="#facc15"
          stroke="#fef08a"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
        <path d="M22 30l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6 1.6-4.4Z" fill="#facc15" className="ou-seasonal-twinkle" />
      </svg>
    );
  }

  if (theme.id === 'mid_autumn') {
    // Dreamy crescent/full moon + soft cloud + tiny glowing Star Lantern (celestial, naturally airy!)
    return (
      <svg viewBox="0 0 124 84" fill="none" aria-hidden="true" className={baseCls}>
        <defs>
          <radialGradient id="hdrMoonGlow" cx="0.5" cy="0.5" r="0.5">
            <stop stopColor="#fde047" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fde047" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="82" cy="36" r="34" fill="url(#hdrMoonGlow)" />
        <circle cx="82" cy="34" r="19" fill="#fef08a" />
        {/* Soft wispy cloud gliding across the lower moon */}
        <path
          d="M52 58C52 53 56 50 61 50C64 45 71 44 76 47C80 44 87 45 90 49C95 49 99 53 99 58H52Z"
          fill="#fef3c7"
          opacity="0.9"
        />
        {/* Crisp mini Star Lantern tucked beside */}
        <g transform="translate(42 38)">
          <circle cx="0" cy="0" r="14.5" stroke="#facc15" strokeWidth="1.6" fill="rgba(220,38,38,0.14)" />
          <path
            d="M0 -13.5L3.6 -4.1L13.6 -3.7L5.8 2.4L8.5 12.2L0 6.6L-8.5 12.2L-5.8 2.4L-13.6 -3.7L-3.6 -4.1L0 -13.5Z"
            fill="#dc2626"
            stroke="#fde047"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="0.5" r="3.4" fill="#fef08a" />
        </g>
        <path d="M18 22l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5 1.5-4Z" fill="#facc15" className="ou-seasonal-twinkle" />
      </svg>
    );
  }

  if (theme.id === 'new_year') {
    // Pure airy champagne gold & cyan starbursts (effortless, crisp, celebratory!)
    return (
      <svg viewBox="0 0 120 82" fill="none" aria-hidden="true" className={baseCls}>
        <defs>
          <radialGradient id="hdrNyGlow" cx="0.5" cy="0.5" r="0.5">
            <stop stopColor="#fde047" stopOpacity="0.45" />
            <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="78" cy="38" r="34" fill="url(#hdrNyGlow)" />
        <g transform="translate(78 38)">
          {Array.from({ length: 12 }, (_, idx) => {
            const isMajor = idx % 2 === 0;
            return (
              <g key={idx} transform={`rotate(${idx * 30})`}>
                <line
                  x1="0"
                  y1="-8"
                  x2="0"
                  y2={isMajor ? '-24' : '-16'}
                  stroke={isMajor ? '#f59e0b' : '#38bdf8'}
                  strokeWidth={isMajor ? '2.2' : '1.7'}
                  strokeLinecap="round"
                />
                <circle
                  cx="0"
                  cy={isMajor ? '-27.5' : '-19.5'}
                  r={isMajor ? '1.9' : '1.4'}
                  fill={isMajor ? '#fde047' : '#7dd3fc'}
                />
              </g>
            );
          })}
          <circle cx="0" cy="0" r="4.8" fill="#facc15" className="ou-seasonal-twinkle" />
          <circle cx="0" cy="0" r="2.2" fill="#ffffff" />
        </g>
        <path d="M34 24l2 5.6 5.6 2-5.6 2-2 5.6-2-5.6-5.6-2 5.6-2 2-5.6Z" fill="#38bdf8" className="ou-seasonal-twinkle" />
        <path d="M46 58l1.6 4.2 4.2 1.6-4.2 1.6-1.6 4.2-1.6-4.2-4.2-1.6 4.2-1.6 1.6-4.2Z" fill="#facc15" className="ou-seasonal-twinkle" />
        <circle cx="24" cy="52" r="2" fill="#f59e0b" opacity="0.7" />
      </svg>
    );
  }

  if (theme.id === 'teachers_day') {
    // Flowing golden sunflower & warm blossom sprig curving organically from the right edge
    return (
      <svg viewBox="0 0 124 82" fill="none" aria-hidden="true" className={baseCls}>
        <path d="M124 28C100 32 76 38 42 48" stroke="#15803d" strokeWidth="2.4" strokeLinecap="round" opacity="0.78" />
        <ellipse cx="96" cy="24" rx="9" ry="4" transform="rotate(-24 96 24)" fill="#22c55e" opacity="0.85" />
        <ellipse cx="64" cy="48" rx="8" ry="3.5" transform="rotate(24 64 48)" fill="#4ade80" opacity="0.82" />
        {/* Warm golden sunflower */}
        <g transform="translate(82 36) scale(0.92)">
          {Array.from({ length: 12 }, (_, idx) => (
            <ellipse
              key={idx}
              cx="0"
              cy="-14"
              rx="3.8"
              ry="7"
              fill={idx % 2 === 0 ? '#facc15' : '#f59e0b'}
              transform={`rotate(${idx * 30})`}
            />
          ))}
          <circle cx="0" cy="0" r="8.2" fill="#78350f" stroke="#b45309" strokeWidth="1.4" />
        </g>
        {/* Delicate rose blossom bud */}
        <g transform="translate(46 46) scale(0.76)">
          <circle cx="0" cy="-6" r="4.6" fill="#fb7185" />
          <circle cx="5.7" cy="-1.9" r="4.6" fill="#fda4af" />
          <circle cx="3.5" cy="4.9" r="4.6" fill="#fb7185" />
          <circle cx="-3.5" cy="4.9" r="4.6" fill="#fda4af" />
          <circle cx="-5.7" cy="-1.9" r="4.6" fill="#fb7185" />
          <circle cx="0" cy="0" r="2.8" fill="#fde047" />
        </g>
      </svg>
    );
  }

  // 8/3 & 20/10 (womens_day): Soft curving pastel pink sakura branch sweeping from the right edge
  return (
    <svg viewBox="0 0 126 82" fill="none" aria-hidden="true" className={baseCls}>
      <path d="M126 18C104 22 84 32 54 42C38 47 26 49 16 47" stroke="#9d174d" strokeWidth="2.3" strokeLinecap="round" opacity="0.68" />
      <path d="M90 30C78 44 68 55 54 64" stroke="#be185d" strokeWidth="1.8" strokeLinecap="round" opacity="0.62" />
      <ellipse cx="102" cy="18" rx="6.5" ry="2.6" transform="rotate(-18 102 18)" fill="#4ade80" opacity="0.82" />
      <ellipse cx="48" cy="46" rx="6" ry="2.4" transform="rotate(18 48 46)" fill="#22c55e" opacity="0.78" />
      {[
        [98, 28, 0.95],
        [68, 38, 1.02],
        [36, 46, 0.85],
        [60, 58, 0.8],
      ].map(([cx, cy, sc], idx) => (
        <g key={idx} transform={`translate(${cx} ${cy}) scale(${sc})`}>
          <circle cx="0" cy="-6" r="4.4" fill="#f472b6" />
          <circle cx="5.7" cy="-1.9" r="4.4" fill="#fbcfe8" />
          <circle cx="3.5" cy="4.9" r="4.4" fill="#f472b6" />
          <circle cx="-3.5" cy="4.9" r="4.4" fill="#fbcfe8" />
          <circle cx="-5.7" cy="-1.9" r="4.4" fill="#f472b6" />
          <circle cx="0" cy="0" r="2.6" fill="#fef08a" />
        </g>
      ))}
      <ellipse cx="22" cy="60" rx="3.4" ry="2.1" transform="rotate(-22 22 60)" fill="#f472b6" opacity="0.75" />
    </svg>
  );
}

/**
 * Desktop-only grounded bottom-right seasonal art (mobile renders the flowing, edge-anchored
 * `SeasonalHeaderAccent` inline beside "Tổng quan hôm nay" so nothing floats awkwardly in mid-air!).
 */
function SeasonalScreenCornerTree({ theme }: { theme: SeasonalThemeSpec }) {
  return (
    <SeasonalCornerArt
      theme={theme}
      idPrefix="desk"
      className="hidden lg:block fixed bottom-2 right-3 z-[16] w-[112px] xl:w-[130px] h-auto pointer-events-none select-none ou-seasonal-breeze origin-bottom opacity-95 drop-shadow-md"
    />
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
    // Mini authentic waving Vietnamese Red Flag with 5-point Gold Star perched on logo
    return (
      <svg
        width="19"
        height="15"
        viewBox="0 0 26 20"
        fill="none"
        aria-hidden="true"
        className="absolute -top-1.5 -right-2 pointer-events-none drop-shadow-sm ou-seasonal-sway-gentle"
      >
        <rect x="1.5" y="1.5" width="2" height="17" rx="1" fill="#eab308" />
        <path
          d="M3.5 3C9 1.2 14 4.8 23.5 2.8V14.5C14 16.5 9 12.8 3.5 14.5V3Z"
          fill="#dc2626"
          stroke="#991b1b"
          strokeWidth="0.7"
        />
        <path
          d="M13.5 5.2L14.5 8.1L17.6 8.2L15.1 10L16 12.9L13.5 11.2L11 12.9L11.9 10L9.4 8.2L12.5 8.1L13.5 5.2Z"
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
    // Crisp Vietnamese Star Lantern (Đèn Ông Sao) + glowing Full Moon
    return (
      <svg
        width="52"
        height="52"
        viewBox="0 0 56 56"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ou-seasonal-sway-gentle origin-center ${className}`}
      >
        <circle cx="24" cy="24" r="16" fill="#fef08a" opacity="0.32" />
        <circle cx="18" cy="18" r="10" fill="#fef08a" opacity="0.9" />
        <g transform="translate(34 32)">
          <circle cx="0" cy="0" r="14.5" stroke="#facc15" strokeWidth="1.5" fill="rgba(220,38,38,0.16)" />
          <path
            d="M0 -14L3.7 -4.2L14 -3.8L5.9 2.5L8.8 12.6L0 6.8L-8.8 12.6L-5.9 2.5L-14 -3.8L-3.7 -4.2L0 -14Z"
            fill="#dc2626"
            stroke="#fde047"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="0.5" r="3.6" fill="#fef08a" />
        </g>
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
    // Layered golden-cyan chrysanthemum firework burst
    return (
      <svg
        width="56"
        height="50"
        viewBox="0 0 60 54"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ou-seasonal-twinkle ${className}`}
      >
        <g transform="translate(36 24)">
          {Array.from({ length: 10 }, (_, idx) => {
            const isMajor = idx % 2 === 0;
            return (
              <g key={idx} transform={`rotate(${idx * 36})`}>
                <line
                  x1="0"
                  y1="-5"
                  x2="0"
                  y2={isMajor ? '-16' : '-11'}
                  stroke={isMajor ? '#facc15' : '#38bdf8'}
                  strokeWidth={isMajor ? '2' : '1.6'}
                  strokeLinecap="round"
                />
                <circle cx="0" cy={isMajor ? '-18.5' : '-13.5'} r={isMajor ? '1.6' : '1.2'} fill={isMajor ? '#fde047' : '#7dd3fc'} />
              </g>
            );
          })}
          <circle cx="0" cy="0" r="3.4" fill="#fde047" />
        </g>
        <path d="M12 18l1.6 4.6L18.2 24.2l-4.6 1.6L12 30.4l-1.6-4.6-4.6-1.6 4.6-1.6L12 18Z" fill="#38bdf8" />
      </svg>
    );
  }

  if (kind === 'blossom') {
    // Neat clustered pastel blossoms with leaves
    return (
      <svg
        width="54"
        height="48"
        viewBox="0 0 58 52"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ou-seasonal-sway-gentle origin-center ${className}`}
      >
        <ellipse cx="20" cy="30" rx="8" ry="3.6" transform="rotate(-30 20 30)" fill="#4ade80" opacity="0.85" />
        <ellipse cx="42" cy="30" rx="8" ry="3.6" transform="rotate(30 42 30)" fill="#22c55e" opacity="0.85" />
        <g transform="translate(32 22) scale(0.95)">
          <circle cx="0" cy="-6" r="4.6" fill="#f472b6" />
          <circle cx="5.7" cy="-1.9" r="4.6" fill="#fbcfe8" />
          <circle cx="3.5" cy="4.9" r="4.6" fill="#f472b6" />
          <circle cx="-3.5" cy="4.9" r="4.6" fill="#fbcfe8" />
          <circle cx="-5.7" cy="-1.9" r="4.6" fill="#f472b6" />
          <circle cx="0" cy="0" r="2.8" fill="#fde047" />
        </g>
        <g transform="translate(18 32) scale(0.72)">
          <circle cx="0" cy="-6" r="4.4" fill="#fbcfe8" />
          <circle cx="5.7" cy="-1.9" r="4.4" fill="#f472b6" />
          <circle cx="3.5" cy="4.9" r="4.4" fill="#fbcfe8" />
          <circle cx="-3.5" cy="4.9" r="4.4" fill="#f472b6" />
          <circle cx="-5.7" cy="-1.9" r="4.4" fill="#fbcfe8" />
          <circle cx="0" cy="0" r="2.6" fill="#fde047" />
        </g>
      </svg>
    );
  }

  // 'star_ribbon' (30/4 - 1/5 & 2/9): Authentic miniature waving Vietnamese National Flag (Cờ Đỏ Sao Vàng)
  return (
    <svg
      width="54"
      height="48"
      viewBox="0 0 60 52"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ou-seasonal-sway-gentle origin-bottom-left ${className}`}
    >
      <rect x="8" y="8" width="2.8" height="38" rx="1.4" fill="#eab308" />
      <circle cx="9.4" cy="7" r="2.6" fill="#fde047" />
      <path
        d="M10.8 10C21 6.5 32 13.5 48 9.5V35.5C32 39.5 21 32.5 10.8 36V10Z"
        fill="#dc2626"
        stroke="#991b1b"
        strokeWidth="0.9"
      />
      <path d="M19 9.5C23 9.5 26 11 29 11.5V35.5C26 35 23 34 19 34V9.5Z" fill="#ffffff" opacity="0.12" />
      <path
        d="M29.5 15.5L31.4 21L37.2 21.1L32.6 24.6L34.3 30.2L29.5 26.9L24.7 30.2L26.4 24.6L21.8 21.1L27.6 21L29.5 15.5Z"
        fill="#facc15"
      />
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
