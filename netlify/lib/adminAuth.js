const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { isIP } = require('node:net');
const { promisify } = require('node:util');
const bcrypt = require('bcryptjs');
const { query } = require('./db');
const {
  decodePathParam,
  jsonResponse,
  parseJsonBody,
  preflightResponse,
} = require('./netlifyBackend');

const deriveKey = promisify(scrypt);
const methods = 'GET, POST, PUT, DELETE, OPTIONS';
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

function normalizeRole(role, accountId = '') {
  if (role === 'super_admin' || accountId === 'super_admin') return 'super_admin';
  return 'admin';
}

function normalizeDisplayName(displayName, role) {
  const cleaned = String(displayName || '').trim();
  if (cleaned) return cleaned;
  return role === 'super_admin' ? 'Hoàng Huynh' : 'Admin';
}

function extractAdminSubPath(event) {
  let rawPath = String(event?.path || '').split('?')[0];
  if (
    (!rawPath ||
      rawPath === '/' ||
      rawPath.toLowerCase() === '/.netlify/functions/admin-session' ||
      rawPath.toLowerCase() === '/api/admin/session') &&
    event?.rawUrl
  ) {
    try {
      rawPath = new URL(event.rawUrl).pathname;
    } catch {
      // ignore invalid rawUrl
    }
  }
  const stripped = rawPath.replace(
    /^\/(?:\.netlify\/functions\/admin-session|api\/admin\/session)/i,
    ''
  );
  if (!stripped || stripped === '/') return '/';
  const normalized = stripped.startsWith('/') ? stripped : `/${stripped}`;
  return normalized.length > 1 ? normalized.replace(/\/+$/, '') : '/';
}

async function resolveAdminSession(headers) {
  const tokenHash = bearerTokenHash(headers);
  if (!tokenHash) return { session: null, locked: false };

  try {
    const { rows } = await query(
      `SELECT
         s.expires_at,
         s.account_id,
         a.role,
         a.display_name,
         a.is_locked
       FROM wedding_admin_sessions s
       JOIN wedding_admin_accounts a ON a.id = s.account_id
       WHERE s.token_hash = $1 AND s.expires_at > CURRENT_TIMESTAMP`,
      [tokenHash]
    );
    const row = rows[0];
    if (!row) return { session: null, locked: false };
    if (row.is_locked === true) {
      await query('DELETE FROM wedding_admin_sessions WHERE account_id = $1', [row.account_id]);
      return { session: null, locked: true };
    }
    const role = normalizeRole(row.role, row.account_id);
    const displayName = normalizeDisplayName(row.display_name, role);
    return {
      locked: false,
      session: {
        tokenHash,
        expiresAt: new Date(row.expires_at).valueOf(),
        accountId: row.account_id,
        role,
        displayName,
      },
    };
  } catch (error) {
    // Graceful fallback if the role migration SQL has not yet been applied
    if (error?.code === '42703') {
      const { rows } = await query(
        `SELECT expires_at, account_id FROM wedding_admin_sessions
         WHERE token_hash = $1 AND expires_at > CURRENT_TIMESTAMP`,
        [tokenHash]
      );
      if (!rows[0]) return { session: null, locked: false };
      const accountId = rows[0].account_id || 'admin';
      const role = normalizeRole('', accountId);
      return {
        locked: false,
        session: {
          tokenHash,
          expiresAt: new Date(rows[0].expires_at).valueOf(),
          accountId,
          role,
          displayName: normalizeDisplayName('', role),
        },
      };
    }
    throw error;
  }
}

