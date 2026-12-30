import type { MascotUMood } from '../lib/nightOwlBot';

interface MascotUSvgProps {
  mood: MascotUMood;
  className?: string;
}

/**
 * Official OUMate Mascot "Ú" — Kawaii Plush Chibi Owl (v2):
 * - Squishy mochi-round body (#245477) with visible owl ear tuft & tilted lavender sleep cap (#A99BEF)
 * - Heart-curved soft facial disc & belly (#EAF4FF), cute golden beak & feet (#FFD580), rosy blush (#F6A6B2)
 * - Dangling OUMate 4-point star (#36DFE8) swaying independently + soft twinkling sparkles
 * - Multi-layered live animations: swaying body, fluttering wings, slow blinking glossy eyes,
 *   eye-rubbing (22h), cozy yawning & hugging pillow (23h), nodding off (0h),
 *   sleeping snore bubble + Zzz (1h-3h), tucked under quilted blanket (3h+), and bouncy startle on tap!
 */
export function MascotUSvg({ mood, className = 'w-[100px] h-[100px]' }: MascotUSvgProps) {
  const isRubbing = mood === 'rubbing';
  const isYawning = mood === 'yawning';
  const isNodding = mood === 'nodding';
  const isDozing = mood === 'dozing';
  const isBlanket = mood === 'blanket';
  const isStartled = mood === 'startled';
  const isHappy = mood === 'happy';

  const wholeBodyAnim = isStartled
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
      viewBox="0 0 132 132"
      className={`${className} select-none overflow-visible drop-shadow-[0_8px_16px_rgba(10,20,36,0.32)]`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ouUPlushBody" x1="25%" y1="10%" x2="75%" y2="95%">
          <stop offset="0%" stopColor="#2F6A94" />
          <stop offset="55%" stopColor="#245477" />
          <stop offset="100%" stopColor="#1B415E" />
        </linearGradient>
        <linearGradient id="ouUPlushCap" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#BCB0F7" />
          <stop offset="100%" stopColor="#9484E3" />
        </linearGradient>
        <linearGradient id="ouUPillow" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E9E4FA" />
        </linearGradient>
        <linearGradient id="ouUBlanket" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#B8ABF5" />
          <stop offset="100%" stopColor="#9281DF" />
        </linearGradient>
      </defs>

      {/* Soft grounded shadow beneath Ú */}
      <ellipse
        cx="64"
        cy="121"
        rx="34"
        ry="5.5"
        fill="#0B1622"
        opacity="0.28"
        className="ou-u-shadow"
      />

      {/* Ambient twinkling fairy sparkles ("lung linh" without harsh neon!) */}
      <g>
        <path
          className="ou-u-twinkle-1"
          fill="#FFD580"
          d="M15 26 C16.2 30.2 17.3 31.3 21.5 32.5 C17.3 33.7 16.2 34.8 15 39 C13.8 34.8 12.7 33.7 8.5 32.5 C12.7 31.3 13.8 30.2 15 26 Z"
        />
        <circle className="ou-u-twinkle-2" cx="25" cy="18" r="2.2" fill="#36DFE8" />
        <path
          className="ou-u-twinkle-3"
          fill="#36DFE8"
          d="M114 20 C114.9 23.2 115.8 24.1 119 25 C115.8 25.9 114.9 26.8 114 30 C113.1 26.8 112.2 25.9 109 25 C112.2 24.1 113.1 23.2 114 20 Z"
        />
        {isHappy && (
          <path
            className="ou-u-twinkle-2"
            fill="#F6A6B2"
            d="M21 53 C21 49.5 25.5 48.5 27 51.5 C28.5 48.5 33 49.5 33 53 C33 56.8 27 60.5 27 60.5 C27 60.5 21 56.8 21 53 Z"
          />
        )}
      </g>

      {/* Floating warm Zzz when sleeping (1h–5h) */}
      {showZzz && (
        <g
          className="ou-u-zzz"
          fill="#EAF4FF"
          fontFamily="ui-rounded, -apple-system, BlinkMacSystemFont, sans-serif"
          fontWeight="800"
        >
          <text x="97" y="33" fontSize="11.5" opacity="0.9">z</text>
          <text x="107" y="21" fontSize="15" opacity="0.78">Z</text>
        </g>
      )}

      {/* Bouncy startled burst marks when tapped! */}
      {isStartled && (
        <g className="ou-u-pop" fill="#FFD580">
          <rect x="97" y="10" width="5" height="15" rx="2.5" transform="rotate(16 99 17)" />
          <circle cx="96.5" cy="29.5" r="3" />
          <path
            fill="#36DFE8"
            d="M26 15 C27.4 20 28.6 21.2 33.6 22.6 C28.6 24 27.4 25.2 26 30.2 C24.6 25.2 23.4 24 18.4 22.6 C23.4 21.2 24.6 20 26 15 Z"
          />
        </g>
      )}

      {/* MAIN ANIMATED CHARACTER GROUP */}
      <g className={wholeBodyAnim} style={{ transformOrigin: '64px 115px' }}>
        {/* Cute tiny stubby feet (#FFD580) */}
        {!isBlanket && (
          <g fill="#FFD580">
            <ellipse cx="48" cy="114" rx="9" ry="5" />
            <ellipse cx="80" cy="114" rx="9" ry="5" />
            {/* Tiny cute toe creases */}
            <path
              d="M45 113 L45 117 M51 113 L51 117 M77 113 L77 117 M83 113 L83 117"
              stroke="#E8B454"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Left wing — lively flutter or eye-rubbing! */}
        {!isRubbing && !isBlanket && (
          <g
            className={isStartled ? 'ou-u-wing-flap-l' : 'ou-u-wing-l'}
            style={{ transformOrigin: '30px 72px' }}
          >
            <path
              d="M31 64 C16 69 13 86 22 96 C27 101 34 97 36 87 Z"
              fill="#1E4663"
            />
          </g>
        )}

        {/* Right wing — lively flutter! */}
        {!isBlanket && (
          <g
            className={isStartled ? 'ou-u-wing-flap-r' : 'ou-u-wing-r'}
            style={{ transformOrigin: '98px 72px' }}
          >
            <path
              d="M97 64 C112 69 115 86 106 96 C101 101 94 97 92 87 Z"
              fill="#1E4663"
            />
          </g>
        )}

        {/* Iconic fluffy left OWL EAR TUFT peeking proudly out beside tilted sleep cap! */}
        <path
          d="M27 52 C20 35 28 24 44 33 C40 41 34 48 27 52 Z"
          fill="#245477"
        />
        <path
          d="M28 47 C25 38 29 32 37 36 Z"
          fill="#35719B"
          opacity="0.55"
        />

        {/* Chubby mochi-pear plush owl body (#245477) */}
        <path
          d="M64 31 C88 31 104 49 105 74 C106 99 90 114 64 114 C38 114 22 99 23 74 C24 49 40 31 64 31 Z"
          fill="url(#ouUPlushBody)"
        />

        {/* Classic adorable HEART-SHAPED creamy owl face + fluffy round belly (#EAF4FF) */}
        <path
          d="M64 53 C57 42 35 42 32 61 C30 72 36 80 41 83 C36 96 46 110 64 110 C82 110 92 96 87 83 C92 80 98 72 96 61 C93 42 71 42 64 53 Z"
          fill="#EAF4FF"
        />

        {/* Cute soft brow highlight feathers above eyes */}
        <path
          d="M36 47 Q48 41 64 52 Q80 41 92 47"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.45"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Tiny fluffy belly feather marks */}
        <g fill="none" stroke="#BDD6EE" strokeWidth="2" strokeLinecap="round" opacity="0.9">
          <path d="M51 90 Q54 93.5 57 90" />
          <path d="M61 95 Q64 98.5 67 95" />
          <path d="M71 90 Q74 93.5 77 90" />
        </g>

        {/* Warm squishy rosy blush cheeks (#F6A6B2) */}
        <ellipse cx="37.5" cy="73.5" rx="6.8" ry="3.8" fill="#F6A6B2" opacity="0.82" />
        <ellipse cx="90.5" cy="73.5" rx="6.8" ry="3.8" fill="#F6A6B2" opacity="0.82" />
        {/* Tiny cute blush shine lines */}
        <path
          d="M35.5 74.5 L37 72.5 M39 74.5 L40.5 72.5 M88 74.5 L89.5 72.5 M91.5 74.5 L93 72.5"
          stroke="#FFFFFF"
          strokeOpacity="0.55"
          strokeWidth="1.1"
          strokeLinecap="round"
        />

        {/* EXPRESSIVE KAWAII EYES */}
        {isStartled ? (
          /* HUGE sparkling wide-awake startled eyes! */
          <g>
            <circle cx="47.5" cy="63.5" r="9.4" fill="#13293D" />
            <circle cx="44.5" cy="60" r="3.4" fill="#FFFFFF" />
            <circle cx="50.5" cy="66.8" r="1.5" fill="#FFFFFF" />
            <circle cx="48.8" cy="59.5" r="1.1" fill="#36DFE8" />

            <circle cx="80.5" cy="63.5" r="9.4" fill="#13293D" />
            <circle cx="77.5" cy="60" r="3.4" fill="#FFFFFF" />
            <circle cx="83.5" cy="66.8" r="1.5" fill="#FFFFFF" />
            <circle cx="81.8" cy="59.5" r="1.1" fill="#36DFE8" />
          </g>
        ) : isHappy ? (
          /* Pure joyful curved happy eyes (^ ^) */
          <g fill="none" stroke="#13293D" strokeWidth="3.2" strokeLinecap="round">
            <path d="M39 65 Q47.5 55 56 65" />
            <path d="M72 65 Q80.5 55 89 65" />
          </g>
        ) : isDozing || isBlanket ? (
          /* Deep peaceful closed sleepy arcs */
          <g fill="none" stroke="#13293D" strokeWidth="3" strokeLinecap="round">
            <path d="M39 64.5 Q47.5 71 56 64.5" />
            <path d="M72 64.5 Q80.5 71 89 64.5" />
            {/* Delicate little lash flicks */}
            <path d="M38.5 65.5 L36.5 67.5 M89.5 65.5 L91.5 67.5" strokeWidth="2.1" />
          </g>
        ) : isYawning ? (
          /* Cute cozy squint eyes while yawning ( > < soft arcs) */
          <g fill="none" stroke="#13293D" strokeWidth="3" strokeLinecap="round">
            <path d="M39.5 62.5 Q47.5 68 55.5 62.5" />
            <path d="M72.5 62.5 Q80.5 68 88.5 62.5" />
          </g>
        ) : (
          /* Big glossy anime/chibi eyes with animated slow-blinking heavy sleepy lids! */
          <g className="ou-u-slow-blink" style={{ transformOrigin: '64px 64px' }}>
            {/* Glossy eyes with double catchlights */}
            <circle cx="47.5" cy="64.5" r="8.2" fill="#13293D" />
            <circle cx="44.8" cy="62" r="2.7" fill="#FFFFFF" />
            <circle cx="50" cy="67.5" r="1.2" fill="#FFFFFF" />

            <circle cx="80.5" cy="64.5" r="8.2" fill="#13293D" />
            <circle cx="77.8" cy="62" r="2.7" fill="#FFFFFF" />
            <circle cx="83" cy="67.5" r="1.2" fill="#FFFFFF" />

            {/* Heavy warm sleepy eyelids (drooping naturally!) */}
            <path
              className={isNodding ? 'ou-u-lid-droop' : undefined}
              d={
                isNodding
                  ? 'M37 62 Q47.5 66.5 58 62 L58 51 L37 51 Z'
                  : 'M37 58.5 Q47.5 62.5 58 58.5 L58 51 L37 51 Z'
              }
              fill="#EAF4FF"
            />
            <path
              className={isNodding ? 'ou-u-lid-droop' : undefined}
              d={
                isNodding
                  ? 'M70 62 Q80.5 66.5 91 62 L91 51 L70 51 Z'
                  : 'M70 58.5 Q80.5 62.5 91 58.5 L91 51 L70 51 Z'
              }
              fill="#EAF4FF"
            />
            {/* Soft curved sleepy lash lines */}
            <path
              d={isNodding ? 'M38 62.5 Q47.5 66.5 57 62.5' : 'M38 59 Q47.5 62.8 57 59'}
              fill="none"
              stroke="#1E4663"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d={isNodding ? 'M71 62.5 Q80.5 66.5 90 62.5' : 'M71 59 Q80.5 62.8 90 59'}
              fill="none"
              stroke="#1E4663"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Cute tiny golden beak (#FFD580) & dainty yawn / sleep snore bubble */}
        {isYawning ? (
          <g className="ou-u-yawn" style={{ transformOrigin: '64px 74px' }}>
            {/* Upper beak tiny triangle */}
            <path d="M59.5 68.5 Q64 66 68.5 68.5 L64 72 Z" fill="#FFD580" />
            {/* Dainty cute oval yawn */}
            <ellipse
              cx="64"
              cy="75"
              rx="4.6"
              ry="5.4"
              fill="#E78A98"
              stroke="#FFD580"
              strokeWidth="1.8"
            />
            {/* Tiny tongue hint */}
            <ellipse cx="64" cy="77.8" rx="2.6" ry="1.6" fill="#F6A6B2" />
          </g>
        ) : (
          <g>
            <path
              d="M58.5 69.5 Q64 67.2 69.5 69.5 Q66.8 75 64 76.2 Q61.2 75 58.5 69.5 Z"
              fill="#FFD580"
            />
            <path
              d="M61 70 Q64 69 67 70"
              fill="none"
              stroke="#FFF3CC"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Super cute translucent breathing snore bubble when sleeping deeply (1h–3h)! */}
        {isDozing && (
          <g className="ou-u-bubble-snore" style={{ transformOrigin: '70px 74px' }}>
            <circle
              cx="74"
              cy="76"
              r="5.5"
              fill="#EAF4FF"
              fillOpacity="0.65"
              stroke="#9CC6EB"
              strokeWidth="1.3"
            />
            <circle cx="72.2" cy="74.2" r="1.5" fill="#FFFFFF" />
          </g>
        )}

        {/* 22h Left wing raised up RUBBING the sleepy eye gently! */}
        {isRubbing && (
          <g className="ou-u-rub" style={{ transformOrigin: '30px 76px' }}>
            <path
              d="M27 78 C24 65 32 57 42 61 C47 64 46 72 40 77 C35 81 29 82 27 78 Z"
              fill="#1E4663"
            />
          </g>
        )}

        {/* Jaunty TILTED pastel lavender sleep cap (#A99BEF) + independently swaying OUMate star (#36DFE8)! */}
        <g>
          {/* Main soft draped cap tilted to the right so left owl ear shows! */}
          <path
            d="M44 34 C54 14 82 11 101 25 C111 33 116 44 116 55 C109 52 103 46 98 41 C87 35 61 32 44 34 Z"
            fill="url(#ouUPlushCap)"
          />
          {/* Cozy fluffy cap cuff */}
          <path
            d="M41 34 C59 27 87 31 103 43 C104 47 100 50 96 48 C81 38 58 35 45 40 C41 41 39 37 41 34 Z"
            fill="#DCD5FA"
          />
          {/* Independently swaying OUMate 4-point star tassel (#36DFE8) */}
          <g className="ou-u-tassel" style={{ transformOrigin: '115px 52px' }}>
            <path
              fill="#36DFE8"
              d="M115 47 C116.5 53 118 54.5 124 56 C118 57.5 116.5 59 115 65 C113.5 59 112 57.5 106 56 C112 54.5 113.5 53 115 47 Z"
            />
          </g>
        </g>

        {/* Plump puffy cloud-pillow hugged tightly by Ú (23h–3h & startled) */}
        {showPillow && !isBlanket && (
          <g className="ou-u-pillow-hug" style={{ transformOrigin: '64px 96px' }}>
            <path
              d="M36 86 Q64 80 92 86 Q97 98 92 109 Q64 115 36 109 Q31 98 36 86 Z"
              fill="url(#ouUPillow)"
              stroke="#CEC5F0"
              strokeWidth="1.6"
            />
            {/* Soft pillow corner pinches */}
            <circle cx="37" cy="87" r="2.6" fill="#E3DCFA" />
            <circle cx="91" cy="87" r="2.6" fill="#E3DCFA" />
            <circle cx="37" cy="108" r="2.6" fill="#E3DCFA" />
            <circle cx="91" cy="108" r="2.6" fill="#E3DCFA" />
            {/* Embroidered little OUMate star in center of pillow */}
            <path
              fill="#A99BEF"
              opacity="0.78"
              d="M64 91.5 C64.9 95.3 65.9 96.3 69.7 97.2 C65.9 98.1 64.9 99.1 64 102.9 C63.1 99.1 62.1 98.1 58.3 97.2 C62.1 96.3 63.1 95.3 64 91.5 Z"
            />
            {/* Cute plump wing tips hugging over the pillow */}
            <ellipse cx="37" cy="96" rx="7.5" ry="5.2" transform="rotate(20 37 96)" fill="#1E4663" />
            <ellipse cx="91" cy="96" rx="7.5" ry="5.2" transform="rotate(-20 91 96)" fill="#1E4663" />
          </g>
        )}

        {/* After 3h: Ú pulls the cozy quilted lavender blanket all the way up and snoozes! */}
        {isBlanket && (
          <g>
            <path
              d="M17 82 C36 71 92 71 111 82 C115 97 109 113 98 118 L30 118 C19 113 13 97 17 82 Z"
              fill="url(#ouUBlanket)"
            />
            {/* Soft folded white blanket trim */}
            <path
              d="M17 82 C37 72 91 72 111 82 C111 87.5 107 90.5 102 89.5 C83 82 45 82 26 89.5 C21 90.5 17 87.5 17 82 Z"
              fill="#EAF4FF"
            />
            {/* Subtle warm star pattern on blanket */}
            <path
              fill="#36DFE8"
              opacity="0.9"
              d="M64 96 C65.1 100.3 66.2 101.4 70.5 102.5 C66.2 103.6 65.1 104.7 64 109 C62.9 104.7 61.8 103.6 57.5 102.5 C61.8 101.4 62.9 100.3 64 96 Z"
            />
            <circle cx="43" cy="102" r="2.2" fill="#FFD580" opacity="0.85" />
            <circle cx="85" cy="102" r="2.2" fill="#FFD580" opacity="0.85" />
            {/* Tiny wing tucked over blanket fold */}
            <ellipse cx="44" cy="82.5" rx="7" ry="4.2" transform="rotate(-8 44 82.5)" fill="#1E4663" />
          </g>
        )}
      </g>
    </svg>
  );
}
