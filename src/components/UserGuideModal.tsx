import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  Cloud,
  GraduationCap,
  HardDrive,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';

interface UserGuideModalProps {
  open: boolean;
  onClose: () => void;
}

type GuideSectionId =
  | 'start'
  | 'tkb'
  | 'lms'
  | 'gpa'
  | 'drl'
  | 'install'
  | 'personalize';

const GUIDE_TABS: { id: GuideSectionId; label: string; icon: typeof BookOpen }[] = [
  { id: 'start', label: 'Bắt đầu & Thời tiết', icon: ShieldCheck },
  { id: 'tkb', label: 'TKB, Lịch thi & ĐKMH', icon: CalendarDays },
  { id: 'lms', label: 'Tasks, LMS & Pomodoro', icon: CheckSquare },
  { id: 'gpa', label: 'Bảng điểm & GPA', icon: GraduationCap },
  { id: 'drl', label: 'Điểm rèn luyện', icon: Award },
  { id: 'install', label: 'Cài App, Sync & Backup', icon: Smartphone },
  { id: 'personalize', label: 'Màu, Nền & Voice', icon: Sparkles },
];

export function UserGuideModal({ open, onClose }: UserGuideModalProps) {
  const [section, setSection] = useState<GuideSectionId>('start');

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                Hướng dẫn sử dụng OUMate
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                TKB, Lịch thi, Chuyên cần 30%, Ghi chú môn, Pomodoro, GPA/ĐRL, Thời tiết &amp; Sao lưu, chạy 100% offline.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section tabs (clean wrap so all 7 sections stay visible without clipping) */}
        <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-800 bg-slate-950/60 flex flex-wrap items-center gap-1.5 shrink-0">
          {GUIDE_TABS.map((t) => {
            const Icon = t.icon;
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  active
                    ? 'bg-sky-600 text-white shadow'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 overflow-y-auto overflow-x-hidden space-y-4 text-xs text-slate-300 leading-relaxed break-words">
          {section === 'start' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1.5">
                <div className="font-bold text-emerald-300 text-sm">
                  Dùng ngay không cần đăng nhập • Riêng tư tuyệt đối 100%
                </div>
                <p className="text-slate-300">
                  Mọi file Thời khóa biểu, Lịch thi, Bảng điểm, Điểm rèn luyện, Ghi chú môn, Task, ảnh nền &amp; voice đều được xử lý và lưu <strong>trực tiếp trên máy bạn (IndexedDB)</strong>. Hoạt động cả khi mất mạng và không ai khác có thể xem dữ liệu của bạn.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">Lộ trình 3 phút cho sinh viên mới</div>
                <ol className="list-decimal pl-5 space-y-1.5">
                  <li>
                    Vào tab <strong>Lịch học (TKB)</strong> → bấm <strong>Import TKB .xlsx</strong> (và tab <strong>Lịch thi</strong> để nhập file Excel <em>Xem lịch thi</em>) từ <code>tienichsv.ou.edu.vn</code>.
                  </li>
                  <li>
                    Vào tab <strong>Bảng điểm &amp; GPA</strong> → bấm <strong>Import Bảng điểm .xlsx</strong> để xem biểu đồ GPA, giả lập điểm cuối kỳ và tự lấy lịch sử ĐRL.
                  </li>
                  <li>
                    Vào tab <strong>Điểm rèn luyện</strong> → bấm <strong>Import PDF / Paste ĐRL</strong> từ <code>renluyensv.ou.edu.vn</code> để theo dõi tiến độ từng Điều.
                  </li>
                  <li>
                    Cài app ra màn hình chính điện thoại (Android / iPhone). Ứng dụng tự động cập nhật bản mới (hoặc kiểm tra thủ công trong <strong>Cài đặt &amp; Sync</strong>).
                  </li>
                </ol>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm flex items-center gap-1.5">
                  <Bell className="w-4 h-4 text-sky-400 shrink-0" />
                  Chuông Thông báo, Thời tiết cơ sở &amp; Kẹt xe 2 chiều
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Chuông Thông báo (🔔):</strong> Góc trên màn hình tổng hợp tập trung mọi deadline gấp, lịch thi sắp tới, tiết học sắp diễn ra và cảnh báo thời tiết.</li>
                  <li><strong>Thẻ Thời tiết &amp; Kẹt xe 2 chiều:</strong> Tự bắt đúng cơ sở OU bạn có lịch học trong ngày. Bấm <strong>Tới trường / Đường về</strong> để mở trực tiếp lớp Kẹt xe Google Maps, bấm nút <code>⇄</code> để đảo chiều đi/về.</li>
                  <li>Bấm mũi tên mở rộng <code>▾</code> trên thẻ thời tiết để xem dự báo 6 giờ tới và lưu <strong>Khu vực nhà / phòng trọ</strong> (lưu riêng trên máy, không tải lên máy chủ) giúp tự đổi sang chỉ đường chiều về khi sắp tan học.</li>
                </ul>
              </div>
            </div>
          )}

          {section === 'tkb' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">1. Nạp TKB chính thức &amp; Link lớp Online</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Đăng nhập <code>tienichsv.ou.edu.vn</code> → <strong>Thời khóa biểu dạng học kỳ</strong> → chọn <strong>Thời khóa biểu cá nhân</strong> → bấm <strong>Xuất Excel</strong>.</li>
                  <li>Vào tab <strong>Lịch học</strong> → bấm <strong>Import TKB .xlsx</strong> → chọn đúng cơ sở học (hoặc tự thêm cơ sở mới trong <em>Cài đặt → Khung giờ cơ sở OU</em>).</li>
                  <li>Với buổi <strong>Online</strong>, bấm biểu tượng bút chì để gắn sẵn link Google Meet / Teams / Zoom cho từng môn. Dùng <strong>Xuất .ics</strong> để nhập vào Apple/Google Calendar.</li>
                </ol>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">2. Lịch thi &amp; Đếm ngược</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Vào <code>tienichsv.ou.edu.vn</code> → <strong>Xem lịch thi</strong> → bấm <strong>Xuất Excel</strong>.</li>
                  <li>Mở <strong>Lịch học → Lịch thi</strong> → bấm <strong>Nhập Lịch thi .xlsx</strong>. App tự đọc chuẩn ngày thi, phòng thi, giờ bắt đầu, đếm ngược trên <strong>Trang chủ</strong>, hiển thị vào tuần thi tương ứng và tùy chọn tạo Task nhắc trước giờ thi.</li>
                </ol>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">3. Đánh dấu buổi học, Chuyên cần 30% &amp; Ghi chú môn</div>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Đánh dấu buổi học đặc biệt:</strong> Chạm vào bất kỳ buổi học nào trên TKB để gắn nhãn <strong>Kiểm tra giữa kỳ</strong>, <strong>Thuyết trình</strong>, <strong>Báo cáo BTL</strong> hoặc <strong>Nghỉ học</strong>. Thẻ sẽ đổi màu nổi bật và có thể tự tạo Task nhắc deadline.</li>
                  <li><strong>Chuyên cần 30% (Quy chế OU):</strong> Chuyển sang góc nhìn <strong>Theo môn</strong> để bấm <code>+ / -</code> ghi nhận số buổi vắng; app tự tính tỷ lệ <code>%</code>, số buổi còn được phép nghỉ và cảnh báo khi chạm ngưỡng cấm thi <code>&gt; 30%</code>.</li>
                  <li><strong>Ghi chú gọn từng môn:</strong> Ngay dưới thanh chuyên cần của mỗi môn (hoặc trong hộp thoại bấm vào buổi học), bạn có thể lưu nhanh tỉ lệ điểm, link nhóm Zalo/Drive, mật khẩu LMS. App tự nhận diện link <code>https://...</code> để hiện nút <strong>Mở link nhanh</strong> 1 chạm.</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">4. Xếp lịch Đăng ký môn học (ĐKMH) trước mỗi kỳ</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Trong <code>tienichsv.ou.edu.vn/#/tkb-hocky</code>, chọn học kỳ tới → xuất 1 hoặc nhiều file Excel (<em>TKB khoa quản lý SV</em>, <em>TKB môn học</em>, <em>TKB lớp xếp TKB</em>...).</li>
                  <li>Mở <strong>Lịch học → Xếp ĐKMH</strong> → nạp gộp các file Excel, chọn môn, lọc giảng viên/tiết bận → bấm <strong>Tìm lịch tối ưu</strong> (hỗ trợ chuẩn <strong>học cuốn chiếu OU</strong>), lưu nhiều phương án <strong>PA 1, PA 2...</strong> và copy mã ĐKMH.</li>
                </ol>
              </div>
            </div>
          )}

          {section === 'lms' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">1. Tách riêng Học tập &amp; Việc cá nhân</div>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Tab <strong>Tasks</strong> hỗ trợ chuyển nhanh giữa <strong>Tất cả</strong>, <strong>Học tập</strong> (bài tập LMS, ĐRL, thi, kiểm tra, thuyết trình) và <strong>Cá nhân</strong> (gắn thẻ Sức khỏe, Tài chính, Việc nhà, Dự án riêng...).</li>
                  <li><strong>Đổi màu ưu tiên theo sự kiện:</strong> Các mục <strong>Thi cuối kỳ / Kiểm tra</strong> (đỏ dịu), <strong>Thuyết trình</strong> (cam), <strong>Báo cáo / BTL</strong> (tím) và <strong>Ưu tiên cao</strong> tự nổi bật với viền màu riêng đồng bộ TKB. Bấm chip <strong>Quan trọng</strong> để lọc nhanh ngay.</li>
                  <li><strong>Gọn nhẹ, không rườm rà %:</strong> Các sự kiện diễn ra theo giờ (<em>Thi cuối kỳ, Kiểm tra, Thuyết trình</em>) tự chuyển sang <strong>Đã diễn ra</strong> sau 2 tiếng mà không báo đỏ quá hạn; bài tập / báo cáo / việc cá nhân chỉ cần 1 chạm tick <strong>Hoàn thành</strong> (có <strong>Hoàn tác</strong> trong 5 giây).</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm flex items-center gap-1.5">
                  <Timer className="w-4 h-4 text-indigo-400 shrink-0" />
                  2. Pomodoro Khóa tập trung (Focus Mode)
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Bấm nút <strong>Tập trung</strong> trên Trang chủ / Tasks (hoặc bấm biểu tượng đồng hồ trên từng Task) để mở chế độ toàn màn hình.</li>
                  <li><strong>Khóa tập trung &amp; Toàn màn hình:</strong> Khi bấm <em>Bắt đầu</em>, app tự giữ sáng màn hình, bật khóa tập trung (giữ khóa kể cả khi <em>Tạm dừng</em>, chặn bấm Back nhầm trên Android) và yêu cầu nhấn giữ nút <strong>Giữ 3s để thoát</strong> nếu muốn rời giữa chừng. Có thêm nút phóng <strong>Toàn màn hình</strong> trên Android Chrome &amp; Máy tính.</li>
                  <li><strong>Âm thanh nền 100% Offline &amp; YouTube:</strong> Chọn âm lặp lại không tốn mạng (<em>Mưa rơi, Brown Noise, Gió dịu</em>) hoặc dán link YouTube Lofi/Piano bật chế độ <em>Lặp lại (Loop)</em>.</li>
                  <li><strong>Bạn đồng hành chuyển động:</strong> Chọn <em>Cây mầm</em> (lớn dần &amp; nở hoa khi hoàn thành 100%), <em>Mochi</em> đeo tai nghe, <em>Cà chua</em> hoặc <em>Tắt</em> nếu muốn tối giản.</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">3. Lấy link lịch LMS OU (.ics) để quét deadline tự động</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Đăng nhập <code>lms.ou.edu.vn</code> (đúng học kỳ hiện tại) → mở <strong>Lịch (Calendar)</strong> → bấm <strong>Xuất lịch (Export calendar)</strong>.</li>
                  <li>Chọn <strong>Tất cả các sự kiện</strong> + <strong>Sắp tới và gần đây (60 ngày)</strong> → bấm <strong>Lấy URL lịch</strong> và copy link <code>export_execute.php?...</code>.</li>
                  <li>Đăng nhập <strong>Cloud Sync &amp; LMS OU</strong> trong <strong>Cài đặt &amp; Sync</strong> → dán vào ô <strong>Link lịch LMS OU (.ics)</strong> → bấm <strong>Lưu link LMS</strong> rồi bấm <strong>Quét LMS OU</strong>.</li>
                </ol>
              </div>
            </div>
          )}

          {section === 'gpa' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">1. Phân tích Bảng điểm, Cập nhật bổ sung &amp; Liên kết ĐRL</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Vào <code>tienichsv.ou.edu.vn</code> → <strong>Xem điểm</strong> → bấm <strong>Xuất Excel</strong> để tải file <code>Diem.xlsx</code>.</li>
                  <li>Mở tab <strong>Bảng điểm &amp; GPA</strong> → bấm <strong>Import Bảng điểm .xlsx</strong>. Hệ thống mặc định <strong>cập nhật bổ sung an toàn</strong>: Tự lọc môn điều kiện/miễn học (GDTC, GDQP, Tiếng Anh căn bản, Bảo lưu), không xóa môn kỳ cũ và không ghi đè điểm đã chốt hay tổng kết khi bạn tải nhầm file cũ.</li>
                  <li><strong>Tự động liên kết sang tab Điểm rèn luyện:</strong> Điểm ĐRL học kỳ, xếp loại và ĐRL tích lũy trong file bảng điểm tự động cập nhật sang tab <strong>Điểm rèn luyện</strong> (có đối chiếu <em>Trùng khớp / Chênh lệch</em> với minh chứng PDF). Nếu file mới có điểm ĐRL hoặc mã nhóm khác với bản đang lưu, app hiện bảng đối chiếu để bạn xác nhận trước khi lưu.</li>
                </ol>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">2. Giả lập điểm cuối kỳ &amp; Lộ trình tốt nghiệp</div>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Chuyển sang tab con <strong>Giả lập điểm</strong>: Chọn tỷ lệ điểm quá trình – cuối kỳ (<code>50-50</code>, <code>40-60</code>, <code>30-70</code>, <code>20-80</code> hoặc tự nhập), nhập điểm quá trình → hệ thống tính ngay điểm thi cuối kỳ cần đạt cho từng mức <code>B / B+ / A / A+</code> và cập nhật GPA tích lũy dự kiến.</li>
                  <li>Mở <strong>Mục tiêu GPA &amp; Lộ trình tốt nghiệp</strong> để đặt GPA mục tiêu, tổng tín chỉ ngành và xem gợi ý các môn học cải thiện hiệu quả nhất.</li>
                </ul>
              </div>
            </div>
          )}

          {section === 'drl' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">1. Nhập PDF / Paste ĐRL chuẩn 2 quy chế &amp; Chống nhầm kỳ</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Đăng nhập <code>renluyensv.ou.edu.vn</code> → chọn học kỳ muốn xem → vào <strong>Xem kết quả rèn luyện</strong> → bấm <strong>In</strong> → chọn <strong>Lưu dưới dạng PDF</strong>.</li>
                  <li>Vào tab <strong>Điểm rèn luyện</strong> → bấm <strong>Import PDF / Paste ĐRL</strong> → chọn đúng <strong>Kỳ đích</strong> (tách biệt hoàn toàn với kỳ Thời khóa biểu) rồi thả file PDF vào và tick xác nhận kỳ đích trước khi lưu.</li>
                  <li><strong>Tự phát hiện sai quy chế:</strong> Kỳ <code>≤ 253</code> áp khung cũ (<code>20/25/20/25/10</code>, Khá từ 65đ); từ <code>HK1 26–27 (261+)</code> áp khung mới <strong>Thông tư 40/2026</strong> (<code>25/20/20/15/20</code>, Khá từ 70đ). Nếu nạp file kỳ cũ vào kỳ mới (hoặc ngược lại), app tự chặn và gợi ý chuyển đúng học kỳ.</li>
                </ol>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">2. Đối chiếu Bảng điểm ↔ PDF, Chống trùng &amp; Hoàn tác lần nhập</div>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Tự ghép &amp; Đối chiếu thông minh:</strong> Tự sửa lỗi PDF ngắt giữa âm tiết, phát hiện hoạt động gần trùng, giảm điểm hoặc vắng mặt trong file mới (mặc định giữ an toàn, chỉ thay đổi khi bạn xác nhận). Chạm biểu tượng bút chì để sửa tên hiển thị, bản sửa tay được giữ nguyên qua các lần nạp PDF sau.</li>
                  <li><strong>Đối chiếu hai nguồn:</strong> Khi kỳ đó có cả <em>Bảng điểm .xlsx</em> và <em>PDF minh chứng</em>, app tách bạch điểm minh chứng, dự báo từng Điều và điểm chính thức, đồng thời báo rõ <strong>Trùng khớp 100%</strong> hoặc <strong>Chênh lệch bao nhiêu điểm</strong>.</li>
                  <li><strong>Lịch sử nhập gần đây:</strong> Bấm <strong>Xem lịch sử nhập</strong> ngay trên trang ĐRL để <strong>Hoàn tác</strong> lần vừa nhập hoặc <strong>Chuyển kỳ</strong> nhanh nếu trước đó lưu nhầm học kỳ.</li>
                  <li>Bấm <strong>+ Thêm sự kiện</strong> để lưu hoạt động ĐRL sắp mở đăng ký và tạo Task nhắc săn slot trước giờ mở.</li>
                </ul>
              </div>
            </div>
          )}

          {section === 'install' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
                  1. Cài đặt dạng App trên điện thoại
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Android (Chrome / Edge / Samsung Internet):</strong> Bấm nút <strong>Cài App</strong> trên thanh đầu trang (hoặc menu <code>⋮ → Cài đặt ứng dụng</code>). Hỗ trợ vuốt Back, nhấn giữ biểu tượng mở nhanh 4 tab và bật Push Notification ngay.</li>
                  <li><strong>iPhone (Safari):</strong> Bấm biểu tượng <strong>Chia sẻ (Share)</strong> ở giữa thanh dưới → chọn <strong>Thêm vào màn hình chính (Add to Home Screen)</strong> → mở app từ biểu tượng mới để bật Push Notification.</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm flex items-center gap-1.5">
                  <Cloud className="w-4 h-4 text-sky-400 shrink-0" />
                  2. Đồng bộ nhiều thiết bị (Cloud Sync) &amp; Thông báo
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Vào <strong>Cài đặt &amp; Sync → Cloud Sync &amp; LMS OU → Tạo tài khoản mới</strong> (Email + Mật khẩu từ 6 ký tự, dùng ngay không cần cài đặt kỹ thuật) để tự động đồng bộ toàn bộ TKB, Lịch thi, Đánh dấu buổi học, Chuyên cần 30%, Ghi chú môn, Task, GPA, ĐRL và Bảng màu giữa máy tính và điện thoại. Dữ liệu mỗi tài khoản được tách biệt hoàn toàn bằng bảo mật <strong>Supabase RLS</strong>.</li>
                  <li><em>Riêng tư cục bộ:</em> Hình nền, Avatar, Voice <code>.mp3/.m4a</code> và Khu vực nhà chỉ lưu trên từng thiết bị, không tải lên Cloud.</li>
                  <li>Mở mục <strong>Thông báo &amp; Báo cáo tối</strong> để bấm <strong>Bật Push trên thiết bị này</strong>, bật <strong>Báo cáo mỗi tối</strong> (có thể chọn thêm <em>Gửi kèm Gmail</em>) và thử <strong>Cảnh báo Thời tiết</strong> trước giờ học.</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm flex items-center gap-1.5">
                  <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
                  3. Sao lưu &amp; Khôi phục Offline (.json)
                </div>
                <p>
                  Trong <strong>Cài đặt → Ứng dụng &amp; Sao lưu .json</strong>, bấm <strong>Xuất file .json</strong> để tải 1 file duy nhất chứa toàn bộ TKB, Lịch thi, Chuyên cần, Ghi chú môn, GPA, ĐRL &amp; Task. Khi đổi điện thoại hoặc dùng chế độ không đăng nhập, bấm <strong>Khôi phục .json</strong> là phục hồi nguyên vẹn.
                </p>
              </div>
            </div>
          )}

          {section === 'personalize' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">1. Tùy chỉnh bảng màu Thời khóa biểu (#HEX)</div>
                <p>
                  Vào tab <strong>Lịch học (TKB)</strong> → bấm nút <strong>Bảng màu</strong> để chọn 1 trong 6 bảng màu có sẵn (<em>Minimal Workspace, Matcha &amp; Sage, Ocean Slate...</em>), dán dãy mã <code>#HEX</code> / link <code>coolors.co</code> hoặc gán màu cố định cho từng môn. Màu chữ sáng/tối tự cân bằng theo chuẩn tương phản WCAG.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm flex items-center gap-1.5">
                  <Bell className="w-4 h-4 text-amber-400 shrink-0" />
                  2. Hình nền, Avatar cắt khung &amp; Voice (.mp3 / .m4a)
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Mở mục <strong>Cá nhân hóa &amp; Voice</strong> trong Cài đặt. Mọi ảnh và file âm thanh chỉ lưu riêng trên máy này.</li>
                  <li>Khi chọn ảnh <strong>Avatar</strong>, khung cắt ảnh tự mở cho phép kéo căn mặt và phóng to/thu nhỏ; bấm <strong>Chỉnh khung</strong> bất cứ lúc nào để căn lại.</li>
                  <li>Tải lên file <code>.mp3</code> / <code>.m4a</code> / <code>.wav</code> (≤ 5MB) để phát khi bấm <strong>Nghe voice</strong>, lúc tick <strong>Hoàn thành Task</strong> hoặc khi xong phiên <strong>Pomodoro</strong>.</li>
                  <li><strong>Âm báo trên màn hình khóa:</strong> Trình duyệt không cho Web App phát <code>.mp3</code> chạy ngầm khi khóa máy. Riêng trên <strong>Android</strong>, vào <em>Cài đặt điện thoại → Ứng dụng → OUMate → Thông báo → Âm thanh</em> để chọn thẳng file <code>.mp3</code> trong máy làm nhạc chuông riêng cho app!</li>
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Clean 2-Line Footer (never wraps mid-parenthesis) */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-800 flex items-center justify-between gap-3 bg-slate-900 shrink-0">
          <div className="min-w-0 space-y-0.5 leading-snug">
            <div className="text-[11.5px] text-slate-300">
              <strong>OUMate</strong> • Phát triển bởi <strong>Nhan Pham</strong>
            </div>
            <div className="text-[10.5px] text-slate-500">
              Chạm logo OUMate để về nhanh trang Hôm nay.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
