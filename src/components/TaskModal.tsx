import { useState, type FormEvent } from 'react';
import { GraduationCap, User, X } from 'lucide-react';
import type { TaskItem, TaskPriority, TaskSource } from '../types/models';
import { DEFAULT_REMINDER_OFFSETS, formatReminderLabel } from '../lib/reminderLogic';
import { toDatetimeLocalValue } from '../lib/dateUtils';
import {
  encodePersonalCourseCode,
  getPersonalTag,
  getStudyCourseCode,
  getTaskCategory,
  PERSONAL_TAGS,
  type TaskCategory,
} from '../lib/taskCategory';
import {
  applyStudyEventPresetToTitle,
  detectExplicitStudyEventPrefix,
  detectStudyEventPreset,
  getDefaultMilestoneReminders,
  stripTaskEventPrefix,
  type StudyEventPreset,
} from '../lib/taskHighlight';

interface TaskModalProps {
  initialTask?: TaskItem | null;
  defaultCategory?: TaskCategory;
  defaultReminderOffsets: number[];
  courseOptions: string[];
  onSave: (payload: Omit<TaskItem, 'id' | 'updatedAt' | 'dirty'> & { id?: string }) => Promise<void>;
  onClose: () => void;
}

const REMINDER_CHOICES = [10080, 4320, 1440, 360, 120, 30];

const STUDY_EVENT_CHIPS: {
  id: StudyEventPreset;
  label: string;
  activeCls: string;
}[] = [
  {
    id: 'normal',
    label: 'Thường',
    activeCls: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/50',
  },
  {
    id: 'midterm',
    label: 'Kiểm tra',
    activeCls: 'ou-task-badge-exam shadow-sm',
  },
  {
    id: 'presentation',
    label: 'Thuyết trình',
    activeCls: 'ou-task-badge-presentation shadow-sm',
  },
  {
    id: 'report',
    label: 'Báo cáo / BTL',
    activeCls: 'ou-task-badge-report shadow-sm',
  },
  {
    id: 'final_exam',
    label: 'Thi cuối kỳ',
    activeCls: 'ou-task-badge-exam shadow-sm',
  },
];

