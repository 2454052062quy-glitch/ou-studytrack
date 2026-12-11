import { describe, expect, it } from 'vitest';
import { parseOuScheduleRows } from '../src/lib/ouExcelParser';
import { SAMPLE_OU_TKB_ROWS } from '../src/lib/sampleOuData';

describe('parseOuScheduleRows (OU TKB Excel)', () => {
  it('filters out non-schedule rows like _BHYT12T and extracts all 5 OU courses', () => {
    const result = parseOuScheduleRows(SAMPLE_OU_TKB_ROWS, {
      campusPreset: 'nha_be',
    });

    expect(result.skippedRows).toHaveLength(1);
    expect(result.skippedRows[0].courseCode).toBe('_BHYT12T');

    const codes = result.courses.map((c) => c.courseCode);
    expect(codes).toEqual([
      'BADM3326',
      'GLAW1315',
      'ITEC2303',
      'ITEC4402',
      'MISY3301',
    ]);
    expect(result.semesterKey).toBe('20261');
    expect(result.warnings).toHaveLength(0);
  });

  it('maps exact Nhà Bè times (Tiết 1: 07:30-11:50, Tiết 7: 13:00-17:30)', () => {
    const result = parseOuScheduleRows(SAMPLE_OU_TKB_ROWS, {
      campusPreset: 'nha_be',
    });

    const morningSession = result.sessions.find(
      (s) => s.courseCode === 'GLAW1315' && s.date === '2026-12-01',
    );
    expect(morningSession).toBeDefined();
    expect(morningSession?.startAt).toBe('2026-12-01T07:30:00+07:00');
    expect(morningSession?.endAt).toBe('2026-12-01T11:50:00+07:00');
    expect(morningSession?.isOnline).toBe(true);
    expect(morningSession?.room).toBe('NBS_ONLINE001');

    const afternoonSession = result.sessions.find(
      (s) => s.courseCode === 'BADM3326' && s.date === '2026-10-12',
    );
    expect(afternoonSession).toBeDefined();
    expect(afternoonSession?.startAt).toBe('2026-10-12T13:00:00+07:00');
    expect(afternoonSession?.endAt).toBe('2026-10-12T17:30:00+07:00');
    expect(afternoonSession?.isOnline).toBe(false);
    expect(afternoonSession?.room).toBe('NB.C102');
  });

  it('maps exact 283 Lý Thường Kiệt times (Tiết 1: 07:00-11:30, Tiết 7: 13:00-17:30)', () => {
    const result = parseOuScheduleRows(SAMPLE_OU_TKB_ROWS, {
      campusPreset: 'ly_thuong_kiet',
    });

    const morning = result.sessions.find(
      (s) => s.courseCode === 'ITEC2303' && s.date === '2027-01-08' && s.startPeriod === 1,
    );
    expect(morning).toBeDefined();
    expect(morning?.startAt).toBe('2027-01-08T07:00:00+07:00');
    expect(morning?.endAt).toBe('2027-01-08T11:30:00+07:00');

    const afternoon = result.sessions.find(
      (s) => s.courseCode === 'ITEC2303' && s.date === '2027-01-08' && s.startPeriod === 7,
    );
    expect(afternoon).toBeDefined();
    expect(afternoon?.startAt).toBe('2027-01-08T13:00:00+07:00');
    expect(afternoon?.endAt).toBe('2027-01-08T17:30:00+07:00');
  });

  it('expands multi-week ranges accurately and handles 2026 -> 2027 year rollover', () => {
    const result = parseOuScheduleRows(SAMPLE_OU_TKB_ROWS, {
      campusPreset: 'nha_be',
    });

    // BADM3326: 05/10 (1), 12/10-26/10 (3), 02/11 (1), 09/11-30/11 (4) = 9 Mondays
    const badmDates = result.sessions
      .filter((s) => s.courseCode === 'BADM3326')
      .map((s) => s.date);
    expect(badmDates).toEqual([
      '2026-10-05',
      '2026-10-12',
      '2026-10-19',
      '2026-10-26',
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
      '2026-11-30',
    ]);

    // Deterministic IDs across repeated imports
    const secondRun = parseOuScheduleRows(SAMPLE_OU_TKB_ROWS, {
      campusPreset: 'nha_be',
    });
    expect(secondRun.sessions.map((s) => s.id)).toEqual(
      result.sessions.map((s) => s.id),
    );
  });

  it('supports user-added custom campuses and auto-matches room prefixes across mixed campuses', () => {
    const customCampuses = [
      {
        id: 'campus-vtt',
        name: '97 Võ Văn Tần',
        roomPrefixes: ['VTT'],
        morningStart: '07:00',
        morningEnd: '11:30',
        afternoonStart: '13:00',
        afternoonEnd: '17:30',
      },
      {
        id: 'campus-special',
        name: 'CS Bình Dương',
        morningStart: '07:15',
        morningEnd: '11:45',
        afternoonStart: '13:15',
        afternoonEnd: '17:45',
      },
    ];

    // 1. Direct selection of a custom campus ID
    const directRes = parseOuScheduleRows(SAMPLE_OU_TKB_ROWS, {
      campusPreset: 'campus-special',
      customCampuses,
    });
    const directMorning = directRes.sessions.find(
      (s) => s.courseCode === 'ITEC2303' && s.startPeriod === 1,
    );
    expect(directMorning?.startAt).toContain('T07:15:00+07:00');
    expect(directMorning?.endAt).toContain('T11:45:00+07:00');

    // 2. Mixed-campus TKB: default Nha Be (07:30-11:50) + room "VTT.301" auto-matched to 97 Vo Van Tan (07:00-11:30)
    const mixedRows = [
      ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
      ['ITEC2303', 'Phân tích dữ liệu', 'IM2402', 3, 'DH24IM02', 2, 1, 5, 'NB.A209', 'H.H.Thiên', '05/10/26 đến 05/10/26'],
      ['ECON1010', 'Kinh tế học', 'EC2401', 3, 'DH24IM02', 3, 1, 5, 'VTT.301', 'N.V.A', '06/10/26 đến 06/10/26'],
    ];
    const mixedRes = parseOuScheduleRows(mixedRows, {
      campusPreset: 'nha_be',
      customCampuses,
    });
    const nbClass = mixedRes.sessions.find((s) => s.room === 'NB.A209');
    const vttClass = mixedRes.sessions.find((s) => s.room === 'VTT.301');
    expect(nbClass?.startAt).toBe('2026-10-05T07:30:00+07:00');
    expect(nbClass?.endAt).toBe('2026-10-05T11:50:00+07:00');
    expect(vttClass?.startAt).toBe('2026-10-06T07:00:00+07:00');
    expect(vttClass?.endAt).toBe('2026-10-06T11:30:00+07:00');
    expect(vttClass?.campusPreset).toBe('campus-vtt');
  });
});
