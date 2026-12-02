// Editable Hán–Việt renderings & multi-language inviter localization powered by Neon Database settings.
export const chineseNames = {
  bride: {
    name: '阮氏秋贤',
    shortName: '秋贤',
    father: '阮清心',
    mother: '阮春梅',
  },
  groom: {
    name: '陈黎廷辉',
    shortName: '廷辉',
    father: '陈廷理',
    mother: '黎氏金蓉',
  },
};

function stripViDiacritics(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim();
}

function normalizeInviterKey(inviter = '') {
  return String(inviter)
    .normalize('NFD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[’']/g, "'")
    .replace(/\s*&\s*/g, ' & ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveCoupleNameMatrix(cmsSettings = null) {
  const bCms = cmsSettings?.bride || {};
  const gCms = cmsSettings?.groom || {};

  const bViShort = String(bCms.shortName || 'Thu Hiền').trim();
  const bViFull = String(bCms.fullName || 'Nguyễn Thị Thu Hiền').trim();
  const gViShort = String(gCms.shortName || 'Đình Huy').trim();
  const gViFull = String(gCms.fullName || 'Trần Lê Đình Huy').trim();

  const bEnShort = String(bCms.i18n?.en?.shortName || stripViDiacritics(bViShort) || 'Thu Hien').trim();
  const bEnFull = String(bCms.i18n?.en?.fullName || stripViDiacritics(bViFull) || 'Nguyen Thi Thu Hien').trim();
  const gEnShort = String(gCms.i18n?.en?.shortName || stripViDiacritics(gViShort) || 'Dinh Huy').trim();
  const gEnFull = String(gCms.i18n?.en?.fullName || stripViDiacritics(gViFull) || 'Tran Le Dinh Huy').trim();

  const bZhShort = String(bCms.i18n?.zh?.shortName || chineseNames.bride.shortName || '秋贤').trim();
  const bZhFull = String(bCms.i18n?.zh?.fullName || chineseNames.bride.name || '阮氏秋贤').trim();
  const gZhShort = String(gCms.i18n?.zh?.shortName || chineseNames.groom.shortName || '廷辉').trim();
  const gZhFull = String(gCms.i18n?.zh?.fullName || chineseNames.groom.name || '陈黎廷辉').trim();

  return {
    vi: { brideShort: bViShort, brideFull: bViFull, groomShort: gViShort, groomFull: gViFull },
    en: { brideShort: bEnShort, brideFull: bEnFull, groomShort: gEnShort, groomFull: gEnFull },
    zh: { brideShort: bZhShort, brideFull: bZhFull, groomShort: gZhShort, groomFull: gZhFull },
  };
}

/**
 * Builds the 4 standard inviter presets for a card side ('bride' | 'groom') in the target language ('vi' | 'en' | 'zh'),
 * dynamically pulling the couple's localized names from Neon Database (`cmsSettings`).
 */
export function buildLocalizedInviterPresets(side = 'bride', targetLang = 'vi', cmsSettings = null) {
  const matrix = resolveCoupleNameMatrix(cmsSettings);
  const lang = targetLang === 'zh' ? 'zh' : targetLang === 'en' ? 'en' : 'vi';
  const names = matrix[lang];
  const isGroom = side === 'groom';

  if (lang === 'zh') {
    return isGroom
      ? [
          `新郎${names.groomShort}`,
          '男方家属',
          '男方父母',
          `${names.groomShort}与${names.brideShort}`,
        ]
      : [
          `新娘${names.brideShort}`,
          '女方家属',
          '女方父母',
          `${names.brideShort}与${names.groomShort}`,
        ];
  }

  if (lang === 'en') {
    return isGroom
      ? [
          `Groom ${names.groomShort}`,
          "Groom's Family",
          "Groom's Parents",
          `${names.groomShort} & ${names.brideShort}`,
        ]
      : [
          `Bride ${names.brideShort}`,
          "Bride's Family",
          "Bride's Parents",
          `${names.brideShort} & ${names.groomShort}`,
        ];
  }

  return isGroom
    ? [
        `Chú rể ${names.groomShort}`,
        'Gia đình Nhà Trai',
        'Ba Mẹ Chú rể',
        `${names.groomShort} & ${names.brideShort}`,
      ]
    : [
        `Cô dâu ${names.brideShort}`,
        'Gia đình Nhà Gái',
        'Ba Mẹ Cô dâu',
        `${names.brideShort} & ${names.groomShort}`,
      ];
}

