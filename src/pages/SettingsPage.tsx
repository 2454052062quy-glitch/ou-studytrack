import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bell,
  BookOpen,
  Building2,
  CheckCircle2,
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
  isIosNeedsInstallForPush,
  sendTestPushNotification,
  subscribeWebPush,
} from '../lib/pushClient';
import { saveLmsIcsUrl, triggerImmediateLmsSync } from '../lib/syncEngine';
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
import { PersonalizationSection } from '../components/PersonalizationSection';
import { UserGuideModal } from '../components/UserGuideModal';

interface SettingsPageProps {
  settings: AppSettings;
  user: User | null;
  tasks: TaskItem[];
  sessions: ClassSession[];
  syncLogs: SyncLogItem[];
  weatherInsight: CampusWeatherInsight | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onAuthChanged: () => Promise<void>;
}

const REMINDER_OPTIONS = [2880, 1440, 360, 120, 30, 15];
const EVENING_TIME_OPTIONS = ['19:30', '20:00', '20:30', '21:00', '21:30', '22:00', '22:30'];

export function SettingsPage({
  settings,
  user,
  tasks,
  sessions,
  syncLogs,
  weatherInsight,
  onUpdateSettings,
  onSyncNow,
  onAuthChanged,
}: SettingsPageProps) {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authStatus, setAuthStatus] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [pushStatus, setPushStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  const [lmsStatus, setLmsStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [lmsBusy, setLmsBusy] = useState(false);

  const [lmsUrlInput, setLmsUrlInput] = useState(settings.lmsIcsUrl ?? '');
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
          ? 'Trên Android: bấm biểu tượng ⋮ (Menu góc trên trình duyệt) → chọn "Cài đặt ứng dụng" hoặc "Thêm vào màn hình chính".'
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
      setBackupMsg({
        ok: true,
        msg: `Đã xuất file sao lưu (${payload.db.tasks.length} task, ${payload.db.classSessions.length} buổi TKB, ${payload.db.gradeRecords.length} môn điểm, ${payload.extras.exams.length} lịch thi)!`,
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
      setBackupMsg({
        ok: true,
        msg: `Đã khôi phục thành công: ${counts.tasks} task, ${counts.sessions} buổi TKB, ${counts.grades} môn điểm, ${counts.drl} mục ĐRL, ${counts.exams} lịch thi!`,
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
      setAppUpdateMsg('Thiết bị đang ngoại tuyến. Hãy kết nối mạng để tải phiên bản mới.');
      return;
    }
    setAppUpdating(true);
    setAppUpdateMsg('Đang kiểm tra và làm mới bộ nhớ đệm ứng dụng...');
    try {
      await forceRefreshPwaApp();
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
          setAuthStatus(`Tạo tài khoản thất bại: ${error.message}`);
        } else if (data.session) {
          setAuthStatus('Đã tạo tài khoản & đăng nhập thành công! Dữ liệu của bạn được tách biệt hoàn toàn theo tài khoản riêng.');
          setPassword('');
          await onAuthChanged();
          await onSyncNow();
        } else {
          setAuthStatus(
            'Đã gửi email xác nhận đăng ký! Hãy kiểm tra hộp thư (hoặc Spam) rồi bấm link xác nhận để đăng nhập.',
          );
          setPassword('');
        }
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setAuthStatus(`Đăng nhập thất bại: ${error.message}`);
      } else {
        setAuthStatus('Đăng nhập thành công! Đang đồng bộ dữ liệu...');
        setPassword('');
        await onAuthChanged();
        await onSyncNow();
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    await onAuthChanged();
  };

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushStatus(null);
    try {
      const res = await subscribeWebPush();
      setPushStatus({ ok: res.ok, msg: res.message });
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
    } finally {
      setPushBusy(false);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Cài đặt &amp; Đồng bộ
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Quản lý khung giờ cơ sở OU, cài App &amp; bật Push Notification cho Android, iPhone, máy tính và kết nối Cloud Sync 24/7.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-sky-600/15 hover:bg-sky-600/25 text-sky-300 border border-sky-500/35 transition cursor-pointer shrink-0"
        >
          <BookOpen className="w-4 h-4" />
          Hướng dẫn sử dụng
        </button>
      </div>

      {/* 0. Appearance Theme Selector (Light / Dark / System) */}
      <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3.5">
        <div className="flex items-center gap-2">
          <Sun className="w-5 h-5 text-amber-400" />
          <h3 className="text-base font-bold text-white">Giao diện hiển thị (Sáng / Tối)</h3>
        </div>
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
          {(
            [
              ['light', 'Sáng', 'Nền trắng sắc nét', Sun],
              ['dark', 'Tối', 'Dịu mắt ban đêm', Moon],
              ['system', 'Theo máy', 'Tự đổi theo hệ thống', Monitor],
            ] as const
          ).map(([mode, label, desc, Icon]) => {
            const active = (settings.theme ?? 'dark') === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => void onUpdateSettings({ theme: mode })}
                className={`text-left p-2 sm:p-3 rounded-xl border transition cursor-pointer min-w-0 ${
                  active
                    ? 'bg-sky-500/15 border-sky-500/50 text-white'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-1 sm:gap-2 text-[11.5px] sm:text-sm font-semibold whitespace-nowrap">
                  <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400 shrink-0" />
                  <span>{label}</span>
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-400 mt-1 leading-snug">{desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 0B. Optional Local Personalization (Wallpaper, Idol Companion & Voice — Default OFF) */}
      <PersonalizationSection hasSignedInUser={Boolean(user)} />

      {/* 1. Campus Time Preset (Multi-Campus Support) */}
      <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <Clock className="w-5 h-5 text-sky-400 shrink-0 mt-0.5 sm:mt-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white">
                Khung giờ tiết học theo cơ sở (OU)
              </h3>
              <p className="text-[11px] text-slate-400">
                Chọn cơ sở mặc định hoặc thêm nhiều cơ sở khác nhau (hỗ trợ tự khớp giờ theo ký hiệu phòng khi Import TKB).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openAddCampusForm}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm cơ sở
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 cursor-pointer"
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
            <div className="col-span-2 sm:col-span-4 flex flex-wrap items-center justify-between gap-2">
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Lưu khung giờ này thành 1 cơ sở riêng
              </button>
              <button
                type="button"
                onClick={handleSaveCustomHours}
                className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
              >
                Lưu khung giờ tùy chỉnh
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Web Push Notification (Mac & iPhone) */}
      <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-amber-400" />
            <h3 className="text-base font-bold text-white">
              Push Notification (Android, iPhone &amp; Máy tính)
            </h3>
          </div>
          {settings.pushEnabled && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" /> Đã bật trên máy này
            </span>
          )}
        </div>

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
              <strong>Dành cho điện thoại Android:</strong> Bạn có thể bấm <strong>Bật Push trên thiết bị này</strong> ngay lập tức trên Chrome/Edge (hoặc cài app lên màn hình chính ở mục bên dưới để mở toàn màn hình, hỗ trợ vuốt Back &amp; lối tắt nhanh khi nhấn giữ icon).
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={pushBusy}
            onClick={handleEnablePush}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {pushBusy ? 'Đang xử lý...' : 'Bật Push trên thiết bị này'}
          </button>

          <button
            type="button"
            disabled={pushBusy || !user}
            onClick={handleTestPush}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 cursor-pointer"
          >
            <Send className="w-4 h-4" />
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

        <div className="pt-3 border-t border-slate-800 space-y-2">
          <div className="text-xs font-medium text-slate-300">
            Các mốc nhắc mặc định trước deadline (Email cá nhân + Push)
          </div>
          <div className="flex flex-wrap gap-2">
            {REMINDER_OPTIONS.map((mins) => {
              const active = settings.defaultReminderOffsets.includes(mins);
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => toggleDefaultReminder(mins)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/50'
                      : 'bg-slate-950 text-slate-400 border border-slate-800'
                  }`}
                >
                  Trước {formatReminderLabel(mins)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Evening Daily Briefing Controls */}
        <div className="pt-4 border-t border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                <Moon className="w-4 h-4 text-indigo-400" />
                Báo cáo mỗi tối (Việc đã xong + Lịch học ngày mai)
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Tự động gửi thông báo đẩy lên App (Android, iPhone &amp; Máy tính) mỗi tối với tổng kết các task đã hoàn thành hôm nay (nếu có) và lịch học ngày mai.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={eveningReportEnabled}
                onChange={(e) =>
                  void onUpdateSettings({ eveningReportEnabled: e.target.checked })
                }
                className="rounded accent-sky-600"
              />
              {eveningReportEnabled ? 'Đang bật' : 'Đang tắt'}
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-2 text-xs">
              <label className="text-slate-400 font-medium">Giờ gửi (GMT+7):</label>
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

            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={eveningReportEmail}
                disabled={!eveningReportEnabled}
                onChange={(e) =>
                  void onUpdateSettings({ eveningReportEmail: e.target.checked })
                }
                className="rounded accent-sky-600"
              />
              Gửi kèm Gmail cá nhân
            </label>

            <button
              type="button"
              disabled={eveningTestBusy || !user}
              onClick={handleSendEveningReportPreview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {eveningTestBusy
                ? 'Đang gửi...'
                : eveningReportEmail
                  ? 'Gửi thử lên App & Gmail'
                  : 'Gửi thử báo cáo tối nay lên App'}
            </button>
          </div>

          {/* Live Preview of Tonight's Push Notification */}
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1 text-xs">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-indigo-400">
              Xem trước thông báo tối nay ({eveningReportTime})
            </div>
            <div className="font-bold text-slate-100">{eveningPreview.pushTitle}</div>
            <div className="text-slate-300 whitespace-pre-line leading-relaxed">
              {eveningPreview.pushBody}
            </div>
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
        </div>

        {/* Pre-Class Campus Weather Alert (Open-Meteo 0đ) */}
        <div className="pt-4 border-t border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                <CloudRain className="w-4 h-4 text-sky-400" />
                Cảnh báo thời tiết trước giờ đi học (~60 phút)
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                Tự động lấy tọa độ đúng cơ sở OU theo TKB để nhắc mang áo mưa, áo khoác chống nắng &amp; mở nhanh Google Maps xem kẹt xe trước buổi học tại phòng.
              </p>
            </div>
            <button
              type="button"
              disabled={weatherTestBusy || !user}
              onClick={() => void handleSendWeatherAlertTest()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              {weatherTestBusy ? 'Đang gửi...' : 'Gửi thử Push thời tiết'}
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
      </section>

      {/* 3. Supabase Cloud Sync & Manual LMS Sync */}
      <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
        <div className="flex items-center gap-2">
          <Cloud className="w-5 h-5 text-sky-400" />
          <h3 className="text-base font-bold text-white">
            Cloud Sync đa thiết bị (Máy tính ↔ Android / iPhone) &amp; Quét LMS OU
          </h3>
        </div>

        {!isSupabaseConfigured ? (
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1.5">
            <div className="font-semibold text-sky-400">
              Đang chạy chế độ Offline cục bộ (chưa gắn khóa Supabase)
            </div>
            <p className="text-slate-400 leading-relaxed">
              Mọi TKB và Task hiện được lưu an toàn trong IndexedDB trên thiết bị này. Khi bạn muốn đồng bộ giữa nhiều thiết bị (Android, iPhone, máy tính), nhận Push Notification và chạy Google Apps Script 24/7, hãy làm theo hướng dẫn từng bước trong file <code className="text-sky-300">SETUP.md</code> (~10 phút, 0đ).
            </p>
          </div>
        ) : user ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
              <div className="flex items-center gap-2.5 text-xs">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <div className="font-semibold text-emerald-200">
                    Đã kết nối Cloud Sync
                  </div>
                  <div className="text-emerald-300/80">{user.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-slate-300 hover:text-rose-300 border border-slate-700 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Đăng xuất
              </button>
            </div>

            {/* In-App LMS .ics URL Editor (updates Vercel + Apps Script in 1 place!) */}
            <form
              onSubmit={handleSaveLmsUrl}
              className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Link2 className="w-3.5 h-3.5 text-sky-400" />
                  Link lịch LMS OU (.ics) — Cập nhật mỗi đầu học kỳ tại đây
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
              <p className="text-[11px] text-slate-400">
                Dán link <code>export_execute.php?...</code> lấy từ mục Lịch trên LMS OU. Lưu 1 chỗ là cả Vercel lẫn Google Apps Script tự động nhận link mới mà không cần sửa cấu hình server.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type={showLmsUrl ? 'url' : 'password'}
                  value={lmsUrlInput}
                  onChange={(e) => setLmsUrlInput(e.target.value)}
                  placeholder="https://lms.ou.edu.vn/261/calendar/export_execute.php?..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                />
                <button
                  type="submit"
                  disabled={lmsUrlSaving}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white shrink-0 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {lmsUrlSaving ? 'Đang lưu...' : 'Lưu link LMS'}
                </button>
              </div>
              {lmsUrlMsg && (
                <p
                  className={`text-xs ${
                    lmsUrlMsg.ok ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {lmsUrlMsg.msg}
                </p>
              )}
            </form>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => void onSyncNow()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Đồng bộ ngay
              </button>
              <button
                type="button"
                disabled={lmsBusy}
                onClick={handleManualLmsSync}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {lmsBusy ? 'Đang kéo LMS .ics...' : 'Quét LMS OU ngay lập tức'}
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
          <div className="space-y-3 max-w-md">
            {/* Privacy guarantee banner */}
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400 leading-relaxed space-y-1">
              <div className="font-semibold text-emerald-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                Quyền riêng tư cho từng người dùng
              </div>
              <p>
                • <strong>Không đăng nhập (Offline):</strong> 100% TKB, điểm GPA, ĐRL &amp; Task chỉ lưu cục bộ ngay trên máy bạn — không ai khác xem được.
              </p>
              <p>
                • <strong>Đăng nhập tài khoản riêng (Cloud Sync):</strong> Đồng bộ đa thiết bị (Máy tính ↔ Android / iPhone); dữ liệu mỗi tài khoản được cách ly tuyệt đối ở tầng cơ sở dữ liệu (Supabase RLS).
              </p>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-slate-950 border border-slate-800 gap-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthStatus(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  authMode === 'login'
                    ? 'bg-sky-600 text-white'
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
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  authMode === 'signup'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Tạo tài khoản mới
              </button>
            </div>

            <form onSubmit={handleLogin} className="space-y-3">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={authMode === 'signup' ? 'Nhập email của bạn' : 'Email đăng nhập Cloud Sync'}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              />
              <input
                type="password"
                required
                minLength={authMode === 'signup' ? 6 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={authMode === 'signup' ? 'Tạo mật khẩu (tối thiểu 6 ký tự)' : 'Mật khẩu'}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              />
              <button
                type="submit"
                disabled={authLoading}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white cursor-pointer"
              >
                {authLoading
                  ? authMode === 'signup'
                    ? 'Đang tạo tài khoản...'
                    : 'Đang đăng nhập...'
                  : authMode === 'signup'
                    ? 'Đăng ký tài khoản riêng'
                    : 'Đăng nhập Cloud Sync'}
              </button>
              {authStatus && (
                <div className="space-y-1.5">
                  <p className="text-xs text-amber-300">{authStatus}</p>
                  <p className="text-[11px] font-mono text-slate-500">
                    Debug: URL={supabaseDebugInfo.url} • Key={supabaseDebugInfo.keyPrefix} (len={supabaseDebugInfo.keyLength})
                  </p>
                </div>
              )}
            </form>
          </div>
        )}
      </section>

      {/* 4. Apps Script 24/7 Run Logs */}
      <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
        <h3 className="text-base font-bold text-white">
          Nhật ký tự động hóa 24/7 (Google Apps Script)
        </h3>
        {syncLogs.length === 0 ? (
          <p className="text-xs text-slate-500">
            Chưa có nhật ký đồng bộ nào. Sau khi cài <code className="text-sky-300">gas/Code.gs</code> trên <code className="text-sky-300">script.google.com</code>, lịch sử quét LMS &amp; gửi Email/Push mỗi 10 phút sẽ hiện tại đây.
          </p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {syncLogs.map((log) => (
              <div
                key={log.id}
                className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs flex items-start justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        log.status === 'ok'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {log.source}
                    </span>
                    <span className="font-medium text-slate-200">{log.summary}</span>
                  </div>
                  {log.details && (
                    <p className="text-slate-400 mt-1 whitespace-pre-line">{log.details}</p>
                  )}
                </div>
                <span className="text-[11px] text-slate-500 shrink-0">
                  {formatDateTimeVN(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
      {/* 5. PWA Install & Update Helper (Android, iPhone & Desktop) */}
      <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-sky-400" />
              Cài đặt &amp; Cập nhật App (Android / iPhone / Máy tính)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Địa chỉ đang chạy:{' '}
              <code className="text-sky-300">{window.location.origin}</code>
              {isInstalledPwa && (
                <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-500/15 text-emerald-300">
                  <CheckCircle2 className="w-3 h-3" /> Đã cài dạng App
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isInstalledPwa && (canInstallApp || isAndroid) && (
              <button
                type="button"
                onClick={() => void handleInstallPwa()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {canInstallApp ? 'Cài App lên màn hình chính' : 'Hướng dẫn cài trên Android'}
              </button>
            )}

            <button
              type="button"
              disabled={appUpdating}
              onClick={handleForceAppUpdate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 border border-slate-700 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${appUpdating ? 'animate-spin' : ''}`} />
              {appUpdating ? 'Đang tải bản mới...' : 'Kiểm tra & tải bản mới ngay'}
            </button>
          </div>
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed">
          • <strong>Android (Chrome / Edge / Samsung Internet):</strong> bấm nút <strong>Cài App lên màn hình chính</strong> (hoặc menu <strong>⋮ → Cài đặt ứng dụng</strong>) để cài biểu tượng Adaptive Icon, dùng toàn màn hình, hỗ trợ vuốt Back và nhấn giữ biểu tượng mở nhanh Lịch học / Tasks / GPA / ĐRL.
          <br />• <strong>iPhone (Safari):</strong> bấm <strong>Chia sẻ (Share) → Thêm vào màn hình chính</strong>. Nút cập nhật chỉ làm mới giao diện (không xóa TKB, Task hay đăng nhập).
        </p>

        {installMsg && (
          <p className="text-xs text-emerald-300">{installMsg}</p>
        )}

        {appUpdateMsg && (
          <p className="text-xs text-sky-300">{appUpdateMsg}</p>
        )}
      </section>

      {/* 5B. Offline JSON Backup & Restore (Great for users without Cloud Login or switching devices!) */}
      <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-emerald-400" />
              Sao lưu &amp; Khôi phục Offline (.json)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Xuất toàn bộ TKB, Lịch thi, Chuyên cần, GPA, ĐRL &amp; Task ra 1 file dự phòng duy nhất để lưu Google Drive / iCloud — cực tiện khi đổi điện thoại hoặc dùng chế độ Offline không cần đăng nhập.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleExportBackup()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất file Sao lưu (.json)
          </button>

          <label className="relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Khôi phục từ file .json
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
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {backupMsg.msg}
          </p>
        )}
      </section>

      {/* 6. In-App User Guide Link Card */}
      <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <BookOpen className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white">
              Hướng dẫn sử dụng &amp; Giới thiệu hệ thống
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Xem hướng dẫn đầy đủ: TKB &amp; Lịch thi, Chuyên cần 30%, Ghi chú môn, Pomodoro, Thời tiết &amp; Kẹt xe, Bảng điểm/ĐRL, Sao lưu Offline và Voice.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5" />
          Mở hướng dẫn
        </button>
      </section>

      <UserGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
