/**
 * ============================================================================
 * LOGIBOOK SAAS v3.3 – HỆ THỐNG BOOKING NHÀ CUNG CẤP VẬN TẢI & ĐIỀU PHỐI
 * Backend: Google Apps Script + Google Sheets Database (Code.gs)
 * - Tiêu đề cột Google Sheets hoàn toàn bằng Tiếng Việt, ngắn gọn, dễ đọc
 * - Lưu Trạng thái tiếng Việt trực tiếp trên Sheet (Mới tạo, Đã xác nhận,
 *   Đang vận chuyển, Hoàn thành, Đã hủy)
 * ============================================================================
 */

var CONFIG = {
  SPREADSHEET_ID: '1V5uE_Ju8V2DhsyZmJ7klJDZZBorMBMvu8eVXU9HOSFo',
  TIMEZONE: 'Asia/Ho_Chi_Minh',
  TOKEN_TTL_MS: 7 * 24 * 3600 * 1000 // 7 ngày
};

var SHEETS = {
  BOOKINGS: 'BOOKINGS',
  PROVIDERS: 'PROVIDERS',
  USERS: 'USERS',
  BOOKING_HISTORY: 'BOOKING_HISTORY',
  AUDIT_LOGS: 'AUDIT_LOGS'
};

/* ---------------- Cột Google Sheets Tiếng Việt ngắn gọn ---------------- */
var BOOKING_COLUMNS = [
  { header: 'Mã BK', key: 'code', aliases: ['booking id', 'id'] },
  { header: 'Ngày tạo', key: 'createdAt', aliases: ['created at'] },
  { header: 'Nhà cung cấp', key: 'providerName', aliases: ['provider name', 'nccname'] },
  { header: 'Khách hàng', key: 'customer', aliases: ['customer', 'khach hang'] },
  { header: 'Ngày chạy', key: 'pickupDate', aliases: ['pickup date', 'ngày lấy hàng'] },
  { header: 'Giờ', key: 'pickupTime', aliases: ['pickup time', 'giờ lấy hàng'] },
  { header: 'Tuyến đường', key: 'route', aliases: ['pickup location', 'route', 'điểm lấy hàng'] },
  { header: 'Trọng tải', key: 'vehicleType', aliases: ['vehicle type', 'loại phương tiện', 'loại xe'] },
  { header: 'Hàng hóa', key: 'cargoType', aliases: ['cargo type', 'loại hàng hóa', 'cargo'] },
  { header: 'Số lượng', key: 'quantity', aliases: ['quantity', 'khối lượng', 'weight'] },
  { header: 'Tên tài', key: 'driverName', aliases: ['driver name', 'tài xế', 'tên tài xế'] },
  { header: 'Số điện thoại', key: 'driverPhone', aliases: ['driver phone', 'sđt tài xế', 'phone'] },
  { header: 'Biển số xe', key: 'plate', aliases: ['license plate', 'biển số', 'plate'] },
  { header: 'Cước phí', key: 'price', aliases: ['price', 'giá cước'] },
  { header: 'Trạng thái', key: 'status', aliases: ['status'] },
  { header: 'Ghi chú', key: 'notes', aliases: ['notes', 'note'] },
  { header: 'Ghi chú ĐP', key: 'adminNotes', aliases: ['admin notes'] },
  { header: 'Mã NCC', key: 'providerId', aliases: ['provider id', 'nccid'] }
];

var PROVIDER_COLUMNS = [
  { header: 'Mã NCC', key: 'providerId', aliases: ['provider id'] },
  { header: 'Nhà cung cấp', key: 'providerName', aliases: ['provider name'] },
  { header: 'Tài khoản', key: 'username', aliases: ['username'] },
  { header: 'Số điện thoại', key: 'phone', aliases: ['phone'] },
  { header: 'Email', key: 'email', aliases: ['email'] },
  { header: 'Công ty', key: 'company', aliases: ['company'] },
  { header: 'Trạng thái', key: 'accountStatus', aliases: ['account status'] },
  { header: 'Ngày tạo', key: 'createdAt', aliases: ['created at'] }
];

var USER_COLUMNS = [
  { header: 'Mã TK', key: 'id', aliases: ['user id'] },
  { header: 'Tài khoản', key: 'username', aliases: ['username'] },
  { header: 'Mật khẩu băm', key: 'passwordHash', aliases: ['password hash'] },
  { header: 'Vai trò', key: 'role', aliases: ['role'] },
  { header: 'Mã NCC', key: 'providerId', aliases: ['provider id'] },
  { header: 'Nhà cung cấp', key: 'name', aliases: ['full name', 'provider name'] },
  { header: 'Số điện thoại', key: 'phone', aliases: ['phone'] },
  { header: 'Email', key: 'email', aliases: ['email'] },
  { header: 'Công ty', key: 'company', aliases: ['company'] },
  { header: 'Trạng thái', key: 'accountStatus', aliases: ['account status'] },
  { header: 'Ngày tạo', key: 'createdAt', aliases: ['created at'] }
];

var HISTORY_COLUMNS = [
  { header: 'Mã LS', key: 'historyId', aliases: ['history id'] },
  { header: 'Mã BK', key: 'bookingId', aliases: ['booking id'] },
  { header: 'Trạng thái cũ', key: 'previousStatus', aliases: ['previous status'] },
  { header: 'Trạng thái mới', key: 'newStatus', aliases: ['new status'] },
  { header: 'Người xử lý', key: 'updatedBy', aliases: ['updated by'] },
  { header: 'Thời gian', key: 'timestamp', aliases: ['timestamp'] },
  { header: 'Ghi chú', key: 'notes', aliases: ['notes'] }
];

var LOG_COLUMNS = [
  { header: 'Mã Log', key: 'id', aliases: ['log id'] },
  { header: 'Thời gian', key: 'at', aliases: ['timestamp'] },
  { header: 'Tài khoản', key: 'username', aliases: ['username'] },
  { header: 'Vai trò', key: 'role', aliases: ['role'] },
  { header: 'Hành động', key: 'action', aliases: ['action'] },
  { header: 'Đối tượng', key: 'target', aliases: ['target'] },
  { header: 'Chi tiết', key: 'details', aliases: ['details'] }
];

var STATUS_LABELS = {
  'new': 'Mới tạo',
  'confirmed': 'Đã xác nhận',
  'in_transit': 'Đang vận chuyển',
  'completed': 'Hoàn thành',
  'cancelled': 'Đã hủy'
};

