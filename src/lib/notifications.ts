import type { ClassSession, TaskItem } from '../types/models';
import type { CampusWeatherInsight } from './campusWeather';
import { formatDateTimeVN, formatTimeHHMM, toLocalDateKey } from './dateUtils';
import { buildEveningReport } from './eveningReport';
import { formatExamCountdown, type ExamRecord } from './ouExamParser';
import { evaluateLmsLinkHealth } from './lmsLinkHealth';
import type { SeasonalThemeSpec } from './seasonalTheme';
import {
  buildFeedbackResolvedNoticeCopy,
  normalizeFeedbackStatus,
  type FeedbackStatus,
  type FeedbackUserConfirm,
  type ResolvedFeedbackNotice,
} from './feedbackClient';
import { formatCountdown } from './reminderLogic';
import { formatTaskContextLabel, isPersonalTask } from './taskCategory';
import {
  buildPostExamComfortMessage,
  classifyTaskHighlight,
  isTaskEffectivelyClosed,
  stripTaskEventPrefix,
  type TaskHighlightKind,
} from './taskHighlight';

export type InAppNotificationCategory = 'deadline' | 'weather' | 'class' | 'briefing';
export type InAppNotificationSeverity = 'critical' | 'warn' | 'info';

export interface InAppNotificationItem {
  id: string;
  category: InAppNotificationCategory;
  severity: InAppNotificationSeverity;
  highlightKind?: TaskHighlightKind;
  title: string;
  body: string;
  badge: string;
  actionTab?: 'dashboard' | 'schedule' | 'tasks' | 'grades' | 'settings';
  actionSubTab?: 'overview' | 'stats' | 'simulator' | 'goal' | 'official' | 'exams' | 'planner';
  actionLabel?: string;
  externalUrl?: string;
  externalLabel?: string;
  feedbackId?: string;
  feedbackStatus?: FeedbackStatus;
  feedbackUserConfirm?: FeedbackUserConfirm | null;
  sortWeight: number; // smaller = higher priority
}

const READ_STORAGE_KEY = 'ou-track-read-notifs-v1';

