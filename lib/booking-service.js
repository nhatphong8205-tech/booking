'use strict';
/**
 * ============================================================================
 * LOGIBOOK SAAS v3.5 – Backend Business Logic & Google Sheets API v4 Service
 * - Cấu trúc Google Sheets chuẩn Tiếng Việt:
 *   1. BOOKINGS        : Tổng hợp toàn bộ dữ liệu Booking vận tải
 *   2. GHN concung     : Booking riêng của khách hàng GHN concung
 *   3. GHN             : Booking riêng của khách hàng GHN
 *   4. Giáp Ánh Dương  : Booking riêng của khách hàng Giáp Ánh Dương
 *   5. USERS           : Tài khoản Admin & Nhà cung cấp, SHA-256 Hash & RBAC
 *   6. BOOKING_HISTORY : Lịch sử trạng thái & xử lý Booking
 *   7. AUDIT_LOGS      : Nhật ký bảo mật & hệ thống
 * ============================================================================
 */

const crypto = require('crypto');
const sheetsApi = require('./sheets-client');

const TIMEZONE = 'Asia/Ho_Chi_Minh';
const TOKEN_TTL_MS = 7 * 24 * 3600 * 1000; // 7 ngày

const SHEETS = {
  BOOKINGS: 'BOOKINGS',
  PENDING_BOOKINGS: '_PENDING_BOOKINGS',
  GIAP_ANH_DUONG: 'Giáp Ánh Dương',
  USERS: 'USERS',
  BOOKING_HISTORY: 'BOOKING_HISTORY',
  AUDIT_LOGS: 'AUDIT_LOGS',
};

const HIDDEN_SYSTEM_SHEETS = [SHEETS.PENDING_BOOKINGS];

const CUSTOMER_SHEETS = [
  SHEETS.GIAP_ANH_DUONG,
];

const REMOVED_LEGACY_SHEETS = ['PROVIDERS', 'GHN concung', 'GHN'];

const BOOKING_COLUMNS = [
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
  { header: 'Mã NCC', key: 'providerId', aliases: ['provider id', 'nccid'] },
  { header: 'Lương lái xe', key: 'driverSalary', aliases: ['driver salary', 'luong lai xe', 'lương tài xế'] },
];

const PROVIDER_COLUMNS = [
  { header: 'Mã NCC', key: 'providerId', aliases: ['provider id'] },
  { header: 'Nhà cung cấp', key: 'providerName', aliases: ['provider name'] },
  { header: 'Tài khoản', key: 'username', aliases: ['username'] },
  { header: 'Số điện thoại', key: 'phone', aliases: ['phone'] },
  { header: 'Email', key: 'email', aliases: ['email'] },
  { header: 'Công ty', key: 'company', aliases: ['company'] },
  { header: 'Trạng thái', key: 'accountStatus', aliases: ['account status'] },
  { header: 'Ngày tạo', key: 'createdAt', aliases: ['created at'] },
];

const USER_COLUMNS = [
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
  { header: 'Ngày tạo', key: 'createdAt', aliases: ['created at'] },
  { header: 'Mật khẩu', key: 'plainPassword', aliases: ['password', 'plain password', 'mat khau'] },
];

const HISTORY_COLUMNS = [
  { header: 'Mã LS', key: 'historyId', aliases: ['history id'] },
  { header: 'Mã BK', key: 'bookingId', aliases: ['booking id'] },
  { header: 'Trạng thái cũ', key: 'previousStatus', aliases: ['previous status'] },
  { header: 'Trạng thái mới', key: 'newStatus', aliases: ['new status'] },
  { header: 'Người xử lý', key: 'updatedBy', aliases: ['updated by'] },
  { header: 'Thời gian', key: 'timestamp', aliases: ['timestamp'] },
  { header: 'Ghi chú', key: 'notes', aliases: ['notes'] },
];

const LOG_COLUMNS = [
  { header: 'Mã Log', key: 'id', aliases: ['log id'] },
  { header: 'Thời gian', key: 'at', aliases: ['timestamp'] },
  { header: 'Tài khoản', key: 'username', aliases: ['username'] },
  { header: 'Vai trò', key: 'role', aliases: ['role'] },
  { header: 'Hành động', key: 'action', aliases: ['action'] },
  { header: 'Đối tượng', key: 'target', aliases: ['target'] },
  { header: 'Chi tiết', key: 'details', aliases: ['details'] },
];

const SHEET_SPECS = [
  { name: SHEETS.BOOKINGS, cols: BOOKING_COLUMNS },
  { name: SHEETS.PENDING_BOOKINGS, cols: BOOKING_COLUMNS, hidden: true },
  { name: SHEETS.GIAP_ANH_DUONG, cols: BOOKING_COLUMNS },
  { name: SHEETS.USERS, cols: USER_COLUMNS },
  { name: SHEETS.BOOKING_HISTORY, cols: HISTORY_COLUMNS },
  { name: SHEETS.AUDIT_LOGS, cols: LOG_COLUMNS },
];

function normalizeTextKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isConfirmedForCustomerSheet(status) {
  const st = normalizeStatusKey(status);
  return st === 'confirmed' || st === 'in_transit' || st === 'completed';
}

function isGiapAnhDuongCustomer(customer) {
  const norm = normalizeTextKey(customer);
  return Boolean(norm && (norm.includes('giap anh duong') || norm === 'gad'));
}

function resolveCustomerSheetName(customer) {
  if (isGiapAnhDuongCustomer(customer)) {
    return SHEETS.GIAP_ANH_DUONG;
  }
  return null;
}

const STATUS_LABELS = {
  new: 'Mới tạo',
  confirmed: 'Đã xác nhận',
  in_transit: 'Đang vận chuyển',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
};

const STATUS_FROM_VI = {
  'mới tạo': 'new',
  'chờ điều phối': 'new',
  'chờ duyệt': 'new',
  pending: 'new',
  new: 'new',
  'đã xác nhận': 'confirmed',
  confirmed: 'confirmed',
  'đang vận chuyển': 'in_transit',
  in_transit: 'in_transit',
  'hoàn thành': 'completed',
  completed: 'completed',
  'đã hủy': 'cancelled',
  'từ chối': 'cancelled',
  rejected: 'cancelled',
  cancelled: 'cancelled',
};

function normalizeStatusKey(val) {
  const s = String(val || '').trim().toLowerCase();
  return STATUS_FROM_VI[s] || 'new';
}

function getVnNowParts(dateObj = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = {};
  fmt.formatToParts(dateObj).forEach((p) => { parts[p.type] = p.value; });
  return parts;
}

function formatVnDateTime(isoOrStr) {
  if (!isoOrStr) {
    const p = getVnNowParts(new Date());
    return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
  }
  if (/^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}/.test(String(isoOrStr).trim())) {
    return String(isoOrStr).trim();
  }
  const d = new Date(isoOrStr);
  if (isNaN(d.getTime())) return String(isoOrStr);
  const p = getVnNowParts(d);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

function formatVnDateCompact(dateObj = new Date()) {
  const p = getVnNowParts(dateObj);
  return `${p.year}${p.month}${p.day}`;
}

