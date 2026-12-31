import type { TaskItem } from '../types/models';
import { isPersonalTask } from './taskCategory';

export type TaskHighlightKind =
  | 'final_exam'
  | 'midterm'
  | 'presentation'
  | 'report'
  | 'high_priority'
  | 'normal';

export type StudyEventPreset =
  | 'normal'
  | 'midterm'
  | 'presentation'
  | 'report'
  | 'final_exam';

export interface TaskHighlightInfo {
  kind: TaskHighlightKind;
  /** Short badge label shown on TaskCard (null for normal tasks). Never uses "Quiz". */
  badgeLabel: string | null;
  /** CSS card highlight class (left accent bar + soft tint, Dark & Light safe) */
  cardClass: string;
  /** CSS badge class */
  badgeClass: string;
  /** True when the task is an exam/midterm/presentation/report or explicitly High priority */
  isImportant: boolean;
  /** Tie-breaker weight when sorting tasks due on the same day (higher = shown first) */
  weight: number;
}

const PREFIX_MAP: Record<Exclude<StudyEventPreset, 'normal'>, string> = {
  final_exam: '[THI CUỐI KỲ]',
  midterm: '[KIỂM TRA]',
  presentation: '[THUYẾT TRÌNH]',
  report: '[BÁO CÁO BTL]',
};

const EXPLICIT_NORMAL_PREFIX = '[THƯỜNG]';

const KNOWN_PREFIX_RE =
  /^\s*\[(THI CUỐI KỲ|THI|KIỂM TRA|THUYẾT TRÌNH|BÁO CÁO BTL|BÁO CÁO|THƯỜNG)\]\s*/i;

function normalizeText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

export function isOfficialImportedExam(
  task: Pick<TaskItem, 'externalId'>,
): boolean {
  return Boolean(task.externalId?.startsWith('oumate-exam-'));
}

