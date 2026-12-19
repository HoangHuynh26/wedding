import { resolveApiBaseUrl } from '../utils/apiUrl';

export const ADMIN_SESSION_KEY = 'wedding.admin.session';
export const ADMIN_SESSION_CLEARED = 'wedding:admin-session-cleared';
export const ADMIN_SESSION_UPDATED = 'wedding:admin-session-updated';
const tokenFormat = /^[0-9a-f]{64}$/;
let temporarySession = null;

function normalizeAccount(rawAccount) {
  if (!rawAccount || typeof rawAccount !== 'object') {
    return { id: 'admin', role: 'admin', displayName: 'Admin' };
  }
  const role = rawAccount.role === 'super_admin' || rawAccount.id === 'super_admin'
    ? 'super_admin'
    : 'admin';
  const rawName = String(rawAccount.displayName || '').trim();
  const displayName = rawName || (role === 'super_admin' ? 'Hoàng Huynh' : 'Admin');
  return {
    id: String(rawAccount.id || (role === 'super_admin' ? 'super_admin' : 'admin')),
    role,
    displayName,
  };
}

function readSavedSession() {
  if (temporarySession) return temporarySession;
  try {
    return JSON.parse(window.localStorage.getItem(ADMIN_SESSION_KEY));
  } catch {
    return null;
  }
}

function validSession(session) {
  return typeof session?.token === 'string' &&
    tokenFormat.test(session.token) &&
    Number.isSafeInteger(session.expiresAt) &&
    session.expiresAt > Date.now();
}

export function readAdminSession() {
  const session = readSavedSession();
  if (!validSession(session)) return null;
  return {
    token: session.token,
    expiresAt: session.expiresAt,
    account: normalizeAccount(session.account),
  };
}

export function getCurrentAdminAccount() {
  return readAdminSession()?.account || { id: 'admin', role: 'admin', displayName: 'Admin' };
}

export function isSuperAdminSession() {
  return getCurrentAdminAccount().role === 'super_admin';
}

export function storeAdminSession({ token, expiresAt, account }) {
  const existing = readSavedSession();
  const resolvedAccount = account ? normalizeAccount(account) : normalizeAccount(existing?.account);
  const session = { token, expiresAt, account: resolvedAccount };
  if (!validSession(session)) throw new Error('Phiên đăng nhập không hợp lệ.');

  try {
    window.localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
    temporarySession = null;
  } catch {
    temporarySession = session;
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ADMIN_SESSION_UPDATED, { detail: session }));
  }
  return session;
}

export function clearAdminSession(expectedToken) {
  if (expectedToken && readSavedSession()?.token !== expectedToken) return;
  temporarySession = null;
  try {
    window.localStorage.removeItem(ADMIN_SESSION_KEY);
  } catch {
    // The in-memory session has already been cleared.
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ADMIN_SESSION_CLEARED));
  }
}

export function getAdminAuthorization() {
  const session = readAdminSession();
  return session ? { Authorization: `Bearer ${session.token}` } : {};
}

async function requestSession(method, { pin, token, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (pin !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${resolveApiBaseUrl()}/api/admin/session`, {
    method,
    headers,
    body: pin === undefined ? undefined : JSON.stringify({ pin }),
    cache: 'no-store',
    signal,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    const message = payload?.message || 'Không thể kết nối trang Admin. Vui lòng thử lại.';
    throw Object.assign(new Error(message), { status: response.status, code: payload?.code });
  }
  return payload;
}

async function requestAdminAccounts(path, { method = 'GET', body = undefined, extraHeaders = {} } = {}) {
  const session = readAdminSession();
  if (!session) {
    clearAdminSession();
    throw Object.assign(new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'), {
      status: 401,
    });
  }

  const headers = {
    Accept: 'application/json',
    Authorization: `Bearer ${session.token}`,
    ...extraHeaders,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${resolveApiBaseUrl()}/api/admin/session${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    if (response.status === 401 || payload?.code === 'ACCOUNT_LOCKED') {
      clearAdminSession(session.token);
    }
    const message = payload?.message || 'Không thể xử lý yêu cầu quản lý tài khoản Admin.';
    throw Object.assign(new Error(message), { status: response.status, code: payload?.code });
  }
  return payload;
}

export async function unlockAdmin(pin) {
  return storeAdminSession(await requestSession('POST', { pin }));
}

export async function verifyAdminPin(pin) {
  const session = readAdminSession();
  if (!session) {
    clearAdminSession();
    throw Object.assign(new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'), {
      status: 401,
    });
  }

  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${session.token}`,
  };

  const response = await fetch(`${resolveApiBaseUrl()}/api/admin/session`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ pin, verifyOnly: true }),
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok || !payload?.success) {
    if ((response.status === 401 && payload?.code === 'SESSION_EXPIRED') || payload?.code === 'ACCOUNT_LOCKED') {
      clearAdminSession(session.token);
    }
    const message = payload?.message || 'Mật mã Admin không đúng. Vui lòng thử lại.';
    throw Object.assign(new Error(message), { status: response.status, code: payload?.code });
  }

  if (payload.token && payload.expiresAt) {
    storeAdminSession({
      token: payload.token,
      expiresAt: payload.expiresAt,
      account: payload.account || session.account,
    });
  }
  return true;
}

export async function validateAdminSession(session, signal) {
  const { expiresAt, account } = await requestSession('GET', { token: session.token, signal });
  const verified = {
    token: session.token,
    expiresAt,
    account: account ? normalizeAccount(account) : normalizeAccount(session.account),
  };
  if (!validSession(verified)) throw Object.assign(new Error('Phiên đăng nhập đã hết hạn.'), { status: 401 });
  return verified;
}

export async function listAdminAccounts() {
  const data = await requestAdminAccounts('/accounts', { method: 'GET' });
  return Array.isArray(data.accounts) ? data.accounts : [];
}

export async function createAdminAccount({ displayName, pin }) {
  const data = await requestAdminAccounts('/accounts', {
    method: 'POST',
    body: { displayName, pin },
  });
  return data.account;
}

export async function updateAdminAccount(id, patch, adminPin = '') {
  const data = await requestAdminAccounts(`/accounts/${encodeURIComponent(id)}/update`, {
    method: 'POST',
    body: patch,
    extraHeaders: adminPin ? { 'X-Admin-Pin': String(adminPin).trim() } : {},
  });
  return data;
}

export async function deleteAdminAccount(id, adminPin) {
  const data = await requestAdminAccounts(`/accounts/${encodeURIComponent(id)}/delete`, {
    method: 'POST',
    body: {},
    extraHeaders: adminPin ? { 'X-Admin-Pin': String(adminPin).trim() } : {},
  });
  return data;
}

export async function logoutAdmin() {
  const session = readAdminSession();
  clearAdminSession();
  if (!session?.token) return;
  try {
    await fetch(`${resolveApiBaseUrl()}/api/admin/session`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${session.token}`,
      },
      cache: 'no-store',
      keepalive: true,
    });
  } catch {
    // Local session is already cleared; ignore transient network error on logout.
  }
}
