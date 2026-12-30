import type { ClassSession } from '../types/models';
import { formatTimeHHMM } from './dateUtils';
import { VN_MID_AUTUMN_DATES, VN_TET_DATES } from './seasonalTheme';

export type SessionLiveStatus = 'upcoming' | 'ongoing' | 'finished';

export interface TodaySessionWithStatus {
  session: ClassSession;
  status: SessionLiveStatus;
  startsInMinutes: number | null;
}

export interface TodayMoodContext {
  /** First final exam scheduled for tomorrow (if any) */
  tomorrowExam?: {
    courseName: string;
    startTime?: string;
  } | null;
}

export interface TodayScheduleSummary {
  items: TodaySessionWithStatus[];
  finishedCount: number;
  ongoingCount: number;
  upcomingCount: number;
  allFinished: boolean;
  lastEndTimeLabel: string | null;
  isWeekend: boolean;
  isFridayEveningDone: boolean;
  kpiSubtext: string;
  /** Warm banner shown when all today's classes ended OR on weekend / empty day */
  moodCard: {
    variant: 'done' | 'weekend' | 'free';
    badge: string;
    headline: string;
    subline: string;
  } | null;
}

type DayPeriod = 'morning' | 'noon' | 'afternoon' | 'evening' | 'late';

function getDayPeriod(hour: number): DayPeriod {
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 14) return 'noon';
  if (hour >= 14 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'late';
}

