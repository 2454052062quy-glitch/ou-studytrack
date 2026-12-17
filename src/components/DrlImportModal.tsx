import { useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import type { ParsedDrlResult } from '../types/models';
import {
  buildCommonOuSemesterKeys,
  formatOuSemesterLabel,
  normalizeOuSemesterKey,
  parseOuDrlPdfFile,
  parseOuDrlText,
  rekeyDrlActivities,
} from '../lib/ouDrlParser';

interface DrlImportModalProps {
  defaultSemesterKey: string;
  onConfirm: (result: ParsedDrlResult) => Promise<void>;
  onClose: () => void;
}

export function DrlImportModal({
  defaultSemesterKey,
  onConfirm,
  onClose,
}: DrlImportModalProps) {
  const initialSem = normalizeOuSemesterKey(defaultSemesterKey || '20261');
  const commonSemesters = buildCommonOuSemesterKeys(initialSem);

  const [mode, setMode] = useState<'pdf' | 'paste'>('pdf');
  const [semesterKey, setSemesterKey] = useState(initialSem);
  const [customSemMode, setCustomSemMode] = useState(
    !commonSemesters.includes(initialSem),
  );
  const [fileName, setFileName] = useState<string | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [preview, setPreview] = useState<ParsedDrlResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handlePdfUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setLoading(true);
    setError(null);
    try {
      const parsed = await parseOuDrlPdfFile(file, semesterKey);
      if (parsed.activities.length === 0) {
        setError(
          'Không tìm thấy hoạt động ĐRL nào trong file PDF. Hãy đảm bảo đây là file "In Kết Quả Rèn Luyện" xuất từ renluyensv.ou.edu.vn (hoặc thử tab Copy–Paste).',
        );
        setPreview(null);
      } else {
        setPreview(parsed);
      }
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Lỗi đọc file PDF.');
    } finally {
      setLoading(false);
    }
  };

  const handleParsePaste = () => {
    setError(null);
    if (!pastedText.trim()) {
      setError('Hãy dán nội dung bảng kết quả từ renluyensv.ou.edu.vn vào ô trên.');
      return;
    }
    const parsed = parseOuDrlText(pastedText, semesterKey);
    if (parsed.activities.length === 0) {
      setError(
        'Chưa nhận diện được dòng minh chứng (cần có dòng "Điều X: ..." và các dòng số thứ tự "1 Tham gia 2").',
      );
      setPreview(null);
    } else {
      setPreview(parsed);
    }
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setSaving(true);
    try {
      const normalizedSem = normalizeOuSemesterKey(semesterKey);
      const rekeyedActivities = rekeyDrlActivities(preview.activities, normalizedSem);
      await onConfirm({
        ...preview,
        semesterKey: normalizedSem,
        activities: rekeyedActivities,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl safe-bottom">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-slate-900/95 backdrop-blur border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-violet-400" />
            <h2 className="text-base font-bold text-white">
              Nhập kết quả từ renluyensv.ou.edu.vn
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('pdf');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  mode === 'pdf'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Tải file PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('paste');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  mode === 'paste'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Copy–Paste văn bản
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="text-slate-400">Học kỳ:</label>
              <select
                value={customSemMode ? '__custom__' : semesterKey}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setCustomSemMode(true);
                  } else {
                    setCustomSemMode(false);
                    setSemesterKey(e.target.value);
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-medium text-white"
              >
                {commonSemesters.map((k) => (
                  <option key={k} value={k}>
                    {formatOuSemesterLabel(k)}
                  </option>
                ))}
                <option value="__custom__">Nhập mã kỳ khác (VD: 253)...</option>
              </select>
              {customSemMode && (
                <input
                  type="text"
                  value={semesterKey}
                  onChange={(e) => setSemesterKey(e.target.value.trim())}
                  placeholder="VD: 253 hoặc 20253"
                  className="w-28 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                />
              )}
            </div>
          </div>

          {mode === 'pdf' ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
                Trên <code className="text-slate-200">renluyensv.ou.edu.vn</code> -&gt; mở <strong>Xem kết quả rèn luyện</strong> -&gt; bấm <strong>In</strong> (lưu dạng PDF) rồi thả file PDF vào đây. Đọc 100% cục bộ trên máy.
              </div>
              <label className="relative flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-slate-700 hover:border-violet-500/60 bg-slate-950/60 cursor-pointer transition">
                <Upload className="w-7 h-7 text-violet-400" />
                <div className="text-sm font-medium text-slate-200 text-center">
                  {loading
                    ? 'Đang trích xuất minh chứng từ PDF...'
                    : fileName ?? 'Nhấn để chọn file PDF "In Kết Quả Rèn Luyện"'}
                </div>
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={handlePdfUpload}
                  className="sr-only"
                />
              </label>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-400">
                Bôi đen bảng kết quả trên <code className="text-slate-200">renluyensv.ou.edu.vn</code> (từ dòng <code className="text-slate-200">Điều 2:...</code> đến hết bảng) rồi dán vào ô dưới đây:
              </p>
              <textarea
                rows={7}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={'Điều 2: Trách nhiệm, tinh thần và thái độ trong học tập 4 20\nCuộc thi: "..." 7\n1 Tham gia 2'}
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-violet-500/50"
              />
              <button
                type="button"
                onClick={handleParsePaste}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white cursor-pointer"
              >
                Phân tích văn bản
              </button>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {preview && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200">
                <span>
                  Đọc được <strong>{preview.activities.length} minh chứng</strong> thuộc{' '}
                  <strong>{preview.articles.length} Điều</strong>
                </span>
                <span className="font-bold text-sm text-emerald-300">
                  Tổng: +{preview.totalScore} điểm
                </span>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {preview.activities.map((a) => (
                  <div
                    key={a.id}
                    className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 font-semibold text-[10px]">
                          Điều {a.article}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                          {a.eventType}
                        </span>
                      </div>
                      <div className="font-medium text-slate-100">{a.eventName}</div>
                      <div className="text-[11px] text-slate-400">{a.evidenceDetail}</div>
                    </div>
                    <span className="font-mono font-bold text-emerald-400 shrink-0">
                      +{a.score}/{a.maxScore}
                    </span>
                  </div>
                ))}
              </div>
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
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-40 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Đang lưu...' : `Lưu ${preview?.activities.length ?? 0} minh chứng`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
