import { useEffect, useSyncExternalStore } from 'react';
import axios from 'axios';
import weddingConfig from '../config/weddingConfig';
import { clearAdminSession, getAdminAuthorization, readAdminSession } from '../services/adminSession';
import { resolveApiBaseUrl } from '../utils/apiUrl';

const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  headers: { 'Content-Type': 'application/json' },
  timeout: 25000,
});

const LS_SETTINGS_KEY = 'wedding_cms_settings_v2';
const LEGACY_SETTINGS_KEY = 'wedding_cms_settings_v1';
const LS_INVITATIONS_KEY = 'wedding_cms_invitations_v1';
const LS_RSVPS_KEY = 'wedding_cms_rsvps_v1';
const LEGACY_BRIDE_HISTORY = 'wedding_invitation_links_history';
const LEGACY_GROOM_HISTORY = 'wedding_invitation_links_history_groom';
const SETTINGS_REFRESH_INTERVAL = 30_000;

function adminOptions(params = undefined, extraHeaders = undefined) {
  return {
    headers: extraHeaders ? { ...getAdminAuthorization(), ...extraHeaders } : getAdminAuthorization(),
    params,
  };
}

async function adminRequest(request) {
  try {
    return await request;
  } catch (error) {
    if (error.response?.status === 401) {
      const authorization =
        error.config?.headers?.get?.('Authorization') ||
        error.config?.headers?.Authorization ||
        error.config?.headers?.authorization;
      const token = typeof authorization === 'string' && authorization.startsWith('Bearer ')
        ? authorization.slice(7)
        : undefined;
      if (token) clearAdminSession(token);
    }
    throw error;
  }
}

export const DEFAULT_SECTION_VISIBILITY = {
  countdown: true,
  invitation: true,
  scratch: true,
  schedule: true,
  venue: true,
  gallery: true,
  rsvp: true,
  footer: true,
};

export function resolveSectionVisibility(raw) {
  const base = { ...DEFAULT_SECTION_VISIBILITY };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  for (const key of Object.keys(DEFAULT_SECTION_VISIBILITY)) {
    if (typeof raw[key] === 'boolean') {
      base[key] = raw[key];
    }
  }
  return base;
}

export function resolveEffectivePlaylist(musicSettings, basePlaylist = weddingConfig.playlist || []) {
  const deletedSet = new Set(
    Array.isArray(musicSettings?.deletedTrackIds)
      ? musicSettings.deletedTrackIds.map((id) => String(id || '').trim().toLowerCase()).filter(Boolean)
      : []
  );

  const builtIn = (Array.isArray(basePlaylist) ? basePlaylist : []).filter((track) => {
    const id = String(track?.id || '').trim().toLowerCase();
    return id && !deletedSet.has(id);
  });

  const customRaw = Array.isArray(musicSettings?.customTracks) ? musicSettings.customTracks : [];
  const seenIds = new Set(builtIn.map((t) => String(t.id).toLowerCase()));
  const customTracks = [];

  for (const item of customRaw) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim();
    const title = String(item.title || '').trim();
    const src = String(item.src || '').trim();
    if (!id || !title || !src) continue;
    const lowerId = id.toLowerCase();
    if (deletedSet.has(lowerId) || seenIds.has(lowerId)) continue;
    seenIds.add(lowerId);
    customTracks.push({
      id,
      title,
      artist: String(item.artist || 'Custom').trim() || 'Custom',
      country: String(item.country || 'Tùy chỉnh').trim() || 'Tùy chỉnh',
      tag: String(item.tag || item.country || 'Nhạc tùy chỉnh').trim(),
      category: String(item.category || 'vietnam').trim() || 'vietnam',
      duration: String(item.duration || '1:06').trim() || '1:06',
      src,
      fallbackSrc: String(item.fallbackSrc || src).trim(),
      isCustom: true,
    });
  }

  return [...customTracks, ...builtIn].map((track, idx) => ({
    ...track,
    stt: idx + 1,
  }));
}

export const DEFAULT_MEDIA_SLOTS = {
  formal_photo: {
    src: weddingConfig.formalPhoto || '/photos/tuan-0992.webp',
    position: weddingConfig.formalPhotoPosition || '48% 42%',
    alt: 'Thu Hiền & Đình Huy trên cầu thang hoàng gia',
    label: 'Ảnh cưới chính trên Thiệp Mời (Formal Card)',
    category: 'portrait',
  },
  couple_photo: {
    src: weddingConfig.couplePhoto || '/photos/tuan-1515.webp',
    position: '48% 8%',
    alt: 'Khoảnh khắc chung đôi Thu Hiền & Đình Huy',
    label: 'Ảnh mở màn khung Cào Nhẹ Mở Ảnh Cưới (Cameo Portrait)',
    category: 'scratch',
  },
  hero_main: {
    src: weddingConfig.hero?.photo || '/photos/tuan-0923.webp',
    position: weddingConfig.hero?.desktopPosition || '48% 38%',
    alt: 'Đình Huy và Thu Hiền hạnh phúc tay trong tay',
    label: 'Ảnh đại diện chia sẻ liên kết & Hero (OG / Hero Photo)',
    category: 'hero',
  },
  bride_avatar: {
    src: weddingConfig.bride?.avatar || '/bride.webp',
    position: '50% 25%',
    alt: 'Cô dâu Nguyễn Thị Thu Hiền',
    label: 'Ảnh đại diện Cô dâu (Liên hệ nhanh)',
    category: 'portrait',
  },
  groom_avatar: {
    src: weddingConfig.groom?.avatar || '/groom.webp',
    position: '50% 25%',
    alt: 'Chú rể Trần Lê Đình Huy',
    label: 'Ảnh đại diện Chú rể (Liên hệ nhanh)',
    category: 'portrait',
  },
  hero_card_bg: {
    src: '/mauve-theme/embossed-rose-card.webp?v=7',
    position: '50% 50%',
    alt: '',
    label: 'Nền giấy hoa hồng dập nổi Bìa Mở Đầu (Điện thoại)',
    category: 'hero',
  },
  hero_card_bg_tablet: {
    src: '/mauve-theme/embossed-rose-card-tablet.webp?v=6',
    position: '50% 50%',
    alt: '',
    label: 'Nền giấy hoa hồng dập nổi Bìa Mở Đầu (Tablet)',
    category: 'hero',
  },
  hero_card_bg_wide: {
    src: '/mauve-theme/embossed-rose-card-wide.webp?v=6',
    position: '50% 50%',
    alt: '',
    label: 'Nền giấy hoa hồng dập nổi Bìa Mở Đầu (Máy tính)',
    category: 'hero',
  },
  envelope_pocket: {
    src: '/mauve-theme/petal-envelope.webp?v=4',
    position: '50% 50%',
    alt: '',
    label: 'Thân dưới phong bì cánh hoa (Điện thoại)',
    category: 'envelope',
  },
  envelope_pocket_wide: {
    src: '/mauve-theme/petal-envelope-wide.webp?v=4',
    position: '50% 50%',
    alt: '',
    label: 'Thân dưới phong bì cánh hoa (Máy tính)',
    category: 'envelope',
  },
  envelope_flap: {
    src: '/mauve-theme/petal-flap-top.webp?v=4',
    position: '50% 50%',
    alt: '',
    label: 'Nắp trên phong bì cánh hoa (Điện thoại)',
    category: 'envelope',
  },
  envelope_flap_wide: {
    src: '/mauve-theme/petal-flap-top-wide.webp?v=4',
    position: '50% 50%',
    alt: '',
    label: 'Nắp trên phong bì cánh hoa (Máy tính)',
    category: 'envelope',
  },
  wax_seal: {
    src: '/mauve-theme/wax-seal-hh.webp?v=4',
    position: '50% 50%',
    alt: 'Con dấu sáp HH',
    label: 'Con dấu sáp HH niêm phong phong bì & phiếu RSVP',
    category: 'envelope',
  },
  mother_of_pearl_bg: {
    src: '/mauve-theme/mother-of-pearl.webp',
    position: '50% 50%',
    alt: '',
    label: 'Nền khảm xà cừ ánh ngọc trai (Khung ảnh cào & RSVP)',
    category: 'scratch',
  },
  jeweled_frame: {
    src: '/mauve-theme/diamond-station-frame.webp?v=4',
    position: '50% 50%',
    alt: '',
    label: 'Khung đá pha lê & ngọc trai 3D bao quanh ảnh cào',
    category: 'scratch',
  },
  schedule_paper: {
    src: '/mauve-theme/schedule-paper.webp',
    position: '50% 50%',
    alt: '',
    label: 'Nền giấy mỹ thuật phần Lịch Trình',
    category: 'schedule',
  },
  schedule_velvet: {
    src: '/mauve-theme/schedule-velvet.webp',
    position: '50% 50%',
    alt: '',
    label: 'Rèm nhung chuyển động mở màn phần Lịch Trình',
    category: 'schedule',
  },
  bride_venue_etching: {
    src: '/mauve-theme/venue-etching.webp',
    position: '50% 50%',
    alt: 'Tư gia Nhà Gái',
    label: 'Tranh khắc nghệ thuật địa điểm Nhà Gái',
    category: 'venue',
  },
  groom_venue_etching: {
    src: '/mauve-theme/white-palace-etching.webp',
    position: '50% 50%',
    alt: 'Nhà hàng White Palace',
    label: 'Tranh khắc nghệ thuật địa điểm Nhà Trai (White Palace)',
    category: 'venue',
  },
  footer_velvet_mobile: {
    src: '/mauve-theme/footer-velvet-mobile.webp',
    position: '50% 50%',
    alt: '',
    label: 'Nền rèm nhung Chân trang (Điện thoại)',
    category: 'footer',
  },
  footer_velvet_wide: {
    src: '/mauve-theme/footer-velvet-wide.webp',
    position: '50% 50%',
    alt: '',
    label: 'Nền rèm nhung Chân trang (Máy tính / Tablet)',
    category: 'footer',
  },
};

