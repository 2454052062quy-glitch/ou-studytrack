import { describe, expect, it } from 'vitest';
import { formatExamCountdown, parseOuExamRows } from '../src/lib/ouExamParser';

describe('ouExamParser (OU Exam Schedule Excel with M/D/YYYY date-swap healing)', () => {
  it('parses real OU Exam Excel structure and heals Excel US-locale swapped dates (10/1 -> 2027-01-10)', () => {
    const rows: unknown[][] = [
      [
        'Stt',
        'Mã MH',
        'Tên môn học',
        'Nhóm thi',
        'Sĩ số',
        'Ngày thi',
        'Giờ bắt đầu',
        'Phòng thi',
        'Địa điểm thi',
        'GC dự thi',
        'Cấm thi',
        'Tiết bắt đầu',
      ],
      [null],
      ['Kỳ thi:Thi kết thúc môn'],
      [
        1,
        'MISY3301',
        'Hệ thống thông tin quản lý',
        'IM2402',
        23,
        '27/12/2026',
        '15:20',
        'NB.C203',
        'Khu dân cư Nhơn Đức, Xã Hiệp Phước, Tp.HCM',
        null,
        null,
        4,
      ],
      [
        2,
        'BADM3326',
        'Dự báo trong kinh doanh',
        'IM2402',
        22,
        new Date('2027-10-01T00:00:00.000Z'), // Excel US M/D/YYYY swap of 10/1/2027!
        '15:20',
        'NB.C207',
        'Khu dân cư Nhơn Đức, Xã Hiệp Phước, Tp.HCM',
        null,
        null,
        4,
      ],
      [
        3,
        'ITEC4402',
        'Quản trị hệ cơ sở dữ liệu',
        'IT2401',
        29,
        new Date('2027-11-01T00:00:00.000Z'), // Excel US M/D/YYYY swap of 11/1/2027!
        '13:00',
        'NB.B203',
        'Khu dân cư Nhơn Đức, Xã Hiệp Phước, Tp.HCM',
        null,
        null,
        3,
      ],
      [
        4,
        'GLAW1315',
        'Pháp luật đại cương',
        'IT2401',
        34,
        '14/01/2027',
        '13:00',
        'NB.PMA302',
        'Khu dân cư Nhơn Đức, Xã Hiệp Phước, Tp.HCM',
        null,
        null,
        3,
      ],
      [
        5,
        'ITEC2303',
        'Phân tích dữ liệu',
        'IM2402',
        22,
        '22/01/2027',
        '09:50',
        'NB.C203',
        'Khu dân cư Nhơn Đức, Xã Hiệp Phước, Tp.HCM',
        null,
        null,
        2,
      ],
    ];

    const res = parseOuExamRows(rows);
    expect(res.warnings).toHaveLength(0);
    expect(res.exams).toHaveLength(5);

    expect(res.exams.map((e) => `${e.courseCode}:${e.examDate} ${e.startTime}`)).toEqual([
      'MISY3301:2026-12-27 15:20',
      'BADM3326:2027-01-10 15:20',
      'ITEC4402:2027-01-11 13:00',
      'GLAW1315:2027-01-14 13:00',
      'ITEC2303:2027-01-22 09:50',
    ]);
    expect(res.exams[0].examType).toBe('Thi kết thúc môn');
    expect(res.exams[0].room).toBe('NB.C203');
  });

  it('computes accurate exam countdown badges', () => {
    const now = new Date('2026-12-24T12:00:00+07:00');
    const soon = formatExamCountdown({ startAt: '2026-12-27T15:20:00+07:00' }, now);
    expect(soon.urgency).toBe('soon');
    expect(soon.daysLeft).toBe(3);

    const today = formatExamCountdown({ startAt: '2026-12-24T16:00:00+07:00' }, now);
    expect(today.urgency).toBe('today');
    expect(today.label).toBe('Còn 4 giờ');
  });
});
