import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Flag,
  LayoutGrid,
  Link2,
  List,
  MapPin,
  Minus,
  Palette,
  Pencil,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
  Wifi,
} from 'lucide-react';
import type {
  CampusPresetId,
  ClassSession,
  CustomCampus,
  CustomScheduleHours,
  GradeRecord,
  TimetablePalette,
} from '../types/models';
import {
  formatDateShortVN,
  formatTimeHHMM,
  getWeekDates,
  toLocalDateKey,
} from '../lib/dateUtils';
import { resolvePeriodTimeRange } from '../lib/campusPresets';
import { downloadTextFile, exportScheduleToIcs } from '../lib/icsExporter';
import {
  buildCustomSlotStyle,
  loadPlannerPalette,
  resolveCustomSlotHex,
  sanitizeTimetablePalette,
  savePlannerPalette,
  subscribePlannerPalette,
} from '../lib/timetablePalette';
import { CoursePlannerPanel } from '../components/CoursePlannerPanel';
import { TimetablePaletteModal } from '../components/TimetablePaletteModal';
import { SessionMarkerModal } from '../components/SessionMarkerModal';
import { formatExamCountdown, type ExamRecord } from '../lib/ouExamParser';
import {
  computeAttendanceStatus,
  extractUrlsFromText,
  makeAttendanceKey,
  normalizeCourseNoteCode,
  SESSION_MARKER_META,
  type AttendanceRecord,
  type CourseNote,
  type SessionMarker,
  type SessionMarkerKind,
} from '../lib/studyExtras';

export type ScheduleSectionTab = 'official' | 'exams' | 'planner';

interface SchedulePageProps {
  now: Date;
  sessions: ClassSession[];
  grades?: GradeRecord[];
  exams: ExamRecord[];
  sessionMarkers: Record<string, SessionMarker>;
  attendanceMap: Record<string, AttendanceRecord>;
  courseNotes: Record<string, CourseNote>;
  campusPreset: CampusPresetId;
  customHours: CustomScheduleHours;
  customCampuses?: CustomCampus[];
  semesterKey: string;
  selectedSemester?: string | null;
  onSelectSemester?: (semester: string | null) => void;
  courseLinks: Record<string, string>;
  timetablePalette?: TimetablePalette;
  initialSectionTab?: ScheduleSectionTab;
  sectionTabTrigger?: number;
  onUpdateTimetablePalette: (palette: TimetablePalette) => Promise<void> | void;
  onOpenImport: () => void;
  onOpenExamImport: () => void;
  onDeleteExam: (id: string) => void;
  onClearPastExams: () => void;
  onClearExams: () => void;
  onSaveSessionMarker: (
    session: ClassSession,
    kind: SessionMarkerKind,
    note: string,
    createTask: boolean,
  ) => Promise<void> | void;
  onUpdateAttendance: (semesterKey: string, courseCode: string, absentCount: number) => void;
  onSaveCourseNote: (courseCode: string, text: string) => void;
  onEditCourseLink: (courseCode: string, courseName: string) => void;
  onPlannerDirty?: () => void;
}

function getDefaultLmsUrl(semesterKey: string): string {
  const shortSem = semesterKey.length === 5 ? semesterKey.slice(2) : semesterKey || '261';
  return `https://lms.ou.edu.vn/${shortSem}/`;
}

function formatSemesterLabel(key: string): string {
  if (/^\d{5}$/.test(key)) {
    const startYear = Number(key.slice(0, 4));
    const term = key.slice(4);
    return `HK${term} (${startYear}–${startYear + 1})`;
  }
  return key ? `HK ${key}` : 'Học kỳ hiện tại';
}

function parseYmdToLocalDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatRoomDisplay(room: string, isOnline: boolean): string {
  if (isOnline) return room || 'Học trực tuyến (LMS)';
  if (room.startsWith('NB.')) return `${room} (CS Nhà Bè)`;
  return room || 'Chưa xếp phòng';
}

