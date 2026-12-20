import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Phone, MessageCircle, MapPin, X } from 'lucide-react';
import weddingConfig from '../../config/weddingConfig';
import { useLanguage } from '../../context/LanguageContext';
import styles from './MobileQuickActions.module.css';

function formatZaloDigits(rawPhone, fallbackPhone) {
  let digits = String(rawPhone || fallbackPhone || '').replace(/\D+/g, '');
  if (digits.startsWith('84') && digits.length >= 11) {
    digits = `0${digits.slice(2)}`;
  }
  return digits || fallbackPhone;
}

export default function MobileQuickActions({ forceVisible = false }) {
  const { t, bride, groom, isGroomSide, venueConfig } = useLanguage();
  const venue = venueConfig || weddingConfig.venue;
  const [isVisible, setIsVisible] = useState(false);
  const [isCallOpen, setIsCallOpen] = useState(false);
  const showActionsBar = isVisible || forceVisible;

  const contactItems = isGroomSide
    ? [
        {
          person: groom,
          roleLabel: t.quickActions.groomLabel,
          fallbackPhone: '0921779799',
          fallbackAvatar: '/groom.webp',
        },
      ]
    : [
        {
          person: bride,
          roleLabel: t.quickActions.brideLabel,
          fallbackPhone: '0774182334',
          fallbackAvatar: '/bride.webp',
        },
      ];

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 200) {
        setIsVisible(true);
      } else {
        setIsVisible(false);
        setIsCallOpen(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className={styles.mobileActionsContainer}>
      {/* 1. Floating Action Pill Frame */}
      <AnimatePresence>
        {showActionsBar && (
          <motion.aside
            key="mobile-quick-actions-bar"
            className={styles.actionPillFrame}
            data-footer-actions="contact"
            initial={{ opacity: 0, y: 18, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.92 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            aria-label={t.quickActions.frameAria}
          >
            {/* Call Button */}
            <button
              type="button"
              id="mobile-call-action-btn"
              className={`${styles.actionButton} ${isCallOpen ? styles.actionButtonActive : ''}`}
              onClick={() => setIsCallOpen((prev) => !prev)}
              aria-expanded={isCallOpen}
              aria-label={t.quickActions.callBtn}
            >
              <div className={styles.iconCircle}>
                <Phone size={13} className={styles.btnIcon} />
              </div>
              <span className={styles.btnText}>{t.quickActions.callBtn}</span>
            </button>

            <div className={styles.divider} />

            {/* Directions Button */}
            <a
              id="mobile-directions-action-btn"
              href={venue.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.actionButton}
              aria-label={t.quickActions.directionsBtn}
            >
              <div className={styles.iconCircle}>
                <MapPin size={13} className={styles.btnIcon} />
              </div>
              <span className={styles.btnText}>{t.quickActions.directionsBtn}</span>
            </a>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* 2. Popover Contacts — Bride First, Groom Second */}
      <AnimatePresence>
        {showActionsBar && isCallOpen && (
          <>
            <motion.div
              className={styles.backdrop}
              onClick={() => setIsCallOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />

            <motion.div
              className={styles.callPopover}
              initial={{ opacity: 0, y: 12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.94 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
            >
              <div className={styles.popoverHeader}>
                <span className={styles.popoverTitle}>{t.quickActions.header}</span>
                <button
                  type="button"
                  className={styles.closeBtn}
                  onClick={() => setIsCallOpen(false)}
                  aria-label={t.quickActions.closeAria}
                >
                  <X size={15} />
                </button>
              </div>

              <div className={styles.contactList}>
                {contactItems.map(({ person, roleLabel, fallbackPhone, fallbackAvatar }) => {
                  const displayPhone = person.phone || fallbackPhone;
                  const telPhone = String(displayPhone).replace(/[^\d+]/g, '') || fallbackPhone;
                  const zaloDigits = formatZaloDigits(displayPhone, fallbackPhone);
                  const shortLabel = person.shortName || person.name;

                  return (
                    <div key={roleLabel} className={styles.contactItem}>
                      <div className={styles.contactAvatarCol}>
                        <img
                          src={person.avatar || fallbackAvatar}
                          alt={person.name}
                          className={styles.avatarImg}
                        />
                      </div>
                      <div className={styles.contactDetails}>
                        <span className={styles.contactRole}>
                          {roleLabel} · {shortLabel}
                        </span>
                        <span className={styles.contactNumber}>{displayPhone}</span>
                      </div>
                      <div className={styles.contactActions}>
                        <a
                          href={`tel:${telPhone}`}
                          className={styles.callBadge}
                          onClick={() => setIsCallOpen(false)}
                          aria-label={`${t.quickActions.callBadge} ${shortLabel}`}
                        >
                          <Phone size={12} />
                          <span>{t.quickActions.callBadge}</span>
                        </a>
                        <a
                          href={`https://zalo.me/${zaloDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.zaloBadge}
                          onClick={() => setIsCallOpen(false)}
                          aria-label={`Zalo ${shortLabel}`}
                        >
                          <MessageCircle size={12} />
                          <span>{t.contact?.zaloBtn || 'Zalo'}</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
