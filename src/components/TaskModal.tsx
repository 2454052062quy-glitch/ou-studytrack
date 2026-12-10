import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { TaskItem, TaskPriority, TaskSource } from '../types/models';
import { DEFAULT_REMINDER_OFFSETS, formatReminderLabel } from '../lib/reminderLogic';
import { toDatetimeLocalValue } from '../lib/dateUtils';

interface TaskModalProps {
  initialTask?: TaskItem | null;
  defaultReminderOffsets: number[];
  courseOptions: string[];
  onSave: (payload: Omit<TaskItem, 'id' | 'updatedAt' | 'dirty'> & { id?: string }) => Promise<void>;
  onClose: () => void;
}

const REMINDER_CHOICES = [2880, 1440, 360, 120, 30, 15];

export function TaskModal({
  initialTask,
  defaultReminderOffsets,
  courseOptions,
  onSave,
  onClose,
}: TaskModalProps) {
  const [title, setTitle] = useState(initialTask?.title ?? '');
  const [source, setSource] = useState<TaskSource>(initialTask?.source ?? 'manual');
  const [courseCode, setCourseCode] = useState(initialTask?.courseCode ?? '');
  const [dueLocal, setDueLocal] = useState(
    toDatetimeLocalValue(initialTask?.dueAt),
  );
  const [priority, setPriority] = useState<TaskPriority>(
    initialTask?.priority ?? 'medium',
  );
  const [progress, setProgress] = useState<number>(initialTask?.progress ?? 0);
  const [sourceUrl, setSourceUrl] = useState(initialTask?.sourceUrl ?? '');
  const [description, setDescription] = useState(initialTask?.description ?? '');
  const [reminderOffsets, setReminderOffsets] = useState<number[]>(
    initialTask?.reminderOffsets?.length
      ? initialTask.reminderOffsets
      : defaultReminderOffsets.length
        ? defaultReminderOffsets
        : DEFAULT_REMINDER_OFFSETS,
  );
  const [saving, setSaving] = useState(false);

  const toggleOffset = (mins: number) => {
    setReminderOffsets((prev) =>
      prev.includes(mins)
        ? prev.filter((m) => m !== mins)
        : [...prev, mins].sort((a, b) => b - a),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueLocal) return;

    setSaving(true);
    try {
      const dueIso = new Date(dueLocal).toISOString();
      const status =
        progress >= 100 ? 'done' : progress > 0 ? 'in_progress' : 'todo';

      await onSave({
        id: initialTask?.id,
        externalId: initialTask?.externalId ?? null,
        title: title.trim(),
        description: description.trim(),
        courseCode: courseCode.trim().toUpperCase(),
        source,
        status,
        progress,
        priority,
        dueAt: dueIso,
        sourceUrl: sourceUrl.trim() || undefined,
        reminderOffsets,
        sentReminders: initialTask?.sentReminders ?? [],
        googleEventId: initialTask?.googleEventId ?? null,
        deletedAt: null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-slate-900/95 backdrop-blur border-b border-slate-800">
          <h2 className="text-base font-bold text-white">
            {initialTask ? 'Chỉnh sửa Task / Deadline' : 'Thêm Task / Lịch ĐRL mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Tiêu đề *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Nộp bài tập chương 3 / Mở cổng đăng ký ĐRL Hội thảo AI"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Phân loại nguồn
              </label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as TaskSource)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white focus:outline-none focus:ring-2 focus:ring-sky-500/50"
              >
                <option value="manual">Cá nhân / Học tập</option>
                <option value="drl">Điểm rèn luyện (ĐRL)</option>
                <option value="lms">LMS OU</option>
                <option value="mail">Mail trường</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Mã môn (tùy chọn)
              </label>
              <input
                type="text"
                list="course-codes-list"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="VD: ITEC2303"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
              />
              <datalist id="course-codes-list">
                {courseOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Hạn chót / Giờ mở đăng ký *
              </label>
              <input
                type="datetime-local"
                required
                value={dueLocal}
                onChange={(e) => setDueLocal(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white focus:outline-none focus:ring-2 focus:ring-sky-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Mức độ ưu tiên
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white focus:outline-none focus:ring-2 focus:ring-sky-500/50"
              >
                <option value="high">Cao (Gấp)</option>
                <option value="medium">Trung bình</option>
                <option value="low">Thấp</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1.5">
              <span>Tiến độ hiện tại</span>
              <strong className="text-sky-400">{progress}%</strong>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={10}
              value={progress}
              onChange={(e) => setProgress(Number(e.target.value))}
              className="w-full progress-slider cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Mốc nhắc Email & Push trước hạn
            </label>
            <div className="flex flex-wrap gap-2">
              {REMINDER_CHOICES.map((mins) => {
                const active = reminderOffsets.includes(mins);
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => toggleOffset(mins)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/50'
                        : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    Trước {formatReminderLabel(mins)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Link đính kèm (LMS / Form đăng ký ĐRL)
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://lms.ou.edu.vn/..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Ghi chú
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Yêu cầu bài tập, link nhóm, lưu ý của giảng viên..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Đang lưu...' : initialTask ? 'Lưu thay đổi' : 'Tạo Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
