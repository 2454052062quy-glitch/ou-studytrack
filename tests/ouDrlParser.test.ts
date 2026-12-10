import { describe, expect, it } from 'vitest';
import {
  formatOuSemesterLabel,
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
});