export function parseVietnamLockTimestampMs(rawLockAt) {
  if (!rawLockAt) return NaN;
  const trimmed = String(rawLockAt).trim();
  if (!trimmed) return NaN;
  let candidate = trimmed;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    candidate = `${trimmed}T23:59:00+07:00`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    candidate = `${trimmed}:00+07:00`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    candidate = `${trimmed}+07:00`;
  }
  const ms = Date.parse(candidate);
  return Number.isFinite(ms) ? ms : NaN;
}

export function formatVietnamLockDateTimeLocal(ms) {
  if (!Number.isFinite(ms)) return '';
  const vn = new Date(ms + 7 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())}T${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}`;
}

const EN_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function syncLockDateIntoSubtitle(subtitleText, rawLockAt, lang = 'vi') {
  const text = typeof subtitleText === 'string' ? subtitleText : '';
  if (!text) return text;
  const ms = parseVietnamLockTimestampMs(rawLockAt);
  if (!Number.isFinite(ms)) return text;

  const vn = new Date(ms + 7 * 3600 * 1000);
  const year = vn.getUTCFullYear();
  const monthIdx = vn.getUTCMonth();
  const dayNum = vn.getUTCDate();
  const pad = (n) => String(n).padStart(2, '0');
  const dd = pad(dayNum);
  const mm = pad(monthIdx + 1);

  if (lang === 'en') {
    const enDate = `${EN_MONTH_NAMES[monthIdx]} ${dayNum}, ${year}`;
    const enMonthRegex =
      /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan\.?|Feb\.?|Mar\.?|Apr\.?|Jun\.?|Jul\.?|Aug\.?|Sep\.?|Sept\.?|Oct\.?|Nov\.?|Dec\.?)\s+\d{1,2}(?:st|nd|rd|th)?,\s*\d{4}\b/i;
    if (enMonthRegex.test(text)) {
      return text.replace(enMonthRegex, enDate);
    }
    return text.replace(/\b\d{1,2}([./-])\d{1,2}\1\d{4}\b/, `${dd}$1${mm}$1${year}`);
  }

  if (lang === 'zh') {
    const zhDate = `${year}年${mm}月${dd}日`;
    const zhRegex = /\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日/;
    if (zhRegex.test(text)) {
      return text.replace(zhRegex, zhDate);
    }
    return text.replace(/\b\d{4}([./-])\d{1,2}\1\d{1,2}\b/, zhDate);
  }

  const viNumericRegex = /\b\d{1,2}([./-])\d{1,2}\1\d{4}\b/;
  if (viNumericRegex.test(text)) {
    return text.replace(viNumericRegex, `${dd}$1${mm}$1${year}`);
  }
  const viWordsRegex = /ngày\s+\d{1,2}\s+tháng\s+\d{1,2}(?:\s+năm)?\s+\d{4}/i;
  if (viWordsRegex.test(text)) {
    return text.replace(viWordsRegex, `ngày ${dd} tháng ${mm} năm ${year}`);
  }
  return text;
}

export function evaluateSideRsvpLock(sideConfig = {}, nowMs = Date.now()) {
  const mode = ['auto', 'locked', 'unlocked'].includes(sideConfig?.rsvpLockMode)
    ? sideConfig.rsvpLockMode
    : 'auto';
  const lockAt = typeof sideConfig?.rsvpLockAt === 'string' ? sideConfig.rsvpLockAt.trim() : '';
  const lockAtMs = parseVietnamLockTimestampMs(lockAt);
  const isDateReached = Number.isFinite(lockAtMs) && nowMs >= lockAtMs;
  const isLocked = mode === 'locked' ? true : mode === 'unlocked' ? false : isDateReached;
  return {
    isLocked,
    lockMode: mode,
    lockAt,
    lockAtMs,
    isDateReached,
  };
}

export function buildDefaultRsvpSideOptions(side = 'bride') {
  const brideOpt = {
    id: 'bride',
    enabled: true,
    label: {
      vi: 'Nhà Gái (Cô Dâu)',
      en: "Bride's Side",
      zh: '女方亲友（新娘方）',
    },
  };
  const groomOpt = {
    id: 'groom',
    enabled: true,
    label: {
      vi: 'Nhà Trai (Chú Rể)',
      en: "Groom's Side",
      zh: '男方亲友（新郎方）',
    },
  };
  const mutualOpt = {
    id: 'mutual',
    enabled: true,
    label: {
      vi: 'Cả hai (Bạn chung)',
      en: 'Both / Mutual Friends',
      zh: '双方共同好友',
    },
  };
  return side === 'groom' ? [groomOpt, brideOpt, mutualOpt] : [brideOpt, groomOpt, mutualOpt];
}

export function buildDefaultRsvpMealOptions() {
  return [
    {
      id: 'savory',
      enabled: true,
      label: {
        vi: 'Món mặn',
        en: 'Savory Menu',
        zh: '荤食',
      },
    },
    {
      id: 'vegetarian',
      enabled: true,
      label: {
        vi: 'Món chay',
        en: 'Vegetarian',
        zh: '素食',
      },
    },
  ];
}

export function buildDefaultAuxiliaryContent() {
  return {
    vi: {
      envelope: {
        salutation: 'Trân Trọng Kính Mời',
        defaultGuest: 'Quý Khách Quý',
        tapToOpen: 'Chạm vào con dấu để mở thiệp',
        subHeader: 'KÍNH BÁO TIN VUI',
      },
      hero: {
        subtitle: 'Save the Date',
        scroll: 'Cuộn xuống để khám phá',
      },
      countdown: {
        heading: 'Đếm Ngược',
        seeYouSoonGuest: 'Hẹn sớm gặp {guest}!',
        days: 'NGÀY',
        hours: 'GIỜ',
        minutes: 'PHÚT',
        seconds: 'GIÂY',
      },
      formal: {
        brideSideTitle: 'NHÀ GÁI',
        groomSideTitle: 'NHÀ TRAI',
        honorTag: 'TRÂN TRỌNG KÍNH MỜI',
        defaultGuest: 'Quý Khách Quý',
        venueIntro: 'Tổ chức tại',
        directionsBtn: 'CHỈ ĐƯỜNG',
      },
      scratch: {
        promptLine1: 'Cào nhẹ để',
        promptLine2: 'mở ảnh cưới',
        tapFallback: 'Chạm mở nhanh',
        brideRevealedCaption: 'Khoảnh khắc chung đôi • Thu Hiền & Đình Huy',
        groomRevealedCaption: 'Khoảnh khắc chung đôi • Đình Huy & Thu Hiền',
      },
      schedule: {
        headingTop: 'Lịch',
        headingBottom: 'Trình',
      },
      venue: {
        heading: 'Địa Điểm',
        mapLoading: 'Đang tải bản đồ...',
        addressTitle: 'Địa Chỉ Tổ Chức',
      },
      gallery: {
        title: 'Album Ảnh Cưới',
        brideIntro: 'Những khoảnh khắc đong đầy yêu thương của Thu Hiền & Đình Huy.',
        groomIntro: 'Những khoảnh khắc đong đầy yêu thương của Đình Huy & Thu Hiền.',
        expandBtn: 'Phóng To Ảnh',
        closeLabel: 'Đóng xem ảnh',
        prevLabel: 'Ảnh trước',
        nextLabel: 'Ảnh tiếp theo',
        lightboxSwipeHint: 'Vuốt sang trái hoặc phải để chuyển ảnh',
        categories: {
          all: 'Tất Cả',
          'grand-hall': 'Sảnh Hoàng Gia',
          'street-heritage': 'Phố Cổ & Di Sản',
          traditional: 'Lễ Phục Truyền Thống',
          artistic: 'Nghệ Thuật',
        },
      },
      rsvp: {
        formTitle: 'Xác Nhận Tham Dự',
        nameLabel: 'Họ và Tên của bạn *',
        namePlaceholder: 'Ví dụ: Nguyễn Văn Nam',
        sideLabel: 'Bạn là khách của ai? *',
        sideBride: 'Nhà Gái (Cô Dâu)',
        sideGroom: 'Nhà Trai (Chú Rể)',
        sideMutual: 'Cả hai (Bạn chung)',
        messageLabel: 'Gửi lời chúc mừng đến cặp đôi',
        messagePlaceholder: 'Gửi lời chúc mừng...',
        submitBtn: 'TÔI SẼ ĐẾN CHUNG VUI',
        confirming: 'Đang gửi xác nhận...',
        successHeading: 'RẤT HÂN HẠNH ĐƯỢC ĐÓN TIẾP BẠN!',
        thankYou: 'Trân trọng cảm ơn,',
        successMsg: '“Cảm ơn bạn đã xác nhận tham dự. Gia đình rất mong chờ được đón tiếp và chung vui cùng bạn trong ngày trọng đại!”',
        guestLabel: 'Khách mời:',
        sideSummary: 'Khách của:',
        messageSummary: 'Lời chúc:',
        statusLabel: 'Trạng thái:',
        statusConfirmed: 'Đã xác nhận tham dự ✓',
      },
      quickActions: {
        callBtn: 'Gọi điện',
        directionsBtn: 'Chỉ đường',
        header: 'LIÊN HỆ TRỰC TIẾP',
        brideLabel: 'Cô Dâu',
        groomLabel: 'Chú Rể',
        callBadge: 'Gọi',
        musicPlay: 'Phát nhạc nền',
        musicMute: 'Tắt nhạc nền',
      },
      seo: {
        bridePageTitle: 'Lễ Vu Quy | Thu Hiền & Đình Huy • 17.01.2027',
        groomPageTitle: 'Lễ Tân Hôn | Đình Huy & Thu Hiền • 24.01.2027',
        brideDescription: 'Trân trọng kính mời Quý Khách đến dự tiệc mừng Lễ Vu Quy của chúng mình.',
        groomDescription: 'Trân trọng kính mời Quý Khách đến dự tiệc mừng Lễ Thành Hôn của chúng mình tại Nhà Hàng White Palace.',
      },
    },
    en: {
      envelope: {
        salutation: 'Cordially Invited',
        defaultGuest: 'Distinguished Guest',
        tapToOpen: 'Tap the seal to open the invitation',
        subHeader: 'JOYFULLY ANNOUNCING OUR WEDDING',
      },
      hero: {
        subtitle: 'Save the Date',
        scroll: 'Scroll to explore',
      },
      countdown: {
        heading: 'Countdown',
        seeYouSoonGuest: 'See you soon, {guest}!',
        days: 'DAYS',
        hours: 'HOURS',
        minutes: 'MINUTES',
        seconds: 'SECONDS',
      },
      formal: {
        brideSideTitle: "BRIDE'S FAMILY",
        groomSideTitle: "GROOM'S FAMILY",
        honorTag: 'CORDIALLY INVITED',
        defaultGuest: 'Distinguished Guest',
        venueIntro: 'Held at',
        directionsBtn: 'GET DIRECTIONS',
      },
      scratch: {
        promptLine1: 'Scratch',
        promptLine2: 'to reveal',
        tapFallback: 'Tap to reveal',
        brideRevealedCaption: 'Cherished Moments • Thu Hien & Dinh Huy',
        groomRevealedCaption: 'Cherished Moments • Dinh Huy & Thu Hien',
      },
      schedule: {
        headingTop: 'The',
        headingBottom: 'Day',
      },
      venue: {
        heading: 'Location',
        mapLoading: 'Loading map...',
        addressTitle: 'Venue Address',
      },
      gallery: {
        title: 'Wedding Photo Album',
        brideIntro: 'Cherished moments of Thu Hien & Dinh Huy.',
        groomIntro: 'Cherished moments of Dinh Huy & Thu Hien.',
        expandBtn: 'Expand Photo',
        closeLabel: 'Close photo viewer',
        prevLabel: 'Previous photo',
        nextLabel: 'Next photo',
        lightboxSwipeHint: 'Swipe left or right to browse photos',
        categories: {
          all: 'All Photos',
          'grand-hall': 'Royal Hall',
          'street-heritage': 'Heritage & Street',
          traditional: 'Traditional Ao Dai',
          artistic: 'Artistic Portraits',
        },
      },
      rsvp: {
        formTitle: 'Confirm Attendance',
        nameLabel: 'Your Full Name *',
        namePlaceholder: 'e.g. Emily Johnson / Nguyen Van Nam',
        sideLabel: 'Whose guest are you? *',
        sideBride: "Bride's Side",
        sideGroom: "Groom's Side",
        sideMutual: 'Both / Mutual Friends',
        messageLabel: 'Wedding Wish / Message for the Couple',
        messagePlaceholder: 'Write your wedding wishes here...',
        submitBtn: "YES, I'LL BE THERE",
        confirming: 'Submitting confirmation...',
        successHeading: "WE'RE HONORED TO WELCOME YOU!",
        thankYou: 'Warmest thanks,',
        successMsg: '“Thank you for confirming your attendance. Our family looks forward to celebrating this joyful day with you!”',
        guestLabel: 'Guest:',
        sideSummary: 'Guest of:',
        messageSummary: 'Wish:',
        statusLabel: 'Status:',
        statusConfirmed: 'Attendance Confirmed ✓',
      },
      quickActions: {
        callBtn: 'Call',
        directionsBtn: 'Directions',
        header: 'DIRECT CONTACT',
        brideLabel: 'Bride',
        groomLabel: 'Groom',
        callBadge: 'Call',
        musicPlay: 'Play background music',
        musicMute: 'Mute background music',
      },
      seo: {
        bridePageTitle: "Bride's Wedding Invitation | Thu Hien & Dinh Huy • 17.01.2027",
        groomPageTitle: "Groom's Wedding Invitation | Dinh Huy & Thu Hien • 24.01.2027",
        brideDescription: "We warmly invite you to our wedding reception, hosted by the bride's family.",
        groomDescription: 'We warmly invite you to our evening wedding banquet at White Palace.',
      },
    },
    zh: {
      envelope: {
        salutation: '诚挚邀请',
        defaultGuest: '尊贵的宾客',
        tapToOpen: '轻触火漆印开启请柬',
        subHeader: '喜结良缘 • 诚挚邀请',
      },
      hero: {
        subtitle: 'Save the Date',
        scroll: '向下滑动探索',
      },
      countdown: {
        heading: '婚礼倒计时',
        seeYouSoonGuest: '期待与 {guest} 相见！',
        days: '天',
        hours: '时',
        minutes: '分',
        seconds: '秒',
      },
      formal: {
        brideSideTitle: '女方家长',
        groomSideTitle: '男方家长',
        honorTag: '诚挚敬邀',
        defaultGuest: '尊贵的宾客',
        venueIntro: '席设于',
        directionsBtn: '地图导航',
      },
      scratch: {
        promptLine1: '轻刮开启',
        promptLine2: '新人合影',
        tapFallback: '轻触直接揭晓',
        brideRevealedCaption: '幸福瞬间 · 秋贤 & 廷辉',
        groomRevealedCaption: '幸福瞬间 · 廷辉 & 秋贤',
      },
      schedule: {
        headingTop: '婚礼',
        headingBottom: '流程',
      },
      venue: {
        heading: '喜宴地点',
        mapLoading: '正在加载地图...',
        addressTitle: '喜宴地址',
      },
      gallery: {
        title: '婚纱纪念相册',
        brideIntro: '记录秋贤与廷辉充满爱意的美好瞬间。',
        groomIntro: '记录廷辉与秋贤充满爱意的美好瞬间。',
        expandBtn: '全屏查看',
        closeLabel: '关闭图片预览',
        prevLabel: '上一张照片',
        nextLabel: '下一张照片',
        lightboxSwipeHint: '左右滑动切换照片',
        categories: {
          all: '全部照片',
          'grand-hall': '古典殿堂',
          'street-heritage': '古街与文化遗产',
          traditional: '越南传统奥黛',
          artistic: '艺术写真',
        },
      },
      rsvp: {
        formTitle: '出席回执确认',
        nameLabel: '您的姓名 *',
        namePlaceholder: '例如：王伟、李明',
        sideLabel: '您是哪一方的宾客？*',
        sideBride: '女方亲友（新娘方）',
        sideGroom: '男方亲友（新郎方）',
        sideMutual: '双方共同好友',
        messageLabel: '送给新人的祝福寄语',
        messagePlaceholder: '请写下您送给新人的新婚祝福…',
        submitBtn: '确认出席喜宴',
        confirming: '正在提交回执...',
        successHeading: '衷心期待您的莅临！',
        thankYou: '诚挚感谢，',
        successMsg: '“感谢您确认出席！我们与家人满怀喜悦，期待在婚礼当天欢迎您的到来！”',
        guestLabel: '尊贵宾客：',
        sideSummary: '所属亲友：',
        messageSummary: '祝福语：',
        statusLabel: '回执状态：',
        statusConfirmed: '已确认出席 ✓',
      },
      quickActions: {
        callBtn: '电话联系',
        directionsBtn: '地图导航',
        header: '直接联系新人',
        brideLabel: '新娘',
        groomLabel: '新郎',
        callBadge: '拨打',
        musicPlay: '播放背景音乐',
        musicMute: '静音背景音乐',
      },
      seo: {
        bridePageTitle: '女方婚礼请柬｜秋贤与廷辉 · 2027.01.17',
        groomPageTitle: '新婚喜宴请柬｜廷辉与秋贤 · 2027.01.24',
        brideDescription: '谨以满怀喜悦之心，诚邀您拨冗莅临参加女方婚礼仪式暨喜宴，共证幸福时刻。',
        groomDescription: '谨以满怀喜悦之心，诚邀您拨冗莅临 White Palace 宴会厅参加我们的新婚晚宴，共证幸福时刻。',
      },
    },
  };
}

export function buildDefaultCmsSettings() {
  const defaultGallery = (weddingConfig.gallery || []).map((p, idx) => ({
    id: p.id,
    sortOrder: idx + 1,
    src: p.src,
    fullSrc: '',
    thumbnail: p.thumbnail || '',
    category: p.category || 'grand-hall',
    position: p.position || '50% 28%',
    cameoPosition: p.position || '50% 28%',
    cameoZoom: 1.16,
    inCameo: true,
    active: true,
    title: p.title || '',
    caption: p.caption || '',
    i18n: {
      en: { title: '', caption: '' },
      zh: { title: '', caption: '' },
    },
  }));

  const defaultStory = (weddingConfig.story || []).map((s, idx) => ({
    sortOrder: idx + 1,
    year: s.year || '',
    image: s.image || '',
    position: s.position || '50% 25%',
    title: s.title || '',
    subtitle: s.subtitle || '',
    description: s.description || '',
    i18n: {
      en: { title: '', subtitle: '', description: '' },
      zh: { title: '', subtitle: '', description: '' },
    },
  }));

  return {
    theme: {
      ivory: weddingConfig.theme?.ivory || '#E8E1E8',
      champagne: weddingConfig.theme?.champagne || '#D8CDD5',
      pearl: weddingConfig.theme?.pearl || '#F3EEF3',
      navy: weddingConfig.theme?.navy || '#453E4B',
      gold: weddingConfig.theme?.gold || '#8F7E89',
      slate: weddingConfig.theme?.slate || '#6B7084',
      monogram: weddingConfig.invitation?.monogram || 'HH',
      creditLabel: 'Hoàng Huynh',
      creditUrl: 'https://hoanghuynh-portfolio.netlify.app/',
    },
    music: {
      defaultSongId: weddingConfig.music?.id || 'young-and-beautiful',
      brideDefaultSongId: '',
      groomDefaultSongId: '',
      customTracks: [],
      deletedTrackIds: [],
    },
    media: Object.fromEntries(
      Object.entries(DEFAULT_MEDIA_SLOTS).map(([k, v]) => [k, { ...v }])
    ),
    gallery: defaultGallery,
    story: defaultStory,
    auxiliary: buildDefaultAuxiliaryContent(),
    shared: {
      vi: {
        announcementLine1: 'KÍNH MỜI QUÝ KHÁCH DỰ TIỆC CHUNG\u00A0VUI',
        announcementLine2: 'CỦA GIA ĐÌNH CHÚNG TÔI',
        quoteLine1: 'Tình yêu và sự gắn kết đưa hai trái tim về chung một mái nhà,',
        quoteLine2: 'rất mong sự hiện diện của Quý Khách để cùng sẻ chia khoảnh khắc ý nghĩa này.',
        countdownScript: 'Hẹn sớm gặp bạn!',
        rsvpQuote: '“Sự hiện diện và lời chúc phúc của Quý khách là niềm vinh hạnh to lớn cho gia đình chúng mình.”',
        footerLine1: 'Cảm ơn Quý khách đã hiện diện và cùng chia sẻ niềm vui trong ngày đặc biệt này.',
        footerLine2: 'Sự hiện diện của Quý khách chính là món quà ý nghĩa nhất dành cho chúng tôi.',
        footerThankYou: 'Thank you!',
      },
      en: {
        announcementLine1: 'YOU ARE CORDIALLY INVITED TO',
        announcementLine2: "OUR FAMILY'S WEDDING RECEPTION",
        quoteLine1: 'Love and devotion bring two hearts together under one roof,',
        quoteLine2: 'we warmly hope for your presence to share this meaningful moment with our family.',
        countdownScript: 'See you soon!',
        rsvpQuote: '“Your presence and heartfelt blessings are the greatest honor for our families.”',
        footerLine1: 'Thank you for your presence and for sharing the joy with us on this special day.',
        footerLine2: 'Your presence is truly the most meaningful gift to us.',
        footerThankYou: 'Thank you!',
      },
      zh: {
        announcementLine1: '谨定良辰 • 诚邀莅临',
        announcementLine2: '共赴我们全家的婚礼喜宴',
        quoteLine1: '爱与缘分让两颗心携手同心、共筑温馨家园，',
        quoteLine2: '我们全家诚挚期盼您的莅临，共同分享这份珍贵而美好的喜悦。',
        countdownScript: '期待与您相见！',
        rsvpQuote: '“您的莅临与诚挚祝福，是我们全家人莫大的荣幸与喜悦。”',
        footerLine1: '感谢您的莅临，与我们共同分享这特别之日的喜悦。',
        footerLine2: '您的到来，便是赐予我们最珍贵、最有意义的礼物。',
        footerThankYou: 'Thank you!',
      },
    },
    bride: {
      fullName: 'Nguyễn Thị Thu Hiền',
      shortName: 'Thu Hiền',
      dob: '23.11.1999',
      phone: '077 418 2334',
      father: 'Ông: Nguyễn Thanh Tâm',
      mother: 'Bà: Nguyễn Xuân Mai',
      ceremonyTitle: 'LỄ VU QUY',
      cardTitle: 'THIỆP MỜI LỄ VU QUY',
      dateShort: '17.01.2027',
      timeDayHeader: '11:20 AM, CHỦ NHẬT',
      monthBox: 'THÁNG 01',
      dayNumber: '17',
      yearBox: 'NĂM 2027',
      lunarDate: '( Tức ngày 10 tháng 12 năm Bính Ngọ )',
      isoDate: '2027-01-17T11:20:00+07:00',
      venueHostName: 'TƯ GIA NHÀ GÁI',
      venueHall: 'Tư gia Nhà Gái',
      regionCaps: 'PHƯỜNG TRẢNG DÀI, THÀNH PHỐ ĐỒNG NAI',
      address: '1322/768, Phường Trảng Dài, Thành Phố Đồng Nai',
      googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=11.015761%2C106.864617',
      embedMapUrl: 'https://www.google.com/maps?q=11.015761,106.864617&z=16&output=embed',
      venueIntro: 'Tọa lạc tại không gian ấm cúng của gia đình tại Phường Trảng Dài, Thành Phố Đồng Nai, nơi lưu giữ những nụ cười, tiếng chúc phúc và khoảnh khắc thiêng liêng của ngày Lễ Vu Quy.',
      venueEtching: '/mauve-theme/venue-etching.webp',
      avatar: '/bride.webp',
      bio: 'Cô gái dịu dàng, thông minh và tràn đầy năng lượng tích cực, luôn mang lại nụ cười và sự ấm áp cho mọi người.',
      rsvpSubtitle: 'Để gia đình chuẩn bị chu đáo nhất, xin Quý khách vui lòng xác nhận trước ngày 05.01.2027.',
      rsvpLockAt: '2027-01-05T23:59',
      rsvpLockMode: 'auto',
      rsvpThankYouTitle: 'Lời Cảm Ơn',
      rsvpThankYouMessage:
        'Từ tận đáy lòng, Thu Hiền & Đình Huy xin gửi lời cảm ơn chân thành nhất đến Quý khách vì những tình cảm yêu thương và lời chúc phúc tốt đẹp dành cho hai đứa mình.',
      sectionVisibility: { ...DEFAULT_SECTION_VISIBILITY },
      rsvpSideOptions: buildDefaultRsvpSideOptions('bride'),
      rsvpMealOptions: buildDefaultRsvpMealOptions(),
      scheduleItems: [
        {
          time: '10:30 AM',
          title: 'ĐÓN KHÁCH',
          detail: 'Đón tiếp Quý Khách, chụp ảnh lưu niệm và ổn định chỗ ngồi cùng gia đình',
        },
        {
          time: '11:20 AM',
          title: 'LỄ VU QUY',
          detail: 'Cử hành nghi thức Lễ Vu Quy trang trọng trước sự chứng kiến của hai họ và Quý Khách',
        },
        {
          time: '11:45 AM',
          title: 'KHAI TIỆC',
          detail: 'Khai tiệc trưa thân mật, cùng nâng ly chúc phúc và chung vui bên gia đình, bạn bè',
        },
      ],
      i18n: {
        en: {
          fullName: 'Nguyen Thi Thu Hien',
          shortName: 'Thu Hien',
          father: 'Mr. Nguyen Thanh Tam',
          mother: 'Mrs. Nguyen Xuan Mai',
          ceremonyTitle: "BRIDE'S WEDDING CEREMONY",
          cardTitle: "BRIDE'S WEDDING INVITATION",
          timeDayHeader: '11:20 AM, SUNDAY',
          monthBox: 'JANUARY',
          dayNumber: '17',
          yearBox: '2027',
          lunarDate: '( 10th Day of the 12th Lunar Month, Year of the Fire Horse )',
          venueHostName: "BRIDE'S FAMILY RESIDENCE",
          venueHall: "Bride's Family Residence",
          regionCaps: 'TRANG DAI WARD, DONG NAI CITY',
          address: '1322/768, Trang Dai Ward, Dong Nai City, Vietnam',
          rsvpSubtitle:
            'Please confirm your attendance before January 5, 2027, so our family can prepare for your visit.',
          rsvpThankYouTitle: 'Thank You',
          rsvpThankYouMessage:
            'From the bottom of our hearts, Thu Hien & Dinh Huy sincerely thank you for your warm affection and wonderful wedding blessings for both of us.',
          scheduleItems: [
            {
              time: '10:30 AM',
              title: 'WELCOME',
              detail: 'Warm welcome, guest seating & commemorative photos with our family',
            },
            {
              time: '11:20 AM',
              title: "BRIDE'S WEDDING CEREMONY",
              detail:
                'We will hold the wedding ceremony in the presence of both families and our guests.',
            },
            {
              time: '11:45 AM',
              title: 'WEDDING LUNCH',
              detail:
                'An intimate lunch begins with toasts and celebration among family and friends.',
            },
          ],
        },
        zh: {
          fullName: '阮氏秋贤',
          shortName: '秋贤',
          father: '父：阮清心',
          mother: '母：阮春梅',
          ceremonyTitle: '女方婚礼仪式',
          cardTitle: '女方婚礼请柬',
          timeDayHeader: '上午 11:20 · 星期日',
          monthBox: '01月',
          dayNumber: '17日',
          yearBox: '2027年',
          lunarDate: '（农历丙午年腊月初十）',
          venueHostName: '女方府邸',
          venueHall: '女方府邸',
          regionCaps: '越南同奈市 · 长台坊',
          address: '越南同奈市长台坊 1322/768 号',
          rsvpSubtitle: '为便于家人周全准备席位与招待，烦请您于 2027年01月05日 前确认出席。',
          rsvpThankYouTitle: '诚挚感谢',
          rsvpThankYouMessage:
            '谨自内心深处，秋贤与廷辉向您致以最诚挚的谢意，感谢您给予我们俩的深厚情谊与美好新婚祝福。',
          scheduleItems: [
            {
              time: '上午 10:30',
              title: '迎宾接待',
              detail: '欢迎各位宾客到场，合影留念并与家人一同入座',
            },
            {
              time: '上午 11:20',
              title: '女方婚礼仪式',
              detail: '在双方亲友与宾客的见证下，举行庄重温馨的女方婚礼仪式',
            },
            {
              time: '上午 11:45',
              title: '喜宴开席',
              detail: '午间喜宴正式开席，与至亲好友举杯同庆美好佳期',
            },
          ],
        },
      },
    },
    groom: {
      fullName: 'Trần Lê Đình Huy',
      shortName: 'Đình Huy',
      dob: '14.10.1997',
      phone: '0921 779 799',
      father: 'Ông: Trần Đình Lý',
      mother: 'Bà: Lê Thị Kim Dung',
      ceremonyTitle: 'LỄ THÀNH HÔN',
      cardTitle: 'THIỆP MỜI LỄ THÀNH HÔN',
      dateShort: '24.01.2027',
      timeDayHeader: '17:30 PM, CHỦ NHẬT',
      monthBox: 'THÁNG 01',
      dayNumber: '24',
      yearBox: 'NĂM 2027',
      lunarDate: '( Tức ngày 17 tháng 12 năm Bính Ngọ )',
      isoDate: '2027-01-24T17:30:00+07:00',
      venueHostName: 'NHÀ HÀNG WHITE PALACE',
      venueHall: 'Nhà hàng White Palace',
      regionCaps: '588 PHẠM VĂN ĐỒNG, P. HIỆP BÌNH CHÁNH,\nTP. THỦ ĐỨC, THÀNH PHỐ HỒ CHÍ MINH',
      address: '588 Phạm Văn Đồng, Phường Hiệp Bình Chánh, TP. Thủ Đức, TP. Hồ Chí Minh',
      googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=White+Palace+588+Pham+Van+Dong+Thu+Duc+Ho+Chi+Minh',
      embedMapUrl: 'https://www.google.com/maps?q=White+Palace+588+Pham+Van+Dong+Thu+Duc+Ho+Chi+Minh&z=16&output=embed',
      venueIntro: 'Tọa lạc tại không gian sảnh tiệc sang trọng bậc nhất của Nhà hàng Tiệc Cưới White Palace, nơi lưu giữ những nụ cười, tiếng chúc phúc và khoảnh khắc thiêng liêng của đêm tiệc Lễ Thành Hôn.',
      venueEtching: '/mauve-theme/white-palace-etching.webp',
      avatar: '/groom.webp',
      bio: 'Một chàng trai chân thành, ấm áp và luôn trân trọng từng khoảnh khắc bình yên bên gia đình và người thương.',
      rsvpSubtitle: 'Để gia đình chuẩn bị chu đáo nhất cho buổi tiệc tối tại Nhà Hàng White Palace, xin Quý khách vui lòng xác nhận trước ngày 10.01.2027.',
      rsvpLockAt: '2027-01-10T23:59',
      rsvpLockMode: 'auto',
      rsvpThankYouTitle: 'Lời Cảm Ơn',
      rsvpThankYouMessage:
        'Từ tận đáy lòng, Đình Huy & Thu Hiền xin gửi lời cảm ơn chân thành nhất đến Quý khách vì những tình cảm yêu thương và lời chúc phúc tốt đẹp dành cho hai đứa mình.',
      sectionVisibility: { ...DEFAULT_SECTION_VISIBILITY },
      rsvpSideOptions: buildDefaultRsvpSideOptions('groom'),
      rsvpMealOptions: buildDefaultRsvpMealOptions(),
      scheduleItems: [
        {
          time: '17:30 PM',
          title: 'ĐÓN KHÁCH',
          detail: 'Đón tiếp Quý Khách, chụp ảnh lưu niệm và ổn định chỗ ngồi tại sảnh tiệc',
        },
        {
          time: '19:30 PM',
          title: 'KHAI TIỆC TỐI',
          detail: 'Khai tiệc tối ấm cúng, cùng nâng ly chúc phúc và chung vui bên gia đình, bạn bè',
        },
      ],
      i18n: {
        en: {
          fullName: 'Tran Le Dinh Huy',
          shortName: 'Dinh Huy',
          father: 'Mr. Tran Dinh Ly',
          mother: 'Mrs. Le Thi Kim Dung',
          ceremonyTitle: "GROOM'S WEDDING CEREMONY",
          cardTitle: "GROOM'S WEDDING INVITATION",
          timeDayHeader: '17:30 PM, SUNDAY',
          monthBox: 'JANUARY',
          dayNumber: '24',
          yearBox: '2027',
          lunarDate: '( 17th Day of the 12th Lunar Month, Year of the Fire Horse )',
          venueHostName: 'WHITE PALACE RESTAURANT',
          venueHall: 'White Palace Restaurant',
          regionCaps: '588 PHAM VAN DONG, HIEP BINH CHANH WARD,\nTHU DUC CITY, HO CHI MINH CITY',
          address: '588 Pham Van Dong, Hiep Binh Chanh Ward, Thu Duc City, Ho Chi Minh City',
          rsvpSubtitle:
            'Please confirm your attendance before January 10, 2027, so our family can prepare for the evening banquet at White Palace.',
          rsvpThankYouTitle: 'Thank You',
          rsvpThankYouMessage:
            'From the bottom of our hearts, Dinh Huy & Thu Hien sincerely thank you for your warm affection and wonderful wedding blessings for both of us.',
          scheduleItems: [
            {
              time: '17:30 PM',
              title: 'WELCOME',
              detail: 'Evening guest welcome, seating & commemorative photos at the White Palace hall',
            },
            {
              time: '19:30 PM',
              title: 'EVENING BANQUET',
              detail: 'Dinner begins with toasts and celebration among family and friends.',
            },
          ],
        },
        zh: {
          fullName: '陈黎廷辉',
          shortName: '廷辉',
          father: '父：陈廷理',
          mother: '母：黎氏金蓉',
          ceremonyTitle: '新婚喜宴',
          cardTitle: '新婚喜宴请柬',
          timeDayHeader: '17:30 PM · 星期日',
          monthBox: '01月',
          dayNumber: '24日',
          yearBox: '2027年',
          lunarDate: '（农历丙午年腊月十七）',
          venueHostName: 'WHITE PALACE 婚礼宴会厅',
          venueHall: 'White Palace 宴会厅',
          regionCaps: '胡志明市守德市 · 协平政坊范文同街 588 号',
          address: '胡志明市守德市协平政坊范文同街 588 号 (White Palace)',
          rsvpSubtitle:
            '为便于家人周全准备 White Palace 晚宴席位与招待，烦请您于 2027年01月10日 前确认出席。',
          rsvpThankYouTitle: '诚挚感谢',
          rsvpThankYouMessage:
            '谨自内心深处，廷辉与秋贤向您致以最诚挚的谢意，感谢您给予我们俩的深厚情谊与美好新婚祝福。',
          scheduleItems: [
            {
              time: '17:30 PM',
              title: '迎宾接待',
              detail: '在 White Palace 宴会厅迎接各位宾客，合影留念并安排入座',
            },
            {
              time: '19:30 PM',
              title: '晚宴开席',
              detail: '新婚晚宴正式开席，与至亲好友举杯共庆美好夜晚',
            },
          ],
        },
      },
    },
    updatedAt: null,
  };
}

function scheduleTimeKey(value) {
  const time = String(value ?? '').trim();
  const match = time.match(/(\d{1,2}):(\d{2})/);
  if (!match) return time;
  let hour = Number(match[1]);
  if (hour <= 12 && /am|pm|上午|下午/i.test(time)) {
    hour = (hour % 12) + (/pm|下午/i.test(time) ? 12 : 0);
  }
  return `${hour}:${match[2]}`;
}

function alignLocalizedSchedule(schedule, localized, defaults) {
  // Legacy translations may contain rows that were removed from the Vietnamese schedule.
  const remaining = [...localized];
  const matched = schedule.map((item) => {
    const key = scheduleTimeKey(item.time);
    const index = remaining.findIndex((row) => row && scheduleTimeKey(row.time) === key);
    if (index === -1) return null;
    const row = remaining[index];
    remaining[index] = null;
    return row;
  });

  return schedule.map((item, index) => {
    const key = scheduleTimeKey(item.time);
    const translation = matched[index]
      || (schedule.length === localized.length ? remaining[index] : null)
      || defaults.find((row) => scheduleTimeKey(row.time) === key);
    const time = translation && scheduleTimeKey(translation.time) === key ? translation.time : item.time;
    return { ...item, ...translation, time };
  });
}

function normalizeRsvpSideOptions(savedList, defaultList) {
  if (!Array.isArray(savedList)) return defaultList;
  return savedList
    .filter((item) => item && typeof item === 'object' && item.id)
    .map((item) => {
      const defMatch = defaultList.find((d) => d.id === item.id);
      const rawLabel = item.label && typeof item.label === 'object' ? item.label : {};
      const fallbackText = typeof item.label === 'string' ? item.label : '';
      return {
        id: String(item.id),
        enabled: item.enabled !== false,
        label: {
          vi: String(rawLabel.vi ?? fallbackText ?? defMatch?.label?.vi ?? item.id),
          en: String(rawLabel.en ?? fallbackText ?? defMatch?.label?.en ?? rawLabel.vi ?? item.id),
          zh: String(rawLabel.zh ?? fallbackText ?? defMatch?.label?.zh ?? rawLabel.vi ?? item.id),
        },
      };
    });
}

function mergeAuxiliaryLocale(defAuxLoc, savedAuxLoc) {
  if (!savedAuxLoc || typeof savedAuxLoc !== 'object') return defAuxLoc;
  const merged = { ...defAuxLoc };
  for (const key of Object.keys(defAuxLoc)) {
    const defVal = defAuxLoc[key];
    const savVal = savedAuxLoc[key];
    if (savVal && typeof savVal === 'object' && !Array.isArray(savVal)) {
      merged[key] = { ...defVal, ...savVal };
      if (key === 'gallery' && defVal.categories) {
        merged[key].categories = { ...defVal.categories, ...(savVal.categories || {}) };
      }
    }
  }
  return merged;
}

function mergeMediaSlots(defMedia, savedMedia) {
  const merged = {};
  for (const [k, defSlot] of Object.entries(defMedia)) {
    merged[k] = { ...defSlot, ...(savedMedia?.[k] || {}) };
  }
  // Older invitations saved the bundled frame URL in their media settings.
  const frameSrc = merged.jeweled_frame?.src;
  if (frameSrc?.split('?')[0] === '/mauve-theme/diamond-station-frame.webp' ||
      frameSrc?.split('?')[0] === '/mauve-theme/jeweled-frame-cutout.webp') {
    merged.jeweled_frame.src = defMedia.jeweled_frame.src;
  }
  if (savedMedia && typeof savedMedia === 'object') {
    for (const [k, slot] of Object.entries(savedMedia)) {
      if (!merged[k] && slot && typeof slot === 'object') {
        merged[k] = { ...slot };
      }
    }
  }
  return merged;
}

function mergeSideBranch(defSide, savedSide) {
  const s = savedSide || {};
  const scheduleItems = Array.isArray(s.scheduleItems)
    ? s.scheduleItems.filter((row) => row && typeof row === 'object' && !Array.isArray(row))
    : defSide.scheduleItems;
  const rsvpSideOptions = normalizeRsvpSideOptions(s.rsvpSideOptions, defSide.rsvpSideOptions);
  const rsvpMealOptions = normalizeRsvpSideOptions(s.rsvpMealOptions, defSide.rsvpMealOptions);
  const mergeLoc = (defLoc, savedLoc) => ({
    ...defLoc,
    ...(savedLoc || {}),
    scheduleItems: alignLocalizedSchedule(
      scheduleItems,
      Array.isArray(savedLoc?.scheduleItems) ? savedLoc.scheduleItems : defLoc.scheduleItems,
      defLoc.scheduleItems,
    ),
  });

  return {
    ...defSide,
    ...s,
    scheduleItems,
    rsvpSideOptions,
    rsvpMealOptions,
    sectionVisibility: resolveSectionVisibility({
      ...(defSide.sectionVisibility || {}),
      ...(s.sectionVisibility || {}),
    }),
    i18n: {
      en: mergeLoc(defSide.i18n.en, s.i18n?.en),
      zh: mergeLoc(defSide.i18n.zh, s.i18n?.zh),
    },
  };
}

function deepMergeSettings(defaults, saved) {
  if (!saved || typeof saved !== 'object') return defaults;
  return {
    theme: { ...defaults.theme, ...(saved.theme || {}) },
    music: {
      ...defaults.music,
      ...(saved.music || {}),
      customTracks: Array.isArray(saved.music?.customTracks)
        ? saved.music.customTracks
        : defaults.music.customTracks,
      deletedTrackIds: Array.isArray(saved.music?.deletedTrackIds)
        ? saved.music.deletedTrackIds
        : defaults.music.deletedTrackIds,
    },
    media: mergeMediaSlots(defaults.media, saved.media),
    gallery: Array.isArray(saved.gallery) ? saved.gallery : defaults.gallery,
    story: Array.isArray(saved.story) ? saved.story : defaults.story,
    auxiliary: {
      vi: mergeAuxiliaryLocale(defaults.auxiliary.vi, saved.auxiliary?.vi),
      en: mergeAuxiliaryLocale(defaults.auxiliary.en, saved.auxiliary?.en),
      zh: mergeAuxiliaryLocale(defaults.auxiliary.zh, saved.auxiliary?.zh),
    },
    shared: {
      vi: { ...defaults.shared.vi, ...(saved.shared?.vi || {}) },
      en: { ...defaults.shared.en, ...(saved.shared?.en || {}) },
      zh: { ...defaults.shared.zh, ...(saved.shared?.zh || {}) },
    },
    bride: mergeSideBranch(defaults.bride, saved.bride),
    groom: mergeSideBranch(defaults.groom, saved.groom),
    updatedAt: saved.updatedAt || defaults.updatedAt,
  };
}

function loadLocalJson(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveLocalJson(key, val) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
}

export function formatViDateTime(dateInput) {
  const d =
    dateInput instanceof Date && !Number.isNaN(dateInput.getTime())
      ? dateInput
      : new Date(dateInput);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(safe);
    const map = {};
    for (const part of parts) {
      map[part.type] = part.value;
    }
    const hh = String(map.hour === '24' ? '00' : map.hour || '00').padStart(2, '0');
    const mm = String(map.minute || '00').padStart(2, '0');
    return `${hh}:${mm} ${map.day}/${map.month}/${map.year}`;
  } catch {
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(safe.getHours())}:${pad(safe.getMinutes())} ${pad(safe.getDate())}/${pad(
      safe.getMonth() + 1
    )}/${safe.getFullYear()}`;
  }
}