/**
 * Translates any inviter label (preset, legacy slug output, or mixed string such as "Cô dâu 秋贤")
 * into the target language ('vi' | 'en' | 'zh') using live Neon Database couple names.
 */
export function localizeInviterName(inviter, targetLang = 'vi', cmsSettings = null) {
  if (!inviter) return '';
  const trimmed = String(inviter).trim();
  if (!trimmed) return '';

  const lang = targetLang === 'zh' ? 'zh' : targetLang === 'en' ? 'en' : 'vi';
  const matrix = resolveCoupleNameMatrix(cmsSettings);
  const target = matrix[lang];

  const renderByKind = (kind) => {
    switch (kind) {
      case 'bride_named':
        return lang === 'zh'
          ? `新娘${target.brideShort}`
          : lang === 'en'
            ? `Bride ${target.brideShort}`
            : `Cô dâu ${target.brideShort}`;
      case 'groom_named':
        return lang === 'zh'
          ? `新郎${target.groomShort}`
          : lang === 'en'
            ? `Groom ${target.groomShort}`
            : `Chú rể ${target.groomShort}`;
      case 'bride_only':
        return lang === 'zh' ? '新娘' : lang === 'en' ? 'The Bride' : 'Cô dâu';
      case 'groom_only':
        return lang === 'zh' ? '新郎' : lang === 'en' ? 'The Groom' : 'Chú rể';
      case 'bride_short':
        return target.brideShort;
      case 'bride_full':
        return target.brideFull;
      case 'groom_short':
        return target.groomShort;
      case 'groom_full':
        return target.groomFull;
      case 'bride_family':
        return lang === 'zh' ? '女方家属' : lang === 'en' ? "Bride's Family" : 'Gia đình Nhà Gái';
      case 'groom_family':
        return lang === 'zh' ? '男方家属' : lang === 'en' ? "Groom's Family" : 'Gia đình Nhà Trai';
      case 'bride_parents':
        return lang === 'zh' ? '女方父母' : lang === 'en' ? "Bride's Parents" : 'Ba Mẹ Cô dâu';
      case 'groom_parents':
        return lang === 'zh' ? '男方父母' : lang === 'en' ? "Groom's Parents" : 'Ba Mẹ Chú rể';
      case 'both_parents':
        return lang === 'zh' ? '双方父母' : lang === 'en' ? 'Our Parents' : 'Ba Mẹ Hai Bên';
      case 'couple_bride_first':
        return lang === 'zh'
          ? `${target.brideShort}与${target.groomShort}`
          : `${target.brideShort} & ${target.groomShort}`;
      case 'couple_groom_first':
        return lang === 'zh'
          ? `${target.groomShort}与${target.brideShort}`
          : `${target.groomShort} & ${target.brideShort}`;
      default:
        return '';
    }
  };

  // Build normalized lookup across all VI / EN / ZH & default couple name variants
  const brideShorts = new Set([
    normalizeInviterKey(matrix.vi.brideShort),
    normalizeInviterKey(matrix.en.brideShort),
    normalizeInviterKey(matrix.zh.brideShort),
    'thu hien',
    chineseNames.bride.shortName,
  ]);
  const brideFulls = new Set([
    normalizeInviterKey(matrix.vi.brideFull),
    normalizeInviterKey(matrix.en.brideFull),
    normalizeInviterKey(matrix.zh.brideFull),
    'nguyen thi thu hien',
    chineseNames.bride.name,
  ]);
  const groomShorts = new Set([
    normalizeInviterKey(matrix.vi.groomShort),
    normalizeInviterKey(matrix.en.groomShort),
    normalizeInviterKey(matrix.zh.groomShort),
    'dinh huy',
    chineseNames.groom.shortName,
  ]);
  const groomFulls = new Set([
    normalizeInviterKey(matrix.vi.groomFull),
    normalizeInviterKey(matrix.en.groomFull),
    normalizeInviterKey(matrix.zh.groomFull),
    'tran le dinh huy',
    chineseNames.groom.name,
  ]);

  const exactMap = new Map([
    ['co dau', 'bride_only'],
    ['the bride', 'bride_only'],
    ['bride', 'bride_only'],
    ['新娘', 'bride_only'],
    ['chu re', 'groom_only'],
    ['the groom', 'groom_only'],
    ['groom', 'groom_only'],
    ['新郎', 'groom_only'],
    ['gia dinh nha gai', 'bride_family'],
    ['nha gai', 'bride_family'],
    ["bride's family", 'bride_family'],
    ['bride family', 'bride_family'],
    ['女方家属', 'bride_family'],
    ['女方家庭', 'bride_family'],
    ['gia dinh nha trai', 'groom_family'],
    ['nha trai', 'groom_family'],
    ["groom's family", 'groom_family'],
    ['groom family', 'groom_family'],
    ['男方家属', 'groom_family'],
    ['男方家庭', 'groom_family'],
    ['ba me co dau', 'bride_parents'],
    ['bo me co dau', 'bride_parents'],
    ['cha me co dau', 'bride_parents'],
    ["bride's parents", 'bride_parents'],
    ['bride parents', 'bride_parents'],
    ['女方父母', 'bride_parents'],
    ['ba me chu re', 'groom_parents'],
    ['bo me chu re', 'groom_parents'],
    ['cha me chu re', 'groom_parents'],
    ["groom's parents", 'groom_parents'],
    ['groom parents', 'groom_parents'],
    ['男方父母', 'groom_parents'],
    ['ba me hai ben', 'both_parents'],
    ['bo me hai ben', 'both_parents'],
    ['ba me', 'both_parents'],
    ['bo me', 'both_parents'],
    ['our parents', 'both_parents'],
    ['双方父母', 'both_parents'],
  ]);

  for (const bs of brideShorts) {
    if (!bs) continue;
    exactMap.set(bs, 'bride_short');
    exactMap.set(`co dau ${bs}`, 'bride_named');
    exactMap.set(`bride ${bs}`, 'bride_named');
    exactMap.set(`新娘${bs}`, 'bride_named');
    exactMap.set(`新娘 ${bs}`, 'bride_named');
    for (const gs of groomShorts) {
      if (!gs) continue;
      exactMap.set(`${bs} & ${gs}`, 'couple_bride_first');
      exactMap.set(`${bs} va ${gs}`, 'couple_bride_first');
      exactMap.set(`${bs} and ${gs}`, 'couple_bride_first');
      exactMap.set(`${bs}与${gs}`, 'couple_bride_first');
      exactMap.set(`${gs} & ${bs}`, 'couple_groom_first');
      exactMap.set(`${gs} va ${bs}`, 'couple_groom_first');
      exactMap.set(`${gs} and ${bs}`, 'couple_groom_first');
      exactMap.set(`${gs}与${bs}`, 'couple_groom_first');
    }
  }

  for (const gs of groomShorts) {
    if (!gs) continue;
    exactMap.set(gs, 'groom_short');
    exactMap.set(`chu re ${gs}`, 'groom_named');
    exactMap.set(`groom ${gs}`, 'groom_named');
    exactMap.set(`新郎${gs}`, 'groom_named');
    exactMap.set(`新郎 ${gs}`, 'groom_named');
  }

  for (const bf of brideFulls) {
    if (!bf) continue;
    exactMap.set(bf, 'bride_full');
    exactMap.set(`co dau ${bf}`, 'bride_named');
    exactMap.set(`bride ${bf}`, 'bride_named');
    exactMap.set(`新娘${bf}`, 'bride_named');
  }

  for (const gf of groomFulls) {
    if (!gf) continue;
    exactMap.set(gf, 'groom_full');
    exactMap.set(`chu re ${gf}`, 'groom_named');
    exactMap.set(`groom ${gf}`, 'groom_named');
    exactMap.set(`新郎${gf}`, 'groom_named');
  }

  const normKey = normalizeInviterKey(trimmed);
  if (exactMap.has(trimmed)) {
    return renderByKind(exactMap.get(trimmed));
  }
  if (exactMap.has(normKey)) {
    return renderByKind(exactMap.get(normKey));
  }

  // Fallback smart prefix + dynamic name translation for custom inviter strings
  let result = trimmed;

  const replaceToken = (fromVal, toVal) => {
    if (!fromVal || !toVal || fromVal === toVal) return;
    const re = new RegExp(escapeRegExp(fromVal), 'gi');
    result = result.replace(re, toVal);
  };

  // Replace full names first, then short names into the target language
  replaceToken(matrix.vi.brideFull, target.brideFull);
  replaceToken(matrix.en.brideFull, target.brideFull);
  replaceToken(matrix.zh.brideFull, target.brideFull);
  replaceToken(matrix.vi.groomFull, target.groomFull);
  replaceToken(matrix.en.groomFull, target.groomFull);
  replaceToken(matrix.zh.groomFull, target.groomFull);

  replaceToken(matrix.vi.brideShort, target.brideShort);
  replaceToken(matrix.en.brideShort, target.brideShort);
  replaceToken(matrix.zh.brideShort, target.brideShort);
  replaceToken(matrix.vi.groomShort, target.groomShort);
  replaceToken(matrix.en.groomShort, target.groomShort);
  replaceToken(matrix.zh.groomShort, target.groomShort);

  if (lang === 'zh') {
    result = result
      .replace(/^ba\s+m[ẹe]\s+c[ôo]\s+d[âa]u$/iu, '女方父母')
      .replace(/^b[ốo]\s+m[ẹe]\s+c[ôo]\s+d[âa]u$/iu, '女方父母')
      .replace(/^ba\s+m[ẹe]\s+ch[úu]\s+r[ểe]$/iu, '男方父母')
      .replace(/^b[ốo]\s+m[ẹe]\s+ch[úu]\s+r[ểe]$/iu, '男方父母')
      .replace(/^gia\s+[đd][ìi]nh\s+nh[àa]\s+g[áa]i$/iu, '女方家属')
      .replace(/^gia\s+[đd][ìi]nh\s+nh[àa]\s+trai$/iu, '男方家属')
      .replace(/^(?:c[ôo]\s+d[âa]u|the\s+bride|bride)\s+/iu, '新娘')
      .replace(/^(?:ch[úu]\s+r[ểe]|the\s+groom|groom)\s+/iu, '新郎')
      .replace(/^gia\s+[đd][ìi]nh\s+(.+)$/iu, '$1阖家')
      .replace(/([\u4e00-\u9fff])\s*(?:&|và|va|and)\s*([\u4e00-\u9fff])/giu, '$1与$2');
  } else if (lang === 'en') {
    result = result
      .replace(/^ba\s+m[ẹe]\s+c[ôo]\s+d[âa]u$/iu, "Bride's Parents")
      .replace(/^ba\s+m[ẹe]\s+ch[úu]\s+r[ểe]$/iu, "Groom's Parents")
      .replace(/^gia\s+[đd][ìi]nh\s+nh[àa]\s+g[áa]i$/iu, "Bride's Family")
      .replace(/^gia\s+[đd][ìi]nh\s+nh[àa]\s+trai$/iu, "Groom's Family")
      .replace(/^(?:c[ôo]\s+d[âa]u|新娘)\s*/iu, 'Bride ')
      .replace(/^(?:ch[úu]\s+r[ểe]|新郎)\s*/iu, 'Groom ')
      .replace(/^gia\s+[đd][ìi]nh\s+/iu, 'Family of ')
      .replace(/\s*(?:và|与)\s*/giu, ' & ');
  } else {
    result = result
      .replace(/^女方父母$/u, 'Ba Mẹ Cô dâu')
      .replace(/^男方父母$/u, 'Ba Mẹ Chú rể')
      .replace(/^女方家属$/u, 'Gia đình Nhà Gái')
      .replace(/^男方家属$/u, 'Gia đình Nhà Trai')
      .replace(/^(?:the\s+bride|bride|新娘)\s*/iu, 'Cô dâu ')
      .replace(/^(?:the\s+groom|groom|新郎)\s*/iu, 'Chú rể ')
      .replace(/\s*与\s*/gu, ' & ');
  }

  return result.replace(/\s+/g, ' ').trim();
}

export function formatChineseInviter(inviter, cmsSettings = null) {
  return localizeInviterName(inviter, 'zh', cmsSettings);
}

export function formatEnglishInviter(inviter, cmsSettings = null) {
  return localizeInviterName(inviter, 'en', cmsSettings);
}
