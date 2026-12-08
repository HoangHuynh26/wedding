const { createHash, randomUUID } = require('node:crypto');
const { connectWithRetry, query } = require('./db');
const { formatDateTimeICT } = require('./netlifyBackend');

const confirmationColumns = 'id, full_name, side, invitation_type, language, attendance, submitted_at, make_status';
const legacyIdPattern = /^rsvp_\d{10,16}_[a-z0-9]{1,5}$/i;
const submissionIdPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const makeBatchSize = 12;

function isMutualSide(sideId, side) {
  const id = String(sideId || '').trim().toLowerCase();
  if (id === 'mutual' || id === 'both') return true;
  const raw = String(side || '').trim().toLowerCase();
  if (!raw) return false;
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (
    ascii.includes('ban chung') ||
    ascii.includes('khach chung') ||
    ascii.includes('ca hai') ||
    ascii.includes('ca 2')
  ) {
    return true;
  }
  return /\b(mutual|both)\b/i.test(raw) || /共同好友|双方/.test(raw);
}

function normalizeRsvp(body) {
  const invitationType = ['groom', 'chu-re', 'nha-trai'].includes(
    String(body.invitationType || '').trim().toLowerCase()
  ) ? 'groom' : 'bride';
  const locale = String(body.language || '').trim().toLowerCase();
  const language = locale === 'vi' ? 'vi' : locale === 'zh' || locale.startsWith('zh-') ? 'zh' : 'en';
  const groom = invitationType === 'groom';
  const defaultSide = {
    en: groom ? "Groom's Side" : "Bride's Side",
    vi: groom ? 'Nhà Trai (Chú Rể)' : 'Nhà Gái (Cô Dâu)',
    zh: groom ? '男方亲友（新郎方）' : '女方亲友（新娘方）',
  };
  const side = String(body.side || '').trim().slice(0, 80) || defaultSide[language];
  const sideId = typeof body.sideId === 'string' ? body.sideId.trim().slice(0, 40) : '';

  return {
    fullName: typeof body.fullName === 'string' ? body.fullName.trim() : '',
    side,
    sideId,
    skipMake: isMutualSide(sideId, side),
    invitationType,
    language,
    attendance: body.attendance === undefined ? true : Boolean(body.attendance),
    message: typeof body.message === 'string' ? body.message.trim().slice(0, 1000) : '',
  };
}

function toConfirmation(row) {
  const submittedAt = new Date(row.submitted_at);
  return {
    id: row.id,
    invitationId: row.invitation_id || null,
    fullName: row.full_name,
    side: row.side,
    invitationType: row.invitation_type,
    language: row.language,
    attendance: row.attendance,
    dateFormatted: formatDateTimeICT(submittedAt),
    submittedAt: submittedAt.toISOString(),
    makeStatus: row.make_status,
    deliveredToMake: row.make_status === 'sent',
    skippedMake: row.make_status === 'skipped',
  };
}

function makeWebhookUrl() {
  const configured = String(process.env.MAKE_WEBHOOK_URL || '').trim();
  return /^https?:\/\//i.test(configured) ? configured : '';
}

function buildMakePayload({ id, fullName, side, invitationType, language, attendance, message, submittedAt }) {
  const ts = submittedAt instanceof Date ? submittedAt : new Date(submittedAt);
  return {
    id,
    fullName,
    side,
    invitationType,
    language,
    attendance,
    message,
    dateFormatted: formatDateTimeICT(ts),
    submittedAt: ts.toISOString(),
    source: 'Wedding Invitation Website',
  };
}

/**
 * Dispatch RSVP payload directly to Make.com Webhook.
 * Used as STEP 1 (Make.com FIRST) before inserting into Neon PostgreSQL (STEP 2).
 * When `rsvp.skipMake` is true (guest chose "Cả hai / Bạn chung"), skips Make completely.
 */