export function loadReadNotificationIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(READ_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveReadNotificationIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    // Keep at most the 250 most recent read IDs
    const trimmed = Array.from(ids).slice(-250);
    window.localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Builds the live, prioritized Notification Bell inbox from tasks, today's classes,
 * campus weather/commute advisories, and tonight's daily briefing.
 */
export function buildInAppNotifications(params: {
  tasks: TaskItem[];
  sessions: ClassSession[];
  exams?: ExamRecord[];
  weather: CampusWeatherInsight | null;
  seasonalTheme?: SeasonalThemeSpec | null;
  resolvedFeedbacks?: ResolvedFeedbackNotice[];
  lmsIcsUrl?: string;
  lmsUrlUpdatedAt?: string;
  semesterKey?: string;
  isLoggedIn?: boolean;
  pushActiveOnDevice?: boolean;
  isIosBrowser?: boolean;
  now?: Date;
}): InAppNotificationItem[] {
  const {
    tasks,
    sessions,
    exams = [],
    weather,
    seasonalTheme,
    resolvedFeedbacks = [],
    lmsIcsUrl,
    lmsUrlUpdatedAt,
    semesterKey,
    isLoggedIn = true,
    pushActiveOnDevice = true,
    isIosBrowser = false,
    now = new Date(),
  } = params;
  const nowMs = now.getTime();
  const todayKey = toLocalDateKey(now);
  const tomorrowKey = toLocalDateKey(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
  );
  const hasTomorrowInPersonClass = sessions.some(
    (s) => !s.deletedAt && s.date === tomorrowKey && !s.isOnline,
  );
  const hasTomorrowExam = exams.some((ex) => ex.examDate === tomorrowKey);
  const hasTomorrowCampusTrip = hasTomorrowInPersonClass || hasTomorrowExam;
  const items: InAppNotificationItem[] = [];

  // -1. Admin reply / status notice for feedback submitted by this user (last 30 days)
  const thirtyDaysMs = 30 * 24 * 60 * 60_000;
  for (const fb of resolvedFeedbacks) {
    const tsIso = fb.repliedAt || fb.resolvedAt;
    const resMs = Date.parse(tsIso);
    if (!Number.isNaN(resMs) && nowMs - resMs > thirtyDaysMs) continue;
    const copy = buildFeedbackResolvedNoticeCopy(fb);
    const fbStatus = normalizeFeedbackStatus(fb.status, true);
    const supportsUserConfirm = fbStatus === 'resolved' || fbStatus === 'has_feature';
    const notifId =
      fb.repliedAt && fb.repliedAt !== fb.resolvedAt
        ? `feedback-resolved-${fb.id}-${fb.repliedAt}`
        : `feedback-resolved-${fb.id}`;
    items.push({
      id: notifId,
      category: 'briefing',
      severity: 'info',
      title: copy.title,
      body: copy.body,
      badge: copy.badge,
      feedbackId: fb.id,
      feedbackStatus: fbStatus,
      feedbackUserConfirm: fb.userConfirm ?? null,
      actionTab: supportsUserConfirm ? undefined : 'dashboard',
      actionLabel: supportsUserConfirm ? undefined : 'Đã hiểu',
      sortWeight: 3,
    });
  }

  // -0.5. Activation nudge for users who haven't signed up or enabled Web Push on this device
  if (!isLoggedIn) {
    items.push({
      id: 'setup-account-push-nudge',
      category: 'briefing',
      severity: 'warn',
      title: 'Chưa đăng ký tài khoản & bật thông báo Push',
      body: 'Thêm OUMate ra màn hình chính, tạo tài khoản miễn phí và bật Push để đồng bộ giữa các thiết bị và nhận nhắc giờ học, deadline LMS, lịch thi tự động!',
      badge: 'Kích hoạt Push',
      actionTab: 'settings',
      actionLabel: 'Mở hướng dẫn bật ngay',
      sortWeight: 14,
    });
  } else if (!pushActiveOnDevice) {
    items.push({
      id: 'setup-push-only-nudge',
      category: 'briefing',
      severity: 'warn',
      title: 'Thiết bị này chưa bật thông báo Push',
      body: isIosBrowser
        ? 'Thêm OUMate ra màn hình chính (Chia sẻ → Thêm vào MH chính) rồi mở app để bật Push nhận nhắc lịch học, hạn nộp LMS và báo cáo tối.'
        : 'Bật Push 1 chạm để OUMate nhắc trước giờ học, hạn nộp bài LMS, lịch thi và cảnh báo mưa ngay trên màn hình khóa.',
      badge: 'Chưa bật Push',
      actionTab: 'settings',
      actionLabel: 'Bật Push ngay',
      sortWeight: 14,
    });
  }

  // 0. Proactive LMS .ics link expiry / semester mismatch alert
  if (lmsIcsUrl?.trim()) {
    const lmsHealth = evaluateLmsLinkHealth({
      lmsIcsUrl,
      lmsUrlUpdatedAt,
      semesterKey,
      now,
    });
    if (
      lmsHealth.status === 'invalid_url' ||
      lmsHealth.status === 'verify_error' ||
      lmsHealth.status === 'expired' ||
      lmsHealth.status === 'expiring' ||
      lmsHealth.status === 'semester_mismatch' ||
      lmsHealth.status === 'short_preset'
    ) {
      items.push({
        id: `lms-link-${lmsHealth.status}-${lmsHealth.daysLeft ?? 'x'}`,
        category: 'deadline',
        severity:
          lmsHealth.status === 'invalid_url' ||
          lmsHealth.status === 'verify_error' ||
          lmsHealth.status === 'expired' ||
          lmsHealth.status === 'semester_mismatch'
            ? 'critical'
            : 'warn',
        title: lmsHealth.title,
        body: lmsHealth.detail,
        badge: `LMS • ${lmsHealth.badge}`,
        actionTab: 'settings',
        actionLabel: 'Cập nhật link LMS',
        sortWeight:
          lmsHealth.status === 'invalid_url' ||
          lmsHealth.status === 'verify_error' ||
          lmsHealth.status === 'expired' ||
          lmsHealth.status === 'semester_mismatch'
            ? 8
            : 20,
      });
    }
  }

  // 1. Campus Weather & Commute advisories: ONLY notify when the student actually goes to campus!
  //    - Today's alerts only appear when there is an in-person class today (never spam on a free morning).
  //    - Tomorrow's weather/clothing forecast appears ONLY when tomorrow has an in-person class or exam.
  if (weather) {
    if (weather.hasInPersonClassToday) {
      const mapActionLabel =
        weather.recommendedDirection === 'to_home'
          ? weather.hasSavedHomeAddress
            ? 'Đường về nhà'
            : 'Kẹt xe quanh trường'
          : 'Kẹt xe tới trường';
      for (const adv of weather.advisories) {
        items.push({
          id: adv.id,
          category: 'weather',
          severity: adv.severity === 'alert' ? 'critical' : adv.severity === 'warn' ? 'warn' : 'info',
          title: adv.title,
          body: adv.detail,
          badge: `${weather.campus.shortName} • ${adv.badge}`,
          actionTab: 'dashboard',
          actionLabel: 'Xem thời tiết',
          externalUrl: adv.kind === 'commute' || adv.kind === 'rain' ? weather.trafficUrl : undefined,
          externalLabel: adv.kind === 'commute' || adv.kind === 'rain' ? mapActionLabel : undefined,
          sortWeight: adv.severity === 'alert' ? 10 : adv.severity === 'warn' ? 25 : 55,
        });
      }
    }

    if (hasTomorrowCampusTrip && weather.tomorrowSummary) {
      items.push({
        id: `weather-tomorrow-${tomorrowKey}`,
        category: 'weather',
        severity: 'info',
        title: 'Dự báo thời tiết ngày mai (có lịch đến trường)',
        body: weather.tomorrowSummary,
        badge: `${weather.campus.shortName} • Ngày mai`,
        actionTab: 'dashboard',
        actionLabel: 'Xem thời tiết',
        sortWeight: 56,
      });
    }
  }

  // 1B. Upcoming final exams within 7 days (deduplicated against oumate-exam-* tasks below!)
  const coveredExamExtIds = new Set<string>();
  for (const ex of exams) {
    coveredExamExtIds.add(`oumate-exam-${ex.id}`);
    const cd = formatExamCountdown(ex, now);
    if (cd.urgency === 'past' || cd.daysLeft > 7) continue;
    const [, m, d] = ex.examDate.split('-');
    items.push({
      id: `exam-alert-${ex.id}-${cd.urgency}`,
      category: 'deadline',
      severity: cd.urgency === 'today' || cd.urgency === 'soon' ? 'critical' : 'warn',
      highlightKind: 'final_exam',
      title: `Thi ${ex.courseName} (${ex.courseCode})`,
      body: `${d}/${m} lúc ${ex.startTime} • Phòng ${ex.room || 'Chưa xếp'}${ex.note ? ` • ${ex.note}` : ''}`,
      badge: `Thi cuối kỳ • ${cd.label}`,
      actionTab: 'schedule',
      actionSubTab: 'exams',
      actionLabel: 'Xem lịch thi',
      sortWeight: cd.urgency === 'today' ? 4 : cd.urgency === 'soon' ? 14 : 30,
    });
  }

  // 1C. Post-exam warm congratulations + 1-tap GPA Simulator link for final exams finished TODAY (>= 95m)
  const finishedExamsTodayMap = new Map<string, { courseCode: string; courseName: string }>();
  for (const ex of exams) {
    if (ex.examDate !== todayKey) continue;
    const stMs = new Date(ex.startAt).getTime();
    if (!Number.isNaN(stMs) && nowMs - stMs >= 95 * 60_000) {
      finishedExamsTodayMap.set(ex.courseCode || ex.id, {
        courseCode: ex.courseCode,
        courseName: ex.courseName,
      });
    }
  }
  for (const t of tasks) {
    if (t.deletedAt || classifyTaskHighlight(t).kind !== 'final_exam') continue;
    const due = new Date(t.dueAt);
    if (Number.isNaN(due.getTime()) || toLocalDateKey(due) !== todayKey) continue;
    if (nowMs - due.getTime() >= 95 * 60_000) {
      const key = t.courseCode || t.id;
      if (!finishedExamsTodayMap.has(key)) {
        finishedExamsTodayMap.set(key, {
          courseCode: t.courseCode ?? '',
          courseName: t.title,
        });
      }
    }
  }
  const finishedExamsToday = Array.from(finishedExamsTodayMap.values());
  if (finishedExamsToday.length > 0) {
    const hasFutureExams =
      exams.some((ex) => {
        const stMs = new Date(ex.startAt).getTime();
        return !Number.isNaN(stMs) && stMs > nowMs;
      }) ||
      tasks.some(
        (t) =>
          !t.deletedAt &&
          !isTaskEffectivelyClosed(t, now) &&
          classifyTaskHighlight(t).kind === 'final_exam' &&
          new Date(t.dueAt).getTime() > nowMs,
      );
    const latestFinished = finishedExamsToday[finishedExamsToday.length - 1];
    const postMsg = buildPostExamComfortMessage(
      latestFinished.courseCode,
      latestFinished.courseName,
      !hasFutureExams,
    );
    items.push({
      id: `post-exam-${todayKey}-${latestFinished.courseCode || 'done'}`,
      category: 'deadline',
      severity: 'info',
      title: postMsg.headline,
      body: `${postMsg.body}\nCòn hơi lo lắng về kết quả? Bấm mở Giả lập điểm để ước tính thử cho đỡ hồi hộp nhé!`,
      badge: postMsg.badge,
      actionTab: 'grades',
      actionSubTab: 'simulator',
      actionLabel: 'Mở Giả lập điểm',
      sortWeight: 6,
    });
  }

  // 2. Upcoming or currently live classes today (within next 90 mins or ongoing)
  const todaySessions = sessions
    .filter((s) => !s.deletedAt && s.date === todayKey)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  for (const s of todaySessions) {
    const startMs = new Date(s.startAt).getTime();
    const endMs = new Date(s.endAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

    if (nowMs >= startMs && nowMs <= endMs) {
      items.push({
        id: `class-live-${s.id}`,
        category: 'class',
        severity: 'warn',
        title: `Đang diễn ra: ${s.courseName}`,
        body: `${formatTimeHHMM(s.startAt)}–${formatTimeHHMM(s.endAt)} • ${s.isOnline ? 'Học Online' : `Phòng ${s.room}`}`,
        badge: s.isOnline ? 'Đang học • Online' : `Đang học • ${s.room}`,
        actionTab: 'schedule',
        actionLabel: 'Mở TKB',
        sortWeight: 15,
      });
    } else if (startMs > nowMs && startMs - nowMs <= 90 * 60_000) {
      const minsLeft = Math.max(1, Math.round((startMs - nowMs) / 60_000));
      items.push({
        id: `class-soon-${s.id}`,
        category: 'class',
        severity: minsLeft <= 30 ? 'critical' : 'warn',
        title: `Sắp vào lớp sau ${minsLeft} phút: ${s.courseName}`,
        body: `${formatTimeHHMM(s.startAt)}–${formatTimeHHMM(s.endAt)} • ${s.isOnline ? 'Lớp Online' : `Phòng ${s.room}`}`,
        badge: `Còn ${minsLeft}p`,
        actionTab: 'schedule',
        actionLabel: 'Xem lịch',
        externalUrl: !s.isOnline && weather ? weather.trafficUrl : undefined,
        externalLabel: !s.isOnline && weather ? 'Xem kẹt xe' : undefined,
        sortWeight: minsLeft <= 30 ? 12 : 22,
      });
    }
  }

  // 3. Urgent & milestone deadlines (Milestones within 7 days; ordinary tasks within 48h or overdue)
  const openTasks = tasks
    .filter((t) => !t.deletedAt && !isTaskEffectivelyClosed(t, now))
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  for (const t of openTasks) {
    // Skip oumate-exam-* tasks already represented by the richer Exam alert above (no duplicates!)
    if (t.externalId && coveredExamExtIds.has(t.externalId)) continue;

    const dueMs = new Date(t.dueAt).getTime();
    if (Number.isNaN(dueMs)) continue;
    const diffHours = (dueMs - nowMs) / 3_600_000;
    const hl = classifyTaskHighlight(t);
    const isMajorMilestone =
      hl.kind === 'final_exam' ||
      hl.kind === 'midterm' ||
      hl.kind === 'presentation' ||
      hl.kind === 'report';
    const maxLookaheadHours = isMajorMilestone ? 168 : 48;
    if (diffHours > maxLookaheadHours) continue;

    const cd = formatCountdown(t.dueAt, now);
    const ctx = formatTaskContextLabel(t);
    const personal = isPersonalTask(t);
    const cleanTitle = isMajorMilestone ? stripTaskEventPrefix(t.title) : t.title;
    const contextPart = personal
      ? ctx && ctx !== 'Cá nhân'
        ? `Việc cá nhân • ${ctx.replace('Cá nhân • ', '')}`
        : 'Việc cá nhân'
      : ctx
        ? `Học tập (${ctx})`
        : 'Học tập';

    items.push({
      id: `task-${t.id}-${cd.urgency}`,
      category: 'deadline',
      severity:
        cd.urgency === 'overdue' || cd.urgency === 'critical' || (isMajorMilestone && diffHours <= 24)
          ? 'critical'
          : 'warn',
      highlightKind: hl.kind !== 'normal' ? hl.kind : undefined,
      title: cleanTitle,
      body: `${contextPart} • ${formatDateTimeVN(t.dueAt)}`,
      badge: hl.badgeLabel ? `${hl.badgeLabel} • ${cd.label}` : cd.label,
      actionTab: 'tasks',
      actionLabel: 'Mở Tasks',
      sortWeight:
        cd.urgency === 'overdue'
          ? 5
          : cd.urgency === 'critical'
            ? 16
            : isMajorMilestone
              ? 24
              : 35,
    });
  }

  // 3B. Seasonal Holiday Greeting (below urgent exams/deadlines, above evening briefing)
  if (seasonalTheme) {
    items.push({
      id: `seasonal-${seasonalTheme.dismissKey}`,
      category: 'briefing',
      severity: 'info',
      title: seasonalTheme.headline,
      body: seasonalTheme.greeting,
      badge: seasonalTheme.badge,
      actionTab: 'dashboard',
      actionLabel: 'Về Hôm nay',
      sortWeight: 62,
    });
  }

  // 4. Evening Briefing reminder (from 17:00 onwards so student sees tomorrow's schedule + weather in Bell).
  // Skip when the student has not imported any timetable AND has no completed tasks today or deadlines tomorrow,
  // so brand-new users never get a misleading "Trống lịch học" unread notification!
  const hasImportedSchedule = sessions.some((s) => !s.deletedAt);
  if (now.getHours() >= 17) {
    const evening = buildEveningReport(
      tasks,
      sessions,
      now,
      hasTomorrowCampusTrip ? (weather?.tomorrowSummary ?? undefined) : undefined,
    );
    const hasBriefingContext =
      hasImportedSchedule ||
      evening.doneToday.length > 0 ||
      evening.tomorrowDeadlines.length > 0;
    if (hasBriefingContext) {
      items.push({
        id: `evening-${todayKey}`,
        category: 'briefing',
        severity: 'info',
        title: evening.pushTitle,
        body: evening.pushBody,
        badge: 'Bản tin tối',
        actionTab: hasImportedSchedule ? 'dashboard' : 'schedule',
        actionLabel: hasImportedSchedule ? 'Xem Hôm nay' : 'Import TKB',
        sortWeight: 70,
      });
    }
  }

  return items.sort((a, b) => a.sortWeight - b.sortWeight);
}
