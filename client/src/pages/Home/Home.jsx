import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { MapPin, Phone, Volume2 } from 'lucide-react';
import WeddingEnvelope from '../../components/WeddingEnvelope/WeddingEnvelope';
import {
  NAMES_CREST_DELAY_MS,
  openingRevealDeadlineMs,
  shouldRevealNames,
} from '../../components/WeddingEnvelope/openingTiming';
import WeddingHero from '../../components/WeddingHero/WeddingHero';
import weddingConfig from '../../config/weddingConfig';
import { useAudio } from '../../context/AudioContext';
import { useLanguage } from '../../context/LanguageContext';
import useInvitationParams, { VerifiedGuestNameContext } from '../../hooks/useInvitationParams';
import {
  getCachedVerifiedInvitation,
  trackSiteVisit,
  verifyGuestInvitation,
} from '../../store/cmsStore';
import { replaceInvitationDetails, validateInvitationSearch } from '../../utils/invitationCodec';
import NotFound from '../NotFound/NotFound';
import './Home.css';

const InvitationSections = React.lazy(() => import('./InvitationSections'));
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
    side,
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

  const canonicalSearchRef = useRef(null);
  const verificationRequestRef = useRef(null);
  useEffect(() => {
    if (isUpdatingLink) {
      canonicalSearchRef.current = updatedSearch;
      navigate({ pathname, search: updatedSearch, hash }, { replace: true, state: locationState });
    }
  }, [isUpdatingLink, pathname, updatedSearch, hash, locationState, navigate]);

  useEffect(() => {
    if (!requiresGuestDbVerification) return undefined;

    let cancelled = false;
    const acceptVerification = (result) => {
      if (!cancelled) setVerification({ params: verificationParams, result });
    };

    // Reuse the request across React StrictMode effect replays. A URL rewrite
    // following verification is still the same visit.
    if (verificationRequestRef.current?.params !== verificationParams) {
      const recordView = canonicalSearchRef.current !== search;
      canonicalSearchRef.current = null;
      verificationRequestRef.current = {
        params: verificationParams,
        promise: verifyGuestInvitation(verificationParams, { recordView }),
      };
    }
    verificationRequestRef.current.promise
      .then(acceptVerification)
      .catch(() => acceptVerification(getCachedVerifiedInvitation(verificationParams) || { valid: false }));

    return () => {
      cancelled = true;
    };
  }, [requiresGuestDbVerification, verificationParams, search]);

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

  // The mounted envelope and hero report when their actual images have decoded.
  const [heroCardReady, setHeroCardReady] = useState(() => Boolean(isPreviewEmbed));
  const [veilLayersReady, setVeilLayersReady] = useState(() => Boolean(isPreviewEmbed));
  const handleHeroReady = useCallback(() => setHeroCardReady(true), []);
  const handleLayersReadyChange = useCallback((ready) => setVeilLayersReady(Boolean(ready)), []);

  useEffect(() => {
    if (isPreviewEmbed || heroCardReady) return undefined;
    const fallback = window.setTimeout(() => setHeroCardReady(true), 7000);
    return () => window.clearTimeout(fallback);
  }, [isPreviewEmbed, heroCardReady]);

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
    if (!locked && openedByGuest.current && !destination) {
      document.getElementById('wedding-title')?.focus({ preventScroll: true });
      openedByGuest.current = false;
    }
  }, [destination, locked]);

  const [dbWaitTimedOut, setDbWaitTimedOut] = useState(false);
  useEffect(() => {
    if (isPreviewEmbed || hydrationSettled) return undefined;
    const timer = window.setTimeout(() => setDbWaitTimedOut(true), 3500);
    return () => window.clearTimeout(timer);
  }, [isPreviewEmbed, hydrationSettled]);

  const cmsDataReady = isPreviewEmbed || hydrationSettled || hasCachedDbSettings || dbWaitTimedOut;
  const badgeReady = guestDbState === 'valid' && cmsDataReady;
  const invitationReady = isPreviewEmbed || (heroCardReady && cmsDataReady);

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
              onLayersReadyChange={handleLayersReadyChange}
            />
          )}
        </WeddingHero>
      </div>

      {phase !== 'sealed' && (
        <React.Suspense fallback={null}>
          <InvitationSections
            visible={!locked && belowFoldMounted}
            destination={destination}
            isPreviewEmbed={isPreviewEmbed}
            guideMounted={scrollGuideState.mounted}
            rsvpKey={JSON.stringify([side, inviteId, guestName, inviterName, isPreviewEmbed])}
          />
        </React.Suspense>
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