export function detectExplicitStudyEventPrefix(title: string): StudyEventPreset | null {
  const norm = normalizeText(title);
  if (/^\[thuong\]/.test(norm)) return 'normal';
  if (/^\[thuyet trinh\]/.test(norm)) return 'presentation';
  if (/^\[bao cao/.test(norm)) return 'report';
  if (/^\[kiem tra\]/.test(norm)) return 'midterm';
  if (/^\[thi cuoi ky\]/.test(norm) || /^\[thi\]/.test(norm)) return 'final_exam';
  return null;
}

export function stripTaskEventPrefix(title: string): string {
  const cleaned = title.replace(KNOWN_PREFIX_RE, '').trim();
  return cleaned || title.trim();
}

export function detectStudyEventPreset(
  task: Pick<TaskItem, 'title' | 'source' | 'courseCode' | 'externalId'>,
): StudyEventPreset {
  if (isPersonalTask(task)) return 'normal';
  // 1. Official imported exam from Lịch thi Excel always remains final_exam
  if (isOfficialImportedExam(task)) return 'final_exam';

  // 2. QA04: Explicit user-selected preset prefix ALWAYS takes precedence over keyword inference
  const explicitPrefix = detectExplicitStudyEventPrefix(task.title);
  if (explicitPrefix !== null) return explicitPrefix;

  // 3. Keyword inference ONLY when no explicit selection exists — specific deliverable types first!
  const norm = normalizeText(task.title);
  const isDrlContest = task.source === 'drl' || /\bcuoc thi\b/.test(norm);

  if (/\b(thuyet trinh|presentation|bao ve do an|bao ve)\b/.test(norm)) {
    return 'presentation';
  }

  if (
    task.source !== 'drl' &&
    /\b(bao cao|bai tap lon|btl|do an|tieu luan|project)\b/.test(norm)
  ) {
    return 'report';
  }

  if (
    !isDrlContest &&
    /\b(kiem tra|giua ky|midterm|trac nghiem|van dap|test)\b/.test(norm)
  ) {
    return 'midterm';
  }

  if (
    !isDrlContest &&
    (/\b(thi ket thuc|thi cuoi ky|lich thi|final exam)\b/.test(norm) || /^thi\s+/.test(norm))
  ) {
    return 'final_exam';
  }

  return 'normal';
}

export function applyStudyEventPresetToTitle(
  title: string,
  preset: StudyEventPreset,
  options?: { forceExplicitNormal?: boolean },
): string {
  const base = title.replace(KNOWN_PREFIX_RE, '').trim();
  if (preset === 'normal') {
    if (options?.forceExplicitNormal && base) {
      return `${EXPLICIT_NORMAL_PREFIX} ${base}`;
    }
    return base;
  }
  const prefix = PREFIX_MAP[preset];
  return base ? `${prefix} ${base}` : `${prefix} `;
}

export function classifyTaskHighlight(
  task: Pick<TaskItem, 'title' | 'source' | 'courseCode' | 'priority' | 'externalId'>,
): TaskHighlightInfo {
  const preset = detectStudyEventPreset(task);

  if (preset === 'final_exam') {
    return {
      kind: 'final_exam',
      badgeLabel: 'Thi cuối kỳ',
      cardClass: 'ou-task-exam',
      badgeClass: 'ou-task-badge-exam',
      isImportant: true,
      weight: 5,
    };
  }

  if (preset === 'midterm') {
    return {
      kind: 'midterm',
      badgeLabel: 'Kiểm tra',
      cardClass: 'ou-task-exam',
      badgeClass: 'ou-task-badge-exam',
      isImportant: true,
      weight: 4,
    };
  }

  if (preset === 'presentation') {
    return {
      kind: 'presentation',
      badgeLabel: 'Thuyết trình',
      cardClass: 'ou-task-presentation',
      badgeClass: 'ou-task-badge-presentation',
      isImportant: true,
      weight: 3,
    };
  }

  if (preset === 'report') {
    return {
      kind: 'report',
      badgeLabel: 'Báo cáo / BTL',
      cardClass: 'ou-task-report',
      badgeClass: 'ou-task-badge-report',
      isImportant: true,
      weight: 3,
    };
  }

  if (task.priority === 'high') {
    return {
      kind: 'high_priority',
      badgeLabel: 'Ưu tiên cao',
      cardClass: 'ou-task-high',
      badgeClass: 'ou-task-badge-high',
      isImportant: true,
      weight: 2,
    };
  }

  return {
    kind: 'normal',
    badgeLabel: null,
    cardClass: '',
    badgeClass: '',
    isImportant: false,
    weight: 0,
  };
}

/**
 * Time-bound scheduled events happen at a fixed time (official imported exams, scheduled
 * in-class midterms/presentations without submission verbs like "nộp"). Once 2 hours pass
 * after their start time, they automatically transition to "Đã diễn ra" in notifications.
 * Submission tasks (e.g., "Nộp bài thuyết trình...") remain actionable deadlines.
 */
export function isTimeBoundMilestone(
  task: Pick<TaskItem, 'title' | 'source' | 'courseCode' | 'priority' | 'externalId'>,
): boolean {
  if (isOfficialImportedExam(task)) return true;
  const norm = normalizeText(stripTaskEventPrefix(task.title));
  if (/\b(nop|submit|hoan thanh|lam bai)\b/.test(norm)) return false;
  const kind = classifyTaskHighlight(task).kind;
  return kind === 'final_exam' || kind === 'midterm' || kind === 'presentation';
}

export function isTaskAutoPassed(
  task: Pick<TaskItem, 'status' | 'dueAt' | 'title' | 'source' | 'courseCode' | 'priority' | 'externalId'>,
  now: Date = new Date(),
): boolean {
  if (task.status === 'done') return false;
  if (!isTimeBoundMilestone(task)) return false;
  const dueMs = new Date(task.dueAt).getTime();
  if (Number.isNaN(dueMs)) return false;
  return now.getTime() - dueMs >= 2 * 3_600_000;
}

export function isTaskEffectivelyClosed(
  task: Pick<TaskItem, 'status' | 'dueAt' | 'title' | 'source' | 'courseCode' | 'priority' | 'externalId'>,
  now: Date = new Date(),
): boolean {
  return task.status === 'done' || isTaskAutoPassed(task, now);
}

/**
 * Recommended Push/Email reminder offsets (in minutes) for major academic milestones.
 */
export function getDefaultMilestoneReminders(
  preset: StudyEventPreset,
  fallback: number[] = [1440, 360, 120, 30],
): number[] {
  if (preset === 'final_exam') return [10080, 4320, 1440, 120]; // 7 ngày, 3 ngày, 1 ngày, 2 giờ
  if (preset === 'midterm' || preset === 'presentation' || preset === 'report') {
    return [4320, 1440, 120]; // 3 ngày, 1 ngày, 2 giờ
  }
  return fallback;
}

/**
 * Generates a warm, subject-varied post-exam comfort/encouragement message shown on Today
 * (and mirrored in GAS Push ~95 mins after exam start) so finished exams never silently vanish.
 */
export function buildPostExamComfortMessage(
  courseCode: string,
  rawCourseName: string,
  isLastExam = false,
): { badge: string; headline: string; body: string } {
  const subject =
    stripTaskEventPrefix(rawCourseName)
      .replace(/^thi\s+/i, '')
      .replace(/\s*\([^)]*\)\s*$/, '')
      .trim() || rawCourseName.trim();
  const code = courseCode.trim().toUpperCase();

  if (isLastExam) {
    return {
      badge: '🎊 Hoàn thành kỳ thi',
      headline: `Chúc mừng bạn đã thi xong môn cuối: ${subject}!`,
      body: 'Dù kết quả thế nào thì cả kỳ vừa qua bạn đã nỗ lực rất nhiều rồi. Hôm nay cứ ăn thật ngon, ngủ thật đã và tận hưởng kỳ nghỉ trọn vẹn nhé!',
    };
  }

  const pool = [
    `Dù kết quả môn ${subject} thế nào bạn cũng đã cố gắng hết mình rồi, tối nay ăn một bữa thật ngon và ngủ bù lại sức nhé!`,
    `Vượt ải ${subject} rồi nhẹ cả người! Đừng tự áp lực về đáp án nữa, tự thưởng món bạn thích rồi nghỉ ngơi cho thật thoải mái nha!`,
    `Mấy ngày ôn thi ${subject} vất vả rồi, hôm nay nhớ ăn uống đầy đủ và ngủ một giấc thật sâu để hồi sức nhé!`,
    `Khép lại môn ${subject} thật gọn gàng! Dù bài làm ra sao thì bạn cũng rất đáng khen rồi, thả lỏng nghe nhạc chill và nạp lại năng lượng nha!`,
    `Tạm gác bài vở môn ${subject} sang một bên nào! Uống nước, ăn món ngon và ngủ bù cho đã tối nay nhé!`,
    `Kết quả môn ${subject} thế nào cũng đã là nỗ lực của bạn. Cho phép bản thân xả hơi hoàn toàn và nghỉ ngơi thật tốt nha!`,
  ];

  const seed = `${code}|${subject}`.toUpperCase();
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 100000;
  }

  return {
    badge: code ? `🎉 Đã thi xong • ${code}` : '🎉 Đã thi xong hôm nay',
    headline: `Bạn vừa hoàn thành môn ${subject}!`,
    body: pool[Math.abs(hash) % pool.length],
  };
}

