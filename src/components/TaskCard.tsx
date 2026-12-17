import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  Lock,
  Pencil,
  RotateCcw,
  Timer,
  Trash2,
} from 'lucide-react';
import type { TaskItem } from '../types/models';
import { formatDateTimeVN } from '../lib/dateUtils';
import { formatCountdown, formatReminderLabel } from '../lib/reminderLogic';
import { getPersonalTag, getStudyCourseCode, isPersonalTask } from '../lib/taskCategory';

interface TaskCardProps {
  task: TaskItem;
  now: Date;
  onToggleDone: (task: TaskItem) => void;
  onProgressChange: (id: string, progress: number) => void;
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
  onToggleDone,
  onProgressChange,
  onStartFocus,
  onEdit,
  onDelete,
}: TaskCardProps) {
  const isDone = task.status === 'done';
  const [draftProgress, setDraftProgress] = useState<number>(task.progress);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!draggingRef.current) {
      setDraftProgress(task.progress);
    }
  }, [task.progress]);

  const commitSliderProgress = (val: number) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (val !== task.progress) {
      onProgressChange(task.id, val);
    }
  };

  const personal = isPersonalTask(task);
  const personalTag = personal ? getPersonalTag(task) : '';
  const studyCourseCode = getStudyCourseCode(task);
  const isExamOrQuiz =
    !personal &&
    /\b(quiz|kiểm tra|kiem tra|thi|midterm|final|test|trắc nghiệm)\b/i.test(task.title);
  const countdown = formatCountdown(task.dueAt, now);
  const src = personal ? PERSONAL_BADGE : SOURCE_BADGE[task.source] ?? SOURCE_BADGE.manual;

  const urgencyBadgeCls = isDone
    ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
    : countdown.urgency === 'overdue'
      ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
      : countdown.urgency === 'critical'
        ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
        : countdown.urgency === 'soon'
          ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
          : 'bg-slate-800 text-slate-300 ring-1 ring-slate-700';

  return (
    <div
      className={`rounded-2xl border p-4 transition-all ${
        isDone
          ? 'bg-slate-900/40 border-slate-800/70 opacity-75'
          : countdown.urgency === 'overdue'
            ? 'bg-rose-950/20 border-rose-500/30'
            : countdown.urgency === 'critical'
              ? 'bg-amber-950/15 border-amber-500/30'
              : 'bg-slate-900/80 border-slate-800/90 hover:border-slate-700'
      }`}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => onToggleDone(task)}
          aria-label={isDone ? 'Đánh dấu chưa hoàn thành' : 'Đánh dấu hoàn thành'}
          className="mt-0.5 text-slate-400 hover:text-emerald-400 transition shrink-0 cursor-pointer"
        >
          {isDone ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          ) : (
            <Circle className="w-5 h-5" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          {/* Top badges */}
          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
            {isExamOrQuiz && (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-600 text-white">
                Kiểm tra / Quiz
              </span>
            )}
            <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${src.cls}`}>
              {src.label}
            </span>
            {personal && personalTag && personalTag !== 'Cá nhân' && (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-800 text-slate-300">
                {personalTag}
              </span>
            )}
            {studyCourseCode && (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-slate-800 text-slate-300">
                {studyCourseCode}
              </span>
            )}
            <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${urgencyBadgeCls}`}>
              {isDone ? 'Đã xong' : countdown.label}
            </span>
          </div>

          {/* Title & Description */}
          <h3
            className={`text-sm sm:text-base font-semibold leading-snug ${
              isDone ? 'line-through text-slate-400' : 'text-slate-100'
            }`}
          >
            {task.title}
          </h3>
          {task.description && (
            <p className="mt-1 text-xs text-slate-400 line-clamp-2 whitespace-pre-line">
              {task.description}
            </p>
          )}

          {/* Meta row */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              Hạn: <strong className="text-slate-200 font-medium">{formatDateTimeVN(task.dueAt)}</strong>
            </span>
            {task.reminderOffsets.length > 0 && !isDone && (
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Bell className="w-3.5 h-3.5 text-slate-500" />
                Nhắc: {task.reminderOffsets.map(formatReminderLabel).join(', ')}
              </span>
            )}
          </div>

          {/* Progress bar: locked when Done (prevents accidental swipe reopening old tasks as overdue!) */}
          <div className="mt-3 pt-3 border-t border-slate-800/70">
            {isDone ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                    <Lock className="w-3 h-3 shrink-0" />
                    Đã hoàn thành • 100%
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleDone(task)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Mở lại
                  </button>
                </div>
                <div className="w-full h-1.5 rounded-full bg-emerald-500/20 overflow-hidden">
                  <div className="h-full w-full rounded-full bg-emerald-500" />
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 mb-2">
                  <span className="text-xs text-slate-400 whitespace-nowrap">
                    Tiến độ: <strong className="text-sky-300">{draftProgress}%</strong>
                  </span>
                  <div className="flex items-center gap-1">
                    {[0, 25, 50, 75, 100].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setDraftProgress(val);
                          onProgressChange(task.id, val);
                        }}
                        className={`px-1.5 sm:px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap transition cursor-pointer ${
                          draftProgress === val
                            ? 'bg-sky-500/25 text-sky-300 ring-1 ring-sky-500/40'
                            : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {val}%
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={draftProgress}
                  onPointerDown={() => {
                    draggingRef.current = true;
                  }}
                  onChange={(e) => {
                    draggingRef.current = true;
                    setDraftProgress(Number(e.target.value));
                  }}
                  onPointerUp={(e) =>
                    commitSliderProgress(Number((e.target as HTMLInputElement).value))
                  }
                  onTouchEnd={(e) =>
                    commitSliderProgress(Number((e.target as HTMLInputElement).value))
                  }
                  onKeyUp={(e) =>
                    commitSliderProgress(Number((e.target as HTMLInputElement).value))
                  }
                  onBlur={() => commitSliderProgress(draftProgress)}
                  aria-label={`Tiến độ ${task.title}`}
                  className="w-full h-1.5 rounded-lg bg-slate-800 cursor-pointer progress-slider"
                />
              </>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center gap-1 shrink-0">
          {!isDone && onStartFocus && (
            <button
              type="button"
              onClick={() => onStartFocus(task)}
              title="Bật Pomodoro tập trung cho task này"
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
            title="Sửa task"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(task.id)}
            title="Xóa task"
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
