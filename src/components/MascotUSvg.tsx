import type { MascotUMood } from '../lib/nightOwlBot';

interface MascotUSvgProps {
  mood: MascotUMood;
  className?: string;
}

/**
 * Official OUMate Mascot "Ú" — minimalist 2D round sleepy owl:
 * - Body: #245477 | Belly: #EAF4FF | Beak & Feet: #FFD580
 * - Sleep cap: #A99BEF | Blush: #F6A6B2 | 4-point OUMate star: #36DFE8
 * Zero neon borders, zero harsh glow; cozy warm bedtime aesthetic.
 */
export function MascotUSvg({ mood, className = 'w-[88px] h-[88px]' }: MascotUSvgProps) {
  const isRubbing = mood === 'rubbing';
  const isYawning = mood === 'yawning';
  const isNodding = mood === 'nodding';
  const isDozing = mood === 'dozing';
  const isBlanket = mood === 'blanket';
  const isStartled = mood === 'startled';
  const isHappy = mood === 'happy';

  const bodyAnimClass = isStartled
    ? 'ou-u-startle'
    : isNodding
      ? 'ou-u-nod'
      : isDozing || isBlanket
        ? 'ou-u-breathe-slow'
        : 'ou-u-breathe';

  const showPillow = isYawning || isNodding || isDozing || isStartled;
  const showZzz = isDozing || isBlanket;

  return (
    <svg
      viewBox="0 0 120 120"
      className={`${className} select-none overflow-visible drop-shadow-[0_6px_12px_rgba(15,23,42,0.28)]`}
      aria-hidden="true"
    >
      {/* Floating warm sleepy Zzz (1h–5h) */}
      {showZzz && (
        <g
          className="ou-u-zzz"
          fill="#EAF4FF"
          fontFamily="ui-rounded, -apple-system, BlinkMacSystemFont, sans-serif"
          fontWeight="800"
        >
          <text x="90" y="28" fontSize="11" opacity="0.88">z</text>
          <text x="99" y="18" fontSize="14" opacity="0.72">Z</text>
        </g>
      )}

      {/* Startled exclamation spark when tapped! */}
      {isStartled && (
        <g className="ou-u-pop" fill="#FFD580">
          <rect x="93" y="13" width="4.5" height="13" rx="2.25" transform="rotate(14 95 19)" />
          <circle cx="93.5" cy="30.5" r="2.6" />
        </g>
      )}

      <g className={bodyAnimClass} style={{ transformOrigin: '60px 98px' }}>
        {/* Soft round feet (#FFD580) */}
        {!isBlanket && (
          <g fill="#FFD580">
            <ellipse cx="45" cy="105" rx="8.5" ry="4.5" />
            <ellipse cx="75" cy="105" rx="8.5" ry="4.5" />
          </g>
        )}

        {/* Round chubby owl body (#245477) */}
        <ellipse cx="60" cy="68" rx="38" ry="37" fill="#245477" />

        {/* Subtle soft ear tufts peeking beneath the sleep cap */}
        <path d="M27 46 Q24 34 35 37 Z" fill="#245477" />
        <path d="M93 46 Q96 34 85 37 Z" fill="#245477" />

        {/* Soft creamy belly (#EAF4FF) */}
        <ellipse cx="60" cy="79" rx="25" ry="23" fill="#EAF4FF" />

        {/* Tiny subtle feather scallops on belly */}
        <g fill="none" stroke="#C5DCF2" strokeWidth="1.8" strokeLinecap="round" opacity="0.85">
          <path d="M48 77 Q51 80 54 77" />
          <path d="M57 81 Q60 84 63 81" />
          <path d="M66 77 Q69 80 72 77" />
        </g>

        {/* Left wing (#1D4563) */}
        {isRubbing ? (
          /* Left wing raised up rubbing eye gently */
          <g className="ou-u-rub" style={{ transformOrigin: '31px 67px' }}>
            <ellipse
              cx="35"
              cy="61"
              rx="10"
              ry="15"
              transform="rotate(34 35 61)"
              fill="#1D4563"
            />
          </g>
        ) : isStartled ? (
          /* Wings flapped slightly outward in surprise */
          <ellipse
            cx="21"
            cy="68"
            rx="9"
            ry="16"
            transform="rotate(26 21 68)"
            fill="#1D4563"
          />
        ) : (
          <ellipse
            cx="25"
            cy="73"
            rx="9"
            ry="16"
            transform="rotate(14 25 73)"
            fill="#1D4563"
          />
        )}

        {/* Right wing (#1D4563) */}
        {isStartled ? (
          <ellipse
            cx="99"
            cy="68"
            rx="9"
            ry="16"
            transform="rotate(-26 99 68)"
            fill="#1D4563"
          />
        ) : (
          <ellipse
            cx="95"
            cy="73"
            rx="9"
            ry="16"
            transform="rotate(-14 95 73)"
            fill="#1D4563"
          />
        )}

        {/* Facial eye mask discs (subtle warm lighter blue-grey) */}
        <circle cx="44" cy="57" r="14.5" fill="#EAF4FF" opacity="0.96" />
        <circle cx="76" cy="57" r="14.5" fill="#EAF4FF" opacity="0.96" />

        {/* Rosy blush cheeks (#F6A6B2) */}
        <ellipse cx="32" cy="67.5" rx="6" ry="3.4" fill="#F6A6B2" opacity="0.72" />
        <ellipse cx="88" cy="67.5" rx="6" ry="3.4" fill="#F6A6B2" opacity="0.72" />

        {/* EYES by mood */}
        {isStartled ? (
          /* Wide awake startled eyes! */
          <g>
            <circle cx="44" cy="57" r="8.2" fill="#13293D" />
            <circle cx="41.5" cy="54.2" r="2.8" fill="#FFFFFF" />
            <circle cx="46.5" cy="59.5" r="1.2" fill="#FFFFFF" />

            <circle cx="76" cy="57" r="8.2" fill="#13293D" />
            <circle cx="73.5" cy="54.2" r="2.8" fill="#FFFFFF" />
            <circle cx="78.5" cy="59.5" r="1.2" fill="#FFFFFF" />
          </g>
        ) : isHappy ? (
          /* Cozy happy curved eyes (^ ^) */
          <g fill="none" stroke="#13293D" strokeWidth="3" strokeLinecap="round">
            <path d="M36 58 Q44 50 52 58" />
            <path d="M68 58 Q76 50 84 58" />
          </g>
        ) : isDozing || isBlanket ? (
          /* Deep asleep closed U-eyes */
          <g fill="none" stroke="#13293D" strokeWidth="2.8" strokeLinecap="round">
            <path d="M36 58 Q44 64.5 52 58" />
            <path d="M68 58 Q76 64.5 84 58" />
          </g>
        ) : isYawning ? (
          /* Squinting tightly while yawning */
          <g fill="none" stroke="#13293D" strokeWidth="2.8" strokeLinecap="round">
            <path d="M36.5 56 Q44 61 51.5 56" />
            <path d="M68.5 56 Q76 61 83.5 56" />
          </g>
        ) : (
          /* Big sleepy eyes with droopy heavy eyelids (rubbing = 45% droop, nodding = 62% droop) */
          <g className="ou-u-slow-blink" style={{ transformOrigin: '60px 57px' }}>
            {/* Pupils */}
            <circle cx="44" cy="59" r="6.8" fill="#13293D" />
            <circle cx="42" cy="57" r="2.1" fill="#FFFFFF" />

            <circle cx="76" cy="59" r="6.8" fill="#13293D" />
            <circle cx="74" cy="57" r="2.1" fill="#FFFFFF" />

            {/* Heavy droopy upper eyelids in body blue #245477 */}
            <path
              d={
                isNodding
                  ? 'M29 56 Q44 61.5 59 56 L59 42 L29 42 Z'
                  : 'M29 52 Q44 57 59 52 L59 42 L29 42 Z'
              }
              fill="#245477"
            />
            <path
              d={
                isNodding
                  ? 'M61 56 Q76 61.5 91 56 L91 42 L61 42 Z'
                  : 'M61 52 Q76 57 91 52 L91 42 L61 42 Z'
              }
              fill="#245477"
            />
            {/* Soft eyelid crease line */}
            <path
              d={isNodding ? 'M31 56.5 Q44 61 57 56.5' : 'M31 52.5 Q44 56.5 57 52.5'}
              fill="none"
              stroke="#193A52"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d={isNodding ? 'M63 56.5 Q76 61 89 56.5' : 'M63 52.5 Q76 56.5 89 52.5'}
              fill="none"
              stroke="#193A52"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Cute small yellow beak (#FFD580) + yawn mouth when yawning */}
        {isYawning ? (
          <g className="ou-u-yawn" style={{ transformOrigin: '60px 67px' }}>
            <path d="M55 61.5 Q60 58.5 65 61.5 L60 65 Z" fill="#FFD580" />
            <ellipse cx="60" cy="68.5" rx="5.2" ry="6.2" fill="#E58B97" stroke="#FFD580" strokeWidth="1.8" />
          </g>
        ) : (
          <path
            d="M54.5 62.5 Q60 60.5 65.5 62.5 Q62.8 68 60 69.5 Q57.2 68 54.5 62.5 Z"
            fill="#FFD580"
          />
        )}

        {/* Cozy little sleep cap (#A99BEF) draped softly to the side with OUMate 4-point star (#36DFE8) */}
        <g>
          {/* Main cap droop */}
          <path
            d="M27 42 C31 18 59 10 82 20 C94 25 102 36 104 49 C96 47 91 42 87 38 C76 34 45 34 27 42 Z"
            fill="#A99BEF"
          />
          {/* Cap cuff band */}
          <path
            d="M24 41 C43 32 76 32 94 41 C95 45 92 48 88 47 C72 40 46 40 30 47 C26 48 23 45 24 41 Z"
            fill="#C7BEF8"
          />
          {/* Hanging OUMate 4-point star (#36DFE8) at cap tip */}
          <path
            fill="#36DFE8"
            d="M104 42 C105.4 47.4 106.8 48.8 112.2 50.2 C106.8 51.6 105.4 53 104 58.4 C102.6 53 101.2 51.6 95.8 50.2 C101.2 48.8 102.6 47.4 104 42 Z"
          />
        </g>

        {/* Cozy little pillow hugged by Ú (23h–3h & startled) */}
        {showPillow && !isBlanket && (
          <g transform="translate(0, 2)">
            {/* Pillow shape */}
            <path
              d="M36 77 Q60 73 84 77 Q88 89 84 100 Q60 104 36 100 Q32 89 36 77 Z"
              fill="#F5F0FF"
              stroke="#C9C0EC"
              strokeWidth="1.6"
            />
            {/* Tiny pastel star embroidery on pillow */}
            <path
              fill="#A99BEF"
              opacity="0.7"
              d="M60 83 C60.7 86.2 61.6 87 64.8 87.8 C61.6 88.5 60.7 89.4 60 92.6 C59.3 89.4 58.4 88.5 55.2 87.8 C58.4 87 59.3 86.2 60 83 Z"
            />
            {/* Cute wing tips hugging over the pillow edges */}
            <ellipse cx="36" cy="87" rx="7" ry="5" transform="rotate(18 36 87)" fill="#1D4563" />
            <ellipse cx="84" cy="87" rx="7" ry="5" transform="rotate(-18 84 87)" fill="#1D4563" />
          </g>
        )}

        {/* After 3h: Ú pulls a warm cozy blanket all the way up and sleeps completely! =)))) */}
        {isBlanket && (
          <g>
            {/* Blanket mound covering body & beak */}
            <path
              d="M16 74 C32 64 88 64 104 74 C107 88 102 104 92 109 L28 109 C18 104 13 88 16 74 Z"
              fill="#A99BEF"
            />
            {/* Soft folded top edge of blanket */}
            <path
              d="M16 74 C34 65 86 65 104 74 C104 79 101 82 97 82 C78 75 42 75 23 82 C19 82 16 79 16 74 Z"
              fill="#EAF4FF"
            />
            {/* Tiny OUMate star pattern on blanket */}
            <path
              fill="#36DFE8"
              opacity="0.85"
              d="M60 88 C61 92 62 93 66 94 C62 95 61 96 60 100 C59 96 58 95 54 94 C58 93 59 92 60 88 Z"
            />
            {/* Tiny sleepy paw resting on top of blanket edge */}
            <ellipse cx="42" cy="74" rx="6" ry="3.8" fill="#1D4563" />
          </g>
        )}
      </g>
    </svg>
  );
}
