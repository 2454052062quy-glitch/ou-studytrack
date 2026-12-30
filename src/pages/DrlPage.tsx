import { useMemo, useState } from 'react';
import {
  Award,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Filter,
  Plus,
  Search,
  Trash2,
  Wifi,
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
  computeCappedDrlTotal,
  formatOuSemesterLabel,
  formatOuSemesterShort,
  getOuDrlArticlesForSemester,
  isNewDrlRegulation,
  normalizeOuSemesterKey,
  OU_DRL_ARTICLES,
  OU_DRL_CAMPUSES,
  OU_DRL_EVENT_TYPES,
} from '../lib/ouDrlParser';
import { formatDateTimeVN } from '../lib/dateUtils';

interface DrlPageProps {
  semesterKey: string;
  selectedSemester: string;
  onSelectSemester: (sem: string) => void;
  activities: DrlActivity[];
  summaries: SemesterSummary[];
  onOpenImport: () => void;
  onOpenAddEvent: (status: 'upcoming' | 'earned') => void;
  onMarkEventEarned: (activity: DrlActivity) => Promise<void>;
  onCreateReminderForEvent: (activity: DrlActivity) => Promise<void>;
  onDeleteActivity: (id: string) => Promise<void>;
}

export function DrlPage({
  semesterKey,
  selectedSemester,
  onSelectSemester,
  activities,
  summaries,
  onOpenImport,
  onOpenAddEvent,
  onMarkEventEarned,
  onCreateReminderForEvent,
  onDeleteActivity,
}: DrlPageProps) {
  const [subTab, setSubTab] = useState<'progress' | 'events'>('progress');
  // Base score estimate for automatic points not yet printed mid-semester (TT 40/2026: Điều 1 nội quy 25đ + Điều 2 GPA ~14đ = 39đ; legacy: ~50đ)
  const [estimatedBaseScore, setEstimatedBaseScore] = useState<number>(40);

  // Filters inspired by OU SmartGrade (/diem-ren-luyen)
  const [search, setSearch] = useState('');
  const [articleFilter, setArticleFilter] = useState<number | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<DrlEventType | 'all'>('all');
  const [formatFilter, setFormatFilter] = useState<DrlFormat | 'all'>('all');
  const [campusFilter, setCampusFilter] = useState<string>('all');

  const activeSemester = normalizeOuSemesterKey(selectedSemester || semesterKey);

  const activeItems = useMemo(
    () => activities.filter((a) => !a.deletedAt),
    [activities],
  );

  // Collect all selectable semesters: common OU terms + any semester with imported ĐRL items + transcript summaries
  const availableSemesters = useMemo(() => {
    const set = new Set<string>(buildCommonOuSemesterKeys(semesterKey));
    set.add(activeSemester);
    for (const a of activeItems) {
      if (a.status === 'earned' && a.semesterKey) {
        set.add(normalizeOuSemesterKey(a.semesterKey));
      }
    }
    for (const s of summaries) {
      if (s.semesterOrder > 0) {
        set.add(String(s.semesterOrder));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [semesterKey, activeSemester, activeItems, summaries]);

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
  const semesterArticles = useMemo(
    () =>
      getOuDrlArticlesForSemester(
        activeSemester,
        !isNewReg && earnedItems.some((a) => a.article === 6),
      ),
    [activeSemester, isNewReg, earnedItems],
  );

  const articleBreakdown = useMemo(() => {
    return semesterArticles.map((meta) => {
      const items = earnedItems.filter((a) => a.article === meta.article);
      const rawEarned = items.reduce((acc, i) => acc + i.score, 0);
      const cappedEarned = Math.min(meta.maxScore, rawEarned);
      return {
        ...meta,
        items,
        rawEarned,
        cappedEarned,
        remainingCap: Math.max(0, meta.maxScore - cappedEarned),
      };
    });
  }, [semesterArticles, earnedItems]);

  const earnedActivityTotal = useMemo(
    () => Math.min(100, articleBreakdown.reduce((acc, a) => acc + a.cappedEarned, 0)),
    [articleBreakdown],
  );

  // Official score for currently viewed semester (if already finalized in Diem.xlsx)
  const officialSummaryForSelected = useMemo(
    () =>
      summaries.find(
        (s) => String(s.semesterOrder) === activeSemester && s.drlScore !== null,
      ) ?? null,
    [summaries, activeSemester],
  );

  // Detect if the imported PDF already contains automatic base points (e.g. finalized semester like 253 with Điều 1 + Điều 2 = 85đ)
  const isCompletePdfSemester = useMemo(
    () => earnedItems.some((a) => a.article === 1) && earnedActivityTotal >= 45,
    [earnedItems, earnedActivityTotal],
  );

  const projectedTotal =
    officialSummaryForSelected?.drlScore ??
    (isCompletePdfSemester
      ? earnedActivityTotal
      : Math.min(100, estimatedBaseScore + earnedActivityTotal));
  const projectedRank = classifyDrlScore(projectedTotal, activeSemester);

  // Unified DRL history across BOTH Diem.xlsx finalized scores AND semesters imported via PDF/Paste (e.g. HK3 25-26 / 253 = 85đ!)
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
        const pdfCappedScore = computeCappedDrlTotal(semItems, key);
        const pdfHasFullBase =
          semItems.some((a) => a.article === 1) && pdfCappedScore >= 45;

        return {
          key,
          order: Number(key) || 0,
          officialScore: off?.drlScore ?? null,
          officialRank: off?.drlRank ?? '',
          pdfCappedScore,
          pdfCount: semItems.length,
          pdfHasFullBase,
        };
      })
      .sort((a, b) => a.order - b.order);
  }, [summaries, activeItems]);

  const latestCumDrlEntry = useMemo(() => {
    const withCum = [...summaries]
      .filter((s) => s.cumDrlScore !== null && s.semesterOrder > 0)
      .sort((a, b) => b.semesterOrder - a.semesterOrder);
    return withCum[0] ?? null;
  }, [summaries]);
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-400 leading-tight">
            {isCompletePdfSemester
              ? `Tổng ĐRL (PDF) ${formatOuSemesterShort(activeSemester)}`
              : `Điểm hoạt động ${formatOuSemesterShort(activeSemester)}`}
          </div>
          <div className="text-2xl font-bold text-sky-400 mt-1.5">
            {isCompletePdfSemester ? earnedActivityTotal : `+${earnedActivityTotal}`}
            <span className="text-sm font-normal text-slate-500"> đ</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
            {earnedItems.length} minh chứng đã ghi nhận
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
          <div className="text-[11px] sm:text-xs text-slate-400 leading-tight">
            {officialSummaryForSelected
              ? 'Điểm ĐRL chính thức'
              : isCompletePdfSemester
                ? 'Xếp loại học kỳ'
                : 'Ước tính cuối kỳ'}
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
            {officialSummaryForSelected
              ? 'Đã chốt trên bảng điểm OU'
              : isCompletePdfSemester
                ? isNewReg
                  ? 'Quy chế mới TT 40/2026'
                  : 'Quy chế cũ (đã trần từng Điều)'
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
          <span className="sm:hidden">Điều 1–{semesterArticles.length} ({earnedItems.length})</span>
          <span className="hidden sm:inline">
            Tiến độ Điều 1–{semesterArticles.length} &amp; Minh chứng ({earnedItems.length})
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
          {/* Regulation Era Banner + Base Estimator (shown only for in-progress semesters without Điều 1 yet) */}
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

            {!officialSummaryForSelected && !isCompletePdfSemester && (
              <div className="pt-2.5 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs">
                  <div className="font-semibold text-slate-200">
                    Điểm nền tự động cuối kỳ ({isNewReg ? 'Điều 1 nội quy 25đ + GPA Điều 2' : 'GPA Điều 1 + Nội quy Điều 2'}):{' '}
                    <strong className="text-sky-300">{estimatedBaseScore} điểm</strong>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Kéo để ước lượng phần điểm cố định cuối kỳ cộng thêm với +{earnedActivityTotal}đ minh chứng hiện có.
                  </p>
                </div>
                <input
                  type="range"
                  min={20}
                  max={65}
                  step={1}
                  value={estimatedBaseScore}
                  onChange={(e) => setEstimatedBaseScore(Number(e.target.value))}
                  className="w-full sm:w-44 progress-slider cursor-pointer"
                />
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
                          <div className="min-w-0">
                            <div className="font-medium text-slate-200 leading-snug">
                              {item.eventName}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {item.evidenceDetail} • {item.eventType}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-mono font-bold text-[11px]">
                              +{item.score}
                            </span>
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
                      {h.pdfCount > 0 && isFullScore && (
                        <div className="text-[10px] text-violet-300">
                          {h.pdfCount} minh chứng
                        </div>
                      )}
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
