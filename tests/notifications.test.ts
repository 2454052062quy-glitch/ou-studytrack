import { describe, expect, it } from 'vitest';
import { buildInAppNotifications } from '../src/lib/notifications';
import type { ClassSession, TaskItem } from '../src/types/models';

describe('notifications (Notification Bell Aggregator)', () => {
  it('aggregates urgent deadlines and upcoming classes prioritized by urgency', () => {
    const now = new Date('2026-12-17T12:20:00+07:00');
    const tasks: TaskItem[] = [
      {
        id: 't1',
        title: 'Nộp bài tập Phân tích dữ liệu',
        courseCode: 'ITEC2303',
        source: 'lms',
        status: 'todo',
        progress: 20,
        priority: 'high',
        dueAt: '2026-12-17T14:00:00+07:00',
        reminderOffsets: [60],
        sentReminders: [],
        updatedAt: '2026-12-17T08:00:00Z',
      },
      {
        id: 't2',
        title: 'Đóng tiền trọ',
        courseCode: 'PERSONAL:Tài chính',
        source: 'manual',
        status: 'todo',
        progress: 0,
        priority: 'medium',
        dueAt: '2026-12-18T10:00:00+07:00',
        reminderOffsets: [120],
        sentReminders: [],
        updatedAt: '2026-12-17T08:00:00Z',
      },
    ];
    const sessions: ClassSession[] = [
      {
        id: 's1',
        semesterKey: '20261',
        courseCode: 'ITEC2303',
        courseName: 'Phân tích dữ liệu',
        groupCode: 'IM2402',
        credits: 3,
        className: 'DH24IM02',
        dayOfWeek: 5,
        startPeriod: 7,
        periodCount: 5,
        date: '2026-12-17',
        startAt: '2026-12-17T13:00:00+07:00',
        endAt: '2026-12-17T17:30:00+07:00',
        room: 'NB.A209',
        isOnline: false,
        lecturer: 'H.H.Thiên',
        campusPreset: 'nha_be',
        gcalSyncStatus: 'synced',
        updatedAt: '2026-12-17T00:00:00Z',
      },
    ];

    const list = buildInAppNotifications({
      tasks,
      sessions,
      weather: null,
      now,
    });

    expect(list.some((n) => n.category === 'class' && n.title.includes('Sắp vào lớp'))).toBe(true);
    expect(list.some((n) => n.category === 'deadline' && n.title.includes('Phân tích dữ liệu'))).toBe(true);
    expect(list.some((n) => n.category === 'deadline' && n.body.includes('Việc cá nhân • Tài chính'))).toBe(true);
    // Never show progress % text in notification bodies anymore
    expect(list.every((n) => !n.body.includes('Tiến độ'))).toBe(true);
  });

  it('deduplicates final exams against oumate-exam-* tasks and surfaces milestones within 7 days while hiding auto-passed events', () => {
    const now = new Date('2026-12-22T12:00:00+07:00');
    const list = buildInAppNotifications({
      now,
      sessions: [],
      weather: null,
      exams: [
        {
          id: 'exam-ITEC2303-2026-12-26-0800-01',
          examType: 'Thi kết thúc môn',
          courseCode: 'ITEC2303',
          courseName: 'Phân tích dữ liệu',
          groupCode: '01',
          examDate: '2026-12-26',
          startTime: '08:00',
          startAt: '2026-12-26T08:00:00+07:00',
          room: 'NB.B203',
          location: 'Nhà Bè',
          note: '',
          isBanned: false,
        },
      ],
      tasks: [
        // Matching exam task -> must NOT create a duplicate notification!
        {
          id: 't-exam-dup',
          externalId: 'oumate-exam-exam-ITEC2303-2026-12-26-0800-01',
          title: 'Thi Phân tích dữ liệu (NB.B203)',
          courseCode: 'ITEC2303',
          source: 'manual',
          status: 'todo',
          progress: 0,
          priority: 'high',
          dueAt: '2026-12-26T08:00:00+07:00',
          reminderOffsets: [10080, 4320, 1440, 120],
          sentReminders: [],
          updatedAt: '2026-12-22T08:00:00Z',
        },
        // Presentation 4 days away -> MUST appear within 7-day milestone lookahead!
        {
          id: 't-pres',
          title: '[THUYẾT TRÌNH] Hệ thống thông tin quản lý — Nhóm 4',
          courseCode: 'MISY3301',
          source: 'manual',
          status: 'todo',
          progress: 0,
          priority: 'high',
          dueAt: '2026-12-26T13:30:00+07:00',
          reminderOffsets: [4320, 1440, 120],
          sentReminders: [],
          updatedAt: '2026-12-22T08:00:00Z',
        },
        // Midterm that already happened 4 hours ago -> auto-passed, must NOT spam Bell!
        {
          id: 't-past-midterm',
          title: '[KIỂM TRA] Pháp luật đại cương',
          courseCode: 'GLAW1315',
          source: 'manual',
          status: 'todo',
          progress: 0,
          priority: 'high',
          dueAt: '2026-12-22T08:00:00+07:00',
          reminderOffsets: [1440],
          sentReminders: [],
          updatedAt: '2026-12-20T08:00:00Z',
        },
      ],
    });

    const examItems = list.filter((n) => n.title.includes('Phân tích dữ liệu'));
    expect(examItems).toHaveLength(1);
    expect(examItems[0].highlightKind).toBe('final_exam');
    expect(examItems[0].actionTab).toBe('schedule');
    expect(examItems[0].actionSubTab).toBe('exams');

    const presItem = list.find((n) => n.highlightKind === 'presentation');
    expect(presItem).toBeDefined();
    expect(presItem?.title).toBe('Hệ thống thông tin quản lý — Nhóm 4');

    expect(list.some((n) => n.title.includes('Pháp luật đại cương'))).toBe(false);
  });

  it('surfaces a post-exam congratulations notification linking directly to the GPA Simulator after a final exam finishes today', () => {
    const now = new Date('2026-12-27T18:00:00+07:00');
    const list = buildInAppNotifications({
      now,
      sessions: [],
      weather: null,
      exams: [
        {
          id: 'exam-MISY3301-2026-12-27-1520-01',
          examType: 'Thi kết thúc môn',
          courseCode: 'MISY3301',
          courseName: 'Hệ thống thông tin quản lý',
          groupCode: '01',
          examDate: '2026-12-27',
          startTime: '15:20',
          startAt: '2026-12-27T15:20:00+07:00',
          room: 'NB.C203',
          location: 'Nhà Bè',
          note: '',
          isBanned: false,
        },
      ],
      tasks: [],
    });

    const postItem = list.find((n) => n.id.startsWith('post-exam-'));
    expect(postItem).toBeDefined();
    expect(postItem?.title).toContain('Hệ thống thông tin quản lý');
    expect(postItem?.body).toContain('Giả lập điểm');
    expect(postItem?.actionTab).toBe('grades');
    expect(postItem?.actionSubTab).toBe('simulator');
    expect(postItem?.actionLabel).toBe('Mở Giả lập điểm');
  });

  it('omits the evening briefing notification after 17:00 for brand-new users with no timetable, tasks, or exams', () => {
    const monEvening = new Date('2026-12-28T17:20:00+07:00');
    const list = buildInAppNotifications({
      now: monEvening,
      sessions: [],
      exams: [],
      tasks: [],
      weather: null,
    });

    expect(list).toHaveLength(0);
    expect(list.some((n) => n.id.startsWith('evening-'))).toBe(false);
    expect(list.some((n) => n.title.includes('Trống lịch học'))).toBe(false);
  });
});
