import { useMemo, useState } from 'react';
import {
  CheckCheck,
  Download,
  Flame,
  GraduationCap,
  Layers,
  Plus,
  Search,
  Timer,
  User,
} from 'lucide-react';
import type { TaskItem, TaskSource } from '../types/models';
import { TaskCard } from '../components/TaskCard';
import { downloadTextFile, exportTasksToIcs } from '../lib/icsExporter';
import {
  getPersonalTag,
  getTaskCategory,
  isPersonalTask,
  PERSONAL_TAGS,
  type TaskCategory,
} from '../lib/taskCategory';
import {
  classifyTaskHighlight,
  compareTasksByDueAndPriority,
  isTaskEffectivelyClosed,
} from '../lib/taskHighlight';

interface TasksPageProps {
  now: Date;
  tasks: TaskItem[];
  onAddTask: (defaultCategory?: TaskCategory) => void;
  onOpenFocus: (task?: TaskItem | null) => void;
  onToggleDone: (task: TaskItem) => void;
  onProgressChange: (id: string, progress: number) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
  onMarkOverdueDone: () => void;
}

type StatusFilter = 'open' | 'important' | 'done' | 'all';
type CategoryTab = 'all' | TaskCategory;
type SourceFilter = 'all' | TaskSource | 'personal_only';

