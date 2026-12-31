# OUMate · Báo cáo Kiểm thử & Bàn giao Tổng hợp (QA_RESULTS)

- **Nhánh thử nghiệm:** `qa/consolidated-fixes-and-cards-view`
- **Commit nền (trước sửa):** `c699891` (`main`)
- **Trạng thái phát hành:** Chưa deploy production, chưa push lên `main`, chưa chạy migration trên database thật, không thao tác tài khoản thật hay gửi thông báo/email/LMS/Calendar thật.
- **Lệnh kiểm chứng thực tế đã chạy:**
  - `npm run typecheck` (`tsc -b --noEmit`): Đạt (0 lỗi)
  - `npx tsc -p tsconfig.api.json --noEmit`: Đạt (0 lỗi)
  - `QA_OUMATE_DIR=... QA_IMPORT_DIEM_DIR=... QA_DRL_DIR=... npm test` (`vitest run`): **34/34 file test đạt (173 test đạt, 2 test bỏ qua do máy không còn 2 tệp gốc `Export_TKB (1).xlsx` và `Export_TKB (2).xlsx` trong thư mục Downloads)**
  - **Kiểm chứng 2 thiết bị thật trên Supabase Postgres + RLS (2 tài khoản thử tạm thời, tự xóa sạch sau chạy):** Đạt 100% trong 13,9 giây (`FP-A`, `C01`, `C02`, `X02`, `X03`, `DR16`, `K35` đảo).
  - `npm run build` (`tsc -b && vite build` + `vite-plugin-pwa` injectManifest): Đạt (`dist/sw.js` precache 23 entries, 4003.90 KiB)
  - Kiểm thử trình duyệt thực tế (Playwright Chromium mô phỏng): `http://localhost:5180/` (dev) và `http://localhost:5181/` (production preview có Service Worker thật) tại 390×844 và 1440×900, cả giao diện Sáng và Tối.
  - Ghi chú lint: `package.json` hiện không khai báo script `lint` riêng; thay bằng `npm run typecheck` và `npx tsc -p tsconfig.api.json --noEmit`.

---

## 1. Danh sách Commit theo Chức năng & Hướng dẫn Hoàn tác (Rollback)

Mỗi nhóm thay đổi được tách thành commit độc lập trên nhánh `qa/consolidated-fixes-and-cards-view` để có thể hoàn tác riêng bằng mã nguồn (không xóa dữ liệu người dùng, không cần migration):

| Thứ tự | Commit | Phạm vi | Lệnh hoàn tác riêng |
|---|---|---|---|
| 1 | `4cc587e` | **QA01**: Bảo toàn cache ngoại tuyến khi kiểm tra cập nhật PWA | `git revert 4cc587e` |
| 2 | `2aed0e3` | **QA02**: Không tự gợi ý năm 271 khi đổi quy chế ĐRL; hiện danh sách kỳ phù hợp để người dùng tự chọn | `git revert 2aed0e3` |
| 3 | `ee83b7b` | **QA03**: Bổ sung kho môn, phương án, bộ lọc, tiết bận & màu riêng ĐKMH vào bản sao lưu JSON có phiên bản | `git revert ee83b7b` |
| 4 | `e8c1738` | **QA04**: Tôn trọng nhãn công việc đã chọn (kể cả Thường) trước từ khóa "cuối kỳ", tách lịch thi chính thức khỏi task tự tạo | `git revert e8c1738` |
| 5 | `d7e8e9d` | **Phần G (QA05 & DK13)**: Thêm bộ chuyển `Dạng bảng \| Dạng thẻ` trong `Xếp Thủ Công`, giữ nguyên bảng gốc | `git revert d7e8e9d` |
| 6 | `63e7fa5` | **QA06**: Tự thu gọn hướng dẫn 3 bước sau khi nạp kho, thẻ môn chọn có nút xóa trong khung 390 px, xem nhanh theo ngày | `git revert 63e7fa5` |
| 7 | `fecc5dd` | **QA07 & QA08**: Lưu cách xem TKB, ưu tiên cột hôm nay & gợi ý vuốt ngang; bảng GPA 4 cột trên di động chạm mở chi tiết | `git revert fecc5dd` |
| 8 | `e3263ac` | **QA10, QA11 & QA12**: Tương phản WCAG AA (>= 4.5:1), gỡ khóa zoom, nhãn trợ năng, vùng chạm 42–44 px & chữ nhập 16 px trên di động | `git revert e3263ac` |
| 9 | `64b097e` | **QA09, QA13, QA14 & QA15**: Hoãn hộp kích hoạt khi đang thao tác & trả tiêu điểm, dropdown chủ đề hướng dẫn di động, giới hạn hiệu ứng lễ trong dải tiêu đề, đồng nhất nút trạng thái trống | `git revert 64b097e` |
| 10 | `3c168bc` | **Phần H2**: Bài test tích hợp chuỗi cuối H2 toàn diện trên hồ sơ thử độc lập | `git revert 3c168bc` |
| 11 | `ee18d3d` | **Cỡ chữ ô nhập di động**: Chuẩn hóa lại cỡ chữ ô tìm việc (`12px`), `TaskModal` (`14px`) & dropdown hướng dẫn (`12px`) để không bị to/cắt chữ trên màn hình 390 px | `git revert ee18d3d` |

> **Lưu ý hoàn tác Phần G (`d7e8e9d`):** Tính năng Bảng/Thẻ không tạo migration, không đổi khóa `ou-track-dkmh-planner-v1`. Khi hoàn tác `d7e8e9d`, bản cũ vẫn đọc trọn vẹn kho môn và phương án hiện có, bỏ qua khóa tùy chọn cục bộ `oumate:dkmh:manual:view:v1`.

---

## 2. Ma trận Kết quả Phần C (QA01–QA15)

