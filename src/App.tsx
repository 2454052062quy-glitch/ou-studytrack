import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { User } from '@supabase/supabase-js';
import {
  db,
  DEFAULT_APP_SETTINGS,
  ensureDefaultSettings,
  importDrlActivitiesLocal,
  importSemesterSessionsLocal,
  importTranscriptLocal,
  markOverdueTasksDoneLocal,
  saveDrlActivityLocal,
  saveTaskLocal,
  softDeleteDrlActivityLocal,
  softDeleteTaskLocal,
  toggleTaskDoneLocal,
  updateSettings,
  updateTaskProgressLocal,
} from './db/localDb';
import type {
  AppSettings,
  CampusPresetId,
  ClassSession,
  DrlActivity,
  DrlActivityStatus,
  ParsedDrlResult,
  ParsedOuExcelResult,
  ParsedTranscriptResult,
  TaskItem,
} from './types/models';
import { getCurrentUser, supabase } from './lib/supabaseClient';
import { syncWithCloud } from './lib/syncEngine';
import { formatOuSemesterShort, normalizeOuSemesterKey } from './lib/ouDrlParser';
import {
  loadPersonalizationConfig,
  playLocalVoice,
  preloadLocalVoices,
} from './lib/personalization';
import { applyThemeMode, getSavedThemeMode, resolveEffectiveTheme } from './lib/theme';
import type { TaskCategory } from './lib/taskCategory';
import {
  getDefaultMilestoneReminders,
  isTaskEffectivelyClosed,
} from './lib/taskHighlight';
import {
  analyzeCampusWeatherAndCommute,
  fetchCampusWeather,
  loadHomeAddress,
  readCachedCampusWeather,
  resolveActiveCampusLocation,
  saveHomeAddress,
  subscribeHomeAddress,
  type CampusWeatherForecast,
} from './lib/campusWeather';
import {
  buildInAppNotifications,
  loadReadNotificationIds,
  saveReadNotificationIds,
} from './lib/notifications';
import {
  loadExams,
  saveExams,
  subscribeExams,
  type ExamRecord,
} from './lib/ouExamParser';
import {
  loadAttendanceMap,
  loadCourseNotes,
  loadExtrasSyncMeta,
  loadSessionMarkers,
  saveCourseNote,
  saveSessionMarker,
  SESSION_MARKER_META,
  subscribeAttendance,
  subscribeCourseNotes,
  subscribeSessionMarkers,
  updateCourseAttendance,
  type AttendanceRecord,
  type CourseNote,
  type SessionMarker,
  type SessionMarkerKind,
} from './lib/studyExtras';
import { toLocalDateKey } from './lib/dateUtils';
import { Layout, type NavTab } from './components/Layout';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import { ExamImportModal } from './components/ExamImportModal';
import { FocusModeModal } from './components/FocusModeModal';
import { DashboardPage } from './pages/DashboardPage';
import { SchedulePage } from './pages/SchedulePage';
import { TasksPage } from './pages/TasksPage';
import { GradesPage } from './pages/GradesPage';
import { DrlPage } from './pages/DrlPage';
import { SettingsPage } from './pages/SettingsPage';
import { TaskModal } from './components/TaskModal';
import { ExcelImportModal } from './components/ExcelImportModal';
import { TranscriptImportModal } from './components/TranscriptImportModal';
import { DrlImportModal } from './components/DrlImportModal';
import { DrlEventModal } from './components/DrlEventModal';
import { CourseLinkModal } from './components/CourseLinkModal';

const VALID_NAV_TABS: NavTab[] = ['dashboard', 'schedule', 'tasks', 'grades', 'drl', 'settings'];

