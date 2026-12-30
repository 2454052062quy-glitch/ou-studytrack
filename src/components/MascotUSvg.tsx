import type { MascotUMood } from '../lib/nightOwlBot';

interface MascotUSvgProps {
  mood: MascotUMood;
  className?: string;
}

/**
 * Official OUMate Mascot "Ú" — Squishy Mochi Kawaii Owl (v3 — Sumikko/Chiikawa style):
 * - Soft hand-illustrated sticker outline (#1A3A54), plump wide mochi-dumpling silhouette (#245477)
 * - NO stern V-brow, NO stiff penguin eye-goggles: smooth round face, wide-set glossy kawaii eyes
 *   placed low with tiny golden beak (#FFD580) right between them & rosy blush (#F6A6B2) underneath
 * - Soft rounded marshmallow ear nubs + jaunty lavender sleep cap (#A99BEF) + swaying 4-point star (#36DFE8)
 * - Squishy mochi squash-and-stretch bounce, outward-drooping innocent sleepy lids, stubby wiggling wings,
 *   sparkling stars, pulsing snore bubble, cozy pillow & blanket!
 */
export function MascotUSvg({ mood, className = 'w-[84px] h-[84px]' }: MascotUSvgProps) {
  const isRubbing = mood === 'rubbing';
  const isYawning = mood === 'yawning';
  const isNodding = mood === 'nodding';
  const isDozing = mood === 'dozing';
  const isBlanket = mood === 'blanket';
  const isStartled = mood === 'startled';
  const isHappy = mood === 'happy';

  const bodyAnim = isStartled
    ? 'ou-u-startle'
    : isNodding
      ? 'ou-u-nod'
      : isDozing || isBlanket
        ? 'ou-u-sleep-sway'
        : 'ou-u-sway';

  const showPillow = isYawning || isNodding || isDozing || isStartled;
  const showZzz = isDozing || isBlanket;

  return (
    <svg
      viewBox="0 0 140 140"
      className={`${className} select-none overflow-visible drop-shadow-[0_6px_14px_rgba(12,24,40,0.28)]`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="ouUMochiBody" cx="42%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#3976A3" />
          <stop offset="55%" stopColor="#245477" />
          <stop offset="100%" stopColor="#1D4664" />
        </radialGradient>
        <linearGradient id="ouUCapSoft" x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="#C7BCFA" />
          <stop offset="100%" stopColor="#9B8BE8" />
        </linearGradient>
        <linearGradient id="ouUPillowSoft" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#ECE7FC" />
        </linearGradient>
        <linearGradient id="ouUBlanketSoft" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#C4B8FA" />
          <stop offset="100%" stopColor="#9A8AE6" />
        </linearGradient>
      </defs>

      {/* Soft squishy ground shadow */}
      <ellipse
        cx="68"
        cy="126"
        rx="38"
        ry="5.5"
        fill="#0A1522"
        opacity="0.24"
        className="ou-u-shadow"
      />

      {/* Twinkling little fairy sparkles around Ú */}
      <g>
        <path
          className="ou-u-twinkle-1"
          fill="#FFD580"
          d="M14 34 C15.4 38.6 16.7 39.9 21.3 41.3 C16.7 42.7 15.4 44 14 48.6 C12.6 44 11.3 42.7 6.7 41.3 C11.3 39.9 12.6 38.6 14 34 Z"
        />
        <circle className="ou-u-twinkle-2" cx="25" cy="24" r="2.6" fill="#36DFE8" />
        <path
          className="ou-u-twinkle-3"
          fill="#36DFE8"
          d="M122 25 C123 28.6 124 29.6 127.6 30.6 C124 31.6 123 32.6 122 36.2 C121 32.6 120 31.6 116.4 30.6 C120 29.6 121 28.6 122 25 Z"
        />
        <circle className="ou-u-twinkle-1" cx="126" cy="78" r="2.2" fill="#FFD580" />
        {isHappy && (
          <path
            className="ou-u-twinkle-2"
            fill="#F6A6B2"
            d="M18 62 C18 58 23 57 25 60.2 C27 57 32 58 32 62 C32 66.5 25 70.5 25 70.5 C25 70.5 18 66.5 18 62 Z"
          />
        )}
      </g>

      {/* Floating warm Zzz when sleeping */}
      {showZzz && (
        <g
          className="ou-u-zzz"
          fill="#EAF4FF"
          fontFamily="ui-rounded, -apple-system, BlinkMacSystemFont, sans-serif"
          fontWeight="800"
        >
          <text x="103" y="34" fontSize="12" opacity="0.92">z</text>
          <text x="114" y="21" fontSize="16" opacity="0.78">Z</text>
        </g>
      )}

      {/* Bouncy startled marks when tapped */}
      {isStartled && (
        <g className="ou-u-pop">
          <rect
            x="104"
            y="11"
            width="5.5"
            height="16"
            rx="2.75"
            transform="rotate(16 106 19)"
            fill="#FFD580"
            stroke="#1A3A54"
            strokeWidth="1.4"
          />
          <circle
            cx="103"
            cy="32"
            r="3.2"
            fill="#FFD580"
            stroke="#1A3A54"
            strokeWidth="1.4"
          />
        </g>
      )}

      {/* MAIN SQUISHY MOCHI CHARACTER */}
      <g className={bodyAnim} style={{ transformOrigin: '68px 120px' }}>
        {/* Tiny cute chubby rounded feet (#FFD580) */}
        {!isBlanket && (
          <g fill="#FFD580" stroke="#1A3A54" strokeWidth="2.4" strokeLinejoin="round">
            <ellipse cx="51" cy="119" rx="9" ry="5" />
            <ellipse cx="85" cy="119" rx="9" ry="5" />
          </g>
        )}

        {/* Left stubby marshmallow wing (bounces gently or flaps when startled) */}
        {!isRubbing && !isBlanket && (
          <g
            className={isStartled ? 'ou-u-wing-flap-l' : 'ou-u-wing-l'}
            style={{ transformOrigin: '26px 82px' }}
          >
            <path
              d="M27 76 C13 78 10 92 20 98 C26 101 32 96 31 86 Z"
              fill="#245477"
              stroke="#1A3A54"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* Right stubby marshmallow wing */}
        {!isBlanket && (
          <g
            className={isStartled ? 'ou-u-wing-flap-r' : 'ou-u-wing-r'}
            style={{ transformOrigin: '110px 82px' }}
          >
            <path
              d="M109 76 C123 78 126 92 116 98 C110 101 104 96 105 86 Z"
              fill="#245477"
              stroke="#1A3A54"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* Main squishy chubby mochi-owl silhouette with TWO cute soft marshmallow ear nubs! */}
        <path
          d="M41 42
             C32 29 22 33 25 49
             C18 61 17 77 20 92
             C24 111 42 120 68 120
             C94 120 112 111 116 92
             C119 77 118 61 111 49
             C114 33 104 29 95 42
             C86 38 78 36 68 36
             C58 36 50 38 41 42 Z"
          fill="url(#ouUMochiBody)"
          stroke="#1A3A54"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />

        {/* Soft plush top-head highlight (makes Ú feel round & squishy!) */}
        <ellipse
          cx="56"
          cy="47"
          rx="16"
          ry="5.5"
          transform="rotate(-10 56 47)"
          fill="#FFFFFF"
          opacity="0.16"
        />

        {/* Soft creamy round belly (#EAF4FF) — smooth cozy curve, NO harsh goggle mask! */}
        <path
          d="M34 94 C34 73 48 64 68 64 C88 64 102 73 102 94 C102 111 88 118 68 118 C48 118 34 111 34 94 Z"
          fill="#EAF4FF"
        />

        {/* Cute soft U-shaped tummy feathers */}
        <g fill="none" stroke="#B7D2EC" strokeWidth="2.2" strokeLinecap="round">
          <path d="M51 94 Q55 98 59 94" />
          <path d="M64 99 Q68 103 72 99" />
          <path d="M77 94 Q81 98 85 94" />
        </g>

        {/* Soft wide-set creamy eye halos (gentle & fluffy, zero sharp V-dip!) */}
        <ellipse cx="46" cy="68" rx="15" ry="13.5" fill="#EAF4FF" opacity="0.96" />
        <ellipse cx="90" cy="68" rx="15" ry="13.5" fill="#EAF4FF" opacity="0.96" />

        {/* Big squishy kawaii blush cheeks (#F6A6B2) placed right below outer eyes */}
        <ellipse cx="36" cy="79" rx="8.2" ry="4.6" fill="#F6A6B2" opacity="0.82" />
        <ellipse cx="100" cy="79" rx="8.2" ry="4.6" fill="#F6A6B2" opacity="0.82" />
        {/* Tiny cute shine dots inside blush */}
        <circle cx="33.5" cy="77.8" r="1.1" fill="#FFFFFF" opacity="0.7" />
        <circle cx="97.5" cy="77.8" r="1.1" fill="#FFFFFF" opacity="0.7" />

        {/* SUPER CUTE DERPY KAWAII EYES (wide-set, outward-soft sleepy vibe — NEVER stern!) */}
        {isStartled ? (
          /* HUGE round sparkling derpy surprised eyes! */
          <g>
            <circle cx="46" cy="67" r="9.2" fill="#142638" />
            <circle cx="42.8" cy="63.5" r="3.4" fill="#FFFFFF" />
            <circle cx="49.2" cy="70.2" r="1.6" fill="#FFFFFF" />
            <circle cx="48.5" cy="63.5" r="1.2" fill="#36DFE8" />

            <circle cx="90" cy="67" r="9.2" fill="#142638" />
            <circle cx="86.8" cy="63.5" r="3.4" fill="#FFFFFF" />
            <circle cx="93.2" cy="70.2" r="1.6" fill="#FFFFFF" />
            <circle cx="92.5" cy="63.5" r="1.2" fill="#36DFE8" />
          </g>
        ) : isHappy ? (
          /* Happy crescent smiling eyes (^ ^) */
          <g fill="none" stroke="#142638" strokeWidth="3.4" strokeLinecap="round">
            <path d="M38 69 Q46 60 54 69" />
            <path d="M82 69 Q90 60 98 69" />
          </g>
        ) : isDozing || isBlanket ? (
          /* Peaceful sweet closed sleeping eyes (◡ ◡) */
          <g fill="none" stroke="#142638" strokeWidth="3.1" strokeLinecap="round">
            <path d="M38 68 Q46 74.5 54 68" />
            <path d="M82 68 Q90 74.5 98 68" />
          </g>
        ) : isYawning ? (
          /* Adorable squishy yawning eyes (soft cute curved squints) */
          <g fill="none" stroke="#142638" strokeWidth="3.2" strokeLinecap="round">
            <path d="M39 66.5 Q46 71.5 53 67.5" />
            <path d="M83 67.5 Q90 71.5 97 66.5" />
          </g>
        ) : (
          /* Glossy round kawaii eyes with OUTWARD-DROOPING gentle sleepy lids (derpy & soft, ZERO frown!) */
          <g className="ou-u-slow-blink" style={{ transformOrigin: '68px 68px' }}>
            <circle cx="46" cy="68.5" r="7.8" fill="#142638" />
            <circle cx="43.5" cy="66" r="2.8" fill="#FFFFFF" />
            <circle cx="48.8" cy="71.2" r="1.3" fill="#FFFFFF" />

            <circle cx="90" cy="68.5" r="7.8" fill="#142638" />
            <circle cx="87.5" cy="66" r="2.8" fill="#FFFFFF" />
            <circle cx="92.8" cy="71.2" r="1.3" fill="#FFFFFF" />

            {/* Soft OUTWARD-SLOPED sleepy lids (outer edges slightly lower -> innocent puppy/owl eyes!) */}
            <path
              className={isNodding ? 'ou-u-lid-droop' : undefined}
              d={
                isNodding
                  ? 'M35 67 Q46 65.5 56 63.5 L56 54 L35 54 Z'
                  : 'M35 64 Q46 62.5 56 60.5 L56 54 L35 54 Z'
              }
              fill="#EAF4FF"
            />
            <path
              className={isNodding ? 'ou-u-lid-droop' : undefined}
              d={
                isNodding
                  ? 'M80 63.5 Q90 65.5 101 67 L101 54 L80 54 Z'
                  : 'M80 60.5 Q90 62.5 101 64 L101 54 L80 54 Z'
              }
              fill="#EAF4FF"
            />
            {/* Delicate soft lash curve following outward droop */}
            <path
              d={isNodding ? 'M36.5 67.2 Q46 65.6 55 63.8' : 'M36.5 64.2 Q46 62.8 55 61'}
              fill="none"
              stroke="#1A3A54"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <path
              d={isNodding ? 'M81 63.8 Q90 65.6 99.5 67.2' : 'M81 61 Q90 62.8 99.5 64.2'}
              fill="none"
              stroke="#1A3A54"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* TINY ADORABLE ROUND BEAK (#FFD580) placed RIGHT BETWEEN the eyes (classic kawaii ratio!) */}
        {isYawning ? (
          <g className="ou-u-yawn" style={{ transformOrigin: '68px 75px' }}>
            <ellipse
              cx="68"
              cy="75.5"
              rx="4.8"
              ry="5.5"
              fill="#EE8B9B"
              stroke="#1A3A54"
              strokeWidth="2"
            />
            <ellipse cx="68" cy="78" rx="2.8" ry="1.8" fill="#F6A6B2" />
            <ellipse
              cx="68"
              cy="70"
              rx="5.4"
              ry="3.4"
              fill="#FFD580"
              stroke="#1A3A54"
              strokeWidth="2"
            />
          </g>
        ) : (
          <ellipse
            cx="68"
            cy="70.5"
            rx="5.8"
            ry="4.1"
            fill="#FFD580"
            stroke="#1A3A54"
            strokeWidth="2.1"
          />
        )}

        {/* Cute translucent pulsing snore bubble when sleeping deeply (1h–2h) */}
        {isDozing && (
          <g className="ou-u-bubble-snore" style={{ transformOrigin: '74px 73px' }}>
            <circle
              cx="79"
              cy="76"
              r="6.2"
              fill="#EAF4FF"
              fillOpacity="0.7"
              stroke="#89BBE6"
              strokeWidth="1.5"
            />
            <circle cx="77" cy="73.8" r="1.7" fill="#FFFFFF" />
          </g>
        )}

        {/* 22h Left stubby wing lifted up softly RUBBING the sleepy eye! */}
        {isRubbing && (
          <g className="ou-u-rub" style={{ transformOrigin: '28px 82px' }}>
            <path
              d="M25 84 C20 72 29 63 39 67 C44 70 43 78 37 83 C32 87 27 88 25 84 Z"
              fill="#245477"
              stroke="#1A3A54"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* Cute floppy tilted lavender sleep cap (#A99BEF) + bobbing 4-point OUMate star (#36DFE8) */}
        <g>
          {/* Cap body tilted softly to the right so left marshmallow ear nub stays super cute! */}
          <path
            d="M49 38 C59 15 91 12 110 29 C119 37 123 49 122 59 C115 56 109 50 104 45 C92 38 66 36 49 38 Z"
            fill="url(#ouUCapSoft)"
            stroke="#1A3A54"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* Fluffy pastel cap brim */}
          <path
            d="M45 38 C64 30 93 34 109 47 C110 51.5 106 55 101 53 C86 42 63 39 49 44 C45 45 43 41 45 38 Z"
            fill="#E3DDFC"
            stroke="#1A3A54"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          {/* Independently swinging 4-point cyan star tassel (#36DFE8) */}
          <g className="ou-u-tassel" style={{ transformOrigin: '121px 56px' }}>
            <path
              fill="#36DFE8"
              stroke="#1A3A54"
              strokeWidth="1.6"
              strokeLinejoin="round"
              d="M121 50 C122.6 56.2 124.2 57.8 130.4 59.4 C124.2 61 122.6 62.6 121 68.8 C119.4 62.6 117.8 61 111.6 59.4 C117.8 57.8 119.4 56.2 121 50 Z"
            />
          </g>
        </g>

        {/* Plump squishy cloud-pillow hugged tightly by Ú (23h–2h & startled) */}
        {showPillow && !isBlanket && (
          <g className="ou-u-pillow-hug" style={{ transformOrigin: '68px 102px' }}>
            <path
              d="M36 90 Q68 83 100 90 Q105 103 100 115 Q68 122 36 115 Q31 103 36 90 Z"
              fill="url(#ouUPillowSoft)"
              stroke="#1A3A54"
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            {/* Embroidered lavender 4-point star on pillow */}
            <path
              fill="#A99BEF"
              d="M68 96.5 C69 100.5 70 101.5 74 102.5 C70 103.5 69 104.5 68 108.5 C67 104.5 66 103.5 62 102.5 C66 101.5 67 100.5 68 96.5 Z"
            />
            {/* Cute stubby hugging wing tips gripping pillow sides */}
            <ellipse
              cx="37"
              cy="101"
              rx="8"
              ry="5.5"
              transform="rotate(20 37 101)"
              fill="#245477"
              stroke="#1A3A54"
              strokeWidth="2.3"
            />
            <ellipse
              cx="99"
              cy="101"
              rx="8"
              ry="5.5"
              transform="rotate(-20 99 101)"
              fill="#245477"
              stroke="#1A3A54"
              strokeWidth="2.3"
            />
          </g>
        )}

        {/* After 3h: Ú tucked cozy under a fluffy pastel blanket! =)))) */}
        {isBlanket && (
          <g>
            <path
              d="M17 87 C38 75 98 75 119 87 C123 102 117 118 105 123 L31 123 C19 118 13 102 17 87 Z"
              fill="url(#ouUBlanketSoft)"
              stroke="#1A3A54"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            {/* Fluffy white folded top edge */}
            <path
              d="M17 87 C38 76 98 76 119 87 C119 93 115 96 109 95 C88 87 48 87 27 95 C21 96 17 93 17 87 Z"
              fill="#EAF4FF"
              stroke="#1A3A54"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Star pattern on blanket */}
            <path
              fill="#36DFE8"
              d="M68 101 C69.2 105.5 70.3 106.6 74.8 107.8 C70.3 109 69.2 110.1 68 114.6 C66.8 110.1 65.7 109 61.2 107.8 C65.7 106.6 66.8 105.5 68 101 Z"
            />
            <circle cx="45" cy="108" r="2.5" fill="#FFD580" />
            <circle cx="91" cy="108" r="2.5" fill="#FFD580" />
            {/* Tiny cute wing paw resting on blanket fold */}
            <ellipse
              cx="44"
              cy="87.5"
              rx="7.5"
              ry="4.5"
              transform="rotate(-8 44 87.5)"
              fill="#245477"
              stroke="#1A3A54"
              strokeWidth="2.2"
            />
          </g>
        )}
      </g>
    </svg>
  );
}
