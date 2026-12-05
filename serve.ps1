# ============================================================================
# LogiBook SaaS v3.0 – Full-Stack HTTP & Google Sheets Compatible REST Server
# - Phục vụ giao diện Web App tại http://localhost:8080
# - Cung cấp REST API (/api) tương thích 100% với Google Apps Script Code.gs v3.0
# - Lưu trữ dữ liệu chuẩn 4 bảng: BOOKINGS, PROVIDERS, USERS, BOOKING_HISTORY
# - Tự động đồng bộ ra các file CSV chuẩn UTF-8 BOM trong thư mục data/
# - Xác thực Username/Email + Mật khẩu SHA-256 + Salt & Phân quyền RBAC
# ============================================================================
param([int]$Port = 8080)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$dataDir = Join-Path $root 'data'
$dbFile = Join-Path $dataDir 'database.json'
$csvBookings = Join-Path $dataDir 'BOOKINGS.csv'
$csvProviders = Join-Path $dataDir 'PROVIDERS.csv'
$csvUsers = Join-Path $dataDir 'USERS.csv'
$csvHistory = Join-Path $dataDir 'BOOKING_HISTORY.csv'
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
$utf8Bom = New-Object System.Text.UTF8Encoding $true

if (!(Test-Path $dataDir)) {
  New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
}

function Get-Sha256Hex([string]$text) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $bytes = $utf8NoBom.GetBytes($text)
  $hash = $sha.ComputeHash($bytes)
  return -join ($hash | ForEach-Object { $_.ToString('x2') })
}

function New-PasswordHash([string]$plain, [string]$salt = '') {
  if (!$salt) { $salt = ([guid]::NewGuid().ToString('N')).Substring(0, 12) }
  $hex = Get-Sha256Hex ("$salt`:$plain")
  return "sha256`$$salt`$$hex"
}

function Test-PasswordHash([string]$plain, [string]$stored) {
  if (!$stored) { return $false }
  if ($stored.StartsWith('sha256$')) {
    $parts = $stored.Split('$')
    if ($parts.Length -ge 3) {
      $expected = New-PasswordHash $plain $parts[1]
      return $expected -eq $stored
    }
  }
  return $stored -eq $plain
}

$script:StatusLabels = @{
  'new'        = 'Mới tạo'
  'pending'    = 'Chờ điều phối'
  'confirmed'  = 'Đã xác nhận'
  'in_transit' = 'Đang vận chuyển'
  'completed'  = 'Hoàn thành'
  'rejected'   = 'Từ chối'
  'cancelled'  = 'Đã hủy'
}

function Get-DefaultAccounts() {
  $now = (Get-Date).ToString('o')
  return @(
    [ordered]@{
      id='USR-ADMIN-01'; providerId='ADMIN'; username='admin'; passwordHash='sha256$s_adm$2969d7eb08643a79cc4b5840db93db686b4d2348a5ae6e2cbd831d6906fe927a'
      name='Ban Điều Phối Vận Tải'; providerName='Ban Điều Phối Vận Tải'; company='Trung Tâm Điều Phối Vận Tải NAK'
      contactName='Nguyễn Nhật Phong'; role='admin'; phone='0243 999 888'; email='dieuphoi@nak.vn'
      accountStatus='ACTIVE'; active=$true; createdAt=$now; updatedAt=$now
    },
    [ordered]@{
      id='USR-NCC-001'; providerId='NCC-001'; username='ncc_duclong'; passwordHash='sha256$c1fc94361b06$9d2ee441e9778b2fafe71d585a011b724d8bf29a786654b2520e6a01ebf52400'
      name='Đức Long'; providerName='Đức Long'; company='Công Ty TNHH Vận Tải và Chuyển Phát Nhanh Đức Long'
      contactName='Đức Long'; role='ncc'; phone='012345678'; email=''
      accountStatus='ACTIVE'; active=$true; createdAt=$now; updatedAt=$now
    },
    [ordered]@{
      id='USR-NCC-002'; providerId='NCC-002'; username='ncc_tunhi'; passwordHash='sha256$35b77dfe7fae$23678d82eaeb703756c03c495f33c51a087e3d0497ac1e7f3ae73c440a32b7c7'
      name='Tú Nhị'; providerName='Tú Nhị'; company='CÔNG TY TNHH TÚ NHỊ'
      contactName='Nguyễn Thanh Tú'; role='ncc'; phone='0933 222 111'; email=''
      accountStatus='ACTIVE'; active=$true; createdAt=$now; updatedAt=$now
    },
    [ordered]@{
      id='USR-NCC-003'; providerId='NCC-003'; username='ncc_ngocvan'; passwordHash='sha256$c3f07742bfa2$41f866c51d8e9bc53cb6d088cdace877a58d7069f114d7e66c949ee77b1dea8d'
      name='Ngọc Văn'; providerName='Ngọc Văn'; company='CONG TY TNHH VAN TAI NGOC VAN'
      contactName='Ngọc Văn'; role='ncc'; phone='0988 777 666'; email=''
      accountStatus='ACTIVE'; active=$true; createdAt=$now; updatedAt=$now
    },
    [ordered]@{
      id='USR-NCC-004'; providerId='NCC-004'; username='ncc_abh'; passwordHash='sha256$7b9a1e9068ea$8efa9a9542ee387c83ff6e3f84ea10ae7e0d4d27a680462c2fd8af3b11e77cd8'
      name='ABH'; providerName='ABH'; company='CÔNG TY CỔ PHẦN DỊCH VỤ THƯƠNG MAI TỔNG HỢP ABH'
      contactName='ABH'; role='ncc'; phone='0909 555 444'; email=''
      accountStatus='ACTIVE'; active=$true; createdAt=$now; updatedAt=$now
    },
    [ordered]@{
      id='USR-NCC-005'; providerId='NCC-005'; username='ncc_nak'; passwordHash='sha256$a5d9e2c14b08$7706a43e74d05145cecf31b697234d716405749a8ba3e61896b17bb9347c6964'
      name='Nak'; providerName='Nak'; company='NAK Logistics'
      contactName='Nak'; role='ncc'; phone='0243 999 888'; email=''
      accountStatus='ACTIVE'; active=$true; createdAt=$now; updatedAt=$now
    }
  )
}

function Get-DateOffset([int]$days) {
  return (Get-Date).AddDays($days).ToString('yyyy-MM-dd')
}

