import type { FocusBuddyKind } from '../lib/focusAudio';

interface FocusBuddyProps {
  kind: FocusBuddyKind;
  running: boolean;
  finished: boolean;
  progressPct: number;
}

function getBuddyCaption(
  kind: Exclude<FocusBuddyKind, 'none'>,
  running: boolean,
  finished: boolean,
  progressPct: number,
): string {
  if (finished) {
    if (kind === 'sprout') return 'Nở hoa rực rỡ rồi — giỏi quá đi!';
    if (kind === 'mochi') return 'Yay! Bé Mochi vỗ tay khen bạn nè!';
    return 'Chín mọng rồi! Hoàn thành xuất sắc!';
  }
  if (!running) {
    if (kind === 'sprout') return 'Bấm Bắt đầu để tưới mầm lớn lên nhé';
    if (kind === 'mochi') return 'Bé Mochi đang đợi học cùng bạn...';
    return 'Sẵn sàng vào phiên tập trung chưa nào?';
  }
  if (kind === 'sprout') {
    if (progressPct < 30) return 'Hạt mầm đang vươn chồi cùng bạn...';
    if (progressPct < 65) return 'Mọc lá xanh rồi — giữ nhịp nhé!';
    return 'Sắp nở hoa rồi, cố thêm chút nữa!';
  }
  if (kind === 'mochi') {
    if (progressPct < 50) return 'Bé Mochi đang đeo tai nghe học chung...';
    return 'Qua nửa chặng rồi, tập trung cực đỉnh!';
  }
  if (progressPct < 50) return 'Nhún nhún giữ nhịp Pomodoro nhé!';
  return 'Sắp về đích rồi, đừng bỏ cuộc nha!';
}

