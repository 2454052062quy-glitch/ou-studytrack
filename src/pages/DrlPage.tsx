import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Award,
  Bell,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Filter,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type {
  DrlActivity,
  DrlEventType,
  DrlFormat,
  SemesterSummary,
} from '../types/models';
import {
  buildCommonOuSemesterKeys,
  classifyDrlScore,
  computeDrlSemesterBreakdown,
  formatOuSemesterLabel,
  formatOuSemesterShort,
  isNewDrlRegulation,
  isValidOuSemesterKey,
  normalizeOuSemesterKey,
  OU_DRL_ARTICLES,
  OU_DRL_CAMPUSES,
  OU_DRL_EVENT_TYPES,
} from '../lib/ouDrlParser';
import type { DrlImportBatchRecord } from '../lib/drlImportBatches';
import { pickLatestCumDrlSummary } from '../lib/ouTranscriptParser';
import { formatDateTimeVN } from '../lib/dateUtils';

interface DrlPageProps {
  semesterKey: string;
  selectedSemester: string;
  onSelectSemester: (sem: string) => void;
  activities: DrlActivity[];
  summaries: SemesterSummary[];
  contextSemesters?: string[];
  recentBatches?: DrlImportBatchRecord[];
  onOpenImport: () => void;
  onOpenAddEvent: (status: 'upcoming' | 'earned') => void;
  onMarkEventEarned: (activity: DrlActivity) => Promise<void>;
  onCreateReminderForEvent: (activity: DrlActivity) => Promise<void>;
  onDeleteActivity: (id: string) => Promise<void>;
  onEditActivityTitle?: (id: string, nextTitle: string) => Promise<void>;
  onRollbackBatch?: (batchId: string) => Promise<void>;
  onMoveBatchSemester?: (batchId: string, nextSemesterKey: string) => Promise<void>;
}