async function dispatchToMakeFirst({ id, rsvp, submittedAt }) {
  if (rsvp.skipMake) {
    return { skipped: true, attempted: false, accepted: false, httpStatus: null, attemptedAt: null };
  }

  const webhook = makeWebhookUrl();
  if (!webhook) {
    return { skipped: false, attempted: false, accepted: false, httpStatus: null, attemptedAt: null };
  }

  const attemptedAt = new Date();
  const payload = buildMakePayload({
    id,
    fullName: rsvp.fullName,
    side: rsvp.side,
    invitationType: rsvp.invitationType,
    language: rsvp.language,
    attendance: rsvp.attendance,
    message: rsvp.message,
    submittedAt,
  });

  try {
    const response = await fetch(webhook, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Wedding-Invitation-Netlify-Functions/1.0',
        'Idempotency-Key': id,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(6500),
    });
    return {
      skipped: false,
      attempted: true,
      accepted: response.ok,
      httpStatus: response.status,
      attemptedAt,
    };
  } catch {
    return {
      skipped: false,
      attempted: true,
      accepted: false,
      httpStatus: null,
      attemptedAt,
    };
  }
}

async function insertRsvpAfterMake(db, id, rsvp, fingerprint, submittedAt, makeResult) {
  const makeStatus = makeResult.skipped ? 'skipped' : makeResult.accepted ? 'sent' : 'pending';
  const makeAttempts = makeResult.attempted ? 1 : 0;
  const nextAttemptAt = !makeResult.skipped && !makeResult.accepted && makeResult.attempted
    ? new Date(Date.now() + 60_000)
    : submittedAt;
  const deliveredAt = makeResult.accepted ? new Date() : null;
  const linked = Boolean(rsvp.invitationId);

  try {
    const result = await db.query(
      `INSERT INTO wedding_rsvps (
         id, full_name, side, invitation_type, language, attendance, submitted_at,
         request_fingerprint, make_status, message, make_attempts,
         next_make_attempt_at, make_delivered_at, make_first_attempted_at, make_http_status${linked ? ', invitation_id' : ''}
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15${linked ? ', $16' : ''})
       ON CONFLICT (id) DO NOTHING
       RETURNING ${confirmationColumns}${linked ? ', invitation_id' : ''}`,
      [
        id,
        rsvp.fullName,
        rsvp.side,
        rsvp.invitationType,
        rsvp.language,
        rsvp.attendance,
        submittedAt,
        fingerprint,
        makeStatus,
        rsvp.message,
        makeAttempts,
        nextAttemptAt,
        deliveredAt,
        makeResult.attemptedAt,
        makeResult.httpStatus,
        ...(linked ? [rsvp.invitationId] : []),
      ]
    );
    return result.rows[0];
  } catch (error) {
    if (!linked && (error.code === '42703' || (error.code === '23514' && makeStatus === 'skipped'))) {
      const compatStatus = error.code === '23514' ? 'legacy' : makeStatus;
      const result = await db.query(
        `INSERT INTO wedding_rsvps (
           id, full_name, side, invitation_type, language, attendance, submitted_at,
           request_fingerprint, make_status, message, make_attempts,
           next_make_attempt_at, make_delivered_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (id) DO NOTHING
         RETURNING ${confirmationColumns}`,
        [
          id,
          rsvp.fullName,
          rsvp.side,
          rsvp.invitationType,
          rsvp.language,
          rsvp.attendance,
          submittedAt,
          fingerprint,
          compatStatus,
          rsvp.message,
          makeAttempts,
          nextAttemptAt,
          deliveredAt,
        ]
      );
      return result.rows[0];
    }
    throw error;
  }
}