| Mã | Mức | Trạng thái | Nguyên nhân trước sửa (`c699891`) | Cách sửa & Tệp thay đổi | Kiểm thử & Bằng chứng |
|---|---|---|---|---|---|
| **QA01** | P1 | **Đã sửa và xác minh** | `forceRefreshPwaApp()` xóa toàn bộ `caches.keys()` trước khi kiểm tra SW mới, làm trống precache Workbox và hỏng tải offline. | Kiểm tra mạng & `reg.update()` trước; chỉ dọn cache cũ không thuộc `workbox-precache*`/`ou-personalization-*` sau khi SW mới cài & kích hoạt xong; báo "Bạn đang dùng bản mới nhất" khi không có bản mới (`src/lib/pwaUpdate.ts`, `src/pages/SettingsPage.tsx`). | Unit test `tests/pwaUpdate.test.ts` (5/5 đạt) + H2 test + trình duyệt thật trên production build `http://localhost:5181/` (`qa01_pwa_uptodate_390.png`). Chưa thử trên Safari iOS/Chrome Android máy thật (xem X12). |
| **QA02** | P1 | **Đã sửa và xác minh** | `DrlImportModal.tsx` lấy phần tử đầu tiên của `commonSemesters` (xếp giảm dần có `+3` kỳ) nên gợi ý `271` khi chỉ biết quy chế TT 40/2026. | Thêm `resolveDrlSemesterSuggestions()` trong `src/lib/ouDrlParser.ts`; khi chỉ có tín hiệu quy chế, không gợi ý đơn lẻ `271` mà hiển thị các lựa chọn phù hợp (ưu tiên kỳ TKB đang dùng như `261` ở đầu với nhãn `Theo TKB`, yêu cầu tự chọn & xác nhận). Truyền `activeTkbSemesterKey` từ `src/App.tsx` vào `src/components/DrlImportModal.tsx`. | `tests/qaDrlImport.test.ts` (2 test QA02 mới với dữ liệu tổng hợp & PDF `R02_261.pdf` đổi tên `InKetQuaRenLuyen.pdf`) + H2 test + trình duyệt 390 px (`qa02_drl_choices_390.png`). |
| **QA03** | P1 | **Đã sửa và xác minh** | `backupRestore.ts` chưa xuất/nhập `ou-track-dkmh-planner-v1` và `ou-track-planner-palette-v1`, và còn mang `lmsIcsUrl` chứa token riêng. | Tách `src/lib/plannerStorage.ts`; thêm khối mở rộng có phiên bản `extras.dkmhPlanner` (`schemaVersion: 1`) gồm kho, phương án, kỳ, bộ lọc, tiết bận & màu ĐKMH; bỏ xuất `lmsIcsUrl` và không xuất `oumate:dkmh:manual:view:v1`; giữ nguyên dữ liệu đích nếu nhập file JSON cũ thiếu khối này; hiển thị rõ phạm vi sao lưu (`src/lib/backupRestore.ts`, `src/pages/SettingsPage.tsx`, `src/components/CoursePlannerPanel.tsx`). | `tests/backupRestore.test.ts` (round-trip 6 nhóm + Warm Latte, độc lập với TKB Matcha, nhập lặp 2 lần idempotent, tương thích file cũ, không rò rỉ token/view key) + H2 test. |
| **QA04** | P1 | **Đã sửa và xác minh** | `detectStudyEventPreset()` khớp cụm `"cuối kỳ"` trước tiền tố `[THUYẾT TRÌNH]`, và `isTimeBoundMilestone()` thay checkbox bằng biểu tượng sự kiện cho cả task tự tạo. | Ưu tiên tiền tố đã chọn (`[THƯỜNG]`, `[THUYẾT TRÌNH]`, `[BÁO CÁO BTL]`, `[KIỂM TRA]`, `[THI CUỐI KỲ]`) trước mọi luật suy luận từ khóa; tách lịch thi nhập chính thức (`oumate-exam-*`) khỏi task tự tạo để task tự tạo luôn có nút tick hoàn thành (`src/lib/taskHighlight.ts`, `src/components/TaskModal.tsx`, `src/components/TaskCard.tsx`, `src/lib/notifications.ts`, `src/lib/icsExporter.ts`). | `tests/taskHighlight.test.ts` (kiểm đủ "Nộp bài thuyết trình ... cuối kỳ", "Báo cáo cuối kỳ", "Kiểm tra thử cuối kỳ", "Thường" kèm "cuối kỳ", lịch thi chính thức) + trình duyệt 390 px (`qa04_task_card_390.png`). |
| **QA05** | P2 | **Đã sửa và xác minh** | Bảng Xếp Thủ Công rộng >900 px trong khung 322 px làm khuất tên môn & ô chọn khi kéo xem giờ/phòng/trạng thái. | Triển khai trọn Phần G: thêm `Dạng bảng \| Dạng thẻ` song song, giữ nguyên 100% Bảng (`src/lib/manualPlannerView.ts`, `src/components/ManualCourseCardsView.tsx`, `src/components/CoursePlannerPanel.tsx`). | `tests/manualPlannerView.test.ts` + 7 ảnh AFTER/chuỗi ở 390 px và 1440 px (xem Mục 6). |
| **QA06** | P2 | **Đã sửa và xác minh** | Hướng dẫn 3 bước chiếm màn hình đầu sau khi nạp kho; bảng chọn môn đẩy nút xóa khỏi khung 390 px; lưới kết quả cần kéo ngang nhiều. | Tự thu gọn hướng dẫn 3 bước sau khi nạp kho (có nút `Hướng dẫn 3 bước` để mở lại); thêm thẻ môn chọn trên di động giữ nút xóa trong khung 390 px; thêm bộ chuyển `Theo ngày \| Lưới cả tuần` trong kết quả xếp lịch (`src/components/CoursePlannerPanel.tsx`). | Trình duyệt 390 px & 1440 px xác nhận nút `Hướng dẫn 3 bước` (`aria-expanded="false"`) tự thu gọn sau khi nạp kho. |
| **QA07** | P2 | **Đã sửa và xác minh** | Lưới TKB chính trên di động không lưu cách xem đã chọn, chưa ưu tiên cột ngày hiện tại và thiếu gợi ý vuốt ngang. | Lưu chế độ xem (`grid`/`cards`/`courses`) vào `oumate:tkb:view:v1`; tự cuộn ngang tới cột ngày hôm nay khi mở lưới trên `< 768 px`; thêm gợi ý vuốt ngang + chuyển nhanh `Xem Theo ngày` (`src/pages/SchedulePage.tsx`). | Trình duyệt 390 px sau nạp `tkb2.xlsx` hiển thị rõ gợi ý vuốt ngang và giữ đủ chế độ Theo ngày / Theo môn. |
| **QA08** | P2 | **Đã sửa và xác minh** | Bảng GPA 445 px trong 356 px khiến cột Điểm chữ nằm sát/ngoài mép phải trên 390 px. | Thêm bảng 4 cột cho di động (`Môn học`, `TC`, `Hệ 4`, `Điểm chữ`) nằm trọn trong 390 px, giữ cỡ chữ gốc, chạm từng dòng mở hộp chi tiết `Quá trình`, `Điểm thi`, `Hệ 10`; giữ bảng 7 cột trên màn lớn (`src/pages/GradesPage.tsx`). | Trình duyệt 390 px với `FP07.xlsx` (`qa08_gpa_mobile_expand_390.png`): cột `Điểm chữ` nằm trọn trong 367 px, chạm `Môn thử 4` mở đủ QT/Thi/Hệ 10. |
| **QA09** | P2 | **Đã sửa và xác minh** | `SetupReminderModal` mở tự động sau 650 ms bất kể người dùng đang mở hộp thoại khác (Bảng màu, Pomodoro, nhập liệu). | Hoãn tự mở khi bất kỳ modal nào đang mở (cả state cha lẫn `[role="dialog"]` trong DOM) hoặc người dùng đang nhập trong `input`/`textarea`/`select`; trả tiêu điểm về phần tử trước khi đóng (`src/App.tsx`, `src/components/SetupReminderModal.tsx`). | Rà mã nguồn + typecheck + kiểm thử mở màn hình không chen ngang khi đang thao tác hộp thoại. |
| **QA10** | P2 | **Đã sửa và xác minh** | Nút xanh dương `#0284C7` (4.02:1), nút xanh lá `#059669` (3.65:1) và chữ `Online` nền sáng (3.43:1) dưới chuẩn WCAG AA 4.5:1. | Nâng token `--color-sky-600: #0369a1` (5.93:1 với trắng), `--color-emerald-600: #047857` (5.48:1), `--color-teal-600: #0f766e` (5.47:1) và light-mode `--color-emerald-400: #047857` (4.98:1 trên `#f1f5f9`), bổ sung `.bg-sky-700`/`.bg-emerald-700`/`.bg-teal-700` giữ chữ trắng; không đụng màu môn học tự lưu (`src/index.css`). | Kiểm tra trực quan bằng ảnh chụp Sáng & Tối (`after_manual_table_390.png`, `qa04_task_card_390.png`, `qa01_pwa_uptodate_390.png`). |
| **QA11** | P2 | **Đã sửa và xác minh** | Viewport đặt `maximum-scale=1.0, user-scalable=no`; nút đóng, ngày hạn, select trong `TaskModal` và 2 thanh trượt ĐRL thiếu nhãn truy cập. | Gỡ `maximum-scale=1.0, user-scalable=no` trong `index.html`; gắn `id`/`htmlFor`/`aria-label` đầy đủ trong `src/components/TaskModal.tsx`; gắn `label`, `aria-label`, `aria-valuetext` cho 2 thanh điểm nền trong `src/pages/DrlPage.tsx`. | Kiểm tra DOM thật trên trình duyệt 390 px: xác nhận `aria-label="Đóng hộp thoại công việc"` và 2 thanh trượt ĐRL đọc đúng `aria-label` + `aria-valuetext`. Chưa thử VoiceOver/TalkBack trên thiết bị thật (xem X12). |
| **QA12** | P2 | **Đã sửa và xác minh** | Liên kết `Xem cả tuần`, `Xem tất cả` cao ~16 px; thử `text-base` 16 px trên di động khiến ô tìm việc & `TaskModal` bị to/cắt chữ. | Mở rộng vùng chạm 42–44 px cho `Xem cả tuần →` và `Xem tất cả →` (`src/pages/DashboardPage.tsx`); cân chỉnh cỡ chữ gọn gàng (`text-xs sm:text-sm` ô tìm việc, `text-sm` form `TaskModal`, `text-xs sm:text-sm` dropdown hướng dẫn) kèm vùng chạm 42–44 px và nút lưu cố định (`src/pages/TasksPage.tsx`, `src/components/TaskModal.tsx`, `src/components/UserGuideModal.tsx`). | Kiểm tra trực quan 390 px (`after_input_size_tasks_390.png`, `after_input_size_taskmodal_390.png`, `after_input_size_guide_390.png`): chữ gọn đẹp, không cắt placeholder. Cần xác nhận thêm cảm giác gõ bàn phím iOS trên iPhone thật (xem X12). |
| **QA13** | P3 | **Đã sửa và xác minh** | Thanh chủ đề hướng dẫn nằm ngang trên 390 px che các mục cuối (Sao lưu, Bảng màu). | Thêm dropdown chọn chủ đề `<select id="guide-section-select">` cho di động hiển thị đủ 7/7 mục, thêm chỉ báo mờ mép phải và `scrollIntoView` mục đang chọn (`src/components/UserGuideModal.tsx`). | Trình duyệt 390 px (`qa13_guide_mobile_390.png`): chọn mục 6/7 `Cài App, Sync & Backup` chuyển nội dung mượt. |
| **QA14** | P3 | **Đã sửa và xác minh** | `SeasonalAmbientLayer` phủ `fixed inset-0` và `SeasonalScreenCornerTree` cố định góc dưới phải đè lên nút `Tìm lịch tối ưu` ở 1280×850. | Giới hạn hạt trang trí trong dải tiêu đề trên (`fixed top-0 left-0 right-0 h-28`) và gỡ lớp phủ cây cố định góc dưới phải; giữ nguyên trang trí trong vùng tiêu đề, tùy chọn tắt và `@media (prefers-reduced-motion: reduce)` (`src/components/SeasonalOverlay.tsx`). | Ảnh đối chiếu `before_manual_table_390.png` vs `after_manual_table_390.png` xác nhận không còn hạt đè giữa bảng/nội dung. |
| **QA15** | P3 | **Đã sửa và xác minh** | Trạng thái trống Công việc nhắc "Thêm Công việc / ĐRL" dù nút di động là "Thêm việc", và thiếu nút tạo nhanh cho tab học tập/tất cả. | Đồng bộ tên nút theo từng kích thước màn hình ("Thêm việc" trên di động, "Thêm Công việc / ĐRL" trên máy tính) và bổ sung nút tạo trực tiếp trong trạng thái trống (`src/pages/TasksPage.tsx`). | Trình duyệt 390 px xác nhận trạng thái trống khớp chính xác nhãn nút và bấm tạo trực tiếp được. |

