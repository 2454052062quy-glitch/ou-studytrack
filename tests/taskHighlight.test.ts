import { describe, expect, it } from 'vitest';
import {
  applyStudyEventPresetToTitle,
  classifyTaskHighlight,
  compareTasksByDueAndPriority,
  detectStudyEventPreset,
  getDefaultMilestoneReminders,
  isOfficialImportedExam,
  isTaskAutoPassed,
  isTaskEffectivelyClosed,
  isTimeBoundMilestone,
  stripTaskEventPrefix,
} from '../src/lib/taskHighlight';
import type { TaskItem } from '../src/types/models';

function makeTask(overrides: Partial<TaskItem> = {}): TaskItem {
  return {
    id: 't1',
    externalId: null,
    title: 'Nộp bài tập chương 2',
    description: '',
    courseCode: 'ITEC2303',
    source: 'manual',
    status: 'todo',
    progress: 0,
    priority: 'medium',
    dueAt: '2026-12-25T10:00:00+07:00',
    reminderOffsets: [1440, 120],
    sentReminders: [],
    updatedAt: '2026-12-22T08:00:00Z',
    deletedAt: null,
    dirty: false,
    ...overrides,
  };
}

describe('taskHighlight (OU priority colors & no Quiz labels)', () => {
  it('classifies final exams, midterms, presentations, reports, and high priority with distinct colors and never uses Quiz', () => {
    const finalExam = classifyTaskHighlight(
      makeTask({
        externalId: 'oumate-exam-ITEC2303',
        title: 'Thi Phân tích dữ liệu (NB.B203)',
        priority: 'high',
      }),
    );
    expect(finalExam.kind).toBe('final_exam');
    expect(finalExam.badgeLabel).toBe('Thi cuối kỳ');
    expect(finalExam.cardClass).toBe('ou-task-exam');

    const midterm = classifyTaskHighlight(
      makeTask({ title: '[KIỂM TRA] Phân tích dữ liệu — Chương 1–3', priority: 'high' }),
    );
    expect(midterm.kind).toBe('midterm');
    expect(midterm.badgeLabel).toBe('Kiểm tra');
    expect(midterm.badgeLabel?.toLowerCase()).not.toContain('quiz');
    expect(midterm.cardClass).toBe('ou-task-exam');

    const pres = classifyTaskHighlight(
      makeTask({ title: '[THUYẾT TRÌNH] Hệ thống thông tin quản lý — Nhóm 4', priority: 'high' }),
    );
    expect(pres.kind).toBe('presentation');
    expect(pres.badgeLabel).toBe('Thuyết trình');
    expect(pres.cardClass).toBe('ou-task-presentation');

    const report = classifyTaskHighlight(
      makeTask({ title: 'Nộp báo cáo BTL Phân tích dữ liệu', priority: 'medium' }),
    );
    expect(report.kind).toBe('report');
    expect(report.badgeLabel).toBe('Báo cáo / BTL');
    expect(report.cardClass).toBe('ou-task-report');

    const highNormal = classifyTaskHighlight(
      makeTask({ title: 'Hoàn thiện slide gấp', priority: 'high' }),
    );
    expect(highNormal.kind).toBe('high_priority');
    expect(highNormal.badgeLabel).toBe('Ưu tiên cao');
    expect(highNormal.cardClass).toBe('ou-task-high');

    const normal = classifyTaskHighlight(makeTask());
    expect(normal.kind).toBe('normal');
    expect(normal.badgeLabel).toBeNull();
    expect(normal.isImportant).toBe(false);
  });

  it('does not misclassify personal tasks or ĐRL events as academic exams or BTL reports', () => {
    const personalCheckup = classifyTaskHighlight(
      makeTask({
        title: 'Đi kiểm tra sức khỏe định kỳ',
        courseCode: 'PERSONAL:Sức khỏe',
        source: 'manual',
        priority: 'medium',
      }),
    );
    expect(personalCheckup.kind).toBe('normal');

    const personalHigh = classifyTaskHighlight(
      makeTask({
        title: 'Đóng tiền trọ tháng 12',
        courseCode: 'PERSONAL:Tài chính',
        source: 'manual',
        priority: 'high',
      }),
    );
    expect(personalHigh.kind).toBe('high_priority');
    expect(personalHigh.badgeLabel).toBe('Ưu tiên cao');

    const drlContest = classifyTaskHighlight(
      makeTask({
        title: '[Săn ĐRL • Điều 2 +2đ] Cuộc thi học thuật Tài chính',
        courseCode: 'DRL-D2',
        source: 'drl',
        priority: 'medium',
      }),
    );
    expect(drlContest.kind).toBe('normal');

    const drlSeminar = classifyTaskHighlight(
      makeTask({
        title: '[Săn ĐRL • Điều 4 +3đ] Báo cáo chuyên đề Ngày Pháp luật',
        courseCode: 'DRL-D4',
        source: 'drl',
        priority: 'medium',
      }),
    );
    expect(drlSeminar.kind).toBe('normal');
  });

  it('swaps and strips milestone prefixes cleanly and prioritizes milestones on the same day', () => {
    const withPres = applyStudyEventPresetToTitle('Phân tích dữ liệu — Nhóm 4', 'presentation');
    expect(withPres).toBe('[THUYẾT TRÌNH] Phân tích dữ liệu — Nhóm 4');
    expect(stripTaskEventPrefix(withPres)).toBe('Phân tích dữ liệu — Nhóm 4');

    const swapped = applyStudyEventPresetToTitle(withPres, 'midterm');
    expect(swapped).toBe('[KIỂM TRA] Phân tích dữ liệu — Nhóm 4');

    const cleared = applyStudyEventPresetToTitle(swapped, 'normal');
    expect(cleared).toBe('Phân tích dữ liệu — Nhóm 4');

    const normalEarly = makeTask({
      id: 'a',
      title: 'Đọc slide bài 5',
      dueAt: '2026-12-25T08:00:00+07:00',
      priority: 'medium',
    });
    const presLaterSameDay = makeTask({
      id: 'b',
      title: '[THUYẾT TRÌNH] Nhóm 4',
      dueAt: '2026-12-25T13:30:00+07:00',
      priority: 'high',
    });
    const examLaterSameDay = makeTask({
      id: 'c',
      externalId: 'oumate-exam-1',
      title: 'Thi Phân tích dữ liệu',
      dueAt: '2026-12-25T15:00:00+07:00',
      priority: 'high',
    });

    const sorted = [normalEarly, presLaterSameDay, examLaterSameDay].sort((a, b) =>
      compareTasksByDueAndPriority(a, b, new Date('2026-12-22T08:00:00+07:00').getTime()),
    );
    expect(sorted.map((t) => t.id)).toEqual(['c', 'b', 'a']);
  });

  it('auto-passes time-bound milestones (exams/midterms/presentations) 2h after start while keeping reports/homework actionable', () => {
    const now = new Date('2026-12-22T12:00:00+07:00');
    const passedExam = makeTask({
      externalId: 'oumate-exam-1',
      title: 'Thi Phân tích dữ liệu',
      dueAt: '2026-12-22T09:00:00+07:00', // 3h ago
      priority: 'high',
    });
    const happeningPres = makeTask({
      title: '[THUYẾT TRÌNH] Nhóm 4',
      dueAt: '2026-12-22T11:15:00+07:00', // 45m ago -> still ongoing
      priority: 'high',
    });
    const overdueReport = makeTask({
      title: '[BÁO CÁO BTL] Dự báo trong kinh doanh',
      dueAt: '2026-12-21T23:59:00+07:00', // 12h ago -> report needs submission, must NOT auto-pass!
      priority: 'high',
    });

    expect(isTaskAutoPassed(passedExam, now)).toBe(true);
    expect(isTaskEffectivelyClosed(passedExam, now)).toBe(true);
    expect(isTaskAutoPassed(happeningPres, now)).toBe(false);
    expect(isTaskAutoPassed(overdueReport, now)).toBe(false);

    expect(getDefaultMilestoneReminders('final_exam')).toEqual([10080, 4320, 1440, 120]);
    expect(getDefaultMilestoneReminders('presentation')).toEqual([4320, 1440, 120]);
  });

  it('QA04 (P1): respects explicit preset over "cuối kỳ" keyword, supports Báo cáo / Kiểm tra cuối kỳ & explicit Thường, and separates official imported exams from user tasks', () => {
    // 1. Exact QA04 repro case: Thuyết trình + "... cuối kỳ"
    const presTitle = applyStudyEventPresetToTitle(
      'Nộp bài thuyết trình dự án quản lý hệ thống thông tin nhóm 5 cuối kỳ',
      'presentation',
    );
    const presTask = makeTask({
      id: 'qa04-pres',
      title: presTitle,
      dueAt: '2027-01-01T00:00:00+07:00',
      priority: 'high',
    });
    expect(detectStudyEventPreset(presTask)).toBe('presentation');
    expect(classifyTaskHighlight(presTask).badgeLabel).toBe('Thuyết trình');
    expect(stripTaskEventPrefix(presTask.title)).toBe(
      'Nộp bài thuyết trình dự án quản lý hệ thống thông tin nhóm 5 cuối kỳ',
    );
    // User-created task MUST keep completion checkbox (not treated as fixed official exam event!)
    expect(isOfficialImportedExam(presTask)).toBe(false);
    expect(isTimeBoundMilestone(presTask)).toBe(false);

    // 2. "Báo cáo cuối kỳ" (both inferred and explicit) -> Báo cáo / BTL (NEVER Thi cuối kỳ)
    const reportInferred = makeTask({ title: 'Báo cáo cuối kỳ Hệ thống thông tin' });
    expect(classifyTaskHighlight(reportInferred).kind).toBe('report');
    expect(classifyTaskHighlight(reportInferred).badgeLabel).toBe('Báo cáo / BTL');
    expect(isTimeBoundMilestone(reportInferred)).toBe(false);

    const reportExplicit = makeTask({
      title: applyStudyEventPresetToTitle('Báo cáo cuối kỳ môn Quản trị dự án', 'report'),
    });
    expect(classifyTaskHighlight(reportExplicit).kind).toBe('report');

    // 3. "Kiểm tra thử cuối kỳ" -> Kiểm tra (NEVER Thi cuối kỳ) & separated from official exams
    const quizFinal = makeTask({ title: 'Kiểm tra thử cuối kỳ chương 1-5' });
    expect(classifyTaskHighlight(quizFinal).kind).toBe('midterm');
    expect(classifyTaskHighlight(quizFinal).badgeLabel).toBe('Kiểm tra');
    expect(isOfficialImportedExam(quizFinal)).toBe(false);

    // 4. Explicit "Thường" overrides keyword inference even when title says "Ôn thi cuối kỳ" or "Báo cáo cuối kỳ"
    const forcedNormalTitle = applyStudyEventPresetToTitle('Ôn thi cuối kỳ với nhóm', 'normal', {
      forceExplicitNormal: true,
    });
    const forcedNormal = makeTask({ title: forcedNormalTitle, priority: 'medium' });
    expect(detectStudyEventPreset(forcedNormal)).toBe('normal');
    expect(classifyTaskHighlight(forcedNormal).kind).toBe('normal');
    expect(classifyTaskHighlight(forcedNormal).badgeLabel).toBeNull();
    expect(stripTaskEventPrefix(forcedNormal.title)).toBe('Ôn thi cuối kỳ với nhóm');

    // 5. Bare "cuối kỳ" without "thi" does NOT force Thi cuối kỳ
    const bareFinalTerm = makeTask({ title: 'Nộp bài nhóm 5 cuối kỳ' });
    expect(classifyTaskHighlight(bareFinalTerm).kind).toBe('normal');

    // 6. Official imported exam (`oumate-exam-*`) IS separated from manual tasks and remains time-bound
    const officialExam = makeTask({
      externalId: 'oumate-exam-MISY3303',
      title: 'Thi Hệ thống thông tin quản lý (NB.C203)',
      priority: 'high',
    });
    expect(isOfficialImportedExam(officialExam)).toBe(true);
    expect(isTimeBoundMilestone(officialExam)).toBe(true);
    expect(classifyTaskHighlight(officialExam).badgeLabel).toBe('Thi cuối kỳ');
  });
});
