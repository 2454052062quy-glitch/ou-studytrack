export type SeasonalThemeId =
  | 'new_year'
  | 'tet'
  | 'womens_day'
  | 'reunification'
  | 'national_day'
  | 'mid_autumn'
  | 'teachers_day'
  | 'christmas';

export type SeasonalPreference = 'auto' | 'off' | SeasonalThemeId;

export type SeasonalParticleKind =
  | 'sparkle'
  | 'mai'
  | 'blossom'
  | 'confetti'
  | 'lantern_star'
  | 'snow';

export type SeasonalOrnamentKind =
  | 'firework'
  | 'mai_branch'
  | 'blossom'
  | 'star_ribbon'
  | 'lantern'
  | 'snow_pine';

export interface SeasonalThemeSpec {
  id: SeasonalThemeId;
  name: string;
  shortLabel: string;
  emoji: string;
  badge: string;
  headline: string;
  greeting: string;
  particleKind: SeasonalParticleKind;
  ornamentKind: SeasonalOrnamentKind;
  accentHex: string;
  surfaceClass: string;
  badgeClass: string;
  dismissKey: string;
}

/**
 * Exact Vietnamese Lunar calendar dates (GMT+7) for Mùng 1 Tết & Rằm Trung Thu (15/8 Âm lịch), 2025–2035.
 */
export const VN_TET_DATES: Record<number, string> = {
  2025: '2025-01-29',
  2026: '2026-02-17',
  2027: '2027-02-06',
  2028: '2028-01-26',
  2029: '2029-02-13',
  2030: '2030-02-02',
  2031: '2031-01-23',
  2032: '2032-02-11',
  2033: '2033-01-31',
  2034: '2034-02-19',
  2035: '2035-02-08',
};

export const VN_MID_AUTUMN_DATES: Record<number, string> = {
  2025: '2025-10-06',
  2026: '2026-09-25',
  2027: '2027-09-15',
  2028: '2028-10-03',
  2029: '2029-09-22',
  2030: '2030-09-12',
  2031: '2031-10-01',
  2032: '2032-09-19',
  2033: '2033-09-08',
  2034: '2034-09-27',
  2035: '2035-09-16',
};

const SEASONAL_PREF_KEY = 'ou-track-seasonal-pref-v1';
const SEASONAL_DISMISS_PREFIX = 'ou-track-seasonal-dismiss-v1:';
const SEASONAL_SPLASH_SEEN_PREFIX = 'ou-track-seasonal-splash-seen-v1:';
type PrefListener = (pref: SeasonalPreference) => void;
const prefListeners = new Set<PrefListener>();

/**
 * Only the 3 playful gift/firework/countdown holidays show the interactive opening splash modal
 * (New Year fireworks, Tết Bao Lì Xì + Lucky Study Card, Christmas Gift Box).
 * All other holidays (30/4–1/5, 2/9, Mid-Autumn, 8/3, 20/10, 20/11) stay dignified & subtle
 * with corner decorations, ambient particles, and the clean Today greeting banner only.
 */
export const SPLASH_ELIGIBLE_SEASONS = new Set<SeasonalThemeId>([
  'new_year',
  'tet',
  'christmas',
]);

export interface TetLuckyCard {
  badge: string;
  title: string;
  wish: string;
}

