import React, { useEffect, useId, useRef } from 'react';
import { PARTING_START_MS, WRAP_CLEAR_MS, partingProgress, smoothProgress } from './openingTiming';
import styles from './WeddingEnvelope.module.css';

// Both sides of the wrap in a 1000 × 1000 folio.
// While closed (p === 0), a single continuous silk sheet renders with zero center seam.
// Once parting begins, left and right panels pull smoothly apart from the center gather.
function clothShapes(elapsed) {
  const p = partingProgress(elapsed);
  const topP = smoothProgress(elapsed, PARTING_START_MS + 390, WRAP_CLEAR_MS - 70);
  const botP = smoothProgress(elapsed, PARTING_START_MS + 470, WRAP_CLEAR_MS);
  const topOverlap = topP < 0.002 ? 1.5 : 0;
  const botOverlap = botP < 0.002 ? 1.5 : 0;

  const tipL = 500 - 560 * p;
  const topL = 500 + topOverlap - 540 * topP;
  const bottomL = 500 + botOverlap - 540 * botP;
  const upperFold = (topL - tipL) * 0.14;
  const lowerFold = (bottomL - tipL) * 0.19;

  const tipR = 1000 - tipL;
  const topR = 1000 - topL;
  const bottomR = 1000 - bottomL;

  const edgeL = `M ${topL} -4 C ${topL} 130 ${tipL + upperFold} 392 ${tipL} 500
                 C ${tipL + lowerFold} 615 ${bottomL} 870 ${bottomL} 1004`;
  const edgeR = `M ${topR} -4 C ${topR} 130 ${tipR - upperFold} 392 ${tipR} 500
                 C ${tipR - lowerFold} 615 ${bottomR} 870 ${bottomR} 1004`;

  return {
    isParting: p > 0.001,
    surfaceL: `${edgeL} H -65 V -4 Z`,
    surfaceR: `${edgeR} H 1065 V -4 Z`,
    turnL: `${edgeL} C ${bottomL - lowerFold * 0.8} 820 ${tipL - 4} 565 ${tipL - 2} 500
            C ${tipL - 3} 430 ${topL - upperFold * 1.6} 140 ${topL} -4 Z`,
    turnR: `${edgeR} C ${bottomR + lowerFold * 0.8} 820 ${tipR + 4} 565 ${tipR + 2} 500
            C ${tipR + 3} 430 ${topR + upperFold * 1.6} 140 ${topR} -4 Z`,
    turnOpacity: Math.min(0.22, p * 0.55),
    drift: (500 - 540 * topP - 500) * 0.78,
  };
}

const tied = clothShapes(0);

