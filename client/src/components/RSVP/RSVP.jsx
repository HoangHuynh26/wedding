import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check } from 'lucide-react';
import rsvpService from '../../services/rsvpService';
import { useLanguage } from '../../context/LanguageContext';
import useInvitationParams from '../../hooks/useInvitationParams';
import { triggerCelebrationFireworks } from '../Fireworks/Fireworks';
import styles from './RSVP.module.css';

function createSubmissionId() {
  if (!globalThis.crypto?.getRandomValues) return undefined;
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export default function RSVP() {
  const { t, language, bride, groom, isGroomSide, rsvpSideOptions, media } = useLanguage();
  const { inviteId, guestName, inviterName } = useInvitationParams();
  const submission = useRef(null);

  // Per-side customizable options from Neon DB (Bride & Groom cards independently toggle/customize choices)
  const sideOptions = useMemo(() => {
    if (Array.isArray(rsvpSideOptions)) {
      return rsvpSideOptions;
    }
    return isGroomSide
      ? [
          { id: 'groom', label: t.rsvp.sideGroom },
          { id: 'bride', label: t.rsvp.sideBride },
          { id: 'mutual', label: t.rsvp.sideMutual },
        ]
      : [
          { id: 'bride', label: t.rsvp.sideBride },
          { id: 'groom', label: t.rsvp.sideGroom },
          { id: 'mutual', label: t.rsvp.sideMutual },
        ];
  }, [rsvpSideOptions, t.rsvp, isGroomSide]);

  const defaultSideId = useMemo(() => {
    let candidate = isGroomSide ? 'groom' : 'bride';
    if (inviterName) {
      const lower = inviterName.toLowerCase();
      if (/chú rể|nhà trai|groom|đình huy|dinh huy|新郎|男方|廷辉/.test(lower)) {
        if (!/thu hiền|thu hien|cô dâu|bride|新娘|女方|秋贤/.test(lower)) {
          candidate = 'groom';
        }
      } else if (/thu hiền|thu hien|cô dâu|nhà gái|bride|新娘|女方|秋贤/.test(lower)) {
        if (!/chú rể|nhà trai|groom|đình huy|dinh huy|新郎|男方|廷辉/.test(lower)) {
          candidate = 'bride';
        }
      }
    }
    if (sideOptions.some((opt) => opt.id === candidate)) {
      return candidate;
    }
    return sideOptions[0]?.id || candidate;
  }, [inviterName, isGroomSide, sideOptions]);

  const [formData, setFormData] = useState({
    fullName: guestName || '',
    sideId: defaultSideId,
    message: '',
  });

  useEffect(() => {
    setFormData((prev) => {
      if (sideOptions.length > 0 && !sideOptions.some((opt) => opt.id === prev.sideId)) {
        return { ...prev, sideId: defaultSideId };
      }
      return prev;
    });
  }, [sideOptions, defaultSideId]);

  useEffect(() => {
    setFormData((prev) => ({ ...prev, sideId: defaultSideId }));
  }, [defaultSideId]);

  useEffect(() => {
    if (guestName && !formData.fullName) {
      setFormData((prev) => ({ ...prev, fullName: guestName }));
    }
  }, [guestName]);

  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [confirmedGuest, setConfirmedGuest] = useState(null);
  const [serverError, setServerError] = useState('');

  const fallbackSideLabel = isGroomSide ? t.rsvp.sideGroom : t.rsvp.sideBride;
  const selectedOption = useMemo(() => {
    return (
      sideOptions.find((opt) => opt.id === formData.sideId) ||
      sideOptions[0] || { id: isGroomSide ? 'groom' : 'bride', label: fallbackSideLabel }
    );
  }, [sideOptions, formData.sideId, isGroomSide, fallbackSideLabel]);

  const validate = () => {
    const newErrors = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName = t.rsvp.validationNameRequired;
    } else if (formData.fullName.trim().length < 2) {
      newErrors.fullName = t.rsvp.validationNameShort;
    } else if (formData.fullName.trim().length > 80) {
      newErrors.fullName = t.rsvp.validationNameLong;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (serverError) {
      setServerError('');
    }
  };

  const handleSelectSide = (sideId) => {
    setFormData((prev) => ({ ...prev, sideId }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    setServerError('');

    try {
      const sideLabel = selectedOption.label;
      const sideId = selectedOption.id || '';
      const invitationType = isGroomSide ? 'groom' : 'bride';
      const details = {
        fullName: formData.fullName.trim(),
        side: sideLabel,
        sideId,
        invitationType,
        language,
        message: formData.message.trim(),
        attendance: true,
        ...(inviteId ? { inviteId } : {}),
      };
      const formSnapshot = JSON.stringify(details);
      if (submission.current?.formSnapshot !== formSnapshot) {
        submission.current = { formSnapshot, id: createSubmissionId() };
      }
      const minLoadingDelay = new Promise((resolve) => {
        window.setTimeout(resolve, 900);
      });
      const [response] = await Promise.all([
        rsvpService.submitRSVP({ ...details, submissionId: submission.current.id }),
        minLoadingDelay,
      ]);

      setConfirmedGuest(response.guest || { ...details, ...response.confirmation });
      submission.current = null;
      setSubmitSuccess(true);
      triggerCelebrationFireworks();
    } catch (err) {
      console.error('RSVP submission error:', err);
      if (err?.code === 'VALIDATION_NAME') {
        setServerError(t.rsvp.validationNameShort || t.rsvp.serverErrorFallback);
      } else if (err?.code === 'TIMEOUT') {
        setServerError(t.rsvp.timeoutError || t.rsvp.serverErrorFallback);
      } else if (err?.code === 'NETWORK') {
        setServerError(t.rsvp.networkError || t.rsvp.serverErrorFallback);
      } else {
        setServerError(t.rsvp.serverErrorFallback);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className={styles.rsvpSection} id="rsvp" aria-label={t.rsvp.formTitle}>
      {/* Iridescent dusty-mauve stationery tabletop backdrop */}
      <img
        src={media?.mother_of_pearl_bg?.src || '/mauve-theme/mother-of-pearl.webp'}
        alt=""
        className={styles.tableBackdrop}
        loading="lazy"
        decoding="async"
      />
      <div className={styles.tableVeil} aria-hidden="true" />

      <div className={styles.rsvpContainer}>
        {/* Poetic Quote Above the Physical Card */}
        <motion.div
          className={styles.revealIntro}
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.05 }}
          transition={{ duration: 0.45 }}
        >
          <p className={styles.revealSubtext}>{t.rsvp.quote}</p>
        </motion.div>

        {/* Physical Stacked Cotton-Paper Stationery RSVP Card */}
        <motion.div
          className={styles.cardStack}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.05 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* Tilted backing stationery sheet underneath for authentic tactile card-stack depth */}
          <div className={styles.underCardBack} aria-hidden="true" />
          <div className={styles.underCardMid} aria-hidden="true" />

          {/* Main Thick Cotton-Paper Reply Card */}
          <div className={styles.stationeryCard}>
            {/* Real metallic mauve-pewter HH Wax Seal stamped at the top crest */}
            <div className={styles.crestSealWrap} aria-hidden="true">
              <img
                src={media?.wax_seal?.src || '/mauve-theme/wax-seal-hh.webp'}
                alt=""
                className={styles.crestSealImg}
                draggable={false}
              />
            </div>

            {/* Embossed Letterpress Inner Frame with 4 Delicate Corner Filigrees */}
            <div className={styles.letterpressFrame}>
              <span className={`${styles.cornerOrnament} ${styles.cTL}`} aria-hidden="true" />
              <span className={`${styles.cornerOrnament} ${styles.cTR}`} aria-hidden="true" />
              <span className={`${styles.cornerOrnament} ${styles.cBL}`} aria-hidden="true" />
              <span className={`${styles.cornerOrnament} ${styles.cBR}`} aria-hidden="true" />

              <AnimatePresence mode="wait">
                {!submitSuccess ? (
                  <motion.form
                    key="rsvp-form"
                    onSubmit={handleSubmit}
                    noValidate
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                  >
                    <header className={styles.cardHeader}>
                      <h3 className={styles.formTitle}>{t.rsvp.formTitle}</h3>
                      <div className={styles.headerRule} aria-hidden="true">
                        <span />
                        <i>✦</i>
                        <span />
                      </div>
                      <p className={styles.formSubtitle}>{t.rsvp.formSubtitle}</p>
                    </header>

                    {serverError && (
                      <div className={styles.serverErrorBox}>
                        {serverError}
                      </div>
                    )}

                    {/* 1. Full Name — Printed Letterpress Fill-In Line */}
                    <div className={styles.fieldRow}>
                      <label htmlFor="fullName" className={styles.fieldLabel}>
                        {t.rsvp.nameLabel}
                      </label>
                      <input
                        type="text"
                        id="fullName"
                        name="fullName"
                        value={formData.fullName}
                        onChange={handleChange}
                        placeholder={t.rsvp.namePlaceholder}
                        className={`${styles.paperInput} ${errors.fullName ? styles.inputError : ''}`}
                        disabled={isSubmitting}
                        autoComplete="name"
                        required
                      />
                      {errors.fullName && <span className={styles.errorText}>{errors.fullName}</span>}
                    </div>

                    {/* 2. Guest Side — Printed RSVP Checkbox Chips (Customizable per Bride / Groom card) */}
                    {sideOptions.length > 0 && (
                      <div className={styles.fieldRow}>
                        <span className={styles.fieldLabel}>{t.rsvp.sideLabel}</span>
                        <div className={styles.sideChoices} role="radiogroup" aria-label={t.rsvp.sideLabel}>
                          {sideOptions.map((option) => {
                            const isSelected = selectedOption?.id === option.id;
                            return (
                              <button
                                key={option.id}
                                type="button"
                                role="radio"
                                aria-checked={isSelected}
                                className={`${styles.sideChoiceBtn} ${isSelected ? styles.sideChoiceActive : ''}`}
                                onClick={() => handleSelectSide(option.id)}
                                disabled={isSubmitting}
                              >
                                <span className={styles.checkboxBox} aria-hidden="true">
                                  {isSelected && <Check size={11} strokeWidth={2.5} />}
                                </span>
                                <span className={styles.sideChoiceText}>{option.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 4. Wedding Wish — Ruled Fine Cotton Letter Paper */}
                    <div className={styles.fieldRow}>
                      <label htmlFor="message" className={styles.fieldLabel}>
                        {t.rsvp.messageLabel}
                      </label>
                      <textarea
                        id="message"
                        name="message"
                        value={formData.message}
                        onChange={handleChange}
                        placeholder={t.rsvp.messagePlaceholder}
                        className={styles.ruledTextarea}
                        rows={3}
                        disabled={isSubmitting}
                      />
                    </div>

                    {/* Signature Couture Double-Border Rectangular Letterpress CTA Button (with Lazy-Reveal & Shimmer Loading) */}
                    <motion.div
                      className={styles.submitWrap}
                      initial={{ opacity: 0, y: 10 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                    >
                      <button
                        type="submit"
                        id="rsvp-submit-btn"
                        className={`${styles.doubleBorderSubmit} ${isSubmitting ? styles.isSubmitting : ''}`}
                        disabled={isSubmitting}
                        aria-busy={isSubmitting}
                        aria-label={isSubmitting ? t.rsvp.confirming : t.rsvp.submitBtn}
                      >
                        <span className={styles.doubleBorderSubmitInner}>
                          {isSubmitting ? (
                            <>
                              <span className={styles.spinner} aria-hidden="true" />
                              <span className={styles.loadingLabel}>
                                {String(t.rsvp.confirming || '').replace(/\.+$/, '')}
                                <span className={styles.loadingDots} aria-hidden="true">
                                  <i>.</i>
                                  <i>.</i>
                                  <i>.</i>
                                </span>
                              </span>
                            </>
                          ) : (
                            <span>{t.rsvp.submitBtn}</span>
                          )}
                        </span>
                      </button>
                    </motion.div>

                    <footer className={styles.cardBottomMark} aria-hidden="true">
                      <span>
                        {isGroomSide ? groom.shortName : bride.shortName} &amp;{' '}
                        {isGroomSide ? bride.shortName : groom.shortName} ·{' '}
                        {t.hero?.date || (isGroomSide ? '24.01.2027' : '17.01.2027')}
                      </span>
                    </footer>
                  </motion.form>
                ) : (
                  /* Wax-Sealed Keepsake Confirmation Card */
                  <motion.div
                    key="rsvp-success"
                    className={styles.successCard}
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.55 }}
                  >
                    <span className={styles.successHeading}>{t.rsvp.successHeading}</span>
                    <h3 className={styles.successGuestName}>
                      <span className={styles.thankYouLine}>{t.rsvp.thankYou}</span>
                      {confirmedGuest?.fullName && (
                        <span className={styles.guestNameLine}>{confirmedGuest.fullName}</span>
                      )}
                    </h3>
                    <div className={styles.headerRule} aria-hidden="true">
                      <span />
                      <i>♡</i>
                      <span />
                    </div>
                    <p className={styles.successMessage}>{t.rsvp.successMsg}</p>

                    <div className={styles.guestSummary}>
                      <div>
                        <strong>{t.rsvp.guestLabel}</strong> {confirmedGuest?.fullName}
                      </div>
                      <div>
                        <strong>{t.rsvp.sideSummary}</strong>{' '}
                        {confirmedGuest?.side || selectedOption.label}
                      </div>
                      {confirmedGuest?.message && (
                        <div className={styles.summaryMessageRow}>
                          <strong>{t.rsvp.messageSummary}</strong> “{confirmedGuest.message}”
                        </div>
                      )}
                      <div>
                        <strong>{t.rsvp.statusLabel}</strong> {t.rsvp.statusConfirmed}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
