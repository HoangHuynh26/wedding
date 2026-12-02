import { resolveApiBaseUrl } from '../utils/apiUrl';

export const ADMIN_SESSION_KEY = 'wedding.admin.session';
export const ADMIN_SESSION_CLEARED = 'wedding:admin-session-cleared';
const tokenFormat = /^[0-9a-f]{64}$/;
let temporarySession = null;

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
  return validSession(session) ? session : null;
}

export function storeAdminSession({ token, expiresAt }) {
  const session = { token, expiresAt };
  if (!validSession(session)) throw new Error('Phiên đăng nhập không hợp lệ.');

  try {
    window.localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
    temporarySession = null;
  } catch {
    temporarySession = session;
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
  window.dispatchEvent(new Event(ADMIN_SESSION_CLEARED));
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
    throw Object.assign(new Error(message), { status: response.status });
  }
  return payload;
}

export async function unlockAdmin(pin) {
  return storeAdminSession(await requestSession('POST', { pin }));
}

export async function validateAdminSession(session, signal) {
  const { expiresAt } = await requestSession('GET', { token: session.token, signal });
  const verified = { token: session.token, expiresAt };
  if (!validSession(verified)) throw Object.assign(new Error('Phiên đăng nhập đã hết hạn.'), { status: 401 });
  return verified;
}
