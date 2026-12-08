const { connectLambda, getStore } = require('@netlify/blobs');
const { connectWithRetry, query } = require('./db');
const { STORE_NAME } = require('./netlifyBackend');

const MAX_INVITATIONS = 5000;
const completedImports = new Set();

async function importLegacyBlob(event, key, importRows) {
  // The local Express adapter has no Netlify Blobs credentials.
  if (!event || typeof event.blobs !== 'string' || !event.blobs || completedImports.has(key)) return;

  try {
    if (key === 'cms_settings') {
      const existing = await query('SELECT 1 FROM wedding_cms_settings WHERE id = 1');
      if (existing.rowCount) {
        completedImports.add(key);
        return;
      }
    }

    const { rowCount } = await query('SELECT 1 FROM wedding_cms_blob_imports WHERE key = $1', [key]);
    if (rowCount) {
      completedImports.add(key);
      return;
    }

    connectLambda(event);
    const store = getStore({ name: STORE_NAME, consistency: 'strong' });
    const legacy = await store.get(key, { type: 'json' });
    const connection = await connectWithRetry();
    try {
      await connection.query('BEGIN');
      const claimed = await connection.query(
        'INSERT INTO wedding_cms_blob_imports (key) VALUES ($1) ON CONFLICT DO NOTHING',
        [key]
      );
      if (claimed.rowCount && legacy != null) await importRows(connection, legacy);
      await connection.query('COMMIT');
      completedImports.add(key);
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  } catch (error) {
    // Never let unavailable/unconfigured Netlify Blobs block Neon reads or writes.
    completedImports.add(key);
    console.warn('[cms] Skipped legacy Netlify Blobs import:', error?.code || error?.name || 'Error');
  }
}

function importLegacySettings(event) {
  return importLegacyBlob(event, 'cms_settings', async (connection, legacy) => {
    if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) {
      throw new Error('Unexpected legacy CMS settings.');
    }
    await connection.query(
      'INSERT INTO wedding_cms_settings (id, revision, settings) VALUES (1, 1, $1) ON CONFLICT DO NOTHING',
      [legacy]
    );
  });
}

function importLegacyInvitations(event) {
  return importLegacyBlob(event, 'cms_invitations', async (connection, legacy) => {
    if (!Array.isArray(legacy)) throw new Error('Unexpected legacy invitations.');
    const now = new Date();
    const records = legacy
      .filter((record) => record?.id != null && record?.guestName && record?.url)
      .slice(0, MAX_INVITATIONS)
      .map((record) => {
        const created = new Date(record.createdAt);
        return {
          id: String(record.id),
          side: record.side === 'groom' ? 'groom' : 'bride',
          created_at: Number.isNaN(created.getTime()) ? now : created,
          guest_name: String(record.guestName || ''),
          inviter: String(record.inviter || ''),
          lang: String(record.lang || 'vi'),
          song_id: String(record.songId || 'young-and-beautiful'),
          song_title: String(record.songTitle || ''),
          song_artist: String(record.songArtist || ''),
          url: String(record.url || ''),
          invitation: record,
        };
      });
    await connection.query(
      `INSERT INTO wedding_cms_invitations
        (id, side, created_at, guest_name, inviter, lang, song_id, song_title, song_artist, url, invitation)
       SELECT id, side, created_at, guest_name, inviter, lang, song_id, song_title, song_artist, url, invitation
       FROM jsonb_to_recordset($1::jsonb)
       AS legacy(
         id text, side text, created_at timestamptz,
         guest_name text, inviter text, lang text,
         song_id text, song_title text, song_artist text, url text,
         invitation jsonb
       )
       ON CONFLICT DO NOTHING`,
      [JSON.stringify(records)]
    );
  });
}

function hydrateSideFromRow(profileRow, scheduleRows, baseSide = {}) {
  if (!profileRow) return baseSide;
  const sortedSchedules = [...scheduleRows].sort((a, b) => a.sort_order - b.sort_order);
  const viSchedules = sortedSchedules.map((s) => ({
    time: s.time_display,
    title: s.title,
    detail: s.detail,
  }));
  const enSchedules = sortedSchedules.map((s) => ({
    time: s.i18n?.en?.time || s.time_display,
    title: s.i18n?.en?.title || s.title,
    detail: s.i18n?.en?.detail || s.detail,
  }));
  const zhSchedules = sortedSchedules.map((s) => ({
    time: s.i18n?.zh?.time || s.time_display,
    title: s.i18n?.zh?.title || s.title,
    detail: s.i18n?.zh?.detail || s.detail,
  }));

  const profileI18n = profileRow.i18n && typeof profileRow.i18n === 'object' ? profileRow.i18n : {};
  const baseI18n = baseSide?.i18n && typeof baseSide.i18n === 'object' ? baseSide.i18n : {};

  return {
    ...baseSide,
    fullName: profileRow.full_name,
    shortName: profileRow.short_name,
    dob: profileRow.dob,
    phone: profileRow.phone,
    father: profileRow.father_name,
    mother: profileRow.mother_name,
    bio: profileRow.bio,
    avatar: profileRow.avatar_url,
    ceremonyTitle: profileRow.ceremony_title,
    cardTitle: profileRow.card_title,
    dateShort: profileRow.date_short,
    timeDayHeader: profileRow.time_day_header,
    monthBox: profileRow.month_box,
    dayNumber: profileRow.day_number,
    yearBox: profileRow.year_box,
    lunarDate: profileRow.lunar_date,
    isoDate: profileRow.iso_date,
    venueHostName: profileRow.venue_host_name,
    venueHall: profileRow.venue_hall,
    regionCaps: profileRow.region_caps,
    address: profileRow.address,
    googleMapsUrl: profileRow.google_maps_url,
    embedMapUrl: profileRow.embed_map_url,
    venueIntro: profileRow.venue_intro,
    venueEtching: profileRow.venue_etching_url,
    rsvpSubtitle: profileRow.rsvp_subtitle,
    rsvpSideOptions: Array.isArray(profileRow.rsvp_side_options)
      ? profileRow.rsvp_side_options
      : (baseSide.rsvpSideOptions || []),
    scheduleItems: sortedSchedules.length > 0 ? viSchedules : (baseSide.scheduleItems || []),
    i18n: {
      en: {
        ...(baseI18n.en || {}),
        ...(profileI18n.en || {}),
        scheduleItems: sortedSchedules.length > 0 ? enSchedules : (profileI18n.en?.scheduleItems || baseI18n.en?.scheduleItems || []),
      },
      zh: {
        ...(baseI18n.zh || {}),
        ...(profileI18n.zh || {}),
        scheduleItems: sortedSchedules.length > 0 ? zhSchedules : (profileI18n.zh?.scheduleItems || baseI18n.zh?.scheduleItems || []),
      },
    },
  };
}

