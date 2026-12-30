const { createHash, randomUUID } = require('node:crypto');
const { connectWithRetry, query } = require('./db');
const { formatDateTimeICT } = require('./netlifyBackend');
const {
  formatVietnamDateTimeLocal,
  toLockTimestamptz,
} = require('./cmsRepository');

const confirmationColumns =
  'id, full_name, side, invitation_type, language, attendance, submitted_at, make_status';
const extendedConfirmationColumns =
  'id, full_name, side, side_id, invitation_type, language, attendance, guest_count, guest_count_plus, meal_preference, meal_preference_id, meal_note, meal_note_reviewed, savory_count, vegetarian_count, message, submitted_at, updated_at, make_status, guest_key, personalized_guest, personalized_inviter';
const linkedConfirmationColumns = `${extendedConfirmationColumns}, invitation_id`;
const publicRsvpScope = `(to_jsonb(wedding_rsvps)->>'invitation_id') IS NULL
  AND COALESCE(to_jsonb(wedding_rsvps)->>'guest_key', '') NOT LIKE 'invitation:%'`;
const legacyIdPattern = /^rsvp_\d{10,16}_[a-z0-9]{1,5}$/i;
const submissionIdPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const inviteIdPattern = /^inv_[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const makeBatchSize = 12;

function foldText(raw = '') {
  return String(raw || '')
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function isMutualSide(sideId, side) {
  const id = String(sideId || '').trim().toLowerCase();
  if (id === 'mutual' || id === 'both') return true;
  const raw = String(side || '').trim().toLowerCase();
  if (!raw) return false;
  const ascii = foldText(raw);
  if (
    ascii.includes('ban chung') ||
    ascii.includes('khach chung') ||
    ascii.includes('nhom chung') ||
    ascii.includes('ca hai') ||
    ascii.includes('ca 2')
  ) {
    return true;
  }
  return /\b(mutual|both)\b/i.test(raw) || /共同好友|双方|共同/.test(raw);
}

function inferSideGroup(sideId, side, invitationType = 'bride') {
  const cleanId = String(sideId || '').trim();
  const lowerId = cleanId.toLowerCase();
  if (isMutualSide(lowerId, side)) return 'mutual';
  if (lowerId === 'bride' || lowerId === 'groom') return lowerId;
  if (cleanId) return cleanId;

  const ascii = foldText(side);
  const raw = String(side || '');
  const mentionsGroom =
    ascii.includes('nha trai') ||
    ascii.includes('chu re') ||
    /\bgroom\b/i.test(ascii) ||
    /男方|新郎/.test(raw);
  const mentionsBride =
    ascii.includes('nha gai') ||
    ascii.includes('co dau') ||
    /\bbride\b/i.test(ascii) ||
    /女方|新娘/.test(raw);

  if (mentionsGroom && !mentionsBride) return 'groom';
  if (mentionsBride && !mentionsGroom) return 'bride';
  return invitationType === 'groom' ? 'groom' : 'bride';
}

function normalizeRsvp(body = {}, invitation = null) {
  const invitationType = ['groom', 'chu-re', 'nha-trai'].includes(
    String(body.invitationType || '').trim().toLowerCase()
  )
    ? 'groom'
    : 'bride';
  const locale = String(body.language || '').trim().toLowerCase();
  const language =
    locale === 'vi' ? 'vi' : locale === 'zh' || locale.startsWith('zh-') ? 'zh' : 'en';
  const groom = invitationType === 'groom';
  const defaultSide = {
    en: groom ? "Groom's Side" : "Bride's Side",
    vi: groom ? 'Nhà Trai (Chú Rể)' : 'Nhà Gái (Cô Dâu)',
    zh: groom ? '男方亲友（新郎方）' : '女方亲友（新娘方）',
  };
  const side = String(body.side || '').trim().slice(0, 80) || defaultSide[language];
  const rawSideId = typeof body.sideId === 'string' ? body.sideId.trim().slice(0, 80) : '';
  const sideId = rawSideId || inferSideGroup('', side, invitationType);
  const personalizedGuest =
    typeof invitation?.guestName === 'string'
      ? invitation.guestName.trim().normalize('NFC').slice(0, 120)
      : '';
  const personalizedInviter =
    typeof invitation?.inviter === 'string'
      ? invitation.inviter.trim().normalize('NFC').slice(0, 120)
      : '';

  const attendance = body.attendance === undefined ? true : Boolean(body.attendance);
  const parsedGuestCount = Number(body.guestCount);
  const guestCount =
    Number.isInteger(parsedGuestCount) && parsedGuestCount >= 1 && parsedGuestCount <= 10
      ? parsedGuestCount
      : 1;
  const rawMealPreference =
    typeof body.mealPreference === 'string'
      ? body.mealPreference.trim().normalize('NFC').slice(0, 120)
      : '';
  const rawMealPreferenceId =
    typeof body.mealPreferenceId === 'string'
      ? body.mealPreferenceId.trim().slice(0, 80)
      : '';
  const rawMealNote =
    typeof body.mealNote === 'string'
      ? body.mealNote.trim().normalize('NFC').slice(0, 300)
      : '';
  const hasExplicitSplit =
    attendance &&
    body.savoryCount !== null &&
    body.savoryCount !== undefined &&
    body.vegetarianCount !== null &&
    body.vegetarianCount !== undefined &&
    Number.isInteger(Number(body.savoryCount)) &&
    Number.isInteger(Number(body.vegetarianCount)) &&
    Number(body.savoryCount) >= 0 &&
    Number(body.vegetarianCount) >= 0 &&
    Number(body.savoryCount) + Number(body.vegetarianCount) > 0 &&
    Number(body.savoryCount) + Number(body.vegetarianCount) <= 50;
  const savoryCount = hasExplicitSplit ? Number(body.savoryCount) : null;
  const vegetarianCount = hasExplicitSplit ? Number(body.vegetarianCount) : null;
  let mealPreference = attendance ? rawMealPreference : '';
  let mealPreferenceId = attendance ? rawMealPreferenceId : '';
  if (hasExplicitSplit) {
    if (savoryCount > 0 && vegetarianCount > 0) {
      mealPreferenceId = 'mixed';
      mealPreference = mealPreference || `${savoryCount} Mặn · ${vegetarianCount} Chay`;
    } else if (vegetarianCount > 0) {
      mealPreferenceId = 'vegetarian';
      mealPreference = mealPreference || 'Món chay';
    } else if (savoryCount > 0) {
      mealPreferenceId = 'savory';
      mealPreference = mealPreference || 'Món mặn';
    }
  }

  return {
    fullName: typeof body.fullName === 'string' ? body.fullName.trim().normalize('NFC') : '',
    side,
    sideId,
    skipMake: isMutualSide(sideId, side),
    invitationType,
    invitationId: invitation ? body.inviteId : null,
    language,
    attendance,
    guestCount: attendance ? guestCount : 0,
    guestCountPlus: attendance && guestCount >= 4 && body.guestCountPlus !== false,
    mealPreference,
    mealPreferenceId,
    mealNote: attendance ? rawMealNote : '',
    savoryCount,
    vegetarianCount,
    message: typeof body.message === 'string' ? body.message.trim().slice(0, 1000) : '',
    personalizedGuest,
    personalizedInviter,
  };
}

function toConfirmation(row) {
  const submittedAt = new Date(row.submitted_at);
  const updatedAt = row.updated_at ? new Date(row.updated_at) : submittedAt;
  const rawGuestCount = Number(row.guest_count);
  const guestCount =
    Number.isInteger(rawGuestCount) && rawGuestCount >= 1 && rawGuestCount <= 10
      ? rawGuestCount
      : 1;
  const mealPreference =
    row.attendance === false || typeof row.meal_preference !== 'string'
      ? ''
      : row.meal_preference.trim();
  const mealPreferenceId =
    row.attendance === false || typeof row.meal_preference_id !== 'string'
      ? ''
      : row.meal_preference_id.trim();
  const mealNote =
    row.attendance === false || typeof row.meal_note !== 'string'
      ? ''
      : row.meal_note.trim();
  const parsedSavory =
    row.attendance !== false && row.savory_count !== null && row.savory_count !== undefined
      ? Number(row.savory_count)
      : null;
  const parsedVeg =
    row.attendance !== false && row.vegetarian_count !== null && row.vegetarian_count !== undefined
      ? Number(row.vegetarian_count)
      : null;
  return {
    id: row.id,
    fullName: row.full_name,
    side: row.side,
    sideId: row.side_id || '',
    invitationType: row.invitation_type,
    invitationId: row.invitation_id || null,
    language: row.language,
    attendance: row.attendance,
    guestCount: row.attendance === false ? 0 : guestCount,
    guestCountPlus: row.attendance !== false && (row.guest_count_plus ?? (guestCount >= 4)),
    mealPreference,
    mealPreferenceId,
    mealNote,
    mealNoteReviewed: Boolean(row.meal_note_reviewed),
    savoryCount: Number.isInteger(parsedSavory) && parsedSavory >= 0 ? parsedSavory : null,
    vegetarianCount: Number.isInteger(parsedVeg) && parsedVeg >= 0 ? parsedVeg : null,
    message: typeof row.message === 'string' ? row.message : '',
    dateFormatted: formatDateTimeICT(submittedAt),
    submittedAt: submittedAt.toISOString(),
    updatedAt: Number.isNaN(updatedAt.getTime()) ? submittedAt.toISOString() : updatedAt.toISOString(),
    makeStatus: row.make_status,
    deliveredToMake: row.make_status === 'sent',
    skippedMake: row.make_status === 'skipped',
  };
}

async function loadProfilesMap() {
  const profilesBySide = {};
  try {
    const { rows } = await query(
      `SELECT side, short_name, rsvp_side_options, rsvp_lock_at, rsvp_lock_mode,
              rsvp_thank_you_title, rsvp_thank_you_message, i18n
       FROM wedding_card_profiles`
    );
    for (const r of rows) {
      profilesBySide[r.side] = r;
    }
  } catch (err) {
    if (err.code === '42703') {
      try {
        const { rows } = await query(
          'SELECT side, short_name, rsvp_side_options, i18n FROM wedding_card_profiles'
        );
        for (const r of rows) {
          profilesBySide[r.side] = r;
        }
      } catch {
        // fallback empty
      }
    }
  }
  return profilesBySide;
}

async function getSideRsvpLockState(invitationType = 'bride') {
  const cleanSide = invitationType === 'groom' ? 'groom' : 'bride';
  let rawLockAt = null;
  let rawLockMode = 'auto';

  try {
    const { rows } = await query(
      'SELECT rsvp_lock_at, rsvp_lock_mode FROM wedding_card_profiles WHERE side = $1 LIMIT 1',
      [cleanSide]
    );
    if (rows[0]) {
      rawLockAt = rows[0].rsvp_lock_at;
      rawLockMode = rows[0].rsvp_lock_mode || 'auto';
    }
  } catch (err) {
    if (err.code === '42703' || err.code === '42P01') {
      try {
        const { rows } = await query('SELECT settings FROM wedding_cms_settings WHERE id = 1');
        const sideSettings = rows[0]?.settings?.[cleanSide];
        if (sideSettings) {
          rawLockAt = sideSettings.rsvpLockAt || null;
          rawLockMode = sideSettings.rsvpLockMode || 'auto';
        }
      } catch {
        // ignore fallback read failure
      }
    }
  }

  const lockMode = ['auto', 'locked', 'unlocked'].includes(rawLockMode) ? rawLockMode : 'auto';
  const lockAtIso = toLockTimestamptz(rawLockAt);
  const lockAtMs = lockAtIso ? Date.parse(lockAtIso) : NaN;
  const isLocked =
    lockMode === 'locked'
      ? true
      : lockMode === 'unlocked'
        ? false
        : Number.isFinite(lockAtMs) && Date.now() >= lockAtMs;

  return {
    side: cleanSide,
    isLocked,
    lockMode,
    lockAt: formatVietnamDateTimeLocal(rawLockAt),
    lockAtIso,
  };
}

async function findPersonalizedRsvp({ invitationType, invitationId }, db = { query }) {
  if (!inviteIdPattern.test(invitationId || '')) return null;
  const { rows } = await db.query(
    `SELECT ${linkedConfirmationColumns}, request_fingerprint
     FROM wedding_rsvps
     WHERE invitation_id = $1 AND invitation_type = $2`,
    [invitationId, invitationType]
  );
  return rows[0] || null;
}

async function findPublicRsvpByClaim({
  invitationType = 'bride',
  rsvpId = '',
  fullName = '',
  sideId = '',
  sideLabel = '',
}) {
  const cleanSide = invitationType === 'groom' ? 'groom' : 'bride';
  const cleanId = String(rsvpId || '').trim();
  const cleanName = String(fullName || '').trim().normalize('NFC');
  const cleanSideId = String(sideId || '').trim().toLowerCase();
  const cleanSideLabel = String(sideLabel || '').trim().normalize('NFC');

  if (!cleanId && !cleanName) return null;

  try {
    // 1. Strongest match: exact server-issued UUID + side + sender name
    if (cleanId && cleanName) {
      const byIdName = await query(
        `SELECT ${extendedConfirmationColumns}
         FROM wedding_rsvps
         WHERE id = $1
           AND invitation_type = $2
           AND ${publicRsvpScope}
           AND (guest_key IS NULL OR btrim(personalized_guest) = '')
           AND lower(btrim(full_name)) = lower(btrim($3))
         LIMIT 1`,
        [cleanId, cleanSide, cleanName]
      );
      if (byIdName.rows[0]) return byIdName.rows[0];
    }

    // 2. UUID match on non-personalized row (e.g. if whitespace/normalization differed)
    if (cleanId) {
      const byId = await query(
        `SELECT ${extendedConfirmationColumns}
         FROM wedding_rsvps
         WHERE id = $1
           AND invitation_type = $2
           AND ${publicRsvpScope}
           AND (guest_key IS NULL OR btrim(personalized_guest) = '')
         LIMIT 1`,
        [cleanId, cleanSide]
      );
      if (byId.rows[0]) return byId.rows[0];
    }

    // 3. Fallback match by guest group (e.g. Khách chung / mutual / side label) + sender name
    if (cleanName && (cleanSideId || cleanSideLabel)) {
      const resolvedGroup = inferSideGroup(cleanSideId, cleanSideLabel, cleanSide);
      const isMutualClaim = resolvedGroup === 'mutual' || isMutualSide(cleanSideId, cleanSideLabel);
      const byGroupAndName = await query(
        `SELECT ${extendedConfirmationColumns}
         FROM wedding_rsvps
         WHERE invitation_type = $1
           AND lower(btrim(full_name)) = lower(btrim($2))
           AND ${publicRsvpScope}
           AND (guest_key IS NULL OR btrim(personalized_guest) = '')
           AND (
             ($3::text <> '' AND lower(btrim(side_id)) = $3)
             OR ($4::text <> '' AND lower(btrim(side)) = lower(btrim($4)))
             OR ($5::boolean AND (make_status = 'skipped' OR lower(btrim(side_id)) = 'mutual'))
           )
         ORDER BY updated_at DESC, submitted_at DESC
         LIMIT 1`,
        [cleanSide, cleanName, cleanSideId, cleanSideLabel, isMutualClaim]
      );
      if (byGroupAndName.rows[0]) return byGroupAndName.rows[0];
    }
  } catch (err) {
    if (err.code === '42703') {
      if (cleanId) {
        const compat = await query(
          `SELECT ${confirmationColumns}, message
           FROM wedding_rsvps
           WHERE id = $1 AND invitation_type = $2 AND ${publicRsvpScope}
           LIMIT 1`,
          [cleanId, cleanSide]
        );
        return compat.rows[0] || null;
      }
      return null;
    }
    throw err;
  }

  return null;
}

function makeWebhookUrl() {
  const configured = String(process.env.MAKE_WEBHOOK_URL || '').trim();
  return /^https?:\/\//i.test(configured) ? configured : '';
}

function buildMakePayload({
  id,
  fullName,
  side,
  invitationType,
  language,
  attendance,
  mealPreference,
  mealNote,
  message,
  submittedAt,
}) {
  const ts = submittedAt instanceof Date ? submittedAt : new Date(submittedAt);
  return {
    id,
    fullName,
    side,
    invitationType,
    language,
    attendance,
    mealPreference: mealPreference || '',
    mealNote: mealNote || '',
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
    mealPreference: rsvp.mealPreference,
    mealNote: rsvp.mealNote,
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

async function insertRsvpAfterMake(
  db,
  id,
  rsvp,
  fingerprint,
  submittedAt,
  makeResult,
  guestKey = null
) {
  const makeStatus = makeResult.skipped ? 'skipped' : makeResult.accepted ? 'sent' : 'pending';
  const makeAttempts = makeResult.attempted ? 1 : 0;
  const nextAttemptAt =
    !makeResult.skipped && !makeResult.accepted && makeResult.attempted
      ? new Date(Date.now() + 60_000)
      : submittedAt;
  const deliveredAt = makeResult.accepted ? new Date() : null;

  try {
    if (guestKey) {
      const result = await db.query(
        `INSERT INTO wedding_rsvps (
           id, full_name, side, side_id, invitation_type, language, attendance, guest_count, submitted_at,
           updated_at, request_fingerprint, make_status, message, make_attempts,
           next_make_attempt_at, make_delivered_at, make_first_attempted_at, make_http_status,
           guest_key, personalized_guest, personalized_inviter, invitation_id, guest_count_plus,
           meal_preference, meal_preference_id, meal_note, savory_count, vegetarian_count
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27)
         ON CONFLICT (id) DO NOTHING
         RETURNING ${linkedConfirmationColumns}`,
        [
          id,
          rsvp.fullName,
          rsvp.side,
          rsvp.sideId || '',
          rsvp.invitationType,
          rsvp.language,
          rsvp.attendance,
          rsvp.guestCount || 1,
          submittedAt,
          fingerprint,
          makeStatus,
          rsvp.message,
          makeAttempts,
          nextAttemptAt,
          deliveredAt,
          makeResult.attemptedAt,
          makeResult.httpStatus,
          guestKey,
          rsvp.personalizedGuest || '',
          rsvp.personalizedInviter || '',
          rsvp.invitationId,
          rsvp.guestCountPlus,
          rsvp.mealPreference || null,
          rsvp.mealPreferenceId || null,
          rsvp.mealNote || '',
          rsvp.savoryCount,
          rsvp.vegetarianCount,
        ]
      );
      return result.rows[0];
    }

    const result = await db.query(
      `INSERT INTO wedding_rsvps (
         id, full_name, side, side_id, invitation_type, language, attendance, guest_count, submitted_at,
         updated_at, request_fingerprint, make_status, message, make_attempts,
         next_make_attempt_at, make_delivered_at, make_first_attempted_at, make_http_status,
         guest_key, personalized_guest, personalized_inviter, guest_count_plus,
         meal_preference, meal_preference_id, meal_note, savory_count, vegetarian_count
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10, $11, $12, $13, $14, $15, $16, $17, NULL, '', '', $18, $19, $20, $21, $22, $23)
       ON CONFLICT (id) DO NOTHING
       RETURNING ${extendedConfirmationColumns}`,
      [
        id,
        rsvp.fullName,
        rsvp.side,
        rsvp.sideId || '',
        rsvp.invitationType,
        rsvp.language,
        rsvp.attendance,
        rsvp.guestCount || 1,
        submittedAt,
        fingerprint,
        makeStatus,
        rsvp.message,
        makeAttempts,
        nextAttemptAt,
        deliveredAt,
        makeResult.attemptedAt,
        makeResult.httpStatus,
        rsvp.guestCountPlus,
        rsvp.mealPreference || null,
        rsvp.mealPreferenceId || null,
        rsvp.mealNote || '',
        rsvp.savoryCount,
        rsvp.vegetarianCount,
      ]
    );
    return result.rows[0];
  } catch (error) {
    if (rsvp.invitationId || error.message?.includes('guest_count_plus')) throw error;
    if (error.code === '42703' || (error.code === '23514' && makeStatus === 'skipped')) {
      const compatStatus = error.code === '23514' ? 'legacy' : makeStatus;
      const result = await db.query(
        `INSERT INTO wedding_rsvps (
           id, full_name, side, invitation_type, language, attendance, submitted_at,
           request_fingerprint, make_status, message, make_attempts,
           next_make_attempt_at, make_delivered_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (id) DO NOTHING
         RETURNING ${confirmationColumns}, message`,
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

async function updateExistingPersonalizedRow(existingRow, rsvp, fingerprint, db = { query }) {
  const nextMakeStatus = rsvp.skipMake
    ? 'skipped'
    : existingRow.make_status === 'skipped'
      ? (makeWebhookUrl() ? 'pending' : 'legacy')
      : existingRow.make_status;

  const linked = Boolean(rsvp.invitationId);
  const scope = linked ? 'invitation_id = $19 AND invitation_type = $20' : publicRsvpScope;
  const updated = await db.query(
    `UPDATE wedding_rsvps
     SET full_name = $2,
         side = $3,
         side_id = $4,
         language = $5,
         attendance = $6,
         guest_count = $7,
         guest_count_plus = $13,
         meal_preference = $14,
         meal_preference_id = $15,
         meal_note = $16,
         meal_note_reviewed = CASE WHEN $16 <> '' AND $16 IS DISTINCT FROM meal_note THEN FALSE ELSE meal_note_reviewed END,
         savory_count = $17,
         vegetarian_count = $18,
         message = $8,
         personalized_guest = CASE WHEN $9 <> '' THEN $9 ELSE personalized_guest END,
         personalized_inviter = $10,
         request_fingerprint = $11,
         make_status = $12,
         updated_at = now()
     WHERE id = $1 AND ${scope}
     RETURNING ${linked ? linkedConfirmationColumns : extendedConfirmationColumns}`,
    [
      existingRow.id,
      rsvp.fullName,
      rsvp.side,
      rsvp.sideId || '',
      rsvp.language,
      rsvp.attendance,
      rsvp.guestCount || 1,
      rsvp.message,
      rsvp.personalizedGuest || '',
      rsvp.personalizedInviter || '',
      fingerprint,
      nextMakeStatus,
      rsvp.guestCountPlus,
      rsvp.mealPreference || null,
      rsvp.mealPreferenceId || null,
      rsvp.mealNote || '',
      rsvp.savoryCount,
      rsvp.vegetarianCount,
      ...(linked ? [rsvp.invitationId, rsvp.invitationType] : []),
    ]
  );
  return updated.rows[0] || null;
}

function rsvpFingerprint(rsvp) {
  return createHash('sha256')
    .update(
      JSON.stringify({
        fullName: rsvp.fullName,
        side: rsvp.side,
        sideId: rsvp.sideId || '',
        invitationType: rsvp.invitationType,
        language: rsvp.language,
        attendance: rsvp.attendance,
        guestCount: rsvp.guestCount || 1,
        ...(rsvp.guestCount >= 4 && !rsvp.guestCountPlus ? { guestCountPlus: false } : {}),
        ...(rsvp.mealPreference
          ? { mealPreference: rsvp.mealPreference, mealPreferenceId: rsvp.mealPreferenceId || '' }
          : {}),
        ...(rsvp.mealNote ? { mealNote: rsvp.mealNote } : {}),
        ...(rsvp.savoryCount !== null || rsvp.vegetarianCount !== null
          ? { savoryCount: rsvp.savoryCount, vegetarianCount: rsvp.vegetarianCount }
          : {}),
        message: rsvp.message,
        personalizedGuest: rsvp.personalizedGuest || '',
        ...(rsvp.invitationId ? { invitationId: rsvp.invitationId } : {}),
      })
    )
    .digest('hex');
}

async function submitLinkedRsvp(rsvp, submissionId, fingerprint) {
  const guestKey = `invitation:${rsvp.invitationId}`;
  const db = await connectWithRetry();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [guestKey]);
    const invite = await db.query(
      `SELECT id FROM wedding_cms_invitations WHERE id = $1 AND side = $2 FOR SHARE`,
      [rsvp.invitationId, rsvp.invitationType]
    );
    if (!invite.rows[0]) {
      throw Object.assign(new Error('Invitation not found.'), { code: 'RSVP_INVITATION_NOT_FOUND' });
    }

    const existing = await findPersonalizedRsvp(rsvp, db);
    let result;
    if (existing && existing.id === submissionId) {
      result = {
        row: existing.request_fingerprint === fingerprint ? existing : null,
        duplicate: true,
      };
    } else {
      if (submissionId) {
        const reusedId = await db.query('SELECT 1 FROM wedding_rsvps WHERE id = $1', [submissionId]);
        if (reusedId.rows[0]) {
          await db.query('COMMIT');
          return { row: null, duplicate: false };
        }
      }
      if (existing) {
        const row = await updateExistingPersonalizedRow(existing, rsvp, fingerprint, db);
        result = { row, duplicate: false, updated: true };
      } else {
        const id = submissionId || randomUUID();
        const submittedAt = new Date();
        const makeResult = await dispatchToMakeFirst({ id, rsvp, submittedAt });
        const row = await insertRsvpAfterMake(db, id, rsvp, fingerprint, submittedAt, makeResult, guestKey);
        result = { row, duplicate: false };
      }
    }
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function submitRsvpMakeFirst(rsvp, submissionId) {
  const fingerprint = rsvpFingerprint(rsvp);
  if (rsvp.invitationId) {
    return submitLinkedRsvp(rsvp, submissionId, fingerprint);
  }

  if (submissionId) {
    const existing = await query(
      `SELECT ${extendedConfirmationColumns}, request_fingerprint FROM wedding_rsvps WHERE id = $1`,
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
             RETURNING ${extendedConfirmationColumns}`,
            [prev.id]
          );
          return { row: updated.rows[0] || prev, duplicate: true };
        }
      }
      return { row: prev, duplicate: true };
    }

    const submittedAt = new Date();
    const makeResult = await dispatchToMakeFirst({ id: submissionId, rsvp, submittedAt });
    const inserted = await insertRsvpAfterMake(
      { query },
      submissionId,
      rsvp,
      fingerprint,
      submittedAt,
      makeResult
    );
    if (inserted) return { row: inserted, duplicate: false };

    const raceWinner = await query(
      `SELECT ${extendedConfirmationColumns} FROM wedding_rsvps WHERE id = $1 AND request_fingerprint = $2`,
      [submissionId, fingerprint]
    );
    return { row: raceWinner.rows[0] || null, duplicate: true };
  }

  const recent = await query(
    `SELECT ${extendedConfirmationColumns} FROM wedding_rsvps
      WHERE request_fingerprint = $1 AND submitted_at >= now() - interval '30 seconds'
      ORDER BY submitted_at DESC LIMIT 1`,
    [fingerprint]
  );
  if (recent.rows[0]) {
    return { row: recent.rows[0], duplicate: true };
  }

  const generatedId = randomUUID();
  const submittedAt = new Date();
  const makeResult = await dispatchToMakeFirst({ id: generatedId, rsvp, submittedAt });

  const db = await connectWithRetry();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      fingerprint,
    ]);
    const checkAgain = await db.query(
      `SELECT ${extendedConfirmationColumns} FROM wedding_rsvps
        WHERE request_fingerprint = $1 AND submitted_at >= now() - interval '30 seconds'
        ORDER BY submitted_at DESC LIMIT 1`,
      [fingerprint]
    );
    const row =
      checkAgain.rows[0] ||
      (await insertRsvpAfterMake(
        db,
        generatedId,
        rsvp,
        fingerprint,
        submittedAt,
        makeResult
      ));
    await db.query('COMMIT');
    return { row, duplicate: Boolean(checkAgain.rows[0]) };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function updatePersonalizedRsvp(body = {}, invitation = null) {
  const rsvp = normalizeRsvp(body, invitation);
  const fingerprint = rsvpFingerprint(rsvp);

  if (rsvp.invitationId) {
    const found = await findPersonalizedRsvp(rsvp);
    if (!found) return { row: null, updated: false };
    const row = await updateExistingPersonalizedRow(found, rsvp, fingerprint);
    return { row, updated: Boolean(row) };
  }

  // Non-personalized (public invitation link) edit matched by saved id / original sender name & guest group
  const claimId = String(body.id || body.rsvpId || '').trim();
  const claimName = String(body.originalFullName || rsvp.fullName || '').trim();
  const claimSideId = String(body.originalSideId || rsvp.sideId || '').trim();
  const claimSideLabel = String(body.originalSide || rsvp.side || '').trim();

  if (!claimId && !claimName) {
    return { row: null, missingGuest: true };
  }

  const publicRow = await findPublicRsvpByClaim({
    invitationType: rsvp.invitationType,
    rsvpId: claimId,
    fullName: claimName,
    sideId: claimSideId,
    sideLabel: claimSideLabel,
  });

  if (publicRow) {
    const updatedRow = await updateExistingPersonalizedRow(
      publicRow,
      rsvp,
      fingerprint
    );
    return { row: updatedRow, updated: true };
  }

  const created = await submitRsvpMakeFirst(rsvp, undefined);
  return { row: created.row, updated: false };
}

async function undoPersonalizedRsvp({
  invitationType = 'bride',
  invitationId = null,
  rsvpId = '',
  fullName = '',
  sideId = '',
  sideLabel = '',
}) {
  const cleanSide = invitationType === 'groom' ? 'groom' : 'bride';
  const cleanId = String(rsvpId || '').trim();
  const cleanFullName = String(fullName || '').trim().normalize('NFC');
  const cleanSideId = String(sideId || '').trim();
  const cleanSideLabel = String(sideLabel || '').trim().normalize('NFC');

  if (invitationId) {
    const { rows } = await query(
      `DELETE FROM wedding_rsvps
       WHERE invitation_id = $1 AND invitation_type = $2
       RETURNING id`,
      [invitationId, cleanSide]
    );
    return { undone: true, deletedId: rows[0]?.id || null };
  }

  // Non-personalized (public invitation link) undo matched by saved id or guest group + sender name
  if (!cleanId && !cleanFullName) {
    return { undone: false, missingGuest: true };
  }

  const publicRow = await findPublicRsvpByClaim({
    invitationType: cleanSide,
    rsvpId: cleanId,
    fullName: cleanFullName,
    sideId: cleanSideId,
    sideLabel: cleanSideLabel,
  });

  if (!publicRow) {
    return { undone: true, deletedId: null };
  }

  const { rows } = await query(
    `DELETE FROM wedding_rsvps WHERE id = $1 AND ${publicRsvpScope} RETURNING id`,
    [publicRow.id]
  );
  return { undone: true, deletedId: rows[0]?.id || null };
}

function buildOptionLookupFromProfiles(profilesBySide) {
  const labelToGroup = new Map();
  const groupLabelsBySide = { bride: new Map(), groom: new Map() };

  for (const sideKey of ['bride', 'groom']) {
    const rawOpts = profilesBySide[sideKey]?.rsvp_side_options;
    const opts = Array.isArray(rawOpts) ? rawOpts : [];
    for (const opt of opts) {
      if (!opt || typeof opt !== 'object' || !opt.id) continue;
      const optId = String(opt.id);
      const labelsObj =
        opt.label && typeof opt.label === 'object'
          ? opt.label
          : { vi: String(opt.label || optId), en: String(opt.label || optId), zh: String(opt.label || optId) };

      const resolvedGroup = isMutualSide(optId, labelsObj.vi)
        ? 'mutual'
        : optId === 'bride' || optId === 'groom' || optId === 'mutual'
          ? optId
          : sideKey;

      groupLabelsBySide[sideKey].set(optId, labelsObj);
      if (resolvedGroup === 'mutual' && !groupLabelsBySide[sideKey].has('mutual')) {
        groupLabelsBySide[sideKey].set('mutual', labelsObj);
      }

      for (const loc of ['vi', 'en', 'zh']) {
        const text = String(labelsObj[loc] || '').trim();
        if (text) {
          const norm = foldText(text);
          if (norm) labelToGroup.set(norm, { group: resolvedGroup, optId });
          labelToGroup.set(text.toLowerCase(), { group: resolvedGroup, optId });
        }
      }
    }
  }

  return { labelToGroup, groupLabelsBySide };
}

function defaultSideDisplayLabel(group, locale = 'vi') {
  const dict = {
    bride: {
      vi: 'Nhà Gái (Cô Dâu)',
      en: "Bride's Side",
      zh: '女方亲友（新娘方）',
    },
    groom: {
      vi: 'Nhà Trai (Chú Rể)',
      en: "Groom's Side",
      zh: '男方亲友（新郎方）',
    },
    mutual: {
      vi: 'Khách chung',
      en: 'Mutual Guests',
      zh: '双方共同亲友',
    },
  };
  return dict[group]?.[locale] || dict[group]?.vi || '';
}

/**
 * List public post-lock wishes strictly filtered by side:
 * - Bride side ('bride'): ONLY Bride's guests + Mutual guests of both ('bride' | 'mutual')
 * - Groom side ('groom'): ONLY Groom's guests + Mutual guests of both ('groom' | 'mutual')
 * Strictly omits `full_name` and personal identifiers — returns ONLY `side` ("Khách của ai") & `message` ("Lời chúc").
 */
async function listPublicSideWishes(invitationType = 'bride', language = 'vi') {
  const targetSide = invitationType === 'groom' ? 'groom' : 'bride';
  const otherSide = targetSide === 'groom' ? 'bride' : 'groom';
  const locale = language === 'en' ? 'en' : language === 'zh' ? 'zh' : 'vi';

  const profilesBySide = await loadProfilesMap();
  const { labelToGroup, groupLabelsBySide } = buildOptionLookupFromProfiles(profilesBySide);

  let rows = [];
  try {
    const res = await query(
      `SELECT id, side, side_id, invitation_type, make_status, message, submitted_at
       FROM wedding_rsvps
       WHERE btrim(message) <> ''
       ORDER BY submitted_at DESC, id DESC
       LIMIT 500`
    );
    rows = res.rows;
  } catch (err) {
    if (err.code === '42703') {
      const res = await query(
        `SELECT id, side, invitation_type, make_status, message, submitted_at
         FROM wedding_rsvps
         WHERE btrim(message) <> ''
         ORDER BY submitted_at DESC, id DESC
         LIMIT 500`
      );
      rows = res.rows;
    } else {
      throw err;
    }
  }

  const allowedGroups = new Set([targetSide, 'mutual']);
  const wishes = [];

  for (const row of rows) {
    const msg = String(row.message || '').trim();
    if (!msg) continue;

    const rawSideText = String(row.side || '').trim();
    const rawSideId = String(row.side_id || '').trim();

    let group = '';
    let matchedOptId = rawSideId;

    if (row.make_status === 'skipped' || isMutualSide(rawSideId, rawSideText)) {
      group = 'mutual';
      matchedOptId = matchedOptId || 'mutual';
    } else if (rawSideId === 'bride' || rawSideId === 'groom' || rawSideId === 'mutual') {
      group = rawSideId;
    } else {
      const normMatch =
        labelToGroup.get(foldText(rawSideText)) ||
        labelToGroup.get(rawSideText.toLowerCase());
      if (normMatch) {
        group = normMatch.group;
        matchedOptId = matchedOptId || normMatch.optId;
      } else {
        const inferred = inferSideGroup('', rawSideText, row.invitation_type);
        group = inferred === 'bride' || inferred === 'groom' || inferred === 'mutual'
          ? inferred
          : (row.invitation_type === 'groom' ? 'groom' : 'bride');
      }
    }

    if (!allowedGroups.has(group)) continue;

    const localizedLabels =
      groupLabelsBySide[targetSide].get(matchedOptId) ||
      groupLabelsBySide[targetSide].get(group) ||
      groupLabelsBySide[otherSide].get(matchedOptId) ||
      groupLabelsBySide[otherSide].get(group);

    const displaySide =
      (localizedLabels && (localizedLabels[locale] || localizedLabels.vi)) ||
      (locale === 'vi' && rawSideText ? rawSideText : '') ||
      defaultSideDisplayLabel(group, locale) ||
      rawSideText;

    wishes.push({
      id: row.id,
      side: displaySide,
      sideGroup: group,
      message: msg,
    });
  }

  return wishes;
}

async function listRsvps(invitationType) {
  try {
    const { rows } = await query(
      `SELECT ${confirmationColumns}, side_id, guest_count, guest_count_plus,
        meal_preference, meal_preference_id, meal_note, meal_note_reviewed, savory_count, vegetarian_count,
        updated_at, message,
        to_jsonb(wedding_rsvps)->>'invitation_id' AS invitation_id FROM wedding_rsvps
        WHERE ($1::text IS NULL OR invitation_type = $1)
        ORDER BY submitted_at DESC, id`,
      [invitationType || null]
    );
    return rows.map((row) => ({ ...toConfirmation(row), message: row.message }));
  } catch (err) {
    if (err.code === '42703') {
      const { rows } = await query(
        `SELECT ${confirmationColumns}, message FROM wedding_rsvps
          WHERE ($1::text IS NULL OR invitation_type = $1)
          ORDER BY submitted_at DESC, id`,
        [invitationType || null]
      );
      return rows.map((row) => ({ ...toConfirmation(row), message: row.message }));
    }
    throw err;
  }
}

async function updateRsvpMealAllocation(id, payload = {}) {
  const cleanId = String(id || '').trim();
  if (!cleanId) return null;

  const isResetUnknown = payload.savoryCount === null && payload.vegetarianCount === null;
  let nextSavory = null;
  let nextVeg = null;
  let nextPref = null;
  let nextPrefId = null;

  if (!isResetUnknown) {
    const s = Number(payload.savoryCount);
    const v = Number(payload.vegetarianCount);
    if (!Number.isInteger(s) || s < 0 || s > 50 || !Number.isInteger(v) || v < 0 || v > 50) {
      throw Object.assign(new Error('Số phần ăn không hợp lệ.'), { code: 'INVALID_MEAL_COUNT' });
    }
    nextSavory = s;
    nextVeg = v;
    const customLabel =
      typeof payload.mealPreference === 'string'
        ? payload.mealPreference.trim().normalize('NFC').slice(0, 120)
        : '';
    if (s > 0 && v > 0) {
      nextPref = customLabel || `${s} Mặn · ${v} Chay`;
      nextPrefId = 'mixed';
    } else if (v > 0) {
      nextPref = customLabel || 'Món chay';
      nextPrefId = 'vegetarian';
    } else if (s > 0) {
      nextPref = customLabel || 'Món mặn';
      nextPrefId = 'savory';
    } else {
      nextSavory = null;
      nextVeg = null;
      nextPref = null;
      nextPrefId = null;
    }
  }

  const hasMealNote = Object.hasOwn(payload, 'mealNote');
  const nextNote = hasMealNote
    ? String(payload.mealNote || '').trim().normalize('NFC').slice(0, 300)
    : null;

  const { rows } = await query(
    `UPDATE wedding_rsvps
     SET savory_count = $2,
         vegetarian_count = $3,
         meal_preference = $4,
         meal_preference_id = $5,
         meal_note = COALESCE($6, meal_note),
         meal_note_reviewed = TRUE,
         updated_at = now()
     WHERE id = $1
     RETURNING ${extendedConfirmationColumns},
       to_jsonb(wedding_rsvps)->>'invitation_id' AS invitation_id`,
    [cleanId, nextSavory, nextVeg, nextPref, nextPrefId, nextNote]
  );

  return rows[0] ? { ...toConfirmation(rows[0]), message: rows[0].message } : null;
}

async function removeRsvps(id, invitationType, ids = null) {
  if (Array.isArray(ids) && ids.length > 0) {
    const cleanIds = ids
      .map((item) => String(item || '').trim())
      .filter(Boolean)
      .slice(0, 5000);
    if (cleanIds.length > 0) {
      await query(
        `DELETE FROM wedding_rsvps
          WHERE id = ANY($1::text[]) AND ($2::text IS NULL OR invitation_type = $2)`,
        [cleanIds, invitationType || null]
      );
    }
  } else {
    await query(
      `DELETE FROM wedding_rsvps
        WHERE ($1::text IS NULL OR id = $1) AND ($2::text IS NULL OR invitation_type = $2)`,
      [id || null, invitationType || null]
    );
  }
  const { rows } = await query('SELECT count(*)::int AS count FROM wedding_rsvps');
  return rows[0].count;
}

async function importLegacyRsvps(storedRecords, browserRecords) {
  const unique = new Map();
  for (const record of [...storedRecords, ...browserRecords]) {
    if (
      !record ||
      typeof record.id !== 'string' ||
      !legacyIdPattern.test(record.id) ||
      unique.has(record.id)
    ) {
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
  if (isMutualSide(row.side_id || null, row.side)) {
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
    mealPreference: row.meal_preference || '',
    mealNote: row.meal_note || '',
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
    // Scheduled retry remains queued if webhook is temporarily unreachable.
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
    console.error('Unable to update one or more RSVP delivery records.');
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
  findPersonalizedRsvp,
  findPublicRsvpByClaim,
  getSideRsvpLockState,
  importLegacyRsvps,
  isMutualSide,
  inviteIdPattern,
  listPublicSideWishes,
  listRsvps,
  normalizeRsvp,
  removeRsvps,
  saveRsvp: submitRsvpMakeFirst,
  submitRsvpMakeFirst,
  submissionIdPattern,
  toConfirmation,
  undoPersonalizedRsvp,
  updatePersonalizedRsvp,
  updateRsvpMealAllocation,
};
