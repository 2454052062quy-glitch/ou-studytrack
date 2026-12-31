import { describe, expect, it } from 'vitest';
import { buildEveningReport } from '../src/lib/eveningReport';
import type { ClassSession, TaskItem } from '../src/types/models';

describe('eveningReport (Daily Evening Briefing Builder)', () => {
  const baseNow = new Date(2026, 11, 10, 21, 0, 0); // Thu 10/12/2026 21:00 local

  const sampleTasks: TaskItem[] = [
    {
      id: 't1',
      title: 'Nộp bài Lab 3 CSDL',
      description: '',
      courseCode: 'ITEC4402',
      source: 'lms',
      status: 'done',
      progress: 100,
      priority: 'high',
      dueAt: new Date(2026, 11, 10, 23, 59, 0).toISOString(),
      reminderOffsets: [1440],
      sentReminders: [],
      updatedAt: new Date(2026, 11, 10, 15, 30, 0).toISOString(), // Done today!
      deletedAt: null,
    },
    {
      id: 't2',
      title: 'Bài tuần trước',
      description: '',
      courseCode: 'GLAW1315',
      source: 'lms',
      status: 'done',
      progress: 100,
      priority: 'medium',
      dueAt: new Date(2026, 11, 5, 23, 59, 0).toISOString(),
      reminderOffsets: [],
      sentReminders: [],
      updatedAt: new Date(2026, 11, 5, 19, 0, 0).toISOString(), // Done 5 days ago -> excluded
      deletedAt: null,
    },
    {
      id: 't3',
      title: 'Quiz Chương 4 Phân tích dữ liệu',
      description: '',
      courseCode: 'ITEC2303',
      source: 'lms',
      status: 'todo',
      progress: 0,
      priority: 'high',
      dueAt: new Date(2026, 11, 11, 22, 0, 0).toISOString(), // Due tomorrow!
      reminderOffsets: [1440],
      sentReminders: [],
      updatedAt: new Date(2026, 11, 9, 10, 0, 0).toISOString(),
      deletedAt: null,
    },
  ];

  const sampleSessions: ClassSession[] = [
    {
      id: 's1',
      semesterKey: '20261',
      courseCode: 'ITEC2303',
      courseName: 'Phân tích dữ liệu',
      groupCode: 'IM2402-01',
      credits: 3,
      className: 'DH24IM02',
      dayOfWeek: 6,
      startPeriod: 1,
      periodCount: 5,
      date: '2026-12-11', // Tomorrow (Friday 11/12)
      startAt: new Date(2026, 11, 11, 7, 30, 0).toISOString(),
      endAt: new Date(2026, 11, 11, 11, 50, 0).toISOString(),
      room: 'NB.A209',
      isOnline: false,
      lecturer: 'H.H.Thiên',
      campusPreset: 'nha_be',
      gcalSyncStatus: 'synced',
      updatedAt: new Date().toISOString(),
      deletedAt: null,
    },
    {
      id: 's2',
      semesterKey: '20261',
      courseCode: 'ITEC2303',
      courseName: 'Phân tích dữ liệu',
      groupCode: 'IM2402-01',
      credits: 3,
      className: 'DH24IM02',
      dayOfWeek: 6,
      startPeriod: 7,
      periodCount: 5,
      date: '2026-12-11',
      startAt: new Date(2026, 11, 11, 13, 0, 0).toISOString(),
      endAt: new Date(2026, 11, 11, 17, 30, 0).toISOString(),
      room: 'NB.PMA408',
      isOnline: false,
      lecturer: 'H.H.Thiên',
      campusPreset: 'nha_be',
      gcalSyncStatus: 'synced',
      updatedAt: new Date().toISOString(),
      deletedAt: null,
    },
  ];

  it('includes tasks completed today, tomorrow classes, and tomorrow deadlines', () => {
    const report = buildEveningReport(sampleTasks, sampleSessions, baseNow);
    expect(report.todayKey).toBe('2026-12-10');
    expect(report.tomorrowKey).toBe('2026-12-11');
    expect(report.tomorrowWeekdayLabel).toBe('Thứ 6');
    expect(report.doneToday).toHaveLength(1);
    expect(report.doneToday[0].title).toBe('Nộp bài Lab 3 CSDL');
    expect(report.tomorrowClasses).toHaveLength(2);
    expect(report.tomorrowDeadlines).toHaveLength(1);

    expect(report.pushTitle).toContain('Thứ 6');
    expect(report.pushTitle).toContain('2 buổi học');
    expect(report.pushBody).toContain('Hôm nay đã xong 1 việc: Nộp bài Lab 3 CSDL');
    expect(report.pushBody).toContain('07:30 Phân tích dữ liệu (NB.A209)');
    expect(report.pushBody).toContain('13:00 Phân tích dữ liệu (NB.PMA408)');
    expect(report.pushBody).toContain('Quiz Chương 4 Phân tích dữ liệu');
  });

  it('omits completed-today line cleanly when nothing was completed today and day off tomorrow (with imported schedule)', () => {
    const otherDaySession: ClassSession = {
      ...sampleSessions[0],
      id: 's-other',
      date: '2026-12-08', // Imported TKB exists, just no classes tomorrow (2026-12-11)
    };
    const report = buildEveningReport([], [otherDaySession], baseNow);
    expect(report.hasImportedSchedule).toBe(true);
    expect(report.doneToday).toHaveLength(0);
    expect(report.tomorrowClasses).toHaveLength(0);
    expect(report.pushTitle).toContain('Trống lịch học');
    expect(report.pushBody).not.toContain('Hôm nay đã xong');
    expect(report.pushBody).toContain('Không có tiết học');

    // Never include tomorrow weather line when tomorrow has no in-person classes or exams
    const reportWithWeather = buildEveningReport(
      [],
      [otherDaySession],
      baseNow,
      'CS Nhà Bè (22–31°C): Sáng sớm hơi mát, nên mang thêm áo khoác nhẹ.',
    );
    expect(reportWithWeather.tomorrowWeatherLine).toBeUndefined();
    expect(reportWithWeather.pushBody).not.toContain('Thời tiết ngày mai');

    // Include tomorrow weather line when tomorrow DOES have an in-person class
    const reportWithClass = buildEveningReport(
      [],
      sampleSessions,
      baseNow,
      'CS Nhà Bè (22–31°C): Sáng sớm hơi mát, nên mang thêm áo khoác nhẹ.',
    );
    expect(reportWithClass.tomorrowWeatherLine).toContain('áo khoác nhẹ');
    expect(reportWithClass.pushBody).toContain('Thời tiết ngày mai');
  });

  it('never claims "Trống lịch học" or "Không có tiết học" for brand-new users who have not imported a timetable', () => {
    const report = buildEveningReport([], [], baseNow);
    expect(report.hasImportedSchedule).toBe(false);
    expect(report.pushTitle).toBe('📋 Chưa nhập thời khóa biểu');
    expect(report.pushTitle).not.toContain('Trống lịch');
    expect(report.pushBody).toContain('chưa nhập thời khóa biểu');
    expect(report.pushBody).not.toContain('Không có tiết học');
    expect(report.emailHtml).toContain('chưa nhập thời khóa biểu');
    expect(report.emailHtml).not.toContain('Ngày mai trống lịch học');

    // Even on Friday night, never send a fake "Chúc cuối tuần vui!" without an imported timetable
    const friNight = new Date(2026, 11, 11, 21, 0, 0);
    const friReport = buildEveningReport([], [], friNight);
    expect(friReport.pushTitle).toBe('📋 Chưa nhập thời khóa biểu');
    expect(friReport.pushBody).not.toContain('Cuối tuần rồi');
  });

  it('prioritizes tomorrow final exam instead of sending a chill weekend greeting on Saturday night', () => {
    const satNight = new Date(2026, 11, 26, 21, 0, 0); // Sat 26/12/2026 21:00
    const sundayExam: TaskItem = {
      id: 'ex-1',
      externalId: 'oumate-exam-MISY3301',
      title: 'Thi Hệ thống thông tin quản lý (NB.C203)',
      description: 'Thi kết thúc môn',
      courseCode: 'MISY3301',
      source: 'manual',
      status: 'todo',
      progress: 0,
      priority: 'high',
      dueAt: new Date(2026, 11, 27, 15, 20, 0).toISOString(), // Sunday 27/12 15:20
      reminderOffsets: [10080, 4320, 1440, 120],
      sentReminders: [],
      updatedAt: new Date(2026, 11, 20, 10, 0, 0).toISOString(),
      deletedAt: null,
    };

    const report = buildEveningReport([sundayExam], [], satNight);
    expect(report.pushTitle).toBe('🎓 Mai thi • MISY3301');
    expect(report.pushTitle).not.toContain('chill');
    expect(report.pushBody).toContain('🎓 Lịch thi ngày mai (27/12): 15:20 Hệ thống thông tin quản lý (NB.C203)');
    expect(report.pushBody).not.toContain('Chủ Nhật thật bình yên');
    expect(report.pushBody).toContain('Chúc bạn mai thi thật tốt');
  });
});
