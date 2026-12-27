import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Bell, Calendar, Flag, StickyNote, Trash2, X } from 'lucide-react';
import type { ClassSession } from '../types/models';
import { formatDateShortVN, formatTimeHHMM } from '../lib/dateUtils';
import {
  SESSION_MARKER_META,
  type SessionMarker,
  type SessionMarkerKind,
} from '../lib/studyExtras';

interface SessionMarkerModalProps {
  session: ClassSession | null;
  currentMarker?: SessionMarker | null;
  courseNoteText?: string;
  onSaveCourseNote?: (courseCode: string, text: string) => void;
  onSave: (
    session: ClassSession,
    kind: SessionMarkerKind,
    note: string,
    createTask: boolean,
  ) => Promise<void> | void;
  onClose: () => void;
}

const CHOICES: { kind: SessionMarkerKind; label: string; desc: string; swatch: string }[] = [
  {
    kind: 'exam',
    label: 'Kiểm tra giữa kỳ',
    desc: 'Đổi thẻ sang tông ĐỎ DỊU nổi bật trên TKB, Hôm nay & Tasks',
    swatch: '#b34c58',
  },
  {
    kind: 'presentation',
    label: 'Thuyết trình',
    desc: 'Đổi thẻ sang màu CAM nổi bật trên TKB & Tasks (tự ưu tiên Cao)',
    swatch: '#d97706',
  },
  {
    kind: 'report',
    label: 'Báo cáo BTL / Đồ án',
    desc: 'Đổi thẻ sang màu TÍM nổi bật trên TKB & Tasks (tự ưu tiên Cao)',
    swatch: '#7c3aed',
  },
  {
    kind: 'cancelled',
    label: 'Nghỉ học / Dời buổi',
    desc: 'Làm mờ gạch ngang buổi học này',
    swatch: '#475569',
  },
  {
    kind: 'normal',
    label: 'Buổi học bình thường',
    desc: 'Trả lại màu gốc của môn học',
    swatch: '#334155',
  },
];

export function SessionMarkerModal({
  session,
  currentMarker,
  courseNoteText = '',
  onSaveCourseNote,
  onSave,
  onClose,
}: SessionMarkerModalProps) {
  const [kind, setKind] = useState<SessionMarkerKind>(currentMarker?.kind ?? 'exam');
  const [note, setNote] = useState(currentMarker?.note ?? '');
  const [courseNoteDraft, setCourseNoteDraft] = useState(courseNoteText);
  const [createTask, setCreateTask] = useState(!currentMarker?.linkedTaskId);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!session) return;
    setKind(currentMarker?.kind ?? 'exam');
    setNote(currentMarker?.note ?? '');
    setCourseNoteDraft(courseNoteText);
    setCreateTask(!currentMarker?.linkedTaskId);
  }, [session, currentMarker, courseNoteText]);

  if (!session) return null;

  const canCreateTask = kind === 'exam' || kind === 'presentation' || kind === 'report';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (onSaveCourseNote && courseNoteDraft.trim() !== courseNoteText.trim()) {
        onSaveCourseNote(session.courseCode, courseNoteDraft);
      }
      await onSave(session, kind, note, canCreateTask && createTask);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleClearMarker = async () => {
    setSaving(true);
    try {
      await onSave(session, 'normal', '', false);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between px-5 py-4 bg-slate-900 border-b border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <Flag className="w-4 h-4 ou-exam-accent shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-white truncate">
              Đánh dấu buổi học đặc biệt
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Session summary */}
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-sky-400">{session.courseCode}</span>
                <span className="inline-flex items-center gap-1 text-slate-400 font-mono">
                  <Calendar className="w-3 h-3" />
                  {formatDateShortVN(session.date)} • {formatTimeHHMM(session.startAt)}–
                  {formatTimeHHMM(session.endAt)}
                </span>
              </div>
              <div className="font-semibold text-white">{session.courseName}</div>
              <div className="text-[11px] text-slate-400">
                Phòng: {session.isOnline ? 'Online' : session.room} • Tiết {session.startPeriod}–
                {session.startPeriod + session.periodCount - 1}
              </div>
            </div>

            {/* Marker type choices */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Chọn loại sự kiện cho buổi này:
              </label>
              <div className="space-y-1.5">
                {CHOICES.map((ch) => {
                  const active = kind === ch.kind;
                  return (
                    <button
                      key={ch.kind}
                      type="button"
                      onClick={() => setKind(ch.kind)}
                      className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition cursor-pointer ${
                        active
                          ? 'bg-slate-800/90 border-sky-500/60 ring-1 ring-sky-500/30'
                          : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full shrink-0 border border-white/20"
                        style={{ backgroundColor: ch.swatch }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span>{ch.label}</span>
                          {ch.kind !== 'normal' && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[9.5px] font-bold"
                              style={{
                                backgroundColor: SESSION_MARKER_META[ch.kind].bgHex,
                                color: SESSION_MARKER_META[ch.kind].textHex,
                              }}
                            >
                              {SESSION_MARKER_META[ch.kind].shortBadge}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{ch.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Note for this specific session */}
            {kind !== 'normal' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Ghi chú riêng cho buổi này (tùy chọn)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Kiểm tra chương 1–3, mở tài liệu / Nhóm 4 thuyết trình"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500"
                />
              </div>
            )}

            {/* Auto-create reminder Task */}
            {canCreateTask && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-500/10 border border-sky-500/25 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createTask}
                  onChange={(e) => setCreateTask(e.target.checked)}
                  className="mt-0.5 rounded accent-sky-600"
                />
                <span>
                  <strong className="inline-flex items-center gap-1 text-sky-300">
                    <Bell className="w-3.5 h-3.5" />
                    Tự tạo Task nhắc Deadline (Push + Email)
                  </strong>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    Đồng bộ vào mục Tasks &amp; Chuông Thông báo đúng giờ bắt đầu tiết này để không bị quên.
                  </span>
                </span>
              </label>
            )}

            {/* General Course Note (persists for the whole subject across sessions) */}
            {onSaveCourseNote && (
              <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <StickyNote className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  Ghi chú chung của môn {session.courseCode}
                </label>
                <textarea
                  rows={2}
                  value={courseNoteDraft}
                  onChange={(e) => setCourseNoteDraft(e.target.value)}
                  placeholder="VD: Tỉ lệ 40/60, link nhóm Zalo, mật khẩu LMS..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 resize-none"
                />
              </div>
            )}
          </div>

          <div className="shrink-0 flex items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-800 bg-slate-900 safe-bottom">
            {currentMarker ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleClearMarker()}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Bỏ đánh dấu
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
