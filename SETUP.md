# Hướng dẫn cài đặt OU StudyTrack (0đ/tháng — Mac & iPhone + Tự động 24/7)

Bạn có thể chạy app **ngay lập tức ở chế độ Offline Local** bằng lệnh `npm run dev` để xem lịch, import file TKB `.xlsx` và quản lý task.

Để kích hoạt đầy đủ **Cloud Sync (Mac ↔ iPhone)**, **Push Notification lên màn hình khóa iPhone/Mac**, **đồng bộ 2 lịch riêng trên Google Calendar (`TKB OU` và `LMS & Deadlines OU`)** và **báo deadline qua Gmail cá nhân 24/7**, bạn làm theo 5 bước gọn nhẹ sau (~10–15 phút):

---

## Bước 1: Tạo Database miễn phí trên Supabase

1. Truy cập [supabase.com](https://supabase.com) -> đăng nhập -> tạo **New Project** (chọn Region gần nhất như **Singapore**).
2. Vào **SQL Editor** -> bấm **New query** -> copy toàn bộ nội dung file `supabase/schema.sql` dán vào -> bấm **Run**.
3. Tạo tài khoản cá nhân duy nhất của bạn:
   - Nhấn biểu tượng **Authentication** (hình ổ khóa ở thanh dọc ngoài cùng bên trái, icon thứ 5 từ trên xuống).
   - Vào **Users -> Add user -> Create new user** (nhập email + mật khẩu bạn muốn dùng để đăng nhập app).
   - Copy lại **`User UID`** (dạng UUID) để dùng cho Bước 3 & 4.
   - *(Bảo mật)* Trong **Authentication -> Sign In / Providers** -> tắt mục **Allow new users to sign up** rồi bấm **Save** (để không ai ngoài bạn đăng ký được).
4. Lấy URL và API Keys:
   - Vào **Settings -> Data API** (hoặc bấm nút xanh **Connect** ở thanh trên cùng) để lấy **Project URL** (`https://<project-ref>.supabase.co`) -> dùng cho `SUPABASE_URL` và `VITE_SUPABASE_URL`.
   - Vào **Settings -> API Keys**:
     - **Publishable key (`sb_publishable_...`)** -> dùng cho `VITE_SUPABASE_ANON_KEY`
     - **Secret key (`sb_secret_...`)** -> bấm icon con mắt/copy, dùng cho `SUPABASE_SERVICE_ROLE_KEY` (**giữ kín tuyệt đối**)

---

## Bước 2: Tạo cặp khóa VAPID cho Push Notification (Mac & iPhone)

Chạy lệnh sau ngay trong thư mục dự án trên máy Mac:

```bash
npx web-push generate-vapid-keys
```

Bạn sẽ nhận được 2 chuỗi:
- `Public Key` -> dùng cho `VITE_VAPID_PUBLIC_KEY` và `VAPID_PUBLIC_KEY`
- `Private Key` -> dùng cho `VAPID_PRIVATE_KEY`

Tạo thêm 1 chuỗi bí mật ngẫu nhiên bất kỳ cho `PUSH_WEBHOOK_SECRET` (ví dụ chạy `openssl rand -hex 32`).

---

## Bước 3: Deploy miễn phí lên Vercel (có HTTPS cho iPhone PWA)

1. Push thư mục dự án lên một **Private Repository trên GitHub** *(nhớ không push file `.env` — `.gitignore` đã chặn sẵn)*.
2. Vào [vercel.com](https://vercel.com) -> **Add New Project** -> chọn repo vừa tạo.
3. Trong mục **Environment Variables**, thêm đầy đủ các biến từ `.env.example`:
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_USER_ID`
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
   - `PUSH_WEBHOOK_SECRET`
   - `LMS_ICS_URL` *(tùy chọn dự phòng — bạn có thể dán & đổi link LMS ngay trong tab **Cài đặt** của app cho từng học kỳ mới!)*
4. Bấm **Deploy**. Ghi lại đường dẫn web Vercel của bạn (ví dụ `https://ou-studytrack.vercel.app`).

---

## Bước 4: Cài Google Apps Script 24/7 trên tài khoản `@ou.edu.vn`

1. Đăng nhập tài khoản **`2454052062quy@ou.edu.vn`** rồi mở [script.google.com](https://script.google.com) -> bấm **Dự án mới (New project)**.
2. Đổi tên project thành `OU StudyTrack Sync`.
3. Xóa code mẫu trong `Code.gs` -> dán toàn bộ nội dung file `gas/Code.gs` vào và bấm **Lưu (Ctrl/Cmd + S)**.
4. Vào biểu tượng bánh răng **Cài đặt dự án (Project Settings)** -> kéo xuống **Thuộc tính tập lệnh (Script Properties)** -> thêm các thuộc tính:
   - `LMS_ICS_URL`: *(tùy chọn dự phòng — Apps Script tự ưu tiên đọc link bạn dán trong mục **Cài đặt** của App)*
   - `ALERT_EMAIL`: **địa chỉ Gmail cá nhân của bạn** *(nơi nhận email báo deadline)*
   - `SUPABASE_URL`: URL dự án Supabase
   - `SUPABASE_SERVICE_ROLE_KEY`: Service Role key Supabase
   - `SUPABASE_USER_ID`: User UID từ Bước 1
   - `PUSH_API_URL`: `https://<domain-vercel-cua-ban>/api/push-send`
   - `PUSH_WEBHOOK_SECRET`: chuỗi bí mật đã đặt ở Bước 2 & 3
   - `APP_URL`: `https://<domain-vercel-cua-ban>`
   - `LMS_CALENDAR_NAME`: `LMS & Deadlines OU` *(tùy chọn)*
   - `TKB_CALENDAR_NAME`: `TKB OU` *(tùy chọn)*
5. Quay lại trình soạn thảo `Code.gs`:
   - Chọn hàm **`setupTriggers`** ở thanh trên -> bấm **Chạy (Run)** -> cấp quyền truy cập Google Calendar, Email và kết nối ngoài cho chính tài khoản của bạn.
   - Chọn hàm **`runScheduledSync`** -> bấm **Chạy (Run)** để đồng bộ ngay lần đầu tiên!
   - *(Tùy chọn)* Chọn **`testAlertChannels`** -> bấm **Run** để test nhận Email cá nhân + Push.

---

## Bước 5: Cài đặt lên iPhone & MacBook (Offline + Push)

### Trên iPhone (iOS 16.4+)
1. Mở đường dẫn Vercel của bạn bằng trình duyệt **Safari**.
2. Bấm nút **Chia sẻ (Share)** ở thanh dưới -> chọn **Thêm vào MH chính (Add to Home Screen)** -> **Thêm**.
3. Mở biểu tượng **OU Track** vừa tạo trên màn hình chính.
4. Vào tab **Cài đặt & Sync** -> đăng nhập tài khoản Supabase (Bước 1) -> bấm **Bật Push trên thiết bị này** -> cho phép thông báo -> bấm **Gửi Push thử nghiệm**.

### Trên MacBook
1. Mở đường dẫn Vercel bằng Chrome hoặc Safari -> chọn cài đặt ứng dụng (Install App / Add to Dock).
2. Vào **Cài đặt & Sync** -> đăng nhập -> bấm **Bật Push trên thiết bị này**.
3. Vào tab **Lịch học (TKB)** -> bấm **Import TKB .xlsx** -> chọn file Excel tải từ cổng OU + chọn cơ sở (**Nhà Bè** hoặc **283 Lý Thường Kiệt**) -> xác nhận nhập! Tối đa 10 phút sau, Apps Script sẽ tự đẩy toàn bộ TKB lên lịch **`TKB OU`** trên Google Calendar của bạn.
