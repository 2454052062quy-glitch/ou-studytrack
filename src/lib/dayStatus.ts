import type { ClassSession } from '../types/models';
import { formatTimeHHMM } from './dateUtils';

export type SessionLiveStatus = 'upcoming' | 'ongoing' | 'finished';

export interface TodaySessionWithStatus {
  session: ClassSession;
  status: SessionLiveStatus;
  startsInMinutes: number | null;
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
): TodayScheduleSummary {
  const day = now.getDay(); // 0 = Sun, 5 = Fri, 6 = Sat
  const hour = now.getHours();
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

  // Warm contextual message card
  if (allFinished) {
    const restByHour =
      hour < 11
        ? 'tận hưởng thời gian rảnh thật thoải mái nhé!'
        : hour < 14
          ? 'ăn trưa ngon miệng và chợp mắt nghỉ trưa nhé!'
          : hour < 18
            ? 'nghỉ ngơi hoặc nạp lại năng lượng buổi chiều nhé!'
            : 'ăn tối ngon miệng và thư giãn nhé!';

    const doneHeadline =
      hour >= 11 && hour < 14
        ? 'Bạn đã hoàn thành xong buổi học hôm nay rồi, nghỉ trưa thôi!'
        : 'Bạn đã hoàn thành xong buổi học hôm nay rồi, nghỉ ngơi thôi!';

    const deadlineNote =
      urgentCount === 0
        ? `Không có deadline gấp trong 48h tới — ${restByHour}`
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
          headline: 'Bạn đã hoàn thành xong buổi học hôm nay — cuối tuần rồi!',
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

  // No classes today (when TKB has been imported)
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

  if (todaySessions.length === 0 && hasAnyImportedSessions) {
    if (day === 6) {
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
          headline: 'Cuối tuần nhẹ nhàng — hôm nay bạn thấy thế nào?',
          subline:
            urgentCount === 0
              ? 'Hôm nay không có tiết học và cũng chẳng có deadline gấp. Hãy tự thưởng cho mình một ly nước ngon, nghỉ ngơi hoặc làm điều bạn thích nhé!'
              : `Hôm nay trống lịch học! Thư giãn nạp pin một chút rồi tranh thủ giải quyết ${urgentCount} deadline sắp tới cho nhẹ đầu nhé.`,
        },
      };
    }

    if (day === 0) {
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
          headline: 'Chúc bạn một ngày Chủ Nhật thật chill và nhiều năng lượng!',
          subline:
            urgentCount === 0
              ? 'Hôm nay trống lịch học. Nghỉ ngơi sớm tối nay để bắt đầu tuần học mới thật sung sức nhé!'
              : `Hôm nay trống lịch học. Hoàn tất nhẹ nhàng ${urgentCount} deadline sắp hạn rồi nghỉ ngơi sớm đón tuần mới nhé!`,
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
        variant: 'free',
        badge: hour >= 18 ? 'Buổi tối thảnh thơi' : 'Trống lịch hôm nay',
        headline:
          hour >= 18
            ? 'Hôm nay không có tiết học — nghỉ ngơi sớm nhé!'
            : 'Hôm nay bạn không có tiết học nào trên trường',
        subline:
          urgentCount === 0
            ? 'Chúc bạn một ngày thật nhẹ nhàng — có thể ôn bài, săn điểm rèn luyện hoặc nghỉ ngơi nạp năng lượng!'
            : `Tranh thủ ngày trống tiết xử lý gọn ${urgentCount} deadline sắp tới nhé!`,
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
