const { randomUUID } = require('node:crypto');
const {
  preflightResponse,
  jsonResponse,
  extractSubPath,
  decodePathParam,
  parseJsonBody,
  formatDisplayVN,
} = require('../lib/netlifyBackend');
const { getAdminSession } = require('../lib/adminAuth');
const {
  importLegacySettings,
  importLegacyInvitations,
  readSettings,
  saveSettings,
  readInvitations,
  saveInvitation,
  deleteInvitations,
  verifyInvitationInDb,
} = require('../lib/cmsRepository');

const ALLOWED_METHODS = 'GET, POST, PUT, DELETE, OPTIONS';

function respond(status, body) {
  return jsonResponse(status, body, ALLOWED_METHODS);
}

function failure(status, message) {
  return respond(status, { success: false, message });
}

async function handleSettings(event) {
  if (event.httpMethod === 'GET') {
    await importLegacySettings(event);
    return respond(200, { success: true, ...(await readSettings()), persistent: true });
  }
  if (event.httpMethod !== 'PUT') return failure(405, 'Phương thức không được hỗ trợ.');
  if (!(await getAdminSession(event.headers))) return failure(401, 'Phiên Admin đã hết hạn.');

  const { settings, revision } = parseJsonBody(event) || {};
  if (!settings || typeof settings !== 'object' || Array.isArray(settings) ||
      !Number.isInteger(revision) || revision < 0 || revision >= 2147483647) {
    return failure(400, 'Nội dung hoặc phiên bản cấu hình không hợp lệ.');
  }
  if (Buffer.byteLength(JSON.stringify(settings), 'utf8') > 5 * 1024 * 1024) {
    return failure(413, 'Cấu hình vượt quá giới hạn 5MB. Vui lòng giảm kích thước ảnh tải lên.');
  }

  if (revision === 0) {
    await importLegacySettings(event);
  }
  const saved = await saveSettings(settings, revision);
  if (!saved) {
    return failure(409, 'Thiết bị khác đã lưu bản mới. Hãy đồng bộ trước khi áp dụng lại thay đổi.');
  }
  return respond(200, { success: true, ...saved, persistent: true });
}

async function handleInvitations(event, subPath) {
  if (!(await getAdminSession(event.headers))) return failure(401, 'Phiên Admin đã hết hạn.');
  await importLegacyInvitations(event);

  if (event.httpMethod === 'GET' && subPath === '/invitations') {
    const invitations = await readInvitations();
    return respond(200, { success: true, count: invitations.length, invitations, persistent: true });
  }

  if (event.httpMethod === 'POST' && subPath === '/invitations') {
    const body = parseJsonBody(event) || {};
    const guestName = String(body.guestName || '').trim();
    const url = String(body.url || '').trim();
    const id = String(body.id || randomUUID()).trim();
    if (!id || id.length > 128 || !guestName || !url ||
       Buffer.byteLength(JSON.stringify(body), 'utf8') > 16 * 1024) {
      return failure(400, 'Tên khách hoặc liên kết thiệp không hợp lệ.');
    }

    const created = new Date(body.createdAt || Date.now());
    const createdAt = Number.isNaN(created.getTime()) ? new Date() : created;
    const record = {
      id,
      side: body.side === 'groom' ? 'groom' : 'bride',
      guestName,
      inviter: String(body.inviter || '').trim(),
      lang: body.lang || 'vi',
      langLabel: body.langLabel || 'Tiếng Việt',
      langFlag: body.langFlag || '🇻🇳',
      songId: body.songId || 'young-and-beautiful',
      songTitle: body.songTitle || 'Young and Beautiful',
      songArtist: body.songArtist || 'Lana Del Rey',
      url,
      createdAt: createdAt.toISOString(),
      createdDisplay: body.createdDisplay || formatDisplayVN(createdAt),
    };
    const savedRecord = await saveInvitation(record, createdAt);
    return respond(201, { success: true, invitation: savedRecord || record, persistent: true });
  }

  if (event.httpMethod === 'DELETE') {
    const id = decodePathParam(subPath.slice('/invitations'.length)) ||
      String(event.queryStringParameters?.id || '').trim();
    const side = String(event.queryStringParameters?.side || '').trim().toLowerCase();
    if (side && side !== 'bride' && side !== 'groom') return failure(400, 'Bên mời không hợp lệ.');
    const deleted = await deleteInvitations(id, side);
    return respond(200, { success: true, deleted, persistent: true });
  }

  return failure(405, 'Phương thức không được hỗ trợ.');
}

async function handleVerifyInvitation(event) {
  if (event.httpMethod !== 'GET') return failure(405, 'Phương thức không được hỗ trợ.');
  const q = event.queryStringParameters || {};
  const side = String(q.side || '').trim().toLowerCase() === 'groom' ? 'groom' : 'bride';
  const guestName = String(q.guest || '').trim();
  const inviter = String(q.inviter || '').trim();
  const rawLang = String(q.lang || 'vi').trim().toLowerCase();
  const lang = rawLang === 'zh' ? 'zh' : rawLang === 'en' ? 'en' : 'vi';
  const songId = String(q.music || '').trim().toLowerCase();
  const inviteIds = event.multiValueQueryStringParameters?.inviteId;
  const inviteId = q.inviteId;
  if (inviteIds?.length > 1) return respond(200, { success: true, valid: false });

  if (guestName.length > 160 || inviter.length > 160 || songId.length > 120) {
    return respond(200, { success: true, valid: false });
  }

  const valid = await verifyInvitationInDb({ side, guestName, inviter, lang, songId, inviteId });
  return respond(200, { success: true, valid });
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') return preflightResponse(ALLOWED_METHODS);
  const subPath = extractSubPath(event, 'cms').replace(/\/$/, '');

  try {
    if (subPath === '/settings') return await handleSettings(event);
    if (subPath === '/verify-invitation') return await handleVerifyInvitation(event);
    if (subPath === '/invitations' || subPath.startsWith('/invitations/')) {
      return await handleInvitations(event, subPath);
    }
    return failure(404, 'Đường dẫn CMS không tồn tại.');
  } catch (error) {
    if (error instanceof SyntaxError) return failure(400, 'Dữ liệu JSON không hợp lệ.');
    console.error('[cms] Request failed:', error.code || error.name);
    const message = error.code === 'DATABASE_NOT_CONFIGURED'
      ? 'Máy chủ chưa sẵn sàng kết nối dữ liệu.'
      : 'Chưa thể cập nhật nội dung thiệp. Vui lòng thử lại.';
    return failure(503, message);
  }
};
