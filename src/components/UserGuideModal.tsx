import { useEffect, useRef, useState } from 'react';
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
  ZoomIn,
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

interface ZoomedGuideImage {
  src: string;
  alt: string;
  caption: string;
}

function GuideImageCard({
  src,
  alt,
  caption,
  onZoom,
}: {
  src: string;
  alt: string;
  caption: string;
  onZoom: (img: ZoomedGuideImage) => void;
}) {
  return (
    <figure className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
      <button
        type="button"
        onClick={() => onZoom({ src, alt, caption })}
        className="group relative block w-full text-left cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        aria-label={`Phóng to ảnh: ${alt}`}
      >
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className="w-full h-auto block bg-slate-950"
        />
        <span className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950/85 text-white text-[10.5px] font-semibold border border-white/15 shadow-md group-hover:bg-sky-600 transition">
          <ZoomIn className="w-3 h-3 shrink-0" />
          Phóng to
        </span>
      </button>
      <figcaption className="px-3 py-2 text-[11px] text-slate-400 border-t border-slate-800/80 leading-snug">
        {caption}
      </figcaption>
    </figure>
  );
}

export function UserGuideModal({ open, onClose }: UserGuideModalProps) {
  const [section, setSection] = useState<GuideSectionId>('start');
  const [zoomed, setZoomed] = useState<ZoomedGuideImage | null>(null);
  const tabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // QA13: Bring active section pill smoothly into view on mobile horizontal strip
  useEffect(() => {
    if (!open) return;
    const btn = tabButtonRefs.current[section];
    if (btn && typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [section, open]);

  useEffect(() => {
    if (!zoomed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomed(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomed]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Hướng dẫn sử dụng OUMate"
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

        {/* QA13: Mobile section dropdown + horizontal scrollable pills with right-side cue */}
        <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-800 bg-slate-950/60 space-y-2 shrink-0">
          <div className="sm:hidden flex items-center gap-2">
            <label htmlFor="guide-section-select" className="text-[11px] font-semibold text-slate-400 shrink-0">
              Chủ đề:
            </label>
            <select
              id="guide-section-select"
              value={section}
              onChange={(e) => setSection(e.target.value as GuideSectionId)}
              className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs sm:text-sm font-semibold text-white"
            >
              {GUIDE_TABS.map((t, idx) => (
                <option key={t.id} value={t.id}>
                  {idx + 1}/{GUIDE_TABS.length} · {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="relative">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pr-6 sm:pr-0">
              {GUIDE_TABS.map((t) => {
                const Icon = t.icon;
                const active = section === t.id;
                return (
                  <button
                    key={t.id}
                    ref={(el) => {
                      tabButtonRefs.current[t.id] = el;
                    }}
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
            <div
              aria-hidden="true"
              className="sm:hidden pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-slate-950 to-transparent"
            />
          </div>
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
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="font-bold text-white text-sm">1. Nạp TKB chính thức &amp; Link lớp Online</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Đăng nhập <a href="https://tienichsv.ou.edu.vn/#/tkb-hocky" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline font-mono font-semibold">tienichsv.ou.edu.vn</a> → <strong>Thời khóa biểu dạng học kỳ</strong> (1) → chọn <strong>Thời khóa biểu cá nhân</strong> (2) → bấm <strong>Xuất Excel</strong> (3).</li>
                  <li>Vào tab <strong>Lịch học</strong> → bấm <strong>Import TKB .xlsx</strong> → chọn đúng cơ sở học (hoặc tự thêm cơ sở mới trong <em>Cài đặt → Khung giờ cơ sở OU</em>).</li>
                  <li>Với buổi <strong>Online</strong>, bấm biểu tượng bút chì để gắn sẵn link Google Meet / Teams / Zoom cho từng môn. Dùng <strong>Xuất .ics</strong> để nhập vào Apple/Google Calendar.</li>
                </ol>

                <GuideImageCard
                  src="/guides/guide-tkb-export.jpg"
                  alt="Hướng dẫn xuất Excel Thời khóa biểu trên tienichsv.ou.edu.vn"
                  caption="Minh họa trên tienichsv.ou.edu.vn: (1) Thời khóa biểu dạng học kỳ → (2) Chọn TKB cá nhân (cho TKB chính) hoặc Khoa/Môn học (cho Xếp ĐKMH) → (3) Bấm Xuất Excel (.xlsx)."
                  onZoom={setZoomed}
                />

                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed">
                  <strong>Mẹo trên điện thoại:</strong> Nếu mở <code>tienichsv.ou.edu.vn</code> bằng trình duyệt điện thoại mà không thấy nút <strong>Xuất Excel</strong>, hãy vuốt ngang thanh công cụ hoặc bật <strong>Trang web cho máy tính (Desktop Site)</strong> (Chrome: Bấm <code>⋮</code> → tick <em>Trang web cho máy tính</em>; Safari iPhone: Bấm biểu tượng thanh địa chỉ → <em>Yêu cầu trang web cho máy tính</em>).
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="font-bold text-white text-sm">2. Lịch thi &amp; Đếm ngược</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Vào <a href="https://tienichsv.ou.edu.vn/#/lichthi" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline font-mono font-semibold">tienichsv.ou.edu.vn/#/lichthi</a> → <strong>Xem lịch thi</strong> (1) → chọn đúng học kỳ và <strong>Lịch thi học kỳ cá nhân</strong> (2) → bấm <strong>Xuất Excel</strong> (3).</li>
                  <li>Mở <strong>Lịch học → Lịch thi</strong> → bấm <strong>Nhập Lịch thi .xlsx</strong>. App tự đọc chuẩn ngày thi, phòng thi, giờ bắt đầu, đếm ngược trên <strong>Trang chủ</strong>, hiển thị vào tuần thi tương ứng và tùy chọn tạo Task nhắc trước giờ thi.</li>
                </ol>

                <GuideImageCard
                  src="/guides/guide-exam-export.jpg"
                  alt="Hướng dẫn xuất Excel Lịch thi trên tienichsv.ou.edu.vn"
                  caption="Minh họa trên tienichsv.ou.edu.vn: (1) Xem lịch thi → (2) Chọn học kỳ & Lịch thi học kỳ cá nhân → (3) Bấm Xuất Excel (.xlsx)."
                  onZoom={setZoomed}
                />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="font-bold text-white text-sm">3. Đánh dấu buổi học, Chuyên cần 30% &amp; Ghi chú môn</div>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Đánh dấu buổi học đặc biệt:</strong> Chạm vào bất kỳ buổi học nào trên TKB để gắn nhãn <strong>Kiểm tra giữa kỳ</strong>, <strong>Thuyết trình</strong>, <strong>Báo cáo BTL</strong> hoặc <strong>Nghỉ học</strong>. Thẻ sẽ đổi màu nổi bật và có thể tự tạo Task nhắc deadline.</li>
                  <li><strong>Chuyên cần 30% (Quy chế OU):</strong> Chuyển sang góc nhìn <strong>Theo môn</strong> để bấm <code>+ / -</code> ghi nhận số buổi vắng; app tự tính tỷ lệ <code>%</code>, số buổi còn được phép nghỉ và cảnh báo khi chạm ngưỡng cấm thi <code>&gt; 30%</code>.</li>
                  <li><strong>Ghi chú gọn từng môn:</strong> Ngay dưới thanh chuyên cần của mỗi môn (hoặc trong hộp thoại bấm vào buổi học), bạn có thể lưu nhanh tỉ lệ điểm, link nhóm Zalo/Drive, mật khẩu LMS. App tự nhận diện link <code>https://...</code> để hiện nút <strong>Mở link nhanh</strong> 1 chạm.</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="font-bold text-white text-sm">4. Xếp lịch Đăng ký môn học (ĐKMH) trong 3 bước đơn giản</div>
                <ol className="list-decimal pl-5 space-y-1.5">
                  <li>
                    <strong>Bước 1: Nạp kho môn mở kỳ tới.</strong> Vào <a href="https://tienichsv.ou.edu.vn/#/tkb-hocky" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline font-mono font-semibold">tienichsv.ou.edu.vn/#/tkb-hocky</a> → chọn học kỳ mới → ở ô bước (2) trên ảnh mục 1 chọn <em>TKB khoa quản lý sinh viên</em> (có thể xuất thêm <em>TKB môn học</em> nếu đăng ký môn đại cương, học vượt hoặc GDTC) → bấm <strong>Xuất Excel</strong>. Sau đó mở <strong>Lịch học → Xếp ĐKMH</strong> để nạp gộp 1 hoặc nhiều file <code>.xlsx</code>.
                  </li>
                  <li>
                    <strong>Bước 2: Ghép lịch không trùng (Xếp Tự Động hoặc Xếp Thủ Công).</strong> Ở tab <strong>Xếp Tự Động</strong>, chọn các môn dự định học, (tuỳ chọn) chọn cơ sở, giảng viên hoặc tô đỏ các tiết bận → bấm <strong>Tìm lịch tối ưu</strong>. Hệ thống tự ghép đủ cặp <strong>Lý thuyết (LT) + Thực hành (TH)</strong> và kiểm tra trùng theo từng ngày học cuốn chiếu của OU. Bạn có thể chuyển chế độ <strong>Tổng hợp cả kỳ / Xem từng tuần</strong> (<code>‹ / ›</code>) và chạm trực tiếp vào ô môn học để <strong>Đổi nhóm</strong> riêng từng môn. Nếu thích tự ghép, chuyển sang tab <strong>Xếp Thủ Công</strong> để tick từng nhóm.
                  </li>
                  <li>
                    <strong>Bước 3: Lưu phương án chính &amp; dự phòng (Phương án đã lưu).</strong> Khi thấy lịch ưng ý, bấm <strong>Lưu làm phương án đăng ký</strong> để cất thành <strong>PA 1, PA 2, PA 3...</strong> (nên lưu sẵn 2–3 phương án dự phòng phòng trường hợp giờ mở cổng bị hết slot). Tới giờ đăng ký trên <a href="https://dkmh.ou.edu.vn/course-registration/" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline font-mono font-semibold">dkmh.ou.edu.vn</a>, mở tab <strong>Phương án đã lưu</strong>: Bảng đối chiếu bên dưới đã xếp đúng thứ tự cột <strong>Mã MH | Nhóm | Tổ | TC | Lớp | Giảng viên | Cơ sở</strong>, chỉ cần chạm vào <strong>Mã MH</strong> để copy 1 chạm dán vào ô lọc của trường.
                  </li>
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

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="font-bold text-white text-sm">3. Lấy link lịch LMS OU (.ics) để quét deadline tự động</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Đăng nhập <a href="https://lms.ou.edu.vn/" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline font-mono font-semibold">lms.ou.edu.vn</a> (đúng học kỳ hiện tại) → cuộn xuống cuối khung <strong>Lịch</strong> → bấm <strong>Quản lí theo dõi</strong> (1).</li>
                  <li>Ở trang <em>Quản lí theo dõi</em>, bấm nút màu cam <strong>Xuất lịch biểu</strong> (2).</li>
                  <li>Chọn <strong>Tất cả sự kiện</strong> (3) + <strong>Khoảng tùy chọn</strong> (4, dùng trọn 1 năm không lo hết hạn 60 ngày) → bấm <strong>Lấy địa chỉ mạng của lịch</strong> (5) → bấm <strong>Copy URL</strong> (6).</li>
                  <li>Đăng nhập <strong>Cloud Sync &amp; LMS OU</strong> trong <strong>Cài đặt &amp; Sync</strong> → dán vào ô <strong>Link lịch LMS OU (.ics)</strong> → bấm <strong>Lưu link LMS</strong> rồi bấm <strong>Quét LMS OU</strong>.</li>
                </ol>

                <div className="space-y-2.5 pt-1">
                  <GuideImageCard
                    src="/guides/guide-lms-step1.jpg"
                    alt="Bước 1 lấy link LMS: Bấm Quản lí theo dõi"
                    caption="Bước 1: Cuộn xuống cuối khung Lịch trên Bảng điều khiển LMS → bấm Quản lí theo dõi."
                    onZoom={setZoomed}
                  />
                  <GuideImageCard
                    src="/guides/guide-lms-step2.jpg"
                    alt="Bước 2 lấy link LMS: Bấm Xuất lịch biểu"
                    caption="Bước 2: Bấm nút màu cam Xuất lịch biểu ở bên phải màn hình."
                    onZoom={setZoomed}
                  />
                  <GuideImageCard
                    src="/guides/guide-lms-step3.jpg"
                    alt="Bước 3 lấy link LMS: Chọn Tất cả sự kiện, Khoảng tùy chọn, Lấy URL và Copy URL"
                    caption="Bước 3: Chọn Tất cả sự kiện (3) + Khoảng tùy chọn (4) → bấm Lấy địa chỉ mạng của lịch (5) → bấm Copy URL (6) để dán vào OUMate."
                    onZoom={setZoomed}
                  />
                </div>
              </div>
            </div>
          )}

          {section === 'gpa' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="font-bold text-white text-sm">1. Phân tích Bảng điểm, Cập nhật bổ sung &amp; Liên kết ĐRL</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Vào <a href="https://tienichsv.ou.edu.vn/#/diem" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline font-mono font-semibold">tienichsv.ou.edu.vn/#/diem</a> → <strong>Xem điểm</strong> (1) → bấm <strong>Xuất Excel</strong> (2) để tải file <code>Diem.xlsx</code>.</li>
                  <li>Mở tab <strong>Bảng điểm &amp; GPA</strong> → bấm <strong>Import Bảng điểm .xlsx</strong>. Hệ thống mặc định <strong>cập nhật bổ sung an toàn</strong>: Tự lọc môn điều kiện/miễn học (GDTC, GDQP, Tiếng Anh căn bản, Bảo lưu), không xóa môn kỳ cũ và không ghi đè điểm đã chốt hay tổng kết khi bạn tải nhầm file cũ.</li>
                  <li><strong>Tự động liên kết sang tab Điểm rèn luyện:</strong> Điểm ĐRL học kỳ, xếp loại và ĐRL tích lũy trong file bảng điểm tự động cập nhật sang tab <strong>Điểm rèn luyện</strong> (có đối chiếu <em>Trùng khớp / Chênh lệch</em> với minh chứng PDF). Nếu file mới có điểm ĐRL hoặc mã nhóm khác với bản đang lưu, app hiện bảng đối chiếu để bạn xác nhận trước khi lưu.</li>
                </ol>

                <GuideImageCard
                  src="/guides/guide-grades-export.jpg"
                  alt="Hướng dẫn xuất Excel Bảng điểm trên tienichsv.ou.edu.vn"
                  caption="Minh họa trên tienichsv.ou.edu.vn: (1) Chọn mục Xem điểm → (2) Bấm nút Xuất Excel (.xlsx)."
                  onZoom={setZoomed}
                />

                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed">
                  <strong>Mẹo trên điện thoại:</strong> Nếu chưa thấy nút <strong>Xuất Excel</strong> ở góc trên bên phải bảng điểm, hãy bật chế độ <strong>Trang web cho máy tính (Desktop Site)</strong> trên Chrome hoặc Safari.
                </div>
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
                  <li>Đăng nhập <a href="https://renluyensv.ou.edu.vn/" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline font-mono font-semibold">renluyensv.ou.edu.vn</a> → chọn học kỳ muốn xem → vào <strong>Xem kết quả rèn luyện</strong> → bấm <strong>In</strong> → chọn <strong>Lưu dưới dạng PDF</strong>.</li>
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
                  Mặc định hệ thống hiển thị màu <strong>Chuẩn cổng OU</strong> (Xanh dương Lý thuyết, Đỏ Thực hành / Lab, Xanh ngọc Online). Vào tab <strong>Lịch học (TKB)</strong> → bấm nút <strong>Bảng màu</strong> để chọn bộ màu gợi ý (<em>Đa sắc 6 màu, Minimal Workspace, Matcha &amp; Sage, Ocean Slate...</em>), dán dãy mã <code>#HEX</code> / link <code>coolors.co</code> hoặc gán màu cố định cho từng môn. Riêng tab <strong>Xếp ĐKMH</strong> có nút <strong>Màu ĐKMH</strong> độc lập hoàn toàn với TKB chính.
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
      {/* Full-Screen Tap-to-Zoom Lightbox for Guide Screenshots */}
      {zoomed && (
        <div
          className="fixed inset-0 z-[120] bg-slate-950/92 backdrop-blur-sm flex flex-col items-center justify-center p-3 sm:p-6"
          onClick={() => setZoomed(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Xem phóng to: ${zoomed.alt}`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[92dvh] flex flex-col gap-2.5"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs sm:text-sm font-semibold text-white truncate">
                {zoomed.alt}
              </span>
              <button
                type="button"
                onClick={() => setZoomed(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
                Đóng
              </button>
            </div>
            <div className="overflow-auto rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl">
              <img
                src={zoomed.src}
                alt={zoomed.alt}
                className="w-full h-auto block"
              />
            </div>
            <p className="text-xs text-slate-300 text-center leading-relaxed">
              {zoomed.caption}
            </p>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