export const TET_LUCKY_CARDS: TetLuckyCard[] = [
  {
    badge: 'Quẻ Đại Cát • Học tập',
    title: 'Lộc A+ Nguyên Học Kỳ',
    wish: 'Mở bát năm mới rực rỡ: Học đâu hiểu đó, môn nào cũng thẳng tiến 8.5–10 và kéo GPA vọt lên đúng mục tiêu!',
  },
  {
    badge: 'Quẻ Đại Cát • Thi cử',
    title: 'Lộc Trúng Tủ Mọi Đề Thi',
    wish: 'Ôn câu nào ra ngay câu đó, bước vào phòng thi tự tin hết cỡ, làm bài mượt mà không vướng câu nào!',
  },
  {
    badge: 'Quẻ Thượng Cát • Làm nhóm',
    title: 'Lộc Team BTL Gánh Cực Mạnh',
    wish: 'Cả năm toàn gặp đồng đội có tâm, làm slide đẹp, báo cáo đúng hẹn và thuyết trình điểm tối đa!',
  },
  {
    badge: 'Quẻ Đại Cát • Rèn luyện',
    title: 'Lộc ĐRL Chạm Đỉnh 90+',
    wish: 'Săn hoạt động rèn luyện một phát ăn ngay, minh chứng đầy đủ và xuất sắc giữ vững mức 90–100 điểm!',
  },
  {
    badge: 'Quẻ Như Ý • Đăng ký môn',
    title: 'Lộc Xếp TKB Đẹp Như Mơ',
    wish: 'Đăng ký môn học mượt không lag, chọn đúng giảng viên tâm huyết và khung giờ rảnh rỗi siêu hợp lý!',
  },
  {
    badge: 'Quẻ An Nhiên • Sức khỏe',
    title: 'Lộc Ngủ Sớm Vẫn Xong Deadline',
    wish: 'Không còn cảnh thức trắng đêm chạy bài — làm gì cũng xong sớm, ăn ngon ngủ kỹ và giữ tinh thần thật chill!',
  },
  {
    badge: 'Quẻ Tài Lộc • Thành tích',
    title: 'Lộc Học Bổng Gõ Cửa',
    wish: 'Cả học lực lẫn rèn luyện đều tỏa sáng — sẵn sàng đón tin vui học bổng và thật nhiều cơ hội mới trong năm nay!',
  },
  {
    badge: 'Quẻ May Mắn • Qua môn',
    title: 'Lộc Qua Môn Nhẹ Tựa Lông Hồng',
    wish: 'Mọi môn khó nhằn nhất năm nay đều biến thành chuyện nhỏ — điểm chuyên cần, giữa kỳ, cuối kỳ đều đẹp rực rỡ!',
  },
];

export interface SeasonalSplashConfig {
  id: SeasonalThemeId;
  promptBadge: string;
  unopenedTitle: string;
  unopenedSubtitle: string;
  ctaOpenLabel: string;
  openedHeadline: string;
  openedMessage: string;
  ctaContinueLabel: string;
  burstColors: string[];
  luckyCard?: TetLuckyCard;
}

export function isSeasonalSplashEligible(id: SeasonalThemeId | null | undefined): boolean {
  return Boolean(id && SPLASH_ELIGIBLE_SEASONS.has(id));
}

export function hasSeenSeasonalSplash(dismissKey: string): boolean {
  if (typeof window === 'undefined' || !dismissKey) return false;
  try {
    return window.localStorage.getItem(`${SEASONAL_SPLASH_SEEN_PREFIX}${dismissKey}`) === '1';
  } catch {
    return false;
  }
}

export function markSeasonalSplashSeen(dismissKey: string): void {
  if (typeof window === 'undefined' || !dismissKey) return;
  try {
    window.localStorage.setItem(`${SEASONAL_SPLASH_SEEN_PREFIX}${dismissKey}`, '1');
  } catch {
    // Ignore storage quota errors
  }
}

