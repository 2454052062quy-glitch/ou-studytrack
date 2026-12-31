import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Filter,
  MapPin,
  Plus,
  User,
} from 'lucide-react';
import {
  formatPeriodList,
  OU_CAMPUS_LABELS,
  type CourseComponentRole,
  type CourseGroupStructureInfo,
  type PlannerCourseGroup,
} from '../lib/ouPlannerEngine';
import type {
  ManualCourseCardModel,
  ManualRowStatusSummary,
} from '../lib/manualPlannerView';

interface ManualCourseCardsViewProps {
  cards: ManualCourseCardModel[];
  catalogLength: number;
  hasActiveFilters: boolean;
  expandedCourses: Set<string>;
  onToggleCourseExpanded: (courseCode: string) => void;
  onToggleGroup: (group: PlannerCourseGroup) => void;
  evaluateRowStatus: (group: PlannerCourseGroup) => ManualRowStatusSummary;
  splitNhomAndTo: (
    groupCode: string,
    info?: CourseGroupStructureInfo | null,
  ) => { nhom: string; to: string };
  onClearFilters: () => void;
  onFocusSingleCourse: (courseCode: string) => void;
  onCopyGroupCode: (group: PlannerCourseGroup, info?: CourseGroupStructureInfo | null) => void;
  copiedCodeKey: string | null;
}

const DAY_SHORT: Record<number, string> = {
  2: 'T2',
  3: 'T3',
  4: 'T4',
  5: 'T5',
  6: 'T6',
  7: 'T7',
  8: 'CN',
};

const COURSES_PAGE_SIZE = 24;

function formatYmdShort(ymd: string): string {
  if (!ymd) return '';
  const [, m, d] = ymd.split('-');
  return d && m ? `${d}/${m}` : ymd;
}

function getRoleDisplayLabel(role: CourseComponentRole): string {
  if (role === 'lt') return 'lý thuyết';
  if (role === 'th') return 'thực hành';
  return 'nhóm';
}

function RoleTag({ role }: { role: CourseComponentRole }) {
  if (role === 'lt') {
    return (
      <span className="inline-flex items-center px-1.5 py-[1px] rounded text-[10px] font-bold leading-4 bg-sky-500/15 text-sky-300 border border-sky-500/35 shrink-0">
        LT
      </span>
    );
  }
  if (role === 'th') {
    return (
      <span className="inline-flex items-center px-1.5 py-[1px] rounded text-[10px] font-bold leading-4 bg-rose-500/15 text-rose-300 border border-rose-500/35 shrink-0">
        TH
      </span>
    );
  }
  return null;
}

