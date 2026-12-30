const { connectLambda, getStore } = require('@netlify/blobs');
const {
  STORE_NAME,
  preflightResponse,
  jsonResponse,
  extractSubPath,
  decodePathParam,
  parseJsonBody,
} = require('../lib/netlifyBackend');
const { getAdminSession, verifyAdminPinAction } = require('../lib/adminAuth');
const { getPersonalizedInvitationById } = require('../lib/cmsRepository');
const {
  countPendingMake,
  deliverMake,
  findPersonalizedRsvp,
  findPublicRsvpByClaim,
  getSideRsvpLockState,
  importLegacyRsvps,
  inviteIdPattern,
  listPublicSideWishes,
  listRsvps,
  normalizeRsvp,
  removeRsvps,
  saveRsvp,
  submissionIdPattern,
  toConfirmation,
  undoPersonalizedRsvp,
  updatePersonalizedRsvp,
  updateRsvpMealAllocation,
} = require('../lib/rsvpStore');

const allowedMethods = 'GET, POST, PUT, DELETE, OPTIONS';

function send(status, payload) {
  return jsonResponse(status, payload, allowedMethods);
}

function failure(status, message, extra = {}) {
  return send(status, { success: false, message, ...extra });
}

async function resolveRsvpInvitation(inviteId, side) {
  if (inviteId === undefined) return null;
  if (typeof inviteId !== 'string' || !inviteIdPattern.test(inviteId)) {
    throw Object.assign(new Error('Invalid invitation ID.'), { code: 'INVALID_RSVP_INVITE_ID' });
  }
  const invitation = await getPersonalizedInvitationById({ inviteId, side });
  if (!invitation) {
    throw Object.assign(new Error('Invitation not found.'), { code: 'RSVP_INVITATION_NOT_FOUND' });
  }
  return invitation;
}

async function handleSubmission(body) {
  const { invitationType } = normalizeRsvp(body);
  const invitation = await resolveRsvpInvitation(body.inviteId, invitationType);
  const rsvp = normalizeRsvp(body, invitation);
  const lockState = await getSideRsvpLockState(rsvp.invitationType);
  if (lockState.isLocked) {
    return failure(423, 'Thời hạn gửi lời chúc đã kết thúc.', {
      code: 'RSVP_LOCKED',
      locked: true,
      side: lockState.side,
    });
  }

  if (rsvp.fullName.length < 2 || rsvp.fullName.length > 80) {
    return failure(400, 'Please enter a valid full name (2–80 characters).');
  }
  if (typeof body.location === 'string' && body.location.trim().length > 100) {
    return failure(400, 'Location cannot exceed 100 characters.');
  }
  const submissionId = body.submissionId;
  if (
    submissionId !== undefined &&
    (typeof submissionId !== 'string' || !submissionIdPattern.test(submissionId))
  ) {
    return failure(400, 'Invalid RSVP submission ID.');
  }

  const { row, duplicate, updated } = await saveRsvp(rsvp, submissionId?.toLowerCase());
  if (!row) return failure(409, 'This RSVP ID was used for a different submission.');

  const confirmation = toConfirmation(row);
  const skippedMake = confirmation.makeStatus === 'skipped';

  return send(duplicate || updated ? 200 : 201, {
    success: true,
    isDuplicate: Boolean(duplicate),
    isUpdated: Boolean(updated),
    message: updated ? 'RSVP updated.' : 'RSVP confirmed.',
    flowOrder: skippedMake ? ['database'] : ['make', 'database'],
    guest: { ...confirmation, message: rsvp.message },
    confirmation,
    webhookStatus: skippedMake
      ? 'skipped'
      : confirmation.deliveredToMake
        ? 'delivered'
        : 'pending',
    persistent: true,
  });
}

async function handleGetMyPersonalizedRsvp(event) {
  const qs = event.queryStringParameters || {};
  const side =
    String(qs.side || qs.invitationType || 'bride').trim().toLowerCase() === 'groom'
      ? 'groom'
      : 'bride';
  const guest = String(qs.guest || qs.personalizedGuest || '').trim();
  const rsvpId = String(qs.id || qs.rsvpId || '').trim();
  const fullName = String(qs.fullName || '').trim();
  const sideId = String(qs.sideId || '').trim();
  const sideLabel = String(qs.sideLabel || '').trim();

  const invitation = await resolveRsvpInvitation(qs.inviteId, side);
  const lockState = await getSideRsvpLockState(side);
  let row = null;
  if (invitation) {
    row = await findPersonalizedRsvp({ invitationType: side, invitationId: qs.inviteId });
  } else if (!guest && (rsvpId || (fullName && (sideId || sideLabel)))) {
    row = await findPublicRsvpByClaim({
      invitationType: side,
      rsvpId,
      fullName,
      sideId,
      sideLabel,
    });
  }

  return send(200, {
    success: true,
    locked: lockState.isLocked,
    lockAt: lockState.lockAt,
    lockMode: lockState.lockMode,
    rsvp: row ? toConfirmation(row) : null,
  });
}