export function getSeasonalSplashConfig(
  theme: SeasonalThemeSpec,
  seed?: number,
): SeasonalSplashConfig {
  const pickIndex =
    typeof seed === 'number'
      ? Math.abs(Math.floor(seed)) % TET_LUCKY_CARDS.length
      : Math.floor(Math.random() * TET_LUCKY_CARDS.length);

  switch (theme.id) {
    case 'tet':
      return {
        id: 'tet',
        promptBadge: theme.badge,
        unopenedTitle: 'Bạn có 1 bao lì xì đầu năm!',
        unopenedSubtitle: 'Chạm vào bao lì xì đang rung rinh để khui quẻ Lộc học tập năm mới nhé.',
        ctaOpenLabel: 'Khui lì xì ngay',
        openedHeadline: 'Chúc Mừng Năm Mới — Vạn Sự Như Ý!',
        openedMessage:
          'OUMate kính chúc bạn cùng gia đình năm mới sức khỏe dồi dào, lì xì rủng rỉnh và một năm học thật bứt phá tại OU!',
        ctaContinueLabel: 'Tiếp tục vào OUMate',
        burstColors: ['#facc15', '#ef4444', '#fb923c', '#fde047', '#f43f5e'],
        luckyCard: TET_LUCKY_CARDS[pickIndex],
      };

    case 'new_year':
      return {
        id: 'new_year',
        promptBadge: theme.badge,
        unopenedTitle: `${theme.name} đang tới gần!`,
        unopenedSubtitle: 'Chạm để khai pháo hoa và mở lời chúc năm mới dành riêng cho bạn.',
        ctaOpenLabel: 'Khai pháo chào năm mới',
        openedHeadline: theme.headline,
        openedMessage: theme.greeting,
        ctaContinueLabel: 'Tiếp tục vào OUMate',
        burstColors: ['#facc15', '#38bdf8', '#f59e0b', '#a855f7', '#fde047'],
      };

    case 'christmas':
      return {
        id: 'christmas',
        promptBadge: theme.badge,
        unopenedTitle: 'Bạn nhận được 1 hộp quà Noel!',
        unopenedSubtitle: 'Chạm vào hộp quà đang rung nhẹ để mở thiệp chúc Giáng Sinh ấm áp nhé.',
        ctaOpenLabel: 'Mở thiệp Giáng Sinh',
        openedHeadline: 'Merry Christmas — Giáng Sinh an lành!',
        openedMessage: theme.greeting,
        ctaContinueLabel: 'Tiếp tục vào OUMate',
        burstColors: ['#38bdf8', '#ef4444', '#22c55e', '#fde047', '#bae6fd'],
      };

    case 'mid_autumn':
      return {
        id: 'mid_autumn',
        promptBadge: theme.badge,
        unopenedTitle: 'Đêm Rằm Trung Thu thật ấm áp!',
        unopenedSubtitle: 'Chạm vào chiếc đèn lồng đang đung đưa để thắp sáng và nhận lời chúc nhé.',
        ctaOpenLabel: 'Thắp đèn phá cỗ',
        openedHeadline: theme.headline,
        openedMessage: theme.greeting,
        ctaContinueLabel: 'Tiếp tục vào OUMate',
        burstColors: ['#fbbf24', '#ef4444', '#f97316', '#fde047', '#fcd34d'],
      };

    case 'reunification':
      return {
        id: 'reunification',
        promptBadge: theme.badge,
        unopenedTitle: 'Chào mừng kỳ nghỉ lễ 30/4 – 1/5!',
        unopenedSubtitle: 'Chạm để mở thiệp mừng Đại lễ và nạp đầy năng lượng cho kỳ nghỉ nhé.',
        ctaOpenLabel: 'Mở thiệp mừng lễ',
        openedHeadline: theme.headline,
        openedMessage: theme.greeting,
        ctaContinueLabel: 'Tiếp tục vào OUMate',
        burstColors: ['#ef4444', '#facc15', '#f97316', '#fde047'],
      };

    default:
      return {
        id: theme.id,
        promptBadge: theme.badge,
        unopenedTitle: `Chào mừng ${theme.name}!`,
        unopenedSubtitle: 'Chạm để mở thiệp chúc mừng và khởi đầu thật nhiều năng lượng nhé.',
        ctaOpenLabel: 'Mở thiệp chúc mừng',
        openedHeadline: theme.headline,
        openedMessage: theme.greeting,
        ctaContinueLabel: 'Tiếp tục vào OUMate',
        burstColors: ['#ef4444', '#facc15', '#38bdf8', '#fde047'],
      };
  }
}

const VALID_PREFS = new Set<SeasonalPreference>([
  'auto',
  'off',
  'new_year',
  'tet',
  'womens_day',
  'reunification',
  'national_day',
  'mid_autumn',
  'teachers_day',
  'christmas',
]);

