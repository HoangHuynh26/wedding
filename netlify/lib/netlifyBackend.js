const STORE_NAME = 'wedding-cms-store';

function createHeaders(methods = 'GET, POST, PUT, DELETE, OPTIONS') {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Pin',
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
  const safeDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(safeDate);
    const map = {};
    for (const part of parts) {
      map[part.type] = part.value;
    }
    const hh = String(map.hour === '24' ? '00' : map.hour || '00').padStart(2, '0');
    const mm = String(map.minute || '00').padStart(2, '0');
    return `${hh}:${mm} ${map.day}/${map.month}/${map.year}`;
  } catch {
    return formatDateTimeICT(safeDate);
  }
}

function resolveRecordDate(record = {}) {
  const idStr = String(record?.id || '').trim();
  const idMatch = /^(?:inv_|rsvp_)?(\d{12,14})(?:_|$)/.exec(idStr);
  if (idMatch) {
    const ms = Number(idMatch[1]);
    if (Number.isFinite(ms) && ms > 1577836800000) {
      return new Date(ms);
    }
  }

  for (const raw of [record?.createdAt, record?.submittedAt, record?.dbCreatedAt]) {
    if (!raw) continue;
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw;
    const str = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      const parsed = new Date(str);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
  }

  const fallbackYear = (() => {
    if (record?.dbCreatedAt) {
      const d = new Date(record.dbCreatedAt);
      if (!Number.isNaN(d.getTime())) return d.getFullYear();
    }
    return new Date().getFullYear();
  })();

  for (const raw of [record?.createdDisplay, record?.dateFormatted, record?.createdAt, record?.submittedAt]) {
    const str = String(raw || '').trim();
    if (!str) continue;
    const timeFirst = /^(\d{1,2}):(\d{2})(?::(\d{2}))?[\s,;-]+(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/.exec(str);
    if (timeFirst) {
      const [, hh, mm, ss = '0', dd, mo, yy] = timeFirst;
      const year = yy ? (yy.length === 2 ? 2000 + Number(yy) : Number(yy)) : fallbackYear;
      const iso = `${year}-${String(mo).padStart(2, '0')}-${String(dd).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}+07:00`;
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) return d;
    }
    const dateFirst = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?[\s,;-]+(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(str);
    if (dateFirst) {
      const [, dd, mo, yy, hh, mm, ss = '0'] = dateFirst;
      const year = yy ? (yy.length === 2 ? 2000 + Number(yy) : Number(yy)) : fallbackYear;
      const iso = `${year}-${String(mo).padStart(2, '0')}-${String(dd).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}+07:00`;
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  if (record?.dbCreatedAt) {
    const d = new Date(record.dbCreatedAt);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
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
  resolveRecordDate,
};
