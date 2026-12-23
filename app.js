'use strict';
/* ============================================================================
   LogiBook SaaS v3.2 – Hệ thống Quản lý Booking Nhà cung cấp Vận tải & Điều phối
   - Backend chính thức: Google Apps Script (Code.gs) + Google Sheets
     (4 Sheets chuẩn: BOOKINGS, PROVIDERS, USERS, BOOKING_HISTORY + AUDIT_LOGS)
   - Hỗ trợ chạy trực tiếp trên Google Apps Script, Custom Domain (booking.nak.vn)
     hoặc Local REST API Server (serve.ps1)
   - Đăng nhập bằng Username hoặc Email + Mật khẩu băm SHA-256 + Salt
   - Phân quyền RBAC chặt chẽ (Nhà cung cấp / Admin Điều phối)
   ============================================================================ */

const IS_GAS_NATIVE = typeof google !== 'undefined' && google.script && google.script.run;
const TARGET_SPREADSHEET_ID = '1nHriq_4rGMrUnxf56hl4wftHrd9VHb1Gd1Yg8eIEcdI';
const TARGET_SPREADSHEET_URL = `https://docs.google.com/spreadsheets/d/${TARGET_SPREADSHEET_ID}/edit`;
const DEFAULT_GAS_WEBAPP_URL = 'https://script.google.com/macros/s/AKfycbycK-NKfj11Jz0y7326SF5LZ0sMGT1h_oAfO0CNNdECA2aC-TpHnckTyvGD6EKd_I7FfQ/exec';

const LS = {
  bookings: 'logibook.v3.bookings',
  accounts: 'logibook.v3.accounts',
  session: 'logibook.v3.session',
  sheet: 'logibook.v3.sheet',
  draft: 'logibook.v3.booking_draft',
};

/* ---------------- Quy trình 5 Trạng thái Booking tinh gọn ---------------- */
const STATUS = {
  new:        { label: 'Mới tạo',         color: 'cyan',   step: 1 },
  confirmed:  { label: 'Đã xác nhận',     color: 'blue',   step: 2 },
  in_transit: { label: 'Đang vận chuyển', color: 'purple', step: 3 },
  completed:  { label: 'Hoàn thành',      color: 'green',  step: 4 },
  cancelled:  { label: 'Đã hủy',          color: 'red',    step: 5 },
};

/* ---------------- Danh mục Loại phương tiện (Thêm 1T25, 1T9, 12T; bỏ xe lạnh, cont, mooc) ---------------- */
const VEHICLES = [
  'Xe tải 1T25',
  'Xe tải 1.5T',
  'Xe tải 1T9',
  'Xe tải 2.5T',
  'Xe tải 3.5T',
  'Xe tải 5T',
  'Xe tải 8T',
  'Xe tải 12T',
  'Xe tải 15T',
];

const REQUIREMENTS = [
  'Giao gấp / Đúng giờ', 'Chụp ảnh POD / Chứng từ', 'Kẹp chì / Niêm phong',
  'Bốc xếp hàng', 'Hàng dễ vỡ', 'Thu hộ COD', 'Xe có bửng nâng'
];

/* ---------------- Icons (Lucide SVG) ---------------- */
const ICONS = {
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  dashboard: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  sheet: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  list: '<rect x="3" y="4" width="18" height="4" rx="1"/><rect x="3" y="10" width="18" height="4" rx="1"/><rect x="3" y="16" width="18" height="4" rx="1"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  chart: '<line x1="18" x2="18" y1="20" y2="10"/><line x1="12" x2="12" y1="20" y2="4"/><line x1="6" x2="6" y1="20" y2="14"/>',
  printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  unlock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  checkSimple: '<path d="M20 6 9 17l-5-5"/>',
  menu: '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
  sparkle: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
};
const ic = (name, size = 16) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;

