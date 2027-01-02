import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookmarkCheck,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Info,
  LayoutList,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CampusPresetId,
  CustomCampus,
  CustomScheduleHours,
  GradeRecord,
  TimetablePalette,
} from '../types/models';
import {
  buildCustomSlotStyle,
  resolveCustomSlotHex,
  sanitizeTimetablePalette,
} from '../lib/timetablePalette';
import { resolvePeriodTimeRange } from '../lib/campusPresets';
import {
  loadPersistedPlannerState,
  PLANNER_STORAGE_KEY,
  savePersistedPlannerState,
  subscribePlannerState,
  type PersistedPlannerState,
  type SavedPlan,
} from '../lib/plannerStorage';
import {
  getInitialAutoExpandedCourses,
  groupManualCoursesForCards,
  resolveInitialManualViewMode,
  saveManualViewPreference,
  type ManualPlannerViewMode,
} from '../lib/manualPlannerView';
import { ManualCourseCardsView } from './ManualCourseCardsView';
import {
  analyzeCatalogMerge,
  analyzeCourseGroupStructures,
  buildCourseGradeAdvisoryMap,
  buildCourseRegistrationUnits,
  findAllConflictsBetweenGroups,
  formatPeriodList,
  generateOptimalSchedules,
  getSwappableCourseCodes,
  groupCatalogByCourse,
  inferSemesterSpan,
  mergeCatalogGroups,
  OU_CAMPUS_LABELS,
  parseOuCatalogExcelFile,
  toggleManualGroupSelection,
  validatePlanReadiness,
  type CatalogMergeAnalysis,
  type CatalogMergeStrategy,
  type CourseComponentRole,
  type CourseGroupStructureInfo,
  type CourseRegistrationUnit,
  type CourseRequirement,
  type GroupConflictDetail,
  type OuCampusId,
  type PlannerCampusMode,
  type PlannerCourseGroup,
  type PlannerFilterConfig,
  type PlannerHalfDayMode,
  type PlannerSortMode,
  type SkippedCatalogRow,
  type SolveSchedulesOutput,
} from '../lib/ouPlannerEngine';

interface CoursePlannerPanelProps {
  grades: GradeRecord[];
  campusPreset: CampusPresetId;
  customHours: CustomScheduleHours;
  customCampuses?: CustomCampus[];
  timetablePalette?: TimetablePalette;
  onPlannerDirty?: () => void;
}

interface PendingMergePayload {
  incomingGroups: PlannerCourseGroup[];
  fileNames: string[];
  skippedRows: SkippedCatalogRow[];
  emptyFiles: string[];
  analysis: CatalogMergeAnalysis;
}

interface UndoClearSnapshot {
  catalog: PlannerCourseGroup[];
  sources: string[];
  catalogSemesterLabel: string;
  requirements: CourseRequirement[];
  plans: SavedPlan[];
  activePlanId: string;
}

const DKMH_PORTAL_URL = 'https://dkmh.ou.edu.vn/course-registration/';
const TIENICH_TKB_URL = 'https://tienichsv.ou.edu.vn/#/tkb-hocky';

/**
 * Splits an OU registration group code into `Nhóm` & `Tổ` matching `dkmh.ou.edu.vn` columns:
 * - `IM2402` (LT / single) -> `{ nhom: 'IM2402', to: '-' }`
 * - `IM2402-01` (TH) -> `{ nhom: 'IM2402', to: '01' }`
 * - `NT_CL01C` (GDTC) -> `{ nhom: 'NT_CL01C', to: '-' }`
 */
function splitOuNhomAndTo(
  groupCode: string,
  info?: CourseGroupStructureInfo | null,
): { nhom: string; to: string } {
  const raw = (groupCode || '').trim();
  if (!raw) return { nhom: '-', to: '-' };
  if (info?.role === 'th' && info.parentGroupCode) {
    const parent = info.parentGroupCode.trim();
    if (raw.toUpperCase().startsWith(parent.toUpperCase())) {
      const rest = raw.slice(parent.length).replace(/^[-_.\s]+/, '');
      if (rest) return { nhom: parent, to: rest };
    }
  }
  const dashMatch = raw.match(/^([A-Z0-9_]+)-(\d{1,2})$/i);
  if (dashMatch) {
    return { nhom: dashMatch[1], to: dashMatch[2] };
  }
  return { nhom: raw, to: '-' };
}

const DAY_LABELS: Record<number, string> = {
  2: 'Thứ 2',
  3: 'Thứ 3',
  4: 'Thứ 4',
  5: 'Thứ 5',
  6: 'Thứ 6',
  7: 'Thứ 7',
  8: 'Chủ Nhật',
};

const DAY_SHORT: Record<number, string> = {
  2: 'T2',
  3: 'T3',
  4: 'T4',
  5: 'T5',
  6: 'T6',
  7: 'T7',
  8: 'CN',
};

function normalizeSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

function formatYmdShort(ymd: string): string {
  if (!ymd) return '';
  const [, m, d] = ymd.split('-');
  return d && m ? `${d}/${m}` : ymd;
}

