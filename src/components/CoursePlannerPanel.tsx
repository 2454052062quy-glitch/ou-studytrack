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
  Plus,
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
import { isGradeExcludedFromGpa } from '../lib/ouTranscriptParser';
import {
  DEFAULT_PLANNER_FILTERS,
  findFirstConflict,
  generateOptimalSchedules,
  groupCatalogByCourse,
  mergeCatalogGroups,
  OU_CAMPUS_LABELS,
  parseOuCatalogExcelFile,
  parseOuCatalogRows,
  SAMPLE_OU_CATALOG_ROWS,
  type CourseRequirement,
  type GeneratedScheduleOption,
  type OuCampusId,
  type PlannerCampusMode,
  type PlannerCourseGroup,
  type PlannerFilterConfig,
  type PlannerHalfDayMode,
  type PlannerSortMode,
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
}

interface PersistedPlannerState {
  catalog: PlannerCourseGroup[];
  sources: string[];
  requirements: CourseRequirement[];
  filters: PlannerFilterConfig;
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

function loadPlannerState(): PersistedPlannerState {
  const fallback: PersistedPlannerState = {
    catalog: [],
    sources: [],
    requirements: [],
    filters: DEFAULT_PLANNER_FILTERS,
    plans: [{ id: 'plan-1', name: 'PA 1', groupIds: [] }],
    activePlanId: 'plan-1',
  };
  try {
    const raw = localStorage.getItem(PLANNER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedPlannerState>;
    const plans =
      Array.isArray(parsed.plans) && parsed.plans.length > 0
        ? parsed.plans
        : fallback.plans;
    return {
      catalog: Array.isArray(parsed.catalog) ? parsed.catalog : [],
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      requirements: Array.isArray(parsed.requirements) ? parsed.requirements : [],
      filters: { ...DEFAULT_PLANNER_FILTERS, ...(parsed.filters ?? {}) },
      plans,
      activePlanId:
        parsed.activePlanId && plans.some((p) => p.id === parsed.activePlanId)
          ? parsed.activePlanId
          : plans[0].id,
    };
  } catch {
    return fallback;
  }
}

interface GridBlock {
  key: string;
  courseCode: string;
  courseName: string;
  groupCode: string;
  room: string;
  lecturer: string;
  dayOfWeek: number;
  startPeriod: number;
  periodCount: number;
  isOnline: boolean;
  isLab: boolean;
  dateRangeShort: string;
}

function PlannerTimetableGrid({
  groups,
  campusPreset,
  customHours,
  customCampuses,
  showEvening,
  selectedWeekMonday,
  timetablePalette,
}: {
  groups: PlannerCourseGroup[];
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

  const blocks = useMemo(() => {
    const list: GridBlock[] = [];
    for (const g of groups) {
      g.patterns.forEach((pat, idx) => {
        if (pat.startPeriod > maxPeriod) return;
        if (selectedWeekMonday !== 'all') {
          const inWeek = pat.dates.some(
            (d) => d >= selectedWeekMonday && d <= weekEnd,
          );
          if (!inWeek) return;
        }
        const firstD = pat.dates[0] ?? '';
        const lastD = pat.dates[pat.dates.length - 1] ?? '';
        const dateRangeShort =
          firstD && lastD
            ? firstD === lastD
              ? formatYmdShort(firstD)
              : `${formatYmdShort(firstD)}–${formatYmdShort(lastD)}`
            : pat.dateRangeRaw;

        list.push({
          key: `${g.id}-${idx}`,
          courseCode: g.courseCode,
          courseName: g.courseName,
          groupCode: g.groupCode,
          room: pat.room,
          lecturer: pat.lecturer,
          dayOfWeek: pat.dayOfWeek,
          startPeriod: pat.startPeriod,
          periodCount: Math.min(pat.periodCount, maxPeriod - pat.startPeriod + 1),
          isOnline: pat.isOnline,
          isLab:
            /\.?PM[A-Z0-9]*/i.test(pat.room) ||
            pat.room.toUpperCase().includes('LAB'),
          dateRangeShort,
        });
      });
    }
    return list;
  }, [groups, maxPeriod, selectedWeekMonday, weekEnd]);

  // Build rowSpan occupancy per weekday (2..8)
  const occupancy = useMemo(() => {
    const map = new Map<
      string,
      { type: 'start'; items: GridBlock[]; rowSpan: number } | { type: 'covered' }
    >();

    for (let day = 2; day <= 8; day++) {
      const dayBlocks = blocks
        .filter((b) => b.dayOfWeek === day)
        .sort((a, b) => a.startPeriod - b.startPeriod || a.dateRangeShort.localeCompare(b.dateRangeShort));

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
          // Overlapping partial block in "all weeks" overview (e.g., sequential courses with different startPeriod)
          for (let prev = b.startPeriod - 1; prev >= 1; prev--) {
            const host = map.get(`${day}|${prev}`);
            if (host && host.type === 'start') {
              host.items.push(b);
              host.rowSpan = Math.max(host.rowSpan, b.startPeriod + b.periodCount - prev);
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
      <table className="w-full min-w-[820px] border-collapse table-fixed text-xs">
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
                    <div className="text-[10px] font-normal text-slate-400">({dateCol})</div>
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
              className={`border-b border-slate-800/70 ${period === 6 ? 'bg-slate-950/40' : ''}`}
            >
              <td className="ou-period-cell h-11 bg-sky-600 text-white text-center px-1 border-r border-slate-800/60 select-none leading-tight">
                <div className="text-[11px] font-bold">Tiết {period}</div>
                <div className="text-[9.5px] font-mono opacity-80">{periodLabels[period]}</div>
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
                      className="flex flex-col gap-1"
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

                        return (
                          <div
                            key={b.key}
                            style={buildCustomSlotStyle(customHex)}
                            className={`flex-1 min-w-0 rounded-lg p-1.5 flex flex-col justify-between gap-0.5 text-[10.5px] leading-snug overflow-hidden ${slotClass}`}
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-start justify-between gap-1 min-w-0">
                                <div
                                  className={`font-bold text-slate-100 min-w-0 ${
                                    stacked ? 'truncate' : 'line-clamp-2'
                                  }`}
                                  title={`${b.courseName} (${b.courseCode})`}
                                >
                                  {b.courseName}
                                </div>
                                {b.isLab && !b.isOnline && (
                                  <span className="px-1 py-0.5 rounded text-[8.5px] font-bold bg-slate-900/70 text-slate-200 shrink-0">
                                    LAB
                                  </span>
                                )}
                                {b.isOnline && (
                                  <span className="px-1 py-0.5 rounded text-[8.5px] font-bold bg-slate-900/70 text-slate-200 shrink-0">
                                    ONL
                                  </span>
                                )}
                              </div>
                              <div className="font-mono text-[9.5px] text-slate-300 truncate">
                                {b.courseCode} • {b.groupCode}
                              </div>
                              <div className="text-[10px] text-slate-200 truncate" title={b.room}>
                                <span className="font-semibold">P:</span> {b.room}
                              </div>
                              {!stacked && b.lecturer && (
                                <div className="text-[10px] text-slate-300 truncate">
                                  <span className="font-semibold">GV:</span> {b.lecturer}
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-1 font-mono text-[9px] tracking-tight text-slate-300 opacity-90">
                                <span className="truncate">{b.dateRangeShort}</span>
                                <span className="shrink-0 font-semibold">
                                  T{b.startPeriod}–{b.startPeriod + b.periodCount - 1}
                                </span>
                              </div>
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
  const [requirements, setRequirements] = useState<CourseRequirement[]>(initial.requirements);
  const [filters, setFilters] = useState<PlannerFilterConfig>(initial.filters);
  const [plans, setPlans] = useState<SavedPlan[]>(initial.plans);
  const [activePlanId, setActivePlanId] = useState<string>(initial.activePlanId);

  const [plannerMode, setPlannerMode] = useState<'auto' | 'manual'>('auto');
  const [importBusy, setImportBusy] = useState(false);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Auto-schedule selector form
  const [courseSearch, setCourseSearch] = useState('');
  const [selectedCourseCode, setSelectedCourseCode] = useState('');
  const [selectedLecturer, setSelectedLecturer] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState('');

  // Filters & busy matrix toggles
  const [showFilters, setShowFilters] = useState(false);
  const [showBusyMatrix, setShowBusyMatrix] = useState(false);
  const [busyMatrixEvening, setBusyMatrixEvening] = useState(false);

  // Auto-schedule solver results
  const [solvedOutput, setSolvedOutput] = useState<{
    results: GeneratedScheduleOption[];
    totalValidFound: number;
    truncated: boolean;
    hint: string | null;
  } | null>(null);
  const [resultIdx, setResultIdx] = useState(0);
  const [resultWeek, setResultWeek] = useState<string>('all');

  // Manual mode search & filters
  const [manualSearch, setManualSearch] = useState('');
  const [manualCourseFilter, setManualCourseFilter] = useState('');
  const [manualCampusFilter, setManualCampusFilter] = useState<OuCampusId | 'all'>('all');

  // Saved plan view options
  const [planWeek, setPlanWeek] = useState<string>('all');
  const [showEveningGrid, setShowEveningGrid] = useState(false);
  const [copiedPlan, setCopiedPlan] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Persist to localStorage cleanly
  useEffect(() => {
    try {
      const payload: PersistedPlannerState = {
        catalog,
        sources,
        requirements,
        filters,
        plans,
        activePlanId,
      };
      localStorage.setItem(PLANNER_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota issues on huge faculty files
    }
  }, [catalog, sources, requirements, filters, plans, activePlanId]);

  // Identify past courses with GPA < 4.0 to badge retake opportunities
  const retakeGradeMap = useMemo(() => {
    const map = new Map<string, { letter: string; score4: number }>();
    for (const g of grades) {
      if (g.deletedAt || g.inProgress || isGradeExcludedFromGpa(g)) continue;
      if (g.score4 !== null && g.score4 < 4.0) {
        const prev = map.get(g.courseCode.toUpperCase());
        if (!prev || g.score4 > prev.score4) {
          map.set(g.courseCode.toUpperCase(), {
            letter: g.letterGrade,
            score4: g.score4,
          });
        }
      }
    }
    return map;
  }, [grades]);

  const catalogByCourse = useMemo(() => groupCatalogByCourse(catalog), [catalog]);

  const groupMap = useMemo(() => {
    const map = new Map<string, PlannerCourseGroup>();
    for (const g of catalog) map.set(g.id, g);
    return map;
  }, [catalog]);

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

  // All distinct semester weeks present across catalog (for Week selector)
  const catalogWeeks = useMemo(() => {
    const mondays = new Set<string>();
    for (const g of catalog) {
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
  }, [catalog]);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? plans[0],
    [plans, activePlanId],
  );

  const activePlanGroups = useMemo(() => {
    if (!activePlan) return [];
    return activePlan.groupIds
      .map((id) => groupMap.get(id))
      .filter((g): g is PlannerCourseGroup => Boolean(g));
  }, [activePlan, groupMap]);

  const activePlanTotalCredits = useMemo(
    () => activePlanGroups.reduce((acc, g) => acc + g.credits, 0),
    [activePlanGroups],
  );

  // Handlers: Multi-file Excel upload & Demo data
  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setImportBusy(true);
    setImportMsg(null);
    try {
      let merged = catalog;
      const newSources: string[] = [];
      let totalIncoming = 0;

      for (const file of files) {
        const res = await parseOuCatalogExcelFile(file);
        merged = mergeCatalogGroups(merged, res.groups);
        totalIncoming += res.groups.length;
        newSources.push(file.name);
      }

      setCatalog(merged);
      setSources((prev) => Array.from(new Set([...prev, ...newSources])));
      const courseCount = new Set(merged.map((g) => g.courseCode)).size;
      setImportMsg({
        ok: true,
        text: `Đã gộp ${files.length} file (${totalIncoming} nhóm tổ) → Kho hiện có ${courseCount} môn • ${merged.length} nhóm tổ.`,
      });
    } catch (err) {
      setImportMsg({
        ok: false,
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

  const handleLoadSampleCatalog = () => {
    const parsed = parseOuCatalogRows(SAMPLE_OU_CATALOG_ROWS, 'Dữ liệu mẫu OU');
    const merged = mergeCatalogGroups(catalog, parsed.groups);
    setCatalog(merged);
    setSources((prev) => Array.from(new Set([...prev, 'Dữ liệu mẫu OU (HK2)'])));
    setImportMsg({
      ok: true,
      text: `Đã nạp bộ mẫu ${new Set(merged.map((g) => g.courseCode)).size} môn • ${merged.length} nhóm tổ (gồm cả 2 môn học cuốn chiếu FINA5331 & FINA5346)!`,
    });
  };

  const handleClearCatalog = () => {
    setCatalog([]);
    setSources([]);
    setRequirements([]);
    setSolvedOutput(null);
    setPlans([{ id: 'plan-1', name: 'PA 1', groupIds: [] }]);
    setActivePlanId('plan-1');
    setImportMsg(null);
  };

  // Auto-schedule requirement actions
  const handleAddRequirement = () => {
    if (!selectedCourseCode) return;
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
    setSolvedOutput(null);
  };

  const handleRemoveRequirement = (courseCode: string) => {
    setRequirements((prev) => prev.filter((r) => r.courseCode !== courseCode));
    setSolvedOutput(null);
  };

  const handleRunSolver = (overrideFilters?: PlannerFilterConfig) => {
    const activeFilters = overrideFilters ?? filters;
    const output = generateOptimalSchedules(catalog, requirements, activeFilters, 60);
    setSolvedOutput(output);
    setResultIdx(0);
    setResultWeek('all');
  };

  // Busy matrix toggles
  const busySet = useMemo(() => new Set(filters.busySlots), [filters.busySlots]);

  const toggleBusySlot = (day: number, period: number) => {
    const key = `${day}|${period}`;
    const next = new Set(filters.busySlots);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setFilters((prev) => ({ ...prev, busySlots: Array.from(next) }));
  };

  const toggleBusyDay = (day: number) => {
    const maxP = busyMatrixEvening ? 16 : 11;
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

  // Save an auto-generated option into the Backup Plans strip
  const handleSaveOptionToPlan = (option: GeneratedScheduleOption) => {
    const ids = option.groups.map((g) => g.id);
    // If current active plan is empty, fill it; otherwise create a brand-new PA tab
    if (activePlan && activePlan.groupIds.length === 0) {
      setPlans((prev) =>
        prev.map((p) => (p.id === activePlan.id ? { ...p, groupIds: ids } : p)),
      );
    } else {
      const nextNum = plans.length + 1;
      const newId = `plan-${Date.now()}`;
      setPlans((prev) => [...prev, { id: newId, name: `PA ${nextNum}`, groupIds: ids }]);
      setActivePlanId(newId);
    }
  };

  // Manual toggle a group directly on activePlan
  const handleToggleManualGroup = (group: PlannerCourseGroup) => {
    if (!activePlan) return;
    const isAlreadyIn = activePlan.groupIds.includes(group.id);
    if (isAlreadyIn) {
      setPlans((prev) =>
        prev.map((p) =>
          p.id === activePlan.id
            ? { ...p, groupIds: p.groupIds.filter((id) => id !== group.id) }
            : p,
        ),
      );
      return;
    }
    // Replace any existing group of the SAME courseCode in this plan
    const filteredIds = activePlan.groupIds.filter((id) => {
      const g = groupMap.get(id);
      return g && g.courseCode !== group.courseCode;
    });
    setPlans((prev) =>
      prev.map((p) =>
        p.id === activePlan.id ? { ...p, groupIds: [...filteredIds, group.id] } : p,
      ),
    );
  };

  const handleAddNewPlan = () => {
    const nextNum = plans.length + 1;
    const newId = `plan-${Date.now()}`;
    setPlans((prev) => [...prev, { id: newId, name: `PA ${nextNum}`, groupIds: [] }]);
    setActivePlanId(newId);
  };

  const handleDeletePlan = (planId: string) => {
    if (plans.length <= 1) {
      setPlans([{ id: 'plan-1', name: 'PA 1', groupIds: [] }]);
      setActivePlanId('plan-1');
      return;
    }
    const remaining = plans.filter((p) => p.id !== planId);
    setPlans(remaining);
    if (activePlanId === planId) {
      setActivePlanId(remaining[0].id);
    }
  };

  const handleCopyRegistrationList = async () => {
    if (activePlanGroups.length === 0) return;
    const lines = [
      `=== ${activePlan.name} (${activePlanTotalCredits} TC • ${activePlanGroups.length} môn) ===`,
      ...activePlanGroups.map(
        (g, idx) =>
          `${idx + 1}. ${g.courseCode} | Nhóm ${g.groupCode} | ${g.courseName} (${g.credits} TC) — GV: ${g.lecturers.join(', ') || '—'}`,
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedPlan(true);
      window.setTimeout(() => setCopiedPlan(false), 2000);
    } catch {
      // Clipboard blocked on non-HTTPS context
    }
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

  const currentResult =
    solvedOutput && solvedOutput.results.length > 0
      ? solvedOutput.results[Math.min(resultIdx, solvedOutput.results.length - 1)]
      : null;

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
                onClick={handleClearCatalog}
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
          <p
            className={`text-xs px-3 py-2 rounded-xl border ${
              importMsg.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {importMsg.text}
          </p>
        )}
      </div>

      {/* 2. Mode Switcher (Auto vs Manual) + Planner Controls */}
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
                    Chọn môn → (tuỳ chọn) ghim giảng viên hoặc nhóm tổ → bấm <strong>Tìm lịch tối ưu</strong> để lọc toàn bộ tổ hợp không trùng (hỗ trợ chuẩn học cuốn chiếu OU).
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
                        const retake = retakeGradeMap.get(c.courseCode.toUpperCase());
                        return (
                          <option key={c.courseCode} value={c.courseCode}>
                            {c.courseCode} — {c.courseName} ({c.credits} TC, {c.groups.length} nhóm)
                            {retake ? ` [Cải thiện ${retake.letter}]` : ''}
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
                      {availableGroupsForCourse.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.groupCode} ({g.patterns.map((p) => DAY_SHORT[p.dayOfWeek]).join('/')})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2 flex items-end">
                    <button
                      type="button"
                      disabled={!selectedCourseCode}
                      onClick={handleAddRequirement}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Thêm môn
                    </button>
                  </div>
                </div>

                {/* Requirements Table */}
                {requirements.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Tên môn</th>
                          <th className="py-2.5 px-2.5 font-semibold">Nhóm</th>
                          <th className="py-2.5 px-2.5 font-semibold">Giảng viên</th>
                          <th className="py-2.5 px-2 text-center font-semibold">TC</th>
                          <th className="py-2.5 px-2 text-right font-semibold">Xóa</th>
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
                          const retake = retakeGradeMap.get(req.courseCode.toUpperCase());

                          return (
                            <tr key={req.courseCode}>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-slate-100">
                                  {cObj?.courseName ?? req.courseCode}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5 text-[10.5px] font-mono text-slate-400">
                                  <span>{req.courseCode}</span>
                                  <span>• {cObj?.groups.length ?? 0} nhóm mở</span>
                                  {retake && (
                                    <span className="font-sans px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px]">
                                      Cải thiện ({retake.letter})
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-2.5 font-mono text-slate-300">
                                {pinned ? pinned.groupCode : 'Bất kỳ'}
                              </td>
                              <td className="py-2.5 px-2.5 text-slate-300">
                                {req.preferredLecturer || 'Bất kỳ'}
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono font-semibold text-sky-300">
                                {cObj?.credits ?? 3}
                              </td>
                              <td className="py-2.5 px-2 text-right">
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
                )}

                {/* Filter & Optimization Bar + Run Solver CTA */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowFilters((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        showFilters
                          ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <Filter className="w-3.5 h-3.5" />
                      Bộ lọc &amp; Tối ưu
                      {(filters.busySlots.length > 0 ||
                        filters.campusMode !== 'any' ||
                        filters.halfDayMode !== 'any' ||
                        filters.maxGapPeriods !== null) && (
                        <span className="px-1.5 py-0.5 rounded-full bg-sky-600 text-white text-[10px]">
                          Đang bật
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBusyMatrix((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        filters.busySlots.length > 0 || showBusyMatrix
                          ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Tiết bận / Ngày nghỉ ({filters.busySlots.length})
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={requirements.length === 0}
                    onClick={() => handleRunSolver()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white shadow-lg shadow-emerald-950/30 transition cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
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
                        <option value="one_campus_per_halfday">1 buổi không đổi cơ sở</option>
                        <option value="only_nha_be">Chỉ CS Nhà Bè (+ Online)</option>
                        <option value="only_trung_tam">Chỉ CS Trung tâm / LTK (+ Online)</option>
                        <option value="only_vo_van_tan">Chỉ 97 Võ Văn Tần (+ Online)</option>
                        <option value="only_vo_thi_sau">Chỉ 35–37 Hồ Hảo Hớn (+ Online)</option>
                        <option value="only_mai_thi_luu">Chỉ Mai Thị Lựu (+ Online)</option>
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
                        value={filters.maxGapPeriods === null ? '' : String(filters.maxGapPeriods)}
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

                {/* Interactive Busy Slots / Day-Off Matrix */}
                {showBusyMatrix && (
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white">
                          Chọn thứ &amp; tiết bạn bận (bấm vào tên Thứ để khóa cả ngày!)
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Các ô đỏ sẽ bị loại hoàn toàn khi tìm lịch tối ưu.
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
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
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                          >
                            Xóa lựa chọn
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[420px] border-collapse text-[11px]">
                        <thead>
                          <tr>
                            <th className="w-16 p-1.5 text-center text-slate-500">Tiết</th>
                            {[2, 3, 4, 5, 6, 7, 8].map((d) => (
                              <th key={d} className="p-1">
                                <button
                                  type="button"
                                  onClick={() => toggleBusyDay(d)}
                                  className="w-full py-1 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-800 text-slate-200 font-bold cursor-pointer"
                                  title={`Khóa / mở toàn bộ ${DAY_LABELS[d]}`}
                                >
                                  {DAY_SHORT[d]}
                                </button>
                              </th>
                            ))}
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
                    <div className="flex items-start gap-2.5 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 p-3.5 rounded-xl">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{solvedOutput.hint}</span>
                    </div>
                  ) : currentResult ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
                            <Sparkles className="w-4 h-4 text-emerald-400" />
                            Tìm thấy {solvedOutput.totalValidFound}
                            {solvedOutput.truncated ? '+' : ''} lịch không trùng!
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-semibold">
                              Nghỉ {currentResult.daysOffCount} ngày/tuần
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 font-semibold">
                              {currentResult.totalCredits} TC • {currentResult.groups.length} môn
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                              Đổi cơ sở: {currentResult.campusSwitchDays} ngày
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                              Tiết trống max: {currentResult.maxGap}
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

                          <select
                            value={resultWeek}
                            onChange={(e) => setResultWeek(e.target.value)}
                            className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
                          >
                            <option value="all">Tổng hợp cả kỳ</option>
                            {catalogWeeks.map((w) => (
                              <option key={w.monday} value={w.monday}>
                                {w.label}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => handleSaveOptionToPlan(currentResult)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Lưu thành Phương án
                          </button>
                        </div>
                      </div>

                      <PlannerTimetableGrid
                        groups={currentResult.groups}
                        campusPreset={campusPreset}
                        customHours={customHours}
                        customCampuses={customCampuses}
                        showEvening={showEveningGrid}
                        selectedWeekMonday={resultWeek}
                        timetablePalette={timetablePalette}
                      />
                    </>
                  ) : null}
                </div>
              )}
            </div>
          ) : (
            /* MODE B: MANUAL GROUP PICKER */
            <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white uppercase tracking-wide">
                    Danh sách nhóm tổ đang mở (Chạm để ghép vào {activePlan.name})
                  </h3>
                  <p className="text-xs text-slate-400">
                    Tự động báo đỏ nếu nhóm bạn chọn bị trùng ngày/tiết với các môn đang có trong <strong>{activePlan.name}</strong>.
                  </p>
                </div>
              </div>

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

              <div className="max-h-96 overflow-y-auto overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-950 text-slate-400 border-b border-slate-800 z-10">
                    <tr>
                      <th className="py-2 px-2.5 w-10 text-center">Chọn</th>
                      <th className="py-2 px-2.5">Môn &amp; Nhóm</th>
                      <th className="py-2 px-2 text-center">TC</th>
                      <th className="py-2 px-2.5">Giảng viên</th>
                      <th className="py-2 px-2.5">Lịch học • Phòng • Đợt</th>
                      <th className="py-2 px-2.5 text-right">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 bg-slate-950/30">
                    {manualGroups.slice(0, 120).map((g) => {
                      const isPicked = activePlan.groupIds.includes(g.id);
                      const otherPicked = activePlanGroups.filter(
                        (og) => og.courseCode !== g.courseCode,
                      );
                      let conflictInfo: { courseCode: string; date: string; periods: number[] } | null =
                        null;
                      for (const og of otherPicked) {
                        const c = findFirstConflict(g, og);
                        if (c) {
                          conflictInfo = {
                            courseCode: og.courseCode,
                            date: c.date,
                            periods: c.overlappingPeriods,
                          };
                          break;
                        }
                      }

                      return (
                        <tr
                          key={g.id}
                          onClick={() => handleToggleManualGroup(g)}
                          className={`cursor-pointer transition ${
                            isPicked
                              ? 'bg-sky-500/12'
                              : conflictInfo
                                ? 'bg-rose-500/[0.06] hover:bg-rose-500/10'
                                : 'hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2.5 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={isPicked}
                              onChange={() => {}}
                              className="rounded accent-sky-600 cursor-pointer"
                            />
                          </td>
                          <td className="py-2.5 px-2.5">
                            <div className="font-semibold text-slate-100">{g.courseName}</div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {g.courseCode} • <strong className="text-sky-300">{g.groupCode}</strong>
                              {g.className ? ` • ${g.className}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-slate-300">
                            {g.credits}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-300">
                            {g.lecturers.join(', ') || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 space-y-0.5">
                            {g.patterns.map((p, idx) => (
                              <div key={idx} className="text-[11px] font-mono text-slate-300">
                                {DAY_SHORT[p.dayOfWeek]} T{p.startPeriod}–
                                {p.startPeriod + p.periodCount - 1} • {p.room} ({p.dateRangeRaw})
                              </div>
                            ))}
                          </td>
                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                            {isPicked ? (
                              <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 text-[10.5px] font-bold">
                                Đã chọn
                              </span>
                            ) : conflictInfo ? (
                              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 text-[10.5px] font-semibold">
                                Trùng {conflictInfo.courseCode} ({formatYmdShort(conflictInfo.date)})
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[10.5px] font-medium">
                                Hợp lệ
                              </span>
                            )}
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

          {/* 3. SAVED BACKUP PLANS WORKSPACE (PA 1 | PA 2 | PA 3 | +) */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800 pb-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {plans.map((p) => {
                  const active = p.id === activePlan.id;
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
                        className="px-3 py-1.5 cursor-pointer"
                      >
                        {p.name}
                        <span className="ml-1 opacity-75 font-mono text-[10.5px]">
                          ({p.groupIds.length})
                        </span>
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
                    checked={showEveningGrid}
                    onChange={(e) => setShowEveningGrid(e.target.checked)}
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
                  {catalogWeeks.map((w) => (
                    <option key={w.monday} value={w.monday}>
                      {w.label}
                    </option>
                  ))}
                </select>

                {activePlanGroups.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCopyRegistrationList}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                  >
                    {copiedPlan ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        Đã copy!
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
              <div className="text-sm font-bold text-white">
                Lịch dự kiến — {activePlan.name}
                <span className="ml-2 px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 text-xs font-mono">
                  {activePlanTotalCredits} tín chỉ • {activePlanGroups.length} môn
                </span>
              </div>
            </div>

            {activePlanGroups.length === 0 ? (
              <div className="p-8 rounded-xl bg-slate-950/60 border border-dashed border-slate-800 text-center text-xs text-slate-400">
                Chưa có môn nào trong <strong>{activePlan.name}</strong>. Hãy dùng{' '}
                <strong>✨ Xếp Tự Động → Lưu thành Phương án</strong> hoặc chuyển sang{' '}
                <strong>✍️ Xếp Thủ Công</strong> để tick chọn nhóm tổ!
              </div>
            ) : (
              <>
                <PlannerTimetableGrid
                  groups={activePlanGroups}
                  campusPreset={campusPreset}
                  customHours={customHours}
                  customCampuses={customCampuses}
                  showEvening={showEveningGrid}
                  selectedWeekMonday={planWeek}
                  timetablePalette={timetablePalette}
                />

                {/* Registration Cheat-Sheet Table */}
                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 px-3">Mã MH</th>
                        <th className="py-2 px-3">Tên môn học</th>
                        <th className="py-2 px-2.5">Nhóm tổ</th>
                        <th className="py-2 px-2 text-center">TC</th>
                        <th className="py-2 px-2.5">Giảng viên</th>
                        <th className="py-2 px-2.5">Cơ sở</th>
                        <th className="py-2 px-2 text-right">Xóa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 bg-slate-950/30">
                      {activePlanGroups.map((g) => (
                        <tr key={g.id}>
                          <td className="py-2 px-3 font-mono font-bold text-sky-300">
                            {g.courseCode}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-100">
                            {g.courseName}
                          </td>
                          <td className="py-2 px-2.5 font-mono font-bold text-emerald-300">
                            {g.groupCode}
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-300">
                            {g.credits}
                          </td>
                          <td className="py-2 px-2.5 text-slate-300">
                            {g.lecturers.join(', ') || '—'}
                          </td>
                          <td className="py-2 px-2.5 text-[11px] text-slate-400">
                            {g.campuses.map((c) => OU_CAMPUS_LABELS[c]).join(', ')}
                          </td>
                          <td className="py-2 px-2 text-right">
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
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
