import { useState, type FormEvent } from 'react';
import { Bell, X } from 'lucide-react';
import type {
  DrlActivity,
  DrlActivityStatus,
  DrlEventType,
  DrlFormat,
} from '../types/models';
import {
  getOuDrlArticlesForSemester,
  OU_DRL_CAMPUSES,
  OU_DRL_EVENT_TYPES,
} from '../lib/ouDrlParser';
import { toDatetimeLocalValue } from '../lib/dateUtils';

interface DrlEventModalProps {
  semesterKey: string;
  initialStatus?: DrlActivityStatus;
  onSave: (
    activity: Omit<DrlActivity, 'id' | 'updatedAt' | 'dirty'>,
    createReminderTask: boolean,
  ) => Promise<void>;
  onClose: () => void;
}

export function DrlEventModal({
  semesterKey,
  initialStatus = 'upcoming',
  onSave,
  onClose,
}: DrlEventModalProps) {
  const [status, setStatus] = useState<DrlActivityStatus>(initialStatus);
  const [article, setArticle] = useState<number>(3);
  const semesterArticles = getOuDrlArticlesForSemester(semesterKey);
  const [eventName, setEventName] = useState('');
  const [evidenceDetail, setEvidenceDetail] = useState('Tham gia');
  const [score, setScore] = useState<number>(3);
  const [maxScore, setMaxScore] = useState<number>(3);
  const [eventType, setEventType] = useState<DrlEventType>('Chuyên đề');
  const [format, setFormat] = useState<DrlFormat>('online');
  const [campus, setCampus] = useState('Online');
  const [registerLocal, setRegisterLocal] = useState(toDatetimeLocalValue());
  const [sourceUrl, setSourceUrl] = useState('');
  const [createReminderTask, setCreateReminderTask] = useState(initialStatus === 'upcoming');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!eventName.trim()) return;
    setSaving(true);
    try {
      await onSave(
        {
          semesterKey,
          article,
          eventName: eventName.trim(),
          evidenceDetail: evidenceDetail.trim() || 'Tham gia',
          score,
          maxScore: Math.max(score, maxScore),
          status,
          eventType,
          format,
          campus: format === 'online' ? 'Online' : campus,
          registerDeadline:
            status === 'upcoming' && registerLocal
              ? new Date(registerLocal).toISOString()
              : null,
          sourceUrl: sourceUrl.trim() || undefined,
          deletedAt: null,
        },
        status === 'upcoming' && createReminderTask && Boolean(registerLocal),
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl safe-bottom">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-slate-900/95 backdrop-blur border-b border-slate-800">
          <h2 className="text-base font-bold text-white">
            Thêm hoạt động / sự kiện ĐRL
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
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['upcoming', 'Sắp mở (Săn slot)'],
                ['earned', 'Đã tham gia (+ĐRL)'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  setStatus(val);
                  setCreateReminderTask(val === 'upcoming');
                }}
                className={`py-2 px-2.5 rounded-xl text-[11.5px] sm:text-xs font-semibold border whitespace-nowrap transition cursor-pointer ${
                  status === val
                    ? 'bg-violet-500/20 border-violet-500/50 text-violet-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Tên sự kiện / hoạt động *
            </label>
            <input
              type="text"
              required
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              placeholder='VD: Chuyên đề "Ứng dụng AI trong quản trị hệ thống"'
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Thuộc Điều (Quy chế OU)
              </label>
              <select
                value={article}
                onChange={(e) => setArticle(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              >
                {semesterArticles.map((a) => (
                  <option key={a.article} value={a.article}>
                    {a.shortTitle} ({a.maxScore}đ)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Loại hoạt động
              </label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as DrlEventType)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              >
                {OU_DRL_EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Điểm cộng
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="20"
                value={score}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setScore(v);
                  if (v > maxScore) setMaxScore(v);
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Hình thức
              </label>
              <select
                value={format}
                onChange={(e) => {
                  const f = e.target.value as DrlFormat;
                  setFormat(f);
                  if (f === 'online') setCampus('Online');
                  else if (campus === 'Online') setCampus('Nhà Bè');
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              >
                <option value="online">Online</option>
                <option value="offline">Offline</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Cơ sở
              </label>
              <select
                value={campus}
                disabled={format === 'online'}
                onChange={(e) => setCampus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white disabled:opacity-50"
              >
                {OU_DRL_CAMPUSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {status === 'upcoming' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Thời gian mở cổng / hạn đăng ký
                </label>
                <input
                  type="datetime-local"
                  value={registerLocal}
                  onChange={(e) => setRegisterLocal(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createReminderTask}
                  onChange={(e) => setCreateReminderTask(e.target.checked)}
                  className="rounded accent-amber-500"
                />
                <Bell className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Tự động tạo lịch nhắc qua <strong>Push Notification trên App</strong> để kịp săn slot ĐRL
                </span>
              </label>
            </>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Chi tiết minh chứng
              </label>
              <input
                type="text"
                value={evidenceDetail}
                onChange={(e) => setEvidenceDetail(e.target.value)}
                placeholder="VD: Tham gia / Đúng từ 30/40 câu trở lên"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Link đăng ký / bài Facebook (tùy chọn)
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://renluyensv.ou.edu.vn/..."
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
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
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Đang lưu...' : 'Lưu sự kiện ĐRL'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
