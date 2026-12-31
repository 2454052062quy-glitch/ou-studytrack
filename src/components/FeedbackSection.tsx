import { useCallback, useEffect, useState, type FormEvent, type RefObject } from 'react';
import {
  Ban,
  BookmarkCheck,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Inbox,
  MessageSquarePlus,
  Palette,
  RefreshCw,
  Reply,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  deleteAdminFeedback,
  FEEDBACK_CATEGORY_META,
  FEEDBACK_STATUS_META,
  fetchAdminFeedback,
  normalizeFeedbackStatus,
  respondAdminFeedback,
  submitUserFeedback,
  type FeedbackCategory,
  type FeedbackItem,
  type FeedbackStatus,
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
  const [replyingItemId, setReplyingItemId] = useState<string | null>(null);
  const [replyStatus, setReplyStatus] = useState<Exclude<FeedbackStatus, 'open'>>('resolved');
  const [replyText, setReplyText] = useState('');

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

  const openReplyComposer = (
    item: FeedbackItem,
    presetStatus?: Exclude<FeedbackStatus, 'open'>,
  ) => {
    const currentStatus = normalizeFeedbackStatus(item.status, item.resolved);
    const chosen: Exclude<FeedbackStatus, 'open'> =
      presetStatus ?? (currentStatus !== 'open' ? currentStatus : 'resolved');
    setReplyingItemId(item.id);
    setReplyStatus(chosen);
    setReplyText(item.adminReply ?? '');
  };

  const applyAdminResponse = async (
    item: FeedbackItem,
    nextStatus: FeedbackStatus,
    adminReply?: string,
  ) => {
    setBusyItemId(item.id);
    setAdminNotice(null);
    setAdminError(null);
    try {
      const res = await respondAdminFeedback({
        id: item.id,
        status: nextStatus,
        ...(adminReply !== undefined ? { adminReply } : {}),
      });
      if (!res.ok) {
        setAdminError(res.error || 'Không thể gửi phản hồi lúc này, vui lòng thử lại.');
        return;
      }
      const nextResolved = nextStatus !== 'open';
      const nowIso = new Date().toISOString();
      setAdminItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? {
                ...it,
                status: nextStatus,
                resolved: nextResolved,
                resolvedAt: nextResolved ? it.resolvedAt || nowIso : null,
                adminReply:
                  adminReply !== undefined ? adminReply.trim() : (it.adminReply ?? ''),
                repliedAt: nextResolved ? res.repliedAt || nowIso : null,
              }
            : it,
        ),
      );
      if (replyingItemId === item.id) {
        setReplyingItemId(null);
        setReplyText('');
      }
      if (nextResolved) {
        const statusLabel = FEEDBACK_STATUS_META[nextStatus].shortLabel;
        if ((res.notifiedPush ?? 0) > 0) {
          setAdminNotice(
            `Đã cập nhật "${statusLabel}" và gửi Push tới ${res.notifiedPush} thiết bị + Thông báo trong Chuông app của người gửi!`,
          );
        } else if (res.hasUserTarget) {
          setAdminNotice(
            `Đã cập nhật "${statusLabel}"! Người gửi chưa bật Push trên máy nên sẽ thấy phản hồi ngay trong Chuông Thông báo khi mở lại OUMate.`,
          );
        } else {
          setAdminNotice(
            `Đã cập nhật "${statusLabel}"! Người gửi ẩn danh sẽ thấy phản hồi trong Chuông Thông báo khi mở lại OUMate trên thiết bị cũ.`,
          );
        }
      } else {
        setAdminNotice('Đã mở lại góp ý về trạng thái Chưa xử lý.');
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
        if (replyingItemId === id) setReplyingItemId(null);
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const unresolvedCount = adminItems.filter(
    (it) => normalizeFeedbackStatus(it.status, it.resolved) === 'open',
  ).length;
  const visibleAdminItems = adminItems.filter((it) => {
    const st = normalizeFeedbackStatus(it.status, it.resolved);
    if (adminFilter === 'open') return st === 'open';
    if (adminFilter === 'resolved') return st !== 'open';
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
                    ['resolved', `Đã phản hồi (${adminItems.length - unresolvedCount})`],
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
                <div className="space-y-2.5 max-h-[34rem] overflow-y-auto pr-0.5">
                  {visibleAdminItems.map((item) => {
                    const meta = FEEDBACK_CATEGORY_META[item.category];
                    const itemStatus = normalizeFeedbackStatus(item.status, item.resolved);
                    const statusMeta = FEEDBACK_STATUS_META[itemStatus];
                    const isBusy = busyItemId === item.id;
                    const isReplying = replyingItemId === item.id;
                    const hasAccountTarget = Boolean(item.senderUserId || item.senderEmail);
                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border space-y-2 text-xs transition ${
                          itemStatus !== 'open'
                            ? 'bg-slate-950/65 border-slate-800/80'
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
                            {itemStatus !== 'open' && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${statusMeta.badgeCls}`}
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                {statusMeta.shortLabel}
                              </span>
                            )}
                            {item.userConfirm === 'confirmed' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                Người gửi xác nhận: Đã ổn
                              </span>
                            )}
                            {item.userConfirm === 'reopened' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                <RotateCcw className="w-3 h-3 shrink-0" />
                                Người gửi báo cần xem lại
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

                        {item.userFollowUp && (
                          <div className="p-2.5 rounded-lg bg-amber-500/12 border border-amber-500/35 text-[11.5px] text-amber-200 space-y-0.5">
                            <div className="text-[10px] font-bold uppercase tracking-wide text-amber-300">
                              Phản hồi bổ sung từ người gửi
                              {item.userConfirmedAt
                                ? ` (${formatDateTimeVN(item.userConfirmedAt)})`
                                : ''}
                              :
                            </div>
                            <p className="whitespace-pre-line break-words leading-snug">
                              {item.userFollowUp}
                            </p>
                          </div>
                        )}

                        {item.adminReply && !isReplying && (
                          <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/25 text-[11.5px] text-sky-200 space-y-0.5">
                            <div className="text-[10px] font-bold uppercase tracking-wide text-sky-400">
                              Phản hồi bạn đã gửi:
                            </div>
                            <p className="whitespace-pre-line break-words leading-snug">
                              {item.adminReply}
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/70">
                          <span className="text-[11px] text-slate-400 truncate">
                            Người gửi:{' '}
                            <strong className="text-slate-200">
                              {item.senderName || item.senderEmail || 'Ẩn danh'}
                            </strong>
                            {item.senderName && item.senderEmail ? ` (${item.senderEmail})` : ''}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {itemStatus === 'open' ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void applyAdminResponse(item, 'resolved')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border bg-emerald-600/20 text-emerald-300 border-emerald-500/35 hover:bg-emerald-600/30 cursor-pointer disabled:opacity-40"
                                >
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  Đã sửa
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openReplyComposer(item, 'acknowledged')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border bg-sky-600/20 text-sky-300 border-sky-500/35 hover:bg-sky-600/30 cursor-pointer disabled:opacity-40"
                                >
                                  <Reply className="w-3 h-3 shrink-0" />
                                  Phản hồi
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openReplyComposer(item)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border bg-sky-600/15 text-sky-300 border-sky-500/30 hover:bg-sky-600/25 cursor-pointer disabled:opacity-40"
                                >
                                  <Reply className="w-3 h-3 shrink-0" />
                                  Sửa phản hồi
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void applyAdminResponse(item, 'open')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                                >
                                  <RotateCcw className="w-3 h-3 shrink-0" />
                                  Mở lại
                                </button>
                              </>
                            )}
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

                        {/* Inline Admin Reply Composer: 4 status presets + custom message */}
                        {isReplying && (
                          <div className="p-3 rounded-xl bg-slate-900 border border-sky-500/40 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="text-[11px] font-bold text-white">
                                Chọn trạng thái &amp; nhập lời nhắn gửi người dùng:
                              </span>
                              <button
                                type="button"
                                onClick={() => setReplyingItemId(null)}
                                className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                              >
                                Đóng
                              </button>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                              {(
                                [
                                  { id: 'resolved', label: 'Đã sửa', icon: CheckCircle2 },
                                  { id: 'has_feature', label: 'Đã có sẵn', icon: Sparkles },
                                  { id: 'acknowledged', label: 'Ghi nhận', icon: BookmarkCheck },
                                  { id: 'declined', label: 'Từ chối', icon: Ban },
                                ] as const
                              ).map((st) => {
                                const StIcon = st.icon;
                                const active = replyStatus === st.id;
                                return (
                                  <button
                                    key={st.id}
                                    type="button"
                                    onClick={() => setReplyStatus(st.id)}
                                    className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold border whitespace-nowrap transition cursor-pointer ${
                                      active
                                        ? `${FEEDBACK_STATUS_META[st.id].badgeCls} ring-1 ring-current`
                                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                                    }`}
                                  >
                                    <StIcon className="w-3 h-3 shrink-0" />
                                    <span>{st.label}</span>
                                  </button>
                                );
                              })}
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <label className="text-[11px] text-slate-400">
                                  Lời nhắn riêng (tùy chọn, để trống sẽ gửi câu mẫu lịch sự theo trạng thái)
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReplyText(FEEDBACK_STATUS_META[replyStatus].quickReply)
                                  }
                                  className="text-[10.5px] font-semibold text-sky-400 hover:underline cursor-pointer"
                                >
                                  Điền câu mẫu gợi ý
                                </button>
                              </div>
                              <textarea
                                rows={3}
                                maxLength={800}
                                value={replyText}
                                onChange={(e) => setReplyText(e.target.value)}
                                placeholder={FEEDBACK_STATUS_META[replyStatus].quickReply}
                                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500 resize-y leading-relaxed"
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[10.5px] text-slate-400">
                                {hasAccountTarget
                                  ? 'Kênh gửi: Push trực tiếp tới máy người dùng + Chuông Thông báo trong app.'
                                  : 'Người gửi ẩn danh: Sẽ hiện trong Chuông Thông báo khi họ mở lại OUMate.'}
                              </span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void applyAdminResponse(item, replyStatus, replyText)
                                }
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white whitespace-nowrap cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5 shrink-0" />
                                {isBusy ? 'Đang gửi...' : 'Gửi phản hồi'}
                              </button>
                            </div>
                          </div>
                        )}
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