async function submitInvitationRsvp(rsvp, submissionId, fingerprint) {
  const db = await connectWithRetry();
  try {
    await db.query('BEGIN');
    const card = await db.query(
      'SELECT id FROM wedding_cms_invitations WHERE id = $1 AND side = $2 FOR UPDATE',
      [rsvp.invitationId, rsvp.invitationType]
    );
    if (card.rows.length === 0) {
      await db.query('ROLLBACK');
      return { row: null, duplicate: false };
    }

    const existing = await db.query(
      `SELECT ${confirmationColumns}, invitation_id, request_fingerprint
       FROM wedding_rsvps WHERE invitation_id = $1`,
      [rsvp.invitationId]
    );
    const previous = existing.rows[0];
    if (previous) {
      await db.query('COMMIT');
      return { row: previous.request_fingerprint === fingerprint ? previous : null, duplicate: true };
    }

    const id = submissionId || randomUUID();
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [id]);
    const usedId = await db.query('SELECT id FROM wedding_rsvps WHERE id = $1', [id]);
    if (usedId.rows.length > 0) {
      await db.query('ROLLBACK');
      return { row: null, duplicate: false };
    }

    const submittedAt = new Date();
    const makeResult = await dispatchToMakeFirst({ id, rsvp, submittedAt });
    const row = await insertRsvpAfterMake(db, id, rsvp, fingerprint, submittedAt, makeResult);
    await db.query('COMMIT');
    return { row, duplicate: false };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

/**
 * Primary RSVP Confirmation Flow:
 * 1) Guard idempotency / duplicate submissions.
 * 2) If mutual friend (`rsvp.skipMake`): ONLY save into Neon PostgreSQL (`make_status = 'skipped'`).
 * 3) Otherwise: STEP 1 Send to Make.com FIRST -> STEP 2 Save into Neon PostgreSQL SECOND.
 */
async function submitRsvpMakeFirst(rsvp, submissionId) {
  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify({
        fullName: rsvp.fullName,
        side: rsvp.side,
        invitationType: rsvp.invitationType,
        language: rsvp.language,
        attendance: rsvp.attendance,
        message: rsvp.message,
        ...(rsvp.invitationId ? { invitationId: rsvp.invitationId } : {}),
      })
    )
    .digest('hex');

  if (rsvp.invitationId) return submitInvitationRsvp(rsvp, submissionId, fingerprint);

  if (submissionId) {
    const existing = await query(
      `SELECT ${confirmationColumns}, request_fingerprint FROM wedding_rsvps WHERE id = $1`,
      [submissionId]
    );
    if (existing.rows[0]) {
      const prev = existing.rows[0];
      if (prev.request_fingerprint && prev.request_fingerprint !== fingerprint) {
        return { row: null, duplicate: false };
      }
      if (prev.make_status === 'pending' && !rsvp.skipMake) {
        const retryResult = await dispatchToMakeFirst({
          id: prev.id,
          rsvp,
          submittedAt: new Date(prev.submitted_at),
        });
        if (retryResult.accepted) {
          const updated = await query(
            `UPDATE wedding_rsvps
             SET make_status = 'sent', make_delivered_at = now(), make_attempts = make_attempts + 1
             WHERE id = $1
             RETURNING ${confirmationColumns}`,
            [prev.id]
          );
          return { row: updated.rows[0] || prev, duplicate: true };
        }
      }
      return { row: prev, duplicate: true };
    }

    const submittedAt = new Date();
    // STEP 1: Send to Make.com FIRST (automatically skipped if `rsvp.skipMake` is true)
    const makeResult = await dispatchToMakeFirst({ id: submissionId, rsvp, submittedAt });
    // STEP 2: Save to Neon PostgreSQL
    const inserted = await insertRsvpAfterMake({ query }, submissionId, rsvp, fingerprint, submittedAt, makeResult);
    if (inserted) return { row: inserted, duplicate: false };

    const raceWinner = await query(
      `SELECT ${confirmationColumns} FROM wedding_rsvps WHERE id = $1 AND request_fingerprint = $2`,
      [submissionId, fingerprint]
    );
    return { row: raceWinner.rows[0] || null, duplicate: true };
  }

  // Fallback for requests without a client UUID: check 30s duplicate window, then Make FIRST -> DB SECOND.
  const recent = await query(
    `SELECT ${confirmationColumns} FROM wedding_rsvps
      WHERE request_fingerprint = $1 AND submitted_at >= now() - interval '30 seconds'
      ORDER BY submitted_at DESC LIMIT 1`,
    [fingerprint]
  );
  if (recent.rows[0]) {
    return { row: recent.rows[0], duplicate: true };
  }

  const generatedId = randomUUID();
  const submittedAt = new Date();
  // STEP 1: Send to Make.com FIRST
  const makeResult = await dispatchToMakeFirst({ id: generatedId, rsvp, submittedAt });

  // STEP 2: Save to Neon PostgreSQL SECOND (with advisory lock against concurrent identical submits)
  const db = await connectWithRetry();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [fingerprint]);
    const checkAgain = await db.query(
      `SELECT ${confirmationColumns} FROM wedding_rsvps
        WHERE request_fingerprint = $1 AND submitted_at >= now() - interval '30 seconds'
        ORDER BY submitted_at DESC LIMIT 1`,
      [fingerprint]
    );
    const row = checkAgain.rows[0] ||
      await insertRsvpAfterMake(db, generatedId, rsvp, fingerprint, submittedAt, makeResult);
    await db.query('COMMIT');
    return { row, duplicate: Boolean(checkAgain.rows[0]) };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function listRsvps(invitationType) {
  const { rows } = await query(
    `SELECT ${confirmationColumns}, message, to_jsonb(wedding_rsvps)->>'invitation_id' AS invitation_id
       FROM wedding_rsvps
      WHERE ($1::text IS NULL OR invitation_type = $1)
      ORDER BY submitted_at DESC, id`,
    [invitationType || null]
  );
  return rows.map((row) => ({ ...toConfirmation(row), message: row.message }));
}