export function FocusBuddy({ kind, running, finished, progressPct }: FocusBuddyProps) {
  if (kind === 'none') return null;

  const animClass = finished
    ? 'ou-buddy-celebrate'
    : running
      ? 'ou-buddy-bob'
      : '';
  const caption = getBuddyCaption(kind, running, finished, progressPct);

  return (
    <div className="flex flex-col items-center justify-center gap-1 select-none" aria-hidden="true">
      <div className="relative w-20 h-20 flex items-center justify-center">
        {/* Soft ambient glow */}
        <div
          className={`absolute inset-2 rounded-full blur-xl transition-opacity duration-500 ${
            finished
              ? 'bg-emerald-400/30 opacity-100'
              : running
                ? 'bg-sky-400/20 opacity-90'
                : 'bg-slate-500/10 opacity-50'
          }`}
        />

        {kind === 'sprout' && (
          <svg
            viewBox="0 0 96 96"
            className={`relative w-20 h-20 ${animClass}`}
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Growing stem & leaves / flower by progress */}
            <g className={running && !finished ? 'ou-buddy-sway' : ''}>
              {/* Stem */}
              <path
                d={
                  finished || progressPct >= 65
                    ? 'M48 56 C48 44, 46 34, 48 22'
                    : progressPct >= 30
                      ? 'M48 56 C48 47, 47 40, 48 31'
                      : 'M48 56 C48 50, 48 44, 48 39'
                }
                stroke="#34d399"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              {/* Left baby/full leaf */}
              <path
                d={
                  progressPct >= 30 || finished
                    ? 'M47 44 C35 42, 28 33, 33 27 C39 24, 46 33, 47 44 Z'
                    : 'M47 46 C38 45, 34 39, 38 35 C42 33, 46 39, 47 46 Z'
                }
                fill="#4ade80"
              />
              {/* Right leaf */}
              <path
                d={
                  progressPct >= 30 || finished
                    ? 'M49 41 C61 38, 68 29, 63 23 C57 20, 50 29, 49 41 Z'
                    : 'M49 44 C57 42, 61 37, 57 33 C53 31, 50 37, 49 44 Z'
                }
                fill="#22c55e"
              />

              {/* Bud at 65-99% */}
              {!finished && progressPct >= 65 && (
                <g>
                  <circle cx="48" cy="20" r="6" fill="#fda4af" />
                  <circle cx="48" cy="18" r="3.5" fill="#fde047" />
                </g>
              )}

              {/* Blooming flower on 100% completion */}
              {finished && (
                <g>
                  <circle cx="48" cy="13" r="5.5" fill="#fda4af" />
                  <circle cx="56" cy="19" r="5.5" fill="#fda4af" />
                  <circle cx="53" cy="27" r="5.5" fill="#fda4af" />
                  <circle cx="43" cy="27" r="5.5" fill="#fda4af" />
                  <circle cx="40" cy="19" r="5.5" fill="#fda4af" />
                  <circle cx="48" cy="20.5" r="5.2" fill="#facc15" />
                  {/* Sparkles */}
                  <circle cx="24" cy="20" r="2.2" fill="#fde047" className="ou-buddy-float" />
                  <circle cx="72" cy="18" r="2.5" fill="#38bdf8" className="ou-buddy-float" />
                </g>
              )}
            </g>

            {/* Cute smiling terracotta pot */}
            <ellipse cx="48" cy="56" rx="20" ry="4.5" fill="#7c2d12" opacity="0.55" />
            <rect x="26" y="53" width="44" height="9" rx="4.5" fill="#d97757" />
            <path d="M30 62 H66 L62 82 C61.5 85 59 87 56 87 H40 C37 87 34.5 85 34 82 L30 62 Z" fill="#c26346" />
            {/* Pot smiling face */}
            <g className={running ? 'ou-buddy-blink' : ''}>
              {finished ? (
                <>
                  <path d="M39 72 Q41.5 69 44 72" stroke="#1e293b" strokeWidth="2.3" strokeLinecap="round" />
                  <path d="M52 72 Q54.5 69 57 72" stroke="#1e293b" strokeWidth="2.3" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx="41.5" cy="72" r="2.3" fill="#1e293b" />
                  <circle cx="54.5" cy="72" r="2.3" fill="#1e293b" />
                </>
              )}
            </g>
            {/* Rosy cheeks */}
            <ellipse cx="36.5" cy="75.5" rx="2.8" ry="1.6" fill="#fda4af" opacity="0.7" />
            <ellipse cx="59.5" cy="75.5" rx="2.8" ry="1.6" fill="#fda4af" opacity="0.7" />
            {/* Smile */}
            <path
              d={finished ? 'M44 75.5 Q48 80.5 52 75.5' : 'M45 75.5 Q48 78.5 51 75.5'}
              stroke="#1e293b"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </svg>
        )}

        {kind === 'mochi' && (
          <svg
            viewBox="0 0 96 96"
            className={`relative w-20 h-20 ${animClass}`}
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Headphones arc */}
            <path
              d="M22 50 C22 28, 74 28, 74 50"
              stroke="#38bdf8"
              strokeWidth="5"
              strokeLinecap="round"
            />
            {/* Earcups */}
            <rect x="16" y="45" width="9" height="17" rx="4.5" fill="#0284c7" />
            <rect x="71" y="45" width="9" height="17" rx="4.5" fill="#0284c7" />

            {/* Soft cute mochi body */}
            <path
              d="M23 58 C23 39, 34 33, 48 33 C62 33, 73 39, 73 58 C73 74, 65 81, 48 81 C31 81, 23 74, 23 58 Z"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth="2"
            />
            {/* Cute tiny cat-like ears */}
            <path d="M31 37 L35 28 L41 34" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M65 37 L61 28 L55 34" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.8" strokeLinejoin="round" />

            {/* Eyes */}
            <g className={running ? 'ou-buddy-blink' : ''}>
              {finished ? (
                <>
                  <path d="M36 55 Q39.5 50.5 43 55" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
                  <path d="M53 55 Q56.5 50.5 60 55" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" />
                </>
              ) : running ? (
                <>
                  <circle cx="39.5" cy="54.5" r="3" fill="#0f172a" />
                  <circle cx="40.5" cy="53.5" r="1" fill="#ffffff" />
                  <circle cx="56.5" cy="54.5" r="3" fill="#0f172a" />
                  <circle cx="57.5" cy="53.5" r="1" fill="#ffffff" />
                </>
              ) : (
                <>
                  <path d="M36 55 Q39.5 57.5 43 55" stroke="#334155" strokeWidth="2.2" strokeLinecap="round" />
                  <path d="M53 55 Q56.5 57.5 60 55" stroke="#334155" strokeWidth="2.2" strokeLinecap="round" />
                </>
              )}
            </g>

            {/* Rosy cheeks */}
            <ellipse cx="33.5" cy="60.5" rx="4" ry="2.2" fill="#fda4af" opacity="0.75" />
            <ellipse cx="62.5" cy="60.5" rx="4" ry="2.2" fill="#fda4af" opacity="0.75" />

            {/* Mouth */}
            <path
              d={finished ? 'M43 61 Q48 67 53 61' : 'M44.5 61 Q48 64.5 51.5 61'}
              stroke="#0f172a"
              strokeWidth="2.2"
              strokeLinecap="round"
            />

            {/* Floating Zzz when paused or stars when finished */}
            {!running && !finished && (
              <text
                x="69"
                y="31"
                fill="#94a3b8"
                fontSize="11"
                fontWeight="700"
                className="ou-buddy-float"
              >
                zZ
              </text>
            )}
            {finished && (
              <>
                <circle cx="24" cy="24" r="2.5" fill="#facc15" className="ou-buddy-float" />
                <circle cx="74" cy="24" r="2.5" fill="#34d399" className="ou-buddy-float" />
              </>
            )}
          </svg>
        )}

        {kind === 'tomato' && (
          <svg
            viewBox="0 0 96 96"
            className={`relative w-20 h-20 ${animClass}`}
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Soft warm tomato body */}
            <ellipse cx="48" cy="56" rx="27" ry="24" fill="#df5c5c" />
            <ellipse cx="38" cy="46" rx="6" ry="3.5" fill="#fca5a5" opacity="0.45" transform="rotate(-24 38 46)" />

            {/* Leafy green crown */}
            <g className={running ? 'ou-buddy-sway' : ''}>
              <path
                d="M48 34 C44 26, 34 26, 30 33 C37 33, 42 35, 48 36 C54 35, 59 33, 66 33 C62 26, 52 26, 48 34 Z"
                fill="#22c55e"
              />
              <path d="M48 33 C48 27, 50 22, 53 20" stroke="#16a34a" strokeWidth="3.5" strokeLinecap="round" />
            </g>

            {/* Face */}
            <g className={running ? 'ou-buddy-blink' : ''}>
              {finished ? (
                <>
                  <path d="M36 55 Q39.5 51 43 55" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
                  <path d="M53 55 Q56.5 51 60 55" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx="39.5" cy="55" r="2.9" fill="#1e293b" />
                  <circle cx="40.5" cy="54" r="0.95" fill="#ffffff" />
                  <circle cx="56.5" cy="55" r="2.9" fill="#1e293b" />
                  <circle cx="57.5" cy="54" r="0.95" fill="#ffffff" />
                </>
              )}
            </g>
            <ellipse cx="33" cy="60.5" rx="3.8" ry="2" fill="#fecaca" opacity="0.75" />
            <ellipse cx="63" cy="60.5" rx="3.8" ry="2" fill="#fecaca" opacity="0.75" />
            <path
              d={finished ? 'M43 61.5 Q48 67 53 61.5' : 'M44.5 61.5 Q48 65 51.5 61.5'}
              stroke="#1e293b"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {finished && (
              <>
                <circle cx="22" cy="28" r="2.4" fill="#facc15" className="ou-buddy-float" />
                <circle cx="75" cy="28" r="2.4" fill="#38bdf8" className="ou-buddy-float" />
              </>
            )}
          </svg>
        )}
      </div>

      <span className="text-[11px] font-medium text-slate-400 leading-snug">{caption}</span>
    </div>
  );
}
