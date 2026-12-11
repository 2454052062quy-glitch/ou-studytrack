import type { ClassSession, TaskItem } from '../types/models';
import { formatTimeHHMM, toLocalDateKey } from './dateUtils';

export interface EveningReportData {
  todayKey: string;
  tomorrowKey: string;
  tomorrowWeekdayLabel: string;
  tomorrowShortDate: string;
  doneToday: TaskItem[];
  tomorrowClasses: ClassSession[];
  tomorrowDeadlines: TaskItem[];
  pushTitle: string;
  pushBody: string;
}

const WEEKDAY_VN: Record<number, string> = {
  0: 'Chủ Nhật',
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
};

/**
 * Builds tonight's summary report:
 * 1) Tasks completed today (if any)
 * 2) Tomorrow's class schedule (time, course, room/Online)
 * 3) Any unfinished deadlines due tomorrow (bonus heads-up)
 */
export function buildEveningReport(
  tasks: TaskItem[],
  sessions: ClassSession[],
  now: Date = new Date(),
): EveningReportData {
  const todayKey = toLocalDateKey(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowKey = toLocalDateKey(tomorrow);
  const tomorrowWeekdayLabel = WEEKDAY_VN[tomorrow.getDay()] ?? 'Ngày mai';
  const dd = String(tomorrow.getDate()).padStart(2, '0');
  const mm = String(tomorrow.getMonth() + 1).padStart(2, '0');
  const tomorrowShortDate = `${dd}/${mm}`;

  const doneToday = tasks
    .filter((t) => {
      if (t.deletedAt || t.status !== 'done') return false;
      const upd = new Date(t.updatedAt);
      if (Number.isNaN(upd.getTime())) return false;
      return toLocalDateKey(upd) === todayKey;
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const tomorrowClasses = sessions
    .filter((s) => !s.deletedAt && s.date === tomorrowKey)
    .sort(
      (a, b) =>
        a.startPeriod - b.startPeriod || a.startAt.localeCompare(b.startAt),
    );

  const tomorrowDeadlines = tasks
    .filter((t) => {
      if (t.deletedAt || t.status === 'done') return false;
      const due = new Date(t.dueAt);
      if (Number.isNaN(due.getTime())) return false;
      return toLocalDateKey(due) === tomorrowKey;
    })
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  // Build crisp Push Notification title & body for lock screen (with warm weekend wishes!)
  const todayDow = now.getDay(); // 5=Fri, 6=Sat, 0=Sun
  const isFridayNightFree = todayDow === 5 && tomorrowClasses.length === 0;
  const isSaturdayNightFree = todayDow === 6 && tomorrowClasses.length === 0;
  const isSundayNight = todayDow === 0;

  const pushTitle = isFridayNightFree
    ? `Chúc cuối tuần vui vẻ • Ngày mai (${tomorrowWeekdayLabel}) trống lịch`
    : isSaturdayNightFree
      ? `Chúc Chủ Nhật thật chill • Ngày mai trống lịch học`
      : tomorrowClasses.length > 0
        ? `Báo cáo tối • Ngày mai (${tomorrowWeekdayLabel}) có ${tomorrowClasses.length} buổi học`
        : `Báo cáo tối • Ngày mai (${tomorrowWeekdayLabel}) trống lịch học`;

  const bodyLines: string[] = [];

  if (doneToday.length > 0) {
    const previewNames = doneToday
      .slice(0, 2)
      .map((t) => t.title)
      .join(', ');
    const more = doneToday.length > 2 ? ` (+${doneToday.length - 2})` : '';
    bodyLines.push(`✅ Hôm nay đã xong ${doneToday.length} việc: ${previewNames}${more}`);
  }

  if (tomorrowClasses.length > 0) {
    const classStr = tomorrowClasses
      .map((s) => {
        const time = formatTimeHHMM(s.startAt);
        const loc = s.isOnline ? 'Online' : s.room || 'Tại trường';
        return `${time} ${s.courseName} (${loc})`;
      })
      .join(' • ');
    bodyLines.push(`📅 Lịch ngày mai (${tomorrowShortDate}): ${classStr}`);
  } else {
    bodyLines.push(`📅 Lịch ngày mai (${tomorrowShortDate}): Không có tiết học.`);
  }

  if (tomorrowDeadlines.length > 0) {
    const firstDue = tomorrowDeadlines[0];
    const dueTime = formatTimeHHMM(firstDue.dueAt);
    bodyLines.push(
      `⏰ Hạn nộp ngày mai (${tomorrowDeadlines.length}): ${firstDue.title} (${dueTime})`,
    );
  }

  if (isFridayNightFree) {
    bodyLines.push('✨ Cuối tuần rồi — nghỉ ngơi, thư giãn và nạp lại năng lượng thật thoải mái nhé!');
  } else if (isSaturdayNightFree) {
    bodyLines.push('✨ Chúc bạn ngày Chủ Nhật thật bình yên và vui vẻ nhé!');
  } else if (isSundayNight) {
    bodyLines.push('✨ Ngủ sớm nhé — chúc bạn tuần mới học tập thật hiệu quả!');
  }

  return {
    todayKey,
    tomorrowKey,
    tomorrowWeekdayLabel,
    tomorrowShortDate,
    doneToday,
    tomorrowClasses,
    tomorrowDeadlines,
    pushTitle,
    pushBody: bodyLines.join('\n'),
  };
}
