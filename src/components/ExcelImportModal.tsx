import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  ShieldCheck,
  Sparkles,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import type {
  CampusPresetId,
  ClassSession,
  CustomCampus,
  CustomScheduleHours,
  ParsedOuExcelResult,
} from '../types/models';
import { CAMPUS_PRESETS } from '../lib/campusPresets';
import {
  parseOuScheduleRows,
  planScheduleMerge,
} from '../lib/ouExcelParser';
import { SAMPLE_OU_TKB_ROWS } from '../lib/sampleOuData';
import { formatDateShortVN, formatTimeHHMM } from '../lib/dateUtils';

interface ExcelImportModalProps {
  existingSessions: ClassSession[];
  defaultPreset: CampusPresetId;
  customHours: CustomScheduleHours;
  customCampuses?: CustomCampus[];
  onConfirmImport: (
    result: ParsedOuExcelResult,
    preset: CampusPresetId,
    mode: 'merge' | 'replace_semester',
  ) => Promise<void>;
  onPreviewSample: (result: ParsedOuExcelResult, preset: CampusPresetId) => void;
  onClose: () => void;
}

const SEMESTER_CHOICES = [
  { key: '20253', label: 'HK3 2025–2026 (20253)' },
  { key: '20261', label: 'HK1 2026–2027 (20261)' },
  { key: '20262', label: 'HK2 2026–2027 (20262)' },
  { key: '20263', label: 'HK3 2026–2027 (20263)' },
  { key: '20271', label: 'HK1 2027–2028 (20271)' },
  { key: '20272', label: 'HK2 2027–2028 (20272)' },
];

