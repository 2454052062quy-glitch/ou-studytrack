import { describe, expect, it } from 'vitest';
import { analyzeTodaySchedule } from '../src/lib/dayStatus';
import type { ClassSession } from '../src/types/models';

function makeSession(date: string, startHHMM: string, endHHMM: string, id = 's1'): ClassSession {
  return {
    id,
    semesterKey: '20261',
    courseCode: 'ITEC2303',
    courseName: 'Phân tích dữ liệu',
    groupCode: 'IM2402',
    credits: 3,
    className: 'DH24IM02',
    dayOfWeek: 5,
    startPeriod: 7,
    periodCount: 5,
    date,
    startAt: `${date}T${startHHMM}:00+07:00`,
    endAt: `${date}T${endHHMM}:00+07:00`,
    room: 'NB.PMA408',
    isOnline: false,
    lecturer: 'H.H.Thiên',
    campusPreset: 'nha_be',
    gcalSyncStatus: 'synced',
    updatedAt: `${date}T00:00:00+07:00`,
    deletedAt: null,
  };
}

describe('dayStatus (End-of-day completion & Weekend greetings)', () => {
  it('shows completion rest card once all today classes pass their end time (e.g. past 17:30)', () => {
    const sessions = [
      makeSession('2026-12-10', '07:30', '11:50', 's1'),
      makeSession('2026-12-10', '13:00', '17:30', 's2'),
    ];
    // Thursday Dec 10, 2026 at 18:00 GMT+7 -> both sessions finished
    const res = analyzeTodaySchedule(sessions, new Date('2026-12-10T18:00:00+07:00'), 0, true);
    expect(res.allFinished).toBe(true);
    expect(res.finishedCount).toBe(2);
    expect(res.lastEndTimeLabel).toBe('17:30');
    expect(res.moodCard?.variant).toBe('done');
    expect(res.moodCard?.headline).toContain('hoàn thành xong buổi học hôm nay');
    expect(res.moodCard?.subline).toContain('17:30');
    expect(res.moodCard?.subline).toContain('ăn tối ngon miệng');

    // Midday (12:30) after morning-only class -> must greet lunch, NEVER dinner!
    const morningOnly = [makeSession('2026-12-10', '07:30', '11:50', 's-am')];
    const midday = analyzeTodaySchedule(
      morningOnly,
      new Date('2026-12-10T12:30:00+07:00'),
      0,
      true,
    );
    expect(midday.allFinished).toBe(true);
    expect(midday.moodCard?.headline).toContain('nghỉ trưa');
    expect(midday.moodCard?.subline).toContain('ăn trưa ngon miệng');
    expect(midday.moodCard?.subline).not.toContain('ăn tối');

    // Afternoon (15:30) -> afternoon greeting
    const afternoon = analyzeTodaySchedule(
      morningOnly,
      new Date('2026-12-10T15:30:00+07:00'),
      0,
      true,
    );
    expect(afternoon.moodCard?.subline).toContain('buổi chiều');
    expect(afternoon.moodCard?.subline).not.toContain('ăn tối');
  });

  it('tracks live ongoing & mid-day mixed sessions before the last class ends', () => {
    const sessions = [
      makeSession('2026-12-10', '07:30', '11:50', 's1'),
      makeSession('2026-12-10', '13:00', '17:30', 's2'),
    ];
    // 14:00 -> morning finished, afternoon ongoing
    const res = analyzeTodaySchedule(sessions, new Date('2026-12-10T14:00:00+07:00'), 1, true);
    expect(res.allFinished).toBe(false);
    expect(res.finishedCount).toBe(1);
    expect(res.ongoingCount).toBe(1);
    expect(res.items[0].status).toBe('finished');
    expect(res.items[1].status).toBe('ongoing');
    expect(res.moodCard).toBeNull();
  });

  it('celebrates weekend on Friday evening after classes and shows friendly check-ins on Sat/Sun', () => {
    const friSessions = [makeSession('2026-12-11', '13:00', '17:30', 's-fri')];
    const friEvening = analyzeTodaySchedule(
      friSessions,
      new Date('2026-12-11T19:00:00+07:00'),
      0,
      true,
    );
    expect(friEvening.allFinished).toBe(true);
    expect(friEvening.isFridayEveningDone).toBe(true);
    expect(friEvening.moodCard?.variant).toBe('weekend');
    expect(friEvening.moodCard?.headline).toContain('cuối tuần rồi');

    const saturday = analyzeTodaySchedule([], new Date('2026-12-12T10:00:00+07:00'), 0, true);
    expect(saturday.isWeekend).toBe(true);
    expect(saturday.moodCard?.variant).toBe('weekend');
    expect(saturday.moodCard?.badge).toContain('Thứ 7');

    const sunday = analyzeTodaySchedule([], new Date('2026-12-13T10:00:00+07:00'), 0, true);
    expect(sunday.isWeekend).toBe(true);
    expect(sunday.moodCard?.variant).toBe('weekend');
    expect(sunday.moodCard?.badge).toContain('Chủ Nhật');
  });

  it('suppresses contradictory weekend/free chill moodCard on exam days (upcoming or finished)', () => {
    // Sunday Dec 27, 2026 — student just finished a final exam today
    const afterExam = analyzeTodaySchedule(
      [],
      new Date('2026-12-27T23:05:00+07:00'),
      0,
      true,
      'finished',
    );
    expect(afterExam.moodCard).toBeNull();
    expect(afterExam.kpiSubtext).toBe('đã thi xong hôm nay');

    // Sunday Dec 27, 2026 — student has an upcoming final exam later today
    const beforeExam = analyzeTodaySchedule(
      [],
      new Date('2026-12-27T10:00:00+07:00'),
      0,
      true,
      'upcoming',
    );
    expect(beforeExam.moodCard).toBeNull();
    expect(beforeExam.kpiSubtext).toBe('hôm nay có lịch thi');
  });

  it('never shows "trống lịch" or "cuối tuần nghỉ ngơi" when no timetable has been imported yet', () => {
    // Monday morning with no imported TKB
    const mon = analyzeTodaySchedule([], new Date('2026-12-28T09:00:00+07:00'), 0, false);
    expect(mon.moodCard).toBeNull();
    expect(mon.kpiSubtext).toBe('chưa nhập TKB');

    // Saturday with no imported TKB
    const sat = analyzeTodaySchedule([], new Date('2026-12-26T10:00:00+07:00'), 0, false);
    expect(sat.moodCard).toBeNull();
    expect(sat.kpiSubtext).toBe('chưa nhập TKB');
  });

  it('adapts free-day greetings by time of day, upcoming Countdown/holidays, and tomorrow exam without em-dashes', () => {
    // Normal weekday across 5 time-of-day periods (Wednesday Nov 4, 2026 — non-holiday)
    const morning = analyzeTodaySchedule([], new Date('2026-11-04T08:00:00+07:00'), 0, true);
    const noon = analyzeTodaySchedule([], new Date('2026-11-04T12:15:00+07:00'), 0, true);
    const afternoon = analyzeTodaySchedule([], new Date('2026-11-04T15:30:00+07:00'), 0, true);
    const evening = analyzeTodaySchedule([], new Date('2026-11-04T19:45:00+07:00'), 0, true);
    const late = analyzeTodaySchedule([], new Date('2026-11-04T23:10:00+07:00'), 0, true);

    expect(morning.moodCard?.badge).toContain('sáng');
    expect(noon.moodCard?.badge).toContain('trưa');
    expect(afternoon.moodCard?.badge).toContain('chiều');
    expect(evening.moodCard?.badge).toContain('tối');
    expect(late.moodCard?.badge).toContain('Khuya');

    // Dec 30 evening -> tomorrow is Countdown!
    const dec30Eve = analyzeTodaySchedule([], new Date('2026-12-30T20:30:00+07:00'), 0, true);
    expect(dec30Eve.moodCard?.badge).toContain('Countdown');
    expect(dec30Eve.moodCard?.headline).toContain('Countdown');
    expect(dec30Eve.moodCard?.headline).toContain('2027');

    // Dec 31 afternoon -> Countdown tonight!
    const dec31 = analyzeTodaySchedule([], new Date('2026-12-31T15:00:00+07:00'), 0, true);
    expect(dec31.moodCard?.badge).toContain('Countdown');
    expect(dec31.moodCard?.headline).toContain('Countdown');

    // Tomorrow final exam takes priority on a free day!
    const beforeTomorrowExam = analyzeTodaySchedule(
      [],
      new Date('2026-12-30T20:30:00+07:00'),
      0,
      true,
      'none',
      { tomorrowExam: { courseName: 'Hệ thống thông tin quản lý', startTime: '15:20' } },
    );
    expect(beforeTomorrowExam.moodCard?.badge).toBe('Chuẩn bị thi ngày mai');
    expect(beforeTomorrowExam.moodCard?.headline).toContain('Hệ thống thông tin quản lý');
    expect(beforeTomorrowExam.moodCard?.headline).toContain('15:20');

    // Zero em-dashes in any generated mood card copy!
    for (const r of [morning, noon, afternoon, evening, late, dec30Eve, dec31, beforeTomorrowExam]) {
      expect(r.moodCard?.badge).not.toContain('—');
      expect(r.moodCard?.headline).not.toContain('—');
      expect(r.moodCard?.subline).not.toContain('—');
    }
  });
});
