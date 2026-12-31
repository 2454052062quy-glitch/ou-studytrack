import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  BookOpen,
  Building2,
  Calculator,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  ExternalLink,
  FileSpreadsheet,
  Flag,
  GraduationCap,
  Link2,
  LogIn,
  Moon,
  Plus,
  Sparkles,
  Timer,
  UserPlus,
  Wifi,
  X,
} from 'lucide-react';
import type { ClassSession, TaskItem } from '../types/models';
import { formatTimeHHMM, toLocalDateKey } from '../lib/dateUtils';
import {
  analyzeTodaySchedule,
  type TodayExamMoodState,
  type TodaySessionWithStatus,
} from '../lib/dayStatus';
import { buildEveningReport } from '../lib/eveningReport';
import {
  formatTaskContextLabel,
  getTaskCategory,
  type TaskCategory,
} from '../lib/taskCategory';
import {
  buildPostExamComfortMessage,
  classifyTaskHighlight,
  compareTasksByDueAndPriority,
  isTaskEffectivelyClosed,
  stripTaskEventPrefix,
} from '../lib/taskHighlight';
import {
  type CampusLocation,
  type CampusWeatherInsight,
} from '../lib/campusWeather';
import { formatExamCountdown, type ExamRecord } from '../lib/ouExamParser';
import { SESSION_MARKER_META, type SessionMarker } from '../lib/studyExtras';
import {
  dismissSeasonalBanner,
  isSeasonalBannerDismissed,
  type SeasonalThemeSpec,
} from '../lib/seasonalTheme';
import { CampusWeatherCard } from '../components/CampusWeatherCard';
import { CompanionBanner } from '../components/CompanionBanner';
import { SeasonalGreetingBanner, SeasonalHeaderAccent } from '../components/SeasonalOverlay';
import { TaskCard } from '../components/TaskCard';

interface DashboardPageProps {
  now: Date;
  sessions: ClassSession[];
  tasks: TaskItem[];
  exams: ExamRecord[];
  sessionMarkers: Record<string, SessionMarker>;
  seasonalTheme?: SeasonalThemeSpec | null;
  isSeasonalPreview?: boolean;
  semesterKey: string;
  courseLinks: Record<string, string>;
  lastSyncedAt?: string | null;
  isLoggedIn: boolean;
  authReady: boolean;
  dataReady: boolean;
  pushChecked?: boolean;
  pushActiveOnDevice?: boolean;
  hasGrades: boolean;
  activeCampus: CampusLocation;
  homeAddress: string;
  onSaveHomeAddress: (address: string) => void;
  weatherInsight: CampusWeatherInsight | null;
  weatherLoading: boolean;
  onRefreshWeather: () => void;
  onAddTask: (defaultCategory?: TaskCategory) => void;
  onOpenFocus: (task?: TaskItem | null) => void;
  onOpenImport: () => void;
  onOpenTranscriptImport: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onOpenGuide: () => void;
  onOpenSetupReminder?: () => void;
  onGoSchedule: () => void;
  onGoExams: () => void;
  onGoTasks: () => void;
  onGoGradeSimulator: () => void;
  onEditCourseLink: (courseCode: string, courseName: string) => void;
  onToggleTaskDone: (task: TaskItem) => void;
  onTaskProgressChange: (id: string, progress: number) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
}

const ONBOARDING_DISMISS_KEY = 'ou-track-onboarding-dismissed-v1';

function isOnboardingDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ONBOARDING_DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export function DashboardPage({
  now,
  sessions,
  tasks,
  exams,
  sessionMarkers,
  seasonalTheme,
  isSeasonalPreview = false,
  semesterKey,
  courseLinks,
  lastSyncedAt,
  isLoggedIn,
  authReady,
  dataReady,
  pushChecked = true,
  pushActiveOnDevice = true,
  hasGrades,
  activeCampus,
  homeAddress,
  onSaveHomeAddress,
  weatherInsight,
  weatherLoading,
  onRefreshWeather,
  onAddTask,
  onOpenFocus,
  onOpenImport,
  onOpenTranscriptImport,
  onOpenAuth,
  onOpenGuide,
  onOpenSetupReminder,
  onGoSchedule,
  onGoExams,
  onGoTasks,
  onGoGradeSimulator,
  onEditCourseLink,
  onToggleTaskDone,
  onTaskProgressChange,
  onEditTask,
  onDeleteTask,
}: DashboardPageProps) {
  const [showFinishedToday, setShowFinishedToday] = useState(false);
  const [taskFilter, setTaskFilter] = useState<'all' | TaskCategory>('all');
  const [showEveningBriefing, setShowEveningBriefing] = useState(() => now.getHours() >= 18);
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() =>
    isOnboardingDismissed(),
  );
  const [seasonalDismissed, setSeasonalDismissed] = useState<boolean>(() =>
    seasonalTheme && !isSeasonalPreview
      ? isSeasonalBannerDismissed(seasonalTheme.dismissKey)
      : false,
  );

  useEffect(() => {
    if (!seasonalTheme) {
      setSeasonalDismissed(false);
      return;
    }
    setSeasonalDismissed(
      isSeasonalPreview ? false : isSeasonalBannerDismissed(seasonalTheme.dismissKey),
    );
  }, [seasonalTheme?.dismissKey, isSeasonalPreview]);

  const handleDismissSeasonal = () => {
    setSeasonalDismissed(true);
    if (seasonalTheme && !isSeasonalPreview) {
      dismissSeasonalBanner(seasonalTheme.dismissKey);
    }
  };
  const hasAnySessions = sessions.some((s) => !s.deletedAt);
  // Wait for both IndexedDB & Auth hydration before showing the onboarding card so returning users NEVER see a startup jump!
  const showOnboardingCard =
    dataReady && authReady && !onboardingDismissed && (!isLoggedIn || !hasAnySessions);

  const handleDismissOnboarding = () => {
    setOnboardingDismissed(true);
    try {
      window.localStorage.setItem(ONBOARDING_DISMISS_KEY, '1');
    } catch {
      // Ignore storage quota errors
    }
  };
  const shortSem = semesterKey.length === 5 ? semesterKey.slice(2) : semesterKey || '261';
  const defaultLmsUrl = `https://lms.ou.edu.vn/${shortSem}/`;
  const todayKey = toLocalDateKey(now);
  const todaySessions = sessions
    .filter((s) => !s.deletedAt && s.date === todayKey)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  const activeTasks = tasks.filter((t) => !t.deletedAt);
  const openTasks = activeTasks
    .filter((t) => !isTaskEffectivelyClosed(t, now))
    .sort((a, b) => compareTasksByDueAndPriority(a, b, now.getTime()));

  // Today's active/upcoming final exams (before or within 95 mins of start)
  const todayUpcomingExams = (() => {
    const nowMs = now.getTime();
    const byKey = new Map<
      string,
      {
        id: string;
        courseCode: string;
        courseName: string;
        startAt: string;
        startTime: string;
        room: string;
        location: string;
        countdownLabel: string;
        isOngoing: boolean;
      }
    >();

    for (const ex of exams) {
      if (ex.examDate !== todayKey) continue;
      const stMs = new Date(ex.startAt).getTime();
      if (Number.isNaN(stMs) || nowMs - stMs >= 95 * 60_000) continue;
      const cd = formatExamCountdown(ex, now);
      byKey.set(ex.courseCode || ex.id, {
        id: ex.id,
        courseCode: ex.courseCode,
        courseName: ex.courseName,
        startAt: ex.startAt,
        startTime: ex.startTime,
        room: ex.room,
        location: ex.location,
        countdownLabel: cd.label,
        isOngoing: nowMs >= stMs,
      });
    }

    for (const t of openTasks) {
      if (classifyTaskHighlight(t).kind !== 'final_exam') continue;
      const due = new Date(t.dueAt);
      if (Number.isNaN(due.getTime()) || toLocalDateKey(due) !== todayKey) continue;
      const stMs = due.getTime();
      if (nowMs - stMs >= 95 * 60_000) continue;
      const key = t.courseCode || t.id;
      if (byKey.has(key)) continue;
      const cleanName =
        stripTaskEventPrefix(t.title)
          .replace(/^thi\s+/i, '')
          .trim() || t.title;
      const cd = formatExamCountdown({ startAt: t.dueAt }, now);
      byKey.set(key, {
        id: t.id,
        courseCode: t.courseCode ?? '',
        courseName: cleanName,
        startAt: t.dueAt,
        startTime: formatTimeHHMM(t.dueAt),
        room: '',
        location: '',
        countdownLabel: cd.label,
        isOngoing: nowMs >= stMs,
      });
    }

    return Array.from(byKey.values()).sort((a, b) => a.startAt.localeCompare(b.startAt));
  })();

  // Future-day exams for the Countdown strip below (today's exams are highlighted at the very top)
  const upcomingExams = exams
    .filter((ex) => ex.examDate > todayKey)
    .map((ex) => ({ ex, cd: formatExamCountdown(ex, now) }))
    .filter((item) => item.cd.urgency !== 'past')
    .slice(0, 3);

  // Detect any final exam finished TODAY (>= 95 mins after start) to show a warm encouragement card!
  const finishedExamsToday = (() => {
    const nowMs = now.getTime();
    const byKey = new Map<string, { courseCode: string; courseName: string }>();
    for (const ex of exams) {
      if (ex.examDate !== todayKey) continue;
      const stMs = new Date(ex.startAt).getTime();
      if (!Number.isNaN(stMs) && nowMs - stMs >= 95 * 60_000) {
        byKey.set(ex.courseCode || ex.id, {
          courseCode: ex.courseCode,
          courseName: ex.courseName,
        });
      }
    }
    for (const t of activeTasks) {
      if (classifyTaskHighlight(t).kind !== 'final_exam') continue;
      const due = new Date(t.dueAt);
      if (Number.isNaN(due.getTime()) || toLocalDateKey(due) !== todayKey) continue;
      if (nowMs - due.getTime() >= 95 * 60_000) {
        const key = t.courseCode || t.id;
        if (!byKey.has(key)) {
          byKey.set(key, { courseCode: t.courseCode ?? '', courseName: t.title });
        }
      }
    }
    return Array.from(byKey.values());
  })();

  const hasFutureFinalExams =
    todayUpcomingExams.length > 0 ||
    upcomingExams.length > 0 ||
    openTasks.some(
      (t) =>
        classifyTaskHighlight(t).kind === 'final_exam' &&
        new Date(t.dueAt).getTime() > now.getTime(),
    );

  const postExamBanner =
    finishedExamsToday.length > 0
      ? buildPostExamComfortMessage(
          finishedExamsToday[finishedExamsToday.length - 1].courseCode,
          finishedExamsToday[finishedExamsToday.length - 1].courseName,
          !hasFutureFinalExams,
        )
      : null;

  const todayExamState: TodayExamMoodState =
    todayUpcomingExams.length > 0
      ? 'upcoming'
      : finishedExamsToday.length > 0
        ? 'finished'
        : 'none';

  // Deduplicate final exam tasks on Today when already shown in the top "Lịch thi hôm nay" card
  // or the "Đếm ngược Lịch thi" strip below (keep tomorrow's <24h exam visible so it stays urgent)
  const shownTodayExamExtIds = new Set(todayUpcomingExams.map((ex) => `oumate-exam-${ex.id}`));
  const shownExamExtIds = new Set(exams.map((ex) => `oumate-exam-${ex.id}`));
  const dashboardTasks = openTasks.filter((t) => {
    if (t.externalId && shownTodayExamExtIds.has(t.externalId)) {
      return false;
    }
    if (t.externalId && shownExamExtIds.has(t.externalId)) {
      const diffHours = (new Date(t.dueAt).getTime() - now.getTime()) / 3_600_000;
      return diffHours <= 24;
    }
    return true;
  });

  const studyIncompleteCount = dashboardTasks.filter(
    (t) => getTaskCategory(t) === 'study',
  ).length;
  const personalIncompleteCount = dashboardTasks.length - studyIncompleteCount;
  const visibleIncompleteTasks =
    taskFilter === 'all'
      ? dashboardTasks
      : dashboardTasks.filter((t) => getTaskCategory(t) === taskFilter);

  const urgentTasks = openTasks.filter((t) => {
    const diffHours = (new Date(t.dueAt).getTime() - now.getTime()) / 3600000;
    return diffHours <= 48;
  });

  const doneCount = activeTasks.filter((t) => isTaskEffectivelyClosed(t, now)).length;
  const importantOpenCount = openTasks.filter((t) => classifyTaskHighlight(t).isImportant).length;
  const eveningReport = buildEveningReport(
    tasks,
    sessions,
    now,
    weatherInsight?.tomorrowSummary ?? undefined,
  );
  const tomorrowExams = eveningReport.tomorrowDeadlines.filter(
    (d) => classifyTaskHighlight(d).kind === 'final_exam',
  );
  const tomorrowOtherDeadlines = eveningReport.tomorrowDeadlines.filter(
    (d) => classifyTaskHighlight(d).kind !== 'final_exam',
  );
  const tomorrowDateKey = toLocalDateKey(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
  );
  const tomorrowExamMatch =
    exams
      .filter((ex) => ex.examDate === tomorrowDateKey)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))[0] ?? null;
  const tomorrowExamForMood = tomorrowExamMatch
    ? { courseName: tomorrowExamMatch.courseName, startTime: tomorrowExamMatch.startTime }
    : tomorrowExams[0]
      ? {
          courseName:
            stripTaskEventPrefix(tomorrowExams[0].title)
              .replace(/^thi\s+/i, '')
              .trim() || tomorrowExams[0].title,
          startTime: formatTimeHHMM(tomorrowExams[0].dueAt),
        }
      : null;

  const todayState = analyzeTodaySchedule(
    todaySessions,
    now,
    urgentTasks.length,
    sessions.some((s) => !s.deletedAt),
    todayExamState,
    { tomorrowExam: tomorrowExamForMood },
  );
  const showTodayClassesSection =
    !hasAnySessions || todaySessions.length > 0 || todayState.moodCard !== null;
  const showEveningBriefingCard =
    dataReady &&
    (hasAnySessions ||
      eveningReport.doneToday.length > 0 ||
      eveningReport.tomorrowDeadlines.length > 0);

  const renderSessionCard = ({ session: s, status, startsInMinutes }: TodaySessionWithStatus) => {
    const isDone = status === 'finished';
    const isLive = status === 'ongoing';
    const marker = sessionMarkers[s.id];
    const markerMeta = marker ? SESSION_MARKER_META[marker.kind] : null;
    return (
      <div
        key={s.id}
        style={
          markerMeta && marker.kind !== 'cancelled'
            ? {
                borderColor: markerMeta.borderHex,
                backgroundColor: `${markerMeta.bgHex}1f`,
              }
            : undefined
        }
        className={`p-4 rounded-2xl border flex items-start justify-between gap-3 transition ${
          marker?.kind === 'cancelled'
            ? 'bg-slate-900/40 border-slate-700 border-dashed opacity-65'
            : isLive
              ? 'bg-sky-500/10 border-sky-500/45 shadow-sm'
              : isDone
                ? 'bg-slate-900/50 border-slate-800/70 opacity-75'
                : 'bg-slate-900/80 border-slate-800/90'
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            {markerMeta && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold"
                style={{
                  backgroundColor: markerMeta.bgHex,
                  color: markerMeta.textHex,
                }}
              >
                <Flag className="w-3 h-3" />
                {markerMeta.shortBadge}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                s.isOnline
                  ? 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30'
                  : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
              }`}
            >
              {s.isOnline ? <Wifi className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
              {s.isOnline ? 'ONLINE' : s.room}
            </span>
            <span className="text-[11px] font-mono text-slate-400">{s.courseCode}</span>
            {isLive && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
                Đang học
              </span>
            )}
            {isDone && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300">
                <CheckCircle2 className="w-3 h-3" />
                Đã xong
              </span>
            )}
            {!isDone && !isLive && startsInMinutes !== null && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300">
                Sau {startsInMinutes}p
              </span>
            )}
          </div>
          <h4
            className={`font-semibold text-sm text-white truncate ${
              marker?.kind === 'cancelled' ? 'line-through' : ''
            }`}
          >
            {s.courseName}
          </h4>
          {marker?.note && (
            <p className="text-[11px] text-amber-300 mt-0.5 font-medium">
              Lưu ý: {marker.note}
            </p>
          )}
          <p className="text-xs text-slate-400 mt-1">
            Phòng: <strong className="text-slate-200">{s.room}</strong> • GV: {s.lecturer || '—'} • Tiết {s.startPeriod}–{s.startPeriod + s.periodCount - 1}
          </p>
          {s.isOnline && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <a
                href={courseLinks[s.courseCode]?.trim() || defaultLmsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white whitespace-nowrap shrink-0"
              >
                <Wifi className="w-3.5 h-3.5 shrink-0" />
                {courseLinks[s.courseCode]?.trim() ? 'Vào lớp Online' : 'Mở LMS Online'}
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
              <button
                type="button"
                onClick={() => onEditCourseLink(s.courseCode, s.courseName)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                {courseLinks[s.courseCode]?.trim() ? 'Sửa link' : 'Gắn link Meet'}
              </button>
            </div>
          )}
        </div>

        <div className="text-right shrink-0">
          <div className="font-mono text-sm font-bold text-sky-300">
            {formatTimeHHMM(s.startAt)}
          </div>
          <div className="font-mono text-xs text-slate-500">
            {formatTimeHHMM(s.endAt)}
          </div>
        </div>
      </div>
    );
  };

  const todayFormatted = now.toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              {todayFormatted}
            </p>
            <h2 className="text-2xl font-bold text-white tracking-tight mt-0.5">
              Tổng quan hôm nay
            </h2>
            {lastSyncedAt && (
              <p className="text-xs text-slate-400 mt-1">
                Đồng bộ gần nhất:{' '}
                {new Date(lastSyncedAt).toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            )}
          </div>

          {/* Soft, edge-anchored flowing seasonal accent beside Today's heading on Mobile/Tablet (zero hovering pots!) */}
          {seasonalTheme && (
            <SeasonalHeaderAccent
              theme={seasonalTheme}
              className="lg:hidden w-[108px] sm:w-[126px] h-auto shrink-0 -mr-4 sm:-mr-6 -my-2 opacity-95"
            />
          )}
        </div>

        <div className="grid grid-cols-3 sm:flex sm:items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenFocus(null)}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white border border-transparent whitespace-nowrap transition cursor-pointer"
          >
            <Timer className="w-3.5 h-3.5 shrink-0" />
            <span>Tập trung</span>
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 whitespace-nowrap transition cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Import TKB</span>
          </button>
          <button
            type="button"
            onClick={() => onAddTask('study')}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 rounded-xl text-[11.5px] sm:text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white border border-transparent shadow-lg shadow-sky-900/30 whitespace-nowrap transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Thêm việc</span>
            <span className="hidden sm:inline">Thêm việc mới</span>
          </button>
        </div>
      </div>

      {/* Optional Idol / Companion Banner (renders null unless user turns it ON in Settings) */}
      <CompanionBanner
        urgentCount={urgentTasks.length}
        allClassesFinished={todayState.allFinished}
        doneTodayCount={eveningReport.doneToday.length}
      />

      {/* Compact Persistent Push & Account Activation Bar (shown when user hasn't finished Account + Push, even after dismissing Onboarding) */}
      {dataReady &&
        authReady &&
        pushChecked &&
        (!isLoggedIn || !pushActiveOnDevice) &&
        !showOnboardingCard &&
        onOpenSetupReminder && (
          <section className="px-3.5 sm:px-4 py-3 rounded-2xl bg-sky-500/10 border border-sky-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                <BellRing className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-white leading-snug">
                  {!isLoggedIn
                    ? 'Thêm ra màn hình chính & tạo tài khoản để bật Push'
                    : 'Thiết bị này chưa bật thông báo Push'}
                </div>
                <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                  {!isLoggedIn
                    ? 'Đồng bộ giữa các máy và nhận nhắc giờ học, deadline LMS, lịch thi tự động trên màn hình khóa.'
                    : 'Bật Push 1 chạm để nhận nhắc trước giờ học, hạn nộp LMS, lịch thi và báo cáo mỗi tối.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSetupReminder}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5 shrink-0" />
              {!isLoggedIn ? 'Xem checklist 3 bước' : 'Bật Push ngay'}
            </button>
          </section>
        )}

      {/* First-Time Student Onboarding & Sign-Up Navigator (auto-hides once set up or dismissed) */}
      {showOnboardingCard && (
        <section className="p-4 sm:p-5 rounded-2xl bg-sky-500/10 border border-sky-500/30 space-y-3.5">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 space-y-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-300">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                Bắt đầu nhanh với OUMate
              </span>
              <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                Thiết lập gọn trong 2 phút cho sinh viên mới
              </h3>
              <p className="text-[11.5px] sm:text-xs text-slate-300 leading-relaxed">
                Bạn có thể dùng ngay 100% Offline không cần tài khoản, hoặc tạo tài khoản miễn phí để đồng bộ Máy tính ↔ Điện thoại &amp; nhận Thông báo Push.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDismissOnboarding}
              aria-label="Ẩn hướng dẫn bắt đầu nhanh"
              title="Ẩn thẻ này"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-2.5">
            {/* Step 1: Account / Cloud Sync & Push */}
            <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800 flex flex-col justify-between gap-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-white">1. Thêm App, Tài khoản &amp; Push</span>
                  {isLoggedIn && pushActiveOnDevice && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Đã xong
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  {isLoggedIn && pushActiveOnDevice
                    ? 'Tài khoản đã đồng bộ Cloud Sync và bật Push thành công trên máy này.'
                    : isLoggedIn
                      ? 'Bạn đã đăng nhập! Hãy thêm ra màn hình chính và bật Push để nhận nhắc tự động.'
                      : 'Thêm OUMate ra màn hình chính, tạo tài khoản & bật Push để đồng bộ và nhận nhắc tự động.'}
                </p>
              </div>
              {!isLoggedIn ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenAuth('signup')}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap transition cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 shrink-0" />
                    Đăng ký
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700/80 whitespace-nowrap transition cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5 shrink-0" />
                    Đăng nhập
                  </button>
                </div>
              ) : !pushActiveOnDevice && onOpenSetupReminder ? (
                <button
                  type="button"
                  onClick={onOpenSetupReminder}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap transition cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                  Bật Push &amp; Thêm ra MH chính
                </button>
              ) : null}
            </div>

            {/* Step 2: Import TKB & Grades */}
            <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800 flex flex-col justify-between gap-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-white">2. Nạp TKB &amp; Bảng điểm</span>
                  {hasAnySessions && hasGrades && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Đã nạp
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Xuất file Excel <code>.xlsx</code> từ <code>tienichsv.ou.edu.vn</code> rồi nạp trực tiếp vào app.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap transition cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                  {hasAnySessions ? 'Nạp lại TKB' : 'Import TKB'}
                </button>
                <button
                  type="button"
                  onClick={onOpenTranscriptImport}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 whitespace-nowrap transition cursor-pointer"
                >
                  <GraduationCap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  {hasGrades ? 'Cập nhật GPA' : 'Bảng điểm'}
                </button>
              </div>
            </div>

            {/* Step 3: Full User Guide */}
            <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800 flex flex-col justify-between gap-2.5">
              <div className="space-y-1">
                <span className="text-xs font-bold text-white block">3. Hướng dẫn đầy đủ</span>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Xem cách gắn link LMS OU, nhập Lịch thi, tính ĐRL, Pomodoro &amp; cài app ra màn hình chính.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenGuide}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700/80 whitespace-nowrap transition cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                Xem Hướng dẫn sử dụng
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Today's Final Exam Highlight (top priority — always BEFORE regular classes!) */}
      {todayUpcomingExams.length > 0 && (
        <section className="p-4 sm:p-5 rounded-2xl border ou-exam-surface space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <GraduationCap className="w-4 h-4 ou-exam-accent shrink-0" />
              Lịch thi hôm nay ({todayUpcomingExams.length})
            </h3>
            <button
              type="button"
              onClick={onGoExams}
              className="text-xs font-medium ou-exam-accent hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Xem lịch thi →
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {todayUpcomingExams.map((ex) => (
              <div
                key={ex.id}
                className="p-3.5 rounded-xl border ou-exam-card flex items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold ou-exam-badge">
                      {ex.isOngoing ? 'Đang thi' : ex.countdownLabel}
                    </span>
                    {ex.courseCode && (
                      <span className="font-mono text-[11px] text-slate-400">
                        {ex.courseCode}
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-white leading-snug">
                    {ex.courseName}
                  </div>
                  <p className="text-xs text-slate-300">
                    {ex.room ? (
                      <>
                        Phòng <strong className="text-white">{ex.room}</strong>
                        {ex.location ? ` • ${ex.location}` : ''}
                      </>
                    ) : (
                      'Kiểm tra phòng thi, thẻ SV và giấy tờ trước khi vào phòng nhé!'
                    )}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-sm font-bold ou-exam-accent">
                    {ex.startTime}
                  </div>
                  <div className="text-[10.5px] text-slate-400">Hôm nay</div>
                </div>
              </div>
            ))}
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            {todayUpcomingExams.some((ex) => ex.isOngoing)
              ? 'Bình tĩnh đọc kỹ đề và phân bổ thời gian hợp lý, chúc bạn làm bài thật tốt nhé!'
              : 'Nhớ mang thẻ SV/CCCD, bút và đến trước giờ thi 15 phút cho thoải mái tinh thần nhé!'}
          </p>
        </section>
      )}

      {/* Post-Exam Warm Encouragement Banner (always ABOVE regular classes so it never contradicts a free/weekend day!) */}
      {postExamBanner && (
        <section className="p-4 sm:p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              {postExamBanner.badge}
            </span>
            <button
              type="button"
              onClick={onGoSchedule}
              className="text-xs font-medium text-emerald-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Xem lịch tuần →
            </button>
          </div>
          <div className="text-sm sm:text-base font-bold text-white leading-snug">
            {postExamBanner.headline}
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            {postExamBanner.body}
          </p>
          <div className="pt-2.5 border-t border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <p className="text-[11.5px] sm:text-xs text-emerald-200 leading-snug">
              Còn hơi lo lắng về kết quả? Bạn có thể thử tính trước ở mục{' '}
              <strong>Giả lập điểm</strong> cho đỡ hồi hộp nhé!
            </p>
            <button
              type="button"
              onClick={onGoGradeSimulator}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              <Calculator className="w-3.5 h-3.5 shrink-0" />
              Mở Giả lập điểm →
            </button>
          </div>
        </section>
      )}

      {/* Seasonal Holiday Greeting Card (placed below urgent exam cards on exam days, top of Today otherwise) */}
      {seasonalTheme && !seasonalDismissed && (
        <SeasonalGreetingBanner
          theme={seasonalTheme}
          onDismiss={handleDismissSeasonal}
        />
      )}

      {/* Today's Classes (hidden on exam days with 0 regular sessions so no contradictory "chill / trống lịch" card appears) */}
      {showTodayClassesSection && (
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-white flex items-center gap-2 min-w-0">
            <CalendarDays className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="truncate">Lịch học hôm nay</span>
          </h3>
          <button
            type="button"
            onClick={onGoSchedule}
            className="min-h-[42px] inline-flex items-center px-2.5 -mr-2 rounded-lg text-xs font-medium text-sky-400 hover:text-sky-300 hover:bg-sky-500/10 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Xem cả tuần →
          </button>
        </div>

        {!dataReady ? (
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/50 border border-slate-800/70 animate-pulse space-y-2.5">
            <div className="h-3.5 w-36 rounded bg-slate-800" />
            <div className="h-3 w-56 rounded bg-slate-800/70" />
          </div>
        ) : !hasAnySessions ? (
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center">
            <p className="text-xs sm:text-sm font-medium text-slate-300">
              Chưa có dữ liệu thời khóa biểu học kỳ này.
            </p>
            <p className="text-[11.5px] text-slate-400 mt-1">
              Nạp file Excel TKB từ cổng sinh viên OU để xem lịch học hôm nay và nhận nhắc tự động.
            </p>
            <button
              type="button"
              onClick={onOpenImport}
              className="mt-3 w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              Import file Excel TKB OU ngay
            </button>
          </div>
        ) : todayState.allFinished && todayState.moodCard ? (
          <div className="space-y-2.5">
            <div
              className={`p-3.5 sm:p-4 rounded-2xl border space-y-1.5 ${
                todayState.moodCard.variant === 'weekend'
                  ? 'bg-indigo-500/10 border-indigo-500/30'
                  : 'bg-emerald-500/10 border-emerald-500/30'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    todayState.moodCard.variant === 'weekend'
                      ? 'bg-indigo-500/20 text-indigo-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {todayState.moodCard.variant === 'weekend' ? (
                    <Sparkles className="w-3.5 h-3.5" />
                  ) : (
                    <Coffee className="w-3.5 h-3.5" />
                  )}
                  {todayState.moodCard.badge}
                </span>
                <button
                  type="button"
                  onClick={() => setShowFinishedToday((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <span className="sm:hidden">
                    {showFinishedToday ? 'Ẩn' : `Xem lại (${todaySessions.length})`}
                  </span>
                  <span className="hidden sm:inline">
                    {showFinishedToday
                      ? 'Ẩn lịch đã học'
                      : `Xem lại ${todaySessions.length} buổi đã học hôm nay`}
                  </span>
                  {showFinishedToday ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <div className="text-xs sm:text-sm font-bold text-white leading-snug">
                {todayState.moodCard.headline}
              </div>
              <p className="text-[11.5px] sm:text-xs text-slate-300 leading-snug line-clamp-2 sm:line-clamp-none">
                {todayState.moodCard.subline}
              </p>
            </div>

            {showFinishedToday && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {todayState.items.map((item) => renderSessionCard(item))}
              </div>
            )}
          </div>
        ) : todaySessions.length === 0 && todayState.moodCard ? (
          <div
            className={`p-3.5 sm:p-4 rounded-2xl border space-y-1.5 ${
              todayState.moodCard.variant === 'weekend'
                ? 'bg-indigo-500/10 border-indigo-500/30'
                : 'bg-slate-900/60 border-slate-800'
            }`}
          >
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                todayState.moodCard.variant === 'weekend'
                  ? 'bg-indigo-500/20 text-indigo-300'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {todayState.moodCard.variant === 'weekend' ? (
                <Sparkles className="w-3.5 h-3.5" />
              ) : (
                <Coffee className="w-3.5 h-3.5" />
              )}
              {todayState.moodCard.badge}
            </span>
            <div className="text-xs sm:text-sm font-bold text-white leading-snug">
              {todayState.moodCard.headline}
            </div>
            <p className="text-[11.5px] sm:text-xs text-slate-300 leading-snug line-clamp-2 sm:line-clamp-none">
              {todayState.moodCard.subline}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {todayState.items.map((item) => renderSessionCard(item))}
          </div>
        )}
      </section>
      )}

      {/* Urgent & Upcoming Deadlines */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-1.5 sm:gap-2 min-w-0">
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="sm:hidden truncate">Deadline &amp; Công việc</span>
            <span className="hidden sm:inline truncate">Deadline sắp tới &amp; Công việc</span>
          </h3>
          <button
            type="button"
            onClick={onGoTasks}
            className="min-h-[42px] inline-flex items-center px-2.5 -mr-2 rounded-lg text-xs font-medium text-sky-400 hover:text-sky-300 hover:bg-sky-500/10 cursor-pointer whitespace-nowrap shrink-0"
          >
            Xem tất cả ({openTasks.length}) →
          </button>
        </div>

        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1.5">
          {(
            [
              ['all', `Tất cả (${dashboardTasks.length})`],
              ['study', `Học tập (${studyIncompleteCount})`],
              ['personal', `Cá nhân (${personalIncompleteCount})`],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setTaskFilter(val)}
              className={`px-2 sm:px-3 py-1.5 sm:py-1 rounded-xl text-[11.5px] sm:text-xs font-semibold text-center whitespace-nowrap transition cursor-pointer ${
                taskFilter === val
                  ? val === 'personal'
                    ? 'bg-teal-600 text-white border border-transparent'
                    : 'bg-sky-600 text-white border border-transparent'
                  : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {!dataReady ? (
          <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800/70 animate-pulse space-y-2.5">
            <div className="h-3.5 w-44 rounded bg-slate-800" />
            <div className="h-3 w-64 rounded bg-slate-800/70" />
          </div>
        ) : visibleIncompleteTasks.length === 0 ? (
          <div className="p-5 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-2">
            <p className="text-sm text-slate-400">
              {taskFilter === 'personal'
                ? 'Chưa có việc cá nhân nào đang chờ.'
                : upcomingExams.length > 0
                  ? 'Không có bài tập hay thuyết trình gấp. Lịch thi cuối kỳ đã được gom gọn ở thẻ Đếm ngược bên dưới.'
                  : activeTasks.length === 0
                    ? 'Chưa có công việc hay deadline nào. Bạn có thể bấm Thêm việc mới hoặc gắn link LMS OU trong Cài đặt để bài tập tự đồng bộ về đây.'
                    : 'Không có deadline nào đang chờ! Khi đồng bộ LMS OU, các bài tập mới sẽ tự hiện ở đây.'}
            </p>
            {taskFilter === 'personal' && (
              <button
                type="button"
                onClick={() => onAddTask('personal')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm việc cá nhân
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleIncompleteTasks.slice(0, 4).map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                now={now}
                compact
                onToggleDone={onToggleTaskDone}
                onProgressChange={onTaskProgressChange}
                onStartFocus={(t) => onOpenFocus(t)}
                onEdit={onEditTask}
                onDelete={onDeleteTask}
              />
            ))}
            {(visibleIncompleteTasks.length > 4 || openTasks.length > dashboardTasks.length) && (
              <button
                type="button"
                onClick={onGoTasks}
                className="w-full py-2.5 px-3 rounded-xl text-xs font-semibold bg-slate-900/70 hover:bg-slate-800/80 text-sky-300 border border-slate-800 whitespace-nowrap transition cursor-pointer"
              >
                {visibleIncompleteTasks.length > 4
                  ? `Xem thêm ${visibleIncompleteTasks.length - 4} việc trong tab Công việc →`
                  : `Xem đầy đủ ${openTasks.length} mục trong tab Công việc →`}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Upcoming Exam Countdown Strip (soft muted terracotta-rose styling) */}
      {upcomingExams.length > 0 && (
        <section className="p-4 rounded-2xl border ou-exam-surface space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 ou-exam-accent shrink-0" />
              Đếm ngược Lịch thi sắp tới
            </h3>
            <button
              type="button"
              onClick={onGoExams}
              className="text-xs font-medium ou-exam-accent hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Xem lịch thi →
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {upcomingExams.map(({ ex, cd }) => {
              const [, m, d] = ex.examDate.split('-');
              return (
                <div
                  key={ex.id}
                  className="p-3 rounded-xl border ou-exam-card space-y-1"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold ou-exam-badge">
                      {cd.label}
                    </span>
                    <span className="font-mono text-[11px] font-bold ou-exam-accent">
                      {d}/{m} • {ex.startTime}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-white truncate">{ex.courseName}</div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {ex.courseCode} • Phòng <strong className="text-slate-200">{ex.room || '—'}</strong>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400 leading-tight">
            <span className="truncate">Lịch học hôm nay</span>
            <CalendarDays className="w-4 h-4 text-sky-400 shrink-0" />
          </div>
          <div
            className={`text-2xl font-bold mt-1.5 ${
              todayState.allFinished ? 'text-emerald-400' : 'text-white'
            }`}
          >
            {todayState.allFinished
              ? 'Xong'
              : !hasAnySessions && todayExamState === 'none'
                ? '—'
                : todaySessions.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{todayState.kpiSubtext}</div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400 leading-tight">
            <span className="truncate">Deadline ≤ 48h</span>
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          <div
            className={`text-2xl font-bold mt-1.5 ${
              urgentTasks.length > 0 ? 'text-amber-400' : 'text-white'
            }`}
          >
            {urgentTasks.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">cần ưu tiên gấp</div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400 leading-tight">
            <span className="truncate">Thi &amp; Quan trọng</span>
            <Flag className="w-4 h-4 ou-exam-accent shrink-0" />
          </div>
          <div
            className={`text-2xl font-bold mt-1.5 ${
              importantOpenCount > 0 ? 'ou-exam-accent' : 'text-white'
            }`}
          >
            {importantOpenCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
            / {openTasks.length} việc đang mở
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400 leading-tight">
            <span className="truncate">Đã hoàn thành</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-emerald-400 mt-1.5">{doneCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">tổng công việc đã xong</div>
        </div>
      </div>

      {/* Campus Weather & Commute Advisory Card (0đ Open-Meteo + 2-way Google Maps Traffic) */}
      <CampusWeatherCard
        insight={weatherInsight}
        loading={weatherLoading}
        activeCampus={activeCampus}
        homeAddress={homeAddress}
        onSaveHomeAddress={onSaveHomeAddress}
        onRefresh={onRefreshWeather}
      />

      {/* Evening Daily Briefing & Tomorrow's Schedule Card (hidden for brand-new users without TKB/tasks/exams) */}
      {showEveningBriefingCard && (
      <section className="p-4 sm:p-5 rounded-2xl bg-slate-900/75 border border-slate-800 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowEveningBriefing((v) => !v)}
            aria-expanded={showEveningBriefing}
            className="flex items-start sm:items-center gap-2 min-w-0 text-left cursor-pointer group"
          >
            <Moon className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5 sm:mt-0" />
            <span className="text-sm sm:text-base font-bold text-white leading-snug">
              Bản tin tối &amp; Lịch học ngày mai ({eveningReport.tomorrowWeekdayLabel},{' '}
              {eveningReport.tomorrowShortDate})
            </span>
            {showEveningBriefing ? (
              <ChevronUp className="w-4 h-4 text-slate-400 group-hover:text-white shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-white shrink-0 mt-0.5 sm:mt-0" />
            )}
          </button>
          <button
            type="button"
            onClick={onGoSchedule}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer whitespace-nowrap shrink-0 mt-0.5"
          >
            Lịch tuần →
          </button>
        </div>

        {!showEveningBriefing ? (
          <p className="text-xs text-slate-400">
            {!hasAnySessions
              ? 'Chưa nhập TKB'
              : `Ngày mai: ${eveningReport.tomorrowClasses.length} buổi học`}
            {tomorrowExams.length > 0 ? ` • ${tomorrowExams.length} môn thi` : ''}
            {tomorrowOtherDeadlines.length > 0
              ? ` • ${tomorrowOtherDeadlines.length} hạn nộp`
              : ''}
            {' • Bấm tiêu đề để mở rộng.'}
          </p>
        ) : (
          <>
            {/* Done today (shown only when there are completed tasks today) */}
            {eveningReport.doneToday.length > 0 && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1.5">
                <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Đã hoàn thành hôm nay ({eveningReport.doneToday.length} việc)
                </div>
                <ul className="space-y-1 text-xs text-slate-200 pl-5 list-disc">
                  {eveningReport.doneToday.map((t) => {
                    const ctx = formatTaskContextLabel(t);
                    return (
                      <li key={t.id}>
                        <span className="font-medium">{t.title}</span>
                        {ctx && (
                          <span className="ml-1.5 font-mono text-[11px] text-emerald-300/80">
                            ({ctx})
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Tomorrow's classes */}
            {eveningReport.tomorrowClasses.length === 0 ? (
              !hasAnySessions ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span>
                    Bạn chưa nhập thời khóa biểu nên chưa có lịch học{' '}
                    {eveningReport.tomorrowWeekdayLabel} ({eveningReport.tomorrowShortDate}).
                  </span>
                  <button
                    type="button"
                    onClick={onOpenImport}
                    className="text-emerald-400 font-semibold hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Import TKB →
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  {tomorrowExams.length > 0
                    ? `Ngày mai (${eveningReport.tomorrowWeekdayLabel} ${eveningReport.tomorrowShortDate}) không có tiết học thường, tập trung chuẩn bị cho lịch thi bên dưới nhé.`
                    : `Ngày mai (${eveningReport.tomorrowWeekdayLabel} ${eveningReport.tomorrowShortDate}) trống lịch học.`}
                </p>
              )
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {eveningReport.tomorrowClasses.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="font-mono font-semibold text-sky-300">
                          {s.courseCode}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            s.isOnline
                              ? 'bg-cyan-500/15 text-cyan-300'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {s.isOnline ? 'Online' : s.room}
                        </span>
                      </div>
                      <div className="text-xs sm:text-sm font-semibold text-white truncate mt-0.5">
                        {s.courseName}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        Tiết {s.startPeriod}–{s.startPeriod + s.periodCount - 1} • GV:{' '}
                        {s.lecturer || '—'}
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div className="text-xs font-bold text-sky-300">
                        {formatTimeHHMM(s.startAt)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatTimeHHMM(s.endAt)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tomorrowExams.length > 0 && (
              <div className="text-xs ou-exam-surface border px-3 py-2 rounded-xl text-slate-200">
                <strong className="ou-exam-accent">
                  🎓 Lịch thi ngày mai ({tomorrowExams.length}):
                </strong>{' '}
                {tomorrowExams
                  .map((d) => {
                    const clean =
                      stripTaskEventPrefix(d.title)
                        .replace(/^thi\s+/i, '')
                        .trim() || d.title;
                    return `${clean} (${formatTimeHHMM(d.dueAt)})`;
                  })
                  .join(' • ')}
              </div>
            )}

            {tomorrowOtherDeadlines.length > 0 && (
              <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 px-3 py-2 rounded-xl">
                <strong>Hạn nộp ngày mai ({tomorrowOtherDeadlines.length}):</strong>{' '}
                {tomorrowOtherDeadlines
                  .map((d) => `${d.title} (${formatTimeHHMM(d.dueAt)})`)
                  .join(' • ')}
              </div>
            )}

            {eveningReport.tomorrowWeatherLine && (
              <div className="text-xs text-sky-300 bg-sky-500/10 border border-sky-500/25 px-3 py-2 rounded-xl">
                <strong>Thời tiết ngày mai:</strong> {eveningReport.tomorrowWeatherLine}
              </div>
            )}
          </>
        )}
      </section>
      )}
    </div>
  );
}