async function readSettings() {
  try {
    const { rows } = await query(`
      SELECT
        (SELECT row_to_json(s) FROM wedding_cms_settings s WHERE s.id = 1) AS cms_row,
        (SELECT row_to_json(t) FROM wedding_theme_settings t WHERE t.id = 1) AS theme_row,
        (SELECT row_to_json(m) FROM wedding_music_settings m WHERE m.id = 1) AS music_row,
        COALESCE((SELECT json_agg(p) FROM wedding_card_profiles p), '[]'::json) AS profiles,
        COALESCE((SELECT json_agg(sc ORDER BY sc.side, sc.sort_order) FROM wedding_schedule_items sc), '[]'::json) AS schedules,
        COALESCE((SELECT json_agg(ma ORDER BY ma.slot_key) FROM wedding_media_assets ma), '[]'::json) AS media_assets,
        COALESCE((SELECT json_agg(gp ORDER BY gp.sort_order, gp.photo_id) FROM wedding_gallery_photos gp), '[]'::json) AS gallery_photos,
        COALESCE((SELECT json_agg(sm ORDER BY sm.sort_order) FROM wedding_story_milestones sm), '[]'::json) AS story_milestones,
        COALESCE((SELECT json_agg(ax) FROM wedding_auxiliary_content ax), '[]'::json) AS aux_rows
    `);

    const data = rows[0] || {};
    const cmsRow = data.cms_row;
    const baseSettings = (cmsRow?.settings && typeof cmsRow.settings === 'object') ? cmsRow.settings : {};
    const profiles = Array.isArray(data.profiles) ? data.profiles : [];
    const schedules = Array.isArray(data.schedules) ? data.schedules : [];
    const mediaAssets = Array.isArray(data.media_assets) ? data.media_assets : [];
    const galleryPhotos = Array.isArray(data.gallery_photos) ? data.gallery_photos : [];
    const storyMilestones = Array.isArray(data.story_milestones) ? data.story_milestones : [];
    const auxRows = Array.isArray(data.aux_rows) ? data.aux_rows : [];

    const hasRelationalSeed = profiles.length > 0 || mediaAssets.length > 0 || galleryPhotos.length > 0;
    if (!cmsRow && !hasRelationalSeed) {
      return { revision: 0, settings: null };
    }

    const latestTimestamps = [
      baseSettings.updatedAt,
      data.theme_row?.updated_at,
      data.music_row?.updated_at,
      ...profiles.map((r) => r.updated_at),
      ...schedules.map((r) => r.updated_at),
      ...mediaAssets.map((r) => r.updated_at),
      ...galleryPhotos.map((r) => r.updated_at),
      ...storyMilestones.map((r) => r.updated_at),
      ...auxRows.map((r) => r.updated_at),
    ]
      .map((ts) => (ts ? Date.parse(ts) : NaN))
      .filter((ms) => Number.isFinite(ms));

    const nextSettings = {
      ...baseSettings,
      updatedAt:
        latestTimestamps.length > 0
          ? new Date(Math.max(...latestTimestamps)).toISOString()
          : baseSettings.updatedAt || null,
    };

    if (data.theme_row) {
      const t = data.theme_row;
      nextSettings.theme = {
        ...(baseSettings.theme || {}),
        ivory: t.ivory,
        champagne: t.champagne,
        pearl: t.pearl,
        navy: t.navy,
        gold: t.gold,
        slate: t.slate,
        monogram: t.monogram,
        creditLabel: t.credit_label,
        creditUrl: t.credit_url,
      };
    }

    if (data.music_row) {
      const m = data.music_row;
      nextSettings.music = {
        ...(baseSettings.music || {}),
        defaultSongId: m.default_song_id,
        brideDefaultSongId: m.bride_default_song_id,
        groomDefaultSongId: m.groom_default_song_id,
      };
    }

    const brideProfile = profiles.find((p) => p.side === 'bride');
    const groomProfile = profiles.find((p) => p.side === 'groom');
    if (brideProfile) {
      nextSettings.bride = hydrateSideFromRow(
        brideProfile,
        schedules.filter((s) => s.side === 'bride'),
        baseSettings.bride
      );
    }
    if (groomProfile) {
      nextSettings.groom = hydrateSideFromRow(
        groomProfile,
        schedules.filter((s) => s.side === 'groom'),
        baseSettings.groom
      );
    }

    if (mediaAssets.length > 0) {
      const mediaMap = { ...(baseSettings.media || {}) };
      for (const item of mediaAssets) {
        mediaMap[item.slot_key] = {
          src: item.src,
          position: item.object_position || '50% 50%',
          alt: item.alt_text || '',
          label: item.label || item.slot_key,
          category: item.category || 'general',
        };
      }
      nextSettings.media = mediaMap;
      if (mediaMap.bride_avatar?.src && nextSettings.bride) {
        nextSettings.bride.avatar = mediaMap.bride_avatar.src;
      }
      if (mediaMap.groom_avatar?.src && nextSettings.groom) {
        nextSettings.groom.avatar = mediaMap.groom_avatar.src;
      }
      if (mediaMap.bride_venue_etching?.src && nextSettings.bride) {
        nextSettings.bride.venueEtching = mediaMap.bride_venue_etching.src;
      }
      if (mediaMap.groom_venue_etching?.src && nextSettings.groom) {
        nextSettings.groom.venueEtching = mediaMap.groom_venue_etching.src;
      }
    }

    if (galleryPhotos.length > 0) {
      nextSettings.gallery = galleryPhotos.map((g) => ({
        id: g.photo_id,
        sortOrder: g.sort_order,
        src: g.src,
        fullSrc: g.full_src || '',
        thumbnail: g.thumbnail_src || '',
        category: g.category || 'grand-hall',
        position: g.object_position || '50% 28%',
        cameoPosition: g.cameo_position || g.object_position || '50% 28%',
        cameoZoom: Number(g.cameo_zoom) || 1.15,
        inCameo: g.in_cameo !== false,
        active: g.is_active !== false,
        title: g.title_vi || '',
        caption: g.caption_vi || '',
        i18n: {
          en: { title: g.title_en || '', caption: g.caption_en || '' },
          zh: { title: g.title_zh || '', caption: g.caption_zh || '' },
        },
      }));
    }

    if (storyMilestones.length > 0) {
      nextSettings.story = storyMilestones.map((s) => ({
        sortOrder: s.sort_order,
        year: s.year_label,
        image: s.image_src,
        position: s.object_position || '50% 25%',
        title: s.title_vi || '',
        subtitle: s.subtitle_vi || '',
        description: s.description_vi || '',
        i18n: {
          en: { title: s.title_en || '', subtitle: s.subtitle_en || '', description: s.description_en || '' },
          zh: { title: s.title_zh || '', subtitle: s.subtitle_zh || '', description: s.description_zh || '' },
        },
      }));
    }

    if (auxRows.length > 0) {
      const shared = { ...(baseSettings.shared || {}) };
      const auxiliary = { ...(baseSettings.auxiliary || {}) };
      for (const row of auxRows) {
        const loc = row.locale;
        shared[loc] = {
          ...(shared[loc] || {}),
          announcementLine1: row.announcement_line1,
          announcementLine2: row.announcement_line2,
          quoteLine1: row.quote_line1,
          quoteLine2: row.quote_line2,
          countdownScript: row.countdown_script,
          rsvpQuote: row.rsvp_quote,
          footerLine1: row.footer_line1,
          footerLine2: row.footer_line2,
          footerThankYou: row.footer_thank_you,
        };
        auxiliary[loc] = {
          ...(auxiliary[loc] || {}),
          envelope: row.envelope_texts || {},
          hero: row.hero_texts || {},
          countdown: row.countdown_texts || {},
          formal: row.formal_texts || {},
          scratch: row.scratch_texts || {},
          schedule: row.schedule_texts || {},
          venue: row.venue_texts || {},
          gallery: row.gallery_texts || {},
          rsvp: row.rsvp_texts || {},
          quickActions: row.quick_actions_texts || {},
          seo: row.seo_texts || {},
        };
      }
      nextSettings.shared = shared;
      nextSettings.auxiliary = auxiliary;
    }

    return {
      revision: cmsRow?.revision ?? 1,
      settings: nextSettings,
    };
  } catch (error) {
    if (error.code === '42P01' || error.code === '42703') {
      const { rows } = await query('SELECT revision, settings FROM wedding_cms_settings WHERE id = 1');
      return rows[0] || { revision: 0, settings: null };
    }
    throw error;
  }
}

