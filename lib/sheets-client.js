'use strict';
/**
 * ============================================================================
 * Google Sheets API v4 Client (Zero-Dependency Node.js Implementation)
 * - Uses official Google Sheets REST API v4 with Service Account OAuth2 (JWT RS256)
 * - Compatible with Vercel Serverless Functions & Local Node.js Server
 * ============================================================================
 */

const crypto = require('crypto');

const DEFAULT_SPREADSHEET_ID = '1nHriq_4rGMrUnxf56hl4wftHrd9VHb1Gd1Yg8eIEcdI';
const LEGACY_SPREADSHEET_ID = '1V5uE_Ju8V2DhsyZmJ7klJDZZBorMBMvu8eVXU9HOSFo';
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

// In-memory access token cache (reused across warm Serverless invocations)
let cachedToken = {
  accessToken: '',
  expiresAt: 0,
  clientEmail: '',
};

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function getConfig() {
  const envId = (process.env.GOOGLE_SPREADSHEET_ID || '').trim();
  const spreadsheetId = (!envId || envId === LEGACY_SPREADSHEET_ID) ? DEFAULT_SPREADSHEET_ID : envId;

  // Support either full JSON string in GOOGLE_SERVICE_ACCOUNT_JSON or separate EMAIL + PRIVATE_KEY
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    try {
      const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON.trim();
      const jsonStr = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
      const parsed = JSON.parse(jsonStr);
      if (parsed.client_email && parsed.private_key) {
        return {
          spreadsheetId,
          clientEmail: String(parsed.client_email).trim(),
          privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
          configured: true,
        };
      }
    } catch (err) {
      throw new Error('Biến môi trường GOOGLE_SERVICE_ACCOUNT_JSON không đúng định dạng JSON: ' + err.message);
    }
  }

  const clientEmail = (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '').trim();
  const privateKey = (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();

  return {
    spreadsheetId,
    clientEmail,
    privateKey,
    configured: Boolean(clientEmail && privateKey),
  };
}

async function getAccessToken() {
  const cfg = getConfig();
  if (!cfg.configured) {
    throw new Error(
      'Chưa cấu hình Google Service Account (GOOGLE_SERVICE_ACCOUNT_EMAIL & GOOGLE_PRIVATE_KEY hoặc GOOGLE_SERVICE_ACCOUNT_JSON) trên biến môi trường.'
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedToken.accessToken && cachedToken.clientEmail === cfg.clientEmail && cachedToken.expiresAt > nowSec + 60) {
    return cachedToken.accessToken;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(JSON.stringify({
    iss: cfg.clientEmail,
    scope: SHEETS_SCOPE,
    aud: OAUTH_TOKEN_URL,
    exp: nowSec + 3600,
    iat: nowSec,
  }));

  const signingInput = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(cfg.privateKey));
  const assertion = `${signingInput}.${signature}`;

  const resp = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    throw new Error(`Lỗi xác thực Google Sheets API: ${data.error_description || data.error || resp.statusText}`);
  }

  cachedToken = {
    accessToken: data.access_token,
    expiresAt: nowSec + (Number(data.expires_in) || 3500),
    clientEmail: cfg.clientEmail,
  };
  return cachedToken.accessToken;
}

