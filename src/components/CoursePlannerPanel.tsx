import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  Filter,
  Info,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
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
} from '../lib/timetablePalette';
import { resolvePeriodTimeRange } from '../lib/campusPresets';
import {
  analyzeCatalogMerge,
  analyzeCourseGroupStructures,
  buildCourseGradeAdvisoryMap,
  DEFAULT_PLANNER_FILTERS,
  findAllConflictsBetweenGroups,
  formatPeriodList,
  generateOptimalSchedules,
  groupCatalogByCourse,
  inferSemesterSpan,
  mergeCatalogGroups,
  OU_CAMPUS_LABELS,
  parseOuCatalogExcelFile,
  parseOuCatalogRows,
  SAMPLE_OU_CATALOG_ROWS,
  toggleManualGroupSelection,
  validatePlanReadiness,
  type CatalogMergeAnalysis,
  type CatalogMergeStrategy,
  type CourseComponentRole,
  type CourseGroupStructureInfo,
  type CourseRequirement,
  type GeneratedScheduleOption,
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
}

interface SavedPlan {
  id: string;
  name: string;
  groupIds: string[];
  /** Immutable snapshot of selected groups at save time (DK08/DK09). */
  groups?: PlannerCourseGroup[];
  semesterLabel?: string;
  /** null/undefined = auto-expand when plan contains evening sessions (DK05). */
  showEvening?: boolean | null;
  savedAt?: string;
}

