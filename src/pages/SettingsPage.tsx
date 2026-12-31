import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudRain,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  Link2,
  LogOut,
  Monitor,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import type {
  AppSettings,
  ClassSession,
  CustomCampus,
  CustomScheduleHours,
  SyncLogItem,
  TaskItem,
} from '../types/models';
import {
  CAMPUS_PRESETS,
  OU_EXTRA_CAMPUS_SUGGESTIONS,
} from '../lib/campusPresets';
import {
  isSupabaseConfigured,
  supabase,
  supabaseDebugInfo,
} from '../lib/supabaseClient';
import {
  getCurrentBrowserPushEndpoint,
  isIosNeedsInstallForPush,
  listRegisteredPushDevices,
  removeRegisteredPushDevice,
  sendTestPushNotification,
  subscribeWebPush,
  type RegisteredPushDevice,
} from '../lib/pushClient';
import { saveLmsIcsUrl, triggerImmediateLmsSync } from '../lib/syncEngine';
import {
  evaluateLmsLinkHealth,
  loadLmsUrlUpdatedAt,
  loadLmsVerifyState,
  subscribeLmsUrlUpdatedAt,
  subscribeLmsVerifyState,
  type LmsVerifyState,
} from '../lib/lmsLinkHealth';
import {
  getActiveProfileOwner,
  handleProfileLogoutCleanup,
  inspectWorkspaceData,
  prepareWorkspaceForLogin,
  type WorkspaceSummary,
} from '../lib/profileIsolation';
import { forceRefreshPwaApp } from '../lib/pwaUpdate';
import {
  canPromptNativeInstall,
  isAndroidDevice,
  isStandaloneDisplayMode,
  subscribePwaInstall,
  triggerNativePwaInstall,
} from '../lib/pwaInstall';
import { buildEveningReport } from '../lib/eveningReport';
import type { CampusWeatherInsight } from '../lib/campusWeather';
import {
  exportOumateBackup,
  restoreOumateBackup,
  validateOumateBackup,
} from '../lib/backupRestore';
import { downloadTextFile } from '../lib/icsExporter';
import { formatDateTimeVN } from '../lib/dateUtils';
import { formatReminderLabel } from '../lib/reminderLogic';
import type { SeasonalThemeSpec } from '../lib/seasonalTheme';
import { PersonalizationSection } from '../components/PersonalizationSection';
import { FeedbackSection } from '../components/FeedbackSection';
import { OwnerStatsSection } from '../components/OwnerStatsSection';
import { UserGuideModal } from '../components/UserGuideModal';
import { MascotUSvg } from '../components/MascotUSvg';
import {
  isMascotUEnabled,
  setMascotUEnabled,
  subscribeMascotUEnabled,
} from '../lib/nightOwlBot';
import { notifyNewAccountSignup } from '../lib/usageClient';

export type SettingsAuthMode = 'login' | 'signup';
export type SettingsFocusSection = 'cloud' | 'notifications' | 'feedback' | 'stats';

interface SettingsPageProps {
  settings: AppSettings;
  user: User | null;
  tasks: TaskItem[];
  sessions: ClassSession[];
  syncLogs: SyncLogItem[];
  dirtyCount?: number;
  weatherInsight: CampusWeatherInsight | null;
  initialAuthMode?: SettingsAuthMode;
  authModeTrigger?: number;
  initialSection?: SettingsFocusSection | null;
  sectionTrigger?: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onAuthChanged: () => Promise<void>;
  onPreviewSeasonalSplash?: (theme: SeasonalThemeSpec) => void;
  onPreviewMascotHour?: (hour: number) => void;
}

const REMINDER_OPTIONS = [10080, 4320, 1440, 360, 120, 30];
const EVENING_TIME_OPTIONS = ['19:30', '20:00', '20:30', '21:00', '21:30', '22:00', '22:30'];

function formatSupabaseAuthError(rawMessage: string): string {
  const msg = rawMessage.toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return 'Email hoặc mật khẩu chưa đúng. Vui lòng kiểm tra lại.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Email chưa được xác nhận. Hãy kiểm tra hộp thư (hoặc Spam) để xác thực.';
  }
  if (msg.includes('signups not allowed') || msg.includes('signup is disabled')) {
    return 'Đăng ký tài khoản mới đã được tắt. Hãy dùng tài khoản cá nhân đã tạo trên Supabase.';
  }
  if (msg.includes('user already registered')) {
    return 'Email này đã được đăng ký. Vui lòng chuyển sang đăng nhập.';
  }
  if (msg.includes('too many requests') || msg.includes('rate limit')) {
    return 'Bạn thử lại quá nhiều lần liên tiếp. Vui lòng đợi vài phút rồi thử lại.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Không thể kết nối máy chủ xác thực. Kiểm tra lại mạng và thử lại.';
  }
  return rawMessage;
}

