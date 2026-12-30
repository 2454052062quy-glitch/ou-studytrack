import type { ClassSession, TaskItem } from '../types/models';
import { formatTimeHHMM, toLocalDateKey } from './dateUtils';

export type MascotUMood =
  | 'rubbing'    // 22h–23h: dụi mắt, hơi buồn ngủ
  | 'yawning'    // 23h–0h: ngáp, ôm gối
  | 'nodding'    // 0h–1h: mắt lim dim, đầu gật gù
  | 'dozing'     // 1h–3h: ngủ gục, có chữ Zzz
  | 'blanket'    // Sau 3h (3h–5h): trùm chăn ngủ luôn
  | 'startled'   // Khi người dùng bấm vào: giật mình tỉnh dậy!
  | 'happy';     // Khi người dùng bấm "Ngủ đây" (chúc ngủ ngon)

export interface MascotUNightPrompt {
  active: boolean;
  nightKey: string;
  hour: number;
  mood: Exclude<MascotUMood, 'startled' | 'happy'>;
  message: string;
  startledMessage: string;
  hasPeriod1Tomorrow: boolean;
  hasUrgentDeadline: boolean;
  earlyClassTime: string | null;
}

const DISMISSED_KEY = 'ou-track-night-owl-dismissed-v1';
const SNOOZE_UNTIL_KEY = 'ou-track-night-owl-snooze-v1';
const ENABLED_KEY = 'ou-track-mascot-u-enabled-v1';
const ENABLED_EVENT = 'ou-mascot-u-enabled-change';

export function isMascotUEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(ENABLED_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setMascotUEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ENABLED_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent(ENABLED_EVENT, { detail: enabled }));
  } catch {
    // Ignore storage quota issues
  }
}

