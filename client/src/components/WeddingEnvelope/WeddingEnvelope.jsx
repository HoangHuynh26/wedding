import React, { useId } from 'react';
import weddingConfig from '../../config/weddingConfig';
import { useLanguage } from '../../context/LanguageContext';
import useInvitationParams from '../../hooks/useInvitationParams';
import OrganzaBow from './OrganzaBow';
import OrganzaWrap from './OrganzaWrap';
import styles from './WeddingEnvelope.module.css';

// Ethereal rising blink-blink starlight & pearl bokeh motes floating upward from bottom to top
const RISING_SPARKLES = [
  { id: 's1', kind: 'star', left: '12%', size: 15, dur: '6.8s', delay: '-1.2s', blink: '1.6s', drift: '10px' },
  { id: 's2', kind: 'orb', left: '22%', size: 6, dur: '7.4s', delay: '-4.1s', blink: '1.9s', drift: '-12px' },
  { id: 's3', kind: 'star', left: '30%', size: 20, dur: '6.2s', delay: '-2.7s', blink: '1.4s', drift: '14px' },
  { id: 's4', kind: 'orb', left: '38%', size: 7, dur: '8.1s', delay: '-5.8s', blink: '2.1s', drift: '-8px' },
  { id: 's5', kind: 'star', left: '45%', size: 18, dur: '5.8s', delay: '-0.6s', blink: '1.3s', drift: '12px' },
  { id: 's6', kind: 'orb', left: '49%', size: 8, dur: '6.6s', delay: '-3.4s', blink: '1.7s', drift: '-10px' },
  { id: 's7', kind: 'star', left: '53%', size: 22, dur: '6.4s', delay: '-4.9s', blink: '1.5s', drift: '-13px' },
  { id: 's8', kind: 'orb', left: '59%', size: 6, dur: '7.2s', delay: '-1.9s', blink: '1.8s', drift: '11px' },
  { id: 's9', kind: 'star', left: '66%', size: 17, dur: '5.9s', delay: '-3.8s', blink: '1.4s', drift: '-14px' },
  { id: 's10', kind: 'orb', left: '74%', size: 7, dur: '7.8s', delay: '-0.9s', blink: '2.0s', drift: '9px' },
  { id: 's11', kind: 'star', left: '82%', size: 19, dur: '6.5s', delay: '-2.3s', blink: '1.5s', drift: '-11px' },
  { id: 's12', kind: 'orb', left: '90%', size: 5, dur: '7.1s', delay: '-5.1s', blink: '1.7s', drift: '8px' },
  { id: 's13', kind: 'star', left: '18%', size: 13, dur: '7.6s', delay: '-6.2s', blink: '1.8s', drift: '-9px' },
  { id: 's14', kind: 'orb', left: '34%', size: 5, dur: '6.3s', delay: '-1.5s', blink: '1.6s', drift: '10px' },
  { id: 's15', kind: 'star', left: '42%', size: 16, dur: '7.0s', delay: '-4.4s', blink: '1.45s', drift: '-12px' },
  { id: 's16', kind: 'star', left: '57%', size: 15, dur: '5.6s', delay: '-2.9s', blink: '1.35s', drift: '13px' },
  { id: 's17', kind: 'orb', left: '63%', size: 7, dur: '8.3s', delay: '-6.7s', blink: '2.2s', drift: '-9px' },
  { id: 's18', kind: 'star', left: '78%', size: 14, dur: '6.9s', delay: '-5.4s', blink: '1.65s', drift: '12px' },
  { id: 's19', kind: 'orb', left: '47%', size: 5, dur: '5.5s', delay: '-2.1s', blink: '1.3s', drift: '7px' },
  { id: 's20', kind: 'star', left: '51%', size: 14, dur: '7.3s', delay: '-6.0s', blink: '1.55s', drift: '-8px' },
  { id: 's21', kind: 'orb', left: '26%', size: 6, dur: '8.0s', delay: '-3.1s', blink: '1.9s', drift: '11px' },
  { id: 's22', kind: 'star', left: '71%', size: 16, dur: '6.1s', delay: '-0.4s', blink: '1.4s', drift: '-10px' },
];