function Get-DefaultBookings() {
  $now = (Get-Date).ToString('o')
  $d0 = Get-DateOffset 0
  $d1 = Get-DateOffset 1
  $d2 = Get-DateOffset 2
  $dm1 = Get-DateOffset -1
  $dm5 = Get-DateOffset -5
  $dm18 = Get-DateOffset -18
  $dm32 = Get-DateOffset -32
  $dm45 = Get-DateOffset -45

  return @(
    [ordered]@{
      id='bk_001'; code="BK-$($d0.Replace('-',''))-001"; bookingId="BK-$($d0.Replace('-',''))-001"
      providerId='NCC-001'; nccId='NCC-001'; providerName='Vận tải Hoàng Long'; nccName='Vận tải Hoàng Long'
      contactName='Nguyễn Hoàng Long'; phone='0912 345 678'
      pickupDate=$d0; pickupTime='08:30'
      pickupLocation='Kho Trung tâm Gia Lâm, Hà Nội'; origin='Kho Trung tâm Gia Lâm, Hà Nội'
      deliveryLocation='KCN Yên Phong, Bắc Ninh'; destination='KCN Yên Phong, Bắc Ninh'
      vehicleType='Xe tải 5T'; cargoType='Linh kiện điện tử'; cargo='Linh kiện điện tử'
      quantity='4.2 tấn (18 kiện)'; weight='4.2 tấn (18 kiện)'; price='3500000'
      requirements=@('Giao gấp / Đúng giờ','Chụp ảnh POD / Chứng từ','Kẹp chì / Niêm phong')
      notes='Gọi trước 30 phút cho thủ kho (A. Nam - 0904123456). Mang CCCD bản gốc để làm thủ tục vào cổng KCN.'
      note='Gọi trước 30 phút cho thủ kho (A. Nam - 0904123456). Mang CCCD bản gốc để làm thủ tục vào cổng KCN.'
      adminNotes='Đã kiểm tra giấy tờ xe và phân luồng cổng B2.'
      driverName='Nguyễn Văn Hùng'; driverPhone='0987654321'; plate='29H-456.78'
      status='in_transit'; priority='urgent'; source='ncc'; createdBy='ncc_hoanglong'
      createdAt=$now; updatedAt=$now
      history=@(
        [ordered]@{historyId='HIS-001';bookingId="BK-$($d0.Replace('-',''))-001";previousStatus='';newStatus='Mới tạo';by='Vận tải Hoàng Long';updatedBy='Vận tải Hoàng Long';at=$now;timestamp=$now;notes='Nhà cung cấp tạo Booking';action='Khởi tạo Booking → Mới tạo'},
        [ordered]@{historyId='HIS-002';bookingId="BK-$($d0.Replace('-',''))-001";previousStatus='Mới tạo';newStatus='Đã xác nhận';by='Ban Điều Phối Vận Tải';updatedBy='Ban Điều Phối Vận Tải';at=$now;timestamp=$now;notes='Xác nhận lịch lấy hàng';action='Mới tạo → Đã xác nhận'},
        [ordered]@{historyId='HIS-003';bookingId="BK-$($d0.Replace('-',''))-001";previousStatus='Đã xác nhận';newStatus='Đang vận chuyển';by='Vận tải Hoàng Long';updatedBy='Vận tải Hoàng Long';at=$now;timestamp=$now;notes='Xe đã xuất phát từ kho Gia Lâm';action='Đã xác nhận → Đang vận chuyển'}
      )
    },
    [ordered]@{
      id='bk_002'; code="BK-$($d0.Replace('-',''))-002"; bookingId="BK-$($d0.Replace('-',''))-002"
      providerId='NCC-002'; nccId='NCC-002'; providerName='Vận tải Minh Phát'; nccName='Vận tải Minh Phát'
      contactName='Trần Minh Phát'; phone='0933 222 111'
      pickupDate=$d0; pickupTime='13:30'
      pickupLocation='Cảng Đình Vũ, Hải Phòng'; origin='Cảng Đình Vũ, Hải Phòng'
      deliveryLocation='Kho Long Biên, Hà Nội'; destination='Kho Long Biên, Hà Nội'
      vehicleType='Container 40ft'; cargoType='Máy móc thiết bị công nghiệp'; cargo='Máy móc thiết bị công nghiệp'
      quantity='22.5 tấn (1 cont)'; weight='22.5 tấn (1 cont)'; price='8200000'
      requirements=@('Giao gấp / Đúng giờ','Kẹp chì / Niêm phong')
      notes='Lấy lệnh giao hàng (D/O) tại văn phòng cảng trước 11:30.'
      note='Lấy lệnh giao hàng (D/O) tại văn phòng cảng trước 11:30.'
      adminNotes='Đang chờ bộ phận chứng từ Hải Phòng xác nhận số chì.'
      driverName='Trần Quốc Bảo'; driverPhone='0912888999'; plate='15C-123.45'
      status='pending'; priority='urgent'; source='ncc'; createdBy='ncc_minhphat'
      createdAt=$now; updatedAt=$now
      history=@(
        [ordered]@{historyId='HIS-004';bookingId="BK-$($d0.Replace('-',''))-002";previousStatus='';newStatus='Mới tạo';by='Vận tải Minh Phát';updatedBy='Vận tải Minh Phát';at=$now;timestamp=$now;notes='NCC đăng ký lịch vận chuyển';action='Khởi tạo Booking → Mới tạo'},
        [ordered]@{historyId='HIS-005';bookingId="BK-$($d0.Replace('-',''))-002";previousStatus='Mới tạo';newStatus='Chờ điều phối';by='Ban Điều Phối Vận Tải';updatedBy='Ban Điều Phối Vận Tải';at=$now;timestamp=$now;notes='Tiếp nhận hồ sơ, chờ duyệt slot cầu cảng';action='Mới tạo → Chờ điều phối'}
      )
    },
    [ordered]@{
      id='bk_003'; code="BK-$($d1.Replace('-',''))-003"; bookingId="BK-$($d1.Replace('-',''))-003"
      providerId='NCC-001'; nccId='NCC-001'; providerName='Vận tải Hoàng Long'; nccName='Vận tải Hoàng Long'
      contactName='Nguyễn Hoàng Long'; phone='0912 345 678'
      pickupDate=$d1; pickupTime='07:30'
      pickupLocation='KCN Quang Minh, Mê Linh, Hà Nội'; origin='KCN Quang Minh, Mê Linh, Hà Nội'
      deliveryLocation='KCN VSIP, Thủy Nguyên, Hải Phòng'; destination='KCN VSIP, Thủy Nguyên, Hải Phòng'
      vehicleType='Xe tải 8T'; cargoType='Bao bì & Phụ liệu sản xuất'; cargo='Bao bì & Phụ liệu sản xuất'
      quantity='6.8 tấn (24 pallet)'; weight='6.8 tấn (24 pallet)'; price='4800000'
      requirements=@('Bốc xếp hàng','Chụp ảnh POD / Chứng từ')
      notes='Xe cần có sàn phẳng để xe nâng đưa pallet lên thùng.'
      note='Xe cần có sàn phẳng để xe nâng đưa pallet lên thùng.'
      adminNotes=''
      driverName='Lê Minh Tuấn'; driverPhone='0965432100'; plate='29C-888.12'
      status='new'; priority='high'; source='ncc'; createdBy='ncc_hoanglong'
      createdAt=$now; updatedAt=$now
      history=@(
        [ordered]@{historyId='HIS-006';bookingId="BK-$($d1.Replace('-',''))-003";previousStatus='';newStatus='Mới tạo';by='Vận tải Hoàng Long';updatedBy='Vận tải Hoàng Long';at=$now;timestamp=$now;notes='NCC vừa tạo Booking mới';action='Khởi tạo Booking → Mới tạo'}
      )
    },
    [ordered]@{
      id='bk_004'; code="BK-$($d1.Replace('-',''))-004"; bookingId="BK-$($d1.Replace('-',''))-004"
      providerId='NCC-003'; nccId='NCC-003'; providerName='Logistics Sao Việt'; nccName='Logistics Sao Việt'
      contactName='Lê Hải Đăng'; phone='0988 777 666'
      pickupDate=$d1; pickupTime='09:00'
      pickupLocation='Kho Lạnh Sóng Thần, Bình Dương'; origin='Kho Lạnh Sóng Thần, Bình Dương'
      deliveryLocation='Trung tâm Phân phối Đà Nẵng'; destination='Trung tâm Phân phối Đà Nẵng'
      vehicleType='Xe lạnh 3.5T'; cargoType='Thực phẩm đông lạnh'; cargo='Thực phẩm đông lạnh'
      quantity='3.2 tấn'; weight='3.2 tấn'; price='12500000'
      requirements=@('Kiểm soát nhiệt độ','Chụp ảnh POD / Chứng từ')
      notes='Duy trì nhiệt độ chuẩn -18 độ C xuyên suốt hành trình.'
      note='Duy trì nhiệt độ chuẩn -18 độ C xuyên suốt hành trình.'
      adminNotes='Đã xác nhận kho Đà Nẵng mở cửa nhận hàng ca tối.'
      driverName='Đặng Hoàng Phúc'; driverPhone='0938112233'; plate='51D-908.11'
      status='confirmed'; priority='normal'; source='ncc'; createdBy='ncc_saoviet'
      createdAt=$now; updatedAt=$now
      history=@(
        [ordered]@{historyId='HIS-007';bookingId="BK-$($d1.Replace('-',''))-004";previousStatus='';newStatus='Mới tạo';by='Logistics Sao Việt';updatedBy='Logistics Sao Việt';at=$now;timestamp=$now;notes='NCC tạo Booking';action='Khởi tạo Booking → Mới tạo'},
        [ordered]@{historyId='HIS-008';bookingId="BK-$($d1.Replace('-',''))-004";previousStatus='Mới tạo';newStatus='Đã xác nhận';by='Ban Điều Phối Vận Tải';updatedBy='Ban Điều Phối Vận Tải';at=$now;timestamp=$now;notes='Đã xác nhận phương tiện đủ chuẩn nhiệt độ';action='Mới tạo → Đã xác nhận'}
      )
    },
    [ordered]@{
      id='bk_005'; code="BK-$($dm1.Replace('-',''))-005"; bookingId="BK-$($dm1.Replace('-',''))-005"
      providerId='NCC-001'; nccId='NCC-001'; providerName='Vận tải Hoàng Long'; nccName='Vận tải Hoàng Long'
      contactName='Nguyễn Hoàng Long'; phone='0912 345 678'
      pickupDate=$dm1; pickupTime='08:00'
      pickupLocation='Kho Từ Sơn, Bắc Ninh'; origin='Kho Từ Sơn, Bắc Ninh'
      deliveryLocation='KCN Phố Nối A, Hưng Yên'; destination='KCN Phố Nối A, Hưng Yên'
      vehicleType='Xe tải 5T'; cargoType='Thiết bị điện dân dụng'; cargo='Thiết bị điện dân dụng'
      quantity='4.8 tấn'; weight='4.8 tấn'; price='2900000'
      requirements=@('Chụp ảnh POD / Chứng từ')
      notes='Đã bàn giao biên bản POD đầy đủ.'
      note='Đã bàn giao biên bản POD đầy đủ.'
      adminNotes='Hoàn thành đúng tiến độ, chứng từ hợp lệ.'
      driverName='Nguyễn Văn Hùng'; driverPhone='0987654321'; plate='29H-456.78'
      status='completed'; priority='normal'; source='ncc'; createdBy='ncc_hoanglong'
      createdAt=$now; updatedAt=$now
      history=@(
        [ordered]@{historyId='HIS-009';bookingId="BK-$($dm1.Replace('-',''))-005";previousStatus='Đang vận chuyển';newStatus='Hoàn thành';by='Vận tải Hoàng Long';updatedBy='Vận tải Hoàng Long';at=$now;timestamp=$now;notes='Đã giao hàng và ký POD';action='Đang vận chuyển → Hoàn thành'}
      )
    },
    [ordered]@{
      id='bk_006'; code="BK-$($dm5.Replace('-',''))-006"; bookingId="BK-$($dm5.Replace('-',''))-006"
      providerId='NCC-002'; nccId='NCC-002'; providerName='Vận tải Minh Phát'; nccName='Vận tải Minh Phát'
      contactName='Trần Minh Phát'; phone='0933 222 111'
      pickupDate=$dm5; pickupTime='14:00'
      pickupLocation='Kho Đông Anh, Hà Nội'; origin='Kho Đông Anh, Hà Nội'
      deliveryLocation='KCN Điềm Thụy, Thái Nguyên'; destination='KCN Điềm Thụy, Thái Nguyên'
      vehicleType='Xe tải 2.5T'; cargoType='Hàng tiêu dùng nhanh (FMCG)'; cargo='Hàng tiêu dùng nhanh (FMCG)'
      quantity='2.2 tấn'; weight='2.2 tấn'; price='2400000'
      requirements=@('Chụp ảnh POD / Chứng từ')
      notes=''
      note=''
      adminNotes='Đã đối soát cước.'
      driverName='Phạm Văn Đức'; driverPhone='0977111222'; plate='30K-246.80'
      status='completed'; priority='normal'; source='ncc'; createdBy='ncc_minhphat'
      createdAt=$now; updatedAt=$now
      history=@(
        [ordered]@{historyId='HIS-010';bookingId="BK-$($dm5.Replace('-',''))-006";previousStatus='Đang vận chuyển';newStatus='Hoàn thành';by='Vận tải Minh Phát';updatedBy='Vận tải Minh Phát';at=$now;timestamp=$now;notes='Giao hàng thành công';action='Đang vận chuyển → Hoàn thành'}
      )
    },
    [ordered]@{
      id='bk_007'; code="BK-$($d2.Replace('-',''))-007"; bookingId="BK-$($d2.Replace('-',''))-007"
      providerId='NCC-004'; nccId='NCC-004'; providerName='Vận tải Bắc Nam Express'; nccName='Vận tải Bắc Nam Express'
      contactName='Phạm Quốc Khánh'; phone='0909 555 444'
      pickupDate=$d2; pickupTime='10:00'
      pickupLocation='KCN Tân Bình, TP.HCM'; origin='KCN Tân Bình, TP.HCM'
      deliveryLocation='KCN Ngọc Hồi, Hà Nội'; destination='KCN Ngọc Hồi, Hà Nội'
      vehicleType='Container 40ft'; cargoType='Hàng gia dụng tổng hợp'; cargo='Hàng gia dụng tổng hợp'
      quantity='21.0 tấn'; weight='21.0 tấn'; price='28500000'
      requirements=@('Kẹp chì / Niêm phong','Chụp ảnh POD / Chứng từ')
      notes='Đăng ký lịch bốc hàng cửa số 4.'
      note='Đăng ký lịch bốc hàng cửa số 4.'
      adminNotes=''
      driverName='Vũ Đình Khoa'; driverPhone='0909123789'; plate='51C-775.99'
      status='new'; priority='high'; source='ncc'; createdBy='ncc_bacnam'
      createdAt=$now; updatedAt=$now
      history=@(
        [ordered]@{historyId='HIS-011';bookingId="BK-$($d2.Replace('-',''))-007";previousStatus='';newStatus='Mới tạo';by='Vận tải Bắc Nam Express';updatedBy='Vận tải Bắc Nam Express';at=$now;timestamp=$now;notes='Tạo mới Booking tuyến Bắc Nam';action='Khởi tạo Booking → Mới tạo'}
      )
    },
    [ordered]@{
      id='bk_008'; code="BK-$($dm18.Replace('-',''))-008"; bookingId="BK-$($dm18.Replace('-',''))-008"
      providerId='NCC-003'; nccId='NCC-003'; providerName='Logistics Sao Việt'; nccName='Logistics Sao Việt'
      contactName='Lê Hải Đăng'; phone='0988 777 666'
      pickupDate=$dm18; pickupTime='15:00'
      pickupLocation='Kho Thủ Đức, TP.HCM'; origin='Kho Thủ Đức, TP.HCM'
      deliveryLocation='KCN Biên Hòa 2, Đồng Nai'; destination='KCN Biên Hòa 2, Đồng Nai'
      vehicleType='Xe tải 5T'; cargoType='Hóa chất công nghiệp'; cargo='Hóa chất công nghiệp'
      quantity='4.5 tấn'; weight='4.5 tấn'; price='3100000'
      requirements=@('Giao gấp / Đúng giờ')
      notes='Yêu cầu xe có giấy phép chở hàng nguy hiểm.'
      note='Yêu cầu xe có giấy phép chở hàng nguy hiểm.'
      adminNotes='Từ chối do phương tiện đăng ký chưa đính kèm giấy phép vận chuyển hàng hóa chất chuyên dụng.'
      driverName=''; driverPhone=''; plate=''
      status='rejected'; priority='normal'; source='ncc'; createdBy='ncc_saoviet'
      createdAt=$now; updatedAt=$now
      history=@(
        [ordered]@{historyId='HIS-012';bookingId="BK-$($dm18.Replace('-',''))-008";previousStatus='Chờ điều phối';newStatus='Từ chối';by='Ban Điều Phối Vận Tải';updatedBy='Ban Điều Phối Vận Tải';at=$now;timestamp=$now;notes='Từ chối: Thiếu giấy phép vận chuyển hóa chất';action='Chờ điều phối → Từ chối'}
      )
    },
    [ordered]@{
      id='bk_009'; code="BK-$($dm32.Replace('-',''))-009"; bookingId="BK-$($dm32.Replace('-',''))-009"
      providerId='NCC-001'; nccId='NCC-001'; providerName='Vận tải Hoàng Long'; nccName='Vận tải Hoàng Long'
      contactName='Nguyễn Hoàng Long'; phone='0912 345 678'
      pickupDate=$dm32; pickupTime='13:30'
      pickupLocation='Kho Hà Đông, Hà Nội'; origin='Kho Hà Đông, Hà Nội'
      deliveryLocation='KCN Hòa Xá, Nam Định'; destination='KCN Hòa Xá, Nam Định'
      vehicleType='Xe tải 2.5T'; cargoType='Nguyên phụ liệu dệt may'; cargo='Nguyên phụ liệu dệt may'
      quantity='2.1 tấn'; weight='2.1 tấn'; price='2200000'
      requirements=@('Bốc xếp hàng')
      notes='Khách hàng báo hoãn kế hoạch xuất kho.'
      note='Khách hàng báo hoãn kế hoạch xuất kho.'
      adminNotes='Đã hủy theo yêu cầu từ NCC.'
      driverName='Nguyễn Văn Hùng'; driverPhone='0987654321'; plate='29H-456.78'
      status='cancelled'; priority='normal'; source='ncc'; createdBy='ncc_hoanglong'
      createdAt=$now; updatedAt=$now
      history=@(
        [ordered]@{historyId='HIS-013';bookingId="BK-$($dm32.Replace('-',''))-009";previousStatus='Mới tạo';newStatus='Đã hủy';by='Vận tải Hoàng Long';updatedBy='Vận tải Hoàng Long';at=$now;timestamp=$now;notes='NCC hủy chuyến do kho dời lịch';action='Mới tạo → Đã hủy'}
      )
    },
    [ordered]@{
      id='bk_010'; code="BK-$($dm45.Replace('-',''))-010"; bookingId="BK-$($dm45.Replace('-',''))-010"
      providerId='NCC-004'; nccId='NCC-004'; providerName='Vận tải Bắc Nam Express'; nccName='Vận tải Bắc Nam Express'
      contactName='Phạm Quốc Khánh'; phone='0909 555 444'
      pickupDate=$dm45; pickupTime='08:00'
      pickupLocation='Cảng Hải Phòng'; origin='Cảng Hải Phòng'
      deliveryLocation='KCN Quế Võ, Bắc Ninh'; destination='KCN Quế Võ, Bắc Ninh'
      vehicleType='Xe tải 15T'; cargoType='Cuộn thép công nghiệp'; cargo='Cuộn thép công nghiệp'
      quantity='14.0 tấn'; weight='14.0 tấn'; price='6500000'
      requirements=@('Giao gấp / Đúng giờ','Kẹp chì / Niêm phong')
      notes=''
      note=''
      adminNotes='Đã hoàn tất biên bản bàn giao.'
      driverName='Vũ Đình Khoa'; driverPhone='0909123789'; plate='51C-775.99'
      status='completed'; priority='urgent'; source='internal'; createdBy='admin'
      createdAt=$now; updatedAt=$now
      history=@(
        [ordered]@{historyId='HIS-014';bookingId="BK-$($dm45.Replace('-',''))-010";previousStatus='Đang vận chuyển';newStatus='Hoàn thành';by='Vận tải Bắc Nam Express';updatedBy='Vận tải Bắc Nam Express';at=$now;timestamp=$now;notes='Giao hàng hoàn tất';action='Đang vận chuyển → Hoàn thành'}
      )
    }
  )
}

