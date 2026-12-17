import { useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type { ParsedTranscriptResult } from '../types/models';
import {
  computeGpaAnalytics,
  parseOuTranscriptExcelFile,
} from '../lib/ouTranscriptParser';

interface TranscriptImportModalProps {
  onConfirm: (result: ParsedTranscriptResult) => Promise<void>;
  onClose: () => void;
}

export function TranscriptImportModal({
  onConfirm,
  onClose,
}: TranscriptImportModalProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedTranscriptResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setError(null);
    try {
      const parsed = await parseOuTranscriptExcelFile(file);
      if (parsed.grades.length === 0) {
        setError('Không tìm thấy môn học nào trong file Excel này.');
        setPreview(null);
        return;
      }
      setPreview(parsed);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Không đọc được file bảng điểm .xlsx.');
    }
  };

  const stats = preview
    ? computeGpaAnalytics(preview.grades, preview.semesters)
    : null;

  const handleConfirm = async () => {
    if (!preview) return;
    setSaving(true);
    try {
      await onConfirm(preview);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl safe-bottom">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-slate-900/95 backdrop-blur border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-sky-400" />
            <h2 className="text-base font-bold text-white">
              Import Bảng điểm OU (.xlsx)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1">
            <div className="font-semibold text-sky-400">Cách lấy file bảng điểm chuẩn OU:</div>
            <p className="text-slate-400">
              1. Đăng nhập <code className="text-slate-200">tienichsv.ou.edu.vn</code> -&gt; vào mục <strong>Xem điểm</strong> -&gt; bấm <strong>Xuất Excel</strong>.
            </p>
            <p className="text-slate-400">
              2. Thả file <code className="text-slate-200">.xlsx</code> vào bên dưới. App tự loại trừ GDQP (<code className="text-slate-200">DEDU*</code>), GDTC (<code className="text-slate-200">PEDU*</code>), BHYT, Bảo lưu (<code className="text-slate-200">M</code>) và lấy luôn lịch sử <strong>Điểm rèn luyện</strong> các kỳ!
            </p>
          </div>

          <label className="relative flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-slate-700 hover:border-sky-500/60 bg-slate-950/60 cursor-pointer transition">
            <Upload className="w-7 h-7 text-sky-400" />
            <div className="text-sm font-medium text-slate-200 text-center">
              {fileName ?? 'Nhấn để chọn file Bảng điểm (.xlsx) từ tienichsv.ou.edu.vn'}
            </div>
            <p className="text-xs text-slate-500 text-center">
              Xử lý 100% riêng tư ngay tại trình duyệt (hoạt động cả khi Offline)
            </p>
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {preview && stats && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">GPA tích lũy (4)</div>
                  <div className="text-xl font-bold text-emerald-400 mt-0.5">
                    {stats.gpa4.toFixed(2)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Tín chỉ tích lũy</div>
                  <div className="text-xl font-bold text-sky-400 mt-0.5">
                    {stats.accumulatedCredits}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Đang học</div>
                  <div className="text-xl font-bold text-cyan-400 mt-0.5">
                    {stats.inProgressCredits} TC
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Xếp loại</div>
                  <div className="text-lg font-bold text-white mt-0.5">
                    {stats.academicRank}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200">
                Đọc thành công <strong>{preview.grades.length} môn</strong> qua{' '}
                <strong>{preview.semesters.length} học kỳ</strong>
                {stats.latestCumDrl !== null
                  ? ` • Tự động lấy luôn ĐRL tích lũy: ${stats.latestCumDrl} điểm!`
                  : '.'}
              </div>

              {preview.skippedRows.length > 0 && (
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400">
                  Đã bỏ qua {preview.skippedRows.length} dòng không phải môn học (
                  {preview.skippedRows.map((r) => r.courseCode).join(', ')}).
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={!preview || saving}
              onClick={handleConfirm}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-40 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Đang lưu...' : 'Lưu Bảng điểm & Phân tích'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
