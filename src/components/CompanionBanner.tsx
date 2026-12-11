import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Heart, Square, Volume2 } from 'lucide-react';
import { db } from '../db/localDb';
import {
  loadPersonalizationConfig,
  playLocalVoice,
  stopActiveVoice,
  subscribePersonalization,
  type PersonalizationConfig,
} from '../lib/personalization';

interface CompanionBannerProps {
  urgentCount: number;
  allClassesFinished: boolean;
  doneTodayCount: number;
}

export function CompanionBanner({
  urgentCount,
  allClassesFinished,
  doneTodayCount,
}: CompanionBannerProps) {
  const [cfg, setCfg] = useState<PersonalizationConfig>(() => loadPersonalizationConfig());
  const avatarMedia = useLiveQuery(() => db.localMedia.get('companion_avatar'), []);
  const remindMedia = useLiveQuery(() => db.localMedia.get('voice_remind'), []);
  const doneMedia = useLiveQuery(() => db.localMedia.get('voice_done'), []);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => subscribePersonalization((next) => setCfg(next)), []);

  useEffect(() => {
    if (!avatarMedia?.blob) {
      setAvatarUrl(null);
      return;
    }
    const url = URL.createObjectURL(avatarMedia.blob);
    setAvatarUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarMedia]);

  useEffect(() => () => stopActiveVoice(), []);

  if (!cfg.companionEnabled) return null;

  const isPraiseMood = urgentCount === 0 && (allClassesFinished || doneTodayCount > 0);
  const displayName = cfg.companionName || 'Bạn đồng hành';
  const quote = isPraiseMood ? cfg.doneQuote : cfg.remindQuote;
  const preferredVoice: 'voice_remind' | 'voice_done' | null = isPraiseMood
    ? doneMedia
      ? 'voice_done'
      : remindMedia
        ? 'voice_remind'
        : null
    : remindMedia
      ? 'voice_remind'
      : doneMedia
        ? 'voice_done'
        : null;

  const handleToggleVoice = async () => {
    if (playing) {
      stopActiveVoice();
      setPlaying(false);
      return;
    }
    if (!preferredVoice) return;
    setPlaying(true);
    const res = await playLocalVoice(preferredVoice, () => setPlaying(false));
    if (!res.ok) setPlaying(false);
  };

  return (
    <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={displayName}
            className="w-12 h-12 rounded-2xl object-cover object-top ring-2 ring-sky-500/40 shrink-0"
          />
        ) : (
          <div className="w-12 h-12 rounded-2xl bg-sky-500/15 text-sky-400 flex items-center justify-center ring-1 ring-sky-500/30 shrink-0">
            <Heart className="w-5 h-5" />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-bold text-white truncate">{displayName}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 font-semibold shrink-0">
              {urgentCount > 0 ? `${urgentCount} hạn gấp` : isPraiseMood ? 'Cổ vũ' : 'Nhắc nhẹ'}
            </span>
          </div>
          <p className="text-xs text-slate-300 mt-0.5 leading-snug">“{quote}”</p>
        </div>
      </div>

      {preferredVoice && (
        <button
          type="button"
          onClick={() => void handleToggleVoice()}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold shrink-0 transition cursor-pointer ${
            playing
              ? 'bg-rose-600 hover:bg-rose-500 text-white'
              : 'bg-sky-600 hover:bg-sky-500 text-white'
          }`}
        >
          {playing ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          <span>{playing ? 'Dừng' : 'Nghe voice'}</span>
        </button>
      )}
    </div>
  );
}