/* ---------------- Helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const pad = (n) => String(n).padStart(2, '0');
const pad3 = (n) => String(n).padStart(3, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDate(d); };
const fmtDate = (iso) => {
  if (!iso) return '—';
  const s = String(iso).slice(0, 10);
  const [y, m, d] = s.split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
};
const fmtDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const normalizeTime24Local = (val) => {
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
  return `${pad(h)}:${pad(m)}`;
};
const TIMES_24H = Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 === 0 ? '00' : '30'}`);
const fmtPrice = (val) => {
  if (val === undefined || val === null || String(val).trim() === '') return '';
  const raw = String(val).trim();
  if (!/^[\d.,\s]+$/.test(raw)) return raw;
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return raw;
  const num = parseInt(digits, 10);
  if (isNaN(num)) return raw;
  return num.toLocaleString('vi-VN') + ' ₫';
};
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const isGiapAnhDuongName = (s) => {
  const n = norm(s).replace(/[^a-z0-9]+/g, ' ').trim();
  return Boolean(n && (n.includes('giap anh duong') || n === 'gad'));
};
const displayCustomerForRole = (customer) => {
  const c = String(customer || '').trim();
  if (!c) return '';
  if (!isAdmin() && isGiapAnhDuongName(c)) return '';
  return c;
};
const initials = (name) => (String(name || '?').trim().split(/\s+/).pop() || '?')[0].toUpperCase();

function parseTons(weightStr) {
  if (!weightStr) return 0;
  const s = String(weightStr).toLowerCase().replace(',', '.');
  const m = s.match(/(\d+(\.\d+)?)/);
  if (!m) return 0;
  const val = parseFloat(m[1]) || 0;
  if (s.includes('kg')) return val / 1000;
  return val;
}

async function copyTextSafe(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
  } else {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

async function copyPhoneToClipboard(phoneText) {
  if (!isAdmin()) return;
  const clean = String(phoneText || '').trim();
  if (!clean) return;
  try {
    await copyTextSafe(clean);
    toast(`Đã sao chép số điện thoại: ${clean}`, 'success');
  } catch {
    toast(`Số điện thoại: ${clean}`, 'info');
  }
}

function buildDispatchMessage(b) {
  const route = String(b.route || '').trim();
  const plate = String(b.plate || '').trim();
  const driver = String(b.driverName || '').trim();
  const phone = String(b.driverPhone || '').trim();
  return [
    `E gửi tt xe ${route} ạ`,
    `Bks: ${plate}`,
    `Lx: ${driver}`,
    `Sđt: ${phone}`,
  ].join('\n');
}

function buildBulkVehicleLine(b) {
  const parts = [
    String(b.plate || '').trim(),
    String(b.driverName || '').trim(),
    String(b.driverPhone || '').trim(),
  ].filter(Boolean);
  return parts.join(' - ');
}

async function copyDispatchToClipboard(idOrCode) {
  if (!isAdmin()) return;
  const b = state.bookings.find((x) => x.id === idOrCode || x.code === idOrCode);
  if (!b) return;
  const text = buildDispatchMessage(b);
  try {
    await copyTextSafe(text);
    toast(`Đã copy thông tin xe ${b.plate || b.code} — dán (Ctrl+V) vào Zalo / Telegram ngay!`, 'success');
  } catch {
    toast('Không thể tự động copy, vui lòng thử lại.', 'warn');
  }
}

async function bulkCopyVehicles() {
  if (!isAdmin()) return;
  const filtered = filteredBookings();
  const selSet = new Set(state.selectedIds || []);
  const chosen = selSet.size > 0
    ? filtered.filter((b) => selSet.has(b.id) || selSet.has(b.code))
    : filtered;
  const lines = chosen.map(buildBulkVehicleLine).filter(Boolean);
  if (!lines.length) {
    toast('Không có chuyến nào để copy thông tin xe.', 'warn');
    return;
  }
  try {
    await copyTextSafe(lines.join('\n'));
    toast(`Đã copy danh sách ${lines.length} xe — dán (Ctrl+V) vào Telegram / Zalo ngay!`, 'success');
  } catch {
    toast('Không thể tự động copy danh sách xe, vui lòng thử lại.', 'warn');
  }
}

function renderPhoneHtml(phoneStr) {
  const clean = String(phoneStr || '').trim();
  if (!clean) return '';
  if (!isAdmin()) {
    return `<div class="phone-copy-wrap"><span class="phone">📞 ${esc(clean)}</span></div>`;
  }
  return `<div class="phone-copy-wrap">
    <span class="phone" data-copy-phone="${esc(clean)}" style="cursor:pointer" title="Bấm để sao chép SĐT">📞 ${esc(clean)}</span>
    <button type="button" class="copy-phone-btn" data-copy-phone="${esc(clean)}" title="Sao chép số điện thoại">${ic('copy', 12)}</button>
  </div>`;
}

/* ---------------- Pure-JS SHA-256 ---------------- */
function sha256Hex(ascii) {
  function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }
  const mathPow = Math.pow, maxWord = mathPow(2, 32);
  let result = '';
  const words = [];
  const utf8 = unescape(encodeURIComponent(ascii));
  const asciiBitLength = utf8.length * 8;
  let hash = sha256Hex.h = sha256Hex.h || [];
  const k = sha256Hex.k = sha256Hex.k || [];
  let primeCounter = k.length;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  hash = hash.slice(0, 8);
  let str = utf8 + '\x80';
  while ((str.length % 64) - 56) str += '\x00';
  for (let i = 0; i < str.length; i++) {
    const j = str.charCodeAt(i);
    words[i >> 2] |= j << ((3 - (i % 4)) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;
  for (let j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = hash[0], e = hash[4];
      const temp1 = hash[7] + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
        (w[i] = i < 16 ? w[i] : (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
      const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

function hashPasswordLocal(plain, salt) {
  const s = salt || Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  return `sha256$${s}$${sha256Hex(s + ':' + String(plain))}`;
}

function verifyPasswordLocal(plain, stored) {
  const str = String(stored || '');
  if (str.startsWith('sha256$')) {
    const parts = str.split('$');
    return hashPasswordLocal(plain, parts[1]) === str;
  }
  return str === String(plain);
}

/* ---------------- Application State ---------------- */
const curYear = String(new Date().getFullYear());
const state = {
  bookings: [],
  accounts: [],
  user: null,
  token: '',
  tab: 'dashboard', // 'dashboard' | 'bookings' | 'providers' | 'reports'
  sidebarOpen: false,
  filters: { q: '', ncc: '', status: '', route: '', date: '' },
  pagination: { page: 1, pageSize: 10 },
  selectedIds: [],
  reportFilters: { year: curYear, month: '', ncc: '' },
  accQuery: '',
  syncing: false,
  lastSubmitHash: '',
  lastSubmitTime: 0,
};

/* ---------------- Initial Accounts (Fallback when offline) ---------------- */
const REAL_PROVIDER_DEFAULTS = {
  'NCC-001': { id: 'USR-NCC-001', providerId: 'NCC-001', username: 'ncc_duclong', passwordHash: 'sha256$c1fc94361b06$9d2ee441e9778b2fafe71d585a011b724d8bf29a786654b2520e6a01ebf52400', plainPassword: '123456', name: 'Đức Long', providerName: 'Đức Long', company: 'Công Ty TNHH Vận Tải và Chuyển Phát Nhanh Đức Long', contactName: 'Đức Long', role: 'ncc', phone: '012345678', email: '' },
  'NCC-002': { id: 'USR-NCC-002', providerId: 'NCC-002', username: 'ncc_tunhi', passwordHash: 'sha256$35b77dfe7fae$23678d82eaeb703756c03c495f33c51a087e3d0497ac1e7f3ae73c440a32b7c7', plainPassword: '123456', name: 'Tú Nhị', providerName: 'Tú Nhị', company: 'CÔNG TY TNHH TÚ NHỊ', contactName: 'Nguyễn Thanh Tú', role: 'ncc', phone: '0933 222 111', email: '' },
  'NCC-003': { id: 'USR-NCC-003', providerId: 'NCC-003', username: 'ncc_ngocvan', passwordHash: 'sha256$c3f07742bfa2$41f866c51d8e9bc53cb6d088cdace877a58d7069f114d7e66c949ee77b1dea8d', plainPassword: '123456', name: 'Ngọc Văn', providerName: 'Ngọc Văn', company: 'CONG TY TNHH VAN TAI NGOC VAN', contactName: 'Ngọc Văn', role: 'ncc', phone: '0988 777 666', email: '' },
  'NCC-004': { id: 'USR-NCC-004', providerId: 'NCC-004', username: 'ncc_abh', passwordHash: 'sha256$7b9a1e9068ea$8efa9a9542ee387c83ff6e3f84ea10ae7e0d4d27a680462c2fd8af3b11e77cd8', plainPassword: '123456', name: 'ABH', providerName: 'ABH', company: 'CÔNG TY CỔ PHẦN DỊCH VỤ THƯƠNG MAI TỔNG HỢP ABH', contactName: 'ABH', role: 'ncc', phone: '0909 555 444', email: '' },
  'NCC-005': { id: 'USR-NCC-005', providerId: 'NCC-005', username: 'ncc_nak', passwordHash: 'sha256$s_nak5$92705158b2ddd03cb44f234ea563ac14d963fcde3b18765939a832261a112331', plainPassword: '123456', name: 'NAK', providerName: 'NAK', company: 'NAK Logistics', contactName: 'NAK', role: 'ncc', phone: '0243 999 888', email: '' },
};
const LEGACY_SAMPLE_NAMES = ['Vận tải Hoàng Long', 'Vận tải Minh Phát', 'Logistics Sao Việt', 'Vận tải Bắc Nam Express'];

function defaultAccounts() {
  const now = new Date().toISOString();
  return [
    { id: 'USR-ADMIN-01', providerId: 'ADMIN', username: 'admin', passwordHash: hashPasswordLocal('admin123', 's_adm'), name: 'Ban Điều Phối Vận Tải', providerName: 'Ban Điều Phối Vận Tải', company: 'Trung Tâm Điều Phối Vận Tải NAK', contactName: 'Nguyễn Nhật Phong', role: 'admin', phone: '0243 999 888', email: 'dieuphoi@nak.vn', accountStatus: 'ACTIVE', active: true, createdAt: now },
    { ...REAL_PROVIDER_DEFAULTS['NCC-001'], accountStatus: 'ACTIVE', active: true, createdAt: now },
    { ...REAL_PROVIDER_DEFAULTS['NCC-002'], accountStatus: 'ACTIVE', active: true, createdAt: now },
    { ...REAL_PROVIDER_DEFAULTS['NCC-003'], accountStatus: 'ACTIVE', active: true, createdAt: now },
    { ...REAL_PROVIDER_DEFAULTS['NCC-004'], accountStatus: 'ACTIVE', active: true, createdAt: now },
    { ...REAL_PROVIDER_DEFAULTS['NCC-005'], accountStatus: 'ACTIVE', active: true, createdAt: now },
  ];
}

function normalizeVehicleType(v) {
  const s = String(v || '').trim();
  if (VEHICLES.includes(s)) return s;
  if (/container|15t|mooc/i.test(s)) return 'Xe tải 15T';
  if (/12t/i.test(s)) return 'Xe tải 12T';
  if (/3\.5t/i.test(s)) return 'Xe tải 3.5T';
  if (/5t/i.test(s)) return 'Xe tải 5T';
  if (/8t/i.test(s)) return 'Xe tải 8T';
  if (/2\.5t/i.test(s)) return 'Xe tải 2.5T';
  if (/1\.9t|1t9/i.test(s)) return 'Xe tải 1T9';
  if (/1\.25t|1t25/i.test(s)) return 'Xe tải 1T25';
  if (/1\.5t/i.test(s)) return 'Xe tải 1.5T';
  return 'Xe tải 1T9';
}

function normalizeBooking(b) {
  const pid = b.providerId || b.nccId || '';
  const pName = b.providerName || b.nccName || '';
  const pLoc = String(b.pickupLocation || b.origin || '').trim();
  const dLoc = String(b.deliveryLocation || b.destination || '').trim();
  let routeVal = String(b.route || '').trim();
  if (!routeVal) {
    if (pLoc && dLoc && pLoc !== dLoc) routeVal = `${pLoc} → ${dLoc}`;
    else routeVal = pLoc || dLoc || '';
  }
  const cType = b.cargoType || b.cargo || '';
  const qty = b.quantity || b.weight || '';
  const nts = b.notes !== undefined ? b.notes : (b.note || '');
  let rawSt = String(b.status || 'new').trim().toLowerCase();
  if (rawSt === 'pending') rawSt = 'new';
  if (rawSt === 'rejected') rawSt = 'cancelled';
  const st = STATUS[rawSt] ? rawSt : 'new';

  return {
    ...b,
    id: b.id || b.code,
    code: b.code || b.bookingId || b.id,
    bookingId: b.code || b.bookingId || b.id,
    providerId: pid,
    nccId: pid,
    providerName: pName,
    nccName: pName,
    customer: String(b.customer || '').trim(),
    contactName: b.contactName || '',
    phone: b.phone || '',
    route: routeVal,
    pickupLocation: pLoc || routeVal,
    origin: pLoc || routeVal,
    deliveryLocation: dLoc,
    destination: dLoc,
    vehicleType: normalizeVehicleType(b.vehicleType),
    cargoType: cType,
    cargo: cType,
    quantity: qty,
    weight: qty,
    price: b.price !== undefined ? String(b.price) : '',
    driverSalary: b.driverSalary !== undefined ? String(b.driverSalary) : '',
    notes: nts,
    note: nts,
    adminNotes: b.adminNotes || '',
    status: st,
    requirements: Array.isArray(b.requirements) ? b.requirements : [],
    history: Array.isArray(b.history) ? b.history : [],
  };
}

function normalizeAccount(a) {
  const pid = a.providerId || (a.role === 'admin' ? 'ADMIN' : a.id);
  const rawName = String(a.providerName || a.name || a.username || '').trim();
  if (REAL_PROVIDER_DEFAULTS[pid] && LEGACY_SAMPLE_NAMES.includes(rawName)) {
    a = { ...a, ...REAL_PROVIDER_DEFAULTS[pid] };
  }
  const name = a.providerName || a.name || a.username;
  return {
    ...a,
    id: a.id || pid,
    providerId: pid,
    name,
    providerName: name,
    company: a.company || name,
    contactName: a.contactName || name,
    role: a.role === 'admin' ? 'admin' : 'ncc',
    active: a.active !== false && String(a.accountStatus || 'ACTIVE').toUpperCase() !== 'LOCKED' && String(a.accountStatus) !== 'Đã khóa',
    accountStatus: (a.active !== false && String(a.accountStatus || 'ACTIVE').toUpperCase() !== 'LOCKED' && String(a.accountStatus) !== 'Đã khóa') ? 'ACTIVE' : 'LOCKED',
  };
}

/* ---------------- Persistence & Google Sheets Cloud Sync ---------------- */
function loadData() {
  const savedAccs = store.get(LS.accounts, null);
  if (savedAccs && savedAccs.length) {
    state.accounts = savedAccs.map((a) => {
      if (!a.passwordHash && a.password) {
        a.passwordHash = hashPasswordLocal(a.password);
        delete a.password;
      }
      return normalizeAccount(a);
    });
  } else {
    state.accounts = defaultAccounts();
  }
  const savedBookings = store.get(LS.bookings, null);
  state.bookings = Array.isArray(savedBookings) ? savedBookings.map(normalizeBooking) : [];
  saveLocal();

  const sess = store.get(LS.session, null);
  if (sess && (sess.userId || sess.providerId)) {
    state.user = state.accounts.find((a) => (a.id === sess.userId || a.providerId === sess.providerId) && a.active) || null;
    state.token = sess.token || '';
  }
}

function saveLocal() {
  store.set(LS.accounts, state.accounts);
  store.set(LS.bookings, state.bookings);
}

const IS_LOCAL_SERVER = typeof location !== 'undefined' && /^https?:/i.test(location.protocol) && /^(localhost|127\.0\.0\.1)$/i.test(location.hostname) && !IS_GAS_NATIVE;
const IS_PUBLIC_DOMAIN = typeof location !== 'undefined' && /^https?:/i.test(location.protocol) && !IS_LOCAL_SERVER && !IS_GAS_NATIVE;

const Sheet = {
  cfg() {
    if (IS_GAS_NATIVE) {
      return { url: 'native://google-apps-script', connected: true, isGas: true, lastSync: state.lastSync || new Date().toISOString() };
    }
    const saved = store.get(LS.sheet, null);
    if (saved && saved.url) return saved;
    if (IS_PUBLIC_DOMAIN) {
      return { url: '/api', connected: true, isVercelSheetsApi: true, lastSync: state.lastSync || new Date().toISOString() };
    }
    if (IS_LOCAL_SERVER) {
      return { url: '/api', connected: true, isBuiltinServer: true, lastSync: state.lastSync || new Date().toISOString() };
    }
    return { url: '', connected: false, lastSync: null };
  },
  save(c) { store.set(LS.sheet, c); },
  isOn() {
    if (IS_GAS_NATIVE) return true;
    const c = this.cfg();
    return !!(c.connected && c.url);
  },
  setSyncing(v) {
    state.syncing = v;
    const p = $('#sheetPill');
    if (p) p.classList.toggle('syncing', v);
    const lb = $('#topLoadingBar');
    if (lb) lb.hidden = !v;
  },
  async call(action, payload = {}, customUrl) {
    const req = { action, token: state.token, ...payload };
    if (IS_GAS_NATIVE && !customUrl) {
      return new Promise((resolve, reject) => {
        google.script.run
          .withSuccessHandler((res) => {
            if (!res || !res.ok) reject(new Error(res?.error || 'Lỗi máy chủ Google Apps Script'));
            else resolve(res);
          })
          .withFailureHandler((err) => reject(new Error(err?.message || String(err))))
          .gasApi(req);
      });
    }
    const url = customUrl || this.cfg().url;
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(req),
    });
    const json = await res.json();
    if (!json.ok) {
      if (json.code === 'UNAUTHORIZED') {
        logout(true);
      }
      throw new Error(json.error || 'Yêu cầu thất bại');
    }
    return json;
  },
  async get(url, action = 'ping') {
    if (IS_GAS_NATIVE && !url) return this.call(action);
    const target = url || this.cfg().url;
    const res = await fetch(`${target}${target.includes('?') ? '&' : '?'}action=${action}&token=${encodeURIComponent(state.token || '')}&t=${Date.now()}`, {
      method: 'GET',
      redirect: 'follow',
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Phản hồi không hợp lệ');
    return json;
  },
  touch() {
    state.lastSync = new Date().toISOString();
    if (!IS_GAS_NATIVE) {
      const c = this.cfg();
      c.lastSync = state.lastSync;
      this.save(c);
    }
  },
  async push(payload) {
    if (!this.isOn()) return null;
    this.setSyncing(true);
    try {
      const res = await this.call(payload.action, payload);
      if (res && (res.bookings || res.accounts)) applyRemote(res);
      this.touch();
      return res;
    } catch (e) {
      toast(`Lỗi đồng bộ dữ liệu: ${e.message}`, 'error');
      throw e;
    } finally {
      this.setSyncing(false);
    }
  },
  async pull({ silent = false } = {}) {
    if (!this.isOn()) return false;
    this.setSyncing(true);
    try {
      const data = state.token
        ? await this.call('getData')
        : await this.get(this.cfg().url, 'list');
      const before = JSON.stringify([state.bookings, state.accounts]);
      applyRemote(data);
      this.touch();
      const changed = before !== JSON.stringify([state.bookings, state.accounts]);
      if (!silent) toast('Đã làm mới dữ liệu thành công', 'success');
      return changed;
    } catch (e) {
      if (!silent) toast(`Không tải được dữ liệu: ${e.message}`, 'error');
      return false;
    } finally {
      this.setSyncing(false);
    }
  },
};

function applyRemote(data) {
  if (Array.isArray(data.accounts) && data.accounts.length) {
    const localMap = Object.fromEntries(state.accounts.map((a) => [a.id, a]));
    if (data.accounts.some((a) => a.role === 'admin')) {
      state.accounts = data.accounts.map((a) => normalizeAccount({
        ...localMap[a.id],
        ...a,
        passwordHash: a.passwordHash || localMap[a.id]?.passwordHash || '',
      }));
    } else if (state.user) {
      const me = data.accounts.find((a) => a.id === state.user.id || a.providerId === state.user.providerId);
      if (me) {
        const idx = state.accounts.findIndex((a) => a.id === me.id || a.providerId === me.providerId);
        const normMe = normalizeAccount({ ...(idx >= 0 ? state.accounts[idx] : {}), ...me });
        if (idx >= 0) state.accounts[idx] = normMe;
        else state.accounts.push(normMe);
      }
    }
  }
  if (Array.isArray(data.bookings)) {
    state.bookings = data.bookings.filter((b) => b.id || b.code).map(normalizeBooking);
  }
  saveLocal();
  if (state.user) {
    const u = state.accounts.find((a) => a.id === state.user.id || a.providerId === state.user.providerId);
    if (!u || !u.active) {
      logout(true);
      toast('Tài khoản của bạn đã bị khóa hoặc thu hồi quyền truy cập', 'warn');
    } else {
      state.user = u;
    }
  }
}

/* ---------------- Domain Helpers & RBAC Ownership ---------------- */
const isAdmin = () => state.user?.role === 'admin';
const nccAccounts = () => state.accounts.filter((a) => a.role !== 'admin');

function findProvider(pidOrId) {
  if (!pidOrId) return null;
  return state.accounts.find((a) => a.providerId === pidOrId || a.id === pidOrId) || null;
}

function accName(pidOrId, fallback = '') {
  const acc = findProvider(pidOrId);
  if (acc) return acc.name;
  const bk = state.bookings.find((b) => (b.providerId === pidOrId || b.nccId === pidOrId) && (b.providerName || b.nccName));
  return bk ? (bk.providerName || bk.nccName) : (fallback || pidOrId || 'Nhà cung cấp');
}

function accUser(pidOrId) {
  return findProvider(pidOrId)?.username || 'ncc';
}

function accCode(pidOrId) {
  const acc = findProvider(pidOrId);
  return acc?.providerId || pidOrId || 'NCC';
}

function accPhone(pidOrId, fallback = '') {
  const acc = findProvider(pidOrId);
  return acc?.phone || fallback || '';
}

function isOwnedByCurrentUser(b) {
  if (!state.user || !b) return false;
  if (isAdmin()) return true;
  const bPid = b.providerId || b.nccId;
  return bPid === state.user.providerId || bPid === state.user.id;
}

function nextCode() {
  const prefix = `BK-${addDays(0).replace(/-/g, '')}-`;
  const max = state.bookings
    .filter((b) => b.code?.startsWith(prefix))
    .reduce((m, b) => Math.max(m, parseInt(b.code.slice(prefix.length), 10) || 0), 0);
  return prefix + pad3(max + 1);
}

function visibleBookings() {
  if (!state.user) return [];
  return isAdmin() ? state.bookings : state.bookings.filter(isOwnedByCurrentUser);
}

function filteredBookings() {
  const f = state.filters;
  const q = norm(f.q);
  const routeQ = norm(f.route);

  return visibleBookings()
    .filter((b) => {
      if (f.ncc && b.providerId !== f.ncc && b.nccId !== f.ncc) return false;
      if (f.status && b.status !== f.status) return false;
      if (f.date && b.pickupDate !== f.date) return false;
      if (routeQ && !norm([b.route, b.pickupLocation, b.deliveryLocation].join(' ')).includes(routeQ)) return false;
      if (q) {
        const hay = norm([
          b.code, b.customer, accPhone(b.providerId, b.phone), b.driverName, b.driverPhone, b.plate,
          b.route, b.pickupLocation, b.deliveryLocation, b.notes, b.adminNotes, b.cargoType, b.vehicleType,
          accName(b.providerId, b.providerName), accCode(b.providerId), (b.requirements || []).join(' ')
        ].join(' '));
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const da = `${a.pickupDate} ${a.pickupTime}`, db = `${b.pickupDate} ${b.pickupTime}`;
      if (da !== db) return da < db ? 1 : -1;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
}

function addHistory(b, prevStatus, newStatus, notes = '') {
  const now = new Date().toISOString();
  const prevLabel = STATUS[prevStatus]?.label || prevStatus || '';
  const nextLabel = STATUS[newStatus]?.label || newStatus || '';
  const entry = {
    historyId: 'HIS-' + Date.now().toString(36).toUpperCase(),
    bookingId: b.code,
    previousStatus: prevLabel,
    newStatus: nextLabel,
    by: state.user?.name || 'Hệ thống',
    updatedBy: state.user?.name || 'Hệ thống',
    at: now,
    timestamp: now,
    notes,
    action: `${prevLabel ? prevLabel + ' → ' : ''}${nextLabel}${notes ? ' (' + notes + ')' : ''}`,
  };
  b.history = [...(b.history || []), entry];
  b.updatedAt = now;
}

/* ---------------- Quy tắc chuyển trạng thái ---------------- */
function nccAllowedStatuses(b) {
  if (!b) return null;
  if (b.status === 'new') return ['new', 'cancelled'];
  if (b.status === 'confirmed') return ['confirmed', 'in_transit'];
  if (b.status === 'in_transit') return ['in_transit', 'completed'];
  return null;
}

function canEditBooking(b) {
  if (!b || !state.user) return false;
  if (isAdmin()) return true;
  return isOwnedByCurrentUser(b);
}

function canCancelBooking(b) {
  if (!b || !state.user) return false;
  if (isAdmin()) return !['completed', 'cancelled'].includes(b.status);
  return isOwnedByCurrentUser(b) && b.status === 'new';
}

async function saveBooking(b, idempotencyKey = '', isNew = false) {
  const normB = normalizeBooking({
    ...b,
    providerName: accName(b.providerId, b.providerName),
    nccName: accName(b.providerId, b.providerName),
  });
  const i = state.bookings.findIndex((x) => x.id === normB.id || x.code === normB.code);
  if (i >= 0) state.bookings[i] = normB;
  else state.bookings.unshift(normB);
  saveLocal();
  if (Sheet.isOn()) {
    await Sheet.push({ action: isNew ? 'createBooking' : 'upsertBooking', isNew, item: normB, idempotencyKey });
  }
}

async function changeStatus(idOrCode, nextStatus, { notes = '', adminNotes, customer, driverSalary } = {}) {
  const b = state.bookings.find((x) => x.id === idOrCode || x.code === idOrCode);
  if (!b) return;
  if (b.status === nextStatus && adminNotes === undefined && customer === undefined && driverSalary === undefined) return;

  if (!isAdmin()) {
    if (!isOwnedByCurrentUser(b)) {
      toast('Bạn không có quyền thao tác trên Booking của nhà cung cấp khác', 'error');
      return;
    }
    const allowed = nccAllowedStatuses(b);
    if (!allowed || !allowed.includes(nextStatus)) {
      toast(`Quy trình không cho phép Nhà cung cấp chuyển từ "${STATUS[b.status]?.label}" sang "${STATUS[nextStatus]?.label}"`, 'error');
      return;
    }
  }

  const prevStatus = b.status;
  const updated = { ...b, status: nextStatus };
  if (isAdmin() && adminNotes !== undefined) {
    updated.adminNotes = adminNotes;
  }
  if (isAdmin() && customer !== undefined) {
    updated.customer = customer;
  }
  if (isAdmin() && driverSalary !== undefined) {
    updated.driverSalary = driverSalary;
  }
  addHistory(updated, prevStatus, nextStatus, notes || adminNotes || 'Cập nhật trạng thái');

  const idx = state.bookings.findIndex((x) => x.id === b.id);
  if (idx >= 0) state.bookings[idx] = updated;
  saveLocal();

  if (Sheet.isOn()) {
    try {
      await Sheet.push({
        action: 'changeStatus',
        id: b.id,
        bookingId: b.code,
        status: nextStatus,
        notes,
        adminNotes: isAdmin() ? updated.adminNotes : undefined,
        customer: isAdmin() && customer !== undefined ? updated.customer : undefined,
        driverSalary: isAdmin() && driverSalary !== undefined ? updated.driverSalary : undefined,
      });
    } catch {
      return;
    }
  }
  toast(
    nextStatus === 'confirmed'
      ? `${b.code}: Đã xác nhận${updated.customer ? ` (${updated.customer})` : ''}`
      : `${b.code}: ${STATUS[nextStatus]?.label}`,
    'success'
  );
  render();
}

async function deleteBooking(id) {
  if (!isAdmin()) {
    toast('Chỉ Quản trị viên / Điều phối mới có quyền xóa Booking', 'error');
    return;
  }
  state.bookings = state.bookings.filter((b) => b.id !== id && b.code !== id);
  saveLocal();
  if (Sheet.isOn()) {
    await Sheet.push({ action: 'deleteBooking', id });
  }
}

async function saveAccount(a, rawPassword) {
  if (!isAdmin() && state.user?.id !== a.id) {
    toast('Không đủ quyền thực hiện thao tác này', 'error');
    return;
  }
  const copy = normalizeAccount({ ...a });
  if (rawPassword) {
    copy.passwordHash = hashPasswordLocal(rawPassword);
    if (copy.role !== 'admin') copy.plainPassword = rawPassword;
  }
  delete copy.password;
  const i = state.accounts.findIndex((x) => x.id === copy.id || x.providerId === copy.providerId);
  if (i >= 0) state.accounts[i] = copy;
  else state.accounts.push(copy);
  state.bookings.forEach((b) => {
    if (b.providerId === copy.providerId || b.nccId === copy.id) {
      b.providerName = copy.name;
      b.nccName = copy.name;
    }
  });
  saveLocal();
  if (state.user?.id === copy.id) state.user = copy;
  if (Sheet.isOn()) {
    await Sheet.push({ action: 'upsertAccount', item: rawPassword ? { ...copy, password: rawPassword } : copy });
  }
}

async function deleteAccount(id) {
  if (!isAdmin()) return;
  state.accounts = state.accounts.filter((a) => a.id !== id && a.providerId !== id);
  saveLocal();
  if (Sheet.isOn()) {
    await Sheet.push({ action: 'deleteAccount', id });
  }
}

/* ---------------- Authentication (Username OR Email + Password) ---------------- */
async function login(identifier, password) {
  const idStr = String(identifier || '').trim().toLowerCase();
  const p = String(password || '');
  if (!idStr || !p) return 'Vui lòng nhập Tên đăng nhập (hoặc Email) và Mật khẩu';

  if (Sheet.isOn()) {
    try {
      Sheet.setSyncing(true);
      const res = await Sheet.call('login', { username: idStr, identifier: idStr, password: p });
      state.token = res.token || '';
      applyRemote(res);
      state.user = normalizeAccount(res.user);
      store.set(LS.session, { userId: state.user.id, providerId: state.user.providerId, token: state.token });
      state.tab = 'dashboard';
      state.filters = { q: '', ncc: '', status: '', route: '', date: '' };
      state.pagination.page = 1;
      render();
      toast(`Xin chào, ${state.user.name}!`, 'success');
      return null;
    } catch (err) {
      const c = Sheet.cfg();
      if (IS_GAS_NATIVE || c.isBuiltinServer || c.isVercelSheetsApi || /mật khẩu|khóa|không chính xác|không đúng|Service Account|Google Sheet/i.test(err.message)) {
        return err.message;
      }
    } finally {
      Sheet.setSyncing(false);
    }
  }

  const acc = state.accounts.find((a) =>
    a.username.toLowerCase() === idStr || (a.email && a.email.toLowerCase() === idStr)
  );
  if (!acc || !verifyPasswordLocal(p, acc.passwordHash || acc.password)) {
    return 'Tên đăng nhập/Email hoặc mật khẩu không chính xác.';
  }
  if (!acc.active) {
    return 'Tài khoản Nhà cung cấp này đang tạm khóa. Vui lòng liên hệ Quản trị viên / Điều phối.';
  }
  state.user = acc;
  state.token = '';
  store.set(LS.session, { userId: acc.id, providerId: acc.providerId, token: '' });
  state.tab = 'dashboard';
  state.filters = { q: '', ncc: '', status: '', route: '', date: '' };
  state.pagination.page = 1;
  render();
  toast(`Xin chào, ${acc.name}!`, 'success');
  return null;
}

function logout(silent) {
  state.user = null;
  state.token = '';
  state.sidebarOpen = false;
  if (Sheet.isOn()) {
    state.bookings = [];
    store.del(LS.bookings);
  }
  store.del(LS.session);
  closeModal();
  render();
  if (!silent) toast('Đã đăng xuất khỏi hệ thống an toàn', 'info');
}

/* ---------------- Toast Notification ---------------- */
function toast(msg, type = 'success') {
  const icon = { success: 'checkSimple', error: 'x', info: 'info', warn: 'info' }[type] || 'info';
  const color = { success: 'var(--green)', error: 'var(--red)', info: 'var(--primary)', warn: 'var(--amber)' }[type];
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span style="color:${color}">${ic(icon, 18)}</span><div>${esc(msg)}</div>`;
  $('#toast-root').appendChild(el);
  setTimeout(() => {
    el.style.transition = '.3s';
    el.style.opacity = '0';
    el.style.transform = 'translateX(20px)';
    setTimeout(() => el.remove(), 300);
  }, 3400);
}

/* ---------------- Render: Login Page ---------------- */
function renderLogin() {
  $('#app').innerHTML = `
  <div class="login-page">
    <section class="login-hero">
      <div class="brand" style="border:0;padding:0;margin:0">
        <div class="brand-logo">${ic('truck', 22)}</div>
        <div>
          <div class="brand-name">NAK Logistics <span class="role-badge">SaaS Portal</span></div>
          <div class="brand-sub">Hệ thống Quản lý Booking Nhà cung cấp Vận tải & Điều phối</div>
        </div>
      </div>
      <div>
        <h1>Hệ thống Đặt lịch &<br/>Điều phối Vận tải Tập trung.</h1>
        <p>Cổng vận hành trực tuyến kết nối các Nhà cung cấp dịch vụ vận tải với Trung tâm Điều phối.</p>
        <div class="hero-feats">
          <div class="hero-feat"><span class="i">${ic('calendar', 18)}</span>Tạo Booking nhanh, tự động cấp mã duy nhất & theo dõi trạng thái điều phối</div>
          <div class="hero-feat"><span class="i">${ic('route', 18)}</span>Quản lý lịch trình tuyến đường, phương tiện, hàng hóa & chi phí tập trung</div>
          <div class="hero-feat"><span class="i">${ic('shield', 18)}</span>Bảo mật mật khẩu SHA-256 + Salt, xác thực phiên HMAC Token & phân quyền RBAC</div>
        </div>
      </div>
      <div class="brand-sub">© ${new Date().getFullYear()} Hệ thống Điều phối Vận tải NAK Logistics</div>
    </section>
    <section class="login-form-wrap">
      <form class="login-card" id="loginForm" autocomplete="on">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
          <div class="brand-logo" style="width:36px;height:36px">${ic('truck', 19)}</div>
          <div>
            <div style="font-weight:800;font-size:15px;color:var(--text)">Cổng Booking Vận Tải</div>
            <div style="font-size:11.5px;color:var(--muted)">Nhà cung cấp & Ban Điều Phối</div>
          </div>
        </div>
        <h2>Đăng nhập hệ thống</h2>
        <p class="sub">Nhập tài khoản được cấp để truy cập hệ thống quản lý Booking</p>
        <div class="field">
          <label>Tên đăng nhập hoặc Email <span class="req">*</span></label>
          <input class="input" name="identifier" required autocomplete="username" placeholder="Nhập username hoặc email của bạn" />
        </div>
        <div class="field">
          <label>Mật khẩu <span class="req">*</span></label>
          <div class="pw-wrap">
            <input class="input" type="password" name="password" id="loginPw" required autocomplete="current-password" placeholder="Nhập mật khẩu" style="padding-right:38px" />
            <button type="button" class="pw-toggle" id="togglePwBtn" title="Hiện/Ẩn mật khẩu">${ic('eye', 16)}</button>
          </div>
        </div>
        <div class="error-text" id="loginError" hidden></div>
        <button class="btn btn-primary" id="loginBtn" style="width:100%;height:44px;font-size:14px" type="submit">${ic('shield', 16)} Đăng nhập</button>
        <div class="login-notice">
          <b>Lưu ý bảo mật:</b> Hệ thống không cho phép tự đăng ký tài khoản. Nhà cung cấp cần cấp mới tài khoản hoặc quên mật khẩu vui lòng liên hệ trực tiếp <b>Ban Điều Phối / Quản trị viên</b>.
        </div>
      </form>
    </section>
  </div>`;

  $('#togglePwBtn').addEventListener('click', () => {
    const pwInput = $('#loginPw');
    pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
  });

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#loginBtn');
    const fd = new FormData(e.target);
    btn.disabled = true;
    btn.textContent = 'Đang xác thực...';
    const err = await login(fd.get('identifier'), fd.get('password'));
    if (err) {
      btn.disabled = false;
      btn.innerHTML = `${ic('shield', 16)} Đăng nhập`;
      const el = $('#loginError');
      el.textContent = err;
      el.hidden = false;
    }
  });
}

/* ---------------- Render: Main SaaS Dashboard Shell (Sidebar + Topbar) ---------------- */
function render() {
  if (!state.user) return renderLogin();
  const admin = isAdmin();
  const cfg = Sheet.cfg();
  const on = Sheet.isOn();
  if (!admin && state.tab === 'providers') state.tab = 'dashboard';

  const allBks = visibleBookings();
  const needActionCnt = allBks.filter((b) => b.status === 'new').length;

  const pageMeta = {
    dashboard: {
      title: admin ? 'Dashboard Điều Phối Trung Tâm' : `Dashboard Nhà Cung Cấp – ${state.user.name}`,
      sub: admin ? 'Tổng quan toàn bộ hoạt động Booking, tiến độ vận chuyển và hiệu suất nhà cung cấp' : 'Theo dõi số lượng Booking, trạng thái phê duyệt và lịch vận chuyển của đơn vị',
    },
    bookings: {
      title: admin ? 'Quản lý & Điều phối Booking' : 'Quản lý Booking của tôi',
      sub: admin ? 'Xem tập trung toàn bộ Booking, lọc đa chiều, xác nhận, hủy và ghi chú điều phối' : `Danh sách Booking thuộc tài khoản ${state.user.name} (${state.user.providerId})`,
    },
    providers: {
      title: 'Quản lý Nhà cung cấp & Tài khoản',
      sub: 'Thêm mới, chỉnh sửa thông tin, đổi Tài khoản (Username) & Mật khẩu của Nhà cung cấp',
    },
    reports: {
      title: 'Báo cáo & Thống kê Vận tải',
      sub: 'Phân tích sản lượng chuyến, khối lượng hàng hóa và tỷ lệ hoàn thành theo Tháng & Nhà cung cấp',
    },
  }[state.tab] || { title: 'Hệ thống Quản lý Booking', sub: '' };

  $('#app').innerHTML = `
  <div class="app-shell">
    <div class="sidebar-backdrop ${state.sidebarOpen ? 'open' : ''}" data-action="close-sidebar"></div>
    <aside class="sidebar ${state.sidebarOpen ? 'open' : ''}">
      <div class="sidebar-top">
        <div class="brand">
          <div class="brand-logo">${ic('truck', 22)}</div>
          <div>
            <div class="brand-name">NAK Booking <span class="role-badge ${admin ? '' : 'ncc'}">${admin ? 'Admin' : 'NCC'}</span></div>
            <div class="brand-sub">${admin ? 'Trung tâm Điều phối' : esc(state.user.providerId)}</div>
          </div>
        </div>

        <button class="btn btn-primary" data-action="new-booking" style="width:100%;height:40px;margin-bottom:14px">
          ${ic('plus', 16)} ${admin ? 'Tạo Booking mới' : 'Tạo Booking vận tải'}
        </button>

        <div class="nav-group-label">Menu chính</div>
        <nav class="nav-menu">
          <button class="nav-item ${state.tab === 'dashboard' ? 'active' : ''}" data-tab="dashboard">
            <span class="nav-left">${ic('dashboard', 17)} Tổng quan Dashboard</span>
          </button>
          <button class="nav-item ${state.tab === 'bookings' ? 'active' : ''}" data-tab="bookings">
            <span class="nav-left">${ic('route', 17)} ${admin ? 'Quản lý Booking' : 'Booking của tôi'}</span>
            <span class="nav-badge ${admin && needActionCnt > 0 ? 'warn' : ''}">${allBks.length}</span>
          </button>
          ${admin ? `
          <button class="nav-item ${state.tab === 'providers' ? 'active' : ''}" data-tab="providers">
            <span class="nav-left">${ic('users', 17)} Nhà cung cấp (NCC)</span>
            <span class="nav-badge">${nccAccounts().length}</span>
          </button>` : ''}
          <button class="nav-item ${state.tab === 'reports' ? 'active' : ''}" data-tab="reports">
            <span class="nav-left">${ic('chart', 17)} Báo cáo & Thống kê</span>
          </button>
        </nav>

        <div class="nav-group-label" style="margin-top:12px">Tiện ích</div>
        <nav class="nav-menu">
          <button class="nav-item" data-action="sync">
            <span class="nav-left">${ic('refresh', 16)} Làm mới dữ liệu</span>
          </button>
          <button class="nav-item" data-action="export">
            <span class="nav-left">${ic('download', 16)} Xuất dữ liệu CSV</span>
          </button>
          ${admin ? `
          <button class="nav-item" data-action="sheet">
            <span class="nav-left">${ic('sheet', 16)} Cấu hình Google Sheets</span>
          </button>` : ''}
        </nav>
      </div>

      <div class="sidebar-foot">
        <div class="user-card">
          <div class="avatar">${esc(initials(state.user.name))}</div>
          <div class="u-info">
            <div class="n" title="${esc(state.user.name)}">${esc(state.user.name)}</div>
            <div class="u">@${esc(state.user.username)} • ${esc(state.user.providerId)}</div>
          </div>
        </div>
        <div class="sidebar-foot-actions">
          <button class="btn-dark" data-action="change-password">${ic('key', 13)} Đổi MK</button>
          <button class="btn-dark danger" data-action="logout">${ic('logout', 13)} Thoát</button>
        </div>
      </div>
    </aside>

    <div class="main-area">
      <div id="topLoadingBar" class="loading-bar" ${state.syncing ? '' : 'hidden'}></div>
      <header class="topbar">
        <div class="topbar-left">
          <button class="menu-toggle" data-action="toggle-sidebar" title="Mở menu">${ic('menu', 18)}</button>
          <div class="page-title-wrap">
            <h1>${esc(pageMeta.title)}</h1>
            <p>${esc(pageMeta.sub)}</p>
          </div>
        </div>
        <div class="top-actions">
          ${admin ? `
          <button class="sheet-pill ${on ? 'on' : ''} ${state.syncing ? 'syncing' : ''}" id="sheetPill" data-action="sheet" title="${cfg.lastSync ? 'Đồng bộ lần cuối: ' + fmtDateTime(cfg.lastSync) : 'Cấu hình Google Sheets'}">
            <span class="dot"></span>
            <span>${state.syncing ? 'Đang đồng bộ...' : IS_GAS_NATIVE ? 'Google Sheets: Trực tuyến' : on ? 'Google Sheets: Đã kết nối' : 'Chế độ Offline'}</span>
          </button>` : ''}
          <button class="btn" data-action="sync" title="Làm mới dữ liệu">${ic('refresh', 15)} Làm mới</button>
          ${state.tab === 'providers' && admin
            ? `<button class="btn btn-primary" data-action="new-account">${ic('userPlus', 15)} Thêm Nhà cung cấp</button>`
            : `<button class="btn btn-primary" data-action="new-booking">${ic('plus', 15)} Tạo Booking</button>`}
        </div>
      </header>

      <main class="main" id="mainContent">
        ${state.tab === 'dashboard' ? renderDashboardPage()
          : state.tab === 'providers' ? renderProvidersPage()
          : state.tab === 'reports' ? renderReportsPage()
          : renderBookingsPage()}
      </main>
    </div>

    <nav class="mobile-nav">
      <button class="mnav-btn ${state.tab === 'dashboard' ? 'active' : ''}" data-tab="dashboard">${ic('dashboard', 18)}<span>Tổng quan</span></button>
      <button class="mnav-btn ${state.tab === 'bookings' ? 'active' : ''}" data-tab="bookings">${ic('route', 18)}<span>Booking (${allBks.length})</span></button>
      <button class="mnav-btn" data-action="new-booking" style="color:var(--primary)">${ic('plus', 20)}<span>Tạo mới</span></button>
      ${admin ? `<button class="mnav-btn ${state.tab === 'providers' ? 'active' : ''}" data-tab="providers">${ic('users', 18)}<span>NCC (${nccAccounts().length})</span></button>` : ''}
      <button class="mnav-btn ${state.tab === 'reports' ? 'active' : ''}" data-tab="reports">${ic('chart', 18)}<span>Báo cáo</span></button>
    </nav>
  </div>`;

  if (state.tab === 'bookings') renderBookingsDynamic();
  else if (state.tab === 'reports') renderReportsDynamic();
  else if (state.tab === 'providers') renderProvidersTable();
}

/* ============================================================================
   VIEW 1: DASHBOARD
   ============================================================================ */
function renderDashboardPage() {
  const admin = isAdmin();
  const all = visibleBookings();
  const cnt = (st) => all.filter((b) => b.status === st).length;

  const cNew = cnt('new');
  const cConfirmed = cnt('confirmed');
  const cInTransit = cnt('in_transit');
  const cCompleted = cnt('completed');
  const cCancelled = cnt('cancelled');

  // Thống kê theo 12 tháng trong năm hiện tại
  const monthlyStats = computeMonthlyStats(all.filter((b) => String(b.pickupDate || '').startsWith(curYear)));
  const maxMonth = Math.max(1, ...monthlyStats.map((m) => m.total));

  const monthlyChartHtml = monthlyStats.map((m) => {
    const hTotal = Math.round((m.total / maxMonth) * 150);
    const hDone = m.total ? Math.round((m.completed / m.total) * hTotal) : 0;
    const hAct = m.total ? Math.round((m.activeTrips / m.total) * hTotal) : 0;
    const hPend = m.total ? Math.round((m.newCount / m.total) * hTotal) : 0;
    const hCanc = Math.max(0, hTotal - hDone - hAct - hPend);
    return `
      <div class="mcol" data-goto-month="${m.month}" title="${m.label}: ${m.total} booking (${m.completed} hoàn thành)">
        <div class="mcount">${m.total || ''}</div>
        <div class="mstack" style="height:${Math.max(4, hTotal)}px">
          <div class="mseg done" style="height:${hDone}px"></div>
          <div class="mseg active" style="height:${hAct}px"></div>
          <div class="mseg pending" style="height:${hPend}px"></div>
          <div class="mseg cancel" style="height:${hCanc}px;background:var(--red)"></div>
        </div>
        <div class="mlabel">${m.short}</div>
      </div>`;
  }).join('');

  // Phân bổ 5 trạng thái
  const totalForBar = Math.max(1, all.length);
  const statusBreakdownHtml = Object.entries(STATUS).map(([key, meta]) => {
    const count = cnt(key);
    const pct = Math.round((count / totalForBar) * 100);
    return `
      <div class="sbar-item" style="cursor:pointer" data-filter-status="${key}">
        <div class="sbar-top">
          <span><span class="status st-${key}" style="padding:2px 8px;font-size:11.5px">${meta.label}</span></span>
          <span><b>${count}</b> booking (${pct}%)</span>
        </div>
        <div class="sbar-track" style="height:8px">
          <div class="sbar-fill" style="width:${pct}%;background:var(--${meta.color})"></div>
        </div>
      </div>`;
  }).join('');

  const focusList = admin
    ? all.filter((b) => b.status === 'new').slice(0, 6)
    : all.slice(0, 6);

  return `
    <section class="stats cols-3">
      <div class="card stat" data-filter-status="ALL">
        <div><div class="label">1. Tổng số Booking</div><div class="value">${all.length}</div><div class="sub-meta">${admin ? 'Toàn hệ thống' : esc(state.user.name)}</div></div>
        <div class="ic">${ic('list', 20)}</div>
      </div>
      <div class="card stat cyan" data-filter-status="new">
        <div><div class="label">2. Booking mới tạo</div><div class="value">${cNew}</div><div class="sub-meta">${admin ? 'Cần điều phối duyệt' : 'Có thể sửa hoặc hủy'}</div></div>
        <div class="ic">${ic('sparkle', 20)}</div>
      </div>
      <div class="card stat blue" data-filter-status="confirmed">
        <div><div class="label">3. Đã xác nhận</div><div class="value">${cConfirmed}</div><div class="sub-meta">Đã duyệt lịch vận chuyển</div></div>
        <div class="ic">${ic('check', 20)}</div>
      </div>
      <div class="card stat purple" data-filter-status="in_transit">
        <div><div class="label">4. Đang vận chuyển</div><div class="value">${cInTransit}</div><div class="sub-meta">Xe đang trên tuyến</div></div>
        <div class="ic">${ic('truck', 20)}</div>
      </div>
      <div class="card stat green" data-filter-status="completed">
        <div><div class="label">5. Hoàn thành</div><div class="value">${cCompleted}</div><div class="sub-meta">Đã giao & ký POD</div></div>
        <div class="ic">${ic('checkSimple', 20)}</div>
      </div>
      <div class="card stat red" data-filter-status="cancelled">
        <div><div class="label">6. Đã hủy</div><div class="value">${cCancelled}</div><div class="sub-meta">Booking đã hủy</div></div>
        <div class="ic">${ic('ban', 20)}</div>
      </div>
    </section>

    <section class="report-grid">
      <div class="card chart-card">
        <div class="chart-head">
          <div>
            <h3>Biểu đồ Booking theo Tháng (Năm ${curYear})</h3>
            <p>Thống kê tiến độ Booking theo thời gian</p>
          </div>
          <div class="legend">
            <span><i style="background:var(--green)"></i>Hoàn thành</span>
            <span><i style="background:var(--blue)"></i>Đã xác nhận / Đang chạy</span>
            <span><i style="background:#f59e0b"></i>Mới tạo</span>
            <span><i style="background:var(--red)"></i>Đã hủy</span>
          </div>
        </div>
        <div class="mchart">${monthlyChartHtml}</div>
      </div>

      <div class="card chart-card">
        <div class="chart-head">
          <div>
            <h3>Thống kê theo Trạng thái Booking</h3>
            <p>Bấm vào trạng thái bất kỳ để lọc danh sách</p>
          </div>
        </div>
        <div class="sbar-list">${statusBreakdownHtml}</div>
      </div>
    </section>

    <section class="card">
      <div class="list-head">
        <div>
          <h2>${admin ? `Booking mới cần duyệt (${cNew})` : 'Danh sách Booking gần đây của bạn'}</h2>
          <p>${admin ? 'Các Booking mới do Nhà cung cấp gửi lên cần xác nhận hoặc hủy' : 'Theo dõi nhanh các chuyến vận chuyển mới nhất'}</p>
        </div>
        <div style="display:flex;gap:10px">
          <button class="btn btn-sm" data-tab="bookings">Xem tất cả (${all.length}) →</button>
          <button class="btn btn-sm btn-primary" data-action="new-booking">${ic('plus', 14)} Tạo Booking mới</button>
        </div>
      </div>
      <div class="table-wrap">
        ${focusList.length ? `
        <table>
          <thead>
            <tr>
              <th>Mã Booking & Ngày tạo</th>
              <th>Nhà cung cấp & SĐT</th>
              <th>Lịch & Tuyến đường</th>
              <th>Phương tiện & Hàng hóa</th>
              <th>Tài xế & Ghi chú</th>
              <th>Trạng thái</th>
              <th style="text-align:right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            ${focusList.map((b) => bookingRowHtml(b, admin)).join('')}
          </tbody>
        </table>` : `
        <div class="empty">
          <div class="ic">${ic('check', 26)}</div>
          <b>${admin ? 'Không có Booking mới nào đang chờ duyệt' : 'Bạn chưa có Booking nào'}</b>
          <div style="font-size:13px;margin-top:4px">${admin ? 'Tất cả các Booking của Nhà cung cấp đã được xử lý.' : 'Bấm "Tạo Booking mới" để đăng ký chuyến vận chuyển đầu tiên.'}</div>
        </div>`}
      </div>
    </section>`;
}

/* ============================================================================
   VIEW 2: QUẢN LÝ BOOKING (Bộ lọc Tuyến đường + Phân trang)
   ============================================================================ */
function renderBookingsPage() {
  const admin = isAdmin();
  const f = state.filters;
  const all = visibleBookings();
  const cnt = (st) => all.filter((b) => b.status === st).length;

  return `
    <div class="status-pills" id="statusPills">
      <button class="status-pill ${f.status === '' ? 'active' : ''}" data-pill-status="">Tất cả <span class="cnt">${all.length}</span></button>
      ${Object.entries(STATUS).map(([k, v]) => `
        <button class="status-pill ${f.status === k ? 'active' : ''}" data-pill-status="${k}">
          ${v.label} <span class="cnt">${cnt(k)}</span>
        </button>`).join('')}
    </div>

    <section class="card filters ${admin ? '' : 'ncc'}">
      <div class="field">
        <label>Tìm kiếm theo mã / từ khóa</label>
        <div class="input-icon">
          ${ic('search', 15)}
          <input class="input" id="fQ" value="${esc(f.q)}" placeholder="Mã BK, SĐT, tài xế, biển số, hàng hóa..." />
        </div>
      </div>
      ${admin ? `
      <div class="field">
        <label>Nhà cung cấp</label>
        <select class="select" id="fNcc">
          <option value="">Tất cả nhà cung cấp</option>
          ${nccAccounts().map((a) => `<option value="${esc(a.providerId)}" ${f.ncc === a.providerId ? 'selected' : ''}>${esc(a.name)} (${esc(a.providerId)})</option>`).join('')}
        </select>
      </div>` : ''}
      <div class="field">
        <label>Tuyến đường</label>
        <input class="input" id="fRoute" value="${esc(f.route)}" placeholder="Lọc theo tuyến đường..." />
      </div>
      <div class="field">
        <label>Ngày vận chuyển</label>
        <input class="input" type="date" id="fDate" value="${esc(f.date)}" />
      </div>
      <div class="field">
        <label>Trạng thái</label>
        <select class="select" id="fStatus">
          <option value="">Tất cả trạng thái</option>
          ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}
        </select>
      </div>
      <button class="btn" data-action="reset-filters" title="Đặt lại bộ lọc" style="height:38px">${ic('refresh', 15)} Đặt lại</button>
    </section>

    <section class="card">
      <div class="list-head">
        <div>
          <h2>${admin ? 'Danh sách Booking Toàn Hệ Thống' : `Danh sách Booking của ${esc(state.user.name)}`}</h2>
          <p id="listInfo"></p>
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          ${admin ? `<button class="btn btn-sm" id="bulkCopyBtn" data-action="bulk-copy" title="Copy hàng loạt (Biển số - Tên tài - SĐT) gửi Telegram / Zalo">${ic('copy', 14)} Copy danh sách xe</button>` : ''}
          <button class="btn btn-sm" data-action="sync">${ic('refresh', 14)} Làm mới</button>
          <button class="btn btn-sm" data-action="export">${ic('download', 14)} Xuất CSV</button>
          <button class="btn btn-sm btn-primary" data-action="new-booking">${ic('plus', 14)} Tạo Booking</button>
        </div>
      </div>
      <div class="table-wrap" id="tableWrap"></div>
      <div class="pagination-bar" id="paginationWrap"></div>
    </section>`;
}

function renderBookingsDynamic() {
  if (!state.user || state.tab !== 'bookings' || !$('#tableWrap')) return;
  const all = visibleBookings();
  const list = filteredBookings();
  const admin = isAdmin();

  const pillsWrap = $('#statusPills');
  if (pillsWrap) {
    const cnt = (st) => all.filter((b) => b.status === st).length;
    pillsWrap.innerHTML = `
      <button class="status-pill ${state.filters.status === '' ? 'active' : ''}" data-pill-status="">Tất cả <span class="cnt">${all.length}</span></button>
      ${Object.entries(STATUS).map(([k, v]) => `
        <button class="status-pill ${state.filters.status === k ? 'active' : ''}" data-pill-status="${k}">
          ${v.label} <span class="cnt">${cnt(k)}</span>
        </button>`).join('')}`;
  }

  // Tính toán phân trang
  const pageSize = state.pagination.pageSize || 10;
  const totalItems = list.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (state.pagination.page > totalPages) state.pagination.page = totalPages;
  if (state.pagination.page < 1) state.pagination.page = 1;
  const curPage = state.pagination.page;
  const startIdx = (curPage - 1) * pageSize;
  const pageItems = list.slice(startIdx, startIdx + pageSize);

  $('#listInfo').textContent = totalItems
    ? `Hiển thị ${startIdx + 1}–${Math.min(startIdx + pageSize, totalItems)} trên tổng số ${totalItems} booking (Lọc từ ${all.length} booking)`
    : `Không tìm thấy booking phù hợp (Tổng ${all.length} booking)`;

  if (!pageItems.length) {
    $('#tableWrap').innerHTML = `
      <div class="empty">
        <div class="ic">${ic('truck', 26)}</div>
        <b>Không tìm thấy Booking nào phù hợp với điều kiện lọc</b>
        <div style="font-size:13px;margin-top:4px">Hãy thử xóa bộ lọc hoặc bấm "Tạo Booking" để thêm chuyến vận chuyển mới.</div>
      </div>`;
    $('#paginationWrap').innerHTML = '';
    return;
  }

  const validIds = new Set(list.map((b) => b.id));
  state.selectedIds = (state.selectedIds || []).filter((id) => validIds.has(id));
  const selSet = new Set(state.selectedIds);
  const bulkBtn = $('#bulkCopyBtn');
  if (bulkBtn) {
    bulkBtn.innerHTML = `${ic('copy', 14)} ${selSet.size > 0 ? `Copy danh sách xe (${selSet.size})` : 'Copy danh sách xe'}`;
  }
  const allPageSelected = pageItems.length > 0 && pageItems.every((b) => selSet.has(b.id));

  $('#tableWrap').innerHTML = `
    <table>
      <thead>
        <tr>
          ${admin ? `<th style="width:36px;text-align:center"><input type="checkbox" id="selectAllPage" ${allPageSelected ? 'checked' : ''} title="Chọn tất cả trang này" style="cursor:pointer;width:15px;height:15px" /></th>` : ''}
          <th>Mã Booking & Ngày tạo</th>
          <th>Nhà cung cấp & SĐT</th>
          <th>Lịch & Tuyến đường</th>
          <th>Phương tiện, Hàng & Giá</th>
          <th>Tài xế & Ghi chú</th>
          <th>Trạng thái</th>
          <th style="text-align:right">Thao tác</th>
        </tr>
      </thead>
      <tbody>${pageItems.map((b) => bookingRowHtml(b, admin, selSet.has(b.id))).join('')}</tbody>
    </table>`;

  const pages = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - curPage) <= 2) {
      pages.push(p);
    } else if (pages[pages.length - 1] !== '...') {
      pages.push('...');
    }
  }

  $('#paginationWrap').innerHTML = `
    <div style="display:flex;align-items:center;gap:10px">
      <span>Hiển thị:</span>
      <select class="select" id="pageSizeSelect" style="width:86px;height:32px;padding:0 8px">
        ${[5, 10, 20, 50].map((sz) => `<option value="${sz}" ${pageSize === sz ? 'selected' : ''}>${sz} dòng</option>`).join('')}
      </select>
      <span>Trang <b>${curPage}</b> / <b>${totalPages}</b> (Tổng <b>${totalItems}</b> booking)</span>
    </div>
    <div class="page-controls">
      <button class="page-btn" data-page="${curPage - 1}" ${curPage <= 1 ? 'disabled' : ''}>« Trước</button>
      ${pages.map((p) => p === '...'
        ? `<span style="padding:0 4px">...</span>`
        : `<button class="page-btn ${p === curPage ? 'active' : ''}" data-page="${p}">${p}</button>`
      ).join('')}
      <button class="page-btn" data-page="${curPage + 1}" ${curPage >= totalPages ? 'disabled' : ''}>Sau »</button>
    </div>`;
}

function bookingRowHtml(b, admin, isSelected = false) {
  const canEdit = canEditBooking(b);
  const canCancel = canCancelBooking(b);

  let statusCtl = '';
  if (admin) {
    statusCtl = `<select class="status-select" data-status="${esc(b.id)}">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>`;
  } else {
    const allowed = nccAllowedStatuses(b);
    if (allowed) {
      statusCtl = `<select class="status-select" data-status="${esc(b.id)}">${allowed.map((k) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${STATUS[k].label}</option>`).join('')}</select>`;
    }
  }

  const priceDisplay = fmtPrice(b.price);
  const providerPhone = accPhone(b.providerId, b.phone);

  return `<tr>
    ${admin ? `<td style="text-align:center"><input type="checkbox" data-select-bk="${esc(b.id)}" ${isSelected ? 'checked' : ''} style="cursor:pointer;width:15px;height:15px" /></td>` : ''}
    <td>
      <div class="code" style="cursor:pointer" data-view="${esc(b.id)}">${esc(b.code)}</div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:2px">Tạo: ${fmtDateTime(b.createdAt)}</div>
      <div class="tags">
        <span class="tag">${b.source === 'internal' ? 'Điều phối tạo' : 'NCC tạo'}</span>
      </div>
    </td>
    <td>
      <div class="ncc-name">${esc(accName(b.providerId, b.providerName))}</div>
      <div class="ncc-user">Mã: ${esc(accCode(b.providerId))}</div>
      ${renderPhoneHtml(providerPhone)}
      ${displayCustomerForRole(b.customer) ? `<div style="font-size:12.5px;font-weight:700;color:var(--primary-600);margin-top:4px">🏢 KH: ${esc(displayCustomerForRole(b.customer))}</div>` : ''}
    </td>
    <td>
      <div class="dt">📅 ${fmtDate(b.pickupDate)} • ⏰ ${esc(b.pickupTime || '--:--')}</div>
      <div class="route" style="margin-top:5px">🛣️ ${esc(b.route)}</div>
    </td>
    <td>
      <span class="vehicle" style="margin-top:0">🚛 ${esc(b.vehicleType)}</span>
      ${b.cargoType ? `<div style="font-size:12.5px;font-weight:600;margin-top:5px">📦 ${esc(b.cargoType)}</div>` : ''}
      ${b.quantity ? `<div style="font-size:12px;color:var(--muted)">⚖️ SL/KL: <b>${esc(b.quantity)}</b></div>` : ''}
      ${priceDisplay ? `<div><span class="price-tag">💰 ${esc(priceDisplay)}</span></div>` : ''}
      ${admin && b.driverSalary ? `<div style="font-size:12px;font-weight:600;color:var(--green);margin-top:4px">💵 Lương LX: ${esc(fmtPrice(b.driverSalary))}</div>` : ''}
    </td>
    <td>
      ${b.driverName ? `<div class="driver">${esc(b.driverName)}</div>` : '<div class="muted">Chưa gán tài xế</div>'}
      ${renderPhoneHtml(b.driverPhone)}
      ${b.plate ? `<div><span class="plate">${esc(b.plate)}</span></div>` : ''}
      ${b.notes ? `<div class="note" title="${esc(b.notes)}">📝 NCC: ${esc(b.notes)}</div>` : ''}
      ${b.adminNotes ? `<div class="admin-note-inline" title="${esc(b.adminNotes)}">📌 ĐP: ${esc(b.adminNotes)}</div>` : ''}
    </td>
    <td>
      <span class="status st-${esc(b.status)}">${esc(STATUS[b.status]?.label || b.status)}</span>
      ${statusCtl}
    </td>
    <td>
      <div class="actions" style="justify-content:flex-end">
        ${admin && b.status === 'new' ? `
          <button class="icon-btn success" title="Xác nhận Booking" data-approve="${esc(b.id)}">${ic('checkSimple', 15)}</button>
        ` : ''}
        ${admin ? `<button class="icon-btn" title="Copy thông tin xe gửi Zalo / Telegram" data-copy-dispatch="${esc(b.id)}">${ic('copy', 15)}</button>` : ''}
        <button class="icon-btn" title="Xem chi tiết & Lịch sử" data-view="${esc(b.id)}">${ic('eye', 15)}</button>
        ${canEdit ? `<button class="icon-btn" title="Chỉnh sửa Booking" data-edit="${esc(b.id)}">${ic('edit', 15)}</button>` : ''}
        ${canCancel ? `<button class="icon-btn danger" title="Hủy Booking" data-cancel="${esc(b.id)}">${ic('ban', 15)}</button>` : ''}
        ${admin ? `<button class="icon-btn danger" title="Xóa Booking" data-delete="${esc(b.id)}">${ic('trash', 15)}</button>` : ''}
      </div>
    </td>
  </tr>`;
}

/* ============================================================================
   VIEW 3: QUẢN LÝ NHÀ CUNG CẤP (PROVIDERS & USERS)
   ============================================================================ */
function renderProvidersPage() {
  const ncc = nccAccounts();
  return `
    <section class="stats">
      <div class="card stat"><div><div class="label">Tổng số Nhà cung cấp</div><div class="value">${ncc.length}</div><div class="sub-meta">Sheet: USERS</div></div><div class="ic">${ic('users', 20)}</div></div>
      <div class="card stat green"><div><div class="label">Tài khoản Hoạt động</div><div class="value">${ncc.filter((a) => a.active).length}</div><div class="sub-meta">Được phép đăng nhập & đặt lịch</div></div><div class="ic">${ic('check', 20)}</div></div>
      <div class="card stat red"><div><div class="label">Tài khoản Đã khóa</div><div class="value">${ncc.filter((a) => !a.active).length}</div><div class="sub-meta">Tạm ngưng truy cập</div></div><div class="ic">${ic('lock', 20)}</div></div>
      <div class="card stat blue"><div><div class="label">Bảo mật Mật khẩu</div><div class="value">SHA-256</div><div class="sub-meta">Salt + Hash một chiều</div></div><div class="ic">${ic('shield', 20)}</div></div>
    </section>

    <section class="card">
      <div class="list-head">
        <div>
          <h2>Danh sách Nhà cung cấp vận tải</h2>
          <p>Admin có thể thêm mới, chỉnh sửa thông tin, đổi Tài khoản (Username) và cấp/đổi Mật khẩu cho từng Nhà cung cấp</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <div class="input-icon" style="min-width:290px">
            ${ic('search', 15)}
            <input class="input" id="accQ" value="${esc(state.accQuery)}" placeholder="Tìm theo tên, mã NCC, tài khoản, SĐT..." />
          </div>
          <button class="btn btn-primary" data-action="new-account">${ic('userPlus', 15)} Thêm Nhà cung cấp</button>
        </div>
      </div>
      <div class="table-wrap" id="accTable"></div>
    </section>`;
}

function renderProvidersTable() {
  if (!$('#accTable')) return;
  const q = norm(state.accQuery);
  const list = nccAccounts().filter((a) =>
    !q || norm([a.providerId, a.name, a.company, a.contactName, a.username, a.phone, a.email].join(' ')).includes(q)
  );
  if (!list.length) {
    $('#accTable').innerHTML = `<div class="empty"><div class="ic">${ic('users', 26)}</div><b>Không tìm thấy Nhà cung cấp phù hợp</b></div>`;
    return;
  }
  $('#accTable').innerHTML = `
    <table style="min-width:1050px">
      <thead>
        <tr>
          <th>Mã NCC</th>
          <th>Nhà cung cấp & Công ty</th>
          <th>Tài khoản & Mật khẩu</th>
          <th>Số điện thoại & Email</th>
          <th>Thống kê Booking</th>
          <th>Trạng thái</th>
          <th style="text-align:right">Thao tác quản trị</th>
        </tr>
      </thead>
      <tbody>
        ${list.map((a) => {
          const bks = state.bookings.filter((b) => b.providerId === a.providerId || b.nccId === a.id || b.providerId === a.id);
          const done = bks.filter((b) => b.status === 'completed').length;
          const activeCnt = bks.filter((b) => ['new', 'confirmed', 'in_transit'].includes(b.status)).length;
          return `<tr>
            <td><span class="code">${esc(a.providerId)}</span></td>
            <td>
              <div style="display:flex;gap:10px;align-items:center">
                <div class="avatar" style="background:var(--primary-50);color:var(--primary)">${esc(initials(a.name))}</div>
                <div>
                  <div class="ncc-name">${esc(a.name)}</div>
                  <div style="font-size:12px;color:var(--muted)">${esc(a.company || a.name)}</div>
                </div>
              </div>
            </td>
            <td>
              <div class="code" style="color:var(--text)">TK: <b>${esc(a.username)}</b></div>
              <div class="code" style="color:var(--primary-600);margin-top:3px">MK: <b>${esc(a.plainPassword || 'Chưa lưu (bấm Sửa)')}</b></div>
              <div style="margin-top:5px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                <button class="btn btn-sm" style="padding:3px 8px;font-size:11.5px" data-acc-edit="${esc(a.id)}">${ic('edit', 12)} Sửa TK / MK</button>
                <button class="btn btn-sm" style="padding:3px 8px;font-size:11.5px" data-acc-reset="${esc(a.id)}">${ic('key', 12)} Đổi MK nhanh</button>
              </div>
            </td>
            <td>
              ${renderPhoneHtml(a.phone)}
              ${a.email ? `<div class="ncc-user" style="margin-top:3px">✉️ ${esc(a.email)}</div>` : ''}
            </td>
            <td>
              <div><b>${bks.length}</b> booking <span class="ncc-user">(${done} hoàn thành · ${activeCnt} đang xử lý)</span></div>
              <button class="link-btn" style="margin-top:4px" data-drill-ncc="${esc(a.providerId)}">Xem tất cả Booking →</button>
            </td>
            <td>
              <span class="acc-status ${a.active ? 'on' : 'off'}">${a.active ? 'Hoạt động' : 'Đã khóa'}</span>
            </td>
            <td>
              <div class="actions" style="justify-content:flex-end">
                <button class="icon-btn" title="Xem Booking của NCC này" data-drill-ncc="${esc(a.providerId)}">${ic('route', 15)}</button>
                <button class="icon-btn" title="Xem báo cáo hiệu suất" data-report-ncc="${esc(a.providerId)}">${ic('chart', 15)}</button>
                <button class="icon-btn" title="Chỉnh sửa thông tin, Tài khoản & Mật khẩu" data-acc-edit="${esc(a.id)}">${ic('edit', 15)}</button>
                <button class="icon-btn" title="Cấp / Đổi mật khẩu" data-acc-reset="${esc(a.id)}">${ic('key', 15)}</button>
                <button class="icon-btn" title="${a.active ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}" data-acc-toggle="${esc(a.id)}">${ic(a.active ? 'lock' : 'unlock', 15)}</button>
                <button class="icon-btn danger" title="Xóa tài khoản" data-acc-delete="${esc(a.id)}">${ic('trash', 15)}</button>
              </div>
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

/* ============================================================================
   VIEW 4: BÁO CÁO & THỐNG KÊ THEO THÁNG, THEO NHÀ CUNG CẤP
   ============================================================================ */
function getReportYears() {
  const years = new Set([curYear]);
  visibleBookings().forEach((b) => {
    const y = String(b.pickupDate || '').slice(0, 4);
    if (/^\d{4}$/.test(y)) years.add(y);
  });
  return Array.from(years).sort().reverse();
}

function getReportBookings({ ignoreMonth = false } = {}) {
  const rf = state.reportFilters;
  return visibleBookings().filter((b) => {
    const ym = String(b.pickupDate || '');
    const y = ym.slice(0, 4);
    const m = ym.slice(5, 7);
    if (rf.year && y !== rf.year) return false;
    if (!ignoreMonth && rf.month && m !== rf.month) return false;
    if (rf.ncc && b.providerId !== rf.ncc && b.nccId !== rf.ncc) return false;
    return true;
  });
}

function computeSupplierStats(list) {
  const admin = isAdmin();
  const suppliers = admin ? nccAccounts() : [state.user];
  const map = new Map();
  suppliers.forEach((a) => {
    map.set(a.providerId, {
      id: a.providerId, name: a.name, username: a.username, active: a.active,
      total: 0, newCount: 0, activeTrips: 0, completed: 0, cancelled: 0, tons: 0,
    });
  });
  list.forEach((b) => {
    const pid = b.providerId || b.nccId;
    if (!map.has(pid)) {
      map.set(pid, {
        id: pid, name: accName(pid, b.providerName), username: accUser(pid), active: false,
        total: 0, newCount: 0, activeTrips: 0, completed: 0, cancelled: 0, tons: 0,
      });
    }
    const s = map.get(pid);
    s.total++;
    if (b.status === 'new') s.newCount++;
    else if (b.status === 'confirmed' || b.status === 'in_transit') s.activeTrips++;
    else if (b.status === 'completed') s.completed++;
    else if (b.status === 'cancelled') s.cancelled++;
    s.tons += parseTons(b.quantity);
  });
  return Array.from(map.values())
    .map((s) => {
      const denom = s.total - s.cancelled;
      s.rate = denom > 0 ? Math.round((s.completed / denom) * 100) : 0;
      return s;
    })
    .sort((a, b) => b.total - a.total || b.completed - a.completed);
}

function computeMonthlyStats(yearList) {
  const rf = state.reportFilters;
  const yr = rf.year || curYear;
  const months = [];
  for (let m = 1; m <= 12; m++) {
    const mm = pad(m);
    months.push({
      month: mm,
      label: `Tháng ${mm}/${yr}`,
      short: `T${m}`,
      total: 0, nccSource: 0, internalSource: 0,
      newCount: 0, activeTrips: 0, completed: 0, cancelled: 0, tons: 0, rate: 0,
    });
  }
  yearList.forEach((b) => {
    const mIdx = parseInt(String(b.pickupDate || '').slice(5, 7), 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      const row = months[mIdx];
      row.total++;
      if (b.source === 'internal') row.internalSource++; else row.nccSource++;
      if (b.status === 'new') row.newCount++;
      else if (b.status === 'confirmed' || b.status === 'in_transit') row.activeTrips++;
      else if (b.status === 'completed') row.completed++;
      else if (b.status === 'cancelled') row.cancelled++;
      row.tons += parseTons(b.quantity);
    }
  });
  months.forEach((r) => {
    const denom = r.total - r.cancelled;
    r.rate = denom > 0 ? Math.round((r.completed / denom) * 100) : 0;
  });
  return months;
}

function renderReportsPage() {
  const admin = isAdmin();
  const rf = state.reportFilters;
  const years = getReportYears();
  return `
    <section class="card filters report">
      <div class="field">
        <label>Năm thống kê</label>
        <select class="select" id="rfYear">
          ${years.map((y) => `<option value="${y}" ${rf.year === y ? 'selected' : ''}>Năm ${y}</option>`).join('')}
          <option value="" ${rf.year === '' ? 'selected' : ''}>Tất cả các năm</option>
        </select>
      </div>
      <div class="field">
        <label>Tháng</label>
        <select class="select" id="rfMonth">
          <option value="">Cả năm (T1 – T12)</option>
          ${Array.from({ length: 12 }, (_, i) => pad(i + 1)).map((m) => `<option value="${m}" ${rf.month === m ? 'selected' : ''}>Tháng ${m}</option>`).join('')}
        </select>
      </div>
      ${admin ? `<div class="field">
        <label>Nhà cung cấp</label>
        <select class="select" id="rfNcc">
          <option value="">Tất cả nhà cung cấp (${nccAccounts().length} NCC)</option>
          ${nccAccounts().map((a) => `<option value="${esc(a.providerId)}" ${rf.ncc === a.providerId ? 'selected' : ''}>${esc(a.name)} (${esc(a.providerId)})</option>`).join('')}
        </select>
      </div>` : `<div class="field"><label>Đơn vị vận tải</label><input class="input" value="${esc(state.user.name)}" disabled /></div>`}
      <div style="display:flex;gap:8px">
        <button class="btn" data-action="reset-report-filters" title="Đặt lại bộ lọc" style="height:38px">${ic('refresh', 15)} Đặt lại</button>
        <button class="btn" data-action="print-report" title="In báo cáo" style="height:38px">${ic('printer', 15)} In PDF</button>
      </div>
    </section>

    <section class="stats" id="reportKpis"></section>

    <section class="report-grid">
      <div class="card chart-card">
        <div class="chart-head">
          <div>
            <h3 id="mChartTitle">Biểu đồ Booking theo Tháng</h3>
            <p>Bấm vào cột tháng bất kỳ để lọc chi tiết tháng đó</p>
          </div>
          <div class="legend">
            <span><i style="background:var(--green)"></i>Hoàn thành</span>
            <span><i style="background:var(--blue)"></i>Đang chạy/Đã xác nhận</span>
            <span><i style="background:#f59e0b"></i>Mới tạo</span>
            <span><i style="background:var(--red)"></i>Đã hủy</span>
          </div>
        </div>
        <div class="mchart" id="monthlyChart"></div>
      </div>

      <div class="card chart-card">
        <div class="chart-head">
          <div>
            <h3>Phân bổ Sản lượng theo Nhà cung cấp</h3>
            <p>So sánh tổng chuyến & tiến độ hoàn thành giữa các NCC</p>
          </div>
        </div>
        <div class="sbar-list" id="supplierChart"></div>
      </div>
    </section>

    <section class="card" style="margin-bottom:18px">
      <div class="list-head">
        <div>
          <h2>Bảng Tổng hợp Hiệu suất theo Nhà Cung Cấp (NCC)</h2>
          <p id="supplierTableSub"></p>
        </div>
        <button class="btn btn-sm" data-action="export-report-ncc">${ic('download', 14)} Tải CSV theo NCC</button>
      </div>
      <div class="table-wrap" id="supplierTableWrap"></div>
    </section>

    <section class="card">
      <div class="list-head">
        <div>
          <h2>Bảng Thống kê Chi tiết theo Tháng</h2>
          <p id="monthlyTableSub"></p>
        </div>
        <button class="btn btn-sm" data-action="export-report-month">${ic('download', 14)} Tải CSV theo Tháng</button>
      </div>
      <div class="table-wrap" id="monthlyTableWrap"></div>
    </section>`;
}

function renderReportsDynamic() {
  if (!state.user || state.tab !== 'reports' || !$('#reportKpis')) return;
  const rf = state.reportFilters;
  const list = getReportBookings({ ignoreMonth: false });
  const yearList = getReportBookings({ ignoreMonth: true });
  const supplierStats = computeSupplierStats(list);
  const monthlyStats = computeMonthlyStats(yearList);

  const total = list.length;
  const completed = list.filter((b) => b.status === 'completed').length;
  const cancelled = list.filter((b) => b.status === 'cancelled').length;
  const activeTrips = list.filter((b) => b.status === 'confirmed' || b.status === 'in_transit').length;
  const newCount = list.filter((b) => b.status === 'new').length;
  const totalTons = list.reduce((s, b) => s + parseTons(b.quantity), 0);
  const denom = total - cancelled;
  const completionRate = denom > 0 ? Math.round((completed / denom) * 100) : 0;
  const activeNccs = new Set(list.map((b) => b.providerId)).size;

  const periodLabel = rf.month
    ? `Tháng ${rf.month}/${rf.year || curYear}`
    : rf.year ? `Năm ${rf.year}` : 'Toàn thời gian';

  $('#reportKpis').innerHTML = `
    <div class="card stat">
      <div>
        <div class="label">Tổng chuyến (${esc(periodLabel)})</div>
        <div class="value">${total} <small>${totalTons.toFixed(1)} tấn</small></div>
        <div class="sub-meta">Sản lượng hàng hóa ước tính</div>
      </div>
      <div class="ic">${ic('list', 20)}</div>
    </div>
    <div class="card stat green">
      <div>
        <div class="label">Tỷ lệ hoàn thành</div>
        <div class="value">${completionRate}% <small>${completed} chuyến</small></div>
        <div class="sub-meta">${cancelled} chuyến đã hủy</div>
      </div>
      <div class="ic">${ic('check', 20)}</div>
    </div>
    <div class="card stat blue">
      <div>
        <div class="label">Đang thực hiện / Mới tạo</div>
        <div class="value">${activeTrips} <small style="color:var(--amber)">/ ${newCount} mới</small></div>
        <div class="sub-meta">Cần điều phối & theo dõi</div>
      </div>
      <div class="ic">${ic('clock', 20)}</div>
    </div>
    <div class="card stat purple">
      <div>
        <div class="label">Nhà cung cấp hoạt động</div>
        <div class="value">${activeNccs} <small>NCC</small></div>
        <div class="sub-meta">Có phát sinh chuyến trong kỳ</div>
      </div>
      <div class="ic">${ic('users', 20)}</div>
    </div>`;

  $('#mChartTitle').textContent = `Biểu đồ Booking theo 12 Tháng (${rf.year ? 'Năm ' + rf.year : 'Tất cả năm'})`;
  const maxMonth = Math.max(1, ...monthlyStats.map((m) => m.total));
  $('#monthlyChart').innerHTML = monthlyStats.map((m) => {
    const hTotal = Math.round((m.total / maxMonth) * 155);
    const hDone = m.total ? Math.round((m.completed / m.total) * hTotal) : 0;
    const hAct = m.total ? Math.round((m.activeTrips / m.total) * hTotal) : 0;
    const hPend = m.total ? Math.round((m.newCount / m.total) * hTotal) : 0;
    const hCanc = Math.max(0, hTotal - hDone - hAct - hPend);
    const isSel = rf.month === m.month;
    return `
      <div class="mcol ${isSel ? 'selected' : ''}" data-pick-month="${m.month}" title="${m.label}: ${m.total} booking">
        <div class="mcount">${m.total || ''}</div>
        <div class="mstack" style="height:${Math.max(4, hTotal)}px">
          <div class="mseg done" style="height:${hDone}px"></div>
          <div class="mseg active" style="height:${hAct}px"></div>
          <div class="mseg pending" style="height:${hPend}px"></div>
          <div class="mseg cancel" style="height:${hCanc}px;background:var(--red)"></div>
        </div>
        <div class="mlabel">${m.short}</div>
      </div>`;
  }).join('');

  const maxSupp = Math.max(1, ...supplierStats.map((s) => s.total));
  $('#supplierChart').innerHTML = supplierStats.length
    ? supplierStats.map((s) => {
        const wDone = Math.round((s.completed / maxSupp) * 100);
        const wAct = Math.round((s.activeTrips / maxSupp) * 100);
        const wPend = Math.round((s.newCount / maxSupp) * 100);
        return `
          <div class="sbar-item">
            <div class="sbar-top">
              <b>${esc(s.name)} (${esc(s.id)})</b>
              <span><b>${s.total}</b> chuyến • ${s.tons.toFixed(1)} tấn • Hoàn thành <b>${s.rate}%</b></span>
            </div>
            <div class="sbar-track">
              <div class="sbar-fill" style="width:${wDone}%;background:var(--green)"></div>
              <div class="sbar-fill" style="width:${wAct}%;background:var(--blue)"></div>
              <div class="sbar-fill" style="width:${wPend}%;background:#f59e0b"></div>
            </div>
          </div>`;
      }).join('')
    : `<div class="muted">Chưa có dữ liệu nhà cung cấp</div>`;

  $('#supplierTableSub').textContent = `Kỳ báo cáo: ${periodLabel} • Tổng ${supplierStats.length} nhà cung cấp`;
  $('#supplierTableWrap').innerHTML = `
    <table style="min-width:960px">
      <thead>
        <tr>
          <th>Nhà cung cấp</th>
          <th>Tổng Booking</th>
          <th>Mới tạo</th>
          <th>Đang thực hiện</th>
          <th>Hoàn thành</th>
          <th>Đã hủy</th>
          <th>Sản lượng</th>
          <th>Tỷ lệ hoàn thành</th>
          <th>Đánh giá</th>
          <th style="text-align:right">Chi tiết</th>
        </tr>
      </thead>
      <tbody>
        ${supplierStats.map((s) => {
          const badge = s.total === 0
            ? '<span class="perf-badge none">Chưa phát sinh</span>'
            : s.rate >= 80
            ? '<span class="perf-badge excellent">Xuất sắc</span>'
            : s.rate >= 50
            ? '<span class="perf-badge good">Đạt yêu cầu</span>'
            : '<span class="perf-badge warn">Cần theo dõi</span>';
          return `<tr>
            <td><div class="ncc-name">${esc(s.name)}</div><div class="ncc-user">${esc(s.id)} • @${esc(s.username)}</div></td>
            <td><b>${s.total}</b></td>
            <td style="color:var(--cyan);font-weight:700">${s.newCount}</td>
            <td style="color:var(--blue);font-weight:700">${s.activeTrips}</td>
            <td style="color:var(--green);font-weight:700">${s.completed}</td>
            <td style="color:var(--red);font-weight:700">${s.cancelled}</td>
            <td><b>${s.tons.toFixed(1)}</b> tấn</td>
            <td><span class="pbar"><i style="width:${s.rate}%"></i></span><b>${s.rate}%</b></td>
            <td>${badge}</td>
            <td style="text-align:right"><button class="link-btn" data-drill-ncc="${esc(s.id)}">Xem chuyến →</button></td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;

  const activeMonths = monthlyStats.filter((m) => m.total > 0 || rf.month === m.month);
  const displayMonths = activeMonths.length ? activeMonths : monthlyStats;
  $('#monthlyTableSub').textContent = `Tổng hợp theo từng tháng trong ${rf.year ? 'Năm ' + rf.year : 'hệ thống'}`;
  $('#monthlyTableWrap').innerHTML = `
    <table style="min-width:960px">
      <thead>
        <tr>
          <th>Tháng / Năm</th>
          <th>Tổng Booking</th>
          <th>NCC tự đặt</th>
          <th>Điều phối tạo</th>
          <th>Mới tạo</th>
          <th>Đang thực hiện</th>
          <th>Hoàn thành</th>
          <th>Đã hủy</th>
          <th>Sản lượng</th>
          <th>Tỷ lệ hoàn thành</th>
        </tr>
      </thead>
      <tbody>
        ${displayMonths.map((m) => `<tr>
          <td><b>${esc(m.label)}</b></td>
          <td><b>${m.total}</b></td>
          <td>${m.nccSource}</td>
          <td>${m.internalSource}</td>
          <td style="color:var(--cyan);font-weight:700">${m.newCount}</td>
          <td style="color:var(--blue);font-weight:700">${m.activeTrips}</td>
          <td style="color:var(--green);font-weight:700">${m.completed}</td>
          <td style="color:var(--red);font-weight:700">${m.cancelled}</td>
          <td><b>${m.tons.toFixed(1)}</b> tấn</td>
          <td><span class="pbar"><i style="width:${m.rate}%"></i></span><b>${m.rate}%</b></td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}

/* ============================================================================
   MODALS: TẠO/SỬA BOOKING, CHI TIẾT BOOKING, DUYỆT/HỦY
   ============================================================================ */
function openModal({ title, subtitle = '', body, foot = '', size = '' }) {
  $('#modal-root').innerHTML = `
    <div class="overlay" data-overlay>
      <div class="modal ${size}" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div><h3>${title}</h3>${subtitle ? `<p>${subtitle}</p>` : ''}</div>
          <button class="icon-btn" data-close>${ic('x', 16)}</button>
        </div>
        <div class="modal-body">${body}</div>
        ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
      </div>
    </div>`;
  const first = $('#modal-root .modal-body input:not([type=hidden]):not([type=checkbox]):not([disabled]), #modal-root .modal-body select, #modal-root .modal-body textarea');
  if (first) setTimeout(() => first.focus(), 50);
}
function closeModal() { $('#modal-root').innerHTML = ''; }

function confirmDialog(message, { okText = 'Xác nhận', danger = true } = {}) {
  return new Promise((resolve) => {
    openModal({
      title: 'Xác nhận thao tác', size: 'sm',
      body: `<p style="margin:0;font-size:14px;line-height:1.5">${message}</p>`,
      foot: `<button class="btn" data-close>Hủy bỏ</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirmOk">${okText}</button>`,
    });
    const done = (v) => { closeModal(); resolve(v); };
    $('#confirmOk').addEventListener('click', () => done(true));
    $$('#modal-root [data-close]').forEach((b) => b.addEventListener('click', () => done(false)));
  });
}

/* ---------------- Modal Xác nhận / Hủy nhanh có chọn Khách hàng & ghi chú Điều phối ---------------- */
function openDispatchDecisionModal(id, targetStatus) {
  const b = state.bookings.find((x) => x.id === id);
  if (!b || !isAdmin()) return;
  const isCancel = targetStatus === 'cancelled';
  const PRESET_CUSTOMERS = ['GHN concung', 'GHN', 'Giáp Ánh Dương'];
  openModal({
    title: isCancel ? `Hủy Booking ${esc(b.code)}` : `Xác nhận Booking ${esc(b.code)}`,
    subtitle: `${esc(accName(b.providerId, b.providerName))} • ${fmtDate(b.pickupDate)} ${esc(b.pickupTime)}`,
    size: 'sm',
    body: `
      ${!isCancel ? `
      <div class="field" style="margin-bottom:14px">
        <label>Khách hàng <span class="req">*</span></label>
        <input class="input" id="decisionCustomer" value="${esc(b.customer || '')}" placeholder="Chọn hoặc nhập tên khách hàng..." autocomplete="off" />
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
          ${PRESET_CUSTOMERS.map((c) => `<button type="button" class="chip dec-cust-btn" data-cust="${esc(c)}" style="cursor:pointer;margin:0;font-size:12px;padding:4px 10px;border:1px solid var(--border);background:#f8fafc">${esc(c)}</button>`).join('')}
        </div>
      </div>
      <div class="field" style="margin-bottom:14px">
        <label>Lương lái xe</label>
        <input class="input" id="decisionDriverSalary" value="${esc(b.driverSalary || '')}" autocomplete="off" />
      </div>` : ''}
      <div class="field">
        <label>${isCancel ? 'Lý do hủy / Ghi chú điều phối' : 'Ghi chú nội bộ dành cho điều phối'}</label>
        <textarea class="textarea" id="decisionNote" placeholder="${isCancel ? 'Nhập lý do hủy Booking (nếu có)...' : 'vd: Đã xác nhận slot kho, phân luồng cổng B2...'}">${esc(b.adminNotes || '')}</textarea>
      </div>
      <div class="error-text" id="decisionErr" hidden style="margin:8px 0 0"></div>`,
    foot: `
      <button class="btn" data-close>Đóng</button>
      <button class="btn ${isCancel ? 'btn-danger' : 'btn-primary'}" id="confirmDecisionBtn">
        ${ic(isCancel ? 'ban' : 'checkSimple', 15)} ${isCancel ? 'Xác nhận Hủy Booking' : 'Xác nhận Booking'}
      </button>`,
  });

  $$('#modal-root .dec-cust-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = $('#decisionCustomer');
      if (inp) inp.value = btn.dataset.cust || '';
    });
  });

  $('#confirmDecisionBtn').addEventListener('click', async (e) => {
    const note = $('#decisionNote').value.trim();
    const custVal = !isCancel ? ($('#decisionCustomer')?.value || '').trim() : undefined;
    const salaryVal = !isCancel ? ($('#decisionDriverSalary')?.value || '').trim() : undefined;
    if (!isCancel && !custVal) {
      const err = $('#decisionErr');
      err.textContent = 'Vui lòng chọn hoặc nhập Khách hàng (vd: GHN concung, GHN, Giáp Ánh Dương).';
      err.hidden = false;
      $('#decisionCustomer')?.focus();
      return;
    }
    e.target.disabled = true;
    closeModal();
    await changeStatus(b.id, targetStatus, {
      customer: custVal,
      driverSalary: salaryVal,
      notes: note || (isCancel ? 'Đã hủy Booking' : `Điều phối xác nhận Booking (${custVal})`),
      adminNotes: note,
    });
  });
}

/* ---------------- Form Tạo / Chỉnh sửa Booking (Đã bỏ Người liên hệ & SĐT liên hệ) ---------------- */
function openBookingForm(id) {
  const admin = isAdmin();
  const existing = id ? state.bookings.find((b) => b.id === id) : null;
  if (existing && !canEditBooking(existing)) {
    toast('Booking này đã qua bước xác nhận, bạn không thể chỉnh sửa thông tin.', 'warn');
    return;
  }

  const userScope = admin ? 'admin' : String(state.user.providerId || state.user.id || 'ncc').replace(/[^a-zA-Z0-9_-]/g, '');
  const draftKey = `${LS.draft}_${userScope}`;
  const savedDraft = !existing ? store.get(draftKey, null) : null;
  const defaultProvider = admin
    ? (nccAccounts().find((a) => a.active) || state.user)
    : state.user;

  const autoCode = existing ? existing.code : nextCode();
  const createdDisplay = existing ? fmtDateTime(existing.createdAt) : fmtDateTime(new Date().toISOString());

  // Gợi ý nhập liệu được phân quyền chặt:
  // - Admin thấy hết tất cả dữ liệu do mọi Nhà cung cấp đã nhập (+ 3 khách hàng mặc định)
  // - Nhà cung cấp chỉ thấy dữ liệu (Khách hàng, Tuyến đường, Hàng hóa, Số lượng, Tài xế, SĐT, Biển số) do chính mình tạo
  const scopedList = visibleBookings();
  const uniqVals = (fn) => [...new Set(scopedList.map(fn).map((v) => String(v || '').trim()).filter(Boolean))].slice(0, 60);
  const routeSuggestions = uniqVals((x) => x.route);
  const cargoSuggestions = uniqVals((x) => x.cargoType);
  const quantitySuggestions = uniqVals((x) => x.quantity);
  const driverNameSuggestions = uniqVals((x) => x.driverName);
  const driverPhoneSuggestions = uniqVals((x) => x.driverPhone);
  const plateSuggestions = uniqVals((x) => x.plate);
  const PRESET_CUSTOMERS = ['GHN concung', 'GHN', 'Giáp Ánh Dương'];
  const ownCustomerSuggestions = uniqVals((x) => displayCustomerForRole(x.customer));
  const customerSuggestions = admin
    ? [...new Set([...PRESET_CUSTOMERS, ...ownCustomerSuggestions])]
    : ownCustomerSuggestions;

  const b = existing ? { ...existing, customer: displayCustomerForRole(existing.customer) } : {
    providerId: savedDraft?.providerId || defaultProvider?.providerId || state.user.providerId,
    customer: savedDraft?.customer || '',
    pickupDate: savedDraft?.pickupDate || addDays(0),
    pickupTime: savedDraft?.pickupTime || '08:00',
    route: savedDraft?.route || '',
    vehicleType: VEHICLES.includes(savedDraft?.vehicleType) ? savedDraft.vehicleType : 'Xe tải 1T9',
    cargoType: savedDraft?.cargoType || '',
    quantity: savedDraft?.quantity || '',
    price: savedDraft?.price || '',
    driverSalary: admin ? (savedDraft?.driverSalary || '') : '',
    requirements: savedDraft?.requirements || [],
    notes: savedDraft?.notes || '',
    adminNotes: '',
    driverName: savedDraft?.driverName || '',
    driverPhone: savedDraft?.driverPhone || '',
    plate: savedDraft?.plate || '',
    status: 'new',
  };

  const nccOpts = nccAccounts().filter((a) => a.active || a.providerId === b.providerId)
    .map((a) => `<option value="${esc(a.providerId)}" ${b.providerId === a.providerId ? 'selected' : ''}>${esc(a.name)} (${esc(a.providerId)})</option>`).join('');

  openModal({
    title: existing ? `Chỉnh sửa Booking ${esc(existing.code)}` : 'Tạo Booking Vận tải mới',
    subtitle: existing
      ? `Ngày tạo: ${createdDisplay} • Trạng thái hiện tại: ${STATUS[existing.status]?.label}`
      : 'Điền thông tin chuyến vận chuyển. Các trường có dấu * là bắt buộc.',
    size: 'lg',
    body: `
      ${savedDraft && !existing ? `
      <div class="alert info" id="draftBanner" style="margin-bottom:14px;justify-content:space-between;align-items:center">
        <span>📝 Đã tự động khôi phục bản nháp Booking chưa gửi của bạn.</span>
        <button type="button" class="btn btn-sm" id="clearDraftBtn">Xóa nháp</button>
      </div>` : ''}
      <form id="bookingForm" class="grid" novalidate autocomplete="off">
        <datalist id="dl-times24">${TIMES_24H.map((t) => `<option value="${t}"></option>`).join('')}</datalist>
        <datalist id="dl-customers">${customerSuggestions.map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>
        <datalist id="dl-routes">${routeSuggestions.map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>
        <datalist id="dl-cargoTypes">${cargoSuggestions.map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>
        <datalist id="dl-quantities">${quantitySuggestions.map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>
        <datalist id="dl-driverNames">${driverNameSuggestions.map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>
        <datalist id="dl-driverPhones">${driverPhoneSuggestions.map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>
        <datalist id="dl-plates">${plateSuggestions.map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>

        <div class="section-title">1. Thông tin Nhà cung cấp & Khách hàng</div>
        <div class="grid g4">
          <div class="field">
            <label>Mã Booking (Tự động)</label>
            <input class="input" value="${esc(autoCode)}" disabled style="font-family:var(--mono);font-weight:700;color:var(--primary);background:#f8fafc" />
          </div>
          <div class="field">
            <label>Ngày tạo Booking</label>
            <input class="input" value="${esc(createdDisplay)}" disabled style="background:#f8fafc" />
          </div>
          ${admin ? `
          <div class="field">
            <label>Tên Nhà cung cấp <span class="req">*</span></label>
            <select class="select" name="providerId" data-field="providerId" id="formProviderSelect" required>${nccOpts}</select>
          </div>` : `
          <div class="field">
            <label>Tên Nhà cung cấp</label>
            <input class="input" value="${esc(state.user.name)} (${esc(state.user.providerId)})" disabled style="background:#f8fafc;font-weight:600" />
          </div>`}
          <div class="field">
            <label>Khách hàng</label>
            <input class="input" name="f_${esc(userScope)}_customer" data-field="customer" list="dl-customers" autocomplete="off" value="${esc(b.customer)}" placeholder="${admin ? 'Chọn hoặc nhập khách hàng...' : 'Nhập tên khách hàng...'}" />
            ${admin ? `
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">
              ${PRESET_CUSTOMERS.map((c) => `<button type="button" class="chip cust-preset-btn" data-cust="${esc(c)}" style="cursor:pointer;margin:0;font-size:11px;padding:2px 8px;border:1px solid var(--border);background:#f8fafc">${esc(c)}</button>`).join('')}
            </div>` : ''}
          </div>
        </div>

        <div class="section-title">2. Thời gian & Tuyến đường Vận chuyển</div>
        <div class="grid g4">
          <div class="field">
            <label>Ngày vận chuyển <span class="req">*</span></label>
            <input class="input" type="date" name="pickupDate" data-field="pickupDate" value="${esc(b.pickupDate)}" required />
          </div>
          <div class="field">
            <label>Giờ vận chuyển (24h) <span class="req">*</span></label>
            <input class="input" type="text" name="pickupTime" data-field="pickupTime" list="dl-times24" value="${esc(normalizeTime24Local(b.pickupTime) || '08:00')}" placeholder="HH:mm (vd: 08:00, 14:30)" maxlength="5" inputmode="numeric" autocomplete="off" style="font-family:var(--mono);font-weight:600" required />
          </div>
          <div class="field ${admin ? '' : 'span2'}">
            <label>Tuyến đường <span class="req">*</span></label>
            <input class="input" name="f_${esc(userScope)}_route" data-field="route" list="dl-routes" autocomplete="off" value="${esc(b.route)}" placeholder="vd: Kho Gia Lâm, Hà Nội → KCN Yên Phong, Bắc Ninh" required />
          </div>
          ${admin ? `
          <div class="field">
            <label>Trạng thái Booking</label>
            <select class="select" name="status" data-field="status">
              ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
          </div>` : ''}
        </div>

        <div class="section-title">3. Phương tiện, Hàng hóa & Chi phí</div>
        <div class="grid g4">
          <div class="field">
            <label>Loại phương tiện <span class="req">*</span></label>
            <select class="select" name="vehicleType" data-field="vehicleType" required>
              ${VEHICLES.map((v) => `<option value="${esc(v)}" ${b.vehicleType === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Loại hàng hóa</label>
            <input class="input" name="f_${esc(userScope)}_cargoType" data-field="cargoType" list="dl-cargoTypes" autocomplete="off" value="${esc(b.cargoType)}" placeholder="Không bắt buộc (vd: Vải, FMCG...)" />
          </div>
          <div class="field">
            <label>Số lượng / Khối lượng</label>
            <input class="input" name="f_${esc(userScope)}_quantity" data-field="quantity" list="dl-quantities" autocomplete="off" value="${esc(b.quantity)}" placeholder="Không bắt buộc (vd: 4.5 tấn)" />
          </div>
          <div class="field">
            <label>Giá cước / Chi phí</label>
            <input class="input" name="f_${esc(userScope)}_price" data-field="price" autocomplete="off" value="${esc(b.price)}" />
          </div>
        </div>

        <div class="section-title">4. Phương tiện thực tế & Ghi chú</div>
        <div class="grid ${admin ? 'g4' : 'g3'}">
          <div class="field"><label>Tên tài xế <span class="req">*</span></label><input class="input" name="f_${esc(userScope)}_driverName" data-field="driverName" list="dl-driverNames" autocomplete="off" value="${esc(b.driverName)}" placeholder="vd: Nguyễn Văn Hùng" required /></div>
          <div class="field"><label>SĐT tài xế <span class="req">*</span></label><input class="input" name="f_${esc(userScope)}_driverPhone" data-field="driverPhone" list="dl-driverPhones" autocomplete="off" value="${esc(b.driverPhone)}" placeholder="vd: 0987654321" inputmode="tel" required /></div>
          <div class="field"><label>Biển số xe <span class="req">*</span></label><input class="input" name="f_${esc(userScope)}_plate" data-field="plate" list="dl-plates" autocomplete="off" value="${esc(b.plate)}" placeholder="vd: 29H-456.78" style="text-transform:uppercase" required /></div>
          ${admin ? `<div class="field"><label>Lương lái xe</label><input class="input" name="f_${esc(userScope)}_driverSalary" data-field="driverSalary" autocomplete="off" value="${esc(b.driverSalary)}" /></div>` : ''}
        </div>

        <div class="field">
          <label>Yêu cầu vận chuyển đi kèm</label>
          <div class="req-options">
            ${REQUIREMENTS.map((r) => `<label class="req-opt"><input type="checkbox" name="requirements" value="${esc(r)}" ${(b.requirements || []).includes(r) ? 'checked' : ''}/><span>${esc(r)}</span></label>`).join('')}
          </div>
        </div>

        <div class="grid ${admin ? 'g2' : ''}">
          <div class="field">
            <label>Ghi chú của Nhà cung cấp</label>
            <textarea class="textarea" name="notes" data-field="notes" placeholder="Hướng dẫn thủ tục vào kho, thời gian chờ, thông tin liên hệ tại kho...">${esc(b.notes)}</textarea>
          </div>
          ${admin ? `
          <div class="field">
            <label>Ghi chú nội bộ dành cho Điều phối (Admin Notes)</label>
            <textarea class="textarea" name="adminNotes" data-field="adminNotes" placeholder="Ghi chú điều phối, hướng dẫn cổng kho, lý do duyệt/hủy...">${esc(b.adminNotes)}</textarea>
          </div>` : ''}
        </div>

        <div class="error-text" id="formError" hidden style="margin:0"></div>
      </form>`,
    foot: `
      <button class="btn" data-close>Hủy bỏ</button>
      <button class="btn btn-primary" id="saveBookingBtn">${ic('checkSimple', 15)} ${existing ? 'Lưu cập nhật Booking' : 'Xác nhận Tạo Booking'}</button>`,
  });

  const formEl = $('#bookingForm');
  const getVal = (field) => {
    const el = formEl.querySelector(`[data-field="${field}"]`);
    return el ? String(el.value || '') : '';
  };

  const timeInp = formEl.querySelector('[data-field="pickupTime"]');
  if (timeInp) {
    timeInp.addEventListener('blur', () => {
      const formatted = normalizeTime24Local(timeInp.value);
      if (formatted) timeInp.value = formatted;
    });
  }

  $$('#bookingForm .cust-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const custInp = formEl.querySelector('[data-field="customer"]');
      if (custInp) {
        custInp.value = btn.dataset.cust || '';
        custInp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
  });

  if (!existing) {
    formEl.addEventListener('input', () => {
      const fd = new FormData(formEl);
      store.set(draftKey, {
        providerId: admin ? getVal('providerId') : state.user.providerId,
        customer: getVal('customer'),
        pickupDate: getVal('pickupDate'),
        pickupTime: getVal('pickupTime'),
        route: getVal('route'),
        vehicleType: getVal('vehicleType'),
        cargoType: getVal('cargoType'),
        quantity: getVal('quantity'),
        price: getVal('price'),
        driverSalary: admin ? getVal('driverSalary') : '',
        requirements: fd.getAll('requirements'),
        notes: getVal('notes'),
        driverName: getVal('driverName'),
        driverPhone: getVal('driverPhone'),
        plate: getVal('plate'),
      });
    });
    const clearBtn = $('#clearDraftBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        store.del(draftKey);
        closeModal();
        openBookingForm();
        toast('Đã xóa bản nháp', 'info');
      });
    }
  }

  let isSubmitting = false;
  $('#saveBookingBtn').addEventListener('click', async () => {
    if (isSubmitting) return;
    const fd = new FormData(formEl);
    const chosenPid = admin ? getVal('providerId') : state.user.providerId;
    const provObj = findProvider(chosenPid) || state.user;
    const routeText = getVal('route').trim();
    const routeParts = routeText.split(/\s*(?:→|->| - )\s*/);
    const pLoc = routeParts[0] || routeText;
    const dLoc = routeParts.length > 1 ? routeParts.slice(1).join(' → ') : routeText;

    const data = {
      providerId: chosenPid,
      customer: getVal('customer').trim(),
      contactName: provObj?.contactName || provObj?.name || '',
      phone: provObj?.phone || '',
      pickupDate: getVal('pickupDate'),
      pickupTime: normalizeTime24Local(getVal('pickupTime')),
      route: routeText,
      pickupLocation: pLoc,
      deliveryLocation: dLoc,
      vehicleType: getVal('vehicleType'),
      cargoType: getVal('cargoType').trim(),
      quantity: getVal('quantity').trim(),
      price: getVal('price').trim(),
      driverSalary: admin ? getVal('driverSalary').trim() : (existing?.driverSalary || ''),
      requirements: fd.getAll('requirements'),
      notes: getVal('notes').trim(),
      adminNotes: admin ? getVal('adminNotes').trim() : (existing?.adminNotes || ''),
      driverName: getVal('driverName').trim(),
      driverPhone: getVal('driverPhone').trim(),
      plate: getVal('plate').trim().toUpperCase(),
    };

    const showFormError = (msg, fieldName) => {
      const el = $('#formError');
      el.textContent = msg;
      el.hidden = false;
      $$('#bookingForm .invalid').forEach((x) => x.classList.remove('invalid'));
      if (fieldName) {
        const inp = $(`#bookingForm [data-field="${fieldName}"]`) || $(`#bookingForm [name="${fieldName}"]`);
        if (inp) { inp.classList.add('invalid'); inp.focus(); }
      }
    };

    if (!data.providerId) return showFormError('Vui lòng chọn Nhà cung cấp.', 'providerId');
    if (admin && ['confirmed', 'in_transit', 'completed'].includes(getVal('status')) && !data.customer) {
      return showFormError('Vui lòng chọn hoặc nhập Khách hàng khi xác nhận chuyến.', 'customer');
    }
    if (!data.pickupDate) return showFormError('Vui lòng chọn Ngày vận chuyển.', 'pickupDate');
    if (!data.pickupTime) return showFormError('Vui lòng nhập Giờ vận chuyển (24h).', 'pickupTime');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(data.pickupTime)) {
      return showFormError('Giờ vận chuyển phải theo định dạng 24h (00:00 – 23:59), ví dụ: 08:00 hoặc 14:30.', 'pickupTime');
    }
    if (!data.route) return showFormError('Vui lòng nhập Tuyến đường vận chuyển.', 'route');
    if (!data.vehicleType) return showFormError('Vui lòng chọn Loại phương tiện.', 'vehicleType');
    if (!data.driverName) return showFormError('Vui lòng nhập Tên tài xế.', 'driverName');
    if (!data.driverPhone) return showFormError('Vui lòng nhập Số điện thoại tài xế.', 'driverPhone');
    if (!/^[0-9+\s().-]{8,16}$/.test(data.driverPhone)) {
      return showFormError('Số điện thoại tài xế không hợp lệ.', 'driverPhone');
    }
    if (!data.plate) return showFormError('Vui lòng nhập Biển số xe.', 'plate');

    const submitHash = JSON.stringify([existing?.id || 'NEW', data.providerId, data.pickupDate, data.pickupTime, data.route, data.plate]);
    if (!existing && state.lastSubmitHash === submitHash && (Date.now() - state.lastSubmitTime) < 12000) {
      return showFormError('Booking này vừa được gửi. Hệ thống đã chặn thao tác gửi trùng.');
    }

    isSubmitting = true;
    const btn = $('#saveBookingBtn');
    btn.disabled = true;
    btn.textContent = 'Đang lưu Booking...';

    try {
      const idempotencyKey = uid('idem_');
      if (existing) {
        const prevStatus = existing.status;
        const nextStatus = (admin && getVal('status')) ? getVal('status') : existing.status;
        const updated = { ...existing, ...data, status: nextStatus };
        addHistory(updated, prevStatus, nextStatus, 'Cập nhật thông tin Booking');
        await saveBooking(updated, idempotencyKey);
        toast(`Đã cập nhật Booking ${updated.code} thành công!`, 'success');
      } else {
        const initStatus = (admin && getVal('status')) ? getVal('status') : 'new';
        const nb = {
          id: uid('bk_'),
          code: autoCode,
          ...data,
          status: initStatus,
          source: admin ? 'internal' : 'ncc',
          createdBy: state.user.username,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          history: [],
        };
        addHistory(nb, '', initStatus, admin ? 'Admin tạo Booking mới' : 'Nhà cung cấp tạo Booking mới');
        await saveBooking(nb, idempotencyKey, true);
        state.lastSubmitHash = submitHash;
        state.lastSubmitTime = Date.now();
        store.del(draftKey);
        toast(`Tạo Booking ${nb.code} thành công!`, 'success');
      }
      closeModal();
      render();
    } catch (err) {
      isSubmitting = false;
      btn.disabled = false;
      btn.innerHTML = `${ic('checkSimple', 15)} ${existing ? 'Lưu cập nhật Booking' : 'Xác nhận Tạo Booking'}`;
      showFormError(err.message || 'Có lỗi xảy ra khi lưu Booking.');
    }
  });
}

/* ---------------- Xem chi tiết Booking & Lịch sử trạng thái ---------------- */
function openBookingDetail(id) {
  const b = state.bookings.find((x) => x.id === id || x.code === id);
  if (!b || !isOwnedByCurrentUser(b)) return;
  const admin = isAdmin();
  const canEdit = canEditBooking(b);
  const canCancel = canCancelBooking(b);
  const item = (k, v) => `<div class="detail-item"><div class="k">${k}</div><div class="v">${v || '<span class="muted">—</span>'}</div></div>`;
  const providerPhone = accPhone(b.providerId, b.phone);

  openModal({
    title: `Chi tiết Booking <span class="code" style="font-size:15px">${esc(b.code)}</span>`,
    subtitle: `${esc(accName(b.providerId, b.providerName))} (${esc(accCode(b.providerId))}) • Tạo lúc ${fmtDateTime(b.createdAt)}`,
    size: 'lg',
    body: `
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:16px">
        <span class="status st-${esc(b.status)}">${esc(STATUS[b.status]?.label)}</span>
        <span class="tag" style="padding:4px 10px">Nguồn: ${b.source === 'internal' ? 'Ban Điều Phối tạo' : 'Nhà cung cấp tạo'}</span>
        ${b.price ? `<span class="price-tag" style="margin:0;padding:4px 10px">Chi phí: ${esc(fmtPrice(b.price))}</span>` : ''}
        ${admin && b.driverSalary ? `<span class="price-tag" style="margin:0;padding:4px 10px;background:#ecfdf5;color:var(--green);border-color:#a7f3d0">Lương lái xe: ${esc(fmtPrice(b.driverSalary))}</span>` : ''}
      </div>

      <div class="detail-grid">
        ${item('Mã Booking', `<span class="code">${esc(b.code)}</span>`)}
        ${item('Nhà cung cấp', `${esc(accName(b.providerId, b.providerName))} (${esc(accCode(b.providerId))})`)}
        ${displayCustomerForRole(b.customer) || admin ? item('Khách hàng', esc(displayCustomerForRole(b.customer))) : ''}
        ${item('SĐT Nhà cung cấp', renderPhoneHtml(providerPhone))}
        ${item('Ngày & Giờ vận chuyển', `${fmtDate(b.pickupDate)} lúc ${esc(b.pickupTime)}`)}
        ${item('Tuyến đường', `🛣️ ${esc(b.route)}`)}
        ${item('Trọng tải xe', esc(b.vehicleType))}
        ${item('Loại hàng hóa', esc(b.cargoType))}
        ${item('Số lượng / Khối lượng', esc(b.quantity))}
        ${item('Tên tài & SĐT', b.driverName ? `<div>${esc(b.driverName)}</div>${renderPhoneHtml(b.driverPhone)}` : '')}
        ${item('Biển số xe', b.plate ? `<span class="plate">${esc(b.plate)}</span>` : '')}
        ${admin ? item('Lương lái xe', esc(fmtPrice(b.driverSalary))) : ''}
        ${item('Cập nhật lần cuối', fmtDateTime(b.updatedAt))}
      </div>

      <div class="section-title" style="margin:18px 0 10px">Yêu cầu & Ghi chú vận chuyển</div>
      <div>${(b.requirements || []).map((r) => `<span class="chip">${esc(r)}</span>`).join('') || '<span class="muted">Không có yêu cầu đặc biệt</span>'}</div>
      ${b.notes ? `<div class="note-box" style="margin-top:10px"><b>📝 Ghi chú Nhà cung cấp:</b><br/>${esc(b.notes)}</div>` : ''}
      ${b.adminNotes ? `<div class="admin-note-box" style="margin-top:10px"><b>📌 Ghi chú Điều phối (Admin Notes):</b><br/>${esc(b.adminNotes)}</div>` : ''}

      <div class="section-title" style="margin:18px 0 12px">Lịch sử trạng thái & xử lý</div>
      <ul class="timeline">
        ${[...(b.history || [])].reverse().map((h) => `
          <li>
            <b>${esc(h.action || `${h.previousStatus ? h.previousStatus + ' → ' : ''}${h.newStatus || ''}`)}</b>
            ${h.notes && !(h.action || '').includes(h.notes) ? `<div style="color:var(--text-2);margin-top:2px">${esc(h.notes)}</div>` : ''}
            <div class="t">Cập nhật bởi: <b>${esc(h.by || h.updatedBy || 'Hệ thống')}</b> • ${fmtDateTime(h.at || h.timestamp)}</div>
          </li>`).join('') || '<li>Chưa có lịch sử ghi nhận</li>'}
      </ul>`,
    foot: `
      ${admin ? `<button class="btn" data-copy-dispatch="${esc(b.id)}">${ic('copy', 15)} Copy TT xe (Zalo)</button>` : ''}
      ${admin && b.status === 'new' ? `
        <button class="btn btn-primary" data-approve="${esc(b.id)}">${ic('checkSimple', 15)} Xác nhận Booking</button>
      ` : ''}
      ${(admin || isOwnedByCurrentUser(b)) && b.status === 'confirmed' ? `<button class="btn btn-primary" data-quick="${esc(b.id)}" data-to="in_transit">${ic('truck', 15)} Bắt đầu vận chuyển</button>` : ''}
      ${(admin || isOwnedByCurrentUser(b)) && b.status === 'in_transit' ? `<button class="btn btn-green" data-quick="${esc(b.id)}" data-to="completed">${ic('checkSimple', 15)} Xác nhận Hoàn thành</button>` : ''}
      ${canEdit ? `<button class="btn" data-edit="${esc(b.id)}">${ic('edit', 15)} Chỉnh sửa</button>` : ''}
      ${canCancel ? `<button class="btn btn-danger" data-cancel="${esc(b.id)}">${ic('ban', 15)} Hủy Booking</button>` : ''}
      <button class="btn" data-close>Đóng</button>`,
  });
}

/* ============================================================================
   MODALS QUẢN LÝ NHÀ CUNG CẤP (Admin chỉnh sửa cả Tài khoản Username & Mật khẩu)
   ============================================================================ */
function nextProviderCode() {
  const max = nccAccounts().reduce((m, a) => {
    const match = String(a.providerId || '').match(/^NCC-(\d+)$/i);
    return match ? Math.max(m, parseInt(match[1], 10) || 0) : m;
  }, 0);
  return `NCC-${pad3(max + 1)}`;
}

function openAccountForm(id) {
  const ex = id ? state.accounts.find((a) => a.id === id || a.providerId === id) : null;
  const pCode = ex ? ex.providerId : nextProviderCode();
  openModal({
    title: ex ? `Chỉnh sửa Nhà cung cấp – ${esc(ex.name)}` : 'Thêm Nhà cung cấp & Tạo tài khoản',
    subtitle: ex ? `Mã NCC: ${esc(ex.providerId)} • Admin có thể sửa trực tiếp thông tin, Tài khoản (Username) và Mật khẩu` : 'Tạo hồ sơ Nhà cung cấp mới và cấp tài khoản đăng nhập',
    body: `<form id="accForm" class="grid">
      <div class="section-title">1. Thông tin Nhà cung cấp</div>
      <div class="grid g3">
        <div class="field">
          <label>Mã Nhà cung cấp (Provider ID)</label>
          <input class="input" name="providerId" value="${esc(pCode)}" ${ex ? 'disabled' : ''} style="font-family:var(--mono);font-weight:700" />
        </div>
        <div class="field span2">
          <label>Tên Nhà cung cấp (Provider Name) <span class="req">*</span></label>
          <input class="input" name="name" value="${esc(ex?.name)}" placeholder="vd: Vận tải Hoàng Long" required />
        </div>
      </div>
      <div class="grid g2">
        <div class="field">
          <label>Tên công ty pháp nhân (Company)</label>
          <input class="input" name="company" value="${esc(ex?.company)}" placeholder="vd: Công ty TNHH Vận tải Hoàng Long" />
        </div>
        <div class="field">
          <label>Số điện thoại <span class="req">*</span></label>
          <input class="input" name="phone" value="${esc(ex?.phone)}" placeholder="vd: 0912 345 678" required />
        </div>
      </div>
      <div class="field">
        <label>Email đăng nhập / Liên hệ</label>
        <input class="input" name="email" type="email" value="${esc(ex?.email)}" placeholder="vd: hoanglong@vantai.vn" />
      </div>

      <div class="section-title">2. Tài khoản & Mật khẩu đăng nhập</div>
      <div class="grid g2">
        <div class="field">
          <label>Tài khoản đăng nhập (Username) <span class="req">*</span></label>
          <input class="input" name="username" value="${esc(ex?.username)}" placeholder="vd: ncc_hoanglong" required />
          <div class="hint">3–30 ký tự (chữ thường, số, dấu chấm hoặc gạch dưới).</div>
        </div>
        <div class="field">
          <label>${ex ? 'Mật khẩu đăng nhập' : 'Mật khẩu khởi tạo *'}</label>
          <input class="input" name="password" id="accPwInput" value="${esc(ex ? (ex.plainPassword || '') : '')}" placeholder="${ex ? 'Nhập mật khẩu để lưu/đổi (tối thiểu 6 ký tự)...' : 'Nhập mật khẩu (tối thiểu 6 ký tự)'}" ${ex ? '' : 'required'} autocomplete="off" />
          <div class="hint">${ex ? 'Mật khẩu hiện tại của NCC hiển thị trực tiếp ở đây. Sửa và bấm Lưu thay đổi để cập nhật.' : 'Nhập mật khẩu cấp cho Nhà cung cấp (tối thiểu 6 ký tự).'}</div>
        </div>
      </div>
      <div class="error-text" id="accError" hidden style="margin:0"></div>
    </form>`,
    foot: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="saveAcc">${ic('checkSimple', 15)} ${ex ? 'Lưu thay đổi' : 'Tạo Nhà cung cấp'}</button>`,
  });

  $('#saveAcc').addEventListener('click', async (e) => {
    const fd = new FormData($('#accForm'));
    const name = (fd.get('name') || '').trim();
    const company = (fd.get('company') || name).trim();
    const phone = (fd.get('phone') || '').trim();
    const email = (fd.get('email') || '').trim();
    const username = (fd.get('username') || '').trim().toLowerCase();
    const password = (fd.get('password') || '').trim();
    const providerId = ex ? ex.providerId : ((fd.get('providerId') || pCode).trim().toUpperCase());

    const showErr = (m) => { const el = $('#accError'); el.textContent = m; el.hidden = false; };
    if (!name) return showErr('Vui lòng nhập Tên nhà cung cấp.');
    if (!phone || !/^[0-9+\s().-]{8,16}$/.test(phone)) return showErr('Số điện thoại không hợp lệ.');
    if (!/^[a-z0-9_.]{3,30}$/.test(username)) {
      return showErr('Tài khoản đăng nhập (Username) phải từ 3–30 ký tự: chữ thường, số, dấu _ hoặc .');
    }

    const duplicateUser = state.accounts.find((a) =>
      a.username.toLowerCase() === username && (!ex || (a.id !== ex.id && a.providerId !== ex.providerId))
    );
    if (duplicateUser) return showErr(`Tài khoản "${username}" đã được sử dụng cho đơn vị khác.`);

    const duplicateEmail = email ? state.accounts.find((a) =>
      a.email && a.email.toLowerCase() === email.toLowerCase() && (!ex || (a.id !== ex.id && a.providerId !== ex.providerId))
    ) : null;
    if (duplicateEmail) return showErr(`Email "${email}" đã được sử dụng cho tài khoản khác.`);

    if (!ex && password.length < 6) return showErr('Mật khẩu khởi tạo tối thiểu 6 ký tự.');
    if (ex && password && password.length < 6) return showErr('Mật khẩu mới tối thiểu 6 ký tự.');

    e.target.disabled = true;
    const acc = {
      ...(ex || { id: `USR-${providerId}`, providerId, role: 'ncc', active: true, accountStatus: 'ACTIVE', createdAt: new Date().toISOString() }),
      name,
      providerName: name,
      company,
      contactName: ex?.contactName || name,
      username,
      phone,
      email,
      updatedAt: new Date().toISOString(),
    };
    const pwChanged = Boolean(password && (!ex || password !== (ex.plainPassword || '')));
    await saveAccount(acc, pwChanged ? password : undefined);
    closeModal();
    toast(
      ex
        ? `Đã cập nhật Nhà cung cấp ${acc.name} (@${username}${pwChanged ? ' • Đã đổi mật khẩu' : ''})`
        : `Đã tạo NCC ${acc.name} (@${username} • MK: ${password})`,
      'success'
    );
    render();
  });
}

function openResetPassword(id) {
  const a = state.accounts.find((x) => x.id === id || x.providerId === id);
  if (!a) return;
  openModal({
    title: 'Đổi Tài khoản & Mật khẩu NCC', subtitle: `${esc(a.name)} (${esc(a.providerId)})`, size: 'sm',
    body: `
      <div class="grid">
        <div class="field">
          <label>Tài khoản đăng nhập (Username) <span class="req">*</span></label>
          <input class="input" id="resetUsername" value="${esc(a.username)}" />
        </div>
        <div class="field">
          <label>Mật khẩu đăng nhập <span class="req">*</span></label>
          <input class="input" id="newPw" value="${esc(a.plainPassword || '')}" placeholder="Nhập mật khẩu (tối thiểu 6 ký tự)" autocomplete="off" />
          <div class="hint">Mật khẩu hiện trực tiếp để tránh nhầm lẫn. Sửa rồi bấm Lưu.</div>
        </div>
      </div>
      <div class="error-text" id="rpErr" hidden style="margin:8px 0 0"></div>`,
    foot: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="doReset">Lưu Tài khoản & Mật khẩu</button>`,
  });
  $('#doReset').addEventListener('click', async () => {
    const newU = $('#resetUsername').value.trim().toLowerCase();
    const v = $('#newPw').value.trim();
    if (!/^[a-z0-9_.]{3,30}$/.test(newU)) {
      $('#rpErr').textContent = 'Username phải từ 3–30 ký tự (chữ thường, số, _, .)';
      $('#rpErr').hidden = false;
      return;
    }
    const dup = state.accounts.find((x) => x.username.toLowerCase() === newU && x.id !== a.id && x.providerId !== a.providerId);
    if (dup) {
      $('#rpErr').textContent = 'Username này đã tồn tại.';
      $('#rpErr').hidden = false;
      return;
    }
    if (v.length < 6) { $('#rpErr').textContent = 'Mật khẩu tối thiểu 6 ký tự'; $('#rpErr').hidden = false; return; }
    await saveAccount({ ...a, username: newU, updatedAt: new Date().toISOString() }, v);
    closeModal();
    toast(`Đã cập nhật Tài khoản (@${newU}) & Mật khẩu mới cho ${a.name}`, 'success');
    render();
  });
}

function openChangePassword() {
  openModal({
    title: 'Đổi mật khẩu tài khoản', subtitle: `@${esc(state.user.username)} (${esc(state.user.name)})`, size: 'sm',
    body: `<form id="cpForm" class="grid">
      <div class="field"><label>Mật khẩu hiện tại</label><input class="input" type="password" name="cur" autocomplete="current-password" /></div>
      <div class="field"><label>Mật khẩu mới</label><input class="input" type="password" name="pw" autocomplete="new-password" /></div>
      <div class="field"><label>Nhập lại mật khẩu mới</label><input class="input" type="password" name="pw2" autocomplete="new-password" /></div>
      <div class="error-text" id="cpErr" hidden style="margin:0"></div></form>`,
    foot: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="doCp">Cập nhật mật khẩu</button>`,
  });
  $('#doCp').addEventListener('click', async () => {
    const fd = new FormData($('#cpForm'));
    const cur = String(fd.get('cur') || '');
    const pw = String(fd.get('pw') || '');
    const pw2 = String(fd.get('pw2') || '');
    if (pw.length < 6) { $('#cpErr').textContent = 'Mật khẩu mới tối thiểu 6 ký tự'; $('#cpErr').hidden = false; return; }
    if (pw !== pw2) { $('#cpErr').textContent = 'Mật khẩu nhập lại không khớp'; $('#cpErr').hidden = false; return; }

    if (Sheet.isOn() && state.token) {
      try {
        await Sheet.call('changeOwnPassword', { currentPassword: cur, newPassword: pw });
        await saveAccount(state.user, pw);
        closeModal();
        toast('Đổi mật khẩu thành công', 'success');
        return;
      } catch (e) {
        $('#cpErr').textContent = e.message;
        $('#cpErr').hidden = false;
        return;
      }
    }
    if (!verifyPasswordLocal(cur, state.user.passwordHash || state.user.password)) {
      $('#cpErr').textContent = 'Mật khẩu hiện tại không đúng';
      $('#cpErr').hidden = false;
      return;
    }
    await saveAccount(state.user, pw);
    closeModal();
    toast('Đổi mật khẩu thành công', 'success');
  });
}

/* ============================================================================
   MODAL CẤU HÌNH GOOGLE SHEETS & TÊN MIỀN RIÊNG (Chỉ dành cho Admin)
   ============================================================================ */
async function ensureDeployBundles() {
  try {
    if (!window.APPS_SCRIPT_CODE || window.APPS_SCRIPT_CODE.indexOf('official-gas-v3') < 0) {
      const r = await fetch('google-apps-script/Code.gs?t=' + Date.now());
      if (r.ok) window.APPS_SCRIPT_CODE = await r.text();
    }
    if (!window.APPS_SCRIPT_INDEX_HTML) {
      const [cssRes, jsRes] = await Promise.all([
        fetch('styles.css?t=' + Date.now()),
        fetch('app.js?t=' + Date.now()),
      ]);
      if (cssRes.ok && jsRes.ok) {
        const [css, js] = await Promise.all([cssRes.text(), jsRes.text()]);
        window.APPS_SCRIPT_INDEX_HTML = `<!DOCTYPE html>\n<html lang="vi">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>NAK Logistics – Hệ thống Quản lý Booking Nhà cung cấp Vận tải</title>\n  <link rel="preconnect" href="https://fonts.googleapis.com" />\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />\n  <style>\n${css}\n  </style>\n</head>\n<body>\n  <div id="app"></div>\n  <div id="modal-root"></div>\n  <div id="toast-root"></div>\n  <script>\n${js}\n  </script>\n</body>\n</html>`;
      }
    }
  } catch {}
}

async function openSheetModal() {
  if (!isAdmin()) return;
  await ensureDeployBundles();
  const cfg = Sheet.cfg();
  const on = Sheet.isOn();
  const isApiBackend = cfg.isVercelSheetsApi || cfg.isBuiltinServer;
  openModal({
    title: `${ic('sheet', 18)} Kết nối Google Sheets API v4 & Cơ sở dữ liệu`,
    subtitle: `Spreadsheet ID: ${TARGET_SPREADSHEET_ID} (BOOKINGS, Giáp Ánh Dương, USERS, BOOKING_HISTORY, AUDIT_LOGS)`,
    size: 'lg',
    body: `
      <div class="alert ok" style="margin-bottom:14px;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div style="display:flex;gap:10px;align-items:flex-start">
          ${ic('check', 18)}
          <div>
            <b>Backend đang kết nối qua ${cfg.isVercelSheetsApi ? 'Google Sheets API v4 (Vercel /api)' : cfg.isBuiltinServer ? 'Server nội bộ (/api)' : IS_GAS_NATIVE ? 'Google Apps Script Native' : 'Endpoint tùy chỉnh'}.</b><br/>
            <span style="font-size:12px">Endpoint: <code>${esc(cfg.url)}</code> • Đồng bộ lần cuối: ${fmtDateTime(cfg.lastSync) || 'Vừa xong'}</span>
          </div>
        </div>
        <a class="btn btn-sm btn-green" href="${TARGET_SPREADSHEET_URL}" target="_blank" rel="noopener">${ic('sheet', 14)} Mở Google Sheet</a>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
        <button class="btn btn-primary" id="testSheetsApiBtn">${ic('cloud', 15)} Kiểm tra & Đồng bộ Cấu trúc Google Sheets</button>
        ${on ? `<button class="btn" id="sheetPull">${ic('download', 15)} Đồng bộ dữ liệu ngay</button>` : ''}
        ${!isApiBackend && on ? `<button class="btn btn-ghost" id="sheetOff" style="color:var(--red)">Chuyển về Backend /api Mặc định</button>` : ''}
      </div>
      <div id="sheetMsg" style="margin-bottom:14px"></div>

      <div class="section-title" style="margin:6px 0 10px">Cấu hình Google Sheets API v4 trên Vercel (Environment Variables)</div>
      <div class="alert info" style="margin-bottom:14px">
        <div style="font-size:12.5px;line-height:1.55">
          1. Trên <b>Google Cloud Console</b>: Bật <b>Google Sheets API</b> → tạo <b>Service Account</b> → tạo Key JSON.<br/>
          2. Mở <a href="${TARGET_SPREADSHEET_URL}" target="_blank" rel="noopener"><b>Google Sheet của bạn</b></a> → bấm <b>Chia sẻ (Share)</b> → thêm Email Service Account với quyền <b>Người chỉnh sửa (Editor)</b>.<br/>
          3. Trên <b>Vercel Project → Settings → Environment Variables</b>, thêm:<br/>
          • <code>GOOGLE_SPREADSHEET_ID</code> = <code>${TARGET_SPREADSHEET_ID}</code><br/>
          • <code>GOOGLE_SERVICE_ACCOUNT_EMAIL</code> = Email của Service Account<br/>
          • <code>GOOGLE_PRIVATE_KEY</code> = Nội dung <code>private_key</code> trong file JSON
        </div>
      </div>

      <div class="field">
        <label>Tùy chọn thay thế: Kết nối qua URL Google Apps Script Web App (.../exec)</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input class="input" id="sheetUrl" style="flex:1" value="${esc(isApiBackend ? '' : cfg.url)}" placeholder="https://script.google.com/macros/s/XXXXXXXX/exec" />
          <button class="btn btn-sm" id="sheetConnect">${ic('cloud', 14)} Kết nối Apps Script</button>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin:16px 0 8px;flex-wrap:wrap;gap:8px">
        <span class="flabel" style="margin:0">Mã nguồn Google Apps Script dự phòng (Code.gs & Index.html)</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-sm" id="copyCode">${ic('copy', 14)} Sao chép Code.gs</button>
          <button class="btn btn-sm" id="copyIndexHtml">${ic('copy', 14)} Sao chép Index.html</button>
        </div>
      </div>
      <div class="code-box">${esc(window.APPS_SCRIPT_CODE || '// Xem file google-apps-script/Code.gs')}</div>`,
    foot: `<button class="btn" data-close>Đóng</button>`,
  });

  const msg = (html, type = 'info') => { $('#sheetMsg').innerHTML = `<div class="alert ${type}">${html}</div>`; };

  $('#testSheetsApiBtn').addEventListener('click', async (e) => {
    e.target.disabled = true;
    msg('Đang kết nối tới Google Sheets API v4 và đồng bộ cấu trúc các trang tính...');
    try {
      const target = cfg.url || '/api';
      const sep = target.includes('?') ? '&' : '?';
      const res = await fetch(`${target}${sep}action=ping&init=1&t=${Date.now()}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Kết nối thất bại');
      if (json.configured === false) {
        msg(`<div><b>Backend /api đã chạy nhưng chưa có Google Service Account!</b><br/>${esc(json.message)}</div>`, 'warn');
      } else {
        msg(`<div><b>Kết nối Google Sheets API thành công!</b><br/>Chế độ: <code>${esc(json.mode)}</code> • Sheets: <code>${esc((json.sheets || []).join(', '))}</code></div>`, 'ok');
        toast('Kết nối & khởi tạo cấu trúc Google Sheets thành công!', 'success');
      }
    } catch (err) {
      msg(`<div><b>Lỗi kết nối:</b> ${esc(err.message)}</div>`, 'warn');
    } finally {
      e.target.disabled = false;
    }
  });

  $('#copyCode').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.APPS_SCRIPT_CODE || '');
      toast('Đã sao chép Code.gs vào bộ nhớ tạm', 'success');
    } catch {
      toast('Hãy mở file google-apps-script/Code.gs để sao chép', 'error');
    }
  });
  $('#copyIndexHtml').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.APPS_SCRIPT_INDEX_HTML || '');
      toast('Đã sao chép Index.html vào bộ nhớ tạm', 'success');
    } catch {
      toast('Hãy mở file google-apps-script/Index.html để sao chép', 'error');
    }
  });
  $('#sheetConnect').addEventListener('click', async (e) => {
    const url = $('#sheetUrl').value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(url)) {
      return msg('URL phải có định dạng https://script.google.com/macros/s/.../exec', 'warn');
    }
    e.target.disabled = true;
    msg('Đang kiểm tra kết nối tới Google Apps Script...');
    try {
      await Sheet.get(url, 'ping');
      Sheet.save({ url, connected: true, lastSync: new Date().toISOString() });
      toast('Kết nối Google Apps Script thành công!', 'success');
      closeModal();
      render();
    } catch (err) {
      e.target.disabled = false;
      msg(`<div><b>Không thể kết nối:</b> ${esc(err.message)}</div>`, 'warn');
    }
  });
  if ($('#sheetPull')) {
    $('#sheetPull').addEventListener('click', async () => { await Sheet.pull(); closeModal(); render(); });
  }
  if ($('#sheetOff')) {
    $('#sheetOff').addEventListener('click', () => {
      store.del(LS.sheet);
      closeModal();
      render();
      toast('Đã chuyển về Backend /api mặc định', 'info');
    });
  }
}

