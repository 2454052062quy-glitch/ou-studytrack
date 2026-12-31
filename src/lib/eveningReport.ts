import type { ClassSession, TaskItem } from '../types/models';
import { formatTimeHHMM, toLocalDateKey } from './dateUtils';
import { formatTaskContextLabel } from './taskCategory';
import { classifyTaskHighlight, stripTaskEventPrefix } from './taskHighlight';

export interface EveningReportData {
  todayKey: string;
  tomorrowKey: string;
  tomorrowWeekdayLabel: string;
  tomorrowShortDate: string;
  hasImportedSchedule: boolean;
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
  hasImportedSchedule?: boolean;
}): string {
  const {
    tomorrowWeekdayLabel,
    tomorrowShortDate,
    doneToday,
    tomorrowClasses,
    tomorrowDeadlines,
    tomorrowWeatherLine,
    appUrl,
    hasImportedSchedule = true,
  } = params;

  let html =
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#f8fafc;border-radius:16px;border:1px solid #e2e8f0;">' +
    '<div style="font-size:12px;font-weight:700;color:#0284c7;text-transform:uppercase;">OUMate • Báo cáo mỗi tối</div>' +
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
    html += hasImportedSchedule
      ? '<p style="margin:0;font-size:13px;color:#64748b;">Ngày mai trống lịch học, nghỉ ngơi hoặc ôn bài nhé!</p>'
      : '<p style="margin:0;font-size:13px;color:#64748b;">Bạn chưa nhập thời khóa biểu học kỳ này. Vào OUMate → Import TKB để nhận báo lịch học tự động mỗi tối nhé!</p>';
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
      html += `<li><strong>${formatTimeHHMM(d.dueAt)}</strong> • ${escapeHtml(d.title)}</li>`;
    }
    html += '</ul></div>';
  }

  if (tomorrowWeatherLine) {
    html += `<div style="padding:12px 14px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:12px;margin-bottom:12px;"><div style="font-size:13px;font-weight:700;color:#0369a1;margin-bottom:4px;">🌦️ Thời tiết ngày mai</div><p style="margin:0;font-size:13px;color:#0c4a6e;">${escapeHtml(tomorrowWeatherLine)}</p></div>`;
  }

  if (appUrl) {
    html += `<a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:10px 16px;background:#0284c7;color:#ffffff;text-decoration:none;border-radius:10px;font-size:13px;font-weight:600;">Mở OUMate</a>`;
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

  const activeSessions = sessions.filter((s) => !s.deletedAt);
  const hasImportedSchedule = activeSessions.length > 0;

  const tomorrowClasses = activeSessions
    .filter((s) => s.date === tomorrowKey)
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

  // Separate tomorrow's final exams & major events from regular deadlines
  const tomorrowFinalExams: TaskItem[] = [];
  const tomorrowMajorEvents: TaskItem[] = [];
  const tomorrowOtherDeadlines: TaskItem[] = [];
  for (const t of tomorrowDeadlines) {
    const k = classifyTaskHighlight(t).kind;
    if (k === 'final_exam') tomorrowFinalExams.push(t);
    else if (k === 'midterm' || k === 'presentation') tomorrowMajorEvents.push(t);
    else tomorrowOtherDeadlines.push(t);
  }
  const hasImportantTomorrow =
    tomorrowFinalExams.length > 0 || tomorrowMajorEvents.length > 0;

  // Build crisp Push Notification title & body for lock screen
  // NEVER say "chill weekend" or "Trống lịch học" if the user hasn't imported a timetable yet or has an exam!
  const todayDow = now.getDay(); // 5=Fri, 6=Sat, 0=Sun
  const isFridayNightFree =
    hasImportedSchedule && todayDow === 5 && tomorrowClasses.length === 0 && !hasImportantTomorrow;
  const isSaturdayNightFree =
    hasImportedSchedule && todayDow === 6 && tomorrowClasses.length === 0 && !hasImportantTomorrow;
  const isSundayNight = hasImportedSchedule && todayDow === 0 && !hasImportantTomorrow;

  let pushTitle: string;
  if (tomorrowFinalExams.length === 1) {
    const exCode = (tomorrowFinalExams[0].courseCode ?? '').trim();
    pushTitle = exCode ? `🎓 Mai thi • ${exCode}` : '🎓 Ngày mai có lịch thi!';
  } else if (tomorrowFinalExams.length > 1) {
    pushTitle = `🎓 Mai có ${tomorrowFinalExams.length} môn thi!`;
  } else if (tomorrowMajorEvents.length > 0) {
    const firstMaj = tomorrowMajorEvents[0];
    const majKind = classifyTaskHighlight(firstMaj).kind;
    const majCode = (firstMaj.courseCode ?? '').trim();
    pushTitle =
      majKind === 'presentation'
        ? '🎤 Mai có thuyết trình!'
        : majCode
          ? `📝 Mai k.tra • ${majCode}`
          : '📝 Mai có bài kiểm tra';
  } else if (isFridayNightFree) {
    pushTitle = '🎉 Chúc cuối tuần vui!';
  } else if (isSaturdayNightFree) {
    pushTitle = '✨ Chúc Chủ Nhật chill!';
  } else if (tomorrowClasses.length > 0) {
    pushTitle = `🌙 ${tomorrowWeekdayLabel}: ${tomorrowClasses.length} buổi học`;
  } else if (!hasImportedSchedule) {
    if (tomorrowOtherDeadlines.length > 0) {
      pushTitle = `🌙 ${tomorrowWeekdayLabel}: ${tomorrowOtherDeadlines.length} hạn nộp`;
    } else if (doneToday.length > 0) {
      pushTitle = `🌙 Tổng kết hôm nay (${doneToday.length} việc xong)`;
    } else {
      pushTitle = '📋 Chưa nhập thời khóa biểu';
    }
  } else {
    pushTitle = `🌙 ${tomorrowWeekdayLabel}: Trống lịch học`;
  }

  const bodyLines: string[] = [];

  if (tomorrowFinalExams.length > 0) {
    const exStr = tomorrowFinalExams
      .map((t) => {
        const clean = stripTaskEventPrefix(t.title).replace(/^thi\s+/i, '').trim() || t.title;
        return `${formatTimeHHMM(t.dueAt)} ${clean}`;
      })
      .join(' • ');
    bodyLines.push(`🎓 Lịch thi ngày mai (${tomorrowShortDate}): ${exStr}`);
  }

  if (tomorrowMajorEvents.length > 0) {
    const majStr = tomorrowMajorEvents
      .map((t) => `${formatTimeHHMM(t.dueAt)} ${stripTaskEventPrefix(t.title)}`)
      .join(' • ');
    bodyLines.push(`📌 Sự kiện quan trọng (${tomorrowShortDate}): ${majStr}`);
  }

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
    bodyLines.push(`📅 Lịch học (${tomorrowShortDate}): ${classStr}`);
  } else if (!hasImportantTomorrow) {
    if (hasImportedSchedule) {
      bodyLines.push(`📅 Lịch ngày mai (${tomorrowShortDate}): Không có tiết học.`);
    } else {
      bodyLines.push(
        `📅 Bạn chưa nhập thời khóa biểu nên OUMate chưa có lịch học ${tomorrowWeekdayLabel} (${tomorrowShortDate}). Vào Import TKB để nạp lịch nhé!`,
      );
    }
  }

  if (tomorrowOtherDeadlines.length > 0) {
    const firstDue = tomorrowOtherDeadlines[0];
    const dueTime = formatTimeHHMM(firstDue.dueAt);
    bodyLines.push(
      `⏰ Hạn nộp ngày mai (${tomorrowOtherDeadlines.length}): ${firstDue.title} (${dueTime})`,
    );
  }

  // Only include tomorrow's weather & clothing advice when tomorrow actually has an in-person class or final exam
  const hasTomorrowCampusTrip =
    tomorrowClasses.some((s) => !s.isOnline) || tomorrowFinalExams.length > 0;
  const effectiveTomorrowWeather = hasTomorrowCampusTrip
    ? tomorrowWeatherLine
    : undefined;

  if (effectiveTomorrowWeather) {
    bodyLines.push(`🌦️ Thời tiết ngày mai: ${effectiveTomorrowWeather}`);
  }

  if (tomorrowFinalExams.length > 0) {
    bodyLines.push(
      '💪 Tối nay ôn nhẹ lại ý trọng tâm, chuẩn bị thẻ SV và ngủ sớm giữ sức. Chúc bạn mai thi thật tốt nhé!',
    );
  } else if (tomorrowMajorEvents.length > 0) {
    bodyLines.push(
      '💪 Chuẩn bị sẵn sàng rồi ngủ sớm giữ sức nhé. Chúc bạn ngày mai thật tự tin!',
    );
  } else if (isFridayNightFree) {
    bodyLines.push('✨ Cuối tuần rồi, nghỉ ngơi, thư giãn và nạp lại năng lượng thật thoải mái nhé!');
  } else if (isSaturdayNightFree) {
    bodyLines.push('✨ Chúc bạn ngày Chủ Nhật thật bình yên và vui vẻ nhé!');
  } else if (isSundayNight) {
    bodyLines.push('✨ Ngủ sớm nhé, chúc bạn tuần mới học tập thật hiệu quả!');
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
    hasImportedSchedule,
    doneToday,
    tomorrowClasses,
    tomorrowDeadlines,
    tomorrowWeatherLine: effectiveTomorrowWeather,
    pushTitle,
    pushBody: bodyLines.join('\n'),
    emailHtml: buildEveningReportEmailHtml({
      tomorrowWeekdayLabel,
      tomorrowShortDate,
      doneToday,
      tomorrowClasses,
      tomorrowDeadlines,
      tomorrowWeatherLine: effectiveTomorrowWeather,
      appUrl: appOrigin,
      hasImportedSchedule,
    }),
  };
}
