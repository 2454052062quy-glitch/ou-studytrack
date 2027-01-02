import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { User } from '@supabase/supabase-js';
import {
  db,
  DEFAULT_APP_SETTINGS,
  ensureDefaultSettings,
  importDrlMergePlanLocal,
  importSemesterSessionsLocal,
  importTranscriptLocal,
  markOverdueTasksDoneLocal,
  moveDrlImportBatchSemesterLocal,
  rollbackDrlImportBatchLocal,
  saveDrlActivityLocal,
  saveTaskLocal,
  softDeleteDrlActivityLocal,
  softDeleteTaskLocal,
  toggleTaskDoneLocal,
  updateDrlActivityTitleLocal,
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
import { getCurrentUser, hasCachedSupabaseSession, supabase } from './lib/supabaseClient';
import { syncWithCloud } from './lib/syncEngine';
import {
  formatOuSemesterShort,
  isValidOuSemesterKey,
  normalizeOuSemesterKey,
  type DrlMergeOptions,
} from './lib/ouDrlParser';
import {
  loadDrlImportBatches,
  loadSavedDrlViewedSemester,
  saveDrlViewedSemester,
  type DrlImportBatchRecord,
} from './lib/drlImportBatches';
import {
  loadPersonalizationConfig,
  playLocalVoice,
  preloadLocalVoices,
} from './lib/personalization';
import { applyThemeMode, getSavedThemeMode, resolveEffectiveTheme } from './lib/theme';
import { getTaskCategory, type TaskCategory } from './lib/taskCategory';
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
  loadLmsUrlUpdatedAt,
  subscribeLmsUrlUpdatedAt,
} from './lib/lmsLinkHealth';
import {
  formatExamCountdown,
  loadExams,
  reconstructExamsFromTasks,
  saveExams,
  subscribeExams,
  type ExamRecord,
} from './lib/ouExamParser';
import {
  confirmExamImportLocal,
  deleteExamsWithLinkedTasksLocal,
  restoreExamsWithLinkedTasksLocal,
} from './lib/examTaskSync';
import { cleanupSimulatorStorageForGrades } from './lib/gradeSimStorage';
import type { TranscriptMergeOptions } from './lib/ouTranscriptParser';
import {
  getActiveProfileOwner,
  prepareWorkspaceForLogin,
  setActiveProfileOwner,
} from './lib/profileIsolation';
import { sendDailyUsagePing } from './lib/usageClient';
import {
  buildFeedbackResolvedNoticeCopy,
  confirmFeedbackResolution,
  fetchMyResolvedFeedbacks,
  getFeedbackNoticeSeenKey,
  loadSeenResolvedFeedbackIds,
  markResolvedFeedbacksSeen,
  type FeedbackUserConfirm,
  type ResolvedFeedbackNotice,
} from './lib/feedbackClient';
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
import {
  hasSeenSeasonalSplash,
  isSeasonalSplashEligible,
  loadSeasonalPreference,
  markSeasonalSplashSeen,
  resolveSeasonalTheme,
  subscribeSeasonalPreference,
  type SeasonalPreference,
  type SeasonalThemeSpec,
} from './lib/seasonalTheme';
import { Layout, type NavTab } from './components/Layout';
import { SeasonalAmbientLayer } from './components/SeasonalOverlay';
import { SeasonalSplashModal } from './components/SeasonalSplashModal';
import { NightOwlBot } from './components/NightOwlBot';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import { SetupReminderModal } from './components/SetupReminderModal';
import { ExamImportModal, type ConfirmExamOptions } from './components/ExamImportModal';
import {
  hasLocalPushSubscription,
  isIosNeedsInstallForPush,
} from './lib/pushClient';
import {
  isSetupReminderDismissedThisSession,
  isSetupReminderMuted,
  shouldAutoShowSetupReminder,
} from './lib/setupReminder';
import { FocusModeModal } from './components/FocusModeModal';
import { DashboardPage } from './pages/DashboardPage';
import { SchedulePage, type ScheduleSectionTab } from './pages/SchedulePage';
import { TasksPage } from './pages/TasksPage';
import { GradesPage, type GradesSubTab } from './pages/GradesPage';
import { DrlPage } from './pages/DrlPage';
import {
  SettingsPage,
  type SettingsAuthMode,
  type SettingsFocusSection,
} from './pages/SettingsPage';
import { TaskModal } from './components/TaskModal';
import { ExcelImportModal } from './components/ExcelImportModal';
import { TranscriptImportModal } from './components/TranscriptImportModal';
import { DrlImportModal } from './components/DrlImportModal';
import { DrlEventModal } from './components/DrlEventModal';
import { CourseLinkModal } from './components/CourseLinkModal';
import { UserGuideModal } from './components/UserGuideModal';

const VALID_NAV_TABS: NavTab[] = ['dashboard', 'schedule', 'tasks', 'grades', 'drl', 'settings'];
const VALID_GRADES_SUBTABS: GradesSubTab[] = ['overview', 'stats', 'simulator', 'goal'];
const VALID_SCHEDULE_SECTIONS: ScheduleSectionTab[] = ['official', 'exams', 'planner'];
const EMPTY_TASKS: TaskItem[] = [];
const EMPTY_SESSIONS: ClassSession[] = [];
const FIRST_VISIT_STORAGE_KEY = 'ou-track-visited-v1';

