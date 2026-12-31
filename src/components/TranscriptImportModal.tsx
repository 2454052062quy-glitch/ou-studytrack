import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type {
  GradeRecord,
  ParsedTranscriptResult,
  SemesterSummary,
} from '../types/models';
import {
  applyTranscriptSemesterOverride,
  formatShortSemesterLabel,
  parseOuTranscriptExcelFile,
  planTranscriptMerge,
  type GroupChangeResolution,
  type TranscriptMergeOptions,
} from '../lib/ouTranscriptParser';

interface TranscriptImportModalProps {
  existingGrades: GradeRecord[];
  existingSummaries: SemesterSummary[];
  onConfirm: (
    result: ParsedTranscriptResult,
    options: TranscriptMergeOptions,
  ) => Promise<void>;
  onClose: () => void;
}

const SEMESTER_PRESET_OPTIONS = [
  { order: 20262, label: 'Học kỳ 2 - Năm học 2026–2027 (20262)' },
  { order: 20261, label: 'Học kỳ 1 - Năm học 2026–2027 (20261)' },
  { order: 20263, label: 'Học kỳ 3 - Năm học 2026–2027 (20263)' },
  { order: 20253, label: 'Học kỳ 3 - Năm học 2025–2026 (20253)' },
  { order: 20252, label: 'Học kỳ 2 - Năm học 2025–2026 (20252)' },
  { order: 20251, label: 'Học kỳ 1 - Năm học 2025–2026 (20251)' },
  { order: 20271, label: 'Học kỳ 1 - Năm học 2027–2028 (20271)' },
];

function formatSummaryMetricValue(v: number | string | null | undefined): string {
  if (v === null || v === undefined) return 'Trống';
  if (typeof v === 'string') return v.trim() || 'Trống';
  return String(v);
}