export function TaskModal({
  initialTask,
  defaultCategory = 'study',
  defaultReminderOffsets,
  courseOptions,
  onSave,
  onClose,
}: TaskModalProps) {
  const [category, setCategory] = useState<TaskCategory>(
    initialTask ? getTaskCategory(initialTask) : defaultCategory,
  );
  const [personalTag, setPersonalTag] = useState<string>(
    initialTask ? getPersonalTag(initialTask) || 'Cá nhân' : 'Cá nhân',
  );
  const initialExplicitPrefix = initialTask
    ? detectExplicitStudyEventPrefix(initialTask.title)
    : null;
  const initialPreset: StudyEventPreset = initialTask
    ? detectStudyEventPreset(initialTask)
    : 'normal';
  const [selectedPreset, setSelectedPreset] = useState<StudyEventPreset>(initialPreset);
  const [presetPinned, setPresetPinned] = useState<boolean>(
    Boolean(initialTask) || initialExplicitPrefix !== null || initialPreset !== 'normal',
  );
  const [title, setTitle] = useState(
    initialTask ? stripTaskEventPrefix(initialTask.title) : '',
  );
  const [source, setSource] = useState<TaskSource>(initialTask?.source ?? 'manual');
  const [courseCode, setCourseCode] = useState(
    initialTask ? getStudyCourseCode(initialTask) : '',
  );
  const [dueLocal, setDueLocal] = useState(
    toDatetimeLocalValue(initialTask?.dueAt),
  );
  const [priority, setPriority] = useState<TaskPriority>(
    initialTask?.priority ?? 'medium',
  );
  const [priorityTouched, setPriorityTouched] = useState<boolean>(Boolean(initialTask));
  const [remindersTouched, setRemindersTouched] = useState<boolean>(Boolean(initialTask));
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
  const [formError, setFormError] = useState<string | null>(null);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    if (category === 'study') {
      const autoPreset = detectStudyEventPreset({
        title: nextTitle,
        source,
        courseCode,
        externalId: initialTask?.externalId ?? null,
      });
      if (!presetPinned) {
        setSelectedPreset(autoPreset);
      }
      if (autoPreset !== 'normal') {
        if (!priorityTouched) setPriority('high');
        if (!remindersTouched) {
          setReminderOffsets(getDefaultMilestoneReminders(autoPreset, defaultReminderOffsets));
        }
      }
    }
  };

  const handleSelectStudyPreset = (preset: StudyEventPreset) => {
    setSelectedPreset(preset);
    // QA04: Clicking ANY preset chip (including 'Thường') locks the user's explicit choice
    setPresetPinned(true);
    // Strip any old manual bracket prefix from the visible input so it stays clean
    setTitle((prev) => stripTaskEventPrefix(prev));
    if (preset !== 'normal') {
      setPriority('high');
      if (!remindersTouched) {
        setReminderOffsets(getDefaultMilestoneReminders(preset, defaultReminderOffsets));
      }
    } else {
      if (!priorityTouched) setPriority('medium');
      if (!remindersTouched) {
        setReminderOffsets(
          defaultReminderOffsets.length ? defaultReminderOffsets : DEFAULT_REMINDER_OFFSETS,
        );
      }
    }
  };

  const toggleOffset = (mins: number) => {
    setRemindersTouched(true);
    setReminderOffsets((prev) =>
      prev.includes(mins)
        ? prev.filter((m) => m !== mins)
        : [...prev, mins].sort((a, b) => b - a),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Vui lòng nhập tiêu đề công việc trước khi lưu.');
      return;
    }
    if (!dueLocal) {
      setFormError('Vui lòng chọn thời hạn (ngày và giờ) cho công việc.');
      return;
    }
    const parsedDue = new Date(dueLocal);
    if (Number.isNaN(parsedDue.getTime())) {
      setFormError('Thời hạn không hợp lệ, vui lòng chọn lại ngày và giờ.');
      return;
    }
    setFormError(null);

    setSaving(true);
    try {
      const dueIso = parsedDue.toISOString();
      const preservedStatus = initialTask?.status === 'done' ? 'done' : 'todo';
      const preservedProgress = preservedStatus === 'done' ? 100 : 0;

      const isPersonal = category === 'personal';
      const rawCleanTitle = stripTaskEventPrefix(title.trim());
      let finalTitle = rawCleanTitle;
      if (!isPersonal) {
        if (selectedPreset !== 'normal') {
          // QA04: Always preserve explicit user preset via prefix so keywords like "cuối kỳ" never override it
          finalTitle = applyStudyEventPresetToTitle(rawCleanTitle, selectedPreset).trim();
        } else {
          const inferredWithoutPrefix = detectStudyEventPreset({
            title: rawCleanTitle,
            source,
            courseCode,
            externalId: initialTask?.externalId ?? null,
          });
          // If user chose 'Thường' on a title whose keywords would trigger a milestone badge, lock it explicitly
          finalTitle =
            inferredWithoutPrefix !== 'normal'
              ? applyStudyEventPresetToTitle(rawCleanTitle, 'normal', {
                  forceExplicitNormal: true,
                }).trim()
              : rawCleanTitle;
        }
      }

      await onSave({
        id: initialTask?.id,
        externalId: initialTask?.externalId ?? null,
        title: finalTitle,
        description: description.trim(),
        courseCode: isPersonal
          ? encodePersonalCourseCode(personalTag)
          : courseCode.trim().toUpperCase(),
        source: isPersonal ? 'manual' : source,
        status: preservedStatus,
        progress: preservedProgress,
        priority,
        dueAt: dueIso,
        sourceUrl: sourceUrl.trim() || undefined,
        reminderOffsets,
        sentReminders: initialTask?.sentReminders ?? [],
        googleEventId: initialTask?.googleEventId ?? null,
        deletedAt: null,
      });
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error && err.message
          ? `Không thể lưu công việc: ${err.message}`
          : 'Không thể lưu công việc trên thiết bị, vui lòng thử lại.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={initialTask ? 'Chỉnh sửa công việc' : 'Tạo công việc mới'}
        className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 bg-slate-900 border-b border-slate-800">
          <h2 className="text-base font-bold text-white">
            {initialTask
              ? 'Chỉnh sửa công việc'
              : category === 'personal'
                ? 'Thêm việc cá nhân mới'
                : 'Thêm Task học tập / ĐRL'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại công việc"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Category Switch: Study vs Personal */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => setCategory('study')}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                category === 'study'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              Học tập
            </button>
            <button
              type="button"
              onClick={() => setCategory('personal')}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer ${
                category === 'personal'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <User className="w-4 h-4" />
              Cá nhân
            </button>
          </div>

          <div>
            <label htmlFor="task-modal-title" className="block text-xs font-medium text-slate-300 mb-1.5">
              Tiêu đề *
            </label>
            <input
              id="task-modal-title"
              type="text"
              required
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder={
                category === 'personal'
                  ? 'VD: Đóng tiền trọ / Đi khám răng / Tập thể dục 45 phút'
                  : 'VD: Thuyết trình nhóm 4 / Kiểm tra chương 1–3 / Nộp bài tập'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            />
          </div>

          {category === 'study' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nhãn sự kiện nổi bật (tự nâng ưu tiên Cao)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {STUDY_EVENT_CHIPS.map((ch) => {
                  const active = selectedPreset === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => handleSelectStudyPreset(ch.id)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                        active
                          ? ch.activeCls
                          : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      {ch.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {category === 'study' ? (
            <div className="grid grid-cols-2 gap-3 items-end">
              <div className="min-w-0">
                <label htmlFor="task-modal-source" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Phân loại nguồn
                </label>
                <select
                  id="task-modal-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value as TaskSource)}
                  className="block w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-base sm:text-sm text-white leading-5 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                >
                  <option value="manual">Tự tạo</option>
                  <option value="drl">Điểm rèn luyện</option>
                  <option value="lms">LMS OU</option>
                  <option value="mail">Mail trường</option>
                </select>
              </div>

              <div className="min-w-0">
                <label htmlFor="task-modal-course" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Mã môn (tùy chọn)
                </label>
                <input
                  id="task-modal-course"
                  type="text"
                  list="course-codes-list"
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  placeholder="VD: ITEC2303"
                  className="block w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-base sm:text-sm text-white leading-5 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                />
                <datalist id="course-codes-list">
                  {courseOptions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nhóm việc cá nhân
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PERSONAL_TAGS.map((tag) => {
                  const active = personalTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setPersonalTag(tag)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                        active
                          ? 'bg-teal-500/20 text-teal-300 ring-1 ring-teal-500/50'
                          : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-modal-due" className="block text-xs font-medium text-slate-300 mb-1.5">
                {category === 'personal' ? 'Hạn chót / Giờ hẹn *' : 'Hạn chót / Giờ mở đăng ký *'}
              </label>
              <input
                id="task-modal-due"
                type="datetime-local"
                required
                value={dueLocal}
                onChange={(e) => setDueLocal(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-base sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-sky-500/50"
              />
            </div>

            <div>
              <label htmlFor="task-modal-priority" className="block text-xs font-medium text-slate-300 mb-1.5">
                Mức độ ưu tiên
              </label>
              <select
                id="task-modal-priority"
                value={priority}
                onChange={(e) => {
                  setPriority(e.target.value as TaskPriority);
                  setPriorityTouched(true);
                }}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-base sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-sky-500/50"
              >
                <option value="high">Cao (Gấp)</option>
                <option value="medium">Trung bình</option>
                <option value="low">Thấp</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Mốc nhắc Push trên App trước hạn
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
            <label htmlFor="task-modal-url" className="block text-xs font-medium text-slate-300 mb-1.5">
              {category === 'personal'
                ? 'Link đính kèm (tùy chọn)'
                : 'Link đính kèm (LMS / Form đăng ký ĐRL)'}
            </label>
            <input
              id="task-modal-url"
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder={category === 'personal' ? 'https://...' : 'https://lms.ou.edu.vn/...'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            />
          </div>

          <div>
            <label htmlFor="task-modal-desc" className="block text-xs font-medium text-slate-300 mb-1.5">
              Ghi chú
            </label>
            <textarea
              id="task-modal-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                category === 'personal'
                  ? 'Địa chỉ, danh sách cần mua, ghi chú cá nhân...'
                  : 'Yêu cầu bài tập, link nhóm, lưu ý của giảng viên...'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            />
          </div>

          </div>

          {formError && (
            <p
              role="alert"
              className="mx-5 mb-2 px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-medium text-rose-300 shrink-0"
            >
              {formError}
            </p>
          )}

          <div className="shrink-0 flex justify-end gap-2.5 px-5 py-3.5 border-t border-slate-800 bg-slate-900 safe-bottom">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50 cursor-pointer ${
                category === 'personal'
                  ? 'bg-teal-600 hover:bg-teal-500'
                  : 'bg-sky-600 hover:bg-sky-500'
              }`}
            >
              {saving
                ? 'Đang lưu...'
                : initialTask
                  ? 'Lưu thay đổi'
                  : category === 'personal'
                    ? 'Tạo việc cá nhân'
                    : 'Tạo Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
