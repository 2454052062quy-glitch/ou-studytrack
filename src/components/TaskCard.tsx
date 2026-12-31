import {
  Bell,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  FileText,
  Flag,
  Flame,
  GraduationCap,
  Pencil,
  Presentation,
  RotateCcw,
  Timer,
  Trash2,
} from 'lucide-react';
import type { TaskItem } from '../types/models';
import { formatDateTimeVN } from '../lib/dateUtils';
import { formatCountdown, formatReminderLabel } from '../lib/reminderLogic';
import { getPersonalTag, getStudyCourseCode, isPersonalTask } from '../lib/taskCategory';
import {
  classifyTaskHighlight,
  isOfficialImportedExam,
  isTaskAutoPassed,
  stripTaskEventPrefix,
  type TaskHighlightKind,
} from '../lib/taskHighlight';

interface TaskCardProps {
  task: TaskItem;
  now: Date;
  compact?: boolean;
  onToggleDone: (task: TaskItem) => void;
  onProgressChange?: (id: string, progress: number) => void;
  onStartFocus?: (task: TaskItem) => void;
  onEdit: (task: TaskItem) => void;
  onDelete: (id: string) => void;
}

const SOURCE_BADGE: Record<TaskItem['source'], { label: string; cls: string }> = {
  lms: {
    label: 'LMS OU',
    cls: 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30',
  },
  drl: {
    label: 'Điểm RL',
    cls: 'bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30',
  },
  mail: {
    label: 'Mail trường',
    cls: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30',
  },
  manual: {
    label: 'Tự tạo',
    cls: 'bg-slate-700/60 text-slate-300 ring-1 ring-slate-600/50',
  },
};

const PERSONAL_BADGE = {
  label: 'Cá nhân',
  cls: 'bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/35',
};

