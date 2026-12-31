import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLANNER_FILTERS,
  extractRoomAndMeet,
  findFirstConflict,
  generateOptimalSchedules,
  getSwappableCourseCodes,
  mergeCatalogGroups,
  parseOuCatalogRows,
  SAMPLE_OU_CATALOG_ROWS,
} from '../src/lib/ouPlannerEngine';

describe('ouPlannerEngine (OU Multi-Excel Catalog & Optimal Scheduler)', () => {
  it('parses OU catalog rows, skips _GENG001 junk rows, extracts Meet URLs & campuses', () => {
    const parsed = parseOuCatalogRows(SAMPLE_OU_CATALOG_ROWS, 'Demo');
    expect(parsed.skippedCount).toBe(1); // _GENG001 skipped
    expect(parsed.groups).toHaveLength(9);

    const itec = parsed.groups.find((g) => g.id === 'ITEC2303|IM2402-01');
    expect(itec).toBeDefined();
    expect(itec?.patterns).toHaveLength(2); // Theory + Lab merged into 1 selectable group
    expect(itec?.hasLab).toBe(true);
    expect(itec?.campuses).toContain('nha_be');

    const meetRoom = extractRoomAndMeet('VTS_ONLINE007 https://meet.google.com/uim-asyo-jdr');
    expect(meetRoom.isOnline).toBe(true);
    expect(meetRoom.campus).toBe('online');
    expect(meetRoom.room).toBe('VTS_ONLINE007');
    expect(meetRoom.meetUrl).toBe('https://meet.google.com/uim-asyo-jdr');

    expect(extractRoomAndMeet('NB.PMA408').campus).toBe('nha_be');
    expect(extractRoomAndMeet('MLA.12').campus).toBe('mai_thi_luu');
    expect(extractRoomAndMeet('A.205').campus).toBe('trung_tam');
  });

  it('handles OU sequential half-semester courses (học cuốn chiếu) without false conflicts', () => {
    const parsed = parseOuCatalogRows(SAMPLE_OU_CATALOG_ROWS);
    const fina1 = parsed.groups.find((g) => g.courseCode === 'FINA5331')!;
    const fina2 = parsed.groups.find((g) => g.courseCode === 'FINA5346')!;

    // Both are Thu 4 & Thu 7 Tiết 1-5, but FINA5331 ends 24/03 and FINA5346 starts 31/03!
    expect(findFirstConflict(fina1, fina2)).toBeNull();

    // Whereas ITEC4402|IT2402-01 (Thu 4 Tiết 1-5 on 24/02-17/03) DOES conflict with FINA5331!
    const itec4402Thu4 = parsed.groups.find((g) => g.id === 'ITEC4402|IT2402-01')!;
    const conflict = findFirstConflict(fina1, itec4402Thu4);
    expect(conflict).not.toBeNull();
    expect(conflict?.overlappingPeriods).toEqual([1, 2, 3, 4, 5]);
  });

  it('merges multiple Excel exports cleanly without duplicating identical groups', () => {
    const first = parseOuCatalogRows(SAMPLE_OU_CATALOG_ROWS).groups;
    const extraRows: unknown[][] = [
      ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
      // Duplicate of existing group
      ['GLAW1315', 'Pháp luật đại cương', 'IT2401', 3, 'DH24IT01', 3, 1, 5, 'NB.B303', 'L.X.Hoàng', '23/02/27 đến 30/03/27'],
      // Brand new group from another faculty
      ['POLI1208', 'Tư tưởng Hồ Chí Minh', 'AC2401', 2, 'DH24AC01', 7, 7, 4, 'MLA.12', 'N.T.Hương', '27/02/27 đến 27/03/27'],
    ];
    const second = parseOuCatalogRows(extraRows).groups;
    const merged = mergeCatalogGroups(first, second);

    expect(merged).toHaveLength(10);
    const glaw = merged.find((g) => g.id === 'GLAW1315|IT2401')!;
    expect(glaw.patterns).toHaveLength(1); // Not duplicated!
  });

  it('generates optimal conflict-free combinations respecting busy slots & campus rules', () => {
    const catalog = parseOuCatalogRows(SAMPLE_OU_CATALOG_ROWS).groups;
    const reqs = [
      { courseCode: 'ITEC2303', preferredLecturer: '', pinnedGroupId: '' },
      { courseCode: 'ITEC4402', preferredLecturer: '', pinnedGroupId: '' },
      { courseCode: 'GLAW1315', preferredLecturer: '', pinnedGroupId: '' },
    ];

    // Unfiltered: multiple valid combinations found, sorted by most days off
    const solved = generateOptimalSchedules(catalog, reqs, DEFAULT_PLANNER_FILTERS);
    expect(solved.results.length).toBeGreaterThan(0);
    // Verify top result has zero internal conflicts
    const top = solved.results[0];
    expect(top.totalCredits).toBe(9);
    for (let i = 0; i < top.groups.length; i++) {
      for (let j = i + 1; j < top.groups.length; j++) {
        expect(findFirstConflict(top.groups[i], top.groups[j])).toBeNull();
      }
    }

    // Block all of Thứ 2 (2|1..2|5) and restrict strictly to CS Nhà Bè (+ Online)
    const filtered = generateOptimalSchedules(catalog, reqs, {
      ...DEFAULT_PLANNER_FILTERS,
      busySlots: ['2|1', '2|2', '2|3', '2|4', '2|5'],
      campusMode: 'only_nha_be',
    });
    expect(filtered.results.length).toBeGreaterThan(0);
    for (const opt of filtered.results) {
      for (const g of opt.groups) {
        expect(g.campuses.every((c) => c === 'nha_be' || c === 'online')).toBe(true);
      }
    }
  });

  it('hides swap eligibility for 1/1 single courses and 1/1 LT+TH pairs, enabling only >= 2 valid units', () => {
    const rows: unknown[][] = [
      ['Mã MH', 'Tên môn học', 'Nhóm tổ', 'Số tín chỉ', 'Lớp', 'Thứ', 'Tiết bắt đầu', 'Số tiết', 'Phòng', 'Giảng viên', 'Thời gian học'],
      // Single course with only 1 group -> NOT swappable (1/1)
      ['BADM2304', 'Quản trị marketing', 'IM2402', 3, 'DH24IM02', 7, 1, 5, 'NB.B201', 'GV A', '16/01/27 đến 20/02/27'],
      // Split LT + TH with 1 LT and 1 TH -> 2 catalog rows but ONLY 1/1 valid registration pair -> NOT swappable!
      ['ITEC3406', 'Phát triển HTTTQL', 'IM2402', 3, 'DH24IM02', 6, 1, 5, 'NB.A101', 'GV B', '15/01/27 đến 19/02/27'],
      ['ITEC3406', 'Phát triển HTTTQL', 'IM2402-01', 3, 'DH24IM02', 6, 7, 4, 'NB.PMA408', 'GV B', '15/01/27 đến 19/02/27'],
      // Split LT + TH with 1 LT and 2 TH -> 2/2 valid pairs -> YES swappable!
      ['ITEC4415', 'Thiết kế Web', 'IM2402', 3, 'DH24IM02', 3, 1, 5, 'NB.A102', 'GV C', '12/01/27 đến 16/02/27'],
      ['ITEC4415', 'Thiết kế Web', 'IM2402-01', 3, 'DH24IM02', 4, 1, 4, 'NB.PMA405', 'GV C', '13/01/27 đến 17/02/27'],
      ['ITEC4415', 'Thiết kế Web', 'IM2402-02', 3, 'DH24IM02', 4, 7, 4, 'NB.PMA405', 'GV C', '13/01/27 đến 17/02/27'],
      // Split LT + TH with 2 TH where 1 TH conflicts internally with its own LT -> only 1 valid unit -> NOT swappable!
      ['ITEC9999', 'Môn kiểm thử nội bộ', 'IM2402', 3, 'DH24IM02', 2, 1, 5, 'NB.A103', 'GV D', '11/01/27 đến 15/02/27'],
      ['ITEC9999', 'Môn kiểm thử nội bộ', 'IM2402-01', 3, 'DH24IM02', 2, 1, 4, 'NB.PMA401', 'GV D', '11/01/27 đến 15/02/27'],
      ['ITEC9999', 'Môn kiểm thử nội bộ', 'IM2402-02', 3, 'DH24IM02', 2, 7, 4, 'NB.PMA401', 'GV D', '11/01/27 đến 15/02/27'],
      // Single course with 2 groups -> YES swappable!
      ['GLAW1315', 'Pháp luật đại cương', 'IM2401', 3, 'DH24IM01', 5, 1, 5, 'NB.B301', 'GV E', '14/01/27 đến 18/02/27'],
      ['GLAW1315', 'Pháp luật đại cương', 'IM2402', 3, 'DH24IM02', 5, 7, 5, 'NB.B302', 'GV E', '14/01/27 đến 18/02/27'],
    ];
    const catalog = parseOuCatalogRows(rows).groups;
    const swappable = getSwappableCourseCodes(catalog);

    expect(swappable.has('BADM2304')).toBe(false);
    expect(swappable.has('ITEC3406')).toBe(false);
    expect(swappable.has('ITEC9999')).toBe(false);
    expect(swappable.has('ITEC4415')).toBe(true);
    expect(swappable.has('GLAW1315')).toBe(true);
  });
});
