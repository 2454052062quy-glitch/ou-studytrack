import { useState, type FormEvent } from 'react';
import { ExternalLink, Link2, Trash2, X } from 'lucide-react';

interface CourseLinkModalProps {
  courseCode: string;
  courseName: string;
  currentUrl: string;
  defaultLmsUrl: string;
  onSave: (courseCode: string, url: string) => Promise<void>;
  onClose: () => void;
}

export function CourseLinkModal({
  courseCode,
  courseName,
  currentUrl,
  defaultLmsUrl,
  onSave,
  onClose,
}: CourseLinkModalProps) {
  const [url, setUrl] = useState(currentUrl);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (trimmed) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          setError('Link phải bắt đầu bằng https:// hoặc http://');
          return;
        }
      } catch {
        setError('Đường dẫn chưa đúng định dạng URL (vd: https://meet.google.com/xxx-xxxx-xxx)');
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(courseCode, trimmed);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden safe-bottom">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Link2 className="w-5 h-5 text-cyan-400" />
            <h2 className="text-base font-bold text-white">Gắn link lớp Online</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
            <div className="text-xs font-mono font-semibold text-cyan-400">{courseCode}</div>
            <div className="text-sm font-semibold text-white mt-0.5">{courseName}</div>
            <p className="text-[11px] text-slate-400 mt-1">
              Lưu 1 lần — mọi buổi học Online của môn này trên <strong>Lịch học</strong> và <strong>Hôm nay</strong> sẽ tự gắn nút vào lớp trực tiếp.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Đường dẫn lớp học (Google Meet / MS Teams / Zoom / LMS)
            </label>
            <input
              type="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setError(null);
              }}
              placeholder="https://meet.google.com/... hoặc https://lms.ou.edu.vn/261/course/..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
            {error && <p className="text-xs text-rose-400 mt-1.5">{error}</p>}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Chưa có link Meet riêng?</span>
            <button
              type="button"
              onClick={() => setUrl(defaultLmsUrl)}
              className="inline-flex items-center gap-1 text-sky-400 hover:underline font-medium cursor-pointer"
            >
              Dùng link LMS OU <ExternalLink className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            {currentUrl ? (
              <button
                type="button"
                onClick={async () => {
                  setSaving(true);
                  await onSave(courseCode, '');
                  setSaving(false);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-400 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa link riêng
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Đang lưu...' : 'Lưu link lớp'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
