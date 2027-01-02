import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Calculator,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  GraduationCap,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type {
  ClassSession,
  GradeRecord,
  LetterGrade,
  SemesterSummary,
} from '../types/models';
import {
  calculateOuWeightedScore,
  classifyAcademicGpa4,
  computeGpaAnalytics,
  formatShortSemesterLabel,
  isExcludedFromOuGpa,
  isGradeExcludedFromGpa,
  OU_GRADE_SCALE,
  planGpaGoal,
  reconcileSimulatorCourses,
  requiredFinalScoreForTarget,
  simulateGpa,
  type ExtraSimulatedCourse,
} from '../lib/ouTranscriptParser';
import {
  loadPersistedSimState,
  savePersistedSimState,
  SIM_STORAGE_KEY,
  subscribeSimState,
  type CustomSimCourse,
  type SimCourseEdit,
} from '../lib/gradeSimStorage';
import type { ExamRecord } from '../lib/ouExamParser';
import { toLocalDateKey } from '../lib/dateUtils';

export type GradesSubTab = 'overview' | 'stats' | 'simulator' | 'goal';

interface GradesPageProps {
  grades: GradeRecord[];
  summaries: SemesterSummary[];
  sessions?: ClassSession[];
  exams?: ExamRecord[];
  now?: Date;
  semesterKey?: string;
  initialSubTab?: GradesSubTab;
  subTabTrigger?: number;
  onOpenImport: () => void;
  onSimDirty?: () => void;
}

const WEIGHT_PRESETS = [
  { label: '50-50', qt: 50 },
  { label: '40-60', qt: 40 },
  { label: '30-70', qt: 30 },
  { label: '20-80', qt: 20 },
];

const TARGET_GRADE_TARGETS: { letter: 'B' | 'B+' | 'A' | 'A+'; min10: number }[] = [
  { letter: 'B', min10: 7.0 },
  { letter: 'B+', min10: 8.0 },
  { letter: 'A', min10: 8.5 },
  { letter: 'A+', min10: 9.0 },
];

function inferDefaultProcessWeight(courseCode: string): number {
  const up = (courseCode || '').toUpperCase();
  if (/^(ITEC|MISY|ECON)/.test(up)) return 40;
  return 50;
}

function parseScoreInput(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0 || n > 10) return null;
  return n;
}

function sanitizeDecimalInput(raw: string): string {
  // Allow digits, single dot or comma for smooth mobile Vietnamese/English decimal typing
  const filtered = raw.replace(/[^0-9.,]/g, '');
  const parts = filtered.split(/[.,]/);
  if (parts.length <= 1) return filtered;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}

const SIM_GRADE_CHOICES = [
  { label: 'A / A+ (4.0)', score4: 4.0 },
  { label: 'B+ (3.5)', score4: 3.5 },
  { label: 'B (3.0)', score4: 3.0 },
  { label: 'C+ (2.5)', score4: 2.5 },
  { label: 'C (2.0)', score4: 2.0 },
  { label: 'D+ (1.5)', score4: 1.5 },
  { label: 'D (1.0)', score4: 1.0 },
];

function getLetterBadgeClass(letter: LetterGrade, isExcluded: boolean, inProgress: boolean): string {
  if (inProgress) return 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30';
  if (letter === 'M') return 'bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30';
  if (isExcluded) return 'bg-slate-800 text-slate-300 ring-1 ring-slate-700';
  if (letter === 'A+' || letter === 'A') return 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30';
  if (letter === 'B+') return 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30';
  if (letter === 'B') return 'bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30';
  if (letter === 'C+' || letter === 'C') return 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30';
  if (letter === 'D+' || letter === 'D' || letter === 'F') {
    return 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30';
  }
  return 'bg-slate-800 text-slate-400';
}