export const SEASONAL_PREVIEW_OPTIONS: {
  id: SeasonalThemeId;
  emoji: string;
  label: string;
}[] = [
  { id: 'new_year', emoji: '🎆', label: 'Năm mới' },
  { id: 'tet', emoji: '🌼', label: 'Tết Nguyên Đán' },
  { id: 'mid_autumn', emoji: '🏮', label: 'Trung Thu' },
  { id: 'christmas', emoji: '🎄', label: 'Giáng Sinh' },
  { id: 'womens_day', emoji: '🌸', label: '8/3 & 20/10' },
  { id: 'reunification', emoji: '🇻🇳', label: '30/4 – 1/5' },
  { id: 'national_day', emoji: '⭐', label: '2/9' },
  { id: 'teachers_day', emoji: '💐', label: '20/11' },
];

export function loadSeasonalPreference(): SeasonalPreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(SEASONAL_PREF_KEY) as SeasonalPreference | null;
    if (raw && VALID_PREFS.has(raw)) return raw;
  } catch {
    // Ignore storage quota errors
  }
  return 'auto';
}

export function saveSeasonalPreference(pref: SeasonalPreference): SeasonalPreference {
  const safe: SeasonalPreference = VALID_PREFS.has(pref) ? pref : 'auto';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SEASONAL_PREF_KEY, safe);
    } catch {
      // Ignore storage quota errors
    }
  }
  for (const fn of prefListeners) fn(safe);
  return safe;
}

export function subscribeSeasonalPreference(fn: PrefListener): () => void {
  prefListeners.add(fn);
  return () => {
    prefListeners.delete(fn);
  };
}

export function isSeasonalBannerDismissed(dismissKey: string): boolean {
  if (typeof window === 'undefined' || !dismissKey) return false;
  try {
    return window.localStorage.getItem(`${SEASONAL_DISMISS_PREFIX}${dismissKey}`) === '1';
  } catch {
    return false;
  }
}

export function dismissSeasonalBanner(dismissKey: string): void {
  if (typeof window === 'undefined' || !dismissKey) return;
  try {
    window.localStorage.setItem(`${SEASONAL_DISMISS_PREFIX}${dismissKey}`, '1');
  } catch {
    // Ignore storage quota errors
  }
}

