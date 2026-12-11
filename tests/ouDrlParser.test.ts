import { describe, expect, it } from 'vitest';
import {
  buildCleanLinesFromPdfRows,
  classifyDrlScore,
  computeCappedDrlTotal,
  formatOuSemesterLabel,
  getOuDrlArticlesForSemester,
  isNewDrlRegulation,
  joinPdfRowRuns,
  normalizeOuSemesterKey,
  parseOuDrlText,
  rekeyDrlActivities,
} from '../src/lib/ouDrlParser';

const SAMPLE_OU_DRL_PDF_TEXT = `
KẾT QUẢ RÈN LUYỆN CỦA SV
Mã số sinh viên: 2454052062 Họ tên: Nguyễn Văn A
Ngày sinh: 01/01/2006 Giới tính: Nam
Niên khóa: 2024-2028 Khoa: Công nghệ thông tin
Ngành: Hệ thống thông tin quản lý Bậc/Hệ ĐT: Đại học chính quy (từ 2016)
STT MINH CHỨNG ĐIỂM SV ĐIỂM TỐI ĐA
Điều 2: Trách nhiệm, tinh thần và thái độ trong học
tập
4 20
Cuộc thi: “Tìm hiểu về tuyển dụng và chuẩn bị hành trình tìm việc
làm hiệu quả”
7
1 Tham gia 2
Cuộc thi học thuật trực tuyến “Tìm hiểu về Tài chính – Chứng
khoán”
3
2 Đúng từ 30/40 câu trở lên 2
Điều 3: Trách nhiệm tham gia các hoạt động chính
trị - xã hội, văn hóa, văn nghệ, thể thao, phòng
chống tội phạm, tệ nạn xã hộ
8 20
Báo cáo chuyển đề nhận biết và phòng tránh “Đa cấp bất chính và
lừa đảo công nghệ cao” năm 2026. Sinh viên chỉ chọn một trong
hai ngày sau
3
3 Tham gia ngày 11/10/2026 3
Chuyên đề tâm lý “Tâm lý People Pleasing trong tình yêu của giới
trẻ”
3
4 Tham gia 3
Cuộc thi trực tuyến “Tìm hiểu về Đoàn – Hội các cấp” 2
Tổng cộng: 15
11:01 10/12/26 In Kết Quả Rèn Luyện
about:blank 1/2
STT MINH CHỨNG ĐIỂM SV ĐIỂM TỐI ĐA
5 Đúng từ 16/20 câu trở lên 1
Minigame đoán từ trực tuyến “Find the beat” 2
6 Tham gia 1
Điều 4: Trách nhiệm công dân trong quan hệ cộng
đồng
3 15
Báo cáo chuyên đề “Thực hiện Ngày Pháp luật Việt Nam năm 2026
cho Viên chức - Người lao động và Người học”
3
7 Tham gia 3
Tổng cộng: 15
11:01 10/12/26 In Kết Quả Rèn Luyện
about:blank 2/2
`;

