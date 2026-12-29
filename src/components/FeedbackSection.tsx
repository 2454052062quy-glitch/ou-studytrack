import { useCallback, useEffect, useState, type FormEvent, type RefObject } from 'react';
import {
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Inbox,
  MessageSquarePlus,
  Palette,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  deleteAdminFeedback,
  FEEDBACK_CATEGORY_META,
  fetchAdminFeedback,
  setAdminFeedbackResolved,
  submitUserFeedback,
  type FeedbackCategory,
  type FeedbackItem,
} from '../lib/feedbackClient';
import { formatDateTimeVN } from '../lib/dateUtils';

interface FeedbackSectionProps {
  expanded: boolean;
  onToggle: () => void;
  sectionRef?: RefObject<HTMLElement | null>;
  userId?: string | null;
}

const CATEGORY_OPTIONS: {
  id: FeedbackCategory;
  label: string;
  icon: typeof Bug;
}[] = [
  { id: 'bug', label: 'Báo lỗi', icon: Bug },
  { id: 'feature', label: 'Đề xuất', icon: Sparkles },
  { id: 'ui', label: 'Giao diện', icon: Palette },
  { id: 'other', label: 'Khác', icon: MessageSquarePlus },
];

export function FeedbackSection({
  expanded,
  onToggle,
  sectionRef,
  userId,
}: FeedbackSectionProps) {
  const [category, setCategory] = useState<FeedbackCategory>('feature');
  const [message, setMessage] = useState('');
  const [senderName, setSenderName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Owner-only Admin Inbox state (stays completely hidden for regular users & guests)
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminItems, setAdminItems] = useState<FeedbackItem[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  const [adminFilter, setAdminFilter] = useState<'open' | 'all' | 'resolved'>('open');
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const loadAdminInbox = useCallback(async () => {
    if (!userId) {
      setIsAdmin(false);
      setAdminItems([]);
      setAdminError(null);
      return;
    }
    setAdminLoading(true);
    try {
      const res = await fetchAdminFeedback();
      if (res.error) {
        setAdminError(res.error);
      } else {
        setAdminError(null);
        setIsAdmin(res.isAdmin);
        setAdminItems(res.items);
      }
    } finally {
      setAdminLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadAdminInbox();
  }, [loadAdminInbox]);

  // Also refresh automatically whenever the user expands the Feedback section
  useEffect(() => {
    if (expanded && userId) {
      void loadAdminInbox();
    }
  }, [expanded, userId, loadAdminInbox]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitStatus(null);
    try {
      const res = await submitUserFeedback({
        category,
        message,
        senderName,
      });
      setSubmitStatus({ ok: res.ok, msg: res.message });
      if (res.ok) {
        setMessage('');
        if (isAdmin) void loadAdminInbox();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleResolved = async (item: FeedbackItem) => {
    setBusyItemId(item.id);
    setAdminNotice(null);
    try {
      const nextResolved = !item.resolved;
      const res = await setAdminFeedbackResolved(item.id, nextResolved);
      if (res.ok) {
        setAdminItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  resolved: nextResolved,
                  resolvedAt: nextResolved ? new Date().toISOString() : null,
                }
              : it,
          ),
        );
        if (nextResolved) {
          setAdminNotice(
            (res.notifiedPush ?? 0) > 0
              ? `Đã đánh dấu sửa & gửi thông báo cảm ơn (Push tới ${res.notifiedPush} thiết bị + thông báo trong app) cho người gửi!`
              : 'Đã đánh dấu sửa — người gửi sẽ nhận được thông báo cảm ơn ngay khi mở lại OUMate!',
          );
        }
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyItemId(id);
    try {
      const res = await deleteAdminFeedback(id);
      if (res.ok) {
        setAdminItems((prev) => prev.filter((it) => it.id !== id));
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const unresolvedCount = adminItems.filter((it) => !it.resolved).length;
  const visibleAdminItems = adminItems.filter((it) => {
    if (adminFilter === 'open') return !it.resolved;
    if (adminFilter === 'resolved') return it.resolved;
    return true;
  });

  return (
    <section
      ref={sectionRef}
      className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden scroll-mt-20"
    >
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center shrink-0">
            <MessageSquarePlus className="w-4 h-4 text-sky-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                Góp ý &amp; Báo lỗi
              </h3>
              {isAdmin && unresolvedCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/35 shrink-0">
                  {unresolvedCount} mới
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {isAdmin
                ? `Gửi góp ý & quản lý hộp thư phản hồi (${adminItems.length} góp ý)`
                : 'Báo lỗi, góp ý giao diện hoặc đề xuất tính năng mới cho Nhan Pham'}
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-4">
          {/* Public User Feedback Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {CATEGORY_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = category === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCategory(opt.id)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition cursor-pointer ${
                      active
                        ? 'bg-sky-600 text-white border-transparent shadow-sm'
                        : 'bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-400">
                Nội dung góp ý
              </label>
              <textarea
                rows={4}
                required
                maxLength={1500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Mô tả lỗi bạn gặp hoặc tính năng muốn OUMate bổ sung..."
                className="w-full min-h-[104px] px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500 leading-relaxed resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-400">
                  Tên / IG / Liên hệ (tùy chọn)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="VD: @ig_cua_ban"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || message.trim().length < 3}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white border border-transparent whitespace-nowrap transition cursor-pointer"
              >
                <Send className="w-4 h-4 shrink-0" />
                {submitting ? 'Đang gửi góp ý...' : 'Gửi góp ý tới Nhan Pham'}
              </button>
            </div>

            {submitStatus && (
              <p
                className={`text-xs p-3 rounded-xl border ${
                  submitStatus.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {submitStatus.msg}
              </p>
            )}
          </form>

          {adminError && userId && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center justify-between gap-2">
              <span className="leading-snug">{adminError}</span>
              <button
                type="button"
                disabled={adminLoading}
                onClick={() => void loadAdminInbox()}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-sky-300 border border-slate-700 font-semibold whitespace-nowrap cursor-pointer shrink-0"
              >
                Thử lại
              </button>
            </div>
          )}

          {/* Owner-Only Admin Feedback Inbox */}
          {isAdmin && (
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Inbox className="w-4 h-4 text-sky-400 shrink-0" />
                  <h4 className="text-xs sm:text-sm font-bold text-white">
                    Hộp thư góp ý người dùng ({unresolvedCount} chưa xử lý / {adminItems.length})
                  </h4>
                </div>
                <button
                  type="button"
                  disabled={adminLoading}
                  onClick={() => void loadAdminInbox()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${adminLoading ? 'animate-spin text-sky-400' : ''}`} />
                  Làm mới
                </button>
              </div>

              {adminNotice && (
                <div className="p-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-[11.5px] text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{adminNotice}</span>
                </div>
              )}

              <div className="grid grid-cols-3 sm:inline-flex items-center gap-1.5">
                {(
                  [
                    ['open', `Chưa xử lý (${unresolvedCount})`],
                    ['all', `Tất cả (${adminItems.length})`],
                    ['resolved', `Đã sửa (${adminItems.length - unresolvedCount})`],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAdminFilter(val)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap text-center transition cursor-pointer ${
                      adminFilter === val
                        ? 'bg-sky-600 text-white border-transparent'
                        : 'bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {visibleAdminItems.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-950 border border-dashed border-slate-800 text-center text-xs text-slate-500">
                  {adminFilter === 'open'
                    ? 'Tuyệt vời! Chưa có góp ý mới nào đang chờ xử lý.'
                    : 'Chưa có góp ý nào trong mục này.'}
                </div>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-0.5">
                  {visibleAdminItems.map((item) => {
                    const meta = FEEDBACK_CATEGORY_META[item.category];
                    const isBusy = busyItemId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border space-y-2 text-xs transition ${
                          item.resolved
                            ? 'bg-slate-950/50 border-slate-800/70 opacity-75'
                            : 'bg-slate-950 border-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${meta.badgeCls}`}
                            >
                              {meta.shortLabel}
                            </span>
                            {item.resolved && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                <CheckCircle2 className="w-3 h-3" />
                                Đã xử lý
                              </span>
                            )}
                            {item.device && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-400">
                                {item.device}
                              </span>
                            )}
                          </div>
                          <span className="text-[10.5px] font-mono text-slate-500">
                            {formatDateTimeVN(item.createdAt)}
                          </span>
                        </div>

                        <p className="text-xs sm:text-sm text-slate-100 whitespace-pre-line break-words leading-relaxed">
                          {item.message}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                          <span className="text-[11px] text-slate-400 truncate">
                            Người gửi:{' '}
                            <strong className="text-slate-200">
                              {item.senderName || item.senderEmail || 'Ẩn danh'}
                            </strong>
                            {item.senderName && item.senderEmail ? ` (${item.senderEmail})` : ''}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleResolved(item)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer disabled:opacity-40 ${
                                item.resolved
                                  ? 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                                  : 'bg-emerald-600/20 text-emerald-300 border-emerald-500/35 hover:bg-emerald-600/30'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              {item.resolved ? 'Mở lại' : 'Đã sửa'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(item.id)}
                              title="Xóa góp ý này"
                              className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 border border-slate-800 cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
