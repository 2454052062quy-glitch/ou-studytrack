import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BellRing,
  Check,
  CheckCircle2,
  Download,
  LogIn,
  Share,
  Smartphone,
  UserPlus,
  X,
} from 'lucide-react';
import {
  canPromptNativeInstall,
  isAndroidDevice,
  isIosDevicePlatform,
  isStandaloneDisplayMode,
  subscribePwaInstall,
  triggerNativePwaInstall,
} from '../lib/pwaInstall';
import {
  isIosNeedsInstallForPush,
  subscribeWebPush,
} from '../lib/pushClient';
import {
  isSetupReminderMuted,
  markSetupReminderDismissedThisSession,
  setSetupReminderMuted,
} from '../lib/setupReminder';
import type { SettingsAuthMode } from '../pages/SettingsPage';

interface SetupReminderModalProps {
  open: boolean;
  isLoggedIn: boolean;
  pushActiveOnDevice: boolean;
  onOpenAuth: (mode: SettingsAuthMode) => void;
  onOpenPushSettings: () => void;
  onPushActivated: () => void;
  onClose: () => void;
}

export function SetupReminderModal({
  open,
  isLoggedIn,
  pushActiveOnDevice,
  onOpenAuth,
  onOpenPushSettings,
  onPushActivated,
  onClose,
}: SetupReminderModalProps) {
  const [dontShowAgain, setDontShowAgain] = useState<boolean>(() =>
    isSetupReminderMuted(),
  );
  const [isInstalledPwa, setIsInstalledPwa] = useState<boolean>(() =>
    isStandaloneDisplayMode(),
  );
  const [canInstallApp, setCanInstallApp] = useState<boolean>(() =>
    canPromptNativeInstall(),
  );
  const [installHint, setInstallHint] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const previousFocusRef = useRef<HTMLElement | null>(null);
  const isIos = isIosDevicePlatform();
  const isAndroid = isAndroidDevice();
  const iosNeedsInstall = isIosNeedsInstallForPush();

  useEffect(() => {
    if (!open) return;
    // QA09: Capture prior focus so closing restores focus cleanly to the user's previous control
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setDontShowAgain(isSetupReminderMuted());
    setIsInstalledPwa(isStandaloneDisplayMode());
    setCanInstallApp(canPromptNativeInstall());
    setInstallHint(null);
    setPushFeedback(null);

    const unsub = subscribePwaInstall(() => {
      setIsInstalledPwa(isStandaloneDisplayMode());
      setCanInstallApp(canPromptNativeInstall());
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const isMobile = isIos || isAndroid;
  const step1Done = isInstalledPwa;
  const step2Done = isLoggedIn;
  const step3Done = pushActiveOnDevice;
  const completedCount =
    (step1Done ? 1 : 0) + (step2Done ? 1 : 0) + (step3Done ? 1 : 0);
  const allCoreDone = step2Done && step3Done;

  const handleDismiss = () => {
    markSetupReminderDismissedThisSession();
    setSetupReminderMuted(dontShowAgain);
    onClose();
    const prev = previousFocusRef.current;
    if (prev && prev.isConnected && typeof prev.focus === 'function') {
      window.requestAnimationFrame(() => prev.focus());
    }
  };

  const handleInstallClick = async () => {
    const outcome = await triggerNativePwaInstall();
    if (outcome === 'accepted') {
      setIsInstalledPwa(true);
      setInstallHint('Đã thêm OUMate ra màn hình chính! Bạn có thể mở như ứng dụng gốc.');
    } else if (outcome === 'dismissed') {
      setInstallHint('Bạn có thể cài lại bất kỳ lúc nào từ đây hoặc menu trình duyệt.');
    } else if (isIos) {
      setInstallHint(
        'Trên iPhone Safari: Bấm biểu tượng Chia sẻ ở cạnh dưới → chọn "Thêm vào MH chính" → mở OUMate từ biểu tượng mới tạo.',
      );
    } else if (isAndroid) {
      setInstallHint(
        'Trên Android Chrome: Bấm biểu tượng ⋮ góc trên phải → chọn "Cài đặt ứng dụng" hoặc "Thêm vào màn hình chính".',
      );
    } else {
      setInstallHint(
        'Trên trình duyệt máy tính: Bấm biểu tượng cài đặt ở góc phải thanh địa chỉ để ghim ứng dụng ra màn hình.',
      );
    }
  };

  const handleEnablePushDirect = async () => {
    if (!isLoggedIn || pushBusy) return;
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const res = await subscribeWebPush();
      setPushFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        onPushActivated();
      }
    } finally {
      setPushBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[105] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={handleDismiss}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ou-setup-reminder-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800 flex items-start justify-between gap-2.5 bg-slate-900">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="ou-setup-reminder-title"
                  className="text-sm sm:text-base font-bold text-white leading-snug"
                >
                  Kích hoạt Push &amp; Đồng bộ
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30 whitespace-nowrap">
                  {completedCount}/3 hoàn tất
                </span>
              </div>
              <p className="text-[11.5px] text-slate-400 mt-0.5 leading-snug">
                Hoàn thành 3 bước dưới đây để nhận nhắc giờ học, deadline LMS, lịch thi và đồng bộ mọi thiết bị.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Đóng nhắc nhở thiết lập"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable 3-Step Checklist */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {/* Step 1: Add to Home Screen / Install PWA */}
          <div
            className={`p-3.5 rounded-2xl border space-y-2.5 transition ${
              step1Done
                ? 'bg-emerald-500/10 border-emerald-500/30'
                : 'bg-slate-950/75 border-slate-800'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                  step1Done
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-500'
                }`}
              >
                {step1Done ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : null}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-white leading-snug">
                    1. Thêm ra màn hình chính
                  </span>
                  {step1Done ? (
                    <span className="text-[10.5px] font-bold text-emerald-400 whitespace-nowrap shrink-0">
                      Đã cài
                    </span>
                  ) : !isMobile ? (
                    <span className="text-[10.5px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                      Tùy chọn PC
                    </span>
                  ) : null}
                </div>
                <p className="text-[11.5px] text-slate-400 leading-relaxed">
                  {step1Done
                    ? 'Bạn đang mở OUMate dưới dạng ứng dụng trên màn hình chính.'
                    : isIos
                      ? 'Trên iPhone, cần thêm ra màn hình chính thì Safari mới cho phép gửi thông báo Push về máy.'
                      : isAndroid
                        ? 'Thêm ra màn hình chính để mở nhanh như ứng dụng thật và nhận thông báo Push ổn định.'
                        : 'Cài thành ứng dụng trên máy tính để mở nhanh (hoặc bật Push trực tiếp ngay trên trình duyệt).'}
                </p>
              </div>
            </div>

            {!step1Done && (
              <div className="pl-7 space-y-2">
                {canInstallApp ? (
                  <button
                    type="button"
                    onClick={() => void handleInstallClick()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    Thêm vào màn hình chính ngay
                  </button>
                ) : isIos ? (
                  <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25 text-[11px] text-sky-200 flex items-start gap-2 leading-relaxed">
                    <Share className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      Bấm nút <strong>Chia sẻ</strong> ở cuối Safari → chọn{' '}
                      <strong>Thêm vào MH chính</strong> → mở app từ biểu tượng mới.
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleInstallClick()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 whitespace-nowrap cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    Xem cách thêm ra màn hình chính
                  </button>
                )}

                {installHint && (
                  <p className="text-[11px] text-sky-300 leading-relaxed">{installHint}</p>
                )}
              </div>
            )}
          </div>

          {/* Step 2: Register / Sign in for Cloud Sync */}
          <div
            className={`p-3.5 rounded-2xl border space-y-2.5 transition ${
              step2Done
                ? 'bg-emerald-500/10 border-emerald-500/30'
                : 'bg-slate-950/75 border-slate-800'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                  step2Done
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-500'
                }`}
              >
                {step2Done ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : null}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-white leading-snug">
                    2. Đăng ký &amp; đăng nhập tài khoản
                  </span>
                  {step2Done && (
                    <span className="text-[10.5px] font-bold text-emerald-400 whitespace-nowrap shrink-0">
                      Đã đăng nhập
                    </span>
                  )}
                </div>
                <p className="text-[11.5px] text-slate-400 leading-relaxed">
                  {step2Done
                    ? 'Tài khoản đã kết nối Cloud Sync, tự động đồng bộ TKB, Lịch thi, GPA, ĐRL giữa máy tính và điện thoại.'
                    : 'Tạo tài khoản miễn phí để đồng bộ toàn bộ dữ liệu giữa các thiết bị và kích hoạt máy chủ gửi Push 24/7.'}
                </p>
              </div>
            </div>

            {!step2Done && (
              <div className="pl-7 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    markSetupReminderDismissedThisSession();
                    setSetupReminderMuted(dontShowAgain);
                    onClose();
                    onOpenAuth('signup');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0" />
                  Đăng ký ngay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    markSetupReminderDismissedThisSession();
                    setSetupReminderMuted(dontShowAgain);
                    onClose();
                    onOpenAuth('login');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 whitespace-nowrap cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  Đăng nhập
                </button>
              </div>
            )}
          </div>

          {/* Step 3: Enable Web Push on this device */}
          <div
            className={`p-3.5 rounded-2xl border space-y-2.5 transition ${
              step3Done
                ? 'bg-emerald-500/10 border-emerald-500/30'
                : 'bg-slate-950/75 border-slate-800'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                  step3Done
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-500'
                }`}
              >
                {step3Done ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : null}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-white leading-snug">
                    3. Bật thông báo Push trên máy này
                  </span>
                  {step3Done && (
                    <span className="text-[10.5px] font-bold text-emerald-400 whitespace-nowrap shrink-0">
                      Đã bật
                    </span>
                  )}
                </div>
                <p className="text-[11.5px] text-slate-400 leading-relaxed">
                  {step3Done
                    ? 'Thiết bị này đã sẵn sàng nhận nhắc giờ học, hạn nộp LMS, lịch thi và báo cáo mỗi tối.'
                    : 'Nhận nhắc trước giờ học, hạn nộp bài LMS, lịch thi, cảnh báo mưa và báo cáo tối ngay trên màn hình khóa.'}
                </p>
              </div>
            </div>

            {!step3Done && (
              <div className="pl-7 space-y-2">
                {!step2Done ? (
                  <p className="text-[11px] text-amber-300">
                    Hoàn thành Bước 2 (đăng nhập tài khoản) để bật Push trên thiết bị này.
                  </p>
                ) : iosNeedsInstall ? (
                  <p className="text-[11px] text-amber-300 leading-relaxed">
                    Hoàn thành Bước 1 (thêm ra màn hình chính iPhone) rồi mở app từ màn hình chính để bật Push.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={() => void handleEnablePushDirect()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white whitespace-nowrap cursor-pointer"
                    >
                      <BellRing className="w-3.5 h-3.5 shrink-0" />
                      {pushBusy ? 'Đang kích hoạt...' : 'Bật Push ngay'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        markSetupReminderDismissedThisSession();
                        setSetupReminderMuted(dontShowAgain);
                        onClose();
                        onOpenPushSettings();
                      }}
                      className="px-3 py-2 rounded-xl text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                    >
                      Tùy chỉnh mốc nhắc
                    </button>
                  </div>
                )}

                {pushFeedback && (
                  <p
                    className={`text-[11px] leading-relaxed ${
                      pushFeedback.ok ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {pushFeedback.text}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer with Don't Show Again Checkbox (full-width balanced on mobile, 1-row split on desktop) */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-slate-800 bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 safe-bottom">
          {!allCoreDone ? (
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
                className="w-4 h-4 rounded accent-sky-600 shrink-0 cursor-pointer"
              />
              <span>Không tự hiện lại nhắc nhở này trên máy này</span>
            </label>
          ) : (
            <span className="text-xs font-medium text-emerald-400">
              Bạn đã hoàn tất thiết lập thông báo &amp; đồng bộ!
            </span>
          )}

          {allCoreDone ? (
            <button
              type="button"
              onClick={handleDismiss}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 sm:py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              Hoàn tất
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDismiss}
              className={`w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                dontShowAgain
                  ? 'bg-sky-600 hover:bg-sky-500 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80'
              }`}
            >
              {dontShowAgain ? 'Đã hiểu' : 'Để sau'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
