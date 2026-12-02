const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { isIP } = require('node:net');
const { promisify } = require('node:util');
const bcrypt = require('bcryptjs');
const { query } = require('./db');
const { jsonResponse, parseJsonBody, preflightResponse } = require('./netlifyBackend');

const deriveKey = promisify(scrypt);
const methods = 'GET, POST, DELETE, OPTIONS';
const maxAttempts = 6;
const attemptWindowSeconds = 15 * 60;
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const bcryptRounds = 12;
const pinFormat = /^[0-9]{1,32}$/;
const bcryptHashFormat = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const scryptHashFormat = /^scrypt\$([0-9a-f]{48})\$([0-9a-f]{64})$/;

function isSupportedPinHash(rawHash) {
  const cleaned = String(rawHash || '').trim();
  return bcryptHashFormat.test(cleaned) || scryptHashFormat.test(cleaned);
}

function headerValue(headers, name) {
  return Object.entries(headers || {}).find(([key]) => key.toLowerCase() === name)?.[1];
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function bearerTokenHash(headers) {
  const match = /^Bearer ([0-9a-f]{64})$/i.exec(headerValue(headers, 'authorization') || '');
  return match ? sha256(match[1]) : null;
}

async function getAdminSession(headers) {
  const tokenHash = bearerTokenHash(headers);
  if (!tokenHash) return null;

  const { rows } = await query(
    `SELECT expires_at FROM wedding_admin_sessions
     WHERE token_hash = $1 AND expires_at > CURRENT_TIMESTAMP`,
    [tokenHash]
  );
  return rows[0] ? { tokenHash, expiresAt: new Date(rows[0].expires_at).valueOf() } : null;
}

async function permitLoginAttempt(clientKey) {
  const result = await query(
    `INSERT INTO wedding_admin_login_attempts AS attempt (client_key, attempts, reset_at)
     VALUES ($1, 1, CURRENT_TIMESTAMP + $2 * INTERVAL '1 second')
     ON CONFLICT (client_key) DO UPDATE
     SET attempts = CASE WHEN attempt.reset_at <= CURRENT_TIMESTAMP THEN 1 ELSE attempt.attempts + 1 END,
         reset_at = CASE WHEN attempt.reset_at <= CURRENT_TIMESTAMP THEN EXCLUDED.reset_at ELSE attempt.reset_at END
     WHERE attempt.reset_at <= CURRENT_TIMESTAMP OR attempt.attempts < $3
     RETURNING attempts`,
    [clientKey, attemptWindowSeconds, maxAttempts]
  );
  return result.rowCount > 0;
}

async function verifyPin(pin, encodedPinHash) {
  const cleaned = String(encodedPinHash || '').trim();

  if (bcryptHashFormat.test(cleaned)) {
    const compatHash = cleaned.startsWith('$2y$') ? `$2b$${cleaned.slice(4)}` : cleaned;
    return bcrypt.compare(pin, compatHash);
  }

  const match = scryptHashFormat.exec(cleaned);
  if (!match) return false;

  const salt = Buffer.from(match[1], 'hex');
  const expected = Buffer.from(match[2], 'hex');
  const derived = await deriveKey(pin, salt, expected.length, scryptOptions);
  return timingSafeEqual(expected, derived);
}

async function hashAdminPin(pin) {
  if (typeof pin !== 'string' || !pinFormat.test(pin)) {
    throw new Error('Mã truy cập phải gồm từ 1 đến 32 chữ số.');
  }
  return bcrypt.hash(pin, bcryptRounds);
}

function failure(status, message) {
  return jsonResponse(status, { success: false, message }, methods);
}

async function createSession(event, trustedIp) {
  let body;
  try {
    body = parseJsonBody(event);
  } catch {
    return failure(400, 'Dữ liệu không hợp lệ.');
  }
  const pin = body?.pin;
  if (typeof pin !== 'string' || !pinFormat.test(pin)) {
    return failure(400, 'Vui lòng nhập mã truy cập bằng số.');
  }

  const clientKey = sha256(typeof trustedIp === 'string' && isIP(trustedIp) ? trustedIp : 'unknown');
  if (!await permitLoginAttempt(clientKey)) {
    return failure(429, 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.');
  }

  const { rows } = await query("SELECT pin_hash FROM wedding_admin_accounts WHERE id = 'admin'");
  const storedPinHash = rows[0]?.pin_hash;
  if (!storedPinHash || !isSupportedPinHash(storedPinHash)) {
    return failure(503, 'Mã truy cập Admin chưa được thiết lập.');
  }
  if (!await verifyPin(pin, storedPinHash)) {
    return failure(401, 'Mã truy cập không đúng. Vui lòng thử lại.');
  }

  const token = randomBytes(32).toString('hex');
  const created = await query(
    `WITH account AS MATERIALIZED (
       SELECT id FROM wedding_admin_accounts
       WHERE id = 'admin' AND pin_hash = $2 FOR SHARE
     ), expired_sessions AS (
       DELETE FROM wedding_admin_sessions
       WHERE expires_at <= CURRENT_TIMESTAMP AND EXISTS (SELECT 1 FROM account)
     ), cleared_attempts AS (
       DELETE FROM wedding_admin_login_attempts
       WHERE (reset_at <= CURRENT_TIMESTAMP OR client_key = $3)
         AND EXISTS (SELECT 1 FROM account)
     )
     INSERT INTO wedding_admin_sessions (token_hash, expires_at, account_id)
     SELECT $1, CURRENT_TIMESTAMP + INTERVAL '24 hours', id
     FROM account
     RETURNING expires_at`,
    [sha256(token), storedPinHash, clientKey]
  );
  if (!created.rows[0]) return failure(401, 'Mã truy cập đã thay đổi. Vui lòng thử lại.');

  const expiresAt = new Date(created.rows[0].expires_at).valueOf();
  return jsonResponse(200, { success: true, token, expiresAt }, methods);
}

async function handleAdminSession(event, trustedIp) {
  const { headers, httpMethod } = event;
  if (httpMethod === 'OPTIONS') return preflightResponse(methods);

  try {
    if (httpMethod === 'POST') return await createSession(event, trustedIp);

    if (httpMethod === 'GET') {
      const session = await getAdminSession(headers);
      if (!session) return failure(401, 'Phiên đăng nhập đã hết hạn.');
      return jsonResponse(200, { success: true, expiresAt: session.expiresAt }, methods);
    }

    if (httpMethod === 'DELETE') {
      const tokenHash = bearerTokenHash(headers);
      if (tokenHash) await query('DELETE FROM wedding_admin_sessions WHERE token_hash = $1', [tokenHash]);
      return jsonResponse(200, { success: true }, methods);
    }

    return failure(405, 'Phương thức không được hỗ trợ.');
  } catch (error) {
    console.error('[admin-session] Database request failed', error?.code || error?.name || 'Error');
    return failure(503, 'Không thể kết nối máy chủ. Vui lòng thử lại.');
  }
}

module.exports = { getAdminSession, handleAdminSession, hashAdminPin };