async function handleUpdateMyPersonalizedRsvp(event) {
  let body;
  try {
    body = parseJsonBody(event);
  } catch {
    return failure(400, 'Invalid JSON request body.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return failure(400, 'Invalid RSVP request body.');
  }

  const rsvp = normalizeRsvp(body);
  const invitation = await resolveRsvpInvitation(body.inviteId, rsvp.invitationType);
  const hasPublicClaim = Boolean(
    String(body.id || body.rsvpId || '').trim() ||
      String(body.originalFullName || rsvp.fullName || '').trim()
  );
  if (!invitation && (body.personalizedGuest || body.guest || !hasPublicClaim)) {
    return failure(400, 'RSVP identification required.');
  }

  const lockState = await getSideRsvpLockState(rsvp.invitationType);
  if (lockState.isLocked) {
    return failure(423, 'Thời hạn chỉnh sửa lời chúc đã kết thúc.', {
      code: 'RSVP_LOCKED',
      locked: true,
      side: lockState.side,
    });
  }

  if (rsvp.fullName.length < 2 || rsvp.fullName.length > 80) {
    return failure(400, 'Please enter a valid full name (2–80 characters).');
  }

  const { row, updated } = await updatePersonalizedRsvp(body, invitation);
  if (!row) {
    return failure(404, 'RSVP record not found.');
  }
  const confirmation = toConfirmation(row);
  return send(200, {
    success: true,
    isUpdated: Boolean(updated),
    guest: { ...confirmation, message: rsvp.message },
    confirmation,
    persistent: true,
  });
}

async function handleUndoMyPersonalizedRsvp(event) {
  let body = {};
  if (event.body) {
    try {
      body = parseJsonBody(event) || {};
    } catch {
      body = {};
    }
  }
  const qs = event.queryStringParameters || {};
  const rawSide = String(
    body.invitationType || body.side || qs.side || qs.invitationType || 'bride'
  )
    .trim()
    .toLowerCase();
  const side = rawSide === 'groom' ? 'groom' : 'bride';
  const inviteId = Object.hasOwn(body, 'inviteId') ? body.inviteId : qs.inviteId;
  const invitation = await resolveRsvpInvitation(inviteId, side);
  const personalizedGuest = String(
    body.personalizedGuest || body.guest || qs.guest || qs.personalizedGuest || ''
  ).trim();
  const rsvpId = String(body.id || body.rsvpId || qs.id || qs.rsvpId || '').trim();
  const fullName = String(body.fullName || qs.fullName || '').trim();
  const sideId = String(body.sideId || qs.sideId || '').trim();
  const sideLabel = String(body.sideLabel || qs.sideLabel || '').trim();

  if (!invitation && (personalizedGuest || (!rsvpId && !fullName))) {
    return failure(400, 'RSVP identification required.');
  }

  const lockState = await getSideRsvpLockState(side);
  if (lockState.isLocked) {
    return failure(423, 'Thời hạn hoàn tác lời chúc đã kết thúc.', {
      code: 'RSVP_LOCKED',
      locked: true,
      side: lockState.side,
    });
  }

  const result = await undoPersonalizedRsvp({
    invitationType: side,
    invitationId: invitation ? inviteId : null,
    rsvpId,
    fullName,
    sideId,
    sideLabel,
  });

  return send(200, {
    success: true,
    undone: result.undone,
    deletedId: result.deletedId || null,
  });
}

async function handlePublicSideWishes(event) {
  const qs = event.queryStringParameters || {};
  const side =
    String(qs.side || qs.invitationType || 'bride').trim().toLowerCase() === 'groom'
      ? 'groom'
      : 'bride';
  const lang = String(qs.lang || 'vi').trim().toLowerCase();

  const [lockState, wishes] = await Promise.all([
    getSideRsvpLockState(side),
    listPublicSideWishes(side, lang),
  ]);

  return send(200, {
    success: true,
    side,
    locked: lockState.isLocked,
    lockAt: lockState.lockAt,
    lockMode: lockState.lockMode,
    count: wishes.length,
    wishes,
  });
}

async function getLegacyStoredRecords(event) {
  if (Array.isArray(event.legacyRsvps)) return event.legacyRsvps;
  if (typeof event.blobs !== 'string' || !event.blobs) return [];
  connectLambda(event);
  const data = await getStore({ name: STORE_NAME, consistency: 'strong' }).get('rsvps', {
    type: 'json',
  });
  return Array.isArray(data) ? data : [];
}

exports.handler = async function (event) {
  const method = event.httpMethod;
  if (method === 'OPTIONS') return preflightResponse(allowedMethods);
  const rawPath = extractSubPath(event, 'rsvp');
  const path = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '');

  try {
    // Public endpoints for Wedding Invitation guests
    if (method === 'POST' && path === '/') {
      let body;
      try {
        body = parseJsonBody(event);
      } catch {
        return failure(400, 'Invalid JSON request body.');
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return failure(400, 'Invalid RSVP request body.');
      }
      return await handleSubmission(body);
    }

    if (path === '/mine') {
      if (method === 'GET') return await handleGetMyPersonalizedRsvp(event);
      if (method === 'PUT') return await handleUpdateMyPersonalizedRsvp(event);
      if (method === 'DELETE') return await handleUndoMyPersonalizedRsvp(event);
    }

    if (method === 'POST' && path === '/mine/update') {
      return await handleUpdateMyPersonalizedRsvp(event);
    }

    if (method === 'POST' && path === '/mine/undo') {
      return await handleUndoMyPersonalizedRsvp(event);
    }

    if (method === 'GET' && path === '/wishes') {
      return await handlePublicSideWishes(event);
    }

    // Admin-protected endpoints below
    const adminSession = await getAdminSession(event.headers);
    if (!adminSession) return failure(401, 'Admin session required.');

    if (method === 'POST' && path === '/import') {
      let body;
      try {
        body = parseJsonBody(event);
      } catch {
        return failure(400, 'Invalid JSON request body.');
      }
      const browserRecords = body?.rsvps ?? [];
      if (!Array.isArray(browserRecords) || browserRecords.length > 5000) {
        return failure(400, 'Invalid RSVP import list.');
      }
      const storedRecords = await getLegacyStoredRecords(event);
      const imported = await importLegacyRsvps(storedRecords, browserRecords);
      return send(200, { success: true, imported, persistent: true });
    }

    if (method === 'POST' && path === '/retry') {
      const sent = await deliverMake({ force: true });
      const pending = await countPendingMake();
      return send(200, { success: true, sent, pending });
    }

    const invitationType = String(event.queryStringParameters?.invitationType || '')
      .trim()
      .toLowerCase();
    if (invitationType && !['bride', 'groom'].includes(invitationType)) {
      return failure(400, 'Invalid wedding invitation type.');
    }

    if (method === 'GET' && path === '/') {
      const recentGuests = await listRsvps(invitationType);
      return send(200, {
        success: true,
        count: recentGuests.length,
        recentGuests,
        persistent: true,
      });
    }

    if (
      (method === 'POST' && path === '/meal') ||
      (method === 'PUT' && /^\/[^/]+\/meal$/.test(path))
    ) {
      let body = {};
      try {
        body = parseJsonBody(event) || {};
      } catch {
        return failure(400, 'Invalid JSON request body.');
      }
      const targetId =
        path === '/meal'
          ? String(body.id || '').trim()
          : decodePathParam(path.slice(1, -5));
      if (!targetId) return failure(400, 'Invalid RSVP ID.');
      const updated = await updateRsvpMealAllocation(targetId, body);
      if (!updated) return failure(404, 'Không tìm thấy xác nhận tham dự.');
      return send(200, { success: true, rsvp: updated, persistent: true });
    }

    if (method === 'DELETE' || (method === 'POST' && path === '/delete')) {
      if (adminSession.role !== 'super_admin') {
        return failure(403, 'Chỉ Admin cấp cao mới có quyền xóa lời chúc & xác nhận tham dự.');
      }
      const pinCheck = await verifyAdminPinAction(
        event.headers,
        event.headers?.['x-nf-client-connection-ip'],
        adminSession
      );
      if (!pinCheck.ok) {
        return failure(pinCheck.status, pinCheck.message);
      }

      let body = {};
      if (event.body) {
        try {
          body = parseJsonBody(event) || {};
        } catch {
          body = {};
        }
      }
      const idsFromBody = Array.isArray(body?.ids) ? body.ids : null;
      const bodyInvType = String(body?.invitationType || '').trim().toLowerCase();
      const targetInvType = invitationType || (['bride', 'groom'].includes(bodyInvType) ? bodyInvType : '');

      const id =
        path === '/' || path === '/delete'
          ? String(body?.id || event.queryStringParameters?.id || '').trim()
          : decodePathParam(path);
      if (!id && path !== '/' && path !== '/delete') return failure(400, 'Invalid RSVP ID.');
      const count = await removeRsvps(id, targetInvType, idsFromBody);
      return send(200, { success: true, count, persistent: true });
    }

    return failure(404, 'RSVP endpoint not found.');
  } catch (error) {
    if (error.code === 'INVALID_RSVP_INVITE_ID') return failure(400, 'Invalid invitation ID.');
    if (error.code === 'INVALID_MEAL_COUNT') return failure(400, error.message || 'Số phần ăn không hợp lệ.');
    if (error.code === 'RSVP_INVITATION_NOT_FOUND') return failure(404, 'Invitation not found.');
    console.error('RSVP operation failed:', error.code || error.name);
    return failure(503, 'Unable to process RSVP request right now. Please try again.');
  }
};