export function resolveAdminRecordDate(record = {}) {
  if (!record || typeof record !== 'object') return new Date();

  const idStr = String(record.id || '').trim();
  const idMatch = /^(?:inv_|rsvp_)?(\d{12,14})(?:_|$)/.exec(idStr);
  if (idMatch) {
    const ms = Number(idMatch[1]);
    if (Number.isFinite(ms) && ms > 1577836800000) {
      return new Date(ms);
    }
  }

  for (const raw of [record.createdAt, record.submittedAt]) {
    if (!raw) continue;
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw;
    const str = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      const parsed = new Date(str);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
  }

  const fallbackYear = new Date().getFullYear();
  for (const raw of [record.createdDisplay, record.dateFormatted, record.createdAt, record.submittedAt]) {
    const str = String(raw || '').trim();
    if (!str) continue;
    const timeFirst = /^(\d{1,2}):(\d{2})(?::(\d{2}))?[\s,;-]+(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/.exec(
      str
    );
    if (timeFirst) {
      const [, hh, mm, ss = '0', dd, mo, yy] = timeFirst;
      const year = yy ? (yy.length === 2 ? 2000 + Number(yy) : Number(yy)) : fallbackYear;
      const iso = `${year}-${String(mo).padStart(2, '0')}-${String(dd).padStart(2, '0')}T${String(
        hh
      ).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}+07:00`;
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) return d;
    }
    const dateFirst = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?[\s,;-]+(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(
      str
    );
    if (dateFirst) {
      const [, dd, mo, yy, hh, mm, ss = '0'] = dateFirst;
      const year = yy ? (yy.length === 2 ? 2000 + Number(yy) : Number(yy)) : fallbackYear;
      const iso = `${year}-${String(mo).padStart(2, '0')}-${String(dd).padStart(2, '0')}T${String(
        hh
      ).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}+07:00`;
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  return new Date();
}

export function formatAdminDateTime(record) {
  if (!record) return '';
  if (typeof record === 'string' || typeof record === 'number' || record instanceof Date) {
    return formatViDateTime(resolveAdminRecordDate({ createdAt: record }));
  }
  return formatViDateTime(resolveAdminRecordDate(record));
}

function normalizeInvitationRecord(item) {
  if (!item || typeof item !== 'object') return item;
  const resolvedDate = resolveAdminRecordDate(item);
  return {
    ...item,
    createdAt: resolvedDate.toISOString(),
    createdDisplay: formatViDateTime(resolvedDate),
  };
}

function migrateLegacyInvitations() {
  if (typeof window === 'undefined') return [];
  const existing = loadLocalJson(LS_INVITATIONS_KEY, null);
  if (Array.isArray(existing)) {
    const normalized = existing
      .map(normalizeInvitationRecord)
      .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
    saveLocalJson(LS_INVITATIONS_KEY, normalized);
    return normalized;
  }

  const brideOld = loadLocalJson(LEGACY_BRIDE_HISTORY, []);
  const groomOld = loadLocalJson(LEGACY_GROOM_HISTORY, []);
  const combined = [
    ...(Array.isArray(groomOld)
      ? groomOld.map((x) => normalizeInvitationRecord({ ...x, side: 'groom', createdDisplay: x.createdAt }))
      : []),
    ...(Array.isArray(brideOld)
      ? brideOld.map((x) => normalizeInvitationRecord({ ...x, side: 'bride', createdDisplay: x.createdAt }))
      : []),
  ].sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
  saveLocalJson(LS_INVITATIONS_KEY, combined);
  return combined;
}

const defaults = buildDefaultCmsSettings();
const cachedSettings = loadLocalJson(LS_SETTINGS_KEY, null);
const cachedRevision = Number.isSafeInteger(cachedSettings?.revision) && cachedSettings.revision >= 0
  ? cachedSettings.revision
  : null;
let state = {
  settings: deepMergeSettings(defaults, cachedRevision === null ? null : cachedSettings.settings),
  settingsRevision: cachedRevision,
  invitations: [],
  rsvps: [],
  hydratedFromServer: false,
  hydrationSettled: false,
};

const listeners = new Set();
let invitationHistoryRead = false;
function emit() {
  for (const fn of listeners) fn();
}

let previewDraftSettings = null;
let cachedPreviewSnapshot = null;

const isPreviewIframe =
  typeof window !== 'undefined' &&
  window.self !== window.top &&
  new URLSearchParams(window.location.search).get('preview') === '1';

function rebuildPreviewSnapshot() {
  if (isPreviewIframe && previewDraftSettings) {
    cachedPreviewSnapshot = { ...state, settings: previewDraftSettings };
  } else {
    cachedPreviewSnapshot = null;
  }
}

function setState(partial) {
  state = { ...state, ...partial };
  rebuildPreviewSnapshot();
  emit();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return cachedPreviewSnapshot || state;
}

// Listen to cross-tab localStorage updates & same-origin live Admin preview postMessage!
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === LS_SETTINGS_KEY) {
      const cached = loadLocalJson(LS_SETTINGS_KEY, null);
      if (Number.isSafeInteger(cached?.revision) && cached.revision > (state.settingsRevision ?? -1)) {
        setState({ settings: deepMergeSettings(defaults, cached.settings), settingsRevision: cached.revision });
      }
    } else if (e.key === LS_INVITATIONS_KEY && invitationHistoryRead) {
      setState({ invitations: loadLocalJson(LS_INVITATIONS_KEY, []) });
    }
  });

  if (isPreviewIframe) {
    window.addEventListener('message', (e) => {
      if (e.origin !== window.location.origin) return;
      const msg = e.data;
      if (msg && msg.type === 'WEDDING_CMS_PREVIEW_DRAFT' && msg.settings) {
        previewDraftSettings = deepMergeSettings(buildDefaultCmsSettings(), msg.settings);
        rebuildPreviewSnapshot();
        emit();
      }
    });
  }
}

