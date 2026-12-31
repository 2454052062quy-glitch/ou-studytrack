import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  Info,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { DrlActivity, ParsedDrlResult } from '../types/models';
import {
  buildCommonOuSemesterKeys,
  formatOuSemesterLabel,
  formatOuSemesterShort,
  isNewDrlRegulation,
  parseOuDrlPdfFile,
  parseOuDrlText,
  planDrlImportMerge,
  rekeyParsedDrlResult,
  resolveDrlSemesterSuggestions,
  validateOuSemesterKey,
  type DrlMergeOptions,
  type DrlNearMatchResolution,
} from '../lib/ouDrlParser';

interface DrlImportModalProps {
  defaultSemesterKey: string;
  activeTkbSemesterKey?: string;
  availableContextSemesters: string[];
  existingActivities: DrlActivity[];
  onConfirm: (
    parsed: ParsedDrlResult,
    targetSemesterKey: string,
    options: DrlMergeOptions & { sourceName?: string },
  ) => Promise<void>;
  onClose: () => void;
}

export function DrlImportModal({
  defaultSemesterKey,
  activeTkbSemesterKey,
  availableContextSemesters,
  existingActivities,
  onConfirm,
  onClose,
}: DrlImportModalProps) {
  const initialValidation = validateOuSemesterKey(defaultSemesterKey);
  const initialSem = initialValidation.valid && initialValidation.normalized
    ? initialValidation.normalized
    : '20261';

  const commonSemesters = useMemo(
    () => buildCommonOuSemesterKeys(initialSem, availableContextSemesters),
    [initialSem, availableContextSemesters],
  );

  const [mode, setMode] = useState<'pdf' | 'paste'>('pdf');
  const [semesterInput, setSemesterInput] = useState(initialSem);
  const [customSemMode, setCustomSemMode] = useState(!commonSemesters.includes(initialSem));
  const [fileName, setFileName] = useState<string | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [rawParsed, setRawParsed] = useState<ParsedDrlResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Explicit active user confirmations (DR05, DR06, DR07, DR08, DR12, DR13, DR14)
  const [semesterConfirmed, setSemesterConfirmed] = useState(false);
  const [diagnosticsAcknowledged, setDiagnosticsAcknowledged] = useState(false);
  const [acceptedScoreConflictIds, setAcceptedScoreConflictIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [nearMatchChoices, setNearMatchChoices] = useState<
    Record<string, DrlNearMatchResolution>
  >({});
  const [acceptedMissingDeleteIds, setAcceptedMissingDeleteIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [showAllItems, setShowAllItems] = useState(false);

  const parseReqRef = useRef(0);
  const savingRef = useRef(false);

  const semValidation = useMemo(
    () => validateOuSemesterKey(semesterInput),
    [semesterInput],
  );
  const validTargetSem = semValidation.valid ? semValidation.normalized! : null;

  const resetReviewStates = () => {
    setSemesterConfirmed(false);
    setDiagnosticsAcknowledged(false);
    setAcceptedScoreConflictIds(new Set());
    setNearMatchChoices({});
    setAcceptedMissingDeleteIds(new Set());
    setShowAllItems(false);
  };

  const handleSelectSemester = (nextSem: string, custom = false) => {
    setCustomSemMode(custom);
    setSemesterInput(nextSem);
    // Changing target semester ALWAYS invalidates previous confirmation & conflict choices (DR09)
    resetReviewStates();
  };

  const handleSwitchMode = (nextMode: 'pdf' | 'paste') => {
    if (nextMode === mode) return;
    parseReqRef.current += 1; // Cancel any in-flight async PDF parse!
    setMode(nextMode);
    setLoading(false);
    setError(null);
    setRawParsed(null);
    setFileName(null);
    resetReviewStates();
  };

  const handlePdfUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    const reqId = ++parseReqRef.current;
    setFileName(file.name);
    setLoading(true);
    setError(null);
    setRawParsed(null);
    resetReviewStates();

    try {
      const parsed = await parseOuDrlPdfFile(file, validTargetSem ?? initialSem);
      if (reqId !== parseReqRef.current) return; // Discard stale async parse!

      if (parsed.diagnostics?.isLikelyScannedOrEmpty || parsed.activities.length === 0) {
        setError(
          parsed.diagnostics?.isLikelyScannedOrEmpty
            ? 'File PDF này không có lớp văn bản (có thể là file ảnh scan hoặc file rỗng), không thể lưu thành dữ liệu trống hợp lệ. Hãy dùng PDF in trực tiếp từ renluyensv.ou.edu.vn hoặc Copy–Paste.'
            : 'Không tìm thấy hoạt động ĐRL nào hợp lệ trong file PDF. Hãy kiểm tra đây là file "In Kết Quả Rèn Luyện" xuất từ renluyensv.ou.edu.vn (hoặc thử tab Copy–Paste).',
        );
        setRawParsed(null);
      } else {
        setRawParsed(parsed);
        // Only auto-confirm if structured header explicitly declares the exact matching semester!
        if (
          parsed.regulationSignals?.hasExplicitSemesterField &&
          parsed.regulationSignals.explicitSemesterKey === validTargetSem
        ) {
          setSemesterConfirmed(true);
        }
      }
    } catch (err) {
      if (reqId !== parseReqRef.current) return;
      setRawParsed(null);
      setError(err instanceof Error ? err.message : 'Lỗi đọc file PDF.');
    } finally {
      if (reqId === parseReqRef.current) setLoading(false);
      input.value = '';
    }
  };

  const handleParsePaste = () => {
    parseReqRef.current += 1;
    setError(null);
    resetReviewStates();
    if (!pastedText.trim()) {
      setRawParsed(null);
      setError('Hãy dán nội dung bảng kết quả từ renluyensv.ou.edu.vn vào ô trên.');
      return;
    }
    const parsed = parseOuDrlText(pastedText, validTargetSem ?? initialSem, {
      origin: 'paste',
    });
    if (parsed.activities.length === 0) {
      setRawParsed(null);
      setError(
        'Chưa nhận diện được dòng minh chứng (cần có dòng "Điều X: ..." và các dòng số thứ tự "1 Tham gia 2").',
      );
    } else {
      setRawParsed(parsed);
      if (
        parsed.regulationSignals?.hasExplicitSemesterField &&
        parsed.regulationSignals.explicitSemesterKey === validTargetSem
      ) {
        setSemesterConfirmed(true);
      }
    }
  };

  // Reactive re-keyed preview so changing semester immediately updates score, regulation & diagnostics (DR09!)
  const effectivePreview = useMemo(() => {
    if (!rawParsed || !validTargetSem) return null;
    return rekeyParsedDrlResult(rawParsed, validTargetSem);
  }, [rawParsed, validTargetSem]);

  const mergeOptions = useMemo<DrlMergeOptions>(
    () => ({
      acceptedScoreConflictIds,
      nearMatchChoices,
      acceptedMissingDeleteIds,
    }),
    [acceptedScoreConflictIds, nearMatchChoices, acceptedMissingDeleteIds],
  );

  // Single-source-of-truth merge plan used by BOTH Preview and DB Commit!
  const mergePlan = useMemo(() => {
    if (!effectivePreview || !validTargetSem) return null;
    return planDrlImportMerge(
      existingActivities,
      effectivePreview,
      validTargetSem,
      mergeOptions,
    );
  }, [effectivePreview, validTargetSem, existingActivities, mergeOptions]);

  const semesterSuggestion = useMemo(() => {
    if (!rawParsed || !mergePlan || !validTargetSem) {
      return { directSuggestion: null, compatibleChoices: [], requiresManualChoice: false };
    }
    return resolveDrlSemesterSuggestions({
      parsed: rawParsed,
      mergePlan,
      targetSemesterKey: validTargetSem,
      commonSemesters,
      availableContextSemesters,
      activeTkbSemesterKey,
      fileName,
    });
  }, [
    rawParsed,
    mergePlan,
    validTargetSem,
    commonSemesters,
    availableContextSemesters,
    activeTkbSemesterKey,
    fileName,
  ]);
  const suggestedQuickSemester = semesterSuggestion.directSuggestion;

  const hasDiagnosticsWarning = Boolean(
    effectivePreview?.diagnostics &&
      (effectivePreview.diagnostics.totalMismatch ||
        effectivePreview.diagnostics.articleMismatches.length > 0),
  );

  const needsExplicitSemesterConfirm = Boolean(
    effectivePreview &&
      (!effectivePreview.regulationSignals?.hasExplicitSemesterField ||
        effectivePreview.regulationSignals.explicitSemesterKey !== validTargetSem ||
        (mergePlan?.crossSemesterOverlaps.length ?? 0) > 0),
  );

  const hasRegulationConflict = mergePlan?.regulationCompatibility.severity === 'conflict';
  const hasAnyDbChange = Boolean(
    mergePlan &&
      (mergePlan.itemsToWrite.length > 0 || mergePlan.itemsToSoftDelete.length > 0),
  );

  const canConfirm =
    Boolean(effectivePreview) &&
    Boolean(mergePlan) &&
    Boolean(validTargetSem) &&
    !loading &&
    !saving &&
    !hasRegulationConflict &&
    (!needsExplicitSemesterConfirm || semesterConfirmed) &&
    (!hasDiagnosticsWarning || diagnosticsAcknowledged);

  const toggleScoreConflict = (id: string) => {
    setAcceptedScoreConflictIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleMissingDelete = (id: string) => {
    setAcceptedMissingDeleteIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirm = async () => {
    if (!canConfirm || !effectivePreview || !validTargetSem || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await onConfirm(effectivePreview, validTargetSem, {
        ...mergeOptions,
        sourceName: fileName ?? (mode === 'paste' ? 'Dán văn bản ĐRL' : 'File PDF ĐRL'),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được dữ liệu ĐRL.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const targetIsNew = validTargetSem ? isNewDrlRegulation(validTargetSem) : true;
  const totalConflictsCount =
    (mergePlan?.scoreConflicts.length ?? 0) +
    (mergePlan?.nearMatchConflicts.length ?? 0);

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        {/* Sticky Header */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-5 py-3.5 bg-slate-900/95 backdrop-blur border-b border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <Award className="w-5 h-5 text-violet-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-white truncate">
              Nhập kết quả từ renluyensv.ou.edu.vn
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại nhập ĐRL"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Mode Switch + Target Semester Picker */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => handleSwitchMode('pdf')}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  mode === 'pdf'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                Tải file PDF
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('paste')}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  mode === 'paste'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                Copy–Paste
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="text-slate-400 font-medium shrink-0">Kỳ đích:</label>
              <select
                aria-label="Chọn học kỳ đích để lưu ĐRL"
                value={customSemMode ? '__custom__' : semesterInput}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    handleSelectSemester(semesterInput, true);
                  } else {
                    handleSelectSemester(e.target.value, false);
                  }
                }}
                className="flex-1 sm:flex-none min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-medium text-white"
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
                  aria-label="Nhập mã học kỳ OU"
                  value={semesterInput}
                  onChange={(e) => handleSelectSemester(e.target.value, true)}
                  placeholder="VD: 253 hoặc 20261"
                  className={`w-32 px-2.5 py-1.5 rounded-lg bg-slate-950 border text-xs font-mono text-white ${
                    semValidation.valid ? 'border-slate-700' : 'border-rose-500/70'
                  }`}
                />
              )}
            </div>
          </div>

          {/* DR11: Strict Semester Validation Error */}
          {!semValidation.valid && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{semValidation.reason}</span>
            </div>
          )}

          {mode === 'pdf' ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400 leading-relaxed">
                Trên <code className="text-slate-200">renluyensv.ou.edu.vn</code> → mở{' '}
                <strong>Xem kết quả rèn luyện</strong> → bấm <strong>In</strong> (lưu dạng PDF) rồi thả file vào đây. Hệ thống đọc 100% cục bộ và tự kiểm tra khớp quy chế trước khi lưu.
              </div>
              <label className="relative flex flex-col items-center justify-center gap-2 p-5 rounded-2xl border-2 border-dashed border-slate-700 hover:border-violet-500/60 bg-slate-950/60 cursor-pointer transition">
                <Upload className="w-6 h-6 text-violet-400" />
                <div className="text-sm font-medium text-slate-200 text-center break-all px-2">
                  {loading
                    ? 'Đang trích xuất & đối chiếu minh chứng từ PDF...'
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
                Bôi đen bảng kết quả trên <code className="text-slate-200">renluyensv.ou.edu.vn</code> (từ dòng <code className="text-slate-200">Điều 1/2:...</code> đến hết bảng) rồi dán vào ô dưới đây:
              </p>
              <textarea
                rows={6}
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
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* PREVIEW & RECONCILIATION SECTION */}
          {effectivePreview && mergePlan && validTargetSem && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              {/* DR06 / DR07: Regulation Mismatch Hard Blocker */}
              {hasRegulationConflict && (
                <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 space-y-2.5">
                  <div className="font-bold text-rose-300 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>Đã chặn lưu vì sai quy chế học kỳ!</span>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-rose-200">
                    {mergePlan.regulationCompatibility.message}
                  </p>
                  {suggestedQuickSemester ? (
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectSemester(
                          suggestedQuickSemester.semesterKey,
                          !commonSemesters.includes(suggestedQuickSemester.semesterKey),
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/45 text-rose-200 font-semibold text-xs cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      Chuyển sang {formatOuSemesterLabel(suggestedQuickSemester.semesterKey)}
                    </button>
                  ) : semesterSuggestion.compatibleChoices.length > 0 ? (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] font-semibold text-rose-100">
                        Phiếu PDF không in sẵn mã học kỳ (chỉ xác định được quy chế). Hãy tự chọn đúng học kỳ phù hợp:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {semesterSuggestion.compatibleChoices.map((choice) => (
                          <button
                            key={choice.semesterKey}
                            type="button"
                            onClick={() =>
                              handleSelectSemester(
                                choice.semesterKey,
                                !commonSemesters.includes(choice.semesterKey),
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                              choice.isActiveTkb
                                ? 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/50 text-sky-100'
                                : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/40 text-rose-100'
                            }`}
                          >
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                            <span>{formatOuSemesterLabel(choice.semesterKey)}</span>
                            {choice.isActiveTkb && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/25 text-[10px] font-bold text-sky-200">
                                Theo TKB
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              )}

              {/* Insufficient regulation signal notice */}
              {mergePlan.regulationCompatibility.severity === 'warning' && (
                <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
                  <Info className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <span>{mergePlan.regulationCompatibility.message}</span>
                </div>
              )}

              {/* DR08: Cross-Semester Overlap Warning */}
              {mergePlan.crossSemesterOverlaps.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 space-y-2">
                  <div className="font-bold text-amber-300 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>Cảnh báo trùng dữ liệu với học kỳ khác</span>
                  </div>
                  {mergePlan.crossSemesterOverlaps.map((ov) => (
                    <div
                      key={ov.otherSemesterKey}
                      className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]"
                    >
                      <span>
                        <strong>
                          {ov.matchedCount}/{effectivePreview.activities.length} minh chứng
                        </strong>{' '}
                        đã tồn tại ở{' '}
                        <strong className="text-white">
                          {formatOuSemesterLabel(ov.otherSemesterKey)}
                        </strong>
                        .
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleSelectSemester(
                            ov.otherSemesterKey,
                            !commonSemesters.includes(ov.otherSemesterKey),
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-semibold cursor-pointer"
                      >
                        Chuyển sang {formatOuSemesterShort(ov.otherSemesterKey)}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Filename advisory hint (when not conflicting) */}
              {!hasRegulationConflict &&
                mergePlan.crossSemesterOverlaps.length === 0 &&
                suggestedQuickSemester && (
                  <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25 text-[11.5px] text-sky-200 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Gợi ý: {suggestedQuickSemester.reason} →{' '}
                      <strong>{formatOuSemesterLabel(suggestedQuickSemester.semesterKey)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectSemester(
                          suggestedQuickSemester.semesterKey,
                          !commonSemesters.includes(suggestedQuickSemester.semesterKey),
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-sky-200 font-semibold cursor-pointer"
                    >
                      Đổi sang {formatOuSemesterShort(suggestedQuickSemester.semesterKey)}
                    </button>
                  </div>
                )}

              {/* Section 3: Printed-vs-Parsed Diagnostics Reconciliation */}
              {hasDiagnosticsWarning && effectivePreview.diagnostics && (
                <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 space-y-2">
                  <div className="font-bold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Phát hiện chênh lệch tổng điểm giữa phiếu PDF và kết quả đọc
                  </div>
                  {effectivePreview.diagnostics.totalMismatch && (
                    <p className="text-[11.5px]">
                      Tổng in trên phiếu:{' '}
                      <strong>{effectivePreview.diagnostics.pdfReportedTotal}đ</strong> • Tổng sau áp trần kỳ{' '}
                      {formatOuSemesterShort(validTargetSem)}:{' '}
                      <strong>{effectivePreview.diagnostics.computedCappedTotal}đ</strong>.
                    </p>
                  )}
                  {effectivePreview.diagnostics.articleMismatches.map((m) => (
                    <p key={m.article} className="text-[11.5px]">
                      • Điều {m.article}: Phiếu ghi <strong>{m.printedEarned}đ</strong>, tổng các dòng đọc được là{' '}
                      <strong>{m.summedActivities}đ</strong>.
                    </p>
                  ))}
                  <label className="flex items-start gap-2 pt-1 text-[11.5px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={diagnosticsAcknowledged}
                      onChange={(e) => setDiagnosticsAcknowledged(e.target.checked)}
                      className="mt-0.5 accent-amber-500"
                    />
                    <span>Tôi đã đối chiếu các dòng trên và vẫn muốn tiếp tục lưu.</span>
                  </label>
                </div>
              )}

              {/* Summary Strip (always reflects live targetSemesterKey — fixes DR09 & DR17!) */}
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-300 inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    {formatOuSemesterLabel(validTargetSem)} •{' '}
                    {targetIsNew ? 'Quy chế mới TT 40/2026' : 'Quy chế cũ ≤ 253'}
                  </span>
                  <span className="font-bold text-sm text-emerald-300">
                    File: {effectivePreview.totalScore}đ ({effectivePreview.activities.length} MC)
                  </span>
                </div>
                <p className="text-[11.5px] text-emerald-200 leading-relaxed">
                  Thêm mới <strong>{mergePlan.addedItems.length}</strong> · Cập nhật{' '}
                  <strong>{mergePlan.updatedItems.length}</strong> · Giữ nguyên{' '}
                  <strong>{mergePlan.unchangedItems.length}</strong>
                  {mergePlan.missingFromFile.length > 0 && (
                    <>
                      {' '}
                      · Vắng mặt trong file <strong>{mergePlan.missingFromFile.length}</strong>
                    </>
                  )}
                  {totalConflictsCount > 0 && (
                    <>
                      {' '}
                      · Cần đối chiếu <strong>{totalConflictsCount}</strong>
                    </>
                  )}
                </p>
                <div className="text-[11px] text-slate-300">
                  Tổng kỳ {formatOuSemesterShort(validTargetSem)} sau gộp:{' '}
                  <strong className="text-white">
                    {mergePlan.afterCount} minh chứng • {mergePlan.afterCappedScore}đ
                  </strong>
                  {mergePlan.afterRawScore > mergePlan.afterCappedScore && (
                    <span className="text-slate-400"> (thô {mergePlan.afterRawScore}đ)</span>
                  )}
                  {mergePlan.beforeCount > 0 && (
                    <span className="text-slate-400">
                      {' '}
                      (trước: {mergePlan.beforeCount} MC • {mergePlan.beforeCappedScore}đ)
                    </span>
                  )}
                </div>
                {effectivePreview.diagnostics?.repairedMidWordBreaks && (
                  <p className="text-[11px] text-sky-300">
                    Đã tự ghép lại {effectivePreview.diagnostics.repairedMidWordBreaks.length} từ bị PDF ngắt dòng giữa âm tiết (
                    {effectivePreview.diagnostics.repairedMidWordBreaks
                      .map((r) => `“${r.before}” → “${r.after}”`)
                      .join(', ')}
                    ).
                  </p>
                )}
              </div>

              {/* DR05: Score Decrease / Conflict Confirmation */}
              {mergePlan.scoreConflicts.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 space-y-2">
                  <div className="font-bold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {mergePlan.scoreConflicts.length} hoạt động có điểm thấp hơn bản đang lưu
                  </div>
                  <p className="text-[11px] text-amber-200/90">
                    Mặc định giữ nguyên điểm cũ để tránh bản PDF cũ ghi đè. Đánh dấu nếu đây là bản đính chính giảm điểm:
                  </p>
                  <div className="space-y-1.5">
                    {mergePlan.scoreConflicts.map((sc) => (
                      <label
                        key={sc.existingId}
                        className="flex items-start gap-2 p-2 rounded-lg bg-slate-950/80 border border-slate-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={acceptedScoreConflictIds.has(sc.existingId)}
                          onChange={() => toggleScoreConflict(sc.existingId)}
                          className="mt-0.5 accent-amber-500"
                        />
                        <span className="text-[11px] text-slate-200 break-words min-w-0">
                          <strong>Điều {sc.article}</strong> • {sc.eventName}:{' '}
                          <span className="text-slate-400">Đang lưu {sc.existingScore}đ</span> →{' '}
                          <strong className="text-amber-300">File mới {sc.incomingScore}đ</strong>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* DR12 & DR13: Near-Duplicate Side-by-Side Reconciliation */}
              {mergePlan.nearMatchConflicts.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 space-y-2.5">
                  <div className="font-bold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {mergePlan.nearMatchConflicts.length} hoạt động gần trùng với dữ liệu đã có (cần đối chiếu)
                  </div>
                  <p className="text-[11px] text-amber-200/90">
                    Mặc định tự ghép vào mục hiện có để không cộng trùng điểm. Bạn có thể chọn cập nhật tên/chi tiết mới hoặc tách thành hoạt động riêng:
                  </p>
                  <div className="space-y-2">
                    {mergePlan.nearMatchConflicts.map((nm) => {
                      const chosen = nearMatchChoices[nm.key] ?? 'merge_keep_existing';
                      return (
                        <div
                          key={nm.key}
                          className="p-2.5 rounded-lg bg-slate-950/85 border border-slate-800 space-y-2"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                            <div className="p-2 rounded bg-slate-900/80 border border-slate-800">
                              <div className="text-[10px] text-slate-400 font-semibold">Bản đang lưu (Điều {nm.article})</div>
                              <div className="text-slate-100 font-medium break-words">{nm.existing.eventName}</div>
                              <div className="text-slate-400">{nm.existing.evidenceDetail} • +{nm.existing.score}đ</div>
                            </div>
                            <div className="p-2 rounded bg-slate-900/80 border border-amber-500/25">
                              <div className="text-[10px] text-amber-300 font-semibold">Bản trong file mới</div>
                              <div className="text-white font-medium break-words">{nm.incoming.eventName}</div>
                              <div className="text-amber-200/80">{nm.incoming.evidenceDetail} • +{nm.incoming.score}đ</div>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                            {(
                              [
                                ['merge_keep_existing', 'Ghép (giữ tên cũ)'],
                                ['merge_use_incoming', 'Ghép (cập nhật mới)'],
                                ['add_separate', 'Tạo hoạt động riêng'],
                              ] as const
                            ).map(([val, label]) => (
                              <label
                                key={val}
                                className="flex items-center gap-1.5 p-1.5 rounded-lg border border-slate-800 bg-slate-900/70 text-[11px] text-slate-200 cursor-pointer"
                              >
                                <input
                                  type="radio"
                                  name={`nm-${nm.key}`}
                                  checked={chosen === val}
                                  onChange={() =>
                                    setNearMatchChoices((prev) => ({ ...prev, [nm.key]: val }))
                                  }
                                  className="accent-violet-500"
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

              {/* DR14: Absent PDF Items Reconciliation (default KEEP, opt-in soft-delete) */}
              {mergePlan.missingFromFile.length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-700/80 text-xs text-slate-200 space-y-2">
                  <div className="font-bold text-slate-100 flex items-center gap-1.5">
                    <Info className="w-4 h-4 shrink-0 text-sky-400" />
                    {mergePlan.missingFromFile.length} minh chứng PDF đã lưu không có trong file mới
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Mặc định <strong>giữ nguyên tất cả</strong> (không tự xóa khi nạp file thiếu; mục nhập tay và sự kiện săn slot luôn được bảo toàn). Chỉ đánh dấu nếu hoạt động đó thực sự đã bị trường rút/hủy:
                  </p>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {mergePlan.missingFromFile.map((m) => (
                      <label
                        key={m.id}
                        className="flex items-start gap-2 p-2 rounded-lg bg-slate-900/80 border border-slate-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={acceptedMissingDeleteIds.has(m.id)}
                          onChange={() => toggleMissingDelete(m.id)}
                          className="mt-0.5 accent-rose-500"
                        />
                        <span className="text-[11px] text-slate-200 min-w-0 break-words">
                          <strong className="text-rose-300">Đánh dấu hủy:</strong> Điều {m.article} •{' '}
                          {m.eventName} ({m.evidenceDetail} • +{m.score}đ)
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Mandatory Active Semester Confirmation (Section 2 #4, DR06–DR08) */}
              {!hasRegulationConflict && needsExplicitSemesterConfirm && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-violet-500/10 border border-violet-500/35 text-xs text-violet-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={semesterConfirmed}
                    onChange={(e) => setSemesterConfirmed(e.target.checked)}
                    className="mt-0.5 accent-violet-500 shrink-0"
                  />
                  <span className="leading-relaxed">
                    Phiếu PDF của trường không in sẵn trường học kỳ. Tôi xác nhận lưu vào{' '}
                    <strong className="text-white">{formatOuSemesterLabel(validTargetSem)}</strong> (
                    {targetIsNew ? 'Quy chế mới TT 40/2026' : 'Quy chế cũ ≤ 253'}).
                  </span>
                </label>
              )}

              {/* Collapsible parsed activities list */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowAllItems((v) => !v)}
                  className="text-xs font-semibold text-violet-300 hover:underline cursor-pointer"
                >
                  {showAllItems
                    ? 'Thu gọn danh sách minh chứng'
                    : `Xem chi tiết ${effectivePreview.activities.length} minh chứng đọc được`}
                </button>

                {showAllItems && (
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {effectivePreview.activities.map((a) => (
                      <div
                        key={a.id}
                        className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-start justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                            <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 font-semibold text-[10px]">
                              Điều {a.article}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                              {a.eventType}
                            </span>
                          </div>
                          <div className="font-medium text-slate-100 break-words">
                            {a.eventName}
                          </div>
                          <div className="text-[11px] text-slate-400 break-words">
                            {a.evidenceDetail}
                          </div>
                        </div>
                        <span className="font-mono font-bold text-emerald-400 shrink-0">
                          +{a.score}/{a.maxScore}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-3.5 border-t border-slate-800 bg-slate-900 safe-bottom">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {saving
              ? 'Đang lưu...'
              : !mergePlan || !validTargetSem
                ? 'Chọn file để xem trước'
                : hasRegulationConflict
                  ? 'Sai quy chế, chọn lại kỳ đích'
                  : !hasAnyDbChange
                    ? `Không có thay đổi (${formatOuSemesterShort(validTargetSem)})`
                    : `Lưu vào ${formatOuSemesterShort(validTargetSem)} (+${mergePlan.addedItems.length}${mergePlan.updatedItems.length > 0 ? `, sửa ${mergePlan.updatedItems.length}` : ''}${mergePlan.itemsToSoftDelete.length > 0 ? `, hủy ${mergePlan.itemsToSoftDelete.length}` : ''})`}
          </button>
        </div>
      </div>
    </div>
  );
}