export function DrlPage({
  semesterKey,
  selectedSemester,
  onSelectSemester,
  activities,
  summaries,
  contextSemesters = [],
  recentBatches = [],
  onOpenImport,
  onOpenAddEvent,
  onMarkEventEarned,
  onCreateReminderForEvent,
  onDeleteActivity,
  onEditActivityTitle,
  onRollbackBatch,
  onMoveBatchSemester,
}: DrlPageProps) {
  const [subTab, setSubTab] = useState<'progress' | 'events'>('progress');
  // Independent per-article missing base assumptions (DR15: never double-counts Điều 1 when already on PDF!)
  const [expectedConductScore, setExpectedConductScore] = useState<number>(25);
  const [expectedAcademicNew, setExpectedAcademicNew] = useState<number>(15);
  const [expectedAcademicLegacy, setExpectedAcademicLegacy] = useState<number>(14);

  // Inline title editing state (Section 3: preserve manual title edits across future PDF re-imports!)
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editingTitleDraft, setEditingTitleDraft] = useState<string>('');

  // Recent import batch undo / move-semester state (Section 4)
  const [showBatchDrawer, setShowBatchDrawer] = useState(false);
  const [moveTargetByBatch, setMoveTargetByBatch] = useState<Record<string, string>>({});

  // Filters inspired by OU SmartGrade (/diem-ren-luyen)
  const [search, setSearch] = useState('');
  const [articleFilter, setArticleFilter] = useState<number | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<DrlEventType | 'all'>('all');
  const [formatFilter, setFormatFilter] = useState<DrlFormat | 'all'>('all');
  const [campusFilter, setCampusFilter] = useState<string>('all');

  const activeSemester = normalizeOuSemesterKey(selectedSemester || semesterKey, '20261');

  const activeItems = useMemo(
    () => activities.filter((a) => !a.deletedAt),
    [activities],
  );

  // Preserve abnormal legacy semester keys separately so user can review them without silently coercing to 20261 (DR11)
  const abnormalSemesterKeys = useMemo(() => {
    const set = new Set<string>();
    for (const a of activeItems) {
      if (a.status === 'earned' && a.semesterKey && !isValidOuSemesterKey(a.semesterKey)) {
        set.add(a.semesterKey.trim());
      }
    }
    return Array.from(set).sort();
  }, [activeItems]);

  // Collect all selectable semesters across academic years (DR10: from 253 ALWAYS shows 261 & 262!)
  const availableSemesters = useMemo(() => {
    const extras = [
      semesterKey,
      ...contextSemesters,
      ...activeItems
        .filter((a) => a.status === 'earned' && isValidOuSemesterKey(a.semesterKey))
        .map((a) => normalizeOuSemesterKey(a.semesterKey)),
      ...summaries.filter((s) => s.semesterOrder > 0).map((s) => String(s.semesterOrder)),
    ];
    const validKeys = buildCommonOuSemesterKeys(activeSemester, extras);
    return [...validKeys, ...abnormalSemesterKeys];
  }, [semesterKey, activeSemester, contextSemesters, activeItems, summaries, abnormalSemesterKeys]);

  const earnedItems = useMemo(
    () =>
      activeItems
        .filter(
          (a) =>
            a.status === 'earned' &&
            normalizeOuSemesterKey(a.semesterKey) === activeSemester,
        )
        .sort((a, b) => a.article - b.article),
    [activeItems, activeSemester],
  );

  const upcomingItems = useMemo(
    () => activeItems.filter((a) => a.status === 'upcoming'),
    [activeItems],
  );

  const isNewReg = isNewDrlRegulation(activeSemester);

  // DR15: Accurate per-article breakdown + per-article capped missing-base projection (R02: 15->55, R08: 40->55, R09: 55->55!)
  const scoreBreakdown = useMemo(
    () =>
      computeDrlSemesterBreakdown(earnedItems, activeSemester, {
        expectedConductScore,
        expectedAcademicScore: isNewReg ? expectedAcademicNew : expectedAcademicLegacy,
      }),
    [earnedItems, activeSemester, expectedConductScore, isNewReg, expectedAcademicNew, expectedAcademicLegacy],
  );

  const articleBreakdown = scoreBreakdown.articles;
  const earnedActivityTotal = scoreBreakdown.activityCappedTotal;

  // Official score for currently viewed semester (strictly distinguishes 0 from null/missing!)
  const officialSummaryForSelected = useMemo(
    () =>
      summaries.find(
        (s) => String(s.semesterOrder) === activeSemester && s.drlScore !== null,
      ) ?? null,
    [summaries, activeSemester],
  );

  const isCompletePdfSemester = scoreBreakdown.hasCompleteBase;
  const projectedTotal =
    officialSummaryForSelected !== null
      ? officialSummaryForSelected.drlScore!
      : scoreBreakdown.projectedTotal;
  const projectedRank = classifyDrlScore(projectedTotal, activeSemester);

  const officialDiffersFromPdf =
    officialSummaryForSelected !== null &&
    earnedItems.length > 0 &&
    Math.abs(officialSummaryForSelected.drlScore! - earnedActivityTotal) > 0.05;

  const activeBatches = useMemo(
    () => recentBatches.filter((b) => !b.rolledBackAt),
    [recentBatches],
  );

  // Unified DRL history across BOTH Diem.xlsx finalized scores AND semesters imported via PDF/Paste
  const drlHistory = useMemo(() => {
    const itemsBySem = new Map<string, DrlActivity[]>();
    for (const a of activeItems) {
      if (a.status !== 'earned' || !a.semesterKey) continue;
      const key = normalizeOuSemesterKey(a.semesterKey);
      const list = itemsBySem.get(key) ?? [];
      list.push(a);
      itemsBySem.set(key, list);
    }

    const allKeys = new Set<string>(itemsBySem.keys());
    const officialMap = new Map<string, SemesterSummary>();
    for (const s of summaries) {
      if (s.drlScore !== null && s.semesterOrder > 0) {
        const key = String(s.semesterOrder);
        allKeys.add(key);
        officialMap.set(key, s);
      }
    }

    return Array.from(allKeys)
      .map((key) => {
        const off = officialMap.get(key);
        const semItems = itemsBySem.get(key) ?? [];
        const bd = computeDrlSemesterBreakdown(semItems, key);

        return {
          key,
          order: isValidOuSemesterKey(key) ? Number(key) : 0,
          officialScore: off?.drlScore ?? null,
          officialRank: off?.drlRank ?? '',
          pdfCappedScore: bd.activityCappedTotal,
          pdfRawScore: bd.rawActivityTotal,
          pdfCount: semItems.length,
          pdfHasFullBase: bd.hasCompleteBase,
        };
      })
      .sort((a, b) => a.order - b.order);
  }, [summaries, activeItems]);

  const latestCumDrlEntry = useMemo(
    () => pickLatestCumDrlSummary(summaries),
    [summaries],
  );
  const latestCumDrl = latestCumDrlEntry?.cumDrlScore ?? null;

  const filteredUpcoming = useMemo(() => {
    const q = search.trim().toLowerCase();
    return upcomingItems
      .filter((item) => {
        if (articleFilter !== 'all' && item.article !== articleFilter) return false;
        if (typeFilter !== 'all' && item.eventType !== typeFilter) return false;
        if (formatFilter !== 'all' && item.format !== formatFilter) return false;
        if (campusFilter !== 'all' && item.campus !== campusFilter) return false;
        if (q) {
          const hay = `${item.eventName} ${item.evidenceDetail} ${item.campus}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        (a.registerDeadline ?? '9999').localeCompare(b.registerDeadline ?? '9999'),
      );
  }, [upcomingItems, search, articleFilter, typeFilter, formatFilter, campusFilter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Điểm rèn luyện (ĐRL OU)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Nhập minh chứng từ file PDF / Paste trang{' '}
            <a
              href="https://renluyensv.ou.edu.vn/"
              target="_blank"
              rel="noreferrer"
              className="text-violet-400 hover:underline"
            >
              renluyensv.ou.edu.vn
            </a>
            , theo dõi Điều 1–5 (tự động áp dụng Quy chế mới TT 40/2026 từ HK1 26–27 và Quy chế cũ từ HK3 25–26 trở về trước).
          </p>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center gap-2 shrink-0">
          <select
            value={activeSemester}
            onChange={(e) => onSelectSemester(e.target.value)}
            aria-label="Chọn học kỳ ĐRL"
            className="w-full lg:w-auto px-3 py-2 rounded-xl bg-slate-900 border border-slate-700/80 text-xs font-semibold text-slate-100 cursor-pointer shrink-0"
          >
            {availableSemesters.map((sem) => {
              const count = activeItems.filter(
                (a) =>
                  a.status === 'earned' && normalizeOuSemesterKey(a.semesterKey) === sem,
              ).length;
              return (
                <option key={sem} value={sem}>
                  {formatOuSemesterLabel(sem)}
                  {count > 0 ? ` (${count} MC)` : ''}
                </option>
              );
            })}
          </select>
          <div className="grid grid-cols-2 lg:flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-violet-600 hover:bg-violet-500 text-white border border-transparent whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              <FileUp className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Import ĐRL</span>
              <span className="hidden sm:inline">Import PDF / Paste ĐRL</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAddEvent(subTab === 'events' ? 'upcoming' : 'earned')}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Thêm sự kiện</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip (DR15 & DR16: separates PDF activity score, per-article projection, official transcript score & cumulative ĐRL) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-400 leading-tight">
            {isCompletePdfSemester
              ? `Tổng ĐRL (PDF) ${formatOuSemesterShort(activeSemester)}`
              : `Điểm minh chứng ${formatOuSemesterShort(activeSemester)}`}
          </div>
          <div className="text-2xl font-bold text-sky-400 mt-1.5">
            {earnedActivityTotal}
            <span className="text-sm font-normal text-slate-500"> đ</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
            {earnedItems.length} minh chứng
            {scoreBreakdown.rawActivityTotal > earnedActivityTotal
              ? ` • thô ${scoreBreakdown.rawActivityTotal}đ`
              : ''}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-400 leading-tight">
            {officialSummaryForSelected !== null
              ? 'Điểm ĐRL chính thức'
              : isCompletePdfSemester
                ? 'Xếp loại học kỳ (PDF)'
                : 'Dự báo cuối kỳ'}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-1.5">
            <span className={`text-2xl font-bold ${projectedRank.color}`}>
              {projectedTotal}
            </span>
            <span className="text-xs font-semibold text-slate-300 whitespace-nowrap">
              {officialSummaryForSelected?.drlRank || projectedRank.label}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
            {officialSummaryForSelected !== null
              ? officialDiffersFromPdf
                ? `Bảng điểm OU • PDF hiện ${earnedActivityTotal}đ`
                : earnedItems.length > 0
                  ? 'Khớp 100% với minh chứng PDF'
                  : 'Đã chốt trên bảng điểm OU'
              : isCompletePdfSemester
                ? isNewReg
                  ? 'Đã đủ điểm nền (TT 40/2026)'
                  : 'Đã đủ điểm nền (quy chế cũ)'
                : projectedTotal < (isNewReg ? 70 : 65)
                  ? `Thiếu ${(isNewReg ? 70 : 65) - projectedTotal}đ đạt Khá`
                  : projectedTotal < 80
                    ? `Thiếu ${80 - projectedTotal}đ đạt Tốt`
                    : projectedTotal < 90
                      ? `Thiếu ${90 - projectedTotal}đ đạt Xuất sắc`
                      : 'Đã chạm mốc Xuất sắc!'}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-400 leading-tight">
            ĐRL tích lũy (Bảng điểm)
          </div>
          <div className="text-2xl font-bold text-amber-300 mt-1.5">
            {latestCumDrl ?? '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
            {latestCumDrlEntry
              ? `Theo bảng điểm OU (${formatOuSemesterShort(String(latestCumDrlEntry.semesterOrder))})`
              : 'Import bảng điểm .xlsx để hiện'}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-400 leading-tight">
            Sự kiện đang săn slot
          </div>
          <div className="text-2xl font-bold text-sky-400 mt-1.5">
            {upcomingItems.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
            sự kiện sắp mở đăng ký
          </div>
        </div>
      </div>

      {/* Sub-tab switch */}
      <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-slate-900/80 border border-slate-800">
        <button
          type="button"
          onClick={() => setSubTab('progress')}
          className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 sm:px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
            subTab === 'progress'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="sm:hidden">Điều 1–{articleBreakdown.length} ({earnedItems.length})</span>
          <span className="hidden sm:inline">
            Tiến độ Điều 1–{articleBreakdown.length} &amp; Minh chứng ({earnedItems.length})
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('events')}
          className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 sm:px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
            subTab === 'events'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <CalendarClock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="sm:hidden">Săn sự kiện ({upcomingItems.length})</span>
          <span className="hidden sm:inline">Săn sự kiện ĐRL ({upcomingItems.length})</span>
        </button>
      </div>

      {subTab === 'progress' ? (
        <div className="space-y-5">
          {/* DR11: Abnormal Legacy Key Banner (preserved for user review — never silently rewritten to 20261!) */}
          {abnormalSemesterKeys.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold text-amber-300">
                  Phát hiện mã học kỳ bất thường từ dữ liệu cũ: {abnormalSemesterKeys.join(', ')}
                </div>
                <p className="text-[11px] text-amber-200/90">
                  Dữ liệu cũ vẫn được giữ nguyên để bạn rà soát trong menu chọn kỳ (không tự gộp nhầm sang 20261).
                </p>
              </div>
            </div>
          )}

          {/* DR16: Official Transcript <-> PDF Evidence Cross-Check Banner (Match & Divergence!) */}
          {officialSummaryForSelected !== null && earnedItems.length > 0 && (
            officialDiffersFromPdf ? (
              <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/30 text-xs text-sky-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-sky-400 mt-0.5" />
                <div className="leading-relaxed">
                  <strong>Đối chiếu hai nguồn ({formatOuSemesterShort(activeSemester)}):</strong> Bảng điểm OU chốt{' '}
                  <strong className="text-white">{officialSummaryForSelected.drlScore}đ</strong> (
                  {officialSummaryForSelected.drlRank || classifyDrlScore(officialSummaryForSelected.drlScore!, activeSemester).label}
                  ), trong khi tổng minh chứng PDF hiện tại là{' '}
                  <strong className="text-white">{earnedActivityTotal}đ</strong> ({earnedItems.length} minh chứng • chênh lệch{' '}
                  <strong className="text-amber-300">
                    {Math.round(Math.abs(officialSummaryForSelected.drlScore! - earnedActivityTotal) * 10) / 10}đ
                  </strong>
                  ). Điểm chính thức từ bảng điểm luôn được ưu tiên giữ nguyên.
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                <div className="leading-relaxed">
                  <strong>Đối chiếu hai nguồn ({formatOuSemesterShort(activeSemester)}):</strong> Trùng khớp 100% giữa Bảng điểm OU (
                  <strong className="text-white">{officialSummaryForSelected.drlScore}đ</strong>) và tổng minh chứng PDF (
                  <strong className="text-white">{earnedActivityTotal}đ</strong> • {earnedItems.length} minh chứng).
                </div>
              </div>
            )
          )}

          {/* Section 4: Recent Import Batches Undo / Move-Semester Drawer */}
          {activeBatches.length > 0 && (onRollbackBatch || onMoveBatchSemester) && (
            <div className="p-3.5 rounded-2xl bg-slate-900/75 border border-slate-800 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                  <History className="w-4 h-4 text-violet-400 shrink-0" />
                  Lịch sử nhập ĐRL gần đây ({activeBatches.length} lần nhập có thể hoàn tác / chuyển kỳ)
                </span>
                <button
                  type="button"
                  onClick={() => setShowBatchDrawer((v) => !v)}
                  className="text-violet-300 font-semibold hover:underline cursor-pointer shrink-0"
                >
                  {showBatchDrawer ? 'Ẩn' : 'Xem lịch sử nhập'}
                </button>
              </div>
              {showBatchDrawer && (
                <div className="space-y-2 pt-1">
                  {activeBatches.slice(0, 5).map((b) => {
                    const validMoveOptions = availableSemesters.filter(
                      (k) => isValidOuSemesterKey(k) && k !== b.semesterKey,
                    );
                    const moveTarget = moveTargetByBatch[b.id] ?? validMoveOptions[0] ?? '';
                    return (
                      <div
                        key={b.id}
                        className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-100 truncate">
                            {formatOuSemesterShort(b.semesterKey)} • {b.sourceName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            +{b.addedCount} mới
                            {b.updatedCount > 0 ? ` • ${b.updatedCount} cập nhật` : ''}
                            {b.removedCount > 0 ? ` • ${b.removedCount} hủy` : ''} •{' '}
                            {formatDateTimeVN(b.createdAt)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {onMoveBatchSemester && b.createdIds.length > 0 && validMoveOptions.length > 0 && (
                            <>
                              <select
                                aria-label="Chọn kỳ đích để chuyển lần nhập"
                                value={moveTarget}
                                onChange={(e) =>
                                  setMoveTargetByBatch((prev) => ({
                                    ...prev,
                                    [b.id]: e.target.value,
                                  }))
                                }
                                className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                              >
                                {validMoveOptions.map((k) => (
                                  <option key={k} value={k}>
                                    {formatOuSemesterShort(k)}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => moveTarget && void onMoveBatchSemester(b.id, moveTarget)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/35 text-sky-200 font-semibold text-[11px] cursor-pointer"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                Chuyển kỳ
                              </button>
                            </>
                          )}
                          {onRollbackBatch && (
                            <button
                              type="button"
                              onClick={() => void onRollbackBatch(b.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/35 text-rose-200 font-semibold text-[11px] cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Hoàn tác
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Regulation Era Banner + Per-Article Missing-Base Estimator (DR15: never double-counts Điều 1!) */}
          <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold ${
                  isNewReg
                    ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                    : 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                }`}
              >
                {isNewReg
                  ? 'Quy chế mới TT 40/2026 (từ HK1 26–27): 5 Điều (25 / 20 / 20 / 15 / 20)'
                  : 'Quy chế cũ (≤ HK3 25–26): 5 Điều (20 / 25 / 20 / 25 / 10)'}
              </span>
              <span className="text-[11px] text-slate-400">
                {isNewReg
                  ? '90+ Xuất sắc • 80–89 Tốt • 70–79 Khá • 50–69 TB • <50 Yếu'
                  : '90+ Xuất sắc • 80–89 Tốt • 65–79 Khá • 50–64 TB • <50 Yếu/Kém'}
              </span>
            </div>

            {officialSummaryForSelected === null && (
              <div className="pt-2.5 border-t border-slate-800/80 space-y-2.5 text-xs">
                <p className="text-[11.5px] text-slate-300 leading-relaxed">
                  {scoreBreakdown.explanation}
                </p>
                {!scoreBreakdown.hasCompleteBase && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {!scoreBreakdown.hasConductBase && (
                      <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11.5px]">
                          <label
                            htmlFor="drl-conduct-base-slider"
                            className="text-slate-300 font-medium"
                          >
                            Nội quy (Điều {isNewReg ? 1 : 2})
                          </label>
                          <strong className="text-sky-300 font-mono">
                            +{scoreBreakdown.missingConductEstimate}đ
                          </strong>
                        </div>
                        <input
                          id="drl-conduct-base-slider"
                          type="range"
                          min={0}
                          max={25}
                          step={1}
                          value={expectedConductScore}
                          aria-label={`Điểm nền nội quy Điều ${isNewReg ? 1 : 2}`}
                          aria-valuetext={`${expectedConductScore} trên 25 điểm (cộng thêm ${scoreBreakdown.missingConductEstimate} điểm)`}
                          onChange={(e) => setExpectedConductScore(Number(e.target.value))}
                          className="w-full progress-slider cursor-pointer"
                        />
                      </div>
                    )}
                    {!scoreBreakdown.hasAcademicBase && (
                      <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11.5px]">
                          <label
                            htmlFor="drl-academic-base-slider"
                            className="text-slate-300 font-medium"
                          >
                            Điểm học tập (Điều {isNewReg ? 2 : 1})
                          </label>
                          <strong className="text-sky-300 font-mono">
                            +{scoreBreakdown.missingAcademicEstimate}đ
                          </strong>
                        </div>
                        <input
                          id="drl-academic-base-slider"
                          type="range"
                          min={0}
                          max={20}
                          step={1}
                          value={isNewReg ? expectedAcademicNew : expectedAcademicLegacy}
                          aria-label={`Điểm nền học tập Điều ${isNewReg ? 2 : 1}`}
                          aria-valuetext={`${isNewReg ? expectedAcademicNew : expectedAcademicLegacy} trên 20 điểm (cộng thêm ${scoreBreakdown.missingAcademicEstimate} điểm)`}
                          onChange={(e) =>
                            isNewReg
                              ? setExpectedAcademicNew(Number(e.target.value))
                              : setExpectedAcademicLegacy(Number(e.target.value))
                          }
                          className="w-full progress-slider cursor-pointer"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Per-Article Progress Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {articleBreakdown.map((a) => {
              const pct = Math.min(100, Math.round((a.cappedEarned / a.maxScore) * 100));
              const isOverCap = a.rawEarned > a.maxScore;
              return (
                <div
                  key={a.article}
                  className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-white">{a.shortTitle}</div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                        {a.fullTitle}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono text-sm font-bold text-violet-300">
                        {a.cappedEarned}/{a.maxScore}
                      </span>
                      {isOverCap && (
                        <div className="text-[10px] font-mono text-emerald-400">
                          (gốc {a.rawEarned}đ, trần {a.maxScore})
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="h-2 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-violet-600 to-sky-400 transition-all"
                    />
                  </div>

                  {a.items.length > 0 ? (
                    <div className="space-y-1.5 pt-1">
                      {a.items.map((item) => (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800/80 flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            {editingTitleId === item.id && onEditActivityTitle ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={editingTitleDraft}
                                  onChange={(e) => setEditingTitleDraft(e.target.value)}
                                  className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-900 border border-violet-500/60 text-xs text-white"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (editingTitleDraft.trim()) {
                                      await onEditActivityTitle(item.id, editingTitleDraft.trim());
                                    }
                                    setEditingTitleId(null);
                                  }}
                                  title="Lưu tên mới"
                                  className="p-1 rounded bg-emerald-600 text-white cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTitleId(null)}
                                  title="Hủy sửa"
                                  className="p-1 rounded bg-slate-800 text-slate-300 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <div className="font-medium text-slate-200 leading-snug break-words">
                                {item.eventName}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-400 mt-0.5 break-words">
                              {item.evidenceDetail} • {item.eventType}
                              {item.origin === 'manual' && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px]">
                                  Nhập tay
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-mono font-bold text-[11px]">
                              +{item.score}
                            </span>
                            {onEditActivityTitle && editingTitleId !== item.id && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTitleId(item.id);
                                  setEditingTitleDraft(item.eventName);
                                }}
                                title="Sửa tên hiển thị (giữ qua các lần nhập PDF sau)"
                                className="p-1 rounded text-slate-500 hover:text-sky-300 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void onDeleteActivity(item.id)}
                              title="Xóa minh chứng"
                              className="p-1 rounded text-slate-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Chưa có minh chứng hoạt động trong Điều này (còn trống {a.remainingCap}đ).
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Unified DRL Timeline (BOTH OU Transcript .xlsx + Imported PDF Semesters like 253!) */}
          {drlHistory.length > 0 && (
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  Lịch sử Điểm rèn luyện theo từng học kỳ
                </h3>
                <p className="text-xs text-slate-400">
                  Gồm điểm chính thức từ Bảng điểm (.xlsx) và các kỳ đã nhập minh chứng từ renluyensv.ou.edu.vn. Chạm vào từng kỳ để xem chi tiết Điều 1–6.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                {drlHistory.map((h) => {
                  const isSelected = h.key === activeSemester;
                  const hasOfficial = h.officialScore !== null;
                  const isFullScore = hasOfficial || h.pdfHasFullBase;
                  const displayScore = hasOfficial ? h.officialScore! : h.pdfCappedScore;
                  const cls = isFullScore
                    ? classifyDrlScore(displayScore, h.key)
                    : { label: `${h.pdfCount} minh chứng PDF`, color: 'text-violet-400' };
                  return (
                    <button
                      key={h.key}
                      type="button"
                      onClick={() => onSelectSemester(h.key)}
                      className={`text-left p-3 rounded-xl border space-y-1 transition cursor-pointer ${
                        isSelected
                          ? 'bg-violet-500/15 border-violet-500/50 ring-1 ring-violet-500/30'
                          : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                        <span>{formatOuSemesterShort(h.key)}</span>
                        {h.key.length === 5 && (
                          <span className="font-mono text-[10px] opacity-75">
                            {h.key.slice(2)}
                          </span>
                        )}
                      </div>
                      <div className={`text-2xl font-bold ${cls.color}`}>
                        {isFullScore ? displayScore : `+${displayScore}đ`}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-300 truncate">
                        {hasOfficial
                          ? h.officialRank || cls.label
                          : h.pdfHasFullBase
                            ? `${cls.label} (PDF)`
                            : cls.label}
                      </div>
                      {h.pdfCount > 0 && hasOfficial ? (
                        Math.abs(h.officialScore! - h.pdfCappedScore) <= 0.05 ? (
                          <div className="text-[10px] text-emerald-300 font-medium">
                            Khớp PDF ({h.pdfCount} MC)
                          </div>
                        ) : (
                          <div className="text-[10px] text-amber-300 font-medium">
                            PDF {h.pdfCappedScore}đ • Lệch{' '}
                            {Math.round(Math.abs(h.officialScore! - h.pdfCappedScore) * 10) / 10}đ
                          </div>
                        )
                      ) : h.pdfCount > 0 && isFullScore ? (
                        <div className="text-[10px] text-violet-300">
                          {h.pdfCount} minh chứng
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* SUBTAB 2: UPCOMING DRL EVENTS WITH OU SMARTGRADE-STYLE FILTERS */
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm sự kiện ĐRL (Workshop, Cuộc thi...)"
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                value={articleFilter === 'all' ? 'all' : String(articleFilter)}
                onChange={(e) =>
                  setArticleFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">Tất cả Điều (1–5)</option>
                {OU_DRL_ARTICLES.map((a) => (
                  <option key={a.article} value={a.article}>
                    Điều {a.article}
                  </option>
                ))}
              </select>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as DrlEventType | 'all')}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">Mọi loại sự kiện</option>
                {OU_DRL_EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={formatFilter}
                onChange={(e) => setFormatFilter(e.target.value as DrlFormat | 'all')}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">Online &amp; Offline</option>
                <option value="online">Online</option>
                <option value="offline">Offline</option>
              </select>

              <select
                value={campusFilter}
                onChange={(e) => setCampusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">Mọi cơ sở</option>
                {OU_DRL_CAMPUSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredUpcoming.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-2.5">
              <Filter className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-200">
                Chưa có sự kiện ĐRL nào trong danh sách săn slot
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Khi thấy bài đăng ĐRL trên Facebook Đoàn–Hội hoặc <code className="text-slate-200">renluyensv.ou.edu.vn</code>, bấm <strong>&ldquo;Thêm sự kiện&rdquo;</strong> để lưu lại và tự động đặt nhắc <strong>Email + Push Notification</strong> trước giờ mở đăng ký!
              </p>
              <button
                type="button"
                onClick={() => onOpenAddEvent('upcoming')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Thêm sự kiện ĐRL mới
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredUpcoming.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-violet-500/15 text-violet-300">
                        Điều {ev.article} • +{ev.score}đ
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] bg-slate-800 text-slate-300">
                        {ev.eventType}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
                          ev.format === 'online'
                            ? 'bg-cyan-500/15 text-cyan-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {ev.format === 'online' ? (
                          <Wifi className="w-3 h-3" />
                        ) : (
                          <Building2 className="w-3 h-3" />
                        )}
                        {ev.campus}
                      </span>
                    </div>

                    <div className="font-semibold text-sm text-white">{ev.eventName}</div>

                    {ev.registerDeadline && (
                      <div className="text-xs text-amber-300">
                        Mở / Hạn đăng ký: <strong>{formatDateTimeVN(ev.registerDeadline)}</strong>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {ev.sourceUrl && (
                      <a
                        href={ev.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-sky-300"
                        title="Mở link đăng ký"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void onCreateReminderForEvent(ev)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 whitespace-nowrap cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5 shrink-0" />
                      Đặt nhắc
                    </button>
                    <button
                      type="button"
                      onClick={() => void onMarkEventEarned(ev)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Đã tham gia
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteActivity(ev.id)}
                      title="Xóa"
                      className="p-2 rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
