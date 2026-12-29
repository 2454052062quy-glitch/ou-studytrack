import { describe, expect, it } from 'vitest';
import {
  calculateOuWeightedScore,
  computeGpaAnalytics,
  isExcludedFromOuGpa,
  parseOuTranscriptRows,
  planGpaGoal,
  requiredFinalScoreForTarget,
  simulateGpa,
} from '../src/lib/ouTranscriptParser';

const REAL_OU_TRANSCRIPT_ROWS: unknown[][] = [
  ['Stt', 'Mã MH', 'Nhóm/tổ môn học', 'Tên môn học', 'Số tín chỉ', 'Bài tập', 'Quá trình', 'Điểm thi', 'T2', 'Điểm TK (10)', 'Điểm TK (4)', 'Điểm TK (C)', 'Kết quả'],
  ['Học kỳ 1 - Năm học 2026 - 2027'],
  [1, 'BADM3326', 'IM2402', 'Dự báo trong kinh doanh', 3, '', '', '', '', '', '', '', ''],
  [2, 'GLAW1315', 'IT2401', 'Pháp luật đại cương', 3, '', '', '', '', '', '', '', ''],
  [3, 'ITEC2303', 'IM2402', 'Phân tích dữ liệu', 3, '', '', '', '', '', '', '', ''],
  [4, 'ITEC4402', 'IT2401', 'Quản trị hệ cơ sở dữ liệu', 3, '', '', '', '', '', '', '', ''],
  [5, 'MISY3301', 'IM2402', 'Hệ thống thông tin quản lý', 3, '', '', '', '', '', '', '', ''],
  [6, '_BHYT12T', '0', 'BHYT 12 tháng', 0, '', '', '', '', '', '', '', ''],
  ['- Điểm trung bình tích lũy hệ 4:', 3.81],
  ['- Số tín chỉ tích lũy:', 94],

  ['Học kỳ 3 - Năm học 2025 - 2026'],
  [1, 'BADM1379', 'IM2402', 'Quản trị dự án', 3, '', 9.8, 7, '', 8.4, 3.5, 'B+', ''],
  [2, 'DEDU0103', 'NHOM09', 'GDQP: Quân sự chung', 1, '', 8, 8, '', 8, 3.5, 'B+', ''],
  [3, 'DEDU0202', 'NHOM09', 'GDQP: Công tác QP', 2, '', 9, 9, '', 9, 4, 'A+', ''],
  [4, 'DEDU0204', 'NHOM09', 'GDQP: Kỹ thuật chiến đấu', 2, '', 6.8, 8, '', 7.4, 3, 'B', ''],
  [5, 'DEDU0301', 'NHOM09', 'GDQP: Đường lối QP', 3, '', 9, 9.3, '', 9.2, 4, 'A+', ''],
  [6, 'MATH2402', 'IM2402', 'Toán rời rạc', 4, '', 10, 10, '', 10, 4, 'A+', ''],
  [7, 'MISY4403', 'IM2402', 'Hệ thống quản lý nguồn lực doanh nghiệp', 3, '', 10, 10, '', 10, 4, 'A+', ''],
  [8, 'PEDU0201', 'NHOM09', 'GDTC1-Thể dục Phát triển chung', 1.5, '', 8.5, 8, '', 8.3, 3.5, 'B+', ''],
  [9, 'POLI1207', 'IM2401', 'Lịch sử Đảng Cộng sản Việt Nam', 2, '', 9.4, 7.8, '', 8.6, 4, 'A', ''],
  [10, 'POLI1208', 'IM2401', 'Tư tưởng Hồ Chí Minh', 2, '', 9.6, 8.8, '', 9.2, 4, 'A+', ''],
  ['- Điểm trung bình học kỳ hệ 4:', 3.89],
  ['- Số tín chỉ đạt học kỳ:', 14],
  ['- Điểm trung bình tích lũy hệ 4:', 3.81],
  ['- Số tín chỉ tích lũy:', 94],

  ['Học kỳ 2 - Năm học 2025 - 2026'],
  [1, 'ECON2304', 'IM2402', 'Kinh tế lượng', 3, '', 9.3, 8.5, '', 8.8, 4, 'A', ''],
  [2, 'ITEC2401', 'IM2402', 'Lập trình giao diện', 3, '', 10, 7.6, '', 8.6, 4, 'A', ''],
  [3, 'ITEC3401', 'IM2402', 'Phân tích thiết kế hệ thống', 4, '', 8.6, 8.8, '', 8.7, 4, 'A', ''],
  [4, 'POLI1205', 'IM2401', 'Kinh tế chính trị Mác - Lênin', 2, '', 9.7, 5.5, '', 7.6, 3, 'B', ''],
  [5, 'POLI1206', 'IM2401', 'Chủ nghĩa xã hội khoa học', 2, '', 10, 9, '', 9.5, 4, 'A+', ''],
  ['- Điểm trung bình học kỳ hệ 4:', 3.86],
  ['- Số tín chỉ đạt học kỳ:', 14],
  ['- Điểm rèn luyện học kỳ:', 78],
  ['- Xếp loại điểm rèn luyện:', 'Khá'],
  ['- Điểm rèn luyện tích lũy:', 83],

  ['Học kỳ 1 - Năm học 2025 - 2026'],
  [1, 'ACCO2301', 'IM2402', 'Nguyên lý kế toán', 3, '', 10, 8.3, '', 9.2, 4, 'A+', ''],
  [2, 'ITEC2502', 'IM2402', 'Cơ sở dữ liệu', 4, '', 10, 9.3, '', 9.6, 4, 'A+', ''],
  [3, 'ITEC2503', 'IM2402', 'Mạng máy tính', 4, '', 10, 7, '', 8.2, 3.5, 'B+', ''],
  [4, 'ITEC2504', 'IM2402', 'Lập trình hướng đối tượng', 4, '', 10, 7.5, '', 8.5, 4, 'A', ''],
  [5, 'POLI1304', 'AC2403', 'Triết học Mác - Lênin', 3, '', 9.2, 8.6, '', 8.9, 4, 'A', ''],
  [6, '_BHYT12T', '0', 'BHYT 12 tháng', 0, '', '', '', '', '', '', '', ''],
  ['- Điểm trung bình học kỳ hệ 4:', 3.89],
  ['- Số tín chỉ đạt học kỳ:', 18],
  ['- Điểm rèn luyện học kỳ:', 81],
  ['- Xếp loại điểm rèn luyện:', 'Tốt'],
  ['- Điểm rèn luyện tích lũy:', 84],

  ['Học kỳ 3 - Năm học 2024 - 2025'],
  [1, 'BADM1301', 'IM2402', 'Quản trị học', 3, '', 8.9, 9.2, '', 9.1, 4, 'A+', ''],
  [2, 'GENG1315', 'NBA101', 'Tiếng Anh nâng cao 5', 3, '', 9.7, 7.6, '', 8.7, 4, 'A', ''],
  [3, 'ITEC1310', 'IM2402', 'Hệ điều hành và kiến trúc máy tính', 3, '', 9, 8, '', 8.4, 3.5, 'B+', ''],
  [4, 'MATH1313', 'IM2402', 'Đại số tuyến tính', 3, '', 10, 9.2, '', 9.6, 4, 'A+', ''],
  [5, 'MISY2501', 'IM2402', 'Cấu trúc dữ liệu và giải thuật', 4, '', 10, 5.8, '', 7.5, 3, 'B', ''],
  ['- Điểm trung bình học kỳ hệ 4:', 3.66],
  ['- Số tín chỉ đạt học kỳ:', 16],
  ['- Điểm rèn luyện học kỳ:', 84],
  ['- Xếp loại điểm rèn luyện:', 'Tốt'],

  ['Học kỳ 2 - Năm học 2024 - 2025'],
  [1, 'GENG1313', 'NB8103', 'Tiếng Anh nâng cao 3', 3, '', 9.3, 6.8, '', 8.1, 3.5, 'B+', ''],
  [2, 'GENG1314', 'NB9203', 'Tiếng Anh nâng cao 4', 3, '', 9.7, 6.7, '', 8.2, 3.5, 'B+', ''],
  [3, 'ITEC1504', 'IT2403', 'Kỹ thuật lập trình', 4, '', 7.5, 9, '', 8.4, 3.5, 'B+', ''],
  [4, 'MATH1314', 'IM2402', 'Giải tích', 3, '', 9.2, 8.4, '', 8.8, 4, 'A', ''],
  [5, 'PEDU0204', 'NB_CL03', 'GDTC 2 (TC) - Cầu lông', 1.5, '', '', 8, '', 8, 3.5, 'B+', ''],
  [6, 'SEAS2301', 'IM2402', 'Kinh tế học đại cương', 3, '', 9.3, 8, '', 8.4, 3.5, 'B+', ''],
  ['- Điểm trung bình học kỳ hệ 4:', 3.59],
  ['- Số tín chỉ đạt học kỳ:', 16],
  ['- Điểm rèn luyện học kỳ:', 90],
  ['- Xếp loại điểm rèn luyện:', 'Xuất sắc'],

  ['Học kỳ 1 - Năm học 2024 - 2025'],
  [1, 'GENG1311', 'NB6103', 'Tiếng Anh nâng cao 1', 3, '', 9.6, 8.2, '', 8.9, 4, 'A', ''],
  [2, 'GENG1312', 'NB7203', 'Tiếng Anh nâng cao 2', 3, '', 9.7, 8.2, '', 9, 4, 'A+', ''],
  [3, 'ITEC1401', 'IM2402', 'Nhập môn tin học', 3, '', 10, 7.7, '', 8.6, 4, 'A', ''],
  [4, 'ITEC1505', 'IM2402', 'Cơ sở lập trình', 4, '', 9, 8.5, '', 8.7, 4, 'A', ''],
  [5, 'MATH1315', 'IM2402', 'Xác suất và Thống kê', 3, '', 9.9, 9.6, '', 9.8, 4, 'A+', ''],
  [6, 'TEST0001', '1720', 'Lịch thi xếp lớp tiếng Anh', 0, '', '', '', '', '', '', '', ''],
  [7, '_BHYTTN1', '0', 'Các khoản thu khác (TA)', 0, '', '', '', '', '', '', '', ''],
  ['- Điểm trung bình học kỳ hệ 4:', 4],
  ['- Số tín chỉ đạt học kỳ:', 16],
  ['- Điểm rèn luyện học kỳ:', 80],
  ['- Xếp loại điểm rèn luyện:', 'Tốt'],

  ['Bảo lưu'],
  [1, 'GENG0311', '', 'Tiếng Anh căn bản 1', 3, '', '', 'M', '', 'M', '', 'M', ''],
  [2, 'GENG0312', '', 'Tiếng Anh căn bản 2', 3, '', '', 'M', '', 'M', '', 'M', ''],
  [3, 'GENG0313', '', 'Tiếng Anh căn bản 3', 3, '', '', 'M', '', 'M', '', 'M', ''],
  [4, 'GENG0314', '', 'Tiếng Anh căn bản 4', 3, '', '', 'M', '', 'M', '', 'M', ''],
  [5, 'GENG0315', '', 'Tiếng Anh căn bản 5', 3, '', '', 'M', '', 'M', '', 'M', ''],
  [6, 'GENG4001', '', 'Chuẩn đầu ra tiếng Anh B1', 0, '', '', 'M', '', 'M', '', 'M', ''],
];