let settingsRequest;
let lastSettingsSync = 0;

function acceptSettings(data) {
  if (data?.success !== true || data.persistent !== true
    || !Number.isSafeInteger(data.revision) || data.revision < 0
    || (data.settings !== null && (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)))) {
    throw new Error('Máy chủ chưa xác nhận dữ liệu thiệp.');
  }

  // Always accept authoritative settings returned from Neon DB (including direct SQL table edits
  // where `revision` may not have changed).
  const settings = deepMergeSettings(defaults, data.settings);
  saveLocalJson(LS_SETTINGS_KEY, { settings: data.settings, revision: data.revision });
  setState({
    settings,
    settingsRevision: data.revision,
    hydratedFromServer: true,
    hydrationSettled: true,
  });
  return { settings, revision: data.revision };
}

export async function syncCmsSettings(force = false) {
  if (settingsRequest) return settingsRequest;
  if (!force && state.hydratedFromServer && Date.now() - lastSettingsSync < SETTINGS_REFRESH_INTERVAL) {
    return { settings: state.settings, revision: state.settingsRevision };
  }

  settingsRequest = (async () => {
    let res;
    try {
      res = await api.get('/api/cms/settings');
    } catch (error) {
      const status = error?.response?.status;
      if (!error?.response || status === 502 || status === 503 || status === 504) {
        res = await api.get('/api/cms/settings');
      } else {
        throw error;
      }
    }
    const result = acceptSettings(res.data);
    lastSettingsSync = Date.now();
    return result;
  })();

  try {
    return await settingsRequest;
  } catch (err) {
    if (!state.hydrationSettled) {
      setState({ hydrationSettled: true });
    }
    throw err;
  } finally {
    settingsRequest = null;
  }
}