function toDayBucket(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Sorts tasks cleanly:
 * 1) Open tasks before closed (done or auto-passed scheduled events).
 * 2) Soonest deadline day first, EXCEPT if both tasks fall on the same day or both are already overdue,
 *    higher-importance milestones (Thi cuối kỳ > Kiểm tra > Thuyết trình/Báo cáo > Ưu tiên cao > Thường) come first!
 */
export function compareTasksByDueAndPriority(
  a: Pick<TaskItem, 'status' | 'dueAt' | 'title' | 'source' | 'courseCode' | 'priority' | 'externalId'>,
  b: Pick<TaskItem, 'status' | 'dueAt' | 'title' | 'source' | 'courseCode' | 'priority' | 'externalId'>,
  nowMs = Date.now(),
): number {
  const nowDate = new Date(nowMs);
  const aClosed = isTaskEffectivelyClosed(a, nowDate);
  const bClosed = isTaskEffectivelyClosed(b, nowDate);
  if (aClosed && !bClosed) return 1;
  if (!aClosed && bClosed) return -1;

  const aMs = new Date(a.dueAt).getTime();
  const bMs = new Date(b.dueAt).getTime();
  const bothOverdue = !aClosed && aMs < nowMs && bMs < nowMs;
  const sameDay = toDayBucket(a.dueAt) === toDayBucket(b.dueAt);

  if (bothOverdue || sameDay) {
    const wa = classifyTaskHighlight(a).weight;
    const wb = classifyTaskHighlight(b).weight;
    if (wa !== wb) return wb - wa;
  }

  return a.dueAt.localeCompare(b.dueAt);
}