export function TasksPage({
  now,
  tasks,
  onAddTask,
  onOpenFocus,
  onToggleDone,
  onProgressChange,
  onEditTask,
  onDeleteTask,
  onMarkOverdueDone,
}: TasksPageProps) {
  const [categoryTab, setCategoryTab] = useState<CategoryTab>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [personalTagFilter, setPersonalTagFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const activeTasks = useMemo(
    () => tasks.filter((t) => !t.deletedAt),
    [tasks],
  );

  const categoryCounts = useMemo(() => {
    let studyOpen = 0;
    let personalOpen = 0;
    for (const t of activeTasks) {
      if (isTaskEffectivelyClosed(t, now)) continue;
      if (isPersonalTask(t)) personalOpen += 1;
      else studyOpen += 1;
    }
    return {
      allOpen: studyOpen + personalOpen,
      studyOpen,
      personalOpen,
    };
  }, [activeTasks, now]);

  const importantOpenCount = useMemo(
    () =>
      activeTasks.filter((t) => {
        if (isTaskEffectivelyClosed(t, now)) return false;
        if (categoryTab !== 'all' && getTaskCategory(t) !== categoryTab) return false;
        return classifyTaskHighlight(t).isImportant;
      }).length,
    [activeTasks, categoryTab, now],
  );

  const overdueCount = useMemo(
    () =>
      activeTasks.filter(
        (t) =>
          !isTaskEffectivelyClosed(t, now) &&
          new Date(t.dueAt).getTime() < now.getTime(),
      ).length,
    [activeTasks, now],
  );

  const handleChangeCategory = (next: CategoryTab) => {
    setCategoryTab(next);
    setSourceFilter('all');
    setPersonalTagFilter('all');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeTasks
      .filter((t) => {
        const cat = getTaskCategory(t);
        if (categoryTab !== 'all' && cat !== categoryTab) return false;

        const closed = isTaskEffectivelyClosed(t, now);
        if (statusFilter === 'open' && closed) return false;
        if (statusFilter === 'important') {
          if (closed || !classifyTaskHighlight(t).isImportant) return false;
        }
        if (statusFilter === 'done' && !closed) return false;

        if (categoryTab === 'personal') {
          if (personalTagFilter !== 'all' && getPersonalTag(t) !== personalTagFilter) {
            return false;
          }
        } else if (sourceFilter !== 'all') {
          if (sourceFilter === 'personal_only') {
            if (!isPersonalTask(t)) return false;
          } else if (sourceFilter === 'manual') {
            if (t.source !== 'manual' || isPersonalTask(t)) return false;
          } else if (t.source !== sourceFilter) {
            return false;
          }
        }

        if (q) {
          const tagText = isPersonalTask(t) ? `cá nhân ${getPersonalTag(t)}` : t.courseCode ?? '';
          const hay = `${t.title} ${tagText} ${t.description ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => compareTasksByDueAndPriority(a, b, now.getTime()));
  }, [activeTasks, categoryTab, statusFilter, sourceFilter, personalTagFilter, search, now]);

  const handleExportTasks = () => {
    const exportList =
      categoryTab === 'all'
        ? activeTasks
        : activeTasks.filter((t) => getTaskCategory(t) === categoryTab);
    if (exportList.length === 0) return;
    const calName =
      categoryTab === 'personal'
        ? 'Việc cá nhân • OUMate'
        : categoryTab === 'study'
          ? 'Học tập & LMS OU'
          : 'Deadlines & Tasks OU';
    const fileName =
      categoryTab === 'personal' ? 'Viec-Ca-Nhan.ics' : 'Deadlines-OU.ics';
    const ics = exportTasksToIcs(exportList, calName);
    downloadTextFile(fileName, ics);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Deadlines &amp; Công việc
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Tách riêng bài tập / ĐRL học tập và việc cá nhân, nhắc Push thông minh trên điện thoại &amp; máy tính.
          </p>
        </div>

        <div
          className={`grid ${
            activeTasks.length > 0 ? 'grid-cols-3' : 'grid-cols-2'
          } sm:flex sm:items-center gap-1.5 sm:gap-2 shrink-0`}
        >
          <button
            type="button"
            onClick={() => onOpenFocus(null)}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white border border-transparent whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Timer className="w-3.5 h-3.5 shrink-0" />
            <span>Tập trung</span>
          </button>
          {activeTasks.length > 0 && (
            <button
              type="button"
              onClick={handleExportTasks}
              className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/80 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Xuất .ics</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onAddTask(categoryTab === 'personal' ? 'personal' : 'study')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 rounded-xl text-[11.5px] sm:text-xs font-semibold text-white border border-transparent whitespace-nowrap shrink-0 cursor-pointer ${
              categoryTab === 'personal'
                ? 'bg-teal-600 hover:bg-teal-500'
                : 'bg-sky-600 hover:bg-sky-500'
            }`}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Thêm việc</span>
            <span className="hidden sm:inline">
              {categoryTab === 'personal' ? 'Thêm việc cá nhân' : 'Thêm Công việc / ĐRL'}
            </span>
          </button>
        </div>
      </div>

      {/* Category Switcher: All | Study | Personal */}
      <div className="grid grid-cols-3 gap-1 sm:gap-1.5 p-1 rounded-2xl bg-slate-900/80 border border-slate-800">
        <button
          type="button"
          onClick={() => handleChangeCategory('all')}
          className={`flex items-center justify-center gap-1 sm:gap-1.5 py-2 px-1.5 sm:px-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
            categoryTab === 'all'
              ? 'bg-slate-800 text-white ring-1 ring-slate-700 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="hidden sm:block w-3.5 h-3.5 shrink-0" />
          <span>Tất cả</span>
          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-950/70 text-slate-300">
            {categoryCounts.allOpen}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleChangeCategory('study')}
          className={`flex items-center justify-center gap-1 sm:gap-1.5 py-2 px-1.5 sm:px-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
            categoryTab === 'study'
              ? 'bg-sky-600 text-white shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <GraduationCap className="hidden sm:block w-3.5 h-3.5 shrink-0" />
          <span>Học tập</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
              categoryTab === 'study'
                ? 'bg-white/20 text-white'
                : 'bg-slate-950/70 text-sky-300'
            }`}
          >
            {categoryCounts.studyOpen}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleChangeCategory('personal')}
          className={`flex items-center justify-center gap-1 sm:gap-1.5 py-2 px-1.5 sm:px-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
            categoryTab === 'personal'
              ? 'bg-teal-600 text-white shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <User className="hidden sm:block w-3.5 h-3.5 shrink-0" />
          <span>Cá nhân</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
              categoryTab === 'personal'
                ? 'bg-white/20 text-white'
                : 'bg-slate-950/70 text-teal-300'
            }`}
          >
            {categoryCounts.personalOpen}
          </span>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="space-y-3 p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            aria-label="Tìm kiếm công việc"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              categoryTab === 'personal'
                ? 'Tìm việc cá nhân, Sức khỏe, Tài chính...'
                : 'Tìm bài tập, mã môn (ITEC2303), ĐRL...'
            }
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
          />
        </div>

        <div
          className={`flex flex-col gap-2 ${
            categoryTab === 'personal' ? '' : 'xl:flex-row xl:items-center xl:justify-between'
          }`}
        >
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
            {(
              [
                ['open', 'Chưa xong'],
                ['important', `Quan trọng${importantOpenCount > 0 ? ` (${importantOpenCount})` : ''}`],
                ['done', 'Đã xong / Đã qua'],
                ['all', 'Tất cả'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`inline-flex items-center justify-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-1 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                  statusFilter === val
                    ? val === 'important'
                      ? 'ou-task-badge-exam border border-transparent font-semibold'
                      : categoryTab === 'personal'
                        ? 'bg-teal-600 text-white border border-transparent'
                        : 'bg-sky-600 text-white border border-transparent'
                    : val === 'important' && importantOpenCount > 0
                      ? 'bg-slate-950 text-rose-300 hover:text-rose-200 border border-rose-500/35'
                      : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {val === 'important' && <Flame className="w-3 h-3 shrink-0" />}
                {label}
              </button>
            ))}
          </div>

          {categoryTab === 'personal' ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/70">
              {(['all', ...PERSONAL_TAGS] as const).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setPersonalTagFilter(tag)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                    personalTagFilter === tag
                      ? 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tag === 'all' ? 'Mọi nhóm' : tag}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
              {(
                categoryTab === 'study'
                  ? ([
                      ['all', 'Mọi nguồn'],
                      ['lms', 'LMS'],
                      ['drl', 'ĐRL'],
                      ['manual', 'Tự tạo'],
                    ] as const)
                  : ([
                      ['all', 'Mọi nguồn'],
                      ['lms', 'LMS'],
                      ['drl', 'ĐRL'],
                      ['manual', 'Tự tạo'],
                      ['personal_only', 'Cá nhân'],
                    ] as const)
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSourceFilter(val)}
                  className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                    sourceFilter === val
                      ? val === 'personal_only'
                        ? 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-500/40'
                        : 'bg-slate-800 text-sky-300 ring-1 ring-sky-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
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
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap cursor-pointer shrink-0"
          >
            <CheckCheck className="w-3.5 h-3.5 shrink-0" />
            Đánh dấu {overdueCount} bài quá hạn là Xong
          </button>
        </div>
      )}

      {/* Task List (QA15: consistent button labels per viewport + direct Add CTA inside empty state) */}
      {filtered.length === 0 ? (
        <div className="p-8 sm:p-10 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-3">
          <p className="text-sm font-medium text-slate-300">
            {categoryTab === 'personal'
              ? 'Chưa có việc cá nhân nào trong mục này.'
              : 'Chưa có công việc nào khớp bộ lọc hiện tại.'}
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            {categoryTab === 'personal' ? (
              'Theo dõi lịch khám bệnh, đóng tiền trọ, tập thể dục, mục tiêu cá nhân và vẫn có nhắc nhở Push đúng hạn.'
            ) : (
              <>
                Bạn có thể bấm{' '}
                <strong className="sm:hidden text-slate-200">“Thêm việc”</strong>
                <strong className="hidden sm:inline text-slate-200">
                  “Thêm Công việc / ĐRL”
                </strong>{' '}
                hoặc đồng bộ Cloud để kéo hạn nộp bài mới từ LMS OU.
              </>
            )}
          </p>
          <button
            type="button"
            onClick={() => onAddTask(categoryTab === 'personal' ? 'personal' : 'study')}
            className={`mt-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer ${
              categoryTab === 'personal'
                ? 'bg-teal-600 hover:bg-teal-500'
                : 'bg-sky-600 hover:bg-sky-500'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">
              {categoryTab === 'personal' ? 'Thêm việc cá nhân' : 'Thêm việc'}
            </span>
            <span className="hidden sm:inline">
              {categoryTab === 'personal'
                ? 'Tạo việc cá nhân đầu tiên'
                : 'Thêm Công việc / ĐRL'}
            </span>
          </button>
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
              onStartFocus={(t) => onOpenFocus(t)}
              onEdit={onEditTask}
              onDelete={onDeleteTask}
            />
          ))}
        </div>
      )}
    </div>
  );
}