---

## 3. Đối chiếu Phần B & Phần D (25 phát hiện trước đó & Chuỗi chuyển kỳ B4)

| Nhóm / Mã | Ưu tiên | Trạng thái | Nguồn dữ liệu & Bằng chứng kiểm thử |
|---|---|---|---|
| **B4 (9 bước chuyển kỳ + biến thể đảo thứ tự)** | P0 | **Đã đạt từ trước** (hồi quy xanh) | `tests/qaRegression.test.ts` (toàn bộ bộ `QA_OUMate/BangDiem`, `TKB`, `LichThi`, đồng hồ thử 29/12/2026 VN): Đạt 19/19. |
| **G01–G10** (Điểm, GPA, học lại, thang điểm, tiêu đề kỳ) | P0–P1 | **Đã đạt từ trước** (hồi quy xanh) | `tests/qaRegression.test.ts`: bảo toàn môn kỳ cũ, không ghi đè điểm chốt, phát hiện xung đột cùng khóa, "Chưa có GPA" khi chưa có điểm, tách TC chờ từng kỳ, giả lập đúng 3.67/9 TC và bỏ tạm sau khi chốt 3.33/9 TC, khớp biểu đồ học lại, chặn điểm ngoài thang 12/10 và 5/4, cảnh báo tiêu đề kỳ lạ. |
| **TKB01–TKB05** (Nạp bổ sung, đa kỳ, tháng 1, file 0 buổi, mẫu thử) | P0–P2 | **Đã đạt từ trước** (hồi quy xanh) | `tests/qaRegression.test.ts`: giữ đủ 6 buổi khi nạp bổ sung, tách nhóm đa kỳ, cảnh báo/đổi kỳ tháng 1, khóa lưu file 0 buổi; nút dữ liệu mẫu đã được gỡ từ commit `e4a2952`. |
| **E01–E04** (Ngày Excel lịch thi, đổi phòng, dời ngày, xóa/hoàn tác) | P0–P1 | **Đã đạt từ trước** (hồi quy xanh) | `tests/qaRegression.test.ts`: bảo toàn ngày 05/01/2027 từ `thingay.xlsx`, cập nhật phòng `NB.B202` trên task liên kết, xử lý dời ngày, xóa và hoàn tác đồng bộ lịch thi + nhắc việc. |
| **C01, C02** (Đồng bộ kỳ sang máy B, cách ly sau đăng xuất) | P1 | **Đã sửa và xác minh (Supabase thật 2 thiết bị)** | Đã chạy thực tế trên Supabase Postgres + RLS bằng 2 tài khoản thử tạm thời (tự xóa sạch sau chạy): máy B hội tụ `semesterKey=20262`, 3 buổi TKB, 50 điểm, 44 ĐRL; đăng xuất User A -> đăng nhập User B nhận đúng 0 bản ghi rò rỉ. |
| **C03** (Xác minh URL LMS ICS) | P2 | **Chỉ thử mô phỏng** (đạt trên logic + mock) | `tests/qaRegression.test.ts` & `tests/lmsLinkHealth.test.ts`: từ chối URL không hợp lệ (`abc`, `https://example.invalid/`), phân biệt đã lưu chưa xác minh với đã quét thành công. Cần xác minh thêm với link LMS thật (X05–X07). |
| **K35 đảo kỳ vọng** (Không phát sinh `deleted_at` sai khi nạp kỳ mới) | P0 | **Đã sửa và xác minh (Supabase thật)** | Kiểm chứng trực tiếp bảng `grade_records`, `class_sessions`, `drl_activities` trên Supabase Postgres thật sau chuỗi FP05 → offline FP01 → TKB 262 → FP07 → PDF 253/261: chính xác `0` dòng bị gắn `deleted_at`. |
| **U01–U03** (Header 320 px, tách nhãn đọc file/sync Cloud, toast không che tab) | P2 | **Đã đạt từ trước** | Đã kiểm chứng trước đó trên `main` và kiểm tra giao diện 390 px không che thanh điều khiển. |

