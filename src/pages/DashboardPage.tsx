import { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Moon,
  Plus,
  Sparkles,
  Wifi,
} from 'lucide-react';
import type { ClassSession, TaskItem } from '../types/models';
import { formatTimeHHMM, toLocalDateKey } from '../lib/dateUtils';
import { analyzeTodaySchedule, type TodaySessionWithStatus } from '../lib/dayStatus';
import { buildEveningReport } from '../lib/eveningReport';
import {
  formatTaskContextLabel,
  getTaskCategory,
  type TaskCategory,
} from '../lib/taskCategory';
import {
  type CampusLocation,
  type CampusWeatherInsight,
} from '../lib/campusWeather';
import { CampusWeatherCard } from '../components/CampusWeatherCard';
import { CompanionBanner } from '../components/CompanionBanner';
import { TaskCard } from '../components/TaskCard';

interface DashboardPageProps {
  now: Date;
  sessions: ClassSession[];
  tasks: TaskItem[];
  semesterKey: string;
  courseLinks: Record<string, string>;
  lastSyncedAt?: string | null;
  activeCampus: CampusLocation;
  homeAddress: string;
  onSaveHomeAddress: (address: string) => void;
  weatherInsight: CampusWeatherInsight | null;
  weatherLoading: boolean;
  onRefreshWeather: () => void;
  onAddTask: (defaultCategory?: TaskCategory) => void;
  onOpenImport: () => void;
  onGoSchedule: () => void;
  onGoTasks: () => void;
  onEditCourseLink: (courseCode: string, courseName: string) => void;
  onToggleTaskDone: (task: TaskItem) => void;
  onTaskProgressChange: (id: string, progress: number) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
}

