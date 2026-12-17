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
  ShieldCheck,
  Smartphone,
  Sparkles,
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
  { id: 'start', label: 'Bắt đầu & Riêng tư', icon: ShieldCheck },
  { id: 'tkb', label: 'TKB & Xếp ĐKMH', icon: CalendarDays },
  { id: 'lms', label: 'Tasks & LMS OU', icon: CheckSquare },
  { id: 'gpa', label: 'Bảng điểm & GPA', icon: GraduationCap },
  { id: 'drl', label: 'Điểm rèn luyện', icon: Award },
  { id: 'install', label: 'Cài App & Sync', icon: Smartphone },
  { id: 'personalize', label: 'Màu, Nền & Voice', icon: Sparkles },
];

export function UserGuideModal({ open, onClose }: UserGuideModalProps) {
  const [section, setSection] = useState<GuideSectionId>('start');

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm">
      <div className="w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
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
                Cách nhập TKB, xếp ĐKMH, quét LMS, tính GPA/ĐRL, cài App &amp; đồng bộ — dùng 100% offline.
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

        {/* Section Tabs (clean wrapped pills so all 7 sections are immediately visible on mobile without awkward clipping) */}
        <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-800 bg-slate-950/60 flex flex-wrap items-center gap-1.5 shrink-0">
          {GUIDE_TABS.map((t) => {
            const Icon = t.icon;
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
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
                  Dùng ngay không cần đăng nhập — Riêng tư tuyệt đối 100%
                </div>
                <p className="text-slate-300">
                  Mọi file Thời khóa biểu, Bảng điểm, Điểm rèn luyện, Task, ảnh nền &amp; voice đều được đọc và lưu <strong>trực tiếp trong bộ nhớ máy bạn (IndexedDB)</strong>. Hoạt động cả khi mất mạng và không ai khác có thể xem dữ liệu của bạn.
                </p>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-white text-sm">Lộ trình 3 phút cho sinh viên mới:</div>
                <ol className="list-decimal pl-5 space-y-1.5">
                  <li>
                    Vào tab <strong>Lịch học (TKB)</strong> → bấm <strong>Import TKB .xlsx</strong> để nạp thời khóa biểu từ <code>tienichsv.ou.edu.vn</code>.
                  </li>
                  <li>
                    Vào tab <strong>Bảng điểm &amp; GPA</strong> → bấm <strong>Import Bảng điểm .xlsx</strong> để xem biểu đồ GPA, giả lập điểm cuối kỳ và tự động lấy lịch sử ĐRL.
                  </li>
                  <li>
                    Vào tab <strong>Điểm rèn luyện</strong> → bấm <strong>Import PDF / Paste ĐRL</strong> với file in từ <code>renluyensv.ou.edu.vn</code> để theo dõi tiến độ từng Điều.
                  </li>
                  <li>
                    Cài app ra màn hình chính điện thoại (Android / iPhone) để mở nhanh toàn màn hình. Khi có bản cập nhật mới, chỉ cần chạm vào <strong>logo OUMate</strong> góc trên trái để làm mới.
                  </li>
                </ol>
              </div>
            </div>
          )}

          {section === 'tkb' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">1. Nạp TKB chính thức từ cổng sinh viên OU</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Đăng nhập <code>tienichsv.ou.edu.vn</code> → <strong>Thời khóa biểu dạng học kỳ</strong> → chọn <strong>Thời khóa biểu cá nhân</strong> → bấm <strong>Xuất Excel</strong>.</li>
                  <li>Vào tab <strong>Lịch học (TKB)</strong> → bấm <strong>Import TKB .xlsx</strong> → chọn đúng cơ sở học (hoặc thêm cơ sở mới trong <em>Cài đặt → Khung giờ tiết học theo cơ sở</em>) rồi tải file lên.</li>
                  <li>Với các buổi <strong>Online</strong>, bấm biểu tượng bút chì để gắn sẵn link Google Meet / Teams / Zoom cho từng môn.</li>
                  <li>Dùng nút <strong>Xuất .ics</strong> nếu muốn nhập thủ công 1 chạm vào Apple Calendar / Google Calendar.</li>
                </ol>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">2. Xếp lịch Đăng ký môn học (ĐKMH) trước mỗi kỳ</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Trong <code>tienichsv.ou.edu.vn/#/tkb-hocky</code>, chọn học kỳ sắp tới → xuất 1 hoặc nhiều file Excel (<em>TKB khoa quản lý SV</em>, <em>TKB môn học</em>, <em>TKB lớp xếp TKB</em>...).</li>
                  <li>Chuyển sang tab <strong>Xếp lịch ĐKMH</strong> trong mục <strong>Lịch học</strong> → tải gộp tất cả các file Excel lên.</li>
                  <li>Chọn các môn muốn đăng ký, chọn giảng viên/nhóm tổ ưa thích, đánh dấu tiết bận/ngày nghỉ → bấm <strong>Tìm lịch tối ưu</strong>. Hệ thống kiểm tra trùng theo từng ngày thực tế (hỗ trợ chuẩn <strong>môn học cuốn chiếu OU</strong>).</li>
                  <li>Lưu thành nhiều phương án dự phòng (<strong>PA 1, PA 2...</strong>) và bấm <strong>Copy mã ĐKMH</strong> khi tới giờ đăng ký.</li>
                </ol>
              </div>
            </div>
          )}

          {section === 'lms' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">1. Quản lý Task &amp; Tiến độ</div>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Bấm <strong>+ Thêm Task / ĐRL</strong> để tạo việc cần làm, chọn mức ưu tiên và các mốc nhắc trước deadline.</li>
                  <li>Kéo thanh tiến độ <code>0% → 100%</code> cho các task đang làm. Khi tick <strong>Hoàn thành (100%)</strong>, thanh kéo sẽ tự khóa tránh quẹt nhầm trên điện thoại (bấm <em>Mở lại</em> nếu cần sửa).</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">2. Cách lấy link lịch LMS OU (.ics) để quét deadline tự động</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Đăng nhập <code>lms.ou.edu.vn</code> (chọn đúng học kỳ hiện tại) → mở mục <strong>Lịch (Calendar)</strong> → kéo xuống dưới bấm <strong>Xuất lịch (Export calendar)</strong>.</li>
                  <li>Chọn <strong>Tất cả các sự kiện (All events)</strong> và <strong>Sắp tới và gần đây (Recent and next 60 days)</strong> → bấm <strong>Lấy URL lịch (Get calendar URL)</strong> rồi copy link <code>export_execute.php?...</code>.</li>
                  <li>Vào <strong>Cài đặt &amp; Sync</strong> (sau khi đăng nhập Cloud Sync) → dán vào ô <strong>Link lịch LMS OU (.ics)</strong> → bấm <strong>Lưu link LMS</strong> rồi bấm <strong>Quét LMS OU ngay lập tức</strong>.</li>
                </ol>
              </div>
            </div>
          )}

          {section === 'gpa' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">Phân tích Bảng điểm &amp; Giả lập điểm cuối kỳ chuẩn OU</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Vào <code>tienichsv.ou.edu.vn</code> → <strong>Xem điểm</strong> → bấm <strong>Xuất Excel</strong> để tải file <code>Diem.xlsx</code>.</li>
                  <li>Mở tab <strong>Bảng điểm &amp; GPA</strong> → bấm <strong>Import Bảng điểm .xlsx</strong>. App tự lọc môn điều kiện/miễn học (GDTC, GDQP, BHYT...) đúng quy chế OU và vẽ biểu đồ xu hướng GPA từng học kỳ.</li>
                  <li>Chuyển sang tab con <strong>Giả lập điểm</strong>: chọn tỷ lệ điểm quá trình – cuối kỳ (<code>50-50</code>, <code>40-60</code>, <code>30-70</code>, <code>20-80</code> hoặc tự nhập), nhập điểm quá trình → hệ thống tính ngay điểm thi cuối kỳ cần đạt cho từng mức <code>B / B+ / A / A+</code> và cập nhật GPA tích lũy dự kiến.</li>
                </ol>
              </div>
            </div>
          )}

          {section === 'drl' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">Theo dõi Điểm rèn luyện (Hỗ trợ cả Quy chế cũ &amp; TT 40/2026)</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Đăng nhập <code>renluyensv.ou.edu.vn</code> → chọn học kỳ muốn xem → vào <strong>Xem kết quả rèn luyện</strong> → bấm <strong>In</strong> → chọn <strong>Lưu dưới dạng PDF</strong>.</li>
                  <li>Vào tab <strong>Điểm rèn luyện</strong> → bấm <strong>Import PDF / Paste ĐRL</strong> → chọn đúng học kỳ (ví dụ <code>HK3 25–26</code> hay <code>HK1 26–27</code>) rồi thả file PDF vào.</li>
                  <li>Hệ thống tự áp đúng quy chế: kỳ <code>≤ 253</code> áp khung cũ (<code>20/25/20/25/10</code>, Khá từ 65đ); từ <code>HK1 26–27 (261+)</code> áp khung mới <strong>Thông tư 40/2026</strong> (<code>25/20/20/15/20</code>, Khá từ 70đ).</li>
                  <li>Bấm <strong>+ Thêm sự kiện</strong> để lưu các hoạt động ĐRL sắp mở đăng ký từ Facebook Đoàn–Hội và tạo Task nhắc săn slot trước giờ mở.</li>
                </ol>
              </div>
            </div>
          )}

          {section === 'install' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-sky-400" />
                  1. Cài đặt dạng App trên điện thoại
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Android (Chrome / Edge / Samsung Internet):</strong> bấm nút <strong>Cài App</strong> trên thanh đầu trang (hoặc menu <code>⋮ → Cài đặt ứng dụng</code>). Hỗ trợ vuốt Back, nhấn giữ biểu tượng mở nhanh 4 tab và bật Push Notification ngay.</li>
                  <li><strong>iPhone (Safari):</strong> bấm biểu tượng <strong>Chia sẻ (Share)</strong> ở giữa thanh dưới → chọn <strong>Thêm vào màn hình chính (Add to Home Screen)</strong> → mở app từ biểu tượng mới để bật Push Notification.</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm flex items-center gap-1.5">
                  <Cloud className="w-4 h-4 text-sky-400" />
                  2. Đồng bộ nhiều thiết bị (Cloud Sync) &amp; Push Notification
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Vào <strong>Cài đặt &amp; Sync → Tạo tài khoản mới</strong> (Email + Mật khẩu riêng) để đồng bộ TKB, Task, GPA, ĐRL giữa máy tính và điện thoại. Dữ liệu mỗi tài khoản được tách biệt hoàn toàn bằng bảo mật <strong>Supabase RLS</strong>.</li>
                  <li>Sau khi đăng nhập, bấm <strong>Bật Push trên thiết bị này</strong> và bật <strong>Báo cáo mỗi tối</strong> để nhận thông báo lịch học ngày mai.</li>
                </ul>
              </div>
            </div>
          )}

          {section === 'personalize' && (
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">1. Tùy chỉnh bảng màu Thời khóa biểu (#HEX)</div>
                <p>
                  Vào tab <strong>Lịch học (TKB)</strong> → bấm nút <strong>Bảng màu</strong> ở góc trên để chọn 1 trong 6 bảng màu có sẵn (<em>Minimal Workspace, Matcha &amp; Sage, Ocean Slate...</em>), dán dãy mã <code>#HEX</code> / link <code>coolors.co</code> hoặc gán màu cố định cho từng môn. Màu chữ sáng/tối tự cân bằng theo chuẩn tương phản WCAG.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm flex items-center gap-1.5">
                  <Bell className="w-4 h-4 text-amber-400" />
                  2. Hình nền, Avatar cắt khung &amp; Voice (.mp3 / .m4a)
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Mở mục <strong>Cá nhân hóa (Hình nền, Idol &amp; Voice)</strong> trong Cài đặt. Mọi ảnh và file âm thanh chỉ lưu riêng trên máy này.</li>
                  <li>Khi chọn ảnh <strong>Avatar</strong>, khung cắt ảnh sẽ tự mở cho phép bạn kéo căn mặt và phóng to/thu nhỏ; bất cứ lúc nào cũng bấm <strong>Chỉnh khung</strong> để căn lại.</li>
                  <li>Tải lên file <code>.mp3</code> / <code>.m4a</code> / <code>.wav</code> (≤ 5MB) để phát khi bấm <strong>Nghe voice</strong> trên trang Hôm nay hoặc tự động phát khen ngợi lúc bạn tick <strong>Hoàn thành Task</strong>.</li>
                  <li><strong>Lưu ý về âm báo ngoài màn hình khóa:</strong> trình duyệt không cho Web App tự phát <code>.mp3</code> chạy ngầm khi khóa máy (iOS/macOS dùng chuông mặc định của hệ thống). Riêng trên <strong>Android</strong>, bạn có thể vào <em>Cài đặt điện thoại → Ứng dụng → OUMate → Thông báo → Âm thanh</em> để chọn thẳng file <code>.mp3</code> trong máy làm nhạc chuông riêng cho app!</li>
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-800 flex items-center justify-between gap-3 bg-slate-900 shrink-0">
          <span className="text-[11px] text-slate-400 leading-snug min-w-0">
            <strong>OUMate</strong> • Phát triển bởi <strong>Nhan Pham</strong> (Bấm logo để tải bản mới).
          </span>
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