/* ============================================================================
   XUẤT BÁO CÁO CSV CHUẨN GOOGLE SHEETS (UTF-8 BOM)
   ============================================================================ */
function downloadCsvFile(filename, headers, rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [headers.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function exportCsv() {
  const list = filteredBookings();
  const admin = isAdmin();
  const headers = [
    'Mã BK', 'Ngày tạo', 'Nhà cung cấp', 'Khách hàng',
    'Ngày chạy', 'Giờ', 'Tuyến đường', 'Trọng tải',
    'Hàng hóa', 'Số lượng', 'Tên tài', 'Số điện thoại',
    'Biển số xe', 'Cước phí', 'Trạng thái', 'Ghi chú', 'Ghi chú ĐP', 'Mã NCC',
    ...(admin ? ['Lương lái xe'] : []),
  ];
  const rows = list.map((b) => [
    b.code, fmtDateTime(b.createdAt), accName(b.providerId, b.providerName), displayCustomerForRole(b.customer),
    fmtDate(b.pickupDate), b.pickupTime, b.route, b.vehicleType,
    b.cargoType, b.quantity, b.driverName, b.driverPhone || accPhone(b.providerId, b.phone),
    b.plate, b.price, STATUS[b.status]?.label || b.status,
    b.notes, b.adminNotes, accCode(b.providerId),
    ...(admin ? [b.driverSalary || ''] : []),
  ]);
  downloadCsvFile(`BOOKINGS-${addDays(0)}.csv`, headers, rows);
  toast(`Đã xuất ${list.length} Booking ra file CSV`, 'success');
}

function exportSupplierReportCsv() {
  const stats = computeSupplierStats(getReportBookings({ ignoreMonth: false }));
  const headers = ['Mã NCC', 'Nhà cung cấp', 'Username', 'Tổng Booking', 'Mới tạo', 'Đang thực hiện', 'Hoàn thành', 'Đã hủy', 'Sản lượng (Tấn)', 'Tỷ lệ hoàn thành (%)'];
  const rows = stats.map((s) => [s.id, s.name, s.username, s.total, s.newCount, s.activeTrips, s.completed, s.cancelled, s.tons.toFixed(1), `${s.rate}%`]);
  downloadCsvFile(`BAOCAO-NCC-${addDays(0)}.csv`, headers, rows);
  toast('Đã xuất báo cáo thống kê theo Nhà cung cấp (CSV)', 'success');
}

function exportMonthlyReportCsv() {
  const stats = computeMonthlyStats(getReportBookings({ ignoreMonth: true }));
  const headers = ['Tháng/Năm', 'Tổng Booking', 'NCC tự đặt', 'Điều phối tạo', 'Mới tạo', 'Đang thực hiện', 'Hoàn thành', 'Đã hủy', 'Sản lượng (Tấn)', 'Tỷ lệ hoàn thành (%)'];
  const rows = stats.map((m) => [m.label, m.total, m.nccSource, m.internalSource, m.newCount, m.activeTrips, m.completed, m.cancelled, m.tons.toFixed(1), `${m.rate}%`]);
  downloadCsvFile(`BAOCAO-THANG-${state.reportFilters.year || curYear}.csv`, headers, rows);
  toast('Đã xuất báo cáo thống kê theo Tháng (CSV)', 'success');
}

/* ============================================================================
   EVENT DELEGATION & INTERACTION HANDLERS
   ============================================================================ */
document.addEventListener('click', async (e) => {
  const copyTrigger = e.target.closest('[data-copy-phone]');
  if (copyTrigger) {
    e.preventDefault();
    e.stopPropagation();
    await copyPhoneToClipboard(copyTrigger.dataset.copyPhone);
    return;
  }

  const dispatchCopyTrigger = e.target.closest('[data-copy-dispatch]');
  if (dispatchCopyTrigger) {
    e.preventDefault();
    e.stopPropagation();
    await copyDispatchToClipboard(dispatchCopyTrigger.dataset.copyDispatch);
    return;
  }

  const t = e.target.closest('[data-action],[data-tab],[data-view],[data-edit],[data-delete],[data-cancel],[data-approve],[data-quick],[data-close],[data-overlay],[data-acc-edit],[data-acc-reset],[data-acc-toggle],[data-acc-delete],[data-pick-month],[data-goto-month],[data-drill-ncc],[data-report-ncc],[data-filter-status],[data-pill-status],[data-page]');
  if (!t) return;
  if (t.hasAttribute('data-overlay')) { if (e.target === t) closeModal(); return; }
  if (t.hasAttribute('data-close')) { closeModal(); return; }
  const d = t.dataset;

  if (d.tab) {
    state.tab = d.tab;
    state.sidebarOpen = false;
    render();
    return;
  }
  if (d.filterStatus) {
    state.tab = 'bookings';
    state.filters.status = d.filterStatus === 'ALL' ? '' : d.filterStatus;
    state.pagination.page = 1;
    render();
    return;
  }
  if (d.pillStatus !== undefined) {
    state.filters.status = d.pillStatus;
    state.pagination.page = 1;
    const sel = $('#fStatus');
    if (sel) sel.value = d.pillStatus;
    renderBookingsDynamic();
    return;
  }
  if (d.page) {
    const p = parseInt(d.page, 10);
    if (!isNaN(p) && p >= 1) {
      state.pagination.page = p;
      renderBookingsDynamic();
    }
    return;
  }
  if (d.view) { openBookingDetail(d.view); return; }
  if (d.edit) { openBookingForm(d.edit); return; }
  if (d.approve) { closeModal(); openDispatchDecisionModal(d.approve, 'confirmed'); return; }
  if (d.quick) { closeModal(); await changeStatus(d.quick, d.to); return; }
  if (d.gotoMonth) {
    state.tab = 'reports';
    state.reportFilters.year = curYear;
    state.reportFilters.month = d.gotoMonth;
    render();
    return;
  }
  if (d.pickMonth) {
    state.reportFilters.month = state.reportFilters.month === d.pickMonth ? '' : d.pickMonth;
    const sel = $('#rfMonth');
    if (sel) sel.value = state.reportFilters.month;
    renderReportsDynamic();
    return;
  }
  if (d.drillNcc) {
    state.tab = 'bookings';
    state.filters = { q: '', ncc: isAdmin() ? d.drillNcc : '', status: '', route: '', date: '' };
    state.pagination.page = 1;
    render();
    return;
  }
  if (d.reportNcc) {
    state.tab = 'reports';
    state.reportFilters.ncc = d.reportNcc;
    render();
    return;
  }
  if (d.delete) {
    const b = state.bookings.find((x) => x.id === d.delete);
    if (!b) return;
    if (await confirmDialog(`Xóa vĩnh viễn Booking <b>${esc(b.code)}</b> khỏi hệ thống? Thao tác này không thể hoàn tác.`, { okText: 'Xóa vĩnh viễn' })) {
      await deleteBooking(b.id);
      toast(`Đã xóa Booking ${b.code}`, 'success');
      render();
    }
    return;
  }
  if (d.cancel) {
    const b = state.bookings.find((x) => x.id === d.cancel);
    if (!b) return;
    closeModal();
    if (isAdmin()) {
      openDispatchDecisionModal(b.id, 'cancelled');
    } else if (await confirmDialog(`Bạn có chắc chắn muốn hủy Booking <b>${esc(b.code)}</b>?`, { okText: 'Xác nhận Hủy Booking' })) {
      await changeStatus(b.id, 'cancelled', { notes: `${state.user.name} yêu cầu hủy Booking` });
    }
    return;
  }
  if (d.accEdit) { openAccountForm(d.accEdit); return; }
  if (d.accReset) { openResetPassword(d.accReset); return; }
  if (d.accToggle) {
    const a = state.accounts.find((x) => x.id === d.accToggle);
    if (!a) return;
    const nextActive = !a.active;
    if (await confirmDialog(`${nextActive ? 'Mở khóa' : 'Khóa'} tài khoản Nhà cung cấp <b>${esc(a.name)} (@${esc(a.username)})</b>?`, { okText: nextActive ? 'Mở khóa' : 'Khóa tài khoản', danger: !nextActive })) {
      await saveAccount({ ...a, active: nextActive, accountStatus: nextActive ? 'ACTIVE' : 'LOCKED' });
      toast(`${nextActive ? 'Đã mở khóa' : 'Đã khóa'} tài khoản @${a.username}`, 'success');
      render();
    }
    return;
  }
  if (d.accDelete) {
    const a = state.accounts.find((x) => x.id === d.accDelete);
    if (!a) return;
    const n = state.bookings.filter((b) => b.providerId === a.providerId || b.nccId === a.id).length;
    if (await confirmDialog(`Xóa tài khoản Nhà cung cấp <b>${esc(a.name)} (${esc(a.providerId)})</b>?${n ? `<br/><br/>Lưu ý: NCC này có <b>${n} Booking</b> – dữ liệu Booking lịch sử vẫn được giữ lại.` : ''}`, { okText: 'Xóa Nhà cung cấp' })) {
      await deleteAccount(a.id);
      toast('Đã xóa tài khoản Nhà cung cấp', 'success');
      render();
    }
    return;
  }

  switch (d.action) {
    case 'toggle-sidebar':
      state.sidebarOpen = !state.sidebarOpen;
      render();
      break;
    case 'close-sidebar':
      state.sidebarOpen = false;
      render();
      break;
    case 'logout':
      logout();
      break;
    case 'change-password':
      openChangePassword();
      break;
    case 'new-booking':
      state.sidebarOpen = false;
      if (isAdmin() && !nccAccounts().some((a) => a.active)) {
        toast('Chưa có Nhà cung cấp nào đang hoạt động. Vui lòng tạo Nhà cung cấp trước.', 'warn');
        break;
      }
      openBookingForm();
      break;
    case 'new-account':
      openAccountForm();
      break;
    case 'sheet':
      state.sidebarOpen = false;
      openSheetModal();
      break;
    case 'sync':
      state.sidebarOpen = false;
      if (Sheet.isOn()) {
        await Sheet.pull();
        render();
      } else {
        toast('Đã làm mới dữ liệu', 'info');
      }
      break;
    case 'bulk-copy':
      await bulkCopyVehicles();
      break;
    case 'export':
      exportCsv();
      break;
    case 'export-report-ncc':
      exportSupplierReportCsv();
      break;
    case 'export-report-month':
      exportMonthlyReportCsv();
      break;
    case 'print-report':
      window.print();
      break;
    case 'reset-filters':
      state.filters = { q: '', ncc: '', status: '', route: '', date: '' };
      state.selectedIds = [];
      state.pagination.page = 1;
      render();
      break;
    case 'reset-report-filters':
      state.reportFilters = { year: curYear, month: '', ncc: '' };
      render();
      break;
  }
});

document.addEventListener('input', (e) => {
  const id = e.target.id;
  if (id === 'fQ') { state.filters.q = e.target.value; state.pagination.page = 1; renderBookingsDynamic(); }
  if (id === 'fRoute') { state.filters.route = e.target.value; state.pagination.page = 1; renderBookingsDynamic(); }
  if (id === 'accQ') { state.accQuery = e.target.value; renderProvidersTable(); }
});

document.addEventListener('change', async (e) => {
  if (e.target.id === 'selectAllPage' && isAdmin()) {
    const pageSize = state.pagination.pageSize || 10;
    const startIdx = ((state.pagination.page || 1) - 1) * pageSize;
    const pageItems = filteredBookings().slice(startIdx, startIdx + pageSize);
    const selSet = new Set(state.selectedIds || []);
    if (e.target.checked) {
      pageItems.forEach((b) => selSet.add(b.id));
    } else {
      pageItems.forEach((b) => selSet.delete(b.id));
    }
    state.selectedIds = [...selSet];
    renderBookingsDynamic();
    return;
  }
  if (e.target.dataset.selectBk && isAdmin()) {
    const bkId = e.target.dataset.selectBk;
    const selSet = new Set(state.selectedIds || []);
    if (e.target.checked) selSet.add(bkId);
    else selSet.delete(bkId);
    state.selectedIds = [...selSet];
    renderBookingsDynamic();
    return;
  }
  const map = { fNcc: 'ncc', fStatus: 'status', fDate: 'date' };
  if (map[e.target.id]) {
    state.filters[map[e.target.id]] = e.target.value;
    state.pagination.page = 1;
    renderBookingsDynamic();
    return;
  }
  if (e.target.id === 'pageSizeSelect') {
    state.pagination.pageSize = parseInt(e.target.value, 10) || 10;
    state.pagination.page = 1;
    renderBookingsDynamic();
    return;
  }
  const rmap = { rfYear: 'year', rfMonth: 'month', rfNcc: 'ncc' };
  if (rmap[e.target.id]) {
    state.reportFilters[rmap[e.target.id]] = e.target.value;
    renderReportsDynamic();
    return;
  }
  if (e.target.dataset.status) {
    const bId = e.target.dataset.status;
    const nextSt = e.target.value;
    if (isAdmin() && (nextSt === 'cancelled' || nextSt === 'confirmed')) {
      openDispatchDecisionModal(bId, nextSt);
      render();
      return;
    }
    await changeStatus(bId, nextSt);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#modal-root').innerHTML) closeModal();
});

/* ---------------- Cross-tab & Auto Refresh ---------------- */
window.addEventListener('storage', (e) => {
  if ([LS.bookings, LS.accounts].includes(e.key)) {
    state.accounts = (store.get(LS.accounts, state.accounts) || []).map(normalizeAccount);
    state.bookings = (store.get(LS.bookings, state.bookings) || []).map(normalizeBooking);
    if (state.user) state.user = state.accounts.find((a) => a.id === state.user.id) || null;
    if (!$('#modal-root').innerHTML) render();
  }
});

setInterval(async () => {
  if (!state.user || !Sheet.isOn() || state.syncing || document.hidden) return;
  const changed = await Sheet.pull({ silent: true });
  const typing = document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName);
  if (changed && !$('#modal-root').innerHTML && !typing && state.user) render();
}, 30000);

/* ---------------- Boot ---------------- */
loadData();
render();
if (state.user && Sheet.isOn()) {
  Sheet.pull({ silent: true }).then((changed) => { if (changed && state.user) render(); });
}
