# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary user:** Cá nhân một sinh viên Đại học Mở TP.HCM (OU), sử dụng hằng ngày trên MacBook (Chrome/Safari) và iPhone (iOS Safari PWA cài đặt tại màn hình chính).
- **Situation & job:** Quản lý toàn bộ lịch học, lịch thi, deadline LMS, điểm số, điểm rèn luyện (ĐRL) và phiên tập trung học tập trong một ứng dụng riêng tư, hoạt động tức thì kể cả khi ngoại tuyến.

## Product Purpose

**OUMate** (tên kỹ thuật trước đây: *OU StudyTrack*, package `ou-studytrack`) là trợ lý học tập cá nhân cho sinh viên OU, gom toàn bộ thông tin học vụ vào một nơi duy nhất và tự động nhắc nhở trước hạn chót. Thành công của sản phẩm là người dùng mở app trên iPhone hoặc MacBook có thể xem ngay hôm nay học gì, sắp tới có deadline/kỳ thi nào, tiến độ điểm số và ĐRL ra sao mà không phải kiểm tra rời rạc nhiều cổng thông tin.

## Positioning

- **0đ/tháng & tự làm chủ dữ liệu:** Tự host cá nhân trên Vercel + Supabase (1 tài khoản duy nhất, tắt đăng ký công khai) kết hợp Google Apps Script chạy 24/7 trên tài khoản `@ou.edu.vn`.
- **Offline-first PWA + đồng bộ đa kênh:** Lưu trữ cục bộ bằng IndexedDB (Dexie) để chạy ngay không cần mạng, đồng bộ đám mây qua Supabase, gửi Web Push (VAPID) tới màn hình khóa iPhone/Mac, đồng bộ 2 lịch Google Calendar (`TKB OU`, `LMS & Deadlines OU`) và gửi cảnh báo deadline qua Gmail.

## Operating Context

- **6 màn hình chính:** Tổng quan (`DashboardPage` — kèm thời tiết cơ sở Nhà Bè / 283 Lý Thường Kiệt, Focus Buddy & Focus Mode), Lịch học (`SchedulePage` — TKB, đánh dấu buổi học, lịch thi), Công việc (`TasksPage` — deadline LMS & cá nhân), Điểm số (`GradesPage` — bảng điểm & lập kế hoạch môn học), Điểm rèn luyện (`DrlPage`), và Cài đặt & Sync (`SettingsPage`).
- **Luồng nhập liệu thực tế:** Import TKB `.xlsx` từ cổng OU, import lịch thi, import bảng điểm, import/quản lý sự kiện ĐRL, và dán link LMS `.ics` theo từng học kỳ.

## Capabilities and Constraints

- **Ngôn ngữ:** Giao diện hoàn toàn bằng tiếng Việt.
- **Đa thiết bị PWA:** Phải hoạt động ổn định và tối ưu thao tác cho cả iPhone (iOS Safari PWA, safe-area, màn hình nhỏ) và MacBook (desktop).
- **Offline-first:** Mọi thao tác cốt lõi (xem TKB, quản lý task, xem điểm/ĐRL) hoạt động từ dữ liệu local (Dexie) ngay cả khi chưa kết nối Supabase.
- **Bảo mật cá nhân:** Chỉ phục vụ 1 tài khoản Supabase duy nhất; không có luồng đăng ký công khai.

## Brand Commitments

- **Tên gọi chính thức:** OUMate (tên hiển thị trong `index.html`: *OUMate — Trợ lý sinh viên OU*).
- **Biểu tượng:** `/icons/icon.svg` và `/icons/apple-touch-icon.png`.

## Evidence on Hand

- Mã nguồn ứng dụng hoàn chỉnh trong `src/` (`src/pages/`, `src/components/`, `src/db/`, `src/lib/`).
- Tài liệu thiết lập và vận hành thực tế tại `SETUP.md`, cấu hình dịch vụ nền tại `gas/Code.gs`, `supabase/schema.sql`, `api/`.

## Product Principles

1. **Tức thì và ngoại tuyến trước:** Dữ liệu cá nhân luôn sẵn sàng từ local storage; đồng bộ đám mây là lớp bổ trợ không chặn thao tác.
2. **Đúng ngữ cảnh sinh viên OU:** Hỗ trợ trực tiếp định dạng dữ liệu cổng OU (TKB `.xlsx` theo cơ sở Nhà Bè / 283 Lý Thường Kiệt, lịch thi, LMS `.ics`, bảng điểm, ĐRL).
3. **Nhắc việc chủ động, không bỏ sót:** Kết hợp hiển thị trong app với Push Notification, Google Calendar và Gmail 24/7.
4. **Một chạm trên di động, đầy đủ trên máy tính:** Trải nghiệm PWA trên iPhone phải gọn, dễ bấm; trên MacBook tận dụng không gian cho bảng kế hoạch và lịch.

## Accessibility & Inclusion

- Hỗ trợ chế độ sáng/tối (`data-theme="dark" | "light"` trong `index.html`) và tương thích thao tác cảm ứng trên iOS Safari PWA.