export function subscribeMascotUEnabled(cb: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb(isMascotUEnabled());
  window.addEventListener(ENABLED_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(ENABLED_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

/**
 * Logical night key (YYYY-MM-DD of the evening starting at 22:00) so dismissing
 * at 22:45 stays dismissed through 04:59 the next morning.
 */
export function getLogicalNightKey(now: Date): string {
  const shifted = new Date(now.getTime());
  if (shifted.getHours() < 5) {
    shifted.setDate(shifted.getDate() - 1);
  }
  return toLocalDateKey(shifted);
}

/**
 * Mascot Ú late-night schedule: 22:00 – 04:59 local time.
 */
export function isLateNightWindow(now: Date): boolean {
  const h = now.getHours();
  return h >= 22 || h < 5;
}

function inspectNextMorningClasses(
  now: Date,
  sessions: ClassSession[],
): { hasPeriod1: boolean; earlyClassTime: string | null } {
  const targetDay = new Date(now.getTime());
  if (targetDay.getHours() >= 22) {
    targetDay.setDate(targetDay.getDate() + 1);
  }
  const targetKey = toLocalDateKey(targetDay);

  const daySessions = sessions
    .filter((s) => !s.deletedAt && s.date === targetKey)
    .sort((a, b) => a.startPeriod - b.startPeriod || Date.parse(a.startAt) - Date.parse(b.startAt));

  if (daySessions.length === 0) {
    return { hasPeriod1: false, earlyClassTime: null };
  }

  const first = daySessions[0];
  const startMs = Date.parse(first.startAt);
  const startDate = Number.isFinite(startMs) ? new Date(startMs) : null;
  const startMins = startDate ? startDate.getHours() * 60 + startDate.getMinutes() : 999;

  const hasPeriod1 = first.startPeriod === 1 || (startMins >= 6 * 60 && startMins <= 7 * 60 + 45);
  const isEarlyMorning = startMins >= 6 * 60 && startMins <= 9 * 60 + 45;

  return {
    hasPeriod1,
    earlyClassTime: isEarlyMorning ? formatTimeHHMM(first.startAt) : null,
  };
}

function hasUpcomingDeadlineWithinHours(
  now: Date,
  tasks: TaskItem[],
  hours: number,
): boolean {
  const nowMs = now.getTime();
  const limitMs = nowMs + hours * 3_600_000;
  return tasks.some((t) => {
    if (t.deletedAt || t.status === 'done') return false;
    const dueMs = Date.parse(t.dueAt);
    return Number.isFinite(dueMs) && dueMs >= nowMs && dueMs <= limitMs;
  });
}

export function resolveMascotUNightPrompt(
  now: Date = new Date(),
  sessions: ClassSession[] = [],
  tasks: TaskItem[] = [],
): MascotUNightPrompt | null {
  if (!isLateNightWindow(now)) return null;

  const h = now.getHours();
  const nightKey = getLogicalNightKey(now);
  const { hasPeriod1, earlyClassTime } = inspectNextMorningClasses(now, sessions);
  const hasUrgentDeadline = hasUpcomingDeadlineWithinHours(now, tasks, 72);

  // 22h–23h: Dụi mắt, hơi buồn ngủ
  if (h === 22) {
    return {
      active: true,
      nightKey,
      hour: h,
      mood: 'rubbing',
      message: 'Hôm nay học tới đây được rồi đó, nghỉ ngơi xíu đi 🥱',
      startledMessage: 'Á giật mình! Đang dụi mắt cái chọc tui tỉnh luôn 😵‍💫',
      hasPeriod1Tomorrow: hasPeriod1,
      hasUrgentDeadline,
      earlyClassTime,
    };
  }

  // 23h–0h: Ngáp, ôm gối
  if (h === 23) {
    let message = 'Khuya rồi đó, Ú ôm gối đợi bạn đi ngủ nè 🥱';
    if (hasPeriod1) {
      message = 'Mai có tiết 1 mà giờ này còn thức hả?';
    } else if (earlyClassTime) {
      message = `Mai học lúc ${earlyClassTime} đó, tranh thủ ngủ sớm đi nha 🥱`;
    }
    return {
      active: true,
      nightKey,
      hour: h,
      mood: 'yawning',
      message,
      startledMessage: 'Ơ hết hồn! Đang ngáp ngủ ngon lành cái bị chọc 😆',
      hasPeriod1Tomorrow: hasPeriod1,
      hasUrgentDeadline,
      earlyClassTime,
    };
  }

  // 0h–1h: Mắt lim dim, đầu gật gù
  if (h === 0) {
    const message = hasPeriod1
      ? 'Qua ngày mới rồi đó, sáng nay có tiết 1 mà nay tính ngủ chưa?'
      : 'Qua ngày mới rồi đó, nay tính ngủ chưa?';
    return {
      active: true,
      nightKey,
      hour: h,
      mood: 'nodding',
      message,
      startledMessage: 'Hả gì vậy?! Tui đâu có ngủ gật đâu… chớp mắt xíu thôi 😳',
      hasPeriod1Tomorrow: hasPeriod1,
      hasUrgentDeadline,
      earlyClassTime,
    };
  }

  // 1h–2h: Ngủ gục, có chữ Zzz
  if (h === 1) {
    const message = hasUrgentDeadline
      ? 'Deadline dí bạn chứ có dí tui đâu mà tui phải thức theo 😭'
      : '1 giờ rồi đó! Không có deadline dí mà sao vẫn thức vậy 😭';
    return {
      active: true,
      nightKey,
      hour: h,
      mood: 'dozing',
      message,
      startledMessage: 'Áaaa hết hồn! Tưởng sắp trễ deadline chứ, đi ngủ đi 😭',
      hasPeriod1Tomorrow: hasPeriod1,
      hasUrgentDeadline,
      earlyClassTime,
    };
  }

  // 2h–3h: Ngủ gục sâu hơn
  if (h === 2) {
    return {
      active: true,
      nightKey,
      hour: h,
      mood: 'dozing',
      message: 'Thôi tui ngủ trước nha, bạn tự lo đi…',
      startledMessage: 'Hả hả?! Thức tới 2h sáng luôn rồi đó bạn ơi 😵‍💫',
      hasPeriod1Tomorrow: hasPeriod1,
      hasUrgentDeadline,
      earlyClassTime,
    };
  }

  // 3h–5h: Trùm chăn ngủ luôn =))))
  return {
    active: true,
    nightKey,
    hour: h,
    mood: 'blanket',
    message: '💤 Zzz…',
    startledMessage: 'Ơ… cho tui trùm chăn ngủ yên đi mà, bạn cũng ngủ lẹ đi 😵‍💫',
    hasPeriod1Tomorrow: hasPeriod1,
    hasUrgentDeadline,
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
    window.localStorage.removeItem(SNOOZE_UNTIL_KEY);
  } catch {
    // Ignore storage quota issues
  }
}

export function loadNightOwlSnoozeUntil(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(SNOOZE_UNTIL_KEY);
    if (!raw) return 0;
    const ms = Number(raw);
    return Number.isFinite(ms) ? ms : 0;
  } catch {
    return 0;
  }
}

export function saveNightOwlSnoozeUntil(wakeAtMs: number): void {
  if (typeof window === 'undefined') return;
  try {
    if (wakeAtMs <= 0) {
      window.localStorage.removeItem(SNOOZE_UNTIL_KEY);
    } else {
      window.localStorage.setItem(SNOOZE_UNTIL_KEY, String(Math.round(wakeAtMs)));
    }
  } catch {
    // Ignore storage quota issues
  }
}