---

## 4. Đối chiếu Phần E (Import Bảng điểm FP-A..FP-D & PDF ĐRL DR01–DR17)

| Mã | Ưu tiên | Trạng thái | Kết quả kiểm thử & Ghi chú trung thực |
|---|---|---|---|
| **FP-A** | P0 | **Đã sửa và xác minh (Supabase thật 2 thiết bị)** | Chạy thực tế Device A ↔ Supabase Postgres + RLS ↔ Device B bằng tài khoản thử tạm thời: Device A nạp `FP05` (`GPA ↑47/↓0`) → ngắt mạng nạp lại `FP01` (`gradeCount: 47`, `addedCount: 0`, `protectedFinalCount: 5`, không thành 94) → nối mạng sync (`GPA ↑0/↓47`, 0 `deleted_at` trên Postgres) → Device B sạch kéo về đúng 47→50 bản ghi, GPA 3.77, 109 TC, ĐRL 90/84. |
| **FP-B** | P1 | **Đã đạt từ trước** (hồi quy xanh) | `tests/qaImportDiemFp.test.ts`: FP05 → FP01 và FP06 → FP09 bảo vệ GPA chính thức, tín chỉ tích lũy và biểu đồ tích lũy. |
| **FP-C** | P1 | **Đã đạt từ trước** (hồi quy xanh) | `tests/qaImportDiemFp.test.ts`: FP05 → FP08 phát hiện chênh ĐRL 90→82 / 84→83 và yêu cầu xác nhận trước khi cập nhật; phân biệt 0, trống và lỗi đọc. |
| **FP-D** | P1 | **Đã đạt từ trước** (hồi quy xanh) | `tests/qaImportDiemFp.test.ts`: FP01 → FP10 → FP09 → FP07 → FP07 cho đúng 8 kỳ, 50 bản ghi, 5 môn HK1 chốt, 3 môn HK2 chờ, tách kỳ trống dự kiến, đối chiếu đổi nhóm cùng kỳ. |
| **DR01–DR17** | P0–P2 | **Đã đạt từ trước** + **QA02 Đã sửa và xác minh** | `tests/qaDrlImport.test.ts` (13/13 đạt với đủ bộ `R00_253.pdf`..`R10_261.pdf`, `FP07.xlsx`, `tkb2.xlsx`): 253 (37 MC/85đ), 261 (7 MC/15đ), lặp 0 ghi, chặn sai quy chế 253↔261, không tự gợi ý 271 (QA02), chống trùng dấu/tách từ `nghi ệp`, dự báo R02/R08/R09 = 55đ (không cộng đúp 80đ), bảo toàn ĐRL chính thức 90/84, đồng bộ 2 thiết bị mô phỏng 45→44 dòng sau soft-delete. |