export function TranscriptImportModal({
  existingGrades,
  existingSummaries,
  onConfirm,
  onClose,
}: TranscriptImportModalProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawPreview, setRawPreview] = useState<ParsedTranscriptResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // G10: Manual semester override when file has missing/unrecognized semester banner
  const [chosenSemesterOrder, setChosenSemesterOrder] = useState<string>('');
  // G09: Explicit opt-in when file contains both valid and invalid rows
  const [confirmPartialValid, setConfirmPartialValid] = useState(false);
  // G03: Resolution choices for intra-file conflicting duplicate keys
  const [intraFileChoices, setIntraFileChoices] = useState<
    Record<string, 'kept' | 'alternate'>
  >({});
  // G02: Confirmed overrides for finalized score changes (e.g., phúc khảo)
  const [acceptedScoreConflictIds, setAcceptedScoreConflictIds] = useState<Set<string>>(
    () => new Set(),
  );
  // FP-B & FP-C: Confirmed overrides for differing ĐRL / semester summary values
  const [acceptedSummaryConflictOrders, setAcceptedSummaryConflictOrders] = useState<Set<number>>(
    () => new Set(),
  );
  // FP-D: Resolution choices for same-semester group-code changes
  const [groupChangeChoices, setGroupChangeChoices] = useState<
    Record<string, GroupChangeResolution>
  >({});
  // Optional change details drawer
  const [showChangesDetail, setShowChangesDetail] = useState(false);

  const parseReqRef = useRef(0);
  const savingRef = useRef(false);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    const reqId = ++parseReqRef.current;
    setFileName(file.name);
    setError(null);
    setChosenSemesterOrder('');
    setConfirmPartialValid(false);
    setIntraFileChoices({});
    setAcceptedScoreConflictIds(new Set());
    setAcceptedSummaryConflictOrders(new Set());
    setGroupChangeChoices({});
    setShowChangesDetail(false);

    try {
      const parsed = await parseOuTranscriptExcelFile(file);
      if (reqId !== parseReqRef.current) return; // Ignore stale async parse!

      const invalidCount = parsed.invalidRows?.length ?? 0;
      const hasActionableSummary = parsed.semesters.some(
        (s) =>
          s.termGpa4 !== null ||
          s.termCredits !== null ||
          s.cumGpa4 !== null ||
          s.cumCredits !== null ||
          s.drlScore !== null ||
          s.cumDrlScore !== null ||
          Boolean(s.drlRank) ||
          Boolean(s.academicRank),
      );
      const hasEmptyPlanned = (parsed.emptySemesters?.length ?? 0) > 0;
      if (parsed.grades.length === 0 && !hasActionableSummary && !hasEmptyPlanned && invalidCount === 0) {
        setError('Không tìm thấy môn học hoặc chỉ số tổng kết hợp lệ trong file Excel này.');
        setRawPreview(null);
        return;
      }
      setRawPreview(parsed);
    } catch (err) {
      if (reqId !== parseReqRef.current) return;
      setRawPreview(null);
      setError(
        err instanceof Error ? err.message : 'Không đọc được file bảng điểm .xlsx.',
      );
    } finally {
      input.value = '';
    }
  };

  // Apply manual semester assignment (G10) when user picks a semester for unresolved rows
  const effectivePreview = useMemo(() => {
    if (!rawPreview) return null;
    if (!rawPreview.hasUnresolvedSemester) return rawPreview;
    const orderNum = Number(chosenSemesterOrder);
    if (!/^\d{5}$/.test(chosenSemesterOrder) || !Number.isFinite(orderNum)) {
      return rawPreview;
    }
    return applyTranscriptSemesterOverride(rawPreview, orderNum);
  }, [rawPreview, chosenSemesterOrder]);

  const mergeOptions = useMemo<TranscriptMergeOptions>(
    () => ({
      mode: 'merge',
      acceptedScoreConflictIds,
      intraFileChoices,
      groupChangeChoices,
      acceptedSummaryConflictOrders,
    }),
    [
      acceptedScoreConflictIds,
      intraFileChoices,
      groupChangeChoices,
      acceptedSummaryConflictOrders,
    ],
  );

  // Unified single-source-of-truth merge plan for Preview, Save & Toast (G01, G02, G03, FP-A..D)
  const mergePlan = useMemo(() => {
    if (!effectivePreview) return null;
    return planTranscriptMerge(
      existingGrades,
      existingSummaries,
      effectivePreview,
      mergeOptions,
    );
  }, [effectivePreview, existingGrades, existingSummaries, mergeOptions]);

  const invalidRows = effectivePreview?.invalidRows ?? [];
  const intraConflicts = effectivePreview?.conflicts ?? [];
  const emptySemesters = effectivePreview?.emptySemesters ?? [];
  const unresolvedSemester = Boolean(effectivePreview?.hasUnresolvedSemester);
  const hasActionableSummary = Boolean(
    effectivePreview?.semesters.some(
      (s) =>
        s.termGpa4 !== null ||
        s.termCredits !== null ||
        s.cumGpa4 !== null ||
        s.cumCredits !== null ||
        s.drlScore !== null ||
        s.cumDrlScore !== null ||
        Boolean(s.drlRank) ||
        Boolean(s.academicRank),
    ),
  );
  const hasValidPayload = Boolean(
    effectivePreview && (effectivePreview.grades.length > 0 || hasActionableSummary),
  );
  const needsPartialConfirm = hasValidPayload && invalidRows.length > 0;

  const canConfirm =
    Boolean(effectivePreview) &&
    Boolean(mergePlan) &&
    hasValidPayload &&
    !unresolvedSemester &&
    (!needsPartialConfirm || confirmPartialValid) &&
    !saving;

  const toggleScoreConflict = (id: string) => {
    setAcceptedScoreConflictIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSummaryConflict = (semesterOrder: number) => {
    setAcceptedSummaryConflictOrders((prev) => {
      const next = new Set(prev);
      if (next.has(semesterOrder)) next.delete(semesterOrder);
      else next.add(semesterOrder);
      return next;
    });
  };

  const handleConfirm = async () => {
    if (!canConfirm || !effectivePreview || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await onConfirm(effectivePreview, mergeOptions);
      onClose();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const afterStats = mergePlan?.afterStats ?? null;
  const beforeStats = mergePlan?.beforeStats ?? null;
  const totalConflictsCount =
    intraConflicts.length +
    (mergePlan?.scoreConflicts.length ?? 0) +
    (mergePlan?.groupChangeConflicts.length ?? 0) +
    (mergePlan?.summaryConflicts.length ?? 0);

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-5 py-4 bg-slate-900/95 backdrop-blur border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-sky-400" />
            <h2 className="text-base font-bold text-white">
              Import Bảng điểm OU (.xlsx)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại nhập bảng điểm"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1.5">
            <div className="font-semibold text-sky-400">
              Cách lấy file bảng điểm chuẩn OU:
            </div>
            <p className="text-slate-400">
              1. Đăng nhập{' '}
              <a
                href="https://tienichsv.ou.edu.vn/#/diem"
                target="_blank"
                rel="noreferrer"
                className="text-sky-400 hover:underline font-mono font-semibold"
              >
                tienichsv.ou.edu.vn/#/diem
              </a>{' '}
              → <strong>Xem điểm</strong> → bấm <strong>Xuất Excel</strong>.
            </p>
            <p className="text-slate-400">
              2. Thả file <code className="text-slate-200">.xlsx</code> vào bên dưới. Hệ thống mặc định{' '}
              <strong className="text-emerald-300">cập nhật bổ sung an toàn</strong>: Không xóa môn kỳ cũ, không ghi đè điểm đã chốt hay ĐRL khác giá trị nếu chưa xác nhận.
            </p>
            <details className="mt-1 rounded-lg bg-slate-900/70 border border-slate-800 overflow-hidden">
              <summary className="px-3 py-2 font-semibold text-sky-400 cursor-pointer select-none">
                Xem ảnh hướng dẫn xuất Excel Bảng điểm
              </summary>
              <div className="p-2.5 pt-1 border-t border-slate-800/70">
                <img
                  src="/guides/guide-grades-export.jpg"
                  alt="Hướng dẫn xuất Excel Bảng điểm trên tienichsv.ou.edu.vn"
                  loading="lazy"
                  className="w-full h-auto rounded-lg border border-slate-800"
                />
              </div>
            </details>
          </div>

          <label className="relative flex flex-col items-center justify-center gap-2 p-5 rounded-2xl border-2 border-dashed border-slate-700 hover:border-sky-500/60 bg-slate-950/60 cursor-pointer transition">
            <Upload className="w-6 h-6 text-sky-400" />
            <div className="text-sm font-medium text-slate-200 text-center">
              {fileName ?? 'Nhấn để chọn file Bảng điểm (.xlsx) từ tienichsv.ou.edu.vn'}
            </div>
            <p className="text-xs text-slate-500 text-center">
              Xử lý 100% cục bộ trên máy, chạy cả khi Offline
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
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* FP-D: Empty-course semester banners shown strictly as planned/pending status */}
          {emptySemesters.length > 0 && (
            <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/25 text-xs text-sky-200 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 text-sky-400 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold text-sky-300">
                  Kỳ dự kiến chưa có môn học (không tính thành kỳ đã có kết quả):
                </div>
                <p className="text-[11.5px] text-sky-200/90">
                  {emptySemesters
                    .map((s) => formatShortSemesterLabel(s.semesterOrder, s.semesterName))
                    .join(', ')}{' '}
                  hiện mới có tiêu đề học kỳ trên cổng OU, chưa có môn đăng ký hoặc điểm tổng kết.
                </p>
              </div>
            </div>
          )}

          {/* G09 & FP-C: Invalid out-of-range course or summary/ĐRL rows warning & blocker */}
          {invalidRows.length > 0 && (
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 space-y-2">
              <div className="font-bold text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Phát hiện {invalidRows.length} dòng có dữ liệu điểm/ĐRL/tín chỉ không hợp lệ (đã chặn lưu)
              </div>
              <ul className="space-y-1 text-[11.5px] text-rose-200/95 max-h-36 overflow-y-auto pr-1">
                {invalidRows.map((inv, idx) => (
                  <li
                    key={`${inv.rowNumber}-${inv.column}-${idx}`}
                    className="p-2 rounded-lg bg-slate-950/70 border border-rose-500/20"
                  >
                    <strong>Dòng {inv.rowNumber}</strong> ({inv.courseCode} • cột{' '}
                    <code className="text-rose-300">{inv.column}</code> ={' '}
                    <code className="text-rose-300">{inv.value}</code>): {inv.reason}
                  </li>
                ))}
              </ul>
              {!hasValidPayload ? (
                <p className="text-[11px] text-rose-200 font-medium">
                  Không có dòng điểm hợp lệ nào để lưu. Vui lòng kiểm tra lại file Excel gốc từ cổng OU.
                </p>
              ) : (
                <label className="flex items-start gap-2 pt-1 text-[11.5px] text-rose-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmPartialValid}
                    onChange={(e) => setConfirmPartialValid(e.target.checked)}
                    className="mt-0.5 accent-sky-500"
                  />
                  <span>
                    Tôi đã kiểm tra và chỉ nhập phần dữ liệu hợp lệ (bỏ qua{' '}
                    {invalidRows.length} dòng lỗi ở trên, không xóa dữ liệu cũ).
                  </span>
                </label>
              )}
            </div>
          )}

          {/* G10: Unresolved semester banner picker */}
          {rawPreview?.hasUnresolvedSemester && (
            <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 space-y-2.5">
              <div className="font-bold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                File thiếu dòng tiêu đề học kỳ, cần xác nhận học kỳ trước khi lưu
              </div>
              <p className="text-[11.5px] text-amber-200/90 leading-relaxed">
                Phát hiện {rawPreview.unresolvedSemesterCount ?? rawPreview.grades.length} môn không xác định được thuộc học kỳ nào. Chọn đúng học kỳ để không ghép nhầm vào kỳ cũ:
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={chosenSemesterOrder}
                  onChange={(e) => setChosenSemesterOrder(e.target.value)}
                  aria-label="Chọn học kỳ cho các môn thiếu tiêu đề kỳ"
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/40 text-xs font-semibold text-white"
                >
                  <option value="">-- Chọn học kỳ OU --</option>
                  {SEMESTER_PRESET_OPTIONS.map((opt) => (
                    <option key={opt.order} value={String(opt.order)}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* G03: Intra-file duplicate key conflict resolution */}
          {intraConflicts.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 space-y-2">
              <div className="font-bold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Phát hiện {intraConflicts.length} môn trùng mã/nhóm nhưng khác điểm trong cùng file
              </div>
              <div className="space-y-2">
                {intraConflicts.map((c) => {
                  const chosen = intraFileChoices[c.key] ?? 'kept';
                  const fmt = (g: GradeRecord) =>
                    g.inProgress
                      ? `Chưa có tổng kết${g.processScore !== null ? ` (QT ${g.processScore})` : ''}`
                      : `${g.score10 ?? '—'} (Hệ 4: ${g.score4?.toFixed(1) ?? '—'} • ${g.letterGrade || '—'})`;
                  return (
                    <div
                      key={c.key}
                      className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-1.5"
                    >
                      <div className="font-semibold text-white">
                        {c.courseCode} • {c.courseName}{' '}
                        <span className="text-slate-400 font-normal">
                          ({formatShortSemesterLabel(c.semesterOrder, c.semesterName)})
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        <label className="flex items-start gap-2 p-2 rounded-lg border border-slate-800 bg-slate-900/70 cursor-pointer">
                          <input
                            type="radio"
                            name={`intra-${c.key}`}
                            checked={chosen === 'kept'}
                            onChange={() =>
                              setIntraFileChoices((prev) => ({ ...prev, [c.key]: 'kept' }))
                            }
                            className="mt-0.5 accent-sky-500"
                          />
                          <span className="text-[11px] text-slate-200">
                            <strong className="text-emerald-300">Giữ bản đề xuất</strong> (dòng{' '}
                            {c.rowNumbers[0]}): {fmt(c.kept)}
                          </span>
                        </label>
                        <label className="flex items-start gap-2 p-2 rounded-lg border border-slate-800 bg-slate-900/70 cursor-pointer">
                          <input
                            type="radio"
                            name={`intra-${c.key}`}
                            checked={chosen === 'alternate'}
                            onChange={() =>
                              setIntraFileChoices((prev) => ({ ...prev, [c.key]: 'alternate' }))
                            }
                            className="mt-0.5 accent-sky-500"
                          />
                          <span className="text-[11px] text-slate-300">
                            <strong>Bản còn lại</strong> (dòng {c.rowNumbers[1]}): {fmt(c.alternate)}
                          </span>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Merge Preview (computed on actual post-merge result!) */}
          {effectivePreview && mergePlan && afterStats && beforeStats && hasValidPayload && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              {/* Concise Section 4 #6 change summary strip */}
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200 space-y-1.5">
                <div className="font-semibold text-emerald-300 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    Tóm tắt thay đổi sau khi hợp nhất
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowChangesDetail((v) => !v)}
                    className="text-[11px] font-semibold text-sky-300 hover:underline cursor-pointer"
                  >
                    {showChangesDetail ? 'Ẩn chi tiết' : 'Xem thay đổi'}
                  </button>
                </div>
                <p className="text-[11.5px] leading-relaxed text-emerald-200/95">
                  Thêm <strong>{mergePlan.addedGrades.length}</strong> môn · Cập nhật{' '}
                  <strong>{mergePlan.updatedGrades.length}</strong> môn · Giữ{' '}
                  <strong>{mergePlan.keptGrades.length}</strong> môn
                  {mergePlan.summaryUpdates.length > 0 && (
                    <>
                      {' '}
                      · Cập nhật ĐRL/tổng kết <strong>{mergePlan.summaryUpdates.length}</strong> kỳ
                    </>
                  )}{' '}
                  · <strong>{afterStats.inProgressCredits} TC</strong> chờ điểm
                  {totalConflictsCount > 0 ? ` · ${totalConflictsCount} mục cần đối chiếu` : ''} ·{' '}
                  <strong className="text-emerald-300">0 dòng bị xóa</strong>
                </p>
                {mergePlan.protectedFinalGrades.length > 0 && (
                  <p className="text-[11px] text-sky-300">
                    Đã tự động bảo toàn{' '}
                    <strong>{mergePlan.protectedFinalGrades.length} môn đã có điểm chốt</strong>{' '}
                    (không bị ghi đè trống bởi file cũ).
                  </p>
                )}
                {mergePlan.protectedSummaryOrders.length > 0 && (
                  <p className="text-[11px] text-sky-300">
                    Đã giữ nguyên tổng kết GPA/tín chỉ đã xác minh cho{' '}
                    <strong>{mergePlan.protectedSummaryOrders.length} học kỳ</strong>.
                  </p>
                )}
                {(effectivePreview.duplicateCount ?? 0) > 0 && (
                  <p className="text-[11px] text-slate-300">
                    Đã tự gộp {effectivePreview.duplicateCount} dòng trùng giống hệt nhau trong file.
                  </p>
                )}
              </div>

              {/* Optional expandable change details */}
              {showChangesDetail && (
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300 space-y-2 max-h-44 overflow-y-auto">
                  {mergePlan.addedGrades.length > 0 && (
                    <div>
                      <span className="font-semibold text-emerald-300">Thêm mới: </span>
                      {mergePlan.addedGrades
                        .map((g) => `${g.courseCode} (${formatShortSemesterLabel(g.semesterOrder, g.semesterName)})`)
                        .join(', ')}
                    </div>
                  )}
                  {mergePlan.updatedGrades.length > 0 && (
                    <div>
                      <span className="font-semibold text-sky-300">Cập nhật môn: </span>
                      {mergePlan.updatedGrades
                        .map((g) => `${g.courseCode} → ${g.score4 !== null ? g.score4.toFixed(1) : 'chờ điểm'}`)
                        .join(', ')}
                    </div>
                  )}
                  {mergePlan.summaryUpdates.length > 0 && (
                    <div className="space-y-1">
                      <span className="font-semibold text-violet-300">Cập nhật ĐRL / Tổng kết:</span>
                      {mergePlan.summaryUpdates.map((su) => (
                        <div key={su.semesterOrder} className="pl-2 text-slate-300">
                          • <strong>{formatShortSemesterLabel(su.semesterOrder, su.semesterName)}</strong>:{' '}
                          {su.diffs
                            .map(
                              (d) =>
                                `${d.label} (${formatSummaryMetricValue(d.existingValue)} → ${formatSummaryMetricValue(d.incomingValue)})`,
                            )
                            .join(', ')}
                        </div>
                      ))}
                    </div>
                  )}
                  {mergePlan.protectedFinalGrades.length > 0 && (
                    <div>
                      <span className="font-semibold text-amber-300">Bảo toàn điểm chốt: </span>
                      {mergePlan.protectedFinalGrades
                        .map((g) => `${g.courseCode} (${g.score4?.toFixed(1)})`)
                        .join(', ')}
                    </div>
                  )}
                </div>
              )}

              {/* FP-B & FP-C: Semester Summary & ĐRL diff conflict confirmation */}
              {mergePlan.summaryConflicts.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 space-y-2.5">
                  <div className="font-bold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Phát hiện chênh lệch ĐRL / Tổng kết ở {mergePlan.summaryConflicts.length} học kỳ
                  </div>
                  <p className="text-[11px] text-amber-200/90 leading-relaxed">
                    Mặc định <strong>giữ nguyên số đang lưu</strong> để tránh bản cũ ghi đè. Chỉ đánh dấu nếu bạn xác nhận cập nhật (tăng hoặc giảm) theo file mới tải:
                  </p>
                  <div className="space-y-2">
                    {mergePlan.summaryConflicts.map((sc) => {
                      const accepted = acceptedSummaryConflictOrders.has(sc.semesterOrder);
                      return (
                        <label
                          key={sc.semesterOrder}
                          className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={accepted}
                            onChange={() => toggleSummaryConflict(sc.semesterOrder)}
                            className="mt-0.5 accent-amber-500"
                          />
                          <div className="space-y-1 min-w-0">
                            <div className="font-semibold text-white flex flex-wrap items-center gap-1.5">
                              <span>{formatShortSemesterLabel(sc.semesterOrder, sc.semesterName)}</span>
                              {sc.isStaleSnapshot && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-semibold">
                                  File cũ hơn • Đang bảo toàn
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-300">
                              {sc.diffs.map((d) => (
                                <span key={d.field}>
                                  {d.label}:{' '}
                                  <span className="text-slate-400">
                                    {formatSummaryMetricValue(d.existingValue)}
                                  </span>{' '}
                                  →{' '}
                                  <strong className="text-amber-300">
                                    {formatSummaryMetricValue(d.incomingValue)}
                                  </strong>
                                </span>
                              ))}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* FP-D: Same-semester group-code change reconciliation */}
              {mergePlan.groupChangeConflicts.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 space-y-2.5">
                  <div className="font-bold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {mergePlan.groupChangeConflicts.length} môn cùng kỳ có mã nhóm khác (cần đối chiếu)
                  </div>
                  <p className="text-[11px] text-amber-200/90 leading-relaxed">
                    Chọn cách xử lý để không tự tạo bản sao nhầm khi đổi nhóm lớp (hoặc cho phép thêm riêng nếu là học lại / thành phần đi kèm):
                  </p>
                  <div className="space-y-2">
                    {mergePlan.groupChangeConflicts.map((gc) => {
                      const chosen = groupChangeChoices[gc.key] ?? 'keep_existing';
                      return (
                        <div
                          key={gc.key}
                          className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-2"
                        >
                          <div className="font-semibold text-white">
                            {gc.courseCode} • {gc.courseName}{' '}
                            <span className="text-slate-400 font-normal">
                              ({formatShortSemesterLabel(gc.semesterOrder, gc.semesterName)})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Đang lưu: Nhóm <strong className="text-slate-200">{gc.existing.groupCode || 'trống'}</strong>{' '}
                            → File mới: Nhóm <strong className="text-amber-300">{gc.incoming.groupCode || 'trống'}</strong>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                            {(
                              [
                                ['keep_existing', `Giữ nhóm ${gc.existing.groupCode || 'cũ'}`],
                                ['update_group', `Đổi sang ${gc.incoming.groupCode || 'mới'}`],
                                ['add_separate', 'Thêm bản ghi riêng'],
                              ] as const
                            ).map(([val, label]) => (
                              <label
                                key={val}
                                className="flex items-center gap-1.5 p-2 rounded-lg border border-slate-800 bg-slate-900/70 cursor-pointer text-[11px] text-slate-200"
                              >
                                <input
                                  type="radio"
                                  name={`grp-${gc.key}`}
                                  checked={chosen === val}
                                  onChange={() =>
                                    setGroupChangeChoices((prev) => ({
                                      ...prev,
                                      [gc.key]: val,
                                    }))
                                  }
                                  className="accent-sky-500"
                                />
                                <span>{label}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* G02: Score conflicts on already-finalized grades (e.g., phúc khảo) */}
              {mergePlan.scoreConflicts.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 space-y-2">
                  <div className="font-bold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {mergePlan.scoreConflicts.length} môn có điểm khác với điểm đã chốt (VD: Phúc khảo)
                  </div>
                  <p className="text-[11px] text-amber-200/90">
                    Mặc định giữ nguyên điểm cũ để an toàn. Đánh dấu môn bên dưới nếu bạn xác nhận cập nhật sang điểm mới:
                  </p>
                  <div className="space-y-1.5">
                    {mergePlan.scoreConflicts.map((sc) => (
                      <label
                        key={sc.id}
                        className="flex items-start gap-2 p-2 rounded-lg bg-slate-950/75 border border-slate-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={acceptedScoreConflictIds.has(sc.id)}
                          onChange={() => toggleScoreConflict(sc.id)}
                          className="mt-0.5 accent-amber-500"
                        />
                        <span className="text-[11px] text-slate-200">
                          <strong>{sc.courseCode}</strong> ({sc.courseName}):{' '}
                          <span className="text-slate-400">
                            Cũ {sc.existing.score10 ?? '—'} ({sc.existing.letterGrade})
                          </span>{' '}
                          →{' '}
                          <strong className="text-amber-300">
                            Mới {sc.incoming.score10 ?? '—'} ({sc.incoming.letterGrade})
                          </strong>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Post-merge KPI Preview Grid (G04: never shows 0.00 / Kém when gradedCredits === 0!) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">GPA sau gộp (Hệ 4)</div>
                  <div className="text-lg font-bold text-emerald-400 mt-0.5">
                    {afterStats.gpa4 !== null ? afterStats.gpa4.toFixed(2) : 'Chưa có GPA'}
                  </div>
                  {beforeStats.gpa4 !== null && afterStats.gpa4 !== null && beforeStats.gpa4 !== afterStats.gpa4 && (
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Trước: {beforeStats.gpa4.toFixed(2)}
                    </div>
                  )}
                  {afterStats.officialCumGpa4 !== null &&
                    Math.abs(afterStats.officialGpaDiff ?? 0) >= 0.02 && (
                      <div className="text-[10px] text-amber-300 mt-0.5">
                        Cổng OU: {afterStats.officialCumGpa4.toFixed(2)}
                      </div>
                    )}
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">TC tích lũy</div>
                  <div className="text-lg font-bold text-sky-400 mt-0.5">
                    {afterStats.accumulatedCredits}
                  </div>
                  {beforeStats.accumulatedCredits > 0 &&
                    beforeStats.accumulatedCredits !== afterStats.accumulatedCredits && (
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Trước: {beforeStats.accumulatedCredits} TC
                      </div>
                    )}
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Chưa có điểm</div>
                  <div className="text-lg font-bold text-cyan-400 mt-0.5">
                    {afterStats.inProgressCredits} TC
                  </div>
                  {afterStats.inProgressBySemester.length > 0 && (
                    <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                      {afterStats.inProgressBySemester
                        .map((b) => `${b.shortLabel}: ${b.credits}`)
                        .join(' · ')}
                    </div>
                  )}
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Xếp loại</div>
                  <div className="text-sm font-bold text-white mt-1 leading-tight">
                    {afterStats.academicRank}
                  </div>
                </div>
              </div>

              {effectivePreview.skippedRows.length > 0 && (
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400">
                  Đã bỏ qua {effectivePreview.skippedRows.length} dòng không phải môn học (
                  {effectivePreview.skippedRows.map((r) => r.courseCode).join(', ')}).
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky footer so action buttons always stay visible on narrow screens */}
        <div className="shrink-0 flex justify-end gap-2 sm:gap-2.5 px-4 sm:px-5 py-3.5 border-t border-slate-800 bg-slate-900 safe-bottom">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 whitespace-nowrap cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {saving ? 'Đang lưu...' : 'Cập nhật bổ sung'}
          </button>
        </div>
      </div>
    </div>
  );
}
