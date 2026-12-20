import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { DEFAULT_MEDIA_SLOTS } from '../../store/cmsStore';
import { DIAMOND_FRAME_URI } from '../../assets/diamondFrameData';
import weddingConfig from '../../config/weddingConfig';
import styles from './ScratchReveal.module.css';

// High-resolution Retina WebP portraits (1467x2200) retain crisp detail through the oval crop & zoom with fast loading.
const CAMEO_COUPLE_SLIDES = [
  { src: weddingConfig.couplePhoto, pos: '48% 8%', zoom: 1.0 },
  { src: '/photos/tuan-0389.webp', pos: '50% 18%', zoom: 1.04 },
  { src: '/photos/tuan-9751.webp', pos: '50% 14%', zoom: 1.0 },
  { src: '/photos/tuan-1196.webp', pos: '48% 54%', zoom: 1.22 },
  { src: '/photos/tuan-0269.webp', pos: '50% 34%', zoom: 1.18 },
  { src: '/photos/tuan-2031.webp', pos: '50% 36%', zoom: 1.2 },
  { src: '/photos/tuan-2135.webp', pos: '50% 16%', zoom: 1.02 },
  { src: '/photos/tuan-1157.webp', pos: '50% 34%', zoom: 1.18 },
  { src: '/photos/tuan-0992.webp', pos: '49% 40%', zoom: 1.16 },
  { src: '/photos/tuan-0923.webp', pos: '50% 36%', zoom: 1.18 },
  { src: '/photos/tuan-0974.webp', pos: '50% 36%', zoom: 1.18 },
  { src: '/photos/tuan-0876.webp', pos: '50% 18%', zoom: 1.14 },
  { src: '/photos/tuan-1202.webp', pos: '46% 52%', zoom: 1.22 },
  { src: '/photos/tuan-1235.webp', pos: '50% 38%', zoom: 1.22 },
  { src: '/photos/tuan-1341.webp', pos: '50% 38%', zoom: 1.16 },
  { src: '/photos/tuan-1369.webp', pos: '51% 38%', zoom: 1.22 },
  { src: '/photos/tuan-1423.webp', pos: '50% 14%', zoom: 1.02 },
  { src: '/photos/tuan-0998.webp', pos: '50% 34%', zoom: 1.22 },
  { src: '/photos/tuan-0150.webp', pos: '51% 46%', zoom: 1.24 },
  { src: '/photos/tuan-0229.webp', pos: '48% 52%', zoom: 1.2 },
  { src: '/photos/tuan-0058.webp', pos: '48% 36%', zoom: 1.14 },
  { src: '/photos/tuan-0375.webp', pos: '48% 46%', zoom: 1.24 },
  { src: '/photos/tuan-0558.webp', pos: '50% 38%', zoom: 1.18 },
  { src: '/photos/tuan-0620.webp', pos: '46% 50%', zoom: 1.2 },
  { src: '/photos/tuan-0654.webp', pos: '50% 38%', zoom: 1.2 },
  { src: '/photos/tuan-2015.webp', pos: '50% 36%', zoom: 1.2 },
  { src: '/photos/tuan-2109.webp', pos: '49% 34%', zoom: 1.18 },
  { src: '/photos/tuan-2171.webp', pos: '51% 42%', zoom: 1.22 },
  { src: '/photos/tuan-9792.webp', pos: '50% 28%', zoom: 1.14 },
];

function shuffleOrder(total, avoidFirst) {
  const arr = Array.from({ length: total }, (_, i) => i).filter((i) => i !== avoidFirst);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return avoidFirst !== undefined ? [avoidFirst, ...arr] : arr;
}

/**
 * Step 5B — Photorealistic Jeweled Mother-of-Pearl Interactive Scratch-to-Reveal (Images 9, 10, 11)
 * Real 3D faceted crystal rhinestones & luminous pearls inlaid in iridescent mother-of-pearl,
 * framing a royal diamond-and-pearl oval cameo locket that plays a 4-second randomized couple video-slideshow once revealed.
 */