export function SchedulePage({
  now,
  sessions,
  grades = [],
  exams,
  sessionMarkers,
  attendanceMap,
  courseNotes,
  campusPreset,
  customHours,
  customCampuses = [],
  semesterKey,
  selectedSemester,
  onSelectSemester,
  courseLinks,
  timetablePalette,
  initialSectionTab,
  sectionTabTrigger,
  onUpdateTimetablePalette,
  onOpenImport,
  onOpenExamImport,
  onDeleteExam,
  onClearPastExams,
  onClearExams,
  onSaveSessionMarker,
  onUpdateAttendance,
  onSaveCourseNote,
  onEditCourseLink,
  onPlannerDirty,
}: SchedulePageProps) {
  const [sectionTab, setSectionTab] = useState<ScheduleSectionTab>(
    initialSectionTab ?? 'official',
  );
  const [showPastExams, setShowPastExams] = useState(false);

  useEffect(() => {
    if (initialSectionTab) {
      setSectionTab(initialSectionTab);
    }
  }, [initialSectionTab, sectionTabTrigger]);
  const [paletteModalScope, setPaletteModalScope] = useState<'official' | 'planner' | null>(
    null,
  );
  const [plannerPalette, setPlannerPalette] = useState<TimetablePalette>(() =>
    loadPlannerPalette(),
  );
  useEffect(() => {
    return subscribePlannerPalette((next) => {
      setPlannerPalette(next);
    });
  }, []);
  const [markingSession, setMarkingSession] = useState<ClassSession | null>(null);
  const [editingNoteCourse, setEditingNoteCourse] = useState<string | null>(null);
  const [courseNoteDraft, setCourseNoteDraft] = useState<string>('');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [modeFilter, setModeFilter] = useState<'all' | 'online' | 'offline'>('all');
  // QA07: Persist user's chosen TKB view mode (grid / cards / courses) locally on this device
  const TKB_VIEW_PREF_KEY = 'oumate:tkb:view:v1';
  const [viewMode, setViewMode] = useState<'grid' | 'cards' | 'courses'>(() => {
    try {
      const saved = window.localStorage.getItem(TKB_VIEW_PREF_KEY);
      if (saved === 'grid' || saved === 'cards' || saved === 'courses') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'grid';
  });
  const handleChangeViewMode = (next: 'grid' | 'cards' | 'courses') => {
    setViewMode(next);
    try {
      window.localStorage.setItem(TKB_VIEW_PREF_KEY, next);
    } catch {
      // Ignore quota errors
    }
  };
  const tkbGridScrollRef = useRef<HTMLDivElement | null>(null);
  const tkbTodayColRef = useRef<HTMLTableCellElement | null>(null);
  const [showEvening, setShowEvening] = useState<boolean>(false);

  // QA07: Prioritize today's column when opening the weekly TKB grid on narrow mobile viewports
  useEffect(() => {
    if (sectionTab !== 'official' || viewMode !== 'grid') return;
    if (typeof window === 'undefined' || window.innerWidth >= 768) return;
    const raf = window.requestAnimationFrame(() => {
      const container = tkbGridScrollRef.current;
      const todayCol = tkbTodayColRef.current;
      if (!container || !todayCol) return;
      const targetLeft = Math.max(0, todayCol.offsetLeft - 52);
      container.scrollTo({ left: targetLeft, behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [sectionTab, viewMode, anchorDate]);
  const [localManualSemester, setLocalManualSemester] = useState<string | null>(null);
  const manualSemester =
    selectedSemester !== undefined ? selectedSemester : localManualSemester;
  const updateManualSemester = (nextSem: string | null) => {
    if (onSelectSemester) {
      onSelectSemester(nextSem);
    } else {
      setLocalManualSemester(nextSem);
    }
  };

  const allNonDeleted = useMemo(
    () => sessions.filter((s) => !s.deletedAt),
    [sessions],
  );

  const availableSemesters = useMemo(() => {
    const set = new Set<string>();
    for (const s of allNonDeleted) {
      if (s.semesterKey) set.add(s.semesterKey);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allNonDeleted]);

  const prevSemesterKeyRef = useRef(semesterKey);

  useEffect(() => {
    if (prevSemesterKeyRef.current !== semesterKey && semesterKey) {
      prevSemesterKeyRef.current = semesterKey;
      updateManualSemester(null);
      const newSemDates = allNonDeleted
        .filter((s) => s.semesterKey === semesterKey && s.date)
        .map((s) => s.date)
        .sort();
      if (newSemDates.length > 0) {
        const todayKey = toLocalDateKey(new Date());
        const upcoming = newSemDates.find((d) => d >= todayKey);
        setAnchorDate(parseYmdToLocalDate(upcoming ?? newSemDates[0]));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semesterKey]);

  const effectiveSemester = useMemo(() => {
    if (manualSemester && availableSemesters.includes(manualSemester)) {
      return manualSemester;
    }
    if (semesterKey && availableSemesters.includes(semesterKey)) {
      return semesterKey;
    }
    return availableSemesters[0] ?? semesterKey;
  }, [manualSemester, availableSemesters, semesterKey]);

  // Jump anchor week when switching into a manually chosen/imported semester (without overriding normal "today" on initial mount or resetting during background syncs)
  const prevEffectiveSemRef = useRef<string | null>(
    manualSemester ? null : effectiveSemester || null,
  );
  useEffect(() => {
    if (!effectiveSemester || prevEffectiveSemRef.current === effectiveSemester) return;
    const semDates = allNonDeleted
      .filter((s) => s.semesterKey === effectiveSemester && s.date)
      .map((s) => s.date)
      .sort();
    if (semDates.length === 0) return;
    prevEffectiveSemRef.current = effectiveSemester;
    const todayKey = toLocalDateKey(new Date());
    const upcoming = semDates.find((d) => d >= todayKey);
    setAnchorDate(parseYmdToLocalDate(upcoming ?? semDates[0]));
  }, [effectiveSemester, allNonDeleted]);

  const defaultLmsUrl = useMemo(
    () => getDefaultLmsUrl(effectiveSemester),
    [effectiveSemester],
  );

  const activeSessions = useMemo(
    () =>
      effectiveSemester
        ? allNonDeleted.filter((s) => s.semesterKey === effectiveSemester)
        : allNonDeleted,
    [allNonDeleted, effectiveSemester],
  );

  const filteredSessions = useMemo(
    () =>
      activeSessions.filter((s) => {
        if (modeFilter === 'online') return s.isOnline;
        if (modeFilter === 'offline') return !s.isOnline;
        return true;
      }),
    [activeSessions, modeFilter],
  );

  const weekInfo = useMemo(() => getWeekDates(anchorDate), [anchorDate]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, ClassSession[]>();
    for (const s of filteredSessions) {
      const list = map.get(s.date) ?? [];
      list.push(s);
      map.set(s.date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.startPeriod - b.startPeriod || a.startAt.localeCompare(b.startAt));
    }
    return map;
  }, [filteredSessions]);

  const weekSessionCount = useMemo(
    () =>
      weekInfo.days.reduce(
        (acc, d) => acc + (sessionsByDate.get(d.dateKey)?.length ?? 0),
        0,
      ),
    [weekInfo, sessionsByDate],
  );

  const maxPeriod = showEvening ? 16 : 11;
  const periodNumbers = useMemo(
    () => Array.from({ length: maxPeriod }, (_, i) => i + 1),
    [maxPeriod],
  );

  const periodStartLabels = useMemo(() => {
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

  // Precompute grid cell occupancy for each day (for clean rowSpan rendering)
  const gridOccupancy = useMemo(() => {
    const cellMap = new Map<
      string,
      { type: 'start'; sessions: ClassSession[]; rowSpan: number } | { type: 'covered' }
    >();

    for (const day of weekInfo.days) {
      const daySessions = sessionsByDate.get(day.dateKey) ?? [];
      const covered = new Set<number>();

      for (const s of daySessions) {
        if (s.startPeriod > maxPeriod) continue;
        const span = Math.min(s.periodCount, maxPeriod - s.startPeriod + 1);
        const startKey = `${day.dateKey}|${s.startPeriod}`;
        const existing = cellMap.get(startKey);

        if (existing && existing.type === 'start') {
          existing.sessions.push(s);
          existing.rowSpan = Math.max(existing.rowSpan, span);
        } else if (!covered.has(s.startPeriod)) {
          cellMap.set(startKey, { type: 'start', sessions: [s], rowSpan: span });
        }

        for (let p = s.startPeriod + 1; p < s.startPeriod + span; p++) {
          covered.add(p);
          cellMap.set(`${day.dateKey}|${p}`, { type: 'covered' });
        }
      }
    }
    return cellMap;
  }, [weekInfo.days, sessionsByDate, maxPeriod]);

  const courseGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        courseCode: string;
        courseName: string;
        credits: number;
        lecturer: string;
        className: string;
        sessions: ClassSession[];
      }
    >();
    for (const s of activeSessions) {
      const existing = map.get(s.courseCode);
      if (!existing) {
        map.set(s.courseCode, {
          courseCode: s.courseCode,
          courseName: s.courseName,
          credits: s.credits,
          lecturer: s.lecturer,
          className: s.className,
          sessions: [s],
        });
      } else {
        existing.sessions.push(s);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.courseCode.localeCompare(b.courseCode),
    );
  }, [activeSessions]);

  const filteredCourseGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        courseCode: string;
        courseName: string;
        credits: number;
        lecturer: string;
        className: string;
        sessions: ClassSession[];
      }
    >();
    for (const s of filteredSessions) {
      const existing = map.get(s.courseCode);
      if (!existing) {
        map.set(s.courseCode, {
          courseCode: s.courseCode,
          courseName: s.courseName,
          credits: s.credits,
          lecturer: s.lecturer,
          className: s.className,
          sessions: [s],
        });
      } else {
        existing.sessions.push(s);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.courseCode.localeCompare(b.courseCode),
    );
  }, [filteredSessions]);

  const onlineTotalCount = useMemo(
    () => activeSessions.filter((s) => s.isOnline).length,
    [activeSessions],
  );
  const offlineTotalCount = activeSessions.length - onlineTotalCount;

  const handleModeFilterChange = (nextMode: 'all' | 'offline' | 'online') => {
    setModeFilter(nextMode);
    if (viewMode === 'courses') return;

    const matching = activeSessions.filter((s) => {
      if (nextMode === 'online') return s.isOnline;
      if (nextMode === 'offline') return !s.isOnline;
      return true;
    });
    if (matching.length === 0) return;

    // If current visible week already has matching sessions, stay on this week
    const hasInCurrentWeek = matching.some(
      (s) => s.date >= weekStartKey && s.date <= weekEndKey,
    );
    if (hasInCurrentWeek) return;

    // Otherwise auto-jump to the nearest week that DOES have matching sessions
    const sortedDates = Array.from(new Set(matching.map((s) => s.date))).sort();
    const upcoming = sortedDates.find((d) => d >= weekStartKey);
    const targetDate = upcoming ?? sortedDates[sortedDates.length - 1];
    if (targetDate) {
      setAnchorDate(parseYmdToLocalDate(targetDate));
    }
  };

  const shiftWeek = (deltaWeeks: number) => {
    setAnchorDate((prev) => {
      const next = new Date(prev);
      next.setDate(prev.getDate() + deltaWeeks * 7);
      return next;
    });
  };

  const sortedSessionDates = useMemo(() => {
    const set = new Set<string>();
    for (const s of filteredSessions) {
      if (s.date) set.add(s.date);
    }
    return Array.from(set).sort();
  }, [filteredSessions]);

  const weekStartKey = weekInfo.days[0].dateKey;
  const weekEndKey = weekInfo.days[6].dateKey;

  const nextSessionDateAfterWeek = useMemo(
    () => sortedSessionDates.find((d) => d > weekEndKey) ?? null,
    [sortedSessionDates, weekEndKey],
  );

  const prevSessionDateBeforeWeek = useMemo(() => {
    for (let i = sortedSessionDates.length - 1; i >= 0; i--) {
      if (sortedSessionDates[i] < weekStartKey) return sortedSessionDates[i];
    }
    return null;
  }, [sortedSessionDates, weekStartKey]);

  const jumpToDateKey = (dateStr: string) => {
    setAnchorDate(parseYmdToLocalDate(dateStr));
  };

  const handleSelectSemester = (nextSem: string) => {
    updateManualSemester(nextSem);
    const semDates = allNonDeleted
      .filter((s) => s.semesterKey === nextSem && s.date)
      .map((s) => s.date)
      .sort();
    if (semDates.length > 0) {
      const todayKey = toLocalDateKey(new Date());
      const upcoming = semDates.find((d) => d >= todayKey);
      setAnchorDate(parseYmdToLocalDate(upcoming ?? semDates[0]));
    }
  };

  const handleExportIcs = () => {
    if (activeSessions.length === 0) return;
    const ics = exportScheduleToIcs(activeSessions, 'TKB OU');
    downloadTextFile('TKB-OU.ics', ics);
  };

  const courseColorMap = useMemo(() => {
    const codes = Array.from(new Set(activeSessions.map((s) => s.courseCode))).sort();
    const map = new Map<string, number>();
    codes.forEach((code, idx) => {
      map.set(code, idx % 6);
    });
    return map;
  }, [activeSessions]);

  const safePalette = useMemo(
    () => sanitizeTimetablePalette(timetablePalette),
    [timetablePalette],
  );

  const getSlotColorClass = (s: ClassSession): string => {
    const marker = sessionMarkers[s.id];
    if (marker) {
      return marker.kind === 'cancelled'
        ? 'ou-custom-slot opacity-60 border-dashed'
        : 'ou-custom-slot';
    }
    const idx = courseColorMap.get(s.courseCode) ?? 0;
    const isLab = /\.?PM[A-Z0-9]*/i.test(s.room);
    const customHex = resolveCustomSlotHex(safePalette, {
      isOnline: s.isOnline,
      isLab,
      courseIndex: idx,
      courseCode: s.courseCode,
    });
    if (customHex) return 'ou-custom-slot';
    if (isLab) return 'ou-slot-lab';
    if (s.isOnline) return 'ou-slot-online';
    return `ou-course-${idx}`;
  };

  const getSlotInlineStyle = (s: ClassSession) => {
    const marker = sessionMarkers[s.id];
    if (marker) {
      const meta = SESSION_MARKER_META[marker.kind];
      return {
        backgroundColor: meta.bgHex,
        border: `1.5px ${marker.kind === 'cancelled' ? 'dashed' : 'solid'} ${meta.borderHex}`,
        color: meta.textHex,
      };
    }
    const idx = courseColorMap.get(s.courseCode) ?? 0;
    const isLab = /\.?PM[A-Z0-9]*/i.test(s.room);
    const customHex = resolveCustomSlotHex(safePalette, {
      isOnline: s.isOnline,
      isLab,
      courseIndex: idx,
      courseCode: s.courseCode,
    });
    return buildCustomSlotStyle(customHex);
  };

  const upcomingExamsList = useMemo(
    () =>
      exams
        .filter((ex) => formatExamCountdown(ex, now).urgency !== 'past')
        .sort((a, b) => a.startAt.localeCompare(b.startAt)),
    [exams, now],
  );
  const pastExamsList = useMemo(
    () =>
      exams
        .filter((ex) => formatExamCountdown(ex, now).urgency === 'past')
        .sort((a, b) => b.startAt.localeCompare(a.startAt)),
    [exams, now],
  );
  const upcomingExamsCount = upcomingExamsList.length;

  const examsByDate = useMemo(() => {
    const map = new Map<string, ExamRecord[]>();
    for (const ex of exams) {
      const list = map.get(ex.examDate) ?? [];
      list.push(ex);
      map.set(ex.examDate, list);
    }
    return map;
  }, [exams]);

  const weekExams = useMemo(
    () => exams.filter((ex) => ex.examDate >= weekStartKey && ex.examDate <= weekEndKey),
    [exams, weekStartKey, weekEndKey],
  );

  const getOnlineLink = (courseCode: string) =>
    courseLinks[courseCode]?.trim() || defaultLmsUrl;

  const hasCustomOnlineLink = (courseCode: string) =>
    Boolean(courseLinks[courseCode]?.trim());

  const weekStartFull = `${weekInfo.days[0].shortDate}/${weekInfo.monday.getFullYear()}`;
  const sundayDate = new Date(weekInfo.monday);
  sundayDate.setDate(weekInfo.monday.getDate() + 6);
  const weekEndFull = `${weekInfo.days[6].shortDate}/${sundayDate.getFullYear()}`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            {sectionTab === 'official'
              ? 'Thời khóa biểu & Chuyên cần'
              : sectionTab === 'exams'
                ? 'Lịch thi & Đếm ngược (OU)'
                : 'Xếp lịch Đăng ký môn học'}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {sectionTab === 'planner'
              ? 'Nạp file Excel TKB Khoa / Môn học từ tienichsv.ou.edu.vn để tự động ghép lịch tối ưu, tránh trùng giờ & lưu phương án dự phòng.'
              : sectionTab === 'exams'
                ? 'Import file Excel "Xem lịch thi" từ tienichsv.ou.edu.vn để đếm ngược ngày thi & nhắc Push/Email trước giờ thi.'
                : activeSessions.length > 0
                  ? `${courseGroups.length} môn • ${activeSessions.length} buổi • Chạm vào buổi học bất kỳ để gắn nhãn Kiểm tra (Đỏ) / Thuyết trình / Báo cáo BTL.`
                  : 'Nhập file Excel .xlsx từ tienichsv.ou.edu.vn để lưu offline & đồng bộ Google Calendar.'}
          </p>
        </div>

        <div
          className={`grid ${
            sectionTab === 'exams'
              ? exams.length > 0
                ? 'grid-cols-2'
                : 'grid-cols-1'
              : sectionTab === 'official'
                ? activeSessions.length > 0
                  ? 'grid-cols-3'
                  : 'grid-cols-2'
                : 'grid-cols-1'
          } sm:flex sm:items-center gap-1.5 sm:gap-2 shrink-0`}
        >
          {sectionTab === 'exams' ? (
            <>
              {exams.length > 0 && (
                <button
                  type="button"
                  onClick={onClearExams}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-medium bg-slate-900 hover:bg-slate-800 text-rose-300 border border-slate-700/80 whitespace-nowrap shrink-0 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  Xóa hết
                </button>
              )}
              <button
                type="button"
                onClick={onOpenExamImport}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-semibold ou-exam-btn border border-transparent whitespace-nowrap shrink-0 transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Nhập Lịch thi</span>
                <span className="hidden sm:inline">Nhập Lịch thi .xlsx</span>
              </button>
            </>
          ) : (
            <>
              {(() => {
                const isPlannerScope = sectionTab === 'planner';
                const btnPalette = isPlannerScope ? plannerPalette : safePalette;
                const dotColors =
                  btnPalette.mode === 'default'
                    ? ['#3B82F6', '#F43F5E', '#14B8A6']
                    : btnPalette.courses.slice(0, 3);
                return (
                  <button
                    type="button"
                    onClick={() =>
                      setPaletteModalScope(isPlannerScope ? 'planner' : 'official')
                    }
                    className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/80 whitespace-nowrap shrink-0 transition cursor-pointer"
                    title={
                      isPlannerScope
                        ? 'Tùy chỉnh bảng màu riêng cho Xếp ĐKMH (độc lập với TKB chính)'
                        : 'Tùy chỉnh bảng màu Thời khóa biểu chính'
                    }
                  >
                    <Palette className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>{isPlannerScope ? 'Màu ĐKMH' : 'Bảng màu'}</span>
                    <span className="hidden sm:inline-flex items-center gap-0.5 ml-0.5">
                      {dotColors.map((hex, i) => (
                        <span
                          key={`dot-${i}`}
                          className="w-2.5 h-2.5 rounded-full border border-slate-600/60"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })()}

              {sectionTab === 'official' && (
                <>
                  {activeSessions.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportIcs}
                      className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/80 whitespace-nowrap shrink-0 transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Xuất .ics</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenImport}
                    className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2 rounded-xl text-[11.5px] sm:text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white border border-transparent whitespace-nowrap shrink-0 transition cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                    <span className="sm:hidden">Import TKB</span>
                    <span className="hidden sm:inline">Import TKB .xlsx</span>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Top-Level 3-Way Switcher: Official TKB | Exam Countdown | Course Planner */}
      <div className="grid grid-cols-3 gap-1 sm:gap-1.5 p-1 sm:p-1.5 rounded-2xl bg-slate-900/80 border border-slate-800">
        <button
          type="button"
          onClick={() => setSectionTab('official')}
          className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
            sectionTab === 'official'
              ? 'bg-sky-600 text-white shadow'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Calendar className="hidden sm:block w-4 h-4 shrink-0" />
          <span>TKB chính</span>
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('exams')}
          className={`inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
            sectionTab === 'exams'
              ? 'ou-exam-btn shadow'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <CalendarClock className="hidden sm:block w-4 h-4 shrink-0" />
          <span>Lịch thi</span>
          {upcomingExamsCount > 0 && (
            <span
              className={`ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold leading-none ${
                sectionTab === 'exams'
                  ? 'bg-white/25 text-white'
                  : 'bg-[#b34c58]/15 ou-exam-accent'
              }`}
            >
              {upcomingExamsCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('planner')}
          className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-[11.5px] sm:text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
            sectionTab === 'planner'
              ? 'bg-sky-600 text-white shadow'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Sparkles className="hidden sm:block w-4 h-4 shrink-0" />
          <span>Xếp ĐKMH</span>
        </button>
      </div>

      {sectionTab === 'planner' ? (
        <CoursePlannerPanel
          grades={grades}
          campusPreset={campusPreset}
          customHours={customHours}
          customCampuses={customCampuses}
          timetablePalette={plannerPalette}
          onPlannerDirty={onPlannerDirty}
        />
      ) : sectionTab === 'exams' ? (
        /* SUB-TAB: EXAM SCHEDULE & COUNTDOWN */
        <div className="space-y-4">
          {exams.length === 0 ? (
            <div className="p-10 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-3">
              <CalendarClock className="w-10 h-10 ou-exam-accent mx-auto opacity-80" />
              <div className="text-base font-bold text-white">Chưa có dữ liệu lịch thi</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                Xuất file Excel từ <code className="text-slate-200">tienichsv.ou.edu.vn</code> →{' '}
                <strong>Xem lịch thi</strong> → <strong>Xuất Excel</strong> rồi nạp lên đây. OUMate sẽ tự đếm ngược ngày thi trên Trang chủ, Chuông Thông báo &amp; tạo nhắc Push/Email trước giờ thi!
              </p>
              <button
                type="button"
                onClick={onOpenExamImport}
                className="inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold ou-exam-btn whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                Import file Lịch thi (.xlsx)
              </button>
            </div>
          ) : (() => {
            const renderExamCard = (ex: ExamRecord) => {
              const cd = formatExamCountdown(ex, now);
              const [y, m, d] = ex.examDate.split('-');
              const isPast = cd.urgency === 'past';
              const badgeCls =
                cd.urgency === 'today'
                  ? 'ou-exam-btn'
                  : cd.urgency === 'soon'
                    ? 'ou-exam-badge'
                    : cd.urgency === 'past'
                      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/35'
                      : 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/35';

              return (
                <div
                  key={ex.id}
                  className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                    isPast
                      ? 'bg-slate-900/40 border-slate-800/70 opacity-80'
                      : cd.urgency === 'today' || cd.urgency === 'soon'
                        ? 'ou-exam-card-urgent'
                        : 'ou-exam-card'
                  }`}
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${badgeCls}`}
                      >
                        {isPast && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                        {isPast ? 'Đã hoàn thành' : cd.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-slate-800 text-slate-200 whitespace-nowrap">
                        {ex.courseCode}
                      </span>
                      {ex.examType && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] ou-exam-badge font-medium whitespace-nowrap">
                          {ex.examType}
                        </span>
                      )}
                      {ex.isBanned && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ou-exam-btn whitespace-nowrap">
                          <AlertTriangle className="w-3 h-3 shrink-0" /> Cấm thi
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                      {ex.courseName}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1 text-slate-200 font-semibold">
                        <Building2 className="w-3.5 h-3.5 ou-exam-accent" />
                        Phòng {ex.room || 'Chưa xếp'}
                      </span>
                      {ex.groupCode && <span>Nhóm: {ex.groupCode}</span>}
                      {ex.startPeriod && <span>Tiết bắt đầu: {ex.startPeriod}</span>}
                      {ex.seatCount && <span>Sĩ số: {ex.seatCount}</span>}
                    </div>

                    {ex.location && (
                      <div className="text-[11px] text-slate-400 flex items-start gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                        <span>{ex.location}</span>
                      </div>
                    )}
                    {ex.note && (
                      <div className="text-[11px] text-amber-300">Ghi chú: {ex.note}</div>
                    )}
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 border-t sm:border-t-0 pt-2.5 sm:pt-0 border-slate-800/70">
                    <div className="sm:text-right font-mono">
                      <div className="text-sm sm:text-base font-extrabold ou-exam-accent">
                        {d}/{m}/{y}
                      </div>
                      <div className="text-xs font-bold text-white">
                        Bắt đầu: {ex.startTime}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteExam(ex.id)}
                      title="Xóa lịch thi này"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            };

            const pastExpanded = upcomingExamsList.length === 0 || showPastExams;

            return (
              <div className="space-y-4">
                {/* Upcoming exams always stay open on top */}
                {upcomingExamsList.length > 0 ? (
                  <div className="space-y-3">
                    {upcomingExamsList.map(renderExamCard)}
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white">
                        Bạn đã hoàn thành tất cả các môn thi!
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5">
                        Sang học kỳ mới, bạn chỉ cần nhập file Excel Lịch thi mới, các môn cũ bên dưới sẽ tự thu gọn gọn gàng.
                      </p>
                    </div>
                  </div>
                )}

                {/* Past / Previous-semester exams auto-collapse underneath */}
                {pastExamsList.length > 0 && (
                  <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden">
                    <div className="px-4 py-3 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowPastExams((v) => !v)}
                        className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="text-xs sm:text-sm font-bold text-slate-200 truncate">
                          Lịch thi đã hoàn thành / Kỳ trước ({pastExamsList.length} môn)
                        </span>
                        {upcomingExamsList.length > 0 &&
                          (pastExpanded ? (
                            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                          ))}
                      </button>

                      <button
                        type="button"
                        onClick={onClearPastExams}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-950 hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 border border-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3 shrink-0" />
                        Dọn lịch cũ
                      </button>
                    </div>

                    {pastExpanded && (
                      <div className="px-3 pb-3 pt-1 border-t border-slate-800/80 space-y-2.5">
                        {pastExamsList.map(renderExamCard)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      ) : (
        <>
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 p-3 rounded-2xl bg-slate-900/70 border border-slate-800">
        <div className="w-full sm:w-auto grid grid-cols-3 sm:flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => handleChangeViewMode('grid')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-[11.5px] sm:text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            Lưới tuần
          </button>
          <button
            type="button"
            onClick={() => handleChangeViewMode('cards')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-[11.5px] sm:text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              viewMode === 'cards'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <List className="w-3.5 h-3.5 shrink-0" />
            Theo ngày
          </button>
          <button
            type="button"
            onClick={() => handleChangeViewMode('courses')}
            className={`inline-flex items-center justify-center px-2 sm:px-3 py-1.5 rounded-lg text-[11.5px] sm:text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              viewMode === 'courses'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Theo môn ({filteredCourseGroups.length})
          </button>
        </div>

        <div className="w-full lg:w-auto flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
          <div className="flex items-center justify-between sm:justify-start gap-2">
            {availableSemesters.length > 0 && (
              <select
                value={effectiveSemester}
                onChange={(e) => handleSelectSemester(e.target.value)}
                aria-label="Chọn học kỳ"
                className="flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                {availableSemesters.map((sem) => (
                  <option key={sem} value={sem}>
                    {formatSemesterLabel(sem)}
                  </option>
                ))}
              </select>
            )}

            {viewMode === 'grid' && (
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300 whitespace-nowrap shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEvening}
                  onChange={(e) => setShowEvening(e.target.checked)}
                  className="rounded accent-sky-600"
                />
                <span>TKB tối</span>
              </label>
            )}
          </div>

          <div className="grid grid-cols-3 sm:flex items-center gap-1">
            {(['all', 'offline', 'online'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleModeFilterChange(m)}
                className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-[11.5px] sm:text-xs font-medium text-center transition cursor-pointer whitespace-nowrap ${
                  modeFilter === m
                    ? 'bg-slate-800 text-sky-300 ring-1 ring-sky-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m === 'all'
                  ? `Tất cả (${activeSessions.length})`
                  : m === 'online'
                    ? `Online (${onlineTotalCount})`
                    : `Tại phòng (${offlineTotalCount})`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {activeSessions.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-3">
          <Calendar className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="text-base font-semibold text-slate-200">
            Chưa có dữ liệu thời khóa biểu
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Chọn file Excel TKB tải từ cổng sinh viên OU (hỗ trợ cả khung giờ Nhà Bè &amp; 283 Lý Thường Kiệt, tự lọc bỏ dòng BHYT).
          </p>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Import file TKB (.xlsx)
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        /* VIEW 1: AUTHENTIC OU WEEKLY TIMETABLE MATRIX */
        <div className="space-y-3">
          {/* Week Banner + Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => shiftWeek(-1)}
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                aria-label="Tuần trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm font-bold text-white whitespace-nowrap">
                <span className="sm:hidden">
                  {weekInfo.days[0].shortDate} – {weekEndFull}
                </span>
                <span className="hidden sm:inline">
                  Tuần [từ {weekStartFull} đến {weekEndFull}]
                </span>
              </div>
              <button
                type="button"
                onClick={() => shiftWeek(1)}
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                aria-label="Tuần sau"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(new Date())}
                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-sky-400 hover:bg-sky-500/10 cursor-pointer whitespace-nowrap shrink-0"
              >
                Hôm nay
              </button>
              {weekSessionCount === 0 && nextSessionDateAfterWeek && (
                <button
                  type="button"
                  onClick={() => jumpToDateKey(nextSessionDateAfterWeek)}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                >
                  Tuần có lịch tiếp →
                </button>
              )}
              {weekSessionCount === 0 && !nextSessionDateAfterWeek && prevSessionDateBeforeWeek && (
                <>
                  <span className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-medium text-slate-400">
                    Hết lịch học kỳ này
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpToDateKey(prevSessionDateBeforeWeek)}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-sky-400 hover:bg-sky-500/10 cursor-pointer"
                  >
                    ← Về tuần cuối có lịch
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-400">
              {safePalette.mode === 'default' &&
              Object.keys(safePalette.perCourse ?? {}).length === 0 ? (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded ou-course-0 inline-block" />
                    Lý thuyết
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded ou-slot-lab inline-block" />
                    Thực hành / Lab
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded ou-slot-online inline-block" />
                    Online
                  </span>
                </>
              ) : (
                <>
                  {courseGroups.map((c) => {
                    const idx = courseColorMap.get(c.courseCode) ?? 0;
                    const customHex = resolveCustomSlotHex(safePalette, {
                      courseIndex: idx,
                      courseCode: c.courseCode,
                    });
                    return (
                      <span key={c.courseCode} className="inline-flex items-center gap-1.5">
                        <span
                          style={buildCustomSlotStyle(customHex)}
                          className={`w-3 h-3 rounded ${customHex ? '' : `ou-course-${idx}`} inline-block`}
                        />
                        <span className="font-mono">{c.courseCode}</span>
                      </span>
                    );
                  })}
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      style={buildCustomSlotStyle(
                        resolveCustomSlotHex(safePalette, { isLab: true, courseIndex: 0 }),
                      )}
                      className={`w-3 h-3 rounded ${safePalette.mode === 'custom' ? '' : 'ou-slot-lab'} inline-block`}
                    />{' '}
                    Thực hành / Lab
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      style={buildCustomSlotStyle(
                        resolveCustomSlotHex(safePalette, { isOnline: true, courseIndex: 0 }),
                      )}
                      className={`w-3 h-3 rounded ${safePalette.mode === 'custom' ? '' : 'ou-slot-online'} inline-block`}
                    />{' '}
                    Online
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Exams occurring during this visible week */}
          {weekExams.length > 0 && (() => {
            const allPast = weekExams.every(
              (ex) => formatExamCountdown(ex, now).urgency === 'past',
            );
            return (
              <div
                className={`p-3 rounded-2xl border flex flex-wrap items-center gap-2 text-xs ${
                  allPast
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : 'ou-exam-surface'
                }`}
              >
                <span
                  className={`inline-flex items-center gap-1.5 font-bold shrink-0 ${
                    allPast ? 'text-emerald-300' : 'ou-exam-accent'
                  }`}
                >
                  {allPast ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <CalendarClock className="w-4 h-4 shrink-0" />
                  )}
                  Lịch thi tuần này:
                </span>
                {weekExams.map((ex) => {
                  const [, m, d] = ex.examDate.split('-');
                  const isPast = formatExamCountdown(ex, now).urgency === 'past';
                  return (
                    <span
                      key={ex.id}
                      className={`inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold text-[11px] ${
                        isPast
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'ou-exam-badge'
                      }`}
                    >
                      {isPast && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                      <span>
                        {d}/{m} {ex.startTime} • {ex.courseName}
                        {ex.room ? ` (${ex.room})` : ''}
                      </span>
                      {isPast && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 text-[10px] font-bold leading-none">
                          Đã hoàn thành
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            );
          })()}

          {/* QA07: Mobile horizontal swipe cue + prioritize today's column */}
          <div className="sm:hidden flex items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
            <span>Vuốt ngang bảng để xem Thứ 2 – Chủ Nhật</span>
            <button
              type="button"
              onClick={() => handleChangeViewMode('cards')}
              className="text-sky-400 font-semibold hover:underline shrink-0 cursor-pointer"
            >
              Xem Theo ngày
            </button>
          </div>

          {/* OU Timetable Grid Table */}
          <div
            ref={tkbGridScrollRef}
            className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-x-auto overflow-y-hidden ou-table-scroll max-md:snap-x max-md:snap-proximity scroll-pl-12 shadow-sm"
          >
            <table className="w-full min-w-[820px] border-collapse table-fixed text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/70">
                  <th className="w-12 py-2.5 px-1 text-center font-bold text-slate-400 border-r border-slate-800 sticky left-0 z-20 bg-slate-950 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.28)]">
                    <button
                      type="button"
                      onClick={() => shiftWeek(-1)}
                      className="p-1 rounded hover:bg-slate-800 cursor-pointer"
                      aria-label="Tuần trước"
                    >
                      <ChevronLeft className="w-4 h-4 mx-auto" />
                    </button>
                  </th>
                  {weekInfo.days.map((day) => (
                    <th
                      key={day.dateKey}
                      ref={day.isToday ? tkbTodayColRef : undefined}
                      className={`py-2.5 px-1.5 text-center border-r border-slate-800 max-md:snap-start ${
                        day.isToday ? 'bg-sky-500/15 text-sky-300' : 'text-slate-200'
                      }`}
                    >
                      <div className="font-bold whitespace-nowrap">
                        {day.dayOfWeek === 8 ? 'Chủ Nhật' : `Thứ ${day.dayOfWeek}`}
                      </div>
                      <div className="text-[11px] font-normal text-slate-400">
                        ({day.shortDate})
                      </div>
                    </th>
                  ))}
                  <th className="w-12 py-2.5 px-1 text-center font-bold text-slate-400">
                    <button
                      type="button"
                      onClick={() => shiftWeek(1)}
                      className="p-1 rounded hover:bg-slate-800 cursor-pointer"
                      aria-label="Tuần sau"
                    >
                      <ChevronRight className="w-4 h-4 mx-auto" />
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody>
                {periodNumbers.map((period) => (
                  <tr
                    key={period}
                    className={`border-b border-slate-800/70 ${
                      period === 6 ? 'bg-slate-950/40' : ''
                    }`}
                  >
                    {/* Left Period Label (OU Blue style) */}
                    <td className="ou-period-cell h-11 bg-sky-600 text-white font-semibold text-center px-1 border-r border-slate-800/60 select-none text-[11px] whitespace-nowrap sticky left-0 z-10 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.28)]">
                      Tiết {period}
                    </td>

                    {/* 7 Day Columns */}
                    {weekInfo.days.map((day) => {
                      const key = `${day.dateKey}|${period}`;
                      const cell = gridOccupancy.get(key);

                      if (cell?.type === 'covered') {
                        return null;
                      }

                      if (!cell) {
                        return (
                          <td
                            key={key}
                            className={`h-11 border-r border-slate-800/50 ${
                              day.isToday ? 'bg-sky-500/[0.04]' : ''
                            }`}
                          />
                        );
                      }

                      return (
                        <td
                          key={key}
                          rowSpan={cell.rowSpan}
                          className={`p-1 align-top border-r border-slate-800/50 ${
                            day.isToday ? 'bg-sky-500/[0.04]' : ''
                          }`}
                        >
                          <div
                            style={{ minHeight: `${cell.rowSpan * 44 - 10}px` }}
                            className="flex flex-col gap-1"
                          >
                            {cell.sessions.map((s) => {
                              const marker = sessionMarkers[s.id];
                              const markerMeta = marker ? SESSION_MARKER_META[marker.kind] : null;
                              const slotClass = getSlotColorClass(s);
                              const onlineUrl = getOnlineLink(s.courseCode);
                              const customSet = hasCustomOnlineLink(s.courseCode);
                              const isLab = /\.?PM[A-Z0-9]*/i.test(s.room);

                              return (
                                <div
                                  key={s.id}
                                  role="button"
                                  tabIndex={0}
                                  style={getSlotInlineStyle(s)}
                                  onClick={() => setMarkingSession(s)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      setMarkingSession(s);
                                    }
                                  }}
                                  aria-label={`Đánh dấu buổi học ${s.courseName} (${s.courseCode})`}
                                  title="Chạm để đánh dấu Kiểm tra / Thuyết trình / Báo cáo BTL"
                                  className={`flex-1 rounded-lg p-1.5 sm:p-2 flex flex-col justify-between gap-1 text-[11px] leading-tight overflow-hidden cursor-pointer hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 transition ${slotClass}`}
                                >
                                  <div className="space-y-0.5 min-w-0">
                                    {markerMeta && (
                                      <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-extrabold bg-black/25 text-white mb-0.5">
                                        <Flag className="w-2.5 h-2.5 shrink-0" />
                                        {markerMeta.shortBadge}
                                      </div>
                                    )}
                                    <div className="flex items-start justify-between gap-1">
                                      <div
                                        className={`font-bold text-slate-100 line-clamp-2 ${
                                          marker?.kind === 'cancelled' ? 'line-through' : ''
                                        }`}
                                      >
                                        {s.courseName}{' '}
                                        <span className="font-mono font-semibold opacity-80">
                                          ({s.courseCode})
                                        </span>
                                      </div>
                                      {isLab && !s.isOnline && !markerMeta && (
                                        <span className="px-1 py-0.5 rounded text-[9px] font-bold bg-slate-900/70 text-slate-200 shrink-0">
                                          LAB
                                        </span>
                                      )}
                                    </div>
                                    {marker?.note && (
                                      <div className="text-[10px] font-medium bg-black/20 px-1.5 py-0.5 rounded line-clamp-2">
                                        {marker.note}
                                      </div>
                                    )}
                                    {s.groupCode && (
                                      <div className="text-slate-300 truncate">
                                        <span className="font-semibold">Nhóm:</span> {s.groupCode}
                                      </div>
                                    )}
                                    <div className="text-slate-200 break-words">
                                      <span className="font-semibold">Phòng:</span>{' '}
                                      <span className="font-semibold">
                                        {s.room}
                                      </span>
                                    </div>
                                    {s.lecturer && (
                                      <div className="text-slate-300 truncate">
                                        <span className="font-semibold">GV:</span> {s.lecturer}
                                      </div>
                                    )}
                                    <div className="inline-flex items-center gap-1 font-mono font-semibold text-[10px] tracking-tight text-slate-200 pt-0.5 whitespace-nowrap">
                                      <Clock className="w-2.5 h-2.5 shrink-0" />
                                      <span>
                                        {formatTimeHHMM(s.startAt)}–{formatTimeHHMM(s.endAt)}
                                      </span>
                                    </div>
                                  </div>

                                  {s.isOnline && (
                                    <div
                                      onClick={(e) => e.stopPropagation()}
                                      className="flex items-center gap-1 pt-1.5 mt-0.5 border-t border-slate-500/30 min-w-0"
                                    >
                                      <a
                                        href={onlineUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="ou-online-btn flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-md text-[10px] font-bold bg-slate-900 hover:opacity-90 text-white whitespace-nowrap transition overflow-hidden"
                                      >
                                        <span className="truncate">{customSet ? 'Online' : 'LMS'}</span>
                                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onEditCourseLink(s.courseCode, s.courseName)
                                        }
                                        title="Gắn / sửa link Meet, Zoom, Teams"
                                        className="ou-online-edit p-1 rounded-md bg-slate-900/70 hover:opacity-80 text-slate-200 border border-slate-700/60 cursor-pointer shrink-0"
                                      >
                                        <Pencil className="w-2.5 h-2.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      );
                    })}

                    {/* Right Time Column (OU Blue style, matches selected Campus Preset!) */}
                    <td className="ou-period-cell h-11 bg-sky-600 text-white font-mono font-semibold text-center px-1 select-none text-[11px] whitespace-nowrap">
                      {periodStartLabels[period]}
                    </td>
                  </tr>
                ))}
              </tbody>

              <tfoot>
                <tr className="border-t border-slate-800 bg-slate-950/70">
                  <th className="py-2 text-center text-slate-400 border-r border-slate-800 sticky left-0 z-20 bg-slate-950 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.28)]">
                    <button
                      type="button"
                      onClick={() => shiftWeek(-1)}
                      className="p-1 rounded hover:bg-slate-800 cursor-pointer"
                      aria-label="Tuần trước"
                    >
                      <ChevronLeft className="w-4 h-4 mx-auto" />
                    </button>
                  </th>
                  {weekInfo.days.map((day) => (
                    <th
                      key={`foot-${day.dateKey}`}
                      className={`py-2 px-1 text-center border-r border-slate-800 text-[11px] ${
                        day.isToday ? 'text-sky-400 font-bold' : 'text-slate-400 font-medium'
                      }`}
                    >
                      {day.dayOfWeek === 8 ? 'Chủ Nhật' : `Thứ ${day.dayOfWeek}`} ({day.shortDate})
                    </th>
                  ))}
                  <th className="py-2 text-center text-slate-400">
                    <button
                      type="button"
                      onClick={() => shiftWeek(1)}
                      className="p-1 rounded hover:bg-slate-800 cursor-pointer"
                      aria-label="Tuần sau"
                    >
                      <ChevronRight className="w-4 h-4 mx-auto" />
                    </button>
                  </th>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : viewMode === 'cards' ? (
        /* VIEW 2: COMPACT DAILY CARDS (MOBILE-FRIENDLY) */
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftWeek(-1)}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Tuần trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="text-center">
              <div className="text-sm font-bold text-white">
                {weekStartFull} – {weekEndFull}
              </div>
              <div className="flex items-center justify-center gap-2 mt-0.5">
                <button
                  type="button"
                  onClick={() => setAnchorDate(new Date())}
                  className="text-[11px] font-medium text-sky-400 hover:underline cursor-pointer"
                >
                  Về tuần này
                </button>
                {weekSessionCount === 0 && nextSessionDateAfterWeek && (
                  <>
                    <span className="text-slate-600">•</span>
                    <button
                      type="button"
                      onClick={() => jumpToDateKey(nextSessionDateAfterWeek)}
                      className="text-[11px] font-medium text-emerald-400 hover:underline cursor-pointer"
                    >
                      Tuần có lịch tiếp →
                    </button>
                  </>
                )}
                {weekSessionCount === 0 && !nextSessionDateAfterWeek && prevSessionDateBeforeWeek && (
                  <>
                    <span className="text-slate-600">•</span>
                    <span className="text-[11px] text-slate-400">Hết lịch kỳ này</span>
                    <span className="text-slate-600">•</span>
                    <button
                      type="button"
                      onClick={() => jumpToDateKey(prevSessionDateBeforeWeek)}
                      className="text-[11px] font-medium text-sky-400 hover:underline cursor-pointer"
                    >
                      ← Về tuần cuối
                    </button>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => shiftWeek(1)}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Tuần sau"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {weekInfo.days.map((day) => {
              const daySessions = sessionsByDate.get(day.dateKey) ?? [];
              const dayExams = examsByDate.get(day.dateKey) ?? [];
              return (
                <div
                  key={day.dateKey}
                  className={`rounded-2xl border p-3.5 ${
                    day.isToday
                      ? 'bg-sky-950/20 border-sky-500/40'
                      : 'bg-slate-900/60 border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-800/70">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                          day.isToday
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {day.label}
                      </span>
                      <span className="text-xs font-medium text-slate-300">
                        {day.shortDate}
                      </span>
                      {day.isToday && (
                        <span className="text-[11px] font-semibold text-sky-400">
                          Hôm nay
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {daySessions.length} buổi{dayExams.length > 0 ? ` • ${dayExams.length} thi` : ''}
                    </span>
                  </div>

                  {daySessions.length === 0 && dayExams.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">Trống lịch</p>
                  ) : (
                    <div className="space-y-2.5">
                      {dayExams.map((ex) => (
                        <div
                          key={ex.id}
                          className="p-3 rounded-xl border border-l-4 ou-exam-surface border-l-[#b35c67] space-y-1 shadow-sm"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="px-1.5 py-0.5 rounded ou-exam-badge font-bold">
                              THI CUỐI KỲ • {ex.courseCode}
                            </span>
                            <span className="font-mono font-bold ou-exam-accent">{ex.startTime}</span>
                          </div>
                          <div className="font-bold text-sm text-white">{ex.courseName}</div>
                          <div className="text-[11px] text-slate-300">
                            Phòng thi: <strong className="text-white">{ex.room || '—'}</strong>
                            {ex.groupCode ? ` • Nhóm ${ex.groupCode}` : ''}
                          </div>
                        </div>
                      ))}

                      {daySessions.map((s) => {
                        const marker = sessionMarkers[s.id];
                        const markerMeta = marker ? SESSION_MARKER_META[marker.kind] : null;
                        const courseIdx = courseColorMap.get(s.courseCode) ?? 0;
                        const isLab = /\.?PM[A-Z0-9]*/i.test(s.room);
                        const cardAccentHex = resolveCustomSlotHex(safePalette, {
                          isOnline: s.isOnline,
                          isLab,
                          courseIndex: courseIdx,
                          courseCode: s.courseCode,
                        });
                        return (
                        <div
                          key={s.id}
                          style={
                            markerMeta
                              ? {
                                  borderColor: markerMeta.borderHex,
                                  backgroundColor:
                                    marker.kind === 'cancelled'
                                      ? undefined
                                      : `${markerMeta.bgHex}22`,
                                }
                              : cardAccentHex
                                ? {
                                    borderLeftWidth: '4px',
                                    borderLeftColor: cardAccentHex,
                                  }
                                : undefined
                          }
                          className={`p-3 rounded-xl bg-slate-950/90 border border-slate-800/80 space-y-2 ${
                            marker?.kind === 'cancelled' ? 'opacity-65 border-dashed' : ''
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {markerMeta && (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold"
                                  style={{
                                    backgroundColor: markerMeta.bgHex,
                                    color: markerMeta.textHex,
                                  }}
                                >
                                  <Flag className="w-3 h-3" />
                                  {markerMeta.shortBadge}
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                  s.isOnline
                                    ? 'bg-cyan-500/15 text-cyan-300'
                                    : 'bg-emerald-500/15 text-emerald-300'
                                }`}
                              >
                                {s.isOnline ? (
                                  <Wifi className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Building2 className="w-3 h-3 shrink-0" />
                                )}
                                {s.isOnline ? `ONLINE • ${s.room}` : formatRoomDisplay(s.room, false)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold text-sky-300 whitespace-nowrap">
                                {formatTimeHHMM(s.startAt)} – {formatTimeHHMM(s.endAt)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setMarkingSession(s)}
                                title="Gắn nhãn Kiểm tra / Thuyết trình / Báo cáo BTL"
                                className={`p-1 rounded-lg border transition cursor-pointer ${
                                  markerMeta
                                    ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                                }`}
                              >
                                <Flag className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          <div
                            className={`font-semibold text-sm text-white ${
                              marker?.kind === 'cancelled' ? 'line-through' : ''
                            }`}
                          >
                            {s.courseName}
                          </div>

                          {marker?.note && (
                            <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2.5 py-1.5 rounded-lg">
                              Ghi chú buổi học: {marker.note}
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                            <span className="min-w-0 leading-snug">
                              {s.courseCode} • Nhóm {s.groupCode || '—'} • Tiết {s.startPeriod}–
                              {s.startPeriod + s.periodCount - 1} • GV: {s.lecturer || '—'}
                            </span>
                            {s.gcalSyncStatus === 'synced' ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400 whitespace-nowrap shrink-0">
                                <CheckCircle2 className="w-3 h-3 shrink-0" /> GCal
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-500 whitespace-nowrap shrink-0">
                                <Clock className="w-3 h-3 shrink-0" /> Chờ GCal
                              </span>
                            )}
                          </div>

                          {s.isOnline && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <a
                                href={getOnlineLink(s.courseCode)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white whitespace-nowrap shrink-0"
                              >
                                <Wifi className="w-3.5 h-3.5 shrink-0" />
                                {hasCustomOnlineLink(s.courseCode)
                                  ? 'Vào lớp Online'
                                  : 'Mở LMS lớp học'}
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                              <button
                                type="button"
                                onClick={() => onEditCourseLink(s.courseCode, s.courseName)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Link2 className="w-3.5 h-3.5 shrink-0" />
                                {hasCustomOnlineLink(s.courseCode) ? 'Sửa link' : 'Gắn link Meet'}
                              </button>
                            </div>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* VIEW 3: COURSES OVERVIEW (filtered by Tất cả / Tại phòng / Online) */
        <div className="space-y-3">
          {filteredCourseGroups.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900/60 border border-dashed border-slate-800 text-center space-y-2">
              <p className="text-sm text-slate-300 font-medium">
                {modeFilter === 'online'
                  ? 'Học kỳ này không có buổi học Online nào.'
                  : 'Học kỳ này không có buổi học Tại phòng nào.'}
              </p>
              <button
                type="button"
                onClick={() => handleModeFilterChange('all')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
              >
                Xem tất cả ({activeSessions.length} buổi)
              </button>
            </div>
          ) : (
            filteredCourseGroups.map((course) => {
            const sorted = [...course.sessions].sort((a, b) =>
              a.date.localeCompare(b.date),
            );
            const onlineCnt = sorted.filter((s) => s.isOnline).length;
            const offlineCnt = sorted.length - onlineCnt;
            const hasLink = hasCustomOnlineLink(course.courseCode);

            const fullCourseTotal =
              courseGroups.find((g) => g.courseCode === course.courseCode)?.sessions.length ??
              sorted.length;
            const attKey = makeAttendanceKey(effectiveSemester, course.courseCode);
            const absentCount = attendanceMap[attKey]?.absentCount ?? 0;
            const att = computeAttendanceStatus(absentCount, fullCourseTotal);
            const attBarPct = Math.min(100, Math.round((att.absentPercent / 30) * 100));
            const courseIdx = courseColorMap.get(course.courseCode) ?? 0;
            const courseAccentHex = resolveCustomSlotHex(safePalette, {
              courseIndex: courseIdx,
              courseCode: course.courseCode,
            });

            return (
              <div
                key={course.courseCode}
                style={
                  courseAccentHex
                    ? { borderLeftWidth: '4px', borderLeftColor: courseAccentHex }
                    : undefined
                }
                className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-mono text-sky-400">
                      {course.courseCode} • {course.className} • {course.credits} TC
                    </span>
                    <h3 className="text-base font-bold text-white mt-0.5">
                      {course.courseName}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Giảng viên: {course.lecturer || 'Đang cập nhật'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {onlineCnt > 0 && (
                      <>
                        <a
                          href={getOnlineLink(course.courseCode)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold whitespace-nowrap shrink-0"
                        >
                          <Wifi className="w-3.5 h-3.5 shrink-0" />
                          {hasLink ? 'Vào Online' : 'Mở LMS'}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            onEditCourseLink(course.courseCode, course.courseName)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5 shrink-0" />
                          {hasLink ? 'Sửa link' : 'Gắn link Online'}
                        </button>
                      </>
                    )}
                    {offlineCnt > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-medium whitespace-nowrap shrink-0">
                        {offlineCnt} Tại phòng
                      </span>
                    )}
                  </div>
                </div>

                {/* OU 30% Attendance Tracker Bar */}
                <div
                  className={`p-3 rounded-xl border space-y-2 ${
                    att.status === 'danger'
                      ? 'bg-rose-500/12 border-rose-500/40'
                      : att.status === 'warning'
                        ? 'bg-amber-500/10 border-amber-500/35'
                        : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-200">
                        Chuyên cần (cấm thi &gt; 30%):{' '}
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          att.status === 'danger'
                            ? 'text-rose-300'
                            : att.status === 'warning'
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                        }`}
                      >
                        Vắng {att.absentCount}/{att.totalSessions} buổi ({att.absentPercent}%)
                      </span>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          att.status === 'danger'
                            ? 'text-rose-300 font-semibold'
                            : att.status === 'warning'
                              ? 'text-amber-300'
                              : 'text-slate-400'
                        }`}
                      >
                        {att.summaryText}
                      </div>
                    </div>

                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={absentCount <= 0}
                        onClick={() =>
                          onUpdateAttendance(
                            effectiveSemester,
                            course.courseCode,
                            Math.max(0, absentCount - 1),
                          )
                        }
                        aria-label={`Giảm số buổi vắng ${course.courseName}`}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="min-w-[28px] text-center font-mono text-xs font-bold text-white">
                        {absentCount}
                      </span>
                      <button
                        type="button"
                        disabled={absentCount >= fullCourseTotal}
                        onClick={() =>
                          onUpdateAttendance(
                            effectiveSemester,
                            course.courseCode,
                            Math.min(fullCourseTotal, absentCount + 1),
                          )
                        }
                        aria-label={`Tăng số buổi vắng ${course.courseName}`}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                    <div
                      style={{ width: `${attBarPct}%` }}
                      className={`h-full rounded-full transition-all ${
                        att.status === 'danger'
                          ? 'bg-rose-500'
                          : att.status === 'warning'
                            ? 'bg-amber-400'
                            : 'bg-emerald-500'
                      }`}
                    />
                  </div>
                </div>

                {/* Compact Inline Course Note (0 extra nav tabs, auto-detects clickable links) */}
                {(() => {
                  const normCode = normalizeCourseNoteCode(course.courseCode);
                  const savedNote = courseNotes[normCode]?.text ?? '';
                  const isEditingThisNote = editingNoteCourse === normCode;
                  const detectedLinks = extractUrlsFromText(savedNote);

                  if (isEditingThisNote) {
                    return (
                      <div className="p-3 rounded-xl bg-slate-950 border border-sky-500/40 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white inline-flex items-center gap-1.5">
                            <StickyNote className="w-3.5 h-3.5 text-sky-400" />
                            Ghi chú môn {course.courseCode}
                          </span>
                          <span className="text-[10.5px] text-slate-500">
                            {courseNoteDraft.length}/600
                          </span>
                        </div>
                        <textarea
                          rows={3}
                          maxLength={600}
                          value={courseNoteDraft}
                          onChange={(e) => setCourseNoteDraft(e.target.value)}
                          placeholder="VD: Tỉ lệ điểm 40-60 • Link nhóm Zalo: https://zalo.me/... • Mật khẩu LMS: ..."
                          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 resize-y"
                        />
                        <div className="flex items-center justify-between gap-2">
                          {savedNote ? (
                            <button
                              type="button"
                              onClick={() => {
                                onSaveCourseNote(course.courseCode, '');
                                setEditingNoteCourse(null);
                                setCourseNoteDraft('');
                              }}
                              className="text-xs font-medium text-rose-300 hover:underline cursor-pointer"
                            >
                              Xóa ghi chú
                            </button>
                          ) : (
                            <div />
                          )}
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingNoteCourse(null)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium cursor-pointer"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onSaveCourseNote(course.courseCode, courseNoteDraft);
                                setEditingNoteCourse(null);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer"
                            >
                              Lưu note
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  if (savedNote) {
                    return (
                      <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-1.5 min-w-0">
                            <StickyNote className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                            <p className="text-slate-200 whitespace-pre-line break-words leading-relaxed">
                              {savedNote}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteCourse(normCode);
                              setCourseNoteDraft(savedNote);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-sky-400 shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Sửa
                          </button>
                        </div>
                        {detectedLinks.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pl-5">
                            {detectedLinks.map((url, idx) => (
                              <a
                                key={url}
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 text-[11px] font-medium max-w-full"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span className="truncate max-w-[200px]">
                                  {detectedLinks.length > 1 ? `Mở link ${idx + 1}` : 'Mở link nhanh'}
                                </span>
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNoteCourse(normCode);
                        setCourseNoteDraft('');
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-dashed border-slate-800 hover:border-sky-500/40 bg-slate-950/50 hover:bg-slate-950 flex items-center gap-2 text-[11.5px] text-slate-400 hover:text-sky-300 transition cursor-pointer text-left"
                    >
                      <StickyNote className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        Thêm ghi chú môn (link nhóm Zalo, tỉ lệ điểm, mật khẩu LMS...)
                      </span>
                    </button>
                  );
                })()}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {sorted.map((s) => {
                    const m = sessionMarkers[s.id];
                    const meta = m ? SESSION_MARKER_META[m.kind] : null;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setMarkingSession(s)}
                        title="Chạm để đánh dấu Kiểm tra / Thuyết trình / Báo cáo"
                        style={
                          meta
                            ? {
                                backgroundColor: meta.bgHex,
                                borderColor: meta.borderHex,
                                color: meta.textHex,
                              }
                            : undefined
                        }
                        className={`px-2 py-1 rounded-lg text-[11px] font-mono border whitespace-nowrap transition cursor-pointer ${
                          meta
                            ? 'font-bold shadow-sm'
                            : s.isOnline
                              ? 'bg-cyan-950/60 text-cyan-300 border-cyan-500/25 hover:border-cyan-400'
                              : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        {meta ? `[${meta.shortBadge}] ` : ''}
                        T{s.dayOfWeek} {formatDateShortVN(s.date)} • {s.room} ({formatTimeHHMM(s.startAt)})
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
          )}
        </div>
      )}
        </>
      )}

      <TimetablePaletteModal
        open={paletteModalScope !== null}
        palette={paletteModalScope === 'planner' ? plannerPalette : safePalette}
        courses={
          paletteModalScope === 'planner'
            ? []
            : courseGroups.map((c) => ({
                courseCode: c.courseCode,
                courseName: c.courseName,
              }))
        }
        scopeTitle={
          paletteModalScope === 'planner'
            ? 'Tùy chỉnh bảng màu Xếp ĐKMH'
            : 'Tùy chỉnh bảng màu TKB'
        }
        scopeSubtitle={
          paletteModalScope === 'planner'
            ? 'Bảng màu riêng cho Xếp ĐKMH (độc lập hoàn toàn với TKB chính). Mặc định giữ chuẩn cổng OU (Xanh dương Lý thuyết, Đỏ Thực hành, Xanh ngọc Online).'
            : 'Mặc định chuẩn cổng OU (Xanh dương Lý thuyết, Đỏ Thực hành, Xanh ngọc Online). Tùy chỉnh ở đây không tự áp sang Xếp ĐKMH.'
        }
        onClose={() => setPaletteModalScope(null)}
        onSave={
          paletteModalScope === 'planner'
            ? (next) => {
                setPlannerPalette(savePlannerPalette(next));
                onPlannerDirty?.();
              }
            : onUpdateTimetablePalette
        }
      />

      <SessionMarkerModal
        session={markingSession}
        currentMarker={markingSession ? sessionMarkers[markingSession.id] : null}
        courseNoteText={
          markingSession
            ? (courseNotes[normalizeCourseNoteCode(markingSession.courseCode)]?.text ?? '')
            : ''
        }
        onSaveCourseNote={onSaveCourseNote}
        onSave={onSaveSessionMarker}
        onClose={() => setMarkingSession(null)}
      />
    </div>
  );
}
