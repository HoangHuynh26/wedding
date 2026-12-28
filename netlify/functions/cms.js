const { randomUUID } = require('node:crypto');
const {
  preflightResponse,
  jsonResponse,
  extractSubPath,
  decodePathParam,
  parseJsonBody,
  formatDisplayVN,
  resolveRecordDate,
} = require('../lib/netlifyBackend');
const { getAdminSession, verifyAdminPinAction } = require('../lib/adminAuth');
const {
  importLegacySettings,
  importLegacyInvitations,
  readSettings,
  saveSettings,
  readInvitations,
  saveInvitation,
  updateInvitationDetails,
  deleteInvitations,
  deleteInvitationsByIds,
  incrementInvitationView,
  incrementSiteVisit,
  getSiteVisits,
  resolveVerifiedInvitation,
} = require('../lib/cmsRepository');

const ALLOWED_METHODS = 'GET, POST, PUT, DELETE, OPTIONS';

function respond(status, body) {
  return jsonResponse(status, body, ALLOWED_METHODS);
}

function failure(status, message) {
  return respond(status, { success: false, message });
}

function isInvitationId(id) {
  return typeof id === 'string' && id.trim().length > 0 && id.length <= 128 && !/[\x00-\x1F\x7F]/.test(id);
}

function isInvitationSide(side) {
  return side === 'bride' || side === 'groom';
}

const invitationTextFields = {
  guestName: [160, false],
  inviter: [160, true],
  lang: [2, false],
  langLabel: [80, false],
  langFlag: [16, false],
  songId: [120, false],
  songTitle: [240, true],
  songArtist: [160, true],
};

function readInvitationChanges(body) {
  const changes = {};
  for (const [key, [maxLength, allowEmpty]] of Object.entries(invitationTextFields)) {
    if (!Object.hasOwn(body, key)) continue;
    if (typeof body[key] !== 'string') return null;
    const value = body[key].trim().normalize('NFC');
    if ((!allowEmpty && !value) || value.length > maxLength || /[\x00-\x1F\x7F]/.test(value)) return null;
    changes[key] = value;
  }
  if (changes.lang && !['vi', 'en', 'zh'].includes(changes.lang)) return null;
  if (changes.songId) {
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(changes.songId)) return null;
    changes.songId = changes.songId.toLowerCase();
  }
  return Object.keys(changes).length ? changes : null;
}

async function handleSettings(event) {
  if (event.httpMethod === 'GET') {
    await importLegacySettings(event);
    return respond(200, { success: true, ...(await readSettings()), persistent: true });
  }
  if (event.httpMethod !== 'PUT') return failure(405, 'Phương thức không được hỗ trợ.');
  const session = await getAdminSession(event.headers);
  if (!session) return failure(401, 'Phiên Admin đã hết hạn.');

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

  // Only Super Admin may add/delete music tracks or toggle section visibility
  let effectiveSettings = settings;
  if (session.role !== 'super_admin') {
    const existing = await readSettings();
    const serverSettings = existing?.settings || {};
    effectiveSettings = {
      ...settings,
      music: {
        ...(settings.music || {}),
        customTracks: Array.isArray(serverSettings.music?.customTracks)
          ? serverSettings.music.customTracks
          : [],
        deletedTrackIds: Array.isArray(serverSettings.music?.deletedTrackIds)
          ? serverSettings.music.deletedTrackIds
          : [],
      },
      bride: settings.bride
        ? {
            ...settings.bride,
            sectionVisibility:
              serverSettings.bride?.sectionVisibility &&
              typeof serverSettings.bride.sectionVisibility === 'object'
                ? serverSettings.bride.sectionVisibility
                : {},
          }
        : settings.bride,
      groom: settings.groom
        ? {
            ...settings.groom,
            sectionVisibility:
              serverSettings.groom?.sectionVisibility &&
              typeof serverSettings.groom.sectionVisibility === 'object'
                ? serverSettings.groom.sectionVisibility
                : {},
          }
        : settings.groom,
    };
  }

  const saved = await saveSettings(effectiveSettings, revision);
  if (!saved) {
    return failure(409, 'Thiết bị khác đã lưu bản mới. Hãy đồng bộ trước khi áp dụng lại thay đổi.');
  }
  return respond(200, { success: true, ...saved, persistent: true });
}

