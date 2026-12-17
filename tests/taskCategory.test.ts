import { describe, expect, it } from 'vitest';
import {
  encodePersonalCourseCode,
  formatTaskContextLabel,
  getPersonalTag,
  getStudyCourseCode,
  getTaskCategory,
  isPersonalTask,
  PERSONAL_PREFIX,
} from '../src/lib/taskCategory';

describe('taskCategory (zero-migration Study vs Personal separation)', () => {
  it('encodes and decodes general personal tasks', () => {
    const code = encodePersonalCourseCode('Cá nhân');
    expect(code).toBe(PERSONAL_PREFIX);
    const task = { source: 'manual' as const, courseCode: code };
    expect(isPersonalTask(task)).toBe(true);
    expect(getTaskCategory(task)).toBe('personal');
    expect(getPersonalTag(task)).toBe('Cá nhân');
    expect(getStudyCourseCode(task)).toBe('');
    expect(formatTaskContextLabel(task)).toBe('Cá nhân');
  });

  it('encodes and decodes tagged personal tasks without leaking raw prefix', () => {
    const code = encodePersonalCourseCode('Sức khỏe');
    expect(code).toBe('PERSONAL:Sức khỏe');
    const task = { source: 'manual' as const, courseCode: code };
    expect(isPersonalTask(task)).toBe(true);
    expect(getTaskCategory(task)).toBe('personal');
    expect(getPersonalTag(task)).toBe('Sức khỏe');
    expect(getStudyCourseCode(task)).toBe('');
    expect(formatTaskContextLabel(task)).toBe('Cá nhân • Sức khỏe');
  });

  it('treats LMS, DRL, Mail, and normal manual tasks as Study', () => {
    expect(getTaskCategory({ source: 'lms', courseCode: 'ITEC2303' })).toBe('study');
    expect(getTaskCategory({ source: 'drl', courseCode: 'DRL-D3' })).toBe('study');
    expect(getTaskCategory({ source: 'mail', courseCode: '' })).toBe('study');
    expect(getTaskCategory({ source: 'manual', courseCode: 'FINA5331' })).toBe('study');
    expect(getTaskCategory({ source: 'manual', courseCode: '' })).toBe('study');
    // Even if someone puts PERSONAL on a non-manual source, LMS/DRL stays study
    expect(getTaskCategory({ source: 'lms', courseCode: 'PERSONAL' })).toBe('study');
  });

  it('preserves study courseCode in UI helpers', () => {
    const task = { source: 'manual' as const, courseCode: 'ITEC2303' };
    expect(getStudyCourseCode(task)).toBe('ITEC2303');
    expect(formatTaskContextLabel(task)).toBe('ITEC2303');
  });
});
