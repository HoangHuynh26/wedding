/**
 * Resolve API base URL for same-origin Netlify hosting vs local Express dev server.
 * When deployed on any non-localhost domain (e.g. *.netlify.app or a custom domain),
 * accidental localhost VITE_API_URL values are ignored so requests hit same-origin '/api/*'.
 */
export function resolveApiBaseUrl() {
  const configured = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  if (!configured) return '';

  if (typeof window !== 'undefined') {
    const pageHost = window.location.hostname;
    const isLocalPage =
      pageHost === 'localhost' || pageHost === '127.0.0.1' || pageHost === '[::1]';
    const targetsLocalApi = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(configured);
    if (!isLocalPage && targetsLocalApi) {
      return '';
    }
  }

  return configured;
}
