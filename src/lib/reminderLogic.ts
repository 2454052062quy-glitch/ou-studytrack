import type { TaskItem } from '../types/models';

export const DEFAULT_REMINDER_OFFSETS = [1440, 360, 120, 30]; // 24h, 6h, 2h, 30m

/**
 * Returns reminder offset thresholds (in minutes) that should fire right now for a task.
 * Never fires for completed or deleted tasks, and never duplicates already-sent offsets.
 */
export function getDueReminders(task: TaskItem, now: Date = new Date()): number[] {
  if (task.status === 'done' || task.deletedAt) return [];

  const dueMs = new Date(task.dueAt).getTime();
  if (!Number.isFinite(dueMs)) return [];

  const minutesUntilDue = (dueMs - now.getTime()) / 60000;

  // Ignore deadlines already more than 60 minutes past due so stale historical tasks don't spam
  if (minutesUntilDue < -60) return [];

  const sentSet = new Set(task.sentReminders ?? []);
  const offsets = [...(task.reminderOffsets?.length ? task.reminderOffsets : DEFAULT_REMINDER_OFFSETS)].sort(
    (a, b) => b - a,
  );

  const dueNow: number[] = [];
  for (const offset of offsets) {
    if (minutesUntilDue <= offset && !sentSet.has(offset)) {
      dueNow.push(offset);
    }
  }

  return dueNow;
}

export function formatReminderLabel(minutes: number): string {
  if (minutes >= 1440) {
    const days = Math.round(minutes / 1440);
    return `${days} ngày`;
  }
  if (minutes >= 60) {
    const hours = Math.round(minutes / 60);
    return `${hours} giờ`;
  }
  return `${minutes} phút`;
}

export interface CountdownInfo {
  label: string;
  urgency: 'overdue' | 'critical' | 'soon' | 'normal';
  minutesLeft: number;
}

export function formatCountdown(dueAt: string, now: Date = new Date()): CountdownInfo {
  const diffMs = new Date(dueAt).getTime() - now.getTime();
  const minutesLeft = Math.round(diffMs / 60000);

  if (minutesLeft < 0) {
    const pastMin = Math.abs(minutesLeft);
    if (pastMin < 60) {
      return { label: `Quá hạn ${pastMin} phút`, urgency: 'overdue', minutesLeft };
    }
    const pastHours = Math.floor(pastMin / 60);
    if (pastHours < 24) {
      return { label: `Quá hạn ${pastHours} giờ`, urgency: 'overdue', minutesLeft };
    }
    const pastDays = Math.floor(pastHours / 24);
    return { label: `Quá hạn ${pastDays} ngày`, urgency: 'overdue', minutesLeft };
  }

  if (minutesLeft < 60) {
    return {
      label: minutesLeft <= 1 ? 'Sắp hết hạn ngay!' : `Còn ${minutesLeft} phút`,
      urgency: 'critical',
      minutesLeft,
    };
  }

  const hours = Math.floor(minutesLeft / 60);
  const remMin = minutesLeft % 60;

  if (hours < 24) {
    return {
      label: remMin > 0 ? `Còn ${hours}g ${remMin}p` : `Còn ${hours} giờ`,
      urgency: hours <= 6 ? 'critical' : 'soon',
      minutesLeft,
    };
  }

  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return {
    label: remHours > 0 ? `Còn ${days} ngày ${remHours}g` : `Còn ${days} ngày`,
    urgency: days <= 2 ? 'soon' : 'normal',
    minutesLeft,
  };
}