function Save-Database($db) {
  $json = $db | ConvertTo-Json -Depth 12
  [IO.File]::WriteAllText($dbFile, $json, $utf8NoBom)
  try {
    # 1. Xuất BOOKINGS.csv (Tiếng Việt ngắn gọn)
    $bLines = @('"Mã BK","Ngày tạo","Nhà cung cấp","Khách hàng","Ngày chạy","Giờ","Tuyến đường","Trọng tải","Hàng hóa","Số lượng","Tên tài","Số điện thoại","Biển số xe","Cước phí","Trạng thái","Ghi chú","Ghi chú ĐP","Mã NCC"')
    foreach ($b in $db.bookings) {
      $pidVal = if ($b.providerId) { $b.providerId } else { $b.nccId }
      $pNameVal = if ($b.providerName) { $b.providerName } else { $b.nccName }
      $routeVal = if ($b.route) { $b.route } elseif ($b.pickupLocation -and $b.deliveryLocation) { "$($b.pickupLocation) → $($b.deliveryLocation)" } else { $b.pickupLocation }
      $cTypeVal = if ($b.cargoType) { $b.cargoType } else { $b.cargo }
      $qtyVal = if ($b.quantity) { $b.quantity } else { $b.weight }
      $notesVal = if ($null -ne $b.notes) { $b.notes } else { $b.note }
      $stLabel = if ($script:StatusLabels[[string]$b.status]) { $script:StatusLabels[[string]$b.status] } else { $b.status }
      $row = @(
        $b.code, $b.createdAt, $pNameVal, $b.customer,
        $b.pickupDate, $b.pickupTime, $routeVal, $b.vehicleType,
        $cTypeVal, $qtyVal, $b.driverName, $b.driverPhone, $b.plate,
        $b.price, $stLabel, $notesVal, $b.adminNotes, $pidVal
      ) | ForEach-Object { '"' + ([string]$_).Replace('"','""') + '"' }
      $bLines += ($row -join ',')
    }
    [IO.File]::WriteAllText($csvBookings, ($bLines -join "`r`n"), $utf8Bom)

    # 2. Xuất PROVIDERS.csv (Tiếng Việt ngắn gọn)
    $pLines = @('"Mã NCC","Nhà cung cấp","Tài khoản","Số điện thoại","Email","Công ty","Trạng thái","Ngày tạo"')
    foreach ($a in $db.accounts) {
      if ($a.role -ne 'admin') {
        $st = if ($a.active) { 'Hoạt động' } else { 'Đã khóa' }
        $row = @($a.providerId, $a.name, $a.username, $a.phone, $a.email, $a.company, $st, $a.createdAt) | ForEach-Object { '"' + ([string]$_).Replace('"','""') + '"' }
        $pLines += ($row -join ',')
      }
    }
    [IO.File]::WriteAllText($csvProviders, ($pLines -join "`r`n"), $utf8Bom)

    # 3. Xuất USERS.csv (Tiếng Việt ngắn gọn)
    $uLines = @('"Mã TK","Tài khoản","Mật khẩu băm","Vai trò","Mã NCC","Nhà cung cấp","Số điện thoại","Email","Trạng thái"')
    foreach ($a in $db.accounts) {
      $st = if ($a.active) { 'Hoạt động' } else { 'Đã khóa' }
      $roleStr = if ($a.role -eq 'admin') { 'Admin' } else { 'NCC' }
      $row = @($a.id, $a.username, $a.passwordHash, $roleStr, $a.providerId, $a.name, $a.phone, $a.email, $st) | ForEach-Object { '"' + ([string]$_).Replace('"','""') + '"' }
      $uLines += ($row -join ',')
    }
    [IO.File]::WriteAllText($csvUsers, ($uLines -join "`r`n"), $utf8Bom)

    # 4. Xuất BOOKING_HISTORY.csv (Tiếng Việt ngắn gọn)
    $hLines = @('"Mã LS","Mã BK","Trạng thái cũ","Trạng thái mới","Người xử lý","Thời gian","Ghi chú"')
    foreach ($b in $db.bookings) {
      if ($b.history) {
        foreach ($h in $b.history) {
          $byVal = if ($h.updatedBy) { $h.updatedBy } else { $h.by }
          $tsVal = if ($h.timestamp) { $h.timestamp } else { $h.at }
          $row = @($h.historyId, $b.code, $h.previousStatus, $h.newStatus, $byVal, $tsVal, $h.notes) | ForEach-Object { '"' + ([string]$_).Replace('"','""') + '"' }
          $hLines += ($row -join ',')
        }
      }
    }
    [IO.File]::WriteAllText($csvHistory, ($hLines -join "`r`n"), $utf8Bom)
  } catch {}
}