async function handleInvitations(event, subPath) {
  const session = await getAdminSession(event.headers);
  if (!session) return failure(401, 'Phiên Admin đã hết hạn.');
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

    const createdAt = resolveRecordDate({ ...body, id });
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
      createdDisplay: formatDisplayVN(createdAt),
    };
    const savedRecord = await saveInvitation(record, createdAt);
    return respond(201, { success: true, invitation: savedRecord || record, persistent: true });
  }

  if (event.httpMethod === 'POST' && subPath === '/invitations/delete') {
    if (session.role !== 'admin' && session.role !== 'super_admin') {
      return failure(403, 'Tài khoản này không có quyền xóa thiệp mời.');
    }
    const { side, ids } = parseJsonBody(event) || {};
    if (!isInvitationSide(side) || !Array.isArray(ids) || ids.length === 0 ||
        ids.length > 5000 || !ids.every(isInvitationId)) {
      return failure(400, 'Vui lòng chọn các thiệp hợp lệ thuộc cùng một bên mời.');
    }
    if (session.role === 'super_admin') {
      const pinCheck = await verifyAdminPinAction(event.headers, event.headers?.['x-nf-client-connection-ip'], session);
      if (!pinCheck.ok) return failure(pinCheck.status, pinCheck.message);
    }
    const selectedIds = Array.from(new Set(ids.map((id) => id.trim())));
    const deleted = await deleteInvitationsByIds({ side, ids: selectedIds });
    return respond(200, { success: true, ...deleted, deleted: deleted.count, persistent: true });
  }

  if (event.httpMethod === 'PUT' && subPath.startsWith('/invitations/')) {
    if (session.role !== 'admin' && session.role !== 'super_admin') {
      return failure(403, 'Tài khoản này không có quyền sửa thiệp mời.');
    }
    const segment = subPath.slice('/invitations/'.length);
    const id = decodePathParam(segment);
    const body = parseJsonBody(event) || {};
    const changes = readInvitationChanges(body);
    if (!isInvitationId(id) || segment.includes('/') || !isInvitationSide(body.side) || !changes) {
      return failure(400, 'Thông tin thiệp mời không hợp lệ.');
    }
    const invitation = await updateInvitationDetails({ id, side: body.side, ...changes });
    if (!invitation) return failure(404, 'Không tìm thấy thiệp mời của bên đã chọn.');
    return respond(200, { success: true, invitation, persistent: true });
  }

  if (event.httpMethod === 'DELETE') {
    if (session.role !== 'super_admin') {
      return failure(403, 'Chỉ Admin cấp cao mới có quyền xóa thiệp mời cá nhân hóa.');
    }
    const pinCheck = await verifyAdminPinAction(
      event.headers,
      event.headers?.['x-nf-client-connection-ip'],
      session
    );
    if (!pinCheck.ok) {
      return failure(pinCheck.status, pinCheck.message);
    }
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
  const opening = event.httpMethod === 'POST';
  if (!opening && event.httpMethod !== 'GET') return failure(405, 'Phương thức không được hỗ trợ.');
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

  const result = await resolveVerifiedInvitation({ side, guestName, inviter, lang, songId, inviteId });
  // Only a uniquely verified invitation can receive a view. GET is read-only.
  if (opening && result.valid && result.id) {
    try {
      if (!(await getAdminSession(event.headers))) {
        const view = await incrementInvitationView({ side, inviteId: result.id });
        if (!view.counted) console.warn('[cms] Verified invitation view was not recorded');
      }
    } catch (error) {
      // Analytics must never prevent guests from opening their invitation.
      console.warn('[cms] Invitation view failed', error.code || error.name);
    }
  }
  return respond(200, { success: true, ...result });
}

async function handleTrackInvitationView(event) {
  if (event.httpMethod !== 'POST') return failure(405, 'Phương thức không được hỗ trợ.');
  // Never count views from logged-in Admin sessions
  if (await getAdminSession(event.headers)) {
    return respond(200, { success: true, counted: false, skippedAdmin: true });
  }
  const body = parseJsonBody(event) || {};
  const side = String(body.side || '').trim().toLowerCase() === 'groom' ? 'groom' : 'bride';
  const inviteId = String(body.inviteId || '').trim();
  const guestName = String(body.guestName || '').trim();
  if ((!inviteId && !guestName) || inviteId.length > 128 || guestName.length > 160) {
    return respond(200, { success: true, counted: false });
  }
  const result = await incrementInvitationView({ side, inviteId, guestName });
  return respond(200, { success: true, ...result });
}

async function handleTrackSiteVisit(event) {
  if (event.httpMethod !== 'POST') return failure(405, 'Phương thức không được hỗ trợ.');
  // Never count visits from logged-in Admin sessions
  if (await getAdminSession(event.headers)) {
    return respond(200, { success: true, counted: false, skippedAdmin: true });
  }
  const body = parseJsonBody(event) || {};
  const pageKey = String(body.pageKey || body.side || '').trim().toLowerCase() === 'groom' ? 'groom' : 'bride';
  const result = await incrementSiteVisit(pageKey);
  return respond(200, { success: true, ...result });
}

async function handleGetSiteVisits(event) {
  if (event.httpMethod !== 'GET') return failure(405, 'Phương thức không được hỗ trợ.');
  const session = await getAdminSession(event.headers);
  if (!session) return failure(401, 'Vui lòng đăng nhập Admin.');
  const visits = await getSiteVisits();
  return respond(200, { success: true, visits });
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') return preflightResponse(ALLOWED_METHODS);
  const subPath = extractSubPath(event, 'cms').replace(/\/$/, '');

  try {
    if (subPath === '/settings') return await handleSettings(event);
    if (subPath === '/verify-invitation') return await handleVerifyInvitation(event);
    if (subPath === '/track-view') return await handleTrackInvitationView(event);
    if (subPath === '/track-visit') return await handleTrackSiteVisit(event);
    if (subPath === '/visits') return await handleGetSiteVisits(event);
    if (subPath === '/invitations' || subPath.startsWith('/invitations/')) {
      return await handleInvitations(event, subPath);
    }
    return failure(404, 'Đường dẫn CMS không tồn tại.');
  } catch (error) {
    if (error instanceof SyntaxError) return failure(400, 'Dữ liệu JSON không hợp lệ.');
    if (error.code === 'INVITATION_URL_MISSING') return failure(409, 'Thiệp này chưa có liên kết để cập nhật.');
    console.error('[cms] Request failed:', error.code || error.name);
    const message = error.code === 'DATABASE_NOT_CONFIGURED'
      ? 'Máy chủ chưa sẵn sàng kết nối dữ liệu.'
      : 'Chưa thể cập nhật nội dung thiệp. Vui lòng thử lại.';
    return failure(503, message);
  }
};
