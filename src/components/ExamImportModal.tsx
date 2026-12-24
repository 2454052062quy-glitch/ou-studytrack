import { useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import {
  parseOuExamExcelFile,
  type ExamRecord,
  type ParsedExamResult,
} from '../lib/ouExamParser';

interface ExamImportModalProps {
  open: boolean;
  onConfirmExams: (exams: ExamRecord[], createReminderTasks: boolean) => Promise<void> | void;
  onClose: () => void;
}

export function ExamImportModal({
  open,
  onConfirmExams,
  onClose,
}: ExamImportModalProps) {
  const [mode, setMode] = useState<'excel' | 'manual'>('excel');
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedExamResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createTasks, setCreateTasks] = useState(true);
  const [saving, setSaving] = useState(false);

  // Manual form state
  const [mCode, setMCode] = useState('');
  const [mName, setMName] = useState('');
  const [mType, setMType] = useState('Thi kết thúc môn');
  const [mDate, setMDate] = useState('');
  const [mTime, setMTime] = useState('07:30');
  const [mRoom, setMRoom] = useState('');
  const [mNote, setMNote] = useState('');

  if (!open) return null;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setError(null);
    setFileName(file.name);
    try {
      const parsed = await parseOuExamExcelFile(file);
      if (parsed.exams.length === 0) {
        setError(
          parsed.warnings[0] ||
            'Không tìm thấy lịch thi hợp lệ trong file. Hãy xuất từ mục "Xem lịch thi" trên tienichsv.ou.edu.vn.',
        );
        setPreview(null);
      } else {
        setPreview(parsed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đọc được file Excel.');
      setPreview(null);
    } finally {
      input.value = '';
    }
  };

  const handleConfirmExcel = async () => {
    if (!preview || preview.exams.length === 0) return;
    setSaving(true);
    try {
      await onConfirmExams(preview.exams, createTasks);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!mName.trim() || !mDate) return;
    setSaving(true);
    try {
      const code = mCode.trim().toUpperCase() || 'EXAM';
      const time = mTime || '07:30';
      const exam: ExamRecord = {
        id: `exam-${code}-${mDate}-${time.replace(':', '')}-manual`,
        examType: mType.trim() || 'Thi kết thúc môn',
        courseCode: code,
        courseName: mName.trim(),
        groupCode: '',
        examDate: mDate,
        startTime: time,
        startAt: `${mDate}T${time}:00+07:00`,
        room: mRoom.trim(),
        location: '',
        note: mNote.trim(),
        isBanned: false,
      };
      await onConfirmExams([exam], createTasks);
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
        className="w-full sm:max-w-xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-4 bg-slate-900 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="w-5 h-5 text-rose-400" />
            <h2 className="text-base font-bold text-white">Nhập Lịch thi OU</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="shrink-0 px-5 pt-3">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => setMode('excel')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === 'excel'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Import Excel Lịch thi
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === 'manual'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm lịch thi tay
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {mode === 'excel' ? (
            <>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1">
                <div className="font-semibold text-rose-400">Cách lấy file Lịch thi từ trường OU:</div>
                <p className="text-slate-400 leading-relaxed">
                  Vào <code className="text-slate-200">tienichsv.ou.edu.vn</code> →{' '}
                  <strong>Xem lịch thi</strong> → bấm <strong>Xuất Excel</strong> rồi chọn file{' '}
                  <code className="text-slate-200">.xlsx</code> ở bên dưới. OUMate tự xử lý lỗi đảo ngày/tháng Excel của trường!
                </p>
              </div>

              <label className="relative flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-slate-700 hover:border-rose-500/60 bg-slate-950/60 cursor-pointer transition">
                <Upload className="w-7 h-7 text-rose-400" />
                <div className="text-sm font-medium text-slate-200 text-center">
                  {fileName ?? 'Nhấn để chọn file Excel Lịch thi (.xlsx)'}
                </div>
                <p className="text-xs text-slate-500 text-center">
                  Xử lý 100% cục bộ trên máy — hoạt động cả khi Offline
                </p>
                <input
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              {error && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {preview && preview.exams.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    Đã đọc chính xác {preview.exams.length} môn thi:
                  </div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                    {preview.exams.map((ex) => {
                      const [y, m, d] = ex.examDate.split('-');
                      return (
                        <div
                          key={ex.id}
                          className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">
                              {ex.courseName}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              <span className="font-mono text-rose-300">{ex.courseCode}</span> • Phòng{' '}
                              <strong className="text-slate-200">{ex.room || '—'}</strong>
                            </div>
                          </div>
                          <div className="text-right font-mono shrink-0">
                            <div className="font-bold text-rose-300">
                              {d}/{m}/{y}
                            </div>
                            <div className="text-[11px] text-slate-400">{ex.startTime}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={createTasks}
                  onChange={(e) => setCreateTasks(e.target.checked)}
                  className="mt-0.5 rounded accent-rose-600"
                />
                <span>
                  Tự động tạo lịch nhắc Push trên App (nhắc trước 7 ngày, 3 ngày, 24h &amp; 2h, hiện màu đỏ dịu trên Deadlines)
                </span>
              </label>
            </>
          ) : (
            <form id="manual-exam-form" onSubmit={handleManualSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Tên môn thi *</label>
                  <input
                    type="text"
                    required
                    value={mName}
                    onChange={(e) => setMName(e.target.value)}
                    placeholder="VD: Phân tích dữ liệu"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Mã môn</label>
                  <input
                    type="text"
                    value={mCode}
                    onChange={(e) => setMCode(e.target.value)}
                    placeholder="VD: ITEC2303"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs text-slate-300 mb-1">Ngày thi *</label>
                  <input
                    type="date"
                    required
                    value={mDate}
                    onChange={(e) => setMDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs text-slate-300 mb-1">Giờ thi *</label>
                  <input
                    type="time"
                    required
                    value={mTime}
                    onChange={(e) => setMTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Phòng thi</label>
                  <input
                    type="text"
                    value={mRoom}
                    onChange={(e) => setMRoom(e.target.value)}
                    placeholder="VD: NB.C203"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Kỳ thi</label>
                  <input
                    type="text"
                    value={mType}
                    onChange={(e) => setMType(e.target.value)}
                    placeholder="Thi kết thúc môn / Giữa kỳ"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">Ghi chú (hình thức thi, SBD...)</label>
                <input
                  type="text"
                  value={mNote}
                  onChange={(e) => setMNote(e.target.value)}
                  placeholder="VD: Trắc nghiệm + Tự luận, được mang tài liệu giấy"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createTasks}
                  onChange={(e) => setCreateTasks(e.target.checked)}
                  className="mt-0.5 rounded accent-rose-600"
                />
                <span>Tự tạo lịch nhắc thi qua Push App (trước 7 ngày, 3 ngày, 24h &amp; 2h)</span>
              </label>
            </form>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 flex justify-end gap-2.5 px-5 py-3.5 border-t border-slate-800 bg-slate-900 safe-bottom">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
          >
            Hủy
          </button>
          {mode === 'excel' ? (
            <button
              type="button"
              disabled={!preview || preview.exams.length === 0 || saving}
              onClick={() => void handleConfirmExcel()}
              className="px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 cursor-pointer"
            >
              {saving ? 'Đang lưu...' : `Lưu ${preview?.exams.length ?? 0} môn thi`}
            </button>
          ) : (
            <button
              type="submit"
              form="manual-exam-form"
              disabled={saving}
              className="px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 cursor-pointer"
            >
              {saving ? 'Đang lưu...' : 'Lưu lịch thi'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
