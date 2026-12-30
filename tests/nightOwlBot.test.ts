import { describe, expect, it } from 'vitest';
import {
  getLogicalNightKey,
  isLateNightWindow,
  isMascotUEnabled,
  loadNightOwlSnoozeUntil,
  resolveMascotUNightPrompt,
  saveNightOwlSnoozeUntil,
  setMascotUEnabled,
} from '../src/lib/nightOwlBot';
import type { ClassSession, TaskItem } from '../src/types/models';

const period1MorningSession: ClassSession = {
  id: 'sess-p1',
  semesterKey: '20261',
  courseCode: 'ITEC2303',
  courseName: 'Phân tích dữ liệu',
  groupCode: 'IM2402',
  credits: 3,
  className: 'DH24IM02',
  dayOfWeek: 4,
  startPeriod: 1,
  periodCount: 3,
  date: '2026-12-30',
  startAt: '2026-12-30T07:30:00+07:00',
  endAt: '2026-12-30T10:10:00+07:00',
  room: 'NB.A209',
  isOnline: false,
  lecturer: 'GV A',
  campusPreset: 'nha_be',
  gcalSyncStatus: 'pending',
  updatedAt: '2026-12-29T00:00:00Z',
  deletedAt: null,
};

const period4MorningSession: ClassSession = {
  ...period1MorningSession,
  id: 'sess-p4',
  startPeriod: 4,
  startAt: '2026-12-30T10:15:00+07:00',
  endAt: '2026-12-30T11:55:00+07:00',
};

const urgentTask: TaskItem = {
  id: 'task-urgent-1',
  title: 'Nộp báo cáo giữa kỳ',
  source: 'lms',
  status: 'todo',
  progress: 0,
  priority: 'high',
  dueAt: '2026-12-31T23:59:00+07:00',
  reminderOffsets: [1440],
  sentReminders: [],
  updatedAt: '2026-12-29T00:00:00Z',
  deletedAt: null,
};

describe('Mascot Ú (OUMate Cozy Late-Night Owl 22:00–05:00)', () => {
  it('activates only between 22:00 and 04:59 local time', () => {
    expect(isLateNightWindow(new Date('2026-12-29T21:59:00+07:00'))).toBe(false);
    expect(isLateNightWindow(new Date('2026-12-29T22:00:00+07:00'))).toBe(true);
    expect(isLateNightWindow(new Date('2026-12-30T01:20:00+07:00'))).toBe(true);
    expect(isLateNightWindow(new Date('2026-12-30T04:59:00+07:00'))).toBe(true);
    expect(isLateNightWindow(new Date('2026-12-30T05:00:00+07:00'))).toBe(false);
  });

  it('uses one consistent logical night key across midnight (22h through 4:59)', () => {
    expect(getLogicalNightKey(new Date('2026-12-29T22:15:00+07:00'))).toBe('2026-12-29');
    expect(getLogicalNightKey(new Date('2026-12-30T01:30:00+07:00'))).toBe('2026-12-29');
    expect(getLogicalNightKey(new Date('2026-12-30T04:45:00+07:00'))).toBe('2026-12-29');
    expect(getLogicalNightKey(new Date('2026-12-30T22:05:00+07:00'))).toBe('2026-12-30');
  });

  it('renders all 6 late-night moods and personalizes copy from real Period 1 TKB & deadlines', () => {
    // Daytime -> null
    expect(resolveMascotUNightPrompt(new Date('2026-12-29T19:00:00+07:00'))).toBeNull();

    // 22h -> rubbing eyes
    const h22 = resolveMascotUNightPrompt(new Date('2026-12-29T22:15:00+07:00'));
    expect(h22?.mood).toBe('rubbing');
    expect(h22?.message).toBe('Hôm nay học tới đây được rồi đó, nghỉ ngơi xíu đi 🥱');

    // 23h WITH Period 1 tomorrow -> exact Period 1 line!
    const h23WithP1 = resolveMascotUNightPrompt(
      new Date('2026-12-29T23:10:00+07:00'),
      [period1MorningSession],
    );
    expect(h23WithP1?.mood).toBe('yawning');
    expect(h23WithP1?.hasPeriod1Tomorrow).toBe(true);
    expect(h23WithP1?.message).toBe('Mai có tiết 1 mà giờ này còn thức hả?');

    // 23h WITHOUT Period 1 tomorrow -> MUST NOT falsely claim Period 1!
    const h23NoP1 = resolveMascotUNightPrompt(
      new Date('2026-12-29T23:10:00+07:00'),
      [period4MorningSession],
    );
    expect(h23NoP1?.mood).toBe('yawning');
    expect(h23NoP1?.hasPeriod1Tomorrow).toBe(false);
    expect(h23NoP1?.message).not.toContain('tiết 1');

    // 0h -> nodding off
    const h0 = resolveMascotUNightPrompt(new Date('2026-12-30T00:15:00+07:00'), []);
    expect(h0?.mood).toBe('nodding');
    expect(h0?.message).toBe('Qua ngày mới rồi đó, nay tính ngủ chưa?');

    // 1h WITH urgent deadline -> iconic student deadline line!
    const h1Deadline = resolveMascotUNightPrompt(
      new Date('2026-12-30T01:15:00+07:00'),
      [],
      [urgentTask],
    );
    expect(h1Deadline?.mood).toBe('dozing');
    expect(h1Deadline?.message).toBe(
      'Deadline dí bạn chứ có dí tui đâu mà tui phải thức theo 😭',
    );

    // 2h -> dozing
    const h2 = resolveMascotUNightPrompt(new Date('2026-12-30T02:20:00+07:00'), []);
    expect(h2?.mood).toBe('dozing');
    expect(h2?.message).toBe('Thôi tui ngủ trước nha, bạn tự lo đi…');

    // 3h+ -> blanket mode!
    const h3 = resolveMascotUNightPrompt(new Date('2026-12-30T03:40:00+07:00'), []);
    expect(h3?.mood).toBe('blanket');
    expect(h3?.message).toBe('💤 Zzz…');
  });

  it('persists enable/disable toggle and 5-minute snooze timestamp cleanly', () => {
    const store = new Map<string, string>();
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
      dispatchEvent: () => true,
    };
    expect(isMascotUEnabled()).toBe(true);
    setMascotUEnabled(false);
    expect(isMascotUEnabled()).toBe(false);
    setMascotUEnabled(true);
    expect(isMascotUEnabled()).toBe(true);

    expect(loadNightOwlSnoozeUntil()).toBe(0);
    const wakeAt = Date.now() + 5 * 60_000;
    saveNightOwlSnoozeUntil(wakeAt);
    expect(loadNightOwlSnoozeUntil()).toBe(wakeAt);
    saveNightOwlSnoozeUntil(0);
    expect(loadNightOwlSnoozeUntil()).toBe(0);
  });
});