var STATUS_FROM_VI = {
  'mới tạo': 'new',
  'chờ điều phối': 'new',
  'chờ duyệt': 'new',
  'pending': 'new',
  'new': 'new',
  'đã xác nhận': 'confirmed',
  'confirmed': 'confirmed',
  'đang vận chuyển': 'in_transit',
  'in_transit': 'in_transit',
  'hoàn thành': 'completed',
  'completed': 'completed',
  'đã hủy': 'cancelled',
  'từ chối': 'cancelled',
  'rejected': 'cancelled',
  'cancelled': 'cancelled'
};

var VALID_STATUSES = ['new', 'confirmed', 'in_transit', 'completed', 'cancelled'];

function normalizeStatusKey_(val) {
  var s = String(val || '').trim().toLowerCase();
  return STATUS_FROM_VI[s] || 'new';
}

function formatVnDateTime_(isoOrStr) {
  if (!isoOrStr) {
    return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm');
  }
  var d = new Date(isoOrStr);
  if (isNaN(d.getTime())) return String(isoOrStr);
  return Utilities.formatDate(d, CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm');
}

/**
 * Phục vụ giao diện Web App hoặc API GET
 */
function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || '';
  if (!action) {
    ensureDatabaseReady_();
    return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('Hệ thống Quản lý Booking Nhà cung cấp Vận tải')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
  }
  try {
    ensureDatabaseReady_();
    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        mode: 'official-gas-v3',
        message: 'Google Sheets Booking Backend Ready',
        sheets: [SHEETS.BOOKINGS, SHEETS.PROVIDERS, SHEETS.USERS, SHEETS.BOOKING_HISTORY],
        time: new Date().toISOString()
      });
    }
    if (action === 'list' || action === 'bootstrap') {
      var token = (e && e.parameter && e.parameter.token) || '';
      return jsonOut_(handleApiRequest({ action: 'bootstrap', token: token }));
    }
    return jsonOut_({ ok: false, error: 'Action GET không được hỗ trợ: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/**
 * Xử lý API POST
 */
function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var result = handleApiRequest(body);
    return jsonOut_(result);
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/**
 * Hàm RPC gọi trực tiếp từ google.script.run trong Index.html
 */
function gasApi(req) {
  try {
    return handleApiRequest(req || {});
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
}

/**
 * Bộ định tuyến API trung tâm
 */
function handleApiRequest(req) {
  var action = String(req.action || '').trim();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ensureDatabaseReady_();

    if (action === 'ping') {
      return {
        ok: true,
        mode: 'official-gas-v3',
        sheets: [SHEETS.BOOKINGS, SHEETS.PROVIDERS, SHEETS.USERS, SHEETS.BOOKING_HISTORY],
        time: new Date().toISOString()
      };
    }

    if (action === 'login') {
      return apiLogin_(req.username || req.identifier, req.password);
    }

    var auth = verifyToken_(req.token);
    if (!auth) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.'
      };
    }

    var user = auth.user;
    var isAdmin = user.role === 'admin';

    switch (action) {
      case 'bootstrap':
      case 'getData':
        return getAuthorizedData_(user);

      case 'createBooking':
      case 'upsertBooking':
        return apiUpsertBooking_(user, req.item, req.idempotencyKey);

      case 'changeStatus':
        return apiChangeStatus_(user, req.id || req.bookingId, req.status, req.notes, req.adminNotes, req.driverInfo);

      case 'deleteBooking':
        if (!isAdmin) throw new Error('Chỉ Quản trị viên / Điều phối mới có quyền xóa Booking.');
        return apiDeleteBooking_(user, req.id);

      case 'upsertProvider':
      case 'upsertAccount':
        if (!isAdmin) throw new Error('Chỉ Quản trị viên mới có quyền quản lý Nhà cung cấp.');
        return apiUpsertProvider_(user, req.item);

      case 'toggleProviderStatus':
        if (!isAdmin) throw new Error('Chỉ Quản trị viên mới có quyền khóa/mở khóa tài khoản.');
        return apiToggleProviderStatus_(user, req.id, req.active);

      case 'resetPassword':
        if (!isAdmin) throw new Error('Chỉ Quản trị viên mới có quyền cấp/đặt lại mật khẩu.');
        return apiResetPassword_(user, req.id, req.newPassword);

      case 'changeOwnPassword':
        return apiChangeOwnPassword_(user, req.currentPassword, req.newPassword);

      case 'deleteProvider':
      case 'deleteAccount':
        if (!isAdmin) throw new Error('Chỉ Quản trị viên mới có quyền xóa tài khoản Nhà cung cấp.');
        return apiDeleteProvider_(user, req.id);

      default:
        throw new Error('Yêu cầu không hợp lệ: ' + action);
    }
  } catch (err) {
    appendLog_(null, 'ERROR', action, String(err && err.message ? err.message : err));
    return { ok: false, error: String(err && err.message ? err.message : err) };
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
   KẾT NỐI GOOGLE SHEETS & KHỞI TẠO CẤU TRÚC TIẾNG VIỆT NGẮN GỌN
   ============================================================================ */

function getSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var configuredId = CONFIG.SPREADSHEET_ID || props.getProperty('SPREADSHEET_ID') || '';
  if (configuredId) {
    return SpreadsheetApp.openById(configuredId);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function getOrCreateSheet_(sheetName, columnDefs) {
  var ss = getSpreadsheet_();
  var sh = ss.getSheetByName(sheetName);
  if (!sh) {
    sh = ss.insertSheet(sheetName);
  }
  var headers = columnDefs.map(function (c) { return c.header; });
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length)
      .setValues([headers])
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readTable_(sheetName, columnDefs) {
  var sh = getOrCreateSheet_(sheetName, columnDefs);
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return [];
  var lastCol = Math.max(sh.getLastColumn(), columnDefs.length);
  var headerRow = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var rows = sh.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();

  var headerToKey = {};
  columnDefs.forEach(function (c) {
    headerToKey[c.header.toLowerCase()] = c.key;
    headerToKey[c.key.toLowerCase()] = c.key;
    if (c.aliases) {
      c.aliases.forEach(function (al) {
        headerToKey[al.toLowerCase()] = c.key;
      });
    }
  });

  return rows.filter(function (r) {
    return r.some(function (cell) { return String(cell || '').trim() !== ''; });
  }).map(function (r) {
    var obj = {};
    headerRow.forEach(function (h, idx) {
      var hClean = String(h || '').trim().toLowerCase();
      var k = headerToKey[hClean];
      if (k && (obj[k] === undefined || obj[k] === '')) {
        obj[k] = r[idx];
      }
      if (hClean === 'delivery location' && r[idx]) {
        obj._deliveryLoc = r[idx];
      }
    });
    if (obj._deliveryLoc && obj.route && obj.route !== obj._deliveryLoc && obj.route.indexOf('→') < 0) {
      obj.route = obj.route + ' → ' + obj._deliveryLoc;
    }
    columnDefs.forEach(function (c) {
      if (obj[c.key] === undefined) obj[c.key] = '';
    });
    return obj;
  });
}

function rewriteTableWithVietnameseHeaders_(sheetName, columnDefs, items) {
  var sh = getOrCreateSheet_(sheetName, columnDefs);
  var headers = columnDefs.map(function (c) { return c.header; });
  var maxCol = Math.max(sh.getLastColumn(), headers.length);
  var maxRow = Math.max(sh.getLastRow(), 1);
  sh.getRange(1, 1, maxRow, maxCol).clearContent();
  sh.getRange(1, 1, 1, headers.length)
    .setValues([headers])
    .setFontWeight('bold')
    .setBackground('#0f172a')
    .setFontColor('#ffffff');
  sh.setFrozenRows(1);

  if (items && items.length > 0) {
    var matrix = items.map(function (itemObj) {
      return columnDefs.map(function (c) {
        var v = itemObj[c.key];
        if (v === undefined || v === null) return '';
        if (Array.isArray(v) || typeof v === 'object') return JSON.stringify(v);
        return String(v);
      });
    });
    var range = sh.getRange(2, 1, matrix.length, columnDefs.length);
    range.setNumberFormat('@');
    range.setValues(matrix);
  }
}

function ensureSheetHeaderIsVietnamese_(sheetName, columnDefs) {
  var sh = getOrCreateSheet_(sheetName, columnDefs);
  var firstHeader = sh.getLastColumn() > 0 ? sh.getRange(1, 1, 1, 1).getDisplayValue() : '';
  if (firstHeader !== columnDefs[0].header) {
    var existingItems = readTable_(sheetName, columnDefs);
    rewriteTableWithVietnameseHeaders_(sheetName, columnDefs, existingItems);
  }
}

function upsertRowByKey_(sheetName, columnDefs, keyField, itemObj) {
  ensureSheetHeaderIsVietnamese_(sheetName, columnDefs);
  var sh = getOrCreateSheet_(sheetName, columnDefs);
  var keyColIndex = 1;
  for (var i = 0; i < columnDefs.length; i++) {
    if (columnDefs[i].key === keyField) {
      keyColIndex = i + 1;
      break;
    }
  }

  var lastRow = sh.getLastRow();
  var targetRow = -1;
  var matchVal = String(itemObj[keyField] || '').trim();
  if (lastRow >= 2 && matchVal) {
    var colVals = sh.getRange(2, keyColIndex, lastRow - 1, 1).getDisplayValues();
    for (var r = 0; r < colVals.length; r++) {
      if (String(colVals[r][0] || '').trim() === matchVal) {
        targetRow = r + 2;
        break;
      }
    }
  }
  if (targetRow < 0) targetRow = lastRow + 1;

  var rowValues = columnDefs.map(function (c) {
    var v = itemObj[c.key];
    if (c.key === 'status' && STATUS_LABELS[v]) {
      v = STATUS_LABELS[v];
    } else if (c.key === 'createdAt') {
      v = formatVnDateTime_(v);
    } else if (c.key === 'accountStatus') {
      v = (String(v).toUpperCase() === 'LOCKED' || String(v) === 'Đã khóa') ? 'Đã khóa' : 'Hoạt động';
    }
    if (v === undefined || v === null) return '';
    if (Array.isArray(v) || typeof v === 'object') return JSON.stringify(v);
    return String(v);
  });

  var range = sh.getRange(targetRow, 1, 1, columnDefs.length);
  range.setNumberFormat('@');
  range.setValues([rowValues]);
}

function deleteRowByKey_(sheetName, columnDefs, keyField, keyVal) {
  ensureSheetHeaderIsVietnamese_(sheetName, columnDefs);
  var sh = getOrCreateSheet_(sheetName, columnDefs);
  var keyColIndex = 1;
  for (var i = 0; i < columnDefs.length; i++) {
    if (columnDefs[i].key === keyField) {
      keyColIndex = i + 1;
      break;
    }
  }
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return false;
  var colVals = sh.getRange(2, keyColIndex, lastRow - 1, 1).getDisplayValues();
  for (var r = 0; r < colVals.length; r++) {
    if (String(colVals[r][0] || '').trim() === String(keyVal || '').trim()) {
      sh.deleteRow(r + 2);
      return true;
    }
  }
  return false;
}

function appendHistoryRow_(bookingCode, prevStatus, newStatus, updatedBy, notes) {
  ensureSheetHeaderIsVietnamese_(SHEETS.BOOKING_HISTORY, HISTORY_COLUMNS);
  var sh = getOrCreateSheet_(SHEETS.BOOKING_HISTORY, HISTORY_COLUMNS);
  var nowStr = formatVnDateTime_(new Date().toISOString());
  var histId = 'LS-' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyyMMddHHmmss');
  var row = [
    histId,
    bookingCode || '',
    STATUS_LABELS[prevStatus] || prevStatus || '',
    STATUS_LABELS[newStatus] || newStatus || '',
    updatedBy || 'Hệ thống',
    nowStr,
    notes || ''
  ];
  var nextRow = sh.getLastRow() + 1;
  var range = sh.getRange(nextRow, 1, 1, HISTORY_COLUMNS.length);
  range.setNumberFormat('@');
  range.setValues([row]);
}

function appendLog_(user, action, target, details) {
  try {
    ensureSheetHeaderIsVietnamese_(SHEETS.AUDIT_LOGS, LOG_COLUMNS);
    var sh = getOrCreateSheet_(SHEETS.AUDIT_LOGS, LOG_COLUMNS);
    var row = [
      'LOG-' + Date.now().toString(36).toUpperCase(),
      formatVnDateTime_(new Date().toISOString()),
      user ? user.username : 'system',
      user ? user.role : 'system',
      action || '',
      target || '',
      details || ''
    ];
    sh.appendRow(row);
  } catch (e) {}
}

/**
 * Khởi tạo 5 Sheets chuẩn Tiếng Việt và giữ nguyên danh sách Nhà cung cấp thực tế
 */
function ensureDatabaseReady_() {
  ensureSheetHeaderIsVietnamese_(SHEETS.BOOKINGS, BOOKING_COLUMNS);
  ensureSheetHeaderIsVietnamese_(SHEETS.PROVIDERS, PROVIDER_COLUMNS);
  ensureSheetHeaderIsVietnamese_(SHEETS.USERS, USER_COLUMNS);
  ensureSheetHeaderIsVietnamese_(SHEETS.BOOKING_HISTORY, HISTORY_COLUMNS);
  ensureSheetHeaderIsVietnamese_(SHEETS.AUDIT_LOGS, LOG_COLUMNS);

  var users = readTable_(SHEETS.USERS, USER_COLUMNS);
  var now = formatVnDateTime_(new Date().toISOString());

  var realProviders = {
    'NCC-001': {
      id: 'USR-NCC-001',
      providerId: 'NCC-001',
      username: 'ncc_duclong',
      passwordHash: 'sha256$c1fc94361b06$9d2ee441e9778b2fafe71d585a011b724d8bf29a786654b2520e6a01ebf52400',
      role: 'NCC',
      name: 'Đức Long',
      phone: '012345678',
      email: '',
      company: 'Công Ty TNHH Vận Tải và Chuyển Phát Nhanh Đức Long',
      accountStatus: 'Hoạt động',
      createdAt: now
    },
    'NCC-002': {
      id: 'USR-NCC-002',
      providerId: 'NCC-002',
      username: 'ncc_tunhi',
      passwordHash: 'sha256$35b77dfe7fae$23678d82eaeb703756c03c495f33c51a087e3d0497ac1e7f3ae73c440a32b7c7',
      role: 'NCC',
      name: 'Tú Nhị',
      phone: '0933 222 111',
      email: '',
      company: 'CÔNG TY TNHH TÚ NHỊ',
      accountStatus: 'Hoạt động',
      createdAt: now
    },
    'NCC-003': {
      id: 'USR-NCC-003',
      providerId: 'NCC-003',
      username: 'ncc_ngocvan',
      passwordHash: 'sha256$c3f07742bfa2$41f866c51d8e9bc53cb6d088cdace877a58d7069f114d7e66c949ee77b1dea8d',
      role: 'NCC',
      name: 'Ngọc Văn',
      phone: '0988 777 666',
      email: '',
      company: 'CONG TY TNHH VAN TAI NGOC VAN',
      accountStatus: 'Hoạt động',
      createdAt: now
    },
    'NCC-004': {
      id: 'USR-NCC-004',
      providerId: 'NCC-004',
      username: 'ncc_abh',
      passwordHash: 'sha256$7b9a1e9068ea$8efa9a9542ee387c83ff6e3f84ea10ae7e0d4d27a680462c2fd8af3b11e77cd8',
      role: 'NCC',
      name: 'ABH',
      phone: '0909 555 444',
      email: '',
      company: 'CÔNG TY CỔ PHẦN DỊCH VỤ THƯƠNG MAI TỔNG HỢP ABH',
      accountStatus: 'Hoạt động',
      createdAt: now
    },
    'NCC-005': {
      id: 'USR-NCC-005',
      providerId: 'NCC-005',
      username: 'ncc_nak',
      passwordHash: 'sha256$a5d9e2c14b08$7706a43e74d05145cecf31b697234d716405749a8ba3e61896b17bb9347c6964',
      role: 'NCC',
      name: 'Nak',
      phone: '0243 999 888',
      email: '',
      company: 'NAK Logistics',
      accountStatus: 'Hoạt động',
      createdAt: now
    }
  };

  var legacyNames = ['Vận tải Hoàng Long', 'Vận tải Minh Phát', 'Logistics Sao Việt', 'Vận tải Bắc Nam Express'];

  if (users.length === 0) {
    var adminUser = {
      id: 'USR-ADMIN-01',
      username: 'admin',
      passwordHash: hashPassword_('admin123'),
      role: 'Admin',
      providerId: 'ADMIN',
      name: 'Ban Điều Phối Vận Tải',
      phone: '0243 999 888',
      email: 'dieuphoi@nak.vn',
      company: 'Trung Tâm Điều Phối Vận Tải NAK',
      accountStatus: 'Hoạt động',
      createdAt: now
    };
    upsertRowByKey_(SHEETS.USERS, USER_COLUMNS, 'id', adminUser);
    Object.keys(realProviders).forEach(function (pid) {
      var rp = realProviders[pid];
      upsertRowByKey_(SHEETS.USERS, USER_COLUMNS, 'providerId', rp);
      upsertRowByKey_(SHEETS.PROVIDERS, PROVIDER_COLUMNS, 'providerId', {
        providerId: rp.providerId,
        providerName: rp.name,
        username: rp.username,
        phone: rp.phone,
        email: rp.email,
        company: rp.company,
        accountStatus: rp.accountStatus,
        createdAt: rp.createdAt
      });
    });
  } else {
    // Nếu Sheet đang chứa tên mẫu cũ (Vận tải Hoàng Long...) thì tự động cập nhật sang Đức Long, Tú Nhị, Ngọc Văn, ABH
    users.forEach(function (u) {
      var pid = u.providerId;
      if (realProviders[pid] && legacyNames.indexOf(String(u.name || '').trim()) >= 0) {
        var rp = realProviders[pid];
        upsertRowByKey_(SHEETS.USERS, USER_COLUMNS, 'providerId', rp);
        upsertRowByKey_(SHEETS.PROVIDERS, PROVIDER_COLUMNS, 'providerId', {
          providerId: rp.providerId,
          providerName: rp.name,
          username: rp.username,
          phone: rp.phone,
          email: rp.email,
          company: rp.company,
          accountStatus: rp.accountStatus,
          createdAt: rp.createdAt
        });
      }
    });
  }
}

/* ============================================================================
   BẢO MẬT MẬT KHẨU (SHA-256 + SALT) & SESSION TOKEN (HMAC-SHA256)
   ============================================================================ */

function getSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('LOGIBOOK_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('LOGIBOOK_SECRET', secret);
  }
  return secret;
}

function bytesToHex_(bytes) {
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function hashPassword_(plain, salt) {
  var s = salt || Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    s + ':' + String(plain),
    Utilities.Charset.UTF_8
  );
  return 'sha256$' + s + '$' + bytesToHex_(digest);
}

function verifyPasswordHash_(plain, stored) {
  var str = String(stored || '');
  if (str.indexOf('sha256$') === 0) {
    var parts = str.split('$');
    return hashPassword_(plain, parts[1]) === str;
  }
  return str === String(plain);
}

function createToken_(user) {
  var payloadObj = {
    uid: user.id,
    usr: user.username,
    role: user.role,
    pid: user.providerId || user.id,
    exp: Date.now() + CONFIG.TOKEN_TTL_MS
  };
  var payloadB64 = Utilities.base64EncodeWebSafe(JSON.stringify(payloadObj));
  var sigBytes = Utilities.computeHmacSha256Signature(payloadB64, getSecret_());
  var sigB64 = Utilities.base64EncodeWebSafe(sigBytes);
  return payloadB64 + '.' + sigB64;
}

function verifyToken_(token) {
  if (!token || typeof token !== 'string' || token.indexOf('.') < 0) return null;
  var parts = token.split('.');
  var payloadB64 = parts[0];
  var sigB64 = parts[1];
  var expectedSig = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(payloadB64, getSecret_())
  );
  if (sigB64 !== expectedSig) return null;
  var payloadJson = Utilities.newBlob(Utilities.base64DecodeWebSafe(payloadB64)).getDataAsString();
  var payload = JSON.parse(payloadJson);
  if (!payload || !payload.uid || (payload.exp && Date.now() > payload.exp)) return null;

  var users = readAllUsers_();
  var found = null;
  for (var i = 0; i < users.length; i++) {
    if (users[i].id === payload.uid || users[i].providerId === payload.uid || users[i].providerId === payload.pid) {
      found = users[i];
      break;
    }
  }
  if (!found || !found.active) return null;
  return { user: found, payload: payload };
}

function readAllUsers_() {
  var rawUsers = readTable_(SHEETS.USERS, USER_COLUMNS);
  var rawProviders = readTable_(SHEETS.PROVIDERS, PROVIDER_COLUMNS);
  var provMap = {};
  rawProviders.forEach(function (p) {
    provMap[p.providerId] = p;
    if (p.username) provMap[p.username.toLowerCase()] = p;
  });

  return rawUsers.map(function (u) {
    var p = provMap[u.providerId] || provMap[String(u.username || '').toLowerCase()] || {};
    var statusStr = String(u.accountStatus || p.accountStatus || 'ACTIVE').toUpperCase();
    var isActive = statusStr !== 'LOCKED' && statusStr !== 'ĐÃ KHÓA' && statusStr !== 'FALSE';
    var normalizedRole = String(u.role || 'provider').toLowerCase() === 'admin' ? 'admin' : 'ncc';
    return {
      id: u.id || ('USR-' + (u.providerId || p.providerId)),
      providerId: u.providerId || p.providerId || u.id,
      username: String(u.username || p.username || '').trim(),
      passwordHash: u.passwordHash || '',
      role: normalizedRole,
      name: p.providerName || u.name || u.username,
      providerName: p.providerName || u.name || u.username,
      company: p.company || u.company || p.providerName || u.name || '',
      phone: p.phone || u.phone || '',
      email: p.email || u.email || '',
      accountStatus: isActive ? 'ACTIVE' : 'LOCKED',
      active: isActive,
      createdAt: u.createdAt || p.createdAt || ''
    };
  });
}

function sanitizeUser_(u) {
  return {
    id: u.id,
    providerId: u.providerId || u.id,
    username: u.username,
    role: u.role,
    name: u.name,
    providerName: u.providerName || u.name,
    company: u.company || '',
    phone: u.phone || '',
    email: u.email || '',
    accountStatus: u.active ? 'ACTIVE' : 'LOCKED',
    active: Boolean(u.active),
    createdAt: u.createdAt || ''
  };
}

function apiLogin_(identifier, password) {
  var idStr = String(identifier || '').trim().toLowerCase();
  var p = String(password || '');
  if (!idStr || !p) {
    return { ok: false, error: 'Vui lòng nhập Tên đăng nhập (hoặc Email) và Mật khẩu.' };
  }

  var users = readAllUsers_();
  var found = null;
  for (var i = 0; i < users.length; i++) {
    var uname = String(users[i].username || '').toLowerCase();
    var uemail = String(users[i].email || '').toLowerCase();
    if (uname === idStr || (uemail && uemail === idStr)) {
      found = users[i];
      break;
    }
  }

  if (!found || !verifyPasswordHash_(p, found.passwordHash)) {
    return { ok: false, error: 'Tên đăng nhập/Email hoặc mật khẩu không chính xác.' };
  }
  if (!found.active) {
    return { ok: false, error: 'Tài khoản Nhà cung cấp này đang tạm khóa. Vui lòng liên hệ Quản trị viên / Điều phối.' };
  }

  if (String(found.passwordHash || '').indexOf('sha256$') !== 0) {
    found.passwordHash = hashPassword_(p);
    upsertRowByKey_(SHEETS.USERS, USER_COLUMNS, 'id', found);
  }

  var token = createToken_(found);
  appendLog_(found, 'LOGIN', found.username, 'Đăng nhập thành công');
  var res = getAuthorizedData_(found);
  res.token = token;
  res.user = sanitizeUser_(found);
  return res;
}

/* ============================================================================
   ĐỌC DỮ LIỆU BOOKING & LỊCH SỬ PHÂN QUYỀN THEO VAI TRÒ (RBAC)
   ============================================================================ */

function normalizeBookingRecord_(raw, historyByBooking, providerMap) {
  var code = raw.code || raw.bookingId || raw.id;
  var st = normalizeStatusKey_(raw.status);
  var pid = raw.providerId || raw.nccId || '';
  var pName = (providerMap && providerMap[pid]) ? providerMap[pid].name : (raw.providerName || raw.nccName || '');
  var histList = (historyByBooking && historyByBooking[code]) ? historyByBooking[code] : [];

  return {
    id: code,
    code: code,
    bookingId: code,
    createdAt: raw.createdAt || '',
    updatedAt: raw.updatedAt || raw.createdAt || '',
    providerId: pid,
    nccId: pid,
    providerName: pName,
    nccName: pName,
    customer: raw.customer || '',
    pickupDate: raw.pickupDate || '',
    pickupTime: raw.pickupTime || '',
    route: raw.route || '',
    pickupLocation: raw.route || '',
    vehicleType: raw.vehicleType || '',
    cargoType: raw.cargoType || '',
    cargo: raw.cargoType || '',
    quantity: raw.quantity || '',
    weight: raw.quantity || '',
    price: raw.price || '',
    notes: raw.notes || '',
    note: raw.notes || '',
    status: st,
    adminNotes: raw.adminNotes || '',
    driverName: raw.driverName || '',
    driverPhone: raw.driverPhone || '',
    plate: raw.plate || '',
    history: histList
  };
}

function readAllBookingsWithHistory_() {
  var rawBookings = readTable_(SHEETS.BOOKINGS, BOOKING_COLUMNS);
  var rawHistory = readTable_(SHEETS.BOOKING_HISTORY, HISTORY_COLUMNS);
  var allUsers = readAllUsers_();
  var providerMap = {};
  allUsers.forEach(function (u) {
    providerMap[u.providerId] = u;
  });

  var historyMap = {};
  rawHistory.forEach(function (h) {
    var bCode = h.bookingId;
    if (!bCode) return;
    if (!historyMap[bCode]) historyMap[bCode] = [];
    historyMap[bCode].push({
      historyId: h.historyId,
      bookingId: h.bookingId,
      previousStatus: h.previousStatus,
      newStatus: h.newStatus,
      by: h.updatedBy,
      updatedBy: h.updatedBy,
      at: h.timestamp,
      timestamp: h.timestamp,
      notes: h.notes,
      action: (h.previousStatus ? (h.previousStatus + ' → ') : '') + (h.newStatus || '') + (h.notes ? (' (' + h.notes + ')') : '')
    });
  });

  return rawBookings.map(function (b) {
    return normalizeBookingRecord_(b, historyMap, providerMap);
  });
}

function isBookingOwnedByUser_(booking, user) {
  if (!booking || !user) return false;
  var bPid = String(booking.providerId || booking.nccId || '').trim();
  return bPid === String(user.id).trim() || bPid === String(user.providerId).trim();
}

function getAuthorizedData_(user) {
  var isAdmin = user.role === 'admin';
  var allUsers = readAllUsers_();
  var allBookings = readAllBookingsWithHistory_();

  var visibleBookings = isAdmin
    ? allBookings
    : allBookings.filter(function (b) { return isBookingOwnedByUser_(b, user); });

  var visibleAccounts = isAdmin
    ? allUsers.map(sanitizeUser_)
    : [sanitizeUser_(user)];

  return {
    ok: true,
    mode: 'official-gas-v3',
    user: sanitizeUser_(user),
    bookings: visibleBookings,
    accounts: visibleAccounts,
    providers: visibleAccounts.filter(function (a) { return a.role !== 'admin'; }),
    serverTime: new Date().toISOString()
  };
}

/* ============================================================================
   NGHIỆP VỤ TẠO, CẬP NHẬT & CHUYỂN TRẠNG THÁI BOOKING
   ============================================================================ */

function generateUniqueBookingCode_(allBookings) {
  var datePart = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyyMMdd');
  var prefix = 'BK-' + datePart + '-';
  var maxSeq = 0;
  allBookings.forEach(function (b) {
    var c = String(b.code || '');
    if (c.indexOf(prefix) === 0) {
      var num = parseInt(c.slice(prefix.length), 10) || 0;
      if (num > maxSeq) maxSeq = num;
    }
  });
  return prefix + ('000' + (maxSeq + 1)).slice(-3);
}

function validateBookingInput_(item) {
  if (!item) throw new Error('Dữ liệu Booking không hợp lệ.');
  var pickupDate = String(item.pickupDate || '').trim();
  var pickupTime = String(item.pickupTime || '').trim();
  var route = String(item.route || item.pickupLocation || item.origin || '').trim();
  var vehicleType = String(item.vehicleType || '').trim();

  if (!pickupDate) throw new Error('Vui lòng chọn Ngày vận chuyển.');
  if (!pickupTime) throw new Error('Vui lòng chọn Giờ vận chuyển.');
  if (!route) throw new Error('Vui lòng nhập Tuyến đường vận chuyển.');
  if (!vehicleType) throw new Error('Vui lòng chọn Loại phương tiện.');
}

function canProviderTransition_(currentStatus, nextStatus) {
  if (currentStatus === nextStatus) return true;
  if (currentStatus === 'new' && nextStatus === 'cancelled') return true;
  if (currentStatus === 'confirmed' && nextStatus === 'in_transit') return true;
  if (currentStatus === 'in_transit' && nextStatus === 'completed') return true;
  return false;
}

function apiUpsertBooking_(user, item, idempotencyKey) {
  validateBookingInput_(item);
  var isAdmin = user.role === 'admin';
  var allBookings = readAllBookingsWithHistory_();
  var allUsers = readAllUsers_();

  var existing = null;
  for (var i = 0; i < allBookings.length; i++) {
    if ((item.id && allBookings[i].id === item.id) || (item.code && allBookings[i].code === item.code)) {
      existing = allBookings[i];
      break;
    }
  }

  var nowStr = formatVnDateTime_(new Date().toISOString());

  var targetProvider = user;
  if (isAdmin && (item.providerId || item.nccId)) {
    var requestedPid = String(item.providerId || item.nccId).trim();
    for (var j = 0; j < allUsers.length; j++) {
      if (allUsers[j].id === requestedPid || allUsers[j].providerId === requestedPid) {
        targetProvider = allUsers[j];
        break;
      }
    }
  }

  var routeVal = String(item.route || item.pickupLocation || item.origin || '').trim();

  if (existing) {
    if (!isAdmin) {
      if (!isBookingOwnedByUser_(existing, user)) {
        throw new Error('Truy cập bị từ chối: Bạn không có quyền chỉnh sửa Booking của nhà cung cấp khác.');
      }
      if (existing.status !== 'new') {
        throw new Error('Booking đã được xử lý, không thể chỉnh sửa thông tin.');
      }
    }

    var prevStatus = existing.status;
    var nextStatus = isAdmin && item.status ? normalizeStatusKey_(item.status) : existing.status;

    var updatedRecord = {
      code: existing.code,
      createdAt: existing.createdAt || nowStr,
      providerId: isAdmin ? (targetProvider.providerId || targetProvider.id) : (user.providerId || user.id),
      providerName: isAdmin ? targetProvider.name : user.name,
      customer: String(item.customer !== undefined ? item.customer : existing.customer).trim(),
      pickupDate: String(item.pickupDate || existing.pickupDate).trim(),
      pickupTime: String(item.pickupTime || existing.pickupTime).trim(),
      route: routeVal || existing.route,
      vehicleType: String(item.vehicleType || existing.vehicleType).trim(),
      cargoType: String(item.cargoType !== undefined ? item.cargoType : existing.cargoType).trim(),
      quantity: String(item.quantity !== undefined ? item.quantity : existing.quantity).trim(),
      driverName: String(item.driverName !== undefined ? item.driverName : existing.driverName).trim(),
      driverPhone: String(item.driverPhone !== undefined ? item.driverPhone : existing.driverPhone).trim(),
      plate: String(item.plate !== undefined ? item.plate : existing.plate).trim().toUpperCase(),
      price: String(item.price !== undefined ? item.price : existing.price).trim(),
      status: nextStatus,
      notes: String(item.notes !== undefined ? item.notes : existing.notes).trim(),
      adminNotes: isAdmin
        ? String(item.adminNotes !== undefined ? item.adminNotes : existing.adminNotes).trim()
        : existing.adminNotes
    };

    upsertRowByKey_(SHEETS.BOOKINGS, BOOKING_COLUMNS, 'code', updatedRecord);
    appendHistoryRow_(
      updatedRecord.code,
      prevStatus,
      nextStatus,
      user.name,
      prevStatus !== nextStatus ? 'Cập nhật Booking & đổi trạng thái' : 'Cập nhật thông tin Booking'
    );
  } else {
    var targetPid = isAdmin ? (targetProvider.providerId || targetProvider.id) : (user.providerId || user.id);
    var newCode = generateUniqueBookingCode_(allBookings);
    var initialStatus = isAdmin && item.status ? normalizeStatusKey_(item.status) : 'new';

    var createdRecord = {
      code: newCode,
      createdAt: nowStr,
      providerId: targetPid,
      providerName: isAdmin ? targetProvider.name : user.name,
      customer: String(item.customer || '').trim(),
      pickupDate: String(item.pickupDate || '').trim(),
      pickupTime: String(item.pickupTime || '').trim(),
      route: routeVal,
      vehicleType: String(item.vehicleType || '').trim(),
      cargoType: String(item.cargoType || item.cargo || '').trim(),
      quantity: String(item.quantity || item.weight || '').trim(),
      driverName: String(item.driverName || '').trim(),
      driverPhone: String(item.driverPhone || '').trim(),
      plate: String(item.plate || '').trim().toUpperCase(),
      price: String(item.price || '').trim(),
      status: initialStatus,
      notes: String(item.notes || item.note || '').trim(),
      adminNotes: isAdmin ? String(item.adminNotes || '').trim() : ''
    };

    upsertRowByKey_(SHEETS.BOOKINGS, BOOKING_COLUMNS, 'code', createdRecord);
    appendHistoryRow_(
      createdRecord.code,
      '',
      initialStatus,
      user.name,
      isAdmin ? 'Admin/Điều phối tạo Booking' : 'Nhà cung cấp tạo Booking mới'
    );
  }

  return getAuthorizedData_(user);
}

function apiChangeStatus_(user, bookingIdOrCode, newStatus, historyNote, adminNotes, driverInfo) {
  var st = normalizeStatusKey_(newStatus);
  var isAdmin = user.role === 'admin';
  var allBookings = readAllBookingsWithHistory_();
  var target = null;
  for (var i = 0; i < allBookings.length; i++) {
    if (allBookings[i].id === bookingIdOrCode || allBookings[i].code === bookingIdOrCode) {
      target = allBookings[i];
      break;
    }
  }
  if (!target) throw new Error('Không tìm thấy Booking cần cập nhật.');

  if (!isAdmin) {
    if (!isBookingOwnedByUser_(target, user)) {
      throw new Error('Bạn không có quyền thao tác trên Booking của Nhà cung cấp khác.');
    }
    if (!canProviderTransition_(target.status, st)) {
      throw new Error('Quy trình không cho phép Nhà cung cấp chuyển trạng thái này.');
    }
  }

  var prevStatus = target.status;
  target.status = st;
  if (isAdmin && adminNotes !== undefined) {
    target.adminNotes = String(adminNotes || '').trim();
  }
  if (driverInfo) {
    if (driverInfo.driverName !== undefined) target.driverName = String(driverInfo.driverName).trim();
    if (driverInfo.driverPhone !== undefined) target.driverPhone = String(driverInfo.driverPhone).trim();
    if (driverInfo.plate !== undefined) target.plate = String(driverInfo.plate).trim().toUpperCase();
  }

  upsertRowByKey_(SHEETS.BOOKINGS, BOOKING_COLUMNS, 'code', target);
  appendHistoryRow_(
    target.code,
    prevStatus,
    st,
    user.name,
    historyNote || (isAdmin && adminNotes ? adminNotes : ('Cập nhật trạng thái sang ' + (STATUS_LABELS[st] || st)))
  );

  return getAuthorizedData_(user);
}

function apiDeleteBooking_(user, idOrCode) {
  var allBookings = readAllBookingsWithHistory_();
  var target = null;
  for (var i = 0; i < allBookings.length; i++) {
    if (allBookings[i].id === idOrCode || allBookings[i].code === idOrCode) {
      target = allBookings[i];
      break;
    }
  }
  if (!target) throw new Error('Không tìm thấy Booking cần xóa.');
  deleteRowByKey_(SHEETS.BOOKINGS, BOOKING_COLUMNS, 'code', target.code);
  return getAuthorizedData_(user);
}

/* ============================================================================
   QUẢN LÝ NHÀ CUNG CẤP (PROVIDERS & USERS)
   ============================================================================ */

function generateNextProviderId_(users) {
  var maxNum = 0;
  users.forEach(function (u) {
    var pid = String(u.providerId || '');
    var m = pid.match(/^NCC-(\d+)$/i);
    if (m) {
      var n = parseInt(m[1], 10) || 0;
      if (n > maxNum) maxNum = n;
    }
  });
  return 'NCC-' + ('000' + (maxNum + 1)).slice(-3);
}

function apiUpsertProvider_(user, item) {
  if (!item || !String(item.name || item.providerName || '').trim()) {
    throw new Error('Vui lòng nhập Tên nhà cung cấp.');
  }
  var allUsers = readAllUsers_();
  var existing = null;
  for (var i = 0; i < allUsers.length; i++) {
    if ((item.id && allUsers[i].id === item.id) || (item.providerId && allUsers[i].providerId === item.providerId)) {
      existing = allUsers[i];
      break;
    }
  }

  var nowStr = formatVnDateTime_(new Date().toISOString());
  var providerName = String(item.providerName || item.name || '').trim();
  var company = String(item.company || providerName).trim();
  var phone = String(item.phone || '').trim();
  var email = String(item.email || '').trim();

  if (existing) {
    var nextUname = item.username ? String(item.username).trim().toLowerCase() : existing.username;
    if (!/^[a-z0-9_.]{3,30}$/.test(nextUname)) {
      throw new Error('Tên đăng nhập phải từ 3–30 ký tự (chữ thường, số, dấu chấm hoặc gạch dưới).');
    }
    for (var k = 0; k < allUsers.length; k++) {
      if (allUsers[k].id !== existing.id && allUsers[k].providerId !== existing.providerId &&
          allUsers[k].username.toLowerCase() === nextUname) {
        throw new Error('Tên đăng nhập "' + nextUname + '" đã tồn tại.');
      }
    }
    var activeFlag = item.active !== undefined ? Boolean(item.active) : existing.active;
    var accStatus = activeFlag ? 'Hoạt động' : 'Đã khóa';
    var pwHash = existing.passwordHash;
    if (item.password && String(item.password).length >= 6) {
      pwHash = hashPassword_(item.password);
    }

    var updatedUser = {
      id: existing.id,
      username: nextUname,
      passwordHash: pwHash,
      role: existing.role === 'admin' ? 'Admin' : 'NCC',
      providerId: existing.providerId,
      name: providerName,
      phone: phone,
      email: email,
      company: company,
      accountStatus: accStatus,
      createdAt: existing.createdAt || nowStr
    };
    upsertRowByKey_(SHEETS.USERS, USER_COLUMNS, 'providerId', updatedUser);

    if (existing.role !== 'admin') {
      upsertRowByKey_(SHEETS.PROVIDERS, PROVIDER_COLUMNS, 'providerId', {
        providerId: existing.providerId,
        providerName: providerName,
        username: nextUname,
        phone: phone,
        email: email,
        company: company,
        accountStatus: accStatus,
        createdAt: existing.createdAt || nowStr
      });
      // Đồng bộ tên Nhà cung cấp mới vào các dòng Booking của NCC này trên Sheet BOOKINGS
      var allBookings = readTable_(SHEETS.BOOKINGS, BOOKING_COLUMNS);
      allBookings.forEach(function (bk) {
        if (bk.providerId === existing.providerId && bk.providerName !== providerName) {
          bk.providerName = providerName;
          upsertRowByKey_(SHEETS.BOOKINGS, BOOKING_COLUMNS, 'code', bk);
        }
      });
    }
  } else {
    var uname = String(item.username || '').trim().toLowerCase();
    if (!/^[a-z0-9_.]{3,30}$/.test(uname)) {
      throw new Error('Tên đăng nhập phải từ 3–30 ký tự (chữ thường, số, dấu chấm hoặc gạch dưới).');
    }
    for (var j = 0; j < allUsers.length; j++) {
      if (allUsers[j].username.toLowerCase() === uname) {
        throw new Error('Tên đăng nhập "' + uname + '" đã tồn tại.');
      }
    }
    var rawPw = String(item.password || '').trim();
    if (rawPw.length < 6) {
      throw new Error('Mật khẩu khởi tạo phải có ít nhất 6 ký tự.');
    }

    var newProviderId = item.providerId && /^NCC-/i.test(item.providerId)
      ? String(item.providerId).toUpperCase()
      : generateNextProviderId_(allUsers);
    var newUserId = 'USR-' + newProviderId;

    var newUser = {
      id: newUserId,
      username: uname,
      passwordHash: hashPassword_(rawPw),
      role: 'NCC',
      providerId: newProviderId,
      name: providerName,
      phone: phone,
      email: email,
      company: company,
      accountStatus: 'Hoạt động',
      createdAt: nowStr
    };
    upsertRowByKey_(SHEETS.USERS, USER_COLUMNS, 'providerId', newUser);
    upsertRowByKey_(SHEETS.PROVIDERS, PROVIDER_COLUMNS, 'providerId', {
      providerId: newProviderId,
      providerName: providerName,
      username: uname,
      phone: phone,
      email: email,
      company: company,
      accountStatus: 'Hoạt động',
      createdAt: nowStr
    });
  }

  return getAuthorizedData_(user);
}

function apiToggleProviderStatus_(user, targetId, activeBool) {
  var allUsers = readAllUsers_();
  var target = null;
  for (var i = 0; i < allUsers.length; i++) {
    if (allUsers[i].id === targetId || allUsers[i].providerId === targetId) {
      target = allUsers[i];
      break;
    }
  }
  if (!target) throw new Error('Không tìm thấy tài khoản Nhà cung cấp.');
  if (target.role === 'admin') throw new Error('Không thể khóa tài khoản Quản trị viên.');

  var nextActive = activeBool !== undefined ? Boolean(activeBool) : !target.active;
  return apiUpsertProvider_(user, {
    id: target.id,
    providerId: target.providerId,
    name: target.name,
    company: target.company,
    phone: target.phone,
    email: target.email,
    active: nextActive
  });
}

function apiResetPassword_(user, targetId, newPassword) {
  if (!newPassword || String(newPassword).length < 6) {
    throw new Error('Mật khẩu mới phải từ 6 ký tự trở lên.');
  }
  var allUsers = readAllUsers_();
  var target = null;
  for (var i = 0; i < allUsers.length; i++) {
    if (allUsers[i].id === targetId || allUsers[i].providerId === targetId) {
      target = allUsers[i];
      break;
    }
  }
  if (!target) throw new Error('Không tìm thấy tài khoản.');

  target.passwordHash = hashPassword_(newPassword);
  upsertRowByKey_(SHEETS.USERS, USER_COLUMNS, 'providerId', {
    id: target.id,
    username: target.username,
    passwordHash: target.passwordHash,
    role: target.role === 'admin' ? 'Admin' : 'NCC',
    providerId: target.providerId,
    name: target.name,
    phone: target.phone,
    email: target.email,
    company: target.company,
    accountStatus: target.active ? 'Hoạt động' : 'Đã khóa',
    createdAt: target.createdAt
  });
  return getAuthorizedData_(user);
}

function apiChangeOwnPassword_(user, currentPassword, newPassword) {
  if (!verifyPasswordHash_(currentPassword, user.passwordHash)) {
    throw new Error('Mật khẩu hiện tại không chính xác.');
  }
  if (!newPassword || String(newPassword).length < 6) {
    throw new Error('Mật khẩu mới phải từ 6 ký tự trở lên.');
  }
  user.passwordHash = hashPassword_(newPassword);
  upsertRowByKey_(SHEETS.USERS, USER_COLUMNS, 'providerId', {
    id: user.id,
    username: user.username,
    passwordHash: user.passwordHash,
    role: user.role === 'admin' ? 'Admin' : 'NCC',
    providerId: user.providerId,
    name: user.name,
    phone: user.phone,
    email: user.email,
    company: user.company,
    accountStatus: user.active ? 'Hoạt động' : 'Đã khóa',
    createdAt: user.createdAt
  });
  return { ok: true };
}

function apiDeleteProvider_(user, targetId) {
  var allUsers = readAllUsers_();
  var target = null;
  for (var i = 0; i < allUsers.length; i++) {
    if (allUsers[i].id === targetId || allUsers[i].providerId === targetId) {
      target = allUsers[i];
      break;
    }
  }
  if (!target) throw new Error('Không tìm thấy Nhà cung cấp.');
  if (target.role === 'admin') throw new Error('Không thể xóa tài khoản Quản trị viên.');

  deleteRowByKey_(SHEETS.USERS, USER_COLUMNS, 'providerId', target.providerId);
  deleteRowByKey_(SHEETS.PROVIDERS, PROVIDER_COLUMNS, 'providerId', target.providerId);
  return getAuthorizedData_(user);
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