async function sheetsFetchFor(targetSpreadsheetId, path, options = {}) {
  const cfg = getConfig();
  const token = await getAccessToken();
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(targetSpreadsheetId)}${path}`;
  const resp = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const text = await resp.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }

  if (!resp.ok) {
    const apiMsg = json?.error?.message || resp.statusText;
    if (resp.status === 403) {
      throw new Error(
        `Không có quyền truy cập Google Sheet ${targetSpreadsheetId} (${apiMsg}). Hãy chia sẻ (Share) Google Sheet quyền "Người chỉnh sửa (Editor)" cho email Service Account: ${cfg.clientEmail}`
      );
    }
    throw new Error(`Google Sheets API (${resp.status}): ${apiMsg}`);
  }
  return json;
}

async function sheetsFetch(path, options = {}) {
  const cfg = getConfig();
  return sheetsFetchFor(cfg.spreadsheetId, path, options);
}

function colIndexToLetter(colCount) {
  let temp = colCount;
  let letter = '';
  while (temp > 0) {
    const rem = (temp - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter || 'A';
}

async function getSpreadsheetMetaById(spreadsheetId) {
  const data = await sheetsFetchFor(spreadsheetId, '?fields=spreadsheetId,properties.title,sheets(properties(sheetId,title))');
  const sheets = {};
  (data.sheets || []).forEach((s) => {
    if (s.properties && s.properties.title) {
      sheets[s.properties.title] = s.properties.sheetId;
    }
  });
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || '',
    sheets,
  };
}

async function getSpreadsheetMeta() {
  return getSpreadsheetMetaById(getConfig().spreadsheetId);
}

async function batchUpdateSpreadsheet(requests) {
  if (!requests || !requests.length) return null;
  return sheetsFetch(':batchUpdate', {
    method: 'POST',
    body: JSON.stringify({ requests }),
  });
}

async function batchGetValuesFromSpreadsheet(spreadsheetId, ranges) {
  const params = new URLSearchParams();
  ranges.forEach((r) => params.append('ranges', r));
  params.set('valueRenderOption', 'FORMATTED_VALUE');
  const data = await sheetsFetchFor(spreadsheetId, `/values:batchGet?${params.toString()}`);
  return data.valueRanges || [];
}

async function batchGetValues(ranges) {
  return batchGetValuesFromSpreadsheet(getConfig().spreadsheetId, ranges);
}

async function getValues(range) {
  const data = await sheetsFetch(`/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`);
  return data.values || [];
}

async function updateValues(range, values) {
  return sheetsFetch(`/values/${encodeURIComponent(range)}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ range, majorDimension: 'ROWS', values }),
  });
}

async function clearValues(range) {
  return sheetsFetch(`/values/${encodeURIComponent(range)}:clear`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

function quoteSheetName(sheetName) {
  return `'${String(sheetName || '').replace(/'/g, "''")}'`;
}

async function appendValues(sheetName, rows) {
  const range = `${quoteSheetName(sheetName)}!A1`;
  return sheetsFetch(`/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=OVERWRITE`, {
    method: 'POST',
    body: JSON.stringify({ range, majorDimension: 'ROWS', values: rows }),
  });
}

function buildHeaderFormatRequests(sheetId, colCount) {
  return [
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.114, green: 0.306, blue: 0.847 },
            textFormat: {
              foregroundColor: { red: 1, green: 1, blue: 1 },
              bold: true,
            },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    },
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 1, green: 1, blue: 1 },
            textFormat: {
              foregroundColor: { red: 0.059, green: 0.09, blue: 0.165 },
              bold: false,
            },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    },
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: { frozenRowCount: 1 },
        },
        fields: 'gridProperties.frozenRowCount',
      },
    },
  ];
}

async function deleteRowByIndex(sheetId, rowIndexZeroBased) {
  return batchUpdateSpreadsheet([
    {
      deleteDimension: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: rowIndexZeroBased,
          endIndex: rowIndexZeroBased + 1,
        },
      },
    },
  ]);
}

async function deleteSheetById(sheetId) {
  if (sheetId === undefined || sheetId === null) return null;
  return batchUpdateSpreadsheet([
    {
      deleteSheet: { sheetId },
    },
  ]);
}

function buildSortByPickupDateRequest(sheetId) {
  return {
    sortRange: {
      range: {
        sheetId,
        startRowIndex: 1,
      },
      sortSpecs: [
        { dimensionIndex: 4, sortOrder: 'ASCENDING' }, // Col E: Ngày chạy (YYYY-MM-DD)
        { dimensionIndex: 5, sortOrder: 'ASCENDING' }, // Col F: Giờ (HH:mm 24h)
        { dimensionIndex: 0, sortOrder: 'ASCENDING' }, // Col A: Mã BK
      ],
    },
  };
}

module.exports = {
  DEFAULT_SPREADSHEET_ID,
  LEGACY_SPREADSHEET_ID,
  getConfig,
  getSpreadsheetMeta,
  getSpreadsheetMetaById,
  batchUpdateSpreadsheet,
  batchGetValues,
  batchGetValuesFromSpreadsheet,
  getValues,
  updateValues,
  clearValues,
  appendValues,
  buildHeaderFormatRequests,
  buildSortByPickupDateRequest,
  deleteRowByIndex,
  deleteSheetById,
  quoteSheetName,
  colIndexToLetter,
};
