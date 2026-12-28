import React, { useEffect } from 'react';
import Countdown from '../../components/Countdown/Countdown';
import CursorEffect from '../../components/CursorEffect/CursorEffect';
import Footer from '../../components/Footer/Footer';
import FormalInvitation from '../../components/FormalInvitation/FormalInvitation';
import Gallery from '../../components/Gallery/Gallery';
import MobileQuickActions from '../../components/MobileQuickActions/MobileQuickActions';
import MusicButton from '../../components/MusicButton/MusicButton';
import RSVP from '../../components/RSVP/RSVP';
import ScratchReveal from '../../components/ScratchReveal/ScratchReveal';
import Venue from '../../components/Venue/Venue';
import WeddingSchedule from '../../components/WeddingSchedule/WeddingSchedule';
import countdownPlaqueUrl from '../../components/Countdown/countdown-plaque.webp';
import weddingConfig from '../../config/weddingConfig';
import { useLanguage } from '../../context/LanguageContext';

export default function InvitationSections({ visible, destination, isPreviewEmbed, guideMounted, rsvpKey }) {
  const { sectionVisibility, media } = useLanguage();
  const formalPhoto = media?.formal_photo?.src || weddingConfig.formalPhoto || '/photos/tuan-0992.webp';

  // Warm the first scroll during the opening animation, without mounting the album or RSVP yet.
  useEffect(() => {
    if (visible) return;
    const sources = [
      sectionVisibility?.countdown !== false && countdownPlaqueUrl,
      sectionVisibility?.invitation !== false && formalPhoto,
    ];
    for (const src of sources.filter(Boolean)) {
      const image = new Image();
      image.fetchPriority = 'low';
      image.src = src;
    }
  }, [visible, formalPhoto, sectionVisibility]);

  useEffect(() => {
    if (!visible || !destination) return;
    const frame = requestAnimationFrame(() => document.getElementById(destination)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [visible, destination]);

  if (!visible) return null;
  return (
    <>
      {!isPreviewEmbed && <CursorEffect />}
      <MusicButton />
      <MobileQuickActions forceVisible={guideMounted} />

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
      {sectionVisibility?.rsvp !== false && <RSVP key={rsvpKey} />}
      {sectionVisibility?.footer !== false && <Footer />}
    </>
  );
}