export function TaskCard({
  task,
  now,
  compact = false,
  onToggleDone,
  onStartFocus,
  onEdit,
  onDelete,
}: TaskCardProps) {
  const isDone = task.status === 'done';
  const personal = isPersonalTask(task);
  const personalTag = personal ? getPersonalTag(task) : '';
  const studyCourseCode = getStudyCourseCode(task);
  const highlight = classifyTaskHighlight(task);
  // QA04: Strictly separate official imported exams (`oumate-exam-*`) from user-created tasks.
  // Only official imported exams use the non-clickable event badge; user-created tasks ALWAYS keep the completion checkbox!
  const isOfficialExam = isOfficialImportedExam(task);
  const autoPassed = isOfficialExam && isTaskAutoPassed(task, now);
  const isClosed = isDone || autoPassed;
  const isMilestone =
    highlight.kind === 'final_exam' ||
    highlight.kind === 'midterm' ||
    highlight.kind === 'presentation' ||
    highlight.kind === 'report';
  const displayTitle = stripTaskEventPrefix(task.title);
  const countdown = formatCountdown(task.dueAt, now);
  const isEventHappeningNow = !isClosed && isOfficialExam && countdown.minutesLeft <= 0;
  const src = personal ? PERSONAL_BADGE : SOURCE_BADGE[task.source] ?? SOURCE_BADGE.manual;

  const renderHighlightIcon = (kind: TaskHighlightKind, sizeCls = 'w-3 h-3') => {
    if (kind === 'final_exam') return <GraduationCap className={`${sizeCls} shrink-0`} />;
    if (kind === 'midterm') return <Flag className={`${sizeCls} shrink-0`} />;
    if (kind === 'presentation') return <Presentation className={`${sizeCls} shrink-0`} />;
    if (kind === 'report') return <FileText className={`${sizeCls} shrink-0`} />;
    if (kind === 'high_priority') return <Flame className={`${sizeCls} shrink-0`} />;
    return null;
  };

  const statusBadgeText = isDone
    ? 'Đã xong'
    : autoPassed
      ? 'Đã diễn ra'
      : isEventHappeningNow
        ? 'Đang diễn ra'
        : countdown.label;

  const urgencyBadgeCls = isClosed
    ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
    : isEventHappeningNow
      ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
      : countdown.urgency === 'overdue'
        ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
        : countdown.urgency === 'critical'
          ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
          : countdown.urgency === 'soon'
            ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
            : 'bg-slate-800 text-slate-300 ring-1 ring-slate-700';

  const cardSurfaceCls = isClosed
    ? 'bg-slate-900/40 border-slate-800/70 opacity-75'
    : highlight.cardClass
      ? highlight.cardClass
      : countdown.urgency === 'overdue'
        ? 'bg-rose-950/20 border-rose-500/30'
        : countdown.urgency === 'critical'
          ? 'bg-amber-950/15 border-amber-500/30'
          : 'bg-slate-900/80 border-slate-800/90 hover:border-slate-700';

  return (
    <div className={`rounded-2xl border transition-all ${compact ? 'p-3 sm:p-3.5' : 'p-3.5 sm:p-4'} ${cardSurfaceCls}`}>
      <div className="flex items-start gap-2.5 sm:gap-3">
        {/* Left indicator: ONLY official imported exams show a fixed event icon; user-created tasks ALWAYS keep the 1-tap completion checkbox (QA04) */}
        {isOfficialExam && !isDone ? (
          <div
            title={autoPassed ? 'Sự kiện đã diễn ra' : `${highlight.badgeLabel ?? 'Sự kiện'} theo lịch`}
            className={`mt-0.5 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
              autoPassed
                ? 'bg-emerald-500/15 text-emerald-400'
                : highlight.badgeClass || 'bg-slate-800 text-slate-300'
            }`}
          >
            {autoPassed ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              renderHighlightIcon(highlight.kind, 'w-3.5 h-3.5')
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onToggleDone(task)}
            aria-label={isDone ? 'Đánh dấu chưa hoàn thành' : 'Đánh dấu hoàn thành'}
            title={isDone ? 'Mở lại công việc' : 'Đánh dấu đã xong'}
            className="mt-0.5 text-slate-400 hover:text-emerald-400 transition shrink-0 cursor-pointer"
          >
            {isDone ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            ) : (
              <Circle className="w-5 h-5" />
            )}
          </button>
        )}

        <div className="flex-1 min-w-0">
          {/* Top badges */}
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            {highlight.badgeLabel && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${highlight.badgeClass}`}
              >
                {renderHighlightIcon(highlight.kind)}
                {highlight.badgeLabel}
              </span>
            )}
            {!compact && isMilestone && task.priority === 'high' && !isClosed && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold whitespace-nowrap ou-task-badge-high">
                <Flame className="w-3 h-3 shrink-0" />
                Ưu tiên cao
              </span>
            )}
            {(!compact || !isMilestone) && (
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${src.cls}`}>
                {src.label}
              </span>
            )}
            {personal && personalTag && personalTag !== 'Cá nhân' && (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-800 text-slate-300 whitespace-nowrap">
                {personalTag}
              </span>
            )}
            {studyCourseCode && (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-slate-800 text-slate-300 whitespace-nowrap">
                {studyCourseCode}
              </span>
            )}
            <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${urgencyBadgeCls}`}>
              {statusBadgeText}
            </span>
          </div>

          {/* Title & optional Description */}
          <h3
            className={`text-sm ${compact ? '' : 'sm:text-[15px]'} font-semibold leading-snug ${
              isClosed ? 'line-through text-slate-400' : 'text-slate-100'
            }`}
          >
            {displayTitle}
          </h3>
          {!compact && task.description && (
            <p className="mt-1 text-xs text-slate-400 line-clamp-2 whitespace-pre-line">
              {task.description}
            </p>
          )}

          {/* Meta row (clean time + reminder schedule — zero progress % clutter!) */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>{isOfficialExam ? 'Lúc:' : 'Hạn:'}</span>
              <strong className="text-slate-200 font-medium">{formatDateTimeVN(task.dueAt)}</strong>
            </span>
            {!compact && task.reminderOffsets.length > 0 && !isClosed && (
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Bell className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                Nhắc: {task.reminderOffsets.map(formatReminderLabel).join(', ')}
              </span>
            )}
            {isDone && (
              <button
                type="button"
                onClick={() => onToggleDone(task)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Mở lại
              </button>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center gap-1 shrink-0">
          {!isClosed && onStartFocus && (
            <button
              type="button"
              onClick={() => onStartFocus(task)}
              title="Bật Pomodoro tập trung cho mục này"
              className="p-1.5 rounded-lg text-sky-400 hover:text-sky-300 hover:bg-sky-500/15 transition cursor-pointer"
            >
              <Timer className="w-4 h-4" />
            </button>
          )}
          {task.sourceUrl && (
            <a
              href={task.sourceUrl}
              target="_blank"
              rel="noreferrer"
              title="Mở nguồn"
              className="p-1.5 rounded-lg text-slate-400 hover:text-sky-300 hover:bg-slate-800 transition"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
          <button
            type="button"
            onClick={() => onEdit(task)}
            title="Sửa"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(task.id)}
            title="Xóa"
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
