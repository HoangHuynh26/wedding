import { groomInvitationTitle } from '../../client/src/utils/groomInvitationTitle.js';

/**
 * Netlify Edge Function: Dynamic Side-Aware & Language-Aware Open Graph Meta Tags
 * Ensures Zalo, Facebook, Messenger, iMessage, Telegram, and WhatsApp link previews show:
 *  - Bride's invitation (/): Bride's name FIRST, Groom's name SECOND (17.01.2027)
 *  - Groom's invitation (/chu-re, /nha-trai, /groom, ?side=groom): Groom's name FIRST, Bride's name SECOND (24.01.2027)
 *  - Localized in Vietnamese (vi), English (en), or Chinese (zh), with optional guest personalization (?to=... / ?to64=...)
 */

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeBase64UrlUtf8(b64url = '') {
  try {
    const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

export default async (request, context) => {
  try {
    const url = new URL(request.url);
    const pathname = url.pathname.toLowerCase();

    // Skip static assets and API endpoints
    if (
      /\.[a-z0-9]{2,6}$/i.test(pathname) ||
      pathname.startsWith('/assets/') ||
      pathname.startsWith('/audio/') ||
      pathname.startsWith('/photos/') ||
      pathname.startsWith('/mauve-theme/') ||
      pathname.startsWith('/flowers/') ||
      pathname.startsWith('/videos/') ||
      pathname.startsWith('/api/') ||
      pathname.startsWith('/.netlify/')
    ) {
      return context.next();
    }

    // Browsers already load CMS settings in React. Don't hold the HTML response
    // behind a second database call. Keep server-rendered metadata for crawlers.
    const agent = request.headers.get('user-agent') || '';
    const isPreviewAgent = /bot|crawler|spider|facebookexternalhit|facebot|preview|whatsapp|zalo[s ]?crawler|slackbot|linkedinbot/i.test(agent);
    const isNavigation = request.headers.get('sec-fetch-mode') === 'navigate' ||
      /^(document|iframe)$/.test(request.headers.get('sec-fetch-dest') || '');
    if (isNavigation && !isPreviewAgent) return context.next();

    const response = await context.next();
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) {
      return response;
    }

    const params = url.searchParams;
    const rawSide = (params.get('side') || '').trim().toLowerCase();
    const isGroomSide =
      /^\/(chu-re|nha-trai|groom)(\/|$)/.test(pathname) ||
      /^\/admin\/(chu-re|nha-trai|groom)(\/|$)/.test(pathname) ||
      rawSide === 'groom' ||
      rawSide === 'chu-re' ||
      rawSide === 'nha-trai';

    const rawLang = (
      params.get('lang') ||
      params.get('language') ||
      params.get('locale') ||
      ''
    )
      .trim()
      .toLowerCase();

    let lang = 'vi';
    if (rawLang === 'en' || rawLang === 'english' || rawLang === 'eng') {
      lang = 'en';
    } else if (rawLang === 'zh' || rawLang === 'cn' || rawLang.startsWith('zh-') || rawLang === 'chinese') {
      lang = 'zh';
    }

    const to64 = params.get('to64') || '';
    const guestRaw = (
      (to64 ? decodeBase64UrlUtf8(to64) : '') ||
      params.get('to') ||
      params.get('guest') ||
      params.get('name') ||
      ''
    ).trim();

    let cms = null;
    try {
      const cmsRes = await fetch(`${url.origin}/api/cms/settings`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      });
      if (cmsRes.ok) {
        const cmsJson = await cmsRes.json();
        cms = cmsJson?.settings || null;
      }
    } catch {
      // Fall back to built-in defaults if DB endpoint times out
    }

    const bCms = cms?.bride || {};
    const gCms = cms?.groom || {};
    const bLoc = lang === 'vi' ? bCms : bCms?.i18n?.[lang] || {};
    const gLoc = lang === 'vi' ? gCms : gCms?.i18n?.[lang] || {};
    const seoAux = cms?.auxiliary?.[lang]?.seo || {};
    const ogImgRaw = cms?.media?.hero_main?.src || '';
    const ogImgAbsolute =
      ogImgRaw && !ogImgRaw.startsWith('data:')
        ? ogImgRaw.startsWith('http')
          ? ogImgRaw
          : `${url.origin}${ogImgRaw.startsWith('/') ? '' : '/'}${ogImgRaw}`
        : '';

    let htmlLang = 'vi';
    let pageTitle = '';
    let ogTitle = '';
    let ogDesc = '';

    if (lang === 'en') {
      htmlLang = 'en';
      const brideFull = bLoc.fullName || 'Nguyen Thi Thu Hien';
      const groomFull = gLoc.fullName || 'Tran Le Dinh Huy';
      const brideShort = bLoc.shortName || 'Thu Hien';
      const groomShort = gLoc.shortName || 'Dinh Huy';
      const brideDate = bCms.dateShort || '17.01.2027';
      const groomDate = gCms.dateShort || '24.01.2027';
      const groomHall = gLoc.venueHall || 'White Palace';
      const cleanEnGuest = guestRaw.replace(/^dear\s+/i, '').trim() || guestRaw;
      const greeting = cleanEnGuest ? `Dear ${cleanEnGuest}, ` : '';
      if (isGroomSide) {
        pageTitle = seoAux.groomPageTitle || `Groom's Wedding Invitation | ${groomFull} & ${brideFull} • ${groomDate}`;
        ogTitle = `${groomFull} & ${brideFull} — ${gLoc.cardTitle || "Groom's Wedding Invitation"}`;
        ogDesc = `${greeting}${seoAux.groomDescription || `Our family warmly invites you to the evening banquet celebrating the wedding of ${groomShort} and ${brideShort} at ${groomHall} (${groomDate}).`}`;
      } else {
        pageTitle = seoAux.bridePageTitle || `Bride's Wedding Invitation | ${brideFull} & ${groomFull} • ${brideDate}`;
        ogTitle = `${brideFull} & ${groomFull} — ${bLoc.cardTitle || "Bride's Wedding Invitation"}`;
        ogDesc = `${greeting}${seoAux.brideDescription || `Our family warmly invites you to the wedding celebration of ${brideShort} and ${groomShort} (${brideDate}).`}`;
      }
    } else if (lang === 'zh') {
      htmlLang = 'zh-CN';
      const brideFull = bLoc.fullName || '阮氏秋贤';
      const groomFull = gLoc.fullName || '陈黎廷辉';
      const brideShort = bLoc.shortName || '秋贤';
      const groomShort = gLoc.shortName || '廷辉';
      const brideDate = bCms.dateShort || '2027.01.17';
      const groomDate = gCms.dateShort || '2027.01.24';
      const groomHall = gLoc.venueHall || 'White Palace';
      if (isGroomSide) {
        pageTitle = seoAux.groomPageTitle || `新婚喜宴请柬｜${groomFull} & ${brideFull} · ${groomDate}`;
        ogTitle = `${groomFull} & ${brideFull} — ${gLoc.cardTitle || '新婚喜宴请柬'}`;
        ogDesc = guestRaw
          ? `诚邀 ${guestRaw} 莅临 ${groomHall} 参加${groomShort}与${brideShort}的新婚晚宴（${groomDate}）。`
          : (seoAux.groomDescription || `诚邀您莅临 ${groomHall}，参加${groomShort}与${brideShort}的新婚晚宴（${groomDate}）。`);
      } else {
        pageTitle = seoAux.bridePageTitle || `女方婚礼请柬｜${brideFull} & ${groomFull} · ${brideDate}`;
        ogTitle = `${brideFull} & ${groomFull} — ${bLoc.cardTitle || '女方婚礼请柬'}`;
        ogDesc = guestRaw
          ? `诚邀 ${guestRaw} 莅临参加${brideShort}与${groomShort}的女方婚礼仪式暨喜宴（${brideDate}）。`
          : (seoAux.brideDescription || `谨以满怀喜悦之心，我们全家诚邀您莅临参加${brideShort}与${groomShort}的女方婚礼仪式暨喜宴（${brideDate}）。`);
      }
    } else {
      htmlLang = 'vi';
      const brideFull = bCms.fullName || 'Nguyễn Thị Thu Hiền';
      const groomFull = gCms.fullName || 'Trần Lê Đình Huy';
      const brideShort = bCms.shortName || 'Thu Hiền';
      const groomShort = gCms.shortName || 'Đình Huy';
      const brideDate = bCms.dateShort || '17.01.2027';
      const groomDate = gCms.dateShort || '24.01.2027';
      const groomHall = gCms.venueHall || 'Nhà Hàng White Palace';
      if (isGroomSide) {
        pageTitle = groomInvitationTitle(seoAux.groomPageTitle || `Lễ Tân Hôn | ${groomFull} & ${brideFull} • ${groomDate}`);
        ogTitle = `${groomFull} & ${brideFull} — ${groomInvitationTitle(gCms.cardTitle || 'Thiệp Mời Lễ Tân Hôn')}`;
        ogDesc = guestRaw
          ? `Trân trọng kính mời ${guestRaw} đến dự tiệc mừng ${gCms.ceremonyTitle || 'Lễ Thành Hôn'} của ${groomShort} & ${brideShort} — ${groomDate} tại ${groomHall}.`
          : (seoAux.groomDescription || `Trân trọng kính mời Quý Khách đến dự tiệc mừng ${gCms.ceremonyTitle || 'Lễ Thành Hôn'} của ${groomShort} & ${brideShort} — ${groomDate} tại ${groomHall}.`);
      } else {
        pageTitle = seoAux.bridePageTitle || `Lễ Vu Quy | ${brideFull} & ${groomFull} • ${brideDate}`;
        ogTitle = `${brideFull} & ${groomFull} — ${bCms.cardTitle || 'Thiệp Mời Lễ Vu Quy'}`;
        ogDesc = guestRaw
          ? `Trân trọng kính mời ${guestRaw} đến dự tiệc mừng ${bCms.ceremonyTitle || 'Lễ Vu Quy'} của ${brideShort} & ${groomShort} — ${brideDate}.`
          : (seoAux.brideDescription || `Trân trọng kính mời Quý Khách đến dự tiệc mừng ${bCms.ceremonyTitle || 'Lễ Vu Quy'} của ${brideShort} & ${groomShort} — ${brideDate}.`);
      }
    }

    const safePageTitle = escapeHtml(pageTitle);
    const safeOgTitle = escapeHtml(ogTitle);
    const safeOgDesc = escapeHtml(ogDesc);
    const safeOgImg = ogImgAbsolute ? escapeHtml(ogImgAbsolute) : '';

    const html = await response.text();
    let updatedHtml = html
      .replace(/<html\s+lang="[^"]*"/i, `<html lang="${htmlLang}"`)
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safePageTitle}</title>`)
      .replace(
        /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="description" content="${safeOgDesc}" />`
      )
      .replace(
        /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:title" content="${safeOgTitle}" />`
      )
      .replace(
        /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:description" content="${safeOgDesc}" />`
      )
      .replace(
        /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="twitter:title" content="${safeOgTitle}" />`
      )
      .replace(
        /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="twitter:description" content="${safeOgDesc}" />`
      );

    if (safeOgImg) {
      updatedHtml = updatedHtml
        .replace(
          /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
          `<meta property="og:image" content="${safeOgImg}" />`
        )
        .replace(
          /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="twitter:image" content="${safeOgImg}" />`
        );
    }

    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.set('cache-control', 'public, max-age=0, must-revalidate');

    return new Response(updatedHtml, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return context.next();
  }
};
