import { describe, expect, it } from 'vitest';
import {
  getLogicalNightKey,
  isLateNightWindow,
  resolveNightOwlPrompt,
} from '../src/lib/nightOwlBot';
import type { ClassSession } from '../src/types/models';

const sampleMorningSession: ClassSession = {
  id: 'sess-early-1',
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

describe('nightOwlBot (Cute Late-Night Sleep Reminder Mini-Bot)', () => {
  it('activates only between 23:00 and 04:30 local time', () => {
    expect(isLateNightWindow(new Date('2026-12-29T22:59:00+07:00'))).toBe(false);
    expect(isLateNightWindow(new Date('2026-12-29T23:00:00+07:00'))).toBe(true);
    expect(isLateNightWindow(new Date('2026-12-30T01:20:00+07:00'))).toBe(true);
    expect(isLateNightWindow(new Date('2026-12-30T04:30:00+07:00'))).toBe(true);
    expect(isLateNightWindow(new Date('2026-12-30T04:31:00+07:00'))).toBe(false);
    expect(isLateNightWindow(new Date('2026-12-30T09:00:00+07:00'))).toBe(false);
  });

  it('uses the same logical night key across midnight so dismissing at 23:30 stays dismissed at 01:30', () => {
    expect(getLogicalNightKey(new Date('2026-12-29T23:30:00+07:00'))).toBe('2026-12-29');
    expect(getLogicalNightKey(new Date('2026-12-30T01:30:00+07:00'))).toBe('2026-12-29');
    expect(getLogicalNightKey(new Date('2026-12-30T04:15:00+07:00'))).toBe('2026-12-29');
    // Next night gets a fresh key!
    expect(getLogicalNightKey(new Date('2026-12-30T23:10:00+07:00'))).toBe('2026-12-30');
  });

  it('adapts message by late-night phase and mentions early morning classes automatically', () => {
    // Daytime -> null
    expect(resolveNightOwlPrompt(new Date('2026-12-29T21:00:00+07:00'), [sampleMorningSession])).toBeNull();

    // 23:20 with 07:30 class tomorrow
    const lateWithClass = resolveNightOwlPrompt(
      new Date('2026-12-29T23:20:00+07:00'),
      [sampleMorningSession],
    );
    expect(lateWithClass?.phase).toBe('late_evening');
    expect(lateWithClass?.earlyClassTime).toBe('07:30');
    expect(lateWithClass?.message).toContain('07:30');

    // 01:10 after midnight with 07:30 class this same morning
    const afterMidnight = resolveNightOwlPrompt(
      new Date('2026-12-30T01:10:00+07:00'),
      [sampleMorningSession],
    );
    expect(afterMidnight?.phase).toBe('after_midnight');
    expect(afterMidnight?.earlyClassTime).toBe('07:30');
    expect(afterMidnight?.message).toContain('07:30');

    // 02:45 deep night without early class
    const deepNight = resolveNightOwlPrompt(
      new Date('2026-12-30T02:45:00+07:00'),
      [],
    );
    expect(deepNight?.phase).toBe('deep_night');
    expect(deepNight?.earlyClassTime).toBeNull();
    expect(deepNight?.message).toContain('ngủ sớm');
  });
});
