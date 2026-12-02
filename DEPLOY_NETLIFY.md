# Hướng dẫn Build & Triển khai Full-Stack (Frontend + Backend) trên Netlify

Toàn bộ dự án chạy trên **một site Netlify duy nhất** thông qua file cấu hình gốc `netlify.toml`:
- **Frontend (React + Vite)**: Build từ `client/` ra `client/dist`.
- **Backend API (Serverless Functions)**: Đóng gói tự động từ `netlify/functions/` (`admin-session`, `cms`, `rsvp`, `health`, `rsvp-make-retry`) và định tuyến cùng tên miền qua `/api/*`.
- **Edge Function OG Meta**: `netlify/edge-functions/og-meta.js` tự động gắn tiêu đề, mô tả và ảnh xem trước theo bên Cô dâu / Chú rể và ngôn ngữ (`vi` / `en` / `zh`) khi gửi link trên Zalo, Messenger, Facebook.

## 1. Chuẩn bị cơ sở dữ liệu Neon PostgreSQL

1. Mở **SQL Editor** trên Neon và chạy toàn bộ file `database/wedding-neon.sql` (có thể chạy lại nhiều lần mà không mất dữ liệu hay mã PIN hiện có).
2. Sao chép chuỗi kết nối **Pooled connection** (`postgresql://...`) từ mục **Connect** trên Neon.

## 2. Cấu hình trên giao diện Netlify

1. Vào **Site configuration → Build & deploy → Build settings**:
   - **Base directory**: **Để trống** (để Netlify đọc `netlify.toml` ở thư mục gốc của repo, thấy được cả `client/` và `netlify/`).
   - **Build command** & **Publish directory**: Tự động nhận từ `netlify.toml` (`client/dist` và `netlify/functions`).
2. Vào **Site configuration → Environment variables**, thêm 2 biến môi trường:
   - `DATABASE_URL`: Chuỗi kết nối Neon PostgreSQL.
   - `MAKE_WEBHOOK_URL`: URL Webhook Make.com nhận xác nhận tham dự.
   - *(Không cần đặt `VITE_API_URL` vì `netlify.toml` đã cấu hình sẵn cùng tên miền `/api/*`).*

## 3. Đổi mã PIN Admin (Bcrypt)

- Hệ thống hỗ trợ mã băm **bcrypt** (`$2a$`, `$2b$`, `$2y$`) và tương thích ngược với `scrypt`.
- Để đổi mã PIN mới trên Neon Database, chạy tại thư mục gốc:
  ```powershell
  node scripts/change-admin-pin.js
  ```

## 4. Luồng hoạt động trên Netlify

- **Thông tin thiệp, hình ảnh & nội dung phụ**: Đọc/lưu trực tiếp trên Neon PostgreSQL (`wedding_card_profiles`, `wedding_schedule_items`, `wedding_media_assets`, `wedding_gallery_photos`, `wedding_auxiliary_content`, `wedding_cms_settings`). Nhạc nền 285 bài `.m4a` được phục vụ tĩnh từ `client/dist/audio` với `Accept-Ranges: bytes`.
- **Khách mời tạo link**: Lưu trực tiếp vào bảng `wedding_cms_invitations` trên Neon.
- **Xác nhận tham dự (RSVP)**: Khi khách ấn xác nhận, Backend `/api/rsvp` sẽ **1) Gửi dữ liệu tới Make.com trước**, sau đó **2) Lưu kết quả lên bảng `wedding_rsvps` trên Neon Database**. Nếu Make tạm thời gián đoạn, tác vụ định kỳ `rsvp-make-retry` (mỗi 15 phút) sẽ tự động gửi bù.