describe('ouDrlParser (OU In Kết Quả Rèn Luyện PDF & Paste)', () => {
  it('parses all 7 multi-page activities across Điều 2, 3, 4 totaling 15 points', () => {
    const result = parseOuDrlText(SAMPLE_OU_DRL_PDF_TEXT, '20261');

    expect(result.studentId).toBe('2454052062');
    expect(result.totalScore).toBe(15);
    expect(result.activities).toHaveLength(7);

    expect(result.articles.map((a) => [a.article, a.earnedScore, a.maxScore])).toEqual([
      [2, 4, 20],
      [3, 8, 20],
      [4, 3, 15],
    ]);

    // Verify cross-page split activity (#5) matched its Page 1 title cleanly!
    const crossPageItem = result.activities[4];
    expect(crossPageItem.article).toBe(3);
    expect(crossPageItem.eventName).toContain('Tìm hiểu về Đoàn – Hội các cấp');
    expect(crossPageItem.evidenceDetail).toBe('Đúng từ 16/20 câu trở lên');
    expect(crossPageItem.score).toBe(1);
    expect(crossPageItem.maxScore).toBe(2);
    expect(crossPageItem.format).toBe('online');

    // Verify Minigame detection (#6)
    expect(result.activities[5].eventType).toBe('Minigame');
    expect(result.activities[5].score).toBe(1);

    // Verify Điều 4 (#7)
    expect(result.activities[6].article).toBe(4);
    expect(result.activities[6].score).toBe(3);
  });

  it('normalizes 3-digit OU semester codes (253 -> 20253) and re-keys activities cleanly', () => {
    expect(normalizeOuSemesterKey('253')).toBe('20253');
    expect(normalizeOuSemesterKey('261')).toBe('20261');
    expect(normalizeOuSemesterKey('20253')).toBe('20253');
    expect(formatOuSemesterLabel('253')).toBe('HK3 (2025–2026) • 253');

    const parsed261 = parseOuDrlText(SAMPLE_OU_DRL_PDF_TEXT, '261');
    expect(parsed261.semesterKey).toBe('20261');

    const rekeyed253 = rekeyDrlActivities(parsed261.activities, '253');
    expect(rekeyed253.every((a) => a.semesterKey === '20253')).toBe(true);
    // IDs change deterministically so importing 253 never overwrites 20261
    expect(rekeyed253[0].id).not.toBe(parsed261.activities[0].id);
  });

  it('enforces dual-era OU regulations (Legacy <=253 vs TT 40/2026 >=261) and parses full 5-page HK253 PDF to exact 85 points', () => {
    // Regulation era checks
    expect(isNewDrlRegulation('253')).toBe(false);
    expect(isNewDrlRegulation('20253')).toBe(false);
    expect(isNewDrlRegulation('261')).toBe(true);
    expect(isNewDrlRegulation('20261')).toBe(true);

    expect(getOuDrlArticlesForSemester('253').map((a) => a.maxScore)).toEqual([20, 25, 20, 25, 10]);
    expect(getOuDrlArticlesForSemester('261').map((a) => a.maxScore)).toEqual([25, 20, 20, 15, 20]);

    // Rank thresholds: 68 is Khá under old rules (65-79), Trung bình under TT 40/2026 (50-69)!
    expect(classifyDrlScore(68, '253').label).toBe('Khá');
    expect(classifyDrlScore(68, '261').label).toBe('Trung bình');
    expect(classifyDrlScore(70, '261').label).toBe('Khá');
    expect(classifyDrlScore(45, '261').label).toBe('Yếu');
    expect(classifyDrlScore(30, '253').label).toBe('Kém');

    // Full 5-page HK3 2025-2026 (253) real PDF OCR including multi-line wrapped Item #15
    const REAL_HK253_PDF_TEXT = `
KẾT QUẢ RÈN LUYỆN CỦA SV
Mã số sinh viên: 2454052062 Họ tên: Phạm Tấn Quý
STT MINH CHỨNG ĐIỂM SV ĐIỂM TỐI ĐA
Điều 1: Đánh giá về ý thức học tập 24 20
Sinh viên có điểm trung bình tích luỹ với thang điểm 4 cụ thể. 20
1 Từ 3,60 đến 4,00 14
MINI GAME CHỦ ĐỀ “LEGAL EMOJI PICTIONARY” 3
2 Tham gia 1
[CNTT] SEMINAR | KỸ NĂNG VIẾT CV VÀ PHỎNG VẤN XIN VIỆC 1
3 THAM GIA 1
[CNTT] BCCD: KỸ NĂNG ĐỌC BÁO KHOA HỌC 1
4 THAM GIA 1
Kế hoạch số 264 /XD Báo cáo chuyên đề “Tổng quan công việc quản lý và giám sát công trình đường tại vùng Montérégie, thuộc tỉnh bang Québec, Canada”
5
5 Sinh viên tham gia 3
Cuộc thi trực tuyến Không Gian Văn Hóa Hồ Chí Minh, Đoàn Thanh niên Hội Sinh viên Khoa
2
6 Tham gia 1
Tổng cộng: 85
20:55 10/12/26 In Kết Quả Rèn Luyện
about:blank 1/5
STT MINH CHỨNG ĐIỂM SV ĐIỂM TỐI ĐA
Hội thảo học thuật Smit Seminar - Strategic Mindset, Integrated Touchpoints, Câu lạc bộ OMG tổ chức
5
7 Tham gia 3
Điều 2: Đánh giá về ý thức, kết quả chấp hành nội quy, quy định của nhà trường
25 25
Sinh viên chấp hành quy chế thi tại trường 5
8 Chấp hành 5
Chấp hành Quy định của Thư Viện 5
9 Chấp hành 5
Đóng học phí đúng hạn (Không có lệnh khóa MSSV trong học kỳ) 5
10 Chấp hành 5
Thực hiện đăng ký ngoại trú 5
11 Chấp hành 5
Sinh hoạt lớp với Giáo viên chủ nhiệm, Cố vấn học tập 5
12 Tham gia 5
Điều 3: Đánh giá về ý thức và kết quả tham gia các hoạt động chính trị - xã hội, văn hóa, văn nghệ, thể thao, phòng chống các tệ nạn xã hội.
31 20
Ngày hội việc làm năm 2026 5
13 Tham gia 3
Lễ tổng kết và vinh danh hành trình Mentoring 3
14 Tham gia 3
Tổng cộng: 85
20:55 10/12/26 In Kết Quả Rèn Luyện
about:blank 2/5
STT MINH CHỨNG ĐIỂM SV ĐIỂM TỐI ĐA
Khảo sát do phòng Công tác sinh viên và Truyền thông phụ trách 35
15
Khảo sát tổng hợp thông tin nhu cầu tìm
việc làm phục vụ công tác giới thiệu cho
người học trong ngày hội nghề nghiệp
1
[CNTT] Minigame PHÒNG CHỐNG MA TÚY 3
16 THAM GIA 1
[CNTT] Minigame RÁC NÀO VỀ ĐÂU 3
17 THAM GIA 1
CUỘC THI TRỰC TUYẾN "TÌM HIỂU VỀ HIẾN PHÁP VÀ PHÁP LUẬT TRONG KỶ NGUYÊN SỐ
3
18 Tham gia 3
Cuộc thi trực tuyến “Chinh phục tri thức – Bồi đắp lý tưởng” 2
19 Đúng từ 27/30 câu trở lên 1
Hoạt động trực tuyến "GIẢI MÃ CHÍNH QUYỀN SỐ" 2
20 Tham gia 1
Tổ chức hoạt động trực tuyến “Ánh sáng lý luận”
2
21 Tham gia 1
Tổ chức hoạt động trực tuyến “Ứng xử đẹp - Sống trách nhiệm”
2
22 Tham gia 1
Tổ chức hoạt động trực tuyến "Eco life"
2
Tổng cộng: 85
about:blank 3/5
STT MINH CHỨNG ĐIỂM SV ĐIỂM TỐI ĐA
23 Tham gia 1
Minigame Smart & Green - Câu lạc bộ LSC tổ chức 2
24 Tham gia 1
Minigame Mind Matrix Trace The Clue, Câu lạc bộ OMG tổ chức 2
25 Tham gia 1
KIỂM TRA, ĐÁNH GIÁ KẾT QUẢ HỌC TẬP NGHỊ QUYẾT
3
26 Tham gia 3
MINIGAME SINH VIÊN OU CÙNG CHUYỂN ĐỔI SỐ - Mùa hè xanh 2026
3
27 Tham gia 1
Phân tích chất lượng đoàn viên năm học 2025-2026 3
28 Hoàn thành 1
Cuộc thi trực tuyến tìm hiểu chủ nghĩa Mác Lê-nin 2
29 Tham gia 1
Khảo sát hoạt động Đoàn - Hội HK3 năm 2025-2026 2
30 Tham gia 1
MINIGAME "CRAFT CHỮ" - CLB Truyền Thông Trẻ tổ chức 3
31 Tham gia 1
MINIGAME: LẬT MẢNH TRĂNG THU 2
32 Tham gia 1
Tổng cộng: 85
about:blank 4/5
STT MINH CHỨNG ĐIỂM SV ĐIỂM TỐI ĐA
MINIGAME EXTENSIVE READING - WORD HUNT CHALLENGE 2
33 Tham gia 1
CLB SOL - Hoạt động truyền thông trực tuyến "Múa thủ ngữ ngắn"
1
34 Tham gia 1
MINIGAME "81 NĂM TRƯỜNG CA ĐỘC LẬP" 3
35 Tham gia 1
Điều 4: Đánh giá về phẩm chất công dân và quan hệ với cộng đồng
20 25
Hiến máu tình nguyện 10
36 Tham gia 10
Sinh viên chấp hành pháp luật và các quy định của Nhà nước
15
37 Tham gia 10
Tổng cộng: 85
about:blank 5/5
`;

    const parsed253 = parseOuDrlText(REAL_HK253_PDF_TEXT, '253');
    expect(parsed253.semesterKey).toBe('20253');
    expect(parsed253.activities).toHaveLength(37);
    // Verify wrapped Item #15 was captured cleanly!
    expect(parsed253.activities[14].evidenceDetail).toContain('ngày hội nghề nghiệp');
    expect(parsed253.activities[14].score).toBe(1);
    // Verify exact capped total = 20 + 25 + 20 + 20 = 85!
    expect(computeCappedDrlTotal(parsed253.activities, '253')).toBe(85);
    expect(parsed253.totalScore).toBe(85);
  });

  it('joins zero-gap Vietnamese PDF glyphs cleanly and prevents wrapped Điều headers from leaking into activity names', () => {
    const joined = joinPdfRowRuns([
      { x: 70.3, w: 6.3, str: '2' },
      { x: 76.7, w: 56.8, str: ' ' },
      { x: 119.2, w: 33.6, str: 'Đúng t' },
      { x: 152.8, w: 7.6, str: 'ừ' },
      { x: 160.5, w: 4.2, str: ' ' },
      { x: 163.6, w: 60.2, str: '30/40 câu tr' },
      { x: 223.8, w: 7.5, str: 'ở' },
      { x: 231.3, w: 4.2, str: ' ' },
      { x: 234.5, w: 15.2, str: 'lên' },
      { x: 249.7, w: 188.8, str: ' ' },
      { x: 391.3, w: 6.3, str: '2' },
    ]);
    expect(joined).toBe('2 Đúng từ 30/40 câu trở lên 2');

    const cleanLines = buildCleanLinesFromPdfRows([
      { minX: 63.9, text: 'STT MINH CHỨNG ĐIỂM SV ĐIỂM TỐI ĐA' },
      { minX: 51.0, text: 'Điều 2: Trách nhiệm, tinh thần và thái độ trong học' },
      { minX: 391.3, text: '4 20' },
      { minX: 51.0, text: 'tập' },
      { minX: 73.5, text: 'Cuộc thi: “Tìm hiểu về tuyển dụng”' },
      { minX: 497.1, text: '7' },
      { minX: 70.3, text: '1 Tham gia 2' },
      { minX: 73.5, text: 'Khảo sát do phòng Công tác sinh viên phụ trách 35' },
      { minX: 119.2, text: 'Khảo sát tổng hợp thông tin nhu cầu tìm' },
      { minX: 67.1, text: '2 việc làm phục vụ công tác giới thiệu cho 1' },
      { minX: 119.2, text: 'người học trong ngày hội nghề nghiệp' },
      { minX: 73.5, text: 'MINIGAME SINH VIÊN OU CÙNG CHUYỂN ĐỔI SỐ - Mùa hè xanh' },
      { minX: 497.1, text: '3' },
      { minX: 73.5, text: '2026' },
      { minX: 67.1, text: '3 Tham gia 1' },
    ]);

    const parsed = parseOuDrlText(cleanLines.join('\n'), '20261');
    expect(parsed.activities).toHaveLength(3);
    expect(parsed.activities[0].eventName).toBe('Cuộc thi: “Tìm hiểu về tuyển dụng”');
    expect(parsed.activities[1].eventName).toBe('Khảo sát do phòng Công tác sinh viên phụ trách');
    expect(parsed.activities[1].evidenceDetail).toBe(
      'Khảo sát tổng hợp thông tin nhu cầu tìm việc làm phục vụ công tác giới thiệu cho người học trong ngày hội nghề nghiệp',
    );
    expect(parsed.activities[2].eventName).toBe(
      'MINIGAME SINH VIÊN OU CÙNG CHUYỂN ĐỔI SỐ - Mùa hè xanh 2026',
    );
  });
});