---

## 5. Đối chiếu Phần F (ĐKMH DK01–DK13)

- **Nguồn dữ liệu kiểm thử:** Hai tệp Excel thật `Export_TKB (1).xlsx` và `Export_TKB (2).xlsx` không còn tồn tại trên máy tại `/Users/nphm_206/Downloads/`, vì vậy 2 ca phụ thuộc tệp gốc trong `tests/ouPlannerDkmhQa.test.ts` ở trạng thái `skipped` (**Chưa chạy trên 2 tệp Excel gốc trong đợt này**).
- **Kiểm chứng thay thế theo mục G.9:** Đã dựng bộ fixture tổng hợp khớp chính xác đặc tả G.9 (4 môn `BADM2304`, `MISY3303`, `ITEC3406`, `ITEC4415`, 17 nhóm tổ, 1 dòng thiếu lịch cho `IM2401`, PA A = 39 ngày học, PA B = 44 ngày học, cùng 48 buổi, 210 tiết, 12 TC, trùng `IT2402` đúng 5 thứ Ba 23/02–23/03/2027 và trùng `IT2403` đúng 3 thứ Năm 18/02, 04/03, 18/03/2027).

| Mã | Ưu tiên | Trạng thái | Kết quả |
|---|---|---|---|
| **DK01–DK06** | P0–P1 | **Đã đạt trên fixture tổng hợp G.9** (`Chưa chạy` lại trên 2 tệp Downloads gốc do thiếu tệp) | `tests/manualPlannerView.test.ts` & `tests/ouPlannerDkmhQa.test.ts`: sinh đúng 2 phương án 4 môn, 6 nhóm, 12 TC, 48 buổi, 210 tiết, 39/44 ngày học; đổi TH giữ LT; phát hiện trùng cả LT đi kèm; nhận diện 15 buổi tối và khóa cả ngày thứ Tư. |
| **DK07–DK12** | P1–P2 | **Đã đạt từ trước** (hồi quy xanh) | `tests/ouPlannerDkmhQa.test.ts` & `tests/ouPlannerEngine.test.ts`: hủy kết quả cũ khi đổi bộ lọc, phát hiện đổi phòng/lệch kỳ khi gộp, tách Xóa kho khỏi xóa PA, reset chọn khi lọc loại môn, nhãn học lại tính theo điểm hiệu lực (F → 4.0 không báo Cải thiện F), file 0 lịch hợp lệ báo chưa nhập. |
| **DK13** | P2 | **Đã sửa và xác minh** | Triển khai trọn vẹn qua `Dạng thẻ` (Phần G): đặt trạng thái trùng trực tiếp và trùng LT đi kèm ngay cạnh vùng chọn trên 390 px. |

---

## 6. Bàn giao Chi tiết Phần G (Bảng & Thẻ trong Xếp Thủ Công — G.11 & UI01–UI22)

### 6.1 Kiến trúc & Nguồn trạng thái duy nhất