export function ExcelImportModal({
  existingSessions,
  defaultPreset,
  customHours,
  customCampuses = [],
  onConfirmImport,
  onPreviewSample,
  onClose,
}: ExcelImportModalProps) {
  const [preset, setPreset] = useState<CampusPresetId>(defaultPreset);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawRows, setRawRows] = useState<unknown[][] | null>(null);
  const [isSampleMode, setIsSampleMode] = useState(false);
  const [groupOverrides, setGroupOverrides] = useState<Record<string, string>>({});
  const [importMode, setImportMode] = useState<'merge' | 'replace_semester'>('merge');
  const [confirmReplaceChecked, setConfirmReplaceChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const parseReqRef = useRef(0);
  const importingRef = useRef(false);

  const preview = useMemo<ParsedOuExcelResult | null>(() => {
    if (!rawRows) return null;
    try {
      return parseOuScheduleRows(rawRows, {
        campusPreset: preset,
        customHours,
        customCampuses,
        groupSemesterOverrides: groupOverrides,
      });
    } catch {
      return null;
    }
  }, [rawRows, preset, customHours, customCampuses, groupOverrides]);

  const schedulePlan = useMemo(() => {
    if (!preview || preview.sessions.length === 0 || isSampleMode) return null;
    return planScheduleMerge(existingSessions, preview.sessions, importMode);
  }, [existingSessions, preview, importMode, isSampleMode]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    const reqId = ++parseReqRef.current;
    setFileName(file.name);
    setIsSampleMode(false);
    setGroupOverrides({});
    setImportMode('merge');
    setConfirmReplaceChecked(false);
    setError(null);

    try {
      const { readSheet } = await import('read-excel-file/browser');
      const rows = (await readSheet(file)) as unknown[][];
      if (reqId !== parseReqRef.current) return; // Ignore stale async parse!

      // Validate rows immediately to surface structural errors
      const check = parseOuScheduleRows(rows, {
        campusPreset: preset,
        customHours,
        customCampuses,
      });
      setRawRows(rows);
      if (check.sessions.length === 0) {
        setError(
          'Không đọc được buổi học hợp lệ nào từ file này. Hãy kiểm tra lại cột Thời gian / Thứ / Tiết trong file Excel.',
        );
      }
    } catch (err) {
      if (reqId !== parseReqRef.current) return;
      setRawRows(null);
      setError(err instanceof Error ? err.message : 'Không đọc được file Excel .xlsx.');
    } finally {
      input.value = '';
    }
  };

  const handleLoadSample = () => {
    parseReqRef.current += 1;
    setFileName(null);
    setIsSampleMode(true);
    setGroupOverrides({});
    setImportMode('merge');
    setConfirmReplaceChecked(false);
    setError(null);
    setRawRows(SAMPLE_OU_TKB_ROWS);
  };

  const hasValidSessions = Boolean(preview && preview.sessions.length > 0);
  const canReplaceSemester = Boolean(
    preview && hasValidSessions && !preview.hasRowErrors && !isSampleMode,
  );
  const needsReplaceConfirm =
    !isSampleMode &&
    importMode === 'replace_semester' &&
    Boolean(schedulePlan && schedulePlan.removedSessions.length > 0);

  const canConfirm =
    hasValidSessions &&
    !importing &&
    (!needsReplaceConfirm || confirmReplaceChecked);

  const handleConfirm = async () => {
    if (!canConfirm || !preview || preview.sessions.length === 0 || importingRef.current) {
      return;
    }

    // T05: Sample mode opens a safe non-destructive in-memory preview without overwriting user's real schedule!
    if (isSampleMode) {
      onPreviewSample(preview, preset);
      onClose();
      return;
    }

    importingRef.current = true;
    setImporting(true);
    try {
      const safeMode = canReplaceSemester ? importMode : 'merge';
      await onConfirmImport(preview, preset, safeMode);
      onClose();
    } finally {
      importingRef.current = false;
      setImporting(false);
    }
  };

  const semesterGroups = preview?.semesterGroups ?? [];
  const hasMultiSemesters = semesterGroups.length > 1;
  const hasJanAmbiguity = semesterGroups.some((g) => g.isJanuaryAmbiguous);

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-5 py-4 bg-slate-900/95 backdrop-blur border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-bold text-white">Import TKB Excel OU (.xlsx)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại nhập TKB"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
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
                    onClick={() => setPreset(id)}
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
                    onClick={() => setPreset(c.id)}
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
                onClick={() => setPreset('custom')}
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
            <div className="flex items-center justify-between gap-2 mb-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                2. Chọn file TKB xuất từ cổng OU (.xlsx)
              </label>
              <button
                type="button"
                onClick={handleLoadSample}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Xem thử TKB mẫu HK 20261
              </button>
            </div>

            <label className="flex flex-col items-center justify-center gap-2 p-5 rounded-2xl border-2 border-dashed border-slate-700 hover:border-sky-500/60 bg-slate-950/60 cursor-pointer transition">
              <Upload className="w-6 h-6 text-sky-400" />
              <div className="text-sm font-medium text-slate-200 text-center">
                {fileName
                  ? fileName
                  : isSampleMode
                    ? 'Đang xem thử dữ liệu mẫu HK 20261 (không ghi đè lịch thật)'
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

            <details className="mt-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 overflow-hidden">
              <summary className="px-3.5 py-2.5 font-semibold text-sky-400 hover:bg-slate-900/70 cursor-pointer select-none">
                Chưa biết cách xuất file Excel? Xem ảnh hướng dẫn từng bước
              </summary>
              <div className="px-3.5 pb-3 pt-1 space-y-2 border-t border-slate-800/80">
                <p className="text-slate-400 leading-relaxed">
                  Vào{' '}
                  <a
                    href="https://tienichsv.ou.edu.vn/#/tkb-hocky"
                    target="_blank"
                    rel="noreferrer"
                    className="text-sky-400 hover:underline font-mono font-semibold"
                  >
                    tienichsv.ou.edu.vn/#/tkb-hocky
                  </a>{' '}
                  → <strong>Thời khóa biểu dạng học kỳ</strong> (1) → chọn{' '}
                  <strong>Thời khóa biểu cá nhân</strong> (2) → bấm <strong>Xuất Excel</strong> (3).
                  Nếu dùng điện thoại chưa thấy nút Xuất Excel, hãy bật <em>Trang web cho máy tính (Desktop Site)</em>.
                </p>
                <img
                  src="/guides/guide-tkb-export.jpg"
                  alt="Hướng dẫn xuất Excel TKB trên tienichsv.ou.edu.vn"
                  loading="lazy"
                  className="w-full h-auto rounded-lg border border-slate-800"
                />
              </div>
            </details>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* T05: Non-destructive sample preview notice */}
          {isSampleMode && hasValidSessions && (
            <div className="p-3.5 rounded-xl bg-sky-500/12 border border-sky-500/35 text-xs text-sky-200 flex items-start gap-2">
              <Eye className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
              <div>
                <strong>Chế độ xem thử an toàn:</strong> Dữ liệu mẫu HK 20261 chỉ hiển thị tạm thời để bạn trải nghiệm giao diện &amp; báo cáo. Lịch cá nhân đã lưu của bạn sẽ{' '}
                <strong>không bị xóa hay ẩn mất</strong> và có thể thoát xem thử bất kỳ lúc nào.
              </div>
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
                  <div className="text-xs text-slate-400">Buổi hợp lệ</div>
                  <div
                    className={`text-xl font-bold mt-0.5 ${
                      hasValidSessions ? 'text-sky-400' : 'text-rose-400'
                    }`}
                  >
                    {preview.sessions.length}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-xs text-slate-400">Học kỳ</div>
                  <div className="text-lg font-bold text-emerald-400 mt-0.5 truncate">
                    {semesterGroups.length > 1
                      ? semesterGroups.map((g) => g.suggestedSemesterKey).join(', ')
                      : preview.semesterKey || '—'}
                  </div>
                </div>
              </div>

              {/* T02 & T03: Editable Semester Group Assignment */}
              {!isSampleMode && semesterGroups.length > 0 && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                    hasMultiSemesters || hasJanAmbiguity
                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                      : 'bg-slate-950 border-slate-800 text-slate-200'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    {hasMultiSemesters || hasJanAmbiguity ? (
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <span>
                      {hasMultiSemesters
                        ? `Phát hiện ${semesterGroups.length} khoảng học khác kỳ, đã tự tách riêng từng kỳ`
                        : hasJanAmbiguity
                          ? 'Lịch bắt đầu tháng 1 (giao giữa HK1 và HK2), hãy kiểm tra mã học kỳ'
                          : 'Xác nhận mã học kỳ trước khi lưu'}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {semesterGroups.map((grp) => {
                      const currentSem =
                        groupOverrides[grp.groupId] || grp.suggestedSemesterKey;
                      const options = SEMESTER_CHOICES.some((o) => o.key === currentSem)
                        ? SEMESTER_CHOICES
                        : [
                            { key: currentSem, label: `HK ${currentSem}` },
                            ...SEMESTER_CHOICES,
                          ];
                      return (
                        <div
                          key={grp.groupId}
                          className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white">
                              {grp.courseCodes.join(', ')} ({grp.sessionCount} buổi)
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {formatDateShortVN(grp.startDate)} → {formatDateShortVN(grp.endDate)} ·{' '}
                              {grp.reason}
                            </div>
                          </div>
                          <select
                            aria-label={`Chọn học kỳ cho nhóm ${grp.courseCodes.join(', ')}`}
                            value={currentSem}
                            onChange={(e) =>
                              setGroupOverrides((prev) => ({
                                ...prev,
                                [grp.groupId]: e.target.value,
                              }))
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-semibold text-sky-300 shrink-0"
                          >
                            {options.map((opt) => (
                              <option key={opt.key} value={opt.key}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* T01: Merge Summary & Safe Default Mode */}
              {schedulePlan && !isSampleMode && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200 space-y-2">
                  <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    Kế hoạch cập nhật lịch học
                  </div>
                  <p className="text-[11.5px] leading-relaxed">
                    Thêm <strong>{schedulePlan.addedSessions.length}</strong> buổi · Cập nhật{' '}
                    <strong>{schedulePlan.updatedSessions.length}</strong> buổi · Giữ nguyên{' '}
                    <strong>
                      {schedulePlan.unchangedSessions.length + schedulePlan.keptOtherSessions.length}
                    </strong>{' '}
                    buổi cũ ·{' '}
                    <strong
                      className={
                        schedulePlan.removedSessions.length > 0
                          ? 'text-rose-300'
                          : 'text-emerald-300'
                      }
                    >
                      Xóa {schedulePlan.removedSessions.length} buổi
                    </strong>
                  </p>

                  {schedulePlan.keptOtherSessions.length > 0 && (
                    <div className="pt-2 border-t border-emerald-500/20 space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setImportMode('merge');
                            setConfirmReplaceChecked(false);
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            importMode === 'merge'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-900 text-slate-300 border border-slate-700'
                          }`}
                        >
                          Cập nhật bổ sung (mặc định • giữ lịch cũ)
                        </button>
                        <button
                          type="button"
                          disabled={!canReplaceSemester}
                          onClick={() => {
                            setImportMode('replace_semester');
                            setConfirmReplaceChecked(false);
                          }}
                          title={
                            preview.hasRowErrors
                              ? 'Bị khóa vì file có dòng lỗi chưa xử lý'
                              : 'Chỉ thay thế các buổi cùng kỳ'
                          }
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            importMode === 'replace_semester'
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-900 text-slate-300 border border-slate-700'
                          }`}
                        >
                          Thay toàn bộ buổi cùng kỳ
                        </button>
                      </div>

                      {preview.hasRowErrors && (
                        <p className="text-[11px] text-amber-300">
                          Tùy chọn thay toàn bộ kỳ đã bị khóa vì file có dòng lỗi chưa đọc được.
                        </p>
                      )}

                      {importMode === 'replace_semester' &&
                        schedulePlan.removedSessions.length > 0 && (
                          <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-200 space-y-1.5">
                            <div className="font-semibold text-rose-300">
                              Cảnh báo: Sẽ xóa {schedulePlan.removedSessions.length} buổi không có trong file mới:
                            </div>
                            <div className="text-[11px] text-rose-200 max-h-24 overflow-y-auto">
                              {Array.from(
                                new Set(
                                  schedulePlan.removedSessions.map(
                                    (s) => `${s.courseCode} (${s.courseName})`,
                                  ),
                                ),
                              ).join(', ')}
                            </div>
                            <label className="flex items-start gap-2 pt-1 text-[11px] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={confirmReplaceChecked}
                                onChange={(e) => setConfirmReplaceChecked(e.target.checked)}
                                className="mt-0.5 accent-rose-500"
                              />
                              <span>
                                Tôi xác nhận muốn xóa {schedulePlan.removedSessions.length} buổi cũ trên trong kỳ đang chọn.
                              </span>
                            </label>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}

              {preview.skippedRows.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
                  <div className="font-semibold mb-1">
                    Đã bỏ qua {preview.skippedRows.length} dòng không phải lịch học hoặc lỗi định dạng:
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 text-amber-300/90">
                    {preview.skippedRows.map((row) => (
                      <li key={row.rowNumber}>
                        Dòng {row.rowNumber}: <strong>{row.courseCode}</strong> ({row.courseName}):{' '}
                        {row.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {hasValidSessions && (
                <>
                  <div>
                    <div className="text-xs font-semibold text-slate-400 mb-2">
                      Danh sách môn &amp; phân bổ Online / Offline
                    </div>
                    <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                      {preview.courses.map((c, idx) => (
                        <div
                          key={`${c.courseCode}-${idx}`}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800/80 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-100 truncate">
                              {c.courseName}
                            </div>
                            <div className="text-slate-400">
                              {c.courseCode} • GV: {c.lecturer || '—'} • {c.credits} TC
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
                </>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer actions */}
        <div className="shrink-0 flex justify-end gap-2.5 px-5 py-3.5 border-t border-slate-800 bg-slate-900 safe-bottom">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleConfirm}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {isSampleMode ? (
              <>
                <Eye className="w-4 h-4" />
                Mở chế độ xem thử ({preview?.sessions.length ?? 0} buổi)
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                {importing
                  ? 'Đang nhập...'
                  : importMode === 'replace_semester'
                    ? `Thay lịch kỳ (${preview?.sessions.length ?? 0} buổi)`
                    : `Cập nhật bổ sung (${preview?.sessions.length ?? 0} buổi)`}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
