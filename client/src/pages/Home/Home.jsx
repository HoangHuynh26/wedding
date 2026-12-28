import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { MapPin, Phone, Volume2 } from 'lucide-react';
import Contact from '../../components/Contact/Contact';
import Countdown from '../../components/Countdown/Countdown';
import countdownPlaqueUrl from '../../components/Countdown/countdown-plaque.webp';
import CursorEffect from '../../components/CursorEffect/CursorEffect';
import Footer from '../../components/Footer/Footer';
import FormalInvitation from '../../components/FormalInvitation/FormalInvitation';
import Gallery from '../../components/Gallery/Gallery';
import LoveStory from '../../components/LoveStory/LoveStory';
import MobileQuickActions from '../../components/MobileQuickActions/MobileQuickActions';
import MusicButton from '../../components/MusicButton/MusicButton';
import RSVP from '../../components/RSVP/RSVP';
import ScratchReveal from '../../components/ScratchReveal/ScratchReveal';
import Venue from '../../components/Venue/Venue';
import WeddingEnvelope from '../../components/WeddingEnvelope/WeddingEnvelope';
import {
  NAMES_CREST_DELAY_MS,
  openingRevealDeadlineMs,
  shouldRevealNames,
} from '../../components/WeddingEnvelope/openingTiming';
import WeddingHero from '../../components/WeddingHero/WeddingHero';
import WeddingSchedule from '../../components/WeddingSchedule/WeddingSchedule';
import { schedulePaper, scheduleVelvet } from '../../components/WeddingSchedule/scheduleCurtains';
import weddingConfig from '../../config/weddingConfig';
import { useAudio } from '../../context/AudioContext';
import { useLanguage } from '../../context/LanguageContext';
import useInvitationParams, { VerifiedGuestNameContext } from '../../hooks/useInvitationParams';
import {
  DEFAULT_MEDIA_SLOTS,
  getCachedVerifiedInvitation,
  trackGuestInvitationView,
  trackSiteVisit,
  verifyGuestInvitation,
} from '../../store/cmsStore';
import { replaceInvitationDetails, validateInvitationSearch } from '../../utils/invitationCodec';
import { albumPhotoSrcSet, fullWeddingPhotoUrl } from '../../utils/weddingPhotos';
import NotFound from '../NotFound/NotFound';
import './Home.css';

const motionPreference = '(prefers-reduced-motion: reduce)';

function isTouchPhoneOrIpad() {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isTouchUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
  return Boolean(isTouchUa || isIpadOs || (isCoarsePointer && window.innerWidth <= 1366));
}
const sectionIds = new Set([
  'hero',
  'countdown',
  'scratch-photo',
  'venue',
  'schedule',
  'transportation',
  'invitation',
  'gallery',
  'story',
  'rsvp',
  'contact',
  'footer',
]);