async function syncNormalizedTables(connection, settings) {
  if (settings.theme && typeof settings.theme === 'object') {
    const t = settings.theme;
    await connection.query(
      `INSERT INTO wedding_theme_settings
        (id, ivory, champagne, pearl, navy, gold, slate, monogram, credit_label, credit_url, updated_at)
       VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, now())
       ON CONFLICT (id) DO UPDATE SET
         ivory = EXCLUDED.ivory,
         champagne = EXCLUDED.champagne,
         pearl = EXCLUDED.pearl,
         navy = EXCLUDED.navy,
         gold = EXCLUDED.gold,
         slate = EXCLUDED.slate,
         monogram = EXCLUDED.monogram,
         credit_label = EXCLUDED.credit_label,
         credit_url = EXCLUDED.credit_url,
         updated_at = now()`,
      [
        String(t.ivory || '#E8E1E8'),
        String(t.champagne || '#D8CDD5'),
        String(t.pearl || '#F3EEF3'),
        String(t.navy || '#453E4B'),
        String(t.gold || '#8F7E89'),
        String(t.slate || '#6B7084'),
        String(t.monogram || 'HH'),
        String(t.creditLabel || 'Hoàng Huynh'),
        String(t.creditUrl || 'https://hoanghuynh-portfolio.netlify.app/'),
      ]
    );
  }

  if (settings.music && typeof settings.music === 'object') {
    const m = settings.music;
    await connection.query(
      `INSERT INTO wedding_music_settings
        (id, default_song_id, bride_default_song_id, groom_default_song_id, updated_at)
       VALUES (1, $1, $2, $3, now())
       ON CONFLICT (id) DO UPDATE SET
         default_song_id = EXCLUDED.default_song_id,
         bride_default_song_id = EXCLUDED.bride_default_song_id,
         groom_default_song_id = EXCLUDED.groom_default_song_id,
         updated_at = now()`,
      [
        String(m.defaultSongId || 'young-and-beautiful'),
        String(m.brideDefaultSongId || ''),
        String(m.groomDefaultSongId || ''),
      ]
    );
  }

  const profileRecords = [];
  const scheduleSidesToReplace = [];
  const scheduleRecords = [];

  for (const side of ['bride', 'groom']) {
    const p = settings[side];
    if (!p || typeof p !== 'object') continue;
    const avatarUrl = settings.media?.[`${side}_avatar`]?.src || p.avatar || (side === 'groom' ? '/groom.webp' : '/bride.webp');
    const etchingUrl = settings.media?.[`${side}_venue_etching`]?.src || p.venueEtching || '';
    const sideOpts = Array.isArray(p.rsvpSideOptions) ? p.rsvpSideOptions : [];
    const i18nObj = p.i18n && typeof p.i18n === 'object' ? p.i18n : {};

    profileRecords.push({
      side,
      full_name: String(p.fullName || ''),
      short_name: String(p.shortName || ''),
      dob: String(p.dob || ''),
      phone: String(p.phone || ''),
      father_name: String(p.father || ''),
      mother_name: String(p.mother || ''),
      bio: String(p.bio || ''),
      avatar_url: String(avatarUrl),
      ceremony_title: String(p.ceremonyTitle || ''),
      card_title: String(p.cardTitle || ''),
      date_short: String(p.dateShort || ''),
      time_day_header: String(p.timeDayHeader || ''),
      month_box: String(p.monthBox || ''),
      day_number: String(p.dayNumber || ''),
      year_box: String(p.yearBox || ''),
      lunar_date: String(p.lunarDate || ''),
      iso_date: String(p.isoDate || ''),
      venue_host_name: String(p.venueHostName || ''),
      venue_hall: String(p.venueHall || ''),
      region_caps: String(p.regionCaps || ''),
      address: String(p.address || ''),
      google_maps_url: String(p.googleMapsUrl || ''),
      embed_map_url: String(p.embedMapUrl || ''),
      venue_intro: String(p.venueIntro || ''),
      venue_etching_url: String(etchingUrl),
      rsvp_subtitle: String(p.rsvpSubtitle || ''),
      rsvp_side_options: sideOpts,
      i18n: i18nObj,
    });

    if (Array.isArray(p.scheduleItems)) {
      scheduleSidesToReplace.push(side);
      const enItems = Array.isArray(i18nObj.en?.scheduleItems) ? i18nObj.en.scheduleItems : [];
      const zhItems = Array.isArray(i18nObj.zh?.scheduleItems) ? i18nObj.zh.scheduleItems : [];
      for (let i = 0; i < p.scheduleItems.length; i += 1) {
        const item = p.scheduleItems[i] || {};
        scheduleRecords.push({
          side,
          sort_order: i + 1,
          time_display: String(item.time || ''),
          title: String(item.title || ''),
          detail: String(item.detail || ''),
          i18n: {
            en: enItems[i] || { time: item.time || '', title: item.title || '', detail: item.detail || '' },
            zh: zhItems[i] || { time: item.time || '', title: item.title || '', detail: item.detail || '' },
          },
        });
      }
    }
  }

  if (profileRecords.length > 0) {
    await connection.query(
      `INSERT INTO wedding_card_profiles (
         side, full_name, short_name, dob, phone, father_name, mother_name, bio, avatar_url,
         ceremony_title, card_title, date_short, time_day_header, month_box, day_number, year_box,
         lunar_date, iso_date, venue_host_name, venue_hall, region_caps, address,
         google_maps_url, embed_map_url, venue_intro, venue_etching_url,
         rsvp_subtitle, rsvp_side_options, i18n, updated_at
       )
       SELECT
         side, full_name, short_name, dob, phone, father_name, mother_name, bio, avatar_url,
         ceremony_title, card_title, date_short, time_day_header, month_box, day_number, year_box,
         lunar_date, iso_date, venue_host_name, venue_hall, region_caps, address,
         google_maps_url, embed_map_url, venue_intro, venue_etching_url,
         rsvp_subtitle, rsvp_side_options, i18n, now()
       FROM jsonb_to_recordset($1::jsonb) AS r(
         side text, full_name text, short_name text, dob text, phone text,
         father_name text, mother_name text, bio text, avatar_url text,
         ceremony_title text, card_title text, date_short text, time_day_header text,
         month_box text, day_number text, year_box text, lunar_date text, iso_date text,
         venue_host_name text, venue_hall text, region_caps text, address text,
         google_maps_url text, embed_map_url text, venue_intro text, venue_etching_url text,
         rsvp_subtitle text, rsvp_side_options jsonb, i18n jsonb
       )
       ON CONFLICT (side) DO UPDATE SET
         full_name = EXCLUDED.full_name,
         short_name = EXCLUDED.short_name,
         dob = EXCLUDED.dob,
         phone = EXCLUDED.phone,
         father_name = EXCLUDED.father_name,
         mother_name = EXCLUDED.mother_name,
         bio = EXCLUDED.bio,
         avatar_url = EXCLUDED.avatar_url,
         ceremony_title = EXCLUDED.ceremony_title,
         card_title = EXCLUDED.card_title,
         date_short = EXCLUDED.date_short,
         time_day_header = EXCLUDED.time_day_header,
         month_box = EXCLUDED.month_box,
         day_number = EXCLUDED.day_number,
         year_box = EXCLUDED.year_box,
         lunar_date = EXCLUDED.lunar_date,
         iso_date = EXCLUDED.iso_date,
         venue_host_name = EXCLUDED.venue_host_name,
         venue_hall = EXCLUDED.venue_hall,
         region_caps = EXCLUDED.region_caps,
         address = EXCLUDED.address,
         google_maps_url = EXCLUDED.google_maps_url,
         embed_map_url = EXCLUDED.embed_map_url,
         venue_intro = EXCLUDED.venue_intro,
         venue_etching_url = EXCLUDED.venue_etching_url,
         rsvp_subtitle = EXCLUDED.rsvp_subtitle,
         rsvp_side_options = EXCLUDED.rsvp_side_options,
         i18n = EXCLUDED.i18n,
         updated_at = now()`,
      [JSON.stringify(profileRecords)]
    );
  }

  if (scheduleSidesToReplace.length > 0) {
    await connection.query(
      'DELETE FROM wedding_schedule_items WHERE side = ANY($1::text[])',
      [scheduleSidesToReplace]
    );
    if (scheduleRecords.length > 0) {
      await connection.query(
        `INSERT INTO wedding_schedule_items (side, sort_order, time_display, title, detail, i18n, updated_at)
         SELECT side, sort_order, time_display, title, detail, i18n, now()
         FROM jsonb_to_recordset($1::jsonb) AS r(
           side text, sort_order smallint, time_display text, title text, detail text, i18n jsonb
         )`,
        [JSON.stringify(scheduleRecords)]
      );
    }
  }

  if (settings.media && typeof settings.media === 'object' && !Array.isArray(settings.media)) {
    const mediaRecords = Object.entries(settings.media)
      .filter(([key, val]) => key && val && typeof val === 'object' && typeof val.src === 'string')
      .map(([slotKey, val]) => ({
        slot_key: slotKey,
        category: String(val.category || 'general'),
        label: String(val.label || slotKey),
        src: val.src,
        object_position: String(val.position || '50% 50%'),
        alt_text: String(val.alt || ''),
      }));

    if (mediaRecords.length > 0) {
      await connection.query(
        `INSERT INTO wedding_media_assets (slot_key, category, label, src, object_position, alt_text, updated_at)
         SELECT slot_key, category, label, src, object_position, alt_text, now()
         FROM jsonb_to_recordset($1::jsonb) AS r(
           slot_key text, category text, label text, src text, object_position text, alt_text text
         )
         ON CONFLICT (slot_key) DO UPDATE SET
           category = EXCLUDED.category,
           label = EXCLUDED.label,
           src = EXCLUDED.src,
           object_position = EXCLUDED.object_position,
           alt_text = EXCLUDED.alt_text,
           updated_at = now()`,
        [JSON.stringify(mediaRecords)]
      );
    }
  }

  if (Array.isArray(settings.gallery)) {
    const validCategories = new Set(['grand-hall', 'street-heritage', 'traditional', 'artistic']);
    const normalizedGallery = settings.gallery
      .filter((g) => g && typeof g === 'object' && g.src)
      .map((g, idx) => {
        const photoId = Number.isInteger(Number(g.id)) && Number(g.id) > 0 ? Number(g.id) : idx + 1;
        const cat = validCategories.has(g.category) ? g.category : 'grand-hall';
        return {
          photo_id: photoId,
          sort_order: idx + 1,
          src: String(g.src),
          full_src: String(g.fullSrc || ''),
          thumbnail_src: String(g.thumbnail || ''),
          category: cat,
          object_position: String(g.position || '50% 28%'),
          cameo_position: String(g.cameoPosition || g.position || '50% 28%'),
          cameo_zoom: Number.isFinite(Number(g.cameoZoom)) ? Number(g.cameoZoom) : 1.15,
          in_cameo: g.inCameo !== false,
          is_active: g.active !== false,
          title_vi: String(g.title || ''),
          caption_vi: String(g.caption || ''),
          title_en: String(g.i18n?.en?.title || ''),
          caption_en: String(g.i18n?.en?.caption || ''),
          title_zh: String(g.i18n?.zh?.title || ''),
          caption_zh: String(g.i18n?.zh?.caption || ''),
        };
      });

    const ids = normalizedGallery.map((g) => g.photo_id);
    if (ids.length > 0) {
      await connection.query(
        'DELETE FROM wedding_gallery_photos WHERE NOT (photo_id = ANY($1::int[]))',
        [ids]
      );
      await connection.query(
        `INSERT INTO wedding_gallery_photos (
           photo_id, sort_order, src, full_src, thumbnail_src, category,
           object_position, cameo_position, cameo_zoom, in_cameo, is_active,
           title_vi, caption_vi, title_en, caption_en, title_zh, caption_zh, updated_at
         )
         SELECT
           photo_id, sort_order, src, full_src, thumbnail_src, category,
           object_position, cameo_position, cameo_zoom, in_cameo, is_active,
           title_vi, caption_vi, title_en, caption_en, title_zh, caption_zh, now()
         FROM jsonb_to_recordset($1::jsonb) AS r(
           photo_id int, sort_order smallint, src text, full_src text, thumbnail_src text, category text,
           object_position text, cameo_position text, cameo_zoom numeric(4,2), in_cameo boolean, is_active boolean,
           title_vi text, caption_vi text, title_en text, caption_en text, title_zh text, caption_zh text
         )
         ON CONFLICT (photo_id) DO UPDATE SET
           sort_order = EXCLUDED.sort_order,
           src = EXCLUDED.src,
           full_src = EXCLUDED.full_src,
           thumbnail_src = EXCLUDED.thumbnail_src,
           category = EXCLUDED.category,
           object_position = EXCLUDED.object_position,
           cameo_position = EXCLUDED.cameo_position,
           cameo_zoom = EXCLUDED.cameo_zoom,
           in_cameo = EXCLUDED.in_cameo,
           is_active = EXCLUDED.is_active,
           title_vi = EXCLUDED.title_vi,
           caption_vi = EXCLUDED.caption_vi,
           title_en = EXCLUDED.title_en,
           caption_en = EXCLUDED.caption_en,
           title_zh = EXCLUDED.title_zh,
           caption_zh = EXCLUDED.caption_zh,
           updated_at = now()`,
        [JSON.stringify(normalizedGallery)]
      );
    }
  }

  if (Array.isArray(settings.story) && settings.story.length > 0) {
    const storyRecords = settings.story.map((s = {}, i) => ({
      sort_order: i + 1,
      year_label: String(s.year || ''),
      image_src: String(s.image || ''),
      object_position: String(s.position || '50% 25%'),
      title_vi: String(s.title || ''),
      subtitle_vi: String(s.subtitle || ''),
      description_vi: String(s.description || ''),
      title_en: String(s.i18n?.en?.title || ''),
      subtitle_en: String(s.i18n?.en?.subtitle || ''),
      description_en: String(s.i18n?.en?.description || ''),
      title_zh: String(s.i18n?.zh?.title || ''),
      subtitle_zh: String(s.i18n?.zh?.subtitle || ''),
      description_zh: String(s.i18n?.zh?.description || ''),
    }));
    await connection.query('DELETE FROM wedding_story_milestones');
    await connection.query(
      `INSERT INTO wedding_story_milestones (
         sort_order, year_label, image_src, object_position,
         title_vi, subtitle_vi, description_vi,
         title_en, subtitle_en, description_en,
         title_zh, subtitle_zh, description_zh, updated_at
       )
       SELECT
         sort_order, year_label, image_src, object_position,
         title_vi, subtitle_vi, description_vi,
         title_en, subtitle_en, description_en,
         title_zh, subtitle_zh, description_zh, now()
       FROM jsonb_to_recordset($1::jsonb) AS r(
         sort_order smallint, year_label text, image_src text, object_position text,
         title_vi text, subtitle_vi text, description_vi text,
         title_en text, subtitle_en text, description_en text,
         title_zh text, subtitle_zh text, description_zh text
       )`,
      [JSON.stringify(storyRecords)]
    );
  }

  const auxRecords = [];
  for (const loc of ['vi', 'en', 'zh']) {
    const sh = settings.shared?.[loc];
    const ax = settings.auxiliary?.[loc];
    if (!sh && !ax) continue;
    auxRecords.push({
      locale: loc,
      announcement_line1: String(sh?.announcementLine1 ?? ''),
      announcement_line2: String(sh?.announcementLine2 ?? ''),
      quote_line1: String(sh?.quoteLine1 ?? ''),
      quote_line2: String(sh?.quoteLine2 ?? ''),
      countdown_script: String(sh?.countdownScript ?? ''),
      rsvp_quote: String(sh?.rsvpQuote ?? ''),
      footer_line1: String(sh?.footerLine1 ?? ''),
      footer_line2: String(sh?.footerLine2 ?? ''),
      footer_thank_you: String(sh?.footerThankYou ?? 'Thank you!'),
      envelope_texts: ax?.envelope || {},
      hero_texts: ax?.hero || {},
      countdown_texts: ax?.countdown || {},
      formal_texts: ax?.formal || {},
      scratch_texts: ax?.scratch || {},
      schedule_texts: ax?.schedule || {},
      venue_texts: ax?.venue || {},
      gallery_texts: ax?.gallery || {},
      rsvp_texts: ax?.rsvp || {},
      quick_actions_texts: ax?.quickActions || {},
      seo_texts: ax?.seo || {},
    });
  }

  if (auxRecords.length > 0) {
    await connection.query(
      `INSERT INTO wedding_auxiliary_content (
         locale,
         announcement_line1, announcement_line2, quote_line1, quote_line2,
         countdown_script, rsvp_quote, footer_line1, footer_line2, footer_thank_you,
         envelope_texts, hero_texts, countdown_texts, formal_texts, scratch_texts,
         schedule_texts, venue_texts, gallery_texts, rsvp_texts, quick_actions_texts, seo_texts,
         updated_at
       )
       SELECT
         locale,
         announcement_line1, announcement_line2, quote_line1, quote_line2,
         countdown_script, rsvp_quote, footer_line1, footer_line2, footer_thank_you,
         envelope_texts, hero_texts, countdown_texts, formal_texts, scratch_texts,
         schedule_texts, venue_texts, gallery_texts, rsvp_texts, quick_actions_texts, seo_texts,
         now()
       FROM jsonb_to_recordset($1::jsonb) AS r(
         locale text,
         announcement_line1 text, announcement_line2 text, quote_line1 text, quote_line2 text,
         countdown_script text, rsvp_quote text, footer_line1 text, footer_line2 text, footer_thank_you text,
         envelope_texts jsonb, hero_texts jsonb, countdown_texts jsonb, formal_texts jsonb, scratch_texts jsonb,
         schedule_texts jsonb, venue_texts jsonb, gallery_texts jsonb, rsvp_texts jsonb,
         quick_actions_texts jsonb, seo_texts jsonb
       )
       ON CONFLICT (locale) DO UPDATE SET
         announcement_line1 = EXCLUDED.announcement_line1,
         announcement_line2 = EXCLUDED.announcement_line2,
         quote_line1 = EXCLUDED.quote_line1,
         quote_line2 = EXCLUDED.quote_line2,
         countdown_script = EXCLUDED.countdown_script,
         rsvp_quote = EXCLUDED.rsvp_quote,
         footer_line1 = EXCLUDED.footer_line1,
         footer_line2 = EXCLUDED.footer_line2,
         footer_thank_you = EXCLUDED.footer_thank_you,
         envelope_texts = CASE WHEN EXCLUDED.envelope_texts = '{}'::jsonb THEN wedding_auxiliary_content.envelope_texts ELSE EXCLUDED.envelope_texts END,
         hero_texts = CASE WHEN EXCLUDED.hero_texts = '{}'::jsonb THEN wedding_auxiliary_content.hero_texts ELSE EXCLUDED.hero_texts END,
         countdown_texts = CASE WHEN EXCLUDED.countdown_texts = '{}'::jsonb THEN wedding_auxiliary_content.countdown_texts ELSE EXCLUDED.countdown_texts END,
         formal_texts = CASE WHEN EXCLUDED.formal_texts = '{}'::jsonb THEN wedding_auxiliary_content.formal_texts ELSE EXCLUDED.formal_texts END,
         scratch_texts = CASE WHEN EXCLUDED.scratch_texts = '{}'::jsonb THEN wedding_auxiliary_content.scratch_texts ELSE EXCLUDED.scratch_texts END,
         schedule_texts = CASE WHEN EXCLUDED.schedule_texts = '{}'::jsonb THEN wedding_auxiliary_content.schedule_texts ELSE EXCLUDED.schedule_texts END,
         venue_texts = CASE WHEN EXCLUDED.venue_texts = '{}'::jsonb THEN wedding_auxiliary_content.venue_texts ELSE EXCLUDED.venue_texts END,
         gallery_texts = CASE WHEN EXCLUDED.gallery_texts = '{}'::jsonb THEN wedding_auxiliary_content.gallery_texts ELSE EXCLUDED.gallery_texts END,
         rsvp_texts = CASE WHEN EXCLUDED.rsvp_texts = '{}'::jsonb THEN wedding_auxiliary_content.rsvp_texts ELSE EXCLUDED.rsvp_texts END,
         quick_actions_texts = CASE WHEN EXCLUDED.quick_actions_texts = '{}'::jsonb THEN wedding_auxiliary_content.quick_actions_texts ELSE EXCLUDED.quick_actions_texts END,
         seo_texts = CASE WHEN EXCLUDED.seo_texts = '{}'::jsonb THEN wedding_auxiliary_content.seo_texts ELSE EXCLUDED.seo_texts END,
         updated_at = now()`,
      [JSON.stringify(auxRecords)]
    );
  }
}