export default function WeddingEnvelope({
  phase,
  onOpen,
  badgeReady = true,
  invitationReady = true,
  loadProgress = 100,
  onLayersReadyChange,
}) {
  const headingId = useId();
  const { t, media } = useLanguage();
  const { displayGuestName: guestName } = useInvitationParams();
  const pocketImgRef = React.useRef(null);
  const flapImgRef = React.useRef(null);
  const sealImgRef = React.useRef(null);
  const stageRef = React.useRef(null);
  const cursorPillRef = React.useRef(null);
  const pointerRafRef = React.useRef(0);
  const pointerCoordsRef = React.useRef({ x: 0, y: 0, active: false });
  const onLayersReadyRef = React.useRef(onLayersReadyChange);
  onLayersReadyRef.current = onLayersReadyChange;

  const [pocketReady, setPocketReady] = React.useState(false);
  const [flapReady, setFlapReady] = React.useState(false);
  const [sealReady, setSealReady] = React.useState(false);
  const [curtainReady, setCurtainReady] = React.useState(false);
  const [bowReady, setBowReady] = React.useState(false);
  const [mouseInside, setMouseInside] = React.useState(false);

  const decodeImg = React.useCallback((el, markDone) => {
    if (!el) {
      markDone(true);
      return;
    }
    if (typeof el.decode === 'function' && el.naturalWidth > 0) {
      el.decode().then(() => markDone(true), () => markDone(true));
    } else {
      markDone(true);
    }
  }, []);

  React.useLayoutEffect(() => {
    const pEl = pocketImgRef.current;
    const fEl = flapImgRef.current;
    const sEl = sealImgRef.current;
    if (pEl?.complete && pEl.naturalWidth > 0) setPocketReady(true);
    if (fEl?.complete && fEl.naturalWidth > 0) setFlapReady(true);
    if (sEl?.complete && sEl.naturalWidth > 0) setSealReady(true);

    const outerFallback = window.setTimeout(() => {
      setPocketReady(true);
      setFlapReady(true);
      setSealReady(true);
    }, 5000);
    const innerFallback = window.setTimeout(() => {
      setCurtainReady(true);
      setBowReady(true);
    }, 6500);

    return () => {
      window.clearTimeout(outerFallback);
      window.clearTimeout(innerFallback);
    };
  }, []);

  const handlePocketLoad = React.useCallback(
    () => decodeImg(pocketImgRef.current, setPocketReady),
    [decodeImg]
  );
  const handleFlapLoad = React.useCallback(
    () => decodeImg(flapImgRef.current, setFlapReady),
    [decodeImg]
  );
  const handleSealLoad = React.useCallback(
    () => decodeImg(sealImgRef.current, setSealReady),
    [decodeImg]
  );
  const handleCurtainReady = React.useCallback(() => setCurtainReady(true), []);
  const handleBowReady = React.useCallback(() => setBowReady(true), []);

  const envelopeReady = pocketReady && flapReady && sealReady;
  const veilLayersReady = envelopeReady && curtainReady && bowReady;

  React.useEffect(() => {
    onLayersReadyRef.current?.(veilLayersReady);
  }, [veilLayersReady]);

  const sealed = phase === 'sealed';
  const allReadyToOpen = veilLayersReady && badgeReady && invitationReady;
  const canOpen = sealed && allReadyToOpen;
  const weaveSrc = media?.mother_of_pearl_bg?.src || '/mauve-theme/mother-of-pearl.webp';
  const tapLabel = t.envelope?.tapToOpen || weddingConfig.invitation.openLabel;
  const desktopClickLabel = t.envelope?.clickToOpen || 'Bấm vào để mở thiệp';
  const mobileTouchLabel = t.envelope?.touchToOpen || 'Chạm để mở thiệp';
  const loadingLabel = t.envelope?.loadingLabel || 'Đang tải thiệp mời';

  const syncCursorPillPosition = React.useCallback(() => {
    pointerRafRef.current = 0;
    const pill = cursorPillRef.current;
    const stage = stageRef.current;
    if (!pill || !stage || !pointerCoordsRef.current.active) return;

    const rect = stage.getBoundingClientRect();
    const localX = pointerCoordsRef.current.x - rect.left;
    const localY = pointerCoordsRef.current.y - rect.top;
    const pillW = pill.offsetWidth || 180;
    const pillH = pill.offsetHeight || 36;

    const offsetX = localX + pillW + 28 > rect.width ? -(pillW + 14) : 16;
    const offsetY = localY + pillH + 24 > rect.height ? -(pillH + 12) : 18;
    const tx = Math.max(8, Math.min(rect.width - pillW - 8, localX + offsetX));
    const ty = Math.max(8, Math.min(rect.height - pillH - 8, localY + offsetY));

    pill.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
  }, []);

  React.useEffect(() => {
    return () => {
      if (pointerRafRef.current) {
        window.cancelAnimationFrame(pointerRafRef.current);
      }
    };
  }, []);

  const handleStagePointerMove = React.useCallback(
    (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const wasActive = pointerCoordsRef.current.active;
      pointerCoordsRef.current = { x: e.clientX, y: e.clientY, active: true };
      if (!wasActive) {
        syncCursorPillPosition();
        setMouseInside(true);
        return;
      }
      if (!pointerRafRef.current) {
        pointerRafRef.current = window.requestAnimationFrame(syncCursorPillPosition);
      }
    },
    [syncCursorPillPosition]
  );

  const handleStagePointerLeave = React.useCallback((e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    pointerCoordsRef.current.active = false;
    setMouseInside(false);
  }, []);

  return (
    <section
      className={styles.experience}
      data-phase={phase}
      data-envelope-ready={envelopeReady ? 'true' : 'false'}
      data-can-open={canOpen ? 'true' : 'false'}
      aria-labelledby={headingId}
    >
      <div
        ref={stageRef}
        className={styles.folioStage}
        onPointerMove={handleStagePointerMove}
        onPointerLeave={handleStagePointerLeave}
      >
        <div className={styles.silkVeilSystem} aria-hidden="true">
          <OrganzaWrap opening={!sealed} weaveSrc={weaveSrc} onReady={handleCurtainReady} />
          <OrganzaBow opening={!sealed} onReady={handleBowReady} />
        </div>

        {/* LAYER 3: Sculpted 3D Veined Ginkgo-Petal Envelope & Organic Oval Mauve-Taupe HH Wax Seal */}
        <div className={styles.envelopeShell} aria-hidden="true">
          {/* Lower envelope pocket (slides smoothly downward on open) */}
          <div className={styles.paperPocket}>
            <picture className={styles.envelopePicture}>
              <source
                media="(min-aspect-ratio: 105/100)"
                srcSet={media?.envelope_pocket_wide?.src || '/mauve-theme/petal-envelope-wide.webp?v=4'}
              />
              <img
                ref={pocketImgRef}
                src={media?.envelope_pocket?.src || '/mauve-theme/petal-envelope.webp?v=4'}
                alt=""
                className={styles.pocketImg}
                loading="eager"
                fetchPriority="high"
                decoding="sync"
                draggable={false}
                onLoad={handlePocketLoad}
                onError={() => setPocketReady(true)}
              />
            </picture>
            <div className={styles.petalSatinSheen} />
          </div>

          {/* Top hinged V-flap — lifts upward carrying the organic oval HH wax seal */}
          <div className={styles.topFlapPivot}>
            <div className={styles.flapTop}>
              <picture className={styles.envelopePicture}>
                <source
                  media="(min-aspect-ratio: 105/100)"
                  srcSet={media?.envelope_flap_wide?.src || '/mauve-theme/petal-flap-top-wide.webp?v=4'}
                />
                <img
                  ref={flapImgRef}
                  src={media?.envelope_flap?.src || '/mauve-theme/petal-flap-top.webp?v=4'}
                  alt=""
                  className={styles.topFlapImg}
                  loading="eager"
                  fetchPriority="high"
                  decoding="sync"
                  draggable={false}
                  onLoad={handleFlapLoad}
                  onError={() => setFlapReady(true)}
                />
              </picture>
              <div className={styles.flapTopShade} />
            </div>

            {/* Organic Vertical-Oval Satin Mauve-Taupe Wax Seal HH at the V-flap tip */}
            <div className={styles.waxSealAnchor}>
              <span className={styles.waxSealTouchHalo} aria-hidden="true" />
              <div className={styles.waxSealWrap}>
                <img
                  ref={sealImgRef}
                  src={media?.wax_seal?.src || '/mauve-theme/wax-seal-hh.webp?v=4'}
                  alt=""
                  className={styles.waxSealImg}
                  loading="eager"
                  fetchPriority="high"
                  decoding="sync"
                  draggable={false}
                  onLoad={handleSealLoad}
                  onError={() => setSealReady(true)}
                />
              </div>
            </div>
          </div>

          {/* Ethereal twinkling "blink blink" light particles rising smoothly from bottom to top */}
          <div className={styles.envelopeSparkles} aria-hidden="true">
            {RISING_SPARKLES.map((p) => (
              <span
                key={p.id}
                className={styles.risingParticle}
                style={{
                  '--p-left': p.left,
                  '--p-size': `${p.size}px`,
                  '--p-dur': p.dur,
                  '--p-delay': p.delay,
                  '--p-blink': p.blink,
                  '--p-drift': p.drift,
                }}
              >
                <span className={p.kind === 'star' ? styles.risingStarCore : styles.risingOrbCore} />
              </span>
            ))}
          </div>
        </div>

        {/* Screen-reader title + optional subtle personalization badge when ?to=... is provided */}
        <h1 id={headingId} className={styles.srOnly}>
          {t.envelope?.header || weddingConfig.invitation.title}
        </h1>

        {guestName && (
          <div
            className={`${styles.guestBadge} ${
              !badgeReady || !envelopeReady ? styles.guestBadgeHidden : ''
            }`}
          >
            <span className={styles.salutationLine}>{t.envelope.salutation}</span>
            <strong className={styles.guestNameLine}>{guestName}</strong>
          </div>
        )}

        {/* Mobile & Tablet Touch-to-Open Prompt (visible on coarse/touch screens while sealed) */}
        {envelopeReady && (
          <div
            className={`${styles.touchOpenPrompt} ${
              !sealed ? styles.promptHidden : ''
            }`}
            data-ready={canOpen ? 'true' : 'false'}
            aria-hidden="true"
          >
            {canOpen ? (
              <>
                <span className={styles.touchRippleIcon}>
                  <span className={styles.touchRippleRing} />
                  <svg
                    viewBox="0 0 24 24"
                    width="15"
                    height="15"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M8 13V4.5a1.5 1.5 0 0 1 3 0V12" />
                    <path d="M11 11.5v-2a1.5 1.5 0 0 1 3 0V12" />
                    <path d="M14 10.5a1.5 1.5 0 0 1 3 0V12" />
                    <path d="M17 11.5a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-2 .208a6 6 0 0 1-5.012-2.7L5 16.5a1.5 1.5 0 0 1 2.38-1.82L8 15.5" />
                  </svg>
                </span>
                <span className={styles.touchPromptText}>{mobileTouchLabel}</span>
              </>
            ) : (
              <>
                <span className={styles.loadingSpinner} />
                <span className={styles.touchPromptText}>{loadingLabel}</span>
              </>
            )}
          </div>
        )}

        {/* Desktop Mouse-Follower Pill ("Bấm vào để mở thiệp" tracking pointer smoothly) */}
        <div
          ref={cursorPillRef}
          className={`${styles.cursorFollowPill} ${
            sealed && envelopeReady && mouseInside ? styles.cursorFollowPillVisible : ''
          }`}
          aria-hidden="true"
        >
          {canOpen ? (
            <>
              <span className={styles.cursorSparkleDot} />
              <span>{desktopClickLabel}</span>
            </>
          ) : (
            <>
              <span className={styles.loadingSpinnerDark} />
              <span>{loadingLabel}</span>
            </>
          )}
        </div>

        {/* Full accessible tap trigger over the sealed envelope & wax seal — strictly locked until 100% loaded */}
        <button
          type="button"
          className={styles.openerBtn}
          onClick={canOpen ? onOpen : undefined}
          disabled={!canOpen}
          aria-busy={!allReadyToOpen}
          aria-label={allReadyToOpen ? tapLabel : loadingLabel}
        />
      </div>
    </section>
  );
}
