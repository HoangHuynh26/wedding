const STORE_NAME = 'wedding-cms-store';

function createHeaders(methods = 'GET, POST, PUT, DELETE, OPTIONS') {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': methods,
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  };
}

function preflightResponse(methods) {
  return {
    statusCode: 204,
    headers: createHeaders(methods),
    body: '',
  };
}

function jsonResponse(statusCode, payload, methods) {
  return {
    statusCode,
    headers: createHeaders(methods),
    body: JSON.stringify(payload),
  };
}

function extractSubPath(event, functionName) {
  let rawPath = String(event?.path || '').split('?')[0];
  if (
    (!rawPath || rawPath === '/' || rawPath.toLowerCase() === `/.netlify/functions/${functionName.toLowerCase()}`) &&
    event?.rawUrl
  ) {
    try {
      rawPath = new URL(event.rawUrl).pathname;
    } catch {
      // ignore invalid rawUrl
    }
  }
  const pattern = new RegExp(`^\\/(?:\\.netlify\\/functions\\/${functionName}|api\\/${functionName})`, 'i');
  const stripped = rawPath.replace(pattern, '');
  if (!stripped || stripped === '/') return '/';
  return stripped.startsWith('/') ? stripped : `/${stripped}`;
}

function decodePathParam(segment = '') {
  try {
    return decodeURIComponent(String(segment || '').replace(/^\/+|\/+$/g, '').trim());
  } catch {
    return String(segment || '').replace(/^\/+|\/+$/g, '').trim();
  }
}

function parseJsonBody(event) {
  const raw = event?.body;
  if (!raw) return {};
  const text = event.isBase64Encoded
    ? Buffer.from(raw, 'base64').toString('utf-8')
    : String(raw);
  return JSON.parse(text || '{}');
}

function formatDateTimeICT(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }
  return `${map.day}/${map.month}/${map.year} - ${map.hour}:${map.minute}:${map.second}`;
}

function formatDisplayVN(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return formatDateTimeICT(date);
  }
}

module.exports = {
  STORE_NAME,
  preflightResponse,
  jsonResponse,
  extractSubPath,
  decodePathParam,
  parseJsonBody,
  formatDateTimeICT,
  formatDisplayVN,
};
