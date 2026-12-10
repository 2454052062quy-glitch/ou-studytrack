import { describe, expect, it } from 'vitest';
import { parseIcsContent } from '../src/lib/icsParser';
import { exportScheduleToIcs } from '../src/lib/icsExporter';
import { parseOuScheduleRows } from '../src/lib/ouExcelParser';
import { SAMPLE_OU_TKB_ROWS } from '../src/lib/sampleOuData';

const SAMPLE_MOODLE_ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Moodle Pty Ltd//NONSGML Moodle Version 4.1//EN',
  'BEGIN:VEVENT',
  'UID:123456@lms.ou.edu.vn',
  'SUMMARY:Nộp bài tập lớn Chương 3 - Phân tích dữ',
  '  liệu nâng cao',
  'DESCRIPTION:Sinh viên nộp file PDF\\, đặt tên theo MSSV\\nHạn chót không gia hạn.',
  'CATEGORIES:261_ITEC2303_IM2402',
  'DTSTART:20261215T165900Z',
  'DTEND:20261215T165900Z',
  'URL:https://lms.ou.edu.vn/261/mod/assign/view.php?id=9988',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:789012@lms.ou.edu.vn',
  'SUMMARY:Quiz giữa kỳ MISY3301',
  'DTSTART;TZID=Asia/Ho_Chi_Minh:20261218T210000',
  'DTEND;TZID=Asia/Ho_Chi_Minh:20261218T220000',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('parseIcsContent (Moodle LMS OU .ics)', () => {
  it('unfolds multi-line summaries, parses UTF-8, extracts course codes and converts UTC/local times', () => {
    const events = parseIcsContent(SAMPLE_MOODLE_ICS);

    expect(events).toHaveLength(2);

    const assign = events[0];
    expect(assign.uid).toBe('123456@lms.ou.edu.vn');
    expect(assign.summary).toBe('Nộp bài tập lớn Chương 3 - Phân tích dữ liệu nâng cao');
    expect(assign.courseCode).toBe('ITEC2303');
    expect(assign.description).toContain('file PDF, đặt tên theo MSSV\nHạn chót');
    expect(assign.dueAt).toBe('2026-12-15T16:59:00.000Z');
    expect(assign.url).toBe('https://lms.ou.edu.vn/261/mod/assign/view.php?id=9988');

    const quiz = events[1];
    expect(quiz.courseCode).toBe('MISY3301');
    expect(quiz.dueAt).toBe('2026-12-18T15:00:00.000Z'); // 22:00+07:00 == 15:00Z
  });

  it('exports OU schedule sessions into valid parseable RFC 5545 .ics', () => {
    const parsed = parseOuScheduleRows(SAMPLE_OU_TKB_ROWS, {
      campusPreset: 'nha_be',
    });
    const icsText = exportScheduleToIcs(parsed.sessions.slice(0, 5), 'TKB OU');
    expect(icsText).toContain('BEGIN:VCALENDAR');
    expect(icsText).toContain('X-WR-CALNAME:TKB OU');

    const roundtrip = parseIcsContent(icsText);
    expect(roundtrip).toHaveLength(5);
  });
});