export default function OrganzaWrap({
  opening,
  weaveSrc = '/mauve-theme/mother-of-pearl.webp',
  onReady,
}) {
  const rawId = useId();
  // Pure ASCII SVG IDs so iOS Safari / Zalo WKWebView never fail resolving url(#...) when query params exist
  const id = `organza-${rawId.replace(/[^a-zA-Z0-9_-]/g, '') || 'veil'}`;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  const closedSheet = useRef(null);
  const partingGroup = useRef(null);
  const silkPathL = useRef(null);
  const foldsPathL = useRef(null);
  const weavePathL = useRef(null);
  const turnPathL = useRef(null);
  const silkPathR = useRef(null);
  const foldsPathR = useRef(null);
  const weavePathR = useRef(null);
  const turnPathR = useRef(null);
  const patternL = useRef(null);
  const patternR = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let settled = false;
    const done = () => {
      if (cancelled || settled) return;
      settled = true;
      onReadyRef.current?.();
    };

    const img = new Image();
    img.decoding = 'async';
    img.src = weaveSrc;

    const finalize = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(done, done);
      } else {
        done();
      }
    };

    if (img.complete && img.naturalWidth > 0) {
      finalize();
    } else {
      img.onload = finalize;
      img.onerror = done;
    }

    const safetyTimer = window.setTimeout(done, 4500);
    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimer);
    };
  }, [weaveSrc]);

  useEffect(() => {
    const resetClosed = () => {
      if (closedSheet.current) closedSheet.current.setAttribute('opacity', '1');
      if (partingGroup.current) partingGroup.current.setAttribute('opacity', '0');
      const setD = (ref, d) => {
        if (ref.current) ref.current.setAttribute('d', d);
      };
      setD(silkPathL, tied.surfaceL);
      setD(foldsPathL, tied.surfaceL);
      setD(weavePathL, tied.surfaceL);
      setD(turnPathL, tied.turnL);
      setD(silkPathR, tied.surfaceR);
      setD(foldsPathR, tied.surfaceR);
      setD(weavePathR, tied.surfaceR);
      setD(turnPathR, tied.turnR);
      if (turnPathL.current) turnPathL.current.setAttribute('fill-opacity', '0');
      if (turnPathR.current) turnPathR.current.setAttribute('fill-opacity', '0');
      if (patternL.current) patternL.current.setAttribute('patternTransform', 'translate(0 0)');
      if (patternR.current) patternR.current.setAttribute('patternTransform', 'translate(0 0)');
    };

    if (!opening) {
      resetClosed();
      return undefined;
    }

    const start = performance.now();
    let frame = 0;

    function paint(now) {
      if (!silkPathL.current || !silkPathR.current) return;
      const elapsed = now - start;
      const shape = clothShapes(elapsed);

      if (shape.isParting) {
        if (closedSheet.current) closedSheet.current.setAttribute('opacity', '0');
        if (partingGroup.current) partingGroup.current.setAttribute('opacity', '1');

        silkPathL.current.setAttribute('d', shape.surfaceL);
        if (foldsPathL.current) foldsPathL.current.setAttribute('d', shape.surfaceL);
        if (weavePathL.current) weavePathL.current.setAttribute('d', shape.surfaceL);
        if (turnPathL.current) {
          turnPathL.current.setAttribute('d', shape.turnL);
          turnPathL.current.setAttribute('fill-opacity', shape.turnOpacity.toFixed(3));
        }

        silkPathR.current.setAttribute('d', shape.surfaceR);
        if (foldsPathR.current) foldsPathR.current.setAttribute('d', shape.surfaceR);
        if (weavePathR.current) weavePathR.current.setAttribute('d', shape.surfaceR);
        if (turnPathR.current) {
          turnPathR.current.setAttribute('d', shape.turnR);
          turnPathR.current.setAttribute('fill-opacity', shape.turnOpacity.toFixed(3));
        }

        if (patternL.current) {
          patternL.current.setAttribute('patternTransform', `translate(${shape.drift} 0)`);
        }
        if (patternR.current) {
          patternR.current.setAttribute('patternTransform', `translate(${-shape.drift} 0)`);
        }
      }

      if (elapsed < WRAP_CLEAR_MS) frame = requestAnimationFrame(paint);
    }

    const timer = window.setTimeout(() => {
      frame = requestAnimationFrame(paint);
    }, PARTING_START_MS);

    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [opening]);

  return (
    <svg
      className={styles.wrap}
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* Seamless full-width pearlescent silk organza veil when closed (zero center seam) */}
        <linearGradient id={`${id}-silk-full`} x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox">
          <stop offset="0" stopColor="#ece1ea" stopOpacity=".66" />
          <stop offset=".24" stopColor="#e5d7e2" stopOpacity=".46" />
          <stop offset=".5" stopColor="#ccb9c9" stopOpacity=".54" />
          <stop offset=".76" stopColor="#e5d7e2" stopOpacity=".46" />
          <stop offset="1" stopColor="#ece1ea" stopOpacity=".66" />
        </linearGradient>

        {/* Matching left & right half gradients that join seamlessly at x = 500 when parting begins */}
        <linearGradient id={`${id}-silk-l`} x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox">
          <stop offset="0" stopColor="#ece1ea" stopOpacity=".66" />
          <stop offset=".48" stopColor="#e5d7e2" stopOpacity=".46" />
          <stop offset="1" stopColor="#ccb9c9" stopOpacity=".54" />
        </linearGradient>
        <linearGradient id={`${id}-silk-r`} x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox">
          <stop offset="0" stopColor="#ccb9c9" stopOpacity=".54" />
          <stop offset=".52" stopColor="#e5d7e2" stopOpacity=".46" />
          <stop offset="1" stopColor="#ece1ea" stopOpacity=".66" />
        </linearGradient>

        {/* Soft vertical silk organza pleat highlights so the sheer curtain drape reads distinctly on all screens */}
        <linearGradient id={`${id}-folds-full`} x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox">
          <stop offset="0" stopColor="#fbf6fa" stopOpacity=".18" />
          <stop offset=".14" stopColor="#c4b0c0" stopOpacity=".11" />
          <stop offset=".29" stopColor="#fdf8fc" stopOpacity=".22" />
          <stop offset=".43" stopColor="#bfaaba" stopOpacity=".14" />
          <stop offset=".5" stopColor="#f8f0f6" stopOpacity=".18" />
          <stop offset=".57" stopColor="#bfaaba" stopOpacity=".14" />
          <stop offset=".71" stopColor="#fdf8fc" stopOpacity=".22" />
          <stop offset=".86" stopColor="#c4b0c0" stopOpacity=".11" />
          <stop offset="1" stopColor="#fbf6fa" stopOpacity=".18" />
        </linearGradient>
        <linearGradient id={`${id}-folds-l`} x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox">
          <stop offset="0" stopColor="#fbf6fa" stopOpacity=".18" />
          <stop offset=".28" stopColor="#c4b0c0" stopOpacity=".11" />
          <stop offset=".58" stopColor="#fdf8fc" stopOpacity=".22" />
          <stop offset=".86" stopColor="#bfaaba" stopOpacity=".14" />
          <stop offset="1" stopColor="#f8f0f6" stopOpacity=".18" />
        </linearGradient>
        <linearGradient id={`${id}-folds-r`} x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox">
          <stop offset="0" stopColor="#f8f0f6" stopOpacity=".18" />
          <stop offset=".14" stopColor="#bfaaba" stopOpacity=".14" />
          <stop offset=".42" stopColor="#fdf8fc" stopOpacity=".22" />
          <stop offset=".72" stopColor="#c4b0c0" stopOpacity=".11" />
          <stop offset="1" stopColor="#fbf6fa" stopOpacity=".18" />
        </linearGradient>

        <pattern id={`${id}-weave-full`} patternUnits="userSpaceOnUse" width="1000" height="1000">
          <image href={weaveSrc} width="1000" height="1000" preserveAspectRatio="none" opacity=".2" />
        </pattern>
        <pattern ref={patternL} id={`${id}-weave-l`} patternUnits="userSpaceOnUse" width="1000" height="1000">
          <image href={weaveSrc} width="1000" height="1000" preserveAspectRatio="none" opacity=".2" />
        </pattern>
        <pattern ref={patternR} id={`${id}-weave-r`} patternUnits="userSpaceOnUse" width="1000" height="1000">
          <image href={weaveSrc} width="1000" height="1000" preserveAspectRatio="none" opacity=".2" />
        </pattern>
      </defs>

      {/* Single continuous seamless silk sheet while closed — completely eliminates center white line */}
      <g ref={closedSheet} opacity="1">
        <rect x="-65" y="-4" width="1130" height="1008" fill={`url(#${id}-silk-full) rgba(232, 220, 230, 0.52)`} />
        <rect x="-65" y="-4" width="1130" height="1008" fill={`url(#${id}-folds-full)`} />
        <rect x="-65" y="-4" width="1130" height="1008" fill={`url(#${id}-weave-full)`} />
      </g>

      {/* Direct <path> parting panels (no <use> shadow-DOM indirection so WebKit repaints every rAF cleanly) */}
      <g ref={partingGroup} opacity="0">
        <path ref={silkPathL} d={tied.surfaceL} fill={`url(#${id}-silk-l) rgba(232, 220, 230, 0.52)`} />
        <path ref={foldsPathL} d={tied.surfaceL} fill={`url(#${id}-folds-l)`} />
        <path ref={weavePathL} d={tied.surfaceL} fill={`url(#${id}-weave-l)`} />
        <path ref={turnPathL} d={tied.turnL} fill="#f6eaf2" fillOpacity="0" />

        <path ref={silkPathR} d={tied.surfaceR} fill={`url(#${id}-silk-r) rgba(232, 220, 230, 0.52)`} />
        <path ref={foldsPathR} d={tied.surfaceR} fill={`url(#${id}-folds-r)`} />
        <path ref={weavePathR} d={tied.surfaceR} fill={`url(#${id}-weave-r)`} />
        <path ref={turnPathR} d={tied.turnR} fill="#f6eaf2" fillOpacity="0" />
      </g>
    </svg>
  );
}