async function getAdminSession(headers) {
  const { session } = await resolveAdminSession(headers);
  return session;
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

async function loadAllAdminAccountRows() {
  try {
    const { rows } = await query(
      `SELECT id, pin_hash, role, display_name, is_locked, created_at, updated_at
       FROM wedding_admin_accounts
       ORDER BY CASE WHEN role = 'super_admin' THEN 0 ELSE 1 END, created_at ASC, id ASC`
    );
    return rows.map((row) => {
      const role = normalizeRole(row.role, row.id);
      return {
        id: row.id,
        pinHash: row.pin_hash,
        role,
        displayName: normalizeDisplayName(row.display_name, role),
        isLocked: row.is_locked === true,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });
  } catch (error) {
    if (error?.code === '42703') {
      const { rows } = await query('SELECT id, pin_hash FROM wedding_admin_accounts ORDER BY id ASC');
      return rows.map((row) => {
        const role = normalizeRole('', row.id);
        return {
          id: row.id,
          pinHash: row.pin_hash,
          role,
          displayName: normalizeDisplayName('', role),
          isLocked: false,
          createdAt: null,
          updatedAt: null,
        };
      });
    }
    throw error;
  }
}

async function loadAccountById(accountId) {
  try {
    const { rows } = await query(
      `SELECT id, pin_hash, role, display_name, is_locked, created_at, updated_at
       FROM wedding_admin_accounts
       WHERE id = $1`,
      [accountId]
    );
    const row = rows[0];
    if (!row) return null;
    const role = normalizeRole(row.role, row.id);
    return {
      id: row.id,
      pinHash: row.pin_hash,
      role,
      displayName: normalizeDisplayName(row.display_name, role),
      isLocked: row.is_locked === true,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  } catch (error) {
    if (error?.code === '42703') {
      const { rows } = await query(
        'SELECT id, pin_hash FROM wedding_admin_accounts WHERE id = $1',
        [accountId]
      );
      const row = rows[0];
      if (!row) return null;
      const role = normalizeRole('', row.id);
      return {
        id: row.id,
        pinHash: row.pin_hash,
        role,
        displayName: normalizeDisplayName('', role),
        isLocked: false,
        createdAt: null,
        updatedAt: null,
      };
    }
    throw error;
  }
}

async function findAccountMatchingPin(pin, excludeAccountId = null) {
  const accounts = await loadAllAdminAccountRows();
  let hasConfiguredAccount = false;
  for (const acc of accounts) {
    if (!isSupportedPinHash(acc.pinHash)) continue;
    hasConfiguredAccount = true;
    if (excludeAccountId && acc.id === excludeAccountId) continue;
    if (await verifyPin(pin, acc.pinHash)) {
      return { matched: acc, hasConfiguredAccount };
    }
  }
  return { matched: null, hasConfiguredAccount };
}

function failure(status, message, extra = {}) {
  return jsonResponse(status, { success: false, message, ...extra }, methods);
}

function formatPublicAccount(acc, activeSessionsCount = 0) {
  return {
    id: acc.id,
    role: acc.role,
    displayName: acc.displayName,
    isLocked: Boolean(acc.isLocked),
    hasPinConfigured: isSupportedPinHash(acc.pinHash),
    createdAt: acc.createdAt ? new Date(acc.createdAt).toISOString() : null,
    updatedAt: acc.updatedAt ? new Date(acc.updatedAt).toISOString() : null,
    activeSessionsCount: Number(activeSessionsCount) || 0,
  };
}

async function verifyAdminPinAction(headers, trustedIp, providedSession = null) {
  const session = providedSession || (await getAdminSession(headers));
  if (!session) {
    return { ok: false, status: 401, message: 'Phiên Admin đã hết hạn. Vui lòng đăng nhập lại.' };
  }

  const rawPin = String(headerValue(headers, 'x-admin-pin') || '').trim();
  if (!rawPin || !pinFormat.test(rawPin)) {
    return { ok: false, status: 403, message: 'Vui lòng nhập mật mã Admin để xác nhận.' };
  }

  const clientKey = sha256(typeof trustedIp === 'string' && isIP(trustedIp) ? trustedIp : 'unknown');
  if (!await permitLoginAttempt(clientKey)) {
    return { ok: false, status: 429, message: 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.' };
  }

  const account = await loadAccountById(session.accountId);
  if (!account) {
    return { ok: false, status: 401, message: 'Tài khoản Admin không còn tồn tại.' };
  }
  if (account.isLocked) {
    await query('DELETE FROM wedding_admin_sessions WHERE account_id = $1', [account.id]);
    return { ok: false, status: 403, message: 'Tài khoản Admin này đã bị khóa quyền truy cập.' };
  }
  if (!isSupportedPinHash(account.pinHash)) {
    return { ok: false, status: 503, message: 'Mật mã Admin chưa được thiết lập.' };
  }
  if (!await verifyPin(rawPin, account.pinHash)) {
    return { ok: false, status: 403, message: 'Mật mã Admin không đúng. Vui lòng thử lại.' };
  }

  await query(
    'DELETE FROM wedding_admin_login_attempts WHERE reset_at <= CURRENT_TIMESTAMP OR client_key = $1',
    [clientKey]
  );
  return { ok: true, session };
}

async function createSession(event, trustedIp) {
  let body;
  try {
    body = parseJsonBody(event);
  } catch {
    return failure(400, 'Dữ liệu không hợp lệ.');
  }
  const pin = body?.pin;
  const verifyOnly = body?.verifyOnly === true;
  if (typeof pin !== 'string' || !pinFormat.test(pin)) {
    return failure(
      verifyOnly ? 403 : 400,
      'Vui lòng nhập mật mã bằng số.',
      verifyOnly ? { code: 'INVALID_PIN' } : {}
    );
  }

  const clientKey = sha256(typeof trustedIp === 'string' && isIP(trustedIp) ? trustedIp : 'unknown');

  if (verifyOnly) {
    const resolved = await resolveAdminSession(event.headers);
    if (resolved.locked) {
      return failure(403, 'Tài khoản Admin này đã bị khóa quyền truy cập.', {
        code: 'ACCOUNT_LOCKED',
      });
    }
    if (!resolved.session) {
      return failure(401, 'Phiên đăng nhập đã hết hạn.', { code: 'SESSION_EXPIRED' });
    }

    if (!await permitLoginAttempt(clientKey)) {
      return failure(429, 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.');
    }

    const account = await loadAccountById(resolved.session.accountId);
    if (!account || !isSupportedPinHash(account.pinHash)) {
      return failure(503, 'Mã truy cập Admin chưa được thiết lập.');
    }
    if (account.isLocked) {
      await query('DELETE FROM wedding_admin_sessions WHERE account_id = $1', [account.id]);
      return failure(403, 'Tài khoản Admin này đã bị khóa quyền truy cập.', {
        code: 'ACCOUNT_LOCKED',
      });
    }
    if (!await verifyPin(pin, account.pinHash)) {
      return failure(403, 'Mật mã Admin không đúng. Vui lòng thử lại.', {
        code: 'INVALID_PIN',
      });
    }

    await query(
      'DELETE FROM wedding_admin_login_attempts WHERE reset_at <= CURRENT_TIMESTAMP OR client_key = $1',
      [clientKey]
    );
    return jsonResponse(
      200,
      {
        success: true,
        verified: true,
        account: {
          id: account.id,
          role: account.role,
          displayName: account.displayName,
        },
      },
      methods
    );
  }

  if (!await permitLoginAttempt(clientKey)) {
    return failure(429, 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.');
  }

  const { matched, hasConfiguredAccount } = await findAccountMatchingPin(pin);
  if (!hasConfiguredAccount) {
    return failure(503, 'Mã truy cập Admin chưa được thiết lập.');
  }
  if (!matched) {
    return failure(401, 'Mã truy cập không đúng. Vui lòng thử lại.');
  }
  if (matched.isLocked) {
    return failure(403, 'Tài khoản Admin này đã bị khóa quyền truy cập.', {
      code: 'ACCOUNT_LOCKED',
    });
  }

  const token = randomBytes(32).toString('hex');
  let created;
  try {
    created = await query(
      `WITH account AS MATERIALIZED (
         SELECT id FROM wedding_admin_accounts
         WHERE id = $2 AND pin_hash = $3 AND is_locked = FALSE FOR SHARE
       ), expired_sessions AS (
         DELETE FROM wedding_admin_sessions
         WHERE expires_at <= CURRENT_TIMESTAMP AND EXISTS (SELECT 1 FROM account)
       ), cleared_attempts AS (
         DELETE FROM wedding_admin_login_attempts
         WHERE (reset_at <= CURRENT_TIMESTAMP OR client_key = $4)
           AND EXISTS (SELECT 1 FROM account)
       )
       INSERT INTO wedding_admin_sessions (token_hash, expires_at, account_id)
       SELECT $1, CURRENT_TIMESTAMP + INTERVAL '24 hours', id
       FROM account
       RETURNING expires_at`,
      [sha256(token), matched.id, matched.pinHash, clientKey]
    );
  } catch (error) {
    if (error?.code !== '42703') throw error;
    created = await query(
      `WITH account AS MATERIALIZED (
         SELECT id FROM wedding_admin_accounts
         WHERE id = $2 AND pin_hash = $3 FOR SHARE
       ), expired_sessions AS (
         DELETE FROM wedding_admin_sessions
         WHERE expires_at <= CURRENT_TIMESTAMP AND EXISTS (SELECT 1 FROM account)
       ), cleared_attempts AS (
         DELETE FROM wedding_admin_login_attempts
         WHERE (reset_at <= CURRENT_TIMESTAMP OR client_key = $4)
           AND EXISTS (SELECT 1 FROM account)
       )
       INSERT INTO wedding_admin_sessions (token_hash, expires_at, account_id)
       SELECT $1, CURRENT_TIMESTAMP + INTERVAL '24 hours', id
       FROM account
       RETURNING expires_at`,
      [sha256(token), matched.id, matched.pinHash, clientKey]
    );
  }

  if (!created.rows[0]) {
    return failure(401, 'Mã truy cập đã thay đổi hoặc tài khoản vừa bị khóa. Vui lòng thử lại.');
  }

  const expiresAt = new Date(created.rows[0].expires_at).valueOf();
  return jsonResponse(
    200,
    {
      success: true,
      token,
      expiresAt,
      account: {
        id: matched.id,
        role: matched.role,
        displayName: matched.displayName,
      },
    },
    methods
  );
}

async function handleAccountsManagement(event, subPath, trustedIp) {
  const resolved = await resolveAdminSession(event.headers);
  if (resolved.locked) {
    return failure(403, 'Tài khoản Admin này đã bị khóa quyền truy cập.', {
      code: 'ACCOUNT_LOCKED',
    });
  }
  const session = resolved.session;
  if (!session) {
    return failure(401, 'Phiên đăng nhập đã hết hạn.');
  }
  if (session.role !== 'super_admin') {
    return failure(403, 'Chỉ Admin cấp cao mới có quyền quản lý tài khoản Admin.');
  }

  const method = event.httpMethod;

  // GET /accounts — list all admin accounts with active session counts
  if (method === 'GET' && subPath === '/accounts') {
    const { rows } = await query(
      `SELECT
         a.id,
         a.pin_hash,
         a.role,
         a.display_name,
         a.is_locked,
         a.created_at,
         a.updated_at,
         COALESCE(s.active_sessions, 0)::int AS active_sessions_count
       FROM wedding_admin_accounts a
       LEFT JOIN (
         SELECT account_id, count(*)::int AS active_sessions
         FROM wedding_admin_sessions
         WHERE expires_at > CURRENT_TIMESTAMP
         GROUP BY account_id
       ) s ON s.account_id = a.id
       ORDER BY CASE WHEN a.role = 'super_admin' THEN 0 ELSE 1 END, a.created_at ASC, a.id ASC`
    );
    const accounts = rows.map((row) => {
      const role = normalizeRole(row.role, row.id);
      return formatPublicAccount(
        {
          id: row.id,
          pinHash: row.pin_hash,
          role,
          displayName: normalizeDisplayName(row.display_name, role),
          isLocked: row.is_locked === true,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        },
        row.active_sessions_count
      );
    });
    return jsonResponse(200, { success: true, accounts }, methods);
  }

  // POST /accounts — create a new subordinate Admin account
  if (method === 'POST' && subPath === '/accounts') {
    let body;
    try {
      body = parseJsonBody(event);
    } catch {
      return failure(400, 'Dữ liệu không hợp lệ.');
    }
    const rawName = String(body?.displayName || '').trim();
    const displayName = rawName || 'Admin';
    const pin = String(body?.pin || '').trim();

    if (displayName.length > 60) {
      return failure(400, 'Tên hiển thị tối đa 60 ký tự.');
    }
    if (!pinFormat.test(pin)) {
      return failure(400, 'Mật mã phải gồm từ 1 đến 32 chữ số.');
    }

    const { matched: duplicate } = await findAccountMatchingPin(pin);
    if (duplicate) {
      return failure(409, 'Mật mã này đã trùng với một tài khoản Admin khác. Vui lòng chọn mật mã riêng.');
    }

    const pinHash = await hashAdminPin(pin);
    const id = `admin_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
    const { rows } = await query(
      `INSERT INTO wedding_admin_accounts (id, pin_hash, role, display_name, is_locked, created_at, updated_at)
       VALUES ($1, $2, 'admin', $3, FALSE, now(), now())
       RETURNING id, pin_hash, role, display_name, is_locked, created_at, updated_at`,
      [id, pinHash, displayName]
    );
    const createdRow = rows[0];
    return jsonResponse(
      201,
      {
        success: true,
        account: formatPublicAccount(
          {
            id: createdRow.id,
            pinHash: createdRow.pin_hash,
            role: 'admin',
            displayName: createdRow.display_name,
            isLocked: createdRow.is_locked === true,
            createdAt: createdRow.created_at,
            updatedAt: createdRow.updated_at,
          },
          0
        ),
      },
      methods
    );
  }

  // Parse /accounts/:id (+ optional /update or /delete)
  const suffix = subPath.startsWith('/accounts/') ? subPath.slice('/accounts/'.length) : '';
  const parts = suffix.split('/').filter(Boolean);
  const targetId = parts[0] ? decodePathParam(parts[0]) : '';
  const action = parts[1] || '';

  if (!targetId) {
    return failure(404, 'Tài khoản Admin không tồn tại.');
  }

  const isUpdate = (method === 'PUT' && !action) || (method === 'POST' && action === 'update');
  const isDelete = (method === 'DELETE' && !action) || (method === 'POST' && action === 'delete');

  if (isUpdate) {
    let body;
    try {
      body = parseJsonBody(event);
    } catch {
      return failure(400, 'Dữ liệu không hợp lệ.');
    }

    const target = await loadAccountById(targetId);
    if (!target) return failure(404, 'Tài khoản Admin không tồn tại.');
    if (target.role === 'super_admin') {
      return failure(403, 'Không thể khóa hoặc đổi mật mã tài khoản Admin cấp cao từ mục này.');
    }

    const nextDisplayName =
      body?.displayName !== undefined
        ? String(body.displayName || '').trim() || 'Admin'
        : target.displayName;
    if (nextDisplayName.length > 60) {
      return failure(400, 'Tên hiển thị tối đa 60 ký tự.');
    }

    const hasNewPin = typeof body?.pin === 'string' && body.pin.trim() !== '';
    let nextPinHash = target.pinHash;
    if (hasNewPin) {
      const cleanedPin = body.pin.trim();
      if (!pinFormat.test(cleanedPin)) {
        return failure(400, 'Mật mã mới phải gồm từ 1 đến 32 chữ số.');
      }
      const { matched: duplicate } = await findAccountMatchingPin(cleanedPin, target.id);
      if (duplicate) {
        return failure(409, 'Mật mã này đã trùng với tài khoản Admin khác. Vui lòng chọn mật mã riêng.');
      }
      nextPinHash = await hashAdminPin(cleanedPin);
    }

    const nextLocked =
      typeof body?.isLocked === 'boolean' ? body.isLocked : target.isLocked;

    let nextRole = target.role;
    if (body?.role !== undefined) {
      if (body.role === 'super_admin') {
        const pinCheck = await verifyAdminPinAction(event.headers, trustedIp, session);
        if (!pinCheck.ok) {
          return failure(pinCheck.status, pinCheck.message);
        }
        if (nextLocked) {
          return failure(400, 'Vui lòng mở khóa tài khoản trước khi nâng lên Admin cấp cao.');
        }
        nextRole = 'super_admin';
      } else if (body.role !== target.role) {
        return failure(400, 'Vai trò tài khoản không hợp lệ.');
      }
    }

    const { rows } = await query(
      `UPDATE wedding_admin_accounts
       SET display_name = $2,
           pin_hash = $3,
           is_locked = $4,
           role = $5,
           updated_at = now()
       WHERE id = $1
       RETURNING id, pin_hash, role, display_name, is_locked, created_at, updated_at`,
      [target.id, nextDisplayName, nextPinHash, nextLocked, nextRole]
    );

    let revokedSessions = 0;
    if (nextLocked || hasNewPin) {
      const revoked = await query(
        'DELETE FROM wedding_admin_sessions WHERE account_id = $1',
        [target.id]
      );
      revokedSessions = revoked.rowCount || 0;
    }

    const sessionCountRes = await query(
      'SELECT count(*)::int AS cnt FROM wedding_admin_sessions WHERE account_id = $1 AND expires_at > CURRENT_TIMESTAMP',
      [target.id]
    );
    const updatedRow = rows[0];
    return jsonResponse(
      200,
      {
        success: true,
        revokedSessions,
        account: formatPublicAccount(
          {
            id: updatedRow.id,
            pinHash: updatedRow.pin_hash,
            role: normalizeRole(updatedRow.role, updatedRow.id),
            displayName: updatedRow.display_name,
            isLocked: updatedRow.is_locked === true,
            createdAt: updatedRow.created_at,
            updatedAt: updatedRow.updated_at,
          },
          sessionCountRes.rows[0]?.cnt || 0
        ),
      },
      methods
    );
  }

  if (isDelete) {
    const pinCheck = await verifyAdminPinAction(event.headers, trustedIp, session);
    if (!pinCheck.ok) {
      return failure(pinCheck.status, pinCheck.message);
    }

    const target = await loadAccountById(targetId);
    if (!target) return failure(404, 'Tài khoản Admin không tồn tại.');
    if (target.role === 'super_admin' || target.id === session.accountId) {
      return failure(403, 'Không thể xóa tài khoản Admin cấp cao.');
    }

    await query('DELETE FROM wedding_admin_accounts WHERE id = $1', [target.id]);
    return jsonResponse(200, { success: true, deletedId: target.id }, methods);
  }

  return failure(405, 'Phương thức không được hỗ trợ.');
}

async function handleAdminSession(event, trustedIp) {
  const { headers, httpMethod } = event;
  if (httpMethod === 'OPTIONS') return preflightResponse(methods);

  const subPath = extractAdminSubPath(event);

  try {
    if (subPath === '/accounts' || subPath.startsWith('/accounts/')) {
      return await handleAccountsManagement(event, subPath, trustedIp);
    }

    if (httpMethod === 'POST') return await createSession(event, trustedIp);

    if (httpMethod === 'GET') {
      const resolved = await resolveAdminSession(headers);
      if (resolved.locked) {
        return failure(403, 'Tài khoản Admin này đã bị khóa quyền truy cập.', {
          code: 'ACCOUNT_LOCKED',
        });
      }
      if (!resolved.session) return failure(401, 'Phiên đăng nhập đã hết hạn.');
      return jsonResponse(
        200,
        {
          success: true,
          expiresAt: resolved.session.expiresAt,
          account: {
            id: resolved.session.accountId,
            role: resolved.session.role,
            displayName: resolved.session.displayName,
          },
        },
        methods
      );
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

module.exports = {
  getAdminSession,
  resolveAdminSession,
  handleAdminSession,
  hashAdminPin,
  verifyAdminPinAction,
};