function normalizeTime24(val) {
  const raw = String(val || '').trim();
  if (!raw) return '';
  const upper = raw.toUpperCase();
  const isPm = /\b(PM|CH)\b/.test(upper);
  const isAm = /\b(AM|SA)\b/.test(upper);
  const clean = upper.replace(/[^0-9:]/g, '');
  let h = 0;
  let m = 0;
  if (clean.includes(':')) {
    const [hs, ms] = clean.split(':');
    h = parseInt(hs, 10);
    m = parseInt(ms || '0', 10);
  } else if (/^\d{3,4}$/.test(clean)) {
    const padded = clean.padStart(4, '0');
    h = parseInt(padded.slice(0, 2), 10);
    m = parseInt(padded.slice(2, 4), 10);
  } else if (/^\d{1,2}$/.test(clean)) {
    h = parseInt(clean, 10);
    m = 0;
  } else {
    return raw;
  }
  if (isNaN(h) || isNaN(m)) return raw;
  if (isPm && h >= 1 && h < 12) h += 12;
  if (isAm && h === 12) h = 0;
  if (h < 0 || h > 23 || m < 0 || m > 59) return raw;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/* ---------------- Password Hashing (SHA-256 + Salt) & HMAC Token ---------------- */
function getSigningSecret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET.trim();
  const cfg = sheetsApi.getConfig();
  return crypto.createHash('sha256')
    .update(`nak-booking-v3:${cfg.spreadsheetId}:${cfg.clientEmail || 'local'}`)
    .digest('hex');
}

function hashPassword(plain, salt) {
  const s = salt || crypto.randomBytes(6).toString('hex');
  const hex = crypto.createHash('sha256').update(`${s}:${String(plain)}`, 'utf8').digest('hex');
  return `sha256$${s}$${hex}`;
}

function verifyPasswordHash(plain, stored) {
  const str = String(stored || '');
  if (str.startsWith('sha256$')) {
    const parts = str.split('$');
    if (parts.length >= 3) {
      return hashPassword(plain, parts[1]) === str;
    }
  }
  return str === String(plain);
}

