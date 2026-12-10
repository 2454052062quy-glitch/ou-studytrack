import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Plus,
  Wifi,
} from 'lucide-react';
import type { ClassSession, TaskItem } from '../types/models';
import { formatTimeHHMM, toLocalDateKey } from '../lib/dateUtils';
import { TaskCard } from '../components/TaskCard';

interface DashboardPageProps {
  now: Date;
  sessions: ClassSession[];
  tasks: TaskItem[];
  semesterKey: string;
  courseLinks: Record<string, string>;
  lastSyncedAt?: string | null;
  onAddTask: () => void;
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

  const urgentTasks = incompleteTasks.filter((t) => {
    const diffHours = (new Date(t.dueAt).getTime() - now.getTime()) / 3600000;
    return diffHours <= 48;
  });

  const doneCount = activeTasks.filter((t) => t.status === 'done').length;
  const inProgressCount = activeTasks.filter((t) => t.status === 'in_progress').length;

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
            onClick={onAddTask}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-lg shadow-sky-900/30 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm Task / ĐRL
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Lịch học hôm nay</span>
            <CalendarDays className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1.5">{todaySessions.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">buổi học</div>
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

        {todaySessions.length === 0 ? (
          <div className="p-6 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center">
            <p className="text-sm text-slate-400">
              {sessions.length === 0
                ? 'Bạn chưa nhập thời khóa biểu học kỳ này.'
                : 'Hôm nay bạn không có tiết học nào. Tranh thủ xử lý deadline nhé!'}
            </p>
            {sessions.length === 0 && (
              <button
                type="button"
                onClick={onOpenImport}
                className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Import file Excel TKB OU ngay
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {todaySessions.map((s) => (
              <div
                key={s.id}
                className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        s.isOnline
                          ? 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                      }`}
                    >
                      {s.isOnline ? (
                        <Wifi className="w-3 h-3" />
                      ) : (
                        <Building2 className="w-3 h-3" />
                      )}
                      {s.isOnline ? 'ONLINE' : s.room}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {s.courseCode}
                    </span>
                  </div>
                  <h4 className="font-semibold text-sm text-white truncate">
                    {s.courseName}
                  </h4>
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
                        {courseLinks[s.courseCode]?.trim()
                          ? 'Vào lớp Online'
                          : 'Mở LMS Online'}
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
            ))}
          </div>
        )}
      </section>

      {/* Urgent & Upcoming Deadlines */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-400" />
            Deadline sắp tới & Tiến độ
          </h3>
          <button
            type="button"
            onClick={onGoTasks}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
          >
            Xem tất cả ({activeTasks.length}) →
          </button>
        </div>

        {incompleteTasks.length === 0 ? (
          <div className="p-6 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center">
            <p className="text-sm text-slate-400">
              Không có deadline nào đang chờ! Khi Google Apps Script đồng bộ LMS OU, các bài tập mới sẽ tự hiện ở đây.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {incompleteTasks.slice(0, 6).map((task) => (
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
