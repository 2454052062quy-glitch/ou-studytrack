import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Calculator,
  CalendarDays,
  Check,
  CheckCheck,
  CloudRain,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Flag,
  Flame,
  GraduationCap,
  MessageSquareWarning,
  Moon,
  Navigation,
  Presentation,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { FeedbackUserConfirm } from '../lib/feedbackClient';
import type { InAppNotificationItem } from '../lib/notifications';
import type { NavTab } from './Layout';

interface NotificationCenterModalProps {
  open: boolean;
  items: InAppNotificationItem[];
  readIds: Set<string>;
  hasImportedSchedule?: boolean;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onNavigateTab: (tab: NavTab, subTab?: string) => void;
  onOpenImport?: () => void;
  onOpenSetupReminder?: () => void;
  onConfirmFeedback?: (
    feedbackId: string,
    outcome: FeedbackUserConfirm,
    followUp?: string,
  ) => Promise<{ ok: boolean; message: string }>;
  onClose: () => void;
}

type NotifFilter = 'all' | 'deadline' | 'weather_class';

export function NotificationCenterModal({
  open,
  items,
  readIds,
  hasImportedSchedule = true,
  onMarkRead,
  onMarkAllRead,
  onNavigateTab,
  onOpenImport,
  onOpenSetupReminder,
  onConfirmFeedback,
  onClose,
}: NotificationCenterModalProps) {
  const [filter, setFilter] = useState<NotifFilter>('all');
  const [reopeningFeedbackId, setReopeningFeedbackId] = useState<string | null>(null);
  const [followUpText, setFollowUpText] = useState('');
  const [busyFeedbackId, setBusyFeedbackId] = useState<string | null>(null);
  const [confirmStateMap, setConfirmStateMap] = useState<
    Record<string, { outcome: FeedbackUserConfirm; message: string }>
  >({});
  const [confirmErrorMap, setConfirmErrorMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleFeedbackConfirmClick = async (
    itemId: string,
    feedbackId: string,
    outcome: FeedbackUserConfirm,
    followUp?: string,
  ) => {
    if (!onConfirmFeedback || busyFeedbackId === feedbackId) return;
    setBusyFeedbackId(feedbackId);
    setConfirmErrorMap((prev) => {
      const next = { ...prev };
      delete next[feedbackId];
      return next;
    });
    try {
      const res = await onConfirmFeedback(feedbackId, outcome, followUp);
      if (res.ok) {
        onMarkRead(itemId);
        setConfirmStateMap((prev) => ({
          ...prev,
          [feedbackId]: { outcome, message: res.message },
        }));
        if (reopeningFeedbackId === feedbackId) {
          setReopeningFeedbackId(null);
          setFollowUpText('');
        }
      } else {
        setConfirmErrorMap((prev) => ({ ...prev, [feedbackId]: res.message }));
      }
    } finally {
      setBusyFeedbackId(null);
    }
  };

  const unreadCount = items.filter((i) => !readIds.has(i.id)).length;
  const visible = items.filter((item) => {
    if (filter === 'deadline') return item.category === 'deadline';
    if (filter === 'weather_class') {
      return (
        item.category === 'weather' ||
        item.category === 'class' ||
        item.category === 'briefing'
      );
    }
    return true;
  });

  const renderCategoryIcon = (item: InAppNotificationItem) => {
    if (item.id.startsWith('setup-')) {
      return <BellRing className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />;
    }
    if (item.id.startsWith('feedback-resolved-')) {
      return <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />;
    }
    if (item.id.startsWith('post-exam-')) {
      return <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />;
    }
    if (item.id.startsWith('seasonal-')) {
      return <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />;
    }
    if (item.highlightKind === 'final_exam') {
      return <GraduationCap className="w-4 h-4 ou-exam-accent shrink-0 mt-0.5" />;
    }
    if (item.highlightKind === 'midterm') {
      return <Flag className="w-4 h-4 ou-exam-accent shrink-0 mt-0.5" />;
    }
    if (item.highlightKind === 'presentation') {
      return <Presentation className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />;
    }
    if (item.highlightKind === 'report') {
      return <FileText className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />;
    }
    if (item.highlightKind === 'high_priority') {
      return <Flame className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />;
    }
    if (item.category === 'weather') {
      return <CloudRain className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />;
    }
    if (item.category === 'class') {
      return <CalendarDays className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />;
    }
    if (item.category === 'briefing') {
      return <Moon className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />;
    }
    return item.severity === 'critical' ? (
      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
    ) : (
      <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-start sm:justify-end bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ou-notif-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[86dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden safe-bottom"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-900">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-sky-400 shrink-0" />
            <h2
              id="ou-notif-dialog-title"
              className="text-sm sm:text-base font-bold text-white whitespace-nowrap"
            >
              <span className="sm:hidden">Thông báo</span>
              <span className="hidden sm:inline">Trung tâm Thông báo</span>
            </h2>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40 shrink-0 whitespace-nowrap">
                {unreadCount} mới
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Đọc tất cả
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng Thông báo"
              className="min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Chips */}
        <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-800/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-slate-950/40">
          {(
            [
              ['all', `Tất cả (${items.length})`],
              [
                'deadline',
                `Thi & Deadline (${items.filter((i) => i.category === 'deadline').length})`,
              ],
              [
                'weather_class',
                `Thời tiết & Lịch (${items.filter((i) => i.category !== 'deadline').length})`,
              ],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilter(val)}
              className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-[11.5px] font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                filter === val
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {visible.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2.5">
              <Bell className="w-8 h-8 text-slate-600 mx-auto" />
              {!hasImportedSchedule && filter !== 'deadline' ? (
                <>
                  <p className="text-sm font-semibold text-slate-300">
                    Chưa có lịch học hay thông báo nào
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Bạn chưa nạp thời khóa biểu hoặc thêm công việc. Hãy Import TKB và gắn link LMS OU để OUMate tự nhắc giờ vào lớp, deadline &amp; lịch thi nhé!
                  </p>
                  {onOpenImport && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenImport();
                      }}
                      className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Import TKB ngay
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-slate-300">
                    Hiện chưa có cảnh báo nào!
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Mọi deadline gấp (≤ 48h), lịch học sắp vào tiết và cảnh báo mưa/nắng/kẹt xe theo cơ sở OU sẽ tự gom vào đây.
                  </p>
                </>
              )}
            </div>
          ) : (
            visible.map((item) => {
              const unread = !readIds.has(item.id);
              const isPostExam = item.id.startsWith('post-exam-');
              const isSeasonal = item.id.startsWith('seasonal-');
              const badgeCls = isPostExam
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/35'
                : isSeasonal
                  ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/35'
                  : item.highlightKind === 'final_exam' || item.highlightKind === 'midterm'
                  ? 'ou-task-badge-exam'
                  : item.highlightKind === 'presentation'
                    ? 'ou-task-badge-presentation'
                    : item.highlightKind === 'report'
                      ? 'ou-task-badge-report'
                      : item.highlightKind === 'high_priority'
                        ? 'ou-task-badge-high'
                        : item.severity === 'critical'
                          ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/35'
                          : item.severity === 'warn'
                            ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/35'
                            : 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30';

              return (
                <div
                  key={item.id}
                  onClick={() => onMarkRead(item.id)}
                  className={`p-2.5 sm:p-3 rounded-xl border transition ${
                    unread
                      ? 'bg-slate-950/90 border-sky-500/35'
                      : 'bg-slate-950/50 border-slate-800/80 opacity-80'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {renderCategoryIcon(item)}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        {unread && (
                          <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${badgeCls}`}
                        >
                          {item.badge}
                        </span>
                      </div>
                      <div className="text-xs sm:text-sm font-semibold text-white leading-snug">
                        {item.title}
                      </div>
                      <p className="text-[11.5px] text-slate-400 mt-0.5 whitespace-pre-line leading-snug line-clamp-3">
                        {item.body}
                      </p>

                      {/* 2-Way User Verification Loop for Admin "Đã sửa" / "Đã có sẵn" replies */}
                      {item.feedbackId &&
                        onConfirmFeedback &&
                        (item.feedbackStatus === 'resolved' ||
                          item.feedbackStatus === 'has_feature') && (() => {
                          const fbId = item.feedbackId;
                          const localOutcome = confirmStateMap[fbId];
                          const effectiveConfirm =
                            localOutcome?.outcome ?? item.feedbackUserConfirm ?? null;
                          const isBusy = busyFeedbackId === fbId;
                          const isReopenFormOpen = reopeningFeedbackId === fbId;
                          const errText = confirmErrorMap[fbId];

                          if (effectiveConfirm === 'confirmed') {
                            return (
                              <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300">
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                Bạn đã xác nhận đã cập nhật ổn
                              </div>
                            );
                          }

                          if (effectiveConfirm === 'reopened') {
                            return (
                              <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-[11px] font-semibold text-sky-300">
                                <Send className="w-3 h-3 shrink-0" />
                                {localOutcome?.message || 'Đã gửi mô tả thêm cho Admin!'}
                              </div>
                            );
                          }

                          return (
                            <div
                              className="mt-2.5 space-y-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleFeedbackConfirmClick(
                                      item.id,
                                      fbId,
                                      'confirmed',
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/35 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                >
                                  <Check className="w-3 h-3 shrink-0" />
                                  {isBusy && !isReopenFormOpen ? 'Đang gửi...' : 'Đã ổn rồi'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setReopeningFeedbackId((prev) =>
                                      prev === fbId ? null : fbId,
                                    );
                                    setFollowUpText('');
                                    setConfirmErrorMap((prev) => {
                                      const next = { ...prev };
                                      delete next[fbId];
                                      return next;
                                    });
                                  }}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                                    isReopenFormOpen
                                      ? 'bg-amber-500/20 text-amber-200 border-amber-500/45'
                                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                                  }`}
                                >
                                  <MessageSquareWarning className="w-3 h-3 shrink-0" />
                                  Chưa ổn / Mô tả thêm
                                </button>
                              </div>

                              {isReopenFormOpen && (
                                <div className="p-2.5 rounded-xl bg-slate-900 border border-amber-500/35 space-y-2">
                                  <p className="text-[10.5px] text-amber-200/90 leading-relaxed">
                                    Mẹo: Nếu chưa thấy thay đổi, bạn nhớ tải lại trang hoặc vào{' '}
                                    <strong>Cài đặt → Kiểm tra bản mới</strong> trước khi thử lại nhé.
                                  </p>
                                  <textarea
                                    rows={2}
                                    maxLength={800}
                                    value={followUpText}
                                    onChange={(e) => setFollowUpText(e.target.value)}
                                    placeholder="Mô tả ngắn lỗi còn gặp hoặc chỗ chưa đúng ý bạn..."
                                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 resize-y leading-relaxed"
                                  />
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        setReopeningFeedbackId(null);
                                        setFollowUpText('');
                                      }}
                                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-400 hover:text-white cursor-pointer"
                                    >
                                      Hủy
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy || followUpText.trim().length < 3}
                                      onClick={() =>
                                        void handleFeedbackConfirmClick(
                                          item.id,
                                          fbId,
                                          'reopened',
                                          followUpText,
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-500 disabled:opacity-45 text-white whitespace-nowrap cursor-pointer"
                                    >
                                      <Send className="w-3 h-3 shrink-0" />
                                      {isBusy ? 'Đang gửi...' : 'Gửi lại Admin'}
                                    </button>
                                  </div>
                                </div>
                              )}

                              {errText && (
                                <p className="text-[11px] text-rose-300 leading-snug">{errText}</p>
                              )}
                            </div>
                          );
                        })()}

                      {(item.actionTab || item.externalUrl) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {item.actionTab && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onMarkRead(item.id);
                                if (item.id.startsWith('setup-') && onOpenSetupReminder) {
                                  onClose();
                                  onOpenSetupReminder();
                                  return;
                                }
                                onNavigateTab(item.actionTab!, item.actionSubTab);
                                onClose();
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                isPostExam
                                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                  : item.id.startsWith('setup-')
                                    ? 'bg-sky-600 hover:bg-sky-500 text-white'
                                    : 'bg-slate-800 hover:bg-slate-700 text-sky-300'
                              }`}
                            >
                              {item.actionSubTab === 'simulator' && (
                                <Calculator className="w-3 h-3 shrink-0" />
                              )}
                              {item.actionLabel ?? 'Mở xem'}
                            </button>
                          )}
                          {item.externalUrl && (
                            <a
                              href={item.externalUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => {
                                e.stopPropagation();
                                onMarkRead(item.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 ring-1 ring-emerald-500/35"
                            >
                              <Navigation className="w-3 h-3" />
                              {item.externalLabel ?? 'Mở Google Maps'}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
