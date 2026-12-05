# Hệ thống Quản lý Booking Nhà cung cấp Vận tải & Điều phối (LogiBook SaaS v3.0)

Hệ thống quản lý Booking vận tải thực tế dành cho **Nhà cung cấp dịch vụ vận tải (Supplier/Provider)** và **Quản trị viên / Điều phối (Admin/Dispatcher)**, đồng bộ toàn bộ dữ liệu trực tiếp với **Google Sheets** thông qua **Google Apps Script**.

---

## 1. Kiến trúc Hệ thống & Cơ sở dữ liệu Google Sheets

Toàn bộ dữ liệu được lưu trữ tập trung trên **Google Sheets** với 5 trang tính (Sheets) được khởi tạo tự động khi chạy `Code.gs`:

### 1.1. Sheet `BOOKINGS`
Lưu trữ toàn bộ thông tin chuyến vận chuyển:
- `Booking ID` (Mã Booking tự động duy nhất, ví dụ: `BK-20261121-001`)
- `Created At` (Thời điểm tạo Booking)
- `Provider ID` (Mã Nhà cung cấp, ví dụ: `NCC-001`)
- `Provider Name` (Tên Nhà cung cấp)
- `Contact Name` (Người liên hệ)
- `Phone` (Số điện thoại liên hệ)
- `Pickup Date` (Ngày vận chuyển)
- `Pickup Time` (Giờ vận chuyển)
- `Pickup Location` (Điểm lấy hàng)
- `Delivery Location` (Điểm giao hàng)
- `Vehicle Type` (Loại phương tiện)
- `Cargo Type` (Loại hàng hóa)
- `Quantity` (Số lượng / Khối lượng)
- `Price` (Thông tin giá / chi phí VNĐ)
- `Notes` (Ghi chú của Nhà cung cấp)
- `Status` (7 trạng thái quy trình chuẩn)
- `Admin Notes` (Ghi chú nội bộ dành cho Điều phối)
- `Updated At` (Thời điểm cập nhật gần nhất)
- Các cột điều phối mở rộng: `Priority`, `Driver Name`, `Driver Phone`, `License Plate`, `Requirements`, `Source`, `Created By`, `Internal ID`.

### 1.2. Sheet `PROVIDERS`
Quản lý danh mục Nhà cung cấp vận tải:
- `Provider ID` (`NCC-001`, `NCC-002`...)
- `Provider Name`
- `Username`
- `Email`
- `Phone`
- `Company`
- `Contact Name`
- `Account Status` (`ACTIVE` / `LOCKED`)
- `Created At`, `Updated At`

### 1.3. Sheet `USERS`
Quản lý tài khoản đăng nhập và phân quyền:
- `User ID`
- `Username`
- `Password Hash` (Băm một chiều `sha256$<salt>$<hash>`, không lưu mật khẩu dạng plain text)
- `Role` (`admin` / `provider`)
- `Provider ID`
- `Account Status` (`ACTIVE` / `LOCKED`)
- `Email`, `Full Name`, `Phone`, `Company`, `Contact Name`, `Created At`, `Updated At`

### 1.4. Sheet `BOOKING_HISTORY`
Lưu vết toàn bộ lịch sử chuyển trạng thái và xử lý Booking:
- `History ID`
- `Booking ID`
- `Previous Status`
- `New Status`
- `Updated By`
- `Timestamp`
- `Notes`

### 1.5. Sheet `AUDIT_LOGS`
Ghi nhật ký đăng nhập, thao tác quản trị và lỗi hệ thống.

---

## 2. Quy trình 7 Trạng thái Booking

| STT | Mã trạng thái | Tên hiển thị | Màu nhận diện | Quyền chuyển trạng thái |
|---|---|---|---|---|
| 1 | `new` | **Mới tạo** | Xanh Ngọc (Cyan) | Mặc định khi NCC tạo mới. NCC được sửa hoặc hủy. |
| 2 | `pending` | **Chờ điều phối** | Vàng Cam (Amber) | Admin tiếp nhận xử lý. NCC còn được sửa hoặc hủy. |
| 3 | `confirmed` | **Đã xác nhận** | Xanh Dương (Blue) | Chỉ Admin có quyền xác nhận duyệt Booking. |
| 4 | `in_transit` | **Đang vận chuyển** | Tím (Purple) | Admin hoặc NCC xác nhận xe bắt đầu vận chuyển. |
| 5 | `completed` | **Hoàn thành** | Xanh Lá (Emerald) | Admin hoặc NCC xác nhận hoàn tất giao hàng. |
| 6 | `rejected` | **Từ chối** | Đỏ Hồng (Rose) | Chỉ Admin có quyền từ chối (kèm lý do bắt buộc). |
| 7 | `cancelled` | **Đã hủy** | Xám (Slate) | NCC hủy khi còn ở trạng thái Mới tạo / Chờ điều phối, hoặc Admin hủy. |

---

## 3. Hướng dẫn Triển khai Google Sheets & Google Apps Script