function Load-Database() {
  if (Test-Path $dbFile) {
    try {
      $raw = [IO.File]::ReadAllText($dbFile, $utf8NoBom)
      $parsed = $raw | ConvertFrom-Json
      if ($parsed -and $parsed.version -eq '3.0' -and $parsed.accounts) { return $parsed }
    } catch {}
  }
  $init = [ordered]@{
    version = '3.0'
    secret = ([guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N'))
    settings = [ordered]@{ productionMode = $true }
    accounts = Get-DefaultAccounts
    bookings = Get-DefaultBookings
    logs = @()
  }
  Save-Database $init
  return ($init | ConvertTo-Json -Depth 12 | ConvertFrom-Json)
}

$script:DB = Load-Database

function New-SessionToken($user) {
  $exp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + (7 * 24 * 3600 * 1000)
  $payload = "$($user.id)|$($user.username)|$($user.role)|$exp"
  $b64 = [Convert]::ToBase64String($utf8NoBom.GetBytes($payload))
  $sig = Get-Sha256Hex ("$b64.$($script:DB.secret)")
  return "$b64.$sig"
}

function Test-SessionToken([string]$token) {
  if (!$token -or !$token.Contains('.')) { return $null }
  $parts = $token.Split('.')
  $b64 = $parts[0]
  $sig = $parts[1]
  $expected = Get-Sha256Hex ("$b64.$($script:DB.secret)")
  if ($sig -ne $expected) { return $null }
  try {
    $str = $utf8NoBom.GetString([Convert]::FromBase64String($b64))
    $f = $str.Split('|')
    $uid = $f[0]
    $exp = [int64]$f[3]
    if ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -gt $exp) { return $null }
    foreach ($a in $script:DB.accounts) {
      if (($a.id -eq $uid -or $a.providerId -eq $uid) -and $a.active) { return $a }
    }
  } catch {}
  return $null
}

function Get-SafeAccount($a) {
  $pidVal = if ($a.providerId) { $a.providerId } else { $a.id }
  return [ordered]@{
    id = $a.id
    providerId = $pidVal
    username = $a.username
    name = $a.name
    providerName = if ($a.providerName) { $a.providerName } else { $a.name }
    company = if ($a.company) { $a.company } else { $a.name }
    contactName = if ($a.contactName) { $a.contactName } else { $a.name }
    role = $a.role
    phone = $a.phone
    email = $a.email
    accountStatus = if ($a.active) { 'ACTIVE' } else { 'LOCKED' }
    active = [bool]$a.active
    createdAt = $a.createdAt
    updatedAt = $a.updatedAt
  }
}

function Test-BookingOwnership($b, $user) {
  $bPid = [string]($b.providerId, $b.nccId | Where-Object { $_ } | Select-Object -First 1)
  return ($bPid -eq [string]$user.id) -or ($bPid -eq [string]$user.providerId)
}

function Get-AuthorizedResponse($user) {
  $isAdmin = ($user.role -eq 'admin')
  $bks = @()
  foreach ($b in $script:DB.bookings) {
    if ($isAdmin -or (Test-BookingOwnership $b $user)) { $bks += $b }
  }
  $accs = @()
  if ($isAdmin) {
    foreach ($a in $script:DB.accounts) { $accs += (Get-SafeAccount $a) }
  } else {
    $accs += (Get-SafeAccount $user)
  }
  return [ordered]@{
    ok = $true
    mode = 'official-server-v3'
    user = (Get-SafeAccount $user)
    settings = $script:DB.settings
    bookings = $bks
    accounts = $accs
    providers = @($accs | Where-Object { $_.role -ne 'admin' })
    serverTime = (Get-Date).ToString('o')
  }
}

function Invoke-ApiRequest($req) {
  $action = [string]$req.action
  if ($action -eq 'ping') {
    return [ordered]@{
      ok = $true
      mode = 'official-server-v3'
      sheets = @('BOOKINGS','PROVIDERS','USERS','BOOKING_HISTORY')
      settings = $script:DB.settings
      message = 'LogiBook SaaS v3.0 Server Running'
      time = (Get-Date).ToString('o')
    }
  }
  if ($action -eq 'login') {
    $idStr = ([string]($req.username, $req.identifier | Where-Object { $_ } | Select-Object -First 1)).Trim().ToLower()
    $p = [string]$req.password
    if (!$idStr -or !$p) {
      return [ordered]@{ ok = $false; error = 'Vui lòng nhập Tên đăng nhập (hoặc Email) và Mật khẩu.' }
    }
    $found = $null
    foreach ($a in $script:DB.accounts) {
      $uname = ([string]$a.username).ToLower()
      $uemail = ([string]$a.email).ToLower()
      if ($uname -eq $idStr -or ($uemail -and $uemail -eq $idStr)) { $found = $a; break }
    }
    if (!$found -or !(Test-PasswordHash $p $found.passwordHash)) {
      return [ordered]@{ ok = $false; error = 'Tên đăng nhập/Email hoặc mật khẩu không chính xác.' }
    }
    if (!$found.active) {
      return [ordered]@{ ok = $false; error = 'Tài khoản Nhà cung cấp này đã bị khóa. Vui lòng liên hệ Quản trị viên / Điều phối.' }
    }
    $tok = New-SessionToken $found
    $res = Get-AuthorizedResponse $found
    $res.token = $tok
    return $res
  }

  $user = Test-SessionToken ([string]$req.token)
  if (!$user) {
    return [ordered]@{ ok = $false; code = 'UNAUTHORIZED'; error = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' }
  }
  $isAdmin = ($user.role -eq 'admin')

  switch ($action) {
    'getData' { return (Get-AuthorizedResponse $user) }
    'bootstrap' { return (Get-AuthorizedResponse $user) }
    'createBooking' {
      $item = $req.item
      $list = New-Object System.Collections.ArrayList
      for ($i = 0; $i -lt $script:DB.bookings.Count; $i++) {
        [void]$list.Add($script:DB.bookings[$i])
      }
      $list.Insert(0, $item)
      $script:DB.bookings = $list.ToArray()
      Save-Database $script:DB
      return (Get-AuthorizedResponse $user)
    }
    'upsertBooking' {
      $item = $req.item
      $list = New-Object System.Collections.ArrayList
      $foundIdx = -1
      for ($i = 0; $i -lt $script:DB.bookings.Count; $i++) {
        [void]$list.Add($script:DB.bookings[$i])
        if (($item.id -and $script:DB.bookings[$i].id -eq $item.id) -or ($item.code -and $script:DB.bookings[$i].code -eq $item.code)) {
          $foundIdx = $i
        }
      }
      if ($foundIdx -ge 0) {
        $ex = $list[$foundIdx]
        if (!$isAdmin) {
          if (!(Test-BookingOwnership $ex $user)) {
            return [ordered]@{ ok = $false; error = 'Truy cập bị từ chối: Không có quyền sửa Booking của nhà cung cấp khác.' }
          }
          if ($ex.status -ne 'new' -and $ex.status -ne 'pending' -and $ex.status -eq $item.status) {
            return [ordered]@{ ok = $false; error = 'Chỉ được chỉnh sửa thông tin Booking khi đang ở trạng thái Mới tạo hoặc Chờ điều phối.' }
          }
        }
        $list[$foundIdx] = $item
      } else {
        $list.Insert(0, $item)
      }
      $script:DB.bookings = $list.ToArray()
      Save-Database $script:DB
      return (Get-AuthorizedResponse $user)
    }
    'changeStatus' {
      $targetId = [string]($req.id, $req.bookingId | Where-Object { $_ } | Select-Object -First 1)
      $newStatus = ([string]$req.status).ToLower()
      $found = $null
      foreach ($b in $script:DB.bookings) {
        if ($b.id -eq $targetId -or $b.code -eq $targetId) { $found = $b; break }
      }
      if (!$found) { return [ordered]@{ ok = $false; error = 'Không tìm thấy Booking.' } }
      if (!$isAdmin) {
        if (!(Test-BookingOwnership $found $user)) {
          return [ordered]@{ ok = $false; error = 'Không có quyền thao tác trên Booking của nhà cung cấp khác.' }
        }
        $cur = [string]$found.status
        $allowed = ($cur -eq $newStatus) -or
                   (($cur -eq 'new' -or $cur -eq 'pending') -and $newStatus -eq 'cancelled') -or
                   ($cur -eq 'confirmed' -and $newStatus -eq 'in_transit') -or
                   ($cur -eq 'in_transit' -and $newStatus -eq 'completed')
        if (!$allowed) {
          return [ordered]@{ ok = $false; error = 'Quy trình không cho phép Nhà cung cấp chuyển sang trạng thái này.' }
        }
      }
      $prevLabel = $script:StatusLabels[[string]$found.status]
      $nextLabel = $script:StatusLabels[$newStatus]
      $now = (Get-Date).ToString('o')
      $found.status = $newStatus
      $found.updatedAt = $now
      if ($isAdmin -and $null -ne $req.adminNotes) {
        $found.adminNotes = [string]$req.adminNotes
      }
      $histNote = if ($req.notes) { [string]$req.notes } elseif ($req.adminNotes) { [string]$req.adminNotes } else { "Cập nhật trạng thái" }
      $histEntry = [ordered]@{
        historyId = "HIS-" + (Get-Date).ToString('yyyyMMddHHmmss')
        bookingId = $found.code
        previousStatus = $prevLabel
        newStatus = $nextLabel
        by = $user.name
        updatedBy = $user.name
        at = $now
        timestamp = $now
        notes = $histNote
        action = "$prevLabel → $nextLabel" + ($(if ($histNote) { " ($histNote)" } else { "" }))
      }
      $hList = @()
      if ($found.history) { $hList += $found.history }
      $hList += $histEntry
      $found.history = $hList
      Save-Database $script:DB
      return (Get-AuthorizedResponse $user)
    }
    'deleteBooking' {
      if (!$isAdmin) { return [ordered]@{ ok = $false; error = 'Chỉ Admin mới có quyền xóa Booking.' } }
      $script:DB.bookings = @($script:DB.bookings | Where-Object { $_.id -ne $req.id -and $_.code -ne $req.id })
      Save-Database $script:DB
      return (Get-AuthorizedResponse $user)
    }
    'upsertAccount' {
      if (!$isAdmin -and $user.id -ne $req.item.id) {
        return [ordered]@{ ok = $false; error = 'Chỉ Admin mới có quyền quản lý tài khoản Nhà cung cấp.' }
      }
      $item = $req.item
      $list = New-Object System.Collections.ArrayList
      $foundIdx = -1
      for ($i = 0; $i -lt $script:DB.accounts.Count; $i++) {
        [void]$list.Add($script:DB.accounts[$i])
        if (($item.id -and $script:DB.accounts[$i].id -eq $item.id) -or ($item.providerId -and $script:DB.accounts[$i].providerId -eq $item.providerId)) {
          $foundIdx = $i
        }
      }
      $now = (Get-Date).ToString('o')
      if ($foundIdx -ge 0) {
        $ex = $list[$foundIdx]
        if ($item.username) {
          $newUname = ([string]$item.username).Trim().ToLower()
          foreach ($acc in $script:DB.accounts) {
            if ($acc.id -ne $ex.id -and $acc.providerId -ne $ex.providerId -and ([string]$acc.username).ToLower() -eq $newUname) {
              return [ordered]@{ ok = $false; error = "Tên đăng nhập '$newUname' đã tồn tại." }
            }
          }
          $ex.username = $newUname
        }
        $ex.name = if ($item.providerName) { $item.providerName } else { $item.name }
        $ex.providerName = $ex.name
        if ($null -ne $item.company) { $ex.company = $item.company }
        if ($null -ne $item.contactName) { $ex.contactName = $item.contactName }
        $ex.phone = $item.phone
        $ex.email = $item.email
        if ($null -ne $item.active) {
          $ex.active = [bool]$item.active
          $ex.accountStatus = if ($ex.active) { 'ACTIVE' } else { 'LOCKED' }
        }
        if ($item.password -and ([string]$item.password).Length -ge 6) {
          $ex.passwordHash = New-PasswordHash ([string]$item.password)
        }
        $ex.updatedAt = $now
        $list[$foundIdx] = $ex
      } else {
        $pw = if ($item.password) { [string]$item.password } else { '123456' }
        $maxNum = 0
        foreach ($acc in $script:DB.accounts) {
          if ($acc.providerId -match '^NCC-(\d+)$') {
            $n = [int]$Matches[1]
            if ($n -gt $maxNum) { $maxNum = $n }
          }
        }
        $newPid = if ($item.providerId -and $item.providerId -match '^NCC-') { $item.providerId } else { ('NCC-' + ($maxNum + 1).ToString('000')) }
        $pName = if ($item.providerName) { $item.providerName } else { $item.name }
        $newAcc = [ordered]@{
          id = if ($item.id) { $item.id } else { "USR-$newPid" }
          providerId = $newPid
          username = ([string]$item.username).ToLower()
          passwordHash = (New-PasswordHash $pw)
          name = $pName
          providerName = $pName
          company = if ($item.company) { $item.company } else { $pName }
          contactName = if ($item.contactName) { $item.contactName } else { $pName }
          role = 'ncc'
          phone = $item.phone
          email = $item.email
          accountStatus = 'ACTIVE'
          active = $true
          createdAt = $now
          updatedAt = $now
        }
        [void]$list.Add($newAcc)
      }
      $script:DB.accounts = $list.ToArray()
      Save-Database $script:DB
      return (Get-AuthorizedResponse $user)
    }
    'resetPassword' {
      if (!$isAdmin) { return [ordered]@{ ok = $false; error = 'Không đủ quyền.' } }
      foreach ($a in $script:DB.accounts) {
        if ($a.id -eq $req.id -or $a.providerId -eq $req.id) {
          $a.passwordHash = New-PasswordHash ([string]$req.newPassword)
          $a.updatedAt = (Get-Date).ToString('o')
        }
      }
      Save-Database $script:DB
      return (Get-AuthorizedResponse $user)
    }
    'changeOwnPassword' {
      if (!(Test-PasswordHash ([string]$req.currentPassword) $user.passwordHash)) {
        return [ordered]@{ ok = $false; error = 'Mật khẩu hiện tại không đúng.' }
      }
      foreach ($a in $script:DB.accounts) {
        if ($a.id -eq $user.id) {
          $a.passwordHash = New-PasswordHash ([string]$req.newPassword)
          $a.updatedAt = (Get-Date).ToString('o')
        }
      }
      Save-Database $script:DB
      return [ordered]@{ ok = $true }
    }
    'deleteAccount' {
      if (!$isAdmin) { return [ordered]@{ ok = $false; error = 'Không đủ quyền.' } }
      $script:DB.accounts = @($script:DB.accounts | Where-Object { $_.id -ne $req.id -and $_.providerId -ne $req.id })
      Save-Database $script:DB
      return (Get-AuthorizedResponse $user)
    }
    default {
      return [ordered]@{ ok = $false; error = "Action không hỗ trợ: $action" }
    }
  }
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "LogiBook SaaS v3.0 Server dang chay tai http://localhost:$Port/ (DB: $dbFile)"

$types = @{
  '.html'='text/html; charset=utf-8'
  '.css'='text/css; charset=utf-8'
  '.js'='application/javascript; charset=utf-8'
  '.json'='application/json; charset=utf-8'
  '.csv'='text/csv; charset=utf-8'
  '.png'='image/png'
  '.svg'='image/svg+xml'
  '.gs'='text/plain; charset=utf-8'
  '.md'='text/plain; charset=utf-8'
}

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  try {
    $reqUrl = $ctx.Request.Url
    $rawPath = [Uri]::UnescapeDataString($reqUrl.AbsolutePath.TrimStart('/'))

    $ctx.Response.Headers.Add('Access-Control-Allow-Origin', '*')
    $ctx.Response.Headers.Add('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    $ctx.Response.Headers.Add('Access-Control-Allow-Headers', 'Content-Type')

    if ($ctx.Request.HttpMethod -eq 'OPTIONS') {
      $ctx.Response.StatusCode = 204
      $ctx.Response.Close()
      continue
    }

    if ($rawPath -eq 'api') {
      $bodyObj = @{}
      if ($ctx.Request.HttpMethod -eq 'POST') {
        $reader = New-Object System.IO.StreamReader($ctx.Request.InputStream, $utf8NoBom)
        $bodyText = $reader.ReadToEnd()
        $reader.Close()
        if ($bodyText) { $bodyObj = $bodyText | ConvertFrom-Json }
      } else {
        $qAction = $ctx.Request.QueryString['action']
        $qToken = $ctx.Request.QueryString['token']
        $bodyObj = [pscustomobject]@{ action = if ($qAction) { $qAction } else { 'ping' }; token = $qToken }
      }
      $result = Invoke-ApiRequest $bodyObj
      $respJson = $result | ConvertTo-Json -Depth 12 -Compress
      $respBytes = $utf8NoBom.GetBytes($respJson)
      $ctx.Response.ContentType = 'application/json; charset=utf-8'
      $ctx.Response.OutputStream.Write($respBytes, 0, $respBytes.Length)
      $ctx.Response.Close()
      continue
    }

    if ($rawPath -eq '') { $rawPath = 'index.html' }
    $file = Join-Path $root $rawPath
    if ((Test-Path $file -PathType Leaf) -and ([IO.Path]::GetFullPath($file).StartsWith($root))) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $ext = [IO.Path]::GetExtension($file).ToLower()
      $ctx.Response.ContentType = if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' }
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $ctx.Response.StatusCode = 404
    }
  } catch {
    try {
      $errJson = (@{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress)
      $errBytes = $utf8NoBom.GetBytes($errJson)
      $ctx.Response.ContentType = 'application/json; charset=utf-8'
      $ctx.Response.OutputStream.Write($errBytes, 0, $errBytes.Length)
    } catch {}
  } finally {
    try { $ctx.Response.Close() } catch {}
  }
}
