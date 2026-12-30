import { expandGuestTitle } from '../../utils/guestTitle';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, PenLine, RotateCcw } from 'lucide-react';
import rsvpService from '../../services/rsvpService';
import { useLanguage } from '../../context/LanguageContext';
import useInvitationParams from '../../hooks/useInvitationParams';
import { triggerCelebrationFireworks } from '../Fireworks/Fireworks';
import { GRATITUDE_PAPER_URI } from '../../assets/gratitudeDecorData';
import WeddingWishes from './WeddingWishes';
import styles from './RSVP.module.css';

function shuffleWishes(wishes) {
  const shuffled = [...wishes];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function createSubmissionId() {
  if (!globalThis.crypto?.getRandomValues) return undefined;
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

function readCachedRsvp(cacheKey) {
  if (!cacheKey || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && parsed.fullName ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedRsvp(cacheKey, data) {
  if (!cacheKey || typeof window === 'undefined') return;
  try {
    if (!data) {
      window.localStorage.removeItem(cacheKey);
    } else {
      window.localStorage.setItem(cacheKey, JSON.stringify(data));
    }
  } catch {
    // ignore storage quota / private mode
  }
}

export default function RSVP() {
  const {
    t,
    language,
    bride,
    groom,
    isGroomSide,
    rsvpSideOptions,
    rsvpLockConfig,
    rsvpAttendance,
    rsvpGuestCountConfig,
    rsvpMealConfig,
    media,
  } = useLanguage();
  const { guestName, inviterName, inviteId } = useInvitationParams();
  const submission = useRef(null);
  const wishTextareaRef = useRef(null);

  const activeSideKey = isGroomSide ? 'groom' : 'bride';
  const cleanPersonalizedGuest = useMemo(() => String(guestName || '').trim(), [guestName]);
  const isPersonalizedCard = Boolean(cleanPersonalizedGuest);

  const isPreviewEmbed = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.self !== window.top &&
      new URLSearchParams(window.location.search).get('preview') === '1'
    );
  }, []);

  const linkedInviteId = isPreviewEmbed ? '' : inviteId;
  let cacheKey = '';
  if (linkedInviteId) {
    cacheKey = `wedding_personalized_rsvp_v2:${activeSideKey}:${linkedInviteId}`;
  } else if (!isPersonalizedCard && !isPreviewEmbed) {
    cacheKey = `wedding_public_rsvp_v1:${activeSideKey}`;
  }

  // Per-side customizable options (Bride & Groom cards independently toggle/customize choices)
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

  const resolveOptionIdFromSaved = useCallback(
    (savedRsvp) => {
      if (!savedRsvp) return defaultSideId;
      if (savedRsvp.sideId && sideOptions.some((o) => o.id === savedRsvp.sideId)) {
        return savedRsvp.sideId;
      }
      const savedSideLower = String(savedRsvp.side || '').trim().toLowerCase();
      if (savedSideLower) {
        const matched = sideOptions.find(
          (o) => String(o.label || '').trim().toLowerCase() === savedSideLower
        );
        if (matched) return matched.id;
      }
      return defaultSideId;
    },
    [sideOptions, defaultSideId]
  );

  const mealOptions = useMemo(
    () => (Array.isArray(rsvpMealConfig?.options) ? rsvpMealConfig.options : []),
    [rsvpMealConfig?.options]
  );

  const resolveMealIdFromSaved = useCallback(
    (savedRsvp) => {
      if (!savedRsvp || savedRsvp.attendance === false) return '';
      if (
        savedRsvp.mealPreferenceId &&
        mealOptions.some((o) => o.id === savedRsvp.mealPreferenceId)
      ) {
        return savedRsvp.mealPreferenceId;
      }
      const savedMealLower = String(savedRsvp.mealPreference || '').trim().toLowerCase();
      if (savedMealLower) {
        const matched = mealOptions.find(
          (o) => String(o.label || '').trim().toLowerCase() === savedMealLower
        );
        if (matched) return matched.id;
      }
      return '';
    },
    [mealOptions]
  );

  const [formData, setFormData] = useState({
    fullName: cleanPersonalizedGuest || '',
    sideId: defaultSideId,
    attendance: true,
    guestCount: '',
    hasVegetarian: false,
    vegMealCount: 1,
    mealNote: '',
    message: '',
  });

  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);
  const [isEditingWish, setIsEditingWish] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(() =>
    Boolean(readCachedRsvp(cacheKey))
  );
  const [confirmedGuest, setConfirmedGuest] = useState(() => readCachedRsvp(cacheKey));
  const [serverError, setServerError] = useState('');
  const [serverForcedLocked, setServerForcedLocked] = useState(false);

  // Reset serverForcedLocked whenever CMS lock settings change (e.g. Admin unlocks or extends deadline)
  useEffect(() => {
    setServerForcedLocked(false);
  }, [rsvpLockConfig?.isLocked, rsvpLockConfig?.lockMode, rsvpLockConfig?.lockAt]);

  const isSideLocked = Boolean(rsvpLockConfig?.isLocked || serverForcedLocked);

  // Restore & sync saved wish for BOTH personalized invitations (cross-device) and public pages (localStorage per side)
  useEffect(() => {
    let cancelled = false;
    const cached = readCachedRsvp(cacheKey);

    if (cached) {
      setConfirmedGuest(cached);
      setIsEditingWish(false);
      setSubmitSuccess(true);
    } else if (!linkedInviteId) {
      setConfirmedGuest(null);
      setIsEditingWish(false);
      setSubmitSuccess(false);
      return undefined;
    }

    const queryPayload = linkedInviteId
      ? { side: activeSideKey, inviteId: linkedInviteId }
      : {
          side: activeSideKey,
          rsvpId: cached?.id || '',
          fullName: cached?.fullName || '',
          sideId: cached?.sideId || '',
          sideLabel: cached?.side || '',
        };

    rsvpService
      .getMyPersonalizedRsvp(queryPayload)
      .then((res) => {
        if (cancelled) return;
        if (res?.rsvp) {
          setConfirmedGuest(res.rsvp);
          writeCachedRsvp(cacheKey, res.rsvp);
          setIsEditingWish((editing) => {
            if (!editing) setSubmitSuccess(true);
            return editing;
          });
        } else if (res?.success === true) {
          writeCachedRsvp(cacheKey, null);
          setConfirmedGuest(null);
          setIsEditingWish(false);
          setSubmitSuccess(false);
        }
      })
      .catch(() => {
        // Keep optimistic localStorage cache if offline
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, activeSideKey, linkedInviteId]);

  // Fetch side-filtered public wishes when this side's RSVP is locked
  const [wishesResponse, setWishesResponse] = useState(null);
  const wishesKey = `${activeSideKey}:${language}`;
  const loadingWishes = isSideLocked && wishesResponse?.key !== wishesKey;

  useEffect(() => {
    if (!isSideLocked) return undefined;

    let cancelled = false;

    rsvpService
      .getPublicSideWishes({ side: activeSideKey, language })
      .then((res) => {
        if (cancelled) return;
        const wishes = Array.isArray(res.wishes) ? shuffleWishes(res.wishes) : [];
        setWishesResponse({ key: wishesKey, wishes });
      })
      .catch(() => {
        if (!cancelled) setWishesResponse({ key: wishesKey, wishes: [] });
      });

    return () => {
      cancelled = true;
    };
  }, [isSideLocked, activeSideKey, language, wishesKey]);

  useEffect(() => {
    setFormData((prev) => {
      if (sideOptions.length > 0 && !sideOptions.some((opt) => opt.id === prev.sideId)) {
        return { ...prev, sideId: defaultSideId };
      }
      return prev;
    });
  }, [sideOptions, defaultSideId]);

  useEffect(() => {
    if (!isEditingWish) {
      setFormData((prev) => ({ ...prev, sideId: defaultSideId }));
    }
  }, [defaultSideId, isEditingWish]);

  useEffect(() => {
    if (isPersonalizedCard) {
      setFormData((prev) =>
        prev.fullName === cleanPersonalizedGuest
          ? prev
          : { ...prev, fullName: cleanPersonalizedGuest }
      );
    }
  }, [isPersonalizedCard, cleanPersonalizedGuest]);

  const fallbackSideLabel = isGroomSide ? t.rsvp.sideGroom : t.rsvp.sideBride;
  const selectedOption = useMemo(() => {
    return (
      sideOptions.find((opt) => opt.id === formData.sideId) ||
      sideOptions[0] || { id: activeSideKey, label: fallbackSideLabel }
    );
  }, [sideOptions, formData.sideId, activeSideKey, fallbackSideLabel]);

  const guestInfoHeading =
    t.rsvp.guestInfoHeading ||
    (language === 'en'
      ? 'GUEST INFORMATION'
      : language === 'zh'
        ? '宾客信息'
        : 'THÔNG TIN KHÁCH MỜI');

  const isDefaultWishLabel =
    t.rsvp.messageLabel === 'Gửi lời chúc mừng đến cặp đôi' ||
    t.rsvp.messageLabel === 'Wedding Wish / Message for the Couple' ||
    t.rsvp.messageLabel === '送给新人的祝福寄语';

  const desktopWishHeading = isDefaultWishLabel
    ? t.rsvp.wishColumnHeading || t.rsvp.messageLabel
    : t.rsvp.messageLabel || t.rsvp.wishColumnHeading;

  const showGuestCountField = formData.attendance && rsvpGuestCountConfig?.enabled !== false;
  const maxGuestCount = Math.min(10, Math.max(1, Number(rsvpGuestCountConfig?.max) || 4));
  const guestCountOptions = useMemo(
    () => Array.from({ length: maxGuestCount }, (_, idx) => idx + 1),
    [maxGuestCount]
  );

  const parsedGuestCount = Number(formData.guestCount);
  const isGuestCountValid = !showGuestCountField
    ? true
    : formData.guestCount !== '' &&
      Number.isInteger(parsedGuestCount) &&
      parsedGuestCount >= 1 &&
      parsedGuestCount <= maxGuestCount;

  const showMealField =
    formData.attendance &&
    rsvpMealConfig?.enabled !== false &&
    (!showGuestCountField || isGuestCountValid);
  const defaultSavoryMealOption = useMemo(
    () =>
      mealOptions.find((opt) => opt.id === 'savory') ||
      mealOptions.find((opt) => !/\bchay\b|vegetarian|vegan|素/i.test(opt.label || '')) || {
        id: 'savory',
        label: 'Món mặn',
      },
    [mealOptions]
  );
  const defaultVegMealOption = useMemo(
    () =>
      mealOptions.find((opt) => opt.id === 'vegetarian') ||
      mealOptions.find((opt) => /\bchay\b|vegetarian|vegan|素/i.test(opt.label || '')) || {
        id: 'vegetarian',
        label: 'Món chay',
      },
    [mealOptions]
  );

  const isSingleGuest = isGuestCountValid && parsedGuestCount === 1;
  const vegCheckboxLabel = isSingleGuest
    ? rsvpMealConfig?.vegCheckboxSingle || t.rsvp.mealVegCheckboxSingle || 'Bạn có ăn chay không?'
    : rsvpMealConfig?.vegCheckboxGroup ||
      t.rsvp.mealVegCheckboxGroup ||
      'Quý khách có ai ăn chay không?';

  const showVegStepper =
    showMealField &&
    Boolean(formData.hasVegetarian) &&
    isGuestCountValid &&
    parsedGuestCount > 1;

  const clampedVegCount = showVegStepper
    ? Math.max(1, Math.min(parsedGuestCount, Number(formData.vegMealCount) || 1))
    : formData.hasVegetarian
      ? 1
      : 0;

  const vegPromptNodes = useMemo(() => {
    if (!showVegStepper) return null;
    const isPlusCount = parsedGuestCount >= 4 && parsedGuestCount === maxGuestCount;
    const countToken = isPlusCount ? `${parsedGuestCount}+` : String(parsedGuestCount);
    const tpl =
      rsvpMealConfig?.askVegPrompt ||
      t.rsvp.mealAskVegPrompt ||
      'Trong tổng số {count} người tham dự, có bao nhiêu người dùng món chay ạ? Xin vui lòng chọn số lượng bên dưới:';
    const resolved = tpl.replace(/\{count\}/g, countToken);
    const escapedCount = countToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const highlightRe = new RegExp(
      `(\\*\\*[^*]+\\*\\*|${escapedCount}\\s*(?:người|khách|guests?|位)|\\b${escapedCount}\\b|món chay|món mặn|đồ chay|đồ mặn|phần chay|phần mặn|ăn chay|ăn mặn|vegetarian meal|savory meal|vegetarian|savory|素食|荤食)`,
      'giu'
    );
    const parts = resolved.split(highlightRe);
    return parts.map((part, idx) => {
      if (!part) return null;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={idx} className={styles.mealSplitStrong}>
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (idx % 2 === 1) {
        return (
          <strong key={idx} className={styles.mealSplitStrong}>
            {part}
          </strong>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  }, [showVegStepper, parsedGuestCount, maxGuestCount, rsvpMealConfig, t.rsvp]);

  const formatSavedMealLabel = useCallback(
    (guestRecord) => {
      if (!guestRecord || guestRecord.attendance === false) return '';
      const sCount =
        guestRecord.savoryCount !== null && guestRecord.savoryCount !== undefined
          ? Number(guestRecord.savoryCount)
          : null;
      const vCount =
        guestRecord.vegetarianCount !== null && guestRecord.vegetarianCount !== undefined
          ? Number(guestRecord.vegetarianCount)
          : null;
      if (sCount !== null && vCount !== null && sCount > 0 && vCount > 0) {
        const savoryUnit = t.rsvp.mealSplitSavoryUnit || 'phần mặn';
        const vegUnit = t.rsvp.mealSplitVegUnit || 'phần chay';
        return `${vCount} ${vegUnit} · ${sCount} ${savoryUnit}`;
      }
      if (guestRecord.mealPreferenceId && guestRecord.mealPreferenceId !== 'mixed') {
        const matched = mealOptions.find((o) => o.id === guestRecord.mealPreferenceId);
        if (matched?.label) return matched.label;
      }
      return String(guestRecord.mealPreference || '').trim();
    },
    [mealOptions, t.rsvp]
  );

  const formatGuestCountLabel = (count, plus) => {
    const n = Number(count) || 1;
    if (plus ?? (maxGuestCount >= 4 && n >= maxGuestCount)) {
      if (language === 'en') return `${n}+ guests`;
      if (language === 'zh') return `${n} 位及以上`;
      return `${n} người trở lên`;
    }
    const unit =
      n === 1
        ? t.rsvp.guestCountUnitSingular || t.rsvp.guestCountUnit || 'người'
        : t.rsvp.guestCountUnit || 'người';
    return `${n} ${unit}`;
  };

  const validate = () => {
    const newErrors = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName = t.rsvp.validationNameRequired;
    } else if (formData.fullName.trim().length < 2) {
      newErrors.fullName = t.rsvp.validationNameShort;
    } else if (formData.fullName.trim().length > 80) {
      newErrors.fullName = t.rsvp.validationNameLong;
    }

    if (!isGuestCountValid) {
      newErrors.guestCount =
        t.rsvp.validationGuestCountRequired || 'Vui lòng chọn số người tham dự';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'fullName' && isPersonalizedCard) return;
    setFormData((prev) => {
      if (name === 'guestCount') {
        const nextMax = Number(value) || 0;
        const nextVeg = nextMax <= 1 ? 1 : Math.max(1, Math.min(nextMax, Number(prev.vegMealCount) || 1));
        return {
          ...prev,
          guestCount: value,
          hasVegetarian: nextMax >= 1 ? prev.hasVegetarian : false,
          vegMealCount: nextVeg,
        };
      }
      return { ...prev, [name]: value };
    });
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (serverError) {
      setServerError('');
    }
  };

  const handleToggleVegetarian = () => {
    setFormData((prev) => {
      const nextChecked = !prev.hasVegetarian;
      const maxAllowed = isGuestCountValid && parsedGuestCount > 1 ? parsedGuestCount : 1;
      return {
        ...prev,
        hasVegetarian: nextChecked,
        vegMealCount: nextChecked ? Math.max(1, Math.min(maxAllowed, Number(prev.vegMealCount) || 1)) : 1,
      };
    });
  };

  const handleAdjustVegMealCount = (rawNext) => {
    const maxAllowed = isGuestCountValid && parsedGuestCount > 1 ? parsedGuestCount : 1;
    const clamped = Math.max(1, Math.min(maxAllowed, Number.isFinite(rawNext) ? Math.trunc(rawNext) : 1));
    setFormData((prev) => ({ ...prev, vegMealCount: clamped }));
  };

  const handleSelectSide = (sideId) => {
    setFormData((prev) => ({ ...prev, sideId }));
  };

  const handleStartEditWish = () => {
    if (isSideLocked || !confirmedGuest) return;
    const vCount =
      confirmedGuest.vegetarianCount !== null && confirmedGuest.vegetarianCount !== undefined
        ? Number(confirmedGuest.vegetarianCount)
        : null;
    const savedMealIsVeg =
      confirmedGuest.mealPreferenceId === 'vegetarian' ||
      confirmedGuest.mealPreferenceId === 'mixed' ||
      (vCount !== null && vCount > 0) ||
      /\bchay\b|vegetarian|vegan|素/i.test(String(confirmedGuest.mealPreference || ''));
    const initialHasVeg = confirmedGuest.attendance !== false && savedMealIsVeg;
    const initialVegCount = initialHasVeg
      ? Math.max(1, vCount && vCount > 0 ? vCount : Number(confirmedGuest.guestCount) || 1)
      : 1;
    setFormData({
      fullName: isPersonalizedCard ? cleanPersonalizedGuest : (confirmedGuest.fullName || ''),
      sideId: resolveOptionIdFromSaved(confirmedGuest),
      attendance: confirmedGuest.attendance !== false,
      guestCount: confirmedGuest.attendance !== false && confirmedGuest.guestCount ? String(confirmedGuest.guestCount) : '',
      hasVegetarian: initialHasVeg,
      vegMealCount: initialVegCount,
      mealNote: confirmedGuest.attendance !== false ? (confirmedGuest.mealNote || '') : '',
      message: confirmedGuest.message || '',
    });
    setErrors({});
    setServerError('');
    setIsEditingWish(true);
    setSubmitSuccess(false);
    window.setTimeout(() => {
      wishTextareaRef.current?.focus();
    }, 120);
  };

  const handleCancelEditWish = () => {
    if (!confirmedGuest) return;
    setErrors({});
    setServerError('');
    setIsEditingWish(false);
    setSubmitSuccess(true);
  };

  const handleUndoWish = async () => {
    if (isSideLocked || isUndoing || !confirmedGuest) return;
    setIsUndoing(true);
    setServerError('');
    try {
      await rsvpService.undoMyPersonalizedRsvp({
        side: activeSideKey,
        inviteId: linkedInviteId,
        rsvpId: confirmedGuest?.id || '',
        fullName: confirmedGuest?.fullName || '',
        sideId: confirmedGuest?.sideId || '',
        sideLabel: confirmedGuest?.side || '',
      });
      writeCachedRsvp(cacheKey, null);
      submission.current = null;
      setConfirmedGuest(null);
      setIsEditingWish(false);
      setSubmitSuccess(false);
      setFormData({
        fullName: isPersonalizedCard ? cleanPersonalizedGuest : '',
        sideId: defaultSideId,
        attendance: true,
        guestCount: '',
        hasVegetarian: false,
        vegMealCount: 1,
        mealNote: '',
        message: '',
      });
      window.setTimeout(() => {
        wishTextareaRef.current?.focus();
      }, 150);
    } catch (err) {
      console.error('RSVP undo error:', err);
      if (err?.code === 'RSVP_LOCKED') {
        setServerForcedLocked(true);
      } else if (err?.code === 'TIMEOUT') {
        setServerError(t.rsvp.timeoutError || t.rsvp.serverErrorFallback);
      } else if (err?.code === 'NETWORK') {
        setServerError(t.rsvp.networkError || t.rsvp.serverErrorFallback);
      } else {
        setServerError(t.rsvp.serverErrorFallback);
      }
    } finally {
      setIsUndoing(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    setServerError('');

    try {
      const sideLabel = selectedOption.label;
      const sideId = selectedOption.id || '';
      const totalAttending = !formData.attendance ? 0 : showGuestCountField ? parsedGuestCount : 1;
      const isVegChecked = Boolean(formData.attendance && showMealField && formData.hasVegetarian);
      const vegQty = isVegChecked
        ? totalAttending <= 1
          ? totalAttending
          : Math.max(1, Math.min(totalAttending, clampedVegCount))
        : 0;
      const savoryQty = Math.max(0, totalAttending - vegQty);
      const isMixedSplit = isVegChecked && savoryQty > 0 && vegQty > 0;
      const details = {
        fullName: isPersonalizedCard ? cleanPersonalizedGuest : formData.fullName.trim(),
        side: sideLabel,
        sideId,
        guestCount: totalAttending,
        guestCountPlus: showGuestCountField && isEditingWish && Number(confirmedGuest?.guestCount) === parsedGuestCount
          ? (confirmedGuest.guestCountPlus ?? parsedGuestCount >= 4)
          : showGuestCountField && parsedGuestCount >= 4 && parsedGuestCount === maxGuestCount,
        mealPreference:
          !formData.attendance || !showMealField
            ? ''
            : isMixedSplit
              ? `${savoryQty} Mặn · ${vegQty} Chay`
              : isVegChecked
                ? defaultVegMealOption?.label || 'Món chay'
                : defaultSavoryMealOption?.label || 'Món mặn',
        mealPreferenceId:
          !formData.attendance || !showMealField
            ? ''
            : isMixedSplit
              ? 'mixed'
              : isVegChecked
                ? defaultVegMealOption?.id || 'vegetarian'
                : defaultSavoryMealOption?.id || 'savory',
        ...(isMixedSplit
          ? { savoryCount: savoryQty, vegetarianCount: vegQty }
          : isVegChecked
            ? { savoryCount: 0, vegetarianCount: vegQty }
            : {}),
        mealNote:
          !formData.attendance ||
          !showMealField ||
          !formData.hasVegetarian ||
          rsvpMealConfig?.noteEnabled === false
            ? ''
            : formData.mealNote.trim(),
        invitationType: activeSideKey,
        language,
        message: formData.message.trim(),
        attendance: formData.attendance,
        ...(linkedInviteId ? { inviteId: linkedInviteId } : {}),
      };

      const minLoadingDelay = new Promise((resolve) => {
        window.setTimeout(resolve, 750);
      });

      let response;
      if (isEditingWish && confirmedGuest) {
        [response] = await Promise.all([
          rsvpService.updateMyPersonalizedRsvp({
            ...details,
            id: confirmedGuest.id || '',
            originalFullName: confirmedGuest.fullName || '',
            originalSide: confirmedGuest.side || '',
            originalSideId: confirmedGuest.sideId || '',
          }),
          minLoadingDelay,
        ]);
      } else {
        const formSnapshot = JSON.stringify(details);
        if (submission.current?.formSnapshot !== formSnapshot) {
          submission.current = { formSnapshot, id: createSubmissionId() };
        }
        [response] = await Promise.all([
          rsvpService.submitRSVP({ ...details, submissionId: submission.current.id }),
          minLoadingDelay,
        ]);
      }

      const savedRecord = response.guest || { ...details, ...response.confirmation };
      setConfirmedGuest(savedRecord);
      writeCachedRsvp(cacheKey, savedRecord);
      submission.current = null;
      setIsEditingWish(false);
      setSubmitSuccess(true);
      triggerCelebrationFireworks();
    } catch (err) {
      console.error('RSVP submission error:', err);
      if (err?.code === 'RSVP_LOCKED') {
        setServerForcedLocked(true);
        setServerError(t.rsvp.lockedError || t.rsvp.serverErrorFallback);
      } else if (err?.code === 'VALIDATION_NAME') {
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

  // Sample preview wishes ONLY inside Admin Studio iframe when 0 real wishes exist yet
  const displayedWishes = useMemo(() => {
    if (wishesResponse?.key !== wishesKey) return [];
    if (wishesResponse.wishes.length > 0) return wishesResponse.wishes;
    if (!isPreviewEmbed) return [];
    return [
      {
        id: 'preview-1',
        message:
          language === 'en'
            ? 'Wishing both of you a lifetime filled with love, laughter, and endless happiness together!'
            : language === 'zh'
              ? '衷心祝愿你们新婚快乐，百年好合，携手共度温暖幸福的每一天！'
              : 'Chúc hai bạn trăm năm tình viên mãn, bạc đầu nghĩa phu thê, mãi luôn yêu thương và hạnh phúc bên nhau!',
      },
      {
        id: 'preview-2',
        message:
          language === 'en'
            ? 'So happy to witness your beautiful journey. May your new home always shine with peace and joy!'
            : language === 'zh'
              ? '很高兴见证你们的美好爱情，愿你们的小家永远充满欢笑与温馨！'
              : 'Mừng ngày chung đôi của hai bạn! Chúc tổ ấm nhỏ luôn ngập tràn tiếng cười, bình an và yêu thương trọn vẹn.',
      },
      {
        id: 'preview-3',
        message:
          language === 'en'
            ? 'Congratulations to the lovely couple! Wishing you sweet memories and harmony in every chapter ahead.'
            : language === 'zh'
              ? '祝贺一对璧人喜结良缘，愿未来岁月温柔顺遂、琴瑟和鸣！'
              : 'Chúc mừng hạnh phúc cô dâu chú rể! Mong hành trình mới của hai vợ chồng luôn thuận hòa và rực rỡ.',
      },
    ];
  }, [wishesResponse, wishesKey, isPreviewEmbed, language]);

  const firstCoupleShort = isGroomSide ? groom.shortName : bride.shortName;
  const secondCoupleShort = isGroomSide ? bride.shortName : groom.shortName;
  const submitButtonText = isEditingWish
    ? rsvpAttendance.save
    : formData.attendance ? t.rsvp.submitBtn : rsvpAttendance.send;
  const submittingButtonText = isEditingWish
    ? t.rsvp.updatingWish || t.rsvp.confirming
    : t.rsvp.confirming;

  return (
    <section
      className={`${styles.rsvpSection} ${isSideLocked ? styles.rsvpSectionLocked : ''}`}
      id="rsvp"
      aria-label={isSideLocked ? rsvpLockConfig?.thankYouTitle : t.rsvp.formTitle}
      style={
        isSideLocked
          ? {
              '--gratitude-paper': `url("${GRATITUDE_PAPER_URI}")`,
            }
          : undefined
      }
    >
      {/* Iridescent dusty-mauve stationery tabletop backdrop */}
      <img
        src={media?.mother_of_pearl_bg?.src || '/mauve-theme/mother-of-pearl.webp'}
        alt=""
        className={styles.tableBackdrop}
        loading="lazy"
        decoding="async"
      />
      <div className={styles.tableVeil} aria-hidden="true" />

      {isSideLocked ? (
        /* ═══════════════════════════════════════════════════════════════════
           POST-LOCK UI: THANK-YOU LETTER AND GUEST WISHES
           ═══════════════════════════════════════════════════════════════════ */
        <div className={styles.lockedExperienceWrap}>
          {/* Upper Section: Thank You Heading & Gratitude Message from BOTH Bride & Groom */}
          <motion.div
            className={styles.lockedThankYouCard}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className={styles.crestSealWrap} aria-hidden="true">
              <img
                src={media?.wax_seal?.src || '/mauve-theme/wax-seal-hh.webp'}
                alt=""
                className={styles.crestSealImg}
                draggable={false}
              />
            </div>

            <div className={styles.lockedThankYouInner}>
              <h3 className={styles.lockedThankYouHeading}>{rsvpLockConfig?.thankYouTitle}</h3>

              <svg className={styles.letterFlourish} viewBox="0 0 160 22" aria-hidden="true">
                <path d="M1 11h47c15 0 14-10 8-7-8 5 7 16 19 7M159 11h-47c-15 0-14-10-8-7 8 5-7 16-19 7" />
                <path d="M80 4q1 5 5 7-4 2-5 7-1-5-5-7 4-2 5-7Z" />
              </svg>

              <p className={styles.lockedThankYouMessage}>{rsvpLockConfig?.thankYouMessage}</p>

              <p className={styles.lockedCoupleSignature}>
                <span>{firstCoupleShort}</span>
                <i aria-hidden="true">&amp;</i>
                <span>{secondCoupleShort}</span>
              </p>
            </div>
          </motion.div>

          {displayedWishes.length > 0 ? (
            <WeddingWishes key={wishesKey} wishes={displayedWishes} language={language} />
          ) : !loadingWishes ? (
            <p className={styles.lockedEmptyNote}>{t.rsvp.lockedEmptyWishes}</p>
          ) : null}
        </div>
      ) : (
        /* ═══════════════════════════════════════════════════════════════════
           OPEN RSVP FORM & PERSONALIZED WISH PERSISTENCE / EDIT / UNDO
           ═══════════════════════════════════════════════════════════════════ */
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
            <div className={styles.underCardBack} aria-hidden="true" />
            <div className={styles.underCardMid} aria-hidden="true" />

            <div className={styles.stationeryCard}>
              <div className={styles.crestSealWrap} aria-hidden="true">
                <img
                  src={media?.wax_seal?.src || '/mauve-theme/wax-seal-hh.webp'}
                  alt=""
                  className={styles.crestSealImg}
                  draggable={false}
                />
              </div>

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

                      {serverError && <div className={styles.serverErrorBox}>{serverError}</div>}

                      <fieldset className={styles.attendance} disabled={isSubmitting}>
                        <legend>{rsvpAttendance.rsvpQuestion}</legend>
                        <div className={styles.attendanceChoices}>
                          {[true, false].map((attending) => (
                            <label key={String(attending)} className={styles.attendanceChoice}>
                              <input
                                type="radio"
                                name="attendance"
                                value={String(attending)}
                                checked={formData.attendance === attending}
                                onChange={() => setFormData((prev) => ({ ...prev, attendance: attending }))}
                              />
                              <span>{attending ? rsvpAttendance.rsvpYes : rsvpAttendance.rsvpNo}</span>
                            </label>
                          ))}
                        </div>
                      </fieldset>

                      {/* Two-column horizontal split on Desktop; vertical stacked flow on Mobile/Tablet */}
                      <div className={styles.formColumns}>
                        <div className={styles.leftColumn}>
                          <h4 className={styles.desktopColHeading}>{guestInfoHeading}</h4>

                          {/* 1. Full Name */}
                          <div className={styles.fieldRow}>
                            <label htmlFor="fullName" className={styles.fieldLabel}>
                              {t.rsvp.nameLabel}
                            </label>
                            <input
                              type="text"
                              id="fullName"
                              name="fullName"
                              value={isPersonalizedCard ? expandGuestTitle(cleanPersonalizedGuest) : formData.fullName}
                              onChange={handleChange}
                              placeholder={t.rsvp.namePlaceholder}
                              className={`${styles.paperInput} ${
                                isPersonalizedCard ? styles.paperInputLocked : ''
                              } ${errors.fullName ? styles.inputError : ''}`}
                              readOnly={isPersonalizedCard}
                              aria-readonly={isPersonalizedCard || undefined}
                              tabIndex={isPersonalizedCard ? -1 : undefined}
                              disabled={isSubmitting}
                              autoComplete="name"
                              required
                            />
                            {errors.fullName && (
                              <span className={styles.errorText}>{errors.fullName}</span>
                            )}
                          </div>

                          {/* 2. Guest Side — Printed RSVP Checkbox Chips */}
                          {sideOptions.length > 0 && (
                            <div className={styles.fieldRow}>
                              <span className={styles.fieldLabel}>{t.rsvp.sideLabel}</span>
                              <div
                                className={styles.sideChoices}
                                role="radiogroup"
                                aria-label={t.rsvp.sideLabel}
                              >
                                {sideOptions.map((option) => {
                                  const isSelected = selectedOption?.id === option.id;
                                  return (
                                    <button
                                      key={option.id}
                                      type="button"
                                      role="radio"
                                      aria-checked={isSelected}
                                      className={`${styles.sideChoiceBtn} ${
                                        isSelected ? styles.sideChoiceActive : ''
                                      }`}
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

                          {/* 3. Number of Guests (Under Guest Side on Desktop & Mobile) */}
                          {showGuestCountField && (
                            <div className={styles.fieldRow}>
                              <label htmlFor="guestCount" className={styles.fieldLabel}>
                                {rsvpGuestCountConfig?.label || t.rsvp.guestCountLabel || 'Số người tham dự *'}
                              </label>
                              <select
                                id="guestCount"
                                name="guestCount"
                                value={formData.guestCount}
                                onChange={handleChange}
                                className={`${styles.paperSelect} ${
                                  !formData.guestCount ? styles.paperSelectPlaceholder : ''
                                } ${errors.guestCount ? styles.inputError : ''}`}
                                disabled={isSubmitting}
                                required
                              >
                                <option value="">
                                  {rsvpGuestCountConfig?.placeholder ||
                                    t.rsvp.guestCountPlaceholder ||
                                    '-- Chọn số người tham dự --'}
                                </option>
                                {guestCountOptions.map((num) => (
                                  <option key={num} value={String(num)}>
                                    {formatGuestCountLabel(num)}
                                  </option>
                                ))}
                              </select>
                              {errors.guestCount && (
                                <span className={styles.errorText}>{errors.guestCount}</span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className={styles.columnDivider} aria-hidden="true" />

                        <div className={styles.rightColumn}>
                          {/* 4. Meal Preference — Square Vegetarian Checkbox (Appears after selecting guest count) */}
                          {showMealField && (
                            <div className={`${styles.fieldRow} ${styles.mealFieldReveal}`}>
                              <span className={styles.fieldLabel}>
                                {rsvpMealConfig?.label || t.rsvp.mealLabel || 'Phần đồ ăn'}
                              </span>

                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={formData.hasVegetarian}
                                className={`${styles.sideChoiceBtn} ${styles.mealCheckboxBtn} ${
                                  formData.hasVegetarian ? styles.sideChoiceActive : ''
                                }`}
                                onClick={handleToggleVegetarian}
                                disabled={isSubmitting}
                              >
                                <span className={styles.checkboxBox} aria-hidden="true">
                                  {formData.hasVegetarian && <Check size={11} strokeWidth={2.5} />}
                                </span>
                                <span className={styles.sideChoiceText}>{vegCheckboxLabel}</span>
                              </button>

                              {showVegStepper && (
                                <div className={styles.mealSplitWrap}>
                                  <label htmlFor="vegMealCount" className={styles.mealSplitPrompt}>
                                    {vegPromptNodes}
                                  </label>
                                  <div className={styles.mealSplitControls}>
                                    <button
                                      type="button"
                                      className={styles.mealSplitStepBtn}
                                      disabled={isSubmitting || clampedVegCount <= 1}
                                      aria-label="Giảm số người ăn chay"
                                      onClick={() => handleAdjustVegMealCount(clampedVegCount - 1)}
                                    >
                                      −
                                    </button>
                                    <input
                                      id="vegMealCount"
                                      name="vegMealCount"
                                      type="number"
                                      inputMode="numeric"
                                      min={1}
                                      max={parsedGuestCount}
                                      value={clampedVegCount}
                                      disabled={isSubmitting}
                                      className={styles.mealSplitInput}
                                      onChange={(e) => {
                                        const val =
                                          e.target.value === '' ? 1 : parseInt(e.target.value, 10);
                                        handleAdjustVegMealCount(val);
                                      }}
                                    />
                                    <button
                                      type="button"
                                      className={styles.mealSplitStepBtn}
                                      disabled={isSubmitting || clampedVegCount >= parsedGuestCount}
                                      aria-label="Tăng số người ăn chay"
                                      onClick={() => handleAdjustVegMealCount(clampedVegCount + 1)}
                                    >
                                      +
                                    </button>
                                  </div>
                                  <p className={styles.mealSplitPreview}>
                                    {parsedGuestCount - clampedVegCount > 0
                                      ? `${clampedVegCount} ${t.rsvp.mealSplitVegUnit || 'phần chay'} · ${parsedGuestCount - clampedVegCount} ${t.rsvp.mealSplitSavoryUnit || 'phần mặn'}`
                                      : `${clampedVegCount} ${t.rsvp.mealSplitVegUnit || 'phần chay'}`}
                                  </p>
                                </div>
                              )}

                              {formData.hasVegetarian && rsvpMealConfig?.noteEnabled !== false && (
                                <div className={styles.mealNoteWrap}>
                                  <label htmlFor="mealNote" className={styles.mealNoteLabel}>
                                    {rsvpMealConfig?.noteLabel ||
                                      t.rsvp.mealNoteLabel ||
                                      'Ghi chú phần đồ ăn (không bắt buộc)'}
                                  </label>
                                  <textarea
                                    id="mealNote"
                                    name="mealNote"
                                    rows={2}
                                    value={formData.mealNote}
                                    onChange={handleChange}
                                    maxLength={300}
                                    placeholder={
                                      rsvpMealConfig?.notePlaceholder ||
                                      t.rsvp.mealNotePlaceholder ||
                                      'VD: Dị ứng hải sản, không ăn cay...'
                                    }
                                    className={styles.mealNoteInput}
                                    disabled={isSubmitting}
                                  />
                                </div>
                              )}
                            </div>
                          )}

                          {/* 5. Wedding Wish — Ruled Fine Cotton Letter Paper */}
                          <div className={`${styles.fieldRow} ${styles.wishFieldRow}`}>
                            <label htmlFor="message" className={styles.desktopWishHeading}>
                              {desktopWishHeading}
                            </label>
                            <label
                              htmlFor="message"
                              className={`${styles.fieldLabel} ${styles.mobileWishLabel}`}
                            >
                              {t.rsvp.messageLabel}
                            </label>
                            <textarea
                              ref={wishTextareaRef}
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
                        </div>
                      </div>

                      {/* Signature Couture Double-Border Rectangular Letterpress CTA Button */}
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
                          className={`${styles.doubleBorderSubmit} ${
                            isSubmitting ? styles.isSubmitting : ''
                          } ${!isGuestCountValid ? styles.submitDisabled : ''}`}
                          disabled={isSubmitting || !isGuestCountValid}
                          aria-busy={isSubmitting}
                          aria-label={isSubmitting ? submittingButtonText : submitButtonText}
                        >
                          <span className={styles.doubleBorderSubmitInner}>
                            {isSubmitting ? (
                              <>
                                <span className={styles.spinner} aria-hidden="true" />
                                <span className={styles.loadingLabel}>
                                  {String(submittingButtonText || '').replace(/\.+$/, '')}
                                  <span className={styles.loadingDots} aria-hidden="true">
                                    <i>.</i>
                                    <i>.</i>
                                    <i>.</i>
                                  </span>
                                </span>
                              </>
                            ) : (
                              <span>{submitButtonText}</span>
                            )}
                          </span>
                        </button>
                      </motion.div>

                      {isEditingWish && confirmedGuest && (
                        <div className={styles.cancelEditRow}>
                          <button
                            type="button"
                            className={styles.resetLinkBtn}
                            onClick={handleCancelEditWish}
                            disabled={isSubmitting}
                          >
                            {t.rsvp.cancelEditBtn}
                          </button>
                        </div>
                      )}

                      <footer className={styles.cardBottomMark} aria-hidden="true">
                        <span>
                          {firstCoupleShort} &amp; {secondCoupleShort} ·{' '}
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
                      <span className={styles.successHeading}>{confirmedGuest?.attendance === false ? rsvpAttendance.saved : t.rsvp.successHeading}</span>
                      <h3 className={styles.successGuestName}>
                        <span className={styles.thankYouLine}>{t.rsvp.thankYou}</span>
                        {confirmedGuest?.fullName && (
                          <span className={styles.guestNameLine}>{expandGuestTitle(confirmedGuest.fullName)}</span>
                        )}
                      </h3>
                      <div className={styles.headerRule} aria-hidden="true">
                        <span />
                        <i>♡</i>
                        <span />
                      </div>
                      <p className={styles.successMessage}>{confirmedGuest?.attendance === false ? rsvpAttendance.regret : t.rsvp.successMsg}</p>

                      {serverError && <div className={styles.serverErrorBox}>{serverError}</div>}

                      <div className={styles.guestSummary}>
                        <div>
                          <strong>{t.rsvp.guestLabel}</strong> {expandGuestTitle(confirmedGuest?.fullName)}
                        </div>
                        <div>
                          <strong>{t.rsvp.sideSummary}</strong>{' '}
                          {confirmedGuest?.side || selectedOption.label}
                        </div>
                        <div>
                          {confirmedGuest?.attendance === false ? rsvpAttendance.rsvpNo : (
                            <>
                              <strong>{t.rsvp.guestCountSummary || 'Số người tham dự:'}</strong>{' '}
                              {formatGuestCountLabel(confirmedGuest?.guestCount || 1, confirmedGuest?.guestCountPlus ?? Number(confirmedGuest?.guestCount) >= 4)}
                            </>
                          )}
                        </div>
                        {confirmedGuest?.attendance !== false && formatSavedMealLabel(confirmedGuest) && (
                          <div>
                            <strong>{t.rsvp.mealSummary || 'Phần đồ ăn:'}</strong>{' '}
                            {formatSavedMealLabel(confirmedGuest)}
                          </div>
                        )}
                        {confirmedGuest?.attendance !== false && confirmedGuest?.mealNote && (
                          <div>
                            <strong>{t.rsvp.mealNoteSummary || 'Ghi chú phần ăn:'}</strong>{' '}
                            {confirmedGuest.mealNote}
                          </div>
                        )}
                        {confirmedGuest?.message && (
                          <div className={styles.summaryMessageRow}>
                            <strong>{t.rsvp.messageSummary}</strong> “{confirmedGuest.message}”
                          </div>
                        )}
                        <div>
                          <strong>{t.rsvp.statusLabel}</strong> {t.rsvp.statusConfirmed}
                        </div>
                      </div>

                      {/* Guest Actions (Personalized & Public): Edit Wish & Undo to Write New Wish */}
                      {!isSideLocked && confirmedGuest && (
                        <div className={styles.personalizedActionsWrap}>
                          <p className={styles.personalizedSavedNote}>
                            {isPersonalizedCard
                              ? t.rsvp.savedPersonalizedHint
                              : t.rsvp.savedPublicHint || t.rsvp.savedPersonalizedHint}
                          </p>
                          <div className={styles.personalizedActionBtns}>
                            <button
                              type="button"
                              className={styles.personalizedEditBtn}
                              onClick={handleStartEditWish}
                              disabled={isUndoing}
                            >
                              <PenLine size={14} />
                              <span>{rsvpAttendance.edit}</span>
                            </button>
                            <button
                              type="button"
                              className={styles.personalizedUndoBtn}
                              onClick={handleUndoWish}
                              disabled={isUndoing}
                            >
                              <RotateCcw size={14} />
                              <span>{isUndoing ? t.rsvp.undoingWish : t.rsvp.undoWishBtn}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </section>
  );
}