function getMondayOfYmd(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jsDay = dt.getUTCDay();
  const diff = jsDay === 0 ? -6 : 1 - jsDay;
  dt.setUTCDate(dt.getUTCDate() + diff);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function resolvePlanGroups(
  plan: SavedPlan,
  catalogMap: Map<string, PlannerCourseGroup>,
): PlannerCourseGroup[] {
  if (Array.isArray(plan.groups)) {
    return plan.groups;
  }
  return plan.groupIds
    .map((id) => catalogMap.get(id))
    .filter((g): g is PlannerCourseGroup => Boolean(g));
}

function loadPlannerState(): PersistedPlannerState {
  return loadPersistedPlannerState();
}

function RoleBadge({ role }: { role: CourseComponentRole }) {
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

function stepPlannerWeek(
  current: string,
  weeks: { monday: string; label: string }[],
  delta: -1 | 1,
): string {
  if (weeks.length === 0) return 'all';
  if (current === 'all') {
    return delta > 0 ? weeks[0].monday : weeks[weeks.length - 1].monday;
  }
  const idx = weeks.findIndex((w) => w.monday === current);
  if (idx === -1) return weeks[0].monday;
  const nextIdx = Math.max(0, Math.min(weeks.length - 1, idx + delta));
  return weeks[nextIdx].monday;
}

interface GridBlock {
  key: string;
  courseCode: string;
  courseName: string;
  groupCode: string;
  className: string;
  role: CourseComponentRole;
  rooms: string[];
  lecturer: string;
  dayOfWeek: number;
  startPeriod: number;
  periodCount: number;
  isOnline: boolean;
  isLab: boolean;
  dateRangeShort: string;
  sessionCount: number;
  firstDateSort: string;
}

function formatCompactRooms(rooms: string[]): string {
  if (rooms.length <= 1) return rooms[0] ?? '';
  const physical = rooms.filter((r) => !/online/i.test(r));
  const online = rooms.filter((r) => /online/i.test(r));
  if (physical.length > 0 && online.length > 0) {
    return `${physical.join(', ')} + Online`;
  }
  return rooms.join(', ');
}

function PlannerTimetableGrid({
  groups,
  structureMap,
  campusPreset,
  customHours,
  customCampuses,
  showEvening,
  onToggleShowEvening,
  eveningSessionCount = 0,
  selectedWeekMonday,
  availableWeeks = [],
  onChangeWeek,
  onSwapCourse,
  swappableCourseCodes,
  timetablePalette,
}: {
  groups: PlannerCourseGroup[];
  structureMap: Map<string, CourseGroupStructureInfo>;
  campusPreset: CampusPresetId;
  customHours: CustomScheduleHours;
  customCampuses?: CustomCampus[];
  showEvening: boolean;
  onToggleShowEvening?: (checked: boolean) => void;
  eveningSessionCount?: number;
  selectedWeekMonday: string; // 'all' or YYYY-MM-DD (Monday)
  availableWeeks?: { monday: string; label: string }[];
  onChangeWeek?: (nextWeek: string) => void;
  onSwapCourse?: (courseCode: string) => void;
  swappableCourseCodes?: Set<string>;
  timetablePalette?: TimetablePalette;
}) {
  const safePalette = useMemo(
    () => sanitizeTimetablePalette(timetablePalette),
    [timetablePalette],
  );
  const maxPeriod = showEvening ? 16 : 11;
  const periods = useMemo(
    () => Array.from({ length: maxPeriod }, (_, i) => i + 1),
    [maxPeriod],
  );

  const periodLabels = useMemo(() => {
    const map: Record<number, string> = {};
    for (let p = 1; p <= 16; p++) {
      map[p] = resolvePeriodTimeRange(
        p,
        1,
        campusPreset,
        customHours,
        customCampuses,
      ).start;
    }
    return map;
  }, [campusPreset, customHours, customCampuses]);

  const courseColorMap = useMemo(() => {
    const codes = Array.from(new Set(groups.map((g) => g.courseCode))).sort();
    const map = new Map<string, number>();
    codes.forEach((c, idx) => map.set(c, idx % 6));
    return map;
  }, [groups]);

  const weekEnd =
    selectedWeekMonday !== 'all' ? addDaysYmd(selectedWeekMonday, 6) : '';

  // Consolidate multiple single-date rows of the SAME (group, dayOfWeek, startPeriod, periodCount)
  // into ONE readable block so slots with 4–8 alternating dates (e.g. BADM2304 Sat, ITEC3406 Fri)
  // never stack 8 tiny clipped boxes that chop off courseName & className!
  const blocks = useMemo(() => {
    const bucketMap = new Map<
      string,
      {
        group: PlannerCourseGroup;
        role: CourseComponentRole;
        dayOfWeek: number;
        startPeriod: number;
        periodCount: number;
        rooms: Set<string>;
        lecturers: Set<string>;
        dates: Set<string>;
        hasOnline: boolean;
        hasOffline: boolean;
        hasLab: boolean;
        fallbackRange: string;
      }
    >();

    for (const g of groups) {
      const role = structureMap.get(g.id)?.role ?? 'single';
      for (const pat of g.patterns) {
        if (pat.startPeriod > maxPeriod) continue;
        const visibleDates =
          selectedWeekMonday !== 'all'
            ? pat.dates.filter((d) => d >= selectedWeekMonday && d <= weekEnd)
            : pat.dates;
        if (selectedWeekMonday !== 'all' && visibleDates.length === 0) continue;

        const clippedCount = Math.min(
          pat.periodCount,
          maxPeriod - pat.startPeriod + 1,
        );
        const bucketKey = `${g.id}|${pat.dayOfWeek}|${pat.startPeriod}|${clippedCount}`;
        let bucket = bucketMap.get(bucketKey);
        if (!bucket) {
          bucket = {
            group: g,
            role,
            dayOfWeek: pat.dayOfWeek,
            startPeriod: pat.startPeriod,
            periodCount: clippedCount,
            rooms: new Set<string>(),
            lecturers: new Set<string>(),
            dates: new Set<string>(),
            hasOnline: false,
            hasOffline: false,
            hasLab: false,
            fallbackRange: pat.dateRangeRaw,
          };
          bucketMap.set(bucketKey, bucket);
        }

        if (pat.room) bucket.rooms.add(pat.room);
        if (pat.lecturer) bucket.lecturers.add(pat.lecturer);
        for (const d of visibleDates) bucket.dates.add(d);
        if (pat.isOnline) {
          bucket.hasOnline = true;
        } else {
          bucket.hasOffline = true;
          if (
            /\.?PM[A-Z0-9]*/i.test(pat.room) ||
            pat.room.toUpperCase().includes('LAB')
          ) {
            bucket.hasLab = true;
          }
        }
      }
    }

    const list: GridBlock[] = [];
    for (const [key, b] of bucketMap.entries()) {
      const sortedDates = Array.from(b.dates).sort();
      const firstD = sortedDates[0] ?? '';
      const lastD = sortedDates[sortedDates.length - 1] ?? '';
      const dateRangeShort =
        firstD && lastD
          ? firstD === lastD
            ? formatYmdShort(firstD)
            : `${formatYmdShort(firstD)}–${formatYmdShort(lastD)}`
          : b.fallbackRange;

      list.push({
        key,
        courseCode: b.group.courseCode,
        courseName: b.group.courseName,
        groupCode: b.group.groupCode,
        className: b.group.className,
        role: b.role,
        rooms: Array.from(b.rooms),
        lecturer: Array.from(b.lecturers).join(', '),
        dayOfWeek: b.dayOfWeek,
        startPeriod: b.startPeriod,
        periodCount: b.periodCount,
        // Only style purely-online blocks as ONL; hybrid offline+online keeps the course's distinct hue
        isOnline: b.hasOnline && !b.hasOffline,
        isLab: b.hasLab,
        dateRangeShort,
        sessionCount: sortedDates.length || 1,
        firstDateSort: firstD || b.fallbackRange,
      });
    }
    return list;
  }, [groups, structureMap, maxPeriod, selectedWeekMonday, weekEnd]);

  // Build rowSpan occupancy per weekday (2..8)
  const occupancy = useMemo(() => {
    const map = new Map<
      string,
      { type: 'start'; items: GridBlock[]; rowSpan: number } | { type: 'covered' }
    >();

    for (let day = 2; day <= 8; day++) {
      const dayBlocks = blocks
        .filter((b) => b.dayOfWeek === day)
        .sort(
          (a, b) =>
            a.startPeriod - b.startPeriod ||
            a.firstDateSort.localeCompare(b.firstDateSort),
        );

      const covered = new Set<number>();
      for (const b of dayBlocks) {
        const startKey = `${day}|${b.startPeriod}`;
        const existing = map.get(startKey);
        if (existing && existing.type === 'start') {
          existing.items.push(b);
          existing.rowSpan = Math.max(existing.rowSpan, b.periodCount);
        } else if (!covered.has(b.startPeriod)) {
          map.set(startKey, { type: 'start', items: [b], rowSpan: b.periodCount });
        } else {
          for (let prev = b.startPeriod - 1; prev >= 1; prev--) {
            const host = map.get(`${day}|${prev}`);
            if (host && host.type === 'start') {
              host.items.push(b);
              host.rowSpan = Math.max(
                host.rowSpan,
                b.startPeriod + b.periodCount - prev,
              );
              break;
            }
          }
        }
        for (let p = b.startPeriod + 1; p < b.startPeriod + b.periodCount; p++) {
          covered.add(p);
          map.set(`${day}|${p}`, { type: 'covered' });
        }
      }
    }

    return map;
  }, [blocks]);

  const canStepWeek = Boolean(onChangeWeek && availableWeeks.length > 0);
  const isCustomPalette = safePalette.mode === 'custom';
  const hasSundayBlocks = useMemo(
    () => blocks.some((b) => b.dayOfWeek === 8),
    [blocks],
  );
  const activeWeekIdx =
    selectedWeekMonday !== 'all'
      ? availableWeeks.findIndex((w) => w.monday === selectedWeekMonday)
      : -1;
  const isFirstWeek = selectedWeekMonday !== 'all' && activeWeekIdx <= 0;
  const isLastWeek =
    selectedWeekMonday !== 'all' &&
    activeWeekIdx >= 0 &&
    activeWeekIdx >= availableWeeks.length - 1;

  const canSwapCourse = (courseCode: string) =>
    Boolean(
      onSwapCourse &&
        (!swappableCourseCodes || swappableCourseCodes.has(courseCode)),
    );

  const hasAnySwappableBlock = useMemo(
    () =>
      blocks.some((b) =>
        Boolean(
          onSwapCourse &&
            (!swappableCourseCodes || swappableCourseCodes.has(b.courseCode)),
        ),
      ),
    [blocks, onSwapCourse, swappableCourseCodes],
  );

  // QA06: Offer quick by-day view on mobile alongside full-week grid on demand
  const [gridDisplayMode, setGridDisplayMode] = useState<'day' | 'grid'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'day' : 'grid',
  );

  const blocksByDay = useMemo(() => {
    const grouped: { day: number; items: GridBlock[] }[] = [];
    for (let day = 2; day <= 8; day++) {
      const items = blocks
        .filter((b) => b.dayOfWeek === day)
        .sort(
          (a, b) =>
            a.startPeriod - b.startPeriod ||
            a.firstDateSort.localeCompare(b.firstDateSort),
        );
      if (items.length > 0) grouped.push({ day, items });
    }
    return grouped;
  }, [blocks]);

  return (
    <div className="space-y-2.5">
      {/* Unified, zero-jump view controls: Layout Mode + Time Scope + Week Stepper + Compact Legend */}
      <div className="rounded-xl bg-slate-950/65 border border-slate-800/90 p-2 sm:p-2.5 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            {/* Control A: Theo ngày | Lưới tuần (fixed geometry, never shifts) */}
            <div
              role="group"
              aria-label="Kiểu xem lịch phương án"
              className="grid grid-cols-2 sm:inline-grid gap-1 p-0.5 rounded-lg bg-slate-900 border border-slate-800 w-full sm:w-auto"
            >
              <button
                type="button"
                aria-pressed={gridDisplayMode === 'day'}
                onClick={() => setGridDisplayMode('day')}
                className={`min-h-[36px] sm:min-h-[32px] inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  gridDisplayMode === 'day'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LayoutList className="w-3.5 h-3.5 shrink-0" />
                <span>Theo ngày</span>
              </button>
              <button
                type="button"
                aria-pressed={gridDisplayMode === 'grid'}
                onClick={() => setGridDisplayMode('grid')}
                className={`min-h-[36px] sm:min-h-[32px] inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  gridDisplayMode === 'grid'
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Table2 className="w-3.5 h-3.5 shrink-0" />
                <span>Lưới tuần</span>
              </button>
            </div>

            {/* Control B: Cả học kỳ | Theo tuần (fixed geometry, never shifts) */}
            {canStepWeek && (
              <div
                role="group"
                aria-label="Phạm vi thời gian xem lịch"
                className="grid grid-cols-2 sm:inline-grid gap-1 p-0.5 rounded-lg bg-slate-900 border border-slate-800 w-full sm:w-auto"
              >
                <button
                  type="button"
                  aria-pressed={selectedWeekMonday === 'all'}
                  onClick={() => onChangeWeek?.('all')}
                  className={`min-h-[36px] sm:min-h-[32px] inline-flex items-center justify-center px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    selectedWeekMonday === 'all'
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Cả học kỳ
                </button>
                <button
                  type="button"
                  aria-pressed={selectedWeekMonday !== 'all'}
                  onClick={() => {
                    if (selectedWeekMonday === 'all' && availableWeeks.length > 0) {
                      onChangeWeek?.(availableWeeks[0].monday);
                    }
                  }}
                  className={`min-h-[36px] sm:min-h-[32px] inline-flex items-center justify-center px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    selectedWeekMonday !== 'all'
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Theo tuần
                </button>
              </div>
            )}
          </div>

          {onToggleShowEvening && (
            <label className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11.5px] font-medium text-slate-300 whitespace-nowrap shrink-0 cursor-pointer">
              <input
                type="checkbox"
                checked={showEvening}
                onChange={(e) => onToggleShowEvening(e.target.checked)}
                className="rounded accent-sky-600"
              />
              <span>Tiết tối</span>
              {!showEvening && eveningSessionCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold leading-none">
                  {eveningSessionCount}
                </span>
              )}
            </label>
          )}
        </div>

        {/* Dedicated Week Stepper Row: unfolds cleanly below Row 1 when "Theo tuần" is active so controls above NEVER jump */}
        {canStepWeek && selectedWeekMonday !== 'all' && (
          <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800/80">
            <button
              type="button"
              disabled={isFirstWeek}
              onClick={() =>
                onChangeWeek?.(stepPlannerWeek(selectedWeekMonday, availableWeeks, -1))
              }
              title="Tuần trước"
              aria-label="Tuần trước"
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-35 border border-slate-800 text-slate-200 cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              value={selectedWeekMonday}
              onChange={(e) => onChangeWeek?.(e.target.value)}
              aria-label="Chọn tuần xem lịch dự kiến"
              className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-100 cursor-pointer"
            >
              {availableWeeks.map((w) => (
                <option key={w.monday} value={w.monday}>
                  {w.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isLastWeek}
              onClick={() =>
                onChangeWeek?.(stepPlannerWeek(selectedWeekMonday, availableWeeks, 1))
              }
              title="Tuần sau"
              aria-label="Tuần sau"
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-35 border border-slate-800 text-slate-200 cursor-pointer shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Compact Color Legend + Mobile Evening toggle (fixed calm utility strip) */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pt-1.5 border-t border-slate-800/70 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span
                style={buildCustomSlotStyle(
                  isCustomPalette ? safePalette.courses[0] : null,
                )}
                className={`w-2.5 h-2.5 rounded-sm ${isCustomPalette ? '' : 'ou-course-0'} inline-block`}
              />
              LT
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                style={buildCustomSlotStyle(isCustomPalette ? safePalette.lab : null)}
                className={`w-2.5 h-2.5 rounded-sm ${isCustomPalette ? '' : 'ou-slot-lab'} inline-block`}
              />
              TH / Lab
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                style={buildCustomSlotStyle(isCustomPalette ? safePalette.online : null)}
                className={`w-2.5 h-2.5 rounded-sm ${isCustomPalette ? '' : 'ou-slot-online'} inline-block`}
              />
              Online
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {hasAnySwappableBlock && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-sky-400/90">
                <ArrowLeftRight className="w-3 h-3 shrink-0" />
                Chạm môn có nhiều nhóm để đổi
              </span>
            )}
            {onToggleShowEvening && (
              <label className="sm:hidden inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300 whitespace-nowrap cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEvening}
                  onChange={(e) => onToggleShowEvening(e.target.checked)}
                  className="rounded accent-sky-600"
                />
                <span>Tiết tối</span>
                {!showEvening && eveningSessionCount > 0 && (
                  <span className="px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold leading-none">
                    {eveningSessionCount}
                  </span>
                )}
              </label>
            )}
          </div>
        </div>
      </div>

      {gridDisplayMode === 'day' ? (
        <div className="space-y-2.5">
          {blocksByDay.length === 0 ? (
            <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/40 text-center text-xs text-slate-400">
              Không có buổi học nào trong khoảng tuần đang chọn.
            </div>
          ) : (
            blocksByDay.map(({ day, items }) => {
              const dateCol =
                selectedWeekMonday !== 'all'
                  ? ` (${formatYmdShort(addDaysYmd(selectedWeekMonday, day - 2))})`
                  : '';
              return (
                <div
                  key={`day-list-${day}`}
                  className="rounded-xl border border-slate-800 bg-slate-950/45 overflow-hidden"
                >
                  <div className="px-3 py-2 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between text-xs font-bold text-white">
                    <span>
                      {DAY_LABELS[day]}
                      {dateCol}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400">
                      {items.length} khung buổi
                    </span>
                  </div>
                  <div className="divide-y divide-slate-800/70">
                    {items.map((b) => {
                      const periodLabel = `T${b.startPeriod}–${b.startPeriod + b.periodCount - 1}`;
                      const timeRange = resolvePeriodTimeRange(
                        b.startPeriod,
                        b.periodCount,
                        campusPreset,
                        customHours,
                        customCampuses,
                      );
                      return (
                        <div
                          key={`day-item-${b.key}`}
                          className="p-3 flex items-start justify-between gap-2.5 text-xs"
                        >
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {b.role === 'lt' && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/35">
                                  LT
                                </span>
                              )}
                              {b.role === 'th' && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/35">
                                  TH
                                </span>
                              )}
                              {b.isOnline && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-teal-500/15 text-teal-300 border border-teal-500/35">
                                  Online
                                </span>
                              )}
                              <span className="font-mono font-bold text-sky-300">
                                {b.courseCode}
                              </span>
                              <span className="font-mono text-[11px] text-slate-300">
                                {b.groupCode}
                              </span>
                            </div>
                            <div className="font-semibold text-white leading-snug break-words">
                              {b.courseName}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-slate-300">
                              <span className="font-semibold text-emerald-300">
                                {periodLabel} ({timeRange.start}–{timeRange.end})
                              </span>
                              <span>• {b.rooms.join(', ') || 'Chưa có phòng'}</span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {selectedWeekMonday === 'all' && b.sessionCount > 1
                                ? `${b.sessionCount} buổi • ${b.dateRangeShort}`
                                : b.dateRangeShort}
                              {b.lecturer ? ` • ${b.lecturer}` : ''}
                            </div>
                          </div>
                          {canSwapCourse(b.courseCode) && (
                            <button
                              type="button"
                              onClick={() => onSwapCourse?.(b.courseCode)}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Đổi nhóm
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-x-auto overflow-y-hidden ou-table-scroll max-md:snap-x max-md:snap-proximity scroll-pl-11">
        <table className="w-full min-w-[920px] border-collapse table-fixed text-xs font-sans tabular-nums">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/70">
              <th className="w-11 py-2 px-1 text-center font-bold text-slate-400 border-r border-slate-800 whitespace-nowrap sticky left-0 z-20 bg-slate-950 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.28)]">
                {canStepWeek ? (
                  <button
                    type="button"
                    disabled={isFirstWeek}
                    onClick={() =>
                      onChangeWeek?.(
                        stepPlannerWeek(selectedWeekMonday, availableWeeks, -1),
                      )
                    }
                    title={
                      selectedWeekMonday === 'all' ? 'Xem tuần cuối kỳ' : 'Tuần trước'
                    }
                    aria-label="Tuần trước"
                    className="p-1 rounded hover:bg-slate-800 disabled:opacity-35 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4 mx-auto" />
                  </button>
                ) : (
                  'Tiết'
                )}
              </th>
              {[2, 3, 4, 5, 6, 7, 8].map((day) => {
                const dateCol =
                  selectedWeekMonday !== 'all'
                    ? formatYmdShort(addDaysYmd(selectedWeekMonday, day - 2))
                    : '';
                const narrowSunday = day === 8 && !hasSundayBlocks;
                return (
                  <th
                    key={day}
                    className={`py-2 px-1 text-center border-r border-slate-800 text-slate-200 max-md:snap-start ${
                      narrowSunday ? 'w-[68px]' : ''
                    }`}
                  >
                    <div className="font-bold whitespace-nowrap">
                      {narrowSunday ? 'CN' : DAY_LABELS[day]}
                    </div>
                    {dateCol && (
                      <div className="text-[10px] font-normal text-slate-400 whitespace-nowrap">
                        ({dateCol})
                      </div>
                    )}
                  </th>
                );
              })}
              <th className="w-11 py-2 px-1 text-center font-bold text-slate-400 whitespace-nowrap">
                {canStepWeek ? (
                  <button
                    type="button"
                    disabled={isLastWeek}
                    onClick={() =>
                      onChangeWeek?.(
                        stepPlannerWeek(selectedWeekMonday, availableWeeks, 1),
                      )
                    }
                    title={
                      selectedWeekMonday === 'all' ? 'Xem từ Tuần 1' : 'Tuần sau'
                    }
                    aria-label="Tuần sau"
                    className="p-1 rounded hover:bg-slate-800 disabled:opacity-35 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4 mx-auto" />
                  </button>
                ) : (
                  'Giờ'
                )}
              </th>
            </tr>
          </thead>
          <tbody>
            {periods.map((period) => (
              <tr
                key={period}
                className={`border-b border-slate-800/70 ${
                  period === 6 || period === 12 ? 'bg-slate-950/40' : ''
                }`}
              >
                <td
                  className={`ou-period-cell h-11 text-white font-semibold text-center px-1 border-r border-slate-800/60 select-none text-[11px] whitespace-nowrap sticky left-0 z-10 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.28)] ${
                    period >= 12 ? 'bg-indigo-700' : 'bg-sky-600'
                  }`}
                >
                  Tiết {period}
                </td>

                {[2, 3, 4, 5, 6, 7, 8].map((day) => {
                  const cell = occupancy.get(`${day}|${period}`);
                  if (cell?.type === 'covered') return null;
                  if (!cell) {
                    return (
                      <td
                        key={`${day}|${period}`}
                        className="h-11 border-r border-slate-800/50"
                      />
                    );
                  }

                  const stacked = cell.items.length > 1;

                  return (
                    <td
                      key={`${day}|${period}`}
                      rowSpan={cell.rowSpan}
                      className="p-1 align-top border-r border-slate-800/50"
                    >
                      <div
                        style={{ minHeight: `${cell.rowSpan * 44 - 8}px` }}
                        className="flex flex-col gap-1.5"
                      >
                        {cell.items.map((b) => {
                          const courseIdx = courseColorMap.get(b.courseCode) ?? 0;
                          const isPractice = b.role === 'th' || b.isLab;
                          const customHex = resolveCustomSlotHex(safePalette, {
                            isOnline: b.isOnline,
                            isLab: isPractice,
                            courseIndex: courseIdx,
                            courseCode: b.courseCode,
                          });
                          const slotClass = customHex
                            ? 'ou-custom-slot'
                            : isPractice
                              ? 'ou-slot-lab'
                              : b.isOnline
                                ? 'ou-slot-online'
                                : 'ou-course-0';
                          const roomSummary = b.rooms.join(', ');
                          const compactRoom = formatCompactRooms(b.rooms);
                          const periodLabel = `T${b.startPeriod}–${b.startPeriod + b.periodCount - 1}`;
                          const swappable = canSwapCourse(b.courseCode);

                          return (
                            <div
                              key={b.key}
                              role={swappable ? 'button' : undefined}
                              tabIndex={swappable ? 0 : undefined}
                              onClick={
                                swappable
                                  ? () => onSwapCourse?.(b.courseCode)
                                  : undefined
                              }
                              onKeyDown={
                                swappable
                                  ? (e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        onSwapCourse?.(b.courseCode);
                                      }
                                    }
                                  : undefined
                              }
                              title={
                                swappable
                                  ? `Chạm để đổi nhóm khác cho ${b.courseName} (${b.courseCode})`
                                  : `${b.courseName} (${b.courseCode})`
                              }
                              style={buildCustomSlotStyle(customHex)}
                              className={`flex-1 min-w-0 rounded-lg p-1.5 flex flex-col justify-between gap-1 text-[10.5px] leading-snug ${slotClass} ${
                                swappable
                                  ? 'cursor-pointer hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 transition'
                                  : ''
                              }`}
                            >
                              <div className="space-y-0.5 min-w-0">
                                {/* Prominent LT / TH / ONL badge strip + Period range (always single-line) */}
                                <div className="flex items-center justify-between gap-1 min-w-0">
                                  <div className="flex items-center gap-1 min-w-0">
                                    {(b.role === 'lt' ||
                                      (b.role === 'single' && !b.isLab && !b.isOnline)) && (
                                      <span className="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold tracking-wide leading-none shrink-0 ou-slot-badge-lt">
                                        LT
                                      </span>
                                    )}
                                    {(b.role === 'th' ||
                                      (b.role === 'single' && b.isLab && !b.isOnline)) && (
                                      <span className="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold tracking-wide leading-none shrink-0 ou-slot-badge-th">
                                        TH
                                      </span>
                                    )}
                                    {b.isOnline && (
                                      <span className="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold tracking-wide leading-none shrink-0 ou-slot-badge-online">
                                        ONL
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] font-bold opacity-90 shrink-0 leading-none whitespace-nowrap">
                                    {periodLabel}
                                  </span>
                                </div>

                                {/* Dedicated full course code line (never truncated or hidden) */}
                                <div
                                  className="text-[10px] font-bold tracking-tight opacity-85 leading-tight whitespace-nowrap"
                                  title={b.courseCode}
                                >
                                  {b.courseCode}
                                </div>

                                {/* Full course name (never truncated with ellipsis) */}
                                <div
                                  className="font-bold text-[11px] leading-snug break-words"
                                  title={`${b.courseName} (${b.courseCode})`}
                                >
                                  {b.courseName}
                                </div>

                                {/* Full Group code (never truncates -01 / -02 suffix!) */}
                                <div
                                  className="text-[10px] font-semibold opacity-95 leading-snug truncate whitespace-nowrap"
                                  title={`${b.courseCode} • Nhóm ${b.groupCode}`}
                                >
                                  Nhóm: {b.groupCode}
                                </div>

                                {b.className && (
                                  <div
                                    className="text-[10px] opacity-90 leading-snug truncate whitespace-nowrap"
                                    title={`Lớp ${b.className}`}
                                  >
                                    Lớp: {b.className}
                                  </div>
                                )}

                                <div
                                  className="text-[10px] opacity-95 leading-snug truncate whitespace-nowrap"
                                  title={`Phòng: ${roomSummary}`}
                                >
                                  P: {compactRoom}
                                </div>

                                {!stacked && b.lecturer && (
                                  <div
                                    className="text-[10px] opacity-85 leading-snug truncate whitespace-nowrap"
                                    title={`GV: ${b.lecturer}`}
                                  >
                                    GV: {b.lecturer}
                                  </div>
                                )}
                              </div>

                              <div className="text-[9.5px] opacity-85 leading-tight pt-0.5 border-t border-current/15 truncate whitespace-nowrap">
                                {selectedWeekMonday === 'all' && b.sessionCount > 1
                                  ? `${b.sessionCount}b • ${b.dateRangeShort}`
                                  : b.dateRangeShort}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </td>
                  );
                })}

                <td
                  className={`ou-period-cell h-11 text-white font-mono font-semibold text-center px-1 select-none text-[11px] whitespace-nowrap ${
                    period >= 12 ? 'bg-indigo-700' : 'bg-sky-600'
                  }`}
                >
                  {periodLabels[period]}
                </td>
              </tr>
            ))}
          </tbody>
          {canStepWeek && (
            <tfoot>
              <tr className="border-t border-slate-800 bg-slate-950/70">
                <th className="py-2 text-center text-slate-400 border-r border-slate-800 sticky left-0 z-20 bg-slate-950 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.28)]">
                  <button
                    type="button"
                    disabled={isFirstWeek}
                    onClick={() =>
                      onChangeWeek?.(
                        stepPlannerWeek(selectedWeekMonday, availableWeeks, -1),
                      )
                    }
                    className="p-1 rounded hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    aria-label="Tuần trước"
                  >
                    <ChevronLeft className="w-4 h-4 mx-auto" />
                  </button>
                </th>
                {[2, 3, 4, 5, 6, 7, 8].map((day) => {
                  const dateCol =
                    selectedWeekMonday !== 'all'
                      ? ` (${formatYmdShort(addDaysYmd(selectedWeekMonday, day - 2))})`
                      : '';
                  const narrowSunday = day === 8 && !hasSundayBlocks;
                  return (
                    <th
                      key={`foot-${day}`}
                      className="py-2 px-1 text-center border-r border-slate-800 text-[11px] text-slate-400 font-medium whitespace-nowrap"
                    >
                      {narrowSunday ? 'CN' : DAY_LABELS[day]}
                      {dateCol}
                    </th>
                  );
                })}
                <th className="py-2 text-center text-slate-400">
                  <button
                    type="button"
                    disabled={isLastWeek}
                    onClick={() =>
                      onChangeWeek?.(
                        stepPlannerWeek(selectedWeekMonday, availableWeeks, 1),
                      )
                    }
                    className="p-1 rounded hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    aria-label="Tuần sau"
                  >
                    <ChevronRight className="w-4 h-4 mx-auto" />
                  </button>
                </th>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      )}
    </div>
  );
}

export function CoursePlannerPanel({
  grades,
  campusPreset,
  customHours,
  customCampuses = [],
  timetablePalette,
  onPlannerDirty,
}: CoursePlannerPanelProps) {
  const initial = useMemo(() => loadPlannerState(), []);

  const [catalog, setCatalog] = useState<PlannerCourseGroup[]>(initial.catalog);
  const [sources, setSources] = useState<string[]>(initial.sources);
  const [catalogSemesterLabel, setCatalogSemesterLabel] = useState<string>(
    initial.catalogSemesterLabel,
  );
  const [requirements, setRequirements] = useState<CourseRequirement[]>(
    initial.requirements,
  );
  const [filters, setFilters] = useState<PlannerFilterConfig>(initial.filters);
  const [plans, setPlans] = useState<SavedPlan[]>(initial.plans);
  const [activePlanId, setActivePlanId] = useState<string>(initial.activePlanId);
  const [solverShowEveningOverride, setSolverShowEveningOverride] = useState<
    boolean | null
  >(initial.solverShowEveningOverride);

  const [plannerMode, setPlannerMode] = useState<'auto' | 'manual' | 'plans'>(
    () => (initial.catalog.length === 0 && initial.plans.some((p) => (p.groups?.length ?? p.groupIds.length) > 0) ? 'plans' : 'auto'),
  );
  const [savedPlanNotice, setSavedPlanNotice] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importMsg, setImportMsg] = useState<{
    tone: 'ok' | 'warn' | 'error';
    text: string;
    details?: string[];
  } | null>(null);
  // QA06: Auto-collapse 3-step onboarding guide once catalog is loaded
  const [showCatalogGuide, setShowCatalogGuide] = useState<boolean>(
    () => initial.catalog.length === 0,
  );
  const prevCatalogLenRef = useRef(initial.catalog.length);
  useEffect(() => {
    if (prevCatalogLenRef.current === 0 && catalog.length > 0) {
      setShowCatalogGuide(false);
    }
    prevCatalogLenRef.current = catalog.length;
  }, [catalog.length]);

  // DK08: Safe Merge Diff Dialog
  const [pendingMerge, setPendingMerge] = useState<PendingMergePayload | null>(null);

  // DK09: Safe Clear Catalog Confirmation & Undo
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearPlansToo, setClearPlansToo] = useState(false);
  const [undoClearSnapshot, setUndoClearSnapshot] = useState<UndoClearSnapshot | null>(
    null,
  );

  // Auto-schedule selector form
  const [courseSearch, setCourseSearch] = useState('');
  const [selectedCourseCode, setSelectedCourseCode] = useState('');
  const [selectedLecturer, setSelectedLecturer] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState('');

  // Filters & busy matrix toggles
  const [showFilters, setShowFilters] = useState(false);
  const [showBusyMatrix, setShowBusyMatrix] = useState(false);
  const [busyMatrixEvening, setBusyMatrixEvening] = useState(false);
  const [busyDayBlockMode, setBusyDayBlockMode] = useState<'full_day' | 'daytime_only'>(
    'full_day',
  );

  // Auto-schedule solver results + DK07 fingerprint tracking
  const [hasSolvedOnce, setHasSolvedOnce] = useState(false);
  const [solvedOutput, setSolvedOutput] = useState<SolveSchedulesOutput | null>(null);
  const [solvedFingerprint, setSolvedFingerprint] = useState<string>('');
  const [resultIdx, setResultIdx] = useState(0);
  const [resultWeek, setResultWeek] = useState<string>('all');
  const [customSolverGroups, setCustomSolverGroups] = useState<
    PlannerCourseGroup[] | null
  >(null);

  // Per-course quick swap modal (works on both Auto-Solver Results and Saved Plans)
  const [swapTarget, setSwapTarget] = useState<{
    scope: 'solver' | 'plan';
    courseCode: string;
  } | null>(null);

  // Manual mode search, filters, view mode & companion notice (DK02, QA05, DK13 / Part G)
  const [manualSearch, setManualSearch] = useState('');
  const [manualCourseFilter, setManualCourseFilter] = useState('');
  const [manualCampusFilter, setManualCampusFilter] = useState<OuCampusId | 'all'>('all');
  const [manualViewMode, setManualViewMode] = useState<ManualPlannerViewMode>(
    () => resolveInitialManualViewMode().mode,
  );
  const [manualViewPersistFailed, setManualViewPersistFailed] = useState(false);
  const [expandedManualCourses, setExpandedManualCourses] = useState<Set<string>>(
    () => new Set(),
  );
  const hasAutoExpandedCardsRef = useRef(false);
  const manualTableScrollRef = useRef<HTMLDivElement | null>(null);
  const manualTableScrollPosRef = useRef<{ top: number; left: number }>({ top: 0, left: 0 });
  const latestActivePlanGroupsRef = useRef<PlannerCourseGroup[]>([]);
  const [manualNotice, setManualNotice] = useState<{
    type: 'info' | 'warning';
    text: string;
    suggestedGroups?: PlannerCourseGroup[];
  } | null>(null);

  // Saved plan view options & DK04 guarded copy modal
  const [planWeek, setPlanWeek] = useState<string>('all');
  const [copiedPlan, setCopiedPlan] = useState<'none' | 'clean' | 'draft'>('none');
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null);
  const [showCopyWarningModal, setShowCopyWarningModal] = useState(false);

  const handleQuickCopyCourseCode = async (courseCode: string, key: string) => {
    try {
      await navigator.clipboard.writeText(courseCode);
      setCopiedCodeKey(key);
      window.setTimeout(() => {
        setCopiedCodeKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // Ignore clipboard restrictions on non-HTTPS context
    }
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const didMountPersistRef = useRef(false);
  const applyingCloudPlannerRef = useRef(false);
  const plannerSyncTimerRef = useRef<number | null>(null);
  const onPlannerDirtyRef = useRef(onPlannerDirty);
  onPlannerDirtyRef.current = onPlannerDirty;

  // Live subscription to Cloud Sync & cross-tab updates for Xếp ĐKMH
  useEffect(() => {
    return subscribePlannerState((cloudState) => {
      applyingCloudPlannerRef.current = true;
      setCatalog(cloudState.catalog);
      setSources(cloudState.sources);
      setCatalogSemesterLabel(cloudState.catalogSemesterLabel);
      setRequirements(cloudState.requirements);
      setFilters(cloudState.filters);
      setPlans(cloudState.plans);
      setActivePlanId(cloudState.activePlanId);
      setSolverShowEveningOverride(cloudState.solverShowEveningOverride);
      if (
        cloudState.catalog.length === 0 &&
        cloudState.plans.some((p) => (p.groups?.length ?? p.groupIds.length) > 0)
      ) {
        setPlannerMode('plans');
      }
    });
  }, []);

  // Flush any pending debounced Cloud Sync trigger when leaving Xếp ĐKMH tab
  useEffect(() => {
    return () => {
      if (plannerSyncTimerRef.current !== null) {
        window.clearTimeout(plannerSyncTimerRef.current);
        plannerSyncTimerRef.current = null;
        onPlannerDirtyRef.current?.();
      }
    };
  }, []);

  // Persist to localStorage & mark extras dirty for Cloud Sync on local mutations only
  useEffect(() => {
    if (!didMountPersistRef.current) {
      didMountPersistRef.current = true;
      return;
    }
    if (applyingCloudPlannerRef.current) {
      applyingCloudPlannerRef.current = false;
      return;
    }
    const prevRaw =
      typeof localStorage !== 'undefined' ? localStorage.getItem(PLANNER_STORAGE_KEY) : null;
    const saved = savePersistedPlannerState({
      catalog,
      sources,
      catalogSemesterLabel,
      requirements,
      filters,
      plans,
      activePlanId,
      solverShowEveningOverride,
    });
    let nextRaw: string | null = null;
    try {
      nextRaw = JSON.stringify(saved);
    } catch {
      nextRaw = null;
    }
    if (nextRaw !== null && prevRaw !== nextRaw && onPlannerDirtyRef.current) {
      if (plannerSyncTimerRef.current !== null) {
        window.clearTimeout(plannerSyncTimerRef.current);
      }
      plannerSyncTimerRef.current = window.setTimeout(() => {
        plannerSyncTimerRef.current = null;
        onPlannerDirtyRef.current?.();
      }, 900);
    }
  }, [
    catalog,
    sources,
    catalogSemesterLabel,
    requirements,
    filters,
    plans,
    activePlanId,
    solverShowEveningOverride,
  ]);

  // DK11: Effective best grade advisory across ALL attempts (never suggests "Cải thiện F" if retaken to 4.0!)
  const gradeAdvisoryMap = useMemo(
    () => buildCourseGradeAdvisoryMap(grades),
    [grades],
  );

  const catalogByCourse = useMemo(() => groupCatalogByCourse(catalog), [catalog]);

  const groupMap = useMemo(() => {
    const map = new Map<string, PlannerCourseGroup>();
    for (const g of catalog) map.set(g.id, g);
    return map;
  }, [catalog]);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? plans[0],
    [plans, activePlanId],
  );

  const activePlanGroups = useMemo(() => {
    if (!activePlan) return [];
    return resolvePlanGroups(activePlan, groupMap);
  }, [activePlan, groupMap]);

  // Combined LT/TH structure map (catalog + active plan snapshots)
  const structureMap = useMemo(() => {
    const combined = new Map<string, PlannerCourseGroup>();
    for (const g of catalog) combined.set(g.id, g);
    for (const g of activePlanGroups) combined.set(g.id, g);
    return analyzeCourseGroupStructures(Array.from(combined.values()));
  }, [catalog, activePlanGroups]);

  // Courses with >= 2 valid registration units in the loaded catalog (hides dead "Đổi nhóm" on 1/1 courses)
  const swappableCourseCodes = useMemo(
    () => getSwappableCourseCodes(catalog, structureMap),
    [catalog, structureMap],
  );

  const activePlanReport = useMemo(
    () => validatePlanReadiness(activePlanGroups, catalog),
    [activePlanGroups, catalog],
  );

  const filteredAutoCourseChoices = useMemo(() => {
    const q = normalizeSearch(courseSearch);
    const addedSet = new Set(requirements.map((r) => r.courseCode));
    return catalogByCourse.filter((c) => {
      if (addedSet.has(c.courseCode)) return false;
      if (!q) return true;
      return (
        normalizeSearch(c.courseCode).includes(q) ||
        normalizeSearch(c.courseName).includes(q)
      );
    });
  }, [catalogByCourse, courseSearch, requirements]);

  // DK10: Clear stale course/lecturer/group selection immediately when filtered out
  useEffect(() => {
    if (
      selectedCourseCode &&
      !filteredAutoCourseChoices.some((c) => c.courseCode === selectedCourseCode)
    ) {
      setSelectedCourseCode('');
      setSelectedLecturer('');
      setSelectedGroupId('');
    }
  }, [filteredAutoCourseChoices, selectedCourseCode]);

  const canAddSelectedCourse = useMemo(
    () =>
      Boolean(selectedCourseCode) &&
      filteredAutoCourseChoices.some((c) => c.courseCode === selectedCourseCode),
    [filteredAutoCourseChoices, selectedCourseCode],
  );

  const selectedCourseObj = useMemo(
    () => catalogByCourse.find((c) => c.courseCode === selectedCourseCode) ?? null,
    [catalogByCourse, selectedCourseCode],
  );

  const availableLecturersForCourse = useMemo(() => {
    if (!selectedCourseObj) return [];
    const set = new Set<string>();
    for (const g of selectedCourseObj.groups) {
      for (const lec of g.lecturers) {
        if (lec) set.add(lec);
      }
    }
    return Array.from(set).sort();
  }, [selectedCourseObj]);

  const availableGroupsForCourse = useMemo(() => {
    if (!selectedCourseObj) return [];
    if (!selectedLecturer) return selectedCourseObj.groups;
    return selectedCourseObj.groups.filter((g) =>
      g.lecturers.includes(selectedLecturer),
    );
  }, [selectedCourseObj, selectedLecturer]);

  // All distinct semester weeks present across catalog + active plan snapshots
  const availableWeeks = useMemo(() => {
    const mondays = new Set<string>();
    const allGroups = catalog.length > 0 ? [...catalog, ...activePlanGroups] : activePlanGroups;
    for (const g of allGroups) {
      for (const d of Object.keys(g.dateMasks)) {
        mondays.add(getMondayOfYmd(d));
      }
    }
    return Array.from(mondays)
      .sort()
      .map((mon, idx) => ({
        monday: mon,
        label: `Tuần ${idx + 1} (${formatYmdShort(mon)}–${formatYmdShort(addDaysYmd(mon, 6))})`,
      }));
  }, [catalog, activePlanGroups]);

  // DK07: Deterministic fingerprint of all solver inputs
  const currentSolverFingerprint = useMemo(
    () =>
      JSON.stringify({
        catalog: catalog.map(
          (g) => `${g.id}:${g.patterns.length}:${g.firstDate}:${g.lastDate}`,
        ),
        requirements,
        filters,
      }),
    [catalog, requirements, filters],
  );

  // DK07: Immediately recompute (or clear) whenever catalog / requirements / filters change after solving
  useEffect(() => {
    if (!hasSolvedOnce) return;
    if (requirements.length === 0 || catalog.length === 0) {
      setSolvedOutput(null);
      setSolvedFingerprint('');
      setHasSolvedOnce(false);
      return;
    }
    if (solvedFingerprint === currentSolverFingerprint) return;

    const refreshed = generateOptimalSchedules(catalog, requirements, filters, 60);
    setSolvedOutput(refreshed);
    setSolvedFingerprint(currentSolverFingerprint);
    setResultIdx(0);
    setCustomSolverGroups(null);
  }, [
    hasSolvedOnce,
    solvedFingerprint,
    currentSolverFingerprint,
    catalog,
    requirements,
    filters,
  ]);

  const isSolverFresh =
    solvedOutput !== null && solvedFingerprint === currentSolverFingerprint;

  const baseSolverResult =
    isSolverFresh && solvedOutput && solvedOutput.results.length > 0
      ? solvedOutput.results[Math.min(resultIdx, solvedOutput.results.length - 1)]
      : null;

  const displayedSolverGroups = useMemo(() => {
    if (customSolverGroups && customSolverGroups.length > 0) return customSolverGroups;
    return baseSolverResult?.groups ?? [];
  }, [customSolverGroups, baseSolverResult]);

  const displayedSolverReport = useMemo(
    () =>
      displayedSolverGroups.length > 0
        ? validatePlanReadiness(displayedSolverGroups, catalog)
        : null,
    [displayedSolverGroups, catalog],
  );

  const displayedSolverDaysOff = useMemo(() => {
    if (!customSolverGroups && baseSolverResult) return baseSolverResult.daysOffCount;
    const studyDays = new Set<number>();
    for (const g of displayedSolverGroups) {
      for (const [dStr, mask] of Object.entries(g.weekdayMasks)) {
        if (mask) studyDays.add(Number(dStr));
      }
    }
    return 7 - studyDays.size;
  }, [customSolverGroups, baseSolverResult, displayedSolverGroups]);

  const currentResult = baseSolverResult;

  // DK05: Auto-expand evening periods (12-16) whenever option/plan has evening sessions
  const effectiveSolverShowEvening = useMemo(() => {
    if (solverShowEveningOverride !== null) return solverShowEveningOverride;
    return (displayedSolverReport?.eveningSessionCount ?? currentResult?.eveningSessionCount ?? 0) > 0;
  }, [solverShowEveningOverride, displayedSolverReport, currentResult]);

  const effectivePlanShowEvening = useMemo(() => {
    if (activePlan?.showEvening !== null && activePlan?.showEvening !== undefined) {
      return activePlan.showEvening;
    }
    return activePlanReport.eveningSessionCount > 0;
  }, [activePlan, activePlanReport.eveningSessionCount]);

  // Helper to commit a catalog update cleanly
  const finalizeCatalogImport = (
    nextCatalog: PlannerCourseGroup[],
    addedFileNames: string[],
    incomingCount: number,
    skippedRows: SkippedCatalogRow[],
    emptyFiles: string[],
    replaceSources = false,
  ) => {
    setCatalog(nextCatalog);
    setUndoClearSnapshot(null);
    setSources((prev) =>
      replaceSources
        ? Array.from(new Set(addedFileNames))
        : Array.from(new Set([...prev, ...addedFileNames])),
    );

    const span = inferSemesterSpan(nextCatalog);
    if (replaceSources || !catalogSemesterLabel) {
      setCatalogSemesterLabel(span?.termLabel ?? '');
    }

    // Keep only requirements whose courseCode still exists in catalog
    if (replaceSources) {
      const validCodes = new Set(nextCatalog.map((g) => g.courseCode));
      setRequirements((prev) => prev.filter((r) => validCodes.has(r.courseCode)));
    }

    const courseCount = new Set(nextCatalog.map((g) => g.courseCode)).size;
    const details: string[] = [];

    if (emptyFiles.length > 0) {
      details.push(
        `Không nhập được file trống lịch: ${emptyFiles.join(', ')} (0 nhóm hợp lệ).`,
      );
    }
    if (skippedRows.length > 0) {
      const sample = skippedRows
        .slice(0, 3)
        .map(
          (s) =>
            `Dòng ${s.rowNumber} (${s.courseCode}${s.groupCode ? ` • ${s.groupCode}` : ''}): ${s.reason}`,
        );
      details.push(
        `Đã bỏ qua ${skippedRows.length} dòng không có lịch học hợp lệ (các dòng hợp lệ khác của cùng nhóm vẫn được giữ): ${sample.join(' | ')}${skippedRows.length > 3 ? ` và ${skippedRows.length - 3} dòng khác` : ''}.`,
      );
    }

    setImportMsg({
      tone: skippedRows.length > 0 || emptyFiles.length > 0 ? 'warn' : 'ok',
      text: `Đã nạp ${addedFileNames.length} file (${incomingCount} nhóm tổ) → Kho hiện có ${courseCount} môn • ${nextCatalog.length} nhóm tổ.`,
      details: details.length > 0 ? details : undefined,
    });
  };

  // Handlers: Multi-file Excel upload (DK08 & DK12)
  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setImportBusy(true);
    setImportMsg(null);
    try {
      let incomingMerged: PlannerCourseGroup[] = [];
      const nonEmptyFiles: string[] = [];
      const emptyFiles: string[] = [];
      const allSkippedRows: SkippedCatalogRow[] = [];

      for (const file of files) {
        const res = await parseOuCatalogExcelFile(file);
        allSkippedRows.push(...res.skippedRows);
        if (res.groups.length === 0) {
          emptyFiles.push(file.name);
        } else {
          nonEmptyFiles.push(file.name);
          incomingMerged = mergeCatalogGroups(
            incomingMerged,
            res.groups,
            'append_non_conflicting',
          );
        }
      }

      // DK12: Report error / not imported if 0 valid groups across uploaded files!
      if (incomingMerged.length === 0) {
        const details = allSkippedRows
          .slice(0, 4)
          .map(
            (s) =>
              `Dòng ${s.rowNumber} (${s.courseCode}${s.groupCode ? ` • ${s.groupCode}` : ''}): ${s.reason}`,
          );
        setImportMsg({
          tone: 'error',
          text: `Chưa nhập được nhóm tổ nào từ ${files.length} file đã chọn vì không có dòng lịch học hợp lệ (${allSkippedRows.length} dòng bị bỏ qua).`,
          details: details.length > 0 ? details : undefined,
        });
        return;
      }

      // DK08: Check for cross-semester jumps or same-group room/time changes before merging
      if (catalog.length > 0) {
        const analysis = analyzeCatalogMerge(catalog, incomingMerged);
        if (analysis.hasIssues) {
          setPendingMerge({
            incomingGroups: incomingMerged,
            fileNames: nonEmptyFiles,
            skippedRows: allSkippedRows,
            emptyFiles,
            analysis,
          });
          return;
        }
      }

      const nextCatalog = mergeCatalogGroups(
        catalog,
        incomingMerged,
        'append_non_conflicting',
      );
      finalizeCatalogImport(
        nextCatalog,
        nonEmptyFiles,
        incomingMerged.length,
        allSkippedRows,
        emptyFiles,
      );
    } catch (err) {
      setImportMsg({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không đọc được file Excel .xlsx từ tienichsv.ou.edu.vn.',
      });
    } finally {
      setImportBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResolvePendingMerge = (strategy: CatalogMergeStrategy) => {
    if (!pendingMerge) return;
    const { incomingGroups, fileNames, skippedRows, emptyFiles } = pendingMerge;
    const nextCatalog = mergeCatalogGroups(catalog, incomingGroups, strategy);
    finalizeCatalogImport(
      nextCatalog,
      fileNames,
      incomingGroups.length,
      skippedRows,
      emptyFiles,
      strategy === 'replace_all',
    );
    setPendingMerge(null);
  };

  // DK09: Safe clear catalog preserving saved plans by default + Undo!
  const handleConfirmClearCatalog = () => {
    const snapshot: UndoClearSnapshot = {
      catalog,
      sources,
      catalogSemesterLabel,
      requirements,
      plans,
      activePlanId,
    };
    setUndoClearSnapshot(snapshot);
    setCatalog([]);
    setSources([]);
    setCatalogSemesterLabel('');
    setRequirements([]);
    setSolvedOutput(null);
    setSolvedFingerprint('');
    setHasSolvedOnce(false);
    setManualNotice(null);

    if (clearPlansToo) {
      setPlans([{ id: 'plan-1', name: 'PA 1', groupIds: [], groups: [], showEvening: null }]);
      setActivePlanId('plan-1');
    }

    const keptPlanCount = clearPlansToo
      ? 0
      : plans.filter((p) => resolvePlanGroups(p, groupMap).length > 0).length;

    setImportMsg({
      tone: 'warn',
      text: clearPlansToo
        ? 'Đã xóa kho môn học và đặt lại danh sách Phương án dự kiến (có thể bấm Hoàn tác ngay bên dưới).'
        : `Đã xóa kho môn học, vẫn giữ nguyên ${keptPlanCount} Phương án đã lưu và không ảnh hưởng TKB chính.`,
    });
    setShowClearConfirm(false);
    setClearPlansToo(false);
  };

  const handleUndoClearCatalog = () => {
    if (!undoClearSnapshot) return;
    setCatalog(undoClearSnapshot.catalog);
    setSources(undoClearSnapshot.sources);
    setCatalogSemesterLabel(undoClearSnapshot.catalogSemesterLabel);
    setRequirements(undoClearSnapshot.requirements);
    setPlans(undoClearSnapshot.plans);
    setActivePlanId(undoClearSnapshot.activePlanId);
    setUndoClearSnapshot(null);
    setImportMsg({
      tone: 'ok',
      text: `Đã khôi phục lại kho ${new Set(undoClearSnapshot.catalog.map((g) => g.courseCode)).size} môn • ${undoClearSnapshot.catalog.length} nhóm tổ.`,
    });
  };

  // Auto-schedule requirement actions
  const handleAddRequirement = () => {
    if (!canAddSelectedCourse) return;
    if (requirements.some((r) => r.courseCode === selectedCourseCode)) return;
    setRequirements((prev) => [
      ...prev,
      {
        courseCode: selectedCourseCode,
        preferredLecturer: selectedLecturer,
        pinnedGroupId: selectedGroupId,
      },
    ]);
    setSelectedCourseCode('');
    setSelectedLecturer('');
    setSelectedGroupId('');
    setCourseSearch('');
  };

  const handleRemoveRequirement = (courseCode: string) => {
    setRequirements((prev) => prev.filter((r) => r.courseCode !== courseCode));
  };

  const handleRunSolver = (overrideFilters?: PlannerFilterConfig) => {
    const activeFilters = overrideFilters ?? filters;
    const output = generateOptimalSchedules(catalog, requirements, activeFilters, 60);
    setSolvedOutput(output);
    setSolvedFingerprint(currentSolverFingerprint);
    setHasSolvedOnce(true);
    setResultIdx(0);
    setCustomSolverGroups(null);
    setResultWeek('all');
  };

  // Busy matrix toggles (DK06: whole-day blocking is decoupled from visible evening rows!)
  const busySet = useMemo(() => new Set(filters.busySlots), [filters.busySlots]);

  const hiddenEveningBusyCount = useMemo(() => {
    if (busyMatrixEvening) return 0;
    let count = 0;
    for (const key of filters.busySlots) {
      const p = Number(key.split('|')[1]);
      if (p >= 12) count++;
    }
    return count;
  }, [filters.busySlots, busyMatrixEvening]);

  const toggleBusySlot = (day: number, period: number) => {
    const key = `${day}|${period}`;
    const next = new Set(filters.busySlots);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setFilters((prev) => ({ ...prev, busySlots: Array.from(next) }));
  };

  const toggleBusyDay = (day: number) => {
    const maxP = busyDayBlockMode === 'full_day' ? 16 : 11;
    const keys = Array.from({ length: maxP }, (_, i) => `${day}|${i + 1}`);
    const allMarked = keys.every((k) => busySet.has(k));
    const next = new Set(filters.busySlots);
    for (const k of keys) {
      if (allMarked) next.delete(k);
      else next.add(k);
    }
    setFilters((prev) => ({ ...prev, busySlots: Array.from(next) }));
  };

  const toggleBusyPeriod = (period: number) => {
    const keys = [2, 3, 4, 5, 6, 7, 8].map((d) => `${d}|${period}`);
    const allMarked = keys.every((k) => busySet.has(k));
    const next = new Set(filters.busySlots);
    for (const k of keys) {
      if (allMarked) next.delete(k);
      else next.add(k);
    }
    setFilters((prev) => ({ ...prev, busySlots: Array.from(next) }));
  };

  // Save an auto-generated (or quick-swapped) option into the Backup Plans strip
  const handleSaveGroupsToPlan = (
    groupsToSave: PlannerCourseGroup[],
    eveningCount: number,
  ) => {
    if (!isSolverFresh) {
      handleRunSolver();
      return;
    }
    const readiness = validatePlanReadiness(groupsToSave, catalog);
    if (!readiness.isReadyToRegister) return;

    const ids = groupsToSave.map((g) => g.id);
    const snapshotGroups = groupsToSave.map((g) => ({ ...g }));
    const autoShowEvening = eveningCount > 0 ? true : null;

    let savedName = '';
    if (activePlan && activePlanGroups.length === 0) {
      savedName = activePlan.name;
      setPlans((prev) =>
        prev.map((p) =>
          p.id === activePlan.id
            ? {
                ...p,
                groupIds: ids,
                groups: snapshotGroups,
                semesterLabel: catalogSemesterLabel || undefined,
                showEvening: p.showEvening ?? autoShowEvening,
                savedAt: new Date().toISOString(),
              }
            : p,
        ),
      );
    } else {
      const nextNum = plans.length + 1;
      const newId = `plan-${Date.now()}`;
      savedName = `PA ${nextNum}`;
      setPlans((prev) => [
        ...prev,
        {
          id: newId,
          name: savedName,
          groupIds: ids,
          groups: snapshotGroups,
          semesterLabel: catalogSemesterLabel || undefined,
          showEvening: autoShowEvening,
          savedAt: new Date().toISOString(),
        },
      ]);
      setActivePlanId(newId);
    }
    setSavedPlanNotice(
      `Đã lưu thành ${savedName}! Mở bảng mã đối chiếu dkmh.ou.edu.vn ngay bên dưới khi tới giờ đăng ký, hoặc quay lại Xếp Tự Động để lưu thêm phương án dự phòng phòng trường hợp hết slot.`,
    );
    setPlannerMode('plans');
  };

  // Per-course quick swap candidates for Swap Modal
  const swapModalData = useMemo(() => {
    if (!swapTarget) return null;
    const baseGroups =
      swapTarget.scope === 'solver' ? displayedSolverGroups : activePlanGroups;
    const otherGroups = baseGroups.filter(
      (g) => g.courseCode !== swapTarget.courseCode,
    );
    const currentGroupIds = new Set(
      baseGroups
        .filter((g) => g.courseCode === swapTarget.courseCode)
        .map((g) => g.id),
    );
    const { units, hasSplitLtTh } = buildCourseRegistrationUnits(
      catalog,
      swapTarget.courseCode,
      structureMap,
    );
    const courseName =
      units[0]?.courseName ??
      baseGroups.find((g) => g.courseCode === swapTarget.courseCode)?.courseName ??
      swapTarget.courseCode;

    const candidates = units
      .filter((u) => !u.hasInternalConflict)
      .map((unit) => {
        const isCurrent =
          unit.groups.length === currentGroupIds.size &&
          unit.groups.every((g) => currentGroupIds.has(g.id));
        const conflicts: GroupConflictDetail[] = [];
        for (const ug of unit.groups) {
          for (const og of otherGroups) {
            const c = findAllConflictsBetweenGroups(ug, og, structureMap);
            if (c) conflicts.push(c);
          }
        }
        return { unit, isCurrent, conflicts };
      })
      .sort((a, b) => {
        if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
        const aOk = a.conflicts.length === 0;
        const bOk = b.conflicts.length === 0;
        if (aOk !== bOk) return aOk ? -1 : 1;
        return a.unit.id.localeCompare(b.unit.id);
      });

    return {
      scope: swapTarget.scope,
      courseCode: swapTarget.courseCode,
      courseName,
      hasSplitLtTh,
      candidates,
    };
  }, [swapTarget, displayedSolverGroups, activePlanGroups, catalog, structureMap]);

  const handleApplyCourseSwap = (unit: CourseRegistrationUnit) => {
    if (!swapTarget) return;
    if (swapTarget.scope === 'solver') {
      const nextGroups = [
        ...displayedSolverGroups.filter(
          (g) => g.courseCode !== swapTarget.courseCode,
        ),
        ...unit.groups,
      ];
      // If the swapped schedule already matches an existing solver option, jump directly to it!
      const nextIdSig = nextGroups
        .map((g) => g.id)
        .sort()
        .join(',');
      const matchIdx =
        solvedOutput?.results.findIndex(
          (opt) =>
            opt.groups
              .map((g) => g.id)
              .sort()
              .join(',') === nextIdSig,
        ) ?? -1;
      if (matchIdx >= 0) {
        setResultIdx(matchIdx);
        setCustomSolverGroups(null);
      } else {
        setCustomSolverGroups(nextGroups);
      }
    } else if (activePlan) {
      const nextGroups = [
        ...activePlanGroups.filter((g) => g.courseCode !== swapTarget.courseCode),
        ...unit.groups,
      ];
      setPlans((prev) =>
        prev.map((p) =>
          p.id === activePlan.id
            ? {
                ...p,
                groupIds: nextGroups.map((g) => g.id),
                groups: nextGroups,
                savedAt: new Date().toISOString(),
              }
            : p,
        ),
      );
    }
    setSwapTarget(null);
  };

  // Keep synchronous ref of latest active plan groups so rapid consecutive ticks across Table<->Cards never drop an update (UI07)
  latestActivePlanGroupsRef.current = activePlanGroups;

  // DK02: Manual toggle a group directly on activePlan (preserving LT when switching TH!)
  const handleToggleManualGroup = (group: PlannerCourseGroup) => {
    if (!activePlan) return;
    const currentGroups = latestActivePlanGroupsRef.current;
    const { nextGroups, notice } = toggleManualGroupSelection(
      currentGroups,
      group,
      catalog,
    );
    latestActivePlanGroupsRef.current = nextGroups;
    setManualNotice(notice);

    setPlans((prev) =>
      prev.map((p) =>
        p.id === activePlan.id
          ? {
              ...p,
              groupIds: nextGroups.map((g) => g.id),
              groups: nextGroups,
              semesterLabel: p.semesterLabel || catalogSemesterLabel || undefined,
              savedAt: new Date().toISOString(),
            }
          : p,
      ),
    );
  };

  // Part G.4 & G.6: Switching Table <-> Cards ONLY changes local view presentation + device-local preference key.
  // NEVER touches `plans`, `activePlanId`, `catalog`, `ou-track-dkmh-planner-v1`, IndexedDB, or Cloud!
  const handleChangeManualViewMode = (nextMode: ManualPlannerViewMode) => {
    if (nextMode === manualViewMode) return;
    if (manualViewMode === 'table' && manualTableScrollRef.current) {
      manualTableScrollPosRef.current = {
        top: manualTableScrollRef.current.scrollTop,
        left: manualTableScrollRef.current.scrollLeft,
      };
    }
    setManualViewMode(nextMode);
    const saved = saveManualViewPreference(nextMode);
    setManualViewPersistFailed(!saved);
  };

  // Restore Table scroll position when returning from Cards -> Table (UI15)
  useEffect(() => {
    if (manualViewMode !== 'table' || plannerMode !== 'manual') return;
    const { top, left } = manualTableScrollPosRef.current;
    if (top === 0 && left === 0) return;
    const raf = window.requestAnimationFrame(() => {
      if (manualTableScrollRef.current) {
        manualTableScrollRef.current.scrollTop = top;
        manualTableScrollRef.current.scrollLeft = left;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [manualViewMode, plannerMode]);

  const handleToggleManualCourseExpanded = (courseCode: string) => {
    setExpandedManualCourses((prev) => {
      const next = new Set(prev);
      if (next.has(courseCode)) next.delete(courseCode);
      else next.add(courseCode);
      return next;
    });
  };

  const handleClearManualFilters = () => {
    setManualSearch('');
    setManualCourseFilter('');
    setManualCampusFilter('all');
  };

  const handleFocusSingleManualCourse = (courseCode: string) => {
    setManualSearch('');
    setManualCampusFilter('all');
    setManualCourseFilter(courseCode);
    setExpandedManualCourses((prev) => {
      const next = new Set(prev);
      next.add(courseCode);
      return next;
    });
  };

  const handleCopyManualCardCode = (
    group: PlannerCourseGroup,
    info?: CourseGroupStructureInfo | null,
  ) => {
    const { nhom, to } = splitOuNhomAndTo(group.groupCode, info);
    const copyText =
      to !== '-'
        ? `${group.courseCode} | Nhóm ${nhom} | Tổ ${to}`
        : `${group.courseCode} | Nhóm ${nhom}`;
    void handleQuickCopyCourseCode(copyText, `card-${group.id}`);
  };

  const handleSetPlanShowEvening = (checked: boolean) => {
    if (!activePlan) return;
    setPlans((prev) =>
      prev.map((p) => (p.id === activePlan.id ? { ...p, showEvening: checked } : p)),
    );
  };

  const handleAddNewPlan = () => {
    const nextNum = plans.length + 1;
    const newId = `plan-${Date.now()}`;
    setPlans((prev) => [
      ...prev,
      { id: newId, name: `PA ${nextNum}`, groupIds: [], groups: [], showEvening: null },
    ]);
    setActivePlanId(newId);
  };

  const handleDeletePlan = (planId: string) => {
    if (plans.length <= 1) {
      setPlans([{ id: 'plan-1', name: 'PA 1', groupIds: [], groups: [], showEvening: null }]);
      setActivePlanId('plan-1');
      return;
    }
    const remaining = plans.filter((p) => p.id !== planId);
    setPlans(remaining);
    if (activePlanId === planId) {
      setActivePlanId(remaining[0].id);
    }
  };

  // DK04: Guarded Copy mã ĐKMH (never silently copy conflicting or incomplete plans as valid!)
  const executeCopyRegistrationList = async (asDraftWithWarnings: boolean) => {
    if (activePlanGroups.length === 0) return;

    const headerLines: string[] = [];
    if (asDraftWithWarnings) {
      headerLines.push(
        `⚠️ [BẢN NHÁP CHƯA HỢP LỆ • KHÔNG DÙNG ĐĂNG KÝ CHÍNH THỨC TRÊN CỔNG OU]`,
      );
      for (const c of activePlanReport.conflicts) {
        headerLines.push(`- XUNG ĐỘT: ${c.description}`);
      }
      for (const m of activePlanReport.missingCompanions) {
        headerLines.push(`- THIẾU PHẦN HỌC: ${m.message}`);
      }
      headerLines.push('');
    }

    const ordered = [...activePlanGroups].sort(
      (a, b) =>
        a.courseCode.localeCompare(b.courseCode) ||
        a.groupCode.localeCompare(b.groupCode),
    );
    const seenCreditCourse = new Set<string>();

    const lines = [
      ...headerLines,
      `=== ${activePlan.name} (${activePlanReport.courseCount} môn • ${activePlanReport.totalCredits} TC • ${activePlanReport.groupCount} nhóm ĐKMH • ${activePlanReport.totalSessions} buổi • ${activePlanReport.totalPeriods} tiết) ===`,
      ...ordered.map((g, idx) => {
        const info = structureMap.get(g.id);
        const role = info?.role ?? 'single';
        const { nhom, to } = splitOuNhomAndTo(g.groupCode, info);
        const roleTag = role === 'lt' ? ' [LT]' : role === 'th' ? ' [TH]' : '';
        const showCredits = !seenCreditCourse.has(g.courseCode);
        seenCreditCourse.add(g.courseCode);
        const creditText = showCredits ? `${g.credits} TC` : 'chung TC môn';
        const classText = g.className ? ` | Lớp: ${g.className}` : '';
        return `${idx + 1}. ${g.courseCode} | Nhóm: ${nhom} | Tổ: ${to}${roleTag}${classText} | ${g.courseName} (${creditText}) | GV: ${g.lecturers.join(', ') || '—'}`;
      }),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedPlan(asDraftWithWarnings ? 'draft' : 'clean');
      window.setTimeout(() => setCopiedPlan('none'), 2400);
    } catch {
      // Clipboard blocked on non-HTTPS context
    }
    setShowCopyWarningModal(false);
  };

  const handleClickCopyPlan = () => {
    if (activePlanGroups.length === 0) return;
    if (!activePlanReport.isReadyToRegister) {
      setShowCopyWarningModal(true);
      return;
    }
    void executeCopyRegistrationList(false);
  };

  // Manual mode filtered groups
  const manualGroups = useMemo(() => {
    const q = normalizeSearch(manualSearch);
    return catalog.filter((g) => {
      if (manualCourseFilter && g.courseCode !== manualCourseFilter) return false;
      if (manualCampusFilter !== 'all' && !g.campuses.includes(manualCampusFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        normalizeSearch(g.courseCode).includes(q) ||
        normalizeSearch(g.courseName).includes(q) ||
        normalizeSearch(g.groupCode).includes(q) ||
        normalizeSearch(g.lecturers.join(' ')).includes(q)
      );
    });
  }, [catalog, manualSearch, manualCourseFilter, manualCampusFilter]);

  // Helper to evaluate direct + mandatory companion conflicts for a candidate group in Manual mode
  const evaluateManualRowStatus = (g: PlannerCourseGroup) => {
    const isPicked = activePlanGroups.some((ag) => ag.id === g.id);
    const info = structureMap.get(g.id);
    const role: CourseComponentRole = info?.role ?? 'single';

    // Determine which currently-selected groups would REMAIN if `g` is in the plan
    const comparisonPool = activePlanGroups.filter((og) => {
      if (og.id === g.id) return false;
      if (og.courseCode !== g.courseCode) return true;
      if (isPicked) return true; // already in plan -> compare against every other selected group!
      if (role === 'single') return false;
      const ogInfo = structureMap.get(og.id);
      if (role === 'lt') {
        return ogInfo?.role === 'th' && ogInfo.parentGroupId === g.id;
      }
      // role === 'th'
      return ogInfo?.role === 'lt' && info?.parentGroupId === og.id;
    });

    const directConflicts: GroupConflictDetail[] = [];
    for (const og of comparisonPool) {
      const c = findAllConflictsBetweenGroups(g, og, structureMap);
      if (c) directConflicts.push(c);
    }

    // DK03: If `g` is a TH whose mandatory parent LT is NOT yet selected, check if its parent LT conflicts!
    let companionConflict: {
      companionGroup: PlannerCourseGroup;
      detail: GroupConflictDetail;
    } | null = null;
    if (
      role === 'th' &&
      info?.parentGroupId &&
      !activePlanGroups.some((ag) => ag.id === info.parentGroupId)
    ) {
      const parentGroup = groupMap.get(info.parentGroupId);
      if (parentGroup) {
        for (const og of comparisonPool) {
          const c = findAllConflictsBetweenGroups(parentGroup, og, structureMap);
          if (c) {
            companionConflict = { companionGroup: parentGroup, detail: c };
            break;
          }
        }
      }
    }

    return { isPicked, info, role, directConflicts, companionConflict };
  };

  // Part G.5: Grouped course cards computed directly from the single source of truth (`manualGroups`, `catalog`, `activePlanGroups`)
  const manualCourseCards = useMemo(
    () =>
      groupManualCoursesForCards({
        filteredGroups: manualGroups,
        fullCatalog: catalog,
        structureMap,
        activePlanGroups,
        evaluateRowStatus: evaluateManualRowStatus,
        searchQuery: manualSearch,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [manualGroups, catalog, structureMap, activePlanGroups, manualSearch],
  );

  // First time opening Cards view in session: auto-expand first in-progress course (if any) without mutating selection (G.5.1)
  useEffect(() => {
    if (plannerMode !== 'manual' || manualViewMode !== 'cards') return;
    if (manualCourseCards.length === 0) return;

    const matchedByQuery = manualSearch.trim()
      ? manualCourseCards.filter((c) => c.matchedGroupIds.length > 0).map((c) => c.courseCode)
      : [];

    if (matchedByQuery.length > 0) {
      setExpandedManualCourses((prev) => {
        const missing = matchedByQuery.filter((code) => !prev.has(code));
        if (missing.length === 0) return prev;
        const next = new Set(prev);
        for (const code of missing) next.add(code);
        return next;
      });
      hasAutoExpandedCardsRef.current = true;
      return;
    }

    if (!hasAutoExpandedCardsRef.current) {
      hasAutoExpandedCardsRef.current = true;
      const initialOpen = getInitialAutoExpandedCourses(manualCourseCards);
      if (initialOpen.length > 0) {
        setExpandedManualCourses((prev) => {
          if (prev.size > 0) return prev;
          return new Set(initialOpen);
        });
      }
    }
  }, [plannerMode, manualViewMode, manualCourseCards, manualSearch]);

  const hasActiveManualFilters =
    Boolean(manualSearch.trim()) ||
    Boolean(manualCourseFilter) ||
    manualCampusFilter !== 'all';

  const nonEmptySavedPlanCount = useMemo(
    () => plans.filter((p) => resolvePlanGroups(p, groupMap).length > 0).length,
    [plans, groupMap],
  );

  const hasAnySavedPlanContent =
    activePlanGroups.length > 0 || nonEmptySavedPlanCount > 0 || plans.length > 1;

  // Group registration summary pills for current solver option (including quick-swapped custom combo)
  const currentResultCourseSummaries = useMemo(() => {
    if (displayedSolverGroups.length === 0) return [];
    const byCourse = new Map<string, PlannerCourseGroup[]>();
    for (const g of displayedSolverGroups) {
      const arr = byCourse.get(g.courseCode) ?? [];
      arr.push(g);
      byCourse.set(g.courseCode, arr);
    }
    return Array.from(byCourse.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([courseCode, gs]) => ({
        courseCode,
        courseName: gs[0].courseName,
        credits: gs[0].credits,
        groups: gs,
      }));
  }, [displayedSolverGroups]);

  return (
    <div className="space-y-5">
      {/* 1. Multi-Excel Catalog Loader Card (Auto-collapses 3-step guide once catalog is loaded per QA06) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Kho môn mở học kỳ (Nạp 1 hoặc nhiều file .xlsx OU)</span>
          </h3>
          {catalog.length > 0 && (
            <button
              type="button"
              aria-expanded={showCatalogGuide}
              onClick={() => setShowCatalogGuide((v) => !v)}
              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11.5px] font-semibold text-sky-300 whitespace-nowrap cursor-pointer"
            >
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>{showCatalogGuide ? 'Thu gọn hướng dẫn' : 'Hướng dẫn 3 bước'}</span>
            </button>
          )}
        </div>

        {/* Full-width Action Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            multiple
            onChange={handleFilesSelected}
            className="sr-only"
          />
          <button
            type="button"
            disabled={importBusy}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            {importBusy
              ? 'Đang đọc file...'
              : catalog.length > 0
                ? 'Nạp thêm file .xlsx'
                : 'Chọn file .xlsx (nhiều file)'}
          </button>

          {catalog.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setClearPlansToo(false);
                setShowClearConfirm(true);
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-950 hover:bg-rose-500/10 text-slate-300 hover:text-rose-300 border border-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              Xóa kho
            </button>
          )}
        </div>

        {showCatalogGuide && (
          <div className="space-y-3 pt-1">
            <p className="text-xs text-slate-300 leading-relaxed">
              Xuất danh sách môn mở từ{' '}
              <a
                href={TIENICH_TKB_URL}
                target="_blank"
                rel="noreferrer"
                className="text-sky-400 hover:underline font-mono font-semibold"
              >
                tienichsv.ou.edu.vn
              </a>{' '}
              → <strong>Thời khóa biểu dạng học kỳ</strong> → chọn{' '}
              <strong>TKB khoa quản lý sinh viên</strong> (có thể nạp thêm{' '}
              <strong>TKB môn học</strong> cho môn đại cương, học vượt hoặc cải thiện), sau đó để OUMate xếp lịch không trùng và lưu thành các phương án đối chiếu trực tiếp trên{' '}
              <a
                href={DKMH_PORTAL_URL}
                target="_blank"
                rel="noreferrer"
                className="text-sky-400 hover:underline font-mono font-semibold"
              >
                dkmh.ou.edu.vn
              </a>
              .
            </p>

            {/* Plain 3-step workflow strip so first-time students immediately understand Auto Solver vs Saved Plans */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-0.5">
              <div className="px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800/90 text-[11.5px] leading-snug">
                <span className="font-bold text-emerald-400">Bước 1: Nạp môn mở</span>
                <p className="text-slate-400 mt-0.5">
                  Tải 1 hoặc nhiều file <code>.xlsx</code> các lớp mở trong kỳ tới lên kho.
                </p>
              </div>
              <div className="px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800/90 text-[11.5px] leading-snug">
                <span className="font-bold text-sky-400">Bước 2: Ghép lịch thử</span>
                <p className="text-slate-400 mt-0.5">
                  Chọn môn ở <strong>Xếp Tự Động</strong> (máy tự ghép đủ LT+TH, né giờ bận) hoặc tự chọn bên <strong>Xếp Thủ Công</strong>.
                </p>
              </div>
              <div className="px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800/90 text-[11.5px] leading-snug">
                <span className="font-bold text-violet-300">Bước 3: Lưu phương án</span>
                <p className="text-slate-400 mt-0.5">
                  Lưu 1–3 lịch ưng ý thành <strong>PA 1, PA 2</strong> dự phòng hết slot, mở ra đối chiếu &amp; copy mã lên <code>dkmh.ou.edu.vn</code>.
                </p>
              </div>
            </div>

            {/* Collapsible visual guide screenshot for exporting Excel from tienichsv */}
            <details className="rounded-xl border border-slate-800 bg-slate-950/50 text-xs">
              <summary className="px-3 py-2 cursor-pointer select-none font-semibold text-sky-400 hover:text-sky-300 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0" />
                Xem ảnh minh họa cách xuất file Excel môn mở từ tienichsv.ou.edu.vn
              </summary>
              <div className="px-3 pb-3 pt-1.5 space-y-2 border-t border-slate-800/80">
                <p className="text-[11.5px] text-slate-400 leading-relaxed">
                  Vào <strong>Thời khóa biểu dạng học kỳ</strong> (1) → chọn học kỳ tới → đổi mục (2) sang <strong>Thời khóa biểu khoa quản lý sinh viên</strong> (hoặc <strong>Thời khóa biểu môn học</strong>) → bấm <strong>Xuất Excel</strong> (3).
                </p>
                <img
                  src="/guides/guide-tkb-export.jpg"
                  alt="Minh họa xuất file Excel môn mở từ tienichsv.ou.edu.vn"
                  loading="lazy"
                  className="w-full rounded-lg border border-slate-800 block"
                />
              </div>
            </details>
          </div>
        )}

        {catalog.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-semibold">
              {catalogByCourse.length} môn học • {catalog.length} nhóm tổ
            </span>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
              <span className="text-slate-500">Kỳ dự kiến:</span>
              <input
                type="text"
                value={catalogSemesterLabel}
                onChange={(e) => setCatalogSemesterLabel(e.target.value)}
                placeholder="VD: HK2 2026–2027"
                aria-label="Tên học kỳ dự kiến"
                className="bg-transparent text-sky-300 font-semibold w-36 sm:w-44 focus:outline-none"
              />
            </label>
            {sources.map((src) => (
              <span
                key={src}
                className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 font-mono truncate max-w-[220px]"
              >
                {src}
              </span>
            ))}
          </div>
        )}

        {importMsg && (
          <div
            className={`text-xs px-3 py-2.5 rounded-xl border space-y-1 ${
              importMsg.tone === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : importMsg.tone === 'warn'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{importMsg.text}</span>
              {undoClearSnapshot && (
                <button
                  type="button"
                  onClick={handleUndoClearCatalog}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-400/40 text-amber-200 font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Hoàn tác xóa kho
                </button>
              )}
            </div>
            {importMsg.details && importMsg.details.length > 0 && (
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] opacity-90">
                {importMsg.details.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* 2. Clear 3-Tab Workspace Switcher: Auto Solver | Manual Picker | Saved Backup Plans (never stacks 2 timetable grids!) */}
      <div className="grid grid-cols-3 gap-1 sm:gap-1.5 p-1 sm:p-1.5 rounded-2xl bg-slate-900/90 border border-slate-800">
          <button
            type="button"
            disabled={catalog.length === 0}
            onClick={() => {
              setSavedPlanNotice(null);
              setPlannerMode('auto');
            }}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 rounded-xl text-[11.5px] sm:text-sm font-bold whitespace-nowrap transition cursor-pointer disabled:opacity-40 ${
              plannerMode === 'auto'
                ? 'bg-sky-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Wand2 className="hidden sm:block w-4 h-4 shrink-0" />
            <span>Xếp Tự Động</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSavedPlanNotice(null);
              setPlannerMode('manual');
            }}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 rounded-xl text-[11.5px] sm:text-sm font-bold whitespace-nowrap transition cursor-pointer ${
              plannerMode === 'manual'
                ? 'bg-sky-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <SlidersHorizontal className="hidden sm:block w-4 h-4 shrink-0" />
            <span>Xếp Thủ Công</span>
          </button>
          <button
            type="button"
            onClick={() => setPlannerMode('plans')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 rounded-xl text-[11.5px] sm:text-sm font-bold whitespace-nowrap transition cursor-pointer ${
              plannerMode === 'plans'
                ? 'bg-sky-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <BookmarkCheck className="hidden sm:block w-4 h-4 shrink-0" />
            <span className="sm:hidden">Đã lưu</span>
            <span className="hidden sm:inline">Phương án đã lưu</span>
            {nonEmptySavedPlanCount > 0 && (
              <span
                className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold leading-none ${
                  plannerMode === 'plans'
                    ? 'bg-white/25 text-white'
                    : 'bg-sky-500/20 text-sky-300'
                }`}
              >
                {nonEmptySavedPlanCount}
              </span>
            )}
          </button>
        </div>

      {catalog.length > 0 && plannerMode === 'auto' && (
            <div className="space-y-4">
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white uppercase tracking-wide">
                    Chọn các môn muốn đăng ký kỳ tới
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Chọn môn → (tuỳ chọn) ghim giảng viên hoặc nhóm tổ → bấm{' '}
                    <strong>Tìm lịch tối ưu</strong>. Hệ thống tự động ghép đủ{' '}
                    <strong>Lý thuyết + Thực hành</strong> cho các môn có tách ca TH và kiểm tra trùng theo từng ngày cụ thể.
                  </p>
                </div>

                {/* Cascading Selector Grid */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  <div className="md:col-span-5 space-y-1.5">
                    <label className="block text-[11px] font-semibold text-slate-400">
                      1. Chọn môn học ({filteredAutoCourseChoices.length} môn)
                    </label>
                    <div className="relative mb-1.5">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={courseSearch}
                        onChange={(e) => setCourseSearch(e.target.value)}
                        placeholder="Lọc nhanh mã hoặc tên môn..."
                        className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder:text-slate-500"
                      />
                    </div>
                    <select
                      value={selectedCourseCode}
                      onChange={(e) => {
                        setSelectedCourseCode(e.target.value);
                        setSelectedLecturer('');
                        setSelectedGroupId('');
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-medium text-white"
                    >
                      <option value="">-- Chọn môn học --</option>
                      {filteredAutoCourseChoices.map((c) => {
                        const advisory = gradeAdvisoryMap.get(c.courseCode.toUpperCase());
                        const badgeText = advisory?.badgeLabel
                          ? ` [${advisory.badgeLabel}]`
                          : '';
                        const unitSummary = c.hasSplitLtTh
                          ? `${c.validUnitCount} cặp LT+TH`
                          : `${c.groups.length} nhóm`;
                        return (
                          <option key={c.courseCode} value={c.courseCode}>
                            {c.courseCode} • {c.courseName} ({c.credits} TC, {unitSummary})
                            {badgeText}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="md:col-span-3 space-y-1.5 flex flex-col justify-end">
                    <label className="block text-[11px] font-semibold text-slate-400">
                      2. Giảng viên (tuỳ chọn)
                    </label>
                    <select
                      value={selectedLecturer}
                      disabled={!selectedCourseObj}
                      onChange={(e) => {
                        setSelectedLecturer(e.target.value);
                        setSelectedGroupId('');
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 disabled:opacity-40 text-xs text-white"
                    >
                      <option value="">-- Bất kỳ giảng viên --</option>
                      {availableLecturersForCourse.map((lec) => (
                        <option key={lec} value={lec}>
                          {lec}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2 space-y-1.5 flex flex-col justify-end">
                    <label className="block text-[11px] font-semibold text-slate-400">
                      3. Nhóm tổ (tuỳ chọn)
                    </label>
                    <select
                      value={selectedGroupId}
                      disabled={!selectedCourseObj}
                      onChange={(e) => setSelectedGroupId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 disabled:opacity-40 text-xs text-white"
                    >
                      <option value="">-- Bất kỳ --</option>
                      {availableGroupsForCourse.map((g) => {
                        const info = structureMap.get(g.id);
                        const prefix =
                          info?.role === 'lt'
                            ? '[LT] '
                            : info?.role === 'th'
                              ? '[TH] '
                              : '';
                        const days = Array.from(
                          new Set(g.patterns.map((p) => DAY_SHORT[p.dayOfWeek])),
                        ).join('/');
                        return (
                          <option key={g.id} value={g.id}>
                            {prefix}
                            {g.groupCode} ({days})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="md:col-span-2 flex items-end">
                    <button
                      type="button"
                      disabled={!canAddSelectedCourse}
                      onClick={handleAddRequirement}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Thêm môn
                    </button>
                  </div>
                </div>

                {gradeAdvisoryMap.size > 0 && (
                  <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 shrink-0" />
                    Nhãn học lại / cải thiện chỉ mang tính tham khảo theo bảng điểm đã nạp, vui lòng đối chiếu điều kiện đăng ký trên cổng OU.
                  </p>
                )}

                {/* Selected Courses Requirements: Mobile stacked cards (delete button always in-frame, QA06) + Desktop 5-col table */}
                {requirements.length > 0 && (
                  <>
                    <div className="sm:hidden space-y-2">
                      {requirements.map((req) => {
                        const cObj = catalogByCourse.find(
                          (c) => c.courseCode === req.courseCode,
                        );
                        const pinned = req.pinnedGroupId
                          ? groupMap.get(req.pinnedGroupId)
                          : null;
                        const pinnedInfo = pinned ? structureMap.get(pinned.id) : null;
                        const advisory = gradeAdvisoryMap.get(
                          req.courseCode.toUpperCase(),
                        );
                        return (
                          <div
                            key={`req-mob-${req.courseCode}`}
                            className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex items-start justify-between gap-2.5 text-xs"
                          >
                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="font-semibold text-slate-100 leading-snug break-words">
                                {cObj?.courseName ?? req.courseCode}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-400">
                                <span className="font-bold text-sky-400">{req.courseCode}</span>
                                <span>• {cObj?.credits ?? 3} TC</span>
                                {cObj?.hasSplitLtTh ? (
                                  <span className="font-sans px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 text-[10px] font-semibold">
                                    LT + TH ({cObj.validUnitCount})
                                  </span>
                                ) : (
                                  <span>• {cObj?.groups.length ?? 0} nhóm</span>
                                )}
                                {advisory?.badgeLabel && (
                                  <span
                                    className={`font-sans px-1.5 py-0.5 rounded text-[10px] ${
                                      advisory.status === 'failed_not_passed'
                                        ? 'bg-rose-500/15 text-rose-300'
                                        : 'bg-amber-500/15 text-amber-300'
                                    }`}
                                  >
                                    {advisory.badgeLabel}
                                  </span>
                                )}
                              </div>
                              {(pinned || req.preferredLecturer) && (
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                                  {pinned && (
                                    <span className="inline-flex items-center gap-1 font-mono">
                                      Ghim: {pinnedInfo && <RoleBadge role={pinnedInfo.role} />}
                                      {pinned.groupCode}
                                    </span>
                                  )}
                                  {req.preferredLecturer && (
                                    <span>GV: {req.preferredLecturer}</span>
                                  )}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveRequirement(req.courseCode)}
                              className="min-w-[40px] min-h-[40px] rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 border border-slate-800 inline-flex items-center justify-center shrink-0 cursor-pointer"
                              aria-label={`Xóa môn ${req.courseCode}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    <div className="hidden sm:block overflow-x-auto ou-table-scroll rounded-xl border border-slate-800">
                    <table className="w-full min-w-[520px] md:min-w-full text-left text-xs tabular-nums">
                      <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold min-w-[190px] whitespace-nowrap">
                            Tên môn
                          </th>
                          <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">
                            Ghim nhóm
                          </th>
                          <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">
                            Giảng viên
                          </th>
                          <th className="py-2.5 px-2 text-center font-semibold whitespace-nowrap">
                            TC
                          </th>
                          <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">
                            Xóa
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 bg-slate-950/40">
                        {requirements.map((req) => {
                          const cObj = catalogByCourse.find(
                            (c) => c.courseCode === req.courseCode,
                          );
                          const pinned = req.pinnedGroupId
                            ? groupMap.get(req.pinnedGroupId)
                            : null;
                          const pinnedInfo = pinned ? structureMap.get(pinned.id) : null;
                          const advisory = gradeAdvisoryMap.get(
                            req.courseCode.toUpperCase(),
                          );

                          return (
                            <tr key={req.courseCode} className="hover:bg-slate-800/30">
                              <td className="py-2.5 px-3 min-w-[190px]">
                                <div className="font-semibold text-slate-100 leading-snug">
                                  {cObj?.courseName ?? req.courseCode}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10.5px] font-mono text-slate-400">
                                  <span className="whitespace-nowrap">{req.courseCode}</span>
                                  {cObj?.hasSplitLtTh ? (
                                    <span className="font-sans px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 text-[10px] font-semibold whitespace-nowrap">
                                      Ghép LT + TH ({cObj.validUnitCount} tổ hợp)
                                    </span>
                                  ) : (
                                    <span className="whitespace-nowrap">
                                      • {cObj?.groups.length ?? 0} nhóm mở
                                    </span>
                                  )}
                                  {advisory && advisory.badgeLabel && (
                                    <span
                                      className={`font-sans px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap ${
                                        advisory.status === 'failed_not_passed'
                                          ? 'bg-rose-500/15 text-rose-300'
                                          : 'bg-amber-500/15 text-amber-300'
                                      }`}
                                    >
                                      {advisory.badgeLabel}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-2.5 text-slate-300 whitespace-nowrap">
                                {pinned ? (
                                  <span className="inline-flex items-center gap-1 font-mono">
                                    {pinnedInfo && <RoleBadge role={pinnedInfo.role} />}
                                    <span>{pinned.groupCode}</span>
                                  </span>
                                ) : (
                                  <span className="text-slate-400">Bất kỳ</span>
                                )}
                              </td>
                              <td className="py-2.5 px-2.5 text-slate-300 whitespace-nowrap">
                                {req.preferredLecturer || 'Bất kỳ'}
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono font-semibold text-sky-300 whitespace-nowrap">
                                {cObj?.credits ?? 3}
                              </td>
                              <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveRequirement(req.courseCode)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                  aria-label="Xóa môn"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}

                {/* Filter & Optimization Bar + Run Solver CTA */}
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 pt-1">
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowFilters((v) => !v)}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-semibold border whitespace-nowrap transition cursor-pointer ${
                        showFilters
                          ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <Filter className="w-3.5 h-3.5 shrink-0" />
                      <span>Bộ lọc &amp; Tối ưu</span>
                      {(filters.busySlots.length > 0 ||
                        filters.campusMode !== 'any' ||
                        filters.halfDayMode !== 'any' ||
                        filters.maxGapPeriods !== null) && (
                        <span className="hidden sm:inline px-1.5 py-0.5 rounded-full bg-sky-600 text-white text-[10px]">
                          Bật
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBusyMatrix((v) => !v)}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-semibold border whitespace-nowrap transition cursor-pointer ${
                        filters.busySlots.length > 0 || showBusyMatrix
                          ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span className="sm:hidden">Tiết bận ({filters.busySlots.length})</span>
                      <span className="hidden sm:inline">
                        Tiết bận / Ngày nghỉ ({filters.busySlots.length})
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={requirements.length === 0}
                    onClick={() => handleRunSolver()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white shadow-lg shadow-emerald-950/30 whitespace-nowrap transition cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    Tìm lịch tối ưu ({requirements.length} môn)
                  </button>
                </div>

                {/* Expandable Filters Panel */}
                {showFilters && (
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Ưu tiên sắp xếp
                      </label>
                      <select
                        value={filters.sortMode}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            sortMode: e.target.value as PlannerSortMode,
                          }))
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                      >
                        <option value="most_days_off">Nhiều ngày nghỉ nhất</option>
                        <option value="earliest_end">Về sớm nhất</option>
                        <option value="latest_start">Bắt đầu muộn nhất</option>
                        <option value="fewest_gaps">Ít tiết trống nhất</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Lọc theo cơ sở OU
                      </label>
                      <select
                        value={filters.campusMode}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            campusMode: e.target.value as PlannerCampusMode,
                          }))
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                      >
                        <option value="any">-- Bất kỳ cơ sở --</option>
                        <option value="one_campus_per_day">1 ngày chỉ học 1 cơ sở</option>
                        <option value="one_campus_per_halfday">
                          1 buổi không đổi cơ sở
                        </option>
                        <option value="only_nha_be">Chỉ CS Nhà Bè (+ Online)</option>
                        <option value="only_trung_tam">
                          Chỉ CS Lý Thường Kiệt (+ Online)
                        </option>
                        <option value="only_vo_van_tan">
                          Chỉ 97 Võ Văn Tần (+ Online)
                        </option>
                        <option value="only_vo_thi_sau">
                          Chỉ 35–37 Hồ Hảo Hớn (+ Online)
                        </option>
                        <option value="only_mai_thi_luu">
                          Chỉ Mai Thị Lựu (+ Online)
                        </option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Nghỉ buổi / Không học tối
                      </label>
                      <select
                        value={filters.halfDayMode}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            halfDayMode: e.target.value as PlannerHalfDayMode,
                          }))
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                      >
                        <option value="any">-- Mặc định --</option>
                        <option value="no_evening">Không học tối (Tiết 12–16)</option>
                        <option value="morning_free">Nghỉ toàn bộ buổi Sáng</option>
                        <option value="afternoon_free">Nghỉ toàn bộ buổi Chiều</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Số tiết trống tối đa trong ngày
                      </label>
                      <select
                        value={
                          filters.maxGapPeriods === null
                            ? ''
                            : String(filters.maxGapPeriods)
                        }
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            maxGapPeriods:
                              e.target.value === '' ? null : Number(e.target.value),
                          }))
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                      >
                        <option value="">Không giới hạn</option>
                        <option value="0">0 tiết trống (trừ nghỉ trưa)</option>
                        <option value="1">Tối đa 1 tiết trống</option>
                        <option value="2">Tối đa 2 tiết trống</option>
                        <option value="3">Tối đa 3 tiết trống</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* Interactive Busy Slots / Day-Off Matrix (DK06) */}
                {showBusyMatrix && (
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white">
                          Chọn thứ &amp; tiết bạn bận (bấm tên Thứ để{' '}
                          {busyDayBlockMode === 'full_day'
                            ? 'khóa cả ngày Tiết 1–16 kể cả buổi tối'
                            : 'chỉ khóa ban ngày Tiết 1–11'}
                          )
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Các ô đỏ sẽ loại toàn bộ tổ hợp (cả LT lẫn TH) rơi vào khung giờ đó.
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[10.5px]">
                          <button
                            type="button"
                            onClick={() => setBusyDayBlockMode('full_day')}
                            className={`px-2 py-1 rounded-md font-semibold cursor-pointer ${
                              busyDayBlockMode === 'full_day'
                                ? 'bg-rose-600 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            } whitespace-nowrap`}
                          >
                            Bấm Thứ = Cả ngày (1–16)
                          </button>
                          <button
                            type="button"
                            onClick={() => setBusyDayBlockMode('daytime_only')}
                            className={`px-2 py-1 rounded-md font-semibold whitespace-nowrap cursor-pointer ${
                              busyDayBlockMode === 'daytime_only'
                                ? 'bg-sky-600 text-white'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Chỉ ban ngày (1–11)
                          </button>
                        </div>

                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 whitespace-nowrap cursor-pointer">
                          <input
                            type="checkbox"
                            checked={busyMatrixEvening}
                            onChange={(e) => setBusyMatrixEvening(e.target.checked)}
                            className="rounded accent-sky-600"
                          />
                          Hiện tiết tối (12–16)
                        </label>
                        {filters.busySlots.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setFilters((prev) => ({ ...prev, busySlots: [] }))
                            }
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 text-slate-300 hover:text-white whitespace-nowrap cursor-pointer"
                          >
                            Xóa lựa chọn
                          </button>
                        )}
                      </div>
                    </div>

                    {hiddenEveningBusyCount > 0 && (
                      <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/25 px-3 py-1.5 rounded-lg flex items-center justify-between gap-2">
                        <span>
                          Đang khóa {hiddenEveningBusyCount} ô tiết tối (Tiết 12–16), vẫn có hiệu lực khi tìm lịch.
                        </span>
                        <button
                          type="button"
                          onClick={() => setBusyMatrixEvening(true)}
                          className="underline font-semibold whitespace-nowrap cursor-pointer shrink-0"
                        >
                          Hiện hàng 12–16
                        </button>
                      </div>
                    )}

                    <div className="overflow-x-auto overflow-y-hidden no-scrollbar">
                      <table className="w-full min-w-[300px] border-collapse text-[11px]">
                        <thead>
                          <tr>
                            <th className="w-11 sm:w-14 p-1 text-center text-slate-500 whitespace-nowrap">
                              Tiết
                            </th>
                            {[2, 3, 4, 5, 6, 7, 8].map((d) => {
                              const fullDayBlocked = Array.from(
                                { length: 16 },
                                (_, i) => `${d}|${i + 1}`,
                              ).every((k) => busySet.has(k));
                              const daytimeBlocked = Array.from(
                                { length: 11 },
                                (_, i) => `${d}|${i + 1}`,
                              ).every((k) => busySet.has(k));
                              return (
                                <th key={d} className="p-1">
                                  <button
                                    type="button"
                                    onClick={() => toggleBusyDay(d)}
                                    className={`w-full py-1 rounded-lg border font-bold cursor-pointer transition ${
                                      fullDayBlocked
                                        ? 'bg-rose-600 border-rose-400 text-white'
                                        : daytimeBlocked
                                          ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                                          : 'bg-slate-900 hover:bg-rose-500/20 border-slate-800 text-slate-200'
                                    }`}
                                    title={
                                      busyDayBlockMode === 'full_day'
                                        ? `Khóa / mở toàn bộ ${DAY_LABELS[d]} (Tiết 1–16)`
                                        : `Khóa / mở ban ngày ${DAY_LABELS[d]} (Tiết 1–11)`
                                    }
                                  >
                                    <div>{DAY_SHORT[d]}</div>
                                    {fullDayBlocked && (
                                      <div className="text-[8.5px] font-mono opacity-90">
                                        1–16
                                      </div>
                                    )}
                                  </button>
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {Array.from(
                            { length: busyMatrixEvening ? 16 : 11 },
                            (_, idx) => idx + 1,
                          ).map((p) => (
                            <tr key={p}>
                              <td className="p-1">
                                <button
                                  type="button"
                                  onClick={() => toggleBusyPeriod(p)}
                                  className="w-full py-1 rounded-md bg-slate-900 hover:bg-rose-500/20 text-slate-400 font-mono cursor-pointer"
                                >
                                  T{p}
                                </button>
                              </td>
                              {[2, 3, 4, 5, 6, 7, 8].map((d) => {
                                const blocked = busySet.has(`${d}|${p}`);
                                return (
                                  <td key={`${d}|${p}`} className="p-0.5">
                                    <button
                                      type="button"
                                      onClick={() => toggleBusySlot(d, p)}
                                      className={`w-full h-6 rounded-md border transition cursor-pointer ${
                                        blocked
                                          ? 'bg-rose-500/75 border-rose-400 text-white font-bold'
                                          : 'bg-slate-900/50 border-slate-800/80 hover:border-slate-600'
                                      }`}
                                      aria-label={`${DAY_LABELS[d]} Tiết ${p}`}
                                    >
                                      {blocked ? '×' : ''}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Solver Results Preview */}
              {solvedOutput && (
                <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-sky-500/35 space-y-4">
                  {solvedOutput.hint ? (
                    <div className="space-y-2.5 text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 p-3.5 rounded-xl">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                        <span className="font-medium leading-relaxed">
                          {solvedOutput.hint}
                        </span>
                      </div>
                      {solvedOutput.conflictDiagnostics.length > 0 && (
                        <ul className="list-disc pl-6 space-y-1 text-[11px] text-rose-200">
                          {solvedOutput.conflictDiagnostics.map((diag, idx) => (
                            <li key={idx}>{diag.description}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : currentResult && displayedSolverReport ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
                            <Sparkles className="w-4 h-4 text-emerald-400" />
                            <span>
                              Tìm thấy {solvedOutput.totalValidFound}
                              {solvedOutput.truncated ? '+' : ''} phương án hợp lệ (đủ LT &amp; TH)!
                            </span>
                            {customSolverGroups && (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[11px] font-bold">
                                Đã đổi nhóm riêng
                                <button
                                  type="button"
                                  onClick={() => setCustomSolverGroups(null)}
                                  className="underline hover:text-white cursor-pointer"
                                >
                                  Về gốc
                                </button>
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 font-semibold">
                              {displayedSolverReport.courseCount} môn • {displayedSolverReport.groupCount} nhóm ĐKMH • {displayedSolverReport.totalCredits} TC
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-semibold">
                              {displayedSolverReport.totalSessions} buổi • {displayedSolverReport.totalPeriods} tiết • {displayedSolverReport.studyDatesCount} ngày học
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                              Nghỉ {displayedSolverDaysOff} ngày/tuần
                            </span>
                            {displayedSolverReport.eveningSessionCount > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 font-semibold">
                                {displayedSolverReport.eveningSessionCount} buổi tối
                              </span>
                            )}
                            {!customSolverGroups && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                                Đổi cơ sở: {currentResult.campusSwitchDays} ngày • Tiết trống max: {currentResult.maxGap}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <div className="inline-flex items-center gap-0.5 bg-slate-950 p-1 rounded-xl border border-slate-800 shrink-0">
                            <button
                              type="button"
                              disabled={resultIdx === 0}
                              onClick={() => {
                                setCustomSolverGroups(null);
                                setResultIdx((i) => Math.max(0, i - 1));
                              }}
                              className="p-1.5 rounded-lg hover:bg-slate-800 disabled:opacity-30 text-slate-200 cursor-pointer"
                              aria-label="Lịch trước"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>
                            <span className="px-2 font-mono text-xs font-bold text-white tabular-nums">
                              {resultIdx + 1} / {solvedOutput.results.length}
                            </span>
                            <button
                              type="button"
                              disabled={resultIdx >= solvedOutput.results.length - 1}
                              onClick={() => {
                                setCustomSolverGroups(null);
                                setResultIdx((i) =>
                                  Math.min(solvedOutput.results.length - 1, i + 1),
                                );
                              }}
                              className="p-1.5 rounded-lg hover:bg-slate-800 disabled:opacity-30 text-slate-200 cursor-pointer"
                              aria-label="Lịch tiếp"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={
                              !isSolverFresh || !displayedSolverReport.isReadyToRegister
                            }
                            onClick={() =>
                              handleSaveGroupsToPlan(
                                displayedSolverGroups,
                                displayedSolverReport.eveningSessionCount,
                              )
                            }
                            title="Lưu lịch này vào tab Phương án đã lưu để làm phương án chính hoặc dự phòng và lấy bảng mã đối chiếu lên dkmh.ou.edu.vn"
                            className="flex-1 sm:flex-none min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white whitespace-nowrap cursor-pointer"
                          >
                            <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                            <span className="sm:hidden">Lưu phương án</span>
                            <span className="hidden sm:inline">
                              Lưu làm phương án đăng ký
                            </span>
                          </button>
                        </div>
                      </div>

                      <p className="text-[11.5px] text-slate-400 leading-relaxed">
                        Bấm <strong className="text-sky-300">Lưu phương án</strong> để cất lịch này vào tab{' '}
                        <strong>Đã lưu</strong> (lưu sẵn nhiều PA dự phòng hết slot &amp; copy mã lên{' '}
                        <code>dkmh.ou.edu.vn</code>).
                      </p>

                      {!displayedSolverReport.isReadyToRegister && (
                        <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-200 space-y-1">
                          <div className="font-bold flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
                            Nhóm vừa đổi đang bị trùng lịch với môn khác:
                          </div>
                          <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                            {displayedSolverReport.conflicts.map((c, idx) => (
                              <li key={idx}>{c.description}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Registration group summary cards with 1-click per-course Đổi nhóm (only shown when >= 2 valid units exist) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                        {currentResultCourseSummaries.map((item) => {
                          const canSwap = swappableCourseCodes.has(item.courseCode);
                          return (
                            <div
                              key={item.courseCode}
                              className="px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] space-y-1"
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="font-mono font-bold text-sky-300">
                                  {item.courseCode}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-[10px] font-mono text-slate-400">
                                    {item.credits} TC
                                  </span>
                                  {canSwap && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSwapTarget({
                                          scope: 'solver',
                                          courseCode: item.courseCode,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[10px] font-bold whitespace-nowrap cursor-pointer"
                                      title={`Đổi sang nhóm khác cho môn ${item.courseName}`}
                                    >
                                      <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                                      Đổi nhóm
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="text-slate-300 truncate" title={item.courseName}>
                                {item.courseName}
                              </div>
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                {item.groups.map((g) => {
                                  const role = structureMap.get(g.id)?.role ?? 'single';
                                  return (
                                    <span
                                      key={g.id}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono font-bold text-[10.5px] ${
                                        role === 'th'
                                          ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                          : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                                      }`}
                                    >
                                      {role === 'lt'
                                        ? 'LT '
                                        : role === 'th'
                                          ? 'TH '
                                          : ''}
                                      {g.groupCode}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {!effectiveSolverShowEvening &&
                        displayedSolverReport.eveningSessionCount > 0 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                            <span>
                              Đang ẩn <strong>{displayedSolverReport.eveningSessionCount} buổi học tối</strong> (Tiết 12–16) của phương án này.
                            </span>
                            <button
                              type="button"
                              onClick={() => setSolverShowEveningOverride(true)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-bold cursor-pointer"
                            >
                              Hiện tiết tối ngay
                            </button>
                          </div>
                        )}

                      <PlannerTimetableGrid
                        groups={displayedSolverGroups}
                        structureMap={structureMap}
                        campusPreset={campusPreset}
                        customHours={customHours}
                        customCampuses={customCampuses}
                        showEvening={effectiveSolverShowEvening}
                        onToggleShowEvening={(checked) =>
                          setSolverShowEveningOverride(checked)
                        }
                        eveningSessionCount={displayedSolverReport.eveningSessionCount}
                        selectedWeekMonday={resultWeek}
                        availableWeeks={availableWeeks}
                        onChangeWeek={setResultWeek}
                        onSwapCourse={(courseCode) =>
                          setSwapTarget({ scope: 'solver', courseCode })
                        }
                        swappableCourseCodes={swappableCourseCodes}
                        timetablePalette={timetablePalette}
                      />
                    </>
                  ) : null}
                </div>
              )}
            </div>
          )}

          {/* MODE B: MANUAL GROUP PICKER (DK02, DK03, DK04, DK13, QA05 / Part G) */}
          {plannerMode === 'manual' && (
            <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white uppercase tracking-wide">
                    Danh sách nhóm tổ đang mở (Chạm để ghép vào {activePlan.name})
                  </h3>
                  <p className="text-xs text-slate-400">
                    Cho phép tick riêng <strong>LT</strong> và <strong>TH</strong> đúng chuẩn OU (đổi ca TH giữ nguyên LT, không cộng đôi tín chỉ). Tự động cảnh báo trùng cả nhóm đi kèm.
                  </p>
                </div>
              </div>

              {manualNotice && (
                <div
                  className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                    manualNotice.type === 'warning'
                      ? 'bg-amber-500/12 border-amber-500/35 text-amber-200'
                      : 'bg-sky-500/12 border-sky-500/35 text-sky-200'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{manualNotice.text}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {manualNotice.suggestedGroups?.map((sg) => {
                      const sgRole = structureMap.get(sg.id)?.role ?? 'single';
                      return (
                        <button
                          key={sg.id}
                          type="button"
                          onClick={() => handleToggleManualGroup(sg)}
                          className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] cursor-pointer"
                        >
                          + Chọn kèm {sgRole === 'lt' ? 'LT' : 'TH'} {sg.groupCode}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setManualNotice(null)}
                      aria-label="Đóng thông báo"
                      className="p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={manualSearch}
                    onChange={(e) => setManualSearch(e.target.value)}
                    placeholder="Tìm mã môn, tên, nhóm, GV..."
                    aria-label="Tìm mã môn, tên, nhóm, giảng viên"
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500"
                  />
                </div>
                <select
                  value={manualCourseFilter}
                  onChange={(e) => setManualCourseFilter(e.target.value)}
                  aria-label="Lọc theo môn học"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="">-- Tất cả môn ({catalogByCourse.length}) --</option>
                  {catalogByCourse.map((c) => (
                    <option key={c.courseCode} value={c.courseCode}>
                      {c.courseCode} • {c.courseName} ({c.groups.length} nhóm)
                    </option>
                  ))}
                </select>
                <select
                  value={manualCampusFilter}
                  onChange={(e) =>
                    setManualCampusFilter(e.target.value as OuCampusId | 'all')
                  }
                  aria-label="Lọc theo cơ sở"
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="all">-- Tất cả cơ sở --</option>
                  {Object.entries(OU_CAMPUS_LABELS).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Part G.3: Table | Cards View Switcher — OUTSIDE horizontal scroll wrapper so both buttons stay visible on all viewports */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div
                  role="group"
                  aria-label="Chế độ hiển thị danh sách nhóm tổ"
                  className="grid grid-cols-2 sm:inline-flex gap-1.5 p-1 rounded-xl bg-slate-950/90 border border-slate-800 w-full sm:w-auto"
                >
                  <button
                    type="button"
                    aria-pressed={manualViewMode === 'table'}
                    onClick={() => handleChangeManualViewMode('table')}
                    className={`min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold leading-tight text-center border transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      manualViewMode === 'table'
                        ? 'bg-sky-700 text-white border-sky-500 shadow-sm'
                        : 'bg-transparent text-slate-300 border-transparent hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <Table2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Dạng bảng</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={manualViewMode === 'cards'}
                    onClick={() => handleChangeManualViewMode('cards')}
                    className={`min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold leading-tight text-center border transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      manualViewMode === 'cards'
                        ? 'bg-sky-700 text-white border-sky-500 shadow-sm'
                        : 'bg-transparent text-slate-300 border-transparent hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <LayoutList className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Dạng thẻ</span>
                  </button>
                </div>

                {manualViewPersistFailed && (
                  <p className="text-[11px] text-amber-300">
                    Đang chuyển chế độ tạm trong phiên này (trình duyệt không cho lưu tùy chọn cục bộ).
                  </p>
                )}
              </div>

              {manualViewMode === 'cards' ? (
                <ManualCourseCardsView
                  cards={manualCourseCards}
                  catalogLength={catalog.length}
                  hasActiveFilters={hasActiveManualFilters}
                  expandedCourses={expandedManualCourses}
                  onToggleCourseExpanded={handleToggleManualCourseExpanded}
                  onToggleGroup={handleToggleManualGroup}
                  evaluateRowStatus={evaluateManualRowStatus}
                  splitNhomAndTo={splitOuNhomAndTo}
                  onClearFilters={handleClearManualFilters}
                  onFocusSingleCourse={handleFocusSingleManualCourse}
                  onCopyGroupCode={handleCopyManualCardCode}
                  copiedCodeKey={copiedCodeKey}
                />
              ) : catalog.length === 0 ? (
                <div className="p-5 rounded-xl border border-dashed border-slate-700 bg-slate-950/40 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-slate-200">
                    Chưa nạp kho môn học mở từ file Excel
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Hãy nạp file Excel danh sách môn mở ở khung <strong>Kho môn học mở</strong> phía trên để hiển thị bảng nhóm tổ.
                  </p>
                </div>
              ) : (
                <>
                  {/* Unified Manual Class Groups Table matching dkmh.ou.edu.vn column order (1D locked horizontal scroll on mobile, sticky box on desktop) */}
                  <div
                    ref={manualTableScrollRef}
                    className="overflow-x-auto overflow-y-hidden md:max-h-[28rem] md:overflow-auto ou-table-scroll rounded-xl border border-slate-800"
                  >
                    <table className="w-full min-w-[840px] text-left text-xs font-sans tabular-nums">
                      <thead className="sticky top-0 bg-slate-950 text-slate-400 border-b border-slate-800 z-10 text-[11px]">
                        <tr>
                          <th className="py-2.5 px-2.5 w-11 text-center font-semibold whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-20 max-md:bg-slate-950 max-md:border-r max-md:border-slate-800/70">Chọn</th>
                          <th className="py-2.5 px-2.5 min-w-[190px] font-semibold whitespace-nowrap">Mã MH &amp; Tên môn</th>
                          <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Nhóm</th>
                          <th className="py-2.5 px-2 text-center font-semibold whitespace-nowrap">Tổ</th>
                          <th className="py-2.5 px-2 text-center font-semibold whitespace-nowrap">TC</th>
                          <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Lớp</th>
                          <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Trạng thái</th>
                          <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Giảng viên</th>
                          <th className="py-2.5 px-2.5 min-w-[210px] font-semibold whitespace-nowrap">Thời khóa biểu • Phòng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 bg-slate-950/30 text-xs">
                        {manualGroups.slice(0, 120).map((g) => {
                          const {
                            isPicked,
                            info,
                            role,
                            directConflicts,
                            companionConflict,
                          } = evaluateManualRowStatus(g);
                          const firstDirect = directConflicts[0] ?? null;
                          const { nhom, to } = splitOuNhomAndTo(g.groupCode, info);

                          return (
                            <tr
                              key={g.id}
                              onClick={() => handleToggleManualGroup(g)}
                              className={`cursor-pointer transition ${
                                isPicked && firstDirect
                                  ? 'bg-rose-500/15 hover:bg-rose-500/20'
                                  : isPicked
                                    ? 'bg-sky-500/12'
                                    : firstDirect || companionConflict
                                      ? 'bg-rose-500/[0.06] hover:bg-rose-500/10'
                                      : 'hover:bg-slate-800/40'
                              }`}
                            >
                              <td className="py-2.5 px-2.5 text-center whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-slate-900 max-md:border-r max-md:border-slate-800/60">
                                <input
                                  type="checkbox"
                                  checked={isPicked}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={() => handleToggleManualGroup(g)}
                                  aria-label={`Chọn ${g.courseCode} ${g.groupCode}`}
                                  className="rounded accent-sky-600 cursor-pointer"
                                />
                              </td>
                              <td className="py-2.5 px-2.5 min-w-[190px]">
                                <div className="font-medium text-slate-100 leading-snug">
                                  {g.courseName}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                                  <RoleBadge role={role} />
                                  <span className="font-semibold text-sky-400 whitespace-nowrap">{g.courseCode}</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-2.5 font-semibold text-slate-100 whitespace-nowrap">
                                {nhom}
                              </td>
                              <td className="py-2.5 px-2 text-center whitespace-nowrap">
                                {to !== '-' ? (
                                  <span className="inline-flex items-center px-1.5 py-[1px] rounded bg-rose-500/15 text-rose-300 font-semibold text-[11px]">
                                    {to}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">-</span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-center text-slate-300 whitespace-nowrap">
                                {g.credits}
                              </td>
                              <td className="py-2.5 px-2.5 text-slate-300 whitespace-nowrap">
                                {g.className || <span className="text-slate-500">-</span>}
                              </td>
                              <td className="py-2.5 px-2.5 whitespace-nowrap">
                                {isPicked && firstDirect ? (
                                  <span className="px-2 py-0.5 rounded-md bg-rose-500/25 text-rose-200 text-[11px] font-semibold">
                                    Đã chọn • Trùng {firstDirect.groupB.courseCode} ({formatYmdShort(firstDirect.firstDate)}, {formatPeriodList(firstDirect.firstOverlappingPeriods)} • {firstDirect.totalConflictCount}b)
                                  </span>
                                ) : isPicked ? (
                                  <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[11px] font-semibold">
                                    Đã chọn
                                  </span>
                                ) : firstDirect ? (
                                  <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 text-[11px] font-medium">
                                    Trùng {firstDirect.groupB.courseCode} ({formatYmdShort(firstDirect.firstDate)}, {formatPeriodList(firstDirect.firstOverlappingPeriods)} • {firstDirect.totalConflictCount}b)
                                  </span>
                                ) : companionConflict ? (
                                  <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 text-[11px] font-medium">
                                    LT đi kèm ({companionConflict.companionGroup.groupCode}) trùng {companionConflict.detail.groupB.courseCode} ({formatYmdShort(companionConflict.detail.firstDate)} • {companionConflict.detail.totalConflictCount}b)
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[11px] font-medium">
                                    Hợp lệ
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-2.5 text-slate-300 whitespace-nowrap">
                                {g.lecturers.join(', ') || '-'}
                              </td>
                              <td className="py-2.5 px-2.5 space-y-0.5">
                                {g.patterns.map((p, idx) => (
                                  <div
                                    key={idx}
                                    className="text-[11.5px] text-slate-300 whitespace-nowrap"
                                  >
                                    {DAY_SHORT[p.dayOfWeek]} T{p.startPeriod}–
                                    {p.startPeriod + p.periodCount - 1} • {p.room} (
                                    {p.dateRangeRaw})
                                  </div>
                                ))}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {manualGroups.length > 120 && (
                    <p className="text-[11px] text-slate-500">
                      Đang hiển thị 120/{manualGroups.length} nhóm đầu tiên, hãy chọn môn hoặc nhập từ khóa để lọc nhanh hơn.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

      {/* 3. SAVED BACKUP PLANS WORKSPACE (Shown ONLY on "Phương án đã lưu" & "Xếp Thủ Công" tabs — zero stacked duplicate grids on Auto-Solver!) */}
      {(plannerMode === 'plans' ||
        plannerMode === 'manual' ||
        (catalog.length === 0 && hasAnySavedPlanContent)) &&
        (catalog.length > 0 || hasAnySavedPlanContent) && (
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
          {plannerMode === 'plans' && (
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <BookmarkCheck className="w-4 h-4 text-sky-400 shrink-0" />
                Phương án đăng ký đã lưu (Chính &amp; Dự phòng)
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Lưu sẵn 1–3 phương án (PA 1, PA 2...) để dự phòng khi môn thích bị hết slot. Tới giờ mở cổng{' '}
                <a
                  href={DKMH_PORTAL_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sky-400 hover:underline font-mono font-semibold"
                >
                  dkmh.ou.edu.vn
                </a>
                , mở phương án cần dùng để xem lưới lịch và chạm trực tiếp vào <strong>Mã MH</strong> trong bảng bên dưới để copy dán nhanh vào ô lọc.
              </p>
            </div>
          )}

          {savedPlanNotice && plannerMode === 'plans' && (
            <div className="p-3 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span className="leading-snug">{savedPlanNotice}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {catalog.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSavedPlanNotice(null);
                      setPlannerMode('auto');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 font-semibold text-[11px] whitespace-nowrap cursor-pointer"
                  >
                    ← Quay lại Xếp Tự Động
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSavedPlanNotice(null)}
                  aria-label="Đóng thông báo"
                  className="p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {plans.map((p) => {
                const active = p.id === activePlan.id;
                const pGroups = resolvePlanGroups(p, groupMap);
                const pReport = validatePlanReadiness(pGroups, catalog);
                return (
                  <div
                    key={p.id}
                    className={`inline-flex items-center rounded-xl border text-xs font-bold transition ${
                      active
                        ? 'bg-sky-600 border-sky-500 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActivePlanId(p.id)}
                      className="px-3 py-1.5 cursor-pointer inline-flex items-center gap-1"
                    >
                      <span>{p.name}</span>
                      <span className="opacity-80 font-mono text-[10.5px]">
                        ({pReport.courseCount}m/{pReport.groupCount}n)
                      </span>
                      {pGroups.length > 0 && !pReport.isReadyToRegister && (
                        <AlertTriangle className="w-3 h-3 text-amber-300" />
                      )}
                    </button>
                    {plans.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(p.id)}
                        aria-label={`Xóa ${p.name}`}
                        className="pr-2 pl-0.5 py-1.5 opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={handleAddNewPlan}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-dashed border-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Phương án mới
              </button>
            </div>

            <div
              className={`${
                activePlanGroups.length > 0 ? 'grid grid-cols-2' : 'flex'
              } sm:inline-flex items-center gap-2 w-full sm:w-auto`}
            >
              {activePlanGroups.length > 0 && (
                <button
                  type="button"
                  onClick={handleClickCopyPlan}
                  className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                    activePlanReport.isReadyToRegister
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                      : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/40'
                  }`}
                >
                  {copiedPlan === 'clean' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      Đã copy!
                    </>
                  ) : copiedPlan === 'draft' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      Đã copy bản nháp!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      Copy mã ĐKMH
                    </>
                  )}
                </button>
              )}

              <a
                href={DKMH_PORTAL_URL}
                target="_blank"
                rel="noreferrer"
                className="min-h-[36px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap transition"
                title="Mở cổng đăng ký môn học mới của OU (dkmh.ou.edu.vn)"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Mở cổng ĐKMH</span>
                <span className="hidden sm:inline">Mở dkmh.ou.edu.vn</span>
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-white">
              <span>Lịch dự kiến: {activePlan.name}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-sky-600 text-white text-xs font-bold whitespace-nowrap">
                Đã chọn: {activePlanReport.courseCount} môn ({activePlanReport.totalCredits} TC)
              </span>
              <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 text-xs font-mono">
                {activePlanReport.groupCount} nhóm ĐKMH • {activePlanReport.totalSessions} buổi •{' '}
                {activePlanReport.totalPeriods} tiết
              </span>
              {activePlanGroups.length > 0 &&
                (activePlanReport.isReadyToRegister ? (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold">
                    Sẵn sàng ĐKMH
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-200 text-[11px] font-semibold">
                    {!activePlanReport.isConflictFree
                      ? `Có ${activePlanReport.conflicts.length} xung đột lịch`
                      : 'Bản nháp • Chưa đủ LT/TH'}
                  </span>
                ))}
            </div>
            {activePlan.semesterLabel && (
              <span className="text-[11px] text-slate-400 font-mono">
                {activePlan.semesterLabel}
              </span>
            )}
          </div>

          {/* DK02 & DK04: Persistent Conflict & Missing LT/TH Alert Box */}
          {activePlanGroups.length > 0 && !activePlanReport.isReadyToRegister && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/35 space-y-2 text-xs">
              <div className="font-bold text-rose-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-300" />
                Phương án này đang ở trạng thái Bản nháp (CHƯA sẵn sàng đăng ký trên cổng OU):
              </div>
              {activePlanReport.conflicts.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-rose-200/95">
                  {activePlanReport.conflicts.map((c, idx) => (
                    <li key={idx}>{c.description}</li>
                  ))}
                </ul>
              )}
              {activePlanReport.missingCompanions.length > 0 && (
                <div className="space-y-1.5 pt-0.5">
                  {activePlanReport.missingCompanions.map((m, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 text-amber-200 bg-amber-500/10 border border-amber-500/25 px-3 py-2 rounded-lg"
                    >
                      <span>{m.message}</span>
                      {m.suggestedGroups.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {m.suggestedGroups.map((sg) => (
                            <button
                              key={sg.id}
                              type="button"
                              onClick={() => handleToggleManualGroup(sg)}
                              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] cursor-pointer"
                            >
                              + Thêm {m.missingRole === 'th' ? 'TH' : 'LT'} {sg.groupCode}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* DK05: Fixed notice whenever evening classes are hidden on the active plan */}
          {activePlanGroups.length > 0 &&
            !effectivePlanShowEvening &&
            activePlanReport.eveningSessionCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                <span>
                  Đang ẩn <strong>{activePlanReport.eveningSessionCount} buổi học tối</strong> (Tiết 12–16) trong lưới {activePlan.name}.
                </span>
                <button
                  type="button"
                  onClick={() => handleSetPlanShowEvening(true)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-bold cursor-pointer"
                >
                  Hiện tiết tối ngay
                </button>
              </div>
            )}

          {activePlanGroups.length === 0 ? (
            <div className="p-8 rounded-xl bg-slate-950/60 border border-dashed border-slate-800 text-center text-xs text-slate-400">
              Chưa có môn nào trong <strong>{activePlan.name}</strong>. Hãy dùng{' '}
              <strong>Xếp Tự Động → Lưu làm phương án đăng ký</strong> hoặc chuyển sang{' '}
              <strong>Xếp Thủ Công</strong> để tick chọn nhóm tổ!
            </div>
          ) : (
            <>
              <PlannerTimetableGrid
                groups={activePlanGroups}
                structureMap={structureMap}
                campusPreset={campusPreset}
                customHours={customHours}
                customCampuses={customCampuses}
                showEvening={effectivePlanShowEvening}
                onToggleShowEvening={handleSetPlanShowEvening}
                eveningSessionCount={activePlanReport.eveningSessionCount}
                selectedWeekMonday={planWeek}
                availableWeeks={availableWeeks}
                onChangeWeek={setPlanWeek}
                onSwapCourse={
                  catalog.length > 0
                    ? (courseCode) => setSwapTarget({ scope: 'plan', courseCode })
                    : undefined
                }
                swappableCourseCodes={swappableCourseCodes}
                timetablePalette={timetablePalette}
              />

              {/* Registration Cheat-Sheet Table matching dkmh.ou.edu.vn columns 1-to-1: Mã MH | Tên môn | Nhóm | Tổ | TC | Lớp | GV | Cơ sở | Thao tác */}
              {(() => {
                const ordered = [...activePlanGroups].sort(
                  (a, b) =>
                    a.courseCode.localeCompare(b.courseCode) ||
                    a.groupCode.localeCompare(b.groupCode),
                );
                const seenDesktopCredits = new Set<string>();

                return (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 px-0.5">
                      <span>
                        Bảng đối chiếu theo đúng thứ tự cột trên{' '}
                        <a
                          href={DKMH_PORTAL_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sky-400 hover:underline font-mono font-semibold"
                        >
                          dkmh.ou.edu.vn
                        </a>
                        {' '}(chạm vào Mã MH để copy dán nhanh vào ô lọc).
                      </span>
                    </div>
                    <div className="overflow-x-auto overflow-y-hidden ou-table-scroll rounded-xl border border-slate-800">
                      <table className="w-full min-w-[780px] md:min-w-full text-left text-xs font-sans tabular-nums border-collapse">
                        <thead className="bg-slate-950 text-slate-400 border-b border-slate-800 text-[11px]">
                          <tr>
                            <th className="py-2.5 px-3 font-semibold whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-10 max-md:bg-slate-950 max-md:border-r max-md:border-slate-800/70">
                              Mã MH
                            </th>
                            <th className="py-2.5 px-3 min-w-[170px] font-semibold whitespace-nowrap">Tên môn học</th>
                            <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Nhóm</th>
                            <th className="py-2.5 px-2 text-center font-semibold whitespace-nowrap">Tổ</th>
                            <th className="py-2.5 px-2 text-center font-semibold whitespace-nowrap">TC</th>
                            <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Lớp</th>
                            <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Giảng viên</th>
                            <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Cơ sở</th>
                            <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">Thao tác</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 bg-slate-950/30 text-xs">
                          {ordered.map((g) => {
                            const info = structureMap.get(g.id);
                            const role = info?.role ?? 'single';
                            const { nhom, to } = splitOuNhomAndTo(g.groupCode, info);
                            const showCredits = !seenDesktopCredits.has(g.courseCode);
                            seenDesktopCredits.add(g.courseCode);
                            const hasAlternatives = swappableCourseCodes.has(g.courseCode);
                            const isCopied = copiedCodeKey === g.id;
                            return (
                              <tr key={g.id} className="hover:bg-slate-800/30">
                                <td className="py-2.5 px-3 font-semibold text-sky-400 whitespace-nowrap max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-slate-900 max-md:border-r max-md:border-slate-800/60">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleQuickCopyCourseCode(g.courseCode, g.id)
                                    }
                                    title={`Copy nhanh mã ${g.courseCode} để dán vào dkmh.ou.edu.vn`}
                                    className="inline-flex items-center gap-1 hover:text-sky-300 cursor-pointer"
                                  >
                                    <span>{g.courseCode}</span>
                                    {isCopied ? (
                                      <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                                    ) : (
                                      <Copy className="w-3 h-3 opacity-55 hover:opacity-100 shrink-0" />
                                    )}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 font-medium text-slate-100 min-w-[170px] leading-snug">
                                  {g.courseName}
                                </td>
                                <td className="py-2.5 px-2.5 whitespace-nowrap">
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-100">
                                    <RoleBadge role={role} />
                                    <span>{nhom}</span>
                                  </span>
                                </td>
                                <td className="py-2.5 px-2 text-center whitespace-nowrap">
                                  {to !== '-' ? (
                                    <span className="inline-flex items-center px-1.5 py-[1px] rounded bg-rose-500/15 text-rose-300 font-semibold text-[11px]">
                                      {to}
                                    </span>
                                  ) : (
                                    <span className="text-slate-500">-</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-2 text-center text-slate-300 whitespace-nowrap">
                                  {showCredits ? (
                                    <span className="font-medium">{g.credits}</span>
                                  ) : (
                                    <span
                                      className="text-slate-500"
                                      title="Tín chỉ đã tính chung với dòng Lý thuyết phía trên"
                                    >
                                      -
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-2.5 text-slate-300 whitespace-nowrap">
                                  {g.className || <span className="text-slate-500">-</span>}
                                </td>
                                <td className="py-2.5 px-2.5 text-slate-300 whitespace-nowrap">
                                  {g.lecturers.join(', ') || '-'}
                                </td>
                                <td className="py-2.5 px-2.5 text-slate-400 whitespace-nowrap">
                                  {g.campuses.map((c) => OU_CAMPUS_LABELS[c]).join(', ')}
                                </td>
                                <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    {showCredits && hasAlternatives && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSwapTarget({
                                            scope: 'plan',
                                            courseCode: g.courseCode,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[11px] font-semibold cursor-pointer"
                                        title={`Đổi nhóm khác cho môn ${g.courseName}`}
                                      >
                                        <ArrowLeftRight className="w-3 h-3 shrink-0" />
                                        Đổi nhóm
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleToggleManualGroup(g)}
                                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                      aria-label="Xóa khỏi phương án"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </div>
      )}

      {/* MODAL 1 (DK08): Merge Comparison Dialog for Room Changes / Cross-Semester Imports */}
      {pendingMerge && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="So sánh thay đổi khi nạp bổ sung file TKB"
        >
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-bold text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  Phát hiện thay đổi phòng / lịch hoặc khác học kỳ
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Để tránh trộn nhầm hai phòng cùng ngày hoặc kéo dài nhóm sang học kỳ khác, hãy chọn cách xử lý phù hợp. Các Phương án đã lưu (PA 1..PA {plans.length}) có bản sao độc lập nên sẽ không bị thay đổi ngầm.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingMerge(null)}
                aria-label="Đóng"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingMerge.analysis.semesterMismatch && (
              <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-200 space-y-1">
                <div className="font-bold">Cảnh báo lệch học kỳ dự kiến</div>
                <p>{pendingMerge.analysis.semesterMismatch.message}</p>
              </div>
            )}

            {pendingMerge.analysis.groupChanges.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-300">
                  Các nhóm trùng mã nhưng khác phòng / thời gian ({pendingMerge.analysis.groupChanges.length} nhóm):
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {pendingMerge.analysis.groupChanges.map((ch) => (
                    <div
                      key={ch.groupId}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-sky-300">
                          {ch.courseCode} • {ch.groupCode}: {ch.courseName}
                        </span>
                      </div>
                      <p className="text-amber-200 text-[11px]">{ch.summary}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="text-slate-400 font-semibold mb-0.5">
                            Trong kho hiện tại
                          </div>
                          <div className="text-slate-200">
                            Phòng: {ch.before.rooms.join(', ')}
                          </div>
                          <div className="text-slate-400 font-mono">
                            {ch.before.sessionCount} buổi • {ch.before.dateRange}
                          </div>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-900 border border-sky-500/30">
                          <div className="text-sky-300 font-semibold mb-0.5">
                            Trong file vừa nạp
                          </div>
                          <div className="text-slate-100">
                            Phòng: {ch.after.rooms.join(', ')}
                          </div>
                          <div className="text-slate-300 font-mono">
                            {ch.after.sessionCount} buổi • {ch.after.dateRange}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingMerge(null)}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                Hủy nạp file
              </button>
              <button
                type="button"
                onClick={() => handleResolvePendingMerge('keep_existing')}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 cursor-pointer"
              >
                Giữ nhóm cũ (chỉ thêm nhóm mới)
              </button>
              {pendingMerge.analysis.semesterMismatch && (
                <button
                  type="button"
                  onClick={() => handleResolvePendingMerge('replace_all')}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
                >
                  Tạo kho học kỳ mới (giữ nguyên PA đã lưu)
                </button>
              )}
              <button
                type="button"
                onClick={() => handleResolvePendingMerge('replace_changed')}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                Cập nhật nhóm theo file mới (không trộn phòng)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2 (DK09): Safe Clear Catalog Confirmation */}
      {showClearConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa kho môn học"
        >
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="text-base font-bold text-white">
                  Xác nhận xóa kho môn mở học kỳ?
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Kho hiện có <strong>{catalogByCourse.length} môn học</strong> (
                  <strong>{catalog.length} nhóm tổ</strong>) và{' '}
                  <strong>{requirements.length} môn</strong> trong bộ xếp tự động.
                </p>
                <p className="text-xs text-emerald-300 leading-relaxed">
                  Mặc định <strong>giữ nguyên {nonEmptySavedPlanCount} Phương án đã lưu</strong> và hoàn toàn không ảnh hưởng TKB chính, Lịch thi hay GPA.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={clearPlansToo}
                onChange={(e) => setClearPlansToo(e.target.checked)}
                className="mt-0.5 rounded accent-rose-600"
              />
              <span>
                Xóa kèm toàn bộ Phương án dự kiến đã lưu ({plans.length} PA), mặc định tắt để bảo toàn lịch dự kiến.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmClearCatalog}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
              >
                Xác nhận xóa kho
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Per-Course Quick Swap (Đổi riêng 1 môn sang nhóm/tổ hợp LT+TH khác) */}
      {swapModalData && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Đổi nhóm cho môn ${swapModalData.courseName}`}
          onClick={() => setSwapTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[85dvh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h4 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 text-sky-400 shrink-0" />
                  <span className="truncate">
                    Đổi nhóm: {swapModalData.courseCode} • {swapModalData.courseName}
                  </span>
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Chỉ đổi lịch riêng môn này, giữ nguyên tất cả các môn còn lại. Các nhóm không trùng lịch được xếp lên đầu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapTarget(null)}
                aria-label="Đóng hộp đổi nhóm"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-2.5 text-xs">
              {swapModalData.candidates.length === 0 ? (
                <div className="p-6 text-center text-slate-400 rounded-xl bg-slate-950 border border-slate-800">
                  Không tìm thấy nhóm thay thế trong kho môn học hiện tại.
                </div>
              ) : (
                swapModalData.candidates.map(({ unit, isCurrent, conflicts }) => {
                  const isClean = conflicts.length === 0;
                  const firstConflict = conflicts[0] ?? null;
                  return (
                    <button
                      key={unit.id}
                      type="button"
                      disabled={isCurrent}
                      onClick={() => handleApplyCourseSwap(unit)}
                      className={`w-full text-left p-3 rounded-xl border transition space-y-1.5 ${
                        isCurrent
                          ? 'bg-sky-500/12 border-sky-500/50 cursor-default'
                          : isClean
                            ? 'bg-slate-950 border-slate-800 hover:border-emerald-500/60 hover:bg-emerald-500/[0.06] cursor-pointer'
                            : 'bg-rose-500/[0.05] border-rose-500/25 hover:border-rose-500/50 opacity-85 cursor-pointer'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {unit.groups.map((g) => {
                            const role = structureMap.get(g.id)?.role ?? 'single';
                            return (
                              <span
                                key={g.id}
                                className="inline-flex items-center gap-1 font-mono font-bold text-slate-100"
                              >
                                <RoleBadge role={role} />
                                <span>{g.groupCode}</span>
                              </span>
                            );
                          })}
                          <span className="text-[11px] text-slate-400">
                            • {unit.campuses.map((c) => OU_CAMPUS_LABELS[c]).join(', ')}
                          </span>
                        </div>

                        {isCurrent ? (
                          <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[10.5px] font-bold whitespace-nowrap">
                            Đang chọn
                          </span>
                        ) : isClean ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10.5px] font-bold whitespace-nowrap">
                            Hợp lệ • Chọn đổi
                          </span>
                        ) : firstConflict ? (
                          <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 text-[10.5px] font-semibold">
                            Trùng {firstConflict.groupB.courseCode} ({formatYmdShort(firstConflict.firstDate)},{' '}
                            {formatPeriodList(firstConflict.firstOverlappingPeriods)})
                          </span>
                        ) : null}
                      </div>

                      {unit.lecturers.length > 0 && (
                        <div className="text-[11px] text-slate-400">
                          Giảng viên: <span className="text-slate-200">{unit.lecturers.join(', ')}</span>
                        </div>
                      )}

                      <div className="space-y-0.5 pt-0.5">
                        {unit.groups.map((g) => {
                          const role = structureMap.get(g.id)?.role ?? 'single';
                          return g.patterns.map((p, idx) => (
                            <div
                              key={`${g.id}-${idx}`}
                              className="text-[11px] font-mono text-slate-300 flex flex-wrap items-center gap-1.5"
                            >
                              {role !== 'single' && (
                                <span
                                  className={`font-sans text-[9.5px] font-bold px-1 rounded ${
                                    role === 'th'
                                      ? 'bg-rose-500/20 text-rose-300'
                                      : 'bg-sky-500/20 text-sky-300'
                                  }`}
                                >
                                  {role === 'th' ? 'TH' : 'LT'}
                                </span>
                              )}
                              <span>
                                {DAY_SHORT[p.dayOfWeek]} T{p.startPeriod}–
                                {p.startPeriod + p.periodCount - 1} • {p.room} ({p.dateRangeRaw})
                              </span>
                            </div>
                          ));
                        })}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-slate-800 flex items-center justify-between gap-2 bg-slate-900 shrink-0 text-[11px] text-slate-400">
              <span>
                Có {swapModalData.candidates.filter((c) => c.conflicts.length === 0).length}/
                {swapModalData.candidates.length} nhóm không trùng lịch.
              </span>
              <button
                type="button"
                onClick={() => setSwapTarget(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3 (DK04): Guarded Copy mã ĐKMH when Plan has Conflicts or Missing LT/TH */}
      {showCopyWarningModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cảnh báo trước khi copy mã ĐKMH"
        >
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-rose-500/40 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="text-base font-bold text-white">
                  Phương án chưa hợp lệ để đăng ký môn học!
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  <strong>{activePlan.name}</strong> vẫn còn trùng lịch hoặc thiếu nhóm LT/TH bắt buộc. Bạn nên chỉnh sửa trước khi đăng ký trên cổng OU.
                </p>
              </div>
            </div>

            <div className="space-y-1.5 text-xs max-h-52 overflow-y-auto">
              {activePlanReport.conflicts.map((c, idx) => (
                <div
                  key={`c-${idx}`}
                  className="p-2.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-rose-200"
                >
                  {c.description}
                </div>
              ))}
              {activePlanReport.missingCompanions.map((m, idx) => (
                <div
                  key={`m-${idx}`}
                  className="p-2.5 rounded-lg bg-amber-500/12 border border-amber-500/30 text-amber-200"
                >
                  {m.message}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCopyWarningModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
              >
                Quay lại chỉnh sửa
              </button>
              <button
                type="button"
                onClick={() => void executeCopyRegistrationList(true)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-amber-200 border border-amber-500/35 cursor-pointer"
              >
                Vẫn copy dạng Bản nháp (kèm cảnh báo)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