interface PersistedPlannerState {
  catalog: PlannerCourseGroup[];
  sources: string[];
  catalogSemesterLabel: string;
  requirements: CourseRequirement[];
  filters: PlannerFilterConfig;
  plans: SavedPlan[];
  activePlanId: string;
  solverShowEveningOverride: boolean | null;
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

const PLANNER_STORAGE_KEY = 'ou-track-dkmh-planner-v1';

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
  const fallback: PersistedPlannerState = {
    catalog: [],
    sources: [],
    catalogSemesterLabel: '',
    requirements: [],
    filters: DEFAULT_PLANNER_FILTERS,
    plans: [{ id: 'plan-1', name: 'PA 1', groupIds: [], groups: [], showEvening: null }],
    activePlanId: 'plan-1',
    solverShowEveningOverride: null,
  };
  try {
    const raw = localStorage.getItem(PLANNER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedPlannerState>;
    const catalog = Array.isArray(parsed.catalog) ? parsed.catalog : [];
    const catalogMap = new Map(catalog.map((g) => [g.id, g]));

    const rawPlans =
      Array.isArray(parsed.plans) && parsed.plans.length > 0
        ? parsed.plans
        : fallback.plans;

    // Non-destructively snapshot legacy v1 plans that only stored groupIds
    const plans: SavedPlan[] = rawPlans.map((p) => {
      const groupIds = Array.isArray(p.groupIds) ? p.groupIds : [];
      const groups = Array.isArray(p.groups)
        ? p.groups
        : groupIds
            .map((id) => catalogMap.get(id))
            .filter((g): g is PlannerCourseGroup => Boolean(g));
      return {
        ...p,
        groupIds: groups.length > 0 ? groups.map((g) => g.id) : groupIds,
        groups,
        showEvening: p.showEvening ?? null,
      };
    });

    const inferredLabel =
      parsed.catalogSemesterLabel || inferSemesterSpan(catalog)?.termLabel || '';

    return {
      catalog,
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      catalogSemesterLabel: inferredLabel,
      requirements: Array.isArray(parsed.requirements) ? parsed.requirements : [],
      filters: { ...DEFAULT_PLANNER_FILTERS, ...(parsed.filters ?? {}) },
      plans,
      activePlanId:
        parsed.activePlanId && plans.some((p) => p.id === parsed.activePlanId)
          ? parsed.activePlanId
          : plans[0].id,
      solverShowEveningOverride:
        typeof parsed.solverShowEveningOverride === 'boolean'
          ? parsed.solverShowEveningOverride
          : null,
    };
  } catch {
    return fallback;
  }
}

function RoleBadge({ role }: { role: CourseComponentRole }) {
  if (role === 'lt') {
    return (
      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30 shrink-0">
        LT
      </span>
    );
  }
  if (role === 'th') {
    return (
      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-violet-500/20 text-violet-300 border border-violet-500/30 shrink-0">
        TH
      </span>
    );
  }
  return null;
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

function PlannerTimetableGrid({
  groups,
  structureMap,
  campusPreset,
  customHours,
  customCampuses,
  showEvening,
  selectedWeekMonday,
  timetablePalette,
}: {
  groups: PlannerCourseGroup[];
  structureMap: Map<string, CourseGroupStructureInfo>;
  campusPreset: CampusPresetId;
  customHours: CustomScheduleHours;
  customCampuses?: CustomCampus[];
  showEvening: boolean;
  selectedWeekMonday: string; // 'all' or YYYY-MM-DD (Monday)
  timetablePalette?: TimetablePalette;
}) {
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

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-x-auto">
      <table className="w-full min-w-[900px] border-collapse table-fixed text-xs">
        <thead>
          <tr className="border-b border-slate-800 bg-slate-950/70">
            <th className="w-14 py-2 px-1 text-center font-bold text-slate-400 border-r border-slate-800">
              Tiết
            </th>
            {[2, 3, 4, 5, 6, 7, 8].map((day) => {
              const dateCol =
                selectedWeekMonday !== 'all'
                  ? formatYmdShort(addDaysYmd(selectedWeekMonday, day - 2))
                  : '';
              return (
                <th
                  key={day}
                  className="py-2 px-1 text-center border-r last:border-r-0 border-slate-800 text-slate-200"
                >
                  <div className="font-bold whitespace-nowrap">{DAY_LABELS[day]}</div>
                  {dateCol && (
                    <div className="text-[10px] font-normal text-slate-400">
                      ({dateCol})
                    </div>
                  )}
                </th>
              );
            })}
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
                className={`ou-period-cell h-11 text-white text-center px-1 border-r border-slate-800/60 select-none leading-tight ${
                  period >= 12 ? 'bg-indigo-700' : 'bg-sky-600'
                }`}
              >
                <div className="text-[11px] font-bold">Tiết {period}</div>
                <div className="text-[9.5px] font-mono opacity-80">
                  {periodLabels[period]}
                </div>
              </td>

              {[2, 3, 4, 5, 6, 7, 8].map((day) => {
                const cell = occupancy.get(`${day}|${period}`);
                if (cell?.type === 'covered') return null;
                if (!cell) {
                  return (
                    <td
                      key={`${day}|${period}`}
                      className="h-11 border-r last:border-r-0 border-slate-800/50"
                    />
                  );
                }

                const stacked = cell.items.length > 1;

                return (
                  <td
                    key={`${day}|${period}`}
                    rowSpan={cell.rowSpan}
                    className="p-1 align-top border-r last:border-r-0 border-slate-800/50"
                  >
                    <div
                      style={{ minHeight: `${cell.rowSpan * 44 - 8}px` }}
                      className="flex flex-col gap-1.5"
                    >
                      {cell.items.map((b) => {
                        const courseIdx = courseColorMap.get(b.courseCode) ?? 0;
                        const customHex = resolveCustomSlotHex(timetablePalette, {
                          isOnline: b.isOnline,
                          isLab: b.isLab,
                          courseIndex: courseIdx,
                          courseCode: b.courseCode,
                        });
                        const slotClass = customHex
                          ? 'ou-custom-slot'
                          : b.isOnline
                            ? 'ou-slot-online'
                            : b.isLab
                              ? 'ou-slot-lab'
                              : `ou-course-${courseIdx}`;
                        const roomSummary = b.rooms.join(', ');
                        const periodLabel = `T${b.startPeriod}–${b.startPeriod + b.periodCount - 1}`;

                        return (
                          <div
                            key={b.key}
                            style={buildCustomSlotStyle(customHex)}
                            className={`flex-1 min-w-0 rounded-lg p-1.5 flex flex-col justify-between gap-1 text-[10.5px] leading-snug ${slotClass}`}
                          >
                            <div className="space-y-0.5 min-w-0">
                              {/* Top compact strip: LT/TH/LAB/ONL badges + Period range (never steals width from course title!) */}
                              <div className="flex items-center justify-between gap-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-0.5 min-w-0">
                                  {b.role !== 'single' && (
                                    <span className="px-1 py-0.5 rounded text-[8.5px] font-bold bg-slate-950/80 text-white leading-none">
                                      {b.role === 'lt' ? 'LT' : 'TH'}
                                    </span>
                                  )}
                                  {b.isLab && !b.isOnline && (
                                    <span className="px-1 py-0.5 rounded text-[8.5px] font-bold bg-slate-900/70 text-slate-200 leading-none">
                                      LAB
                                    </span>
                                  )}
                                  {b.isOnline && (
                                    <span className="px-1 py-0.5 rounded text-[8.5px] font-bold bg-slate-900/70 text-slate-200 leading-none">
                                      ONL
                                    </span>
                                  )}
                                  {b.role === 'single' && !b.isLab && !b.isOnline && (
                                    <span className="font-mono text-[9px] font-bold text-slate-200/90 leading-none">
                                      {b.courseCode}
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono text-[9px] font-bold text-slate-200/95 shrink-0 leading-none">
                                  {periodLabel}
                                </span>
                              </div>

                              {/* Full-width course name (never clipped by side badges!) */}
                              <div
                                className="font-bold text-[10.5px] text-slate-100 leading-tight break-words"
                                title={`${b.courseName} (${b.courseCode})`}
                              >
                                {b.courseName}
                              </div>

                              {/* Course code + Group code (never truncated to IT240... / IM240...) */}
                              <div
                                className="font-mono text-[9.5px] text-slate-200/95 leading-tight break-words"
                                title={`${b.courseCode} • Nhóm ${b.groupCode}`}
                              >
                                {b.role === 'single' && !b.isLab && !b.isOnline
                                  ? `Nhóm: ${b.groupCode}`
                                  : `${b.courseCode} • ${b.groupCode}`}
                              </div>

                              {b.className && (
                                <div
                                  className="text-[9.5px] text-slate-200/95 leading-tight break-words"
                                  title={`Lớp ${b.className}`}
                                >
                                  <span className="font-semibold">Lớp:</span> {b.className}
                                </div>
                              )}

                              <div
                                className="text-[9.5px] text-slate-200 leading-tight break-words"
                                title={roomSummary}
                              >
                                <span className="font-semibold">P:</span> {roomSummary}
                              </div>

                              {!stacked && b.lecturer && (
                                <div className="text-[9.5px] text-slate-300 leading-tight break-words">
                                  <span className="font-semibold">GV:</span> {b.lecturer}
                                </div>
                              )}
                            </div>

                            <div className="font-mono text-[9px] tracking-tight text-slate-300/95 leading-tight pt-0.5 border-t border-white/10">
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
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CoursePlannerPanel({
  grades,
  campusPreset,
  customHours,
  customCampuses = [],
  timetablePalette,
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

  const [plannerMode, setPlannerMode] = useState<'auto' | 'manual'>('auto');
  const [importBusy, setImportBusy] = useState(false);
  const [importMsg, setImportMsg] = useState<{
    tone: 'ok' | 'warn' | 'error';
    text: string;
    details?: string[];
  } | null>(null);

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

  // Manual mode search, filters & companion notice (DK02)
  const [manualSearch, setManualSearch] = useState('');
  const [manualCourseFilter, setManualCourseFilter] = useState('');
  const [manualCampusFilter, setManualCampusFilter] = useState<OuCampusId | 'all'>('all');
  const [manualNotice, setManualNotice] = useState<{
    type: 'info' | 'warning';
    text: string;
    suggestedGroups?: PlannerCourseGroup[];
  } | null>(null);

  // Saved plan view options & DK04 guarded copy modal
  const [planWeek, setPlanWeek] = useState<string>('all');
  const [copiedPlan, setCopiedPlan] = useState<'none' | 'clean' | 'draft'>('none');
  const [showCopyWarningModal, setShowCopyWarningModal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Persist to localStorage cleanly
  useEffect(() => {
    try {
      const payload: PersistedPlannerState = {
        catalog,
        sources,
        catalogSemesterLabel,
        requirements,
        filters,
        plans,
        activePlanId,
        solverShowEveningOverride,
      };
      localStorage.setItem(PLANNER_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota issues on huge faculty files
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

  const currentResult =
    isSolverFresh && solvedOutput && solvedOutput.results.length > 0
      ? solvedOutput.results[Math.min(resultIdx, solvedOutput.results.length - 1)]
      : null;

  // DK05: Auto-expand evening periods (12-16) whenever option/plan has evening sessions
  const effectiveSolverShowEvening = useMemo(() => {
    if (solverShowEveningOverride !== null) return solverShowEveningOverride;
    return (currentResult?.eveningSessionCount ?? 0) > 0;
  }, [solverShowEveningOverride, currentResult]);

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

  const handleLoadSampleCatalog = () => {
    const parsed = parseOuCatalogRows(SAMPLE_OU_CATALOG_ROWS, 'Dữ liệu mẫu OU');
    const merged = mergeCatalogGroups(catalog, parsed.groups, 'append_non_conflicting');
    finalizeCatalogImport(
      merged,
      ['Dữ liệu mẫu OU (HK2)'],
      parsed.groups.length,
      parsed.skippedRows,
      [],
    );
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
        : `Đã xóa kho môn học — vẫn giữ nguyên ${keptPlanCount} Phương án đã lưu và không ảnh hưởng TKB chính.`,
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

  // Save an auto-generated option into the Backup Plans strip (with DK07 re-validation & DK08 snapshot!)
  const handleSaveOptionToPlan = (option: GeneratedScheduleOption) => {
    if (!isSolverFresh) {
      handleRunSolver();
      return;
    }
    const readiness = validatePlanReadiness(option.groups, catalog);
    if (!readiness.isReadyToRegister) return;

    const ids = option.groups.map((g) => g.id);
    const snapshotGroups = option.groups.map((g) => ({ ...g }));
    const autoShowEvening = option.eveningSessionCount > 0 ? true : null;

    if (activePlan && activePlanGroups.length === 0) {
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
      setPlans((prev) => [
        ...prev,
        {
          id: newId,
          name: `PA ${nextNum}`,
          groupIds: ids,
          groups: snapshotGroups,
          semesterLabel: catalogSemesterLabel || undefined,
          showEvening: autoShowEvening,
          savedAt: new Date().toISOString(),
        },
      ]);
      setActivePlanId(newId);
    }
  };

  // DK02: Manual toggle a group directly on activePlan (preserving LT when switching TH!)
  const handleToggleManualGroup = (group: PlannerCourseGroup) => {
    if (!activePlan) return;
    const { nextGroups, notice } = toggleManualGroupSelection(
      activePlanGroups,
      group,
      catalog,
    );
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
        `⚠️ [BẢN NHÁP CHƯA HỢP LỆ — KHÔNG DÙNG ĐĂNG KÝ CHÍNH THỨC TRÊN CỔNG OU]`,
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
      `=== ${activePlan.name} (${activePlanReport.totalCredits} TC • ${activePlanReport.courseCount} môn • ${activePlanReport.groupCount} nhóm ĐKMH • ${activePlanReport.totalSessions} buổi • ${activePlanReport.totalPeriods} tiết) ===`,
      ...ordered.map((g, idx) => {
        const role = structureMap.get(g.id)?.role ?? 'single';
        const roleTag = role === 'lt' ? '[LT] ' : role === 'th' ? '[TH] ' : '';
        const showCredits = !seenCreditCourse.has(g.courseCode);
        seenCreditCourse.add(g.courseCode);
        const creditText = showCredits ? `${g.credits} TC` : 'gồm TC chung môn';
        return `${idx + 1}. ${g.courseCode} | ${roleTag}Nhóm ${g.groupCode} | ${g.courseName} (${creditText}) — GV: ${g.lecturers.join(', ') || '—'}`;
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

  const nonEmptySavedPlanCount = useMemo(
    () => plans.filter((p) => resolvePlanGroups(p, groupMap).length > 0).length,
    [plans, groupMap],
  );

  const hasAnySavedPlanContent =
    activePlanGroups.length > 0 || nonEmptySavedPlanCount > 0 || plans.length > 1;

  // Group registration summary pills for current solver option
  const currentResultCourseSummaries = useMemo(() => {
    if (!currentResult) return [];
    const byCourse = new Map<string, PlannerCourseGroup[]>();
    for (const g of currentResult.groups) {
      const arr = byCourse.get(g.courseCode) ?? [];
      arr.push(g);
      byCourse.set(g.courseCode, arr);
    }
    return Array.from(byCourse.entries()).map(([courseCode, gs]) => ({
      courseCode,
      courseName: gs[0].courseName,
      credits: gs[0].credits,
      groups: gs,
    }));
  }, [currentResult]);

  return (
    <div className="space-y-5">
      {/* 1. Multi-Excel Catalog Loader Card */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              Kho môn mở học kỳ (Nạp 1 hoặc nhiều file .xlsx OU)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Xuất file từ <code className="text-slate-200">tienichsv.ou.edu.vn</code> →{' '}
              <strong>Thời khóa biểu dạng học kỳ</strong> → chọn{' '}
              <strong>TKB khoa quản lý sinh viên</strong> (và thêm <strong>TKB môn học</strong> cho môn đại cương / học vượt / cải thiện).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {importBusy
                ? 'Đang đọc file...'
                : catalog.length > 0
                  ? 'Nạp thêm file .xlsx'
                  : 'Chọn file .xlsx (nhiều file)'}
            </button>

            {catalog.length === 0 && (
              <button
                type="button"
                onClick={handleLoadSampleCatalog}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Dùng dữ liệu mẫu thử nghiệm
              </button>
            )}

            {catalog.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setClearPlansToo(false);
                  setShowClearConfirm(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-950 hover:bg-rose-500/10 text-slate-400 hover:text-rose-300 border border-slate-800 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa kho
              </button>
            )}
          </div>
        </div>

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
                className="bg-transparent text-sky-300 font-semibold w-44 focus:outline-none"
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

      {/* 2. Mode Switcher (Auto vs Manual) + Planner Controls (only when catalog has courses) */}
      {catalog.length > 0 && (
        <>
          <div className="flex items-center justify-center">
            <div className="inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-slate-900/90 border border-slate-800">
              <button
                type="button"
                onClick={() => setPlannerMode('auto')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  plannerMode === 'auto'
                    ? 'bg-sky-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Wand2 className="w-4 h-4" />
                Xếp Tự Động
              </button>
              <button
                type="button"
                onClick={() => setPlannerMode('manual')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  plannerMode === 'manual'
                    ? 'bg-sky-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                Xếp Thủ Công
              </button>
            </div>
          </div>

          {/* MODE A: AUTO SCHEDULE GENERATOR */}
          {plannerMode === 'auto' ? (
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
                            {c.courseCode} — {c.courseName} ({c.credits} TC, {unitSummary})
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
                    Nhãn học lại / cải thiện chỉ mang tính tham khảo theo bảng điểm đã nạp — vui lòng đối chiếu điều kiện đăng ký trên cổng OU.
                  </p>
                )}

                {/* Requirements List: Mobile stacked cards (no broken mid-code wraps) + Desktop table */}
                {requirements.length > 0 && (
                  <>
                    <div className="md:hidden space-y-2">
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
                            key={req.courseCode}
                            className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-semibold text-[13px] text-slate-100 leading-snug min-w-0">
                                {cObj?.courseName ?? req.courseCode}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 font-mono text-[11px] font-bold whitespace-nowrap">
                                  {cObj?.credits ?? 3} TC
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveRequirement(req.courseCode)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                  aria-label="Xóa môn"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="font-mono font-semibold text-slate-300 whitespace-nowrap">
                                {req.courseCode}
                              </span>
                              {cObj?.hasSplitLtTh ? (
                                <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 text-[10.5px] font-semibold whitespace-nowrap">
                                  Ghép LT + TH ({cObj.validUnitCount} tổ hợp)
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400 text-[10.5px] whitespace-nowrap">
                                  {cObj?.groups.length ?? 0} nhóm mở
                                </span>
                              )}
                              {advisory && advisory.badgeLabel && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10.5px] whitespace-nowrap ${
                                    advisory.status === 'failed_not_passed'
                                      ? 'bg-rose-500/15 text-rose-300'
                                      : 'bg-amber-500/15 text-amber-300'
                                  }`}
                                >
                                  {advisory.badgeLabel}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-slate-800/70 text-[11px] text-slate-400">
                              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                <span>Nhóm:</span>
                                {pinned ? (
                                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-sky-300">
                                    {pinnedInfo && <RoleBadge role={pinnedInfo.role} />}
                                    <span>{pinned.groupCode}</span>
                                  </span>
                                ) : (
                                  <span className="text-slate-300">Bất kỳ</span>
                                )}
                              </span>
                              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                <span>GV:</span>
                                <span className="text-slate-200">
                                  {req.preferredLecturer || 'Bất kỳ'}
                                </span>
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                          <tr>
                            <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Tên môn</th>
                            <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Ghim nhóm</th>
                            <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Giảng viên</th>
                            <th className="py-2.5 px-2 text-center font-semibold whitespace-nowrap">TC</th>
                            <th className="py-2.5 px-2 text-right font-semibold whitespace-nowrap">Xóa</th>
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
                              <tr key={req.courseCode}>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-slate-100">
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
                                <td className="py-2.5 px-2.5 font-mono text-slate-300 whitespace-nowrap">
                                  {pinned ? (
                                    <span className="inline-flex items-center gap-1">
                                      {pinnedInfo && <RoleBadge role={pinnedInfo.role} />}
                                      <span>{pinned.groupCode}</span>
                                    </span>
                                  ) : (
                                    'Bất kỳ'
                                  )}
                                </td>
                                <td className="py-2.5 px-2.5 text-slate-300 whitespace-nowrap">
                                  {req.preferredLecturer || 'Bất kỳ'}
                                </td>
                                <td className="py-2.5 px-2 text-center font-mono font-semibold text-sky-300 whitespace-nowrap">
                                  {cObj?.credits ?? 3}
                                </td>
                                <td className="py-2.5 px-2 text-right whitespace-nowrap">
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
                          Đang khóa {hiddenEveningBusyCount} ô tiết tối (Tiết 12–16) — vẫn có hiệu lực khi tìm lịch.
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

                    <div className="overflow-x-auto no-scrollbar">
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
                  ) : currentResult ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
                            <Sparkles className="w-4 h-4 text-emerald-400" />
                            Tìm thấy {solvedOutput.totalValidFound}
                            {solvedOutput.truncated ? '+' : ''} phương án hợp lệ (đủ LT &amp; TH)!
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 font-semibold">
                              {currentResult.courseCount} môn • {currentResult.groupCount} nhóm ĐKMH • {currentResult.totalCredits} TC
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-semibold">
                              {currentResult.totalSessions} buổi • {currentResult.totalPeriods} tiết • {currentResult.studyDatesCount} ngày học
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                              Nghỉ {currentResult.daysOffCount} ngày/tuần
                            </span>
                            {currentResult.eveningSessionCount > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 font-semibold">
                                {currentResult.eveningSessionCount} buổi tối
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                              Đổi cơ sở: {currentResult.campusSwitchDays} ngày • Tiết trống max: {currentResult.maxGap}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                            <button
                              type="button"
                              disabled={resultIdx === 0}
                              onClick={() => setResultIdx((i) => Math.max(0, i - 1))}
                              className="p-1.5 rounded-lg hover:bg-slate-800 disabled:opacity-30 text-slate-200 cursor-pointer"
                              aria-label="Lịch trước"
                            >
                              <ChevronLeft className="w-4 h-4" />
                            </button>
                            <span className="px-2 font-mono text-xs font-bold text-white">
                              {resultIdx + 1} / {solvedOutput.results.length}
                            </span>
                            <button
                              type="button"
                              disabled={resultIdx >= solvedOutput.results.length - 1}
                              onClick={() =>
                                setResultIdx((i) =>
                                  Math.min(solvedOutput.results.length - 1, i + 1),
                                )
                              }
                              className="p-1.5 rounded-lg hover:bg-slate-800 disabled:opacity-30 text-slate-200 cursor-pointer"
                              aria-label="Lịch tiếp"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>

                          <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={effectiveSolverShowEvening}
                              onChange={(e) =>
                                setSolverShowEveningOverride(e.target.checked)
                              }
                              className="rounded accent-sky-600"
                            />
                            Tiết tối
                          </label>

                          <select
                            value={resultWeek}
                            onChange={(e) => setResultWeek(e.target.value)}
                            className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
                          >
                            <option value="all">Tổng hợp cả kỳ</option>
                            {availableWeeks.map((w) => (
                              <option key={w.monday} value={w.monday}>
                                {w.label}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={!isSolverFresh}
                            onClick={() => handleSaveOptionToPlan(currentResult)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Lưu thành Phương án
                          </button>
                        </div>
                      </div>

                      {/* Registration group summary chips (shows all 6 groups clearly!) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                        {currentResultCourseSummaries.map((item) => (
                          <div
                            key={item.courseCode}
                            className="px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono font-bold text-sky-300">
                                {item.courseCode}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400">
                                {item.credits} TC
                              </span>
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
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono font-bold text-[10.5px]"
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
                        ))}
                      </div>

                      {!effectiveSolverShowEvening &&
                        currentResult.eveningSessionCount > 0 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                            <span>
                              Đang ẩn <strong>{currentResult.eveningSessionCount} buổi học tối</strong> (Tiết 12–16) của phương án này.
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
                        groups={currentResult.groups}
                        structureMap={structureMap}
                        campusPreset={campusPreset}
                        customHours={customHours}
                        customCampuses={customCampuses}
                        showEvening={effectiveSolverShowEvening}
                        selectedWeekMonday={resultWeek}
                        timetablePalette={timetablePalette}
                      />
                    </>
                  ) : null}
                </div>
              )}
            </div>
          ) : (
            /* MODE B: MANUAL GROUP PICKER (DK02, DK03, DK04, DK13) */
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
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder:text-slate-500"
                  />
                </div>
                <select
                  value={manualCourseFilter}
                  onChange={(e) => setManualCourseFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="">-- Tất cả môn ({catalogByCourse.length}) --</option>
                  {catalogByCourse.map((c) => (
                    <option key={c.courseCode} value={c.courseCode}>
                      {c.courseCode} — {c.courseName} ({c.groups.length} nhóm)
                    </option>
                  ))}
                </select>
                <select
                  value={manualCampusFilter}
                  onChange={(e) =>
                    setManualCampusFilter(e.target.value as OuCampusId | 'all')
                  }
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

              {/* DK13: Responsive stacked cards on mobile (< md) so LT/TH & conflicts appear immediately next to checkbox without horizontal scroll! */}
              <div className="md:hidden max-h-[28rem] overflow-y-auto no-scrollbar space-y-2 pr-0.5">
                {manualGroups.slice(0, 120).map((g) => {
                  const {
                    isPicked,
                    info,
                    role,
                    directConflicts,
                    companionConflict,
                  } = evaluateManualRowStatus(g);
                  const firstDirect = directConflicts[0] ?? null;

                  return (
                    <div
                      key={g.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleToggleManualGroup(g)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleToggleManualGroup(g);
                        }
                      }}
                      className={`p-3 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        isPicked && firstDirect
                          ? 'bg-rose-500/15 border-rose-500/60'
                          : isPicked
                            ? 'bg-sky-500/12 border-sky-500/45'
                            : firstDirect || companionConflict
                              ? 'bg-rose-500/[0.07] border-rose-500/35'
                              : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {/* Top line: Checkbox + LT/TH badge + Group code + Immediate Conflict/Status badge */}
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isPicked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => handleToggleManualGroup(g)}
                          aria-label={`Chọn ${g.courseCode} ${g.groupCode}`}
                          className="mt-0.5 rounded accent-sky-600 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <RoleBadge role={role} />
                            <span className="font-mono text-xs font-bold text-sky-300">
                              {g.courseCode} • {g.groupCode}
                            </span>
                            <span className="font-mono text-[10.5px] text-slate-400">
                              ({g.credits} TC)
                            </span>
                          </div>

                          {/* Status / Conflict badge IMMEDIATELY visible beside checkbox */}
                          <div className="flex flex-wrap items-center gap-1">
                            {isPicked && firstDirect ? (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/25 text-rose-200 text-[10.5px] font-bold">
                                Đã chọn • Trùng {firstDirect.groupB.courseCode} ({formatYmdShort(firstDirect.firstDate)}, {formatPeriodList(firstDirect.firstOverlappingPeriods)} • {firstDirect.totalConflictCount}b)
                              </span>
                            ) : isPicked ? (
                              <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[10.5px] font-bold">
                                Đã chọn
                              </span>
                            ) : firstDirect ? (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 text-[10.5px] font-semibold">
                                Trùng {firstDirect.groupB.courseCode} ({formatYmdShort(firstDirect.firstDate)}, {formatPeriodList(firstDirect.firstOverlappingPeriods)} • {firstDirect.totalConflictCount}b)
                              </span>
                            ) : companionConflict ? (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 text-[10.5px] font-semibold">
                                LT đi kèm ({companionConflict.companionGroup.groupCode}) trùng {companionConflict.detail.groupB.courseCode} ({formatYmdShort(companionConflict.detail.firstDate)} • {companionConflict.detail.totalConflictCount}b)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[10.5px] font-medium">
                                Hợp lệ
                              </span>
                            )}
                            {role === 'th' && info?.parentGroupCode && (
                              <span className="text-[10px] text-violet-300/90">
                                Đi kèm LT {info.parentGroupCode}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="pl-6 space-y-1">
                        <div className="text-xs font-semibold text-slate-100 leading-snug">
                          {g.courseName}
                        </div>
                        {g.lecturers.length > 0 && (
                          <div className="text-[11px] text-slate-400">
                            GV: {g.lecturers.join(', ')}
                          </div>
                        )}
                        <div className="space-y-0.5 pt-0.5">
                          {g.patterns.map((p, idx) => (
                            <div
                              key={idx}
                              className="text-[11px] font-mono text-slate-300 leading-snug"
                            >
                              {DAY_SHORT[p.dayOfWeek]} T{p.startPeriod}–
                              {p.startPeriod + p.periodCount - 1} • {p.room} ({p.dateRangeRaw})
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table (md+) */}
              <div className="hidden md:block max-h-96 overflow-y-auto overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-950 text-slate-400 border-b border-slate-800 z-10">
                    <tr>
                      <th className="py-2 px-2.5 w-10 text-center">Chọn</th>
                      <th className="py-2 px-2.5">Môn &amp; Nhóm</th>
                      <th className="py-2 px-2.5">Trạng thái</th>
                      <th className="py-2 px-2 text-center">TC</th>
                      <th className="py-2 px-2.5">Giảng viên</th>
                      <th className="py-2 px-2.5">Lịch học • Phòng • Đợt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 bg-slate-950/30">
                    {manualGroups.slice(0, 120).map((g) => {
                      const {
                        isPicked,
                        info,
                        role,
                        directConflicts,
                        companionConflict,
                      } = evaluateManualRowStatus(g);
                      const firstDirect = directConflicts[0] ?? null;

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
                          <td className="py-2.5 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={isPicked}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() => handleToggleManualGroup(g)}
                              aria-label={`Chọn ${g.courseCode} ${g.groupCode}`}
                              className="rounded accent-sky-600 cursor-pointer"
                            />
                          </td>
                          <td className="py-2.5 px-2.5">
                            <div className="font-semibold text-slate-100">
                              {g.courseName}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-400 mt-0.5">
                              <RoleBadge role={role} />
                              <span>{g.courseCode}</span>
                              <span>•</span>
                              <strong className="text-sky-300">{g.groupCode}</strong>
                              {role === 'th' && info?.parentGroupCode && (
                                <span className="font-sans text-[10px] text-violet-300">
                                  (của LT {info.parentGroupCode})
                                </span>
                              )}
                              {g.className ? <span>• {g.className}</span> : null}
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            {isPicked && firstDirect ? (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/25 text-rose-200 text-[10.5px] font-bold">
                                Đã chọn • Trùng {firstDirect.groupB.courseCode} ({formatYmdShort(firstDirect.firstDate)}, {formatPeriodList(firstDirect.firstOverlappingPeriods)} • {firstDirect.totalConflictCount}b)
                              </span>
                            ) : isPicked ? (
                              <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[10.5px] font-bold">
                                Đã chọn
                              </span>
                            ) : firstDirect ? (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 text-[10.5px] font-semibold">
                                Trùng {firstDirect.groupB.courseCode} ({formatYmdShort(firstDirect.firstDate)}, {formatPeriodList(firstDirect.firstOverlappingPeriods)} • {firstDirect.totalConflictCount}b)
                              </span>
                            ) : companionConflict ? (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 text-[10.5px] font-semibold">
                                LT đi kèm ({companionConflict.companionGroup.groupCode}) trùng {companionConflict.detail.groupB.courseCode} ({formatYmdShort(companionConflict.detail.firstDate)} • {companionConflict.detail.totalConflictCount}b)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[10.5px] font-medium">
                                Hợp lệ
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-slate-300">
                            {g.credits}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-300">
                            {g.lecturers.join(', ') || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 space-y-0.5">
                            {g.patterns.map((p, idx) => (
                              <div
                                key={idx}
                                className="text-[11px] font-mono text-slate-300"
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
                  Đang hiển thị 120/{manualGroups.length} nhóm đầu tiên — hãy chọn môn hoặc nhập từ khóa để lọc nhanh hơn.
                </p>
              )}
            </div>
          )}
        </>
      )}

      {/* 3. SAVED BACKUP PLANS WORKSPACE (ALWAYS VISIBLE when catalog > 0 OR user has saved plans — DK09!) */}
      {(catalog.length > 0 || hasAnySavedPlanContent) && (
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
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

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={effectivePlanShowEvening}
                  onChange={(e) => handleSetPlanShowEvening(e.target.checked)}
                  className="rounded accent-sky-600"
                />
                Tiết tối
              </label>

              <select
                value={planWeek}
                onChange={(e) => setPlanWeek(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">Tổng hợp cả kỳ</option>
                {availableWeeks.map((w) => (
                  <option key={w.monday} value={w.monday}>
                    {w.label}
                  </option>
                ))}
              </select>

              {activePlanGroups.length > 0 && (
                <button
                  type="button"
                  onClick={handleClickCopyPlan}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    activePlanReport.isReadyToRegister
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                      : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/40'
                  }`}
                >
                  {copiedPlan === 'clean' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Đã copy!
                    </>
                  ) : copiedPlan === 'draft' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-amber-300" />
                      Đã copy bản nháp!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy mã ĐKMH
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-white">
              <span>Lịch dự kiến — {activePlan.name}</span>
              <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 text-xs font-mono">
                {activePlanReport.totalCredits} TC • {activePlanReport.courseCount} môn •{' '}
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
                Phương án này đang ở trạng thái Bản nháp — CHƯA sẵn sàng đăng ký trên cổng OU:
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
              <strong>Xếp Tự Động → Lưu thành Phương án</strong> hoặc chuyển sang{' '}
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
                selectedWeekMonday={planWeek}
                timetablePalette={timetablePalette}
              />

              {/* Registration Cheat-Sheet: Mobile stacked cards (no 7-column squeezing!) + Desktop table */}
              {(() => {
                const ordered = [...activePlanGroups].sort(
                  (a, b) =>
                    a.courseCode.localeCompare(b.courseCode) ||
                    a.groupCode.localeCompare(b.groupCode),
                );
                const seenMobileCredits = new Set<string>();
                const seenDesktopCredits = new Set<string>();

                return (
                  <>
                    <div className="md:hidden space-y-2">
                      {ordered.map((g) => {
                        const role = structureMap.get(g.id)?.role ?? 'single';
                        const showCredits = !seenMobileCredits.has(g.courseCode);
                        seenMobileCredits.add(g.courseCode);
                        return (
                          <div
                            key={g.id}
                            className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <RoleBadge role={role} />
                                <span className="font-mono text-xs font-bold text-sky-300 whitespace-nowrap">
                                  {g.courseCode}
                                </span>
                                <span className="text-slate-600">•</span>
                                <span className="font-mono text-xs font-bold text-emerald-300 whitespace-nowrap">
                                  {g.groupCode}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 font-mono text-[10.5px] text-slate-300 whitespace-nowrap">
                                  {showCredits ? `${g.credits} TC` : 'chung môn'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleToggleManualGroup(g)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                                  aria-label="Xóa khỏi phương án"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="text-xs font-semibold text-slate-100 leading-snug">
                              {g.courseName}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                              {g.className && (
                                <span className="whitespace-nowrap">
                                  Lớp: <strong className="font-mono font-semibold text-slate-200">{g.className}</strong>
                                </span>
                              )}
                              <span className="whitespace-nowrap">
                                GV: <strong className="font-normal text-slate-300">{g.lecturers.join(', ') || '—'}</strong>
                              </span>
                              <span>
                                {g.campuses.map((c) => OU_CAMPUS_LABELS[c]).join(', ')}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                          <tr>
                            <th className="py-2 px-3 whitespace-nowrap">Mã MH</th>
                            <th className="py-2 px-3 whitespace-nowrap">Tên môn học</th>
                            <th className="py-2 px-2.5 whitespace-nowrap">Nhóm tổ ĐKMH</th>
                            <th className="py-2 px-2 text-center whitespace-nowrap">TC</th>
                            <th className="py-2 px-2.5 whitespace-nowrap">Giảng viên</th>
                            <th className="py-2 px-2.5 whitespace-nowrap">Cơ sở</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Xóa</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 bg-slate-950/30">
                          {ordered.map((g) => {
                            const role = structureMap.get(g.id)?.role ?? 'single';
                            const showCredits = !seenDesktopCredits.has(g.courseCode);
                            seenDesktopCredits.add(g.courseCode);
                            return (
                              <tr key={g.id}>
                                <td className="py-2 px-3 font-mono font-bold text-sky-300 whitespace-nowrap">
                                  {g.courseCode}
                                </td>
                                <td className="py-2 px-3 font-medium text-slate-100">
                                  <div>{g.courseName}</div>
                                  {g.className && (
                                    <div className="text-[10.5px] font-mono text-slate-400 mt-0.5">
                                      Lớp: {g.className}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2 px-2.5 font-mono font-bold text-emerald-300 whitespace-nowrap">
                                  <span className="inline-flex items-center gap-1.5">
                                    <RoleBadge role={role} />
                                    <span>{g.groupCode}</span>
                                  </span>
                                </td>
                                <td className="py-2 px-2 text-center font-mono text-slate-300 whitespace-nowrap">
                                  {showCredits ? (
                                    g.credits
                                  ) : (
                                    <span className="text-[10px] text-slate-500">chung môn</span>
                                  )}
                                </td>
                                <td className="py-2 px-2.5 text-slate-300 whitespace-nowrap">
                                  {g.lecturers.join(', ') || '—'}
                                </td>
                                <td className="py-2 px-2.5 text-[11px] text-slate-400">
                                  {g.campuses.map((c) => OU_CAMPUS_LABELS[c]).join(', ')}
                                </td>
                                <td className="py-2 px-2 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleManualGroup(g)}
                                    className="p-1 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                                    aria-label="Xóa khỏi phương án"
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
                          {ch.courseCode} • {ch.groupCode} — {ch.courseName}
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
                Xóa kèm toàn bộ Phương án dự kiến đã lưu ({plans.length} PA) — mặc định tắt để bảo toàn lịch dự kiến.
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
