import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import styles from './RSVP.module.css';

const copy = {
  vi: {
    title: 'Những Lời Chúc Yêu Thương',
    previous: 'Lời chúc trước',
    next: 'Lời chúc tiếp theo',
    message: 'Nội dung lời chúc',
    seeMore: 'Xem thêm',
    seeLess: 'Thu gọn',
  },
  en: {
    title: 'Words of Love',
    previous: 'Previous wish',
    next: 'Next wish',
    message: 'Wish message',
    seeMore: 'See more',
    seeLess: 'Show less',
  },
  zh: {
    title: '满满的祝福',
    previous: '上一条祝福',
    next: '下一条祝福',
    message: '祝福内容',
    seeMore: '查看更多',
    seeLess: '收起',
  },
};

const TWO_ROW_THRESHOLD = 30;
const MIN_CARDS_PER_HALF = 6;

function buildMarqueeHalf(items) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const repeats = Math.max(1, Math.ceil(MIN_CARDS_PER_HALF / items.length));
  const out = [];
  for (let r = 0; r < repeats; r += 1) {
    for (let i = 0; i < items.length; i += 1) {
      out.push({
        item: items[i],
        slotKey: `${r}-${i}-${items[i].id || i}`,
      });
    }
  }
  return out;
}

function useIsWideScreen() {
  const [isWide, setIsWide] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(min-width: 768px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e) => setIsWide(e.matches);
    setIsWide(mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return isWide;
}

function WishCard({
  message,
  labels,
  expanded,
  onToggleExpand,
  animateKey,
  cardRef,
}) {
  const viewportRef = useRef(null);
  const bodyRef = useRef(null);
  const [isOverflowing, setIsOverflowing] = useState(false);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const body = bodyRef.current;
    if (!viewport || !body) return undefined;

    const measure = () => {
      if (expanded) return;
      const available = viewport.clientHeight + (isOverflowing ? 34 : 0);
      const nextOverflow = body.scrollHeight > available + 2;
      setIsOverflowing(nextOverflow);
    };

    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) {
      ro.observe(viewport);
      ro.observe(body);
    }
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(measure).catch(() => {});
    }
    return () => ro?.disconnect();
  }, [message, expanded, isOverflowing]);

  const showToggle = isOverflowing || expanded;

  return (
    <div
      ref={cardRef}
      className={styles.wishesStack}
      data-expanded={expanded || undefined}
      data-wish-expanded={expanded ? 'true' : undefined}
    >
      <blockquote
        className={styles.wishQuote}
        data-expanded={expanded || undefined}
        data-overflow={(isOverflowing && !expanded) || undefined}
      >
        <span className={`${styles.gratitudeFlowers} ${styles.gratitudeFlowersTop}`} aria-hidden="true" />
        <span className={`${styles.gratitudeFlowers} ${styles.gratitudeFlowersBottom}`} aria-hidden="true" />
        <span className={styles.wishQuotationMark} aria-hidden="true">“</span>

        <div
          key={animateKey}
          ref={viewportRef}
          className={styles.wishMessageViewport}
          data-overflow={(isOverflowing && !expanded) || undefined}
          data-expanded={expanded || undefined}
          role="group"
          aria-label={labels.message}
        >
          <p ref={bodyRef} className={styles.wishBody}>
            {message}
          </p>
        </div>

        {showToggle && (
          <div className={styles.wishExpandRow}>
            <button
              type="button"
              className={styles.wishExpandBtn}
              aria-expanded={expanded}
              onClick={onToggleExpand}
            >
              <span>{expanded ? labels.seeLess : labels.seeMore}</span>
              {expanded ? (
                <ChevronUp size={14} aria-hidden="true" />
              ) : (
                <ChevronDown size={14} aria-hidden="true" />
              )}
            </button>
          </div>
        )}

        <span className={styles.wishQuotationMark} aria-hidden="true">”</span>
      </blockquote>
    </div>
  );
}

