import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Contact from '../../components/Contact/Contact';
import Countdown from '../../components/Countdown/Countdown';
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
import { NAMES_CREST_DELAY_MS, shouldRevealNames } from '../../components/WeddingEnvelope/openingTiming';
import WeddingHero from '../../components/WeddingHero/WeddingHero';
import WeddingSchedule from '../../components/WeddingSchedule/WeddingSchedule';
import { schedulePaper, scheduleVelvet } from '../../components/WeddingSchedule/scheduleCurtains';
import weddingConfig from '../../config/weddingConfig';
import { useAudio } from '../../context/AudioContext';
import { useLanguage } from '../../context/LanguageContext';
import useInvitationParams from '../../hooks/useInvitationParams';
import {
  isCachedVerifiedInvitation,
  verifyGuestInvitation,
} from '../../store/cmsStore';
import { validateInvitationSearch } from '../../utils/invitationCodec';
import NotFound from '../NotFound/NotFound';
import './Home.css';

const motionPreference = '(prefers-reduced-motion: reduce)';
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
  const { pathname, search, hash } = useLocation();
  const { playOpeningAudio, getOpeningPlayback } = useAudio();
  const { themeConfig, media, side, hydrationSettled, hasCachedDbSettings } = useLanguage();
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
  const isQueryValid = validateInvitationSearch(search, weddingConfig.playlist).isValid;
  const fragment = hash.slice(1);
  const pathSegments = pathname.replace(/^\/|\/$/g, '').split('/');
  const lastSegment = pathSegments[pathSegments.length - 1] || '';
  const destination = sectionIds.has(fragment)
    ? fragment
    : (lastSegment === 'rsvp' || lastSegment === 'story' || lastSegment === 'invitation'
        ? lastSegment
        : '');

  const isPreviewEmbed =
    typeof window !== 'undefined' &&
    window.self !== window.top &&
    new URLSearchParams(search).get('preview') === '1';

  const requiresGuestDbVerification =
    isQueryValid && !isPreviewEmbed && Boolean(guestName || inviterName || inviteId);

  const [guestDbState, setGuestDbState] = useState(() => {
    if (!requiresGuestDbVerification) return 'valid';
    return isCachedVerifiedInvitation({
      side,
      guestName,
      inviterName,
      lang: urlLang,
      songId,
      inviteId,
    })
      ? 'valid'
      : 'checking';
  });

  useEffect(() => {
    if (!requiresGuestDbVerification) {
      setGuestDbState('valid');
      return undefined;
    }

    let cancelled = false;
    const cachedValid = isCachedVerifiedInvitation({
      side,
      guestName,
      inviterName,
      lang: urlLang,
      songId,
      inviteId,
    });
    setGuestDbState(cachedValid ? 'valid' : 'checking');

    verifyGuestInvitation({
      side,
      guestName,
      inviterName,
      lang: urlLang,
      songId,
      inviteId,
    })
      .then((valid) => {
        if (!cancelled) {
          setGuestDbState(valid ? 'valid' : 'invalid');
        }
      })
      .catch(() => {
        if (!cancelled && !cachedValid) {
          setGuestDbState('invalid');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [requiresGuestDbVerification, side, guestName, inviterName, urlLang, songId, inviteId]);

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

  // Preload & decode critical below-the-fold images as soon as the envelope starts opening
  // so every section renders instantly with zero scroll lag or pop-in flash
  useEffect(() => {
    if (phase === 'sealed') return undefined;
    const criticalAssets = [
      media?.formal_photo?.src || weddingConfig.formalPhoto || '/photos/tuan-0992.webp',
      media?.mother_of_pearl_bg?.src || '/mauve-theme/mother-of-pearl.webp',
      media?.jeweled_frame?.src || '/mauve-theme/jeweled-frame-cutout.webp?v=4',
      media?.schedule_paper?.src || schedulePaper,
      media?.schedule_velvet?.src || scheduleVelvet,
      media?.wax_seal?.src || '/mauve-theme/wax-seal-hh.webp',
    ];
    const imgs = criticalAssets.map((src) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
      return img;
    });
    return () => {
      imgs.length = 0;
    };
  }, [phase]);

  useEffect(() => {
    const reducedMotion = phase === 'opening-still';
    if (phase !== 'opening' && !reducedMotion) return undefined;

    const preference = window.matchMedia(motionPreference);
    const startedAt = performance.now();
    let rafId = 0;

    const finish = () => {
      window.cancelAnimationFrame(rafId);
      setPhase('open');
    };

    const checkSync = (now) => {
      if (shouldRevealNames({
        elapsedMs: now - startedAt,
        reducedMotion,
        playback: getOpeningPlayback(),
      })) {
        finish();
        return;
      }
      rafId = window.requestAnimationFrame(checkSync);
    };

    const onMotionChange = (event) => {
      if (event.matches) finish();
    };
    rafId = window.requestAnimationFrame(checkSync);
    preference.addEventListener('change', onMotionChange);
    return () => {
      window.cancelAnimationFrame(rafId);
      preference.removeEventListener('change', onMotionChange);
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

  function openInvitation() {
    if (phase !== 'sealed' || openedByGuest.current || guestDbState !== 'valid') return;
    openedByGuest.current = true;
    const reducedMotion = window.matchMedia(motionPreference).matches;
    playOpeningAudio({ reducedMotion });
    setPhase(reducedMotion ? 'opening-still' : 'opening');
  }

  const [dbWaitTimedOut, setDbWaitTimedOut] = useState(false);
  useEffect(() => {
    if (isPreviewEmbed || hydrationSettled) return undefined;
    const timer = window.setTimeout(() => setDbWaitTimedOut(true), 3500);
    return () => window.clearTimeout(timer);
  }, [isPreviewEmbed, hydrationSettled]);

  if (!isQueryValid || guestDbState === 'invalid') {
    return <NotFound invalidGuestInvitation={isQueryValid && guestDbState === 'invalid'} />;
  }

  const badgeReady =
    guestDbState === 'valid' &&
    (isPreviewEmbed || hydrationSettled || hasCachedDbSettings || dbWaitTimedOut);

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

  return (
    <main className="wedding-home">
      <div className="wedding-front" style={themeStyle}>
        <WeddingHero phase={phase}>
          {locked && (
            <WeddingEnvelope
              phase={phase === 'opening-still' ? 'sealed' : phase}
              onOpen={openInvitation}
              badgeReady={badgeReady}
            />
          )}
        </WeddingHero>
      </div>

      {!locked && belowFoldMounted && (
        <>
          {!isPreviewEmbed && <CursorEffect />}
          <MusicButton />
          <MobileQuickActions />

          {/* Step 5A: Twilight Dusty Slate-Lavender Countdown Band (Images 9–11) */}
          <Countdown />

          {/* Formal Family Invitation (Nhà Gái / Nhà Trai / Kính Mời) directly below Countdown */}
          <FormalInvitation />

          {/* Step 5B: Mother-of-Pearl Interactive Scratch-to-Reveal Couple Portrait (Images 9–11) */}
          <ScratchReveal />

          {/* Wedding schedule with scroll-linked velvet curtains */}
          <WeddingSchedule />

          {/* Step 6: Pale Mauve-Lilac Location & Directions Section + Villa Etching + Double-Border CTA (Image 12) */}
          <Venue />

          {/* Wedding Album, RSVP & Footer (harmonized in Mauve Couture Palette) */}
          <Gallery />
          <RSVP key={JSON.stringify([side, inviteId, guestName, inviterName, isPreviewEmbed])} />
          <Footer />
        </>
      )}
    </main>
  );
}
