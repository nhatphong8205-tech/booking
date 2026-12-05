# NAK Logistics – Hệ thống Quản lý Booking Nhà cung cấp Vận tải (Google Sheets API v4 + Vercel)

Hệ thống quản lý Booking vận tải thực tế dành cho **Nhà cung cấp (NCC)** và **Quản trị viên / Điều phối (Admin)**, sử dụng **Backend Serverless (`/api`) kết nối trực tiếp Google Sheets API v4** tới bảng tính trung tâm:

- **Google Sheet Database**: [Mở Google Sheet (`1V5uE_Ju8V2DhsyZmJ7klJDZZBorMBMvu8eVXU9HOSFo`)](https://docs.google.com/spreadsheets/d/1V5uE_Ju8V2DhsyZmJ7klJDZZBorMBMvu8eVXU9HOSFo/edit?usp=sharing)
- **Kiến trúc**: Frontend (`index.html`, `styles.css`, `app.js`) ↔ Backend Vercel Serverless API (`api/index.js`, `lib/booking-service.js`, `lib/sheets-client.js`) ↔ **Google Sheets API v4** (`https://sheets.googleapis.com/v4/spreadsheets/...`).

---

## 1. Cấu trúc Dữ liệu 5 Sheets trên Google Sheets (Tự động khởi tạo)

Khi kết nối lần đầu qua `/api`, Backend sẽ tự động kiểm tra và tạo đủ 5 trang tính (không ghi đè dữ liệu cũ):

### 1.1. Sheet `BOOKINGS`
`Mã BK` | `Ngày tạo` | `Nhà cung cấp` | `Khách hàng` | `Ngày chạy` | `Giờ` | `Tuyến đường` | `Trọng tải` | `Hàng hóa` | `Số lượng` | `Tên tài` | `Số điện thoại` | `Biển số xe` | `Cước phí` | `Trạng thái` | `Ghi chú` | `Ghi chú ĐP` | `Mã NCC`

### 1.2. Sheet `PROVIDERS`
`Mã NCC` | `Nhà cung cấp` | `Tài khoản` | `Số điện thoại` | `Email` | `Công ty` | `Trạng thái` | `Ngày tạo`

### 1.3. Sheet `USERS`
`Mã TK` | `Tài khoản` | `Mật khẩu băm` | `Vai trò` | `Mã NCC` | `Nhà cung cấp` | `Số điện thoại` | `Email` | `Công ty` | `Trạng thái` | `Ngày tạo`

### 1.4. Sheet `BOOKING_HISTORY`
`Mã LS` | `Mã BK` | `Trạng thái cũ` | `Trạng thái mới` | `Người xử lý` | `Thời gian` | `Ghi chú`

### 1.5. Sheet `AUDIT_LOGS`
`Mã Log` | `Thời gian` | `Tài khoản` | `Vai trò` | `Hành động` | `Đối tượng` | `Chi tiết`

---

## 2. Hướng dẫn Kết nối Google Sheets API v4 & Deploy lên Vercel (3 bước)

### Bước 1: Tạo Google Service Account & bật Google Sheets API
1. Truy cập [Google Cloud Console](https://console.cloud.google.com/) → chọn hoặc tạo 1 Project mới.
2. Vào **APIs & Services → Library** → tìm **Google Sheets API** → bấm **Enable (Bật)**.
3. Vào **IAM & Admin → Service Accounts** → bấm **Create Service Account** (đặt tên ví dụ `nak-booking-sheets`).
4. Mở Service Account vừa tạo → tab **Keys** → **Add Key → Create new key → JSON** để tải file khóa JSON về máy.
5. Trong file JSON vừa tải, lấy 2 giá trị:
   - `client_email` (ví dụ: `nak-booking-sheets@xxxx.iam.gserviceaccount.com`)
   - `private_key` (bắt đầu bằng `-----BEGIN PRIVATE KEY-----\n...`)

### Bước 2: Chia sẻ quyền chỉnh sửa trên Google Sheet
1. Mở link Google Sheet: [https://docs.google.com/spreadsheets/d/1V5uE_Ju8V2DhsyZmJ7klJDZZBorMBMvu8eVXU9HOSFo/edit](https://docs.google.com/spreadsheets/d/1V5uE_Ju8V2DhsyZmJ7klJDZZBorMBMvu8eVXU9HOSFo/edit)
2. Bấm nút **Chia sẻ (Share)** ở góc trên bên phải.
3. Dán `client_email` của Service Account vào, chọn quyền **Người chỉnh sửa (Editor)** rồi bấm **Gửi / Lưu**.

### Bước 3: Deploy từ GitHub lên Vercel & gắn biến môi trường
1. Vào [Vercel Dashboard](https://vercel.com/) → **Add New → Project** → chọn repository GitHub `nhatphong8205-tech/booking`.
2. Trước khi bấm **Deploy** (hoặc vào **Project Settings → Environment Variables**), thêm các biến môi trường sau:

| Tên biến (Key) | Giá trị (Value) |
|---|---|
| `GOOGLE_SPREADSHEET_ID` | `1V5uE_Ju8V2DhsyZmJ7klJDZZBorMBMvu8eVXU9HOSFo` |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Giá trị `client_email` trong file JSON |
| `GOOGLE_PRIVATE_KEY` | Toàn bộ giá trị `private_key` trong file JSON |
| `AUTH_SECRET` | Chuỗi ngẫu nhiên bảo mật bất kỳ (tối thiểu 32 ký tự) |

3. Bấm **Deploy**. Sau khi deploy xong, mở đường link Vercel của bạn (ví dụ `https://booking-xxxx.vercel.app`) và đăng nhập:
   - **Admin Điều phối**: `admin` (hoặc `dieuphoi@nak.vn`) / `admin123`
   - **Nhà cung cấp**: `ncc_duclong`, `ncc_tunhi`, `ncc_ngocvan`, `ncc_abh`
   - Ngay lần đăng nhập / ping đầu tiên, hệ thống sẽ tự động tạo đủ 5 Sheets (`BOOKINGS`, `PROVIDERS`, `USERS`, `BOOKING_HISTORY`, `AUDIT_LOGS`) trên Google Sheet của bạn!

---

## 3. Cấu trúc Thư mục Dự án

```text
├── api/
│   └── index.js                # Vercel Serverless API endpoint (/api)
├── lib/
│   ├── sheets-client.js        # Google Sheets API v4 REST client (OAuth2 JWT RS256)
│   └── booking-service.js      # Logic nghiệp vụ Booking, SHA-256 Auth, HMAC Token & RBAC
├── google-apps-script/         # Bản dự phòng chạy trực tiếp trên Google Apps Script
│   ├── Code.gs
│   └── Index.html
├── index.html                  # Giao diện Frontend Web App
├── styles.css                  # Bộ CSS Modern SaaS Dashboard (Responsive Mobile/PC)
├── app.js                      # Logic Frontend gọi API /api
├── server.js                   # Server Node.js chạy local kết nối Google Sheets API v4
├── serve.ps1                   # Server PowerShell chạy local offline
├── vercel.json                 # Cấu hình routing Vercel (/api + SPA)
├── package.json                # Khai báo Node.js >= 18 (Zero dependencies)
└── .env.example                # Mẫu biến môi trường Google Sheets API
```
