import { useEffect, useState, type ChangeEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crop,
  Gift,
  Heart,
  Image as ImageIcon,
  Music,
  Play,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { db, type LocalMediaItem } from '../db/localDb';
import {
  DEFAULT_PERSONALIZATION,
  deleteLocalMedia,
  extractMediaBlob,
  isLikelyImageFile,
  loadPersonalizationConfig,
  playLocalVoice,
  prepareDeferredVoice,
  preloadLocalVoices,
  saveCroppedAvatarBlob,
  saveLocalMediaAudio,
  saveLocalMediaImage,
  savePersonalizationConfig,
  stopActiveVoice,
  subscribeLocalMedia,
  subscribePersonalization,
  type BackgroundPosition,
  type PersonalizationConfig,
} from '../lib/personalization';
import { sendTestPushNotification } from '../lib/pushClient';
import {
  buildSeasonalThemeSpec,
  detectAutoSeasonalTheme,
  isSeasonalSplashEligible,
  loadSeasonalPreference,
  saveSeasonalPreference,
  SEASONAL_PREVIEW_OPTIONS,
  subscribeSeasonalPreference,
  type SeasonalPreference,
  type SeasonalThemeSpec,
} from '../lib/seasonalTheme';
import { AvatarCropModal } from './AvatarCropModal';

interface PersonalizationSectionProps {
  hasSignedInUser: boolean;
  expanded?: boolean;
  onToggle?: () => void;
  onPreviewSeasonalSplash?: (theme: SeasonalThemeSpec) => void;
}

export function PersonalizationSection({
  hasSignedInUser,
  expanded: controlledExpanded,
  onToggle,
  onPreviewSeasonalSplash,
}: PersonalizationSectionProps) {
  const [cfg, setCfg] = useState<PersonalizationConfig>(() => loadPersonalizationConfig());
  const [seasonalPref, setSeasonalPref] = useState<SeasonalPreference>(() =>
    loadSeasonalPreference(),
  );
  const [internalExpanded, setInternalExpanded] = useState(false);
  const expanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;
  const handleToggleExpanded = () => {
    if (onToggle) onToggle();
    else setInternalExpanded((v) => !v);
  };
  const [bgStatus, setBgStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [bgBusy, setBgBusy] = useState(false);
  const [playingKey, setPlayingKey] = useState<'voice_remind' | 'voice_done' | null>(null);
  const [testingPush, setTestingPush] = useState(false);
  const [cropSource, setCropSource] = useState<{ url: string; fileName: string; revoke: boolean } | null>(null);

  const [mediaTick, setMediaTick] = useState(0);
  const [bgMedia, setBgMedia] = useState<LocalMediaItem | null>(null);
  const [avatarMedia, setAvatarMedia] = useState<LocalMediaItem | null>(null);
  const [avatarRawMedia, setAvatarRawMedia] = useState<LocalMediaItem | null>(null);
  const [voiceRemindMedia, setVoiceRemindMedia] = useState<LocalMediaItem | null>(null);
  const [voiceDoneMedia, setVoiceDoneMedia] = useState<LocalMediaItem | null>(null);

  const [bgPreviewUrl, setBgPreviewUrl] = useState<string | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    void preloadLocalVoices();
    const unsubCfg = subscribePersonalization((next) => setCfg(next));
    const unsubMedia = subscribeLocalMedia(() => setMediaTick((n) => n + 1));
    const unsubSeasonal = subscribeSeasonalPreference((next) => setSeasonalPref(next));
    return () => {
      unsubCfg();
      unsubMedia();
      unsubSeasonal();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      db.localMedia.get('bg_image'),
      db.localMedia.get('companion_avatar'),
      db.localMedia.get('companion_avatar_raw'),
      db.localMedia.get('voice_remind'),
      db.localMedia.get('voice_done'),
    ])
      .then(([bg, av, avRaw, vRem, vDone]) => {
        if (cancelled) return;
        setBgMedia(bg ?? null);
        setAvatarMedia(av ?? null);
        setAvatarRawMedia(avRaw ?? null);
        setVoiceRemindMedia(vRem ?? null);
        setVoiceDoneMedia(vDone ?? null);
      })
      .catch(() => {
        // Keep current UI state on transient IDB errors
      });
    return () => {
      cancelled = true;
    };
  }, [mediaTick, cfg.bgVersion, cfg.avatarVersion]);

  useEffect(() => {
    const blob = extractMediaBlob(bgMedia);
    if (!blob) {
      setBgPreviewUrl(null);
      return;
    }
    const u = URL.createObjectURL(blob);
    setBgPreviewUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [bgMedia]);

  useEffect(() => {
    const blob = extractMediaBlob(avatarMedia);
    if (!blob) {
      setAvatarPreviewUrl(null);
      return;
    }
    const u = URL.createObjectURL(blob);
    setAvatarPreviewUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [avatarMedia]);

  useEffect(() => () => stopActiveVoice(), []);

  const updateCfg = (patch: Partial<PersonalizationConfig>) => {
    const next = savePersonalizationConfig(patch);
    setCfg(next);
  };

  const closeCropModal = () => {
    setCropSource((prev) => {
      if (prev?.revoke) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  const handleImageUpload = async (
    key: 'bg_image' | 'companion_avatar',
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!isLikelyImageFile(file)) {
      const errMsg = { ok: false, text: 'Hãy chọn file hình ảnh hợp lệ (JPG, PNG, WebP...).' };
      if (key === 'bg_image') setBgStatus(errMsg);
      else setStatusMsg(errMsg);
      input.value = '';
      return;
    }
    if (key === 'bg_image') {
      setBgBusy(true);
      setBgStatus(null);
    }
    try {
      if (key === 'bg_image') {
        const info = await saveLocalMediaImage('bg_image', file);
        updateCfg({ bgEnabled: true, bgVersion: Date.now() });
        setBgStatus({
          ok: true,
          text: `Đã cập nhật hình nền mới (${info.sizeKb} KB — chỉ lưu riêng trên máy này).`,
        });
      } else {
        // Save uncropped original so user can re-crop later, and open interactive crop modal right away!
        await saveLocalMediaImage('companion_avatar_raw', file);
        const savedRaw = await db.localMedia.get('companion_avatar_raw');
        const safeBlob = extractMediaBlob(savedRaw) ?? file;
        const url = URL.createObjectURL(safeBlob);
        setCropSource({ url, fileName: file.name, revoke: true });
      }
    } catch (err) {
      const errMsg = {
        ok: false,
        text: err instanceof Error ? err.message : 'Không lưu được ảnh. Hãy thử chọn ảnh JPG/PNG khác.',
      };
      if (key === 'bg_image') setBgStatus(errMsg);
      else setStatusMsg(errMsg);
    } finally {
      // Clear input value AFTER reading the file so Android Chrome never revokes content:// handles early!
      input.value = '';
      if (key === 'bg_image') setBgBusy(false);
    }
  };

  const handleDeleteBackground = async () => {
    setBgBusy(true);
    setBgStatus(null);
    // 1. Immediately turn off wallpaper across ALL open tabs & clear local preview (never blocked by IDB!)
    setBgMedia(null);
    setBgPreviewUrl(null);
    updateCfg({ bgEnabled: false, bgVersion: Date.now() });
    try {
      await deleteLocalMedia('bg_image');
      setBgStatus({ ok: true, text: 'Đã xóa hình nền về mặc định.' });
    } catch {
      setBgStatus({ ok: true, text: 'Đã tắt hình nền về mặc định.' });
    } finally {
      setBgBusy(false);
    }
  };

  const handleOpenRecropAvatar = () => {
    const srcBlob = extractMediaBlob(avatarRawMedia) ?? extractMediaBlob(avatarMedia);
    if (!srcBlob) return;
    const url = URL.createObjectURL(srcBlob);
    setCropSource({
      url,
      fileName: avatarRawMedia?.name ?? avatarMedia?.name ?? 'avatar.jpg',
      revoke: true,
    });
  };

  const handleConfirmAvatarCrop = async (blob: Blob, fileName: string) => {
    const info = await saveCroppedAvatarBlob(blob, fileName);
    updateCfg({ companionEnabled: true, avatarVersion: Date.now() });
    setStatusMsg({
      ok: true,
      text: `Đã lưu Avatar đã cắt khung (${info.sizeKb} KB).`,
    });
  };

  const handleAudioUpload = async (
    key: 'voice_remind' | 'voice_done',
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const info = await saveLocalMediaAudio(key, file);
      updateCfg({ companionEnabled: true });
      setStatusMsg({
        ok: true,
        text: `Đã lưu voice "${info.name}" (${info.sizeKb} KB) cục bộ trên máy này.`,
      });
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Không lưu được file âm thanh.',
      });
    } finally {
      input.value = '';
    }
  };

  const handlePlaySample = async (key: 'voice_remind' | 'voice_done') => {
    if (playingKey === key) {
      stopActiveVoice();
      setPlayingKey(null);
      return;
    }
    setPlayingKey(key);
    setStatusMsg(null);
    const res = await playLocalVoice(key, () => setPlayingKey(null));
    if (!res.ok) {
      setPlayingKey(null);
      setStatusMsg({
        ok: false,
        text: `Không phát được file âm thanh (${res.error ?? 'định dạng chưa tương thích'}). Hãy thử file .mp3 hoặc .m4a chuẩn và tắt chế độ Im lặng trên điện thoại.`,
      });
    }
  };

  const handleTestPersonalizedPush = async () => {
    setTestingPush(true);
    setStatusMsg(null);
    const tag = `companion-test-${Date.now()}`;
    const voiceKey = voiceRemindMedia ? 'voice_remind' : voiceDoneMedia ? 'voice_done' : null;
    // Unlock audio element synchronously inside user click, then wait until Push actually arrives before playing!
    const deferred = voiceKey ? prepareDeferredVoice(voiceKey, () => setPlayingKey(null)) : null;

    let pushDisplayedResolve: (() => void) | null = null;
    const pushDisplayedPromise = new Promise<void>((resolve) => {
      pushDisplayedResolve = resolve;
    });
    const onSwMessage = (ev: MessageEvent) => {
      const data = ev.data as { type?: string; tag?: string } | null;
      if (data?.type === 'OU_PUSH_DISPLAYED' && (!data.tag || data.tag === tag)) {
        pushDisplayedResolve?.();
      }
    };
    const hasSw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    if (hasSw) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    try {
      const name = cfg.companionName || 'OUMate';
      const res = await sendTestPushNotification({
        title: cfg.companionName ? `💌 ${name} nhắc nè` : 'OUMate — Thử nghiệm Thông báo',
        body: cfg.remindQuote,
        url: '/',
        tag,
        image: cfg.notificationImageUrl || undefined,
        icon: cfg.notificationImageUrl || undefined,
      });

      if (deferred && res.ok) {
        // Wait for SW notification confirmation (or 500ms settle if push goes to another device) so banner shows FIRST!
        await Promise.race([
          pushDisplayedPromise,
          new Promise<void>((r) => window.setTimeout(r, 500)),
        ]);
        setPlayingKey(voiceKey);
        const played = await deferred.playAfterDispatch();
        if (!played) setPlayingKey(null);
      } else {
        deferred?.cancel();
      }

      setStatusMsg({
        ok: res.ok,
        text: res.ok
          ? `${res.message} (Âm thanh đã phát ngay sau khi Thông báo được đẩy lên; lưu ý trên iOS/macOS âm báo ngoài màn hình khóa vẫn dùng chuông mặc định của hệ thống.)`
          : res.message,
      });
    } finally {
      if (hasSw) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
      setTestingPush(false);
    }
  };

  const handleResetAll = async () => {
    stopActiveVoice();
    setPlayingKey(null);
    setBgMedia(null);
    setAvatarMedia(null);
    setAvatarRawMedia(null);
    setVoiceRemindMedia(null);
    setVoiceDoneMedia(null);
    setBgPreviewUrl(null);
    setAvatarPreviewUrl(null);
    updateCfg({
      ...DEFAULT_PERSONALIZATION,
      bgVersion: Date.now(),
      avatarVersion: Date.now(),
    });
    setSeasonalPref(saveSeasonalPreference('auto'));
    await Promise.allSettled([
      deleteLocalMedia('bg_image'),
      deleteLocalMedia('companion_avatar'),
      deleteLocalMedia('companion_avatar_raw'),
      deleteLocalMedia('voice_remind'),
      deleteLocalMedia('voice_done'),
    ]);
    setBgStatus(null);
    setStatusMsg({ ok: true, text: 'Đã đưa giao diện & âm thanh về mặc định ban đầu.' });
  };

  const activeFeatureCount =
    (cfg.bgEnabled && bgMedia ? 1 : 0) + (cfg.companionEnabled ? 1 : 0);
  const todayAutoSeasonId = detectAutoSeasonalTheme(new Date());
  const activeSeasonSpec =
    seasonalPref === 'off'
      ? null
      : seasonalPref === 'auto'
        ? todayAutoSeasonId
          ? buildSeasonalThemeSpec(todayAutoSeasonId)
          : null
        : buildSeasonalThemeSpec(seasonalPref);
  const isSeasonalPreview = seasonalPref !== 'auto' && seasonalPref !== 'off';
  const previewSplashSpec =
    activeSeasonSpec && isSeasonalSplashEligible(activeSeasonSpec.id)
      ? activeSeasonSpec
      : buildSeasonalThemeSpec('tet');

  const handleSelectSeasonalPref = (next: SeasonalPreference) => {
    setSeasonalPref(saveSeasonalPreference(next));
  };

  return (
    <section className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
      <button
        type="button"
        onClick={handleToggleExpanded}
        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-sky-400" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              <h3 className="text-sm font-bold text-white">
                Cá nhân hóa &amp; Mùa lễ
              </h3>
              {activeFeatureCount > 0 ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 shrink-0">
                  Đang bật ({activeFeatureCount})
                </span>
              ) : activeSeasonSpec ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 shrink-0">
                  {activeSeasonSpec.emoji} {activeSeasonSpec.shortLabel}
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {isSeasonalPreview && activeSeasonSpec
                ? `Đang xem thử mùa lễ: ${activeSeasonSpec.name}`
                : activeFeatureCount > 0
                  ? 'Trang trí mùa lễ, hình nền / Avatar / Voice lưu cục bộ'
                  : 'Trang trí tự động dịp lễ VN • Hình nền, avatar & voice'}
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-4 text-xs">
          {/* PART 0: Automatic Seasonal Holiday Themes & Live Preview */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                0. Trang trí mùa lễ &amp; Lời chúc (Tự động)
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                  seasonalPref === 'off'
                    ? 'bg-slate-800 text-slate-400'
                    : isSeasonalPreview
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {seasonalPref === 'off'
                  ? 'Đã tắt'
                  : isSeasonalPreview && activeSeasonSpec
                    ? `Xem thử: ${activeSeasonSpec.shortLabel}`
                    : activeSeasonSpec
                      ? `Tự động • ${activeSeasonSpec.shortLabel}`
                      : 'Tự động theo lịch VN'}
              </span>
            </div>

            <p className="text-[11.5px] text-slate-400 leading-relaxed">
              Tự bật hiệu ứng nhẹ (hoa mai vàng, đèn lồng Trung Thu, tuyết Noel, pháo hoa Năm mới...), gắn phụ kiện lên logo OUMate và hiện lời chúc đúng 8 dịp lễ lớn tại Việt Nam. Tự tạm dừng khi mở Pomodoro để không gây phân tâm.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSelectSeasonalPref('auto')}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  seasonalPref === 'auto'
                    ? 'bg-sky-600 text-white border-sky-500'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700/80'
                }`}
              >
                Tự động theo lịch
              </button>
              <button
                type="button"
                onClick={() => handleSelectSeasonalPref('off')}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  seasonalPref === 'off'
                    ? 'bg-slate-700 text-white border-slate-500'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700/80'
                }`}
              >
                Tắt hiệu ứng lễ
              </button>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium text-slate-400">
                Xem thử ngay các mùa lễ (bấm lại để về Tự động):
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {SEASONAL_PREVIEW_OPTIONS.map((opt) => {
                  const selected = seasonalPref === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        handleSelectSeasonalPref(selected ? 'auto' : opt.id)
                      }
                      className={`inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[10.5px] sm:text-[11px] font-semibold border whitespace-nowrap transition cursor-pointer ${
                        selected
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                          : 'bg-slate-900/90 hover:bg-slate-800 text-slate-300 border-slate-800'
                      }`}
                    >
                      <span className="shrink-0">{opt.emoji}</span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {onPreviewSeasonalSplash && (
              <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                <button
                  type="button"
                  onClick={() => onPreviewSeasonalSplash(previewSplashSpec)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white transition cursor-pointer"
                >
                  <Gift className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Khui thử thiệp chào: {previewSplashSpec.shortLabel}
                  </span>
                </button>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Màn hình khui lì xì / pháo hoa / hộp quà có âm thanh chỉ tự bật đúng 1 lần cho 3 dịp: Chào Năm Mới, Tết Nguyên Đán và Giáng Sinh (các dịp lễ khác chỉ trang trí giao diện &amp; hiện thẻ chúc gọn gàng).
                </p>
              </div>
            )}
          </div>

          {/* PART A: Custom Background Image */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-white flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-sky-400" />
                1. Hình nền ứng dụng (Custom Background)
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.bgEnabled}
                  disabled={!bgMedia}
                  onChange={(e) => updateCfg({ bgEnabled: e.target.checked })}
                  className="rounded accent-sky-600"
                />
                {cfg.bgEnabled && bgMedia ? 'Đang bật' : 'Đang tắt'}
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {bgPreviewUrl ? (
                <img
                  src={bgPreviewUrl}
                  alt="Hình nền đang chọn"
                  className="w-20 h-14 rounded-xl object-cover border border-slate-700 shrink-0"
                  style={{
                    objectPosition:
                      cfg.bgPosition === 'top'
                        ? 'center top'
                        : cfg.bgPosition === 'bottom'
                          ? 'center bottom'
                          : 'center center',
                  }}
                />
              ) : (
                <div className="w-20 h-14 rounded-xl bg-slate-900 border border-dashed border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <label className="relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {bgBusy
                    ? 'Đang xử lý...'
                    : bgMedia || cfg.bgEnabled
                      ? 'Đổi hình nền'
                      : 'Chọn ảnh từ máy'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={bgBusy}
                    onChange={(e) => void handleImageUpload('bg_image', e)}
                    className="sr-only"
                  />
                </label>

                {(bgMedia || bgPreviewUrl || cfg.bgEnabled) && (
                  <button
                    type="button"
                    disabled={bgBusy}
                    onClick={() => void handleDeleteBackground()}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-rose-300 font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa ảnh
                  </button>
                )}
              </div>
            </div>

            {bgStatus && (
              <p
                className={`text-xs p-2.5 rounded-xl border ${
                  bgStatus.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {bgStatus.text}
              </p>
            )}

            {bgMedia && (
              <div className="space-y-3 pt-2 border-t border-slate-800/80">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                      <span>Độ phủ làm nổi chữ</span>
                      <span className="font-mono text-slate-200">{cfg.bgOverlayOpacity}%</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={85}
                      step={5}
                      value={cfg.bgOverlayOpacity}
                      onChange={(e) => updateCfg({ bgOverlayOpacity: Number(e.target.value) })}
                      className="w-full progress-slider cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                      <span>Độ mờ nền (Blur)</span>
                      <span className="font-mono text-slate-200">{cfg.bgBlur}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={16}
                      step={1}
                      value={cfg.bgBlur}
                      onChange={(e) => updateCfg({ bgBlur: Number(e.target.value) })}
                      className="w-full progress-slider cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">Căn ảnh:</span>
                    {(
                      [
                        ['top', 'Trên (giữ mặt)'],
                        ['center', 'Giữa'],
                        ['bottom', 'Dưới'],
                      ] as [BackgroundPosition, string][]
                    ).map(([pos, label]) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => updateCfg({ bgPosition: pos })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                          cfg.bgPosition === pos
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-900 text-slate-300 border border-slate-800'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfg.bgGlassCards}
                      onChange={(e) => updateCfg({ bgGlassCards: e.target.checked })}
                      className="rounded accent-sky-600"
                    />
                    Thẻ kính mờ (Glassmorphism)
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* PART B: Companion / Idol Widget + Voice Clips */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-white flex items-center gap-1.5">
                <Heart className="w-4 h-4 text-rose-400" />
                2. Nhân vật đồng hành &amp; Voice (.mp3 / .m4a)
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.companionEnabled}
                  onChange={(e) => updateCfg({ companionEnabled: e.target.checked })}
                  className="rounded accent-sky-600"
                />
                {cfg.companionEnabled ? 'Đang hiện trên Hôm nay' : 'Đang tắt'}
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {avatarPreviewUrl ? (
                <img
                  src={avatarPreviewUrl}
                  alt="Avatar nhân vật"
                  className="w-12 h-12 rounded-2xl object-cover object-top ring-2 ring-sky-500/40 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-dashed border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                  <Heart className="w-5 h-5" />
                </div>
              )}

              <div className="flex-1 min-w-[160px]">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Tên nhân vật / Idol
                </label>
                <input
                  type="text"
                  value={cfg.companionName}
                  onChange={(e) => updateCfg({ companionName: e.target.value })}
                  placeholder="VD: Hanni, Gojo, Người yêu..."
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500"
                />
              </div>

              <div className="w-full sm:w-auto flex flex-wrap items-center gap-1.5 pt-0 sm:pt-5">
                <label className="relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {avatarMedia ? 'Đổi ảnh' : 'Avatar'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleImageUpload('companion_avatar', e)}
                    className="sr-only"
                  />
                </label>
                {avatarMedia && (
                  <>
                    <button
                      type="button"
                      onClick={handleOpenRecropAvatar}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 text-[11px] font-medium cursor-pointer"
                    >
                      <Crop className="w-3.5 h-3.5" />
                      Chỉnh khung
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setAvatarMedia(null);
                        setAvatarRawMedia(null);
                        setAvatarPreviewUrl(null);
                        updateCfg({ avatarVersion: Date.now() });
                        await Promise.allSettled([
                          deleteLocalMedia('companion_avatar'),
                          deleteLocalMedia('companion_avatar_raw'),
                        ]);
                      }}
                      title="Xóa avatar"
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Câu nhắc deadline / cổ vũ
                </label>
                <input
                  type="text"
                  value={cfg.remindQuote}
                  onChange={(e) => updateCfg({ remindQuote: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Câu khen khi hoàn thành việc / tan học
                </label>
                <input
                  type="text"
                  value={cfg.doneQuote}
                  onChange={(e) => updateCfg({ doneQuote: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                />
              </div>
            </div>

            {/* Audio Voice Uploads (.mp3 / .m4a / .wav) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {(
                [
                  ['voice_remind', 'Voice nhắc nhở / cổ vũ', voiceRemindMedia],
                  ['voice_done', 'Voice khen khi tick xong Task', voiceDoneMedia],
                ] as const
              ).map(([key, label, media]) => (
                <div
                  key={key}
                  className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-200 flex items-center gap-1.5 text-[11px]">
                      <Music className="w-3.5 h-3.5 text-indigo-400" />
                      {label}
                    </span>
                    {media && (
                      <button
                        type="button"
                        onClick={() => void deleteLocalMedia(key)}
                        className="text-slate-500 hover:text-rose-400 cursor-pointer"
                        title="Xóa file âm thanh"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {media ? media.name : 'Chưa tải file (.mp3, .m4a, .wav ≤ 5MB)'}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium cursor-pointer">
                      <Upload className="w-3 h-3" />
                      {media ? 'Đổi file' : 'Tải âm thanh'}
                      <input
                        type="file"
                        accept="audio/*,.mp3,.m4a,.wav,.ogg"
                        onChange={(e) => void handleAudioUpload(key, e)}
                        className="sr-only"
                      />
                    </label>
                    {media && (
                      <button
                        type="button"
                        onClick={() => void handlePlaySample(key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        {playingKey === key ? (
                          <Square className="w-3 h-3" />
                        ) : (
                          <Play className="w-3 h-3" />
                        )}
                        {playingKey === key ? 'Dừng' : 'Nghe thử'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.autoPlayDoneVoice}
                onChange={(e) => updateCfg({ autoPlayDoneVoice: e.target.checked })}
                className="rounded accent-sky-600"
              />
              Tự phát Voice khen ngợi khi đánh dấu hoàn thành Task (100%)
            </label>

            {/* Optional Push Notification personalization (Android/Desktop image + Persona prefix) */}
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg.personalizePush}
                  onChange={(e) => updateCfg({ personalizePush: e.target.checked })}
                  className="rounded accent-sky-600"
                />
                Gắn tên nhân vật &amp; ảnh vào thanh Thông báo Push (khi bật)
              </label>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Link ảnh hiện trên thanh Thông báo Android / Chrome (tùy chọn, https://...)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={cfg.notificationImageUrl}
                    onChange={(e) => updateCfg({ notificationImageUrl: e.target.value })}
                    placeholder="https://... (dán link ảnh trực tiếp để hiện khi kéo thanh Thông báo)"
                    className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500"
                  />
                  {hasSignedInUser && (
                    <button
                      type="button"
                      disabled={testingPush}
                      onClick={() => void handleTestPersonalizedPush()}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      {testingPush ? 'Đang gửi...' : 'Thử Push Idol'}
                    </button>
                  )}
                </div>
                <p className="text-[10.5px] text-slate-500 mt-1.5 leading-relaxed">
                  • <strong>Android:</strong> Hiện ảnh lớn trên thanh Thông báo; muốn kêu đúng file voice <code>.mp3</code> khi khóa màn hình, vào <em>Cài đặt điện thoại → Ứng dụng → OUMate → Thông báo → Âm thanh</em> rồi chọn file <code>.mp3</code> trong máy.
                  <br />• <strong>iPhone:</strong> Do giới hạn iOS Web Push không đổi được icon/chuông ngoài màn hình khóa, app sẽ giữ tên nhân vật trên tiêu đề và phát voice ngay khi bạn thao tác trong app.
                </p>
              </div>
            </div>
          </div>

          {statusMsg && (
            <p
              className={`text-xs p-2.5 rounded-xl border ${
                statusMsg.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {statusMsg.text}
            </p>
          )}

          {(bgMedia || avatarMedia || voiceRemindMedia || voiceDoneMedia || cfg.bgEnabled || cfg.companionEnabled) && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleResetAll()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xóa toàn bộ ảnh/voice &amp; về mặc định
              </button>
            </div>
          )}
        </div>
      )}

      <AvatarCropModal
        open={Boolean(cropSource)}
        imageUrl={cropSource?.url ?? null}
        fileName={cropSource?.fileName}
        onClose={closeCropModal}
        onConfirm={handleConfirmAvatarCrop}
      />
    </section>
  );
}