export default function WeddingExperience() {
  const { pathname, search, hash, state: locationState } = useLocation();
  const navigate = useNavigate();
  const { playOpeningAudio, getOpeningPlayback } = useAudio();
  const {
    t,
    themeConfig,
    media,
    galleryPhotos,
    side,
    sectionVisibility,
    effectivePlaylist,
    hydrationSettled,
    hasCachedDbSettings,
  } = useLanguage();
  const {
    guestName,
    inviterName,
    songId,
    lang: urlLang,
    inviteId,
  } = useInvitationParams();
  const activeTheme = themeConfig || weddingConfig.theme;
  const themeStyle = {
    '--wedding-ivory': activeTheme.ivory,
    '--wedding-champagne': activeTheme.champagne,
    '--wedding-pearl': activeTheme.pearl,
    '--wedding-navy': activeTheme.navy,
    '--wedding-gold': activeTheme.gold,
    '--wedding-slate': activeTheme.slate,
  };
  const isPreviewEmbed =
    typeof window !== 'undefined' &&
    window.self !== window.top &&
    new URLSearchParams(search).get('preview') === '1';
  const isPersonalizedLink = !isPreviewEmbed && Boolean(guestName || inviterName || inviteId);
  const currentPlaylist = effectivePlaylist?.length ? effectivePlaylist : weddingConfig.playlist;
  // Issued links can contain older songs. The database verifies their stored details.
  const queryValidation = validateInvitationSearch(search, isPersonalizedLink ? [] : currentPlaylist);
  const isWaitingForCustomSongHydration =
    !queryValidation.isValid &&
    !hydrationSettled &&
    ['music', 'song', 'track'].includes(String(queryValidation.invalidKey || '').toLowerCase());
  const isQueryValid = queryValidation.isValid || isWaitingForCustomSongHydration;
  const fragment = hash.slice(1);
  const pathSegments = pathname.replace(/^\/|\/$/g, '').split('/');
  const lastSegment = pathSegments[pathSegments.length - 1] || '';
  const destination = sectionIds.has(fragment)
    ? fragment
    : (lastSegment === 'rsvp' || lastSegment === 'story' || lastSegment === 'invitation'
        ? lastSegment
        : '');

  const requiresGuestDbVerification = isQueryValid && isPersonalizedLink;

  const verificationParams = useMemo(
    () => ({ side, guestName, inviterName, lang: urlLang, songId, inviteId }),
    [side, guestName, inviterName, urlLang, songId, inviteId]
  );
  const [verification, setVerification] = useState(null);
  const verifiedInvitation = requiresGuestDbVerification && verification?.params === verificationParams
    ? verification.result : null;
  const currentDetails = verifiedInvitation?.invitation;
  const detailsChanged = currentDetails && (
    currentDetails.guestName !== guestName || currentDetails.inviter !== inviterName ||
    currentDetails.lang !== urlLang || currentDetails.songId !== songId
  );
  const updatedSearch = detailsChanged ? replaceInvitationDetails(search, currentDetails) : search;
  const isUpdatingLink = updatedSearch !== search;
  let guestDbState = 'valid';
  if (requiresGuestDbVerification) {
    if (!verifiedInvitation || isUpdatingLink) guestDbState = 'checking';
    else guestDbState = verifiedInvitation.valid ? 'valid' : 'invalid';
  }

  useEffect(() => {
    if (isUpdatingLink) {
      navigate({ pathname, search: updatedSearch, hash }, { replace: true, state: locationState });
    }
  }, [isUpdatingLink, pathname, updatedSearch, hash, locationState, navigate]);

  useEffect(() => {
    if (!requiresGuestDbVerification) return undefined;

    let cancelled = false;
    const acceptVerification = (result) => {
      if (!cancelled) setVerification({ params: verificationParams, result });
    };

    verifyGuestInvitation(verificationParams)
      .then(acceptVerification)
      .catch(() => acceptVerification(getCachedVerifiedInvitation(verificationParams) || { valid: false }));

    return () => {
      cancelled = true;
    };
  }, [requiresGuestDbVerification, verificationParams]);

  // Count guest view once per visit for personalized invitations (never counts Admin or preview iframe).
  // Fires immediately upon first DB verification pass (even if URL params are being canonicalized).
  const trackedViewKeyRef = useRef('');
  const isVerifiedPersonalizedCard = requiresGuestDbVerification
    ? verifiedInvitation?.valid === true
    : guestDbState === 'valid';
  const resolvedInviteIdForView = String(inviteId || verifiedInvitation?.id || '').trim();
  const resolvedGuestNameForView = String(
    currentDetails?.guestName || verifiedInvitation?.guestName || guestName || ''
  ).trim();
  useEffect(() => {
    if (isPreviewEmbed || !isQueryValid || !requiresGuestDbVerification || !isVerifiedPersonalizedCard) return;
    if (!resolvedInviteIdForView && !resolvedGuestNameForView) return;
    const viewKey = `${side}|${resolvedInviteIdForView || resolvedGuestNameForView}`;
    if (trackedViewKeyRef.current === viewKey) return;
    trackedViewKeyRef.current = viewKey;
    void trackGuestInvitationView({
      side,
      inviteId: resolvedInviteIdForView,
      guestName: resolvedGuestNameForView,
    });
  }, [
    isPreviewEmbed,
    isQueryValid,
    requiresGuestDbVerification,
    isVerifiedPersonalizedCard,
    side,
    resolvedInviteIdForView,
    resolvedGuestNameForView,
  ]);

  // Count site visits ONLY for non-personalized public links (/ default & /chu-re),
  // strictly excluding personalized invitations, Admin sessions, and preview iframes.
  const trackedSiteVisitRef = useRef('');
  useEffect(() => {
    if (isPreviewEmbed || !isQueryValid || isPersonalizedLink) return;
    const visitKey = side === 'groom' ? 'groom' : 'bride';
    if (trackedSiteVisitRef.current === visitKey) return;
    trackedSiteVisitRef.current = visitKey;
    void trackSiteVisit(visitKey);
  }, [isPreviewEmbed, isQueryValid, isPersonalizedLink, side]);

  const [phase, setPhase] = useState(() => (destination || isPreviewEmbed ? 'open' : 'sealed'));
  const [belowFoldMounted, setBelowFoldMounted] = useState(() =>
    Boolean(destination || isPreviewEmbed)
  );
  const openedByGuest = useRef(false);
  const locked = isQueryValid && phase !== 'open';
  const previewGoalYRef = useRef(null);
  const previewRafRef = useRef(0);

  // Live Admin Studio Scroll-Sync & Envelope Toggle Bridge (?preview=1 inside Admin iframe)
  useEffect(() => {
    if (!isPreviewEmbed) return undefined;

    const stepScroll = () => {
      const goal = previewGoalYRef.current;
      if (typeof goal !== 'number') {
        previewRafRef.current = 0;
        return;
      }
      const current = window.scrollY || window.pageYOffset || 0;
      const diff = goal - current;
      if (Math.abs(diff) < 1.2) {
        window.scrollTo({ top: goal, behavior: 'instant' });
        previewGoalYRef.current = null;
        previewRafRef.current = 0;
        return;
      }
      window.scrollTo({ top: current + diff * 0.24, behavior: 'instant' });
      previewRafRef.current = window.requestAnimationFrame(stepScroll);
    };

    const handleMessage = (event) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'WEDDING_CMS_PREVIEW_ENVELOPE') {
        if (data.sealed) {
          openedByGuest.current = false;
          previewGoalYRef.current = null;
          window.scrollTo({ top: 0, behavior: 'instant' });
          setPhase('sealed');
        } else {
          setBelowFoldMounted(true);
          setPhase('open');
        }
        return;
      }

      if (data.type === 'WEDDING_CMS_SYNC_SCROLL') {
        setBelowFoldMounted(true);
        setPhase((prev) => (prev === 'sealed' ? 'open' : prev));

        const sectionId = data.sectionId || 'hero';
        const progress = Math.max(0, Math.min(1, Number(data.progress) || 0));

        const computeAndDrive = () => {
          const el = document.getElementById(sectionId);
          if (!el) return;
          const vh = window.innerHeight || 600;
          const stickyEl = document.querySelector('[data-sticky-countdown]');
          const stickyH = stickyEl ? Math.max(46, Math.ceil(stickyEl.offsetHeight)) : 50;
          const topOffset =
            sectionId === 'hero' || sectionId === 'countdown'
              ? 0
              : sectionId === 'schedule'
                ? Math.max(12, stickyH - 12)
                : stickyH;
          const rect = el.getBoundingClientRect();
          const sectionTop = Math.max(0, rect.top + (window.scrollY || 0) - topOffset);
          const visibleBudget = Math.max(180, vh - topOffset - 20);
          const scrollableSpan = Math.max(0, el.offsetHeight - visibleBudget);
          const maxDocScroll = Math.max(
            0,
            document.documentElement.scrollHeight - vh
          );
          const targetY = Math.min(
            maxDocScroll,
            Math.max(0, sectionTop + scrollableSpan * progress)
          );
          previewGoalYRef.current = targetY;
          if (!previewRafRef.current) {
            previewRafRef.current = window.requestAnimationFrame(stepScroll);
          }
        };

        window.requestAnimationFrame(computeAndDrive);
      }
    };

    window.addEventListener('message', handleMessage);
    try {
      window.parent.postMessage({ type: 'WEDDING_PREVIEW_READY' }, window.location.origin);
    } catch {
      // ignore
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      if (previewRafRef.current) {
        window.cancelAnimationFrame(previewRafRef.current);
        previewRafRef.current = 0;
      }
    };
  }, [isPreviewEmbed]);

  useEffect(() => {
    if (!locked) return undefined;

    const { style: rootStyle } = document.documentElement;
    const { style: bodyStyle } = document.body;
    const rootOverflow = rootStyle.overflow;
    const bodyOverflow = bodyStyle.overflow;
    window.scrollTo({ top: 0, behavior: 'instant' });
    rootStyle.overflow = 'hidden';
    bodyStyle.overflow = 'hidden';

    return () => {
      rootStyle.overflow = rootOverflow;
      bodyStyle.overflow = bodyOverflow;
    };
  }, [locked]);

  // Preload & GPU-decode the silk curtain, bow, hero card, web fonts, and ALL core invitation sections
  // IMMEDIATELY on mount (while sealed) and hold strong Image references so iOS Safari / Zalo WKWebView
  // never evicts decoded textures and never lets a fast tap open a half-loaded card.
  const preloadedImagesRef = useRef(new Map());
  const [heroCardReady, setHeroCardReady] = useState(() => Boolean(isPreviewEmbed));
  const [veilLayersReady, setVeilLayersReady] = useState(() => Boolean(isPreviewEmbed));
  const [coreAssetsReady, setCoreAssetsReady] = useState(() => Boolean(isPreviewEmbed));
  const [assetProgress, setAssetProgress] = useState(() => (isPreviewEmbed ? 100 : 10));

  const handleHeroReady = useCallback(() => setHeroCardReady(true), []);
  const handleLayersReadyChange = useCallback((ready) => setVeilLayersReady(Boolean(ready)), []);

  useEffect(() => {
    if (isPreviewEmbed || heroCardReady) return undefined;
    const fallback = window.setTimeout(() => setHeroCardReady(true), 7000);
    return () => window.clearTimeout(fallback);
  }, [isPreviewEmbed, heroCardReady]);

  useEffect(() => {
    if (isPreviewEmbed) {
      setCoreAssetsReady(true);
      setAssetProgress(100);
      return undefined;
    }

    let cancelled = false;
    const cache = preloadedImagesRef.current;

    const preloadAndDecode = (src, srcSet = '', timeoutMs = 7000) => {
      if (!src) return Promise.resolve();
      const cacheKey = srcSet ? `${src}|${srcSet}` : src;
      const existing = cache.get(cacheKey);
      if (existing) return existing.promise;

      const img = new Image();
      img.decoding = 'async';

      const promise = new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve();
        };
        const timer = window.setTimeout(finish, timeoutMs);

        const onLoaded = () => {
          if (typeof img.decode === 'function' && img.naturalWidth > 0) {
            img.decode().then(finish, finish);
          } else {
            finish();
          }
        };

        img.onload = onLoaded;
        img.onerror = finish;
        if (srcSet) img.srcset = srcSet;
        img.src = src;

        if (img.complete && img.naturalWidth > 0) {
          onLoaded();
        }
      });

      cache.set(cacheKey, { img, promise });
      return promise;
    };

    const isWideAspect =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(min-aspect-ratio: 105/100)').matches;
    const isTabletAspect =
      typeof window !== 'undefined' &&
      !isWideAspect &&
      window.matchMedia?.('(min-aspect-ratio: 62/100)').matches;
    const isWideViewport =
      typeof window !== 'undefined' && window.innerWidth >= 768;

    const activeHeroSrc = isWideAspect
      ? media?.hero_card_bg_wide?.src || '/mauve-theme/embossed-rose-card-wide.webp?v=6'
      : isTabletAspect
        ? media?.hero_card_bg_tablet?.src || '/mauve-theme/embossed-rose-card-tablet.webp?v=6'
        : media?.hero_card_bg?.src || '/mauve-theme/embossed-rose-card.webp?v=7';

    const activePocketSrc = isWideAspect
      ? media?.envelope_pocket_wide?.src || '/mauve-theme/petal-envelope-wide.webp?v=4'
      : media?.envelope_pocket?.src || '/mauve-theme/petal-envelope.webp?v=4';

    const activeFlapSrc = isWideAspect
      ? media?.envelope_flap_wide?.src || '/mauve-theme/petal-flap-top-wide.webp?v=4'
      : media?.envelope_flap?.src || '/mauve-theme/petal-flap-top.webp?v=4';

    const activeFooterSrc = isWideViewport
      ? media?.footer_velvet_wide?.src || '/mauve-theme/footer-velvet-wide.webp'
      : media?.footer_velvet_mobile?.src || '/mauve-theme/footer-velvet-mobile.webp';

    const sourceGallery = Array.isArray(galleryPhotos) ? galleryPhotos : weddingConfig.gallery || [];
    const initialSlides = sourceGallery
      .slice(0, 3)
      .filter((p) => p && p.src)
      .map((p) => ({
        src: fullWeddingPhotoUrl(p.src),
        srcSet: albumPhotoSrcSet(p.src) || '',
      }));

    const assetSpecs = [
      { src: activePocketSrc },
      { src: activeFlapSrc },
      { src: media?.wax_seal?.src || '/mauve-theme/wax-seal-hh.webp?v=4' },
      { src: media?.mother_of_pearl_bg?.src || '/mauve-theme/mother-of-pearl.webp' },
      { src: '/mauve-theme/silk-organza-bow.webp?v=4' },
      { src: activeHeroSrc },
      { src: countdownPlaqueUrl },
      { src: '/mauve-theme/curtain-wall-tile.webp' },
      { src: media?.formal_photo?.src || weddingConfig.formalPhoto || '/photos/tuan-0992.webp' },
      { src: media?.couple_photo?.src || weddingConfig.couplePhoto || '/photos/tuan-1515.webp' },
      { src: media?.jeweled_frame?.src || DEFAULT_MEDIA_SLOTS.jeweled_frame.src },
      { src: '/mauve-theme/mother-of-pearl-jeweled.webp' },
      { src: media?.schedule_paper?.src || schedulePaper },
      { src: media?.schedule_velvet?.src || scheduleVelvet },
      { src: activeFooterSrc },
      ...initialSlides,
    ];

    const fontsTask =
      typeof document !== 'undefined' && document.fonts?.ready
        ? Promise.race([
            document.fonts.ready.catch(() => {}),
            new Promise((r) => window.setTimeout(r, 4000)),
          ])
        : Promise.resolve();

    const hasPendingAsset = assetSpecs.some(({ src, srcSet }) => {
      if (!src) return false;
      const key = srcSet ? `${src}|${srcSet}` : src;
      return !cache.has(key);
    });
    if (hasPendingAsset) {
      setCoreAssetsReady(false);
    }

    const totalTasks = assetSpecs.length + 1;
    let completedTasks = 0;
    const bumpProgress = () => {
      completedTasks += 1;
      if (!cancelled) {
        setAssetProgress(Math.round((completedTasks / totalTasks) * 100));
      }
    };

    const allPromises = [
      ...assetSpecs.map(({ src, srcSet }) => preloadAndDecode(src, srcSet).then(bumpProgress)),
      fontsTask.then(bumpProgress),
    ];

    const masterTimeout = window.setTimeout(() => {
      if (!cancelled) {
        setCoreAssetsReady(true);
        setAssetProgress(100);
      }
    }, 8500);

    Promise.allSettled(allPromises).then(() => {
      window.clearTimeout(masterTimeout);
      if (!cancelled) {
        setCoreAssetsReady(true);
        setAssetProgress(100);
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(masterTimeout);
    };
  }, [isPreviewEmbed, media, galleryPhotos]);

  useEffect(() => {
    const reducedMotion = phase === 'opening-still';
    if (phase !== 'opening' && !reducedMotion) return undefined;

    const preference = window.matchMedia(motionPreference);
    const startedAt = performance.now();
    let rafId = 0;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(watchdog);
      setPhase('open');
    };

    const revealWhenReady = (now) => {
      if (shouldRevealNames({
        elapsedMs: now - startedAt,
        reducedMotion,
        playback: getOpeningPlayback(),
      })) {
        finish();
      }
    };

    const checkSync = (now) => {
      revealWhenReady(now);
      if (!finished) rafId = window.requestAnimationFrame(checkSync);
    };

    const onMotionChange = (event) => {
      if (event.matches) finish();
    };
    const onResume = () => {
      if (!document.hidden && !finished) revealWhenReady(performance.now());
    };

    // In-app browsers may pause animation frames while the visual transition is running.
    const watchdog = window.setTimeout(finish, openingRevealDeadlineMs(reducedMotion));
    rafId = window.requestAnimationFrame(checkSync);
    preference.addEventListener?.('change', onMotionChange);
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('pageshow', onResume);
    return () => {
      finished = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(watchdog);
      preference.removeEventListener?.('change', onMotionChange);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('pageshow', onResume);
    };
  }, [phase, getOpeningPlayback]);

  // Mount the lower sections after the name transition to keep its frames clear.
  useEffect(() => {
    if (phase !== 'open') return undefined;
    if (destination || belowFoldMounted) {
      setBelowFoldMounted(true);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setBelowFoldMounted(true);
    }, NAMES_CREST_DELAY_MS + 320);
    return () => window.clearTimeout(timer);
  }, [phase, destination, belowFoldMounted]);

  useEffect(() => {
    if (destination && locked) setPhase('open');
  }, [destination, locked]);

  useEffect(() => {
    if (locked) return undefined;

    if (openedByGuest.current && !destination) {
      document.getElementById('wedding-title')?.focus({ preventScroll: true });
      openedByGuest.current = false;
      return undefined;
    }

    if (!destination) return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(destination)?.scrollIntoView();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [destination, locked]);

  const [dbWaitTimedOut, setDbWaitTimedOut] = useState(false);
  useEffect(() => {
    if (isPreviewEmbed || hydrationSettled) return undefined;
    const timer = window.setTimeout(() => setDbWaitTimedOut(true), 3500);
    return () => window.clearTimeout(timer);
  }, [isPreviewEmbed, hydrationSettled]);

  const cmsDataReady = isPreviewEmbed || hydrationSettled || hasCachedDbSettings || dbWaitTimedOut;
  const badgeReady = guestDbState === 'valid' && cmsDataReady;
  const invitationReady = isPreviewEmbed || (coreAssetsReady && heroCardReady && cmsDataReady);
  const combinedLoadProgress = isPreviewEmbed
    ? 100
    : Math.round(
        assetProgress * 0.72 +
          (veilLayersReady ? 12 : 0) +
          (heroCardReady ? 8 : 0) +
          (badgeReady ? 8 : 0)
      );

  const [scrollGuideState, setScrollGuideState] = useState({
    mounted: false,
    visible: false,
    isTouch: false,
  });
  const [guideAnchors, setGuideAnchors] = useState(null);
  const scrollGuideTimersRef = useRef([]);

  const clearScrollGuideTimers = useCallback(() => {
    for (const id of scrollGuideTimersRef.current) {
      window.clearTimeout(id);
    }
    scrollGuideTimersRef.current = [];
  }, []);

  const dismissScrollGuide = useCallback(() => {
    clearScrollGuideTimers();
    setScrollGuideState((prev) => (prev.mounted ? { ...prev, visible: false } : prev));
    const unmountTimer = window.setTimeout(() => {
      setScrollGuideState({ mounted: false, visible: false, isTouch: false });
      setGuideAnchors(null);
    }, 340);
    scrollGuideTimersRef.current.push(unmountTimer);
  }, [clearScrollGuideTimers]);

  const handleViewMoreClick = useCallback(() => {
    if (isPreviewEmbed) return;
    clearScrollGuideTimers();
    const touchDevice = isTouchPhoneOrIpad();
    const showDelay = window.setTimeout(() => {
      setScrollGuideState({ mounted: true, visible: false, isTouch: touchDevice });
      const fadeInTimer = window.setTimeout(() => {
        setScrollGuideState((prev) => (prev.mounted ? { ...prev, visible: true } : prev));
      }, 24);
      scrollGuideTimersRef.current.push(fadeInTimer);
    }, 220);
    scrollGuideTimersRef.current.push(showDelay);
  }, [isPreviewEmbed, clearScrollGuideTimers]);

  useEffect(() => () => clearScrollGuideTimers(), [clearScrollGuideTimers]);

  // Spotlight the real Call, Directions & Audio buttons above the dark overlay while the guide is visible
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    document.body.classList.toggle('scroll-guide-active', scrollGuideState.visible);
    return () => {
      document.body.classList.remove('scroll-guide-active');
    };
  }, [scrollGuideState.visible]);

  // Measure real button coordinates so coach-mark arrows point directly at Call, Directions & Audio
  useEffect(() => {
    if (!scrollGuideState.mounted || typeof window === 'undefined') return undefined;

    const measureAnchors = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const readRect = (id) => {
        const el = document.getElementById(id);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return null;
        return {
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
          cx: r.left + r.width / 2,
          cy: r.top + r.height / 2,
        };
      };
      setGuideAnchors({
        vw,
        vh,
        call: readRect('mobile-call-action-btn'),
        directions: readRect('mobile-directions-action-btn'),
        music: readRect('wedding-music-btn'),
      });
    };

    const raf1 = window.requestAnimationFrame(measureAnchors);
    const t1 = window.setTimeout(measureAnchors, 120);
    const t2 = window.setTimeout(measureAnchors, 320);
    window.addEventListener('resize', measureAnchors);
    window.addEventListener('orientationchange', measureAnchors);

    return () => {
      window.cancelAnimationFrame(raf1);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measureAnchors);
      window.removeEventListener('orientationchange', measureAnchors);
    };
  }, [scrollGuideState.mounted]);

  // Never auto-dismiss or dismiss on tap/click:
  // - On mobile & tablet (touch): ONLY dismiss when the guest swipes UP
  // - On desktop: ONLY dismiss when the guest scrolls (mouse wheel / trackpad / scroll keys)
  useEffect(() => {
    if (!scrollGuideState.mounted) return undefined;

    let armed = false;
    let touchStartY = null;
    const armTimer = window.setTimeout(() => {
      armed = true;
    }, 520);

    const onTouchStart = (e) => {
      if (!armed) return;
      if (e.touches && e.touches.length > 0) {
        touchStartY = e.touches[0].clientY;
      }
    };

    const onTouchMove = (e) => {
      if (!armed || touchStartY === null) return;
      if (e.touches && e.touches.length > 0) {
        const deltaUp = touchStartY - e.touches[0].clientY;
        if (deltaUp >= 22) {
          touchStartY = null;
          dismissScrollGuide();
        }
      }
    };

    const onTouchEnd = () => {
      touchStartY = null;
    };

    const onWheel = (e) => {
      if (!armed) return;
      if (Math.abs(e.deltaY) >= 4) {
        dismissScrollGuide();
      }
    };

    const onKeyDown = (e) => {
      if (!armed) return;
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Space', ' '].includes(e.key)) {
        dismissScrollGuide();
      }
    };

    const onSpotlightButtonClick = (e) => {
      if (!(e.target instanceof Element)) return;
      if (
        e.target.closest('#mobile-call-action-btn') ||
        e.target.closest('#mobile-directions-action-btn') ||
        e.target.closest('#wedding-music-btn')
      ) {
        dismissScrollGuide();
      }
    };

    document.addEventListener('click', onSpotlightButtonClick, true);
    if (scrollGuideState.isTouch) {
      window.addEventListener('touchstart', onTouchStart, { passive: true });
      window.addEventListener('touchmove', onTouchMove, { passive: true });
      window.addEventListener('touchend', onTouchEnd, { passive: true });
      window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    } else {
      window.addEventListener('wheel', onWheel, { passive: true });
      window.addEventListener('keydown', onKeyDown);
    }

    return () => {
      window.clearTimeout(armTimer);
      document.removeEventListener('click', onSpotlightButtonClick, true);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [scrollGuideState.mounted, scrollGuideState.isTouch, dismissScrollGuide]);

  function openInvitation() {
    if (
      phase !== 'sealed' ||
      openedByGuest.current ||
      guestDbState !== 'valid' ||
      !badgeReady ||
      !invitationReady ||
      !veilLayersReady
    ) {
      return;
    }
    openedByGuest.current = true;
    const reducedMotion = window.matchMedia(motionPreference).matches;
    playOpeningAudio({ reducedMotion });
    setPhase(reducedMotion ? 'opening-still' : 'opening');
  }

  if (!isQueryValid || guestDbState === 'invalid') {
    return <NotFound invalidGuestInvitation={isQueryValid && guestDbState === 'invalid'} />;
  }

  // Only hold unsealed deep-links (e.g. #rsvp / #invitation) for Neon DB hydration / guest verification;
  // when sealed, mount the preloaded envelope immediately on Frame 0 so reloads never jerk or flash
  if (
    !locked &&
    !isPreviewEmbed &&
    (guestDbState === 'checking' || (!hydrationSettled && !hasCachedDbSettings && !dbWaitTimedOut))
  ) {
    return (
      <main className="wedding-home">
        <div className="wedding-front" style={{ ...themeStyle, minHeight: '100svh', background: activeTheme.ivory || '#E8E1E8' }} />
      </main>
    );
  }

  const invitation = (
    <main className="wedding-home">
      <div className="wedding-front" style={themeStyle}>
        <WeddingHero
          phase={phase}
          showScrollCue={belowFoldMounted}
          onHeroReady={handleHeroReady}
          onViewMore={handleViewMoreClick}
        >
          {locked && (
            <WeddingEnvelope
              phase={phase === 'opening-still' ? 'sealed' : phase}
              onOpen={openInvitation}
              badgeReady={badgeReady}
              invitationReady={invitationReady}
              loadProgress={combinedLoadProgress}
              onLayersReadyChange={handleLayersReadyChange}
            />
          )}
        </WeddingHero>
      </div>

      {!locked && belowFoldMounted && (
        <>
          {!isPreviewEmbed && <CursorEffect />}
          <MusicButton />
          <MobileQuickActions forceVisible={scrollGuideState.mounted} />

          {/* Step 5A: Twilight Dusty Slate-Lavender Countdown Band (Images 9–11) */}
          {sectionVisibility?.countdown !== false && <Countdown />}

          {/* Formal Family Invitation (Nhà Gái / Nhà Trai / Kính Mời) directly below Countdown */}
          {sectionVisibility?.invitation !== false && <FormalInvitation />}

          {/* Step 5B: Mother-of-Pearl Interactive Scratch-to-Reveal Couple Portrait (Images 9–11) */}
          {sectionVisibility?.scratch !== false && <ScratchReveal />}

          {/* Wedding schedule with scroll-linked velvet curtains */}
          {sectionVisibility?.schedule !== false && <WeddingSchedule />}

          {/* Step 6: Pale Mauve-Lilac Location & Directions Section + Villa Etching + Double-Border CTA (Image 12) */}
          {sectionVisibility?.venue !== false && <Venue />}

          {/* Wedding Album, RSVP & Footer (harmonized in Mauve Couture Palette) */}
          {sectionVisibility?.gallery !== false && <Gallery />}
          {sectionVisibility?.rsvp !== false && <RSVP key={JSON.stringify([side, inviteId, guestName, inviterName, isPreviewEmbed])} />}
          {sectionVisibility?.footer !== false && <Footer />}
        </>
      )}

      {scrollGuideState.mounted &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={`scroll-guide-overlay ${scrollGuideState.visible ? 'scroll-guide-visible' : ''}`}
            role="status"
            aria-live="polite"
          >
            <div className="scroll-guide-content">
              <div className="scroll-guide-visual" aria-hidden="true">
                {scrollGuideState.isTouch ? (
                  <>
                    <svg
                      className="scroll-guide-chevrons"
                      viewBox="0 0 36 32"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        className="scroll-guide-chev-top"
                        d="M9 17 L18 8 L27 17"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        className="scroll-guide-chev-bot"
                        d="M9 26 L18 17 L27 26"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <div className="scroll-guide-touch-track">
                      <span className="scroll-guide-touch-trail" />
                      <span className="scroll-guide-touch-dot" />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="scroll-guide-mouse">
                      <span className="scroll-guide-mouse-wheel" />
                    </div>
                    <svg
                      className="scroll-guide-chevrons scroll-guide-chevrons-down"
                      viewBox="0 0 36 32"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        className="scroll-guide-chev-down-top"
                        d="M9 6 L18 15 L27 6"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        className="scroll-guide-chev-down-bot"
                        d="M9 15 L18 24 L27 15"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </>
                )}
              </div>

              <p className="scroll-guide-title">
                {scrollGuideState.isTouch
                  ? t.hero?.swipeUpTitle || 'Vuốt lên'
                  : t.hero?.scrollDownTitle || 'Cuộn xuống'}
              </p>
              <p className="scroll-guide-subtitle">
                {scrollGuideState.isTouch
                  ? t.hero?.swipeUpHint || 'Vuốt lên để xem tiếp nội dung thiệp'
                  : t.hero?.scrollDownHint || 'Cuộn xuống để xem tiếp nội dung thiệp'}
              </p>
            </div>

            {/* Coach-mark callouts pointing directly at Call, Directions & Audio buttons */}
            {guideAnchors && (
              <div className="scroll-guide-callouts" aria-hidden="true">
                {guideAnchors.vw >= 768 ? [
                  [guideAnchors.call, Phone, t.quickActions?.guideCallHint || 'Gọi điện / Zalo'],
                  [guideAnchors.directions, MapPin, t.quickActions?.guideDirectionsHint || 'Bản đồ chỉ đường'],
                  [guideAnchors.music, Volume2, t.quickActions?.guideAudioHint || 'Bật / Tắt âm thanh'],
                ].map(([anchor, Icon, label]) => anchor && (
                  <React.Fragment key={label}>
                    <span
                      className="scroll-guide-stem scroll-guide-stem-horizontal"
                      style={{
                        right: `${Math.round(guideAnchors.vw - anchor.left + 10)}px`,
                        bottom: `${Math.round(guideAnchors.vh - anchor.cy)}px`,
                        width: '22px',
                      }}
                    />
                    <div
                      className="scroll-guide-badge scroll-guide-badge-side"
                      style={{
                        right: `${Math.round(guideAnchors.vw - anchor.left + 36)}px`,
                        bottom: `${Math.round(guideAnchors.vh - anchor.cy)}px`,
                      }}
                    >
                      <Icon size={13} />
                      <span>{label}</span>
                    </div>
                  </React.Fragment>
                )) : (
                  <>
                    {guideAnchors.call && (
                      <>
                        <span
                          className="scroll-guide-stem scroll-guide-stem-vertical"
                          style={{
                            left: `${Math.round(guideAnchors.call.cx)}px`,
                            bottom: `${Math.round(guideAnchors.vh - guideAnchors.call.top + 10)}px`,
                            height: '76px',
                          }}
                        />
                        <div
                          className="scroll-guide-badge"
                          style={{
                            left: `${Math.max(10, Math.round(guideAnchors.call.left))}px`,
                            bottom: `${Math.round(guideAnchors.vh - guideAnchors.call.top + 88)}px`,
                          }}
                        >
                          <Phone size={13} />
                          <span>{t.quickActions?.guideCallHint || 'Gọi điện / Zalo'}</span>
                        </div>
                      </>
                    )}

                    {guideAnchors.directions && (
                      <>
                        <span
                          className="scroll-guide-stem scroll-guide-stem-vertical"
                          style={{
                            left: `${Math.round(guideAnchors.directions.cx)}px`,
                            bottom: `${Math.round(guideAnchors.vh - guideAnchors.directions.top + 10)}px`,
                            height: '18px',
                          }}
                        />
                        <div
                          className="scroll-guide-badge"
                          style={{
                            left: `${Math.max(
                              Math.round((guideAnchors.call?.cx || 54) + 22),
                              Math.min(
                                Math.round(guideAnchors.directions.cx - 64),
                                Math.round((guideAnchors.music?.cx || guideAnchors.vw - 34) - 165)
                              )
                            )}px`,
                            bottom: `${Math.round(guideAnchors.vh - guideAnchors.directions.top + 30)}px`,
                          }}
                        >
                          <MapPin size={13} />
                          <span>{t.quickActions?.guideDirectionsHint || 'Bản đồ chỉ đường'}</span>
                        </div>
                      </>
                    )}

                    {guideAnchors.music && (
                      <>
                        <span
                          className="scroll-guide-stem scroll-guide-stem-vertical"
                          style={{
                            left: `${Math.round(guideAnchors.music.cx)}px`,
                            bottom: `${Math.round(guideAnchors.vh - guideAnchors.music.top + 10)}px`,
                            height: '76px',
                          }}
                        />
                        <div
                          className="scroll-guide-badge"
                          style={{
                            right: '10px',
                            bottom: `${Math.round(guideAnchors.vh - guideAnchors.music.top + 88)}px`,
                          }}
                        >
                          <Volume2 size={13} />
                          <span>{t.quickActions?.guideAudioHint || 'Bật / Tắt âm thanh'}</span>
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>,
          document.body
        )}
    </main>
  );

  return (
    <VerifiedGuestNameContext.Provider value={verifiedInvitation?.guestName || ''}>
      {invitation}
    </VerifiedGuestNameContext.Provider>
  );
}
