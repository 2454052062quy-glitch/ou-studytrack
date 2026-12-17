import type { ClassSession, TaskItem } from '../types/models';
import { formatTimeHHMM, toLocalDateKey } from './dateUtils';
import { formatTaskContextLabel } from './taskCategory';

export interface EveningReportData {
  todayKey: string;
  tomorrowKey: string;
  tomorrowWeekdayLabel: string;
  tomorrowShortDate: string;
  doneToday: TaskItem[];
  tomorrowClasses: ClassSession[];
  tomorrowDeadlines: TaskItem[];
  tomorrowWeatherLine?: string;
  pushTitle: string;
  pushBody: string;
  emailHtml: string;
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

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildEveningReportEmailHtml(params: {
  tomorrowWeekdayLabel: string;
  tomorrowShortDate: string;
  doneToday: TaskItem[];
  tomorrowClasses: ClassSession[];
  tomorrowDeadlines: TaskItem[];
  tomorrowWeatherLine?: string;
  appUrl?: string;
}): string {
  const {
    tomorrowWeekdayLabel,
    tomorrowShortDate,
    doneToday,
    tomorrowClasses,
    tomorrowDeadlines,
    tomorrowWeatherLine,
    appUrl,
  } = params;

  let html =
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#f8fafc;border-radius:16px;border:1px solid #e2e8f0;">' +
    '<div style="font-size:12px;font-weight:700;color:#0284c7;text-transform:uppercase;">OU StudyTrack • Báo cáo mỗi tối</div>' +
    `<h2 style="margin:8px 0 12px;color:#0f172a;font-size:18px;">Tổng kết hôm nay &amp; Lịch ${escapeHtml(tomorrowWeekdayLabel)} (${escapeHtml(tomorrowShortDate)})</h2>`;

  if (doneToday.length > 0) {
    html += `<div style="padding:12px 14px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;margin-bottom:12px;"><div style="font-size:13px;font-weight:700;color:#065f46;margin-bottom:6px;">✅ Việc đã hoàn thành hôm nay (${doneToday.length})</div><ul style="margin:0;padding-left:18px;font-size:13px;color:#064e3b;">`;
    for (const item of doneToday) {
      const ctxLabel = formatTaskContextLabel(item);
      html += `<li>${escapeHtml(item.title)}${ctxLabel ? ` (${escapeHtml(ctxLabel)})` : ''}</li>`;
    }
    html += '</ul></div>';
  }

  html += `<div style="padding:12px 14px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:12px;"><div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">📅 Lịch học ${escapeHtml(tomorrowWeekdayLabel)} (${escapeHtml(tomorrowShortDate)})</div>`;
  if (tomorrowClasses.length === 0) {
    html += '<p style="margin:0;font-size:13px;color:#64748b;">Ngày mai trống lịch học — nghỉ ngơi hoặc ôn bài nhé!</p>';
  } else {
    html += '<ul style="margin:0;padding-left:18px;font-size:13px;color:#1e293b;">';
    for (const c of tomorrowClasses) {
      const sHm = formatTimeHHMM(c.startAt);
      const eHm = formatTimeHHMM(c.endAt);
      const loc = c.isOnline ? `Online (${c.room || 'LMS'})` : c.room || 'Tại phòng';
      html += `<li style="margin-bottom:4px;"><strong>${sHm}–${eHm}</strong>: ${escapeHtml(c.courseName)} • ${escapeHtml(loc)}</li>`;
    }
    html += '</ul>';
  }
  html += '</div>';

  if (tomorrowDeadlines.length > 0) {
    html += `<div style="padding:12px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:12px;margin-bottom:12px;"><div style="font-size:13px;font-weight:700;color:#92400e;margin-bottom:6px;">⏰ Deadline cần lưu ý ngày mai (${tomorrowDeadlines.length})</div><ul style="margin:0;padding-left:18px;font-size:13px;color:#78350f;">`;
    for (const d of tomorrowDeadlines) {
      html += `<li><strong>${formatTimeHHMM(d.dueAt)}</strong> — ${escapeHtml(d.title)}</li>`;
    }
    html += '</ul></div>';
  }

  if (tomorrowWeatherLine) {
    html += `<div style="padding:12px 14px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:12px;margin-bottom:12px;"><div style="font-size:13px;font-weight:700;color:#0369a1;margin-bottom:4px;">🌦️ Thời tiết ngày mai</div><p style="margin:0;font-size:13px;color:#0c4a6e;">${escapeHtml(tomorrowWeatherLine)}</p></div>`;
  }

  if (appUrl) {
    html += `<a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:10px 16px;background:#0284c7;color:#ffffff;text-decoration:none;border-radius:10px;font-size:13px;font-weight:600;">Mở OU StudyTrack</a>`;
  }
  html += '</div>';
  return html;
}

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
  tomorrowWeatherLine?: string,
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

  if (tomorrowWeatherLine) {
    bodyLines.push(`🌦️ Thời tiết ngày mai: ${tomorrowWeatherLine}`);
  }

  if (isFridayNightFree) {
    bodyLines.push('✨ Cuối tuần rồi — nghỉ ngơi, thư giãn và nạp lại năng lượng thật thoải mái nhé!');
  } else if (isSaturdayNightFree) {
    bodyLines.push('✨ Chúc bạn ngày Chủ Nhật thật bình yên và vui vẻ nhé!');
  } else if (isSundayNight) {
    bodyLines.push('✨ Ngủ sớm nhé — chúc bạn tuần mới học tập thật hiệu quả!');
  }

  const appOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : undefined;

  return {
    todayKey,
    tomorrowKey,
    tomorrowWeekdayLabel,
    tomorrowShortDate,
    doneToday,
    tomorrowClasses,
    tomorrowDeadlines,
    tomorrowWeatherLine,
    pushTitle,
    pushBody: bodyLines.join('\n'),
    emailHtml: buildEveningReportEmailHtml({
      tomorrowWeekdayLabel,
      tomorrowShortDate,
      doneToday,
      tomorrowClasses,
      tomorrowDeadlines,
      tomorrowWeatherLine,
      appUrl: appOrigin,
    }),
  };
}
