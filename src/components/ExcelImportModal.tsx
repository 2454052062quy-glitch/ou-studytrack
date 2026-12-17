import { useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  Sparkles,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import type {
  CampusPresetId,
  CustomCampus,
  CustomScheduleHours,
  ParsedOuExcelResult,
} from '../types/models';
import { CAMPUS_PRESETS } from '../lib/campusPresets';
import { parseOuExcelFile, parseOuScheduleRows } from '../lib/ouExcelParser';
import { SAMPLE_OU_TKB_ROWS } from '../lib/sampleOuData';
import { formatDateShortVN, formatTimeHHMM } from '../lib/dateUtils';

interface ExcelImportModalProps {
  defaultPreset: CampusPresetId;
  customHours: CustomScheduleHours;
  customCampuses?: CustomCampus[];
  onConfirmImport: (result: ParsedOuExcelResult, preset: CampusPresetId) => Promise<void>;
  onClose: () => void;
}

export function ExcelImportModal({
  defaultPreset,
  customHours,
  customCampuses = [],
  onConfirmImport,
  onClose,
}: ExcelImportModalProps) {
  const [preset, setPreset] = useState<CampusPresetId>(defaultPreset);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSampleMode, setIsSampleMode] = useState(false);
  const [preview, setPreview] = useState<ParsedOuExcelResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const reparse = async (
    nextPreset: CampusPresetId,
    file: File | null,
    sample: boolean,
  ) => {
    setError(null);
    try {
      if (sample) {
        const result = parseOuScheduleRows(SAMPLE_OU_TKB_ROWS, {
          campusPreset: nextPreset,
          customHours,
          customCampuses,
        });
        setPreview(result);
      } else if (file) {
        const result = await parseOuExcelFile(file, {
          campusPreset: nextPreset,
          customHours,
          customCampuses,
        });
        setPreview(result);
      }
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Không đọc được file Excel .xlsx.');
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setIsSampleMode(false);
    await reparse(preset, file, false);
  };

  const handlePresetChange = async (nextPreset: CampusPresetId) => {
    setPreset(nextPreset);
    if (selectedFile || isSampleMode) {
      await reparse(nextPreset, selectedFile, isSampleMode);
    }
  };

  const handleLoadSample = async () => {
    setSelectedFile(null);
    setIsSampleMode(true);
    await reparse(preset, null, true);
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setImporting(true);
    try {
      await onConfirmImport(preview, preset);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl safe-bottom">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-slate-900/95 backdrop-blur border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-bold text-white">Import TKB Excel OU (.xlsx)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Step 1: Campus Time Preset */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              1. Chọn cơ sở áp dụng khung giờ tiết học
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(['nha_be', 'ly_thuong_kiet'] as const).map((id) => {
                const p = CAMPUS_PRESETS[id];
                const active = preset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handlePresetChange(id)}
                    className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 border-sky-500/50 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-semibold">{p.shortName}</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Sáng: {p.morningSummary}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Chiều: {p.afternoonSummary}
                    </div>
                  </button>
                );
              })}

              {customCampuses.map((c) => {
                const active = preset === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handlePresetChange(c.id)}
                    className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 border-sky-500/50 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-semibold">{c.name}</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Sáng: {c.morningStart} – {c.morningEnd}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Chiều: {c.afternoonStart} – {c.afternoonEnd}
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => handlePresetChange('custom')}
                className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                  preset === 'custom'
                    ? 'bg-sky-500/15 border-sky-500/50 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="text-sm font-semibold">Tùy chỉnh</div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Sáng: {customHours.morningStart} – {customHours.morningEnd}
                </div>
                <div className="text-[11px] text-slate-400">
                  Chiều: {customHours.afternoonStart} – {customHours.afternoonEnd}
                </div>
              </button>
            </div>
          </div>

          {/* Step 2: Upload .xlsx */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                2. Chọn file TKB xuất từ cổng OU (.xlsx)
              </label>
              <button
                type="button"
                onClick={handleLoadSample}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Nạp dữ liệu mẫu HK 20261
              </button>
            </div>

            <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-slate-700 hover:border-sky-500/60 bg-slate-950/60 cursor-pointer transition">
              <Upload className="w-7 h-7 text-sky-400" />
              <div className="text-sm font-medium text-slate-200 text-center">
                {selectedFile
                  ? selectedFile.name
                  : isSampleMode
                    ? 'Đang xem trước dữ liệu mẫu HK 20261 (OU)'
                    : 'Nhấn để chọn file TKB (.xlsx) xuất từ tienichsv.ou.edu.vn'}
              </div>
              <p className="text-xs text-slate-500 text-center">
                Xử lý 100% cục bộ trên máy (hoạt động cả khi Offline)
              </p>
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-sm text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Step 3: Preview */}
          {preview && (
            <div className="space-y-4 pt-2 border-t border-slate-800">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-xs text-slate-400">Số môn học</div>
                  <div className="text-xl font-bold text-white mt-0.5">
                    {preview.courses.length}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-xs text-slate-400">Tổng số buổi</div>
                  <div className="text-xl font-bold text-sky-400 mt-0.5">
                    {preview.sessions.length}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-xs text-slate-400">Học kỳ</div>
                  <div className="text-xl font-bold text-emerald-400 mt-0.5">
                    {preview.semesterKey}
                  </div>
                </div>
              </div>

              {preview.skippedRows.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
                  <div className="font-semibold mb-1">
                    Đã tự động bỏ qua {preview.skippedRows.length} dòng không phải lịch học:
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 text-amber-300/90">
                    {preview.skippedRows.map((row) => (
                      <li key={row.rowNumber}>
                        Dòng {row.rowNumber}: <strong>{row.courseCode}</strong> ({row.courseName}) — {row.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <div className="text-xs font-semibold text-slate-400 mb-2">
                  Danh sách môn & phân bổ Online / Offline
                </div>
                <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                  {preview.courses.map((c) => (
                    <div
                      key={c.courseCode}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800/80 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-100 truncate">
                          {c.courseName}
                        </div>
                        <div className="text-slate-400">
                          {c.courseCode} • GV: {c.lecturer} • {c.credits} TC
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {c.onlineSessions > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300">
                            <Wifi className="w-3 h-3" /> {c.onlineSessions}
                          </span>
                        )}
                        {c.offlineSessions > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300">
                            <Building2 className="w-3 h-3" /> {c.offlineSessions}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-400 mb-2">
                  Kiểm tra khung giờ mẫu (4 buổi đầu tiên)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {preview.sessions.slice(0, 4).map((s) => (
                    <div
                      key={s.id}
                      className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs flex items-center justify-between"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-medium text-slate-200 truncate">
                          {s.courseName}
                        </div>
                        <div className="text-slate-400">
                          Thứ {s.dayOfWeek} ({formatDateShortVN(s.date)}) • {s.room}
                        </div>
                      </div>
                      <div className="font-mono font-semibold text-sky-300 shrink-0">
                        {formatTimeHHMM(s.startAt)}–{formatTimeHHMM(s.endAt)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Footer actions */}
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
              disabled={!preview || importing}
              onClick={handleConfirm}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {importing
                ? 'Đang nhập...'
                : `Nhập ${preview?.sessions.length ?? 0} buổi học & Chờ sync GCal`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