function dayNumberUTC(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function parseYmdDayNumber(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return dayNumberUTC(y, m, d);
}

/**
 * Automatically detects the active Vietnamese holiday season for a given date.
 */
export function detectAutoSeasonalTheme(now: Date): SeasonalThemeId | null {
  const y = now.getFullYear();
  const m = now.getMonth() + 1; // 1..12
  const d = now.getDate(); // 1..31
  const todayNum = dayNumberUTC(y, m, d);

  // 1. Tết Nguyên Đán: 7 days before Mùng 1 (23 tháng Chạp) through Mùng 7 Tết (+6 days)
  for (const checkYear of [y, y + 1]) {
    const tetYmd = VN_TET_DATES[checkYear];
    if (tetYmd) {
      const diff = todayNum - parseYmdDayNumber(tetYmd);
      if (diff >= -7 && diff <= 6) return 'tet';
    }
  }

  // 2. Tết Trung Thu: 4 days before Rằm tháng 8 through 1 day after
  const midYmd = VN_MID_AUTUMN_DATES[y];
  if (midYmd) {
    const diff = todayNum - parseYmdDayNumber(midYmd);
    if (diff >= -4 && diff <= 1) return 'mid_autumn';
  }

  // 3. Đón Năm Mới Dương lịch: 28/12 -> 03/01
  if ((m === 12 && d >= 28) || (m === 1 && d <= 3)) {
    return 'new_year';
  }

  // 4. Giáng Sinh (Noel): 15/12 -> 26/12
  if (m === 12 && d >= 15 && d <= 26) {
    return 'christmas';
  }

  // 5. Quốc tế Phụ nữ (7–8/3) & Phụ nữ Việt Nam (19–20/10)
  if ((m === 3 && (d === 7 || d === 8)) || (m === 10 && (d === 19 || d === 20))) {
    return 'womens_day';
  }

  // 6. Đại lễ 30/4 – 1/5: 29/04 -> 02/05
  if ((m === 4 && d >= 29) || (m === 5 && d <= 2)) {
    return 'reunification';
  }

  // 7. Quốc khánh 2/9 & Khai giảng: 01/09 -> 03/09
  if (m === 9 && d >= 1 && d <= 3) {
    return 'national_day';
  }

  // 8. Ngày Nhà giáo Việt Nam: 19/11 -> 20/11
  if (m === 11 && (d === 19 || d === 20)) {
    return 'teachers_day';
  }

  return null;
}

export function buildSeasonalThemeSpec(
  id: SeasonalThemeId,
  now: Date = new Date(),
): SeasonalThemeSpec {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const upcomingNewYear = m === 12 ? y + 1 : y;
  const tetYear = m >= 11 ? y + 1 : y;

  switch (id) {
    case 'new_year':
      return {
        id: 'new_year',
        name: `Chào Năm Mới ${upcomingNewYear}`,
        shortLabel: `Năm mới ${upcomingNewYear}`,
        emoji: '🎆',
        badge: `🎆 Chào Năm Mới ${upcomingNewYear}`,
        headline:
          m === 12
            ? `Sắp bước sang năm ${upcomingNewYear} rồi!`
            : `Chúc mừng năm mới ${upcomingNewYear}!`,
        greeting:
          'Chúc bạn một năm mới rực rỡ, học nhẹ nhàng mà điểm vẫn A+, ĐRL tròn đầy và chạm tới mọi mục tiêu đã đặt ra nhé!',
        particleKind: 'sparkle',
        ornamentKind: 'firework',
        accentHex: '#f59e0b',
        surfaceClass: 'bg-amber-500/10 border-amber-500/30',
        badgeClass: 'bg-amber-500/20 text-amber-300',
        dismissKey: `new_year-${upcomingNewYear}`,
      };

    case 'tet':
      return {
        id: 'tet',
        name: `Tết Nguyên Đán ${tetYear}`,
        shortLabel: 'Tết Nguyên Đán',
        emoji: '🌼',
        badge: `🌼 Chúc Mừng Năm Mới ${tetYear}`,
        headline: 'An khang thịnh vượng — Vạn sự như ý!',
        greeting:
          'Chúc bạn đón mùa xuân thật ấm áp bên gia đình, lì xì rủng rỉnh, sang kỳ mới học đâu hiểu đó và bảng điểm toàn điểm A nhé!',
        particleKind: 'mai',
        ornamentKind: 'mai_branch',
        accentHex: '#eab308',
        surfaceClass: 'bg-amber-500/12 border-amber-500/35',
        badgeClass: 'bg-amber-500/20 text-amber-300',
        dismissKey: `tet-${tetYear}`,
      };

    case 'mid_autumn':
      return {
        id: 'mid_autumn',
        name: 'Tết Trung Thu',
        shortLabel: 'Trung Thu',
        emoji: '🏮',
        badge: '🏮 Tết Trung Thu ấm áp',
        headline: 'Chúc bạn một mùa Trung Thu thật trọn vẹn!',
        greeting:
          'Tạm gác deadline sang một bên tối nay — chúc bạn ăn bánh ngon, ngắm trăng sáng và tận hưởng buổi tối thật vui bên người thân, bạn bè nhé!',
        particleKind: 'lantern_star',
        ornamentKind: 'lantern',
        accentHex: '#f59e0b',
        surfaceClass: 'bg-amber-500/10 border-amber-500/30',
        badgeClass: 'bg-amber-500/20 text-amber-300',
        dismissKey: `mid_autumn-${y}`,
      };

    case 'christmas':
      return {
        id: 'christmas',
        name: 'Giáng Sinh An Lành',
        shortLabel: 'Giáng Sinh',
        emoji: '🎄',
        badge: '🎄 Merry Christmas',
        headline: 'Chúc bạn mùa Giáng Sinh thật an lành & ấm áp!',
        greeting:
          'Chúc bạn tận hưởng không khí Noel thật vui vẻ, giữ ấm sức khỏe và vững tâm vượt qua mùa thi cuối kỳ thật nhẹ nhàng nhé!',
        particleKind: 'snow',
        ornamentKind: 'snow_pine',
        accentHex: '#38bdf8',
        surfaceClass: 'bg-sky-500/10 border-sky-500/30',
        badgeClass: 'bg-sky-500/20 text-sky-300',
        dismissKey: `christmas-${y}`,
      };

    case 'womens_day': {
      const isOct = m === 10;
      const dayLabel = isOct ? '20/10' : '8/3';
      return {
        id: 'womens_day',
        name: isOct ? 'Ngày Phụ nữ Việt Nam 20/10' : 'Quốc tế Phụ nữ 8/3',
        shortLabel: dayLabel,
        emoji: '🌸',
        badge: `🌸 Chúc mừng ${dayLabel}`,
        headline: `Chúc mừng ngày ${dayLabel} thật rạng rỡ!`,
        greeting:
          'Chúc một nửa thế giới tại OU luôn xinh đẹp, tự tin, hạnh phúc và gặt hái thật nhiều thành tích xuất sắc trong học tập lẫn cuộc sống nhé!',
        particleKind: 'blossom',
        ornamentKind: 'blossom',
        accentHex: '#ec4899',
        surfaceClass: 'bg-rose-500/10 border-rose-500/30',
        badgeClass: 'bg-rose-500/20 text-rose-300',
        dismissKey: `womens_day-${y}-${m}`,
      };
    }

    case 'reunification':
      return {
        id: 'reunification',
        name: 'Kỳ nghỉ lễ 30/4 – 1/5',
        shortLabel: '30/4 – 1/5',
        emoji: '🇻🇳',
        badge: '🇻🇳 Kỳ nghỉ lễ 30/4 – 1/5',
        headline: 'Chúc bạn kỳ nghỉ lễ 30/4 – 1/5 thật vui vẻ!',
        greeting:
          'Tranh thủ ngày nghỉ nạp lại năng lượng, đi chơi thoải mái hoặc ngủ bù cho thật đã sau những tuần chạy deadline căng thẳng nhé!',
        particleKind: 'confetti',
        ornamentKind: 'star_ribbon',
        accentHex: '#ef4444',
        surfaceClass: 'bg-rose-500/10 border-rose-500/30',
        badgeClass: 'bg-rose-500/20 text-rose-300',
        dismissKey: `reunification-${y}`,
      };

    case 'national_day':
      return {
        id: 'national_day',
        name: 'Quốc khánh 2/9',
        shortLabel: 'Quốc khánh 2/9',
        emoji: '⭐',
        badge: '🇻🇳 Chào mừng Quốc khánh 2/9',
        headline: 'Chúc mừng lễ Quốc khánh 2/9!',
        greeting:
          'Chúc bạn kỳ nghỉ lễ thật nhiều niềm vui và khởi đầu năm học mới tại OU thật thuận lợi, nhiều năng lượng nhé!',
        particleKind: 'confetti',
        ornamentKind: 'star_ribbon',
        accentHex: '#ef4444',
        surfaceClass: 'bg-rose-500/10 border-rose-500/30',
        badgeClass: 'bg-rose-500/20 text-rose-300',
        dismissKey: `national_day-${y}`,
      };

    case 'teachers_day':
      return {
        id: 'teachers_day',
        name: 'Ngày Nhà giáo Việt Nam 20/11',
        shortLabel: '20/11',
        emoji: '💐',
        badge: '💐 Tri ân 20/11',
        headline: 'Chúc mừng Ngày Nhà giáo Việt Nam 20/11!',
        greeting:
          'Kính chúc quý Thầy Cô Trường Đại học Mở TP.HCM luôn mạnh khỏe, hạnh phúc và tiếp tục truyền lửa tri thức đến bao thế hệ sinh viên!',
        particleKind: 'blossom',
        ornamentKind: 'blossom',
        accentHex: '#f59e0b',
        surfaceClass: 'bg-amber-500/10 border-amber-500/30',
        badgeClass: 'bg-amber-500/20 text-amber-300',
        dismissKey: `teachers_day-${y}`,
      };
  }
}

export function resolveSeasonalTheme(
  now: Date = new Date(),
  preference: SeasonalPreference = loadSeasonalPreference(),
): SeasonalThemeSpec | null {
  if (preference === 'off') return null;
  const activeId = preference === 'auto' ? detectAutoSeasonalTheme(now) : preference;
  if (!activeId) return null;
  return buildSeasonalThemeSpec(activeId, now);
}
