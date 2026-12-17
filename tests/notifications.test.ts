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
  });
});