function GroupOptionCardRow({
  group,
  status,
  splitNhomAndTo,
  onToggleGroup,
  onCopyGroupCode,
  copiedCodeKey,
  isSearchHighlight,
  indented = false,
}: {
  group: PlannerCourseGroup;
  status: ManualRowStatusSummary;
  splitNhomAndTo: ManualCourseCardsViewProps['splitNhomAndTo'];
  onToggleGroup: (g: PlannerCourseGroup) => void;
  onCopyGroupCode: ManualCourseCardsViewProps['onCopyGroupCode'];
  copiedCodeKey: string | null;
  isSearchHighlight: boolean;
  indented?: boolean;
}) {
  const [showAllSessions, setShowAllSessions] = useState(false);
  const { isPicked, info, role, directConflicts, companionConflict } = status;
  const firstDirect = directConflicts[0] ?? null;
  const { nhom, to } = splitNhomAndTo(group.groupCode, info);
  const totalSessions = Object.keys(group.dateMasks).length;
  const hasMultiplePatterns = group.patterns.length > 1;
  const visiblePatterns = showAllSessions ? group.patterns : group.patterns.slice(0, 1);
  const lecturerText = group.lecturers.filter(Boolean).join(', ') || 'Chưa có thông tin';
  const copyKey = `card-${group.id}`;
  const isCopied = copiedCodeKey === copyKey;
  const roleLabel = getRoleDisplayLabel(role);

  const containerCls =
    isPicked && firstDirect
      ? 'bg-rose-500/15 border-rose-500/45'
      : isPicked
        ? 'bg-sky-500/12 border-sky-500/45'
        : firstDirect || companionConflict
          ? 'bg-rose-500/[0.06] border-rose-500/30'
          : isSearchHighlight
            ? 'bg-amber-500/10 border-amber-400/45'
            : 'bg-slate-950/60 border-slate-800/90 hover:border-slate-700';

  return (
    <div
      className={`rounded-xl border transition ${containerCls} ${
        indented ? 'ml-2 sm:ml-3' : ''
      }`}
    >
      <div className="flex items-start gap-2 p-2.5 sm:p-3">
        {/* Dedicated, isolated 44x44+ tick button — separate from detail/copy buttons so 1 tap toggles exactly once (UI13) */}
        <button
          type="button"
          role="checkbox"
          aria-checked={isPicked}
          aria-label={`Chọn ${group.courseCode} ${roleLabel} ${group.groupCode}`}
          onClick={() => onToggleGroup(group)}
          className="flex-1 min-w-0 min-h-[44px] flex items-start gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-lg cursor-pointer"
        >
          <span
            aria-hidden="true"
            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
              isPicked
                ? firstDirect
                  ? 'bg-rose-600 border-rose-500 text-white'
                  : 'bg-sky-600 border-sky-500 text-white'
                : 'bg-slate-900 border-slate-600 text-transparent'
            }`}
          >
            <Check className="w-3.5 h-3.5 stroke-[3]" />
          </span>

          <div className="flex-1 min-w-0 space-y-1.5">
            {/* Top metadata line: Role + Group/Tổ + Class + Status badge right next to selection (DK13 / QA05) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <RoleTag role={role} />
              <span className="font-mono text-xs font-bold text-white break-all">
                {nhom}
              </span>
              {to !== '-' && (
                <span className="inline-flex items-center px-1.5 py-[1px] rounded bg-rose-500/15 text-rose-300 font-mono font-bold text-[11px]">
                  Tổ {to}
                </span>
              )}
              {group.className && (
                <span className="text-[11px] text-slate-400 font-medium">
                  • {group.className}
                </span>
              )}
              {isSearchHighlight && (
                <span className="px-1.5 py-[1px] rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                  Khớp tìm kiếm
                </span>
              )}
            </div>

            {/* Status chip (exact same evaluation & message as Table view!) */}
            <div className="flex flex-wrap items-center gap-1.5">
              {isPicked && firstDirect ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/25 text-rose-200 text-[11px] font-semibold leading-snug">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  Đã chọn • Trùng {firstDirect.groupB.courseCode} (
                  {formatYmdShort(firstDirect.firstDate)},{' '}
                  {formatPeriodList(firstDirect.firstOverlappingPeriods)} •{' '}
                  {firstDirect.totalConflictCount}b)
                </span>
              ) : isPicked ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[11px] font-semibold">
                  <Check className="w-3 h-3 shrink-0" />
                  Đã chọn
                </span>
              ) : firstDirect ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 text-[11px] font-medium leading-snug">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  Trùng {firstDirect.groupB.courseCode} (
                  {formatYmdShort(firstDirect.firstDate)},{' '}
                  {formatPeriodList(firstDirect.firstOverlappingPeriods)} •{' '}
                  {firstDirect.totalConflictCount}b)
                </span>
              ) : companionConflict ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 text-[11px] font-medium leading-snug">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  LT đi kèm ({companionConflict.companionGroup.groupCode}) trùng{' '}
                  {companionConflict.detail.groupB.courseCode} (
                  {formatYmdShort(companionConflict.detail.firstDate)} •{' '}
                  {companionConflict.detail.totalConflictCount}b)
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[11px] font-medium">
                  Hợp lệ
                </span>
              )}
            </div>

            {/* Lecturer */}
            <div className="flex items-start gap-1.5 text-[11.5px] text-slate-300">
              <User className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
              <span className="break-words leading-snug">{lecturerText}</span>
            </div>

            {/* Schedule patterns (shows summary + all details when expanded — never fakes 1 session as whole term) */}
            <div className="space-y-1">
              {visiblePatterns.map((p, idx) => {
                const campusLabel = OU_CAMPUS_LABELS[p.campus] || 'Khác';
                const roomText = p.room?.trim() || 'Chưa có phòng';
                return (
                  <div
                    key={`${group.id}-p-${idx}`}
                    className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-200 leading-snug"
                  >
                    <span className="inline-flex items-center gap-1 font-semibold text-white">
                      <Clock className="w-3 h-3 text-sky-400 shrink-0" />
                      {DAY_SHORT[p.dayOfWeek] ?? `T${p.dayOfWeek}`} T{p.startPeriod}–
                      {p.startPeriod + p.periodCount - 1}
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                      {p.isOnline ? (
                        <span className="text-teal-300 font-semibold">Online • {roomText}</span>
                      ) : (
                        <span>
                          {roomText} ({campusLabel})
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      ({p.dateRangeRaw || 'Chưa rõ ngày'})
                    </span>
                  </div>
                );
              })}
              {hasMultiplePatterns && !showAllSessions && (
                <div className="text-[11px] text-sky-300/90 font-medium">
                  +{group.patterns.length - 1} khung lịch khác • Tổng {totalSessions} buổi học
                </div>
              )}
            </div>
          </div>
        </button>

        {/* Secondary actions separated cleanly from tick target (Copy group code) */}
        <div className="flex flex-col items-end gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onCopyGroupCode(group, info)}
            aria-label={`Sao chép mã ${group.courseCode} ${group.groupCode}`}
            title="Sao chép mã môn & nhóm"
            className="min-w-[40px] min-h-[40px] px-2 rounded-lg border border-slate-700/80 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white inline-flex items-center justify-center gap-1 text-[11px] font-semibold transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            {isCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Separate multi-session detail toggle bar (never triggers checkbox toggle!) */}
      {hasMultiplePatterns && (
        <div className="px-3 pb-2.5 pt-0.5 flex items-center justify-between gap-2 border-t border-slate-800/60">
          <button
            type="button"
            aria-expanded={showAllSessions}
            onClick={() => setShowAllSessions((v) => !v)}
            className="min-h-[36px] inline-flex items-center gap-1 text-[11.5px] font-semibold text-sky-300 hover:text-sky-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded"
          >
            {showAllSessions ? (
              <>
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                Thu gọn lịch chi tiết
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                Xem đủ {group.patterns.length} khung lịch ({totalSessions} buổi)
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

export function ManualCourseCardsView({
  cards,
  catalogLength,
  hasActiveFilters,
  expandedCourses,
  onToggleCourseExpanded,
  onToggleGroup,
  evaluateRowStatus,
  splitNhomAndTo,
  onClearFilters,
  onFocusSingleCourse,
  onCopyGroupCode,
  copiedCodeKey,
}: ManualCourseCardsViewProps) {
  const [visibleCoursesLimit, setVisibleCoursesLimit] = useState(COURSES_PAGE_SIZE);

  // Distinct empty state: catalog not imported yet vs filter returned 0 matches (UI04 & UI11)
  if (catalogLength === 0) {
    return (
      <div className="p-5 rounded-xl border border-dashed border-slate-700 bg-slate-950/40 text-center space-y-1.5">
        <p className="text-sm font-semibold text-slate-200">
          Chưa nạp kho môn học mở từ file Excel
        </p>
        <p className="text-xs text-slate-400 leading-relaxed">
          Hãy nạp file Excel danh sách môn mở ở khung <strong>Kho môn học mở</strong> phía trên để bắt đầu chọn nhóm ở dạng thẻ hoặc dạng bảng.
        </p>
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/40 text-center space-y-2.5">
        <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-slate-800 text-slate-400">
          <Filter className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-slate-200">
            Không tìm thấy nhóm học nào khớp bộ lọc
          </p>
          <p className="text-xs text-slate-400">
            Các nhóm bạn đã tick vẫn được giữ nguyên trong phương án và lưới lịch.
          </p>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition cursor-pointer"
          >
            Xóa bộ lọc
          </button>
        )}
      </div>
    );
  }

  const displayedCards = cards.slice(0, visibleCoursesLimit);
  const remainingCourses = Math.max(0, cards.length - displayedCards.length);

  return (
    <div className="space-y-2.5 pb-2">
      {displayedCards.map((card) => {
        const isExpanded = expandedCourses.has(card.courseCode);
        const matchedSet = new Set(card.matchedGroupIds);

        // Selection summary text shown on collapsed card header (G.5.1)
        const selectionParts: string[] = [];
        if (card.selectedLt) selectionParts.push(`LT ${card.selectedLt.groupCode}`);
        if (card.selectedTh) selectionParts.push(`TH ${card.selectedTh.groupCode}`);
        if (card.selectedSingles.length > 0) {
          selectionParts.push(
            card.selectedSingles.map((s) => `Nhóm ${s.groupCode}`).join(', '),
          );
        }
        const selectionSummaryText = selectionParts.join(' · ');

        const cardBorderCls =
          card.completionBadge === 'conflict'
            ? 'border-rose-500/45 bg-rose-950/15'
            : card.completionBadge === 'missing_th' || card.completionBadge === 'missing_lt'
              ? 'border-amber-500/45 bg-amber-950/10'
              : card.completionBadge === 'complete_pair' ||
                  card.completionBadge === 'selected_single'
                ? 'border-sky-500/40 bg-slate-900/90'
                : 'border-slate-800 bg-slate-950/45';

        return (
          <section
            key={card.courseCode}
            aria-label={`${card.courseCode} ${card.courseName}`}
            className={`rounded-2xl border transition overflow-hidden ${cardBorderCls}`}
          >
            {/* Card Header — tap ONLY expands/collapses; NEVER auto-ticks any group (G.5.1) */}
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => onToggleCourseExpanded(card.courseCode)}
              className="w-full min-h-[56px] px-3.5 py-3 flex items-start justify-between gap-2.5 text-left hover:bg-slate-800/35 transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400"
            >
              <div className="flex-1 min-w-0 space-y-1">
                <div className="text-sm font-bold text-white leading-snug break-words">
                  {card.courseName}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-400">
                  <span className="font-mono font-bold text-sky-400">{card.courseCode}</span>
                  <span>• {card.credits} TC</span>
                  <span>
                    •{' '}
                    {card.hiddenGroupsCount > 0
                      ? `Hiện ${card.visibleGroupsCount}/${card.totalGroupsInCatalog} nhóm`
                      : `${card.totalGroupsInCatalog} nhóm`}
                  </span>
                  {card.hasSplitLtTh && (
                    <span className="px-1.5 py-[1px] rounded bg-slate-800 text-slate-300 text-[10px] font-semibold">
                      Có LT + TH
                    </span>
                  )}
                </div>

                {/* Selected summary & explicit text status pills (distinguishes Đã đủ nhóm vs Đã chọn) */}
                {(selectionSummaryText || card.completionBadge !== 'none') && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {selectionSummaryText && (
                      <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-200 font-mono text-[11px] font-semibold break-all">
                        {selectionSummaryText}
                      </span>
                    )}
                    {card.completionBadge === 'conflict' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-200 text-[11px] font-bold">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        Trùng lịch
                      </span>
                    )}
                    {card.completionBadge === 'missing_th' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 text-[11px] font-bold">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        Thiếu TH
                      </span>
                    )}
                    {card.completionBadge === 'missing_lt' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 text-[11px] font-bold">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        Thiếu LT
                      </span>
                    )}
                    {card.completionBadge === 'complete_pair' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[11px] font-bold">
                        <Check className="w-3 h-3 shrink-0" />
                        Đã đủ nhóm
                      </span>
                    )}
                    {card.completionBadge === 'selected_single' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[11px] font-bold">
                        <Check className="w-3 h-3 shrink-0" />
                        Đã chọn
                      </span>
                    )}
                  </div>
                )}
              </div>

              <span
                aria-hidden="true"
                className="w-9 h-9 rounded-xl bg-slate-800/80 border border-slate-700/70 flex items-center justify-center text-slate-300 shrink-0 mt-0.5"
              >
                {isExpanded ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </button>

            {/* Expanded Card Body */}
            {isExpanded && (
              <div className="px-3 pb-3.5 pt-2 border-t border-slate-800/80 space-y-3">
                {/* Filter warning when companion or sibling groups are hidden by active filter (G.5.2) */}
                {card.hiddenGroupsCount > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11.5px] text-amber-200 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Bộ lọc hiện đang ẩn <strong>{card.hiddenGroupsCount} nhóm khác</strong> của môn này
                      {card.companionHiddenByFilter ? ' (bao gồm phần LT/TH đi kèm)' : ''}.
                    </span>
                    <button
                      type="button"
                      onClick={() => onFocusSingleCourse(card.courseCode)}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-bold text-[11px] cursor-pointer"
                    >
                      Xem đủ {card.totalGroupsInCatalog} nhóm môn này
                    </button>
                  </div>
                )}

                {/* Quick "+ Chọn kèm LT/TH" strip when mid-selection on a split course */}
                {card.missingRole && card.missingCompanionSuggestions.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-[11.5px] text-sky-200 space-y-2">
                    <div className="font-semibold">
                      {card.missingRole === 'th'
                        ? `Đang thiếu ca Thực hành đi kèm (${card.missingCompanionSuggestions.length} ca phù hợp):`
                        : 'Đang thiếu nhóm Lý thuyết đi kèm:'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {card.missingCompanionSuggestions.map((sg) => (
                        <button
                          key={sg.id}
                          type="button"
                          onClick={() => onToggleGroup(sg)}
                          className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11.5px] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          Chọn kèm {card.missingRole === 'th' ? 'TH' : 'LT'} {sg.groupCode}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* LT + compatible TH clusters */}
                {card.ltClusters.map((cluster) => (
                  <div
                    key={cluster.clusterKey}
                    className="space-y-2 rounded-xl bg-slate-900/50 border border-slate-800/70 p-2.5"
                  >
                    {cluster.ltGroup ? (
                      <GroupOptionCardRow
                        group={cluster.ltGroup}
                        status={evaluateRowStatus(cluster.ltGroup)}
                        splitNhomAndTo={splitNhomAndTo}
                        onToggleGroup={onToggleGroup}
                        onCopyGroupCode={onCopyGroupCode}
                        copiedCodeKey={copiedCodeKey}
                        isSearchHighlight={matchedSet.has(cluster.ltGroup.id)}
                      />
                    ) : cluster.hiddenLtGroup ? (
                      <div className="px-2.5 py-2 rounded-lg bg-slate-900/90 border border-dashed border-slate-700 text-[11.5px] text-slate-300 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Nhóm LT đi kèm{' '}
                          <strong className="font-mono text-sky-300">
                            {cluster.hiddenLtGroup.groupCode}
                          </strong>{' '}
                          đang bị ẩn bởi bộ lọc.
                        </span>
                        <button
                          type="button"
                          onClick={() => onToggleGroup(cluster.hiddenLtGroup!)}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-200 font-semibold text-[11px] cursor-pointer"
                        >
                          {evaluateRowStatus(cluster.hiddenLtGroup).isPicked
                            ? `Bỏ chọn LT ${cluster.hiddenLtGroup.groupCode}`
                            : `+ Chọn LT ${cluster.hiddenLtGroup.groupCode}`}
                        </button>
                      </div>
                    ) : null}

                    {cluster.thGroups.length > 0 && (
                      <div className="space-y-1.5 pt-0.5">
                        <div className="pl-2 sm:pl-3 text-[11px] font-bold text-rose-300/90 uppercase tracking-wide flex flex-wrap items-center gap-1.5">
                          <span>
                            {cluster.totalThInCatalog > 1
                              ? `Thực hành · Chọn 1 trong ${cluster.totalThInCatalog} ca`
                              : 'Thực hành · 1 ca đi kèm'}
                          </span>
                          {cluster.hiddenThCount > 0 && (
                            <span className="normal-case font-medium text-amber-300">
                              (đang ẩn {cluster.hiddenThCount} ca khác theo bộ lọc)
                            </span>
                          )}
                        </div>
                        {cluster.thGroups.map((th) => (
                          <GroupOptionCardRow
                            key={th.id}
                            group={th}
                            status={evaluateRowStatus(th)}
                            splitNhomAndTo={splitNhomAndTo}
                            onToggleGroup={onToggleGroup}
                            onCopyGroupCode={onCopyGroupCode}
                            copiedCodeKey={copiedCodeKey}
                            isSearchHighlight={matchedSet.has(th.id)}
                            indented
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {/* Independent standalone groups (NO fake TH section created!) */}
                {card.standaloneGroups.length > 0 && (
                  <div className="space-y-2">
                    {card.standaloneGroups.map((sg) => (
                      <GroupOptionCardRow
                        key={sg.id}
                        group={sg}
                        status={evaluateRowStatus(sg)}
                        splitNhomAndTo={splitNhomAndTo}
                        onToggleGroup={onToggleGroup}
                        onCopyGroupCode={onCopyGroupCode}
                        copiedCodeKey={copiedCodeKey}
                        isSearchHighlight={matchedSet.has(sg.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}

      {remainingCourses > 0 && (
        <div className="pt-1 text-center">
          <button
            type="button"
            onClick={() => setVisibleCoursesLimit((prev) => prev + COURSES_PAGE_SIZE)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-100 transition cursor-pointer"
          >
            Xem thêm môn ({displayedCards.length}/{cards.length} môn đang hiển thị)
          </button>
        </div>
      )}
    </div>
  );
}