function readHasVisitedBefore(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(FIRST_VISIT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function getInitialNavTab(): NavTab {
  if (typeof window === 'undefined') return 'dashboard';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param && VALID_NAV_TABS.includes(param as NavTab)) {
    return param as NavTab;
  }
  return 'dashboard';
}

function getInitialGradesSubTab(): GradesSubTab {
  if (typeof window === 'undefined') return 'overview';
  const sub = new URLSearchParams(window.location.search).get('sub');
  if (sub && VALID_GRADES_SUBTABS.includes(sub as GradesSubTab)) {
    return sub as GradesSubTab;
  }
  return 'overview';
}

function getInitialScheduleSectionTab(): ScheduleSectionTab {
  if (typeof window === 'undefined') return 'official';
  const view =
    new URLSearchParams(window.location.search).get('view') ??
    new URLSearchParams(window.location.search).get('sub');
  if (view && VALID_SCHEDULE_SECTIONS.includes(view as ScheduleSectionTab)) {
    return view as ScheduleSectionTab;
  }
  return 'official';
}

function getInitialAuthMode(): SettingsAuthMode {
  if (typeof window === 'undefined') return 'login';
  const mode = new URLSearchParams(window.location.search).get('auth');
  return mode === 'signup' ? 'signup' : 'login';
}

function getInitialSettingsSection(): SettingsFocusSection | null {
  if (typeof window === 'undefined') return null;
  const sec = new URLSearchParams(window.location.search).get('section');
  if (sec === 'feedback' || sec === 'stats') return sec;
  return null;
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(() => getInitialNavTab());
  const [gradesSubTab, setGradesSubTab] = useState<GradesSubTab>(() => getInitialGradesSubTab());
  const [gradesSubTabTrigger, setGradesSubTabTrigger] = useState(0);
  const [scheduleSectionTab, setScheduleSectionTab] = useState<ScheduleSectionTab>(() =>
    getInitialScheduleSectionTab(),
  );
  const [scheduleSectionTrigger, setScheduleSectionTrigger] = useState(0);
  const [settingsAuthMode, setSettingsAuthMode] = useState<SettingsAuthMode>(() =>
    getInitialAuthMode(),
  );
  const [settingsAuthTrigger, setSettingsAuthTrigger] = useState(0);
  const [settingsSection, setSettingsSection] = useState<SettingsFocusSection | null>(() =>
    getInitialSettingsSection(),
  );
  const [settingsSectionTrigger, setSettingsSectionTrigger] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void | Promise<void>;
  } | null>(null);
  const [toast, setToast] = useState<{
    msg: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [user, setUser] = useState<User | null>(null);
  const [resolvedFeedbacks, setResolvedFeedbacks] = useState<ResolvedFeedbackNotice[]>([]);
  const [mascotPreviewHour, setMascotPreviewHour] = useState<number | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cachedAuthHint] = useState<boolean>(() => hasCachedSupabaseSession());

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [defaultTaskCategory, setDefaultTaskCategory] = useState<TaskCategory>('study');
  const [notifOpen, setNotifOpen] = useState(false);
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() =>
    loadReadNotificationIds(),
  );
  const [weatherForecast, setWeatherForecast] = useState<CampusWeatherForecast | null>(() =>
    readCachedCampusWeather('nha_be'),
  );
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
  const [lmsUrlUpdatedAt, setLmsUrlUpdatedAt] = useState<string>(() =>
    loadLmsUrlUpdatedAt(),
  );
  const [focusModalOpen, setFocusModalOpen] = useState(false);
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [transcriptModalOpen, setTranscriptModalOpen] = useState(false);
  const [drlImportModalOpen, setDrlImportModalOpen] = useState(false);
  const [drlEventModalStatus, setDrlEventModalStatus] = useState<DrlActivityStatus | null>(null);
  const [selectedScheduleSemester, setSelectedScheduleSemester] = useState<string | null>(null);
  // DR08: Keep DRL viewed semester strictly independent of TKB semester (`settings.semesterKey`) across reloads!
  const [selectedDrlSemester, setSelectedDrlSemester] = useState<string>(() =>
    loadSavedDrlViewedSemester(),
  );
  const [drlBatches, setDrlBatches] = useState<DrlImportBatchRecord[]>(() =>
    loadDrlImportBatches(),
  );
  const [hasVisitedBefore] = useState<boolean>(() => readHasVisitedBefore());
  const [editingCourseLink, setEditingCourseLink] = useState<{
    courseCode: string;
    courseName: string;
  } | null>(null);
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() =>
    resolveEffectiveTheme(getSavedThemeMode()),
  );
  const [seasonalPref, setSeasonalPref] = useState<SeasonalPreference>(() =>
    loadSeasonalPreference(),
  );
  const [splashAutoOpen, setSplashAutoOpen] = useState(false);
  const [splashPreviewTheme, setSplashPreviewTheme] = useState<SeasonalThemeSpec | null>(null);
  const [setupReminderOpen, setSetupReminderOpen] = useState(false);
  const [pushActiveOnDevice, setPushActiveOnDevice] = useState(false);
  const [pushChecked, setPushChecked] = useState(false);
  const [extrasSyncTick, setExtrasSyncTick] = useState(0);

  const rawTasks = useLiveQuery(() => db.tasks.toArray(), []);
  const rawSessions = useLiveQuery(() => db.classSessions.toArray(), []);
  const dataReady = rawTasks !== undefined && rawSessions !== undefined;
  const tasks = rawTasks ?? EMPTY_TASKS;
  const sessions = rawSessions ?? EMPTY_SESSIONS;
  const displayedSessions = sessions;
  const isLoggedInForUi = Boolean(user) || (!authReady && cachedAuthHint);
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

  // Android hardware/gesture Back button & Android Launcher App Shortcuts (?tab=...&sub=...) support
  const navigateTab = useCallback((nextTab: NavTab, subTab?: string) => {
    const validGradesSub =
      nextTab === 'grades' && subTab && VALID_GRADES_SUBTABS.includes(subTab as GradesSubTab)
        ? (subTab as GradesSubTab)
        : undefined;
    const validScheduleSub =
      nextTab === 'schedule' &&
      subTab &&
      VALID_SCHEDULE_SECTIONS.includes(subTab as ScheduleSectionTab)
        ? (subTab as ScheduleSectionTab)
        : undefined;

    if (validGradesSub) {
      setGradesSubTab(validGradesSub);
      setGradesSubTabTrigger((v) => v + 1);
    }
    if (validScheduleSub) {
      setScheduleSectionTab(validScheduleSub);
      setScheduleSectionTrigger((v) => v + 1);
    }
    if (nextTab !== 'settings') {
      setSettingsSection(null);
    }
    setActiveTab((prev) => {
      const nextUrl =
        nextTab === 'dashboard'
          ? '/'
          : validGradesSub
            ? `/?tab=grades&sub=${validGradesSub}`
            : validScheduleSub
              ? `/?tab=schedule&view=${validScheduleSub}`
              : `/?tab=${nextTab}`;
      if (prev === nextTab && !validGradesSub && !validScheduleSub) return prev;
      try {
        window.history.pushState(
          { ouTab: nextTab, ouSub: validGradesSub, ouScheduleView: validScheduleSub },
          '',
          nextUrl,
        );
        const mainScroll = document.getElementById('ou-main-scroll');
        if (mainScroll) mainScroll.scrollTop = 0;
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      } catch {
        // Ignore History API restrictions in sandboxed iframes
      }
      return nextTab;
    });
  }, []);

  useEffect(() => {
    try {
      const currentState = window.history.state as {
        ouTab?: NavTab;
        ouSub?: GradesSubTab;
        ouScheduleView?: ScheduleSectionTab;
      } | null;
      if (!currentState?.ouTab) {
        const initialUrl =
          activeTab === 'dashboard'
            ? '/'
            : activeTab === 'grades' && gradesSubTab !== 'overview'
              ? `/?tab=grades&sub=${gradesSubTab}`
              : activeTab === 'schedule' && scheduleSectionTab !== 'official'
                ? `/?tab=schedule&view=${scheduleSectionTab}`
                : `/?tab=${activeTab}`;
        window.history.replaceState(
          { ouTab: activeTab, ouSub: gradesSubTab, ouScheduleView: scheduleSectionTab },
          '',
          initialUrl,
        );
      }
    } catch {
      // Ignore
    }
    const onPopState = (ev: PopStateEvent) => {
      const st = ev.state as {
        ouTab?: NavTab;
        ouSub?: GradesSubTab;
        ouScheduleView?: ScheduleSectionTab;
      } | null;
      const stateTab = st?.ouTab;
      if (stateTab && VALID_NAV_TABS.includes(stateTab)) {
        setActiveTab(stateTab);
      } else {
        setActiveTab(getInitialNavTab());
      }
      if (st?.ouSub && VALID_GRADES_SUBTABS.includes(st.ouSub)) {
        setGradesSubTab(st.ouSub);
        setGradesSubTabTrigger((v) => v + 1);
      }
      if (st?.ouScheduleView && VALID_SCHEDULE_SECTIONS.includes(st.ouScheduleView)) {
        setScheduleSectionTab(st.ouScheduleView);
        setScheduleSectionTrigger((v) => v + 1);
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
    try {
      const u = await getCurrentUser();
      if (u) {
        const owner = getActiveProfileOwner();
        if (owner && owner !== 'guest' && owner !== u.id) {
          // X02: Different account detected — isolate previous account's workspace cleanly!
          await prepareWorkspaceForLogin(u.id, 'separate_guest');
        } else if (!owner || owner === 'guest') {
          setActiveProfileOwner(u.id);
        }
      }
      setUser(u);
    } finally {
      setAuthReady(true);
    }
  }, []);

  const runCloudSync = useCallback(async () => {
    try {
      const res = await syncWithCloud();
      setExtrasSyncTick((v) => v + 1);
      if (res.ok) {
        setSyncError(null);
      } else {
        const currentUser = await getCurrentUser();
        setSyncError(currentUser ? res.message : null);
      }
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể đồng bộ Cloud.';
      setSyncError(msg);
      return {
        ok: false,
        message: msg,
        pushedTasks: 0,
        pulledTasks: 0,
        pushedSessions: 0,
        pulledSessions: 0,
      };
    }
  }, []);

  const handleExtrasDirty = useCallback(() => {
    setExtrasSyncTick((v) => v + 1);
    if (navigator.onLine) {
      void runCloudSync();
    }
  }, [runCloudSync]);

  const handleOpenAuth = useCallback(
    (mode: SettingsAuthMode) => {
      setSettingsSection('cloud');
      setSettingsAuthMode(mode);
      setSettingsAuthTrigger((v) => v + 1);
      navigateTab('settings');
    },
    [navigateTab],
  );

  const handleOpenFeedback = useCallback(() => {
    setSettingsSection('feedback');
    setSettingsSectionTrigger((v) => v + 1);
    navigateTab('settings');
  }, [navigateTab]);

  const handleOpenPushSettings = useCallback(() => {
    setSettingsSection('notifications');
    setSettingsSectionTrigger((v) => v + 1);
    navigateTab('settings');
  }, [navigateTab]);

  const handleConfirmFeedbackResolution = useCallback(
    async (feedbackId: string, outcome: FeedbackUserConfirm, followUp?: string) => {
      const res = await confirmFeedbackResolution({ id: feedbackId, outcome, followUp });
      if (res.ok) {
        const nowIso = new Date().toISOString();
        setResolvedFeedbacks((prev) =>
          outcome === 'reopened'
            ? prev.filter((fb) => fb.id !== feedbackId)
            : prev.map((fb) =>
                fb.id === feedbackId
                  ? { ...fb, userConfirm: 'confirmed', userConfirmedAt: nowIso }
                  : fb,
              ),
        );
        showToast(res.message);
      }
      return res;
    },
    [showToast],
  );

  const refreshPushActiveStatus = useCallback(async () => {
    try {
      const active = await hasLocalPushSubscription();
      setPushActiveOnDevice(active);
    } catch {
      setPushActiveOnDevice(false);
    } finally {
      setPushChecked(true);
    }
  }, []);

  useEffect(() => {
    void refreshPushActiveStatus();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void refreshPushActiveStatus();
      }
    };
    const onPushChanged = () => {
      void refreshPushActiveStatus();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('ou-push-status-changed', onPushChanged);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('ou-push-status-changed', onPushChanged);
    };
  }, [refreshPushActiveStatus, user?.id, settings.pushEnabled]);

  const handleSyncNow = useCallback(async () => {
    // Check live Supabase session directly so calling onSyncNow() right after signIn/signUp never hits a stale `user === null` closure!
    const liveUser = user ?? (await getCurrentUser());
    if (!liveUser) {
      showToast('Bạn chưa đăng nhập Cloud Sync.', {
        label: 'Đăng nhập / Đăng ký',
        onAction: () => handleOpenAuth('login'),
      });
      return;
    }
    if (!user) setUser(liveUser);
    setIsSyncing(true);
    try {
      const res = await runCloudSync();
      showToast(res.message);
    } finally {
      setIsSyncing(false);
    }
  }, [user, runCloudSync, showToast, handleOpenAuth]);

  useEffect(() => {
    if (!confirmDialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmDialog(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog]);

  // Initial settings seed, auth load, auth state subscription, and online/foreground auto-sync
  useEffect(() => {
    let lastAutoSyncMs = 0;
    const triggerAutoSync = () => {
      if (!navigator.onLine) return;
      const nowMs = Date.now();
      if (nowMs - lastAutoSyncMs < 30_000) return;
      lastAutoSyncMs = nowMs;
      void runCloudSync();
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
  }, [refreshAuth, runCloudSync]);

  // Privacy-safe daily anonymous device usage ping (runs once per VN day per browser, including overnight PWA resume)
  useEffect(() => {
    if (!authReady) return;
    const triggerPing = () => {
      void sendDailyUsagePing({ signedIn: Boolean(user) });
    };
    triggerPing();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        triggerPing();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [authReady, user?.id]);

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
    extrasSyncTick,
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
    const unsubLmsAt = subscribeLmsUrlUpdatedAt((next) => setLmsUrlUpdatedAt(next));
    const unsubSeasonal = subscribeSeasonalPreference((next) => setSeasonalPref(next));
    return () => {
      unsubHome();
      unsubExams();
      unsubMarkers();
      unsubAtt();
      unsubNotes();
      unsubLmsAt();
      unsubSeasonal();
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

  const seasonalTheme = useMemo(
    () => resolveSeasonalTheme(now, seasonalPref),
    [now, seasonalPref],
  );
  const isSeasonalPreview = seasonalPref !== 'auto' && seasonalPref !== 'off';

  // Mark device as visited so future opens know this is a returning user
  useEffect(() => {
    try {
      window.localStorage.setItem(FIRST_VISIT_STORAGE_KEY, '1');
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  // Auto-open the interactive holiday greeting splash ONCE per eligible holiday/year after hydration finishes.
  // Skip on a brand-new user's very first empty visit so the popup never covers the "Bắt đầu nhanh" onboarding card!
  useEffect(() => {
    if (!dataReady || !authReady) return;
    if (seasonalPref !== 'auto' || !seasonalTheme) return;
    if (!isSeasonalSplashEligible(seasonalTheme.id)) return;
    if (hasSeenSeasonalSplash(seasonalTheme.dismissKey)) return;
    const hasUserContext =
      hasVisitedBefore ||
      isLoggedInForUi ||
      sessions.some((s) => !s.deletedAt) ||
      tasks.some((t) => !t.deletedAt) ||
      gradeRecords.some((g) => !g.deletedAt) ||
      exams.length > 0;
    if (!hasUserContext) return;
    setSplashAutoOpen(true);
  }, [
    dataReady,
    authReady,
    seasonalPref,
    seasonalTheme,
    hasVisitedBefore,
    isLoggedInForUi,
    sessions,
    tasks,
    gradeRecords,
    exams.length,
  ]);

  const handleCloseSeasonalSplash = useCallback(() => {
    if (splashPreviewTheme) {
      setSplashPreviewTheme(null);
      return;
    }
    if (seasonalTheme) {
      markSeasonalSplashSeen(seasonalTheme.dismissKey);
    }
    setSplashAutoOpen(false);
  }, [splashPreviewTheme, seasonalTheme]);

  // QA09: Queue/defer SetupReminderModal whenever another modal, Pomodoro Focus, or active text input is in progress
  const hasAnyBlockingModalOpen =
    taskModalOpen ||
    importModalOpen ||
    examImportOpen ||
    transcriptModalOpen ||
    drlImportModalOpen ||
    Boolean(drlEventModalStatus) ||
    focusModalOpen ||
    guideOpen ||
    notifOpen ||
    Boolean(editingCourseLink);

  // Auto-open Push & Account activation checklist on entry for guests or devices without Push
  useEffect(() => {
    if (hasAnyBlockingModalOpen) return;
    const seasonalSplashOpen = Boolean(
      splashPreviewTheme || (splashAutoOpen && seasonalTheme),
    );
    const eligible = shouldAutoShowSetupReminder({
      authReady,
      dataReady,
      pushChecked,
      isLoggedIn: Boolean(user),
      pushActiveOnDevice,
      mutedPermanently: isSetupReminderMuted(),
      dismissedThisSession: isSetupReminderDismissedThisSession(),
      seasonalSplashOpen,
    });
    if (!eligible) return;
    const timer = window.setTimeout(() => {
      // Never interrupt child dialogs (e.g. Bảng màu / Swap / Merge) or active form typing
      if (document.querySelector('[role="dialog"]')) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName?.toLowerCase() ?? '';
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        activeEl?.isContentEditable
      ) {
        return;
      }
      setSetupReminderOpen(true);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [
    hasAnyBlockingModalOpen,
    authReady,
    dataReady,
    pushChecked,
    user,
    pushActiveOnDevice,
    splashPreviewTheme,
    splashAutoOpen,
    seasonalTheme,
  ]);

  // Check if Admin replied / updated status on any feedback submitted by this user -> show toast & Bell notice!
  useEffect(() => {
    if (!authReady || !isOnline) return;
    let cancelled = false;
    let lastCheckedAt = 0;

    const checkReplies = () => {
      const nowMs = Date.now();
      if (nowMs - lastCheckedAt < 90_000) return;
      lastCheckedAt = nowMs;
      void fetchMyResolvedFeedbacks().then((list) => {
        if (cancelled) return;
        setResolvedFeedbacks(list);
        const seen = loadSeenResolvedFeedbackIds();
        const fresh = list.filter((fb) => {
          const verKey = getFeedbackNoticeSeenKey(fb);
          if (seen.has(verKey)) return false;
          // Backward compatibility: if only bare fb.id was marked seen and no newer repliedAt exists
          if (seen.has(fb.id) && (!fb.repliedAt || fb.repliedAt === fb.resolvedAt)) {
            return false;
          }
          return true;
        });
        if (fresh.length > 0) {
          const copy = buildFeedbackResolvedNoticeCopy(fresh[0]);
          markResolvedFeedbacksSeen(fresh.map((f) => getFeedbackNoticeSeenKey(f)));
          showToast(`${copy.title} ${copy.body.replace(/\n+/g, ' ')}`, {
            label: 'Xem thông báo',
            onAction: () => setNotifOpen(true),
          });
        }
      });
    };

    checkReplies();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkReplies();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [authReady, isOnline, user?.id, showToast]);

  const inAppNotifications = useMemo(
    () =>
      buildInAppNotifications({
        tasks,
        sessions: displayedSessions,
        exams,
        weather: weatherInsight,
        seasonalTheme,
        resolvedFeedbacks,
        lmsIcsUrl: settings.lmsIcsUrl,
        lmsUrlUpdatedAt,
        semesterKey: settings.semesterKey,
        isLoggedIn: authReady ? Boolean(user) : true,
        pushActiveOnDevice: pushChecked ? pushActiveOnDevice : true,
        isIosBrowser: isIosNeedsInstallForPush(),
        now,
      }),
    [
      tasks,
      displayedSessions,
      exams,
      weatherInsight,
      seasonalTheme,
      resolvedFeedbacks,
      settings.lmsIcsUrl,
      lmsUrlUpdatedAt,
      settings.semesterKey,
      authReady,
      user,
      pushChecked,
      pushActiveOnDevice,
      now,
    ],
  );

  // Auto-recover exams from `oumate-exam-*` tasks ONLY in pure offline Guest mode.
  // For signed-in accounts, syncEngine Step 5 already performs authoritative recovery
  // AFTER pulling remoteExtras.exams from Supabase (preventing mid-sync overwrite races!).
  useEffect(() => {
    if (!authReady || user || isLoggedInForUi) return;
    if (exams.length > 0 || tasks.length === 0) return;
    if (loadExtrasSyncMeta().examsUpdatedAt) return;
    const recovered = reconstructExamsFromTasks(tasks);
    if (recovered.length === 0) return;
    const saved = saveExams(recovered);
    setExams(saved);
  }, [authReady, user, isLoggedInForUi, exams.length, tasks]);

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
    options?: ConfirmExamOptions,
  ) => {
    const res = await confirmExamImportLocal(incoming, createReminderTasks, {
      replaceExamIds: options?.replaceExamIds,
    });
    setExams(res.savedExams);

    if (navigator.onLine) void syncWithCloud();

    const parts: string[] = [`Đã lưu ${incoming.length} môn thi`];
    if (res.removedOldExamIds.length > 0) {
      parts.push(`đã dời ${res.removedOldExamIds.length} lịch cũ`);
    }
    if (res.createdTaskCount > 0 || res.updatedTaskCount > 0) {
      const taskBits: string[] = [];
      if (res.createdTaskCount > 0) taskBits.push(`+${res.createdTaskCount} nhắc mới`);
      if (res.updatedTaskCount > 0) taskBits.push(`cập nhật ${res.updatedTaskCount} nhắc`);
      parts.push(taskBits.join(', '));
    }
    showToast(`${parts.join(' • ')}!`);
  };

  const handleDeleteExam = (id: string) => {
    const removed = exams.find((e) => e.id === id);
    void deleteExamsWithLinkedTasksLocal([id]).then(
      ({ prevExams, nextExams, removedTasksSnapshot }) => {
        setExams(nextExams);
        showToast(
          removed
            ? `Đã xóa lịch thi "${removed.courseName}"${removedTasksSnapshot.length > 0 ? ' và việc nhắc liên kết' : ''}.`
            : 'Đã xóa lịch thi.',
          removed
            ? {
                label: 'Hoàn tác',
                onAction: () => {
                  void restoreExamsWithLinkedTasksLocal(
                    prevExams,
                    removedTasksSnapshot,
                  ).then((restored) => {
                    setExams(restored);
                    showToast('Đã khôi phục lịch thi và việc nhắc.');
                    if (navigator.onLine) void runCloudSync();
                  });
                },
              }
            : undefined,
        );
        if (navigator.onLine) void runCloudSync();
      },
    );
  };

  const handleClearPastExams = () => {
    const pastIds = exams
      .filter((e) => formatExamCountdown(e, now).urgency === 'past')
      .map((e) => e.id);
    if (pastIds.length === 0) return;
    const keptCount = exams.length - pastIds.length;
    setConfirmDialog({
      title: 'Dọn các lịch thi đã hoàn thành?',
      message: `Xóa gọn ${pastIds.length} môn thi đã qua cùng việc nhắc liên kết (giữ nguyên ${keptCount} môn sắp tới).`,
      confirmLabel: `Dọn ${pastIds.length} môn đã qua`,
      onConfirm: async () => {
        const { prevExams, nextExams, removedTasksSnapshot } =
          await deleteExamsWithLinkedTasksLocal(pastIds);
        setExams(nextExams);
        showToast(`Đã dọn ${pastIds.length} lịch thi đã qua.`, {
          label: 'Hoàn tác',
          onAction: () => {
            void restoreExamsWithLinkedTasksLocal(prevExams, removedTasksSnapshot).then(
              (restored) => {
                setExams(restored);
                showToast('Đã khôi phục lại lịch thi và việc nhắc.');
                if (navigator.onLine) void runCloudSync();
              },
            );
          },
        });
        if (navigator.onLine) void runCloudSync();
      },
    });
  };

  const handleClearExams = () => {
    if (exams.length === 0) return;
    const allIds = exams.map((e) => e.id);
    setConfirmDialog({
      title: 'Xóa toàn bộ lịch thi?',
      message: `Bạn sắp xóa ${allIds.length} lịch thi và các việc nhắc tự tạo đi kèm khỏi máy và Cloud. Bạn vẫn có thể bấm Hoàn tác ngay sau khi xóa hoặc nhập lại từ file Excel lịch thi.`,
      confirmLabel: `Xóa ${allIds.length} lịch thi`,
      onConfirm: async () => {
        const { prevExams, nextExams, removedTasksSnapshot } =
          await deleteExamsWithLinkedTasksLocal(allIds);
        setExams(nextExams);
        showToast('Đã xóa toàn bộ lịch thi và việc nhắc liên kết.', {
          label: 'Hoàn tác',
          onAction: () => {
            void restoreExamsWithLinkedTasksLocal(prevExams, removedTasksSnapshot).then(
              (restored) => {
                setExams(restored);
                showToast(`Đã khôi phục ${prevExams.length} lịch thi và việc nhắc.`);
                if (navigator.onLine) void runCloudSync();
              },
            );
          },
        });
        if (navigator.onLine) void runCloudSync();
      },
    });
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
        title: `[${meta.shortBadge}] ${session.courseName}${note.trim() ? `: ${note.trim()}` : ''}`,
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
    const isPersonal = getTaskCategory(payload) === 'personal';
    await saveTaskLocal(payload);
    showToast(
      payload.id
        ? isPersonal
          ? 'Đã cập nhật việc cá nhân!'
          : 'Đã cập nhật Task!'
        : isPersonal
          ? 'Đã thêm việc cá nhân mới!'
          : 'Đã thêm Task mới!',
    );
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
              showToast('Đã hoàn tác, khôi phục lại trạng thái trước đó.');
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
    const target = tasks.find((t) => t.id === id);
    await softDeleteTaskLocal(id);
    showToast(
      target ? `Đã xóa "${target.title}".` : 'Đã xóa công việc.',
      target
        ? {
            label: 'Hoàn tác',
            onAction: () => {
              void db.tasks
                .update(id, {
                  deletedAt: null,
                  updatedAt: new Date().toISOString(),
                  dirty: true,
                })
                .then(() => {
                  showToast('Đã khôi phục công việc.');
                  if (navigator.onLine) void runCloudSync();
                });
            },
          }
        : undefined,
    );
    if (navigator.onLine) void runCloudSync();
  };

  const handleMarkOverdueDone = async () => {
    const overdueCount = tasks.filter(
      (t) =>
        !t.deletedAt &&
        !isTaskEffectivelyClosed(t, now) &&
        new Date(t.dueAt).getTime() < now.getTime(),
    ).length;
    if (overdueCount === 0) return;

    setConfirmDialog({
      title: 'Đánh dấu xong các việc quá hạn?',
      message: `Hệ thống sẽ chuyển ${overdueCount} công việc đã quá hạn sang trạng thái Hoàn thành.`,
      confirmLabel: `Đánh dấu xong (${overdueCount})`,
      onConfirm: async () => {
        const count = await markOverdueTasksDoneLocal(now);
        if (count > 0) {
          showToast(`Đã đánh dấu Hoàn thành cho ${count} bài quá hạn!`);
          if (navigator.onLine) void runCloudSync();
        }
      },
    });
  };

  const handleConfirmExcelImport = async (
    result: ParsedOuExcelResult,
    preset: CampusPresetId,
    mode: 'merge' | 'replace_semester' = 'merge',
  ) => {
    // T04: Never save or report success on 0 valid sessions
    if (!result.sessions || result.sessions.length === 0) {
      showToast('File TKB không có buổi học hợp lệ nào để lưu.');
      return;
    }

    const { inserted, updated, unchanged, archivedOld } =
      await importSemesterSessionsLocal(result.semesterKey, result.sessions, { mode });

    const distinctSemesters = Array.from(
      new Set(result.sessions.map((s) => s.semesterKey).filter(Boolean)),
    ).sort();
    const newestImportedSem =
      distinctSemesters[distinctSemesters.length - 1] || result.semesterKey;

    const hasNewerOrCurrentSessions =
      Boolean(settings.semesterKey) &&
      newestImportedSem < settings.semesterKey &&
      sessions.some(
        (s) =>
          !s.deletedAt &&
          Boolean(s.semesterKey) &&
          (s.semesterKey > newestImportedSem || s.semesterKey === settings.semesterKey),
      );

    // C01: Mark settingsDirty: true so semester_key & campus_preset sync to Supabase & device B!
    await updateSettings({
      campusPreset: preset,
      ...(hasNewerOrCurrentSessions ? {} : { semesterKey: newestImportedSem }),
      settingsDirty: true,
    });

    // View newly imported semester immediately while preserving active semesterKey if older
    setSelectedScheduleSemester(hasNewerOrCurrentSessions ? newestImportedSem : null);

    const semLabel =
      distinctSemesters.length > 1
        ? `HK ${distinctSemesters.join(', ')}`
        : `HK ${newestImportedSem}`;
    const summaryParts = [
      `+${inserted} mới`,
      ...(updated > 0 ? [`${updated} cập nhật`] : []),
      ...(unchanged > 0 ? [`${unchanged} giữ nguyên`] : []),
      ...(archivedOld > 0 ? [`-${archivedOld} thay thế`] : []),
    ];
    showToast(
      hasNewerOrCurrentSessions
        ? `Đã cập nhật TKB ${semLabel} (${summaryParts.join(', ')}), giữ nguyên kỳ hiện tại ${settings.semesterKey}!`
        : `Đã cập nhật TKB ${semLabel} (${summaryParts.join(', ')})!`,
    );
    navigateTab('schedule', 'official');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleConfirmTranscriptImport = async (
    result: ParsedTranscriptResult,
    options?: TranscriptMergeOptions,
  ) => {
    const hasActionableSummary = (result.semesters ?? []).some(
      (s) =>
        s.termGpa4 !== null ||
        s.termCredits !== null ||
        s.cumGpa4 !== null ||
        s.cumCredits !== null ||
        s.drlScore !== null ||
        s.cumDrlScore !== null ||
        Boolean(s.drlRank) ||
        Boolean(s.academicRank),
    );
    if ((!result.grades || result.grades.length === 0) && !hasActionableSummary) {
      showToast('Không có dòng điểm hoặc tổng kết hợp lệ nào để lưu.');
      return;
    }
    const {
      gradeCount,
      semesterCount,
      addedCount,
      updatedCount,
      keptCount,
      protectedFinalCount,
      summaryUpdatedCount,
      protectedSummaryCount,
    } = await importTranscriptLocal(result.grades, result.semesters, options);

    // G06 & G07: Immediately reconcile persisted simulator state so no duplicate/stale predictions survive
    const latestGrades = await db.gradeRecords.toArray();
    cleanupSimulatorStorageForGrades(latestGrades);

    const detailBits = [
      `+${addedCount} mới`,
      ...(updatedCount > 0 ? [`${updatedCount} cập nhật`] : []),
      ...(summaryUpdatedCount > 0 ? [`ĐRL/tổng kết ${summaryUpdatedCount} kỳ`] : []),
      ...(keptCount > 0 ? [`${keptCount} giữ`] : []),
      ...(protectedFinalCount > 0 ? [`bảo toàn ${protectedFinalCount} điểm chốt`] : []),
      ...(protectedSummaryCount > 0 ? [`giữ tổng kết ${protectedSummaryCount} kỳ`] : []),
    ];
    showToast(
      `Đã lưu bảng điểm (${gradeCount} môn • ${semesterCount} kỳ: ${detailBits.join(', ')})!`,
    );
    if (navigator.onLine) void syncWithCloud();
  };

  const handleSelectDrlSemester = (sem: string) => {
    const norm = normalizeOuSemesterKey(sem);
    setSelectedDrlSemester(norm);
    if (isValidOuSemesterKey(norm)) {
      saveDrlViewedSemester(norm);
    }
  };

  // Independent DRL viewed semester: saved choice -> latest DRL earned semester -> settings fallback (DR08!)
  const activeDrlSemester = useMemo(() => {
    if (selectedDrlSemester) return normalizeOuSemesterKey(selectedDrlSemester);
    const earnedValidSems = drlActivities
      .filter((a) => !a.deletedAt && a.status === 'earned' && isValidOuSemesterKey(a.semesterKey))
      .map((a) => normalizeOuSemesterKey(a.semesterKey))
      .sort((a, b) => b.localeCompare(a));
    if (earnedValidSems.length > 0) return earnedValidSems[0];
    return normalizeOuSemesterKey(settings.semesterKey || '20261', '20261');
  }, [selectedDrlSemester, drlActivities, settings.semesterKey]);

  // All known context semesters (TKB + Transcript + DRL + Settings) so DR10 never hides 20261 from 20253!
  const allKnownContextSemesters = useMemo(() => {
    const set = new Set<string>();
    if (settings.semesterKey) set.add(settings.semesterKey);
    for (const s of sessions) if (!s.deletedAt && s.semesterKey) set.add(s.semesterKey);
    for (const sum of semesterSummaries) if (sum.semesterOrder > 0) set.add(String(sum.semesterOrder));
    for (const g of gradeRecords) if (!g.deletedAt && g.semesterOrder > 0) set.add(String(g.semesterOrder));
    for (const d of drlActivities) if (!d.deletedAt && d.semesterKey) set.add(d.semesterKey);
    return Array.from(set);
  }, [settings.semesterKey, sessions, semesterSummaries, gradeRecords, drlActivities]);

  const handleConfirmDrlImport = async (
    result: ParsedDrlResult,
    targetSemesterKey: string,
    options: DrlMergeOptions & { sourceName?: string },
  ) => {
    const commit = await importDrlMergePlanLocal(result, targetSemesterKey, options);
    handleSelectDrlSemester(commit.semesterKey);
    setDrlBatches(loadDrlImportBatches());

    const semShort = formatOuSemesterShort(commit.semesterKey);
    if (commit.writtenCount === 0) {
      // DR17: Accurate 0-change notification (never prints "+Xđ" on identical re-import!)
      showToast(
        `Không có thay đổi mới ở ${semShort} (giữ nguyên ${commit.afterCount} minh chứng • ${commit.afterCappedScore}đ).`,
      );
      return;
    }

    const parts = [
      ...(commit.addedCount > 0 ? [`+${commit.addedCount} mới`] : []),
      ...(commit.updatedCount > 0 ? [`${commit.updatedCount} cập nhật`] : []),
      ...(commit.removedCount > 0 ? [`${commit.removedCount} hủy`] : []),
      ...(commit.unchangedCount > 0 ? [`${commit.unchangedCount} giữ nguyên`] : []),
    ];
    showToast(
      `Đã lưu ĐRL ${semShort}: ${parts.join(', ')} (tổng ${commit.afterCount} MC • ${commit.afterCappedScore}đ)!`,
    );
    if (navigator.onLine) void syncWithCloud();
  };

  const handleRollbackDrlBatch = async (batchId: string) => {
    const res = await rollbackDrlImportBatchLocal(batchId);
    setDrlBatches(loadDrlImportBatches());
    if (!res.ok) {
      showToast('Lần nhập này đã được hoàn tác trước đó.');
      return;
    }
    const conflictNote =
      res.skippedConflictIds.length > 0
        ? ` (bỏ qua ${res.skippedConflictIds.length} dòng đã chỉnh sửa sau đó)`
        : '';
    showToast(
      `Đã hoàn tác lần nhập ${formatOuSemesterShort(res.semesterKey)}: Khôi phục ${res.restoredCount}, gỡ ${res.deletedCount} dòng${conflictNote}.`,
    );
    if (navigator.onLine) void syncWithCloud();
  };

  const handleMoveDrlBatchSemester = async (batchId: string, nextSemesterKey: string) => {
    const res = await moveDrlImportBatchSemesterLocal(batchId, nextSemesterKey);
    setDrlBatches(loadDrlImportBatches());
    if (!res.ok) {
      showToast('Không thể chuyển kỳ cho lần nhập này.');
      return;
    }
    handleSelectDrlSemester(res.toSemester);
    showToast(
      `Đã chuyển ${res.movedCount} minh chứng từ ${formatOuSemesterShort(res.fromSemester)} sang ${formatOuSemesterShort(res.toSemester)}!`,
    );
    if (navigator.onLine) void syncWithCloud();
  };

  const handleEditDrlActivityTitle = async (id: string, nextTitle: string) => {
    await updateDrlActivityTitleLocal(id, nextTitle);
    showToast('Đã cập nhật tên hiển thị (sẽ được giữ nguyên qua các lần nhập PDF sau).');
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
      showToast('Đã lưu sự kiện ĐRL & tạo lịch nhắc săn slot qua Push!');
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
    showToast('Đã tạo lịch nhắc săn slot ĐRL qua Push trên App!');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleDeleteDrlActivity = async (id: string) => {
    const target = drlActivities.find((d) => d.id === id);
    await softDeleteDrlActivityLocal(id);
    showToast(
      target ? `Đã xóa mục ĐRL "${target.eventName}".` : 'Đã xóa mục ĐRL.',
      target
        ? {
            label: 'Hoàn tác',
            onAction: () => {
              void db.drlActivities
                .update(id, {
                  deletedAt: null,
                  updatedAt: new Date().toISOString(),
                  dirty: true,
                })
                .then(() => {
                  showToast('Đã khôi phục mục ĐRL.');
                  if (navigator.onLine) void runCloudSync();
                });
            },
          }
        : undefined,
    );
    if (navigator.onLine) void runCloudSync();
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
    showToast(
      patch.timetablePalette !== undefined
        ? 'Đã lưu bảng màu Thời khóa biểu!'
        : 'Đã lưu cài đặt.',
    );
    if (needsCloud && navigator.onLine) void syncWithCloud();
  };

  return (
    <>
      <SeasonalAmbientLayer theme={seasonalTheme} paused={focusModalOpen} />
      <Layout
        activeTab={activeTab}
        onChangeTab={navigateTab}
        effectiveTheme={effectiveTheme}
        onToggleTheme={() => void handleToggleTheme()}
        seasonalTheme={seasonalTheme}
        isOnline={isOnline}
        isLoggedIn={isLoggedInForUi}
        isSyncing={isSyncing}
        syncError={syncError}
        dirtyCount={dirtyCount}
        urgentCount={urgentCount}
        unreadNotifCount={unreadNotifCount}
        onOpenNotifications={() => setNotifOpen(true)}
        onOpenAuth={handleOpenAuth}
        onOpenGuide={() => setGuideOpen(true)}
        onOpenFeedback={handleOpenFeedback}
        onSyncNow={() => void handleSyncNow()}
      >
        {activeTab === 'dashboard' && (
          <DashboardPage
            now={now}
            sessions={displayedSessions}
            tasks={tasks}
            exams={exams}
            sessionMarkers={sessionMarkers}
            seasonalTheme={seasonalTheme}
            isSeasonalPreview={isSeasonalPreview}
            semesterKey={settings.semesterKey || '20261'}
            courseLinks={settings.courseLinks ?? {}}
            lastSyncedAt={settings.lastSyncedAt}
            isLoggedIn={isLoggedInForUi}
            authReady={authReady}
            dataReady={dataReady}
            pushChecked={pushChecked}
            pushActiveOnDevice={pushActiveOnDevice}
            hasGrades={gradeRecords.length > 0}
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
            onOpenTranscriptImport={() => setTranscriptModalOpen(true)}
            onOpenAuth={handleOpenAuth}
            onOpenGuide={() => setGuideOpen(true)}
            onOpenSetupReminder={() => setSetupReminderOpen(true)}
            onGoSchedule={() => navigateTab('schedule', 'official')}
            onGoExams={() => navigateTab('schedule', 'exams')}
            onGoTasks={() => navigateTab('tasks')}
            onGoGradeSimulator={() => navigateTab('grades', 'simulator')}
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
            sessions={displayedSessions}
            grades={gradeRecords}
            exams={exams}
            sessionMarkers={sessionMarkers}
            attendanceMap={attendanceMap}
            courseNotes={courseNotes}
            campusPreset={settings.campusPreset}
            customHours={settings.customHours}
            customCampuses={settings.customCampuses ?? []}
            semesterKey={settings.semesterKey || '20261'}
            selectedSemester={selectedScheduleSemester}
            onSelectSemester={setSelectedScheduleSemester}
            courseLinks={settings.courseLinks ?? {}}
            timetablePalette={settings.timetablePalette}
            initialSectionTab={scheduleSectionTab}
            sectionTabTrigger={scheduleSectionTrigger}
            onUpdateTimetablePalette={(timetablePalette) =>
              handleUpdateSettings({ timetablePalette })
            }
            onOpenImport={() => setImportModalOpen(true)}
            onOpenExamImport={() => setExamImportOpen(true)}
            onDeleteExam={handleDeleteExam}
            onClearPastExams={handleClearPastExams}
            onClearExams={handleClearExams}
            onSaveSessionMarker={handleSaveSessionMarker}
            onUpdateAttendance={handleUpdateAttendance}
            onSaveCourseNote={handleSaveCourseNote}
            onEditCourseLink={(courseCode, courseName) =>
              setEditingCourseLink({ courseCode, courseName })
            }
            onPlannerDirty={handleExtrasDirty}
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
            exams={exams}
            now={now}
            semesterKey={settings.semesterKey || '20261'}
            initialSubTab={gradesSubTab}
            subTabTrigger={gradesSubTabTrigger}
            onOpenImport={() => setTranscriptModalOpen(true)}
            onSimDirty={handleExtrasDirty}
          />
        )}

        {activeTab === 'drl' && (
          <DrlPage
            semesterKey={settings.semesterKey || '20261'}
            selectedSemester={activeDrlSemester}
            onSelectSemester={handleSelectDrlSemester}
            activities={drlActivities}
            summaries={semesterSummaries}
            contextSemesters={allKnownContextSemesters}
            recentBatches={drlBatches}
            onOpenImport={() => setDrlImportModalOpen(true)}
            onOpenAddEvent={(st) => setDrlEventModalStatus(st)}
            onMarkEventEarned={handleMarkDrlEventEarned}
            onCreateReminderForEvent={handleCreateReminderForDrlEvent}
            onDeleteActivity={handleDeleteDrlActivity}
            onEditActivityTitle={handleEditDrlActivityTitle}
            onRollbackBatch={handleRollbackDrlBatch}
            onMoveBatchSemester={handleMoveDrlBatchSemester}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPage
            settings={settings}
            user={user}
            tasks={tasks}
            sessions={displayedSessions}
            syncLogs={syncLogs}
            dirtyCount={dirtyCount}
            weatherInsight={weatherInsight}
            initialAuthMode={settingsAuthMode}
            authModeTrigger={settingsAuthTrigger}
            initialSection={settingsSection}
            sectionTrigger={settingsSectionTrigger}
            onUpdateSettings={handleUpdateSettings}
            onSyncNow={handleSyncNow}
            onAuthChanged={refreshAuth}
            onPreviewSeasonalSplash={(themeSpec) => setSplashPreviewTheme(themeSpec)}
            onPreviewMascotHour={(hour) => setMascotPreviewHour(hour)}
          />
        )}
      </Layout>

      {/* Modals */}
      <SeasonalSplashModal
        theme={splashPreviewTheme ?? (splashAutoOpen ? seasonalTheme : null)}
        open={Boolean(splashPreviewTheme || (splashAutoOpen && seasonalTheme))}
        isPreview={Boolean(splashPreviewTheme)}
        onClose={handleCloseSeasonalSplash}
      />
      <UserGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <NotificationCenterModal
        open={notifOpen}
        items={inAppNotifications}
        readIds={readNotifIds}
        hasImportedSchedule={sessions.some((s) => !s.deletedAt)}
        onMarkRead={handleMarkNotifRead}
        onMarkAllRead={handleMarkAllNotifsRead}
        onNavigateTab={navigateTab}
        onOpenImport={() => setImportModalOpen(true)}
        onOpenSetupReminder={() => setSetupReminderOpen(true)}
        onConfirmFeedback={handleConfirmFeedbackResolution}
        onClose={() => setNotifOpen(false)}
      />

      <SetupReminderModal
        open={setupReminderOpen}
        isLoggedIn={Boolean(user)}
        pushActiveOnDevice={pushActiveOnDevice}
        onOpenAuth={handleOpenAuth}
        onOpenPushSettings={handleOpenPushSettings}
        onPushActivated={() => {
          setPushActiveOnDevice(true);
          setPushChecked(true);
          showToast('Đã bật thông báo Push thành công trên thiết bị này!');
        }}
        onClose={() => setSetupReminderOpen(false)}
      />

      <ExamImportModal
        open={examImportOpen}
        existingExams={exams}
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
          existingSessions={sessions}
          defaultPreset={settings.campusPreset}
          customHours={settings.customHours}
          customCampuses={settings.customCampuses ?? []}
          onConfirmImport={handleConfirmExcelImport}
          onClose={() => setImportModalOpen(false)}
        />
      )}

      {transcriptModalOpen && (
        <TranscriptImportModal
          existingGrades={gradeRecords}
          existingSummaries={semesterSummaries}
          onConfirm={handleConfirmTranscriptImport}
          onClose={() => setTranscriptModalOpen(false)}
        />
      )}

      {drlImportModalOpen && (
        <DrlImportModal
          defaultSemesterKey={activeDrlSemester}
          activeTkbSemesterKey={settings.semesterKey}
          availableContextSemesters={allKnownContextSemesters}
          existingActivities={drlActivities}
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

      {/* Destructive Action Confirmation Dialog */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ou-confirm-dialog-title"
            className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3
                id="ou-confirm-dialog-title"
                className="text-base font-bold text-white"
              >
                {confirmDialog.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {confirmDialog.message}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  void fn();
                }}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Official OUMate Mascot "Ú" — Cozy Late-Night Owl (22:00–04:59) */}
      <NightOwlBot
        sessions={displayedSessions}
        tasks={tasks}
        now={now}
        manualPreviewHour={mascotPreviewHour}
        onEndManualPreview={() => setMascotPreviewHour(null)}
        suppressed={
          focusModalOpen ||
          splashAutoOpen ||
          Boolean(splashPreviewTheme) ||
          taskModalOpen ||
          importModalOpen ||
          examImportOpen ||
          transcriptModalOpen ||
          drlImportModalOpen ||
          Boolean(drlEventModalStatus) ||
          notifOpen ||
          guideOpen ||
          Boolean(confirmDialog)
        }
      />

      {/* Mobile Floating Toast (always visible even when scrolled down; sits below top header & never covers bottom tab bar) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="md:hidden fixed top-[calc(env(safe-area-inset-top)+4.25rem)] inset-x-3 z-[85] pointer-events-none flex justify-center"
        >
          <div className="pointer-events-auto w-full max-w-md px-3.5 py-2.5 rounded-2xl bg-slate-800/95 text-slate-100 text-xs font-medium border border-slate-700 shadow-2xl backdrop-blur flex items-center justify-between gap-2">
            <span className="min-w-0 leading-snug">{toast.msg}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    const fn = toast.onAction;
                    setToast(null);
                    fn?.();
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap cursor-pointer"
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Đóng thông báo"
                className="px-1.5 py-0.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-700 text-xs font-bold cursor-pointer"
              >
                ×
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="hidden md:flex fixed bottom-6 right-6 max-w-md z-50 px-4 py-3 rounded-2xl bg-slate-800/95 text-slate-100 text-sm font-medium border border-slate-700 shadow-2xl backdrop-blur items-center justify-between gap-3"
        >
          <span className="min-w-0 leading-snug">{toast.msg}</span>
          <div className="flex items-center gap-2 shrink-0">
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
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Đóng thông báo"
              className="px-1.5 py-0.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 text-sm font-bold cursor-pointer"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default App;