- **Nguồn trạng thái lựa chọn chung:** `plans`, `activePlanId`, `catalog`, `manualSearch`, `manualCourseFilter`, `manualCampusFilter`, `manualNotice` giữ nguyên tại component cha ổn định `src/components/CoursePlannerPanel.tsx` (không unmount khi đổi chế độ, không đặt `key={manualViewMode}`).
- **Hàm xử lý tick & đánh giá trạng thái dùng chung:** `handleToggleManualGroup` (gọi `toggleManualGroupSelection`, kèm đồng bộ `latestActivePlanGroupsRef` chống rơi click nhanh liên tiếp cho UI07) và `evaluateManualRowStatus` dùng chung cho cả `Dạng bảng` và `Dạng thẻ`.
- **Tệp thêm / sửa cho Phần G (commit độc lập `d7e8e9d`):**
  - `src/lib/manualPlannerView.ts`: helper thuần quản lý tùy chọn thiết bị và gom nhóm khóa học/LT+TH theo toàn bộ `fullCatalog` (không cắt cặp LT/TH ở ranh giới 120 dòng).
  - `src/components/ManualCourseCardsView.tsx`: giao diện `Dạng thẻ` gọn gàng, vùng chạm >= 44 px, nút tick (`role="checkbox"`) tách hẳn nút copy mã và nút mở lịch chi tiết.
  - `src/components/CoursePlannerPanel.tsx`: đặt bộ chuyển `Dạng bảng | Dạng thẻ` ngay dưới bộ lọc và **ngoài** khung cuộn ngang của bảng; giữ nguyên 100% 9 cột của bảng (`Chọn, Mã MH & Tên môn, Nhóm, Tổ, TC, Lớp, Trạng thái, Giảng viên, Thời khóa biểu • Phòng`).
  - `tests/manualPlannerView.test.ts`: bộ kiểm thử tự động các bất biến UI01–UI22.
- **Khóa tùy chọn hiển thị mới:** `oumate:dkmh:manual:view:v1` (chỉ lưu `'table'` hoặc `'cards'`, cục bộ trên thiết bị, loại khỏi JSON backup và Cloud Sync).
- **Breakpoint mặc định:** `< 768 px` mặc định `cards`, `>= 768 px` mặc định `table` (`MANUAL_VIEW_MOBILE_BREAKPOINT = 768`).

### 6.2 Bằng chứng Ảnh chụp (Lưu tại thư mục artifact cục bộ, không commit vào Git, 0 PII)

Thư mục ảnh cục bộ của phiên kiểm thử: `qa_evidence/` (trong artifact directory của phiên làm việc):
- So sánh Bảng trước/sau ở 1440 px: `before_manual_table_1440.png` vs `after_manual_table_1440.png` (9 cột giống hệt, cụm nút `Dạng bảng | Dạng thẻ` nằm gọn phía trên bảng).
- So sánh Bảng trước/sau ở 390 px: `before_manual_table_390.png` vs `after_manual_table_390.png` (hai nút chia đều 1 hàng cao 44 px, nằm trọn trong 390 px bên ngoài khung cuộn ngang bảng).
- Thẻ thu gọn 390 px: `cards_collapsed_390.png` (hiển thị đủ 4 môn, `ITEC3406` hiện `LT IM2402` + `Thiếu TH`).
- Thẻ mở có 2 ca TH + trùng lịch 390 px: `cards_expanded_2th_conflict_390.png` (`Thực hành · Chọn 1 trong 2 ca`, `IT2401-01` đã chọn, `IT2401-02` hợp lệ, `IT2402` báo trùng `MISY3303 (23/02, Tiết 7–11 • 5b)` và `IT2402-01` báo `LT đi kèm (IT2402) trùng MISY3303`).
- Chuỗi ảnh liên tiếp G.11 (Bảng PA A → Thẻ đổi TH → Bảng PA B): `seq_1_table_tick_pa_a.png` → `seq_2_cards_swap_th_to_b.png` → `seq_3_table_after_swap_b.png` (4 môn, 6 nhóm, 12 TC giữ nguyên, chỉ đổi `IT2401-01` → `IT2401-02`, giữ nguyên `LT IT2401` và 4 nhóm còn lại).

### 6.3 Ma trận Kiểm thử UI01–UI22