### Bước 1: Chuẩn bị Google Sheets
1. Mở file Google Sheets dùng làm cơ sở dữ liệu (hoặc tạo mới trên Google Drive).
2. Nếu chạy script tách rời khỏi file Sheet, lấy **Spreadsheet ID** trên thanh địa chỉ (`https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`) và điền vào biến `CONFIG.SPREADSHEET_ID` ở đầu file `google-apps-script/Code.gs`. Nếu mở Apps Script trực tiếp từ menu của file Sheet thì để trống `SPREADSHEET_ID: ''`.

### Bước 2: Cập nhật Google Apps Script
1. Trong Google Sheets, chọn menu **Tiện ích mở rộng (Extensions) → Apps Script**.
2. Tại file `Code.gs`: xóa mã mặc định, dán toàn bộ nội dung file [`google-apps-script/Code.gs`](google-apps-script/Code.gs).
3. Tạo hoặc mở file HTML tên chính xác là **`Index`** (`Index.html`): dán toàn bộ nội dung file [`google-apps-script/Index.html`](google-apps-script/Index.html).
4. Bấm **Lưu dự án (`Ctrl + S`)**.

### Bước 3: Deploy Web App & Cấu hình Quyền truy cập
1. Bấm nút **Triển khai (Deploy) → Tùy chọn triển khai mới (New deployment)** (hoặc **Quản lý triển khai → Chỉnh sửa → Phiên bản mới** nếu cập nhật trên link cũ).
2. Chọn loại: **Ứng dụng web (Web app)**.
3. Cấu hình quyền truy cập:
   - **Thực thi dưới dạng (Execute as)**: `Tôi (Me)`
   - **Ai có quyền truy cập (Who has access)**: `Bất kỳ ai (Anyone)`
4. Bấm **Triển khai (Deploy)** và cấp quyền cho Script đọc/ghi Google Sheets.
5. Sao chép đường dẫn Web App (`https://script.google.com/macros/s/.../exec`).

---

## 4. Hướng dẫn Cấu hình Tên miền riêng (`booking.nak.vn`)

Hệ thống hỗ trợ 2 phương án gắn tên miền riêng `booking.nak.vn` mà không làm ảnh hưởng đến khả năng kết nối Google Sheets:

### Phương án 1 (Khuyên dùng – Hiệu năng cao & Tương thích 100% Mobile/Safari): Native SPA trên Vercel / Cloudflare Pages
Triển khai trực tiếp bộ giao diện (`index.html`, `styles.css`, `app.js`) lên **Vercel** hoặc **Cloudflare Pages** gắn với tên miền `booking.nak.vn`, giao tiếp qua API HTTPS tới URL Google Apps Script:
1. Đưa thư mục dự án lên GitHub/Vercel hoặc Cloudflare Pages.
2. Trong mục **Custom Domains** của Vercel/Cloudflare Pages, thêm tên miền `booking.nak.vn`.
3. Trỏ bản ghi DNS `CNAME` của `booking` về đích do Vercel/Cloudflare cung cấp.
4. Người dùng truy cập `https://booking.nak.vn` sẽ tải giao diện trực tiếp từ CDN tốc độ cao và mọi thao tác Đăng nhập / Tạo Booking / Điều phối sẽ gọi API trực tiếp về Google Sheets.

### Phương án 2: Cloudflare Worker Reverse Proxy hoặc Vercel Iframe Wrapper (`booking-van-tai`)
- Dùng dự án trong thư mục `booking-van-tai` (có sẵn `vercel.json` và `cloudflare-worker-proxy.js`) để đóng gói hoặc proxy trực tiếp URL Google Apps Script `https://script.google.com/macros/s/AKfycbycK-NKfj11Jz0y7326SF5LZ0sMGT1h_oAfO0CNNdECA2aC-TpHnckTyvGD6EKd_I7FfQ/exec` dưới tên miền `booking.nak.vn`.

---

## 5. Tài khoản Khởi tạo Ban đầu (Khi Sheet `USERS` trống)

Khi chạy lần đầu trên Google Sheets chưa có dữ liệu, hệ thống tự động khởi tạo các tài khoản sau với mật khẩu đã được băm `SHA-256 + Salt`:

| Vai trò | Mã đơn vị | Tên đơn vị | Username | Email đăng nhập | Mật khẩu khởi tạo |
|---|---|---|---|---|---|
| **Admin Điều phối** | `ADMIN` | Ban Điều Phối Vận Tải | `admin` | `dieuphoi@nak.vn` | `admin123` |
| **Nhà cung cấp** | `NCC-001` | Vận tải Hoàng Long | `ncc_hoanglong` | `hoanglong@vantai.vn` | `123456` |
| **Nhà cung cấp** | `NCC-002` | Vận tải Minh Phát | `ncc_minhphat` | `minhphat@vantai.vn` | `123456` |
| **Nhà cung cấp** | `NCC-003` | Logistics Sao Việt | `ncc_saoviet` | `saoviet@logistics.vn` | `123456` |
| **Nhà cung cấp** | `NCC-004` | Vận tải Bắc Nam Express | `ncc_bacnam` | `bacnam@express.vn` | `123456` |

> **Vận hành thực tế**: Ngay sau khi đăng nhập tài khoản `admin`, Quản trị viên hãy vào mục **Đổi MK** ở góc trái dưới Sidebar để đổi mật khẩu Admin, và vào menu **Nhà cung cấp (NCC)** để thêm hoặc cấp phát tài khoản cho các đối tác vận tải thực tế.