export function DashboardPage({
  now,
  sessions,
  tasks,
  semesterKey,
  courseLinks,
  lastSyncedAt,
  activeCampus,
  homeAddress,
  onSaveHomeAddress,
  weatherInsight,
  weatherLoading,
  onRefreshWeather,
  onAddTask,
  onOpenImport,
  onGoSchedule,
  onGoTasks,
  onEditCourseLink,
  onToggleTaskDone,
  onTaskProgressChange,
  onEditTask,
  onDeleteTask,
}: DashboardPageProps) {
  const [showFinishedToday, setShowFinishedToday] = useState(false);
  const [taskFilter, setTaskFilter] = useState<'all' | TaskCategory>('all');
  const shortSem = semesterKey.length === 5 ? semesterKey.slice(2) : semesterKey || '261';
  const defaultLmsUrl = `https://lms.ou.edu.vn/${shortSem}/`;
  const todayKey = toLocalDateKey(now);
  const todaySessions = sessions
    .filter((s) => !s.deletedAt && s.date === todayKey)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  const activeTasks = tasks.filter((t) => !t.deletedAt);
  const incompleteTasks = activeTasks
    .filter((t) => t.status !== 'done')
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  const studyIncompleteCount = incompleteTasks.filter(
    (t) => getTaskCategory(t) === 'study',
  ).length;
  const personalIncompleteCount = incompleteTasks.length - studyIncompleteCount;
  const visibleIncompleteTasks =
    taskFilter === 'all'
      ? incompleteTasks
      : incompleteTasks.filter((t) => getTaskCategory(t) === taskFilter);

  const urgentTasks = incompleteTasks.filter((t) => {
    const diffHours = (new Date(t.dueAt).getTime() - now.getTime()) / 3600000;
    return diffHours <= 48;
  });

  const doneCount = activeTasks.filter((t) => t.status === 'done').length;
  const inProgressCount = activeTasks.filter((t) => t.status === 'in_progress').length;
  const eveningReport = buildEveningReport(
    tasks,
    sessions,
    now,
    weatherInsight?.tomorrowSummary ?? undefined,
  );
  const todayState = analyzeTodaySchedule(
    todaySessions,
    now,
    urgentTasks.length,
    sessions.some((s) => !s.deletedAt),
  );

  const renderSessionCard = ({ session: s, status, startsInMinutes }: TodaySessionWithStatus) => {
    const isDone = status === 'finished';
    const isLive = status === 'ongoing';
    return (
      <div
        key={s.id}
        className={`p-4 rounded-2xl border flex items-start justify-between gap-3 transition ${
          isLive
            ? 'bg-sky-500/10 border-sky-500/45 shadow-sm'
            : isDone
              ? 'bg-slate-900/50 border-slate-800/70 opacity-75'
              : 'bg-slate-900/80 border-slate-800/90'
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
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
          <h4 className="font-semibold text-sm text-white truncate">{s.courseName}</h4>
          <p className="text-xs text-slate-400 mt-1">
            Phòng: <strong className="text-slate-200">{s.room}</strong> • GV: {s.lecturer || '—'} • Tiết {s.startPeriod}–{s.startPeriod + s.periodCount - 1}
          </p>
          {s.isOnline && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <a
                href={courseLinks[s.courseCode]?.trim() || defaultLmsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white"
              >
                <Wifi className="w-3.5 h-3.5" />
                {courseLinks[s.courseCode]?.trim() ? 'Vào lớp Online' : 'Mở LMS Online'}
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() => onEditCourseLink(s.courseCode, s.courseName)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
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

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 transition cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            Import TKB
          </button>
          <button
            type="button"
            onClick={() => onAddTask('study')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-lg shadow-sky-900/30 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm việc mới
          </button>
        </div>
      </div>

      {/* Optional Idol / Companion Banner (renders null unless user turns it ON in Settings) */}
      <CompanionBanner
        urgentCount={urgentTasks.length}
        allClassesFinished={todayState.allFinished}
        doneTodayCount={eveningReport.doneToday.length}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Lịch học hôm nay</span>
            <CalendarDays className="w-4 h-4 text-sky-400" />
          </div>
          <div
            className={`text-2xl font-bold mt-1.5 ${
              todayState.allFinished ? 'text-emerald-400' : 'text-white'
            }`}
          >
            {todayState.allFinished ? 'Xong' : todaySessions.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{todayState.kpiSubtext}</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Deadline ≤ 48h</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div
            className={`text-2xl font-bold mt-1.5 ${
              urgentTasks.length > 0 ? 'text-amber-400' : 'text-white'
            }`}
          >
            {urgentTasks.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">cần ưu tiên gấp</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Đang thực hiện</span>
            <Clock className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1.5">{inProgressCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            / {incompleteTasks.length} chưa xong
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Đã hoàn thành</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400 mt-1.5">{doneCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">tổng task đã xong</div>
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

      {/* Today's Classes */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-sky-400" />
            Lịch học hôm nay
          </h3>
          <button
            type="button"
            onClick={onGoSchedule}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
          >
            Xem cả tuần →
          </button>
        </div>

        {sessions.length === 0 ? (
          <div className="p-6 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center">
            <p className="text-sm text-slate-400">
              Bạn chưa nhập thời khóa biểu học kỳ này.
            </p>
            <button
              type="button"
              onClick={onOpenImport}
              className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Import file Excel TKB OU ngay
            </button>
          </div>
        ) : todayState.allFinished && todayState.moodCard ? (
          <div className="space-y-3">
            <div
              className={`p-5 rounded-2xl border space-y-2.5 ${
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
                  {showFinishedToday
                    ? 'Ẩn lịch đã học'
                    : `Xem lại ${todaySessions.length} buổi đã học hôm nay`}
                  {showFinishedToday ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <div className="text-sm sm:text-base font-bold text-white leading-snug">
                {todayState.moodCard.headline}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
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
            className={`p-5 rounded-2xl border space-y-2 ${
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
            <div className="text-sm sm:text-base font-bold text-white leading-snug">
              {todayState.moodCard.headline}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {todayState.moodCard.subline}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {todayState.items.map((item) => renderSessionCard(item))}
          </div>
        )}
      </section>

      {/* Evening Daily Briefing & Tomorrow's Schedule Card */}
      <section className="p-4 sm:p-5 rounded-2xl bg-slate-900/75 border border-slate-800 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm sm:text-base font-bold text-white flex items-start sm:items-center gap-2 min-w-0 leading-snug">
            <Moon className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Bản tin tối &amp; Lịch học ngày mai ({eveningReport.tomorrowWeekdayLabel},{' '}
              {eveningReport.tomorrowShortDate})
            </span>
          </h3>
          <button
            type="button"
            onClick={onGoSchedule}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer whitespace-nowrap shrink-0 mt-0.5"
          >
            Lịch tuần →
          </button>
        </div>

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
          <p className="text-xs text-slate-400">
            Ngày mai ({eveningReport.tomorrowWeekdayLabel} {eveningReport.tomorrowShortDate}) trống lịch học.
          </p>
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

        {eveningReport.tomorrowDeadlines.length > 0 && (
          <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 px-3 py-2 rounded-xl">
            <strong>Hạn nộp ngày mai ({eveningReport.tomorrowDeadlines.length}):</strong>{' '}
            {eveningReport.tomorrowDeadlines
              .map((d) => `${d.title} (${formatTimeHHMM(d.dueAt)})`)
              .join(' • ')}
          </div>
        )}

        {eveningReport.tomorrowWeatherLine && (
          <div className="text-xs text-sky-300 bg-sky-500/10 border border-sky-500/25 px-3 py-2 rounded-xl">
            <strong>Thời tiết ngày mai:</strong> {eveningReport.tomorrowWeatherLine}
          </div>
        )}
      </section>

      {/* Urgent & Upcoming Deadlines */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">Deadline sắp tới &amp; Công việc</span>
          </h3>
          <button
            type="button"
            onClick={onGoTasks}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer whitespace-nowrap shrink-0"
          >
            Xem tất cả ({activeTasks.length}) →
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', `Tất cả (${incompleteTasks.length})`],
              ['study', `Học tập (${studyIncompleteCount})`],
              ['personal', `Cá nhân (${personalIncompleteCount})`],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setTaskFilter(val)}
              className={`px-3 py-1 rounded-xl text-xs font-semibold transition cursor-pointer ${
                taskFilter === val
                  ? val === 'personal'
                    ? 'bg-teal-600 text-white'
                    : 'bg-sky-600 text-white'
                  : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {visibleIncompleteTasks.length === 0 ? (
          <div className="p-6 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-2">
            <p className="text-sm text-slate-400">
              {taskFilter === 'personal'
                ? 'Chưa có việc cá nhân nào đang chờ.'
                : 'Không có deadline nào đang chờ! Khi Google Apps Script đồng bộ LMS OU, các bài tập mới sẽ tự hiện ở đây.'}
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
          <div className="space-y-3">
            {visibleIncompleteTasks.slice(0, 6).map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                now={now}
                onToggleDone={onToggleTaskDone}
                onProgressChange={onTaskProgressChange}
                onEdit={onEditTask}
                onDelete={onDeleteTask}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