// Kick off Neon DB fetch immediately at module load on the client so DB settings arrive as fast as possible
if (typeof window !== 'undefined' && !isPreviewIframe) {
  void syncCmsSettings(true).catch(() => {});
}

let invitationQueue = Promise.resolve();

function queueInvitationOperation(operation) {
  const next = invitationQueue.then(operation);
  invitationQueue = next.catch(() => {});
  return next;
}

function acceptInvitations(invitations) {
  saveLocalJson(LS_INVITATIONS_KEY, invitations);
  setState({ invitations });
}

export function syncInvitations() {
  return queueInvitationOperation(fetchInvitations);
}

async function fetchInvitations() {
  if (!invitationHistoryRead) {
    invitationHistoryRead = true;
    setState({ invitations: migrateLegacyInvitations() });
  }

  let response;
  try {
    response = await adminRequest(api.get('/api/cms/invitations', adminOptions()));
  } catch (error) {
    const status = error?.response?.status;
    if (!error?.response || status === 502 || status === 503 || status === 504) {
      response = await adminRequest(api.get('/api/cms/invitations', adminOptions()));
    } else {
      throw error;
    }
  }

  const { data } = response;
  if (!Array.isArray(data?.invitations)) throw new Error('Không đọc được danh sách thiệp mời.');
  const serverInvitations = data.invitations.map((item) => ({ ...item, syncedToDb: true }));
  const serverIds = new Set(serverInvitations.map((item) => String(item?.id)));

  // Upload any local invitations that have not yet been persisted to Neon (e.g. created while offline/before deploy)
  const unsyncedLocal = state.invitations.filter(
    (item) => item?.id && item.syncedToDb !== true && !serverIds.has(String(item.id))
  );
  const uploadedLocal = [];
  if (unsyncedLocal.length > 0) {
    const normalizedUnsynced = unsyncedLocal.map(normalizeInvitationRecord);
    const uploadResults = await Promise.allSettled(
      normalizedUnsynced.map((item) =>
        adminRequest(api.post('/api/cms/invitations', item, adminOptions()))
      )
    );
    normalizedUnsynced.forEach((item, idx) => {
      const result = uploadResults[idx];
      const saved = result.status === 'fulfilled' && result.value?.data?.persistent === true;
      uploadedLocal.push({ ...item, ...(saved ? result.value.data.invitation : {}), syncedToDb: saved });
    });
  }

  const mergedMap = new Map();
  for (const rawItem of [...uploadedLocal, ...serverInvitations]) {
    if (rawItem?.id) {
      mergedMap.set(String(rawItem.id), normalizeInvitationRecord(rawItem));
    }
  }
  const invitations = Array.from(mergedMap.values()).sort(
    (a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0)
  );
  acceptInvitations(invitations);
  return invitations;
}