function dayNumberUTC(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function parseYmdDayNumber(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return dayNumberUTC(y, m, d);
}

function pickByDay<T>(items: T[], now: Date): T {
  const idx = (now.getDate() + now.getMonth() * 3) % items.length;
  return items[idx];
}

function buildUpcomingHolidayMood(
  now: Date,
  period: DayPeriod,
  urgentCount: number,
  isWeekend: boolean,
): TodayScheduleSummary['moodCard'] {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const todayNum = dayNumberUTC(y, m, d);
  const nextYear = y + 1;
  const variant: 'weekend' | 'free' = isWeekend ? 'weekend' : 'free';

  const deadlineTail = (chillText: string, busyText: string) =>
    urgentCount === 0 ? chillText : busyText;

  // 1. Đón Năm Mới & Đêm Countdown (29/12 -> 02/01)
  if (m === 12 && d === 29) {
    return {
      variant,
      badge: 'Còn 2 ngày tới Countdown',
      headline:
        period === 'late'
          ? `Khuya rồi ngủ sớm giữ sức, còn 2 ngày nữa là đêm Countdown ${nextYear} đó!`
          : `Chỉ còn 2 ngày nữa là tới đêm Countdown đón ${nextYear} rồi!`,
      subline: deadlineTail(
        'Hôm nay trống lịch học. Thảnh thơi nghỉ ngơi hoặc dọn gọn bài vở để cuối năm đi chơi thật thoải mái nhé!',
        `Hôm nay trống lịch học. Gom gọn ${urgentCount} deadline sắp hạn để tối cuối năm đi Countdown thật nhẹ đầu nhé!`,
      ),
    };
  }

  if (m === 12 && d === 30) {
    const headlineByPeriod: Record<DayPeriod, string> = {
      morning: `Chào buổi sáng! Mai đã là đêm Countdown đón ${nextYear} rồi đó!`,
      noon: `Nghỉ trưa chill thôi, mai đã là đêm Countdown đón ${nextYear} rồi!`,
      afternoon: `Chiều nay trống tiết, mai là đêm Countdown đón ${nextYear} rồi đó!`,
      evening: `Tối nay rảnh lịch, mai đã là đêm Countdown đón ${nextYear} rồi đó!`,
      late: `Khuya rồi ngủ sớm nạp pin, mai lên đồ đi Countdown ${nextYear} nhé!`,
    };
    return {
      variant,
      badge: 'Mai là đêm Countdown!',
      headline: headlineByPeriod[period],
      subline: deadlineTail(
        'Hôm nay không có tiết học. Tranh thủ dọn gọn việc vặt, nạp năng lượng rồi lên kèo đón giao thừa cùng bạn bè nhé!',
        `Hôm nay trống lịch học. Xử lý gọn ${urgentCount} deadline sắp hạn để tối mai thoải mái đi Countdown không lo nghĩ nhé!`,
      ),
    };
  }

  if (m === 12 && d === 31) {
    const headlineByPeriod: Record<DayPeriod, string> = {
      morning: `Chào ngày cuối cùng của năm ${y}! Tối nay Countdown rồi đó!`,
      noon: `Ăn trưa ngon miệng nhé, tối nay mình cùng đếm ngược sang năm ${nextYear}!`,
      afternoon: `Chiều cuối năm trống lịch học, chuẩn bị lên đồ đi Countdown ${nextYear} thôi!`,
      evening: `Tối nay Countdown đón ${nextYear} rồi, tận hưởng hết mình nhé!`,
      late: `Sắp chạm khoảnh khắc giao thừa ${nextYear} rồi! Chúc bạn năm mới thật rực rỡ!`,
    };
    return {
      variant,
      badge: `Đêm Countdown ${nextYear}`,
      headline: headlineByPeriod[period],
      subline: deadlineTail(
        'Trống lịch học đúng ngày cuối năm quá đẹp! Chúc bạn một đêm giao thừa thật vui và nhiều kỷ niệm đáng nhớ nhé.',
        `Làm nhanh ${urgentCount} việc sắp hạn rồi thoải mái tận hưởng đêm giao thừa đón năm mới nhé!`,
      ),
    };
  }

  if (m === 1 && (d === 1 || d === 2)) {
    return {
      variant,
      badge: `Chào Năm Mới ${y}`,
      headline:
        d === 1
          ? `Chúc mừng năm mới ${y}! Hôm nay trống tiết tha hồ tận hưởng nhé!`
          : `Đầu năm ${y} thật nhẹ nhàng, hôm nay bạn không có tiết học trên trường!`,
      subline: deadlineTail(
        'Khởi đầu năm mới thật rực rỡ, ăn ngon ngủ kỹ và giữ tinh thần thật chill cho chặng đường phía trước nhé.',
        `Tận hưởng không khí đầu năm rồi nhớ để mắt tới ${urgentCount} deadline sắp hạn trong vài ngày tới nhé!`,
      ),
    };
  }

  // 2. Giáng Sinh (23/12 - 25/12)
  if (m === 12 && d === 23) {
    return {
      variant,
      badge: 'Mai là đêm Giáng Sinh!',
      headline:
        period === 'evening' || period === 'late'
          ? 'Tối nay rảnh lịch, mai đã là đêm Giáng Sinh rồi đó!'
          : 'Hôm nay trống lịch học, mai là đêm Giáng Sinh rồi!',
      subline: deadlineTail(
        'Không khí Noel tràn ngập rồi. Tranh thủ dọn gọn bài vở để tối mai đi chơi thật thoải mái nhé!',
        `Xử lý gọn ${urgentCount} deadline sắp hạn hôm nay để tối mai yên tâm đi chơi Noel nha!`,
      ),
    };
  }
  if (m === 12 && d === 24) {
    return {
      variant,
      badge: 'Đêm Giáng Sinh ấm áp',
      headline:
        period === 'evening' || period === 'late'
          ? 'Đêm Giáng Sinh rồi! Chúc bạn một buổi tối thật ấm áp nhé!'
          : 'Hôm nay trống tiết, tối nay đi chơi đêm Giáng Sinh thôi!',
      subline: deadlineTail(
        'Lên đồ dạo phố, uống ly cacao nóng và tận hưởng không khí Noel thật vui bên người thân, bạn bè nhé!',
        `Gom gọn ${urgentCount} việc sắp hạn rồi thoải mái đi tận hưởng đêm Giáng Sinh nhé!`,
      ),
    };
  }
  if (m === 12 && d === 25) {
    return {
      variant,
      badge: 'Merry Christmas',
      headline: 'Giáng Sinh an lành! Hôm nay bạn không có tiết học trên trường.',
      subline: deadlineTail(
        'Chúc bạn một ngày lễ thật vui vẻ, ấm áp và nạp đầy năng lượng cho mùa cuối năm nhé!',
        `Chúc bạn Noel thật vui, nhớ dành chút thời gian xử lý ${urgentCount} deadline sắp hạn nữa nha!`,
      ),
    };
  }

  // 3. Tết Nguyên Đán (từ 27 Tết đến Mùng 5 Tết)
  for (const checkYear of [y, y + 1]) {
    const tetYmd = VN_TET_DATES[checkYear];
    if (!tetYmd) continue;
    const diff = todayNum - parseYmdDayNumber(tetYmd);
    if (diff === -1) {
      return {
        variant,
        badge: 'Đêm Giao thừa Tết Nguyên Đán',
        headline:
          period === 'evening' || period === 'late'
            ? `Đêm nay Giao thừa Tết ${checkYear} rồi! Chúc bạn sum vầy thật ấm áp!`
            : `Hôm nay 30 Tết rồi, tối nay đón Giao thừa Tết Nguyên Đán ${checkYear} nhé!`,
        subline:
          'Tạm gác mọi âu lo năm cũ sang một bên, quây quần bên gia đình và đón một năm mới thật rực rỡ nhé!',
      };
    }
    if (diff >= -3 && diff <= -2) {
      const daysLeft = Math.abs(diff);
      return {
        variant,
        badge: `Còn ${daysLeft} ngày tới Tết ${checkYear}`,
        headline: `Chỉ còn ${daysLeft} ngày nữa là tới Mùng 1 Tết rồi đó!`,
        subline:
          'Hôm nay trống lịch học. Phụ gia đình dọn nhà, sắm Tết và nghỉ ngơi thật thoải mái nhé!',
      };
    }
    if (diff >= 0 && diff <= 4) {
      const mung = diff + 1;
      return {
        variant,
        badge: `Mùng ${mung} Tết Nguyên Đán`,
        headline: `Mùng ${mung} Tết vui vẻ! Chúc bạn năm mới học đâu hiểu đó, điểm toàn A+!`,
        subline:
          'Hôm nay trống tiết, tha hồ du xuân, chúc Tết và nhận lì xì rủng rỉnh nhé!',
      };
    }
  }

  // 4. Tết Trung Thu (1 ngày trước Rằm và đúng ngày Rằm)
  const midYmd = VN_MID_AUTUMN_DATES[y];
  if (midYmd) {
    const diff = todayNum - parseYmdDayNumber(midYmd);
    if (diff === -1) {
      return {
        variant,
        badge: 'Mai là Tết Trung Thu!',
        headline: 'Hôm nay trống tiết, mai đã là Rằm Trung Thu rồi đó!',
        subline: deadlineTail(
          'Tranh thủ nghỉ ngơi hoặc chuẩn bị bánh trà để tối mai phá cỗ thật vui nhé!',
          `Giải quyết sớm ${urgentCount} deadline sắp hạn để tối mai thảnh thơi đón Trung Thu nhé!`,
        ),
      };
    }
    if (diff === 0) {
      return {
        variant,
        badge: 'Tết Trung Thu ấm áp',
        headline:
          period === 'evening' || period === 'late'
            ? 'Tối nay Rằm Trung Thu rồi, ăn bánh ngắm trăng thật chill nhé!'
            : 'Hôm nay Rằm Trung Thu và bạn lại trống lịch học nữa!',
        subline: deadlineTail(
          'Chúc bạn một mùa Trung Thu thật trọn vẹn, ấm áp bên gia đình và bạn bè nhé!',
          `Xong gọn ${urgentCount} deadline rồi tối nay thoải mái đi chơi Trung Thu nha!`,
        ),
      };
    }
  }

  // 5. Đại lễ 30/4 - 1/5
  if (m === 4 && d === 29) {
    return {
      variant,
      badge: 'Mai nghỉ lễ 30/4 – 1/5',
      headline: 'Hôm nay trống tiết, mai bắt đầu kỳ nghỉ lễ 30/4 – 1/5 rồi!',
      subline: deadlineTail(
        'Tranh thủ sắp xếp kế hoạch đi chơi hoặc về quê nghỉ ngơi cho thật thoải mái nhé!',
        `Xử lý gọn ${urgentCount} deadline sắp hạn hôm nay để kỳ nghỉ lễ thảnh thơi hoàn toàn nhé!`,
      ),
    };
  }
  if ((m === 4 && d === 30) || (m === 5 && d === 1)) {
    return {
      variant,
      badge: 'Kỳ nghỉ lễ 30/4 – 1/5',
      headline: 'Chúc bạn kỳ nghỉ lễ 30/4 – 1/5 thật vui và nhiều năng lượng!',
      subline: deadlineTail(
        'Hôm nay không có tiết học. Thoải mái đi chơi, ngủ bù và nạp pin thật đầy nhé!',
        `Tận hưởng ngày nghỉ lễ, nhưng đừng quên ${urgentCount} deadline sắp tới hạn nhé!`,
      ),
    };
  }

  // 6. Quốc khánh 2/9
  if (m === 9 && d === 1) {
    return {
      variant,
      badge: 'Mai là Quốc khánh 2/9',
      headline: 'Hôm nay trống tiết, mai là lễ Quốc khánh 2/9 rồi!',
      subline: deadlineTail(
        'Chúc bạn có một kỳ nghỉ lễ thật vui vẻ, thư giãn và nhiều năng lượng tích cực nhé!',
        `Gom gọn ${urgentCount} việc sắp hạn để kỳ nghỉ 2/9 thật nhẹ đầu nhé!`,
      ),
    };
  }
  if (m === 9 && d === 2) {
    return {
      variant,
      badge: 'Quốc khánh 2/9',
      headline: 'Chúc mừng lễ Quốc khánh 2/9! Nghỉ lễ thật vui nhé!',
      subline: deadlineTail(
        'Hôm nay trống lịch học. Nghỉ ngơi thoải mái, đi dạo phố hoặc dành thời gian cho bản thân nhé!',
        `Vui lễ hết mình nhưng vẫn nhớ để mắt tới ${urgentCount} deadline sắp hạn nha!`,
      ),
    };
  }

  // 7. 8/3 & 20/10
  if ((m === 3 && d === 8) || (m === 10 && d === 20)) {
    const label = m === 3 ? '8/3' : '20/10';
    return {
      variant,
      badge: `Chúc mừng ngày ${label}`,
      headline: `Chúc mừng ngày ${label} thật rạng rỡ! Hôm nay bạn trống lịch học.`,
      subline: deadlineTail(
        'Chúc bạn một ngày thật nhiều niềm vui, nhiều hoa đẹp và ngập tràn năng lượng tích cực nhé!',
        `Tận hưởng ngày ${label} thật vui rồi tranh thủ hoàn thành ${urgentCount} việc sắp hạn nhé!`,
      ),
    };
  }

  return null;
}

export function getSessionLiveStatus(
  session: Pick<ClassSession, 'startAt' | 'endAt'>,
  now: Date,
): { status: SessionLiveStatus; startsInMinutes: number | null } {
  const nowMs = now.getTime();
  const startMs = Date.parse(session.startAt);
  const endMs = Date.parse(session.endAt);

  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return { status: 'upcoming', startsInMinutes: null };
  }

  if (nowMs >= endMs) {
    return { status: 'finished', startsInMinutes: null };
  }
  if (nowMs >= startMs) {
    return { status: 'ongoing', startsInMinutes: 0 };
  }
  const minsUntil = Math.ceil((startMs - nowMs) / 60000);
  return {
    status: 'upcoming',
    startsInMinutes: minsUntil <= 120 ? minsUntil : null,
  };
}