function getInitialNavTab(): NavTab {
  if (typeof window === 'undefined') return 'dashboard';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param && VALID_NAV_TABS.includes(param as NavTab)) {
    return param as NavTab;
  }
  return 'dashboard';
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(() => getInitialNavTab());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<{
    msg: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [user, setUser] = useState<User | null>(null);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [defaultTaskCategory, setDefaultTaskCategory] = useState<TaskCategory>('study');
  const [notifOpen, setNotifOpen] = useState(false);
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() =>
    loadReadNotificationIds(),
  );
  const [weatherForecast, setWeatherForecast] = useState<CampusWeatherForecast | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [homeAddress, setHomeAddress] = useState<string>(() => loadHomeAddress());
  const [exams, setExams] = useState<ExamRecord[]>(() => loadExams());
  const [examImportOpen, setExamImportOpen] = useState(false);
  const [sessionMarkers, setSessionMarkers] = useState<Record<string, SessionMarker>>(() =>
    loadSessionMarkers(),
  );
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceRecord>>(() =>
    loadAttendanceMap(),
  );
  const [courseNotes, setCourseNotes] = useState<Record<string, CourseNote>>(() =>
    loadCourseNotes(),
  );
  const [focusModalOpen, setFocusModalOpen] = useState(false);
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [transcriptModalOpen, setTranscriptModalOpen] = useState(false);
  const [drlImportModalOpen, setDrlImportModalOpen] = useState(false);
  const [drlEventModalStatus, setDrlEventModalStatus] = useState<DrlActivityStatus | null>(null);
  const [selectedDrlSemester, setSelectedDrlSemester] = useState<string>('');
  const [editingCourseLink, setEditingCourseLink] = useState<{
    courseCode: string;
    courseName: string;
  } | null>(null);
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() =>
    resolveEffectiveTheme(getSavedThemeMode()),
  );

  const tasks = useLiveQuery(() => db.tasks.toArray(), [], [] as TaskItem[]);
  const sessions = useLiveQuery(() => db.classSessions.toArray(), [], []);
  const gradeRecords = useLiveQuery(() => db.gradeRecords.toArray(), [], []);
  const semesterSummaries = useLiveQuery(() => db.semesterSummaries.toArray(), [], []);
  const drlActivities = useLiveQuery(() => db.drlActivities.toArray(), [], []);
  const syncLogs = useLiveQuery(
    () => db.syncLogs.orderBy('createdAt').reverse().toArray(),
    [],
    [],
  );
  const settingsRecord = useLiveQuery(() => db.settings.get('default'));
  const settings: AppSettings = settingsRecord ?? DEFAULT_APP_SETTINGS;
  const themeMode = settings.theme ?? getSavedThemeMode();

  // Android hardware/gesture Back button & Android Launcher App Shortcuts (?tab=...) support
  const navigateTab = useCallback((nextTab: NavTab) => {
    setActiveTab((prev) => {
      if (prev === nextTab) return prev;
      try {
        const nextUrl = nextTab === 'dashboard' ? '/' : `/?tab=${nextTab}`;
        window.history.pushState({ ouTab: nextTab }, '', nextUrl);
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      } catch {
        // Ignore History API restrictions in sandboxed iframes
      }
      return nextTab;
    });
  }, []);

  useEffect(() => {
    try {
      const currentState = window.history.state as { ouTab?: NavTab } | null;
      if (!currentState?.ouTab) {
        const initialUrl = activeTab === 'dashboard' ? '/' : `/?tab=${activeTab}`;
        window.history.replaceState({ ouTab: activeTab }, '', initialUrl);
      }
    } catch {
      // Ignore
    }
    const onPopState = (ev: PopStateEvent) => {
      const stateTab = (ev.state as { ouTab?: NavTab } | null)?.ouTab;
      if (stateTab && VALID_NAV_TABS.includes(stateTab)) {
        setActiveTab(stateTab);
      } else {
        setActiveTab(getInitialNavTab());
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Apply Light / Dark / System theme reactively & watch OS color scheme changes
  useEffect(() => {
    setEffectiveTheme(applyThemeMode(themeMode));
    if (themeMode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setEffectiveTheme(applyThemeMode('system'));
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [themeMode]);

  const handleToggleTheme = async () => {
    const next = effectiveTheme === 'dark' ? 'light' : 'dark';
    setEffectiveTheme(applyThemeMode(next));
    await updateSettings({ theme: next });
  };

  const handleSaveCourseLink = async (courseCode: string, url: string) => {
    const nextLinks = { ...(settings.courseLinks ?? {}) };
    if (url.trim()) {
      nextLinks[courseCode] = url.trim();
    } else {
      delete nextLinks[courseCode];
    }
    await updateSettings({ courseLinks: nextLinks, settingsDirty: true });
    showToast(
      url.trim()
        ? `Đã gắn link lớp Online cho ${courseCode}!`
        : `Đã xóa link riêng của ${courseCode} (dùng mặc định LMS OU).`,
    );
    if (navigator.onLine) void syncWithCloud();
  };

  const showToast = useCallback(
    (msg: string, action?: { label: string; onAction: () => void }) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({
        msg,
        actionLabel: action?.label,
        onAction: action?.onAction,
      });
      toastTimerRef.current = window.setTimeout(
        () => {
          setToast(null);
          toastTimerRef.current = null;
        },
        action ? 5500 : 4500,
      );
    },
    [],
  );

  const refreshAuth = useCallback(async () => {
    const u = await getCurrentUser();
    setUser(u);
  }, []);

  const handleSyncNow = useCallback(async () => {
    setIsSyncing(true);
    try {
      const res = await syncWithCloud();
      showToast(res.message);
    } finally {
      setIsSyncing(false);
    }
  }, [showToast]);

  // Initial settings seed, auth load, auth state subscription, and online/foreground auto-sync
  useEffect(() => {
    let lastAutoSyncMs = 0;
    const triggerAutoSync = () => {
      if (!navigator.onLine) return;
      const nowMs = Date.now();
      if (nowMs - lastAutoSyncMs < 30_000) return;
      lastAutoSyncMs = nowMs;
      void syncWithCloud();
    };

    void ensureDefaultSettings();
    void preloadLocalVoices();
    void refreshAuth().then(() => {
      triggerAutoSync();
    });

    const authSub = supabase?.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    const onOnline = () => {
      setIsOnline(true);
      lastAutoSyncMs = 0;
      triggerAutoSync();
    };
    const onOffline = () => setIsOnline(false);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshAuth();
        triggerAutoSync();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);

    const ticker = window.setInterval(() => setNow(new Date()), 60_000);

    return () => {
      authSub?.data.subscription.unsubscribe();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(ticker);
    };
  }, [refreshAuth]);

  const dirtyCount = useMemo(() => {
    const extrasDirty = loadExtrasSyncMeta().dirty ? 1 : 0;
    return (
      tasks.filter((t) => t.dirty).length +
      sessions.filter((s) => s.dirty).length +
      gradeRecords.filter((g) => g.dirty).length +
      drlActivities.filter((d) => d.dirty).length +
      extrasDirty
    );
  }, [
    tasks,
    sessions,
    gradeRecords,
    drlActivities,
    exams,
    sessionMarkers,
    attendanceMap,
    courseNotes,
    settings.lastSyncedAt,
  ]);

  const urgentCount = useMemo(
    () =>
      tasks.filter((t) => {
        if (t.deletedAt || isTaskEffectivelyClosed(t, now)) return false;
        const diffHours = (new Date(t.dueAt).getTime() - now.getTime()) / 3600000;
        return diffHours <= 48;
      }).length,
    [tasks, now],
  );

  // Resolve exact OU campus location for today's in-person classes (or default campusPreset)
  const activeCampus = useMemo(() => {
    const todayKey = toLocalDateKey(now);
    const inPersonToday = sessions
      .filter((s) => !s.deletedAt && s.date === todayKey && !s.isOnline)
      .sort((a, b) => a.startAt.localeCompare(b.startAt));
    return resolveActiveCampusLocation({
      campusPreset: settings.campusPreset,
      customCampuses: settings.customCampuses,
      inPersonSessionsToday: inPersonToday,
    });
  }, [sessions, settings.campusPreset, settings.customCampuses, now]);

  const loadWeather = useCallback(
    async (force = false) => {
      const cached = readCachedCampusWeather(activeCampus.id);
      if (cached && !force) {
        setWeatherForecast(cached);
      }
      setWeatherLoading(true);
      try {
        const fresh = await fetchCampusWeather(activeCampus, force);
        if (fresh) setWeatherForecast(fresh);
      } finally {
        setWeatherLoading(false);
      }
    },
    [activeCampus],
  );

  useEffect(() => {
    void loadWeather(false);
  }, [loadWeather]);

  useEffect(() => {
    const unsubHome = subscribeHomeAddress((next) => setHomeAddress(next));
    const unsubExams = subscribeExams((next) => setExams(next));
    const unsubMarkers = subscribeSessionMarkers((next) => setSessionMarkers(next));
    const unsubAtt = subscribeAttendance((next) => setAttendanceMap(next));
    const unsubNotes = subscribeCourseNotes((next) => setCourseNotes(next));
    return () => {
      unsubHome();
      unsubExams();
      unsubMarkers();
      unsubAtt();
      unsubNotes();
    };
  }, []);

  const handleSaveHomeAddress = useCallback(
    (addr: string) => {
      const saved = saveHomeAddress(addr);
      setHomeAddress(saved);
      showToast(
        saved
          ? `Đã lưu khu vực nhà "${saved}" cục bộ trên máy này!`
          : 'Đã xóa khu vực nhà đã lưu.',
      );
    },
    [showToast],
  );

  const weatherInsight = useMemo(() => {
    if (!weatherForecast || weatherForecast.campusId !== activeCampus.id) return null;
    return analyzeCampusWeatherAndCommute({
      campus: activeCampus,
      forecast: weatherForecast,
      sessions,
      homeAddress,
      now,
    });
  }, [weatherForecast, activeCampus, sessions, homeAddress, now]);

  const inAppNotifications = useMemo(
    () =>
      buildInAppNotifications({
        tasks,
        sessions,
        exams,
        weather: weatherInsight,
        now,
      }),
    [tasks, sessions, exams, weatherInsight, now],
  );

  const activeFocusTask = useMemo(
    () => (focusTaskId ? tasks.find((t) => t.id === focusTaskId) ?? null : null),
    [focusTaskId, tasks],
  );

  const handleOpenFocus = useCallback((task?: TaskItem | null) => {
    setFocusTaskId(task?.id ?? null);
    setFocusModalOpen(true);
  }, []);

  const handleConfirmExamImport = async (
    incoming: ExamRecord[],
    createReminderTasks: boolean,
  ) => {
    // Merge with existing exams by ID
    const merged = new Map<string, ExamRecord>();
    for (const ex of exams) merged.set(ex.id, ex);
    for (const ex of incoming) merged.set(ex.id, ex);
    const saved = saveExams(Array.from(merged.values()));
    setExams(saved);

    if (createReminderTasks) {
      // Include soft-deleted tasks too so re-importing exams reuses the same UUID instead of colliding on external_id
      const existingByExt = new Map<string, TaskItem>();
      for (const t of tasks) {
        if (t.externalId) existingByExt.set(t.externalId, t);
      }
      for (const ex of incoming) {
        const extId = `oumate-exam-${ex.id}`;
        const prevTask = existingByExt.get(extId);
        if (prevTask && !prevTask.deletedAt) continue;
        await saveTaskLocal({
          id: prevTask?.id,
          externalId: extId,
          title: `Thi ${ex.courseName} (${ex.room || 'Xem phòng'})`,
          description: `${ex.examType}${ex.groupCode ? ` • Nhóm ${ex.groupCode}` : ''}${ex.location ? `\nĐịa điểm: ${ex.location}` : ''}${ex.note ? `\nGhi chú: ${ex.note}` : ''}`,
          courseCode: ex.courseCode,
          source: 'manual',
          status: 'todo',
          progress: 0,
          priority: 'high',
          dueAt: ex.startAt,
          reminderOffsets: getDefaultMilestoneReminders('final_exam'),
          sentReminders: [],
          deletedAt: null,
        });
      }
    }

    if (navigator.onLine) void syncWithCloud();

    showToast(
      createReminderTasks
        ? `Đã lưu ${incoming.length} môn thi & đặt nhắc trước 7 ngày, 3 ngày, 24h & 2h!`
        : `Đã lưu ${incoming.length} lịch thi!`,
    );
  };

  const handleDeleteExam = (id: string) => {
    const next = saveExams(exams.filter((e) => e.id !== id));
    setExams(next);
    showToast('Đã xóa lịch thi.');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleClearExams = () => {
    saveExams([]);
    setExams([]);
    showToast('Đã xóa toàn bộ lịch thi.');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleSaveSessionMarker = async (
    session: ClassSession,
    kind: SessionMarkerKind,
    note: string,
    createTask: boolean,
  ) => {
    if (kind === 'normal') {
      const next = saveSessionMarker(session.id, null);
      setSessionMarkers(next);
      showToast('Đã trả buổi học về màu mặc định.');
      if (navigator.onLine) void syncWithCloud();
      return;
    }

    let linkedTaskId = sessionMarkers[session.id]?.linkedTaskId;
    if (createTask) {
      const extId = `oumate-session-${session.id}`;
      const existingByExt = tasks.find((t) => t.externalId === extId);
      const meta = SESSION_MARKER_META[kind];
      const savedTask = await saveTaskLocal({
        id: linkedTaskId ?? existingByExt?.id,
        externalId: extId,
        title: `[${meta.shortBadge}] ${session.courseName}${note.trim() ? ` — ${note.trim()}` : ''}`,
        description: `Phòng: ${session.isOnline ? 'Online' : session.room} • Tiết ${session.startPeriod}–${session.startPeriod + session.periodCount - 1}${session.lecturer ? ` • GV: ${session.lecturer}` : ''}`,
        courseCode: session.courseCode,
        source: 'manual',
        status: 'todo',
        progress: 0,
        priority: 'high',
        dueAt: session.startAt,
        reminderOffsets: getDefaultMilestoneReminders(
          kind === 'exam' ? 'midterm' : kind === 'presentation' ? 'presentation' : 'report',
          settings.defaultReminderOffsets,
        ),
        sentReminders: [],
        deletedAt: null,
      });
      linkedTaskId = savedTask.id;
    }

    const next = saveSessionMarker(session.id, { kind, note, linkedTaskId });
    setSessionMarkers(next);
    if (navigator.onLine) void syncWithCloud();
    showToast(
      createTask
        ? `Đã đánh dấu "${SESSION_MARKER_META[kind].label}" & tạo Task nhắc Deadline!`
        : `Đã đánh dấu "${SESSION_MARKER_META[kind].label}" trên TKB!`,
    );
  };

  const attendanceSyncTimerRef = useRef<number | null>(null);
  const handleUpdateAttendance = (
    semKey: string,
    courseCode: string,
    absentCount: number,
  ) => {
    const next = updateCourseAttendance(semKey, courseCode, absentCount);
    setAttendanceMap(next);
    if (navigator.onLine) {
      if (attendanceSyncTimerRef.current) {
        window.clearTimeout(attendanceSyncTimerRef.current);
      }
      attendanceSyncTimerRef.current = window.setTimeout(() => {
        attendanceSyncTimerRef.current = null;
        void syncWithCloud();
      }, 800);
    }
  };

  const handleSaveCourseNote = (courseCode: string, text: string) => {
    const next = saveCourseNote(courseCode, text);
    setCourseNotes(next);
    showToast(
      text.trim()
        ? `Đã lưu ghi chú cho môn ${courseCode.toUpperCase()}!`
        : `Đã xóa ghi chú môn ${courseCode.toUpperCase()}.`,
    );
    if (navigator.onLine) void syncWithCloud();
  };

  const unreadNotifCount = useMemo(
    () => inAppNotifications.filter((n) => !readNotifIds.has(n.id)).length,
    [inAppNotifications, readNotifIds],
  );

  const handleMarkNotifRead = useCallback((id: string) => {
    setReadNotifIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      saveReadNotificationIds(next);
      return next;
    });
  }, []);

  const handleMarkAllNotifsRead = useCallback(() => {
    setReadNotifIds((prev) => {
      const next = new Set(prev);
      for (const n of inAppNotifications) next.add(n.id);
      saveReadNotificationIds(next);
      return next;
    });
  }, [inAppNotifications]);

  const courseOptions = useMemo(() => {
    const set = new Set<string>();
    const nonDeleted = sessions.filter((s) => !s.deletedAt);
    const currentSem = settings.semesterKey
      ? nonDeleted.filter((s) => s.semesterKey === settings.semesterKey)
      : nonDeleted;
    const pool = currentSem.length > 0 ? currentSem : nonDeleted;
    for (const s of pool) {
      if (s.courseCode) set.add(s.courseCode);
    }
    return Array.from(set).sort();
  }, [sessions, settings.semesterKey]);

  const handleSaveTask = async (
    payload: Omit<TaskItem, 'id' | 'updatedAt' | 'dirty'> & { id?: string },
  ) => {
    await saveTaskLocal(payload);
    showToast(payload.id ? 'Đã cập nhật Task!' : 'Đã thêm Task mới!');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleToggleDone = async (task: TaskItem) => {
    const becomingDone = task.status !== 'done';
    const prevStatus = task.status;
    const prevProgress = task.progress;
    // Trigger voice SYNCHRONOUSLY before IndexedDB await so iOS/macOS Safari preserves user gesture token!
    if (becomingDone) {
      const pCfg = loadPersonalizationConfig();
      if (pCfg.companionEnabled && pCfg.autoPlayDoneVoice) {
        void playLocalVoice('voice_done');
      }
    }
    await toggleTaskDoneLocal(task);
    if (becomingDone) {
      showToast(`Đã hoàn thành "${task.title}"`, {
        label: 'Hoàn tác',
        onAction: () => {
          void db.tasks
            .update(task.id, {
              status: prevStatus,
              progress: prevProgress,
              updatedAt: new Date().toISOString(),
              dirty: true,
            })
            .then(() => {
              showToast('Đã hoàn tác — khôi phục lại trạng thái trước đó.');
              if (navigator.onLine) void syncWithCloud();
            });
        },
      });
    } else {
      showToast('Đã mở lại công việc.');
    }
    if (navigator.onLine) void syncWithCloud();
  };

  const handleProgressChange = async (id: string, progress: number, allowComplete = false) => {
    if (allowComplete && progress >= 100) {
      const pCfg = loadPersonalizationConfig();
      if (pCfg.companionEnabled && pCfg.autoPlayDoneVoice) {
        void playLocalVoice('voice_done');
      }
    }
    await updateTaskProgressLocal(id, progress, allowComplete);
    if (navigator.onLine) void syncWithCloud();
  };

  const handleDeleteTask = async (id: string) => {
    await softDeleteTaskLocal(id);
    showToast('Đã xóa Task.');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleMarkOverdueDone = async () => {
    const count = await markOverdueTasksDoneLocal(now);
    if (count > 0) {
      showToast(`Đã đánh dấu Hoàn thành cho ${count} bài quá hạn!`);
      if (navigator.onLine) void syncWithCloud();
    }
  };

  const handleConfirmExcelImport = async (
    result: ParsedOuExcelResult,
    preset: CampusPresetId,
  ) => {
    const { inserted } = await importSemesterSessionsLocal(
      result.semesterKey,
      result.sessions,
    );
    await updateSettings({
      campusPreset: preset,
      semesterKey: result.semesterKey,
    });
    showToast(
      `Đã nhập ${inserted} buổi học (${result.courses.length} môn, HK ${result.semesterKey})!`,
    );
    setActiveTab('schedule');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleConfirmTranscriptImport = async (result: ParsedTranscriptResult) => {
    const { gradeCount, semesterCount } = await importTranscriptLocal(
      result.grades,
      result.semesters,
    );
    showToast(`Đã lưu bảng điểm (${gradeCount} môn • ${semesterCount} học kỳ)!`);
    if (navigator.onLine) void syncWithCloud();
  };

  const activeDrlSemester = normalizeOuSemesterKey(
    selectedDrlSemester || settings.semesterKey || '20261',
  );

  const handleConfirmDrlImport = async (result: ParsedDrlResult) => {
    const sem = normalizeOuSemesterKey(result.semesterKey);
    const { imported } = await importDrlActivitiesLocal(sem, result.activities);
    setSelectedDrlSemester(sem);
    showToast(
      `Đã nhập ${imported} minh chứng ĐRL ${formatOuSemesterShort(sem)} (+${result.totalScore}đ)!`,
    );
    if (navigator.onLine) void syncWithCloud();
  };

  const handleSaveDrlEvent = async (
    activity: Omit<DrlActivity, 'id' | 'updatedAt' | 'dirty'>,
    createReminderTask: boolean,
  ) => {
    await saveDrlActivityLocal(activity);
    if (createReminderTask && activity.registerDeadline) {
      await saveTaskLocal({
        title: `[Săn ĐRL • Điều ${activity.article} +${activity.score}đ] ${activity.eventName}`,
        description: `${activity.eventType} • ${activity.format === 'online' ? 'Online' : activity.campus}`,
        courseCode: `DRL-D${activity.article}`,
        source: 'drl',
        status: 'todo',
        progress: 0,
        priority: 'high',
        dueAt: activity.registerDeadline,
        sourceUrl: activity.sourceUrl,
        reminderOffsets: settings.defaultReminderOffsets,
        sentReminders: [],
        deletedAt: null,
      });
      showToast('Đã lưu sự kiện ĐRL & tạo nhắc săn slot (Email + Push)!');
    } else {
      showToast('Đã lưu hoạt động ĐRL!');
    }
    if (navigator.onLine) void syncWithCloud();
  };

  const handleMarkDrlEventEarned = async (activity: DrlActivity) => {
    await saveDrlActivityLocal({
      ...activity,
      status: 'earned',
    });
    showToast(`Đã cộng +${activity.score}đ vào Điều ${activity.article}!`);
    if (navigator.onLine) void syncWithCloud();
  };

  const handleCreateReminderForDrlEvent = async (activity: DrlActivity) => {
    const dueIso =
      activity.registerDeadline ?? new Date(Date.now() + 2 * 3600_000).toISOString();
    await saveTaskLocal({
      title: `[Săn ĐRL • Điều ${activity.article} +${activity.score}đ] ${activity.eventName}`,
      description: `${activity.eventType} • ${activity.format === 'online' ? 'Online' : activity.campus}`,
      courseCode: `DRL-D${activity.article}`,
      source: 'drl',
      status: 'todo',
      progress: 0,
      priority: 'high',
      dueAt: dueIso,
      sourceUrl: activity.sourceUrl,
      reminderOffsets: settings.defaultReminderOffsets,
      sentReminders: [],
      deletedAt: null,
    });
    showToast('Đã tạo Task nhắc săn slot ĐRL qua Email & Push!');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleDeleteDrlActivity = async (id: string) => {
    await softDeleteDrlActivityLocal(id);
    showToast('Đã xóa mục ĐRL.');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const needsCloud =
      patch.eveningReportEnabled !== undefined ||
      patch.eveningReportTime !== undefined ||
      patch.eveningReportEmail !== undefined ||
      patch.timetablePalette !== undefined ||
      patch.customCampuses !== undefined ||
      patch.campusPreset !== undefined ||
      patch.semesterKey !== undefined;
    await updateSettings(needsCloud ? { ...patch, settingsDirty: true } : patch);
    showToast('Đã lưu cài đặt.');
    if (needsCloud && navigator.onLine) void syncWithCloud();
  };

  return (
    <>
      <Layout
        activeTab={activeTab}
        onChangeTab={navigateTab}
        effectiveTheme={effectiveTheme}
        onToggleTheme={() => void handleToggleTheme()}
        isOnline={isOnline}
        isSyncing={isSyncing}
        dirtyCount={dirtyCount}
        urgentCount={urgentCount}
        unreadNotifCount={unreadNotifCount}
        onOpenNotifications={() => setNotifOpen(true)}
        onSyncNow={() => void handleSyncNow()}
      >
        {activeTab === 'dashboard' && (
          <DashboardPage
            now={now}
            sessions={sessions}
            tasks={tasks}
            exams={exams}
            sessionMarkers={sessionMarkers}
            semesterKey={settings.semesterKey || '20261'}
            courseLinks={settings.courseLinks ?? {}}
            lastSyncedAt={settings.lastSyncedAt}
            activeCampus={activeCampus}
            homeAddress={homeAddress}
            onSaveHomeAddress={handleSaveHomeAddress}
            weatherInsight={weatherInsight}
            weatherLoading={weatherLoading}
            onRefreshWeather={() => void loadWeather(true)}
            onAddTask={(cat) => {
              setEditingTask(null);
              setDefaultTaskCategory(cat ?? 'study');
              setTaskModalOpen(true);
            }}
            onOpenFocus={handleOpenFocus}
            onOpenImport={() => setImportModalOpen(true)}
            onGoSchedule={() => navigateTab('schedule')}
            onGoTasks={() => navigateTab('tasks')}
            onEditCourseLink={(courseCode, courseName) =>
              setEditingCourseLink({ courseCode, courseName })
            }
            onToggleTaskDone={(t) => void handleToggleDone(t)}
            onTaskProgressChange={(id, p) => void handleProgressChange(id, p)}
            onEditTask={(t) => {
              setEditingTask(t);
              setTaskModalOpen(true);
            }}
            onDeleteTask={(id) => void handleDeleteTask(id)}
          />
        )}

        {activeTab === 'schedule' && (
          <SchedulePage
            now={now}
            sessions={sessions}
            grades={gradeRecords}
            exams={exams}
            sessionMarkers={sessionMarkers}
            attendanceMap={attendanceMap}
            courseNotes={courseNotes}
            campusPreset={settings.campusPreset}
            customHours={settings.customHours}
            customCampuses={settings.customCampuses ?? []}
            semesterKey={settings.semesterKey || '20261'}
            courseLinks={settings.courseLinks ?? {}}
            timetablePalette={settings.timetablePalette}
            onUpdateTimetablePalette={(timetablePalette) =>
              void handleUpdateSettings({ timetablePalette })
            }
            onOpenImport={() => setImportModalOpen(true)}
            onOpenExamImport={() => setExamImportOpen(true)}
            onDeleteExam={handleDeleteExam}
            onClearExams={handleClearExams}
            onSaveSessionMarker={handleSaveSessionMarker}
            onUpdateAttendance={handleUpdateAttendance}
            onSaveCourseNote={handleSaveCourseNote}
            onEditCourseLink={(courseCode, courseName) =>
              setEditingCourseLink({ courseCode, courseName })
            }
          />
        )}

        {activeTab === 'tasks' && (
          <TasksPage
            now={now}
            tasks={tasks}
            onAddTask={(cat) => {
              setEditingTask(null);
              setDefaultTaskCategory(cat ?? 'study');
              setTaskModalOpen(true);
            }}
            onOpenFocus={handleOpenFocus}
            onToggleDone={(t) => void handleToggleDone(t)}
            onProgressChange={(id, p) => void handleProgressChange(id, p)}
            onEditTask={(t) => {
              setEditingTask(t);
              setTaskModalOpen(true);
            }}
            onDeleteTask={(id) => void handleDeleteTask(id)}
            onMarkOverdueDone={() => void handleMarkOverdueDone()}
          />
        )}

        {activeTab === 'grades' && (
          <GradesPage
            grades={gradeRecords}
            summaries={semesterSummaries}
            sessions={sessions}
            semesterKey={settings.semesterKey || '20261'}
            onOpenImport={() => setTranscriptModalOpen(true)}
          />
        )}

        {activeTab === 'drl' && (
          <DrlPage
            semesterKey={settings.semesterKey || '20261'}
            selectedSemester={activeDrlSemester}
            onSelectSemester={setSelectedDrlSemester}
            activities={drlActivities}
            summaries={semesterSummaries}
            onOpenImport={() => setDrlImportModalOpen(true)}
            onOpenAddEvent={(st) => setDrlEventModalStatus(st)}
            onMarkEventEarned={handleMarkDrlEventEarned}
            onCreateReminderForEvent={handleCreateReminderForDrlEvent}
            onDeleteActivity={handleDeleteDrlActivity}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPage
            settings={settings}
            user={user}
            tasks={tasks}
            sessions={sessions}
            syncLogs={syncLogs}
            weatherInsight={weatherInsight}
            onUpdateSettings={handleUpdateSettings}
            onSyncNow={handleSyncNow}
            onAuthChanged={refreshAuth}
          />
        )}
      </Layout>

      {/* Modals */}
      <NotificationCenterModal
        open={notifOpen}
        items={inAppNotifications}
        readIds={readNotifIds}
        onMarkRead={handleMarkNotifRead}
        onMarkAllRead={handleMarkAllNotifsRead}
        onNavigateTab={navigateTab}
        onClose={() => setNotifOpen(false)}
      />

      <ExamImportModal
        open={examImportOpen}
        onConfirmExams={handleConfirmExamImport}
        onClose={() => setExamImportOpen(false)}
      />

      <FocusModeModal
        open={focusModalOpen}
        task={activeFocusTask}
        onUpdateTaskProgress={(id, nextProgress) =>
          handleProgressChange(id, nextProgress, nextProgress >= 100)
        }
        onClose={() => {
          setFocusModalOpen(false);
          setFocusTaskId(null);
        }}
      />

      {taskModalOpen && (
        <TaskModal
          initialTask={editingTask}
          defaultCategory={defaultTaskCategory}
          defaultReminderOffsets={settings.defaultReminderOffsets}
          courseOptions={courseOptions}
          onSave={handleSaveTask}
          onClose={() => {
            setTaskModalOpen(false);
            setEditingTask(null);
          }}
        />
      )}

      {importModalOpen && (
        <ExcelImportModal
          defaultPreset={settings.campusPreset}
          customHours={settings.customHours}
          customCampuses={settings.customCampuses ?? []}
          onConfirmImport={handleConfirmExcelImport}
          onClose={() => setImportModalOpen(false)}
        />
      )}

      {transcriptModalOpen && (
        <TranscriptImportModal
          onConfirm={handleConfirmTranscriptImport}
          onClose={() => setTranscriptModalOpen(false)}
        />
      )}

      {drlImportModalOpen && (
        <DrlImportModal
          defaultSemesterKey={activeDrlSemester}
          onConfirm={handleConfirmDrlImport}
          onClose={() => setDrlImportModalOpen(false)}
        />
      )}

      {drlEventModalStatus && (
        <DrlEventModal
          semesterKey={activeDrlSemester}
          initialStatus={drlEventModalStatus}
          onSave={handleSaveDrlEvent}
          onClose={() => setDrlEventModalStatus(null)}
        />
      )}

      {editingCourseLink && (
        <CourseLinkModal
          courseCode={editingCourseLink.courseCode}
          courseName={editingCourseLink.courseName}
          currentUrl={(settings.courseLinks ?? {})[editingCourseLink.courseCode] ?? ''}
          defaultLmsUrl={`https://lms.ou.edu.vn/${
            (settings.semesterKey || '20261').length === 5
              ? (settings.semesterKey || '20261').slice(2)
              : settings.semesterKey || '261'
          }/`}
          onSave={handleSaveCourseLink}
          onClose={() => setEditingCourseLink(null)}
        />
      )}

      {/* Toast Notification (supports 1-tap Undo action) */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:max-w-md z-50 px-4 py-3 rounded-2xl bg-slate-800/95 text-slate-100 text-xs sm:text-sm font-medium border border-slate-700 shadow-2xl backdrop-blur flex items-center justify-between gap-3">
          <span className="min-w-0 leading-snug">{toast.msg}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onAction;
                setToast(null);
                fn?.();
              }}
              className="px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </>
  );
}

export default App;