async function saveSettings(incoming, revision) {
  const settings = { ...incoming, updatedAt: new Date().toISOString() };
  const connection = await connectWithRetry();
  try {
    await connection.query('BEGIN');
    let savedRow = null;
    if (revision === 0) {
      const { rows } = await connection.query(
        `INSERT INTO wedding_cms_settings (id, revision, settings) VALUES (1, 1, $1)
         ON CONFLICT DO NOTHING RETURNING revision, settings`,
        [settings]
      );
      savedRow = rows[0] || null;
    } else {
      const { rows } = await connection.query(
        `UPDATE wedding_cms_settings SET settings = $1, revision = revision + 1
         WHERE id = 1 AND revision = $2 RETURNING revision, settings`,
        [settings, revision]
      );
      savedRow = rows[0] || null;
    }

    if (!savedRow) {
      await connection.query('ROLLBACK');
      return null;
    }

    await connection.query('SAVEPOINT sync_normalized');
    try {
      await syncNormalizedTables(connection, settings);
    } catch (normErr) {
      if (normErr.code === '42P01' || normErr.code === '42703') {
        await connection.query('ROLLBACK TO SAVEPOINT sync_normalized');
      } else {
        throw normErr;
      }
    }

    await connection.query('COMMIT');
    return savedRow;
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
}

async function readInvitations() {
  try {
    const { rows } = await query(
      `SELECT id, side, created_at, guest_name, inviter, lang, song_id, song_title, song_artist, url, invitation
       FROM wedding_cms_invitations
       ORDER BY created_at DESC, id DESC
       LIMIT $1`,
      [MAX_INVITATIONS]
    );
    return rows.map((row) => ({
      ...(row.invitation || {}),
      id: row.id,
      side: row.side,
      guestName: row.guest_name || row.invitation?.guestName || '',
      inviter: row.inviter ?? row.invitation?.inviter ?? '',
      lang: row.lang || row.invitation?.lang || 'vi',
      songId: row.song_id || row.invitation?.songId || 'young-and-beautiful',
      songTitle: row.song_title || row.invitation?.songTitle || '',
      songArtist: row.song_artist || row.invitation?.songArtist || '',
      url: row.url || row.invitation?.url || '',
    }));
  } catch (error) {
    if (error.code === '42703') {
      const { rows } = await query(
        'SELECT invitation FROM wedding_cms_invitations ORDER BY created_at DESC, id DESC LIMIT $1',
        [MAX_INVITATIONS]
      );
      return rows.map((row) => row.invitation);
    }
    throw error;
  }
}

function localizeServerInviter(rawInviter = '', lang = 'vi', profilesBySide = {}) {
  const trimmed = String(rawInviter || '').trim();
  if (!trimmed) return '';
  if (lang !== 'zh' && lang !== 'en') return trimmed;

  const bVi = String(profilesBySide.bride?.short_name || 'Thu Hiền').trim();
  const gVi = String(profilesBySide.groom?.short_name || 'Đình Huy').trim();
  const bEn = String(profilesBySide.bride?.i18n?.en?.shortName || 'Thu Hien').trim();
  const gEn = String(profilesBySide.groom?.i18n?.en?.shortName || 'Dinh Huy').trim();
  const bZh = String(profilesBySide.bride?.i18n?.zh?.shortName || '秋贤').trim();
  const gZh = String(profilesBySide.groom?.i18n?.zh?.shortName || '廷辉').trim();

  const norm = trimmed
    .normalize('NFD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/\s*&\s*/g, ' & ')
    .replace(/\s+/g, ' ')
    .trim();

  const bViNorm = bVi.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
  const gViNorm = gVi.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();

  if (lang === 'zh') {
    if (norm === `co dau ${bViNorm}` || norm === `co dau ${bZh}` || norm === `bride ${bEn.toLowerCase()}`) {
      return `新娘${bZh}`;
    }
    if (norm === `chu re ${gViNorm}` || norm === `chu re ${gZh}` || norm === `groom ${gEn.toLowerCase()}`) {
      return `新郎${gZh}`;
    }
    if (norm === 'co dau' || norm === 'the bride') return '新娘';
    if (norm === 'chu re' || norm === 'the groom') return '新郎';
    if (norm === 'gia dinh nha gai' || norm === 'nha gai' || norm === "bride's family") return '女方家属';
    if (norm === 'gia dinh nha trai' || norm === 'nha trai' || norm === "groom's family") return '男方家属';
    if (norm === 'ba me co dau' || norm === 'bo me co dau' || norm === "bride's parents") return '女方父母';
    if (norm === 'ba me chu re' || norm === 'bo me chu re' || norm === "groom's parents") return '男方父母';
    if (norm === `${bViNorm} & ${gViNorm}` || norm === `${bViNorm} va ${gViNorm}`) return `${bZh}与${gZh}`;
    if (norm === `${gViNorm} & ${bViNorm}` || norm === `${gViNorm} va ${bViNorm}`) return `${gZh}与${bZh}`;
    return trimmed
      .split(bVi).join(bZh)
      .split(gVi).join(gZh)
      .replace(/^(?:c[ôo]\s+d[âa]u|bride)\s+/iu, '新娘')
      .replace(/^(?:ch[úu]\s+r[ểe]|groom)\s+/iu, '新郎');
  }

  if (norm === `co dau ${bViNorm}` || trimmed === `新娘${bZh}`) return `Bride ${bEn}`;
  if (norm === `chu re ${gViNorm}` || trimmed === `新郎${gZh}`) return `Groom ${gEn}`;
  if (norm === 'co dau' || trimmed === '新娘') return 'The Bride';
  if (norm === 'chu re' || trimmed === '新郎') return 'The Groom';
  if (norm === 'gia dinh nha gai' || norm === 'nha gai' || trimmed === '女方家属') return "Bride's Family";
  if (norm === 'gia dinh nha trai' || norm === 'nha trai' || trimmed === '男方家属') return "Groom's Family";
  if (norm === 'ba me co dau' || norm === 'bo me co dau' || trimmed === '女方父母') return "Bride's Parents";
  if (norm === 'ba me chu re' || norm === 'bo me chu re' || trimmed === '男方父母') return "Groom's Parents";
  if (norm === `${bViNorm} & ${gViNorm}` || norm === `${bViNorm} va ${gViNorm}` || trimmed === `${bZh}与${gZh}`) {
    return `${bEn} & ${gEn}`;
  }
  if (norm === `${gViNorm} & ${bViNorm}` || norm === `${gViNorm} va ${bViNorm}` || trimmed === `${gZh}与${bZh}`) {
    return `${gEn} & ${bEn}`;
  }
  return trimmed
    .split(bVi).join(bEn)
    .split(gVi).join(gEn)
    .replace(/^(?:c[ôo]\s+d[âa]u|新娘)\s*/iu, 'Bride ')
    .replace(/^(?:ch[úu]\s+r[ểe]|新郎)\s*/iu, 'Groom ');
}

async function saveInvitation(record, createdAt) {
  let profilesBySide = {};
  if (record?.lang === 'zh' || record?.lang === 'en') {
    try {
      const { rows } = await query('SELECT side, short_name, i18n FROM wedding_card_profiles');
      for (const r of rows) {
        profilesBySide[r.side] = r;
      }
    } catch {
      profilesBySide = {};
    }
  }
  const resolvedInviter = localizeServerInviter(
    record.inviter || '',
    record.lang || 'vi',
    profilesBySide
  );
  const normalizedRecord = {
    ...record,
    inviter: resolvedInviter,
  };

  try {
    await query(
      `INSERT INTO wedding_cms_invitations (
         id, side, created_at, guest_name, inviter, lang,
         song_id, song_title, song_artist, url, updated_at, invitation
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now(), $11)
       ON CONFLICT (id) DO UPDATE SET
         side = EXCLUDED.side,
         created_at = EXCLUDED.created_at,
         guest_name = EXCLUDED.guest_name,
         inviter = EXCLUDED.inviter,
         lang = EXCLUDED.lang,
         song_id = EXCLUDED.song_id,
         song_title = EXCLUDED.song_title,
         song_artist = EXCLUDED.song_artist,
         url = EXCLUDED.url,
         updated_at = now(),
         invitation = EXCLUDED.invitation`,
      [
        normalizedRecord.id,
        normalizedRecord.side,
        createdAt,
        normalizedRecord.guestName || '',
        normalizedRecord.inviter || '',
        normalizedRecord.lang || 'vi',
        normalizedRecord.songId || 'young-and-beautiful',
        normalizedRecord.songTitle || '',
        normalizedRecord.songArtist || '',
        normalizedRecord.url || '',
        normalizedRecord,
      ]
    );
  } catch (error) {
    if (error.code === '42703') {
      await query(
        `INSERT INTO wedding_cms_invitations (id, side, created_at, invitation)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET side = EXCLUDED.side, created_at = EXCLUDED.created_at,
           invitation = EXCLUDED.invitation`,
        [normalizedRecord.id, normalizedRecord.side, createdAt, normalizedRecord]
      );
      return normalizedRecord;
    }
    throw error;
  }
  return normalizedRecord;
}

function canonicalInviterToken(rawInviter = '', profilesBySide = {}) {
  const trimmed = String(rawInviter || '').trim();
  if (!trimmed) return '';

  const fold = (s = '') =>
    String(s)
      .normalize('NFD')
      .toLowerCase()
      .replace(/\p{M}/gu, '')
      .replace(/đ/g, 'd')
      .replace(/[’']/g, "'")
      .replace(/\s*&\s*/g, ' & ')
      .replace(/\s+/g, ' ')
      .trim();

  const bVi = fold(profilesBySide.bride?.short_name || 'Thu Hiền');
  const gVi = fold(profilesBySide.groom?.short_name || 'Đình Huy');
  const bEn = fold(profilesBySide.bride?.i18n?.en?.shortName || 'Thu Hien');
  const gEn = fold(profilesBySide.groom?.i18n?.en?.shortName || 'Dinh Huy');
  const bZh = String(profilesBySide.bride?.i18n?.zh?.shortName || '秋贤').trim();
  const gZh = String(profilesBySide.groom?.i18n?.zh?.shortName || '廷辉').trim();

  const norm = fold(trimmed);

  const brideNamed = new Set([
    `co dau ${bVi}`,
    `bride ${bEn}`,
    `co dau thu hien`,
    `bride thu hien`,
    `新娘${bZh}`,
    `新娘 ${bZh}`,
    `新娘秋贤`,
  ]);
  const groomNamed = new Set([
    `chu re ${gVi}`,
    `groom ${gEn}`,
    `chu re dinh huy`,
    `groom dinh huy`,
    `新郎${gZh}`,
    `新郎 ${gZh}`,
    `新郎廷辉`,
  ]);

  if (brideNamed.has(norm) || brideNamed.has(trimmed)) return 'preset:bride_named';
  if (groomNamed.has(norm) || groomNamed.has(trimmed)) return 'preset:groom_named';
  if (norm === 'co dau' || norm === 'the bride' || norm === 'bride' || trimmed === '新娘') {
    return 'preset:bride_only';
  }
  if (norm === 'chu re' || norm === 'the groom' || norm === 'groom' || trimmed === '新郎') {
    return 'preset:groom_only';
  }
  if (
    norm === 'gia dinh nha gai' ||
    norm === 'nha gai' ||
    norm === "bride's family" ||
    norm === 'bride family' ||
    trimmed === '女方家属'
  ) {
    return 'preset:bride_family';
  }
  if (
    norm === 'gia dinh nha trai' ||
    norm === 'nha trai' ||
    norm === "groom's family" ||
    norm === 'groom family' ||
    trimmed === '男方家属'
  ) {
    return 'preset:groom_family';
  }
  if (
    norm === 'ba me co dau' ||
    norm === 'bo me co dau' ||
    norm === "bride's parents" ||
    norm === 'bride parents' ||
    trimmed === '女方父母'
  ) {
    return 'preset:bride_parents';
  }
  if (
    norm === 'ba me chu re' ||
    norm === 'bo me chu re' ||
    norm === "groom's parents" ||
    norm === 'groom parents' ||
    trimmed === '男方父母'
  ) {
    return 'preset:groom_parents';
  }

  const coupleBrideFirst = new Set([
    `${bVi} & ${gVi}`,
    `${bVi} va ${gVi}`,
    `${bEn} & ${gEn}`,
    `thu hien & dinh huy`,
    `thu hien va dinh huy`,
    `${bZh}与${gZh}`,
    `秋贤与廷辉`,
  ]);
  const coupleGroomFirst = new Set([
    `${gVi} & ${bVi}`,
    `${gVi} va ${bVi}`,
    `${gEn} & ${bEn}`,
    `dinh huy & thu hien`,
    `dinh huy va thu hien`,
    `${gZh}与${bZh}`,
    `廷辉与秋贤`,
  ]);

  if (coupleBrideFirst.has(norm) || coupleBrideFirst.has(trimmed)) return 'preset:couple_bride_first';
  if (coupleGroomFirst.has(norm) || coupleGroomFirst.has(trimmed)) return 'preset:couple_groom_first';

  return `custom:${norm}`;
}

const INVITATION_ID_PATTERN = '^inv_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
const INVITATION_ID_RE = new RegExp(INVITATION_ID_PATTERN);

async function getPersonalizedInvitationById({ inviteId, side }) {
  if (typeof inviteId !== 'string' || !INVITATION_ID_RE.test(inviteId)) return null;
  if (side !== 'bride' && side !== 'groom') return null;
  const { rows } = await query(
    `SELECT to_jsonb(card) AS record FROM wedding_cms_invitations AS card WHERE id = $1 AND side = $2`,
    [inviteId, side]
  );
  const record = rows[0]?.record;
  if (!record) return null;
  return {
    id: inviteId,
    side,
    guestName: String(record.guest_name ?? record.invitation?.guestName ?? '').trim(),
    inviter: String(record.inviter ?? record.invitation?.inviter ?? '').trim(),
    lang: record.lang || record.invitation?.lang || 'vi',
    songId: record.song_id || record.invitation?.songId || '',
  };
}

async function verifyInvitationInDb({ side = 'bride', guestName = '', inviter = '', lang = 'vi', songId = '', inviteId }) {
  const cleanSide = side === 'groom' ? 'groom' : 'bride';
  const cleanGuest = String(guestName || '').trim();
  const cleanInviter = String(inviter || '').trim();
  const cleanLang = lang === 'zh' ? 'zh' : lang === 'en' ? 'en' : 'vi';
  const cleanSong = String(songId || '').trim().toLowerCase();

  // Every legitimate personalized invitation created in Admin has a non-empty guestName
  if (!cleanGuest) {
    return false;
  }

  let profilesBySide = {};
  try {
    const { rows: pRows } = await query('SELECT side, short_name, i18n FROM wedding_card_profiles');
    for (const r of pRows) {
      profilesBySide[r.side] = r;
    }
  } catch {
    profilesBySide = {};
  }

  if (inviteId !== undefined) {
    const card = await getPersonalizedInvitationById({ inviteId, side: cleanSide });
    return Boolean(
      card &&
      card.guestName.toLowerCase() === cleanGuest.toLowerCase() &&
      canonicalInviterToken(card.inviter, profilesBySide) === canonicalInviterToken(cleanInviter, profilesBySide) &&
      card.lang === cleanLang &&
      (!cleanSong || !card.songId || card.songId.toLowerCase() === cleanSong)
    );
  }

  let rows = [];
  try {
    const res = await query(
      `SELECT side, guest_name, inviter, lang, song_id, invitation
       FROM wedding_cms_invitations
       WHERE side = $1 AND lower(btrim(guest_name)) = lower(btrim($2)) AND id !~ $3`,
      [cleanSide, cleanGuest, INVITATION_ID_PATTERN]
    );
    rows = res.rows;
  } catch (error) {
    if (error.code === '42703') {
      const res = await query(
        `SELECT side, invitation FROM wedding_cms_invitations WHERE side = $1 AND id !~ $2`,
        [cleanSide, INVITATION_ID_PATTERN]
      );
      rows = res.rows
        .map((r) => ({
          side: r.side,
          guest_name: r.invitation?.guestName || '',
          inviter: r.invitation?.inviter || '',
          lang: r.invitation?.lang || 'vi',
          song_id: r.invitation?.songId || '',
        }))
        .filter((r) => r.guest_name.trim().toLowerCase() === cleanGuest.toLowerCase());
    } else {
      throw error;
    }
  }

  if (rows.length === 0) {
    return false;
  }

  const queryInviterToken = canonicalInviterToken(cleanInviter, profilesBySide);

  return rows.some((row) => {
    const rowInviter = String(row.inviter ?? row.invitation?.inviter ?? '').trim();
    const rowLangRaw = String(row.lang || row.invitation?.lang || 'vi').trim().toLowerCase();
    const rowLang = rowLangRaw === 'zh' ? 'zh' : rowLangRaw === 'en' ? 'en' : 'vi';
    const rowSong = String(row.song_id || row.invitation?.songId || '').trim().toLowerCase();

    const rowInviterToken = canonicalInviterToken(rowInviter, profilesBySide);
    if (queryInviterToken !== rowInviterToken) return false;
    if (cleanLang !== rowLang) return false;
    if (cleanSong && rowSong && cleanSong !== rowSong) return false;
    return true;
  });
}

async function deleteInvitations(id, side) {
  const { rowCount } = await query(
    `DELETE FROM wedding_cms_invitations
     WHERE CASE WHEN $1::text IS NOT NULL THEN id = $1
       WHEN $2::text IS NOT NULL THEN side = $2 ELSE true END`,
    [id || null, side || null]
  );
  return rowCount;
}

module.exports = {
  importLegacySettings,
  importLegacyInvitations,
  readSettings,
  saveSettings,
  readInvitations,
  saveInvitation,
  deleteInvitations,
  verifyInvitationInDb,
  getPersonalizedInvitationById,
};