export type TodayExamMoodState = 'none' | 'upcoming' | 'finished';

export function analyzeTodaySchedule(
  todaySessions: ClassSession[],
  now: Date,
  urgentCount: number,
  hasAnyImportedSessions: boolean,
  todayExamState: TodayExamMoodState = 'none',
  context?: TodayMoodContext,
): TodayScheduleSummary {
  const day = now.getDay(); // 0 = Sun, 5 = Fri, 6 = Sat
  const hour = now.getHours();
  const period = getDayPeriod(hour);
  const isWeekend = day === 0 || day === 6;

  const items: TodaySessionWithStatus[] = todaySessions.map((session) => {
    const live = getSessionLiveStatus(session, now);
    return { session, ...live };
  });

  const finishedCount = items.filter((i) => i.status === 'finished').length;
  const ongoingCount = items.filter((i) => i.status === 'ongoing').length;
  const upcomingCount = items.filter((i) => i.status === 'upcoming').length;
  const allFinished = todaySessions.length > 0 && ongoingCount === 0 && upcomingCount === 0;
  const isFridayEveningDone = day === 5 && allFinished;

  const lastEndSession =
    todaySessions.length > 0
      ? [...todaySessions].sort((a, b) => b.endAt.localeCompare(a.endAt))[0]
      : null;
  const lastEndTimeLabel = lastEndSession ? formatTimeHHMM(lastEndSession.endAt) : null;

  // Dynamic KPI subtitle
  let kpiSubtext = 'buổi học';
  if (allFinished) {
    kpiSubtext = `đã xong hết (${lastEndTimeLabel})`;
  } else if (ongoingCount > 0) {
    kpiSubtext = `đang học ${ongoingCount} buổi`;
  } else if (finishedCount > 0 && upcomingCount > 0) {
    kpiSubtext = `đã xong ${finishedCount}/${todaySessions.length} buổi`;
  } else if (todaySessions.length === 0 && todayExamState === 'upcoming') {
    kpiSubtext = 'hôm nay có lịch thi';
  } else if (todaySessions.length === 0 && todayExamState === 'finished') {
    kpiSubtext = 'đã thi xong hôm nay';
  } else if (todaySessions.length === 0 && !hasAnyImportedSessions) {
    kpiSubtext = 'chưa nhập TKB';
  } else if (todaySessions.length === 0 && isWeekend) {
    kpiSubtext = 'cuối tuần nghỉ ngơi';
  } else if (todaySessions.length === 0 && hasAnyImportedSessions) {
    kpiSubtext = 'hôm nay trống tiết';
  }

  // Warm contextual message card after finishing all today's classes
  if (allFinished) {
    const restByHour =
      hour < 11
        ? 'tận hưởng thời gian rảnh thật thoải mái nhé!'
        : hour < 14
          ? 'ăn trưa ngon miệng và chợp mắt nghỉ trưa nhé!'
          : hour < 18
            ? 'nghỉ ngơi hoặc nạp lại năng lượng buổi chiều nhé!'
            : hour < 22
              ? 'ăn tối ngon miệng và thư giãn nhé!'
              : 'nghỉ ngơi và đi ngủ sớm hồi sức nhé!';

    const doneHeadline =
      hour >= 11 && hour < 14
        ? 'Bạn đã hoàn thành xong buổi học hôm nay rồi, nghỉ trưa thôi!'
        : hour >= 22 || hour < 5
          ? 'Bạn đã hoàn thành xong buổi học hôm nay rồi, ngủ sớm hồi sức thôi!'
          : 'Bạn đã hoàn thành xong buổi học hôm nay rồi, nghỉ ngơi thôi!';

    const deadlineNote =
      urgentCount === 0
        ? `Không có deadline gấp trong 48h tới, ${restByHour}`
        : `Nghỉ tay một lát rồi nhớ để mắt tới ${urgentCount} deadline sắp hạn nhé!`;

    if (day === 5) {
      return {
        items,
        finishedCount,
        ongoingCount,
        upcomingCount,
        allFinished,
        lastEndTimeLabel,
        isWeekend,
        isFridayEveningDone,
        kpiSubtext,
        moodCard: {
          variant: 'weekend',
          badge: 'Hoàn thành tuần học',
          headline: 'Bạn đã hoàn thành xong buổi học hôm nay, cuối tuần rồi!',
          subline: `Khép lại ${todaySessions.length}/${todaySessions.length} buổi học lúc ${lastEndTimeLabel}. Chúc bạn cuối tuần thật thoải mái, đi chơi hoặc ngủ nướng nạp lại năng lượng nhé!${
            urgentCount > 0 ? ` (Đừng quên ${urgentCount} deadline sắp hạn)` : ''
          }`,
        },
      };
    }

    if (isWeekend) {
      return {
        items,
        finishedCount,
        ongoingCount,
        upcomingCount,
        allFinished,
        lastEndTimeLabel,
        isWeekend,
        isFridayEveningDone,
        kpiSubtext,
        moodCard: {
          variant: 'weekend',
          badge: 'Xong lịch cuối tuần',
          headline: doneHeadline,
          subline: `Đã xong ${todaySessions.length}/${todaySessions.length} buổi (kết thúc lúc ${lastEndTimeLabel}). Tận hưởng phần còn lại của cuối tuần thật vui và nhẹ nhàng nhé!`,
        },
      };
    }

    return {
      items,
      finishedCount,
      ongoingCount,
      upcomingCount,
      allFinished,
      lastEndTimeLabel,
      isWeekend,
      isFridayEveningDone,
      kpiSubtext,
      moodCard: {
        variant: 'done',
        badge: 'Đã xong lịch học hôm nay',
        headline: doneHeadline,
        subline: `Đã hoàn tất ${todaySessions.length}/${todaySessions.length} buổi học (kết thúc lúc ${lastEndTimeLabel}). ${deadlineNote}`,
      },
    };
  }

  // Suppress contradictory "Chủ Nhật chill / trống lịch học" card when student has or just finished an exam today!
  if (todaySessions.length === 0 && todayExamState !== 'none') {
    return {
      items,
      finishedCount,
      ongoingCount,
      upcomingCount,
      allFinished,
      lastEndTimeLabel,
      isWeekend,
      isFridayEveningDone,
      kpiSubtext,
      moodCard: null,
    };
  }

  // Free day (TKB imported, 0 classes today)
  if (todaySessions.length === 0 && hasAnyImportedSessions) {
    // Priority 1: Tomorrow has a final exam -> gentle supportive study/rest message!
    const tomorrowExam = context?.tomorrowExam;
    if (tomorrowExam && tomorrowExam.courseName.trim()) {
      const subject = tomorrowExam.courseName.trim();
      const timeLabel = tomorrowExam.startTime ? ` lúc ${tomorrowExam.startTime}` : '';
      const examHeadline =
        period === 'morning'
          ? `Hôm nay trống tiết, mai thi ${subject}${timeLabel} rồi đó!`
          : period === 'noon' || period === 'afternoon'
            ? `Hôm nay không có tiết, nhớ ôn ${subject} cho ngày mai nhé!`
            : `Mai thi ${subject}${timeLabel} rồi, tối nay ngủ sớm giữ sức nhé!`;
      const examSubline =
        period === 'evening' || period === 'late'
          ? 'Ôn lướt lại các ý trọng tâm lần cuối, kiểm tra sẵn thẻ sinh viên và đi ngủ sớm để mai vào phòng thi thật tỉnh táo nhé!'
          : 'Tranh thủ ngày không có tiết trên trường hệ thống lại ý chính, làm thử đề cũ và giữ tinh thần thật thoải mái nhé!';
      return {
        items,
        finishedCount,
        ongoingCount,
        upcomingCount,
        allFinished,
        lastEndTimeLabel,
        isWeekend,
        isFridayEveningDone,
        kpiSubtext,
        moodCard: {
          variant: 'free',
          badge: 'Chuẩn bị thi ngày mai',
          headline: examHeadline,
          subline: examSubline,
        },
      };
    }

    // Priority 2: Special upcoming/today holidays & Countdown!
    const holidayMood = buildUpcomingHolidayMood(now, period, urgentCount, isWeekend);
    if (holidayMood) {
      return {
        items,
        finishedCount,
        ongoingCount,
        upcomingCount,
        allFinished,
        lastEndTimeLabel,
        isWeekend,
        isFridayEveningDone,
        kpiSubtext,
        moodCard: holidayMood,
      };
    }

    // Priority 3: Weekend greetings (varied by time of day)
    if (day === 6) {
      const satHeadlineByPeriod: Record<DayPeriod, string> = {
        morning: 'Chào sáng Thứ 7! Ngủ nướng đã chưa nè?',
        noon: 'Thứ 7 nhẹ nhàng, ăn trưa ngon miệng rồi nghỉ ngơi nhé!',
        afternoon: 'Chiều Thứ 7 chill quá, hôm nay bạn dự định làm gì nè?',
        evening: 'Tối Thứ 7 rồi, ra ngoài đi chơi hoặc thư giãn thật thoải mái nhé!',
        late: 'Khuya Thứ 7 rồi, thư giãn vừa đủ rồi ngủ sớm giữ sức nhé!',
      };
      return {
        items,
        finishedCount,
        ongoingCount,
        upcomingCount,
        allFinished,
        lastEndTimeLabel,
        isWeekend,
        isFridayEveningDone,
        kpiSubtext,
        moodCard: {
          variant: 'weekend',
          badge: 'Cuối tuần vui vẻ • Thứ 7',
          headline: satHeadlineByPeriod[period],
          subline:
            urgentCount === 0
              ? 'Hôm nay không có tiết học và cũng chẳng có deadline gấp. Tự thưởng cho mình một ly nước ngon, nghỉ ngơi hoặc làm điều bạn thích nhé!'
              : `Hôm nay trống lịch học. Thư giãn nạp pin một chút rồi tranh thủ giải quyết ${urgentCount} deadline sắp tới cho nhẹ đầu nhé.`,
        },
      };
    }

    if (day === 0) {
      const sunHeadlineByPeriod: Record<DayPeriod, string> = {
        morning: 'Sáng Chủ Nhật bình yên, khởi đầu ngày nghỉ thật nhẹ nhàng nhé!',
        noon: 'Trưa Chủ Nhật thảnh thơi, ăn ngon và nghỉ trưa cho đã nhé!',
        afternoon: 'Chiều Chủ Nhật thật chill, tranh thủ nạp đầy năng lượng cho tuần mới nha!',
        evening: 'Tối Chủ Nhật rồi, nghỉ ngơi sớm để mai bắt đầu tuần học thật sung sức nhé!',
        late: 'Khuya Chủ Nhật rồi, đi ngủ sớm để sáng Thứ 2 dậy thật tỉnh táo nhé!',
      };
      return {
        items,
        finishedCount,
        ongoingCount,
        upcomingCount,
        allFinished,
        lastEndTimeLabel,
        isWeekend,
        isFridayEveningDone,
        kpiSubtext,
        moodCard: {
          variant: 'weekend',
          badge: 'Chủ Nhật bình yên',
          headline: sunHeadlineByPeriod[period],
          subline:
            urgentCount === 0
              ? 'Hôm nay trống lịch học. Nghỉ ngơi thoải mái và chuẩn bị tinh thần thật tốt cho tuần học mới nhé!'
              : `Hôm nay trống lịch học. Hoàn tất nhẹ nhàng ${urgentCount} deadline sắp hạn rồi nghỉ ngơi sớm đón tuần mới nhé!`,
        },
      };
    }

    // Priority 4: Weekday free day, lively & varied by 5 time-of-day windows
    const weekdayMoodByPeriod: Record<
      DayPeriod,
      { badge: string; headlines: string[]; chillSublines: string[] }
    > = {
      morning: {
        badge: 'Buổi sáng nhẹ nhàng',
        headlines: [
          'Chào buổi sáng! Hôm nay bạn không có tiết học trên trường.',
          'Sáng nay trống lịch học, khởi đầu ngày mới thật thong thả nhé!',
          'Chào ngày mới! Hôm nay không phải lên giảng đường nè.',
        ],
        chillSublines: [
          'Uống ly cà phê sáng, thong thả ôn bài, săn điểm rèn luyện hoặc ngủ nướng thêm chút cho đã nhé!',
          'Một buổi sáng rảnh rang quá đẹp để đọc trước tài liệu, săn hoạt động ĐRL hoặc nạp năng lượng nhẹ nhàng.',
        ],
      },
      noon: {
        badge: 'Buổi trưa thảnh thơi',
        headlines: [
          'Trưa nay không có tiết học, ăn trưa ngon miệng rồi chợp mắt xíu nhé!',
          'Hôm nay trống lịch học, nghỉ trưa nạp năng lượng thôi nào!',
        ],
        chillSublines: [
          'Chiều nay rảnh rang, bạn có thể ghé thư viện ôn bài, săn hoạt động ĐRL hoặc làm điều mình thích.',
          'Nghỉ trưa đủ giấc để buổi chiều thật tỉnh táo, làm việc gì cũng nhanh gọn nhé!',
        ],
      },
      afternoon: {
        badge: 'Buổi chiều tự do',
        headlines: [
          'Chiều nay không có tiết học trên trường, chill thôi!',
          'Hôm nay trống lịch, buổi chiều bạn dự định làm gì nè?',
        ],
        chillSublines: [
          'Tranh thủ chiều rảnh đi tập thể dục, dạo phố, xem trước bài mới hoặc săn điểm rèn luyện cho nhẹ đầu nhé!',
          'Một buổi chiều không kẹt tiết rất hợp để vừa thư giãn, vừa chuẩn bị sớm cho mấy môn sắp tới.',
        ],
      },
      evening: {
        badge: 'Buổi tối thảnh thơi',
        headlines: [
          'Tối nay trống lịch học, ăn tối ngon miệng rồi thư giãn nhé!',
          'Hôm nay không có tiết trên trường, tối nay cứ nghỉ ngơi thoải mái nha!',
        ],
        chillSublines: [
          'Không có deadline gấp trong 48h tới. Nghe chút nhạc, xem phim hoặc chuẩn bị nhẹ cho ngày mai rồi ngủ sớm nhé!',
          'Tối nay rảnh rang rồi, tự thưởng cho mình một buổi tối thật chill và nạp lại năng lượng nha!',
        ],
      },
      late: {
        badge: 'Khuya rồi, nghỉ sớm thôi',
        headlines: [
          'Khuya rồi đó, hôm nay cũng không có tiết nên đi ngủ sớm nhé!',
          'Muộn rồi nè, tạm gác màn hình lại và đi ngủ giữ sức thôi!',
        ],
        chillSublines: [
          'Ngủ đủ giấc mai mới tỉnh táo và nhiều năng lượng được. Chúc bạn ngủ thật ngon nhé!',
          'Khép lại một ngày trống lịch nhẹ nhàng thôi, chúc bạn ngủ thật sâu nha!',
        ],
      },
    };

    const spec = weekdayMoodByPeriod[period];
    return {
      items,
      finishedCount,
      ongoingCount,
      upcomingCount,
      allFinished,
      lastEndTimeLabel,
      isWeekend,
      isFridayEveningDone,
      kpiSubtext,
      moodCard: {
        variant: 'free',
        badge: spec.badge,
        headline: pickByDay(spec.headlines, now),
        subline:
          urgentCount === 0
            ? pickByDay(spec.chillSublines, now)
            : `Tranh thủ ngày trống tiết xử lý gọn ${urgentCount} deadline sắp tới cho nhẹ đầu nhé!`,
      },
    };
  }

  return {
    items,
    finishedCount,
    ongoingCount,
    upcomingCount,
    allFinished,
    lastEndTimeLabel,
    isWeekend,
    isFridayEveningDone,
    kpiSubtext,
    moodCard: null,
  };
}