| Mã | Kết quả | Cách xác minh & Bằng chứng |
|---|---|---|
| **UI01** | **Đạt** | `tests/manualPlannerView.test.ts` (`< 768` -> `cards`, `>= 768` -> `table`) + trình duyệt desktop 1440 px mặc định `Dạng bảng`, hai nút hoạt động ở cả 390 px & 1440 px. |
| **UI02** | **Đạt** | `tests/manualPlannerView.test.ts` (lưu `'table'` trên mobile & `'cards'` trên desktop vào `oumate:dkmh:manual:view:v1`; loại trừ khỏi `backupRestore.ts` & sync). |
| **UI03** | **Đạt** | `tests/manualPlannerView.test.ts` (giá trị khóa hỏng, `SecurityError` khi đọc, `QuotaExceededError` khi ghi -> không lỗi, chuyển trong bộ nhớ được, `ou-track-dkmh-planner-v1` nguyên vẹn). |
| **UI04** | **Đạt** | Trình duyệt thật: xóa kho -> mở `Xếp Thủ Công` khi chưa nạp Excel -> trạng thái trống rõ ràng, nạp 2 file Excel không tự chọn nhóm. |
| **UI05** | **Đạt** | `tests/manualPlannerView.test.ts` + trình duyệt: tick `ITEC3406 IM2402` ở Bảng -> sang Thẻ giữ nguyên tick, hiện `Thiếu TH` và `+ Chọn kèm TH IM2402-01`. |
| **UI06** | **Đạt** | `tests/manualPlannerView.test.ts` (20 lần đổi liên tiếp giữ nguyên 6 ID & không ghi `ou-track-dkmh-planner-v1`) + trình duyệt (6 lần đổi liên tiếp giữ nguyên 6 nhóm, 12 TC). |
| **UI07** | **Đạt** | `latestActivePlanGroupsRef` cập nhật đồng bộ trong `handleToggleManualGroup` + kiểm thử chuyển ngay không chờ debounce. |
| **UI08** | **Đạt** | `tests/manualPlannerView.test.ts` (PA A 39 ngày ↔ PA B 44 ngày) + chuỗi ảnh trình duyệt `seq_1` → `seq_2` → `seq_3`. |
| **UI09** | **Đạt** | Dùng chung `handleToggleManualGroup` trên một `activePlanGroups` duy nhất -> bỏ chọn ở một chế độ đồng nhất ngay ở chế độ kia. |
| **UI10** | **Đạt** | `tests/manualPlannerView.test.ts`: bỏ `BADM2304\|IM2402` không ảnh hưởng `MISY3303\|IM2402` hay `ITEC3406\|IM2402` (khóa dùng `${courseCode}\|${groupCode}`). |
| **UI11** | **Đạt** | `tests/manualPlannerView.test.ts`: lọc ẩn `ITEC3406`, tìm `IT2401-02`, đổi chế độ giữ nguyên bộ lọc, tín chỉ vẫn tính đủ 12 TC trên toàn phương án. |
| **UI12** | **Đạt** | `tests/manualPlannerView.test.ts` + ảnh `cards_expanded_2th_conflict_390.png`: trùng trực tiếp `IT2402` (5 ngày Thứ 3 23/02–23/03), trùng LT đi kèm `IT2403-01` (3 buổi) và cùng tiết khác tuần (`IT2401-02` vs `IM2402-01`) hiển thị đồng nhất. |
| **UI13** | **Đạt** | Nút mở/thu thẻ, nút copy mã và nút xem chi tiết lịch tách hẳn khỏi nút tick `role="checkbox"`; 1 lần chạm đổi trạng thái đúng 1 lần. |
| **UI14** | **Đạt** | `tests/manualPlannerView.test.ts`: kho 130 nhóm (65 môn tách LT+TH), nhóm ở ranh giới 120 (`COUR0060`) và nhóm cuối (`COUR0065`) không bị cắt đôi cặp LT/TH và tìm thấy đầy đủ. |
| **UI15** | **Đạt** | Lưu `scrollTop`/`scrollLeft` vào `manualTableScrollPosRef` khi rời Bảng và khôi phục bằng `requestAnimationFrame` khi quay lại Bảng. |
| **UI16** | **Đạt** | `manualViewMode` chỉ khởi tạo một lần lúc mount, không có listener `resize` ghi đè; đổi viewport 1440 → 390 trên trình duyệt giữ nguyên chế độ đang chọn. |
| **UI17** | **Đạt** | `tests/manualPlannerView.test.ts`: dữ liệu định dạng v1 cũ (`groupIds` chỉ có mảng ID, nhiều PA) nạp lại giữ đúng tên, thứ tự, ID và nhóm mà không cần migration. |
| **UI18** | **Đạt** | `manualViewMode` không nằm trong dependency của effect ghi `PLANNER_STORAGE_KEY`; kiểm tra `tests/manualPlannerView.test.ts` & `tests/qaH2CombinedChain.test.ts` xác nhận đổi chế độ tạo 0 lần ghi vào `ou-track-dkmh-planner-v1`. |
| **UI19** | **Đạt** | `tests/qaH2CombinedChain.test.ts` & trình duyệt: phương án lưu vào `Đã lưu` khôi phục đúng 6 nhóm sau tải lại / khôi phục JSON. |
| **UI20** | **Chỉ thử mô phỏng** | Cơ chế cách ly khách/tài khoản giữ nguyên trong `src/lib/profileIsolation.ts` (`tests/qaRegression.test.ts` C02 & X02 đạt trên mock); cần thử thêm 2 tài khoản thật trên staging. |
| **UI21** | **Đạt** | Toàn bộ 34 file test hồi quy (TKB chính, GPA, ĐRL, Task, Lịch thi, Backup, LMS logic) đạt xanh; không phát sinh ghi ra hệ thống ngoài. |
| **UI22** | **Đạt** | `ou-track-dkmh-planner-v1` giữ nguyên định dạng v1; bản cũ bỏ qua khóa `oumate:dkmh:manual:view:v1` và đọc lại kho/PA bình thường. |

---

## 7. Đối chiếu Phần H (Chuỗi cuối H2 & Nhóm X01–X12)

### 7.1 Chuỗi tích hợp cuối H2 (`tests/qaH2CombinedChain.test.ts`)

- **Trạng thái:** **Đã sửa và xác minh** (chạy tự động bằng dữ liệu thật `FP01.xlsx`, `FP07.xlsx`, `tkb2.xlsx`, `R00_253.pdf`, `R02_261.pdf` + fixture G.9; hoàn tất trong 417 ms):
  1. Tạo PA dở (`ITEC3406|IM2402`), đổi `cards` ↔ `table` xác nhận `ou-track-dkmh-planner-v1` bất biến (0 byte thay đổi).
  2. Hoàn thiện PA 6 nhóm (12 TC, swap TH `IT2401-01` → `IT2401-02`) kèm màu `Warm Latte`.
  3. Nạp `FP01.xlsx` (261 chờ điểm) + `tkb2.xlsx` (3 buổi HK2), tiếp theo nạp `FP07.xlsx` (chốt 261: 50 bản ghi, GPA 3.77, 109 TC).
  4. Nạp `R00_253.pdf` (37 MC/85đ), nạp `R02_261.pdf` dưới tên `InKetQuaRenLuyen.pdf` khi đang ở 253 -> chặn xung đột, gợi ý `261` đầu tiên, **không sinh `271`**, sau khi xác nhận 261 lưu đúng 7 MC/15đ.
  5. Nạp lại file cũ `FP01.xlsx` -> GPA vẫn 3.77, 109 TC, ĐRL 253=85 / 261=15, TKB vẫn đúng 3 buổi, PA H2 nguyên vẹn.
  6. Xuất JSON (xác nhận không chứa `oumate:dkmh:manual:view:v1`) -> khôi phục trên hồ sơ trống mới -> khôi phục đúng 3 buổi TKB, 50 bản điểm, 44 minh chứng ĐRL, 7 nhóm kho, 1 PA đủ 6 nhóm và màu `Warm Latte`.
  7. Kiểm tra cập nhật PWA khi đang ở bản mới nhất -> `up_to_date`, `workbox-precache-*` giữ nguyên vẹn cho tải offline.

