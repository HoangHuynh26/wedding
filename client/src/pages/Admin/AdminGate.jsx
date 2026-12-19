import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import {
  ADMIN_SESSION_CLEARED,
  ADMIN_SESSION_KEY,
  clearAdminSession,
  readAdminSession,
  storeAdminSession,
  unlockAdmin,
  validateAdminSession,
} from '../../services/adminSession';
import styles from './AdminGate.module.css';

function AdminWorkspaceShell() {
  return (
    <div className={styles.workspaceFallback} aria-busy="true">
      <aside className={styles.workspaceSidebar} aria-hidden="true" />
      <div className={styles.workspaceMain}>
        <div className={styles.workspaceHeader} aria-hidden="true" />
      </div>
    </div>
  );
}

function AdminPinForm({ onUnlock, restoreError }) {
  const pinRef = useRef(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [edited, setEdited] = useState(false);
  const message = error || (!edited && restoreError);

  useEffect(() => {
    void import('./Admin');
  }, []);

  function handlePinChange(event) {
    const input = event.currentTarget;
    input.value = input.value.replace(/[^0-9]/g, '');
    setError('');
    setEdited(true);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (checking) return;

    const input = pinRef.current;
    const pin = input.value;
    setEdited(true);
    if (!pin) {
      setError('Vui lòng nhập mã truy cập.');
      input.focus();
      return;
    }

    setChecking(true);
    setError('');
    try {
      const session = await unlockAdmin(pin);
      onUnlock(session);
    } catch (requestError) {
      setError(
        requestError?.status
          ? requestError.message
          : 'Không thể kiểm tra mã. Vui lòng thử lại.'
      );
      input.focus();
    } finally {
      input.value = '';
      setChecking(false);
    }
  }

  return (
    <main className={styles.screen}>
      <form
        className={styles.panel}
        aria-labelledby="admin-unlock-title"
        aria-busy={checking}
        onSubmit={handleSubmit}
        noValidate
      >
        <div className={styles.lockIcon} aria-hidden="true">
          <LockKeyhole size={22} strokeWidth={1.7} />
        </div>
        <h1 id="admin-unlock-title" className={styles.title}>Mở khóa Admin</h1>
        <p className={styles.subtitle}>Mỗi lần mở khóa có hiệu lực trong 24 giờ.</p>

        <label className={styles.label} htmlFor="admin-pin">Mã truy cập</label>
        <input
          ref={pinRef}
          id="admin-pin"
          className={styles.pinInput}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          aria-describedby={message ? 'admin-pin-message' : undefined}
          aria-invalid={error ? true : undefined}
          placeholder="Nhập mã số"
          readOnly={checking}
          maxLength={32}
          onChange={handlePinChange}
          required
        />

        {message && (
          <p id="admin-pin-message" className={styles.error} role="alert">{message}</p>
        )}

        <button
          className={styles.submit}
          type="submit"
          disabled={checking}
        >
          {checking ? 'Đang kiểm tra…' : 'Mở Admin'}
        </button>
      </form>
    </main>
  );
}

export default function AdminGate() {
  // Optimistically hydrate unexpired local 24h session immediately on mount so reloading `/admin`
  // NEVER flashes the "Mở khóa Admin / Đang kiểm tra phiên đăng nhập..." screen.
  const [session, setSession] = useState(() => readAdminSession());
  const [restoreError, setRestoreError] = useState('');

  useEffect(() => {
    let pending;

    function resetSession() {
      pending?.abort();
      setSession(null);
      setRestoreError('');
    }

    async function revalidateSession() {
      pending?.abort();
      const saved = readAdminSession();
      if (!saved) {
        setSession(null);
        return;
      }

      // Render Admin immediately using the unexpired local session, then verify silently in background
      setSession((current) =>
        current?.token === saved.token && current?.expiresAt === saved.expiresAt ? current : saved
      );
      setRestoreError('');

      const controller = new AbortController();
      pending = controller;
      try {
        const verified = await validateAdminSession(saved, controller.signal);
        if (!controller.signal.aborted && readAdminSession()?.token === verified.token) {
          storeAdminSession(verified);
          setSession(verified);
        }
      } catch (requestError) {
        if (controller.signal.aborted) return;
        if (requestError?.status === 401 || requestError?.status === 403) {
          clearAdminSession(saved.token);
          setRestoreError(
            requestError?.status === 403
              ? requestError.message || 'Tài khoản Admin này đã bị khóa quyền truy cập.'
              : 'Phiên đăng nhập đã hết hạn. Vui lòng nhập lại mã truy cập.'
          );
        }
      }
    }

    function syncStorage(event) {
      if (event.key === ADMIN_SESSION_KEY || event.key === null) void revalidateSession();
    }

    window.addEventListener('storage', syncStorage);
    window.addEventListener(ADMIN_SESSION_CLEARED, resetSession);
    void revalidateSession();

    return () => {
      pending?.abort();
      window.removeEventListener('storage', syncStorage);
      window.removeEventListener(ADMIN_SESSION_CLEARED, resetSession);
    };
  }, []);

  useEffect(() => {
    if (!session) return undefined;
    const { token, expiresAt } = session;

    function checkExpiry() {
      if (Date.now() >= expiresAt) clearAdminSession(token);
    }

    const timer = window.setTimeout(checkExpiry, Math.max(0, expiresAt - Date.now()));
    window.addEventListener('focus', checkExpiry);
    window.addEventListener('pageshow', checkExpiry);
    document.addEventListener('visibilitychange', checkExpiry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', checkExpiry);
      window.removeEventListener('pageshow', checkExpiry);
      document.removeEventListener('visibilitychange', checkExpiry);
    };
  }, [session]);

  return session
    ? (
      <Suspense fallback={<AdminWorkspaceShell />}>
        <Outlet />
      </Suspense>
    )
    : <AdminPinForm onUnlock={setSession} restoreError={restoreError} />;
}