let rsvpRead = 0;
export async function syncRsvpConfirmations() {
  const read = ++rsvpRead;
  const { data } = await adminRequest(api.get('/api/rsvp', adminOptions()));
  if (data?.persistent !== true || !Array.isArray(data.recentGuests)) {
    throw new Error('Không đọc được danh sách xác nhận tham dự.');
  }
  if (read === rsvpRead) setState({ rsvps: data.recentGuests });
}

export async function syncCmsFromServer(force = false) {
  const results = await Promise.allSettled([
    syncCmsSettings(force),
    syncInvitations(force),
    syncRsvpConfirmations(),
  ]);
  const failure = results.find(({ status }) => status === 'rejected');
  if (failure) throw failure.reason;
  return results[0].value;
}

export async function saveCmsSettings(settings, revision) {
  let response;
  try {
    response = await adminRequest(api.put('/api/cms/settings', { settings, revision }, adminOptions()));
  } catch (error) {
    const status = error?.response?.status;
    const isTransient = !error?.response || status === 502 || status === 503 || status === 504;
    if (!isTransient) throw error;
    response = await adminRequest(api.put('/api/cms/settings', { settings, revision }, adminOptions()));
  }
  const saved = acceptSettings(response.data);
  lastSettingsSync = Date.now();
  return saved;
}