describe('ouTranscriptParser (Official OU GPA & DRL Extraction)', () => {
  it('matches official OU GPA (3.81) and accumulated credits (94) exactly', () => {
    const parsed = parseOuTranscriptRows(REAL_OU_TRANSCRIPT_ROWS);
    expect(parsed.skippedRows.map((r) => r.courseCode)).toEqual([
      '_BHYT12T',
      '_BHYT12T',
      'TEST0001',
      '_BHYTTN1',
    ]);

    const stats = computeGpaAnalytics(parsed.grades, parsed.semesters);
    expect(stats.accumulatedCredits).toBe(94);
    expect(stats.gpa4).toBe(3.81);
    expect(stats.academicRank).toBe('Xuất sắc');
    expect(stats.inProgressCredits).toBe(15);
    expect(stats.exemptCredits).toBe(15);
    expect(stats.conditionCredits).toBe(11); // 8 GDQP + 3 GDTC
    expect(stats.latestCumDrl).toBe(83);
  });

  it('extracts per-semester DRL history accurately', () => {
    const parsed = parseOuTranscriptRows(REAL_OU_TRANSCRIPT_ROWS);
    const drlByOrder = parsed.semesters
      .filter((s) => s.drlScore !== null)
      .map((s) => [s.semesterOrder, s.drlScore, s.drlRank]);

    expect(drlByOrder).toEqual([
      [20241, 80, 'Tốt'],
      [20242, 90, 'Xuất sắc'],
      [20243, 84, 'Tốt'],
      [20251, 81, 'Tốt'],
      [20252, 78, 'Khá'],
    ]);
  });

  it('simulates in-progress grades and retake improvements accurately', () => {
    const parsed = parseOuTranscriptRows(REAL_OU_TRANSCRIPT_ROWS);
    const inProgress = parsed.grades.filter((g) => g.inProgress);
    expect(inProgress).toHaveLength(5);

    // If all 5 current courses get A/A+ (4.0) -> (358.5 + 15*4) / 109 = 418.5 / 109 = 3.84
    const overrides: Record<string, number> = {};
    for (const c of inProgress) overrides[c.id] = 4.0;

    const sim = simulateGpa(parsed.grades, overrides);
    expect(sim.baseGpa4).toBe(3.81);
    expect(sim.simulatedCredits).toBe(109);
    expect(sim.simulatedGpa4).toBe(3.84);
    expect(sim.delta).toBe(0.03);
  });

  it('computes goal GPA requirement and ranks retake candidates by highest boost', () => {
    const parsed = parseOuTranscriptRows(REAL_OU_TRANSCRIPT_ROWS);
    const plan = planGpaGoal(parsed.grades, 3.85, 125);

    expect(plan.currentCredits).toBe(94);
    expect(plan.remainingCredits).toBe(31);
    expect(plan.requiredAvgGpa4).toBe(3.96);
    expect(plan.status).toBe('challenging');
    // MISY2501 (4 TC, 3.0 -> +4.0 pts) gives biggest single-course boost
    expect(plan.retakeRecommendations[0].courseCode).toBe('MISY2501');
  });

  it('calculates OU weighted QT/Final scores & exact required final exam targets', () => {
    // Verified against real OU transcript rows:
    // ITEC2504: QT 10, Final 7.5, 40-60 -> 8.5 (A, 4.0)
    expect(calculateOuWeightedScore(10, 7.5, 40)).toMatchObject({
      score10: 8.5,
      score4: 4.0,
      letter: 'A',
    });
    // GENG1312: QT 9.7, Final 8.2, 50-50 -> raw 8.95 -> rounded 9.0 (A+, 4.0)
    expect(calculateOuWeightedScore(9.7, 8.2, 50)).toMatchObject({
      score10: 9.0,
      score4: 4.0,
      letter: 'A+',
    });
    // MISY2501: QT 10, Final 5.8, 40-60 -> raw 7.48 -> rounded 7.5 (B, 3.0)
    expect(calculateOuWeightedScore(10, 5.8, 40)).toMatchObject({
      score10: 7.5,
      score4: 3.0,
      letter: 'B',
    });

    // Exact required final exam score with QT = 9.0, 40-60:
    // For A (8.5): 0.4*9.0 + 0.6*8.1 = 8.46 -> 8.5 (whereas 8.0 gives 8.4)
    expect(requiredFinalScoreForTarget(9.0, 40, 8.5)).toBe(8.1);
    // For A+ (9.0): 0.4*9.0 + 0.6*9.0 = 9.0 (whereas 8.9 gives 8.94 -> 8.9)
    expect(requiredFinalScoreForTarget(9.0, 40, 9.0)).toBe(9.0);
    // Impossible target: QT = 5.0, 50-50 cannot reach A+ (9.0) even with 10.0
    expect(requiredFinalScoreForTarget(5.0, 50, 9.0)).toBeNull();
    // Guaranteed target: QT = 10.0, 90-10 already guarantees A (8.5) even with 0.0
    expect(requiredFinalScoreForTarget(10.0, 90, 8.5)).toBe(0);

    // Extra custom simulated course impacts cumulative GPA accurately
    const parsed = parseOuTranscriptRows(REAL_OU_TRANSCRIPT_ROWS);
    const simWithCustom = simulateGpa(parsed.grades, {}, [
      { credits: 3, score4: 4.0, score10: 9.0 },
    ]);
    expect(simWithCustom.simulatedCredits).toBe(97);
    expect(simWithCustom.simulatedGpa4).toBe(3.82);
  });

  it('excludes Tiếng Anh căn bản (GENG0* / GEEN03010..03050) while keeping Tiếng Anh nâng cao & normal 9-char courses included', () => {
    expect(isExcludedFromOuGpa('GENG0311', 3, 'Tiếng Anh căn bản 1')).toBe(true);
    expect(isExcludedFromOuGpa('GENG0315', 3, 'Tiếng Anh căn bản 5')).toBe(true);
    expect(isExcludedFromOuGpa('GEEN03020', 3, 'Tiếng Anh căn bản 2')).toBe(true);
    expect(isExcludedFromOuGpa('SHCD0001', 1, 'Sinh hoạt công dân')).toBe(true);

    // Must NOT exclude Tiếng Anh nâng cao or regular 9-char OU courses starting with 0!
    expect(isExcludedFromOuGpa('GENG1311', 3, 'Tiếng Anh nâng cao 1')).toBe(false);
    expect(isExcludedFromOuGpa('GEEN03080', 3, 'Tiếng Anh nâng cao 3')).toBe(false);
    expect(isExcludedFromOuGpa('GEEN03100', 3, 'Tiếng Anh nâng cao 5')).toBe(false);
    expect(isExcludedFromOuGpa('GLAW03220', 3, 'Pháp luật đại cương')).toBe(false);
    expect(isExcludedFromOuGpa('PSYC03010', 3, 'Tâm lý học đại cương')).toBe(false);
    expect(isExcludedFromOuGpa('ACCO03010', 3, 'Nguyên lý kế toán')).toBe(false);

    // Real-world scenario: student studied GENG0312..0315 (low/high grades) + regular courses
    const rows: unknown[][] = [
      ['Stt', 'Mã MH', 'Nhóm', 'Tên môn học', 'Số tín chỉ', 'Quá trình', 'Điểm thi', 'Điểm TK (10)', 'Điểm TK (4)', 'Điểm TK (C)', 'Kết quả'],
      ['Học kỳ 1 - Năm học 2024 - 2025'],
      [1, 'GENG0312', '01', 'Tiếng Anh căn bản 2', 3, 5, 5, 5.0, 1.5, 'D+', ''],
      [2, 'GENG0313', '01', 'Tiếng Anh căn bản 3', 3, 5.5, 5.5, 5.5, 2.0, 'C', ''],
      [3, 'ITEC1401', '01', 'Nhập môn tin học', 3, 9, 9, 9.0, 4.0, 'A+', ''],
      [4, 'GEEN03080', '01', 'Tiếng Anh nâng cao 3', 3, 8, 8, 8.0, 3.5, 'B+', ''],
      ['- Điểm trung bình tích lũy hệ 4:', 3.75],
      ['- Số tín chỉ tích lũy:', 6],
    ];

    const parsed = parseOuTranscriptRows(rows);
    const stats = computeGpaAnalytics(parsed.grades, parsed.semesters);
    expect(stats.gpa4).toBe(3.75);
    expect(stats.accumulatedCredits).toBe(6);
    expect(stats.conditionCredits).toBe(6);
    expect(stats.officialCumGpa4).toBe(3.75);
    expect(stats.officialGpaDiff).toBe(0);
    expect(stats.officialCreditsDiff).toBe(0);

    // Self-healing: even legacy GradeRecords saved with isExcludedFromGpa = false still compute 3.75 & 6 TC!
    const legacyGrades = parsed.grades.map((g) =>
      g.courseCode.startsWith('GENG0') ? { ...g, isExcludedFromGpa: false } : g,
    );
    const healedStats = computeGpaAnalytics(legacyGrades, parsed.semesters);
    expect(healedStats.gpa4).toBe(3.75);
    expect(healedStats.accumulatedCredits).toBe(6);
    expect(healedStats.conditionCredits).toBe(6);
  });

  it('counts curriculum exempt (M) credits like GENG1313..1315 toward accumulatedCredits without entering GPA denominator', () => {
    const rows: unknown[][] = [
      ['Stt', 'Mã MH', 'Nhóm', 'Tên môn học', 'Số tín chỉ', 'Quá trình', 'Điểm thi', 'Điểm TK (10)', 'Điểm TK (4)', 'Điểm TK (C)', 'Kết quả'],
      ['Học kỳ 1 - Năm học 2024 - 2025'],
      [1, 'ITEC1401', '01', 'Nhập môn tin học', 3, 9, 9, 9.0, 4.0, 'A+', ''],
      [2, 'MATH1315', '01', 'Xác suất và Thống kê', 3, 8.2, 8.2, 8.2, 3.5, 'B+', ''],
      ['- Điểm trung bình tích lũy hệ 4:', 3.75],
      ['- Số tín chỉ tích lũy:', 15],
      ['Bảo lưu'],
      [1, 'GENG0311', '', 'Tiếng Anh căn bản 1', 3, '', 'M', 'M', '', 'M', ''],
      [2, 'GENG1313', '', 'Tiếng Anh nâng cao 3', 3, '', 'M', 'M', '', 'M', ''],
      [3, 'GENG1314', '', 'Tiếng Anh nâng cao 4', 3, '', 'M', 'M', '', 'M', ''],
      [4, 'GENG1315', '', 'Tiếng Anh nâng cao 5', 3, '', 'M', 'M', '', 'M', ''],
    ];

    const parsed = parseOuTranscriptRows(rows);
    const stats = computeGpaAnalytics(parsed.grades, parsed.semesters);
    expect(stats.gpa4).toBe(3.75);
    expect(stats.gradedCredits).toBe(6);
    expect(stats.exemptAccumulatedCredits).toBe(9);
    expect(stats.accumulatedCredits).toBe(15);
    expect(stats.officialCreditsDiff).toBe(0);

    const plan = planGpaGoal(parsed.grades, 3.8, 125);
    expect(plan.remainingCredits).toBe(110);
  });

  it('parses OU exam status tokens (VT, CT, H, W) and Ghi chú non-accumulated notes while still blocking invalid scores', () => {
    const rows: unknown[][] = [
      ['Stt', 'Mã MH', 'Nhóm', 'Tên môn học', 'Số tín chỉ', 'Quá trình', 'Điểm thi', 'Điểm TK (10)', 'Điểm TK (4)', 'Điểm TK (C)', 'Ghi chú'],
      ['Học kỳ 3 - Năm học 2025 - 2026'],
      [1, 'MATH2402', '01', 'Toán rời rạc', 4, 10, 10, 10, 4.0, 'A+', ''],
      [2, 'POLI1208', '01', 'Tư tưởng Hồ Chí Minh', 2, 8.5, 'VT', 0, 0, 'F', ''],
      [3, 'ECON2304', '01', 'Kinh tế lượng', 3, 'CT', 'CT', 'CT', '', 'CT', ''],
      [4, 'BADM1301', '01', 'Quản trị học', 3, 8, 'H', '', '', '', ''],
      [5, 'STAT1301', '01', 'Thống kê ứng dụng', 3, '', '', '', '', 'W', 'Rút môn'],
      [6, 'SPEC0101', '01', 'Môn kỹ năng riêng của khoa', 2, 9, 9, 9.0, 4.0, 'A+', 'Không tích lũy'],
      [7, 'BADX9999', '01', 'Môn điểm lỗi thật', 3, 12, 9, 12, 5, 'XYZ', ''],
    ];

    const parsed = parseOuTranscriptRows(rows);
    expect(parsed.invalidRows?.some((r) => r.courseCode === 'BADX9999')).toBe(true);
    expect(parsed.grades).toHaveLength(6);

    const poli = parsed.grades.find((g) => g.courseCode === 'POLI1208')!;
    expect(poli.score4).toBe(0);
    expect(poli.letterGrade).toBe('F');
    expect(poli.inProgress).toBe(false);
    expect(poli.isExcludedFromGpa).toBe(false);

    const econ = parsed.grades.find((g) => g.courseCode === 'ECON2304')!;
    expect(econ.score4).toBe(0);
    expect(econ.letterGrade).toBe('F');
    expect(econ.inProgress).toBe(false);

    const badm = parsed.grades.find((g) => g.courseCode === 'BADM1301')!;
    expect(badm.inProgress).toBe(true);

    const stat = parsed.grades.find((g) => g.courseCode === 'STAT1301')!;
    expect(stat.isExcludedFromGpa).toBe(true);
    expect(stat.inProgress).toBe(false);

    const spec = parsed.grades.find((g) => g.courseCode === 'SPEC0101')!;
    expect(spec.isExcludedFromGpa).toBe(true);

    const stats = computeGpaAnalytics(parsed.grades, parsed.semesters);
    expect(stats.gradedCredits).toBe(9);
    expect(stats.accumulatedCredits).toBe(4);
    expect(stats.gpa4).toBe(1.78);
    expect(stats.inProgressCredits).toBe(3);
  });
});