function base64UrlEncode(str) {
  return Buffer.from(str, 'utf8').toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(b64) {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function createToken(user) {
  const payloadObj = {
    uid: user.id,
    usr: user.username,
    role: user.role,
    pid: user.providerId || user.id,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payloadObj));
  const sigB64 = crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${payloadB64}.${sigB64}`;
}

function verifyTokenPayload(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sigB64] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  if (sigB64 !== expectedSig) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64));
    if (!payload || !payload.uid || (payload.exp && Date.now() > payload.exp)) return null;
    return payload;
  } catch {
    return null;
  }
}

/* ---------------- Table Parsing & Row Serialization ---------------- */
function parseSheetRows(values, columnDefs) {
  if (!values || values.length < 2) return [];
  const headerRow = values[0];
  const dataRows = values.slice(1);

  const headerToKey = {};
  columnDefs.forEach((c) => {
    headerToKey[c.header.toLowerCase()] = c.key;
    headerToKey[c.key.toLowerCase()] = c.key;
    (c.aliases || []).forEach((al) => {
      headerToKey[al.toLowerCase()] = c.key;
    });
  });

  const parsed = [];
  dataRows.forEach((r, idx) => {
    const hasContent = r && r.some((cell) => String(cell || '').trim() !== '');
    if (!hasContent) return;
    const obj = { _rowNumber: idx + 2 }; // 1-based Google Sheet row number
    headerRow.forEach((h, colIdx) => {
      const hClean = String(h || '').trim().toLowerCase();
      const k = headerToKey[hClean];
      if (k && (obj[k] === undefined || obj[k] === '')) {
        obj[k] = r[colIdx] !== undefined ? String(r[colIdx]) : '';
      }
      if (hClean === 'delivery location' && r[colIdx]) {
        obj._deliveryLoc = String(r[colIdx]);
      }
    });
    if (obj._deliveryLoc && obj.route && obj.route !== obj._deliveryLoc && !obj.route.includes('→')) {
      obj.route = `${obj.route} → ${obj._deliveryLoc}`;
    }
    columnDefs.forEach((c) => {
      if (obj[c.key] === undefined) obj[c.key] = '';
    });
    parsed.push(obj);
  });
  return parsed;
}

function serializeRow(columnDefs, itemObj) {
  return columnDefs.map((c) => {
    let v = itemObj[c.key];
    if (c.key === 'status' && STATUS_LABELS[v]) {
      v = STATUS_LABELS[v];
    } else if (c.key === 'createdAt') {
      v = formatVnDateTime(v);
    } else if (c.key === 'pickupTime') {
      v = normalizeTime24(v);
    } else if (c.key === 'accountStatus') {
      const s = String(v || '').toUpperCase();
      v = (s === 'LOCKED' || String(v) === 'Đã khóa' || v === false) ? 'Đã khóa' : 'Hoạt động';
    }
    if (v === undefined || v === null) return '';
    if (Array.isArray(v) || typeof v === 'object') return JSON.stringify(v);
    return String(v);
  });
}

/* ---------------- Ensure 5 Sheets & Seed Default Accounts ---------------- */
let schemaCheckedAt = 0;

function getInitialSeedUsers(nowStr) {
  return [
    {
      id: 'USR-ADMIN-01',
      providerId: 'ADMIN',
      username: 'admin',
      passwordHash: 'sha256$s_adm$2969d7eb08643a79cc4b5840db93db686b4d2348a5ae6e2cbd831d6906fe927a',
      plainPassword: '',
      role: 'Admin',
      name: 'Ban Điều Phối Vận Tải',
      phone: '0243 999 888',
      email: 'dieuphoi@nak.vn',
      company: 'Trung Tâm Điều Phối Vận Tải NAK',
      accountStatus: 'Hoạt động',
      createdAt: nowStr,
    },
    {
      id: 'USR-NCC-001',
      providerId: 'NCC-001',
      username: 'ncc_duclong',
      passwordHash: 'sha256$c1fc94361b06$9d2ee441e9778b2fafe71d585a011b724d8bf29a786654b2520e6a01ebf52400',
      plainPassword: '123456',
      role: 'NCC',
      name: 'Đức Long',
      phone: '012345678',
      email: '',
      company: 'Công Ty TNHH Vận Tải và Chuyển Phát Nhanh Đức Long',
      accountStatus: 'Hoạt động',
      createdAt: nowStr,
    },
    {
      id: 'USR-NCC-002',
      providerId: 'NCC-002',
      username: 'ncc_tunhi',
      passwordHash: 'sha256$35b77dfe7fae$23678d82eaeb703756c03c495f33c51a087e3d0497ac1e7f3ae73c440a32b7c7',
      plainPassword: '123456',
      role: 'NCC',
      name: 'Tú Nhị',
      phone: '0933 222 111',
      email: '',
      company: 'CÔNG TY TNHH TÚ NHỊ',
      accountStatus: 'Hoạt động',
      createdAt: nowStr,
    },
    {
      id: 'USR-NCC-003',
      providerId: 'NCC-003',
      username: 'ncc_ngocvan',
      passwordHash: 'sha256$c3f07742bfa2$41f866c51d8e9bc53cb6d088cdace877a58d7069f114d7e66c949ee77b1dea8d',
      plainPassword: '123456',
      role: 'NCC',
      name: 'Ngọc Văn',
      phone: '0988 777 666',
      email: '',
      company: 'CONG TY TNHH VAN TAI NGOC VAN',
      accountStatus: 'Hoạt động',
      createdAt: nowStr,
    },
    {
      id: 'USR-NCC-004',
      providerId: 'NCC-004',
      username: 'ncc_abh',
      passwordHash: 'sha256$7b9a1e9068ea$8efa9a9542ee387c83ff6e3f84ea10ae7e0d4d27a680462c2fd8af3b11e77cd8',
      plainPassword: '123456',
      role: 'NCC',
      name: 'ABH',
      phone: '0909 555 444',
      email: '',
      company: 'CÔNG TY CỔ PHẦN DỊCH VỤ THƯƠNG MAI TỔNG HỢP ABH',
      accountStatus: 'Hoạt động',
      createdAt: nowStr,
    },
    {
      id: 'USR-NCC-005',
      providerId: 'NCC-005',
      username: 'ncc_nak',
      passwordHash: 'sha256$s_nak5$92705158b2ddd03cb44f234ea563ac14d963fcde3b18765939a832261a112331',
      plainPassword: '123456',
      role: 'NCC',
      name: 'NAK',
      phone: '0243 999 888',
      email: '',
      company: 'NAK Logistics',
      accountStatus: 'Hoạt động',
      createdAt: nowStr,
    },
  ];
}

async function migrateFromLegacySpreadsheet(targetMeta) {
  const cfg = sheetsApi.getConfig();
  const legacyId = sheetsApi.LEGACY_SPREADSHEET_ID;
  if (!legacyId || cfg.spreadsheetId === legacyId) return null;

  try {
    const legacyMeta = await sheetsApi.getSpreadsheetMetaById(legacyId);
    const migratableSpecs = SHEET_SPECS.filter((s) => legacyMeta.sheets[s.name] !== undefined);
    if (!migratableSpecs.length) return { skipped: true, reason: 'No matching sheets in legacy spreadsheet' };

    const legacyRanges = migratableSpecs.map((s) => `${sheetsApi.quoteSheetName(s.name)}!A1:Z`);
    const targetRanges = migratableSpecs.map((s) => `${sheetsApi.quoteSheetName(s.name)}!A1:Z`);
    const [legacyData, targetData] = await Promise.all([
      sheetsApi.batchGetValuesFromSpreadsheet(legacyId, legacyRanges),
      sheetsApi.batchGetValues(targetRanges),
    ]);

    const summary = {};
    for (let i = 0; i < migratableSpecs.length; i++) {
      const spec = migratableSpecs[i];
      const keyField = spec.cols[0].key;
      const oldRows = parseSheetRows(legacyData[i]?.values || [], spec.cols);
      const curRows = parseSheetRows(targetData[i]?.values || [], spec.cols);
      const existingKeys = new Set(curRows.map((r) => String(r[keyField] || '').trim()).filter(Boolean));

      const toAppend = [];
      oldRows.forEach((rowObj) => {
        const k = String(rowObj[keyField] || '').trim();
        if (!k || existingKeys.has(k)) return;
        const normalizedObj = spec.cols === BOOKING_COLUMNS
          ? { ...rowObj, status: normalizeStatusKey(rowObj.status) }
          : rowObj;
        toAppend.push(serializeRow(spec.cols, normalizedObj));
        existingKeys.add(k);
      });

      if (toAppend.length > 0) {
        await sheetsApi.appendValues(spec.name, toAppend);
      }
      summary[spec.name] = toAppend.length;
    }

    await sortBookingSheets([SHEETS.BOOKINGS, ...CUSTOMER_SHEETS], targetMeta);
    return { from: legacyId, to: cfg.spreadsheetId, importedRows: summary };
  } catch (err) {
    return { from: legacyId, error: err && err.message ? err.message : String(err) };
  }
}

async function ensureDatabaseReady(force = false) {
  if (!force && schemaCheckedAt && Date.now() - schemaCheckedAt < 60000) {
    return null;
  }

  let meta = await sheetsApi.getSpreadsheetMeta();
  const missingSheets = SHEET_SPECS.filter((s) => meta.sheets[s.name] === undefined);

  if (missingSheets.length > 0) {
    const createReqs = missingSheets.map((s) => ({
      addSheet: { properties: { title: s.name, hidden: Boolean(s.hidden) } },
    }));
    await sheetsApi.batchUpdateSpreadsheet(createReqs);
    meta = await sheetsApi.getSpreadsheetMeta();
  }

  // Ensure internal system tabs (e.g. _PENDING_BOOKINGS) stay hidden from visible Google Sheets bar
  const hideReqs = SHEET_SPECS
    .filter((s) => s.hidden && meta.sheets[s.name] !== undefined)
    .map((s) => ({
      updateSheetProperties: {
        properties: { sheetId: meta.sheets[s.name], hidden: true },
        fields: 'hidden',
      },
    }));
  if (hideReqs.length > 0 && (missingSheets.length > 0 || force)) {
    await sheetsApi.batchUpdateSpreadsheet(hideReqs);
  }

  // Delete removed legacy sheets (PROVIDERS, GHN concung, GHN) safely when multiple sheets exist
  const totalSheetCount = Object.keys(meta.sheets).length;
  const legacyToDelete = REMOVED_LEGACY_SHEETS.filter((name) => meta.sheets[name] !== undefined);
  if (legacyToDelete.length > 0 && totalSheetCount > legacyToDelete.length) {
    const delReqs = legacyToDelete.map((name) => ({
      deleteSheet: { sheetId: meta.sheets[name] },
    }));
    await sheetsApi.batchUpdateSpreadsheet(delReqs);
    meta = await sheetsApi.getSpreadsheetMeta();
  }

  // Read row 1..2 of all sheets in a single batchGet
  const ranges = SHEET_SPECS.map((s) => `${sheetsApi.quoteSheetName(s.name)}!A1:${sheetsApi.colIndexToLetter(s.cols.length)}2`);
  const valueRanges = await sheetsApi.batchGetValues(ranges);

  const formatReqs = [];
  for (let i = 0; i < SHEET_SPECS.length; i++) {
    const spec = SHEET_SPECS[i];
    const rows = valueRanges[i]?.values || [];
    const headers = spec.cols.map((c) => c.header);
    const hasHeader = rows.length > 0 && rows[0] && rows[0].some((x) => String(x || '').trim() !== '');
    const needsHeaderUpgrade = hasHeader && rows[0].length < headers.length;

    if (!hasHeader || (force && needsHeaderUpgrade)) {
      await sheetsApi.updateValues(`${sheetsApi.quoteSheetName(spec.name)}!A1:${sheetsApi.colIndexToLetter(headers.length)}1`, [headers]);
      if (meta.sheets[spec.name] !== undefined) {
        formatReqs.push(...sheetsApi.buildHeaderFormatRequests(meta.sheets[spec.name], headers.length));
      }
    } else if (force && meta.sheets[spec.name] !== undefined) {
      // Re-apply clean header + white data rows formatting on explicit init
      formatReqs.push(...sheetsApi.buildHeaderFormatRequests(meta.sheets[spec.name], headers.length));
    }
  }

  if (formatReqs.length > 0) {
    await sheetsApi.batchUpdateSpreadsheet(formatReqs);
  }

  let userRows = valueRanges[SHEET_SPECS.findIndex((s) => s.name === SHEETS.USERS)]?.values || [];
  let migrationResult = null;

  // Migrate data from legacy Booking spreadsheet (1V5uE_...OSFo) into unified spreadsheet (1nHriq_...EcdI)
  if (force || userRows.length < 2) {
    migrationResult = await migrateFromLegacySpreadsheet(meta);
    if (userRows.length < 2) {
      const checkUsers = await sheetsApi.batchGetValues([`${sheetsApi.quoteSheetName(SHEETS.USERS)}!A1:M2`]);
      userRows = checkUsers[0]?.values || [];
    }
  }

  // Seed initial Admin & 5 real Providers ONLY if USERS sheet still has no data rows after migration
  if (userRows.length < 2) {
    const nowStr = formatVnDateTime();
    const seedUsers = getInitialSeedUsers(nowStr);
    const userMatrix = seedUsers.map((u) => serializeRow(USER_COLUMNS, u));
    await sheetsApi.appendValues(SHEETS.USERS, userMatrix);
  } else if (force) {
    // On explicit init, ensure NCC-005 (NAK) exists in USERS without touching NCC-001..004
    const fullUsersRes = await sheetsApi.batchGetValues([`${sheetsApi.quoteSheetName(SHEETS.USERS)}!A1:M`]);
    const existingUsers = parseSheetRows(fullUsersRes[0]?.values || [], USER_COLUMNS);
    const nowStr = formatVnDateTime();
    const nakSeed = getInitialSeedUsers(nowStr).find((u) => u.providerId === 'NCC-005');

    if (nakSeed) {
      const hasNakUser = existingUsers.some((u) =>
        u.providerId === 'NCC-005' ||
        String(u.username || '').toLowerCase() === 'ncc_nak' ||
        String(u.name || '').trim().toLowerCase() === 'nak'
      );
      if (!hasNakUser) {
        await sheetsApi.appendValues(SHEETS.USERS, [serializeRow(USER_COLUMNS, nakSeed)]);
      }
    }

    // Move any unconfirmed (new/cancelled) bookings OUT of visible BOOKINGS into hidden _PENDING_BOOKINGS
    const syncRanges = [
      `${sheetsApi.quoteSheetName(SHEETS.BOOKINGS)}!A1:Z`,
      `${sheetsApi.quoteSheetName(SHEETS.PENDING_BOOKINGS)}!A1:Z`,
      ...CUSTOMER_SHEETS.map((s) => `${sheetsApi.quoteSheetName(s)}!A1:Z`),
    ];
    const syncVals = await sheetsApi.batchGetValues(syncRanges);
    const allVisibleBookings = parseSheetRows(syncVals[0]?.values || [], BOOKING_COLUMNS);
    const allPendingBookings = parseSheetRows(syncVals[1]?.values || [], BOOKING_COLUMNS);
    const pendingCodes = new Set(allPendingBookings.map((r) => String(r.code || '').trim()).filter(Boolean));

    const unconfirmedInVisible = allVisibleBookings.filter((bk) => !isConfirmedForCustomerSheet(bk.status));
    if (unconfirmedInVisible.length > 0) {
      const toMoveToPending = [];
      unconfirmedInVisible.forEach((bk) => {
        const code = String(bk.code || '').trim();
        if (code && !pendingCodes.has(code)) {
          toMoveToPending.push(serializeRow(BOOKING_COLUMNS, {
            ...bk,
            status: normalizeStatusKey(bk.status),
          }));
          pendingCodes.add(code);
        }
      });
      if (toMoveToPending.length > 0) {
        await sheetsApi.appendValues(SHEETS.PENDING_BOOKINGS, toMoveToPending);
      }
      // Delete moved rows from BOOKINGS bottom-up so row indices never shift
      const deleteReqs = unconfirmedInVisible
        .map((bk) => bk._rowNumber)
        .filter((r) => r >= 2)
        .sort((a, b) => b - a)
        .map((rowNum) => ({
          deleteDimension: {
            range: {
              sheetId: meta.sheets[SHEETS.BOOKINGS],
              dimension: 'ROWS',
              startIndex: rowNum - 1,
              endIndex: rowNum,
            },
          },
        }));
      if (deleteReqs.length > 0) {
        await sheetsApi.batchUpdateSpreadsheet(deleteReqs);
      }
    }

    // Backfill ONLY Admin-confirmed bookings in BOOKINGS into their matching customer sheet
    const existingCodesBySheet = {};
    CUSTOMER_SHEETS.forEach((sheetName, idx) => {
      const rows = parseSheetRows(syncVals[idx + 2]?.values || [], BOOKING_COLUMNS);
      existingCodesBySheet[sheetName] = new Set(rows.map((r) => String(r.code || '').trim()));
    });

    const rowsToAppendBySheet = {};
    allVisibleBookings.forEach((bk) => {
      if (!isConfirmedForCustomerSheet(bk.status)) return;
      const targetSheet = resolveCustomerSheetName(bk.customer);
      if (!targetSheet) return;
      const code = String(bk.code || '').trim();
      if (!code || existingCodesBySheet[targetSheet].has(code)) return;
      if (!rowsToAppendBySheet[targetSheet]) rowsToAppendBySheet[targetSheet] = [];
      rowsToAppendBySheet[targetSheet].push(serializeRow(BOOKING_COLUMNS, {
        ...bk,
        status: normalizeStatusKey(bk.status),
      }));
      existingCodesBySheet[targetSheet].add(code);
    });

    for (const sheetName of Object.keys(rowsToAppendBySheet)) {
      if (rowsToAppendBySheet[sheetName].length > 0) {
        await sheetsApi.appendValues(sheetName, rowsToAppendBySheet[sheetName]);
      }
    }

    // Sort BOOKINGS & customer sheets chronologically by Ngày chạy (Col E) -> Giờ (Col F) -> Mã BK (Col A)
    await sortBookingSheets([SHEETS.BOOKINGS, ...CUSTOMER_SHEETS], meta);
  }

  schemaCheckedAt = Date.now();
  return migrationResult;
}

/* ---------------- Read All Core Data in 1 Batch Call ---------------- */
async function readAllState() {
  const valueRanges = await sheetsApi.batchGetValues([
    `${sheetsApi.quoteSheetName(SHEETS.BOOKINGS)}!A1:Z`,
    `${sheetsApi.quoteSheetName(SHEETS.PENDING_BOOKINGS)}!A1:Z`,
    `${sheetsApi.quoteSheetName(SHEETS.USERS)}!A1:Z`,
    `${sheetsApi.quoteSheetName(SHEETS.BOOKING_HISTORY)}!A1:Z`,
  ]);

  const rawConfirmedBookings = parseSheetRows(valueRanges[0]?.values || [], BOOKING_COLUMNS)
    .map((r) => ({ ...r, _sheetName: SHEETS.BOOKINGS }));
  const rawPendingBookings = parseSheetRows(valueRanges[1]?.values || [], BOOKING_COLUMNS)
    .map((r) => ({ ...r, _sheetName: SHEETS.PENDING_BOOKINGS }));
  const rawUsers = parseSheetRows(valueRanges[2]?.values || [], USER_COLUMNS);
  const rawHistory = parseSheetRows(valueRanges[3]?.values || [], HISTORY_COLUMNS);

  // Merge BOOKINGS (confirmed) + _PENDING_BOOKINGS (pending/cancelled), deduplicating by code (BOOKINGS wins)
  const seenBookingCodes = new Set();
  const rawBookings = [];
  rawConfirmedBookings.forEach((r) => {
    const c = String(r.code || '').trim();
    if (c) seenBookingCodes.add(c);
    rawBookings.push(r);
  });
  rawPendingBookings.forEach((r) => {
    const c = String(r.code || '').trim();
    if (c && seenBookingCodes.has(c)) return;
    if (c) seenBookingCodes.add(c);
    rawBookings.push(r);
  });

  const users = rawUsers.map((u) => {
    const statusStr = String(u.accountStatus || 'ACTIVE').toUpperCase();
    const isActive = statusStr !== 'LOCKED' && statusStr !== 'ĐÃ KHÓA' && statusStr !== 'FALSE';
    const normalizedRole = String(u.role || 'provider').toLowerCase() === 'admin' ? 'admin' : 'ncc';
    let plainPw = String(u.plainPassword || '').trim();
    if (normalizedRole !== 'admin' && !plainPw) {
      if (verifyPasswordHash('123456', u.passwordHash)) plainPw = '123456';
      else if (verifyPasswordHash('ncc123', u.passwordHash)) plainPw = 'ncc123';
    }
    return {
      _rowNumber: u._rowNumber,
      id: u.id || `USR-${u.providerId}`,
      providerId: u.providerId || u.id,
      username: String(u.username || '').trim(),
      passwordHash: u.passwordHash || '',
      plainPassword: normalizedRole === 'admin' ? '' : plainPw,
      role: normalizedRole,
      name: u.name || u.username,
      providerName: u.name || u.username,
      company: u.company || u.name || '',
      phone: u.phone || '',
      email: u.email || '',
      accountStatus: isActive ? 'ACTIVE' : 'LOCKED',
      active: isActive,
      createdAt: u.createdAt || '',
    };
  });

  const userByPid = {};
  users.forEach((u) => { userByPid[u.providerId] = u; });

  const historyMap = {};
  rawHistory.forEach((h) => {
    const bCode = h.bookingId;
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
      action: `${h.previousStatus ? `${h.previousStatus} → ` : ''}${h.newStatus || ''}${h.notes ? ` (${h.notes})` : ''}`,
    });
  });

  const bookings = rawBookings.map((raw) => {
    const code = raw.code || raw.bookingId || raw.id;
    const pid = raw.providerId || raw.nccId || '';
    const pName = (userByPid[pid] && userByPid[pid].name) || raw.providerName || '';
    return {
      _rowNumber: raw._rowNumber,
      _sheetName: raw._sheetName || SHEETS.BOOKINGS,
      id: code,
      code,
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
      driverSalary: raw.driverSalary || '',
      notes: raw.notes || '',
      note: raw.notes || '',
      status: normalizeStatusKey(raw.status),
      adminNotes: raw.adminNotes || '',
      driverName: raw.driverName || '',
      driverPhone: raw.driverPhone || '',
      plate: raw.plate || '',
      source: 'ncc',
      history: historyMap[code] || [],
    };
  });

  return { users, bookings, rawHistory };
}

function sanitizeUser(u, includeCreds = false) {
  const obj = {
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
    createdAt: u.createdAt || '',
  };
  if (includeCreds && u.role !== 'admin') {
    obj.plainPassword = u.plainPassword || '';
  }
  return obj;
}

function sanitizeBooking(b, isAdmin = false) {
  const copy = { ...b };
  delete copy._rowNumber;
  delete copy._sheetName;
  if (!isAdmin) {
    copy.driverSalary = '';
    if (isGiapAnhDuongCustomer(copy.customer)) {
      copy.customer = '';
    }
  }
  return copy;
}

function isBookingOwnedByUser(booking, user) {
  if (!booking || !user) return false;
  const bPid = String(booking.providerId || booking.nccId || '').trim();
  return bPid === String(user.id).trim() || bPid === String(user.providerId).trim();
}

async function buildAuthorizedResponse(user) {
  const { users, bookings } = await readAllState();
  const isAdmin = user.role === 'admin';
  const freshUser = users.find((u) => u.id === user.id || u.providerId === user.providerId) || user;

  const visibleBookings = (isAdmin ? bookings : bookings.filter((b) => isBookingOwnedByUser(b, freshUser)))
    .map((b) => sanitizeBooking(b, isAdmin))
    .reverse();

  const visibleAccounts = isAdmin
    ? users.map((u) => sanitizeUser(u, true))
    : [sanitizeUser(freshUser, false)];

  return {
    ok: true,
    mode: 'vercel-sheets-api-v4',
    spreadsheetId: sheetsApi.getConfig().spreadsheetId,
    user: sanitizeUser(freshUser, false),
    bookings: visibleBookings,
    accounts: visibleAccounts,
    providers: visibleAccounts.filter((a) => a.role !== 'admin'),
    serverTime: new Date().toISOString(),
  };
}

async function upsertRow(sheetName, columnDefs, rowNumber, itemObj) {
  const rowVals = serializeRow(columnDefs, itemObj);
  if (rowNumber && rowNumber >= 2) {
    const endCol = sheetsApi.colIndexToLetter(columnDefs.length);
    await sheetsApi.updateValues(`${sheetsApi.quoteSheetName(sheetName)}!A${rowNumber}:${endCol}${rowNumber}`, [rowVals]);
  } else {
    await sheetsApi.appendValues(sheetName, [rowVals]);
  }
}

function getBookingStorageSheet(status) {
  return isConfirmedForCustomerSheet(status) ? SHEETS.BOOKINGS : SHEETS.PENDING_BOOKINGS;
}

async function saveBookingRecord(record, existing = null) {
  const targetSheet = getBookingStorageSheet(record.status);
  const currentSheet = existing ? (existing._sheetName || SHEETS.BOOKINGS) : null;
  const currentRow = existing ? existing._rowNumber : -1;

  if (currentSheet && currentSheet === targetSheet && currentRow >= 2) {
    await upsertRow(targetSheet, BOOKING_COLUMNS, currentRow, record);
    if (targetSheet === SHEETS.BOOKINGS) {
      await sortBookingSheets([SHEETS.BOOKINGS]);
    }
  } else {
    // Write to destination sheet FIRST (crash-safe), then delete from previous sheet
    await upsertRow(targetSheet, BOOKING_COLUMNS, -1, record);
    if (targetSheet === SHEETS.BOOKINGS) {
      await sortBookingSheets([SHEETS.BOOKINGS]);
    }
    if (currentSheet && currentSheet !== targetSheet && currentRow >= 2) {
      const meta = await sheetsApi.getSpreadsheetMeta();
      if (meta.sheets[currentSheet] !== undefined) {
        await sheetsApi.deleteRowByIndex(meta.sheets[currentSheet], currentRow - 1);
      }
    }
  }
}

async function sortBookingSheets(sheetNames, cachedMeta = null) {
  try {
    const names = [...new Set((sheetNames || []).filter(Boolean))];
    if (!names.length) return;
    const meta = cachedMeta || (await sheetsApi.getSpreadsheetMeta());
    const reqs = [];
    names.forEach((name) => {
      if (meta.sheets[name] !== undefined) {
        reqs.push(sheetsApi.buildSortByPickupDateRequest(meta.sheets[name]));
      }
    });
    if (reqs.length > 0) {
      await sheetsApi.batchUpdateSpreadsheet(reqs);
    }
  } catch (err) {
    console.error('[SortBookingSheets Error]', err);
  }
}

async function syncBookingToCustomerSheets(record, prevCustomer = '', isDelete = false) {
  if (!record || !record.code) return;
  const code = String(record.code).trim();
  // Chỉ đẩy sang các sheet khách hàng (GHN concung, GHN, Giáp Ánh Dương) khi Admin đã Xác nhận chuyến
  const shouldBeInCustomerSheet = !isDelete && isConfirmedForCustomerSheet(record.status);
  const newSheet = shouldBeInCustomerSheet ? resolveCustomerSheetName(record.customer) : null;
  const oldSheet = resolveCustomerSheetName(prevCustomer || record.customer);

  const sheetsToTouch = [];
  if (oldSheet && oldSheet !== newSheet) sheetsToTouch.push(oldSheet);
  if (newSheet && !sheetsToTouch.includes(newSheet)) sheetsToTouch.push(newSheet);
  if (!sheetsToTouch.length) return;

  try {
    const valueRanges = await sheetsApi.batchGetValues(
      sheetsToTouch.map((s) => `${sheetsApi.quoteSheetName(s)}!A1:A`)
    );
    let meta = null;
    const sheetsToSort = [];

    for (let i = 0; i < sheetsToTouch.length; i++) {
      const sheetName = sheetsToTouch[i];
      const colA = valueRanges[i]?.values || [];
      let foundRowNumber = -1;
      for (let r = 1; r < colA.length; r++) {
        if (String(colA[r]?.[0] || '').trim() === code) {
          foundRowNumber = r + 1; // 1-based row number
          break;
        }
      }

      if (!shouldBeInCustomerSheet || sheetName !== newSheet) {
        if (foundRowNumber >= 2) {
          if (!meta) meta = await sheetsApi.getSpreadsheetMeta();
          if (meta.sheets[sheetName] !== undefined) {
            await sheetsApi.deleteRowByIndex(meta.sheets[sheetName], foundRowNumber - 1);
          }
        }
      } else {
        await upsertRow(sheetName, BOOKING_COLUMNS, foundRowNumber, record);
        sheetsToSort.push(sheetName);
      }
    }

    if (sheetsToSort.length > 0) {
      await sortBookingSheets(sheetsToSort, meta);
    }
  } catch (err) {
    console.error('[CustomerSheetSync Error]', err);
  }
}

async function appendHistory(bookingCode, prevStatus, newStatus, updatedBy, notes) {
  const nowStr = formatVnDateTime();
  const p = getVnNowParts();
  const histId = `LS-${p.year}${p.month}${p.day}${p.hour}${p.minute}${p.second}`;
  await sheetsApi.appendValues(SHEETS.BOOKING_HISTORY, [[
    histId,
    bookingCode || '',
    STATUS_LABELS[prevStatus] || prevStatus || '',
    STATUS_LABELS[newStatus] || newStatus || '',
    updatedBy || 'Hệ thống',
    nowStr,
    notes || '',
  ]]);
}

async function appendLog(user, action, target, details) {
  try {
    await sheetsApi.appendValues(SHEETS.AUDIT_LOGS, [[
      `LOG-${Date.now().toString(36).toUpperCase()}`,
      formatVnDateTime(),
      user ? user.username : 'system',
      user ? user.role : 'system',
      action || '',
      target || '',
      details || '',
    ]]);
  } catch {
    // Non-fatal logging failure
  }
}

/* ---------------- Validation & Transitions ---------------- */
function validateBookingInput(item) {
  if (!item) throw new Error('Dữ liệu Booking không hợp lệ.');
  const pickupDate = String(item.pickupDate || '').trim();
  const pickupTime = String(item.pickupTime || '').trim();
  const route = String(item.route || item.pickupLocation || item.origin || '').trim();
  const vehicleType = String(item.vehicleType || '').trim();
  const driverName = String(item.driverName || '').trim();
  const driverPhone = String(item.driverPhone || '').trim();
  const plate = String(item.plate || '').trim();

  if (!pickupDate) throw new Error('Vui lòng chọn Ngày vận chuyển.');
  if (!pickupTime) throw new Error('Vui lòng chọn Giờ vận chuyển.');
  if (!route) throw new Error('Vui lòng nhập Tuyến đường vận chuyển.');
  if (!vehicleType) throw new Error('Vui lòng chọn Loại phương tiện.');
  if (!driverName) throw new Error('Vui lòng nhập Tên tài xế.');
  if (!driverPhone) throw new Error('Vui lòng nhập Số điện thoại tài xế.');
  if (!plate) throw new Error('Vui lòng nhập Biển số xe.');
}

function canProviderTransition(currentStatus, nextStatus) {
  if (currentStatus === nextStatus) return true;
  if (currentStatus === 'new' && nextStatus === 'cancelled') return true;
  if (currentStatus === 'confirmed' && nextStatus === 'in_transit') return true;
  if (currentStatus === 'in_transit' && nextStatus === 'completed') return true;
  return false;
}

function generateUniqueBookingCode(allBookings) {
  const prefix = `BK-${formatVnDateCompact()}-`;
  let maxSeq = 0;
  allBookings.forEach((b) => {
    const c = String(b.code || '');
    if (c.startsWith(prefix)) {
      const num = parseInt(c.slice(prefix.length), 10) || 0;
      if (num > maxSeq) maxSeq = num;
    }
  });
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

function generateNextProviderId(users) {
  let maxNum = 0;
  users.forEach((u) => {
    const m = String(u.providerId || '').match(/^NCC-(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10) || 0;
      if (n > maxNum) maxNum = n;
    }
  });
  return `NCC-${String(maxNum + 1).padStart(3, '0')}`;
}

/* ---------------- Central API Action Dispatcher ---------------- */
async function handleApiAction(req) {
  const action = String(req.action || '').trim();
  const cfg = sheetsApi.getConfig();

  if (action === 'ping') {
    const visibleSheetList = Object.values(SHEETS).filter((s) => !HIDDEN_SYSTEM_SHEETS.includes(s));
    if (!cfg.configured) {
      return {
        ok: true,
        mode: 'vercel-sheets-api-v4',
        configured: false,
        spreadsheetId: cfg.spreadsheetId,
        sheets: visibleSheetList,
        message: 'Backend sẵn sàng nhưng chưa cấu hình Google Service Account Env Vars.',
        time: new Date().toISOString(),
      };
    }
    const migration = await ensureDatabaseReady(Boolean(req.init));
    return {
      ok: true,
      mode: 'vercel-sheets-api-v4',
      configured: true,
      spreadsheetId: cfg.spreadsheetId,
      sheets: visibleSheetList,
      migration,
      message: 'Google Sheets API v4 Connected',
      time: new Date().toISOString(),
    };
  }

  await ensureDatabaseReady();

  if (action === 'login') {
    const idStr = String(req.username || req.identifier || '').trim().toLowerCase();
    const password = String(req.password || '');
    if (!idStr || !password) {
      return { ok: false, error: 'Vui lòng nhập Tên đăng nhập (hoặc Email) và Mật khẩu.' };
    }

    const { users } = await readAllState();
    const found = users.find((u) =>
      u.username.toLowerCase() === idStr || (u.email && u.email.toLowerCase() === idStr)
    );

    if (!found || !verifyPasswordHash(password, found.passwordHash)) {
      return { ok: false, error: 'Tên đăng nhập/Email hoặc mật khẩu không chính xác.' };
    }
    if (!found.active) {
      return { ok: false, error: 'Tài khoản Nhà cung cấp này đang tạm khóa. Vui lòng liên hệ Quản trị viên / Điều phối.' };
    }

    const needsHashUpgrade = !String(found.passwordHash || '').startsWith('sha256$');
    const needsPlainSync = found.role !== 'admin' && found.plainPassword !== password;
    if (needsHashUpgrade || needsPlainSync) {
      if (needsHashUpgrade) found.passwordHash = hashPassword(password);
      if (found.role !== 'admin') found.plainPassword = password;
      await upsertRow(SHEETS.USERS, USER_COLUMNS, found._rowNumber, {
        ...found,
        role: found.role === 'admin' ? 'Admin' : 'NCC',
        accountStatus: found.active ? 'Hoạt động' : 'Đã khóa',
        plainPassword: found.role === 'admin' ? '' : (found.plainPassword || ''),
      });
    }

    const token = createToken(found);
    await appendLog(found, 'LOGIN', found.username, 'Đăng nhập thành công');
    const res = await buildAuthorizedResponse(found);
    res.token = token;
    return res;
  }

  // Authenticate session token
  const payload = verifyTokenPayload(req.token);
  if (!payload) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
    };
  }

  const stateData = await readAllState();
  const user = stateData.users.find((u) =>
    u.id === payload.uid || u.providerId === payload.uid || u.providerId === payload.pid
  );
  if (!user || !user.active) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Tài khoản không tồn tại hoặc đã bị khóa.',
    };
  }
  const isAdmin = user.role === 'admin';

  switch (action) {
    case 'bootstrap':
    case 'getData':
      return buildAuthorizedResponse(user);

    case 'createBooking':
    case 'upsertBooking': {
      const item = req.item;
      validateBookingInput(item);
      const { bookings, users } = stateData;

      const forceCreate = action === 'createBooking' || Boolean(req.isNew);
      const existing = forceCreate ? null : bookings.find((b) =>
        (item.id && b.id === item.id) || (item.code && b.code === item.code)
      );

      let targetProvider = user;
      if (isAdmin && (item.providerId || item.nccId)) {
        const reqPid = String(item.providerId || item.nccId).trim();
        targetProvider = users.find((u) => u.id === reqPid || u.providerId === reqPid) || user;
      }

      const routeVal = String(item.route || item.pickupLocation || item.origin || '').trim();
      const nowStr = formatVnDateTime();

      if (existing) {
        if (!isAdmin) {
          if (!isBookingOwnedByUser(existing, user)) {
            throw new Error('Truy cập bị từ chối: Bạn không có quyền sửa Booking của nhà cung cấp khác.');
          }
        }
        const prevStatus = existing.status;
        const nextStatus = isAdmin && item.status ? normalizeStatusKey(item.status) : existing.status;
        const incomingCustomer = item.customer !== undefined ? String(item.customer).trim() : existing.customer;
        const resolvedCustomer = (!isAdmin && isGiapAnhDuongCustomer(existing.customer) && !incomingCustomer)
          ? existing.customer
          : incomingCustomer;
        const updatedRecord = {
          code: existing.code,
          createdAt: existing.createdAt || nowStr,
          providerId: isAdmin ? (targetProvider.providerId || targetProvider.id) : (user.providerId || user.id),
          providerName: isAdmin ? targetProvider.name : user.name,
          customer: resolvedCustomer,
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
          driverSalary: isAdmin
            ? String(item.driverSalary !== undefined ? item.driverSalary : existing.driverSalary).trim()
            : existing.driverSalary,
          status: nextStatus,
          notes: String(item.notes !== undefined ? item.notes : existing.notes).trim(),
          adminNotes: isAdmin
            ? String(item.adminNotes !== undefined ? item.adminNotes : existing.adminNotes).trim()
            : existing.adminNotes,
        };
        await saveBookingRecord(updatedRecord, existing);
        await syncBookingToCustomerSheets(updatedRecord, existing.customer, false);
        await appendHistory(
          updatedRecord.code,
          prevStatus,
          nextStatus,
          user.name,
          prevStatus !== nextStatus ? 'Cập nhật Booking & đổi trạng thái' : 'Cập nhật thông tin Booking'
        );
        await appendLog(user, 'UPDATE_BOOKING', updatedRecord.code, 'Cập nhật Booking');
      } else {
        const newCode = generateUniqueBookingCode(bookings);
        const initStatus = isAdmin && item.status ? normalizeStatusKey(item.status) : 'new';
        const createdRecord = {
          code: newCode,
          createdAt: nowStr,
          providerId: isAdmin ? (targetProvider.providerId || targetProvider.id) : (user.providerId || user.id),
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
          driverSalary: isAdmin ? String(item.driverSalary || '').trim() : '',
          status: initStatus,
          notes: String(item.notes || item.note || '').trim(),
          adminNotes: isAdmin ? String(item.adminNotes || '').trim() : '',
        };
        await saveBookingRecord(createdRecord, null);
        await syncBookingToCustomerSheets(createdRecord, '', false);
        await appendHistory(
          createdRecord.code,
          '',
          initStatus,
          user.name,
          isAdmin ? 'Admin/Điều phối tạo Booking' : 'Nhà cung cấp tạo Booking mới'
        );
        await appendLog(user, 'CREATE_BOOKING', createdRecord.code, `Tạo Booking cho ${createdRecord.providerName}`);
      }
      return buildAuthorizedResponse(user);
    }

    case 'changeStatus': {
      const targetId = String(req.id || req.bookingId || '').trim();
      const nextStatus = normalizeStatusKey(req.status);
      const target = stateData.bookings.find((b) => b.id === targetId || b.code === targetId);
      if (!target) throw new Error('Không tìm thấy Booking cần cập nhật.');

      if (!isAdmin) {
        if (!isBookingOwnedByUser(target, user)) {
          throw new Error('Bạn không có quyền thao tác trên Booking của Nhà cung cấp khác.');
        }
        if (!canProviderTransition(target.status, nextStatus)) {
          throw new Error('Quy trình không cho phép Nhà cung cấp chuyển sang trạng thái này.');
        }
      }

      const prevStatus = target.status;
      const prevCustomer = target.customer;
      target.status = nextStatus;
      if (isAdmin && req.customer !== undefined) {
        target.customer = String(req.customer || '').trim();
      }
      if (isAdmin && req.driverSalary !== undefined) {
        target.driverSalary = String(req.driverSalary || '').trim();
      }
      if (isAdmin && req.adminNotes !== undefined) {
        target.adminNotes = String(req.adminNotes || '').trim();
      }
      if (req.driverInfo) {
        if (req.driverInfo.driverName !== undefined) target.driverName = String(req.driverInfo.driverName).trim();
        if (req.driverInfo.driverPhone !== undefined) target.driverPhone = String(req.driverInfo.driverPhone).trim();
        if (req.driverInfo.plate !== undefined) target.plate = String(req.driverInfo.plate).trim().toUpperCase();
      }

      const targetBeforeSave = { _sheetName: target._sheetName, _rowNumber: target._rowNumber };
      await saveBookingRecord(target, targetBeforeSave);
      await syncBookingToCustomerSheets(target, prevCustomer, false);
      await appendHistory(
        target.code,
        prevStatus,
        nextStatus,
        user.name,
        req.notes || (isAdmin && req.adminNotes ? req.adminNotes : `Cập nhật trạng thái sang ${STATUS_LABELS[nextStatus] || nextStatus}`)
      );
      await appendLog(user, 'STATUS_CHANGE', target.code, `${prevStatus} -> ${nextStatus}`);
      return buildAuthorizedResponse(user);
    }

    case 'deleteBooking': {
      if (!isAdmin) throw new Error('Chỉ Quản trị viên / Điều phối mới có quyền xóa Booking.');
      const targetId = String(req.id || req.bookingId || '').trim();
      const target = stateData.bookings.find((b) => b.id === targetId || b.code === targetId);
      if (!target) throw new Error('Không tìm thấy Booking cần xóa.');

      const meta = await sheetsApi.getSpreadsheetMeta();
      const targetSheet = target._sheetName || SHEETS.BOOKINGS;
      if (meta.sheets[targetSheet] !== undefined) {
        await sheetsApi.deleteRowByIndex(meta.sheets[targetSheet], target._rowNumber - 1);
      }
      await syncBookingToCustomerSheets(target, target.customer, true);
      await appendLog(user, 'DELETE_BOOKING', target.code, 'Xóa Booking');
      return buildAuthorizedResponse(user);
    }

    case 'upsertProvider':
    case 'upsertAccount': {
      if (!isAdmin) throw new Error('Chỉ Quản trị viên mới có quyền quản lý Nhà cung cấp.');
      const item = req.item;
      if (!item || !String(item.name || item.providerName || '').trim()) {
        throw new Error('Vui lòng nhập Tên nhà cung cấp.');
      }

      const { users, bookings } = stateData;
      const existing = users.find((u) =>
        (item.id && u.id === item.id) || (item.providerId && u.providerId === item.providerId)
      );

      const nowStr = formatVnDateTime();
      const providerName = String(item.providerName || item.name || '').trim();
      const company = String(item.company || providerName).trim();
      const phone = String(item.phone || '').trim();
      const email = String(item.email || '').trim();

      if (existing) {
        const nextUname = item.username ? String(item.username).trim().toLowerCase() : existing.username;
        if (!/^[a-z0-9_.]{3,30}$/.test(nextUname)) {
          throw new Error('Tên đăng nhập phải từ 3–30 ký tự (chữ thường, số, dấu chấm hoặc gạch dưới).');
        }
        const dup = users.find((u) =>
          u.id !== existing.id && u.providerId !== existing.providerId && u.username.toLowerCase() === nextUname
        );
        if (dup) throw new Error(`Tên đăng nhập "${nextUname}" đã tồn tại.`);

        const activeFlag = item.active !== undefined ? Boolean(item.active) : existing.active;
        const accStatus = activeFlag ? 'Hoạt động' : 'Đã khóa';
        const hasNewPw = Boolean(item.password && String(item.password).length >= 6);
        const pwHash = hasNewPw ? hashPassword(item.password) : existing.passwordHash;
        const plainPw = existing.role === 'admin'
          ? ''
          : (hasNewPw ? String(item.password).trim() : (existing.plainPassword || ''));

        await upsertRow(SHEETS.USERS, USER_COLUMNS, existing._rowNumber, {
          id: existing.id,
          username: nextUname,
          passwordHash: pwHash,
          role: existing.role === 'admin' ? 'Admin' : 'NCC',
          providerId: existing.providerId,
          name: providerName,
          phone,
          email,
          company,
          accountStatus: accStatus,
          createdAt: existing.createdAt || nowStr,
          plainPassword: plainPw,
        });

        if (existing.role !== 'admin') {
          // Sync updated provider name to existing bookings in BOOKINGS & customer sheets
          for (const bk of bookings) {
            if (bk.providerId === existing.providerId && bk.providerName !== providerName) {
              const updatedBk = { ...bk, providerName };
              await upsertRow(bk._sheetName || SHEETS.BOOKINGS, BOOKING_COLUMNS, bk._rowNumber, updatedBk);
              await syncBookingToCustomerSheets(updatedBk, updatedBk.customer, false);
            }
          }
        }
        await appendLog(user, 'UPDATE_PROVIDER', existing.providerId, `Cập nhật NCC: ${providerName} (@${nextUname})`);
      } else {
        const uname = String(item.username || '').trim().toLowerCase();
        if (!/^[a-z0-9_.]{3,30}$/.test(uname)) {
          throw new Error('Tên đăng nhập phải từ 3–30 ký tự (chữ thường, số, dấu chấm hoặc gạch dưới).');
        }
        if (users.some((u) => u.username.toLowerCase() === uname)) {
          throw new Error(`Tên đăng nhập "${uname}" đã tồn tại.`);
        }
        const rawPw = String(item.password || '').trim();
        if (rawPw.length < 6) throw new Error('Mật khẩu khởi tạo phải có ít nhất 6 ký tự.');

        const newProviderId = (item.providerId && /^NCC-/i.test(item.providerId))
          ? String(item.providerId).toUpperCase()
          : generateNextProviderId(users);
        const newUserId = `USR-${newProviderId}`;

        await upsertRow(SHEETS.USERS, USER_COLUMNS, -1, {
          id: newUserId,
          username: uname,
          passwordHash: hashPassword(rawPw),
          role: 'NCC',
          providerId: newProviderId,
          name: providerName,
          phone,
          email,
          company,
          accountStatus: 'Hoạt động',
          createdAt: nowStr,
          plainPassword: rawPw,
        });
        await appendLog(user, 'CREATE_PROVIDER', newProviderId, `Tạo mới NCC: ${providerName} (@${uname})`);
      }
      return buildAuthorizedResponse(user);
    }

    case 'resetPassword': {
      if (!isAdmin) throw new Error('Chỉ Quản trị viên mới có quyền đặt lại mật khẩu.');
      const newPw = String(req.newPassword || '');
      if (newPw.length < 6) throw new Error('Mật khẩu mới phải từ 6 ký tự trở lên.');
      const target = stateData.users.find((u) => u.id === req.id || u.providerId === req.id);
      if (!target) throw new Error('Không tìm thấy tài khoản.');

      await upsertRow(SHEETS.USERS, USER_COLUMNS, target._rowNumber, {
        ...target,
        passwordHash: hashPassword(newPw),
        plainPassword: target.role === 'admin' ? '' : newPw,
        role: target.role === 'admin' ? 'Admin' : 'NCC',
        accountStatus: target.active ? 'Hoạt động' : 'Đã khóa',
      });
      await appendLog(user, 'RESET_PASSWORD', target.username, 'Admin cấp lại mật khẩu');
      return buildAuthorizedResponse(user);
    }

    case 'changeOwnPassword': {
      if (!verifyPasswordHash(req.currentPassword, user.passwordHash)) {
        throw new Error('Mật khẩu hiện tại không chính xác.');
      }
      const newPw = String(req.newPassword || '');
      if (newPw.length < 6) throw new Error('Mật khẩu mới phải từ 6 ký tự trở lên.');

      await upsertRow(SHEETS.USERS, USER_COLUMNS, user._rowNumber, {
        ...user,
        passwordHash: hashPassword(newPw),
        plainPassword: user.role === 'admin' ? '' : newPw,
        role: user.role === 'admin' ? 'Admin' : 'NCC',
        accountStatus: user.active ? 'Hoạt động' : 'Đã khóa',
      });
      await appendLog(user, 'CHANGE_PASSWORD', user.username, 'Người dùng tự đổi mật khẩu');
      return { ok: true };
    }

    case 'deleteProvider':
    case 'deleteAccount': {
      if (!isAdmin) throw new Error('Chỉ Quản trị viên mới có quyền xóa tài khoản Nhà cung cấp.');
      const target = stateData.users.find((u) => u.id === req.id || u.providerId === req.id);
      if (!target) throw new Error('Không tìm thấy Nhà cung cấp.');
      if (target.role === 'admin') throw new Error('Không thể xóa tài khoản Quản trị viên.');

      const meta = await sheetsApi.getSpreadsheetMeta();
      await sheetsApi.deleteRowByIndex(meta.sheets[SHEETS.USERS], target._rowNumber - 1);
      await appendLog(user, 'DELETE_PROVIDER', target.providerId, `Xóa NCC: ${target.name}`);
      return buildAuthorizedResponse(user);
    }

    default:
      throw new Error(`Yêu cầu không hợp lệ: ${action}`);
  }
}

module.exports = {
  SHEETS,
  handleApiAction,
  ensureDatabaseReady,
};