export function SettingsPage({
  settings,
  user,
  tasks,
  sessions,
  syncLogs,
  dirtyCount = 0,
  weatherInsight,
  initialAuthMode,
  authModeTrigger,
  initialSection,
  sectionTrigger,
  onUpdateSettings,
  onSyncNow,
  onAuthChanged,
  onPreviewSeasonalSplash,
  onPreviewMascotHour,
}: SettingsPageProps) {
  const allowSignup = import.meta.env.VITE_ALLOW_SIGNUP !== 'false';
  const [mascotUEnabled, setMascotUEnabledState] = useState<boolean>(() => isMascotUEnabled());
  const [showMascotPreviewPicker, setShowMascotPreviewPicker] = useState(false);

  useEffect(() => subscribeMascotUEnabled(setMascotUEnabledState), []);
  const [authMode, setAuthMode] = useState<SettingsAuthMode>(
    allowSignup && initialAuthMode === 'signup' ? 'signup' : 'login',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authStatus, setAuthStatus] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  // C02 & X02: Logout confirmation & Guest-to-Account workspace decision
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [logoutKeepLocal, setLogoutKeepLocal] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [pendingGuestMerge, setPendingGuestMerge] = useState<{
    userId: string;
    summary: WorkspaceSummary;
  } | null>(null);

  const [pushStatus, setPushStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [localPushEndpoint, setLocalPushEndpoint] = useState<string | null>(null);
  const [pushDevices, setPushDevices] = useState<RegisteredPushDevice[]>([]);
  const [pushDevicesLoading, setPushDevicesLoading] = useState(false);
  const [pushDevicesOpen, setPushDevicesOpen] = useState(false);
  const [removingDeviceId, setRemovingDeviceId] = useState<string | null>(null);
  const localPushReady = Boolean(localPushEndpoint);

  const refreshPushDevices = async () => {
    setPushDevicesLoading(true);
    try {
      const [ep, devices] = await Promise.all([
        getCurrentBrowserPushEndpoint(),
        user ? listRegisteredPushDevices() : Promise.resolve([]),
      ]);
      setLocalPushEndpoint(ep);
      setPushDevices(devices);
    } finally {
      setPushDevicesLoading(false);
    }
  };

  useEffect(() => {
    void refreshPushDevices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, settings.pushEnabled]);

  const [lmsStatus, setLmsStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [lmsBusy, setLmsBusy] = useState(false);

  const [lmsUrlInput, setLmsUrlInput] = useState(settings.lmsIcsUrl ?? '');
  const [lmsUrlUpdatedAt, setLmsUrlUpdatedAt] = useState(() => loadLmsUrlUpdatedAt());
  const [lmsVerifyState, setLmsVerifyState] = useState<LmsVerifyState | null>(() =>
    loadLmsVerifyState(),
  );
  const [showLmsUrl, setShowLmsUrl] = useState(false);
  const [lmsUrlSaving, setLmsUrlSaving] = useState(false);
  const [lmsUrlMsg, setLmsUrlMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const [appUpdating, setAppUpdating] = useState(false);
  const [appUpdateMsg, setAppUpdateMsg] = useState<string | null>(null);
  const [canInstallApp, setCanInstallApp] = useState(() => canPromptNativeInstall());
  const [isInstalledPwa, setIsInstalledPwa] = useState(() => isStandaloneDisplayMode());
  const [installMsg, setInstallMsg] = useState<string | null>(null);
  const [eveningTestBusy, setEveningTestBusy] = useState(false);
  const [eveningTestMsg, setEveningTestMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const [weatherTestBusy, setWeatherTestBusy] = useState(false);
  const [weatherTestMsg, setWeatherTestMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const feedbackSectionRef = useRef<HTMLElement | null>(null);
  const statsSectionRef = useRef<HTMLElement | null>(null);
  type SettingsAccordionKey =
    | 'cloud'
    | 'notifications'
    | 'campus'
    | 'personalization'
    | 'app_backup'
    | 'stats'
    | 'feedback'
    | 'logs';

  // Keep Settings clean & scannable: all sections start collapsed unless deep-linked (Auth / Feedback / Stats),
  // and opening one section automatically collapses the previous one.
  const [activeSection, setActiveSection] = useState<SettingsAccordionKey | null>(() => {
    if (initialSection === 'feedback') return 'feedback';
    if (initialSection === 'stats') return 'stats';
    if (initialSection === 'notifications') return 'notifications';
    if (initialSection === 'cloud') return 'cloud';
    return null;
  });

  const openSections = {
    cloud: activeSection === 'cloud',
    notifications: activeSection === 'notifications',
    campus: activeSection === 'campus',
    personalization: activeSection === 'personalization',
    app_backup: activeSection === 'app_backup',
    stats: activeSection === 'stats',
    feedback: activeSection === 'feedback',
    logs: activeSection === 'logs',
  };

  useEffect(() => {
    if (!initialAuthMode) return;
    setAuthMode(allowSignup && initialAuthMode === 'signup' ? 'signup' : 'login');
    setAuthStatus(null);
    if ((authModeTrigger ?? 0) > 0 || initialSection === 'cloud') {
      setActiveSection('cloud');
    }
  }, [initialAuthMode, authModeTrigger, allowSignup, initialSection]);

  useEffect(() => {
    if (initialSection === 'feedback') {
      setActiveSection('feedback');
      const t = window.setTimeout(() => {
        feedbackSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
      return () => window.clearTimeout(t);
    }
    if (initialSection === 'stats') {
      setActiveSection('stats');
      const t = window.setTimeout(() => {
        statsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
      return () => window.clearTimeout(t);
    }
    if (initialSection === 'cloud') {
      setActiveSection('cloud');
    }
    if (initialSection === 'notifications') {
      setActiveSection('notifications');
    }
    return undefined;
  }, [initialSection, sectionTrigger]);

  const toggleSection = (key: SettingsAccordionKey) => {
    setActiveSection((prev) => (prev === key ? null : key));
  };

  const isAndroid = isAndroidDevice();

  useEffect(() => {
    return subscribePwaInstall(() => {
      setCanInstallApp(canPromptNativeInstall());
      setIsInstalledPwa(isStandaloneDisplayMode());
    });
  }, []);

  const handleInstallPwa = async () => {
    const outcome = await triggerNativePwaInstall();
    if (outcome === 'accepted') {
      setInstallMsg('Đã thêm OUMate lên màn hình chính! Bạn có thể mở như ứng dụng gốc.');
    } else if (outcome === 'dismissed') {
      setInstallMsg('Bạn có thể cài đặt lại bất kỳ lúc nào từ đây hoặc menu trình duyệt.');
    } else {
      setInstallMsg(
        isAndroid
          ? 'Trên Android: Bấm biểu tượng ⋮ (Menu góc trên trình duyệt) → chọn "Cài đặt ứng dụng" hoặc "Thêm vào màn hình chính".'
          : 'Bấm Chia sẻ / Menu trình duyệt → Thêm vào màn hình chính.',
      );
    }
  };

  const eveningReportEnabled = settings.eveningReportEnabled ?? true;
  const eveningReportTime = settings.eveningReportTime ?? '21:00';
  const eveningReportEmail = settings.eveningReportEmail ?? false;

  const eveningPreview = useMemo(
    () => buildEveningReport(tasks, sessions, new Date(), weatherInsight?.tomorrowSummary ?? undefined),
    [tasks, sessions, weatherInsight],
  );

  const handleSendWeatherAlertTest = async () => {
    setWeatherTestBusy(true);
    setWeatherTestMsg(null);
    const title =
      weatherInsight?.pushSummaryTitle ??
      '🌦️ Cảnh báo thời tiết OUMate';
    const body =
      weatherInsight?.pushSummaryBody ??
      'Hệ thống cảnh báo mưa/nắng theo tọa độ cơ sở OU đã sẵn sàng! Trước buổi học tại phòng ~60 phút, app sẽ tự nhắc bạn mang áo mưa hoặc áo khoác nếu thời tiết xấu.';
    const res = await sendTestPushNotification({
      title,
      body,
      url: '/',
      tag: `weather-test-${Date.now()}`,
    });
    setWeatherTestMsg({ ok: res.ok, msg: res.message });
    setWeatherTestBusy(false);
  };

  const handleExportBackup = async () => {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const payload = await exportOumateBackup();
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        `OUMate-Backup-${dateStr}.json`,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8',
      );
      const plannerGroupsCount = payload.extras.dkmhPlanner?.state.catalog.length ?? 0;
      const plannerPlansCount =
        payload.extras.dkmhPlanner?.state.plans.filter(
          (p) => (p.groups?.length ?? p.groupIds.length) > 0,
        ).length ?? 0;
      setBackupMsg({
        ok: true,
        msg: `Đã xuất file sao lưu (${payload.db.tasks.length} task, ${payload.db.classSessions.length} buổi TKB, ${payload.db.gradeRecords.length} môn điểm, ${payload.extras.exams.length} lịch thi, ${plannerGroupsCount} nhóm kho ĐKMH & ${plannerPlansCount} phương án)!`,
      });
    } catch (err) {
      setBackupMsg({
        ok: false,
        msg: err instanceof Error ? err.message : 'Không xuất được file sao lưu.',
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const text = await file.text();
      const parsed = validateOumateBackup(JSON.parse(text));
      if (!parsed) {
        setBackupMsg({
          ok: false,
          msg: 'File không đúng định dạng sao lưu OUMate (.json).',
        });
        return;
      }
      const counts = await restoreOumateBackup(parsed);
      const plannerSummary =
        counts.plannerGroups > 0 || counts.plannerPlans > 0
          ? `, ${counts.plannerGroups} nhóm kho ĐKMH & ${counts.plannerPlans} phương án`
          : '';
      setBackupMsg({
        ok: true,
        msg: `Đã khôi phục thành công: ${counts.tasks} task, ${counts.sessions} buổi TKB, ${counts.grades} môn điểm, ${counts.drl} mục ĐRL, ${counts.exams} lịch thi${plannerSummary}!`,
      });
    } catch (err) {
      setBackupMsg({
        ok: false,
        msg: err instanceof Error ? err.message : 'Không đọc được file JSON sao lưu.',
      });
    } finally {
      input.value = '';
      setBackupBusy(false);
    }
  };

  const handleSendEveningReportPreview = async () => {
    setEveningTestBusy(true);
    setEveningTestMsg(null);
    const res = await sendTestPushNotification({
      title: eveningPreview.pushTitle,
      body: eveningPreview.pushBody,
      url: '/',
      tag: `evening-preview-${eveningPreview.todayKey}`,
      sendEmail: eveningReportEmail,
      emailHtml: eveningPreview.emailHtml,
    });
    setEveningTestMsg({ ok: res.ok, msg: res.message });
    setEveningTestBusy(false);
  };

  const handleForceAppUpdate = async () => {
    if (!navigator.onLine) {
      setAppUpdateMsg('Thiết bị đang ngoại tuyến. Hãy kết nối mạng để kiểm tra phiên bản mới.');
      return;
    }
    setAppUpdating(true);
    setAppUpdateMsg('Đang kiểm tra phiên bản mới trên máy chủ...');
    try {
      const result = await forceRefreshPwaApp();
      setAppUpdateMsg(result.message);
      if (result.status !== 'updated') {
        setAppUpdating(false);
      }
    } catch (err) {
      setAppUpdateMsg(
        err instanceof Error ? `Không thể cập nhật: ${err.message}` : 'Không thể kiểm tra bản mới.',
      );
      setAppUpdating(false);
    }
  };

  useEffect(() => {
    setLmsUrlInput(settings.lmsIcsUrl ?? '');
  }, [settings.lmsIcsUrl]);

  useEffect(() => subscribeLmsUrlUpdatedAt((next) => setLmsUrlUpdatedAt(next)), []);
  useEffect(() => subscribeLmsVerifyState((next) => setLmsVerifyState(next)), []);

  const lmsHealth = useMemo(
    () =>
      evaluateLmsLinkHealth({
        lmsIcsUrl: settings.lmsIcsUrl,
        lmsUrlUpdatedAt,
        semesterKey: settings.semesterKey,
        verifyState: lmsVerifyState,
        requireVerification: true,
      }),
    [settings.lmsIcsUrl, lmsUrlUpdatedAt, settings.semesterKey, lmsVerifyState],
  );

  const [customHours, setCustomHours] = useState<CustomScheduleHours>(
    settings.customHours,
  );
  const customCampuses = settings.customCampuses ?? [];

  // Inline Add / Edit Custom Campus form state
  const [campusFormOpen, setCampusFormOpen] = useState(false);
  const [editingCampusId, setEditingCampusId] = useState<string | null>(null);
  const [campusNameInput, setCampusNameInput] = useState('');
  const [campusPrefixInput, setCampusPrefixInput] = useState('');
  const [campusHoursInput, setCampusHoursInput] = useState<CustomScheduleHours>({
    morningStart: '07:00',
    morningEnd: '11:30',
    afternoonStart: '13:00',
    afternoonEnd: '17:30',
  });
  const [campusFormErr, setCampusFormErr] = useState<string | null>(null);

  const openAddCampusForm = () => {
    setEditingCampusId(null);
    setCampusNameInput('');
    setCampusPrefixInput('');
    setCampusHoursInput({
      morningStart: '07:00',
      morningEnd: '11:30',
      afternoonStart: '13:00',
      afternoonEnd: '17:30',
    });
    setCampusFormErr(null);
    setCampusFormOpen(true);
  };

  const openEditCampusForm = (campus: CustomCampus) => {
    setEditingCampusId(campus.id);
    setCampusNameInput(campus.name);
    setCampusPrefixInput((campus.roomPrefixes ?? []).join(', '));
    setCampusHoursInput({
      morningStart: campus.morningStart,
      morningEnd: campus.morningEnd,
      afternoonStart: campus.afternoonStart,
      afternoonEnd: campus.afternoonEnd,
    });
    setCampusFormErr(null);
    setCampusFormOpen(true);
  };

  const handleSaveCustomCampus = async () => {
    const trimmedName = campusNameInput.trim();
    if (!trimmedName) {
      setCampusFormErr('Hãy nhập tên cơ sở (ví dụ: 97 Võ Văn Tần, 35–37 Hồ Hảo Hớn...).');
      return;
    }
    const prefixes = campusPrefixInput
      .split(/[,;]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    const campusId = editingCampusId ?? `campus-${crypto.randomUUID().slice(0, 8)}`;
    const nextCampus: CustomCampus = {
      id: campusId,
      name: trimmedName,
      roomPrefixes: prefixes.length > 0 ? prefixes : undefined,
      ...campusHoursInput,
    };

    const nextList = editingCampusId
      ? customCampuses.map((c) => (c.id === editingCampusId ? nextCampus : c))
      : [...customCampuses, nextCampus];

    await onUpdateSettings({
      customCampuses: nextList,
      campusPreset: campusId,
    });
    setCampusFormOpen(false);
    setEditingCampusId(null);
    setCampusFormErr(null);
  };

  const handleDeleteCustomCampus = async (id: string) => {
    const nextList = customCampuses.filter((c) => c.id !== id);
    await onUpdateSettings({
      customCampuses: nextList,
      ...(settings.campusPreset === id ? { campusPreset: 'nha_be' } : {}),
    });
    if (editingCampusId === id) {
      setCampusFormOpen(false);
      setEditingCampusId(null);
    }
  };

  const iosNeedsInstall = isIosNeedsInstallForPush();

  const completePostLoginWorkspace = async (
    nextUserId: string,
    guestPolicy: 'merge_guest' | 'separate_guest',
  ) => {
    await prepareWorkspaceForLogin(nextUserId, guestPolicy);
    setPendingGuestMerge(null);
    await onAuthChanged();
    await onSyncNow();
  };

  const handleAfterAuthSuccess = async (nextUserId: string, statusMsg: string) => {
    const owner = getActiveProfileOwner();
    const summary = await inspectWorkspaceData();
    if (owner === 'guest' && summary.hasAnyData) {
      // Prompt user explicitly before merging Guest local data into their account (Section 7)
      setPendingGuestMerge({ userId: nextUserId, summary });
      setAuthStatus(
        'Đăng nhập thành công! Vui lòng chọn xử lý dữ liệu Khách đang có trên máy này bên dưới.',
      );
      await onAuthChanged();
      return;
    }
    setAuthStatus(statusMsg);
    await completePostLoginWorkspace(nextUserId, 'separate_guest');
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setAuthLoading(true);
    setAuthStatus(null);
    try {
      if (authMode === 'signup') {
        if (password.length < 6) {
          setAuthStatus('Mật khẩu cần tối thiểu 6 ký tự.');
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) {
          setAuthStatus(`Tạo tài khoản thất bại: ${formatSupabaseAuthError(error.message)}`);
        } else if (data.session && data.user) {
          setPassword('');
          void notifyNewAccountSignup();
          await handleAfterAuthSuccess(
            data.user.id,
            'Đã tạo tài khoản & đăng nhập thành công! Dữ liệu của bạn được tách biệt hoàn toàn theo tài khoản riêng.',
          );
        } else {
          void notifyNewAccountSignup();
          setAuthStatus(
            'Đã gửi email xác nhận đăng ký! Hãy kiểm tra hộp thư (hoặc Spam) rồi bấm link xác nhận để đăng nhập.',
          );
          setPassword('');
        }
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setAuthStatus(`Đăng nhập thất bại: ${formatSupabaseAuthError(error.message)}`);
      } else if (data.user) {
        setPassword('');
        await handleAfterAuthSuccess(
          data.user.id,
          'Đăng nhập thành công! Đang đồng bộ dữ liệu...',
        );
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async (syncFirst = false) => {
    if (!supabase || logoutBusy) return;
    setLogoutBusy(true);
    try {
      if (syncFirst && navigator.onLine) {
        await onSyncNow();
      }
      const prevUserId = user?.id ?? null;
      await supabase.auth.signOut();
      await handleProfileLogoutCleanup(prevUserId, {
        keepLocalData: logoutKeepLocal,
      });
      setLogoutConfirmOpen(false);
      setLogoutKeepLocal(false);
      setPendingGuestMerge(null);
      await onAuthChanged();
    } finally {
      setLogoutBusy(false);
    }
  };

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushStatus(null);
    try {
      const res = await subscribeWebPush();
      setPushStatus({ ok: res.ok, msg: res.message });
      if (res.ok) await refreshPushDevices();
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    setPushStatus(null);
    try {
      const res = await sendTestPushNotification();
      setPushStatus({ ok: res.ok, msg: res.message });
      await refreshPushDevices();
    } finally {
      setPushBusy(false);
    }
  };

  const handleRemovePushDevice = async (dev: RegisteredPushDevice) => {
    setRemovingDeviceId(dev.id);
    try {
      const ok = await removeRegisteredPushDevice(dev.id);
      if (ok) {
        setPushDevices((prev) => prev.filter((d) => d.id !== dev.id));
        if (dev.endpoint === localPushEndpoint) {
          setLocalPushEndpoint(null);
        }
        setPushStatus({
          ok: true,
          msg: `Đã xóa thiết bị "${dev.deviceLabel}" khỏi danh sách nhận Push.`,
        });
      }
    } finally {
      setRemovingDeviceId(null);
    }
  };

  const handleSaveLmsUrl = async (e: FormEvent) => {
    e.preventDefault();
    setLmsUrlSaving(true);
    setLmsUrlMsg(null);
    try {
      const res = await saveLmsIcsUrl(lmsUrlInput);
      setLmsUrlMsg({ ok: res.ok, msg: res.message });
    } finally {
      setLmsUrlSaving(false);
    }
  };

  const handleManualLmsSync = async () => {
    setLmsBusy(true);
    setLmsStatus(null);
    try {
      const res = await triggerImmediateLmsSync();
      setLmsStatus({ ok: res.ok, msg: res.message });
    } finally {
      setLmsBusy(false);
    }
  };

  const toggleDefaultReminder = (mins: number) => {
    const current = settings.defaultReminderOffsets;
    const next = current.includes(mins)
      ? current.filter((m) => m !== mins)
      : [...current, mins].sort((a, b) => b - a);
    void onUpdateSettings({ defaultReminderOffsets: next });
  };

  const handleSaveCustomHours = () => {
    void onUpdateSettings({
      campusPreset: 'custom',
      customHours,
    });
  };

  const activeCampusLabel = useMemo(() => {
    if (settings.campusPreset === 'custom') {
      return `Tùy chỉnh (${customHours.morningStart}–${customHours.afternoonEnd})`;
    }
    const builtIn = Object.values(CAMPUS_PRESETS).find((c) => c.id === settings.campusPreset);
    if (builtIn) return `${builtIn.shortName} (${builtIn.periods[1]?.start ?? '07:30'})`;
    const custom = customCampuses.find((c) => c.id === settings.campusPreset);
    if (custom) return `${custom.name} (${custom.morningStart})`;
    return 'CS Nhà Bè (07:30)';
  }, [settings.campusPreset, customCampuses, customHours]);

  return (
    <div className="space-y-3.5">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight truncate">
            Cài đặt &amp; Đồng bộ
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Chạm từng mục để tùy chỉnh.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-sky-600/15 hover:bg-sky-600/25 text-sky-300 border border-sky-500/35 whitespace-nowrap transition cursor-pointer shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span>Hướng dẫn</span>
        </button>
      </div>

      {/* Compact Appearance + Mascot Ú Switcher */}
      <section className="px-4 py-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center shrink-0">
              <Sun className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white leading-snug">Giao diện hiển thị</h3>
              <p className="text-[11px] text-slate-400 leading-snug">Chọn chế độ Sáng, Tối hoặc tự theo máy</p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 sm:w-auto shrink-0">
            {(
              [
                ['light', 'Sáng', Sun],
                ['dark', 'Tối', Moon],
                ['system', 'Theo máy', Monitor],
              ] as const
            ).map(([mode, label, Icon]) => {
              const active = (settings.theme ?? 'dark') === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void onUpdateSettings({ theme: mode })}
                  className={`inline-flex items-center justify-center gap-1 px-1.5 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-[11.5px] font-semibold whitespace-nowrap transition cursor-pointer ${
                    active
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#245477]/20 border border-[#245477]/40 flex items-center justify-center shrink-0 overflow-hidden">
                <MascotUSvg mood="rubbing" className="w-8 h-8" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white leading-snug">
                  Bé cú Ú (Nhắc ngủ sớm 22h–5h)
                </h3>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Linh vật OUMate đổi biểu cảm theo giờ khuya • chạm để gọi tỉnh, kéo để di chuyển
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onPreviewMascotHour && (
                <button
                  type="button"
                  onClick={() => setShowMascotPreviewPicker((v) => !v)}
                  className="px-2.5 py-1.5 rounded-xl text-[11.5px] font-semibold bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 whitespace-nowrap cursor-pointer"
                >
                  {showMascotPreviewPicker ? 'Ẩn xem thử' : 'Xem thử Ú'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = !mascotUEnabled;
                  setMascotUEnabled(next);
                  setMascotUEnabledState(next);
                }}
                className={`px-3 py-1.5 rounded-xl text-[11.5px] font-semibold border whitespace-nowrap transition cursor-pointer ${
                  mascotUEnabled
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/20'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                {mascotUEnabled ? 'Đang bật' : 'Đang tắt'}
              </button>
            </div>
          </div>

          {showMascotPreviewPicker && onPreviewMascotHour && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-slate-400 mr-1">Gọi Ú theo khung giờ:</span>
              {(
                [
                  [22, '22h Dụi mắt'],
                  [23, '23h Ngáp'],
                  [0, '0h Gật gù'],
                  [1, '1h Ngủ gục'],
                  [2, '2h Ngủ trước'],
                  [3, '3h Trùm chăn'],
                ] as const
              ).map(([hour, label]) => (
                <button
                  key={hour}
                  type="button"
                  onClick={() => onPreviewMascotHour(hour)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-950 hover:bg-[#245477]/35 text-slate-200 border border-slate-800 hover:border-[#A99BEF]/50 whitespace-nowrap cursor-pointer transition"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Collapsible Group 1: Cloud Sync & LMS OU */}
      <section className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('cloud')}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4 text-sky-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  Cloud Sync &amp; LMS OU
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                    user
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {user ? 'Đã kết nối' : 'Offline'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                {user
                  ? `${user.email}${
                      settings.lmsIcsUrl
                        ? lmsHealth.status === 'ok'
                          ? ' • Đã xác minh LMS'
                          : ' • Đã lưu link LMS (chưa xác minh)'
                        : ''
                    }`
                  : 'Đăng nhập để đồng bộ Máy tính ↔ Điện thoại & quét lịch LMS'}
              </p>
            </div>
          </div>
          {openSections.cloud ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {openSections.cloud && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-4">
            {!isSupabaseConfigured ? (
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1.5">
                <div className="font-semibold text-sky-400">
                  Đang chạy chế độ Offline cục bộ (chưa gắn khóa Supabase)
                </div>
                <p className="text-slate-400 leading-relaxed">
                  Mọi TKB và Task hiện được lưu an toàn trong IndexedDB trên thiết bị này. Khi bạn muốn đồng bộ giữa nhiều thiết bị, nhận Push Notification và chạy Google Apps Script 24/7, hãy làm theo hướng dẫn trong <code className="text-sky-300">SETUP.md</code> (~10 phút, 0đ).
                </p>
              </div>
            ) : user ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                  <div className="flex items-center gap-2.5 text-xs min-w-0">
                    <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-emerald-200">
                        Đã kết nối Cloud Sync
                      </div>
                      <div className="text-emerald-300/80 truncate">{user.email}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLogoutConfirmOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-slate-300 hover:text-rose-300 border border-slate-700 cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Đăng xuất
                  </button>
                </div>

                {/* C02: Shared-device safe Logout confirmation */}
                {logoutConfirmOpen && (
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-amber-500/35 text-xs text-slate-200 space-y-2.5">
                    <div className="font-semibold text-amber-300">
                      Xác nhận đăng xuất &amp; bảo vệ dữ liệu trên máy này
                    </div>
                    <p className="text-[11.5px] text-slate-300 leading-relaxed">
                      Mặc định khi đăng xuất, OUMate sẽ chuyển về vùng Khách trống để người dùng sau không thấy điểm số, TKB hay lịch thi của bạn.
                      {dirtyCount > 0 && (
                        <>
                          {' '}
                          <strong className="text-amber-300">
                            Hiện còn {dirtyCount} thay đổi chưa đồng bộ lên Cloud
                          </strong>{' '}
                          (nếu không đồng bộ ngay, hệ thống sẽ cất riêng an toàn cho lần đăng nhập lại của bạn).
                        </>
                      )}
                    </p>
                    <label className="flex items-start gap-2 text-[11px] text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={logoutKeepLocal}
                        onChange={(e) => setLogoutKeepLocal(e.target.checked)}
                        className="mt-0.5 accent-sky-500"
                      />
                      <span>
                        Giữ dữ liệu cục bộ lại trên máy cá nhân này (không khuyến nghị cho máy dùng chung)
                      </span>
                    </label>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {dirtyCount > 0 && navigator.onLine && (
                        <button
                          type="button"
                          disabled={logoutBusy}
                          onClick={() => void handleLogout(true)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 cursor-pointer"
                        >
                          {logoutBusy ? 'Đang xử lý...' : 'Đồng bộ rồi đăng xuất'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={logoutBusy}
                        onClick={() => void handleLogout(false)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50 cursor-pointer"
                      >
                        {logoutBusy
                          ? 'Đang đăng xuất...'
                          : logoutKeepLocal
                            ? 'Đăng xuất (giữ dữ liệu)'
                            : 'Đăng xuất & dọn vùng Khách'}
                      </button>
                      <button
                        type="button"
                        disabled={logoutBusy}
                        onClick={() => {
                          setLogoutConfirmOpen(false);
                          setLogoutKeepLocal(false);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                )}

                {/* X02 / Section 7: Guest-to-Account explicit data merge/separate choice */}
                {pendingGuestMerge && (
                  <div className="p-3.5 rounded-xl bg-sky-500/12 border border-sky-500/35 text-xs text-sky-200 space-y-2.5">
                    <div className="font-semibold text-sky-300">
                      Phát hiện dữ liệu Khách trên máy này trước khi đăng nhập
                    </div>
                    <p className="text-[11.5px] text-slate-300 leading-relaxed">
                      Hiện có {pendingGuestMerge.summary.activeGrades} môn điểm,{' '}
                      {pendingGuestMerge.summary.activeSessions} buổi TKB,{' '}
                      {pendingGuestMerge.summary.activeTasks} việc và{' '}
                      {pendingGuestMerge.summary.exams} lịch thi ở chế độ Khách. Bạn muốn làm gì?
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void completePostLoginWorkspace(
                            pendingGuestMerge.userId,
                            'merge_guest',
                          )
                        }
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                      >
                        Gộp dữ liệu Khách vào tài khoản &amp; đồng bộ
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void completePostLoginWorkspace(
                            pendingGuestMerge.userId,
                            'separate_guest',
                          )
                        }
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                      >
                        Giữ riêng dữ liệu Khách &amp; chỉ tải từ Cloud
                      </button>
                    </div>
                  </div>
                )}

                {/* LMS .ics URL Manager (works for future semesters without touching Vercel or Apps Script!) */}
                <form
                  onSubmit={handleSaveLmsUrl}
                  className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-sky-400" />
                      Link lịch LMS OU (.ics) • Tự cập nhật mỗi học kỳ
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowLmsUrl((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      {showLmsUrl ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {showLmsUrl ? 'Ẩn' : 'Hiện'}
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type={showLmsUrl ? 'url' : 'password'}
                      value={lmsUrlInput}
                      onChange={(e) => setLmsUrlInput(e.target.value)}
                      placeholder="https://lms.ou.edu.vn/262/calendar/export_execute.php?userid=...&authtoken=..."
                      className="flex-1 min-w-0 min-h-[40px] px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white placeholder:text-slate-500"
                    />
                    <button
                      type="submit"
                      disabled={lmsUrlSaving}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white cursor-pointer shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {lmsUrlSaving ? 'Đang lưu...' : 'Lưu link LMS'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Sang học kỳ mới (VD: <code>/262/</code>) hoặc khi link gần hết hạn (60 ngày hoặc 1 năm tùy loại xuất lịch), bạn chỉ cần copy link <em>Xuất lịch</em> mới từ LMS OU rồi dán vào đây, hệ thống sẽ tự nhắc Push trước khi hết hạn.
                  </p>
                  {settings.lmsIcsUrl?.trim() && (
                    <div
                      className={`text-[11.5px] p-2.5 rounded-lg border leading-relaxed ${
                        lmsHealth.status === 'invalid_url' ||
                        lmsHealth.status === 'verify_error' ||
                        lmsHealth.status === 'expired' ||
                        lmsHealth.status === 'semester_mismatch'
                          ? 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                          : lmsHealth.status === 'unverified' ||
                              lmsHealth.status === 'expiring' ||
                              lmsHealth.status === 'short_preset'
                            ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                            : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                      }`}
                    >
                      <div className="font-semibold">{lmsHealth.badge}</div>
                      {lmsHealth.status !== 'ok' && (
                        <div className="mt-0.5 opacity-90">{lmsHealth.detail}</div>
                      )}
                    </div>
                  )}
                  {lmsUrlMsg && (
                    <p
                      className={`text-xs p-2.5 rounded-lg border ${
                        lmsUrlMsg.ok
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      {lmsUrlMsg.msg}
                    </p>
                  )}
                </form>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onSyncNow()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    Đồng bộ Cloud
                  </button>

                  <button
                    type="button"
                    disabled={lmsBusy}
                    onClick={handleManualLmsSync}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className={`w-3.5 h-3.5 shrink-0 ${lmsBusy ? 'animate-spin' : ''}`} />
                    {lmsBusy ? 'Đang quét...' : 'Quét LMS OU'}
                  </button>
                </div>

                {lmsStatus && (
                  <p
                    className={`text-xs p-3 rounded-xl border ${
                      lmsStatus.ok
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                    }`}
                  >
                    {lmsStatus.msg}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/25 text-xs text-slate-300 leading-relaxed space-y-1">
                  <div className="font-semibold text-sky-300">
                    Riêng tư tuyệt đối cho từng người dùng (RLS)
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Mỗi tài khoản được tách biệt dữ liệu hoàn toàn bằng bảo mật <strong>Row-Level Security (RLS)</strong>. Không cần đăng nhập vẫn dùng được 100% tính năng Offline trên máy này.
                  </p>
                </div>

                <div className="p-3.5 sm:p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
                  {allowSignup && (
                    <div className="w-full grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('login');
                          setAuthStatus(null);
                        }}
                        className={`w-full py-2 px-2 rounded-lg text-xs font-semibold text-center whitespace-nowrap transition cursor-pointer ${
                          authMode === 'login'
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Đăng nhập
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('signup');
                          setAuthStatus(null);
                        }}
                        className={`w-full py-2 px-2 rounded-lg text-xs font-semibold text-center whitespace-nowrap transition cursor-pointer ${
                          authMode === 'signup'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Tạo tài khoản mới
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleLogin} className="space-y-3 w-full">
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {allowSignup && authMode === 'signup'
                        ? 'Tạo tài khoản miễn phí bằng email cá nhân của riêng bạn (mật khẩu tối thiểu 6 ký tự).'
                        : 'Đăng nhập tài khoản cá nhân để đồng bộ TKB, Lịch thi, Chuyên cần, Ghi chú môn, Công việc, GPA & ĐRL giữa máy tính và điện thoại.'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Email cá nhân của bạn"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          authMode === 'signup' ? 'Tạo mật khẩu (tối thiểu 6 ký tự)' : 'Mật khẩu'
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authLoading}
                      className={`w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50 transition cursor-pointer ${
                        authMode === 'signup'
                          ? 'bg-emerald-600 hover:bg-emerald-500'
                          : 'bg-sky-600 hover:bg-sky-500'
                      }`}
                    >
                      {authLoading
                        ? authMode === 'signup'
                          ? 'Đang tạo tài khoản...'
                          : 'Đang đăng nhập...'
                        : authMode === 'signup'
                          ? 'Đăng ký tài khoản riêng'
                          : 'Đăng nhập & Đồng bộ'}
                    </button>
                    {authStatus && (
                      <div className="space-y-1">
                        <p className="text-xs text-amber-300">{authStatus}</p>
                        <p className="text-[10.5px] font-mono text-slate-500">
                          Debug: URL={supabaseDebugInfo.url} | Key={supabaseDebugInfo.keyPrefix} (len={supabaseDebugInfo.keyLength})
                        </p>
                      </div>
                    )}
                  </form>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Collapsible Group 2: Push Notification, Evening Briefing & Weather Alerts */}
      <section className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('notifications')}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  Thông báo &amp; Báo cáo tối
                </h3>
                {settings.pushEnabled && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 shrink-0">
                    Push ON
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                {settings.pushEnabled ? 'Đã bật Push' : 'Chưa bật Push'} • Báo cáo tối{' '}
                {eveningReportEnabled ? eveningReportTime : 'Tắt'} • Nhắc trước {settings.defaultReminderOffsets.length} mốc
              </p>
            </div>
          </div>
          {openSections.notifications ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {openSections.notifications && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-4">
            {iosNeedsInstall && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
                <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <div>
                  <strong>Hướng dẫn riêng cho iPhone:</strong> Apple yêu cầu thêm app ra màn hình chính trước khi nhận Push. Hãy bấm nút <strong>Chia sẻ (Share)</strong> ở thanh dưới Safari -&gt; chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong> -&gt; mở app từ biểu tượng mới rồi bấm nút bật Push bên dưới.
                </div>
              </div>
            )}

            {isAndroid && !isInstalledPwa && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2.5">
                <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <div>
                  <strong>Gợi ý cho Android:</strong> Bạn có thể bật Push ngay trên Chrome/Edge hoặc bấm <strong>Cài App lên màn hình chính</strong> (mục Ứng dụng bên dưới) để dùng toàn màn hình như ứng dụng gốc.
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pushBusy || iosNeedsInstall}
                onClick={handleEnablePush}
                className="w-full lg:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white border border-transparent whitespace-nowrap cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5 shrink-0" />
                {pushBusy
                  ? 'Đang đăng ký Push...'
                  : localPushReady
                    ? 'Đăng ký lại Push trên máy này'
                    : 'Bật Push trên máy này'}
              </button>

              <button
                type="button"
                disabled={pushBusy || !user}
                onClick={handleTestPush}
                className="w-full lg:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                Gửi Push thử nghiệm
              </button>
            </div>

            {pushStatus && (
              <p
                className={`text-xs p-3 rounded-xl border ${
                  pushStatus.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {pushStatus.msg}
              </p>
            )}

            {/* Registered Push Devices Manager (clean up stale / duplicate browser registrations) */}
            {user && (
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setPushDevicesOpen((v) => !v)}
                  className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-900/70 transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0 text-xs">
                    <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="font-semibold text-slate-200 truncate">
                      Thiết bị đang nhận Push ({pushDevices.length})
                    </span>
                    {pushDevices.length > 3 && (
                      <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-300 shrink-0">
                        Có thể dư máy cũ
                      </span>
                    )}
                  </div>
                  {pushDevicesOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                </button>

                {pushDevicesOpen && (
                  <div className="px-3 pb-3 pt-2 border-t border-slate-800/80 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-slate-400 leading-snug">
                        Mỗi lần cài lại App hoặc bật Push trên trình duyệt khác sẽ tạo 1 dòng riêng. Bạn có thể xóa bớt thiết bị cũ để khỏi gửi dư.
                      </p>
                      <button
                        type="button"
                        disabled={pushDevicesLoading}
                        onClick={() => void refreshPushDevices()}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${pushDevicesLoading ? 'animate-spin text-sky-400' : ''}`} />
                        Tải lại
                      </button>
                    </div>

                    {pushDevices.length === 0 ? (
                      <p className="text-[11px] text-slate-500 py-1">
                        Chưa có thiết bị nào đăng ký Push cho tài khoản này.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {pushDevices.map((dev) => {
                          const isCurrent = Boolean(
                            localPushEndpoint && dev.endpoint === localPushEndpoint,
                          );
                          const isMobileLabel = /iphone|ipad|android/i.test(dev.deviceLabel);
                          return (
                            <div
                              key={dev.id}
                              className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                                isCurrent
                                  ? 'bg-emerald-500/8 border-emerald-500/30'
                                  : 'bg-slate-900/70 border-slate-800'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {isMobileLabel ? (
                                  <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                ) : (
                                  <Monitor className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold text-slate-100 truncate">
                                      {dev.deviceLabel}
                                    </span>
                                    {isCurrent && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                                        Máy này
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10.5px] text-slate-500 font-mono">
                                    Đăng ký: {formatDateTimeVN(dev.lastUsedAt || dev.createdAt)}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={removingDeviceId === dev.id}
                                onClick={() => void handleRemovePushDevice(dev)}
                                title={`Xóa thiết bị ${dev.deviceLabel}`}
                                aria-label={`Xóa thiết bị ${dev.deviceLabel}`}
                                className="p-1.5 rounded-lg bg-slate-950 hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 border border-slate-800 shrink-0 cursor-pointer disabled:opacity-40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="text-xs font-medium text-slate-300">
                Các mốc nhắc mặc định qua Push App (Email chỉ gửi khi LMS có bài mới / đổi hạn)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {REMINDER_OPTIONS.map((mins) => {
                  const active = settings.defaultReminderOffsets.includes(mins);
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => toggleDefaultReminder(mins)}
                      className={`px-2.5 py-1 rounded-xl text-xs font-medium border whitespace-nowrap transition cursor-pointer ${
                        active
                          ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      Trước {formatReminderLabel(mins)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Evening Daily Briefing Controls */}
            <div className="pt-3.5 border-t border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                    <Moon className="w-4 h-4 text-indigo-400 shrink-0" />
                    Báo cáo mỗi tối (Việc đã xong + Lịch ngày mai)
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={eveningReportEnabled}
                    onChange={(e) =>
                      void onUpdateSettings({ eveningReportEnabled: e.target.checked })
                    }
                    className="rounded accent-sky-600"
                  />
                  {eveningReportEnabled ? 'Bật' : 'Tắt'}
                </label>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center gap-1.5 text-xs">
                    <label className="text-slate-400 font-medium">Giờ gửi:</label>
                    <select
                      value={eveningReportTime}
                      disabled={!eveningReportEnabled}
                      onChange={(e) =>
                        void onUpdateSettings({ eveningReportTime: e.target.value })
                      }
                      className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono font-semibold text-white disabled:opacity-40"
                    >
                      {EVENING_TIME_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 whitespace-nowrap cursor-pointer">
                    <input
                      type="checkbox"
                      checked={eveningReportEmail}
                      disabled={!eveningReportEnabled}
                      onChange={(e) =>
                        void onUpdateSettings({ eveningReportEmail: e.target.checked })
                      }
                      className="rounded accent-sky-600"
                    />
                    Gửi kèm Gmail
                  </label>
                </div>

                <button
                  type="button"
                  disabled={eveningTestBusy || !user}
                  onClick={handleSendEveningReportPreview}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  {eveningTestBusy ? 'Đang gửi...' : 'Gửi thử báo cáo tối'}
                </button>
              </div>

              {eveningTestMsg && (
                <p
                  className={`text-xs p-2.5 rounded-xl border ${
                    eveningTestMsg.ok
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  }`}
                >
                  {eveningTestMsg.msg}
                </p>
              )}

              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1 text-xs">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-indigo-400">
                  Xem trước bản tin tối ({eveningReportTime})
                </div>
                <div className="font-bold text-slate-100">{eveningPreview.pushTitle}</div>
                <div className="text-slate-300 whitespace-pre-line leading-relaxed">
                  {eveningPreview.pushBody}
                </div>
              </div>
            </div>

            {/* Pre-Class Campus Weather Alert */}
            <div className="pt-3.5 border-t border-slate-800 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                    <CloudRain className="w-4 h-4 text-sky-400 shrink-0" />
                    Cảnh báo Thời tiết &amp; Kẹt xe trước giờ đi học
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    Tự động lấy tọa độ đúng cơ sở OU theo TKB để nhắc mang áo mưa, áo khoác chống nắng &amp; mở nhanh Google Maps xem kẹt xe trước buổi học tại phòng.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={weatherTestBusy || !user}
                  onClick={handleSendWeatherAlertTest}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white whitespace-nowrap cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  {weatherTestBusy ? 'Đang gửi...' : 'Gửi thử thời tiết'}
                </button>
              </div>
              {weatherTestMsg && (
                <p
                  className={`text-xs p-2.5 rounded-xl border ${
                    weatherTestMsg.ok
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  }`}
                >
                  {weatherTestMsg.msg}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Collapsible Group 3: Campus Time Preset (Multi-Campus Support) */}
      <section className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('campus')}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-sky-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  Khung giờ cơ sở OU
                </h3>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                Đang dùng: <strong className="text-slate-200">{activeCampusLabel}</strong>
              </p>
            </div>
          </div>
          {openSections.campus ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {openSections.campus && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Chọn cơ sở mặc định hoặc thêm nhiều cơ sở (tự khớp giờ theo ký hiệu phòng khi Import TKB).
              </p>
              <button
                type="button"
                onClick={openAddCampusForm}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                Thêm cơ sở
              </button>
            </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {(['nha_be', 'ly_thuong_kiet'] as const).map((id) => {
            const p = CAMPUS_PRESETS[id];
            const active = settings.campusPreset === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => void onUpdateSettings({ campusPreset: id })}
                className={`text-left p-3.5 rounded-xl border transition cursor-pointer ${
                  active
                    ? 'bg-sky-500/15 border-sky-500/50 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="text-sm font-semibold">{p.name}</div>
                <div className="text-xs text-slate-400 mt-1">
                  Sáng (T1–5): <strong className="text-slate-200">{p.morningSummary}</strong>
                </div>
                <div className="text-xs text-slate-400">
                  Chiều (T7–11): <strong className="text-slate-200">{p.afternoonSummary}</strong>
                </div>
              </button>
            );
          })}

          {customCampuses.map((c) => {
            const active = settings.campusPreset === c.id;
            return (
              <div
                key={c.id}
                onClick={() => void onUpdateSettings({ campusPreset: c.id })}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void onUpdateSettings({ campusPreset: c.id });
                  }
                }}
                className={`text-left p-3.5 rounded-xl border transition cursor-pointer ${
                  active
                    ? 'bg-sky-500/15 border-sky-500/50 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm font-semibold leading-snug">{c.name}</div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditCampusForm(c);
                      }}
                      title="Sửa cơ sở"
                      className="p-1 rounded-lg text-slate-400 hover:text-sky-300 hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteCustomCampus(c.id);
                      }}
                      title="Xóa cơ sở"
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  Sáng (T1–5):{' '}
                  <strong className="text-slate-200">
                    {c.morningStart} – {c.morningEnd}
                  </strong>
                </div>
                <div className="text-xs text-slate-400">
                  Chiều (T7–11):{' '}
                  <strong className="text-slate-200">
                    {c.afternoonStart} – {c.afternoonEnd}
                  </strong>
                </div>
                {c.roomPrefixes && c.roomPrefixes.length > 0 && (
                  <div className="text-[10.5px] font-mono text-sky-400 mt-1">
                    Phòng: {c.roomPrefixes.join(', ')}
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => void onUpdateSettings({ campusPreset: 'custom' })}
            className={`text-left p-3.5 rounded-xl border transition cursor-pointer ${
              settings.campusPreset === 'custom'
                ? 'bg-sky-500/15 border-sky-500/50 text-white'
                : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="text-sm font-semibold">Khung giờ tùy chỉnh nhanh</div>
            <div className="text-xs text-slate-400 mt-1">
              Sáng: {customHours.morningStart} – {customHours.morningEnd}
            </div>
            <div className="text-xs text-slate-400">
              Chiều: {customHours.afternoonStart} – {customHours.afternoonEnd}
            </div>
          </button>
        </div>

        {/* Inline Add / Edit Custom Campus Form */}
        {campusFormOpen && (
          <div className="p-3.5 sm:p-4 rounded-xl bg-slate-950 border border-sky-500/40 space-y-3 overflow-hidden">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-sky-400" />
                {editingCampusId ? 'Chỉnh sửa cơ sở' : 'Thêm cơ sở mới'}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCampusFormOpen(false);
                  setEditingCampusId(null);
                  setCampusFormErr(null);
                }}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Đóng
              </button>
            </div>

            {!editingCampusId && (
              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-400">Điền nhanh cơ sở OU khác:</div>
                <div className="flex flex-wrap gap-1.5">
                  {OU_EXTRA_CAMPUS_SUGGESTIONS.map((tpl) => (
                    <button
                      key={tpl.name}
                      type="button"
                      onClick={() => {
                        setCampusNameInput(tpl.name);
                        setCampusPrefixInput(tpl.roomPrefixes.join(', '));
                        setCampusHoursInput({
                          morningStart: tpl.morningStart,
                          morningEnd: tpl.morningEnd,
                          afternoonStart: tpl.afternoonStart,
                          afternoonEnd: tpl.afternoonEnd,
                        });
                        setCampusFormErr(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 whitespace-nowrap cursor-pointer"
                    >
                      + {tpl.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Tên cơ sở *
                </label>
                <input
                  type="text"
                  value={campusNameInput}
                  onChange={(e) => setCampusNameInput(e.target.value)}
                  placeholder="Ví dụ: 97 Võ Văn Tần, 35–37 Hồ Hảo Hớn..."
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Ký hiệu phòng tự nhận diện (tùy chọn)
                </label>
                <input
                  type="text"
                  value={campusPrefixInput}
                  onChange={(e) => setCampusPrefixInput(e.target.value)}
                  placeholder="Ví dụ: VTT, MLA, HH (phân cách dấu phẩy)"
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm font-mono text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="min-w-0">
                <label className="block text-[11px] text-slate-400 mb-1">Sáng bắt đầu</label>
                <input
                  type="time"
                  value={campusHoursInput.morningStart}
                  onChange={(e) =>
                    setCampusHoursInput({ ...campusHoursInput, morningStart: e.target.value })
                  }
                  className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] text-slate-400 mb-1">Sáng kết thúc</label>
                <input
                  type="time"
                  value={campusHoursInput.morningEnd}
                  onChange={(e) =>
                    setCampusHoursInput({ ...campusHoursInput, morningEnd: e.target.value })
                  }
                  className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] text-slate-400 mb-1">Chiều bắt đầu</label>
                <input
                  type="time"
                  value={campusHoursInput.afternoonStart}
                  onChange={(e) =>
                    setCampusHoursInput({ ...campusHoursInput, afternoonStart: e.target.value })
                  }
                  className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[11px] text-slate-400 mb-1">Chiều kết thúc</label>
                <input
                  type="time"
                  value={campusHoursInput.afternoonEnd}
                  onChange={(e) =>
                    setCampusHoursInput({ ...campusHoursInput, afternoonEnd: e.target.value })
                  }
                  className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white"
                />
              </div>
            </div>

            {campusFormErr && <p className="text-xs text-rose-400">{campusFormErr}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCampusFormOpen(false);
                  setEditingCampusId(null);
                  setCampusFormErr(null);
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleSaveCustomCampus()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {editingCampusId ? 'Cập nhật cơ sở' : 'Lưu & chọn cơ sở này'}
              </button>
            </div>
          </div>
        )}

        {settings.campusPreset === 'custom' && !campusFormOpen && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-2 border-t border-slate-800">
            <div className="min-w-0">
              <label className="block text-[11px] text-slate-400 mb-1">Sáng bắt đầu</label>
              <input
                type="time"
                value={customHours.morningStart}
                onChange={(e) =>
                  setCustomHours({ ...customHours, morningStart: e.target.value })
                }
                className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] text-slate-400 mb-1">Sáng kết thúc</label>
              <input
                type="time"
                value={customHours.morningEnd}
                onChange={(e) =>
                  setCustomHours({ ...customHours, morningEnd: e.target.value })
                }
                className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] text-slate-400 mb-1">Chiều bắt đầu</label>
              <input
                type="time"
                value={customHours.afternoonStart}
                onChange={(e) =>
                  setCustomHours({ ...customHours, afternoonStart: e.target.value })
                }
                className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] text-slate-400 mb-1">Chiều kết thúc</label>
              <input
                type="time"
                value={customHours.afternoonEnd}
                onChange={(e) =>
                  setCustomHours({ ...customHours, afternoonEnd: e.target.value })
                }
                className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white"
              />
            </div>
            <div className="col-span-2 sm:col-span-4 grid grid-cols-1 sm:flex sm:items-center sm:justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingCampusId(null);
                  setCampusNameInput('');
                  setCampusPrefixInput('');
                  setCampusHoursInput({ ...customHours });
                  setCampusFormErr(null);
                  setCampusFormOpen(true);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                Lưu khung giờ này thành 1 cơ sở riêng
              </button>
              <button
                type="button"
                onClick={handleSaveCustomHours}
                className="w-full sm:w-auto px-4 py-2 sm:py-1.5 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
              >
                Lưu khung giờ tùy chỉnh
              </button>
            </div>
          </div>
        )}
          </div>
        )}
      </section>

      {/* Collapsible Group 4: Optional Local Personalization (Wallpaper, Idol & Voice) */}
      <PersonalizationSection
        hasSignedInUser={Boolean(user)}
        expanded={openSections.personalization}
        onToggle={() => toggleSection('personalization')}
        onPreviewSeasonalSplash={onPreviewSeasonalSplash}
      />

      {/* Collapsible Group 5: App Install / Update + Offline JSON Backup & Restore */}
      <section className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection("app_backup")}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  Ứng dụng &amp; Sao lưu .json
                </h3>
                {isInstalledPwa && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 shrink-0">
                    Đã cài App
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                Cài ra màn hình chính, tải bản mới &amp; xuất/nhập file sao lưu .json
              </p>
            </div>
          </div>
          {openSections.app_backup ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {openSections.app_backup && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-4">
            {/* Part A: PWA Install & Update */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  Cài đặt &amp; Cập nhật App
                </span>
                <code className="text-[10.5px] text-sky-300 truncate max-w-[180px]">
                  {window.location.origin}
                </code>
              </div>

              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
                {!isInstalledPwa && (canInstallApp || isAndroid) && (
                  <button
                    type="button"
                    onClick={() => void handleInstallPwa()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    {canInstallApp ? "Cài App lên MH chính" : "Hướng dẫn cài Android"}
                  </button>
                )}

                <button
                  type="button"
                  disabled={appUpdating}
                  onClick={handleForceAppUpdate}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 border border-slate-700 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${appUpdating ? "animate-spin" : ""}`} />
                  {appUpdating ? "Đang tải bản mới..." : "Kiểm tra & tải bản mới ngay"}
                </button>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Android: Menu <strong>⋮ → Cài đặt ứng dụng</strong>. iPhone: <strong>Chia sẻ → Thêm vào MH chính</strong>. Làm mới bản cập nhật không làm mất dữ liệu.
              </p>

              {installMsg && <p className="text-xs text-emerald-300">{installMsg}</p>}
              {appUpdateMsg && <p className="text-xs text-sky-300">{appUpdateMsg}</p>}
            </div>

            {/* Part B: Offline JSON Backup & Restore */}
            <div className="pt-3.5 border-t border-slate-800 space-y-2.5">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  Sao lưu &amp; Khôi phục dữ liệu (.json)
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                  Gồm: <strong>TKB, Lịch thi, Chuyên cần, Ghi chú môn, GPA &amp; Giả lập, ĐRL, Công việc, Kho môn &amp; Phương án Xếp ĐKMH, Bảng màu TKB &amp; ĐKMH</strong>. Không xuất mật khẩu, token đăng nhập, link LMS riêng tư hay tùy chọn hiển thị Bảng/Thẻ trên từng thiết bị.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={() => void handleExportBackup()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white border border-transparent whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  Xuất file .json
                </button>

                <label className="relative inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 whitespace-nowrap cursor-pointer">
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  Khôi phục .json
                  <input
                    type="file"
                    accept=".json,application/json"
                    disabled={backupBusy}
                    onChange={(e) => void handleImportBackup(e)}
                    className="sr-only"
                  />
                </label>
              </div>

              {backupMsg && (
                <p
                  className={`text-xs p-2.5 rounded-xl border ${
                    backupMsg.ok
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                      : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                  }`}
                >
                  {backupMsg.msg}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Owner-Only Anonymous Usage Analytics & Weekly Digest (invisible to regular users & guests) */}
      <OwnerStatsSection
        expanded={openSections.stats}
        onToggle={() => toggleSection('stats')}
        sectionRef={statsSectionRef}
        userId={user?.id ?? null}
      />

      {/* Collapsible Group 6: User Feedback & Owner Admin Inbox */}
      <FeedbackSection
        expanded={openSections.feedback}
        onToggle={() => toggleSection('feedback')}
        sectionRef={feedbackSectionRef}
        userId={user?.id ?? null}
      />

      {/* Collapsible Group 7: Apps Script 24/7 Run Logs (collapsed by default) */}
      <section className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection("logs")}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-slate-800 border border-slate-700/80 flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4 text-slate-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  Nhật ký đồng bộ 24/7
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                    syncLogs.length === 0
                      ? "bg-slate-800 text-slate-400"
                      : syncLogs[0].status === "ok"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-rose-500/15 text-rose-300"
                  }`}
                >
                  {syncLogs.length === 0 ? "Trống" : `${syncLogs.length} bản ghi`}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                {syncLogs.length === 0
                  ? "Lịch sử quét LMS & gửi Push/Email từ Google Apps Script"
                  : `Gần nhất (${formatDateTimeVN(syncLogs[0].createdAt)}): ${syncLogs[0].summary}`}
              </p>
            </div>
          </div>
          {openSections.logs ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {openSections.logs && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-800/80">
            {syncLogs.length === 0 ? (
              <p className="text-xs text-slate-500">
                Chưa có nhật ký đồng bộ nào. Sau khi cài <code className="text-sky-300">gas/Code.gs</code> trên <code className="text-sky-300">script.google.com</code>, lịch sử quét LMS &amp; gửi Email/Push mỗi 5 phút sẽ hiện tại đây.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {syncLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                            log.status === "ok"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {log.source}
                        </span>
                        <span className="font-medium text-slate-200 truncate">{log.summary}</span>
                      </div>
                      {log.details && (
                        <p className="text-[11px] text-slate-400 mt-1 whitespace-pre-line break-words">
                          {log.details}
                        </p>
                      )}
                    </div>
                    <span className="text-[10.5px] text-slate-500 shrink-0 whitespace-nowrap">
                      {formatDateTimeVN(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <UserGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
