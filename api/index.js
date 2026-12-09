'use strict';
/**
 * ============================================================================
 * Vercel Serverless API Endpoint: /api
 * Connects Frontend (FE) <-> Backend (BE) <-> Google Sheets API v4
 * Target Spreadsheet:
 * https://docs.google.com/spreadsheets/d/1nHriq_4rGMrUnxf56hl4wftHrd9VHb1Gd1Yg8eIEcdI/edit
 * ============================================================================
 */

const { handleApiAction } = require('../lib/booking-service');

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body !== undefined && req.body !== null) {
      if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
        return resolve(req.body);
      }
      const str = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
      if (!str.trim()) return resolve({});
      try {
        return resolve(JSON.parse(str));
      } catch (err) {
        return reject(new Error('Body JSON không hợp lệ.'));
      }
    }

    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Payload quá lớn.'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Body JSON không hợp lệ.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  try {
    let payload = {};
    if (req.method === 'POST') {
      payload = await readRawBody(req);
    } else {
      const urlObj = new URL(req.url || '/api', 'http://localhost');
      payload = {
        action: urlObj.searchParams.get('action') || 'ping',
        token: urlObj.searchParams.get('token') || '',
        init: urlObj.searchParams.get('init') === '1',
      };
    }

    const result = await handleApiAction(payload);
    return sendJson(res, 200, result);
  } catch (err) {
    console.error('[API Error]', err);
    return sendJson(res, 200, {
      ok: false,
      error: err && err.message ? err.message : 'Lỗi xử lý máy chủ Google Sheets API.',
    });
  }
}

module.exports = handler;