export function GradesPage({
  grades,
  summaries,
  sessions = [],
  exams = [],
  now = new Date(),
  semesterKey = '',
  initialSubTab,
  subTabTrigger,
  onOpenImport,
  onSimDirty,
}: GradesPageProps) {
  const [subTab, setSubTab] = useState<GradesSubTab>(initialSubTab ?? 'overview');
  const [simSemesterFilter, setSimSemesterFilter] = useState<string>('all');

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, subTabTrigger]);
  const [collapsedSemesters, setCollapsedSemesters] = useState<Record<string, boolean>>({});
  // QA08: Expandable mobile grade detail rows (tap to inspect QT / Thi / Hệ 10)
  const [expandedMobileGradeIds, setExpandedMobileGradeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const toggleMobileGradeRow = (id: string) => {
    setExpandedMobileGradeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  // Retake overrides for completed courses < 4.0
  const [retakeOverrides, setRetakeOverrides] = useState<Record<string, number>>({});
  // Detailed QT + Final exam simulator state (persisted locally & synced across Cloud devices)
  const initialSim = useMemo(() => loadPersistedSimState(), []);
  const [simCourseEdits, setSimCourseEdits] = useState<Record<string, SimCourseEdit>>(
    () => initialSim.courseEdits,
  );
  const [customSimCourses, setCustomSimCourses] = useState<CustomSimCourse[]>(
    () => initialSim.customCourses,
  );
  const [targetGpa, setTargetGpa] = useState<number>(() => initialSim.targetGpa ?? 3.85);
  const [targetGpaInput, setTargetGpaInput] = useState<string>(() =>
    String(initialSim.targetGpa ?? 3.85),
  );
  const [totalProgramCredits, setTotalProgramCredits] = useState<number>(
    () => initialSim.totalProgramCredits ?? 125,
  );
  const [totalCreditsInput, setTotalCreditsInput] = useState<string>(() =>
    String(initialSim.totalProgramCredits ?? 125),
  );

  const didMountSimPersistRef = useRef(false);
  const applyingCloudSimRef = useRef(false);
  const simSyncTimerRef = useRef<number | null>(null);
  const onSimDirtyRef = useRef(onSimDirty);
  onSimDirtyRef.current = onSimDirty;

  useEffect(() => {
    return subscribeSimState((cloudSim) => {
      applyingCloudSimRef.current = true;
      setSimCourseEdits(cloudSim.courseEdits);
      setCustomSimCourses(cloudSim.customCourses);
      const nextTarget = cloudSim.targetGpa ?? 3.85;
      const nextCredits = cloudSim.totalProgramCredits ?? 125;
      setTargetGpa(nextTarget);
      setTargetGpaInput(String(nextTarget));
      setTotalProgramCredits(nextCredits);
      setTotalCreditsInput(String(nextCredits));
    });
  }, []);

  useEffect(() => {
    return () => {
      if (simSyncTimerRef.current !== null) {
        window.clearTimeout(simSyncTimerRef.current);
        simSyncTimerRef.current = null;
        onSimDirtyRef.current?.();
      }
    };
  }, []);

  const activeGrades = useMemo(
    () => grades.filter((g) => !g.deletedAt),
    [grades],
  );

  // G06 & G07: Reconcile custom/TKB simulator courses against real transcript grades immediately
  const reconciledSim = useMemo(
    () => reconcileSimulatorCourses(customSimCourses, simCourseEdits, activeGrades),
    [customSimCourses, simCourseEdits, activeGrades],
  );

  const effectiveSimCourseEdits = reconciledSim.simCourseEdits;
  const effectiveCustomSimCourses = reconciledSim.customCourses;

  useEffect(() => {
    if (reconciledSim.changed) {
      setCustomSimCourses(reconciledSim.customCourses);
      setSimCourseEdits(reconciledSim.simCourseEdits);
    }
  }, [reconciledSim]);

  useEffect(() => {
    if (!didMountSimPersistRef.current) {
      didMountSimPersistRef.current = true;
      return;
    }
    if (applyingCloudSimRef.current) {
      applyingCloudSimRef.current = false;
      return;
    }
    const prevRaw =
      typeof window !== 'undefined' ? window.localStorage.getItem(SIM_STORAGE_KEY) : null;
    const saved = savePersistedSimState({
      courseEdits: effectiveSimCourseEdits,
      customCourses: effectiveCustomSimCourses,
      targetGpa,
      totalProgramCredits,
    });
    const nextRaw = JSON.stringify(saved);
    if (prevRaw !== nextRaw && onSimDirtyRef.current) {
      if (simSyncTimerRef.current !== null) {
        window.clearTimeout(simSyncTimerRef.current);
      }
      simSyncTimerRef.current = window.setTimeout(() => {
        simSyncTimerRef.current = null;
        onSimDirtyRef.current?.();
      }, 900);
    }
  }, [effectiveSimCourseEdits, effectiveCustomSimCourses, targetGpa, totalProgramCredits]);

  const analytics = useMemo(
    () => computeGpaAnalytics(activeGrades, summaries),
    [activeGrades, summaries],
  );

  const inProgressCourses = useMemo(
    () => activeGrades.filter((g) => g.inProgress && !isGradeExcludedFromGpa(g)),
    [activeGrades],
  );

  // G05: Build distinct semester filter options for the simulator
  const simSemesterTabs = useMemo(() => {
    const map = new Map<string, { key: string; order: number; label: string; count: number }>();
    for (const c of inProgressCourses) {
      const key = c.semesterOrder > 0 ? String(c.semesterOrder) : c.semesterName;
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else {
        map.set(key, {
          key,
          order: c.semesterOrder,
          label: formatShortSemesterLabel(c.semesterOrder, c.semesterName),
          count: 1,
        });
      }
    }
    for (const c of effectiveCustomSimCourses) {
      const order =
        c.semesterOrder ??
        (c.semesterKey && /^\d{5}$/.test(c.semesterKey) ? Number(c.semesterKey) : 0);
      const key = order > 0 ? String(order) : 'manual';
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else {
        map.set(key, {
          key,
          order,
          label: order > 0 ? formatShortSemesterLabel(order, `HK ${order}`) : 'Tự thêm',
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.order - a.order);
  }, [inProgressCourses, effectiveCustomSimCourses]);

  const activeSimFilter = useMemo(() => {
    if (simSemesterFilter === 'all') return 'all';
    return simSemesterTabs.some((t) => t.key === simSemesterFilter)
      ? simSemesterFilter
      : 'all';
  }, [simSemesterFilter, simSemesterTabs]);

  const filteredInProgressCourses = useMemo(() => {
    if (activeSimFilter === 'all') return inProgressCourses;
    return inProgressCourses.filter((c) => {
      const key = c.semesterOrder > 0 ? String(c.semesterOrder) : c.semesterName;
      return key === activeSimFilter;
    });
  }, [inProgressCourses, activeSimFilter]);

  const filteredCustomSimCourses = useMemo(() => {
    if (activeSimFilter === 'all') return effectiveCustomSimCourses;
    return effectiveCustomSimCourses.filter((c) => {
      const order =
        c.semesterOrder ??
        (c.semesterKey && /^\d{5}$/.test(c.semesterKey) ? Number(c.semesterKey) : 0);
      const key = order > 0 ? String(order) : 'manual';
      return key === activeSimFilter;
    });
  }, [effectiveCustomSimCourses, activeSimFilter]);

  // Build unified simulated overrides + extra custom courses + live predicted term GPA
  const simComputation = useMemo(() => {
    const mergedOverrides: Record<string, number> = { ...retakeOverrides };
    const creditOverrides: Record<string, number> = {};
    const extraCourses: ExtraSimulatedCourse[] = [];

    let termCredits = 0;
    let termWeighted4 = 0;
    let termWeighted10 = 0;
    let activeSimCount = Object.keys(retakeOverrides).length;

    for (const c of filteredInProgressCourses) {
      const edit = effectiveSimCourseEdits[c.id];
      const credits = edit?.credits ?? c.credits;
      const weightQt = edit?.processWeight ?? inferDefaultProcessWeight(c.courseCode);
      const qtVal = parseScoreInput(edit?.processScore ?? (c.processScore !== null ? String(c.processScore) : ''));
      const thiVal = parseScoreInput(edit?.finalScore ?? (c.examScore !== null ? String(c.examScore) : ''));

      if (qtVal !== null && thiVal !== null && credits > 0) {
        const res = calculateOuWeightedScore(qtVal, thiVal, weightQt);
        mergedOverrides[c.id] = res.score4;
        creditOverrides[c.id] = credits;
        termCredits += credits;
        termWeighted4 += res.score4 * credits;
        termWeighted10 += res.score10 * credits;
        activeSimCount += 1;
      }
    }

    for (const custom of filteredCustomSimCourses) {
      const qtVal = parseScoreInput(custom.processScore);
      const thiVal = parseScoreInput(custom.finalScore);
      if (qtVal !== null && thiVal !== null && custom.credits > 0) {
        const res = calculateOuWeightedScore(qtVal, thiVal, custom.processWeight);
        extraCourses.push({
          credits: custom.credits,
          score4: res.score4,
          score10: res.score10,
        });
        termCredits += custom.credits;
        termWeighted4 += res.score4 * custom.credits;
        termWeighted10 += res.score10 * custom.credits;
        activeSimCount += 1;
      }
    }

    const simulation = simulateGpa(activeGrades, mergedOverrides, extraCourses, creditOverrides);
    const termGpa4 =
      termCredits > 0 ? Math.round((termWeighted4 / termCredits) * 100) / 100 : null;
    const termGpa10 =
      termCredits > 0 ? Math.round((termWeighted10 / termCredits) * 100) / 100 : null;

    return {
      simulation,
      termCredits,
      termGpa4,
      termGpa10,
      termRank: termGpa4 !== null ? classifyAcademicGpa4(termGpa4) : null,
      activeSimCount,
    };
  }, [
    activeGrades,
    filteredInProgressCourses,
    filteredCustomSimCourses,
    retakeOverrides,
    effectiveSimCourseEdits,
  ]);

  const simulation = simComputation.simulation;

  const goalPlan = useMemo(
    () => planGpaGoal(activeGrades, targetGpa, totalProgramCredits),
    [activeGrades, targetGpa, totalProgramCredits],
  );

  // Courses from TKB not already present in transcript grades or customSimCourses for that same semester (G06)
  const missingTkbCourses = useMemo(() => {
    const existingKeys = new Set<string>();
    const existingAnySemCodes = new Set<string>();
    for (const c of activeGrades) {
      if (isGradeExcludedFromGpa(c)) continue;
      const code = c.courseCode.toUpperCase();
      existingKeys.add(`${c.semesterOrder}|${code}`);
      if (c.inProgress) existingAnySemCodes.add(code);
    }
    for (const c of effectiveCustomSimCourses) {
      const code = c.courseCode.toUpperCase();
      const ord =
        c.semesterOrder ??
        (c.semesterKey && /^\d{5}$/.test(c.semesterKey) ? Number(c.semesterKey) : 0);
      if (ord > 0) existingKeys.add(`${ord}|${code}`);
      else existingAnySemCodes.add(code);
    }

    const activeSessions = sessions.filter(
      (s) => !s.deletedAt && (!semesterKey || s.semesterKey === semesterKey),
    );
    const map = new Map<
      string,
      {
        courseCode: string;
        courseName: string;
        credits: number;
        semesterKey: string;
        semesterOrder?: number;
        groupCode: string;
      }
    >();
    for (const s of activeSessions) {
      const code = (s.courseCode || '').toUpperCase();
      const sem = (s.semesterKey || semesterKey || '').trim();
      const semOrder = /^\d{5}$/.test(sem) ? Number(sem) : undefined;
      const key = `${semOrder ?? 0}|${code}`;
      if (!code || existingKeys.has(key) || map.has(key)) continue;
      if (!semOrder && existingAnySemCodes.has(code)) continue;
      if (isExcludedFromOuGpa(code, s.credits > 0 ? s.credits : 3, s.courseName)) continue;
      map.set(key, {
        courseCode: s.courseCode,
        courseName: s.courseName,
        credits: s.credits > 0 ? s.credits : 3,
        semesterKey: sem,
        semesterOrder: semOrder,
        groupCode: s.groupCode || '',
      });
    }
    return Array.from(map.values()).sort((a, b) => a.courseCode.localeCompare(b.courseCode));
  }, [sessions, semesterKey, activeGrades, effectiveCustomSimCourses]);

  // Determine honest in-progress status per course (G05 & Section 3.2: never claim "Chờ công bố điểm" without exam evidence!)
  const resolveInProgressStatusLabel = useMemo(() => {
    const todayKey = toLocalDateKey(now);
    const nowMs = now.getTime();
    const activeSemOrder = /^\d{5}$/.test(semesterKey) ? Number(semesterKey) : 0;

    // Index non-deleted sessions by (semesterOrder|code) and by code
    const sessionsByKey = new Map<string, ClassSession[]>();
    for (const s of sessions) {
      if (s.deletedAt) continue;
      const code = s.courseCode.toUpperCase();
      const key = `${s.semesterKey}|${code}`;
      const list = sessionsByKey.get(key) ?? [];
      list.push(s);
      sessionsByKey.set(key, list);
    }

    // Index past exams by courseCode
    const pastExamCodes = new Set<string>();
    for (const ex of exams) {
      const exMs = Date.parse(ex.startAt);
      if (!Number.isNaN(exMs) && exMs < nowMs) {
        pastExamCodes.add(ex.courseCode.toUpperCase());
      }
    }

    return (g: GradeRecord): string => {
      const code = g.courseCode.toUpperCase();
      const matchedSessions = sessionsByKey.get(`${g.semesterOrder}|${code}`) ?? [];
      if (pastExamCodes.has(code)) {
        return 'Chờ công bố điểm';
      }
      if (matchedSessions.length > 0) {
        const dates = matchedSessions.map((s) => s.date).sort();
        const firstDate = dates[0];
        const lastDate = dates[dates.length - 1];
        if (firstDate > todayKey) return 'Đã đăng ký kỳ tới';
        if (lastDate >= todayKey) return 'Đang học';
        return 'Chưa có điểm';
      }
      if (activeSemOrder > 0 && g.semesterOrder > activeSemOrder) {
        return 'Đã đăng ký kỳ tới';
      }
      return 'Chưa có điểm';
    };
  }, [sessions, exams, now, semesterKey]);

  const groupedSemesters = useMemo(() => {
    const map = new Map<
      string,
      { name: string; order: number; courses: GradeRecord[]; summary?: SemesterSummary }
    >();
    const summaryByOrder = new Map<number, SemesterSummary>();
    const summaryByName = new Map<string, SemesterSummary>();
    for (const s of summaries) {
      if (s.semesterOrder > 0) summaryByOrder.set(s.semesterOrder, s);
      if (s.semesterName) summaryByName.set(s.semesterName, s);
    }

    for (const g of activeGrades) {
      const groupKey = g.semesterOrder > 0 ? `ord:${g.semesterOrder}` : `name:${g.semesterName}`;
      let group = map.get(groupKey);
      if (!group) {
        const matchedSum =
          (g.semesterOrder > 0 ? summaryByOrder.get(g.semesterOrder) : undefined) ??
          summaryByName.get(g.semesterName);
        group = {
          name: matchedSum?.semesterName || g.semesterName,
          order: g.semesterOrder,
          courses: [],
          summary: matchedSum,
        };
        map.set(groupKey, group);
      }
      group.courses.push(g);
    }

    return Array.from(map.values()).sort((a, b) => b.order - a.order);
  }, [activeGrades, summaries]);

  const improvableCourses = useMemo(
    () =>
      activeGrades
        .filter(
          (g) =>
            !g.inProgress &&
            !isGradeExcludedFromGpa(g) &&
            (g.score4 ?? 4) < 4.0,
        )
        .sort((a, b) => (a.score4 ?? 0) - (b.score4 ?? 0) || b.credits - a.credits),
    [activeGrades],
  );

  const toggleSemester = (name: string) => {
    setCollapsedSemesters((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const setRetakeOverride = (id: string, score4: number | null) => {
    setRetakeOverrides((prev) => {
      const next = { ...prev };
      if (score4 === null) delete next[id];
      else next[id] = score4;
      return next;
    });
  };

  const patchInProgressSim = (id: string, patch: Partial<SimCourseEdit>) => {
    setSimCourseEdits((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? {}), ...patch },
    }));
  };

  const patchCustomSim = (id: string, patch: Partial<CustomSimCourse>) => {
    setCustomSimCourses((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    );
  };

  const handleAddCustomCourse = () => {
    const idx = effectiveCustomSimCourses.length + inProgressCourses.length + 1;
    const filterOrder = /^\d{5}$/.test(activeSimFilter) ? Number(activeSimFilter) : undefined;
    setCustomSimCourses((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        courseCode: '',
        courseName: `Môn dự kiến ${idx}`,
        credits: 3,
        processWeight: 50,
        processScore: '',
        finalScore: '',
        semesterOrder: filterOrder,
        semesterKey: filterOrder ? String(filterOrder) : undefined,
        source: 'manual',
      },
    ]);
  };

  const handleLoadMissingTkbCourses = () => {
    if (missingTkbCourses.length === 0) return;
    setCustomSimCourses((prev) => [
      ...prev,
      ...missingTkbCourses.map((c) => ({
        id: `tkb-${c.semesterKey || '0'}-${c.courseCode}-${Date.now()}`,
        courseCode: c.courseCode,
        courseName: c.courseName,
        credits: c.credits,
        processWeight: inferDefaultProcessWeight(c.courseCode),
        processScore: '',
        finalScore: '',
        semesterKey: c.semesterKey,
        semesterOrder: c.semesterOrder,
        groupCode: c.groupCode,
        source: 'tkb' as const,
      })),
    ]);
  };

  const handleRemoveCustomCourse = (id: string) => {
    setCustomSimCourses((prev) => prev.filter((c) => c.id !== id));
  };

  const handleResetAllSim = () => {
    setRetakeOverrides({});
    setSimCourseEdits({});
    setCustomSimCourses([]);
  };

  const hasAnySimInput =
    Object.keys(retakeOverrides).length > 0 ||
    Object.keys(effectiveSimCourseEdits).length > 0 ||
    effectiveCustomSimCourses.length > 0;

  const trendPoints = analytics.semesterTrends.filter((t) => t.termGpa4 !== null);
  const maxLetterCount = Math.max(
    1,
    ...Object.values(analytics.letterCounts),
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Bảng điểm &amp; Phân tích GPA
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Phân tích chuẩn quy chế OU (tự loại GDQP, GDTC, Tiếng Anh căn bản &amp; Bảo lưu), giả lập cải thiện &amp; lộ trình mục tiêu GPA.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenImport}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white border border-transparent shadow-lg shadow-sky-900/30 whitespace-nowrap shrink-0 transition cursor-pointer"
        >
          <FileSpreadsheet className="w-4 h-4 shrink-0" />
          Import Bảng điểm .xlsx
        </button>
      </div>

      {activeGrades.length === 0 && subTab !== 'simulator' ? (
        <div className="p-10 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-3">
          <GraduationCap className="w-11 h-11 text-sky-400/70 mx-auto" />
          <div className="text-base font-bold text-white">
            Chưa có dữ liệu bảng điểm
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            Vào <code className="text-slate-200">tienichsv.ou.edu.vn</code> -&gt; <strong>Xem điểm</strong> -&gt; <strong>Xuất Excel</strong>, sau đó tải file <code className="text-slate-200">.xlsx</code> lên để phân tích GPA, biểu đồ tiến trình, giả lập cải thiện và tự động lấy luôn lịch sử ĐRL!
          </p>
          <div className="grid grid-cols-1 sm:inline-grid sm:grid-cols-2 gap-2.5 max-w-md mx-auto pt-1">
            <button
              type="button"
              onClick={onOpenImport}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white border border-transparent whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              Import Bảng điểm (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => setSubTab('simulator')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 whitespace-nowrap cursor-pointer"
            >
              <Calculator className="w-4 h-4 shrink-0" />
              Mở Giả lập điểm kỳ này
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* KPI Strip (shown when transcript is imported) */}
          {activeGrades.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400 leading-tight">
                <span className="truncate">GPA tích lũy (Hệ 4)</span>
                <GraduationCap className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
              {analytics.hasGpa && analytics.gpa4 !== null ? (
                <>
                  <div className="flex flex-wrap items-baseline gap-1.5 mt-1.5">
                    <span className="text-2xl font-bold text-emerald-400">
                      {analytics.gpa4.toFixed(2)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[10.5px] sm:text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 whitespace-nowrap">
                      {analytics.academicRank}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Hệ 10:{' '}
                    <strong className="text-slate-300">
                      {analytics.gpa10 !== null ? analytics.gpa10.toFixed(2) : '—'}
                    </strong>
                  </div>
                  {analytics.officialCumGpa4 !== null &&
                    Math.abs(analytics.officialGpaDiff ?? 0) >= 0.02 && (
                      <div
                        className="text-[10.5px] text-amber-300/95 mt-1 leading-snug"
                        title="Nếu lệch do môn vắng/cấm thi (VT/CT) ở bản cũ hoặc môn điều kiện riêng của ngành, hãy bấm Import lại file bảng điểm mới nhất từ tienichsv.ou.edu.vn."
                      >
                        Cổng OU
                        {analytics.officialSummarySemesterOrder
                          ? ` (${formatShortSemesterLabel(analytics.officialSummarySemesterOrder, analytics.officialSummarySemesterName)})`
                          : ''}
                        : <strong>{analytics.officialCumGpa4.toFixed(2)}</strong> · Import lại nếu thiếu môn VT/CT
                      </div>
                    )}
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-baseline gap-2 mt-1.5">
                    <span className="text-lg sm:text-xl font-bold text-slate-200">
                      Chưa có GPA
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Chưa có môn nào có điểm tổng kết
                  </div>
                </>
              )}
            </div>

            <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400 leading-tight">
                <span className="truncate">Tín chỉ tích lũy</span>
                <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
              </div>
              <div className="text-2xl font-bold text-white mt-1.5">
                {analytics.accumulatedCredits}
                <span className="text-sm font-normal text-slate-500"> / {totalProgramCredits}</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                {analytics.inProgressBySemester.length === 1
                  ? `+${analytics.inProgressBySemester[0].credits} TC chưa có điểm (${analytics.inProgressBySemester[0].shortLabel})`
                  : analytics.inProgressBySemester.length > 1
                    ? analytics.inProgressBySemester
                        .map((b) => `${b.shortLabel}: ${b.credits} TC`)
                        .join(' • ')
                    : 'Không còn môn chờ điểm'}
              </div>
              {analytics.officialCumCredits !== null &&
                analytics.officialCreditsDiff !== 0 && (
                  <div className="text-[10.5px] text-amber-300/95 mt-0.5">
                    Cổng OU
                    {analytics.officialSummarySemesterOrder
                      ? ` (${formatShortSemesterLabel(analytics.officialSummarySemesterOrder, analytics.officialSummarySemesterName)})`
                      : ''}
                    : <strong>{analytics.officialCumCredits} TC</strong>
                  </div>
                )}
            </div>

            <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400 leading-tight">
                <span className="truncate">Tỷ lệ điểm A / A+</span>
                <TrendingUp className="w-4 h-4 text-indigo-400 shrink-0" />
              </div>
              {(() => {
                const totalGraded = Object.values(analytics.letterCounts).reduce((a, b) => a + b, 0);
                const aTotal = analytics.letterCounts['A+'] + analytics.letterCounts.A;
                const pct = totalGraded > 0 ? Math.round((aTotal / totalGraded) * 100) : 0;
                return (
                  <>
                    <div className="text-2xl font-bold text-white mt-1.5">{pct}%</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {analytics.letterCounts['A+']} A+ • {analytics.letterCounts.A} A / {totalGraded} môn
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 min-w-0">
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400 leading-tight">
                <span className="truncate">ĐRL tích lũy</span>
                <Award className="w-4 h-4 text-amber-400 shrink-0" />
              </div>
              <div className="text-2xl font-bold text-amber-300 mt-1.5">
                {analytics.latestCumDrl ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                {analytics.latestCumDrl !== null && analytics.latestCumDrlSemesterOrder
                  ? `Bảng điểm ${formatShortSemesterLabel(analytics.latestCumDrlSemesterOrder, analytics.latestCumDrlSemesterName)} • Miễn: ${analytics.exemptCredits} TC`
                  : `Miễn học: ${analytics.exemptCredits} TC • ĐK: ${analytics.conditionCredits} TC`}
              </div>
            </div>
          </div>
          )}

          {/* Sub-tab bar: 3 main analytical tabs on Row 1 + prominent full-width GPA Goal CTA on Row 2 */}
          <div className="p-1.5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-1.5">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['overview', 'Tổng quan', BookOpen],
                  ['stats', 'Thống kê & Biểu đồ', BarChart3],
                  ['simulator', 'Giả lập điểm', Calculator],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSubTab(id)}
                  className={`w-full inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    subTab === id
                      ? 'bg-sky-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {id === 'stats' ? (
                    <>
                      <span className="sm:hidden">Thống kê</span>
                      <span className="hidden sm:inline">{label}</span>
                    </>
                  ) : (
                    label
                  )}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSubTab('goal')}
              className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition cursor-pointer ${
                subTab === 'goal'
                  ? 'bg-sky-600 text-white border border-transparent shadow'
                  : 'bg-sky-500/10 hover:bg-sky-500/15 text-sky-300 border border-sky-500/25'
              }`}
            >
              <Target className="w-4 h-4 shrink-0" />
              <span>Mục tiêu GPA &amp; Lộ trình tốt nghiệp</span>
            </button>
          </div>

          {/* SUBTAB 1: OVERVIEW */}
          {subTab === 'overview' && (
            <div className="space-y-3">
              {groupedSemesters.map((sem) => {
                const isCollapsed = Boolean(collapsedSemesters[sem.name]);
                const isExemptGroup = sem.order === 0;
                return (
                  <div
                    key={sem.name}
                    className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSemester(sem.name)}
                      className="w-full px-3.5 sm:px-4 py-3 sm:py-3.5 flex items-center justify-between gap-2 bg-slate-900/90 hover:bg-slate-800/70 transition text-left cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
                          <span>{sem.name}</span>
                          {isExemptGroup && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-violet-500/15 text-violet-300 whitespace-nowrap">
                              Miễn học (M)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                          <span className="whitespace-nowrap">{sem.courses.length} môn</span>
                          {sem.summary?.termGpa4 !== null && sem.summary?.termGpa4 !== undefined && (
                            <span className="whitespace-nowrap">
                              GPA HK: <strong className="text-emerald-400">{sem.summary.termGpa4.toFixed(2)}</strong>
                            </span>
                          )}
                          {sem.summary?.termCredits !== null && sem.summary?.termCredits !== undefined && (
                            <span className="whitespace-nowrap">TC đạt: {sem.summary.termCredits}</span>
                          )}
                          {sem.summary?.drlScore !== null && sem.summary?.drlScore !== undefined && (
                            <span className="whitespace-nowrap">
                              ĐRL: <strong className="text-amber-300">{sem.summary.drlScore}</strong>
                              {sem.summary.drlRank ? ` (${sem.summary.drlRank})` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      {isCollapsed ? (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>

                    {!isCollapsed && (
                      <>
                        {/* QA08: Mobile-first 4-column table showing Name, TC, Hệ 4, Điểm chữ upfront (zero clipped letter grades, tap row for QT / Thi / Hệ 10) */}
                        <div className="sm:hidden border-t border-slate-800/80">
                          <div className="px-3 py-1.5 bg-slate-950/60 text-[11px] text-slate-400 border-b border-slate-800/60">
                            Chạm từng môn để xem điểm Quá trình, Thi &amp; Hệ 10
                          </div>
                          <table className="w-full text-left text-xs tabular-nums border-collapse">
                            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800/80">
                              <tr>
                                <th className="py-2.5 pl-3 pr-2 font-semibold">Môn học</th>
                                <th className="py-2.5 px-1.5 font-semibold text-center whitespace-nowrap">
                                  TC
                                </th>
                                <th className="py-2.5 px-1.5 font-semibold text-center whitespace-nowrap">
                                  Hệ 4
                                </th>
                                <th className="py-2.5 pl-1.5 pr-3 font-semibold text-right whitespace-nowrap">
                                  Điểm chữ
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/60">
                              {sem.courses.map((c) => {
                                const excludedFromGpa = isGradeExcludedFromGpa(c);
                                const isDetailOpen = expandedMobileGradeIds.has(c.id);
                                return (
                                  <Fragment key={`mob-${c.id}`}>
                                    <tr
                                      onClick={() => toggleMobileGradeRow(c.id)}
                                      className="hover:bg-slate-800/30 cursor-pointer"
                                    >
                                      <td className="py-2.5 pl-3 pr-2 align-top">
                                        <button
                                          type="button"
                                          aria-expanded={isDetailOpen}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            toggleMobileGradeRow(c.id);
                                          }}
                                          className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded cursor-pointer"
                                        >
                                          <div className="font-medium text-slate-100 leading-snug break-words">
                                            {c.courseName}
                                          </div>
                                          <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                                            <span>{c.courseCode}</span>
                                            {excludedFromGpa && !c.isExempt && (
                                              <span className="font-sans px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                                                Không tính GPA
                                              </span>
                                            )}
                                          </div>
                                        </button>
                                      </td>
                                      <td className="py-2.5 px-1.5 text-center font-mono text-slate-300 whitespace-nowrap align-top">
                                        {c.credits}
                                      </td>
                                      <td className="py-2.5 px-1.5 text-center font-mono font-semibold text-sky-300 whitespace-nowrap align-top">
                                        {c.isExempt
                                          ? '—'
                                          : c.score4 !== null
                                            ? c.score4.toFixed(1)
                                            : '—'}
                                      </td>
                                      <td className="py-2.5 pl-1.5 pr-3 text-right whitespace-nowrap align-top">
                                        <span
                                          className={`inline-flex items-center justify-center whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-bold leading-tight ${getLetterBadgeClass(
                                            c.letterGrade,
                                            excludedFromGpa,
                                            c.inProgress,
                                          )}`}
                                        >
                                          {c.inProgress
                                            ? resolveInProgressStatusLabel(c)
                                            : c.letterGrade || '—'}
                                        </span>
                                      </td>
                                    </tr>
                                    {isDetailOpen && (
                                      <tr className="bg-slate-950/60">
                                        <td colSpan={4} className="px-3 py-2 text-xs text-slate-300">
                                          <div className="grid grid-cols-3 gap-2 text-center">
                                            <div className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
                                              <div className="text-[10.5px] text-slate-400">Quá trình</div>
                                              <div className="font-mono font-bold text-slate-100">
                                                {c.processScore ?? '—'}
                                              </div>
                                            </div>
                                            <div className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
                                              <div className="text-[10.5px] text-slate-400">Điểm thi</div>
                                              <div className="font-mono font-bold text-slate-100">
                                                {c.examScore ?? '—'}
                                              </div>
                                            </div>
                                            <div className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
                                              <div className="text-[10.5px] text-slate-400">Hệ 10</div>
                                              <div className="font-mono font-bold text-sky-300">
                                                {c.isExempt ? 'Miễn (M)' : c.score10 ?? '—'}
                                              </div>
                                            </div>
                                          </div>
                                        </td>
                                      </tr>
                                    )}
                                  </Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Desktop / Tablet 7-column academic transcript table */}
                        <div className="hidden sm:block border-t border-slate-800/80 overflow-x-auto ou-table-scroll">
                        <table className="w-full min-w-[445px] sm:min-w-full text-left text-xs tabular-nums border-collapse">
                          <thead className="bg-slate-950 text-slate-400 border-b border-slate-800/80">
                            <tr>
                              <th className="py-2.5 pl-3 pr-2 sm:px-4 font-semibold min-w-[145px] max-w-[165px] sm:max-w-none sm:min-w-[230px] whitespace-nowrap max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:bg-slate-950 max-sm:border-r max-sm:border-slate-800/70">
                                Môn học
                              </th>
                              <th className="py-2.5 px-1.5 sm:px-2 font-semibold text-center whitespace-nowrap">
                                TC
                              </th>
                              <th className="py-2.5 px-1.5 sm:px-2 font-semibold text-center whitespace-nowrap">
                                QT
                              </th>
                              <th className="py-2.5 px-1.5 sm:px-2 font-semibold text-center whitespace-nowrap">
                                Thi
                              </th>
                              <th className="py-2.5 px-1.5 sm:px-2 font-semibold text-center whitespace-nowrap">
                                Hệ 10
                              </th>
                              <th className="py-2.5 px-1.5 sm:px-2 font-semibold text-center whitespace-nowrap">
                                Hệ 4
                              </th>
                              <th className="py-2.5 pl-1.5 pr-3 sm:px-4 font-semibold text-right whitespace-nowrap">
                                Điểm chữ
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {sem.courses.map((c) => {
                              const excludedFromGpa = isGradeExcludedFromGpa(c);
                              return (
                                <tr key={c.id} className="group hover:bg-slate-800/30">
                                  <td className="py-2.5 pl-3 pr-2 sm:px-4 min-w-[145px] max-w-[165px] sm:max-w-none sm:min-w-[230px] max-sm:sticky max-sm:left-0 max-sm:z-[1] max-sm:bg-slate-900 max-sm:border-r max-sm:border-slate-800/60">
                                    <div className="font-medium text-slate-100 leading-snug">
                                      {c.courseName}
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                                      <span className="whitespace-nowrap">{c.courseCode}</span>
                                      {excludedFromGpa && !c.isExempt && (
                                        <span className="font-sans px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px] whitespace-nowrap">
                                          Không tính GPA
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-1.5 sm:px-2 text-center font-mono text-slate-300 whitespace-nowrap">
                                    {c.credits}
                                  </td>
                                  <td className="py-2.5 px-1.5 sm:px-2 text-center font-mono text-slate-400 whitespace-nowrap">
                                    {c.processScore ?? '—'}
                                  </td>
                                  <td className="py-2.5 px-1.5 sm:px-2 text-center font-mono text-slate-400 whitespace-nowrap">
                                    {c.examScore ?? '—'}
                                  </td>
                                  <td className="py-2.5 px-1.5 sm:px-2 text-center font-mono font-semibold text-slate-200 whitespace-nowrap">
                                    {c.isExempt ? 'M' : c.score10 ?? '—'}
                                  </td>
                                  <td className="py-2.5 px-1.5 sm:px-2 text-center font-mono font-semibold text-sky-300 whitespace-nowrap">
                                    {c.isExempt ? '—' : c.score4 !== null ? c.score4.toFixed(1) : '—'}
                                  </td>
                                  <td className="py-2.5 pl-1.5 pr-3 sm:px-4 text-right whitespace-nowrap">
                                    <span
                                      className={`inline-flex items-center justify-center whitespace-nowrap px-2 py-0.5 rounded-md text-[11px] font-bold leading-tight ${getLetterBadgeClass(
                                        c.letterGrade,
                                        excludedFromGpa,
                                        c.inProgress,
                                      )}`}
                                    >
                                      {c.inProgress ? resolveInProgressStatusLabel(c) : c.letterGrade || '—'}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* SUBTAB 2: STATS & CHARTS */}
          {subTab === 'stats' && (
            <div className="space-y-5">
              {/* GPA Trend SVG Line Chart */}
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Xu hướng GPA qua từng học kỳ
                    </h3>
                    <p className="text-xs text-slate-400">
                      So sánh GPA học kỳ (xanh dương) và GPA tích lũy (xanh ngọc)
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-sky-300 font-medium">
                      <span className="w-4 h-0.5 rounded-full bg-sky-400 inline-block" /> GPA học kỳ
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                      <span className="w-4 border-t-2 border-dashed border-emerald-400 inline-block" /> GPA tích lũy
                    </span>
                  </div>
                </div>

                {trendPoints.length >= 2 ? (
                  <div className="overflow-x-auto pb-1">
                    {(() => {
                      const width = Math.max(560, trendPoints.length * 108);
                      const height = 272;
                      const padL = 46;
                      const padR = 38;
                      const padT = 40;
                      const padB = 46;

                      const rawMin = Math.min(
                        ...trendPoints.map((p) => p.termGpa4 ?? 4),
                        ...trendPoints.map((p) => p.cumGpa4 ?? 4),
                      );
                      const minVal = Math.max(
                        0,
                        Math.floor((rawMin - 0.18) * 5) / 5,
                      );
                      const maxVal = 4.0;
                      const span = Math.max(0.4, maxVal - minVal);
                      const yScale = (v: number) =>
                        padT + ((maxVal - v) / span) * (height - padT - padB);
                      const xScale = (idx: number) =>
                        padL +
                        (idx / Math.max(1, trendPoints.length - 1)) * (width - padL - padR);

                      // Build 4 clean evenly spaced Y ticks
                      const ticks = [0, 1, 2, 3].map(
                        (k) => Math.round((minVal + (span * k) / 3) * 100) / 100,
                      );

                      const termCoords = trendPoints.map((p, i) => ({
                        x: xScale(i),
                        y: yScale(p.termGpa4 ?? 0),
                        val: p.termGpa4 ?? 0,
                      }));
                      const cumCoords = trendPoints.map((p, i) => ({
                        x: xScale(i),
                        y: yScale(p.cumGpa4 ?? p.termGpa4 ?? 0),
                        val: p.cumGpa4 ?? p.termGpa4 ?? 0,
                      }));

                      const termPath = termCoords
                        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
                        .join(' ');
                      const cumPath = cumCoords
                        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
                        .join(' ');
                      const baseLineY = height - padB;
                      const termAreaPath = `${termPath} L ${termCoords[termCoords.length - 1].x} ${baseLineY} L ${termCoords[0].x} ${baseLineY} Z`;

                      return (
                        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-64 min-w-[500px]">
                          <defs>
                            <linearGradient id="ouGpaTermFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
                              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.01" />
                            </linearGradient>
                          </defs>

                          {/* Layer 1: Horizontal gridlines & Y ticks */}
                          {ticks.map((tick) => {
                            const ty = yScale(tick);
                            return (
                              <g key={tick}>
                                <line
                                  x1={padL}
                                  x2={width - padR}
                                  y1={ty}
                                  y2={ty}
                                  stroke="rgba(148,163,184,0.18)"
                                  strokeDasharray="4 4"
                                />
                                <text
                                  x={padL - 10}
                                  y={ty + 4}
                                  textAnchor="end"
                                  className="fill-slate-400 text-[10px] font-mono"
                                >
                                  {tick.toFixed(2)}
                                </text>
                              </g>
                            );
                          })}

                          {/* Subtle vertical guides per semester */}
                          {trendPoints.map((p, i) => {
                            const cx = xScale(i);
                            return (
                              <g key={`guide-${p.semesterOrder}`}>
                                <line
                                  x1={cx}
                                  x2={cx}
                                  y1={padT - 4}
                                  y2={baseLineY}
                                  stroke="rgba(148,163,184,0.08)"
                                />
                                <text
                                  x={cx}
                                  y={height - 14}
                                  textAnchor="middle"
                                  className="fill-slate-400 text-[10.5px] font-medium"
                                >
                                  {p.shortLabel}
                                </text>
                              </g>
                            );
                          })}

                          {/* Layer 2: Soft area fill + lines */}
                          <path d={termAreaPath} fill="url(#ouGpaTermFill)" />
                          <path
                            d={cumPath}
                            fill="none"
                            stroke="#10b981"
                            strokeWidth="2.2"
                            strokeDasharray="6 4"
                            strokeLinecap="round"
                            opacity="0.9"
                          />
                          <path
                            d={termPath}
                            fill="none"
                            stroke="#0ea5e9"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />

                          {/* Layer 3: Dots */}
                          {trendPoints.map((p, i) => {
                            const cx = termCoords[i].x;
                            const ty = termCoords[i].y;
                            const cy = cumCoords[i].y;
                            return (
                              <g key={`dots-${p.semesterOrder}`}>
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r="4.2"
                                  className="fill-emerald-400 stroke-slate-900 stroke-[1.5]"
                                />
                                <circle
                                  cx={cx}
                                  cy={ty}
                                  r="5.2"
                                  className="fill-sky-400 stroke-slate-900 stroke-2"
                                />
                              </g>
                            );
                          })}

                          {/* Layer 4: Collision-free pill value badges painted ON TOP of all lines */}
                          {trendPoints.map((p, i) => {
                            const cx = termCoords[i].x;
                            const ty = termCoords[i].y;
                            const cy = cumCoords[i].y;
                            const termVal = termCoords[i].val;
                            const cumVal = cumCoords[i].val;
                            const diffY = Math.abs(ty - cy);

                            // Put Term GPA pill ABOVE when term >= cum, BELOW when term < cum so it never touches the dashed cumulative line!
                            const termAbove = termVal >= cumVal;
                            const termPillY = termAbove
                              ? Math.max(12, ty - 22)
                              : Math.min(baseLineY - 12, ty + 22);

                            // Show cumulative GPA pill on the opposite side when points are separated enough (or on the final semester)
                            const showCumLabel = diffY >= 14 || i === trendPoints.length - 1;
                            const cumAbove = !termAbove;
                            let cumPillY = cumAbove
                              ? Math.max(12, cy - 20)
                              : Math.min(baseLineY - 12, cy + 20);
                            if (Math.abs(cumPillY - termPillY) < 22) {
                              cumPillY = cumAbove
                                ? Math.max(12, termPillY - 22)
                                : Math.min(baseLineY - 12, termPillY + 22);
                            }

                            return (
                              <g key={`labels-${p.semesterOrder}`}>
                                {showCumLabel && Math.abs(termVal - cumVal) >= 0.01 && (
                                  <g transform={`translate(${cx}, ${cumPillY})`}>
                                    <rect
                                      x="-18"
                                      y="-9"
                                      width="36"
                                      height="18"
                                      rx="6"
                                      className="fill-slate-950 stroke-emerald-500/45"
                                      strokeWidth="1"
                                    />
                                    <text
                                      x="0"
                                      y="3.5"
                                      textAnchor="middle"
                                      className="fill-emerald-300 text-[10px] font-mono font-bold"
                                    >
                                      {cumVal.toFixed(2)}
                                    </text>
                                  </g>
                                )}

                                <g transform={`translate(${cx}, ${termPillY})`}>
                                  <rect
                                    x="-20"
                                    y="-10"
                                    width="40"
                                    height="20"
                                    rx="6"
                                    className="fill-slate-900 stroke-sky-500/60"
                                    strokeWidth="1.2"
                                  />
                                  <text
                                    x="0"
                                    y="3.5"
                                    textAnchor="middle"
                                    className="fill-sky-300 text-[11px] font-mono font-bold"
                                  >
                                    {termVal.toFixed(2)}
                                  </text>
                                </g>
                              </g>
                            );
                          })}
                        </svg>
                      );
                    })()}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">Cần ít nhất 2 học kỳ có điểm để vẽ biểu đồ xu hướng.</p>
                )}
              </div>

              {/* Letter Grade Distribution */}
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                <h3 className="text-base font-bold text-white">Phân bố điểm chữ (Các môn tính GPA)</h3>
                <div className="space-y-2.5">
                  {OU_GRADE_SCALE.map((entry) => {
                    const count = analytics.letterCounts[entry.letter] ?? 0;
                    const widthPct = Math.round((count / maxLetterCount) * 100);
                    return (
                      <div key={entry.letter} className="flex items-center gap-3 text-xs">
                        <span className="w-8 font-bold font-mono text-slate-200">
                          {entry.letter}
                        </span>
                        <div className="flex-1 h-5 rounded-lg bg-slate-950 overflow-hidden border border-slate-800/80">
                          <div
                            style={{ width: `${widthPct}%` }}
                            className={`h-full rounded-lg transition-all ${
                              entry.score4 >= 4.0
                                ? 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                                : entry.score4 >= 3.5
                                  ? 'bg-gradient-to-r from-sky-600 to-sky-400'
                                  : entry.score4 >= 3.0
                                    ? 'bg-gradient-to-r from-indigo-600 to-indigo-400'
                                    : entry.score4 >= 2.0
                                      ? 'bg-gradient-to-r from-amber-600 to-amber-400'
                                      : 'bg-gradient-to-r from-rose-600 to-rose-400'
                            }`}
                          />
                        </div>
                        <span className="w-14 text-right font-mono text-slate-300">
                          {count} môn
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SUBTAB 3: WHAT-IF SIMULATOR (OU WEIGHTED QT + FINAL EXAM PREDICTOR) */}
          {subTab === 'simulator' && (
            <div className="space-y-5">
              {/* Live Simulation Summary Banner */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950/50 border border-sky-500/30 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-5 sm:gap-7">
                  {activeGrades.length > 0 && (
                    <>
                      <div>
                        <div className="text-xs text-slate-400">GPA tích lũy hiện tại</div>
                        <div className="text-2xl font-bold text-slate-200 mt-0.5">
                          {simulation.baseGpa4 !== null
                            ? simulation.baseGpa4.toFixed(2)
                            : 'Chưa có GPA'}{' '}
                          <span className="text-xs font-medium text-slate-400">
                            ({simulation.baseCredits} TC)
                          </span>
                        </div>
                      </div>
                      <div className="text-xl text-slate-500">→</div>
                      <div>
                        <div className="text-xs text-sky-300 font-semibold">
                          GPA tích lũy sau giả lập
                        </div>
                        <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
                          <span className="text-3xl font-extrabold text-sky-400">
                            {simulation.simulatedGpa4 !== null
                              ? simulation.simulatedGpa4.toFixed(2)
                              : 'Chưa có GPA'}
                          </span>
                          {simulation.delta !== null && simulation.delta !== 0 && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                                simulation.delta > 0
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {simulation.delta > 0
                                ? `+${simulation.delta.toFixed(2)}`
                                : simulation.delta.toFixed(2)}
                            </span>
                          )}
                          {simulation.simulatedGpa4 !== null && (
                            <span className="text-xs font-semibold text-emerald-300">
                              {simulation.simulatedRank}
                            </span>
                          )}
                          <span className="text-xs text-slate-400">
                            ({simulation.simulatedCredits} TC)
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  {/* Predicted Term GPA (Hệ 4 & Hệ 10) */}
                  <div
                    className={
                      activeGrades.length > 0
                        ? 'pl-0 sm:pl-6 sm:border-l border-slate-800'
                        : ''
                    }
                  >
                    <div className="text-xs text-emerald-300 font-semibold">
                      GPA học kỳ dự kiến
                    </div>
                    {simComputation.termGpa4 !== null ? (
                      <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
                        <span className="text-2xl font-extrabold text-emerald-400">
                          {simComputation.termGpa4.toFixed(2)}
                        </span>
                        <span className="text-xs font-mono text-slate-300">
                          (Hệ 10: {simComputation.termGpa10?.toFixed(2)})
                        </span>
                        <span className="text-[11px] text-slate-400">
                          • {simComputation.termCredits} TC
                        </span>
                      </div>
                    ) : (
                      <div className="text-xs text-slate-400 mt-1">
                        Nhập điểm QT &amp; dự đoán Thi bên dưới
                      </div>
                    )}
                  </div>
                </div>

                {hasAnySimInput && (
                  <button
                    type="button"
                    onClick={handleResetAllSim}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Đặt lại tất cả
                  </button>
                )}
              </div>

              {/* A. Semester Weighted Course Predictor (Credits + QT/Final Ratio + Target Exam Solver + Semester Filter) */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Dự đoán điểm các môn chưa chốt ({filteredInProgressCourses.length + filteredCustomSimCourses.length} môn)
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Lọc theo học kỳ, chọn tín chỉ &amp; tỷ lệ (50-50, 40-60...), nhập Quá trình để xem mốc điểm thi cuối kỳ hoặc dự đoán GPA.
                    </p>
                  </div>

                  <div
                    className={`grid ${
                      missingTkbCourses.length > 0 ? 'grid-cols-2' : 'grid-cols-1'
                    } sm:flex sm:items-center gap-2 shrink-0`}
                  >
                    {missingTkbCourses.length > 0 && (
                      <button
                        type="button"
                        onClick={handleLoadMissingTkbCourses}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 whitespace-nowrap cursor-pointer"
                      >
                        <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                        Lấy {missingTkbCourses.length} môn TKB
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleAddCustomCourse}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white border border-transparent whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      Thêm môn dự đoán
                    </button>
                  </div>
                </div>

                {/* G05: Per-semester filter pills when multiple semesters have pending/predicted courses */}
                {simSemesterTabs.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400 mr-1">Lọc theo kỳ:</span>
                    <button
                      type="button"
                      onClick={() => setSimSemesterFilter('all')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                        activeSimFilter === 'all'
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      Tất cả ({inProgressCourses.length + effectiveCustomSimCourses.length})
                    </button>
                    {simSemesterTabs.map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setSimSemesterFilter(tab.key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          activeSimFilter === tab.key
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {tab.label} ({tab.count})
                      </button>
                    ))}
                  </div>
                )}

                {filteredInProgressCourses.length === 0 && filteredCustomSimCourses.length === 0 ? (
                  <div className="p-6 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-center space-y-2.5">
                    <p className="text-xs text-slate-400">
                      Chưa có môn chờ điểm trong bộ lọc này. Bạn có thể bấm <strong>Thêm môn dự đoán</strong> hoặc <strong>Lấy môn TKB</strong> để tính điểm quá trình – cuối kỳ ngay!
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {[
                      ...filteredInProgressCourses.map((c) => {
                        const edit = effectiveSimCourseEdits[c.id] ?? {};
                        return {
                          id: c.id,
                          courseCode: c.courseCode,
                          courseName: c.courseName,
                          semesterTag: formatShortSemesterLabel(c.semesterOrder, c.semesterName),
                          credits: edit.credits ?? c.credits,
                          processWeight:
                            edit.processWeight ?? inferDefaultProcessWeight(c.courseCode),
                          processScore:
                            edit.processScore ??
                            (c.processScore !== null ? String(c.processScore) : ''),
                          finalScore:
                            edit.finalScore ??
                            (c.examScore !== null ? String(c.examScore) : ''),
                          customWeightOpen: Boolean(edit.customWeightOpen),
                          isCustom: false,
                        };
                      }),
                      ...filteredCustomSimCourses.map((c) => {
                        const ord =
                          c.semesterOrder ??
                          (c.semesterKey && /^\d{5}$/.test(c.semesterKey)
                            ? Number(c.semesterKey)
                            : 0);
                        return {
                          ...c,
                          semesterTag:
                            ord > 0 ? formatShortSemesterLabel(ord, `HK ${ord}`) : 'Dự kiến',
                          customWeightOpen: Boolean(c.customWeightOpen),
                          isCustom: true,
                        };
                      }),
                    ].map((item) => {
                      const finalWeight = 100 - item.processWeight;
                      const isPresetWeight = WEIGHT_PRESETS.some(
                        (p) => p.qt === item.processWeight,
                      );
                      const showCustomWeightInput =
                        item.customWeightOpen || !isPresetWeight;

                      const qtNum = parseScoreInput(item.processScore);
                      const thiNum = parseScoreInput(item.finalScore);
                      const computed =
                        qtNum !== null && thiNum !== null
                          ? calculateOuWeightedScore(qtNum, thiNum, item.processWeight)
                          : null;

                      const updateItem = (patch: Partial<CustomSimCourse>) => {
                        if (item.isCustom) {
                          patchCustomSim(item.id, patch);
                        } else {
                          patchInProgressSim(item.id, patch);
                        }
                      };

                      return (
                        <div
                          key={item.id}
                          className="p-3.5 sm:p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3"
                        >
                          {/* Row 1: Course info + Credits stepper + Live Grade Result */}
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                            <div className="min-w-0 flex-1">
                              {item.isCustom ? (
                                <input
                                  type="text"
                                  value={item.courseName}
                                  onChange={(e) =>
                                    updateItem({ courseName: e.target.value })
                                  }
                                  placeholder="Tên môn học..."
                                  className="w-full sm:max-w-xs px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                                />
                              ) : (
                                <div className="text-sm font-bold text-white leading-snug">
                                  {item.courseName}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                {item.semesterTag && (
                                  <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300">
                                    {item.semesterTag}
                                  </span>
                                )}
                                {item.courseCode && (
                                  <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                                    {item.courseCode}
                                  </span>
                                )}
                                {/* Editable Credits Stepper */}
                                <div className="inline-flex items-center rounded-lg bg-slate-900 border border-slate-800 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateItem({
                                        credits: Math.max(1, item.credits - 1),
                                      })
                                    }
                                    aria-label="Giảm tín chỉ"
                                    className="px-2 py-0.5 text-slate-400 hover:text-white cursor-pointer"
                                  >
                                    −
                                  </button>
                                  <span className="px-1.5 font-mono font-semibold text-slate-200">
                                    {item.credits} TC
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateItem({
                                        credits: Math.min(10, item.credits + 1),
                                      })
                                    }
                                    aria-label="Tăng tín chỉ"
                                    className="px-2 py-0.5 text-slate-400 hover:text-white cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {computed ? (
                                <div className="text-right">
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold ${getLetterBadgeClass(
                                      computed.letter,
                                      false,
                                      false,
                                    )}`}
                                  >
                                    <span className="font-mono">
                                      {computed.score10.toFixed(1)}
                                    </span>
                                    <span>•</span>
                                    <span>{computed.letter}</span>
                                    <span className="opacity-80 font-mono">
                                      ({computed.score4.toFixed(1)})
                                    </span>
                                  </span>
                                </div>
                              ) : (
                                <span className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-900 text-slate-400 border border-slate-800">
                                  {qtNum !== null ? `QT ${qtNum} • Chờ điểm thi` : 'Chưa nhập'}
                                </span>
                              )}

                              {item.isCustom && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCustomCourse(item.id)}
                                  title="Xóa môn giả lập này"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Row 2: Weight ratio pills (50-50, 40-60, 30-70, 20-80, Custom) */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-slate-400 mr-1">
                              Tỷ lệ QT – Thi:
                            </span>
                            {WEIGHT_PRESETS.map((preset) => {
                              const active =
                                !showCustomWeightInput &&
                                item.processWeight === preset.qt;
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() =>
                                    updateItem({
                                      processWeight: preset.qt,
                                      customWeightOpen: false,
                                    })
                                  }
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold whitespace-nowrap transition cursor-pointer ${
                                    active
                                      ? 'bg-sky-600 text-white shadow-sm'
                                      : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-700'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() =>
                                updateItem({
                                  customWeightOpen: !showCustomWeightInput,
                                })
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                                showCustomWeightInput
                                  ? 'bg-sky-600 text-white shadow-sm'
                                  : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200'
                              }`}
                            >
                              Tùy chỉnh
                            </button>

                            {showCustomWeightInput && (
                              <div className="inline-flex items-center gap-1.5 ml-1 text-[11px] text-slate-300">
                                <span>QT</span>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  max={100}
                                  step={5}
                                  value={item.processWeight}
                                  onChange={(e) => {
                                    const v = Math.min(
                                      100,
                                      Math.max(0, Number(e.target.value) || 0),
                                    );
                                    updateItem({
                                      processWeight: v,
                                      customWeightOpen: true,
                                    });
                                  }}
                                  className="w-16 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-center font-mono text-white"
                                />
                                <span className="font-mono text-slate-400">
                                  % • Thi {finalWeight}%
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Row 3: QT Score + Predicted Final Exam Score inputs */}
                          <div className="grid grid-cols-2 gap-3">
                            <div className="min-w-0">
                              <label className="block text-[11px] font-medium text-slate-400 mb-1 whitespace-nowrap truncate">
                                Quá trình ({item.processWeight}%)
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={item.processScore}
                                onChange={(e) =>
                                  updateItem({
                                    processScore: sanitizeDecimalInput(e.target.value),
                                  })
                                }
                                placeholder="VD: 9.0"
                                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm font-mono font-semibold text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                              />
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[11px] font-medium text-slate-400 mb-1 whitespace-nowrap truncate">
                                Cuối kỳ ({finalWeight}%)
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={item.finalScore}
                                onChange={(e) =>
                                  updateItem({
                                    finalScore: sanitizeDecimalInput(e.target.value),
                                  })
                                }
                                placeholder="VD: 8.5"
                                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm font-mono font-semibold text-sky-300 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                              />
                            </div>
                          </div>

                          {/* Formula summary line when both QT & Thi are entered */}
                          {computed && qtNum !== null && thiNum !== null && (
                            <div className="text-[11px] font-mono text-slate-400">
                              Công thức: {qtNum} × {item.processWeight}% + {thiNum} ×{' '}
                              {finalWeight}% = {computed.raw10.toFixed(2)} → làm tròn OU:{' '}
                              <strong className="text-slate-200">
                                {computed.score10.toFixed(1)} ({computed.letter})
                              </strong>
                            </div>
                          )}

                          {/* Row 4: Smart Target Final Exam Solver (shows as soon as QT is entered!) */}
                          {qtNum !== null && (
                            <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                                <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
                                <span>
                                  Mốc điểm thi cuối kỳ cần đạt (chạm để điền thử):
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {TARGET_GRADE_TARGETS.map((target) => {
                                  const needed = requiredFinalScoreForTarget(
                                    qtNum,
                                    item.processWeight,
                                    target.min10,
                                  );
                                  const impossible = needed === null;
                                  const isSelected =
                                    !impossible &&
                                    thiNum !== null &&
                                    Math.abs(thiNum - needed) < 0.01;
                                  const isA =
                                    target.letter === 'A' || target.letter === 'A+';

                                  return (
                                    <button
                                      key={target.letter}
                                      type="button"
                                      disabled={impossible}
                                      onClick={() => {
                                        if (needed !== null) {
                                          updateItem({
                                            finalScore: needed.toFixed(1),
                                          });
                                        }
                                      }}
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono whitespace-nowrap transition ${
                                        impossible
                                          ? 'bg-slate-900/50 text-slate-600 border border-slate-800/60 line-through cursor-not-allowed'
                                          : isSelected
                                            ? 'bg-emerald-600 text-white font-bold shadow-sm cursor-pointer'
                                            : isA
                                              ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/20 cursor-pointer'
                                              : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-600 cursor-pointer'
                                      }`}
                                    >
                                      <span className="font-bold">{target.letter}</span>
                                      {' '}
                                      {impossible
                                        ? '(>10)'
                                        : needed === 0
                                          ? '✓ chắc chắn'
                                          : `≥ ${needed.toFixed(1)}`}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* B. Past Courses < 4.0 for Retake Simulation */}
              {activeGrades.length > 0 && (
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Giả lập học cải thiện các môn dưới 4.0 ({improvableCourses.length} môn)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Môn được sắp xếp theo điểm thấp nhất &amp; số tín chỉ cao nhất lên đầu để tối ưu tốc độ tăng GPA.
                  </p>
                </div>

                {improvableCourses.length === 0 ? (
                  <p className="text-xs text-emerald-400">
                    Tuyệt vời! Bạn chưa có môn nào dưới 4.0.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {improvableCourses.map((c) => {
                      const chosen = retakeOverrides[c.id];
                      return (
                        <div
                          key={c.id}
                          className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div>
                            <div className="text-sm font-medium text-slate-100">{c.courseName}</div>
                            <div className="text-[11px] text-slate-400">
                              <span className="font-mono">{c.courseCode}</span> • {c.credits} TC • Hiện tại:{' '}
                              <strong className="text-amber-300">
                                {c.letterGrade} ({c.score4?.toFixed(1)})
                              </strong>
                            </div>
                          </div>
                          <select
                            value={chosen !== undefined ? String(chosen) : ''}
                            onChange={(e) =>
                              setRetakeOverride(
                                c.id,
                                e.target.value === '' ? null : Number(e.target.value),
                              )
                            }
                            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                          >
                            <option value="">Giữ nguyên ({c.letterGrade})</option>
                            {SIM_GRADE_CHOICES.filter((opt) => opt.score4 > (c.score4 ?? 0)).map(
                              (opt) => (
                                <option key={opt.score4} value={opt.score4}>
                                  Cải thiện lên {opt.label}
                                </option>
                              ),
                            )}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              )}
            </div>
          )}

          {/* SUBTAB 4: GOAL PLANNER */}
          {subTab === 'goal' && (
            <div className="space-y-5">
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <h3 className="text-base font-bold text-white">Thiết lập mục tiêu tốt nghiệp</h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      GPA mục tiêu (Hệ 4.0)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={targetGpaInput}
                      onChange={(e) => {
                        const raw = e.target.value.replace(',', '.');
                        if (!/^\d*\.?\d{0,2}$/.test(raw)) return;
                        setTargetGpaInput(raw);
                        if (raw !== '' && raw !== '.') {
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed)) {
                            setTargetGpa(Math.min(4, Math.max(0, parsed)));
                          }
                        }
                      }}
                      onBlur={() => {
                        const parsed = Number(targetGpaInput);
                        if (!targetGpaInput.trim() || !Number.isFinite(parsed)) {
                          setTargetGpaInput(String(targetGpa));
                          return;
                        }
                        const clamped = Math.round(Math.min(4, Math.max(0, parsed)) * 100) / 100;
                        setTargetGpa(clamped);
                        setTargetGpaInput(String(clamped));
                      }}
                      placeholder="3.85"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-bold text-sky-300"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {[
                        { label: '3.20 Giỏi', val: 3.2 },
                        { label: '3.60 Xuất sắc', val: 3.6 },
                        { label: '3.85', val: 3.85 },
                        { label: '3.90', val: 3.9 },
                      ].map((p) => (
                        <button
                          key={p.val}
                          type="button"
                          onClick={() => {
                            setTargetGpa(p.val);
                            setTargetGpaInput(String(p.val));
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                            targetGpa === p.val
                              ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/50'
                              : 'bg-slate-950 text-slate-400 border border-slate-800'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Tổng số tín chỉ toàn khóa (không tính GDQP/GDTC/Miễn)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={totalCreditsInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (!/^\d{0,3}$/.test(raw)) return;
                        setTotalCreditsInput(raw);
                        if (raw !== '') {
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed) && parsed >= 1) {
                            setTotalProgramCredits(Math.min(200, Math.round(parsed)));
                          }
                        }
                      }}
                      onBlur={() => {
                        const parsed = Number(totalCreditsInput);
                        if (!totalCreditsInput.trim() || !Number.isFinite(parsed)) {
                          setTotalCreditsInput(String(totalProgramCredits));
                          return;
                        }
                        const clamped = Math.min(200, Math.max(1, Math.round(parsed)));
                        setTotalProgramCredits(clamped);
                        setTotalCreditsInput(String(clamped));
                      }}
                      placeholder="125"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-bold text-white"
                    />
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Bạn đã tích lũy <strong>{goalPlan.currentCredits} TC</strong> • Còn lại{' '}
                      <strong className="text-sky-300">{goalPlan.remainingCredits} TC</strong>.
                    </p>
                  </div>
                </div>

                {/* Goal Result Card */}
                <div
                  className={`p-4 rounded-xl border text-sm ${
                    goalPlan.status === 'achieved' || goalPlan.status === 'comfortable'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : goalPlan.status === 'challenging'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  }`}
                >
                  {goalPlan.status === 'achieved' ? (
                    <div>
                      <strong>Chúc mừng!</strong> Ngay cả khi các tín chỉ còn lại đạt mức trung bình tối thiểu, bạn vẫn chắc chắn giữ vững mục tiêu <strong>{targetGpa.toFixed(2)}</strong>!
                    </div>
                  ) : goalPlan.status === 'needs_retake' ? (
                    <div>
                      <strong>Cần học cải thiện môn cũ:</strong> Với {goalPlan.remainingCredits} TC còn lại, kể cả đạt toàn bộ <strong>4.0</strong> cũng chưa đủ chạm <strong>{targetGpa.toFixed(2)}</strong> (cần TB {goalPlan.requiredAvgGpa4?.toFixed(2)}). Hãy xem danh sách môn cải thiện hiệu quả nhất bên dưới!
                    </div>
                  ) : (
                    <div>
                      Để tốt nghiệp đạt GPA <strong>{targetGpa.toFixed(2)}</strong> với{' '}
                      <strong>{goalPlan.remainingCredits} TC còn lại</strong>, bạn cần đạt trung bình tối thiểu{' '}
                      <strong className="text-lg underline">{goalPlan.requiredAvgGpa4?.toFixed(2)} / 4.00</strong>{' '}
                      cho các môn sắp tới.
                    </div>
                  )}
                </div>
              </div>

              {/* Optimal Retake List */}
              {goalPlan.retakeRecommendations.length > 0 && (
                <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                  <h3 className="text-base font-bold text-white">
                    Gợi ý môn cải thiện giúp tăng GPA nhanh nhất (nếu cần)
                  </h3>
                  <div className="space-y-2">
                    {goalPlan.retakeRecommendations.slice(0, 8).map((rec, idx) => (
                      <div
                        key={rec.courseCode}
                        className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-slate-800 text-slate-300 font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-100 leading-snug">
                              {rec.courseName}
                            </div>
                            <div className="text-slate-400 mt-0.5">
                              <span className="font-mono">{rec.courseCode}</span> • {rec.credits} TC • Đang đạt{' '}
                              <strong className="text-amber-300 whitespace-nowrap">
                                {rec.letterGrade} ({rec.currentScore4.toFixed(1)})
                              </strong>
                            </div>
                          </div>
                        </div>
                        <span className="self-start sm:self-center ml-8 sm:ml-0 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-mono font-bold whitespace-nowrap shrink-0">
                          +{rec.gpaBoostIfA.toFixed(3)} GPA nếu A
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
