import { describe, expect, it } from 'vitest';
import { formatCountdown, getDueReminders } from '../src/lib/reminderLogic';
import type { TaskItem } from '../src/types/models';

function makeTask(overrides: Partial<TaskItem> = {}): TaskItem {
  return {
    id: 'task-1',
    title: 'Nộp bài tập LMS',
    source: 'lms',
    status: 'todo',
    progress: 0,
    priority: 'high',
    dueAt: '2026-12-10T12:00:00+07:00',
    reminderOffsets: [1440, 360, 120, 30],
    sentReminders: [],
    updatedAt: '2026-12-10T00:00:00Z',
    ...overrides,
  };
}

describe('reminderLogic', () => {
  it('triggers crossed thresholds once and skips already sent reminders', () => {
    const now = new Date('2026-12-10T10:30:00+07:00'); // 90 minutes before due
    const task = makeTask({ sentReminders: [1440, 360] });

    const due = getDueReminders(task, now);
    expect(due).toEqual([120]); // 120m crossed & unsent; 30m not yet crossed
  });

  it('stops all reminders immediately when task is marked done', () => {
    const now = new Date('2026-12-10T11:45:00+07:00'); // 15 minutes left
    const doneTask = makeTask({ status: 'done', progress: 100 });
    expect(getDueReminders(doneTask, now)).toEqual([]);
  });

  it('ignores stale deadlines more than 60 minutes past due', () => {
    const now = new Date('2026-12-10T14:00:00+07:00'); // 2h overdue
    expect(getDueReminders(makeTask(), now)).toEqual([]);
  });

  it('formats Vietnamese countdowns with accurate urgency tiers', () => {
    const now = new Date('2026-12-10T10:00:00+07:00');

    expect(formatCountdown('2026-12-10T09:30:00+07:00', now)).toMatchObject({
      label: 'Quá hạn 30 phút',
      urgency: 'overdue',
    });

    expect(formatCountdown('2026-12-10T10:45:00+07:00', now)).toMatchObject({
      label: 'Còn 45 phút',
      urgency: 'critical',
    });

    expect(formatCountdown('2026-12-11T10:00:00+07:00', now)).toMatchObject({
      label: 'Còn 1 ngày',
      urgency: 'soon',
    });
  });
});