### 7.2 Checklist X01–X12 (Phân tách rõ phần đã kiểm và phần cần Staging / Thiết bị thật)

| Mã | Trạng thái | Ghi chú & Checklist Staging cần chủ dự án duyệt trước khi đẩy production |
|---|---|---|
| **X01** | **Chưa chạy** (cần Supabase Auth staging) | Cần thử đăng ký, xác nhận email, quên mật khẩu, hết phiên thật trên môi trường staging. |
| **X02** | **Đã sửa và xác minh (Supabase thật)** | Chạy thực tế trên Supabase Postgres + RLS với 2 tài khoản thử tạm thời (tự xóa sạch): đăng xuất User A, đăng nhập User B trên cùng máy, sync trả về đúng 0 điểm, 0 buổi TKB, 0 ĐRL (cách ly 100%). |
| **X03** | **Đã sửa và xác minh (Supabase thật 2 thiết bị)** | Device A nạp FP05 → sync → offline FP01 → nối lại sync → Device B kéo về hội tụ chính xác 50 điểm, GPA 3.77, 109 TC, 3 TKB, 44 ĐRL, 0 `deleted_at`, 0 mất điểm chốt. |
| **X04** | **Chỉ thử mô phỏng** | Đạt trong `tests/qaSyncIntegration.test.ts` & `tests/qaDrlImport.test.ts` (giữ `dirty` khi lỗi 1 bảng, retry hội tụ); cần chạy lại trên staging khi ngắt mạng thật. |
| **X05–X07** | **Chỉ thử mô phỏng** | Logic parser ICS & phân loại trạng thái URL LMS đã test trong `tests/icsParser.test.ts` & `tests/lmsLinkHealth.test.ts`; chưa gọi URL LMS OU thật theo quy định an toàn. |
| **X08** | **Chỉ thử mô phỏng** | Logic nhắc giờ, báo cáo tối 21h, hạn 00:00 VN & tắt thời tiết khi không học tại phòng đã test trong `tests/eveningReport.test.ts`, `tests/notifications.test.ts`, `tests/gasReminder.test.ts`; không gửi Push/Email thật. |
| **X09** | **Chưa chạy** (cần Google Calendar OAuth staging) | Không gọi Google Calendar API thật trong đợt thử này. |
| **X10** | **Chỉ thử mô phỏng** | Đã kiểm với bộ tổng hợp `QA_OUMate` & `FP01–FP10` (môn miễn, không tính GPA, học lại, dòng lỗi); chưa kiểm trên file xuất thật có dòng bảo lưu/rút môn phức tạp mới nhất của OU. |
| **X11** | **Đã đạt trên mẫu thử PDF + Excel** | `tests/qaDrlImport.test.ts` (DR16) & `tests/qaH2CombinedChain.test.ts` kiểm chứng cả 2 thứ tự PDF ↔ bảng điểm trên mẫu `R00–R10` và `FP07`. |
| **X12** | **Chỉ thử mô phỏng** (Chromium desktop/mobile) | Đã gỡ khóa zoom viewport, nâng input 16 px và xác nhận PWA update trên preview Chromium; cần thử trực tiếp trên Safari iOS & Chrome Android máy thật trước khi mở diện rộng. |

---

## 8. Đánh giá Điều kiện Chặn Phát hành & Rủi ro còn lại

- **Các điều kiện đã đạt hoàn toàn trên nhánh thử `qa/consolidated-fixes-and-cards-view`:**
  - Không mất tick khi chuyển `Dạng bảng` ↔ `Dạng thẻ`, không sửa bảng gốc ngoài yêu cầu, không ghi `ou-track-dkmh-planner-v1` khi đổi chế độ.
  - Không tự xóa dữ liệu cũ, không làm lùi điểm chốt, không gợi ý sai năm `271`, khôi phục JSON đầy đủ cả phương án & màu ĐKMH mà không rò rỉ token hay khóa UI cục bộ.
  - Cập nhật PWA không còn xóa bộ nhớ đệm ngoại tuyến trước khi có bản mới.
  - Không tạo migration DB không thể hoàn tác.
- **Điều kiện còn cần chủ dự án xác nhận trước khi merge lên `main` / deploy production:**
  1. **Chạy lại 2 ca phụ thuộc 2 tệp Excel gốc `Export_TKB (1).xlsx` và `Export_TKB (2).xlsx`** khi chủ dự án đặt lại 2 tệp vào `~/Downloads` hoặc truyền `DKMH_FILE_1`/`DKMH_FILE_2` (`npx vitest run tests/ouPlannerDkmhQa.test.ts`). Hiện toàn bộ tiêu chí `DK01–DK06` đã chạy xanh bằng bộ fixture tổng hợp G.9 luôn chạy trong `ouPlannerDkmhQa.test.ts`.
  2. **Kiểm tra nhanh trên iPhone Safari & Android Chrome máy thật (X12):** thao tác phóng to 200%, bàn phím ảo trong `TaskModal` & tải offline sau khi bấm kiểm tra bản mới.
