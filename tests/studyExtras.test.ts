import { describe, expect, it } from 'vitest';
import { computeAttendanceStatus, extractUrlsFromText } from '../src/lib/studyExtras';

describe('studyExtras (OU 30% Attendance Ban Threshold & Course Notes)', () => {
  it('enforces OU >30% exam ban rule accurately across typical session counts', () => {
    // 10 sessions: max allowed = 3 (30.0%), 4 = 40% (>30% danger!)
    const ok10 = computeAttendanceStatus(1, 10);
    expect(ok10.absentPercent).toBe(10);
    expect(ok10.maxAllowedAbsences).toBe(3);
    expect(ok10.remainingSafe).toBe(2);
    expect(ok10.status).toBe('safe');

    const warn10 = computeAttendanceStatus(2, 10);
    expect(warn10.status).toBe('warning');
    expect(warn10.remainingSafe).toBe(1);

    const edge10 = computeAttendanceStatus(3, 10);
    expect(edge10.absentPercent).toBe(30);
    expect(edge10.status).toBe('warning');
    expect(edge10.remainingSafe).toBe(0);

    const ban10 = computeAttendanceStatus(4, 10);
    expect(ban10.absentPercent).toBe(40);
    expect(ban10.status).toBe('danger');

    // 9 sessions: 30% = 2.7 -> max allowed = 2 sessions (22.2%); 3 sessions = 33.3% -> danger!
    const ok9 = computeAttendanceStatus(2, 9);
    expect(ok9.maxAllowedAbsences).toBe(2);
    expect(ok9.status).toBe('warning');

    const ban9 = computeAttendanceStatus(3, 9);
    expect(ban9.absentPercent).toBe(33.3);
    expect(ban9.status).toBe('danger');
  });

  it('extracts clean clickable URLs from short per-course notes without trailing punctuation', () => {
    const urls = extractUrlsFromText(
      'Nhóm Zalo lớp: https://zalo.me/g/ou2026, Drive bài giảng (https://drive.google.com/drive/folders/abc123). Tỉ lệ 40-60.',
    );
    expect(urls).toEqual([
      'https://zalo.me/g/ou2026',
      'https://drive.google.com/drive/folders/abc123',
    ]);
  });
});