export function resetCmsSettings(revision) {
  return saveCmsSettings(buildDefaultCmsSettings(), revision);
}

export function getLegacyCmsSettings() {
  const legacy = loadLocalJson(LEGACY_SETTINGS_KEY, null);
  return legacy?.updatedAt ? deepMergeSettings(defaults, legacy) : null;
}

const SS_VERIFIED_INVITATIONS_KEY = 'wedding_verified_guest_links_v3';

function buildGuestVerificationKey({ side = 'bride', guestName = '', inviterName = '', lang = 'vi', songId = '', inviteId = '' }) {
  const cleanSide = side === 'groom' ? 'groom' : 'bride';
  const cleanGuest = String(guestName || '').trim().toLowerCase();
  const cleanInviter = String(inviterName || '').trim().toLowerCase();
  const cleanLang = lang === 'zh' ? 'zh' : lang === 'en' ? 'en' : 'vi';
  const cleanSong = String(songId || '').trim().toLowerCase();
  return JSON.stringify([cleanSide, cleanGuest, cleanInviter, cleanLang, cleanSong, inviteId]);
}

export function getCachedVerifiedInvitation(params) {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SS_VERIFIED_INVITATIONS_KEY);
    const result = raw ? JSON.parse(raw)?.[buildGuestVerificationKey(params)] : null;
    return result?.valid === true ? result : null;
  } catch {
    return null;
  }
}

