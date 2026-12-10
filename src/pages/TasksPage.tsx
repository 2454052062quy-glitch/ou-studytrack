import { useMemo, useState } from 'react';
import { CheckCheck, Download, Plus, Search } from 'lucide-react';
import type { TaskItem, TaskSource } from '../types/models';
import { TaskCard } from '../components/TaskCard';
import { downloadTextFile, exportTasksToIcs } from '../lib/icsExporter';

interface TasksPageProps {
  now: Date;
  tasks: TaskItem[];
  onAddTask: () => void;
  onToggleDone: (task: TaskItem) => void;
  onProgressChange: (id: string, progress: number) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
  onMarkOverdueDone: () => void;
}

type StatusFilter = 'open' | 'all' | 'todo' | 'in_progress' | 'done';

export function TasksPage({
  now,
  tasks,
  onAddTask,
  onToggleDone,
  onProgressChange,
  onEditTask,
  onDeleteTask,
  onMarkOverdueDone,
}: TasksPageProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [sourceFilter, setSourceFilter] = useState<'all' | TaskSource>('all');
  const [search, setSearch] = useState('');

  const activeTasks = useMemo(
    () => tasks.filter((t) => !t.deletedAt),
    [tasks],
  );

  const overdueCount = useMemo(
    () =>
      activeTasks.filter(
        (t) => t.status !== 'done' && new Date(t.dueAt).getTime() < now.getTime(),
      ).length,
    [activeTasks, now],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeTasks
      .filter((t) => {
        if (statusFilter === 'open' && t.status === 'done') return false;
        if (
          statusFilter !== 'open' &&
          statusFilter !== 'all' &&
          t.status !== statusFilter
        ) {
          return false;
        }
        if (sourceFilter !== 'all' && t.source !== sourceFilter) return false;
        if (q) {
          const hay = `${t.title} ${t.courseCode ?? ''} ${t.description ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Incomplete tasks sorted soonest first; done tasks at the bottom
        if (a.status === 'done' && b.status !== 'done') return 1;
        if (a.status !== 'done' && b.status === 'done') return -1;
        return a.dueAt.localeCompare(b.dueAt);
      });
  }, [activeTasks, statusFilter, sourceFilter, search]);

  const handleExportTasks = () => {
    if (activeTasks.length === 0) return;
    const ics = exportTasksToIcs(activeTasks, 'LMS & Deadlines OU');
    downloadTextFile('Deadlines-OU.ics', ics);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Deadlines &amp; Tiến độ Task
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Tự động nhận bài tập từ LMS OU qua Apps Script và nhắc Email + Push cho đến khi bạn tick Hoàn thành.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeTasks.length > 0 && (
            <button
              type="button"
              onClick={handleExportTasks}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/80 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất .ics
            </button>
          )}
          <button
            type="button"
            onClick={onAddTask}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm Task / ĐRL
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="space-y-3 p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên bài tập, mã môn (VD: ITEC2303), ĐRL..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['open', 'Chưa xong'],
                ['all', 'Tất cả'],
                ['todo', 'Cần làm'],
                ['in_progress', 'Đang làm'],
                ['done', 'Hoàn thành'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  statusFilter === val
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Mọi nguồn'],
                ['lms', 'LMS'],
                ['drl', 'ĐRL'],
                ['manual', 'Cá nhân'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSourceFilter(val)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  sourceFilter === val
                    ? 'bg-slate-800 text-sky-300 ring-1 ring-sky-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Quick cleanup bar for past LMS/overdue tasks */}
      {overdueCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs">
          <span className="text-amber-200">
            Có <strong>{overdueCount}</strong> task đã qua hạn (nếu là bài cũ từ LMS bạn đã nộp rồi, có thể đánh dấu xong nhanh).
          </span>
          <button
            type="button"
            onClick={onMarkOverdueDone}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shrink-0"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Đánh dấu {overdueCount} bài quá hạn là Xong
          </button>
        </div>
      )}

      {/* Task List */}
      {filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-2">
          <p className="text-sm font-medium text-slate-300">
            Không có task nào khớp bộ lọc hiện tại.
          </p>
          <p className="text-xs text-slate-500">
            Bạn có thể bấm &ldquo;Thêm Task / ĐRL&rdquo; hoặc đồng bộ Cloud để kéo bài tập mới từ LMS OU.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              now={now}
              onToggleDone={onToggleDone}
              onProgressChange={onProgressChange}
              onEdit={onEditTask}
              onDelete={onDeleteTask}
            />
          ))}
        </div>
      )}
    </div>
  );
}
