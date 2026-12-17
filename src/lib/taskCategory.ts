import type { TaskItem } from '../types/models';

export type TaskCategory = 'study' | 'personal';

export const PERSONAL_PREFIX = 'PERSONAL';

export const PERSONAL_TAGS = [
  'Cá nhân',
  'Sức khỏe',
  'Tài chính',
  'Việc nhà',
  'Mục tiêu',
  'Gia đình / Đi chơi',
] as const;

export type PersonalTag = (typeof PERSONAL_TAGS)[number];

/**
 * Zero-migration encoding:
 * Supabase `tasks.source` has a CHECK constraint (`lms`, `manual`, `drl`, `mail`).
 * Personal tasks keep `source = 'manual'` and store `PERSONAL` or `PERSONAL:<tag>`
 * in `courseCode`, so Cloud Sync + Apps Script 24/7 reminders work without any SQL migration.
 */
export function isPersonalTask(
  task: Pick<TaskItem, 'source' | 'courseCode'>,
): boolean {
  if (task.source !== 'manual') return false;
  const code = (task.courseCode ?? '').trim();
  return (
    code.toUpperCase() === PERSONAL_PREFIX ||
    code.toUpperCase().startsWith(`${PERSONAL_PREFIX}:`)
  );
}

export function getTaskCategory(
  task: Pick<TaskItem, 'source' | 'courseCode'>,
): TaskCategory {
  return isPersonalTask(task) ? 'personal' : 'study';
}

export function getPersonalTag(
  task: Pick<TaskItem, 'source' | 'courseCode'>,
): string {
  if (!isPersonalTask(task)) return '';
  const code = (task.courseCode ?? '').trim();
  const colonIdx = code.indexOf(':');
  if (colonIdx === -1) return 'Cá nhân';
  const raw = code.slice(colonIdx + 1).trim();
  return raw || 'Cá nhân';
}

export function encodePersonalCourseCode(tag?: string): string {
  const clean = (tag ?? '').trim();
  if (!clean || clean.toLowerCase() === 'cá nhân') {
    return PERSONAL_PREFIX;
  }
  return `${PERSONAL_PREFIX}:${clean}`;
}

/**
 * Returns the study courseCode for study tasks, or empty string for personal tasks
 * so the internal `PERSONAL:...` token never leaks into UI badges or emails.
 */
export function getStudyCourseCode(
  task: Pick<TaskItem, 'source' | 'courseCode'>,
): string {
  if (isPersonalTask(task)) return '';
  return (task.courseCode ?? '').trim();
}

/**
 * Human-friendly context label for reports / summaries (e.g. "ITEC2303" or "Cá nhân • Sức khỏe").
 */
export function formatTaskContextLabel(
  task: Pick<TaskItem, 'source' | 'courseCode'>,
): string {
  if (isPersonalTask(task)) {
    const tag = getPersonalTag(task);
    return tag && tag !== 'Cá nhân' ? `Cá nhân • ${tag}` : 'Cá nhân';
  }
  return (task.courseCode ?? '').trim();
}