export default function WeddingWishes({ wishes, language }) {
  const [index, setIndex] = useState(0);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [expandedMarqueeKey, setExpandedMarqueeKey] = useState(null);
  const marqueeContainerRef = useRef(null);
  const headingId = useId();
  const isWide = useIsWideScreen();
  const labels = copy[language] || copy.vi;
  const count = wishes.length;
  const activeIndex = Math.min(index, count - 1);
  const multiple = count > 1;

  const hasLongWish = useMemo(
    () =>
      wishes.some(
        ({ message }) =>
          message.length > (language === 'zh' ? 70 : 110) || message.split('\n').length > 3
      ),
    [language, wishes]
  );

  // Switch wish on mobile -> always reset expanded card back to normal height
  const step = useCallback(
    (delta) => {
      setMobileExpanded(false);
      setIndex((current) => (Math.min(current, count - 1) + delta + count) % count);
    },
    [count]
  );

  // Collapse any expanded marquee card when user taps/clicks outside the wishes marquee
  useEffect(() => {
    if (!expandedMarqueeKey) return undefined;
    const onPointerDown = (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-wish-expanded="true"]')) {
        return;
      }
      setExpandedMarqueeKey(null);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setExpandedMarqueeKey(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expandedMarqueeKey]);

  // Reset expansion whenever viewport switches between mobile and iPad/desktop
  useEffect(() => {
    setMobileExpanded(false);
    setExpandedMarqueeKey(null);
  }, [isWide]);

  // Dual-row marquee ONLY when strictly more than 30 wishes (> 30); otherwise 1 top row scrolling left
  const useTwoRows = count > TWO_ROW_THRESHOLD;

  const { topHalf, bottomHalf } = useMemo(() => {
    if (!useTwoRows) {
      return {
        topHalf: buildMarqueeHalf(wishes),
        bottomHalf: [],
      };
    }
    const splitAt = Math.ceil(wishes.length / 2);
    return {
      topHalf: buildMarqueeHalf(wishes.slice(0, splitAt)),
      bottomHalf: buildMarqueeHalf(wishes.slice(splitAt)),
    };
  }, [wishes, useTwoRows]);

  // Constant calm linear reading speed across any wish count
  const topDurationSec = Math.max(32, Math.round(topHalf.length * 7.2));
  const bottomDurationSec = Math.max(34, Math.round(bottomHalf.length * 7.6));

  const renderMarqueeRow = (halfItems, rowKey, direction, durationSec) => {
    const isRowPausedByExpand = Boolean(
      expandedMarqueeKey && expandedMarqueeKey.startsWith(`${rowKey}:`)
    );

    return (
      <div
        className={styles.wishesMarqueeRow}
        data-direction={direction}
        data-paused={isRowPausedByExpand || undefined}
      >
        <div
          className={styles.wishesMarqueeTrack}
          style={{ '--marquee-duration': `${durationSec}s` }}
        >
          {[0, 1].map((copyIdx) => (
            <div
              key={`${rowKey}-group-${copyIdx}`}
              className={styles.wishesMarqueeGroup}
              aria-hidden={copyIdx === 1 || undefined}
            >
              {halfItems.map(({ item, slotKey }) => {
                const cardKey = `${rowKey}:${copyIdx}:${slotKey}`;
                const isCardExpanded = expandedMarqueeKey === cardKey;
                return (
                  <div
                    key={cardKey}
                    className={styles.wishesMarqueeItem}
                    onMouseEnter={() => {
                      if (expandedMarqueeKey && expandedMarqueeKey !== cardKey) {
                        setExpandedMarqueeKey(null);
                      }
                    }}
                  >
                    <WishCard
                      message={item.message}
                      labels={labels}
                      expanded={isCardExpanded}
                      onToggleExpand={() =>
                        setExpandedMarqueeKey((prev) => (prev === cardKey ? null : cardKey))
                      }
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <section
      className={`${styles.wishesPanel} ${isWide ? styles.wishesPanelMarquee : ''}`}
      aria-labelledby={headingId}
      data-tall={hasLongWish || undefined}
    >
      <div className={styles.wishesDivider} aria-hidden="true">
        <img src="/mauve-theme/gratitude-bow.webp" alt="" loading="lazy" decoding="async" />
      </div>
      <h3 className={styles.wishesHeading} id={headingId}>
        {labels.title}
      </h3>

      {isWide ? (
        <div ref={marqueeContainerRef} className={styles.wishesMarqueeStage}>
          {renderMarqueeRow(topHalf, 'top', 'left', topDurationSec)}
          {useTwoRows &&
            bottomHalf.length > 0 &&
            renderMarqueeRow(bottomHalf, 'bottom', 'right', bottomDurationSec)}
        </div>
      ) : (
        <div className={styles.wishesNavigator} data-single={!multiple || undefined}>
          {multiple && (
            <button
              type="button"
              className={styles.wishArrow}
              aria-label={labels.previous}
              onClick={() => step(-1)}
            >
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
          )}

          <div aria-live="polite" aria-atomic="true" style={{ minWidth: 0 }}>
            <WishCard
              message={wishes[activeIndex].message}
              labels={labels}
              expanded={mobileExpanded}
              onToggleExpand={() => setMobileExpanded((prev) => !prev)}
              animateKey={activeIndex}
            />
          </div>

          {multiple && (
            <button
              type="button"
              className={styles.wishArrow}
              aria-label={labels.next}
              onClick={() => step(1)}
            >
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </section>
  );
}