function setCachedVerifiedInvitation(params, result) {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.sessionStorage.getItem(SS_VERIFIED_INVITATIONS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    const key = buildGuestVerificationKey(params);
    if (result.valid) {
      map[key] = result;
    } else {
      delete map[key];
    }
    window.sessionStorage.setItem(SS_VERIFIED_INVITATIONS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export async function verifyGuestInvitation({
  side = 'bride',
  guestName = '',
  inviterName = '',
  lang = 'vi',
  songId = '',
  inviteId = '',
}, { recordView = false } = {}) {
  const queryParams = {
    side: side === 'groom' ? 'groom' : 'bride',
    guest: String(guestName || '').trim(),
    inviter: String(inviterName || '').trim(),
    lang: lang === 'zh' ? 'zh' : lang === 'en' ? 'en' : 'vi',
    music: String(songId || '').trim().toLowerCase(),
    ...(inviteId ? { inviteId } : {}),
  };

  let res;
  try {
    const url = '/api/cms/verify-invitation';
    res = recordView && !isPreviewIframe && !readAdminSession()
      ? await api.post(url, {}, { params: queryParams })
      : await api.get(url, { params: queryParams });
  } catch (error) {
    const status = error?.response?.status;
    if (!error?.response || status === 502 || status === 503 || status === 504) {
      res = await api.get('/api/cms/verify-invitation', { params: queryParams });
    } else {
      throw error;
    }
  }

  const details = res?.data?.invitation;
  const valid = res?.data?.valid === true;
  const invitation = valid && typeof details?.guestName === 'string' &&
    typeof details.inviter === 'string' && ['vi', 'en', 'zh'].includes(details.lang) &&
    typeof details.songId === 'string'
    ? {
        guestName: details.guestName.trim(),
        inviter: details.inviter.trim(),
        lang: details.lang,
        songId: details.songId.trim().toLowerCase(),
      }
    : null;
  const result = {
    valid,
    id: typeof res?.data?.id === 'string' ? res.data.id.trim() : '',
    guestName: typeof res?.data?.guestName === 'string' ? res.data.guestName.trim() : '',
    invitation,
  };
  setCachedVerifiedInvitation({ side, guestName, inviterName, lang, songId, inviteId }, result);
  return result;
}

const pendingInvitationSaves = new Map();

export function recordCreatedInvitation(item) {
  const id = String(item.id || '').trim() || `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const pending = pendingInvitationSaves.get(id);
  if (pending) return pending;

  const save = queueInvitationOperation(() => persistCreatedInvitation(item, id))
    .finally(() => pendingInvitationSaves.delete(id));
  pendingInvitationSaves.set(id, save);
  return save;
}

async function persistCreatedInvitation(item, id) {
  const existing = state.invitations.find((invitation) => invitation.id === id);
  if (existing?.syncedToDb === true) return existing;

  const now = new Date();
  const record = existing || {
    id,
    side: item.side === 'groom' ? 'groom' : 'bride',
    guestName: String(item.guestName || '').trim(),
    inviter: String(item.inviter || '').trim(),
    lang: item.lang || 'vi',
    langLabel: item.langLabel || 'Tiếng Việt',
    langFlag: item.langFlag || '🇻🇳',
    songId: item.songId || 'young-and-beautiful',
    songTitle: item.songTitle || 'Young and Beautiful',
    songArtist: item.songArtist || 'Lana Del Rey',
    url: String(item.url || '').trim(),
    createdAt: now.toISOString(),
    createdDisplay: formatViDateTime(now),
    syncedToDb: false,
  };

  if (!existing) {
    acceptInvitations([record, ...state.invitations].slice(0, 5000));
  }

  let savedToDb = false;
  let res = null;
  try {
    try {
      res = await adminRequest(api.post('/api/cms/invitations', record, adminOptions()));
    } catch (error) {
      const status = error?.response?.status;
      if (!error?.response || status === 502 || status === 503 || status === 504) {
        res = await adminRequest(api.post('/api/cms/invitations', record, adminOptions()));
      } else {
        throw error;
      }
    }
    savedToDb = res?.data?.persistent === true;
  } catch {
    savedToDb = false;
  }

  if (!savedToDb) return { ...record, syncedToDb: false };

  const saved = normalizeInvitationRecord({ ...record, ...res.data.invitation, syncedToDb: true });
  acceptInvitations(state.invitations.map((invitation) => invitation.id === id ? saved : invitation));
  return saved;
}

export function deleteSelectedInvitations(side, ids, adminPin = '') {
  return queueInvitationOperation(async () => {
    const selected = new Set(ids.map(String));
    const extra = adminPin ? { 'X-Admin-Pin': String(adminPin).trim() } : undefined;
    const { data } = await adminRequest(api.post(
      '/api/cms/invitations/delete', { side, ids: [...selected] }, adminOptions(undefined, extra)
    ));
    if (data?.success !== true || data.persistent !== true) {
      throw new Error('Máy chủ chưa xác nhận xóa thiệp.');
    }
    acceptInvitations(state.invitations.filter((item) => item.side !== side || !selected.has(String(item.id))));
    return data;
  });
}

export function updateCreatedInvitation(id, side, details) {
  return queueInvitationOperation(async () => {
    const key = String(id);
    const existing = state.invitations.find((item) => String(item.id) === key && item.side === side);
    if (existing?.syncedToDb === false) {
      const saved = await persistCreatedInvitation(existing, key);
      if (!saved.syncedToDb) throw new Error('Chưa đồng bộ được thiệp để chỉnh sửa.');
    }
    const { data } = await adminRequest(api.put(
      `/api/cms/invitations/${encodeURIComponent(key)}`, { ...details, side }, adminOptions()
    ));
    const saved = data?.invitation;
    if (data?.success !== true || data.persistent !== true || String(saved?.id) !== key || saved.side !== side) {
      throw new Error('Máy chủ chưa xác nhận thay đổi thiệp.');
    }
    const invitation = normalizeInvitationRecord({ ...existing, ...saved, syncedToDb: true });
    acceptInvitations(state.invitations.map((item) => String(item.id) === key && item.side === side ? invitation : item));
    return invitation;
  });
}

export function clearCreatedInvitations(side = '', adminPin = '') {
  return queueInvitationOperation(async () => {
    const extra = adminPin ? { 'X-Admin-Pin': String(adminPin).trim() } : undefined;
    await adminRequest(api.delete('/api/cms/invitations', adminOptions(side ? { side } : {}, extra)));
    acceptInvitations(side ? state.invitations.filter((item) => item.side !== side) : []);
  });
}

export async function importRsvpConfirmations() {
  const legacyRsvps = loadLocalJson(LS_RSVPS_KEY, []);
  const rsvps = Array.isArray(legacyRsvps) ? legacyRsvps : [];
  const { data } = await adminRequest(api.post('/api/rsvp/import', { rsvps }, adminOptions()));
  if (data?.success !== true) throw new Error('Không cập nhật được xác nhận tham dự.');
  await syncRsvpConfirmations();
  return data;
}

export async function retryRsvpDelivery() {
  const { data } = await adminRequest(api.post('/api/rsvp/retry', {}, adminOptions()));
  if (data?.success !== true) throw new Error('Không gửi lại được xác nhận tham dự.');
  await syncRsvpConfirmations();
  return data;
}

export async function deleteRsvpConfirmation(id, adminPin = '') {
  const extra = adminPin ? { 'X-Admin-Pin': String(adminPin).trim() } : undefined;
  const { data } = await adminRequest(
    api.delete(`/api/rsvp/${encodeURIComponent(id)}`, adminOptions(undefined, extra))
  );
  if (data?.success !== true) throw new Error('Không xóa được xác nhận tham dự.');
  rsvpRead += 1;
  setState({ rsvps: state.rsvps.filter((row) => String(row.id) !== String(id)) });
}

export async function updateRsvpMealAllocation(id, payload = {}) {
  const { data } = await adminRequest(
    api.post('/api/rsvp/meal', { id: String(id), ...payload }, adminOptions())
  );
  if (data?.success !== true || !data?.rsvp?.id) {
    throw new Error(data?.message || 'Chưa lưu được điều chỉnh phần đồ ăn.');
  }
  rsvpRead += 1;
  const updated = data.rsvp;
  setState({
    rsvps: state.rsvps.map((row) =>
      String(row.id) === String(updated.id) ? { ...row, ...updated } : row
    ),
  });
  return updated;
}

export async function clearRsvpConfirmations(invitationType = '', adminPin = '', ids = null) {
  const extra = adminPin ? { 'X-Admin-Pin': String(adminPin).trim() } : undefined;
  let data;
  if (Array.isArray(ids) && ids.length > 0) {
    const res = await adminRequest(
      api.post(
        '/api/rsvp/delete',
        { ids, invitationType: invitationType || undefined },
        adminOptions(undefined, extra)
      )
    );
    data = res.data;
  } else {
    const res = await adminRequest(
      api.delete('/api/rsvp', adminOptions(invitationType ? { invitationType } : {}, extra))
    );
    data = res.data;
  }
  if (data?.success !== true) throw new Error('Không xóa được danh sách xác nhận tham dự.');
  rsvpRead += 1;
  if (Array.isArray(ids) && ids.length > 0) {
    const idSet = new Set(ids.map((item) => String(item)));
    setState({ rsvps: state.rsvps.filter((row) => !idSet.has(String(row.id))) });
  } else {
    setState({
      rsvps: invitationType ? state.rsvps.filter((row) => row.invitationType !== invitationType) : [],
    });
  }
}

export async function trackSiteVisit(pageKey = 'bride') {
  // Never count visits from a browser logged in as Admin or inside Admin preview iframe
  if (isPreviewIframe || readAdminSession()) {
    return { counted: false, skippedAdmin: true };
  }
  const cleanKey = pageKey === 'groom' ? 'groom' : 'bride';
  const storageKey = `wedding_site_visit_v1:${cleanKey}`;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage?.getItem(storageKey)) {
      return { counted: false, alreadyCountedInSession: true };
    }
  } catch {
    // ignore storage errors
  }

  const markSessionCounted = (data) => {
    if (data?.counted) {
      try {
        window.sessionStorage?.setItem(storageKey, '1');
      } catch {
        // ignore storage errors
      }
    }
    return data || { counted: false };
  };

  try {
    const { data } = await api.post('/api/cms/track-visit', { pageKey: cleanKey });
    return markSessionCounted(data);
  } catch (error) {
    const status = error?.response?.status;
    if (!error?.response || status === 502 || status === 503 || status === 504) {
      try {
        const { data } = await api.post('/api/cms/track-visit', { pageKey: cleanKey });
        return markSessionCounted(data);
      } catch {
        return { counted: false };
      }
    }
    return { counted: false };
  }
}

export async function fetchSiteVisits() {
  const { data } = await adminRequest(api.get('/api/cms/visits', adminOptions()));
  return (
    data?.visits || {
      bride: { viewCount: 0, lastViewedAt: null },
      groom: { viewCount: 0, lastViewedAt: null },
      total: 0,
    }
  );
}

export function useCmsStore() {
  useEffect(() => {
    if (isPreviewIframe) return;
    const refresh = (force = false) => {
      if (!document.hidden) void syncCmsSettings(force).catch(() => {});
    };
    const onVisibility = () => refresh(true);
    const onPageShow = (event) => {
      if (event.persisted) refresh(true);
    };
    refresh();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