async function removeRsvps(id, invitationType) {
  await query(
    `DELETE FROM wedding_rsvps
      WHERE ($1::text IS NULL OR id = $1) AND ($2::text IS NULL OR invitation_type = $2)`,
    [id || null, invitationType || null]
  );
  const { rows } = await query('SELECT count(*)::int AS count FROM wedding_rsvps');
  return rows[0].count;
}

async function importLegacyRsvps(storedRecords, browserRecords) {
  const unique = new Map();
  for (const record of [...storedRecords, ...browserRecords]) {
    if (!record || typeof record.id !== 'string' || !legacyIdPattern.test(record.id) || unique.has(record.id)) {
      continue;
    }
    const rsvp = normalizeRsvp(record);
    const timestamp = Date.parse(record.submittedAt);
    if (rsvp.fullName.length < 2 || rsvp.fullName.length > 80 || !Number.isFinite(timestamp)) {
      continue;
    }
    unique.set(record.id, {
      id: record.id,
      full_name: rsvp.fullName,
      side: rsvp.side,
      invitation_type: rsvp.invitationType,
      language: rsvp.language,
      attendance: rsvp.attendance,
      message: rsvp.message,
      submitted_at: new Date(timestamp).toISOString(),
      make_status: record.deliveredToMake === true ? 'sent' : 'legacy',
    });
  }
  if (unique.size === 0) return 0;

  const result = await query(
    `WITH legacy AS (
       SELECT * FROM jsonb_to_recordset($1::jsonb) AS input(
         id text, full_name text, side text, invitation_type text, language text,
         attendance boolean, message text, submitted_at timestamptz, make_status text
       )
     ), imported AS (
       INSERT INTO wedding_rsvp_legacy_imports (id)
       SELECT id FROM legacy
       ON CONFLICT (id) DO NOTHING
       RETURNING id
     )
     INSERT INTO wedding_rsvps (id, full_name, side, invitation_type, language, attendance, message, submitted_at, make_status)
     SELECT id, full_name, side, invitation_type, language, attendance, message, submitted_at, make_status
     FROM legacy JOIN imported USING (id)
     ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify([...unique.values()])]
  );
  return result.rowCount;
}

async function claimMakeDeliveries(id, force) {
  const lease = randomUUID();
  const { rows } = await query(
    `WITH pending AS (
       SELECT id FROM wedding_rsvps WHERE make_status = 'pending'
         AND ($1::text IS NULL OR id = $1)
         AND ($2::boolean OR next_make_attempt_at <= now())
         AND (make_lease_expires_at IS NULL OR make_lease_expires_at <= now())
       ORDER BY next_make_attempt_at, submitted_at
       LIMIT $3 FOR UPDATE SKIP LOCKED
     )
     UPDATE wedding_rsvps AS guest
       SET make_lease_id = $4, make_lease_expires_at = now() + interval '30 seconds',
           make_attempts = make_attempts + 1
       FROM pending WHERE guest.id = pending.id
     RETURNING guest.*, guest.make_lease_id AS lease`,
    [id || null, force, id ? 1 : makeBatchSize, lease]
  );
  return rows;
}

async function sendMakeDelivery(row, webhook) {
  if (isMutualSide(null, row.side)) {
    await query(
      `UPDATE wedding_rsvps SET make_status = 'skipped',
        make_lease_id = NULL, make_lease_expires_at = NULL
        WHERE id = $1 AND make_lease_id = $2`,
      [row.id, row.lease]
    );
    return false;
  }

  const payload = buildMakePayload({
    id: row.id,
    fullName: row.full_name,
    side: row.side,
    invitationType: row.invitation_type,
    language: row.language,
    attendance: row.attendance,
    message: row.message,
    submittedAt: row.submitted_at,
  });
  let accepted = false;
  try {
    const response = await fetch(webhook, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Wedding-Invitation-Netlify-Functions/1.0',
        'Idempotency-Key': row.id,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    accepted = response.ok;
  } catch {
    // Scheduled retry remains queued in Neon if Make is temporarily unreachable.
  }

  if (accepted) {
    await query(
      `UPDATE wedding_rsvps SET make_status = 'sent',
        make_delivered_at = now(), make_lease_id = NULL, make_lease_expires_at = NULL
        WHERE id = $1 AND make_lease_id = $2`,
      [row.id, row.lease]
    );
    return true;
  }

  const backoffSeconds = Math.min(60 * 2 ** Math.min(row.make_attempts - 1, 6), 3600);
  await query(
    `UPDATE wedding_rsvps SET next_make_attempt_at = now() + ($3::int * interval '1 second'),
      make_lease_id = NULL, make_lease_expires_at = NULL
      WHERE id = $1 AND make_lease_id = $2`,
    [row.id, row.lease, backoffSeconds]
  );
  return false;
}

async function deliverMake({ id, force = false } = {}) {
  const webhook = makeWebhookUrl();
  if (!webhook) return 0;
  const pending = await claimMakeDeliveries(id, force);
  const attempts = await Promise.allSettled(pending.map((row) => sendMakeDelivery(row, webhook)));
  if (attempts.some((attempt) => attempt.status === 'rejected')) {
    console.error('Unable to update one or more RSVP Make delivery records.');
  }
  return attempts.filter((attempt) => attempt.status === 'fulfilled' && attempt.value).length;
}

async function countPendingMake() {
  const { rows } = await query(
    "SELECT count(*)::int AS count FROM wedding_rsvps WHERE make_status = 'pending'"
  );
  return rows[0].count;
}

module.exports = {
  countPendingMake,
  deliverMake,
  dispatchToMakeFirst,
  importLegacyRsvps,
  isMutualSide,
  listRsvps,
  normalizeRsvp,
  removeRsvps,
  saveRsvp: submitRsvpMakeFirst,
  submitRsvpMakeFirst,
  submissionIdPattern,
  toConfirmation,
};
