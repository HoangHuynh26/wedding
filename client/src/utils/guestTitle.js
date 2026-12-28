// Only expand a standalone title at the start of an invitation name.
export function expandGuestTitle(name) {
  return String(name || '').trim()
    .replace(/^v(?:\s*\/\s*)?c(?=\s|$)/iu, 'Vợ Chồng')
    .replace(/^g[dđ](?=\s|$)/iu, 'Gia đình');
}
