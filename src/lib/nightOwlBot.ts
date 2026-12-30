import type { ClassSession } from '../types/models';
import { formatTimeHHMM, toLocalDateKey } from './dateUtils';

export type NightOwlPhase = 'late_evening' | 'after_midnight' | 'deep_night';

export interface NightOwlPrompt {
  active: boolean;
  nightKey: string;
  phase: NightOwlPhase;
  badge: string;
  headline: string;
  message: string;
  dismissLabel: string;
  earlyClassTime: string | null;
}

const DISMISSED_KEY = 'ou-track-night-owl-dismissed-v1';

/**
 * Returns the logical night key (YYYY-MM-DD of the evening that started the night)
 * so dismissing at 23:30 stays dismissed through 04:30 the next morning.
 */
export function getLogicalNightKey(now: Date): string {
  const shifted = new Date(now.getTime());
  if (shifted.getHours() < 5) {
    shifted.setDate(shifted.getDate() - 1);
  }
  return toLocalDateKey(shifted);
}

/**
 * Checks whether local time is in the late-night reminder window (23:00 – 04:30).
 */
export function isLateNightWindow(now: Date): boolean {
  const h = now.getHours();
  const m = now.getMinutes();
  return h >= 23 || h < 4 || (h === 4 && m <= 30);
}

function findNextMorningEarlyClassTime(
  now: Date,
  sessions: ClassSession[],
): string | null {
  // If 23:00–23:59 -> check tomorrow morning; if 00:00–04:30 -> check THIS morning!
  const targetDay = new Date(now.getTime());
  if (targetDay.getHours() >= 23) {
    targetDay.setDate(targetDay.getDate() + 1);
  }
  const targetKey = toLocalDateKey(targetDay);

  const morningSessions = sessions
    .filter((s) => !s.deletedAt && s.date === targetKey)
    .map((s) => ({
      time: formatTimeHHMM(s.startAt),
      startMs: Date.parse(s.startAt),
    }))
    .filter((item) => {
      if (!Number.isFinite(item.startMs)) return false;
      const d = new Date(item.startMs);
      const mins = d.getHours() * 60 + d.getMinutes();
      return mins >= 6 * 60 && mins <= 9 * 60 + 45;
    })
    .sort((a, b) => a.startMs - b.startMs);

  return morningSessions[0]?.time ?? null;
}

export function resolveNightOwlPrompt(
  now: Date = new Date(),
  sessions: ClassSession[] = [],
): NightOwlPrompt | null {
  if (!isLateNightWindow(now)) return null;

  const h = now.getHours();
  const nightKey = getLogicalNightKey(now);
  const earlyClassTime = findNextMorningEarlyClassTime(now, sessions);

  if (h >= 23) {
    return {
      active: true,
      nightKey,
      phase: 'late_evening',
      badge: 'Nhắc ngủ sớm',
      headline: 'Bạn chưa ngủ hả?',
      message: earlyClassTime
        ? `Sáng mai có tiết lúc ${earlyClassTime} đó! Cất máy đi ngủ sớm lấy sức nha.`
        : 'Trễ rồi đó, nhớ nghỉ mắt rồi đi ngủ sớm cho khỏe nha!',
      dismissLabel: 'Ok, sắp ngủ liền!',
      earlyClassTime,
    };
  }

  if (h < 2) {
    return {
      active: true,
      nightKey,
      phase: 'after_midnight',
      badge: 'Quá nửa đêm rồi',
      headline: 'Chưa ngủ nữa hả bạn ơi?',
      message: earlyClassTime
        ? `Sáng mai học sớm lúc ${earlyClassTime} luôn đó! Ngủ liền kẻo sáng dậy không nổi nha.`
        : 'Quá nửa đêm rồi, bài vở mai tính tiếp — đi ngủ sớm giữ sức nhé!',
      dismissLabel: 'Đi ngủ ngay đây!',
      earlyClassTime,
    };
  }

  return {
    active: true,
    nightKey,
    phase: 'deep_night',
    badge: 'Khuya lắm rồi',
    headline: 'Ơ kìa, sao vẫn thức khuya vậy?',
    message: earlyClassTime
      ? `Còn vài tiếng nữa là tới tiết ${earlyClassTime} rồi đó! Chợp mắt liền nha bạn ơi.`
      : 'Khuya quá trời luôn rồi! OUMate canh lịch giùm bạn rồi, tắt máy đi ngủ sớm nhé!',
    dismissLabel: 'Tắt máy đi ngủ đây!',
    earlyClassTime,
  };
}

export function isNightOwlDismissedForNight(nightKey: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === nightKey;
  } catch {
    return false;
  }
}

export function dismissNightOwlForNight(nightKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISMISSED_KEY, nightKey);
  } catch {
    // Ignore storage quota issues
  }
}
