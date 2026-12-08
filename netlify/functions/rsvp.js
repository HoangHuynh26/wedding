const { connectLambda, getStore } = require('@netlify/blobs');
const {
  STORE_NAME,
  preflightResponse,
  jsonResponse,
  extractSubPath,
  decodePathParam,
  parseJsonBody,
} = require('../lib/netlifyBackend');
const { getAdminSession } = require('../lib/adminAuth');
const { getPersonalizedInvitationById } = require('../lib/cmsRepository');
const {
  countPendingMake,
  deliverMake,
  importLegacyRsvps,
  listRsvps,
  normalizeRsvp,
  removeRsvps,
  saveRsvp,
  submissionIdPattern,
  toConfirmation,
} = require('../lib/rsvpStore');

const allowedMethods = 'GET, POST, DELETE, OPTIONS';

function send(status, payload) {
  return jsonResponse(status, payload, allowedMethods);
}

function failure(status, message) {
  return send(status, { success: false, message });
}

async function handleSubmission(body) {
  const rsvp = normalizeRsvp(body);
  if (rsvp.fullName.length < 2 || rsvp.fullName.length > 80) {
    return failure(400, 'Please enter a valid full name (2–80 characters).');
  }
  if (typeof body.location === 'string' && body.location.trim().length > 100) {
    return failure(400, 'Location cannot exceed 100 characters.');
  }
  if (body.inviteId !== undefined) {
    const card = await getPersonalizedInvitationById({ inviteId: body.inviteId, side: rsvp.invitationType });
    if (!card) return failure(400, 'Invalid invitation ID.');
    rsvp.invitationId = card.id;
  }
  const submissionId = body.submissionId;
  if (submissionId !== undefined && (typeof submissionId !== 'string' || !submissionIdPattern.test(submissionId))) {
    return failure(400, 'Invalid RSVP submission ID.');
  }
  // Sequential RSVP flow: 1) Send to Make.com webhook FIRST -> 2) Save to Neon PostgreSQL SECOND
  const { row, duplicate } = await saveRsvp(rsvp, submissionId?.toLowerCase());
  if (!row) return failure(409, 'This invitation or RSVP ID already has a different confirmation.');

  const confirmation = toConfirmation(row);
  const skippedMake = confirmation.makeStatus === 'skipped';

  return send(duplicate ? 200 : 201, {
    success: true,
    isDuplicate: duplicate,
    message: 'RSVP confirmed.',
    flowOrder: skippedMake ? ['database'] : ['make', 'database'],
    guest: { ...confirmation, message: rsvp.message },
    confirmation,
    storage: 'Neon',
    webhookStatus: skippedMake
      ? 'skipped'
      : confirmation.deliveredToMake
        ? 'delivered'
        : 'pending',
    persistent: true,
  });
}

async function getLegacyStoredRecords(event) {
  // The old Netlify function used Blobs. An adapter may supply records from its old local store.
  if (Array.isArray(event.legacyRsvps)) return event.legacyRsvps;
  if (typeof event.blobs !== 'string' || !event.blobs) return [];
  connectLambda(event);
  const data = await getStore({ name: STORE_NAME, consistency: 'strong' }).get('rsvps', { type: 'json' });
  return Array.isArray(data) ? data : [];
}

exports.handler = async function (event) {
  const method = event.httpMethod;
  if (method === 'OPTIONS') return preflightResponse(allowedMethods);
  const path = extractSubPath(event, 'rsvp');

  try {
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

    if (!(await getAdminSession(event.headers))) return failure(401, 'Admin session required.');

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

    const invitationType = String(event.queryStringParameters?.invitationType || '').trim().toLowerCase();
    if (invitationType && !['bride', 'groom'].includes(invitationType)) {
      return failure(400, 'Invalid wedding invitation type.');
    }

    if (method === 'GET' && path === '/') {
      const recentGuests = await listRsvps(invitationType);
      return send(200, { success: true, count: recentGuests.length, recentGuests, persistent: true });
    }

    if (method === 'DELETE') {
      const id = path === '/'
        ? String(event.queryStringParameters?.id || '').trim()
        : decodePathParam(path);
      if (!id && path !== '/') return failure(400, 'Invalid RSVP ID.');
      const count = await removeRsvps(id, invitationType);
      return send(200, { success: true, count, persistent: true });
    }

    return failure(404, 'RSVP endpoint not found.');
  } catch (error) {
    console.error('RSVP database operation failed:', error.code || error.name);
    return failure(503, 'Unable to access RSVP storage. Please try again.');
  }
};