export default function ScratchReveal() {
  const { t, bride, groom, isGroomSide, media, galleryPhotos } = useLanguage();
  const cameoSlides = React.useMemo(() => {
    const primarySrc = media?.couple_photo?.src || weddingConfig.couplePhoto || '/photos/tuan-1515.webp';
    const primaryPos = media?.couple_photo?.position || '48% 8%';
    if (Array.isArray(galleryPhotos)) {
      const fromDbGallery = galleryPhotos
        .filter((p) => p && p.src && p.inCameo !== false && p.src !== primarySrc)
        .map((p) => ({
          src: p.src,
          pos: p.cameoPosition || p.position || '50% 34%',
          zoom: Number(p.cameoZoom) || 1.16,
        }));
      return [{ src: primarySrc, pos: primaryPos, zoom: 1.0 }, ...fromDbGallery];
    }
    return [{ src: primarySrc, pos: primaryPos, zoom: 1.0 }, ...CAMEO_COUPLE_SLIDES.slice(1)];
  }, [media?.couple_photo?.src, media?.couple_photo?.position, galleryPhotos]);

  const sectionRef = useRef(null);
  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef(null);
  const strokeCountRef = useRef(0);
  const [hasScratched, setHasScratched] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  const [isInView, setIsInView] = useState(false);

  const [activeSlide, setActiveSlide] = useState(() => ({ ...cameoSlides[0], key: 0 }));
  const [prevSlide, setPrevSlide] = useState(null);

  useEffect(() => {
    if (!isRevealed && cameoSlides[0]) {
      setActiveSlide((prev) => ({ ...cameoSlides[0], key: prev.key + 1 }));
    }
  }, [cameoSlides, isRevealed]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsInView(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      ([entry]) => setIsInView(Boolean(entry?.isIntersecting)),
      { rootMargin: '160px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!isRevealed || cameoSlides.length < 2) return undefined;

    let current = { ...cameoSlides[0], key: 0 };
    let order = shuffleOrder(cameoSlides.length, 0).slice(1);
    let timer;
    let cancelled = false;

    function scheduleSlide() {
      if (!order.length) {
        order = shuffleOrder(cameoSlides.length);
      }
      const next = cameoSlides[order.shift()];
      if (!next) return;
      const image = new Image();
      // Keep the current portrait visible while the next original is arriving.
      const ready = new Promise((resolve) => {
        image.onload = () => resolve(true);
        image.onerror = () => resolve(false);
        image.src = next.src;
      });

      timer = window.setTimeout(async () => {
        const loaded = await ready;
        if (cancelled) return;
        if (loaded) {
          setPrevSlide(current);
          current = { ...next, key: current.key + 1 };
          setActiveSlide(current);
        }
        scheduleSlide();
      }, 4000);
    }

    scheduleSlide();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isRevealed, cameoSlides]);

  const paintFoil = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(180, Math.round(rect.width));
    const h = Math.max(230, Math.round(rect.height));

    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';

    // Metallic dusty-mauve pearlescent scratch-off foil base
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#DACDD7');
    grad.addColorStop(0.28, '#E9E0E7');
    grad.addColorStop(0.54, '#CBBCC8');
    grad.addColorStop(0.82, '#DDD1DA');
    grad.addColorStop(1, '#BEB0BC');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Soft pearl sheen highlight across center-top
    const sheen = ctx.createRadialGradient(w * 0.36, h * 0.28, 6, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    sheen.addColorStop(0, 'rgba(255, 250, 254, 0.54)');
    sheen.addColorStop(0.5, 'rgba(235, 224, 232, 0.12)');
    sheen.addColorStop(1, 'rgba(126, 110, 126, 0.22)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);

    // Subtle fine metallic foil micro-grain
    for (let i = 0; i < 420; i++) {
      const gx = (i * 73) % w;
      const gy = (i * 137) % h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(90,76,92,0.08)';
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }, []);

  useEffect(() => {
    if (!isRevealed) {
      paintFoil();
    }
  }, [paintFoil, isRevealed]);

  const checkRevealProgress = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const { width, height } = canvas;
    if (!width || !height) return;

    const imageData = ctx.getImageData(0, 0, width, height).data;
    const rx = width / 2;
    const ry = height / 2;
    const step = 6;
    let cleared = 0;
    let totalInsideOval = 0;

    // Sample strictly inside the visible oval so the 4 clipped rectangle corners never skew progress
    for (let y = 0; y < height; y += step) {
      const ny = (y - ry) / ry;
      const ny2 = ny * ny;
      for (let x = 0; x < width; x += step) {
        const nx = (x - rx) / rx;
        if (nx * nx + ny2 <= 0.94) {
          totalInsideOval += 1;
          const alphaIdx = (y * width + x) * 4 + 3;
          if (imageData[alphaIdx] < 90) {
            cleared += 1;
          }
        }
      }
    }

    // Require scratching almost the entire oval (~82%) before smoothly clearing the final edge slivers
    if (totalInsideOval > 0 && cleared / totalInsideOval >= 0.82) {
      setIsRevealed(true);
    }
  }, []);

  const getLocalPoint = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const scratchAt = (pt) => {
    const canvas = canvasRef.current;
    if (!canvas || !pt) return;
    const ctx = canvas.getContext('2d');
    const radius = Math.max(17, canvas.getBoundingClientRect().width * 0.11);

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = radius * 2;
    ctx.strokeStyle = 'rgba(0, 0, 0, 1)';
    ctx.fillStyle = 'rgba(0, 0, 0, 1)';

    if (lastPointRef.current) {
      ctx.beginPath();
      ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    lastPointRef.current = pt;
    strokeCountRef.current += 1;
    if (strokeCountRef.current % 10 === 0) {
      checkRevealProgress();
    }
  };

  const handlePointerDown = (e) => {
    if (isRevealed) return;
    if (!hasScratched) setHasScratched(true);
    isDrawingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pt = getLocalPoint(e);
    lastPointRef.current = null;
    scratchAt(pt);
  };

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current || isRevealed) return;
    const pt = getLocalPoint(e);
    scratchAt(pt);
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    checkRevealProgress();
  };

  return (
    <section
      ref={sectionRef}
      className={styles.scratchSection}
      id="scratch-photo"
      data-inview={isInView}
      aria-label={t.scratch?.revealedCaption || 'Scratch to reveal couple photo'}
    >
      {/* Full-bleed seamless iridescent Mother-of-Pearl backdrop */}
      <img
        src={media?.mother_of_pearl_bg?.src || '/mauve-theme/mother-of-pearl.webp'}
        alt=""
        className={styles.nacreBg}
        loading="eager"
        decoding="async"
      />
      <div className={styles.nacreOverlay} aria-hidden="true" />

      {/* Photorealistic 3D Hand-Set Crystal Rhinestone & Pearl Frame directly on the main Mother-of-Pearl background */}
      <div className={styles.jeweledStage}>
        <img
          src={
            (media?.jeweled_frame?.src || DEFAULT_MEDIA_SLOTS.jeweled_frame.src).startsWith(
              '/mauve-theme/diamond-station-frame.webp'
            )
              ? DIAMOND_FRAME_URI
              : media?.jeweled_frame?.src || DIAMOND_FRAME_URI
          }
          onError={(e) => {
            if (e.currentTarget.src !== DIAMOND_FRAME_URI) {
              e.currentTarget.src = DIAMOND_FRAME_URI;
            }
          }}
          alt=""
          className={styles.jeweledFrameImg}
          loading="eager"
          decoding="async"
        />

        {/* Highlights sit on the lit facets of the larger stones. */}
        <span className={`${styles.crystalGlint} ${styles.glint1}`} aria-hidden="true" />
        <span className={`${styles.crystalGlint} ${styles.glint2}`} aria-hidden="true" />
        <span className={`${styles.crystalGlint} ${styles.topRightGlint}`} aria-hidden="true" />
        <span className={`${styles.crystalGlint} ${styles.glint3}`} aria-hidden="true" />
        <span className={`${styles.crystalGlint} ${styles.glint4}`} aria-hidden="true" />
        <span className={`${styles.crystalGlint} ${styles.bottomLeftGlint}`} aria-hidden="true" />
        <span className={`${styles.crystalGlint} ${styles.glint5}`} aria-hidden="true" />
        <span className={`${styles.crystalGlint} ${styles.glint6}`} aria-hidden="true" />

        {/* Sculpted 3D Double-Bezel Oval Cameo Medallion */}
        <div className={`${styles.ovalOuterRing} ${isRevealed ? styles.ovalRevealed : ''}`}>
          <div className={styles.ovalInnerFrame}>
            {/* Outgoing slide for seamless 1.15s cross-fade */}
            {isRevealed && prevSlide && (
              <img
                key={`prev-${prevSlide.key}`}
                src={prevSlide.src}
                alt=""
                aria-hidden="true"
                className={`${styles.couplePortrait} ${styles.couplePortraitPrev}`}
                style={{
                  objectPosition: prevSlide.pos,
                  '--cameo-zoom': prevSlide.zoom,
                }}
                draggable={false}
              />
            )}

            {/* Active couple portrait with calibrated face-centering & video-like breathing motion */}
            <img
              key={`active-${activeSlide.key}`}
              src={activeSlide.src}
              loading={isRevealed ? 'eager' : 'lazy'}
              decoding="async"
              alt={isGroomSide ? `${groom.name} & ${bride.name}` : `${bride.name} & ${groom.name}`}
              className={`${styles.couplePortrait} ${
                isRevealed ? styles.couplePortraitActive : styles.couplePortraitStatic
              }`}
              style={{
                objectPosition: activeSlide.pos,
                '--cameo-zoom': activeSlide.zoom,
              }}
              draggable={false}
            />

            {/* Recessed cameo glass edge shadow for authentic physical depth */}
            <div className={styles.cameoInnerShadow} aria-hidden="true" />

            {/* Interactive Scratch-Off Mauve Foil Canvas */}
            <canvas
              ref={canvasRef}
              className={`${styles.scratchCanvas} ${isRevealed ? styles.canvasCleared : ''}`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />

            {/* Couture Zig-Zag Foil Scratch Shimmer Trail + Champagne-Gold Pearl Coin + Delicate Prompt */}
            <div
              className={`${styles.swipeHintOverlay} ${(hasScratched || isRevealed) ? styles.swipeHintHidden : ''}`}
              aria-hidden="true"
            >
              <div className={styles.scratchMotionBox}>
                <svg
                  className={styles.scratchZigzagSvg}
                  viewBox="0 0 108 54"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <defs>
                    <linearGradient id="scratch-gold-trail" x1="16" y1="10" x2="92" y2="44" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#fffaf2" stopOpacity="0.95" />
                      <stop offset="48%" stopColor="#ebd8b7" stopOpacity="0.98" />
                      <stop offset="100%" stopColor="#8a7288" stopOpacity="0.88" />
                    </linearGradient>
                  </defs>

                  {/* Soft debossed guide groove on the pearl foil */}
                  <path
                    d="M 22 14 C 44 10, 66 9, 84 12 C 66 21, 42 29, 24 37 C 46 34, 68 33, 86 36"
                    stroke="rgba(88, 72, 92, 0.2)"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M 22 14 C 44 10, 66 9, 84 12 C 66 21, 42 29, 24 37 C 46 34, 68 33, 86 36"
                    stroke="rgba(255, 252, 255, 0.45)"
                    strokeWidth="1.2"
                    strokeDasharray="2.5 4"
                    strokeLinecap="round"
                  />

                  {/* Live animated zig-zag scratch shimmer stroke */}
                  <path
                    className={styles.scratchTrailStroke}
                    pathLength="100"
                    d="M 22 14 C 44 10, 66 9, 84 12 C 66 21, 42 29, 24 37 C 46 34, 68 33, 86 36"
                    stroke="url(#scratch-gold-trail)"
                    strokeWidth="7.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>

                {/* Champagne-gold & pearl coin stylus with starlight diamond glint gliding along the Z-path */}
                <div className={styles.scratchCoinPuck}>
                  <span className={styles.scratchCoinRipple} />
                  <span className={styles.scratchCoinDisc}>
                    <span className={styles.scratchCoinSparkle} />
                  </span>
                </div>
              </div>

              <div className={styles.scratchPromptText}>
                <span className={styles.scratchPromptLine}>
                  {t.scratch?.promptLine1 || 'Cào nhẹ để'}
                </span>
                <span className={styles.scratchPromptLine}>
                  {t.scratch?.promptLine2 || 'mở ảnh cưới'}
                </span>
                <span className={styles.scratchOrnamentRule}>
                  <i />
                  ✦
                  <i />
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
