import { attendanceText } from '../../config/attendanceText';
import { expandGuestTitle } from '../../utils/guestTitle';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { QRCodeCanvas } from 'qrcode.react';
import {
  Home,
  Heart,
  UserCheck,
  Music,
  Users,
  MailCheck,
  Search,
  Play,
  Pause,
  Copy,
  Check,
  ExternalLink,
  Download,
  Trash2,
  Plus,
  RotateCcw,
  Save,
  RefreshCw,
  Smartphone,
  Tablet,
  Monitor,
  Share2,
  Globe,
  Calendar,
  Clock,
  Sparkles,
  Bell,
  Menu,
  X,
  Star,
  FileSpreadsheet,
  Mail,
  BookOpen,
  ChevronDown,
  UserPlus,
  Eye,
  PenLine,
  Image as ImageIcon,
  Upload,
  LockKeyhole,
  Unlock,
  LogOut,
  ShieldCheck,
  KeyRound,
  EyeOff,
  LayoutGrid,
  Ban,
  CheckCircle2,
  Crown,
} from 'lucide-react';
import {
  chineseNames,
  buildLocalizedInviterPresets,
  localizeInviterName,
} from '../../config/chineseInvitation';
import weddingConfig from '../../config/weddingConfig';
import {
  DEFAULT_MEDIA_SLOTS,
  DEFAULT_SECTION_VISIBILITY,
  buildDefaultRsvpMealOptions,
  buildDefaultRsvpSideOptions,
  evaluateSideRsvpLock,
  formatVietnamLockDateTimeLocal,
  parseVietnamLockTimestampMs,
  resolveEffectivePlaylist,
  resolveSectionVisibility,
  useCmsStore,
  saveCmsSettings,
  resetCmsSettings,
  getLegacyCmsSettings,
  recordCreatedInvitation,
  deleteSelectedInvitations,
  updateCreatedInvitation,
  clearCreatedInvitations,
  deleteRsvpConfirmation,
  clearRsvpConfirmations,
  updateRsvpMealAllocation,
  importRsvpConfirmations,
  retryRsvpDelivery,
  syncCmsSettings,
  syncCmsFromServer,
  syncInvitations,
  syncRsvpConfirmations,
  formatAdminDateTime,
  fetchSiteVisits,
} from '../../store/cmsStore';
import { setSafeInvitationParams } from '../../utils/invitationCodec';
import { renderWeddingQrCardDataUrl } from '../../utils/qrInvitationCard';
import {
  ADMIN_SESSION_KEY,
  ADMIN_SESSION_UPDATED,
  getCurrentAdminAccount,
  listAdminAccounts,
  createAdminAccount,
  updateAdminAccount,
  deleteAdminAccount,
  verifyAdminPin,
  logoutAdmin,
} from '../../services/adminSession';
import { downloadExcelFile, buildZipUint8Array } from '../../utils/excelExport';
import styles from './Admin.module.css';

const LANGUAGE_OPTIONS = [
  {
    code: 'vi',
    flag: '🇻🇳',
    name: 'Tiếng Việt',
    badge: 'Mặc định',
  },
  {
    code: 'en',
    flag: '🇬🇧',
    name: 'Tiếng Anh (English)',
    badge: 'Auto Translate',
  },
  {
    code: 'zh',
    flag: '🇨🇳',
    name: 'Tiếng Trung (中文)',
    badge: '自动翻译',
  },
];

const PREFIXES_BY_LANG = {
  vi: ['Bạn', 'Anh', 'Chị', 'Em', 'Vợ chồng', 'Gia đình', 'Cô & Chú', 'Bác'],
  en: ['Mr.', 'Ms.', 'Mrs.', 'Mr. & Mrs.', 'Dr.', 'Family of'],
  zh: ['先生', '女士', '阖家', '亲爱的', '尊敬的'],
};

const ZH_SUFFIX_HONORIFICS = new Set(['先生', '女士', '阖家']);

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Tổng quan', icon: Home },
  { id: 'bride', label: 'Thiệp Cô dâu', icon: Heart },
  { id: 'groom', label: 'Thiệp Chú rể', icon: UserCheck },
  { id: 'images', label: 'Hình ảnh', icon: ImageIcon },
  { id: 'music', label: 'Nhạc nền', icon: Music },
  {
    id: 'guests',
    label: 'Khách mời',
    icon: Users,
    children: [
      { id: 'guests-bride', label: 'Cô dâu', emoji: '👰' },
      { id: 'guests-groom', label: 'Chú rể', emoji: '🤵' },
    ],
  },
  { id: 'rsvp', label: 'Xác nhận tham dự', icon: MailCheck },
];

const VALID_TAB_IDS = new Set([
  'dashboard',
  'bride',
  'groom',
  'images',
  'music',
  'guests-bride',
  'guests-groom',
  'rsvp',
  'super-admin',
]);

const SUPER_ADMIN_SECTION_OPTIONS = [
  {
    key: 'countdown',
    title: 'Khung Đếm ngược (Countdown)',
    desc: 'Đồng hồ đếm ngược ngày giờ cử hành hôn lễ và lời chào cá nhân hóa.',
  },
  {
    key: 'invitation',
    title: 'Thiệp mời chính thức & Gia đình',
    desc: 'Thông tin Nhà Gái, Nhà Trai, thời gian, ngày âm lịch và lời kính mời.',
  },
  {
    key: 'scratch',
    title: 'Khung Cào nhẹ mở ảnh cưới',
    desc: 'Khung ngọc trai tương tác cào mở ảnh cặp đôi trên thiệp.',
  },
  {
    key: 'schedule',
    title: 'Lịch trình buổi lễ (Wedding Schedule)',
    desc: 'Rèm nhung chuyển động và các mốc giờ đón khách, nghi lễ, khai tiệc.',
  },
  {
    key: 'venue',
    title: 'Địa điểm & Bản đồ (Venue & Map)',
    desc: 'Địa chỉ tổ chức, tranh khắc địa điểm và nút chỉ đường Google Maps.',
  },
  {
    key: 'gallery',
    title: 'Album ảnh cưới (Gallery)',
    desc: 'Bộ sưu tập ảnh cưới phân loại theo chủ đề và khung phóng to ảnh.',
  },
  {
    key: 'rsvp',
    title: 'Xác nhận tham dự & Lời chúc (RSVP)',
    desc: 'Biểu mẫu xác nhận tham dự, gửi lời chúc và trình chiếu lời chúc sau khi khóa.',
  },
  {
    key: 'footer',
    title: 'Chân trang & Lời cảm ơn (Footer)',
    desc: 'Lời tri ân cuối thiệp, chữ ký nghệ thuật và nền rèm nhung chân trang.',
  },
];

const MUSIC_CATEGORY_OPTIONS = [
  { id: 'vietnam', label: '🇻🇳 Việt Nam', country: 'Việt Nam' },
  { id: 'au-my', label: '🇺🇸 Âu - Mỹ', country: 'Âu - Mỹ' },
  { id: 'trung-quoc', label: '🇨🇳 Hoa Ngữ', country: 'Trung Quốc' },
  { id: 'han-quoc', label: '🇰🇷 Hàn Quốc', country: 'Hàn Quốc' },
  { id: 'nhat-ban', label: '🇯🇵 Nhật Bản', country: 'Nhật Bản' },
  { id: 'thai-lan', label: '🇹🇭 Thái Lan', country: 'Thái Lan' },
  { id: 'an-do', label: '🇮🇳 Ấn Độ', country: 'Ấn Độ' },
  { id: 'phap', label: '🇫🇷 Pháp', country: 'Pháp' },
  { id: 'y', label: '🇮🇹 Ý', country: 'Ý' },
  { id: 'latin', label: '💃 Latin', country: 'Latin' },
  { id: 'hoa-tau', label: '🎻 Hòa Tấu / Phim', country: 'Hòa Tấu' },
  { id: 'don-khach', label: '🎧 Mở Thiệp', country: 'Mở Thiệp' },
  { id: 'classic', label: '✨ Kinh Điển', country: 'Kinh Điển' },
];

function extractProfileInitials(name = '', fallback = 'AD') {
  const cleaned = String(name || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .trim();
  if (!cleaned) return fallback;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

const SIDE_EDITOR_SECTIONS = [
  { id: 'hero', short: '1. Mở đầu', label: 'Bìa mở đầu & Nghi lễ' },
  { id: 'countdown', short: '2. Đếm ngược', label: 'Khung Đếm ngược' },
  { id: 'invitation', short: '3. Thiệp chính', label: 'Thiệp mời chính & Gia đình' },
  { id: 'schedule', short: '4. Lịch trình', label: 'Lịch trình buổi lễ' },
  { id: 'venue', short: '5. Địa điểm', label: 'Địa điểm, Bản đồ & Liên hệ' },
  { id: 'rsvp', short: '6. RSVP', label: 'Xác nhận tham dự' },
];

const SECTION_LABELS = {
  hero: 'Bìa mở đầu',
  countdown: 'Đếm ngược',
  invitation: 'Thiệp mời chính',
  schedule: 'Lịch trình',
  venue: 'Địa điểm & Bản đồ',
  rsvp: 'Xác nhận RSVP',
  footer: 'Chân trang (Footer)',
};

const DEVICE_VIEWPORTS = {
  mobile: { width: 390, height: 844, bezel: 12, chromeTop: 0, label: '390 × 844' },
  tablet: { width: 820, height: 1180, bezel: 16, chromeTop: 0, label: '820 × 1180' },
  desktop: { width: 1440, height: 860, bezel: 8, chromeTop: 22, label: '1440 × 860' },
};

/**
 * True-proportion hardware viewport emulator (Mobile 390×844 / Tablet 820×1180 / Desktop 1440×860)
 * Dynamically scales the native CSS viewport via ResizeObserver so media queries,
 * 100svh, and aspect-ratio artwork inside the iframe always render at 100% authentic proportions.
 */
function ScaledDeviceFrame({ device = 'mobile', src, iframeKey, iframeRef, title, routeLabel = '/' }) {
  const stageRef = useRef(null);
  const spec = DEVICE_VIEWPORTS[device] || DEVICE_VIEWPORTS.mobile;
  const [scale, setScale] = useState(
    device === 'mobile' ? 0.56 : device === 'tablet' ? 0.44 : 0.34
  );

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;

    const computeScale = () => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const availW = Math.max(120, rect.width - spec.bezel - 12);
      const availH = Math.max(150, rect.height - spec.bezel - spec.chromeTop - 10);
      const next = Math.min(availW / spec.width, availH / spec.height, 1);
      setScale(Math.max(0.18, Number(next.toFixed(4))));
    };

    computeScale();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(computeScale);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', computeScale);
    return () => window.removeEventListener('resize', computeScale);
  }, [device, spec.width, spec.height, spec.bezel, spec.chromeTop]);

  const scaledW = Math.round(spec.width * scale);
  const scaledH = Math.round(spec.height * scale);

  if (device === 'desktop') {
    return (
      <div ref={stageRef} className={styles.emulatorStage}>
        <div
          className={styles.emulatorDesktopShell}
          style={{ width: `${scaledW + spec.bezel}px`, height: `${scaledH + spec.bezel + spec.chromeTop}px` }}
        >
          <div className={styles.emulatorBrowserBar}>
            <div className={styles.browserDots}>
              <span />
              <span />
              <span />
            </div>
            <div className={styles.browserAddressPill}>
              {routeLabel} • {spec.label}
            </div>
          </div>
          <div
            className={styles.emulatorScreenClip}
            style={{
              width: `${scaledW}px`,
              height: `${scaledH}px`,
              borderRadius: '0 0 7px 7px',
            }}
          >
            <iframe
              ref={iframeRef}
              key={iframeKey}
              src={src}
              title={title}
              style={{
                width: `${spec.width}px`,
                height: `${spec.height}px`,
                transform: `scale(${scale})`,
                transformOrigin: '0 0',
                border: 'none',
                display: 'block',
                overflow: 'hidden',
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  const isTablet = device === 'tablet';
  const bezelSide = Math.round(spec.bezel / 2);
  const innerRadius = isTablet
    ? Math.max(12, Math.round(24 * scale))
    : Math.max(16, Math.round(34 * scale));
  const outerRadius = innerRadius + bezelSide;

  return (
    <div ref={stageRef} className={styles.emulatorStage}>
      <div
        className={`${styles.emulatorPhoneShell} ${isTablet ? styles.emulatorTabletShell : ''}`}
        style={{
          '--bezel-w': `${bezelSide}px`,
          width: `${scaledW + spec.bezel}px`,
          height: `${scaledH + spec.bezel}px`,
          borderRadius: `${outerRadius}px`,
        }}
      >
        <div
          className={styles.emulatorScreenClip}
          style={{
            width: `${scaledW}px`,
            height: `${scaledH}px`,
            borderRadius: `${innerRadius}px`,
          }}
        >
          <iframe
            ref={iframeRef}
            key={iframeKey}
            src={src}
            title={title}
            style={{
              width: `${spec.width}px`,
              height: `${spec.height}px`,
              transform: `scale(${scale})`,
              transformOrigin: '0 0',
              border: 'none',
              display: 'block',
              overflow: 'hidden',
            }}
          />
        </div>
      </div>
    </div>
  );
}

function splitIsoToDateAndTime(isoStr = '', fallbackDate = '2027-01-17', fallbackTime = '11-20-00') {
  const raw = String(isoStr || '').trim();
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})[T\s]+(\d{1,2})[-:](\d{2})(?:[-:](\d{2}))?/);
  if (m) {
    const [, datePart, hh, mm, ss = '00'] = m;
    return {
      datePart,
      timePart: `${String(hh).padStart(2, '0')}-${mm}-${ss}`,
    };
  }
  return { datePart: fallbackDate, timePart: fallbackTime };
}

function buildIsoFromDateAndTime(datePart = '', timePart = '') {
  const dMatch = String(datePart || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const tMatch = String(timePart || '')
    .trim()
    .match(/^(\d{1,2})[-:](\d{1,2})(?:[-:](\d{1,2}))?$/);
  if (!dMatch || !tMatch) return null;

  const yyyy = dMatch[1];
  const mo = String(Math.min(12, Math.max(1, Number(dMatch[2])))).padStart(2, '0');
  const dd = String(Math.min(31, Math.max(1, Number(dMatch[3])))).padStart(2, '0');
  const hh = String(Math.min(23, Math.max(0, Number(tMatch[1])))).padStart(2, '0');
  const mi = String(Math.min(59, Math.max(0, Number(tMatch[2])))).padStart(2, '0');
  const ss = String(Math.min(59, Math.max(0, Number(tMatch[3] ?? 0)))).padStart(2, '0');
  return `${yyyy}-${mo}-${dd}T${hh}:${mi}:${ss}+07:00`;
}

function CountdownDateTimeFields({ isoDate, isGroom, onChangeIso }) {
  const fallbackDate = isGroom ? '2027-01-24' : '2027-01-17';
  const fallbackTime = isGroom ? '17-30-00' : '11-20-00';
  const parsed = useMemo(
    () => splitIsoToDateAndTime(isoDate, fallbackDate, fallbackTime),
    [isoDate, fallbackDate, fallbackTime]
  );

  const [dateInput, setDateInput] = useState(parsed.datePart);
  const [timeInput, setTimeInput] = useState(parsed.timePart);
  const datePickerRef = useRef(null);
  const timePickerRef = useRef(null);
  const dateFocusedRef = useRef(false);
  const timeFocusedRef = useRef(false);

  // Only sync external isoDate changes when the user is NOT actively typing in the field
  useEffect(() => {
    if (!dateFocusedRef.current) {
      setDateInput(parsed.datePart);
    }
  }, [parsed.datePart]);

  useEffect(() => {
    if (!timeFocusedRef.current) {
      setTimeInput(parsed.timePart);
    }
  }, [parsed.timePart]);

  const tryCommitLive = (nextDate, nextTime) => {
    const isCompleteDate = /^\d{4}-\d{2}-\d{2}$/.test(String(nextDate || '').trim());
    const isCompleteTime = /^\d{2}[-:]\d{2}[-:]\d{2}$/.test(String(nextTime || '').trim());
    if (!isCompleteDate || !isCompleteTime) return;
    const built = buildIsoFromDateAndTime(nextDate, nextTime);
    if (built) onChangeIso(built);
  };

  const nativeTimeValue = useMemo(() => {
    const m = String(timeInput || '').trim().match(/^(\d{1,2})[-:](\d{1,2})(?:[-:](\d{1,2}))?$/);
    if (!m) return parsed.timePart.replace(/-/g, ':');
    const hh = String(Math.min(23, Math.max(0, Number(m[1])))).padStart(2, '0');
    const mm = String(Math.min(59, Math.max(0, Number(m[2])))).padStart(2, '0');
    const ss = String(Math.min(59, Math.max(0, Number(m[3] ?? 0)))).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }, [timeInput, parsed.timePart]);

  return (
    <div className={styles.fieldGrid2}>
      <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
        <label>Ngày cưới (yyyy-mm-dd)</label>
        <div className={styles.dateInputWrap}>
          <input
            type="text"
            className={`${styles.textInput} ${styles.dateTextInputWithBtn}`}
            placeholder="2027-01-24"
            value={dateInput}
            onFocus={() => {
              dateFocusedRef.current = true;
            }}
            onChange={(e) => {
              const v = e.target.value;
              setDateInput(v);
              tryCommitLive(v, timeInput);
            }}
            onBlur={() => {
              dateFocusedRef.current = false;
              const built = buildIsoFromDateAndTime(dateInput, timeInput);
              if (built) {
                onChangeIso(built);
                const norm = splitIsoToDateAndTime(built, fallbackDate, fallbackTime);
                setDateInput(norm.datePart);
              } else {
                setDateInput(parsed.datePart);
              }
            }}
          />
          <button
            type="button"
            className={styles.calendarIconBtn}
            title="Chọn ngày trên lịch"
            onClick={() => {
              if (datePickerRef.current?.showPicker) {
                datePickerRef.current.showPicker();
              } else {
                datePickerRef.current?.focus();
              }
            }}
          >
            <Calendar size={14} />
          </button>
          <input
            ref={datePickerRef}
            type="date"
            className={styles.hiddenNativeDate}
            tabIndex={-1}
            aria-hidden="true"
            value={/^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? dateInput : parsed.datePart}
            onChange={(e) => {
              const v = e.target.value;
              if (v) {
                setDateInput(v);
                const built = buildIsoFromDateAndTime(v, timeInput);
                if (built) onChangeIso(built);
              }
            }}
          />
        </div>
      </div>

      <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
        <label>Giờ - Phút - Giây (hh-mm-ss)</label>
        <div className={styles.dateInputWrap}>
          <input
            type="text"
            className={`${styles.textInput} ${styles.dateTextInputWithBtn}`}
            placeholder="11-30-00"
            value={timeInput}
            onFocus={() => {
              timeFocusedRef.current = true;
            }}
            onChange={(e) => {
              const v = e.target.value;
              setTimeInput(v);
              tryCommitLive(dateInput, v);
            }}
            onBlur={() => {
              timeFocusedRef.current = false;
              const built = buildIsoFromDateAndTime(dateInput, timeInput);
              if (built) {
                onChangeIso(built);
                const norm = splitIsoToDateAndTime(built, fallbackDate, fallbackTime);
                setTimeInput(norm.timePart);
              } else {
                setTimeInput(parsed.timePart);
              }
            }}
          />
          <button
            type="button"
            className={styles.calendarIconBtn}
            title="Chọn giờ trên đồng hồ"
            onClick={() => {
              if (timePickerRef.current?.showPicker) {
                timePickerRef.current.showPicker();
              } else {
                timePickerRef.current?.focus();
              }
            }}
          >
            <Clock size={14} />
          </button>
          <input
            ref={timePickerRef}
            type="time"
            step="1"
            className={styles.hiddenNativeDate}
            tabIndex={-1}
            aria-hidden="true"
            value={nativeTimeValue}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw) {
                const parts = raw.split(':');
                const formatted = `${parts[0] || '00'}-${parts[1] || '00'}-${parts[2] || '00'}`;
                setTimeInput(formatted);
                const built = buildIsoFromDateAndTime(dateInput, formatted);
                if (built) onChangeIso(built);
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}

function resolveInitialTab(pathname = '', search = '') {
  const p = pathname.toLowerCase();
  if (/\/(chu-re|nha-trai|groom)(\/|$)/.test(p)) return 'groom';
  if (/\/(co-dau|nha-gai|bride)(\/|$)/.test(p)) return 'bride';
  const params = new URLSearchParams(search);
  const t = (params.get('tab') || '').toLowerCase();
  if (t === 'guests') return 'guests-bride';
  if (VALID_TAB_IDS.has(t)) return t;
  return 'dashboard';
}

function downloadCsv(filename, headers, rows) {
  const escapeCsv = (val) => {
    const text = String(val ?? '');
    const literal = typeof val === 'string' && /^[\s\uFEFF]*[=+@\-]/.test(text) ? `'${text}` : text;
    return `"${literal.replace(/"/g, '""')}"`;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function normalizeGuestName(value) {
  return String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function InvitationPageCheckbox({ checked, mixed, disabled, onChange }) {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed;
  }, [mixed]);

  return (
    <input
      ref={ref}
      className={styles.invSelectionCheckbox}
      type="checkbox"
      aria-label="Chọn tất cả thiệp trên trang này"
      aria-checked={mixed ? 'mixed' : checked}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

function initialInvitationDetails(action, settings) {
  const { invitation, side } = action;
  const lang = LANGUAGE_OPTIONS.find(({ code }) => code === invitation.lang)?.code || 'vi';
  const inviter = invitation.inviter || '';
  const localizedInviter = normalizeGuestName(localizeInviterName(inviter, lang, settings));
  const inviterIndex = buildLocalizedInviterPresets(side, lang, settings).findIndex(
    (preset) => normalizeGuestName(preset) === localizedInviter
  );
  return {
    guestName: invitation.guestName || '',
    lang,
    inviterPreset: inviterIndex === -1 ? 'custom' : String(inviterIndex),
    customInviter: inviterIndex === -1 ? inviter : '',
    songId: invitation.songId || '',
  };
}

function InvitationActionDialog({ action, onConfirm, onDismiss, playlist, settings }) {
  const dialogRef = useRef(null);
  const initialFocusRef = useRef(null);
  const isEdit = action.type === 'edit';
  const [initialDetails] = useState(() => isEdit ? initialInvitationDetails(action, settings) : null);
  const [details, setDetails] = useState(initialDetails);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const presets = isEdit ? buildLocalizedInviterPresets(action.side, details.lang, settings) : [];
  const previousInviter = action.invitation?.inviter || '';
  const customInviter = details?.customInviter.trim().normalize('NFC') || '';
  const sameInviter = isEdit && details.inviterPreset === initialDetails.inviterPreset && (
    details.inviterPreset === 'custom'
      ? customInviter === initialDetails.customInviter.trim().normalize('NFC')
      : details.lang === initialDetails.lang
  );
  const inviter = sameInviter ? previousInviter : (presets[details?.inviterPreset] || customInviter);
  const lang = LANGUAGE_OPTIONS.find(({ code }) => code === details?.lang);
  const previousSong = initialDetails?.songId && !playlist.some(({ id }) => id === initialDetails.songId)
    ? { id: initialDetails.songId, title: action.invitation.songTitle, artist: action.invitation.songArtist }
    : null;
  const song = isEdit
    ? (playlist.find(({ id }) => id === details.songId) || previousSong)
    : null;
  const guestName = details?.guestName.trim().normalize('NFC') || '';
  const hasChanges = isEdit && (
    guestName !== initialDetails.guestName.trim().normalize('NFC') || inviter !== previousInviter ||
    details.lang !== initialDetails.lang || details.songId !== initialDetails.songId
  );
  const validDetails = isEdit && Boolean(
    lang && guestName && guestName.length <= 160 && inviter.length <= 160 &&
    (inviter || !previousInviter) && (!details.songId || song?.id === details.songId) &&
    details.songId.length <= 120 && !/[\x00-\x1F\x7F]/.test(guestName + inviter)
  );
  const canSubmit = !submitting && (!isEdit || (hasChanges && validDetails));

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    initialFocusRef.current?.focus();
    return () => dialog.close();
  }, []);

  const dismiss = () => {
    if (!submitting) onDismiss();
  };

  const updateDetails = (field, value) => {
    setDetails((current) => ({ ...current, [field]: value }));
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError('');
    try {
      if (isEdit) {
        const { invitation } = action;
        const sameLanguage = details.lang === initialDetails.lang;
        const sameSong = details.songId === initialDetails.songId;
        await onConfirm({
          guestName,
          inviter,
          lang: lang.code,
          langLabel: (sameLanguage ? invitation.langLabel : '') || lang.name,
          langFlag: (sameLanguage ? invitation.langFlag : '') || lang.flag,
          songId: details.songId,
          songTitle: (sameSong ? invitation.songTitle : '') || song?.title || '',
          songArtist: (sameSong ? invitation.songArtist : undefined) ?? song?.artist ?? '',
        });
      } else {
        await onConfirm();
      }
      onDismiss();
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          (isEdit
            ? 'Chưa thể cập nhật thiệp mời. Vui lòng thử lại.'
            : 'Chưa thể xóa thiệp mời. Vui lòng thử lại.')
      );
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className={`${styles.pinModalCard} ${styles.invActionDialog} ${isEdit ? styles.invDetailsDialog : ''}`}
      aria-labelledby="inv-action-title"
      aria-describedby={isEdit ? undefined : 'inv-action-description'}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
    >
      <form onSubmit={handleSubmit} aria-busy={submitting}>
        <h3 id="inv-action-title" className={styles.pinModalTitle}>{action.title}</h3>
        {isEdit ? (
          <fieldset className={styles.invDetailsFields} disabled={submitting}>
            <label className={styles.invDetailsFull}>
              <span className={styles.pinModalLabel}>Tên khách mời</span>
              <input
                ref={initialFocusRef}
                className={styles.textInput}
                type="text"
                required
                maxLength={160}
                value={details.guestName}
                onChange={(event) => updateDetails('guestName', event.target.value)}
              />
            </label>
            <label>
              <span className={styles.pinModalLabel}>Ngôn ngữ</span>
              <select
                className={styles.textInput}
                value={details.lang}
                onChange={(event) => updateDetails('lang', event.target.value)}
              >
                {LANGUAGE_OPTIONS.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
            <label>
              <span className={styles.pinModalLabel}>Người mời</span>
              <select
                className={styles.textInput}
                value={details.inviterPreset}
                onChange={(event) => updateDetails('inviterPreset', event.target.value)}
              >
                {presets.map((name, index) => <option key={index} value={String(index)}>{name}</option>)}
                <option value="custom">Người mời khác</option>
              </select>
            </label>
            {details.inviterPreset === 'custom' && (
              <label className={styles.invDetailsFull}>
                <span className={styles.pinModalLabel}>Tên người mời</span>
                <input
                  className={styles.textInput}
                  type="text"
                  required={Boolean(previousInviter)}
                  maxLength={160}
                  value={details.customInviter}
                  onChange={(event) => updateDetails('customInviter', event.target.value)}
                />
              </label>
            )}
            <label className={styles.invDetailsFull}>
              <span className={styles.pinModalLabel}>Nhạc nền</span>
              <select
                className={styles.textInput}
                value={details.songId}
                onChange={(event) => updateDetails('songId', event.target.value)}
              >
                {!initialDetails.songId && <option value="">Nhạc mặc định</option>}
                {previousSong && (
                  <option value={previousSong.id}>{previousSong.title || previousSong.id} (đã ngừng dùng)</option>
                )}
                {playlist.map(({ id, title, artist }) => (
                  <option key={id} value={id}>{artist ? `${title} — ${artist}` : title}</option>
                ))}
              </select>
            </label>
          </fieldset>
        ) : (
          <p id="inv-action-description" className={styles.pinModalDesc}>{action.description}</p>
        )}
        {error && <p id="inv-action-error" className={styles.pinModalError} role="alert">{error}</p>}
        <div className={styles.pinModalFooter}>
          <button
            ref={isEdit ? undefined : initialFocusRef}
            type="button"
            className={styles.pinModalCancelBtn}
            onClick={dismiss}
            disabled={submitting}
          >
            Hủy bỏ
          </button>
          <button
            type="submit"
            className={isEdit ? styles.btnPrimary : styles.pinModalConfirmBtn}
            disabled={!canSubmit}
          >
            {isEdit ? <Save size={14} /> : <Trash2 size={14} />}
            {submitting ? (isEdit ? 'Đang lưu…' : 'Đang xóa…') : action.confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}

const inviteIdPattern = /^inv_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function createInvitationId() {
  if (globalThis.crypto.randomUUID) return `inv_${globalThis.crypto.randomUUID()}`;

  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `inv_${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function withInvitationId(baseGuestUrl, id) {
  const url = new URL(baseGuestUrl);
  url.searchParams.set('inviteId', id);
  return url.toString();
}

const invitationStatusLabels = { confirmed: 'Đã xác nhận', declined: 'Không tham dự' };

function getInvitationStatuses(side, sideInvitations, rsvps) {
  const latestById = new Map();
  const latestLegacyByName = new Map();
  for (const rsvp of rsvps) {
    if (rsvp.invitationType !== side) continue;
    const byIdentity = rsvp.invitationId ? latestById : latestLegacyByName;
    const key = rsvp.invitationId || normalizeGuestName(rsvp.fullName);
    if (!key) continue;

    const submittedAt = Date.parse(rsvp.submittedAt) || 0;
    const previous = byIdentity.get(key);
    if (!previous || submittedAt > previous.submittedAt) {
      byIdentity.set(key, { submittedAt, attendance: rsvp.attendance });
    }
  }

  const namesByInvitation = new Map();
  const invitationCountsByName = new Map();
  for (const item of sideInvitations) {
    const previousNames = Array.isArray(item.previousGuestNames) ? item.previousGuestNames : [];
    const names = new Set([item.guestName, ...previousNames].map(normalizeGuestName).filter(Boolean));
    namesByInvitation.set(item.id, names);
    for (const name of names) {
      invitationCountsByName.set(name, (invitationCountsByName.get(name) || 0) + 1);
    }
  }

  const statuses = new Map();
  const recordStatus = (id, response) => {
    if (response?.attendance === true) statuses.set(id, 'confirmed');
    if (response?.attendance === false) statuses.set(id, 'declined');
  };
  for (const item of sideInvitations) {
    const directRsvp = latestById.get(item.id);
    if (directRsvp) {
      recordStatus(item.id, directRsvp);
      continue;
    }
    if (inviteIdPattern.test(item.id)) continue;

    let latestLegacyRsvp;
    for (const name of namesByInvitation.get(item.id)) {
      if (invitationCountsByName.get(name) !== 1) continue;
      const rsvp = latestLegacyByName.get(name);
      if (rsvp && (!latestLegacyRsvp || rsvp.submittedAt > latestLegacyRsvp.submittedAt)) {
        latestLegacyRsvp = rsvp;
      }
    }
    recordStatus(item.id, latestLegacyRsvp);
  }
  return statuses;
}

function isMutualRsvpRecord(item) {
  if (!item) return false;
  if (item.makeStatus === 'skipped') return true;
  const raw = String(item.side || '').trim().toLowerCase();
  if (!raw) return false;
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  return (
    ascii.includes('ban chung') ||
    ascii.includes('khach chung') ||
    ascii.includes('ca hai') ||
    ascii.includes('ca 2') ||
    /\b(mutual|both)\b/i.test(raw) ||
    /共同好友|双方/.test(raw)
  );
}

function extractRsvpOptionTexts(opt) {
  if (!opt) return [];
  if (typeof opt.label === 'string') return [opt.label.trim()].filter(Boolean);
  if (opt.label && typeof opt.label === 'object') {
    return [opt.label.vi, opt.label.en, opt.label.zh]
      .map((v) => String(v || '').trim())
      .filter(Boolean);
  }
  return [];
}

function resolveRsvpGuestGroup(item, sideOptionsSources = []) {
  if (!item) return 'bride';
  const rawSideId = String(item.sideId || '').trim().toLowerCase();
  if (rawSideId === 'bride' || rawSideId === 'groom' || rawSideId === 'mutual') {
    return rawSideId;
  }
  if (item.makeStatus === 'skipped' || item.skippedMake === true) {
    return 'mutual';
  }

  const raw = String(item.side || '').trim();
  const rawLower = raw.toLowerCase();

  // Match against any customized option labels saved in settings / draft
  if (rawLower && Array.isArray(sideOptionsSources)) {
    for (const list of sideOptionsSources) {
      if (!Array.isArray(list)) continue;
      for (const opt of list) {
        if (!opt?.id) continue;
        const texts = extractRsvpOptionTexts(opt).map((t) => t.toLowerCase());
        if (texts.includes(rawLower)) {
          if (opt.id === 'bride' || opt.id === 'groom' || opt.id === 'mutual') {
            return opt.id;
          }
          return opt.id;
        }
      }
    }
  }

  if (isMutualRsvpRecord(item)) return 'mutual';

  const ascii = rawLower
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

  const mentionsGroom =
    ascii.includes('nha trai') ||
    ascii.includes('chu re') ||
    /\bgroom\b/i.test(rawLower) ||
    /新郎|男方/.test(rawLower);
  const mentionsBride =
    ascii.includes('nha gai') ||
    ascii.includes('co dau') ||
    /\bbride\b/i.test(rawLower) ||
    /新娘|女方/.test(rawLower);

  if (mentionsGroom && !mentionsBride) return 'groom';
  if (mentionsBride && !mentionsGroom) return 'bride';

  return item.invitationType === 'groom' ? 'groom' : 'bride';
}

function rsvpDeliveryLabel(status, side = '') {
  if (status === 'sent') return 'Đã gửi Make';
  if (status === 'skipped' || isMutualRsvpRecord({ side })) return 'Bạn chung';
  if (status === 'pending') return 'Chờ gửi Make';
  return 'Dữ liệu đã nhập';
}

function extractGivenName(nameStr = '', fallback = '') {
  const tokens = String(nameStr || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return tokens.length > 0 ? tokens[tokens.length - 1] : fallback;
}

function extractAsciiInitial(nameStr = '', fallback = 'H') {
  const given = extractGivenName(nameStr, fallback);
  const folded = String(given || fallback)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'D')
    .trim();
  const firstLetter = folded.match(/[A-Za-z]/)?.[0];
  return (firstLetter || fallback || 'H').toUpperCase();
}

function hasSettingsChanges(draft, base) {
  return draft !== base && JSON.stringify({ ...draft, updatedAt: null }) !== JSON.stringify({ ...base, updatedAt: null });
}

function compressImageFileToDataUrl(file, maxDim = 1500, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Vui lòng chọn tệp hình ảnh hợp lệ.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (file.type === 'image/svg+xml' || file.type === 'image/gif') {
        resolve(rawDataUrl);
        return;
      }
      const img = new window.Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          const scale = Math.min(1, maxDim / Math.max(w, h, 1));
          const cw = Math.max(1, Math.round(w * scale));
          const ch = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, cw, ch);
          const webp = canvas.toDataURL('image/webp', quality);
          resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

const PAGE_SIZE_OPTIONS = [30, 50, 70, 100];

function buildPaginationTokens(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const tokens = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) tokens.push('ellipsis-left');
  for (let p = left; p <= right; p += 1) {
    tokens.push(p);
  }
  if (right < totalPages - 1) tokens.push('ellipsis-right');
  tokens.push(totalPages);
  return tokens;
}

function PaginationBar({
  totalItems,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
  unitLabel = 'mục',
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(safePage * pageSize, totalItems);
  const tokens = buildPaginationTokens(safePage, totalPages);

  return (
    <div className={styles.paginationFooter}>
      <div className={styles.paginationMetaLeft}>
        <span className={styles.paginationRangeText}>
          Hiển thị <strong>{startIdx}–{endIdx}</strong> / <strong>{totalItems}</strong> {unitLabel}
        </span>

        <div className={styles.pageSizeGroup}>
          <span className={styles.pageSizeLabel}>Mỗi trang:</span>
          <div className={styles.pageSizePills} role="group" aria-label="Số lượng hiển thị mỗi trang">
            {PAGE_SIZE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                className={`${styles.pageSizePill} ${
                  pageSize === opt ? styles.pageSizePillActive : ''
                }`}
                onClick={() => {
                  if (opt !== pageSize) {
                    onPageSizeChange(opt);
                  }
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.pageBtns}>
        {totalPages > 3 && (
          <button
            type="button"
            title="Trang đầu"
            disabled={safePage <= 1}
            onClick={() => onPageChange(1)}
          >
            «
          </button>
        )}
        <button
          type="button"
          title="Trang trước"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
        >
          ‹
        </button>
        {tokens.map((tok) =>
          typeof tok === 'string' ? (
            <span key={tok} className={styles.pageEllipsis}>
              …
            </span>
          ) : (
            <button
              key={tok}
              type="button"
              className={tok === safePage ? styles.pageBtnActive : ''}
              onClick={() => onPageChange(tok)}
            >
              {tok}
            </button>
          )
        )}
        <button
          type="button"
          title="Trang tiếp"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
        >
          ›
        </button>
        {totalPages > 3 && (
          <button
            type="button"
            title="Trang cuối"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(totalPages)}
          >
            »
          </button>
        )}
      </div>
    </div>
  );
}

export default function Admin() {
  const location = useLocation();
  const navigate = useNavigate();
  const { settings, settingsRevision, invitations, rsvps, hydratedFromServer } = useCmsStore();

  const [currentAdmin, setCurrentAdmin] = useState(() => getCurrentAdminAccount());
  const isSuperAdmin = currentAdmin?.role === 'super_admin';

  useEffect(() => {
    const syncAccount = () => setCurrentAdmin(getCurrentAdminAccount());
    const onStorage = (e) => {
      if (e.key === ADMIN_SESSION_KEY || e.key === null) syncAccount();
    };
    window.addEventListener(ADMIN_SESSION_UPDATED, syncAccount);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ADMIN_SESSION_UPDATED, syncAccount);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const [activeTab, setActiveTab] = useState(() =>
    resolveInitialTab(location.pathname, location.search)
  );
  const [guestsMenuOpen, setGuestsMenuOpen] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const [editor, setEditor] = useState(() => ({ draft: settings, base: settings, revision: settingsRevision }));
  const { draft } = editor;
  const playlist = useMemo(
    () => resolveEffectivePlaylist(draft?.music || settings?.music),
    [draft?.music, settings?.music]
  );

  useEffect(() => {
    if (!isSuperAdmin && activeTab === 'super-admin') {
      setActiveTab('dashboard');
      navigate('/admin', { replace: true });
    }
  }, [isSuperAdmin, activeTab, navigate]);
  const setDraft = useCallback((update) => {
    setEditor((current) => ({ ...current, draft: update(current.draft) }));
  }, []);
  const [legacySettings] = useState(getLegacyCmsSettings);
  const [legacySettingsLoaded, setLegacySettingsLoaded] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [rsvpAction, setRsvpAction] = useState(false);
  const savingSettingsRef = useRef(false);
  useEffect(() => {
    setEditor((current) => {
      if (!hasSettingsChanges(current.draft, current.base)) {
        return { draft: settings, base: settings, revision: settingsRevision };
      }
      if (current.revision === null && settingsRevision !== null) {
        return { ...current, base: settings, revision: settingsRevision };
      }
      return current;
    });
  }, [settings, settingsRevision]);

  const isDirty = useMemo(() => hasSettingsChanges(draft, editor.base), [draft, editor.base]);
  const hasUnsyncedInvitations = useMemo(
    () => invitations.some((item) => item?.syncedToDb === false),
    [invitations]
  );
  const syncStatusState =
    savingSettings || syncing
      ? 'syncing'
      : hydratedFromServer && !isDirty && !hasUnsyncedInvitations
        ? 'synced'
        : 'unsynced';

  // Sync URL route (/admin/co-dau, /admin/chu-re) if navigated externally
  useEffect(() => {
    const target = resolveInitialTab(location.pathname, location.search);
    setActiveTab(target);
  }, [location.pathname, location.search]);

  const switchTab = (tabId) => {
    const resolved = tabId === 'guests' ? 'guests-bride' : tabId;
    setActiveTab(resolved);
    if (resolved === 'guests-bride' || resolved === 'guests-groom') {
      setGuestsMenuOpen(true);
    }
    setSidebarOpen(false);
    if (resolved === 'bride') {
      navigate('/admin/co-dau', { replace: true });
    } else if (resolved === 'groom') {
      navigate('/admin/chu-re', { replace: true });
    } else {
      navigate(resolved === 'dashboard' ? '/admin' : `/admin?tab=${resolved}`, { replace: true });
    }
  };

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToastMessage(''), 3000);
  }, []);

  useEffect(() => {
    void syncCmsFromServer(true).catch(() => {});
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncCmsFromServer().catch(() => {});
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, []);

  // ── Super Admin: Sub-Admin Accounts, Section Visibility & Custom Music Manager ──
  const [adminAccounts, setAdminAccounts] = useState([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminPin, setNewAdminPin] = useState('');
  const [showNewAdminPin, setShowNewAdminPin] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState(null);
  const [editAccountName, setEditAccountName] = useState('');
  const [editAccountPin, setEditAccountPin] = useState('');
  const [busyAccountId, setBusyAccountId] = useState('');
  const [visibilitySide, setVisibilitySide] = useState('bride');

  const [showAddSongForm, setShowAddSongForm] = useState(false);
  const [newSongTitle, setNewSongTitle] = useState('');
  const [newSongArtist, setNewSongArtist] = useState('');
  const [newSongSrc, setNewSongSrc] = useState('');
  const [newSongCategory, setNewSongCategory] = useState('vietnam');
  const [newSongCountry, setNewSongCountry] = useState('Việt Nam');
  const [newSongDuration, setNewSongDuration] = useState('1:06');

  const fetchAdminAccounts = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingAccounts(true);
    try {
      const list = await listAdminAccounts();
      setAdminAccounts(list);
    } catch (err) {
      showToast(err?.message || 'Chưa tải được danh sách tài khoản Admin.');
    } finally {
      setLoadingAccounts(false);
    }
  }, [isSuperAdmin, showToast]);

  const [siteVisits, setSiteVisits] = useState({
    bride: { viewCount: 0, lastViewedAt: null },
    groom: { viewCount: 0, lastViewedAt: null },
    total: 0,
  });
  const [loadingVisits, setLoadingVisits] = useState(false);

  const refreshSiteVisits = useCallback(async () => {
    setLoadingVisits(true);
    try {
      const visits = await fetchSiteVisits();
      setSiteVisits(visits);
    } catch {
      // ignore transient errors
    } finally {
      setLoadingVisits(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'guests-bride' || activeTab === 'guests-groom') {
      void Promise.all([syncInvitations(), syncRsvpConfirmations()]).catch(() => {});
    } else if (activeTab === 'rsvp') {
      void syncRsvpConfirmations().catch(() => {});
    } else if (activeTab === 'dashboard') {
      void syncCmsFromServer().catch(() => {});
      void refreshSiteVisits();
    } else if (activeTab === 'super-admin' && isSuperAdmin) {
      void fetchAdminAccounts();
      void refreshSiteVisits();
    }
  }, [activeTab, isSuperAdmin, fetchAdminAccounts, refreshSiteVisits]);

  // Auto-refresh live counters (invitation views, RSVPs, site visits) when switching back to the Admin tab
  const lastFocusRefreshRef = useRef(0);
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const refreshOnReturn = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 4000) return;
      lastFocusRefreshRef.current = now;
      if (activeTab === 'guests-bride' || activeTab === 'guests-groom') {
        void Promise.all([syncInvitations(), syncRsvpConfirmations()]).catch(() => {});
      } else if (activeTab === 'rsvp') {
        void syncRsvpConfirmations().catch(() => {});
      } else if (activeTab === 'dashboard') {
        void syncInvitations().catch(() => {});
        void syncRsvpConfirmations().catch(() => {});
        void refreshSiteVisits();
      }
    };
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [activeTab, refreshSiteVisits]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncCmsFromServer(true);
      void refreshSiteVisits();
      showToast(isDirty ? 'Đã tải dữ liệu mới nhất. Bản nháp vẫn còn.' : '✓ Đã đồng bộ dữ liệu mới nhất!');
    } catch {
      showToast('Chưa đồng bộ được toàn bộ dữ liệu. Vui lòng thử lại.');
    } finally {
      setSyncing(false);
    }
  };

  const handleRsvpAction = async (action, success) => {
    setRsvpAction(true);
    try {
      const result = await action();
      showToast(typeof success === 'function' ? success(result) : success);
    } catch {
      showToast('Thao tác với dữ liệu xác nhận chưa hoàn tất. Vui lòng thử lại.');
    } finally {
      setRsvpAction(false);
    }
  };

  // ── Shared Dashboard & Split-Studio Preview State ──
  const [sharedEditLang, setSharedEditLang] = useState('vi');
  const [previewSide, setPreviewSide] = useState('bride');
  const [previewLang, setPreviewLang] = useState('vi');
  const [previewDevice, setPreviewDevice] = useState('mobile');
  const [previewKey, setPreviewKey] = useState(1);

  const [sidePreviewLang, setSidePreviewLang] = useState('vi');
  const [sidePreviewDevice, setSidePreviewDevice] = useState('mobile');
  const [sideEnvelopeSealed, setSideEnvelopeSealed] = useState(false);
  const [studioMobileMode, setStudioMobileMode] = useState('edit');
  const [activeSection, setActiveSection] = useState('hero');
  const [dashActiveSection, setDashActiveSection] = useState('invitation');

  // Lock background scroll & support Escape key when mobile/tablet drawer is open
  useEffect(() => {
    if (!sidebarOpen || typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sidebarOpen]);

  const editorPaneRef = useRef(null);
  const sideIframeRef = useRef(null);
  const dashIframeRef = useRef(null);
  const dashFormColRef = useRef(null);
  const lastScrollSyncRef = useRef({ sectionId: 'hero', progress: 0 });
  const jumpLockUntilRef = useRef(0);

  // Reset scroll & active section when switching between Bride and Groom tabs
  useEffect(() => {
    if (activeTab === 'bride' || activeTab === 'groom') {
      setActiveSection('hero');
      setSideEnvelopeSealed(false);
      setStudioMobileMode('edit');
      lastScrollSyncRef.current = { sectionId: 'hero', progress: 0 };
      if (editorPaneRef.current) {
        editorPaneRef.current.scrollTop = 0;
      }
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
  }, [activeTab]);

  // Keep Dashboard preview language synced when user changes Shared Content edit language
  useEffect(() => {
    setPreviewLang(sharedEditLang);
  }, [sharedEditLang]);

  const postToIframe = useCallback((iframeEl, payload) => {
    try {
      const win = iframeEl?.contentWindow;
      if (win && typeof window !== 'undefined') {
        win.postMessage(payload, window.location.origin);
      }
    } catch {
      // ignore cross-frame timing before mount
    }
  }, []);

  // Broadcast live `draft` changes immediately to whichever preview iframe is mounted!
  useEffect(() => {
    const payload = { type: 'WEDDING_CMS_PREVIEW_DRAFT', settings: draft };
    postToIframe(sideIframeRef.current, payload);
    postToIframe(dashIframeRef.current, payload);
  }, [draft, postToIframe]);

  // Listen for `WEDDING_PREVIEW_READY` from the preview iframe so it immediately receives draft + scroll position
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onMessage = (e) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'WEDDING_PREVIEW_READY') {
        const draftMsg = { type: 'WEDDING_CMS_PREVIEW_DRAFT', settings: draft };
        postToIframe(sideIframeRef.current, draftMsg);
        postToIframe(dashIframeRef.current, draftMsg);

        if (activeTab === 'bride' || activeTab === 'groom') {
          if (sideEnvelopeSealed) {
            postToIframe(sideIframeRef.current, {
              type: 'WEDDING_CMS_PREVIEW_ENVELOPE',
              sealed: true,
            });
          } else {
            postToIframe(sideIframeRef.current, {
              type: 'WEDDING_CMS_SYNC_SCROLL',
              sectionId: lastScrollSyncRef.current.sectionId || 'hero',
              progress: lastScrollSyncRef.current.progress || 0,
            });
          }
        } else if (activeTab === 'dashboard') {
          postToIframe(dashIframeRef.current, {
            type: 'WEDDING_CMS_SYNC_SCROLL',
            sectionId: dashActiveSection || 'invitation',
            progress: 0,
          });
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [draft, activeTab, sideEnvelopeSealed, postToIframe]);

  // ── Continuous Left-Pane Scroll -> Right-Preview Scroll Sync (Bride & Groom Studio) ──
  const handleStudioEditorScroll = useCallback(() => {
    if (performance.now() < jumpLockUntilRef.current) return;
    const pane = editorPaneRef.current;
    if (!pane) return;

    const maxScroll = Math.max(0, pane.scrollHeight - pane.clientHeight);
    const scrollTop = pane.scrollTop;
    const scrollRatio = maxScroll > 0 ? Math.max(0, Math.min(1, scrollTop / maxScroll)) : 0;
    const endSweep = scrollRatio > 0.82 ? ((scrollRatio - 0.82) / 0.18) * 0.45 : 0;
    const probeY = scrollTop + pane.clientHeight * (0.15 + 0.18 * scrollRatio + endSweep);

    const cards = Array.from(pane.querySelectorAll('[data-preview-section]'));
    if (!cards.length) return;

    const paneRect = pane.getBoundingClientRect();
    let matchedCard = cards[0];
    let progress = 0;

    for (let i = 0; i < cards.length; i += 1) {
      const card = cards[i];
      const rect = card.getBoundingClientRect();
      const cardTop = rect.top - paneRect.top + scrollTop;
      const cardBottom = cardTop + Math.max(1, rect.height);

      if (probeY >= cardTop && probeY <= cardBottom) {
        matchedCard = card;
        progress = scrollTop <= 6 && i === 0 ? 0 : (probeY - cardTop) / Math.max(1, rect.height);
        break;
      }
      if (probeY > cardBottom) {
        matchedCard = card;
        progress = 1;
      }
    }

    const sectionId = matchedCard.getAttribute('data-preview-section') || 'hero';
    const rawClamped = Math.max(0, Math.min(1, progress));
    const clampedProgress =
      sectionId === 'invitation'
        ? rawClamped < 0.28
          ? 0
          : (rawClamped - 0.28) / 0.72
        : rawClamped;

    setActiveSection((prev) => (prev === sectionId ? prev : sectionId));
    if (sideEnvelopeSealed) {
      setSideEnvelopeSealed(false);
    }

    lastScrollSyncRef.current = { sectionId, progress: clampedProgress };
    postToIframe(sideIframeRef.current, {
      type: 'WEDDING_CMS_SYNC_SCROLL',
      sectionId,
      progress: clampedProgress,
    });
  }, [postToIframe, sideEnvelopeSealed]);

  // Also sync immediately when focusing/clicking any input field inside a section card
  const handleStudioFocusCapture = useCallback(
    (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      const explicitSection = target.getAttribute('data-preview-focus');
      const card = target.closest('[data-preview-section]');
      if (!card && !explicitSection) return;

      const sectionId = explicitSection || card.getAttribute('data-preview-section') || 'hero';
      let progress = 0;
      if (card && !explicitSection) {
        const cardRect = card.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const relY = targetRect.top - cardRect.top;
        const holdThreshold = sectionId === 'invitation' ? 190 : 95;
        progress =
          relY < holdThreshold
            ? 0
            : Math.max(0, Math.min(0.95, (relY - holdThreshold) / Math.max(1, cardRect.height - holdThreshold)));
      }

      setActiveSection(sectionId);
      if (sideEnvelopeSealed) setSideEnvelopeSealed(false);
      lastScrollSyncRef.current = { sectionId, progress };
      postToIframe(sideIframeRef.current, {
        type: 'WEDDING_CMS_SYNC_SCROLL',
        sectionId,
        progress,
      });
    },
    [postToIframe, sideEnvelopeSealed]
  );

  // Track window scroll on Mobile (< 768px) in Studio Edit Mode so activeSection stays synced
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      (activeTab !== 'bride' && activeTab !== 'groom') ||
      studioMobileMode !== 'edit'
    ) {
      return undefined;
    }
    const onMobileScroll = () => {
      if (window.innerWidth >= 768) return;
      if (performance.now() < jumpLockUntilRef.current) return;
      const pane = editorPaneRef.current;
      if (!pane) return;
      const cards = Array.from(pane.querySelectorAll('[data-preview-section]'));
      if (!cards.length) return;
      const probe = window.innerHeight * 0.34;
      let matched = cards[0];
      let progress = 0;
      for (const card of cards) {
        const rect = card.getBoundingClientRect();
        if (rect.top <= probe && rect.bottom >= probe) {
          matched = card;
          progress = Math.max(0, Math.min(1, (probe - rect.top) / Math.max(1, rect.height)));
          break;
        }
        if (rect.top < probe) {
          matched = card;
          progress = 1;
        }
      }
      const sectionId = matched.getAttribute('data-preview-section') || 'hero';
      setActiveSection((prev) => (prev === sectionId ? prev : sectionId));
      lastScrollSyncRef.current = { sectionId, progress };
    };
    window.addEventListener('scroll', onMobileScroll, { passive: true });
    return () => window.removeEventListener('scroll', onMobileScroll);
  }, [activeTab, studioMobileMode]);

  const switchMobileStudioMode = (mode) => {
    setStudioMobileMode(mode);
    if (mode === 'preview') {
      window.requestAnimationFrame(() => {
        postToIframe(sideIframeRef.current, {
          type: 'WEDDING_CMS_PREVIEW_DRAFT',
          settings: draft,
        });
        if (!sideEnvelopeSealed) {
          postToIframe(sideIframeRef.current, {
            type: 'WEDDING_CMS_SYNC_SCROLL',
            sectionId: lastScrollSyncRef.current.sectionId || activeSection || 'hero',
            progress: lastScrollSyncRef.current.progress || 0,
          });
        }
      });
    }
  };

  const jumpToStudioSection = (sectionId) => {
    const pane = editorPaneRef.current;
    jumpLockUntilRef.current = performance.now() + 480;
    setActiveSection(sectionId);
    setSideEnvelopeSealed(false);
    if (studioMobileMode !== 'edit') {
      setStudioMobileMode('edit');
    }
    lastScrollSyncRef.current = { sectionId, progress: 0 };
    postToIframe(sideIframeRef.current, {
      type: 'WEDDING_CMS_SYNC_SCROLL',
      sectionId,
      progress: 0,
    });

    if (!pane) return;
    const card = pane.querySelector(`[data-preview-section="${sectionId}"]`);
    if (card) {
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        const cardRect = card.getBoundingClientRect();
        const targetWinY =
          sectionId === 'hero'
            ? 0
            : Math.max(0, cardRect.top + (window.scrollY || 0) - 148);
        window.scrollTo({ top: targetWinY, behavior: 'smooth' });
        return;
      }
      const paneRect = pane.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const jumpBar = pane.querySelector('[data-jump-bar="1"]');
      const barOffset = (jumpBar ? jumpBar.offsetHeight : 44) + 12;
      const targetTop =
        sectionId === 'hero'
          ? 0
          : Math.max(0, cardRect.top - paneRect.top + pane.scrollTop - barOffset);
      pane.scrollTo({ top: targetTop, behavior: 'smooth' });
    }
  };

  const toggleEnvelopePreview = () => {
    const nextSealed = !sideEnvelopeSealed;
    setSideEnvelopeSealed(nextSealed);
    if (nextSealed) {
      postToIframe(sideIframeRef.current, {
        type: 'WEDDING_CMS_PREVIEW_ENVELOPE',
        sealed: true,
      });
    } else {
      postToIframe(sideIframeRef.current, {
        type: 'WEDDING_CMS_PREVIEW_ENVELOPE',
        sealed: false,
      });
      postToIframe(sideIframeRef.current, {
        type: 'WEDDING_CMS_SYNC_SCROLL',
        sectionId: activeSection || 'hero',
        progress: 0,
      });
    }
  };

  // ── Dashboard Scroll & Focus Sync (Shared Content -> #invitation/#countdown/#rsvp, Footer -> #footer) ──
  useEffect(() => {
    if (activeTab !== 'dashboard' || typeof window === 'undefined') return undefined;
    const onWinScroll = () => {
      const col = dashFormColRef.current;
      if (!col) return;
      const cards = Array.from(col.querySelectorAll('[data-preview-section]'));
      if (!cards.length) return;
      const probe = window.innerHeight * 0.36;
      let matched = cards[0];
      let progress = 0;
      for (const card of cards) {
        const rect = card.getBoundingClientRect();
        if (rect.top <= probe && rect.bottom >= probe) {
          matched = card;
          progress = Math.max(0, Math.min(1, (probe - rect.top) / Math.max(1, rect.height)));
          break;
        }
        if (rect.top < probe) {
          matched = card;
          progress = 1;
        }
      }
      const sectionId = matched.getAttribute('data-preview-section') || 'invitation';
      const syncedProgress = sectionId === 'invitation' ? 0 : progress;
      setDashActiveSection((prev) => (prev === sectionId ? prev : sectionId));
      postToIframe(dashIframeRef.current, {
        type: 'WEDDING_CMS_SYNC_SCROLL',
        sectionId,
        progress: syncedProgress,
      });
    };
    window.addEventListener('scroll', onWinScroll, { passive: true });
    return () => window.removeEventListener('scroll', onWinScroll);
  }, [activeTab, postToIframe]);

  const handleDashFocusCapture = useCallback(
    (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      const explicitSection = target.getAttribute('data-preview-focus');
      const card = target.closest('[data-preview-section]');
      const sectionId =
        explicitSection || card?.getAttribute('data-preview-section') || 'invitation';
      setDashActiveSection(sectionId);
      postToIframe(dashIframeRef.current, {
        type: 'WEDDING_CMS_SYNC_SCROLL',
        sectionId,
        progress: 0,
      });
    },
    [postToIframe]
  );

  // ── Audio Preview Player & Unified 285-Song Filter/Sort (Music & Guest tabs) ──
  const [previewSongId, setPreviewSongId] = useState(null);
  const previewAudioRef = useRef(null);
  const [musicCategory, setMusicCategory] = useState('all');
  const [musicSearch, setMusicSearch] = useState('');
  const [musicSort, setMusicSort] = useState('default');
  const guestMusicListRef = useRef(null);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = '';
      }
    };
  }, []);

  // Pause Admin preview audio automatically when navigating away from Music / Guest tabs
  useEffect(() => {
    if (activeTab !== 'music' && activeTab !== 'guests-bride' && activeTab !== 'guests-groom') {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      setPreviewSongId(null);
    }
  }, [activeTab]);

  const handleTogglePreview = (e, song) => {
    if (e) e.stopPropagation();
    if (!song) return;
    if (previewSongId === song.id) {
      previewAudioRef.current?.pause();
      setPreviewSongId(null);
      return;
    }
    let audio = previewAudioRef.current;
    if (!audio) {
      audio = new Audio();
      previewAudioRef.current = audio;
    } else {
      audio.pause();
    }
    audio.onended = () => setPreviewSongId(null);
    audio.onerror = () => {
      if (song.fallbackSrc && audio.src !== song.fallbackSrc) {
        audio.src = song.fallbackSrc;
        audio.play().catch(() => setPreviewSongId(null));
      } else {
        setPreviewSongId(null);
        showToast('Không thể phát bản nghe thử này.');
      }
    };
    audio.src = song.src;
    setPreviewSongId(song.id);
    audio.play().catch(() => setPreviewSongId(null));
  };

  // ── Music Filter & Sort Logic (All 285 tracks) ──
  const matchSongCategory = useCallback((song, catId) => {
    if (!catId || catId === 'all') return true;
    const c = song.country || '';
    if (catId === 'hoa-tau') return song.category === 'hoa-tau';
    if (catId === 'don-khach') return song.category === 'don-khach';
    if (catId === 'classic') return song.category === 'classic';
    if (catId === 'vietnam') return song.region === 'vietnam' || c.includes('Việt Nam');
    if (catId === 'au-my') {
      return (
        song.region === 'au-my' ||
        (!song.region && c === 'Âu - Mỹ') ||
        /^(Mỹ|Anh|Canada|Ireland|Anh \/ Quốc tế)$/.test(c)
      );
    }
    if (catId === 'trung-quoc') {
      return song.region === 'trung-quoc' || /Trung Quốc|Đài Loan|Hong Kong/.test(c);
    }
    if (catId === 'han-quoc') return song.region === 'han-quoc' || c.includes('Hàn Quốc');
    if (catId === 'nhat-ban') return song.region === 'nhat-ban' || c.includes('Nhật Bản');
    if (catId === 'thai-lan') return song.region === 'thai-lan' || c.includes('Thái Lan');
    if (catId === 'an-do') return song.region === 'an-do' || c.includes('Ấn Độ');
    if (catId === 'phap') return c.includes('Pháp');
    if (catId === 'y') return /(^|\s|\/)Ý($|\s|\/)/.test(c) || c === 'Ý';
    if (catId === 'au-co-dien') {
      return song.region === 'phap-y' && !c.includes('Pháp') && !((/(^|\s|\/)Ý($|\s|\/)/.test(c)) || c === 'Ý');
    }
    if (catId === 'latin') {
      return (
        song.region === 'latin' ||
        /Mexico|Brazil|Tây Ban Nha|Colombia|Dominica|Puerto Rico/.test(c)
      );
    }
    return true;
  }, []);

  const musicCategories = useMemo(
    () => [
      { id: 'all', label: 'Tất Cả', count: playlist.length },
      { id: 'vietnam', label: '🇻🇳 Việt Nam', count: playlist.filter((s) => matchSongCategory(s, 'vietnam')).length },
      { id: 'au-my', label: '🇺🇸 Âu - Mỹ', count: playlist.filter((s) => matchSongCategory(s, 'au-my')).length },
      { id: 'trung-quoc', label: '🇨🇳 Hoa Ngữ', count: playlist.filter((s) => matchSongCategory(s, 'trung-quoc')).length },
      { id: 'han-quoc', label: '🇰🇷 Hàn Quốc', count: playlist.filter((s) => matchSongCategory(s, 'han-quoc')).length },
      { id: 'nhat-ban', label: '🇯🇵 Nhật Bản', count: playlist.filter((s) => matchSongCategory(s, 'nhat-ban')).length },
      { id: 'thai-lan', label: '🇹🇭 Thái Lan', count: playlist.filter((s) => matchSongCategory(s, 'thai-lan')).length },
      { id: 'an-do', label: '🇮🇳 Ấn Độ', count: playlist.filter((s) => matchSongCategory(s, 'an-do')).length },
      { id: 'phap', label: '🇫🇷 Pháp', count: playlist.filter((s) => matchSongCategory(s, 'phap')).length },
      { id: 'y', label: '🇮🇹 Ý', count: playlist.filter((s) => matchSongCategory(s, 'y')).length },
      { id: 'latin', label: '💃 Latin', count: playlist.filter((s) => matchSongCategory(s, 'latin')).length },
      { id: 'hoa-tau', label: '🎻 Hòa Tấu / Phim', count: playlist.filter((s) => matchSongCategory(s, 'hoa-tau')).length },
      { id: 'don-khach', label: '🎧 Mở Thiệp', count: playlist.filter((s) => matchSongCategory(s, 'don-khach')).length },
      { id: 'classic', label: '✨ Kinh Điển', count: playlist.filter((s) => matchSongCategory(s, 'classic')).length },
    ],
    [playlist, matchSongCategory]
  );

  const filteredPlaylist = useMemo(() => {
    const fold = (str = '') =>
      String(str)
        .normalize('NFD')
        .toLowerCase()
        .replace(/\p{M}/gu, '')
        .replace(/đ/g, 'd');

    const qRaw = musicSearch.trim().toLowerCase().replace(/^#/, '');
    const qFold = fold(qRaw);

    const list = playlist.filter((song, idx) => {
      if (!matchSongCategory(song, musicCategory)) return false;

      if (qRaw) {
        const sttNum = String(song.stt || idx + 1);
        if (sttNum === qRaw) return true;
        const hayRaw = `${sttNum} ${song.title} ${song.artist} ${song.tag || ''} ${song.country || ''} ${song.id}`.toLowerCase();
        if (hayRaw.includes(qRaw)) return true;
        return fold(hayRaw).includes(qFold);
      }
      return true;
    });

    if (musicSort === 'title') {
      return [...list].sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'vi'));
    }
    if (musicSort === 'artist') {
      return [...list].sort((a, b) => String(a.artist || '').localeCompare(String(b.artist || ''), 'vi'));
    }
    return list;
  }, [playlist, musicCategory, musicSearch, musicSort, matchSongCategory]);

  // ── Music Pagination (30 / 50 / 70 / 100 per page for both Music Tab & Guest Music Picker) ──
  const [musicPage, setMusicPage] = useState(1);
  const [musicPageSize, setMusicPageSize] = useState(30);
  const [guestMusicPage, setGuestMusicPage] = useState(1);
  const [guestMusicPageSize, setGuestMusicPageSize] = useState(30);

  useEffect(() => {
    setMusicPage(1);
    setGuestMusicPage(1);
  }, [musicCategory, musicSearch, musicSort]);

  const totalMusicPages = Math.max(1, Math.ceil(filteredPlaylist.length / musicPageSize));
  const safeMusicPage = Math.min(musicPage, totalMusicPages);
  const pagedMusicList = useMemo(() => {
    const start = (safeMusicPage - 1) * musicPageSize;
    return filteredPlaylist.slice(start, start + musicPageSize);
  }, [filteredPlaylist, safeMusicPage, musicPageSize]);

  const totalGuestMusicPages = Math.max(1, Math.ceil(filteredPlaylist.length / guestMusicPageSize));
  const safeGuestMusicPage = Math.min(guestMusicPage, totalGuestMusicPages);
  const pagedGuestMusicList = useMemo(() => {
    const start = (safeGuestMusicPage - 1) * guestMusicPageSize;
    return filteredPlaylist.slice(start, start + guestMusicPageSize);
  }, [filteredPlaylist, safeGuestMusicPage, guestMusicPageSize]);

  const globalDefaultSong = useMemo(() => {
    const id = settings?.music?.defaultSongId || weddingConfig.music?.id || 'young-and-beautiful';
    return playlist.find((s) => s.id === id) || playlist[0];
  }, [playlist, settings?.music?.defaultSongId]);

  const brideDefaultSong = useMemo(() => {
    const id = settings?.music?.brideDefaultSongId;
    return id ? playlist.find((s) => s.id === id) : null;
  }, [playlist, settings?.music?.brideDefaultSongId]);

  const groomDefaultSong = useMemo(() => {
    const id = settings?.music?.groomDefaultSongId;
    return id ? playlist.find((s) => s.id === id) : null;
  }, [playlist, settings?.music?.groomDefaultSongId]);

  const handleSetDefaultMusic = async (songId, scope = 'all') => {
    const found = playlist.find((s) => s.id === songId);
    if (found && previewSongId !== found.id) {
      handleTogglePreview(null, found);
    }
    const scopeLabel =
      scope === 'bride'
        ? 'Thiệp Cô dâu'
        : scope === 'groom'
          ? 'Thiệp Chú rể'
          : 'Mặc định cả 2 thiệp';
    await persistCms(async () => {
      const confirmed = await syncCmsSettings(true);
      const currentMusic = confirmed.settings.music;
      const nextMusic = scope === 'bride'
        ? { ...currentMusic, brideDefaultSongId: songId }
        : scope === 'groom'
          ? { ...currentMusic, groomDefaultSongId: songId }
          : { ...currentMusic, defaultSongId: songId, brideDefaultSongId: '', groomDefaultSongId: '' };
      const saved = await saveCmsSettings({ ...confirmed.settings, music: nextMusic }, confirmed.revision);
      setEditor((current) => {
        const hasDraft = hasSettingsChanges(current.draft, current.base);
        if (hasDraft && current.revision !== confirmed.revision) return current;
        const draft = hasDraft ? { ...current.draft, music: saved.settings.music } : saved.settings;
        return { draft, base: saved.settings, revision: saved.revision };
      });
      setPreviewKey((k) => k + 1);
    }, `✓ Đã đặt "${found?.title || songId}" làm nhạc nền (${scopeLabel})!`);
  };

  // ── Super Admin: Add / Delete / Restore Music Tracks ──
  const handleAddCustomTrack = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    const title = newSongTitle.trim();
    const artist = newSongArtist.trim() || 'Wedding Melody';
    const src = newSongSrc.trim();
    if (!title || !src) {
      showToast('Vui lòng nhập Tên bài hát và Đường dẫn file âm thanh (.mp3 / .m4a).');
      return;
    }
    if (!/^(https?:\/\/|\/)/i.test(src)) {
      showToast('Đường dẫn âm thanh phải bắt đầu bằng "/" hoặc "https://".');
      return;
    }
    const slugBase = title
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/đ/gi, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36);
    const id = `custom-${slugBase || 'track'}-${Date.now().toString(36)}`;
    const catMeta = MUSIC_CATEGORY_OPTIONS.find((c) => c.id === newSongCategory) || MUSIC_CATEGORY_OPTIONS[0];
    const country = newSongCountry.trim() || catMeta.country;
    const newTrack = {
      id,
      title,
      artist,
      country,
      tag: country,
      category: newSongCategory,
      duration: newSongDuration.trim() || '1:06',
      src,
      fallbackSrc: src,
      isCustom: true,
    };

    await persistCms(async () => {
      const confirmed = await syncCmsSettings(true);
      const currentMusic = confirmed.settings.music || {};
      const nextCustom = [
        newTrack,
        ...(Array.isArray(currentMusic.customTracks) ? currentMusic.customTracks : []),
      ];
      const nextMusic = {
        ...currentMusic,
        customTracks: nextCustom,
      };
      const saved = await saveCmsSettings(
        { ...confirmed.settings, music: nextMusic },
        confirmed.revision
      );
      setEditor((current) => {
        const hasDraft = hasSettingsChanges(current.draft, current.base);
        const nextDraft = hasDraft
          ? { ...current.draft, music: saved.settings.music }
          : saved.settings;
        return { draft: nextDraft, base: saved.settings, revision: saved.revision };
      });
      setNewSongTitle('');
      setNewSongArtist('');
      setNewSongSrc('');
      setNewSongDuration('1:06');
      setShowAddSongForm(false);
    }, `✓ Đã thêm bản nhạc "${title}" vào kho nhạc!`);
  };

  const handleDeleteTrackConfirmed = async (song) => {
    if (!isSuperAdmin || !song?.id) return;
    if (previewSongId === song.id) {
      previewAudioRef.current?.pause();
      setPreviewSongId(null);
    }
    await persistCms(async () => {
      const confirmed = await syncCmsSettings(true);
      const currentMusic = confirmed.settings.music || {};
      const prevCustom = Array.isArray(currentMusic.customTracks) ? currentMusic.customTracks : [];
      const prevDeleted = Array.isArray(currentMusic.deletedTrackIds)
        ? currentMusic.deletedTrackIds
        : [];
      const isCustomTrack = prevCustom.some((t) => String(t.id) === String(song.id));
      const nextCustom = isCustomTrack
        ? prevCustom.filter((t) => String(t.id) !== String(song.id))
        : prevCustom;
      const nextDeleted = isCustomTrack
        ? prevDeleted
        : Array.from(new Set([...prevDeleted, String(song.id)]));

      const remaining = resolveEffectivePlaylist({
        ...currentMusic,
        customTracks: nextCustom,
        deletedTrackIds: nextDeleted,
      });
      const fallbackDefaultId = remaining[0]?.id || 'young-and-beautiful';
      const nextMusic = {
        ...currentMusic,
        customTracks: nextCustom,
        deletedTrackIds: nextDeleted,
        defaultSongId:
          currentMusic.defaultSongId === song.id ? fallbackDefaultId : currentMusic.defaultSongId,
        brideDefaultSongId:
          currentMusic.brideDefaultSongId === song.id ? '' : currentMusic.brideDefaultSongId,
        groomDefaultSongId:
          currentMusic.groomDefaultSongId === song.id ? '' : currentMusic.groomDefaultSongId,
      };
      const saved = await saveCmsSettings(
        { ...confirmed.settings, music: nextMusic },
        confirmed.revision
      );
      setEditor((current) => {
        const hasDraft = hasSettingsChanges(current.draft, current.base);
        const nextDraft = hasDraft
          ? { ...current.draft, music: saved.settings.music }
          : saved.settings;
        return { draft: nextDraft, base: saved.settings, revision: saved.revision };
      });
    }, `✓ Đã xóa bản nhạc "${song.title}" khỏi danh sách!`);
  };

  const handleRestoreDeletedBuiltInTracks = async () => {
    if (!isSuperAdmin) return;
    await persistCms(async () => {
      const confirmed = await syncCmsSettings(true);
      const currentMusic = confirmed.settings.music || {};
      const nextMusic = {
        ...currentMusic,
        deletedTrackIds: [],
      };
      const saved = await saveCmsSettings(
        { ...confirmed.settings, music: nextMusic },
        confirmed.revision
      );
      setEditor((current) => {
        const hasDraft = hasSettingsChanges(current.draft, current.base);
        const nextDraft = hasDraft
          ? { ...current.draft, music: saved.settings.music }
          : saved.settings;
        return { draft: nextDraft, base: saved.settings, revision: saved.revision };
      });
    }, '✓ Đã khôi phục toàn bộ các bản nhạc mặc định đã xóa!');
  };

  // ── Super Admin: Section Visibility Toggle Handlers ──
  const toggleSectionVisibilityField = (sideKey, sectionKey) => {
    if (!isSuperAdmin) return;
    setDraft((prev) => {
      const currentVis = resolveSectionVisibility(prev?.[sideKey]?.sectionVisibility);
      return {
        ...prev,
        [sideKey]: {
          ...(prev?.[sideKey] || {}),
          sectionVisibility: {
            ...currentVis,
            [sectionKey]: !currentVis[sectionKey],
          },
        },
      };
    });
  };

  const showAllSectionsForSide = (sideKey) => {
    if (!isSuperAdmin) return;
    setDraft((prev) => ({
      ...prev,
      [sideKey]: {
        ...(prev?.[sideKey] || {}),
        sectionVisibility: { ...DEFAULT_SECTION_VISIBILITY },
      },
    }));
  };

  const copySectionVisibilityToOtherSide = (fromSide) => {
    if (!isSuperAdmin) return;
    const toSide = fromSide === 'bride' ? 'groom' : 'bride';
    setDraft((prev) => {
      const sourceVis = resolveSectionVisibility(prev?.[fromSide]?.sectionVisibility);
      return {
        ...prev,
        [toSide]: {
          ...(prev?.[toSide] || {}),
          sectionVisibility: { ...sourceVis },
        },
      };
    });
    showToast(
      `✓ Đã áp dụng cấu hình ẩn/hiện sang ${toSide === 'groom' ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'} — bấm Lưu để đồng bộ!`
    );
  };

  // ── Super Admin: Sub-Admin Account Handlers ──
  const handleCreateSubAdmin = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin || creatingAccount) return;
    const displayName = newAdminName.trim() || 'Admin';
    const pin = newAdminPin.trim();
    if (!/^[0-9]{1,32}$/.test(pin)) {
      showToast('Mật mã Admin phải là chữ số (1–32 số).');
      return;
    }
    setCreatingAccount(true);
    try {
      const created = await createAdminAccount({ displayName, pin });
      setAdminAccounts((prev) => [...prev, created]);
      setNewAdminName('');
      setNewAdminPin('');
      setShowNewAdminPin(false);
      showToast(`✓ Đã tạo tài khoản "${created.displayName}"!`);
    } catch (err) {
      showToast(err?.message || 'Chưa tạo được tài khoản Admin.');
    } finally {
      setCreatingAccount(false);
    }
  };

  const handleSaveSubAdminEdit = async (accountId) => {
    if (!isSuperAdmin || busyAccountId) return;
    const trimmedPin = editAccountPin.trim();
    if (trimmedPin && !/^[0-9]{1,32}$/.test(trimmedPin)) {
      showToast('Mật mã mới phải là chữ số (1–32 số).');
      return;
    }
    setBusyAccountId(accountId);
    try {
      const patch = {
        displayName: editAccountName.trim() || 'Admin',
        ...(trimmedPin ? { pin: trimmedPin } : {}),
      };
      const res = await updateAdminAccount(accountId, patch);
      setAdminAccounts((prev) =>
        prev.map((acc) => (acc.id === accountId ? res.account : acc))
      );
      setEditingAccountId(null);
      setEditAccountName('');
      setEditAccountPin('');
      showToast(
        trimmedPin
          ? `✓ Đã cập nhật mật mã mới cho "${res.account.displayName}"!`
          : `✓ Đã cập nhật tên hiển thị cho "${res.account.displayName}"!`
      );
    } catch (err) {
      showToast(err?.message || 'Chưa cập nhật được tài khoản Admin.');
    } finally {
      setBusyAccountId('');
    }
  };

  const handleToggleLockSubAdmin = async (acc) => {
    if (!isSuperAdmin || busyAccountId || acc.role === 'super_admin') return;
    const nextLocked = !acc.isLocked;
    setBusyAccountId(acc.id);
    try {
      const res = await updateAdminAccount(acc.id, { isLocked: nextLocked });
      setAdminAccounts((prev) =>
        prev.map((item) => (item.id === acc.id ? res.account : item))
      );
      showToast(
        nextLocked
          ? `✓ Đã khóa tài khoản "${acc.displayName}" và ngắt toàn bộ phiên truy cập!`
          : `✓ Đã mở khóa tài khoản "${acc.displayName}"!`
      );
    } catch (err) {
      showToast(err?.message || 'Chưa thay đổi được trạng thái khóa tài khoản.');
    } finally {
      setBusyAccountId('');
    }
  };

  // ── Guest Link Builder State (Separated Clearly Between Bride & Groom, synced with DB names & selected language) ──
  const isGuestTab = activeTab === 'guests-bride' || activeTab === 'guests-groom';
  const guestCardSide = activeTab === 'guests-groom' ? 'groom' : 'bride';
  const brideShortLive = settings?.bride?.shortName || 'Thu Hiền';
  const groomShortLive = settings?.groom?.shortName || 'Đình Huy';

  // Live sidebar crest & monogram derived dynamically from Bride & Groom names
  const brideBrandSource =
    draft?.bride?.shortName?.trim() ||
    draft?.bride?.fullName?.trim() ||
    brideShortLive;
  const groomBrandSource =
    draft?.groom?.shortName?.trim() ||
    draft?.groom?.fullName?.trim() ||
    groomShortLive;
  const brideGivenName = extractGivenName(brideBrandSource, 'Hiền');
  const groomGivenName = extractGivenName(groomBrandSource, 'Huy');
  const brideInitial = extractAsciiInitial(brideBrandSource, 'H');
  const groomInitial = extractAsciiInitial(groomBrandSource, 'H');
  const dynamicCoupleMonogram = `${brideInitial}${groomInitial}`;
  const [presetIdxBySide, setPresetIdxBySide] = useState({ bride: 0, groom: 1 });
  const [customInviterBySide, setCustomInviterBySide] = useState({ bride: '', groom: '' });
  const [isCustomBySide, setIsCustomBySide] = useState({ bride: false, groom: false });
  const [guestNameBySide, setGuestNameBySide] = useState({ bride: '', groom: '' });
  const [selectedLangBySide, setSelectedLangBySide] = useState({ bride: 'vi', groom: 'vi' });
  const [selectedSongBySide, setSelectedSongBySide] = useState({
    bride: '',
    groom: '',
  });
  const guestInputRef = useRef(null);
  const cardQrRefs = useRef(new Map());
  const draftCardIdMapRef = useRef(new Map());
  const explicitlyCreatedInvitationIds = useRef(new Set());
  const [creatingBatch, setCreatingBatch] = useState(false);
  const [batchQrProgress, setBatchQrProgress] = useState(null);

  const activePresetIdx = presetIdxBySide[guestCardSide] ?? 0;
  const customInviter = customInviterBySide[guestCardSide];
  const isCustomInviter = isCustomBySide[guestCardSide];
  const guestName = guestNameBySide[guestCardSide];
  const selectedLang = selectedLangBySide[guestCardSide];

  const activePresets = useMemo(
    () => buildLocalizedInviterPresets(guestCardSide, selectedLang, settings),
    [guestCardSide, selectedLang, settings]
  );
  const inviter = activePresets[activePresetIdx] || activePresets[0];

  const defaultSongIdForGuestSide =
    (guestCardSide === 'groom'
      ? settings?.music?.groomDefaultSongId
      : settings?.music?.brideDefaultSongId) ||
    settings?.music?.defaultSongId ||
    'young-and-beautiful';

  const selectedSongId = selectedSongBySide[guestCardSide] || defaultSongIdForGuestSide;

  const setPresetIdx = (idx) =>
    setPresetIdxBySide((prev) => ({ ...prev, [guestCardSide]: idx }));
  const setCustomInviter = (val) =>
    setCustomInviterBySide((prev) => ({ ...prev, [guestCardSide]: val }));
  const setIsCustomInviter = (val) =>
    setIsCustomBySide((prev) => ({ ...prev, [guestCardSide]: val }));
  const setGuestName = (updater) =>
    setGuestNameBySide((prev) => ({
      ...prev,
      [guestCardSide]: typeof updater === 'function' ? updater(prev[guestCardSide]) : updater,
    }));
  const setSelectedLang = (val) =>
    setSelectedLangBySide((prev) => ({ ...prev, [guestCardSide]: val }));
  const setSelectedSongId = (val) =>
    setSelectedSongBySide((prev) => ({ ...prev, [guestCardSide]: val }));

  const activeInviter = isCustomInviter
    ? localizeInviterName(customInviter.trim() || activePresets[1], selectedLang, settings)
    : inviter;
  const activeSong =
    playlist.find((s) => s.id === selectedSongId) || globalDefaultSong || playlist[0];
  const activeLangObj =
    LANGUAGE_OPTIONS.find((l) => l.code === selectedLang) || LANGUAGE_OPTIONS[0];

  const baseUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://wedding.dinhhuy-thuhien.love';

  const parsedGuestNames = useMemo(
    () =>
      String(guestName || '')
        .split(/[,，]+/)
        .map(expandGuestTitle)
        .filter(Boolean),
    [guestName]
  );

  const generatedGuestCards = useMemo(() => {
    if (parsedGuestNames.length === 0) return [];
    const routePath = guestCardSide === 'groom' ? '/chu-re' : '/';
    return parsedGuestNames.map((name, index) => {
      const params = new URLSearchParams();
      setSafeInvitationParams(params, {
        guestName: name,
        inviter: activeInviter,
        songId: selectedSongId,
        lang: selectedLang,
      });
      const cardBaseUrl = `${baseUrl}${routePath}?${params.toString()}`;
      const stableKey = `${index}|${cardBaseUrl}`;
      let id = draftCardIdMapRef.current.get(stableKey);
      if (!id) {
        id = createInvitationId();
        draftCardIdMapRef.current.set(stableKey, id);
      }
      const url = withInvitationId(cardBaseUrl, id);
      return {
        key: `${index}:${id}`,
        index,
        guestName: name,
        id,
        baseUrl: cardBaseUrl,
        url,
      };
    });
  }, [parsedGuestNames, activeInviter, selectedSongId, selectedLang, baseUrl, guestCardSide]);

  const syncedInvitationIdSet = useMemo(() => {
    const set = new Set();
    for (const item of invitations) {
      if (item?.id && item.syncedToDb !== false) {
        set.add(String(item.id));
      }
    }
    return set;
  }, [invitations]);

  const handleAddPrefix = (prefix) => {
    const isZhSuffix = selectedLang === 'zh' && ZH_SUFFIX_HONORIFICS.has(prefix);
    const applyToSegment = (segment) => {
      const trimmed = segment.trim();
      if (isZhSuffix) {
        if (!trimmed) return prefix;
        if (trimmed.endsWith(prefix)) return trimmed;
        if (trimmed.startsWith(prefix) && trimmed.length > prefix.length) {
          return `${trimmed.slice(prefix.length).trim()}${prefix}`;
        }
        return `${trimmed}${prefix}`;
      }
      const sep = selectedLang === 'zh' ? '' : ' ';
      if (!trimmed) return `${prefix}${sep}`;
      if (trimmed.toLowerCase().startsWith(prefix.toLowerCase())) return trimmed;
      return `${prefix}${sep}${trimmed}`;
    };

    setGuestName((prev) => {
      const raw = String(prev || '');
      const lastCommaIdx = Math.max(raw.lastIndexOf(','), raw.lastIndexOf('，'));
      if (lastCommaIdx >= 0) {
        const before = raw.slice(0, lastCommaIdx + 1);
        const after = raw.slice(lastCommaIdx + 1);
        const nextAfter = applyToSegment(after);
        return `${before} ${nextAfter}`;
      }
      if (isZhSuffix && !raw.trim()) {
        requestAnimationFrame(() => {
          if (guestInputRef.current) {
            guestInputRef.current.focus();
            guestInputRef.current.setSelectionRange(0, 0);
          }
        });
      }
      return applyToSegment(raw);
    });
  };

  const buildGuestPayloadForCard = (card) => ({
    id: card.id,
    side: guestCardSide,
    guestName: card.guestName,
    inviter: activeInviter,
    lang: selectedLang,
    langLabel: activeLangObj.name,
    langFlag: activeLangObj.flag,
    songId: activeSong.id,
    songTitle: activeSong.title,
    songArtist: activeSong.artist,
    url: card.url,
  });

  const ensureCardCreated = async (card) => {
    if (!card?.id || !card?.url) return null;
    if (syncedInvitationIdSet.has(String(card.id))) {
      return { syncedToDb: true, alreadyExisted: true };
    }
    explicitlyCreatedInvitationIds.current.add(card.id);
    const created = await recordCreatedInvitation(buildGuestPayloadForCard(card));
    return { ...created, alreadyExisted: false };
  };

  const handleCreateAllGuestCards = async () => {
    if (generatedGuestCards.length === 0 || creatingBatch) return;
    setCreatingBatch(true);
    try {
      let createdCount = 0;
      let syncedCount = 0;
      let alreadyCount = 0;
      for (const card of generatedGuestCards) {
        const res = await ensureCardCreated(card);
        if (res?.alreadyExisted) {
          alreadyCount += 1;
        } else {
          createdCount += 1;
          if (res?.syncedToDb) syncedCount += 1;
        }
      }
      if (createdCount === 0 && alreadyCount > 0) {
        showToast(
          alreadyCount > 1
            ? `✓ Tất cả ${alreadyCount} thiệp mời đã được tạo sẵn!`
            : `✓ Thiệp mời của "${generatedGuestCards[0].guestName}" đã được tạo sẵn!`
        );
      } else if (syncedCount === createdCount) {
        showToast(
          generatedGuestCards.length > 1
            ? `✓ Đã tạo thành công ${createdCount} thiệp mời!`
            : `✓ Đã tạo thiệp mời cho "${generatedGuestCards[0].guestName}"!`
        );
      } else {
        showToast(
          `Đã lưu ${syncedCount}/${createdCount} thiệp — vui lòng bấm Đồng bộ nếu còn thiệp chờ.`
        );
      }
    } catch {
      showToast('Chưa thể tạo đầy đủ thiệp mời. Vui lòng thử lại.');
    } finally {
      setCreatingBatch(false);
    }
  };

  const handleCopySingleCardLink = async (card) => {
    if (!card?.url) return;
    let copied = false;
    try {
      await navigator.clipboard.writeText(card.url);
      copied = true;
    } catch {
      copied = false;
    }
    const res = await ensureCardCreated(card);
    if (copied) {
      showToast(
        res?.syncedToDb !== false
          ? `✓ Đã sao chép link mời của "${card.guestName}"!`
          : `Đã sao chép link của "${card.guestName}" (đang chờ đồng bộ).`
      );
    } else {
      showToast(`Chưa thể tự động sao chép link của "${card.guestName}".`);
    }
  };

  const handlePreviewSingleCard = async (e, card) => {
    e.preventDefault();
    if (!card?.url) return;
    const targetUrl = card.url;
    const previewWin = window.open('', '_blank');
    if (previewWin && !previewWin.closed) {
      try {
        previewWin.document.title = 'Đang mở thiệp mời…';
        previewWin.document.body.innerHTML =
          '<div style="display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#e8e1e8;color:#453e4b;font-family:system-ui,sans-serif;font-size:15px;">Đang chuẩn bị thiệp mời…</div>';
      } catch {
        // ignore cross-origin or restricted blank document
      }
    }
    try {
      const res = await ensureCardCreated(card);
      if (res && !res.alreadyExisted && res.syncedToDb) {
        showToast(`Đã tạo thiệp của "${card.guestName}" & mở xem thử!`);
      }
    } catch {
      // still navigate the preview tab cleanly even if sync encountered an issue
    } finally {
      if (previewWin && !previewWin.closed) {
        previewWin.location.replace(targetUrl);
      } else {
        window.open(targetUrl, '_blank', 'noopener,noreferrer');
      }
    }
  };

  const handleReCopyExistingLink = async (url, label) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast(`✓ Đã sao chép lại link mời của "${label}"!`);
    } catch {
      showToast('Không thể tự động sao chép link.');
    }
  };

  const handleCopyMessage = async (targetCard = generatedGuestCards[0]) => {
    if (!targetCard?.url || !targetCard?.guestName) return;
    const cleanGuest = targetCard.guestName;
    const targetUrl = targetCard.url;
    const enGuest = cleanGuest.replace(/^dear\s+/i, '').trim() || cleanGuest;
    const zhGreeting = /^(亲爱的|尊敬的)/.test(cleanGuest)
      ? `${cleanGuest}：`
      : `${cleanGuest}，您好：`;
    const isGroom = guestCardSide === 'groom';
    const bVi = settings?.bride || {};
    const gVi = settings?.groom || {};
    const bEn = bVi.i18n?.en || {};
    const gEn = gVi.i18n?.en || {};
    const bZh = bVi.i18n?.zh || {};
    const gZh = gVi.i18n?.zh || {};
    let msg = '';

    if (isGroom) {
      if (selectedLang === 'en') {
        msg = `Dear ${enGuest},\n\nOur family warmly invites you to celebrate the wedding of ${gEn.shortName || 'Dinh Huy'} and ${bEn.shortName || 'Thu Hien'} at ${gEn.venueHall || 'White Palace'} (${gEn.address || gVi.address || ''}) — ${gVi.dateShort || '24.01.2027'}.\n\n🎵 Dedicated melody for you: "${activeSong.title}" - ${activeSong.artist}\n✨ Open your personalized English wedding invitation here:\n${targetUrl}\n\nYour presence would be a great honor and joy for our family.`;
      } else if (selectedLang === 'zh') {
        msg = `${zhGreeting}\n\n谨以满怀喜悦之心，我们全家诚挚邀请您莅临 ${gZh.venueHall || 'White Palace'}（${gZh.address || ''}）参加${gZh.shortName || chineseNames.groom.shortName}与${bZh.shortName || chineseNames.bride.shortName}的${gZh.ceremonyTitle || '新婚晚宴'}（${gVi.dateShort || '2027.01.24'}）！\n\n🎵 为您专属挑选的旋律：《${activeSong.title}》- ${activeSong.artist}\n✨ 点击开启您的专属中文电子婚礼请柬：\n${targetUrl}\n\n您的莅临是我们全家的荣幸，也将为我们带来无比的喜悦！`;
      } else {
        msg = `Trân trọng kính mời ${cleanGuest} đến tham dự tiệc mừng ${gVi.ceremonyTitle || 'Lễ Thành Hôn'} của ${groomShortLive} & ${brideShortLive} tại ${gVi.venueHall || 'Nhà Hàng White Palace'} — ${gVi.address || ''} (${gVi.dateShort || '24.01.2027'})!\n\n🎵 Giai điệu dành riêng cho ${cleanGuest}: "${activeSong.title}" - ${activeSong.artist}\n✨ Xem thiệp mời cưới online tại đây:\n${targetUrl}\n\nSự hiện diện của ${cleanGuest} là niềm vinh hạnh và hạnh phúc lớn của gia đình chúng mình!`;
      }
    } else if (selectedLang === 'en') {
      msg = `Dear ${enGuest},\n\nOur family warmly invites you to celebrate the wedding of ${bEn.shortName || 'Thu Hien'} and ${gEn.shortName || 'Dinh Huy'} at ${bEn.venueHall || "the Bride's family residence"} (${bEn.address || bVi.address || ''}) — ${bVi.dateShort || '17.01.2027'}.\n\n🎵 Dedicated melody for you: "${activeSong.title}" - ${activeSong.artist}\n✨ Open your personalized English wedding invitation here:\n${targetUrl}\n\nYour presence would be a great honor and joy for our family.`;
    } else if (selectedLang === 'zh') {
      msg = `${zhGreeting}\n\n谨以满怀喜悦之心，我们全家诚挚邀请您莅临参加${bZh.shortName || chineseNames.bride.shortName}与${gZh.shortName || chineseNames.groom.shortName}的${bZh.ceremonyTitle || '女方婚礼仪式暨喜宴'}（${bVi.dateShort || '2027.01.17'}）！\n\n🎵 为您专属挑选的旋律：《${activeSong.title}》- ${activeSong.artist}\n✨ 点击开启您的专属中文电子婚礼请柬：\n${targetUrl}\n\n衷心期待您的光临，与我们全家共享这份珍贵的幸福时刻！`;
    } else {
      msg = `Trân trọng kính mời ${cleanGuest} đến tham dự tiệc mừng ${bVi.ceremonyTitle || 'Lễ Vu Quy'} của ${brideShortLive} & ${groomShortLive} tại ${bVi.venueHall || 'Tư gia Nhà Gái'} (${bVi.dateShort || '17.01.2027'})!\n\n🎵 Giai điệu dành riêng cho ${cleanGuest}: "${activeSong.title}" - ${activeSong.artist}\n✨ Xem thiệp mời cưới online tại đây:\n${targetUrl}\n\nSự hiện diện của ${cleanGuest} là niềm vinh hạnh và hạnh phúc lớn của gia đình chúng mình!`;
    }

    try {
      await navigator.clipboard.writeText(msg);
      const res = await ensureCardCreated(targetCard);
      if (res && !res.alreadyExisted) {
        showToast(
          res.syncedToDb
            ? `✓ Đã sao chép lời mời mẫu & tạo thiệp cho "${cleanGuest}"!`
            : `Đã sao chép lời mời mẫu (đang chờ đồng bộ).`
        );
      } else {
        showToast(`✓ Đã sao chép mẫu lời mời (${activeLangObj.name})!`);
      }
    } catch {
      showToast('Không thể sao chép văn bản.');
    }
  };

  const rowQrWrapRef = useRef(null);
  const [rowQrTargetUrl, setRowQrTargetUrl] = useState('');

  const buildQrCardMetadata = (sideKey, langCode) => {
    const isGroomCard = sideKey === 'groom';
    const bVi = settings?.bride || {};
    const gVi = settings?.groom || {};
    const bLoc = langCode === 'vi' ? bVi : { ...bVi, ...(bVi.i18n?.[langCode] || {}) };
    const gLoc = langCode === 'vi' ? gVi : { ...gVi, ...(gVi.i18n?.[langCode] || {}) };
    const activeSideLoc = isGroomCard ? gLoc : bLoc;
    const activeSideVi = isGroomCard ? gVi : bVi;

    const bInitialSaved = extractAsciiInitial(bVi?.shortName || bVi?.fullName || 'Thu Hiền', 'H');
    const gInitialSaved = extractAsciiInitial(gVi?.shortName || gVi?.fullName || 'Đình Huy', 'H');
    const customMono = String(settings?.theme?.monogram || '').trim();
    const resolvedMonogram =
      customMono && customMono.toUpperCase() !== 'HH'
        ? customMono
        : `${bInitialSaved}${gInitialSaved}`;

    return {
      monogram: resolvedMonogram,
      dateShort:
        activeSideVi?.dateShort || (isGroomCard ? '24.01.2027' : '17.01.2027'),
      ceremonyTitle:
        activeSideLoc?.ceremonyTitle ||
        (isGroomCard ? 'LỄ THÀNH HÔN' : 'LỄ VU QUY'),
      brideShortName: bLoc?.shortName || bVi?.shortName || 'Thu Hiền',
      groomShortName: gLoc?.shortName || gVi?.shortName || 'Đình Huy',
      venueHall:
        activeSideLoc?.venueHall ||
        (isGroomCard ? 'Nhà hàng White Palace' : 'Tư gia Nhà Gái'),
    };
  };

  const buildQrCardFilename = (sideKey, guestLabel, langCode, monogramLabel = dynamicCoupleMonogram) => {
    const sideSlug = sideKey === 'groom' ? 'ChuRe' : 'CoDau';
    const safeGuest =
      expandGuestTitle(guestLabel || 'Khach')
        .trim()
        .replace(/[\\/:*?"<>|]+/g, '')
        .replace(/\s+/g, '-') || 'Khach';
    return `Thiep-QR-${monogramLabel || 'HH'}-${sideSlug}-${safeGuest}-${String(langCode || 'vi').toUpperCase()}.png`;
  };

  const dataUrlToUint8Array = (dataUrl) => {
    const base64 = String(dataUrl || '').split(',')[1] || '';
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  };

  const triggerBlobFileDownload = (blob, filename) => {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(objectUrl);
    }, 15000);
  };

  const triggerQrCardFileDownload = (dataUrl, sideKey, guestLabel, langCode, monogramLabel = dynamicCoupleMonogram) => {
    const filename = buildQrCardFilename(sideKey, guestLabel, langCode, monogramLabel);
    const bytes = dataUrlToUint8Array(dataUrl);
    triggerBlobFileDownload(new Blob([bytes], { type: 'image/png' }), filename);
  };

  const isMobileBrowser = () => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) || isIpadOs;
  };

  const handleDownloadAllQrs = async () => {
    if (generatedGuestCards.length === 0 || batchQrProgress) return;
    const total = generatedGuestCards.length;
    setBatchQrProgress({ done: 0, total });
    try {
      const meta = buildQrCardMetadata(guestCardSide, selectedLang);
      const useZipArchive = total > 1 && isMobileBrowser();
      const zipEntries = [];
      const usedNames = new Map();
      let downloaded = 0;

      for (let i = 0; i < total; i += 1) {
        const card = generatedGuestCards[i];
        // Ensure each card is created in DB so the scanned QR link is immediately valid
        try {
          await ensureCardCreated(card);
        } catch {
          // continue downloading QR even if sync needs retry
        }

        const container = cardQrRefs.current.get(card.id);
        const canvas = container?.querySelector('canvas');
        if (!canvas) continue;

        const cardDataUrl = await renderWeddingQrCardDataUrl({
          qrCanvas: canvas,
          side: guestCardSide,
          guestName: card.guestName,
          inviter: activeInviter,
          lang: selectedLang,
          ...meta,
        });

        if (useZipArchive) {
          const baseName = buildQrCardFilename(
            guestCardSide,
            card.guestName,
            selectedLang,
            meta.monogram
          );
          const count = (usedNames.get(baseName) || 0) + 1;
          usedNames.set(baseName, count);
          const uniqueName =
            count > 1 ? baseName.replace(/\.png$/i, `-${count}.png`) : baseName;
          zipEntries.push({
            name: uniqueName,
            content: dataUrlToUint8Array(cardDataUrl),
          });
          downloaded += 1;
          setBatchQrProgress({ done: downloaded, total });
        } else {
          triggerQrCardFileDownload(
            cardDataUrl,
            guestCardSide,
            card.guestName,
            selectedLang,
            meta.monogram
          );
          downloaded += 1;
          setBatchQrProgress({ done: downloaded, total });

          if (i < total - 1) {
            await new Promise((resolve) => window.setTimeout(resolve, 250));
          }
        }
      }

      if (useZipArchive && zipEntries.length > 0) {
        const sideSlug = guestCardSide === 'groom' ? 'ChuRe' : 'CoDau';
        const zipBytes = buildZipUint8Array(zipEntries);
        const zipFilename = `Thiep-QR-${meta.monogram || 'HH'}-${sideSlug}-${zipEntries.length}-thiep-${String(selectedLang || 'vi').toUpperCase()}.zip`;
        triggerBlobFileDownload(new Blob([zipBytes], { type: 'application/zip' }), zipFilename);
        showToast(
          `✓ Đã tải tệp ZIP gồm đủ ${zipEntries.length} thiệp QR dập nổi (bấm vào tệp ZIP để giải nén toàn bộ ảnh)!`
        );
      } else if (downloaded > 0) {
        showToast(
          downloaded > 1
            ? `✓ Đã tải đồng loạt ${downloaded} thiệp QR dập nổi ${meta.monogram} (${meta.dateShort})!`
            : `✓ Đã tải thiệp QR dập nổi ${meta.monogram} (${meta.dateShort}) cho "${generatedGuestCards[0].guestName}"!`
        );
      } else {
        showToast('Không thể khởi tạo mã QR. Vui lòng thử lại.');
      }
    } catch {
      showToast('Không thể tạo ảnh thiệp QR. Vui lòng thử lại.');
    } finally {
      setBatchQrProgress(null);
    }
  };

  const handleDownloadRowQrCard = async (item) => {
    if (!item?.url) return;
    setRowQrTargetUrl(item.url);
    await new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
    const canvas = rowQrWrapRef.current?.querySelector('canvas');
    if (!canvas) {
      showToast('Không thể khởi tạo mã QR cho khách mời này.');
      return;
    }
    try {
      const itemSide = item.side === 'groom' ? 'groom' : 'bride';
      const itemLang = item.lang || 'vi';
      const meta = buildQrCardMetadata(itemSide, itemLang);
      const cardDataUrl = await renderWeddingQrCardDataUrl({
        qrCanvas: canvas,
        side: itemSide,
        guestName: item.guestName || '',
        inviter: localizeInviterName(item.inviter || '', itemLang, settings),
        lang: itemLang,
        ...meta,
      });
      triggerQrCardFileDownload(cardDataUrl, itemSide, item.guestName, itemLang);
      showToast(
        `Đã tải thiệp QR dập nổi ${meta.monogram} (${meta.dateShort}) cho "${item.guestName}"!`
      );
    } catch {
      showToast('Không thể tạo ảnh thiệp QR. Vui lòng thử lại.');
    }
  };

  // ── Created Invitations Filtering & Pagination (Scoped Strictly to Active Bride / Groom Guest Page) ──
  const [invSearch, setInvSearch] = useState('');
  const [invInviterFilter, setInvInviterFilter] = useState('all');
  const [invStatusFilter, setInvStatusFilter] = useState('all');
  const [invPage, setInvPage] = useState(1);
  const [invPageSize, setInvPageSize] = useState(30);
  const [invSelection, setInvSelection] = useState(null);
  const [invAction, setInvAction] = useState(null);
  const [invDeletePending, setInvDeletePending] = useState(false);

  useEffect(() => {
    setInvPage(1);
    setInvSearch('');
    setInvInviterFilter('all');
    setInvStatusFilter('all');
    setInvSelection(null);
    setGuestMusicPage(1);
  }, [guestCardSide]);

  const sideInvitations = useMemo(
    () =>
      invitations.filter((item) => {
        const itemSide = item.side === 'groom' ? 'groom' : 'bride';
        return itemSide === guestCardSide;
      }),
    [invitations, guestCardSide]
  );

  const invitationStatuses = useMemo(
    () => getInvitationStatuses(guestCardSide, sideInvitations, rsvps),
    [guestCardSide, sideInvitations, rsvps]
  );

  const inviterFilterOptions = useMemo(() => {
    const basePresets = buildLocalizedInviterPresets(guestCardSide, 'vi', settings);
    const counts = new Map(basePresets.map((label) => [label, 0]));
    for (const item of sideInvitations) {
      const canonicalVi = localizeInviterName(item.inviter || '', 'vi', settings) || 'Khác';
      counts.set(canonicalVi, (counts.get(canonicalVi) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([label, count]) => ({ label, count }));
  }, [guestCardSide, settings, sideInvitations]);

  const filteredInvitations = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return sideInvitations.filter((item) => {
      const status = invitationStatuses.get(item.id) || 'unconfirmed';
      if (invStatusFilter !== 'all' && status !== invStatusFilter) return false;
      const canonicalVi = localizeInviterName(item.inviter || '', 'vi', settings);
      const displayInviter = localizeInviterName(item.inviter || '', item.lang || 'vi', settings);
      if (invInviterFilter !== 'all' && canonicalVi !== invInviterFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.guestName || ''} ${item.inviter || ''} ${canonicalVi} ${displayInviter} ${item.songTitle || ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [sideInvitations, invitationStatuses, invStatusFilter, invInviterFilter, invSearch, settings]);

  const totalInvPages = Math.max(1, Math.ceil(filteredInvitations.length / invPageSize));
  const safeInvPage = Math.min(invPage, totalInvPages);
  const pagedInvitations = useMemo(() => {
    const start = (safeInvPage - 1) * invPageSize;
    return filteredInvitations.slice(start, start + invPageSize);
  }, [filteredInvitations, safeInvPage, invPageSize]);

  const selectedInvIds = useMemo(() => {
    if (invSelection?.side !== guestCardSide) return new Set();
    return new Set(sideInvitations.filter(({ id }) => invSelection.ids.has(id)).map(({ id }) => id));
  }, [guestCardSide, invSelection, sideInvitations]);
  const selectedOnPage = pagedInvitations.filter(({ id }) => selectedInvIds.has(id)).length;
  const selectedOutsideFilter = selectedInvIds.size -
    filteredInvitations.filter(({ id }) => selectedInvIds.has(id)).length;
  const pageSelectionProps = {
    checked: pagedInvitations.length > 0 && selectedOnPage === pagedInvitations.length,
    mixed: selectedOnPage > 0 && selectedOnPage < pagedInvitations.length,
    disabled: invDeletePending,
    onChange: (checked) => changeInvitationSelection(pagedInvitations.map(({ id }) => id), checked),
  };

  function changeInvitationSelection(changedIds, checked) {
    setInvSelection((previous) => {
      const ids = new Set(previous?.side === guestCardSide ? previous.ids : []);
      for (const id of changedIds) {
        if (checked) ids.add(id);
        else ids.delete(id);
      }
      return { side: guestCardSide, ids };
    });
  }

  // ── Dynamic RSVP Group Options & Labels Synced from Configured Settings ──
  const rsvpOptionSources = useMemo(
    () => [
      draft?.bride?.rsvpSideOptions,
      draft?.groom?.rsvpSideOptions,
      settings?.bride?.rsvpSideOptions,
      settings?.groom?.rsvpSideOptions,
    ],
    [
      draft?.bride?.rsvpSideOptions,
      draft?.groom?.rsvpSideOptions,
      settings?.bride?.rsvpSideOptions,
      settings?.groom?.rsvpSideOptions,
    ]
  );

  const rsvpGroupMeta = useMemo(() => {
    const getViFromList = (list, targetId) => {
      if (!Array.isArray(list)) return '';
      const found = list.find((o) => o && o.id === targetId);
      if (!found) return '';
      if (typeof found.label === 'string') return found.label.trim();
      return String(found.label?.vi || found.label?.en || found.label?.zh || '').trim();
    };

    const pickConfiguredLabel = (targetId, factoryDefaultVi, shortFallback) => {
      const candidates = [
        getViFromList(draft?.bride?.rsvpSideOptions, targetId),
        getViFromList(draft?.groom?.rsvpSideOptions, targetId),
        getViFromList(settings?.bride?.rsvpSideOptions, targetId),
        getViFromList(settings?.groom?.rsvpSideOptions, targetId),
      ].filter(Boolean);

      const customized = candidates.find((label) => label !== factoryDefaultVi);
      if (customized) return customized;
      return shortFallback;
    };

    const customGroupsMap = new Map();
    for (const list of [
      draft?.bride?.rsvpSideOptions,
      draft?.groom?.rsvpSideOptions,
      settings?.bride?.rsvpSideOptions,
      settings?.groom?.rsvpSideOptions,
    ]) {
      if (!Array.isArray(list)) continue;
      for (const opt of list) {
        if (!opt?.id || opt.enabled === false) continue;
        if (opt.id === 'bride' || opt.id === 'groom' || opt.id === 'mutual') continue;
        if (!customGroupsMap.has(opt.id)) {
          const viText =
            typeof opt.label === 'string'
              ? opt.label.trim()
              : String(opt.label?.vi || opt.label?.en || opt.label?.zh || '').trim();
          if (viText) customGroupsMap.set(opt.id, viText);
        }
      }
    }

    return {
      brideLabel: pickConfiguredLabel('bride', 'Nhà Gái (Cô Dâu)', 'Cô dâu'),
      groomLabel: pickConfiguredLabel('groom', 'Nhà Trai (Chú Rể)', 'Chú rể'),
      mutualLabel: pickConfiguredLabel('mutual', 'Cả hai (Bạn chung)', 'Bạn chung'),
      customGroups: Array.from(customGroupsMap.entries()).map(([id, label]) => ({ id, label })),
    };
  }, [
    draft?.bride?.rsvpSideOptions,
    draft?.groom?.rsvpSideOptions,
    settings?.bride?.rsvpSideOptions,
    settings?.groom?.rsvpSideOptions,
  ]);

  const formatRsvpDisplaySide = useCallback(
    (item) => {
      const group = resolveRsvpGuestGroup(item, rsvpOptionSources);
      const rawSide = String(item?.side || '').trim();
      if (
        group === 'mutual' &&
        rsvpGroupMeta.mutualLabel !== 'Bạn chung' &&
        (!rawSide || rawSide === 'Cả hai (Bạn chung)' || rawSide === 'Both / Mutual Friends' || rawSide === '双方共同好友')
      ) {
        return rsvpGroupMeta.mutualLabel;
      }
      if (
        group === 'bride' &&
        rsvpGroupMeta.brideLabel !== 'Cô dâu' &&
        (!rawSide || rawSide === 'Nhà Gái (Cô Dâu)')
      ) {
        return rsvpGroupMeta.brideLabel;
      }
      if (
        group === 'groom' &&
        rsvpGroupMeta.groomLabel !== 'Chú rể' &&
        (!rawSide || rawSide === 'Nhà Trai (Chú Rể)')
      ) {
        return rsvpGroupMeta.groomLabel;
      }
      return rawSide || '—';
    },
    [rsvpOptionSources, rsvpGroupMeta]
  );

  const rsvpMealLabelLookup = useMemo(() => {
    const mapBySide = { bride: new Map(), groom: new Map(), all: new Map() };
    const defaultMeals = buildDefaultRsvpMealOptions();
    for (const sideKey of ['bride', 'groom']) {
      const list = Array.isArray(draft?.[sideKey]?.rsvpMealOptions)
        ? draft[sideKey].rsvpMealOptions
        : Array.isArray(settings?.[sideKey]?.rsvpMealOptions)
          ? settings[sideKey].rsvpMealOptions
          : defaultMeals;
      for (const opt of list) {
        if (!opt?.id) continue;
        const labelVi =
          (typeof opt.label === 'object' ? opt.label?.vi || opt.label?.en || opt.label?.zh : opt.label) || '';
        const cleanLabel = String(labelVi).trim();
        if (cleanLabel) {
          mapBySide[sideKey].set(String(opt.id), cleanLabel);
          if (!mapBySide.all.has(String(opt.id))) {
            mapBySide.all.set(String(opt.id), cleanLabel);
          }
        }
      }
    }
    return mapBySide;
  }, [
    draft?.bride?.rsvpMealOptions,
    draft?.groom?.rsvpMealOptions,
    settings?.bride?.rsvpMealOptions,
    settings?.groom?.rsvpMealOptions,
  ]);

  // ── RSVP Confirmations Filtering & Pagination ──
  const [rsvpFilter, setRsvpFilter] = useState('all');
  const [rsvpSearch, setRsvpSearch] = useState('');
  const [rsvpPage, setRsvpPage] = useState(1);
  const [rsvpPageSize, setRsvpPageSize] = useState(30);

  const filteredRsvps = useMemo(() => {
    const q = rsvpSearch.trim().toLowerCase();
    return rsvps.filter((item) => {
      if (rsvpFilter !== 'all' && resolveRsvpGuestGroup(item, rsvpOptionSources) !== rsvpFilter) {
        return false;
      }
      if (q) {
        const displaySide = formatRsvpDisplaySide(item);
        const displayMeal = formatRsvpMeal(item, rsvpMealLabelLookup);
        const hay = `${item.fullName || ''} ${item.side || ''} ${displaySide} ${displayMeal} ${item.mealNote || ''} ${item.message || ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [rsvps, rsvpFilter, rsvpSearch, rsvpOptionSources, formatRsvpDisplaySide, rsvpMealLabelLookup]);

  const declinedRsvpCount = useMemo(
    () => filteredRsvps.filter((r) => r.attendance === false).length,
    [filteredRsvps]
  );
  const { savoryMealPeople, vegetarianMealPeople } = useMemo(() => {
    let savory = 0;
    let vegetarian = 0;
    for (const r of filteredRsvps) {
      const counts = resolveRsvpMealCounts(r, rsvpMealLabelLookup);
      savory += counts.savory;
      vegetarian += counts.vegetarian;
    }
    return { savoryMealPeople: savory, vegetarianMealPeople: vegetarian };
  }, [filteredRsvps, rsvpMealLabelLookup]);

  // ── Admin Meal Note Viewer & Savory/Vegetarian Split Adjuster Modal ──
  const [mealEditModal, setMealEditModal] = useState(null);
  const [mealEditSaving, setMealEditSaving] = useState(false);

  const openMealEditModal = useCallback(
    (record) => {
      if (!record || record.attendance === false) return;
      const counts = resolveRsvpMealCounts(record, rsvpMealLabelLookup);
      const total = Math.max(1, Number(record.guestCount) || 1);
      const isUnknown = counts.isUnknown;
      const initialSavory = isUnknown ? total : counts.savory;
      const initialVeg = isUnknown ? 0 : counts.vegetarian;
      setMealEditModal({
        record,
        total,
        isUnknown,
        savoryCount: initialSavory,
        vegetarianCount: initialVeg,
        mealNote: String(record.mealNote || ''),
      });
    },
    [rsvpMealLabelLookup]
  );

  const adjustMealModalCount = (kind, rawNext) => {
    setMealEditModal((prev) => {
      if (!prev) return prev;
      const total = Math.max(1, prev.total);
      const clamped = Math.max(0, Math.min(total, Number.isFinite(rawNext) ? Math.trunc(rawNext) : 0));
      if (kind === 'vegetarian') {
        return {
          ...prev,
          isUnknown: false,
          vegetarianCount: clamped,
          savoryCount: Math.max(0, total - clamped),
        };
      }
      return {
        ...prev,
        isUnknown: false,
        savoryCount: clamped,
        vegetarianCount: Math.max(0, total - clamped),
      };
    });
  };

  const handleSaveMealModal = async (e) => {
    e.preventDefault();
    if (!mealEditModal?.record?.id || mealEditSaving) return;
    setMealEditSaving(true);
    try {
      const payload = mealEditModal.isUnknown
        ? {
            savoryCount: null,
            vegetarianCount: null,
            mealNote: mealEditModal.mealNote,
          }
        : {
            savoryCount: mealEditModal.savoryCount,
            vegetarianCount: mealEditModal.vegetarianCount,
            mealNote: mealEditModal.mealNote,
          };
      await updateRsvpMealAllocation(mealEditModal.record.id, payload);
      showToast(`✓ Đã cập nhật phần đồ ăn cho ${mealEditModal.record.fullName}!`);
      setMealEditModal(null);
    } catch (err) {
      showToast(err?.response?.data?.message || err?.message || 'Chưa thể lưu điều chỉnh phần đồ ăn.');
    } finally {
      setMealEditSaving(false);
    }
  };
  const totalRsvpPages = Math.max(1, Math.ceil(filteredRsvps.length / rsvpPageSize));
  const safeRsvpPage = Math.min(rsvpPage, totalRsvpPages);
  const pagedRsvps = useMemo(() => {
    const start = (safeRsvpPage - 1) * rsvpPageSize;
    return filteredRsvps.slice(start, start + rsvpPageSize);
  }, [filteredRsvps, safeRsvpPage, rsvpPageSize]);

  // ── Derived Metrics ──
  const brideInvCount = useMemo(
    () => invitations.filter((x) => x.side !== 'groom').length,
    [invitations]
  );
  const groomInvCount = useMemo(
    () => invitations.filter((x) => x.side === 'groom').length,
    [invitations]
  );
  const brideRsvpCount = useMemo(
    () => rsvps.filter((x) => resolveRsvpGuestGroup(x, rsvpOptionSources) === 'bride').length,
    [rsvps, rsvpOptionSources]
  );
  const groomRsvpCount = useMemo(
    () => rsvps.filter((x) => resolveRsvpGuestGroup(x, rsvpOptionSources) === 'groom').length,
    [rsvps, rsvpOptionSources]
  );
  const mutualRsvpCount = useMemo(
    () => rsvps.filter((x) => resolveRsvpGuestGroup(x, rsvpOptionSources) === 'mutual').length,
    [rsvps, rsvpOptionSources]
  );
  const countAttendingGuests = (list) =>
    list.reduce((sum, x) => sum + (x.attendance === false ? 0 : Number(x.guestCount) || 1), 0);
  const totalAttendingPeople = useMemo(() => countAttendingGuests(rsvps), [rsvps]);
  const brideAttendingPeople = useMemo(
    () =>
      countAttendingGuests(
        rsvps.filter((x) => resolveRsvpGuestGroup(x, rsvpOptionSources) === 'bride')
      ),
    [rsvps, rsvpOptionSources]
  );
  const groomAttendingPeople = useMemo(
    () =>
      countAttendingGuests(
        rsvps.filter((x) => resolveRsvpGuestGroup(x, rsvpOptionSources) === 'groom')
      ),
    [rsvps, rsvpOptionSources]
  );
  const mutualAttendingPeople = useMemo(
    () =>
      countAttendingGuests(
        rsvps.filter((x) => resolveRsvpGuestGroup(x, rsvpOptionSources) === 'mutual')
      ),
    [rsvps, rsvpOptionSources]
  );

  const lastUpdatedLabel = useMemo(() => {
    if (!settings?.updatedAt) return 'Mặc định gốc';
    return formatAdminDateTime(settings.updatedAt) || 'Vừa xong';
  }, [settings?.updatedAt]);

  // ── Handlers for Draft Updates & Persistence ──
  const updateSharedField = (lang, key, value) => {
    setDraft((prev) => ({
      ...prev,
      shared: {
        ...prev.shared,
        [lang]: {
          ...(prev.shared?.[lang] || {}),
          [key]: value,
        },
      },
    }));
  };

  const UNIVERSAL_SIDE_FIELDS = useMemo(
    () =>
      new Set([
        'dateShort',
        'isoDate',
        'phone',
        'dob',
        'googleMapsUrl',
        'embedMapUrl',
        'rsvpGuestCountEnabled',
        'rsvpGuestCountMax',
        'rsvpMealEnabled',
        'rsvpMealNoteEnabled',
        'rsvpLockAt',
        'rsvpLockMode',
      ]),
    []
  );

  const formatLockScheduleDisplay = useCallback((rawLockAt) => {
    const ms = parseVietnamLockTimestampMs(rawLockAt);
    if (!Number.isFinite(ms)) return 'Chưa đặt ngày khóa';
    const vn = new Date(ms + 7 * 3600 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())} — ${pad(vn.getUTCDate())}/${pad(
      vn.getUTCMonth() + 1
    )}/${vn.getUTCFullYear()}`;
  }, []);

  const updateSideLockDate = useCallback((sideKey, nextLockAt, forceAutoIfLocked = false) => {
    setDraft((prev) => {
      const sidePrev = prev?.[sideKey] || {};
      const nextMode =
        forceAutoIfLocked && sidePrev.rsvpLockMode === 'locked'
          ? 'auto'
          : sidePrev.rsvpLockMode || 'auto';
      return {
        ...prev,
        [sideKey]: {
          ...sidePrev,
          rsvpLockAt: nextLockAt,
          rsvpLockMode: nextMode,
        },
      };
    });
  }, []);

  const extendSideRsvpLockDays = useCallback(
    (sideKey, daysToAdd) => {
      const sidePrev = draft?.[sideKey] || {};
      const currentMs = parseVietnamLockTimestampMs(sidePrev.rsvpLockAt);
      const nowMs = Date.now();
      const anchorMs = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
      const nextLocal = formatVietnamLockDateTimeLocal(anchorMs + daysToAdd * 86400 * 1000);
      updateSideLockDate(sideKey, nextLocal, true);
    },
    [draft, updateSideLockDate]
  );

  const updateSideField = (sideKey, field, value, lang = sidePreviewLang) => {
    setDraft((prev) => {
      const sidePrev = prev[sideKey] || {};
      if (lang === 'vi' || UNIVERSAL_SIDE_FIELDS.has(field)) {
        return {
          ...prev,
          [sideKey]: {
            ...sidePrev,
            [field]: value,
          },
        };
      }
      return {
        ...prev,
        [sideKey]: {
          ...sidePrev,
          i18n: {
            ...(sidePrev.i18n || {}),
            [lang]: {
              ...(sidePrev.i18n?.[lang] || {}),
              [field]: value,
            },
          },
        },
      };
    });
  };

  const editSchedules = (sideKey, update) => {
    setDraft((prev) => {
      const side = prev[sideKey];
      const edit = (branch, language) => ({
        ...branch,
        scheduleItems: update(branch.scheduleItems, language),
      });
      return {
        ...prev,
        [sideKey]: {
          ...edit(side, 'vi'),
          i18n: {
            ...side.i18n,
            en: edit(side.i18n.en, 'en'),
            zh: edit(side.i18n.zh, 'zh'),
          },
        },
      };
    });
  };

  const updateScheduleItem = (sideKey, index, field, value) => {
    editSchedules(sideKey, (items, language) => {
      if (field !== 'time' && language !== sidePreviewLang) return items;
      return items.map((item, idx) => idx === index ? { ...item, [field]: value } : item);
    });
  };

  const addScheduleItem = (sideKey) => {
    const entries = {
      vi: { title: 'MỤC MỚI', detail: 'Mô tả hoạt động...' },
      en: { title: 'NEW EVENT', detail: 'Activity description...' },
      zh: { title: '新环节', detail: '活动详情...' },
    };
    editSchedules(sideKey, (items, language) => [...items, { time: '06:00 PM', ...entries[language] }]);
  };

  const removeScheduleItem = (sideKey, index) => {
    editSchedules(sideKey, (items) => items.filter((_, idx) => idx !== index));
  };

  // ── Per-Side RSVP "Bạn là khách của ai?" Option Customizer (Bride & Groom independent) ──
  const getSideRsvpOptions = (sideKey) => {
    const list = draft?.[sideKey]?.rsvpSideOptions;
    return Array.isArray(list) ? list : buildDefaultRsvpSideOptions(sideKey);
  };

  const setSideRsvpOptions = (sideKey, updater) => {
    setDraft((prev) => {
      const sidePrev = prev[sideKey] || {};
      const currentList = Array.isArray(sidePrev.rsvpSideOptions)
        ? sidePrev.rsvpSideOptions
        : buildDefaultRsvpSideOptions(sideKey);
      return {
        ...prev,
        [sideKey]: {
          ...sidePrev,
          rsvpSideOptions: updater(currentList),
        },
      };
    });
  };

  const toggleRsvpSideOption = (sideKey, optId) => {
    setSideRsvpOptions(sideKey, (list) =>
      list.map((item) =>
        item.id === optId ? { ...item, enabled: item.enabled === false } : item
      )
    );
  };

  const updateRsvpSideOptionLabel = (sideKey, optId, value, lang = sidePreviewLang) => {
    setSideRsvpOptions(sideKey, (list) =>
      list.map((item) => {
        if (item.id !== optId) return item;
        const prevLabel = item.label && typeof item.label === 'object' ? item.label : {};
        return {
          ...item,
          label: {
            ...prevLabel,
            [lang]: value,
          },
        };
      })
    );
  };

  const addRsvpSideOption = (sideKey) => {
    const newId = `opt_${Date.now().toString(36)}`;
    setSideRsvpOptions(sideKey, (list) => [
      ...list,
      {
        id: newId,
        enabled: true,
        label: {
          vi: sideKey === 'groom' ? 'Bạn bè & Đồng nghiệp Chú Rể' : 'Bạn bè & Đồng nghiệp Cô Dâu',
          en: sideKey === 'groom' ? "Groom's Friends & Colleagues" : "Bride's Friends & Colleagues",
          zh: sideKey === 'groom' ? '新郎朋友与同事' : '新娘朋友与同事',
        },
      },
    ]);
  };

  const removeRsvpSideOption = (sideKey, optId) => {
    setSideRsvpOptions(sideKey, (list) => list.filter((item) => item.id !== optId));
  };

  const resetRsvpSideOptions = (sideKey) => {
    setSideRsvpOptions(sideKey, () => buildDefaultRsvpSideOptions(sideKey));
  };

  const getSideRsvpMealOptions = (sideKey) => {
    const list = draft?.[sideKey]?.rsvpMealOptions;
    return Array.isArray(list) ? list : buildDefaultRsvpMealOptions();
  };

  const setSideRsvpMealOptions = (sideKey, updater) => {
    setDraft((prev) => {
      const sidePrev = prev[sideKey] || {};
      const currentList = Array.isArray(sidePrev.rsvpMealOptions)
        ? sidePrev.rsvpMealOptions
        : buildDefaultRsvpMealOptions();
      return {
        ...prev,
        [sideKey]: {
          ...sidePrev,
          rsvpMealOptions: updater(currentList),
        },
      };
    });
  };

  const toggleRsvpMealOption = (sideKey, optId) => {
    setSideRsvpMealOptions(sideKey, (list) =>
      list.map((item) =>
        item.id === optId ? { ...item, enabled: item.enabled === false } : item
      )
    );
  };

  const updateRsvpMealOptionLabel = (sideKey, optId, value, lang = sidePreviewLang) => {
    setSideRsvpMealOptions(sideKey, (list) =>
      list.map((item) => {
        if (item.id !== optId) return item;
        const prevLabel = item.label && typeof item.label === 'object' ? item.label : {};
        return {
          ...item,
          label: {
            ...prevLabel,
            [lang]: value,
          },
        };
      })
    );
  };

  const addRsvpMealOption = (sideKey) => {
    const newId = `meal_${Date.now().toString(36)}`;
    setSideRsvpMealOptions(sideKey, (list) => [
      ...list,
      {
        id: newId,
        enabled: true,
        label: {
          vi: 'Khẩu phần khác',
          en: 'Special Meal',
          zh: '其他餐食',
        },
      },
    ]);
  };

  const removeRsvpMealOption = (sideKey, optId) => {
    setSideRsvpMealOptions(sideKey, (list) => list.filter((item) => item.id !== optId));
  };

  const resetRsvpMealOptions = (sideKey) => {
    setSideRsvpMealOptions(sideKey, () => buildDefaultRsvpMealOptions());
  };

  // ── Database Auxiliary Content, Theme & Media Updaters ──
  const [auxSectionTab, setAuxSectionTab] = useState('rsvp');
  const [mediaCatFilter, setMediaCatFilter] = useState('all');
  const [galleryEditLang, setGalleryEditLang] = useState('vi');
  const [galleryCatFilter, setGalleryCatFilter] = useState('all');

  const updateAuxiliaryField = (lang, group, key, value) => {
    setDraft((prev) => ({
      ...prev,
      auxiliary: {
        ...(prev.auxiliary || {}),
        [lang]: {
          ...(prev.auxiliary?.[lang] || {}),
          [group]: {
            ...(prev.auxiliary?.[lang]?.[group] || {}),
            [key]: value,
          },
        },
      },
    }));
  };

  const updateThemeField = (key, value) => {
    setDraft((prev) => ({
      ...prev,
      theme: {
        ...(prev.theme || {}),
        [key]: value,
      },
    }));
  };

  const updateMediaSlot = (slotKey, patch) => {
    setDraft((prev) => {
      const prevSlot = prev.media?.[slotKey] || DEFAULT_MEDIA_SLOTS[slotKey] || {};
      const nextSlot = { ...prevSlot, ...patch };
      const next = {
        ...prev,
        media: {
          ...(prev.media || {}),
          [slotKey]: nextSlot,
        },
      };
      if (slotKey === 'bride_avatar' && patch.src) {
        next.bride = { ...(prev.bride || {}), avatar: patch.src };
      } else if (slotKey === 'groom_avatar' && patch.src) {
        next.groom = { ...(prev.groom || {}), avatar: patch.src };
      } else if (slotKey === 'bride_venue_etching' && patch.src) {
        next.bride = { ...(prev.bride || {}), venueEtching: patch.src };
      } else if (slotKey === 'groom_venue_etching' && patch.src) {
        next.groom = { ...(prev.groom || {}), venueEtching: patch.src };
      }
      return next;
    });
  };

  const resetMediaSlot = (slotKey) => {
    const defSlot = DEFAULT_MEDIA_SLOTS[slotKey];
    if (!defSlot) return;
    updateMediaSlot(slotKey, { src: defSlot.src, position: defSlot.position });
  };

  const handleUploadMediaSlot = async (slotKey, file) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1500, 0.82);
      updateMediaSlot(slotKey, { src: dataUrl });
      showToast('✓ Đã nén WebP & nạp ảnh — bấm Lưu để cập nhật!');
    } catch (err) {
      showToast(err.message || 'Không xử lý được tệp ảnh.');
    }
  };

  const updateGalleryPhoto = (photoId, patch, lang = galleryEditLang) => {
    setDraft((prev) => {
      const current = Array.isArray(prev.gallery) ? prev.gallery : [];
      return {
        ...prev,
        gallery: current.map((item) => {
          if (item.id !== photoId) return item;
          const normalizedPatch = { ...patch };
          if (
            'src' in normalizedPatch &&
            !('fullSrc' in normalizedPatch) &&
            !/^\/photos\/tuan-\d{4}\.(?:webp|jpe?g)$/i.test(String(normalizedPatch.src || ''))
          ) {
            normalizedPatch.fullSrc = normalizedPatch.src;
            normalizedPatch.thumbnail = normalizedPatch.src;
          }
          if (lang === 'vi' || (!('title' in normalizedPatch) && !('caption' in normalizedPatch))) {
            return { ...item, ...normalizedPatch };
          }
          const { title, caption, ...rest } = normalizedPatch;
          const prevLoc = item.i18n?.[lang] || {};
          return {
            ...item,
            ...rest,
            i18n: {
              ...(item.i18n || {}),
              [lang]: {
                ...prevLoc,
                ...(title !== undefined ? { title } : {}),
                ...(caption !== undefined ? { caption } : {}),
              },
            },
          };
        }),
      };
    });
  };

  const handleUploadGalleryPhoto = async (photoId, file) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 1500, 0.82);
      updateGalleryPhoto(photoId, { src: dataUrl, fullSrc: dataUrl, thumbnail: dataUrl }, 'vi');
      showToast('✓ Đã thay ảnh mới — bấm Lưu để cập nhật!');
    } catch (err) {
      showToast(err.message || 'Không xử lý được tệp ảnh.');
    }
  };

  const handleAddGalleryPhoto = async (file = null) => {
    let initialSrc = '/photos/tuan-0923.webp';
    if (file) {
      try {
        initialSrc = await compressImageFileToDataUrl(file, 1500, 0.82);
      } catch (err) {
        showToast(err.message || 'Không xử lý được tệp ảnh.');
        return;
      }
    }
    setDraft((prev) => {
      const current = Array.isArray(prev.gallery) ? prev.gallery : [];
      const maxId = current.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0);
      const nextItem = {
        id: maxId + 1,
        sortOrder: current.length + 1,
        src: initialSrc,
        fullSrc: file ? initialSrc : '',
        thumbnail: file ? initialSrc : '',
        category: galleryCatFilter === 'all' ? 'grand-hall' : galleryCatFilter,
        position: '50% 28%',
        cameoPosition: '50% 28%',
        cameoZoom: 1.15,
        inCameo: true,
        active: true,
        title: 'Khoảnh Khắc Hạnh Phúc',
        caption: 'Lưu giữ kỷ niệm ngày chung đôi',
        i18n: {
          en: { title: 'Cherished Moment', caption: 'Celebrating our wedding day together' },
          zh: { title: '幸福瞬间', caption: '记录我们喜结连理的美好时刻' },
        },
      };
      return {
        ...prev,
        gallery: [nextItem, ...current],
      };
    });
    showToast('✓ Đã thêm ảnh vào Album — bấm Lưu để cập nhật!');
  };

  const removeGalleryPhoto = (photoId) => {
    setDraft((prev) => ({
      ...prev,
      gallery: (prev.gallery || []).filter((item) => item.id !== photoId),
    }));
  };

  const moveGalleryPhoto = (photoId, dir) => {
    setDraft((prev) => {
      const arr = [...(prev.gallery || [])];
      const idx = arr.findIndex((p) => p.id === photoId);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= arr.length) return prev;
      [arr[idx], arr[targetIdx]] = [arr[targetIdx], arr[idx]];
      return { ...prev, gallery: arr.map((p, i) => ({ ...p, sortOrder: i + 1 })) };
    });
  };

  const persistCms = async (action, successMessage) => {
    if (savingSettingsRef.current) return;
    savingSettingsRef.current = true;
    setSavingSettings(true);
    try {
      await action();
      showToast(successMessage);
    } catch (error) {
      if (error.response?.status === 409 || error.code === 'CMS_REVISION_CONFLICT') {
        await syncCmsSettings(true).catch(() => {});
        showToast('Thiệp vừa được cập nhật ở tab khác. Hãy bấm Lưu thêm một lần nữa để ghi đè.');
      } else {
        const serverMsg = error?.response?.data?.message;
        showToast(serverMsg || 'Chưa lưu được thay đổi. Vui lòng thử lại.');
      }
    } finally {
      savingSettingsRef.current = false;
      setSavingSettings(false);
    }
  };

  const resolveDraftRevision = async () => {
    if (editor.revision !== null) return editor.revision;
    const confirmed = await syncCmsSettings(true);
    return confirmed.revision ?? 0;
  };

  const updateSavedDraft = (saved) => {
    setEditor((current) => ({
      draft: current.draft === draft || !hasSettingsChanges(current.draft, current.base) ? saved.settings : current.draft,
      base: saved.settings,
      revision: saved.revision,
    }));
  };

  const saveDraftWithRevisionRetry = async (targetDraft) => {
    const revision = await resolveDraftRevision();
    try {
      return await saveCmsSettings(targetDraft, revision);
    } catch (error) {
      if (error?.response?.status !== 409) throw error;
      const latest = await syncCmsSettings(true);
      return saveCmsSettings(targetDraft, latest.revision ?? 0);
    }
  };

  const handleSaveSettings = async (label = 'cấu hình thiệp') => {
    await persistCms(async () => {
      updateSavedDraft(await saveDraftWithRevisionRetry(draft));
    }, `✓ Đã cập nhật ${label} thành công!`);
  };

  const [pinConfirmDialog, setPinConfirmDialog] = useState(null);
  const [pinInputValue, setPinInputValue] = useState('');
  const [pinDialogError, setPinDialogError] = useState('');
  const [pinVerifying, setPinVerifying] = useState(false);
  const pinInputRef = useRef(null);

  const openPinDeleteDialog = useCallback(
    ({ title, description, confirmLabel = 'Xác nhận xóa', onConfirm }) => {
      setPinInputValue('');
      setPinDialogError('');
      setPinVerifying(false);
      setPinConfirmDialog({ title, description, confirmLabel, onConfirm });
    },
    []
  );

  const closePinDeleteDialog = useCallback(() => {
    if (pinVerifying) return;
    setPinConfirmDialog(null);
    setPinInputValue('');
    setPinDialogError('');
  }, [pinVerifying]);

  useEffect(() => {
    if (!pinConfirmDialog) return undefined;
    const focusTimer = window.setTimeout(() => {
      pinInputRef.current?.focus();
    }, 30);
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !pinVerifying) {
        setPinConfirmDialog(null);
        setPinInputValue('');
        setPinDialogError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pinConfirmDialog, pinVerifying]);

  const handleConfirmPinDelete = async (e) => {
    e.preventDefault();
    if (!pinConfirmDialog || pinVerifying) return;
    const trimmedPin = pinInputValue.trim();
    if (!trimmedPin) {
      setPinDialogError('Vui lòng nhập mật mã Admin để xác nhận.');
      pinInputRef.current?.focus();
      return;
    }

    setPinVerifying(true);
    setPinDialogError('');
    try {
      await verifyAdminPin(trimmedPin);
      const callback = pinConfirmDialog.onConfirm;
      setPinConfirmDialog(null);
      setPinInputValue('');
      await callback(trimmedPin);
    } catch (err) {
      setPinDialogError(err?.message || 'Mật mã Admin không đúng. Vui lòng thử lại.');
      setPinInputValue('');
      window.setTimeout(() => pinInputRef.current?.focus(), 20);
    } finally {
      setPinVerifying(false);
    }
  };

  const deleteInvitations = async (action, pin) => {
    setInvDeletePending(true);
    try {
      if (action.clearAll) {
        await clearCreatedInvitations(action.side, pin);
        setInvSelection((previous) => previous?.side === action.side ? null : previous);
        showToast(`✓ Đã xóa danh sách thiệp của ${action.sideLabel}!`);
      } else {
        await deleteSelectedInvitations(action.side, action.ids, pin);
        setInvSelection((previous) => {
          if (previous?.side !== action.side) return previous;
          const ids = new Set(previous.ids);
          for (const id of action.ids) ids.delete(id);
          return { side: action.side, ids };
        });
        showToast(
          action.guestName
            ? `✓ Đã xóa thiệp mời của ${action.guestName}!`
            : `✓ Đã xóa ${action.ids.length} thiệp đã chọn!`
        );
      }
    } finally {
      setInvDeletePending(false);
    }
  };

  const requestInvitationDelete = ({ ids = [], guestName = '', clearAll = false }) => {
    if (clearAll && !isSuperAdmin) return;
    if (invDeletePending || (!clearAll && ids.length === 0)) return;
    const sideLabel = guestCardSide === 'groom' ? 'Khách Chú rể' : 'Khách Cô dâu';
    const title = clearAll ? 'Xác nhận xóa danh sách thiệp' : 'Xác nhận xóa thiệp mời';
    const description = clearAll
      ? `Bạn muốn xóa toàn bộ danh sách thiệp đã tạo của ${sideLabel} (${sideInvitations.length} thiệp)?`
      : guestName
        ? `Bạn muốn xóa thiệp mời của “${guestName}”?`
        : `Bạn muốn xóa ${ids.length} thiệp đã chọn của ${sideLabel}?`;
    const action = {
      type: 'delete', side: guestCardSide, ids, guestName, clearAll, sideLabel,
      title, description, confirmLabel: 'Xác nhận xóa',
    };

    if (isSuperAdmin) {
      openPinDeleteDialog({
        title,
        description: `${description} Nhập mật mã Admin cấp cao để xác nhận xóa.`,
        confirmLabel: action.confirmLabel,
        onConfirm: async (pin) => {
          try {
            await deleteInvitations(action, pin);
          } catch (err) {
            showToast(err?.response?.data?.message || 'Chưa thể xóa thiệp mời. Vui lòng thử lại.');
          }
        },
      });
    } else if (!clearAll) {
      setInvAction(action);
    }
  };

  const confirmInvitationAction = async (details) => {
    if (invAction.type === 'delete') {
      await deleteInvitations(invAction);
      return;
    }
    await updateCreatedInvitation(invAction.invitation.id, invAction.side, details);
    showToast('✓ Đã cập nhật thông tin thiệp mời!');
  };

  const handleLogoutAdmin = () => {
    if (
      isDirty &&
      !window.confirm('Bạn có thay đổi chưa lưu. Bạn vẫn muốn đăng xuất khỏi trang Admin?')
    ) {
      return;
    }
    setSidebarOpen(false);
    void logoutAdmin();
  };

  const handleResetAllSettings = () => {
    openPinDeleteDialog({
      title: 'Xác nhận khôi phục mặc định',
      description:
        'Thao tác này sẽ xóa các tùy chỉnh hiện tại và đưa toàn bộ nội dung thiệp Cô dâu, Chú rể, Footer và Nhạc nền về mặc định ban đầu. Vui lòng nhập mật mã Admin để xác nhận.',
      confirmLabel: 'Xác nhận khôi phục',
      onConfirm: async () => {
        await persistCms(async () => {
          const revision = await resolveDraftRevision();
          try {
            updateSavedDraft(await resetCmsSettings(revision));
          } catch (error) {
            if (error?.response?.status !== 409) throw error;
            const latest = await syncCmsSettings(true);
            updateSavedDraft(await resetCmsSettings(latest.revision ?? 0));
          }
          setPreviewKey((k) => k + 1);
        }, 'Đã khôi phục cấu hình mặc định!');
      },
    });
  };

  const loadLegacyDraft = () => {
    if ((isDirty || settingsRevision > 0) && !window.confirm('Mở bản lưu cũ của cả hai thiệp để kiểm tra trước khi lưu?')) return;
    setEditor({ draft: legacySettings, base: settings, revision: settingsRevision });
    setLegacySettingsLoaded(true);
    if (!['bride', 'groom'].includes(activeTab)) switchTab('bride');
    showToast('Đã mở bản lưu trên máy. Bấm Lưu để đồng bộ sang các thiết bị.');
  };

  const loadLatestDraft = () => {
    if (!window.confirm('Bỏ bản nháp để mở nội dung mới nhất đã lưu?')) return;
    setEditor({ draft: settings, base: settings, revision: settingsRevision });
  };

  // Dashboard Live Preview URL (?preview=1 enables live postMessage draft & scroll sync)
  const previewUrl = useMemo(() => {
    const path = previewSide === 'groom' ? '/chu-re' : '/';
    const params = new URLSearchParams();
    params.set('preview', '1');
    if (previewLang !== 'vi') params.set('lang', previewLang);
    return `${path}?${params.toString()}`;
  }, [previewSide, previewLang]);

  // Compact Single-Line Header Metadata
  const headerMeta = {
    dashboard: {
      title: 'Tổng quan hệ thống',
      badge: `Cập nhật: ${lastUpdatedLabel}`,
    },
    bride: {
      title: 'Chỉnh sửa Thiệp Cô dâu',
      badge: `${draft?.bride?.dateShort || '17.01.2027'} • Đã tạo ${brideInvCount} • RSVP ${brideRsvpCount}`,
    },
    groom: {
      title: 'Chỉnh sửa Thiệp Chú rể',
      badge: `${draft?.groom?.dateShort || '24.01.2027'} • Đã tạo ${groomInvCount} • RSVP ${groomRsvpCount}`,
    },
    images: {
      title: 'Hình ảnh & Album cưới',
      badge: `${Object.keys(DEFAULT_MEDIA_SLOTS).length} vị trí ảnh • ${(draft?.gallery || []).length} ảnh Album`,
    },
    music: {
      title: 'Nhạc nền mặc định',
      badge: `${playlist.length} bản nhạc (cao trào 6.00s)`,
    },
    'guests-bride': {
      title: 'Khách mời Cô dâu (Nhà Gái)',
      badge: `Lễ Vu Quy ${draft?.bride?.dateShort || '17.01.2027'} • Đã tạo ${brideInvCount} thiệp`,
    },
    'guests-groom': {
      title: 'Khách mời Chú rể (Nhà Trai)',
      badge: `Lễ Thành Hôn ${draft?.groom?.dateShort || '24.01.2027'} • Đã tạo ${groomInvCount} thiệp`,
    },
    rsvp: {
      title: 'Xác nhận tham dự (RSVP)',
      badge: `${rsvps.length} lượt xác nhận`,
    },
    'super-admin': {
      title: 'Quản trị cấp cao',
      badge: `${adminAccounts.length || 1} tài khoản • Ẩn/Hiện Section`,
    },
  }[activeTab] || { title: 'Quản trị thiệp cưới', badge: '' };

  const isStudioTab = activeTab === 'bride' || activeTab === 'groom';

  // ═══════════════════════════════════════════════════════════════════════════
  // SPLIT-SCREEN SCROLL-SYNC STUDIO FOR BRIDE & GROOM INVITATIONS
  // Left: Ordered Section Editor | Right: Full-Height Scroll-Synced Live Preview
  // ═══════════════════════════════════════════════════════════════════════════
  const renderSideStudio = (sideKey) => {
    const isGroom = sideKey === 'groom';
    const sideBase = draft?.[sideKey] || {};
    // Resolve active localized view (VI / EN / ZH) merged over universal fields (dateShort, isoDate, phone, dob, map URLs)
    const sideObj =
      sidePreviewLang === 'vi'
        ? sideBase
        : {
            ...sideBase,
            ...(sideBase.i18n?.[sidePreviewLang] || {}),
          };
    const editLangMeta =
      LANGUAGE_OPTIONS.find((l) => l.code === sidePreviewLang) || LANGUAGE_OPTIONS[0];
    const livePath = isGroom ? '/chu-re' : '/';
    const sideIframeSrc = `${livePath}?preview=1${
      sidePreviewLang !== 'vi' ? `&lang=${sidePreviewLang}` : ''
    }`;
    const sideLockEval = evaluateSideRsvpLock(sideBase);

    return (
      <div
        className={`${styles.studioSplitLayout} ${
          sidePreviewDevice === 'desktop'
            ? styles.studioSplitDesktop
            : sidePreviewDevice === 'tablet'
              ? styles.studioSplitTablet
              : ''
        }`}
      >
        {/* MOBILE ONLY (< 768px): Sticky Edit / Live Preview Switcher + VI/EN/ZH Language Pills */}
        <div className={styles.mobileStudioBar}>
          <div className={styles.mobileModeTabs}>
            <button
              type="button"
              className={`${styles.mobileModeBtn} ${
                studioMobileMode === 'edit' ? styles.mobileModeBtnActive : ''
              }`}
              onClick={() => switchMobileStudioMode('edit')}
            >
              <PenLine size={13} />
              <span>Sửa nội dung</span>
            </button>
            <button
              type="button"
              className={`${styles.mobileModeBtn} ${
                studioMobileMode === 'preview' ? styles.mobileModeBtnActive : ''
              }`}
              onClick={() => switchMobileStudioMode('preview')}
            >
              <Eye size={13} />
              <span>Xem trước</span>
            </button>
          </div>

          <div className={styles.langPillGroup}>
            {LANGUAGE_OPTIONS.map((l) => (
              <button
                key={l.code}
                type="button"
                className={`${styles.smallLangPill} ${
                  sidePreviewLang === l.code ? styles.smallLangPillActive : ''
                }`}
                onClick={() => setSidePreviewLang(l.code)}
              >
                {l.code.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {/* LEFT PANE: Independently Scrollable Editor Ordered 1:1 With Invitation Sections */}
        <div
          ref={editorPaneRef}
          className={`${styles.studioEditorPane} ${
            studioMobileMode === 'preview' ? styles.studioPaneHiddenMobile : ''
          }`}
          onScroll={handleStudioEditorScroll}
          onFocusCapture={handleStudioFocusCapture}
        >
          {/* Sticky Section Quick-Jump Bar + Save Button Right Beside 6. RSVP */}
          <div data-jump-bar="1" className={styles.sectionJumpBar}>
            {SIDE_EDITOR_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                className={`${styles.sectionJumpPill} ${
                  activeSection === sec.id ? styles.sectionJumpPillActive : ''
                }`}
                onClick={() => jumpToStudioSection(sec.id)}
              >
                {sec.short}
              </button>
            ))}

            <button
              type="button"
              className={styles.btnJumpBarSave}
              disabled={savingSettings}
              onClick={() =>
                handleSaveSettings(
                  `${isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'} (${sidePreviewLang.toUpperCase()})`
                )
              }
            >
              <Save size={13} />
              <span>Lưu ({sidePreviewLang.toUpperCase()})</span>
            </button>

            <span className={styles.editingLangBadge}>
              {editLangMeta.flag} {editLangMeta.name}
            </span>
          </div>

          <div className={styles.studioCardsStack}>
            {/* 1. HERO / OPENING COVER (#hero) */}
            <section
              data-preview-section="hero"
              className={`${styles.studioCard} ${
                activeSection === 'hero' ? styles.studioCardActive : ''
              }`}
            >
              <div className={styles.studioCardHeader}>
                <span className={styles.studioStepNum}>1</span>
                <div>
                  <h3 className={styles.studioCardTitle}>
                    Bìa mở đầu &amp; Tên hiển thị ({isGroom ? 'Chú rể' : 'Cô dâu'})
                  </h3>
                  <p className={styles.studioCardHint}>
                    Hiển thị ngay trên trang đầu tiên của thiệp và mặt ngoài phong bì sáp.
                  </p>
                </div>
              </div>

              <div className={styles.fieldGrid2}>
                <div className={styles.fieldGroup}>
                  <label>Tên hiển thị ngắn (trên bìa mở đầu)</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.shortName || ''}
                    onChange={(e) => updateSideField(sideKey, 'shortName', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label>Ngày cưới trên bìa (dd.mm.yyyy)</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.dateShort || ''}
                    onChange={(e) => updateSideField(sideKey, 'dateShort', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label>Tên nghi lễ (trên phong bì)</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.ceremonyTitle || ''}
                    onChange={(e) => updateSideField(sideKey, 'ceremonyTitle', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label>Tiêu đề thiệp</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.cardTitle || ''}
                    onChange={(e) => updateSideField(sideKey, 'cardTitle', e.target.value)}
                  />
                </div>
              </div>
            </section>

            {/* 2. COUNTDOWN (#countdown) */}
            <section
              data-preview-section="countdown"
              className={`${styles.studioCard} ${
                activeSection === 'countdown' ? styles.studioCardActive : ''
              }`}
            >
              <div className={styles.studioCardHeader}>
                <span className={styles.studioStepNum}>2</span>
                <div>
                  <h3 className={styles.studioCardTitle}>Khung Đếm ngược ngày cưới</h3>
                  <p className={styles.studioCardHint}>
                    Nhập theo định dạng dễ đọc <strong>yyyy-mm-dd</strong> và{' '}
                    <strong>giờ-phút-giây</strong> (tự động tính theo múi giờ Việt Nam).
                  </p>
                </div>
              </div>

              <CountdownDateTimeFields
                isoDate={sideObj.isoDate}
                isGroom={isGroom}
                onChangeIso={(nextIso) => updateSideField(sideKey, 'isoDate', nextIso)}
              />
            </section>

            {/* 3. FORMAL INVITATION & FAMILY (#invitation) */}
            <section
              data-preview-section="invitation"
              className={`${styles.studioCard} ${
                activeSection === 'invitation' ? styles.studioCardActive : ''
              }`}
            >
              <div className={styles.studioCardHeader}>
                <span className={styles.studioStepNum}>3</span>
                <div>
                  <h3 className={styles.studioCardTitle}>
                    Thiệp mời chính &amp; Gia đình {isGroom ? 'Nhà Trai' : 'Nhà Gái'}
                  </h3>
                  <p className={styles.studioCardHint}>
                    Thông tin song thân, họ tên đầy đủ, bộ lịch 3 ô, ngày âm lịch và địa điểm trên thiệp.
                  </p>
                </div>
              </div>

              <div className={styles.fieldGrid2}>
                <div className={styles.fieldGroup}>
                  <label>Họ và tên đầy đủ ({isGroom ? 'Chú rể' : 'Cô dâu'})</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.fullName || ''}
                    onChange={(e) => updateSideField(sideKey, 'fullName', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label>Dòng Giờ &amp; Thứ trên thiệp chính</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.timeDayHeader || ''}
                    onChange={(e) => updateSideField(sideKey, 'timeDayHeader', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label>Thông tin Cha</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.father || ''}
                    onChange={(e) => updateSideField(sideKey, 'father', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label>Thông tin Mẹ</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.mother || ''}
                    onChange={(e) => updateSideField(sideKey, 'mother', e.target.value)}
                  />
                </div>
              </div>

              <div className={styles.fieldGrid3}>
                <div className={styles.fieldGroup}>
                  <label>Ô Tháng (trái)</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.monthBox || ''}
                    onChange={(e) => updateSideField(sideKey, 'monthBox', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label>Số Ngày lớn (giữa)</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.dayNumber || ''}
                    onChange={(e) => updateSideField(sideKey, 'dayNumber', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label>Ô Năm (phải)</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.yearBox || ''}
                    onChange={(e) => updateSideField(sideKey, 'yearBox', e.target.value)}
                  />
                </div>
              </div>

              <div className={styles.fieldGrid2}>
                <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                  <label>Dòng Ngày Âm lịch</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.lunarDate || ''}
                    onChange={(e) => updateSideField(sideKey, 'lunarDate', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                  <label>Tên địa điểm in hoa (cuối thiệp chính)</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.venueHostName || ''}
                    onChange={(e) => updateSideField(sideKey, 'venueHostName', e.target.value)}
                  />
                </div>
              </div>
            </section>

            {/* 4. SCHEDULE / TIMELINE (#schedule) */}
            <section
              data-preview-section="schedule"
              className={`${styles.studioCard} ${
                activeSection === 'schedule' ? styles.studioCardActive : ''
              }`}
            >
              <div className={styles.panelHeaderFlex}>
                <div className={styles.studioCardHeader} style={{ marginBottom: 0 }}>
                  <span className={styles.studioStepNum}>4</span>
                  <div>
                    <h3 className={styles.studioCardTitle}>
                      Lịch trình buổi lễ ({(sideObj.scheduleItems || []).length} khung giờ)
                    </h3>
                    <p className={styles.studioCardHint}>
                      Hiển thị bên trong khung rèm nhung phần Lịch Trình.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.btnSmallOutline}
                  onClick={() => addScheduleItem(sideKey)}
                >
                  <Plus size={13} />
                  <span>Thêm mốc giờ</span>
                </button>
              </div>

              <div className={styles.scheduleEditorList}>
                {(sideObj.scheduleItems || []).map((item, idx) => (
                  <div key={idx} className={styles.scheduleEditorItem}>
                    <div className={styles.scheduleRowTop}>
                      <span className={styles.scheduleStepBadge}>Mốc #{idx + 1}</span>
                      <button
                        type="button"
                        className={styles.iconDangerBtn}
                        title="Xoá mốc giờ này"
                        onClick={() =>
                          openPinDeleteDialog({
                            title: 'Xác nhận xóa mốc lịch trình',
                            description: `Bạn có chắc chắn muốn xóa Mốc #${idx + 1}${
                              item.title ? ` (${item.title})` : ''
                            } khỏi lịch trình ${isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'} không? Nhập mật mã Admin để xác nhận.`,
                            confirmLabel: 'Xác nhận xóa',
                            onConfirm: async () => {
                              removeScheduleItem(sideKey, idx);
                              showToast('✓ Đã xoá mốc lịch trình (bấm Lưu để cập nhật)!');
                            },
                          })
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className={styles.fieldGrid2}>
                      <div className={styles.fieldGroup}>
                        <label>Giờ (VD: 10:30 AM / 17:30 PM)</label>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={item.time || ''}
                          onChange={(e) => updateScheduleItem(sideKey, idx, 'time', e.target.value)}
                        />
                      </div>
                      <div className={styles.fieldGroup}>
                        <label>Hoạt động</label>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={item.title || ''}
                          onChange={(e) =>
                            updateScheduleItem(sideKey, idx, 'title', e.target.value)
                          }
                        />
                      </div>
                    </div>
                    <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                      <label>Mô tả ngắn</label>
                      <input
                        type="text"
                        className={styles.textInput}
                        value={item.detail || ''}
                        onChange={(e) => updateScheduleItem(sideKey, idx, 'detail', e.target.value)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 5. VENUE, MAP & CONTACT (#venue) */}
            <section
              data-preview-section="venue"
              className={`${styles.studioCard} ${
                activeSection === 'venue' ? styles.studioCardActive : ''
              }`}
            >
              <div className={styles.studioCardHeader}>
                <span className={styles.studioStepNum}>5</span>
                <div>
                  <h3 className={styles.studioCardTitle}>Địa điểm, Bản đồ &amp; Liên hệ</h3>
                  <p className={styles.studioCardHint}>
                    Tiêu đề nghệ thuật phần Địa Điểm, khung bản đồ Google Maps và số Gọi điện nhanh.
                  </p>
                </div>
              </div>

              <div className={styles.fieldGrid2}>
                <div className={styles.fieldGroup}>
                  <label>Tên sảnh / Tư gia (chữ nghệ thuật)</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.venueHall || ''}
                    onChange={(e) => updateSideField(sideKey, 'venueHall', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label>Số điện thoại liên hệ (nút Gọi điện)</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.phone || ''}
                    onChange={(e) => updateSideField(sideKey, 'phone', e.target.value)}
                  />
                </div>
              </div>

              <div className={styles.fieldGroup}>
                <label>Dòng khu vực in hoa (dưới tiêu đề Địa Điểm — nhấn Enter để ngắt thành từng dòng)</label>
                <textarea
                  rows={3}
                  className={styles.textareaInput}
                  placeholder="Nhấn Enter để ngắt thành từng dòng riêng biệt..."
                  value={sideObj.regionCaps || ''}
                  onChange={(e) => updateSideField(sideKey, 'regionCaps', e.target.value)}
                />
              </div>

              <div className={styles.fieldGrid2}>
                <div className={styles.fieldGroup}>
                  <label>Địa chỉ đầy đủ</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.address || ''}
                    onChange={(e) => updateSideField(sideKey, 'address', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup}>
                  <label>Ngày sinh ({isGroom ? 'Chú rể' : 'Cô dâu'})</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.dob || ''}
                    onChange={(e) => updateSideField(sideKey, 'dob', e.target.value)}
                  />
                </div>
              </div>

              <div className={styles.fieldGrid2}>
                <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                  <label>Link nút Chỉ đường Google Maps</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.googleMapsUrl || ''}
                    onChange={(e) => updateSideField(sideKey, 'googleMapsUrl', e.target.value)}
                  />
                </div>
                <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                  <label>Link nhúng bản đồ (Embed URL)</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={sideObj.embedMapUrl || ''}
                    onChange={(e) => updateSideField(sideKey, 'embedMapUrl', e.target.value)}
                  />
                </div>
              </div>
            </section>

            {/* 6. RSVP DEADLINE (#rsvp) */}
            <section
              data-preview-section="rsvp"
              className={`${styles.studioCard} ${
                activeSection === 'rsvp' ? styles.studioCardActive : ''
              }`}
            >
              <div className={styles.studioCardHeader}>
                <span className={styles.studioStepNum}>6</span>
                <div>
                  <h3 className={styles.studioCardTitle}>Phiếu Xác nhận tham dự (RSVP)</h3>
                  <p className={styles.studioCardHint}>
                    Lời nhắc hạn chót xác nhận hiển thị ở đầu phiếu RSVP của khách.
                  </p>
                </div>
              </div>

              <div className={styles.fieldGroup}>
                <label>Lời nhắc hạn xác nhận tham dự</label>
                <textarea
                  rows={2}
                  className={styles.textareaInput}
                  value={sideObj.rsvpSubtitle || ''}
                  onChange={(e) => updateSideField(sideKey, 'rsvpSubtitle', e.target.value)}
                />
              </div>

              {/* Independent Per-Side RSVP Lock Schedule, Unlock / Extend & Post-Lock Thank You */}
              <div className={styles.rsvpLockBlock}>
                <div className={styles.rsvpLockTopRow}>
                  <div>
                    <h4 className={styles.rsvpOptionsTitle}>
                      Khóa ô nhập lời chúc &amp; Trình chiếu lời chúc (
                      {isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'})
                    </h4>
                    <p className={styles.rsvpOptionsHint}>
                      Hoạt động độc lập riêng cho {isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'} — không ảnh hưởng ngày khóa của {isGroom ? 'Thiệp Cô dâu' : 'Thiệp Chú rể'}.
                    </p>
                  </div>
                  <span
                    className={`${styles.rsvpLockBadge} ${
                      sideLockEval.isLocked
                        ? styles.rsvpLockBadgeClosed
                        : styles.rsvpLockBadgeOpen
                    }`}
                  >
                    {sideLockEval.isLocked ? <LockKeyhole size={12} /> : <Unlock size={12} />}
                    <span>
                      {sideLockEval.isLocked
                        ? 'Đã khóa (Hiện lời chúc)'
                        : 'Đang mở nhận lời chúc'}
                    </span>
                  </span>
                </div>

                <div className={styles.rsvpLockModeRow}>
                  <button
                    type="button"
                    className={`${styles.rsvpLockModeBtn} ${
                      sideLockEval.lockMode === 'auto' ? styles.rsvpLockModeActive : ''
                    }`}
                    onClick={() => updateSideField(sideKey, 'rsvpLockMode', 'auto')}
                  >
                    <Clock size={13} />
                    <span>Tự động theo ngày hẹn</span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.rsvpLockModeBtn} ${
                      sideLockEval.lockMode === 'unlocked' ? styles.rsvpLockModeActiveOpen : ''
                    }`}
                    onClick={() => updateSideField(sideKey, 'rsvpLockMode', 'unlocked')}
                  >
                    <Unlock size={13} />
                    <span>Mở khóa (Cho gửi tiếp)</span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.rsvpLockModeBtn} ${
                      sideLockEval.lockMode === 'locked' ? styles.rsvpLockModeActiveClosed : ''
                    }`}
                    onClick={() => updateSideField(sideKey, 'rsvpLockMode', 'locked')}
                  >
                    <LockKeyhole size={13} />
                    <span>Khóa ngay (Hiện lời chúc)</span>
                  </button>
                </div>

                <div className={styles.rsvpLockDateGrid}>
                  <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                    <label>
                      Ngày &amp; giờ dự định khóa ({isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'})
                    </label>
                    <input
                      type="datetime-local"
                      className={styles.textInput}
                      value={sideBase.rsvpLockAt || ''}
                      onChange={(e) => updateSideLockDate(sideKey, e.target.value, false)}
                    />
                    <span className={styles.rsvpLockScheduleMeta}>
                      Lịch khóa hiện tại:{' '}
                      <strong>{formatLockScheduleDisplay(sideBase.rsvpLockAt)}</strong>
                      {' · Hoạt động độc lập với dòng lời nhắc hiển thị cho khách.'}
                    </span>
                    {sideLockEval.lockMode === 'locked' && (
                      <span className={styles.rsvpLockOverrideHint}>
                        Đang bật chế độ <strong>Khóa ngay</strong> (bỏ qua ngày hẹn). Chọn{' '}
                        <strong>Tự động theo ngày hẹn</strong> để khóa theo lịch này.
                      </span>
                    )}
                    {sideLockEval.lockMode === 'unlocked' && (
                      <span className={styles.rsvpLockOverrideHint}>
                        Đang bật chế độ <strong>Mở khóa thủ công</strong> (không tự khóa theo ngày hẹn).
                      </span>
                    )}
                  </div>

                  <div className={styles.rsvpExtendWrap}>
                    <span className={styles.rsvpExtendLabel}>Kéo dài hạn nhanh:</span>
                    <div className={styles.rsvpExtendBtns}>
                      {[1, 3, 7, 14].map((days) => (
                        <button
                          key={days}
                          type="button"
                          className={styles.btnSmallOutline}
                          onClick={() => {
                            extendSideRsvpLockDays(sideKey, days);
                            showToast(
                              `✓ Đã kéo dài hạn thêm ${days} ngày cho ${
                                isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'
                              } (bấm Lưu để áp dụng)!`
                            );
                          }}
                        >
                          +{days} ngày
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className={styles.rsvpThankYouEditBox}>
                  <div className={styles.fieldGroup}>
                    <label>
                      Tiêu đề chữ Cảm ơn phía trên khi đã khóa ({sidePreviewLang.toUpperCase()})
                    </label>
                    <input
                      type="text"
                      className={styles.textInput}
                      placeholder="Lời Cảm Ơn"
                      value={sideObj.rsvpThankYouTitle || ''}
                      onChange={(e) =>
                        updateSideField(sideKey, 'rsvpThankYouTitle', e.target.value)
                      }
                    />
                  </div>
                  <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                    <label>
                      Lời cảm ơn từ cả 2 Cô dâu &amp; Chú rể ({sidePreviewLang.toUpperCase()})
                    </label>
                    <textarea
                      rows={3}
                      className={styles.textareaInput}
                      placeholder="Từ tận đáy lòng, Cô dâu & Chú rể xin gửi lời cảm ơn chân thành nhất..."
                      value={sideObj.rsvpThankYouMessage || ''}
                      onChange={(e) =>
                        updateSideField(sideKey, 'rsvpThankYouMessage', e.target.value)
                      }
                    />
                    <span className={styles.rsvpLockPrivacyNote}>
                      {isGroom
                        ? 'Sau khi khóa, Thiệp Chú rể hiển thị lời cảm ơn từ cả 2 vợ chồng ở trên, bên dưới trình chiếu lời chúc của khách phía Chú rể và khách chung (chỉ hiện Khách của ai & Lời chúc, ẩn tên riêng khách mời).'
                        : 'Sau khi khóa, Thiệp Cô dâu hiển thị lời cảm ơn từ cả 2 vợ chồng ở trên, bên dưới trình chiếu lời chúc của khách phía Cô dâu và khách chung (chỉ hiện Khách của ai & Lời chúc, ẩn tên riêng khách mời).'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Per-Side Customizable "Bạn là khách của ai?" Options */}
              <div className={styles.rsvpOptionsBlock}>
                <div className={styles.rsvpOptionsHeader}>
                  <div>
                    <h4 className={styles.rsvpOptionsTitle}>
                      Tùy chỉnh mục &ldquo;Bạn là khách của ai?&rdquo; ({sidePreviewLang.toUpperCase()})
                    </h4>
                    <p className={styles.rsvpOptionsHint}>
                      Bật/tắt hoặc sửa tên từng lựa chọn riêng cho {isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'}. Tên nhóm sau khi lưu sẽ tự động đồng bộ sang mục Xác nhận tham dự.
                    </p>
                  </div>
                  <div className={styles.rsvpOptionsActions}>
                    <button
                      type="button"
                      className={styles.btnSmallOutline}
                      onClick={() => addRsvpSideOption(sideKey)}
                    >
                      <Plus size={12} />
                      <span>Thêm lựa chọn</span>
                    </button>
                    <button
                      type="button"
                      className={styles.btnSmallOutline}
                      title="Khôi phục 3 lựa chọn mặc định"
                      onClick={() =>
                        openPinDeleteDialog({
                          title: 'Xác nhận khôi phục lựa chọn mặc định',
                          description: `Đặt lại danh sách lựa chọn nhóm khách mời của ${
                            isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'
                          } về 3 mục mặc định ban đầu? Nhập mật mã Admin để xác nhận.`,
                          confirmLabel: 'Xác nhận đặt lại',
                          onConfirm: async () => {
                            resetRsvpSideOptions(sideKey);
                            showToast('✓ Đã đặt lại 3 lựa chọn mặc định (bấm Lưu để cập nhật)!');
                          },
                        })
                      }
                    >
                      <RotateCcw size={12} />
                      <span>Mặc định</span>
                    </button>
                  </div>
                </div>

                <div className={styles.rsvpOptionList}>
                  {getSideRsvpOptions(sideKey).map((opt) => {
                    const isEnabled = opt.enabled !== false;
                    const labelValue =
                      (typeof opt.label === 'object'
                        ? opt.label?.[sidePreviewLang] ?? opt.label?.vi
                        : opt.label) || '';
                    const isDbOnlyMutual =
                      opt.id === 'mutual' || isMutualRsvpRecord({ side: labelValue });
                    return (
                      <div
                        key={opt.id}
                        className={`${styles.rsvpOptionRow} ${
                          !isEnabled ? styles.rsvpOptionRowDisabled : ''
                        }`}
                      >
                        <label className={styles.rsvpOptionCheckLabel}>
                          <input
                            type="checkbox"
                            checked={isEnabled}
                            onChange={() => toggleRsvpSideOption(sideKey, opt.id)}
                          />
                          <span>{isEnabled ? 'Hiện' : 'Ẩn'}</span>
                        </label>
                        <input
                          type="text"
                          className={`${styles.textInput} ${styles.rsvpOptionInput}`}
                          placeholder="Tên nhóm khách mời..."
                          value={labelValue}
                          onChange={(e) =>
                            updateRsvpSideOptionLabel(
                              sideKey,
                              opt.id,
                              e.target.value,
                              sidePreviewLang
                            )
                          }
                        />
                        {isDbOnlyMutual && (
                          <span
                            className={styles.rsvpOptionDbBadge}
                            title="Nhóm khách chung của hai bên"
                          >
                            Nhóm chung
                          </span>
                        )}
                        <button
                          type="button"
                          className={styles.iconDangerBtn}
                          title="Xoá lựa chọn này"
                          onClick={() =>
                            openPinDeleteDialog({
                              title: 'Xác nhận xóa lựa chọn nhóm khách',
                              description: `Bạn có chắc chắn muốn xóa lựa chọn "${
                                labelValue || opt.id
                              }" khỏi mục Bạn là khách của ai? Nhập mật mã Admin để xác nhận.`,
                              confirmLabel: 'Xác nhận xóa',
                              onConfirm: async () => {
                                removeRsvpSideOption(sideKey, opt.id);
                                showToast('✓ Đã xoá lựa chọn nhóm khách (bấm Lưu để cập nhật)!');
                              },
                            })
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className={styles.rsvpOptionsBlock} style={{ marginTop: 14 }}>
                <h4 className={styles.rsvpOptionsTitle}>Lựa chọn tham dự ({sidePreviewLang.toUpperCase()})</h4>
                <p className={styles.rsvpOptionsHint}>Để trống để dùng nội dung mặc định.</p>
                {[
                  ['rsvpQuestion', 'Câu hỏi'],
                  ['rsvpYes', 'Nút tham dự'],
                  ['rsvpNo', 'Nút không tham dự'],
                ].map(([field, label]) => (
                  <div className={styles.fieldGroup} key={field}>
                    <label htmlFor={sideKey + field}>{label}</label>
                    <input
                      id={sideKey + field}
                      className={styles.textInput}
                      maxLength={field === 'rsvpQuestion' ? 140 : 80}
                      placeholder={(attendanceText[sidePreviewLang] || attendanceText.vi)[field]}
                      value={(sidePreviewLang === 'vi' ? sideBase : sideBase.i18n?.[sidePreviewLang])?.[field] || ''}
                      onChange={(e) => updateSideField(sideKey, field, e.target.value)}
                    />
                  </div>
                ))}
              </div>

              {/* Per-Side Customizable "Số người tham dự" Settings */}
              <div className={styles.rsvpOptionsBlock} style={{ marginTop: 14 }}>
                <div className={styles.rsvpOptionsHeader}>
                  <div>
                    <h4 className={styles.rsvpOptionsTitle}>
                      Tùy chỉnh mục &ldquo;Số người tham dự&rdquo; ({sidePreviewLang.toUpperCase()})
                    </h4>
                    <p className={styles.rsvpOptionsHint}>
                      Bật/tắt, chỉnh số người tối đa (1–10) hoặc sửa chữ hiển thị riêng cho{' '}
                      {isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'}.
                    </p>
                  </div>
                  <label className={styles.rsvpOptionCheckLabel}>
                    <input
                      type="checkbox"
                      checked={draft?.[sideKey]?.rsvpGuestCountEnabled !== false}
                      onChange={(e) =>
                        updateSideField(sideKey, 'rsvpGuestCountEnabled', e.target.checked)
                      }
                    />
                    <span>
                      {draft?.[sideKey]?.rsvpGuestCountEnabled !== false ? 'Hiện' : 'Ẩn'}
                    </span>
                  </label>
                </div>

                {draft?.[sideKey]?.rsvpGuestCountEnabled !== false && (
                  <div className={styles.fieldGrid2} style={{ marginTop: 10 }}>
                    <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                      <label>
                        Tiêu đề mục ({sidePreviewLang.toUpperCase()})
                      </label>
                      <input
                        type="text"
                        className={styles.textInput}
                        placeholder={
                          sidePreviewLang === 'en'
                            ? 'Number of Guests *'
                            : sidePreviewLang === 'zh'
                              ? '出席人数 *'
                              : 'Số người tham dự *'
                        }
                        value={sideObj.rsvpGuestCountLabel || ''}
                        onChange={(e) =>
                          updateSideField(sideKey, 'rsvpGuestCountLabel', e.target.value)
                        }
                      />
                    </div>
                    <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                      <label>Số người tối đa trong danh sách</label>
                      <select
                        className={styles.textInput}
                        value={String(Number(draft?.[sideKey]?.rsvpGuestCountMax) || 4)}
                        onChange={(e) =>
                          updateSideField(sideKey, 'rsvpGuestCountMax', Number(e.target.value))
                        }
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                          <option key={n} value={String(n)}>
                            {n >= 4
                              ? `1 – ${n}+ người (${n} người trở lên)`
                              : `Tối đa ${n} người (1 – ${n})`}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div
                      className={styles.fieldGroup}
                      style={{ marginBottom: 0, gridColumn: '1 / -1' }}
                    >
                      <label>
                        Dòng gợi ý trong ô chọn ({sidePreviewLang.toUpperCase()})
                      </label>
                      <input
                        type="text"
                        className={styles.textInput}
                        placeholder={
                          sidePreviewLang === 'en'
                            ? '-- Select number of guests --'
                            : sidePreviewLang === 'zh'
                              ? '-- 请选择出席人数 --'
                              : '-- Chọn số người tham dự --'
                        }
                        value={sideObj.rsvpGuestCountPlaceholder || ''}
                        onChange={(e) =>
                          updateSideField(sideKey, 'rsvpGuestCountPlaceholder', e.target.value)
                        }
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Per-Side Customizable "Phần đồ ăn (Mặn / Chay)" Settings */}
              <div className={styles.rsvpOptionsBlock} style={{ marginTop: 14 }}>
                <div className={styles.rsvpOptionsHeader}>
                  <div>
                    <h4 className={styles.rsvpOptionsTitle}>
                      Tùy chỉnh mục &ldquo;Phần đồ ăn (Mặn / Chay)&rdquo; ({sidePreviewLang.toUpperCase()})
                    </h4>
                    <p className={styles.rsvpOptionsHint}>
                      Bắt buộc khách chọn phần ăn trước khi xác nhận (không chọn sẵn mặc định). Có thể sửa tiêu đề, dòng gợi ý và nội dung từng lựa chọn riêng cho{' '}
                      {isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'}.
                    </p>
                  </div>
                  <div className={styles.rsvpOptionsActions}>
                    <label className={styles.rsvpOptionCheckLabel}>
                      <input
                        type="checkbox"
                        checked={draft?.[sideKey]?.rsvpMealEnabled !== false}
                        onChange={(e) =>
                          updateSideField(sideKey, 'rsvpMealEnabled', e.target.checked)
                        }
                      />
                      <span>
                        {draft?.[sideKey]?.rsvpMealEnabled !== false ? 'Hiện' : 'Ẩn'}
                      </span>
                    </label>
                  </div>
                </div>

                {draft?.[sideKey]?.rsvpMealEnabled !== false && (
                  <>
                    <div className={styles.fieldGrid2} style={{ marginTop: 10 }}>
                      <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                        <label>
                          Tiêu đề mục ({sidePreviewLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          className={styles.textInput}
                          placeholder={
                            sidePreviewLang === 'en'
                              ? 'Meal Preference *'
                              : sidePreviewLang === 'zh'
                                ? '用餐选择 *'
                                : 'Phần đồ ăn *'
                          }
                          value={sideObj.rsvpMealLabel || ''}
                          onChange={(e) =>
                            updateSideField(sideKey, 'rsvpMealLabel', e.target.value)
                          }
                        />
                      </div>
                      <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                        <label>
                          Dòng gợi ý trong ô chọn ({sidePreviewLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          className={styles.textInput}
                          placeholder={
                            sidePreviewLang === 'en'
                              ? '-- Select meal preference --'
                              : sidePreviewLang === 'zh'
                                ? '-- 请选择用餐偏好 --'
                                : '-- Chọn phần đồ ăn --'
                          }
                          value={sideObj.rsvpMealPlaceholder || ''}
                          onChange={(e) =>
                            updateSideField(sideKey, 'rsvpMealPlaceholder', e.target.value)
                          }
                        />
                      </div>
                    </div>

                    {/* Custom prompts for the group meal-split question (>= 2 guests) */}
                    <div
                      className={styles.fieldGrid2}
                      style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #e2e8f0' }}
                    >
                      <div className={styles.fieldGroup} style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                        <label>
                          Câu hỏi khi chọn Món mặn — hỏi số người ăn chay ({sidePreviewLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          className={styles.textInput}
                          placeholder={
                            sidePreviewLang === 'en'
                              ? 'Among your {count} guests, would anyone prefer a vegetarian meal? If yes, please select the number below:'
                              : sidePreviewLang === 'zh'
                                ? '在您同行的 {count} 位宾客中，是否有需要素食的宾客？如有，请在下方选择人数：'
                                : 'Trong tổng số {count} người tham dự, có ai dùng món chay không ạ? Nếu có, xin vui lòng chọn số lượng bên dưới:'
                          }
                          value={sideObj.rsvpMealAskVegPrompt || ''}
                          onChange={(e) =>
                            updateSideField(sideKey, 'rsvpMealAskVegPrompt', e.target.value)
                          }
                        />
                      </div>
                      <div className={styles.fieldGroup} style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                        <label>
                          Câu hỏi khi chọn Món chay — hỏi số người ăn mặn ({sidePreviewLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          className={styles.textInput}
                          placeholder={
                            sidePreviewLang === 'en'
                              ? 'Among your {count} guests, would anyone prefer a savory meal? If yes, please select the number below:'
                              : sidePreviewLang === 'zh'
                                ? '在您同行的 {count} 位宾客中，是否有需要荤食的宾客？如有，请在下方选择人数：'
                                : 'Trong tổng số {count} người tham dự, có ai dùng món mặn không ạ? Nếu có, xin vui lòng chọn số lượng bên dưới:'
                          }
                          value={sideObj.rsvpMealAskSavoryPrompt || ''}
                          onChange={(e) =>
                            updateSideField(sideKey, 'rsvpMealAskSavoryPrompt', e.target.value)
                          }
                        />
                        <span className={styles.rsvpOptionsHint} style={{ display: 'block', marginTop: 4 }}>
                          Dùng <code>{'{count}'}</code> tại vị trí muốn tự động hiển thị tổng số người khách đã chọn (chỉ hiện khi khách chọn từ 2 người trở lên).
                        </span>
                      </div>
                    </div>

                    {/* Toggle & customize optional Meal Note textarea */}
                    <div
                      className={styles.rsvpOptionsHeader}
                      style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #e2e8f0' }}
                    >
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                        Ô ghi chú phần đồ ăn sau khi chọn ({sidePreviewLang.toUpperCase()})
                      </span>
                      <label className={styles.rsvpOptionCheckLabel}>
                        <input
                          type="checkbox"
                          checked={draft?.[sideKey]?.rsvpMealNoteEnabled !== false}
                          onChange={(e) =>
                            updateSideField(sideKey, 'rsvpMealNoteEnabled', e.target.checked)
                          }
                        />
                        <span>
                          {draft?.[sideKey]?.rsvpMealNoteEnabled !== false ? 'Hiện ô ghi chú' : 'Ẩn ô ghi chú'}
                        </span>
                      </label>
                    </div>

                    {draft?.[sideKey]?.rsvpMealNoteEnabled !== false && (
                      <div className={styles.fieldGrid2} style={{ marginTop: 8 }}>
                        <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                          <label>
                            Tiêu đề ô ghi chú ({sidePreviewLang.toUpperCase()})
                          </label>
                          <input
                            type="text"
                            className={styles.textInput}
                            placeholder={
                              sidePreviewLang === 'en'
                                ? 'Meal note (optional)'
                                : sidePreviewLang === 'zh'
                                  ? '用餐备注（选填）'
                                  : 'Ghi chú phần đồ ăn (không bắt buộc)'
                            }
                            value={sideObj.rsvpMealNoteLabel || ''}
                            onChange={(e) =>
                              updateSideField(sideKey, 'rsvpMealNoteLabel', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                          <label>
                            Gợi ý ô ghi chú ({sidePreviewLang.toUpperCase()})
                          </label>
                          <input
                            type="text"
                            className={styles.textInput}
                            placeholder={
                              sidePreviewLang === 'en'
                                ? 'e.g., Food allergies, dietary notes...'
                                : sidePreviewLang === 'zh'
                                  ? '例如：海鲜过敏、忌口说明…'
                                  : 'VD: Dị ứng hải sản, không ăn cay...'
                            }
                            value={sideObj.rsvpMealNotePlaceholder || ''}
                            onChange={(e) =>
                              updateSideField(sideKey, 'rsvpMealNotePlaceholder', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    )}

                    <div
                      className={styles.rsvpOptionsHeader}
                      style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #e2e8f0' }}
                    >
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                        Các lựa chọn phần đồ ăn ({sidePreviewLang.toUpperCase()})
                      </span>
                      <div className={styles.rsvpOptionsActions}>
                        <button
                          type="button"
                          className={styles.btnSmallOutline}
                          onClick={() => addRsvpMealOption(sideKey)}
                        >
                          <Plus size={12} />
                          <span>Thêm lựa chọn</span>
                        </button>
                        <button
                          type="button"
                          className={styles.btnSmallOutline}
                          title="Khôi phục 2 lựa chọn Món mặn & Món chay mặc định"
                          onClick={() => {
                            resetRsvpMealOptions(sideKey);
                            showToast('✓ Đã đặt lại 2 lựa chọn Mặn / Chay mặc định (bấm Lưu để cập nhật)!');
                          }}
                        >
                          <RotateCcw size={12} />
                          <span>Mặc định</span>
                        </button>
                      </div>
                    </div>

                    <div className={styles.rsvpOptionList}>
                      {getSideRsvpMealOptions(sideKey).map((opt) => {
                        const isEnabled = opt.enabled !== false;
                        const labelValue =
                          (typeof opt.label === 'object'
                            ? opt.label?.[sidePreviewLang] ?? opt.label?.vi
                            : opt.label) || '';
                        return (
                          <div
                            key={opt.id}
                            className={`${styles.rsvpOptionRow} ${
                              !isEnabled ? styles.rsvpOptionRowDisabled : ''
                            }`}
                          >
                            <label className={styles.rsvpOptionCheckLabel}>
                              <input
                                type="checkbox"
                                checked={isEnabled}
                                onChange={() => toggleRsvpMealOption(sideKey, opt.id)}
                              />
                              <span>{isEnabled ? 'Hiện' : 'Ẩn'}</span>
                            </label>
                            <input
                              type="text"
                              className={`${styles.textInput} ${styles.rsvpOptionInput}`}
                              placeholder="Nội dung lựa chọn (VD: Món mặn, Món chay)..."
                              value={labelValue}
                              onChange={(e) =>
                                updateRsvpMealOptionLabel(
                                  sideKey,
                                  opt.id,
                                  e.target.value,
                                  sidePreviewLang
                                )
                              }
                            />
                            <button
                              type="button"
                              className={styles.iconDangerBtn}
                              title="Xoá lựa chọn này"
                              onClick={() => {
                                removeRsvpMealOption(sideKey, opt.id);
                                showToast('✓ Đã xoá lựa chọn phần đồ ăn (bấm Lưu để cập nhật)!');
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className={styles.panelFooterRight} style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={savingSettings}
                  onClick={() => handleSaveSettings(isGroom ? 'Thiệp Chú rể' : 'Thiệp Cô dâu')}
                >
                  <Save size={15} />
                  <span>Lưu toàn bộ thông tin {isGroom ? 'Chú rể' : 'Cô dâu'}</span>
                </button>
              </div>
            </section>
          </div>
        </div>

        {/* RIGHT PANE: Sticky / Full-Height Scroll-Synced Live Preview */}
        <aside
          className={`${styles.studioPreviewPane} ${
            studioMobileMode === 'edit' ? styles.studioPaneHiddenMobile : ''
          }`}
        >
          <div className={styles.studioPreviewBar}>
            <div className={styles.syncStatusPill}>
              <span className={styles.syncLiveDot} />
              <span>
                {sideEnvelopeSealed
                  ? 'Phong bì ngoài'
                  : SECTION_LABELS[activeSection] || 'Xem trước'}
              </span>
            </div>

            <div className={styles.studioPreviewActions}>
              <button
                type="button"
                className={`${styles.envelopeToggleBtn} ${
                  sideEnvelopeSealed ? styles.envelopeToggleActive : ''
                }`}
                title="Chuyển đổi xem Phong bì đóng / Mở thiệp tự cuộn"
                onClick={toggleEnvelopePreview}
              >
                {sideEnvelopeSealed ? <BookOpen size={13} /> : <Mail size={13} />}
                <span>{sideEnvelopeSealed ? 'Mở thiệp' : 'Phong bì'}</span>
              </button>

              <div className={styles.langPillGroup}>
                {LANGUAGE_OPTIONS.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    className={`${styles.smallLangPill} ${
                      sidePreviewLang === l.code ? styles.smallLangPillActive : ''
                    }`}
                    onClick={() => setSidePreviewLang(l.code)}
                  >
                    {l.code.toUpperCase()}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className={`${styles.iconToggle} ${
                  sidePreviewDevice === 'mobile' ? styles.iconToggleActive : ''
                }`}
                title="Khung Điện thoại (390 × 844)"
                onClick={() => setSidePreviewDevice('mobile')}
              >
                <Smartphone size={13} />
              </button>
              <button
                type="button"
                className={`${styles.iconToggle} ${
                  sidePreviewDevice === 'tablet' ? styles.iconToggleActive : ''
                }`}
                title="Khung Tablet / iPad (820 × 1180)"
                onClick={() => setSidePreviewDevice('tablet')}
              >
                <Tablet size={13} />
              </button>
              <button
                type="button"
                className={`${styles.iconToggle} ${
                  sidePreviewDevice === 'desktop' ? styles.iconToggleActive : ''
                }`}
                title="Khung Máy tính (1440 × 860)"
                onClick={() => setSidePreviewDevice('desktop')}
              >
                <Monitor size={13} />
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                title="Tải lại khung xem trước"
                onClick={() => setPreviewKey((k) => k + 1)}
              >
                <RefreshCw size={13} />
              </button>
            </div>
          </div>

          <div className={styles.studioPreviewStage}>
            <ScaledDeviceFrame
              device={sidePreviewDevice}
              src={sideIframeSrc}
              iframeKey={`${sideKey}-${sidePreviewLang}-${previewKey}`}
              iframeRef={sideIframeRef}
              title={`Preview ${sideKey}`}
              routeLabel={livePath}
            />
          </div>
        </aside>
      </div>
    );
  };

  return (
    <div className={`${styles.cmsLayout} ${isStudioTab ? styles.cmsLayoutLocked : ''}`}>
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div className={styles.sidebarOverlay} onClick={() => setSidebarOpen(false)} />
      )}

      {/* ═══════════════════════════════════════════════════
          COMPACT ROYAL NAVY SIDEBAR
          ═══════════════════════════════════════════════════ */}
      <aside className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ''}`}>
        <div className={styles.brandBlock}>
          <button
            type="button"
            className={styles.sidebarCloseBtn}
            onClick={() => setSidebarOpen(false)}
            aria-label="Đóng menu"
          >
            <X size={17} />
          </button>
          <div className={styles.monogramCrest}>
            <span>{brideInitial}</span>
            <span className={styles.monogramAmp}>&amp;</span>
            <span>{groomInitial}</span>
          </div>
          <div className={styles.brandSubtitle}>
            Thiệp cưới {brideGivenName} &amp; {groomGivenName}
          </div>
          <div className={styles.brandDivider}>
            <span />
            <i>∞</i>
            <span />
          </div>
        </div>

        <nav className={styles.sidebarNav} aria-label="Điều hướng quản trị">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            if (item.children) {
              const isGroupActive = item.children.some((c) => c.id === activeTab);
              return (
                <div key={item.id} className={styles.navGroup}>
                  <button
                    type="button"
                    className={`${styles.navItem} ${
                      isGroupActive ? styles.navItemParentActive : ''
                    }`}
                    onClick={() => {
                      if (!isGroupActive) {
                        setGuestsMenuOpen(true);
                        switchTab(item.children[0].id);
                      } else {
                        setGuestsMenuOpen((o) => !o);
                      }
                    }}
                  >
                    <Icon size={17} className={styles.navIcon} />
                    <span>{item.label}</span>
                    {invitations.length > 0 && (
                      <span className={styles.navCountPill}>{invitations.length}</span>
                    )}
                    <ChevronDown
                      size={14}
                      className={`${styles.navChevron} ${
                        guestsMenuOpen ? styles.navChevronOpen : ''
                      }`}
                    />
                  </button>

                  {guestsMenuOpen && (
                    <div className={styles.subNavList}>
                      {item.children.map((sub) => {
                        const isSubActive = activeTab === sub.id;
                        const subCount =
                          sub.id === 'guests-groom' ? groomInvCount : brideInvCount;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            className={`${styles.subNavItem} ${
                              isSubActive ? styles.subNavItemActive : ''
                            }`}
                            onClick={() => switchTab(sub.id)}
                          >
                            <span className={styles.subNavEmoji}>{sub.emoji}</span>
                            <span>{sub.label}</span>
                            <span className={styles.subNavCount}>{subCount}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
                onClick={() => switchTab(item.id)}
              >
                <Icon size={17} className={styles.navIcon} />
                <span>{item.label}</span>
                {item.id === 'rsvp' && rsvps.length > 0 && (
                  <span className={styles.navCountPill}>{rsvps.length}</span>
                )}
              </button>
            );
          })}

          {isSuperAdmin && (
            <button
              type="button"
              className={`${styles.navItem} ${styles.navItemSuper} ${
                activeTab === 'super-admin' ? styles.navItemActive : ''
              }`}
              onClick={() => switchTab('super-admin')}
            >
              <ShieldCheck size={17} className={styles.navIcon} />
              <span>Quản trị cấp cao</span>
            </button>
          )}
        </nav>

        <div className={styles.sidebarFooter}>
          <button
            type="button"
            className={`${styles.navItem} ${styles.navLogoutBtn}`}
            onClick={handleLogoutAdmin}
          >
            <LogOut size={17} className={styles.navIcon} />
            <span>Đăng xuất</span>
          </button>
        </div>

        {/* Compact Botanical Ginkgo Artwork */}
        <div className={styles.sidebarBotanical} aria-hidden="true">
          <svg viewBox="0 0 220 120" fill="none" className={styles.ginkgoSvg}>
            <path
              d="M66 118 C68 88, 82 64, 102 44 C86 24, 60 18, 34 26 C42 46, 58 60, 84 66"
              stroke="rgba(186, 224, 255, 0.4)"
              strokeWidth="1.3"
              fill="rgba(130, 196, 255, 0.11)"
            />
            <path
              d="M92 119 C98 86, 118 60, 148 38 C134 16, 104 10, 78 22 C86 42, 104 56, 132 58"
              stroke="rgba(186, 224, 255, 0.48)"
              strokeWidth="1.3"
              fill="rgba(148, 212, 255, 0.14)"
            />
            <path
              d="M0 102 Q68 80 138 98 T220 92 L220 120 L0 120 Z"
              fill="url(#sidebarWaveGrad)"
            />
            <defs>
              <linearGradient
                id="sidebarWaveGrad"
                x1="0"
                y1="76"
                x2="220"
                y2="120"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#1ca7ec" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#0b2447" stopOpacity="0.05" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      </aside>

      {/* ═══════════════════════════════════════════════════
          MAIN WORKSPACE AREA
          ═══════════════════════════════════════════════════ */}
      <div className={`${styles.mainArea} ${isStudioTab ? styles.mainAreaLocked : ''}`}>
        {/* Sleek Single-Line Top Bar (52px) */}
        <header className={styles.topHeader}>
          <div className={styles.headerLeft}>
            <button
              type="button"
              className={styles.mobileMenuBtn}
              onClick={() => setSidebarOpen(true)}
              aria-label="Mở menu quản trị"
            >
              <Menu size={18} />
            </button>
            <h1 className={styles.pageHeading}>{headerMeta.title}</h1>
            <span className={styles.headerContextPill}>{headerMeta.badge}</span>
          </div>

          <div className={styles.headerRight}>
            {activeTab === 'bride' && (
              <>
                <a href="/" target="_blank" rel="noopener noreferrer" className={styles.quickHeaderLink}>
                  Mở Thiệp Cô dâu ↗
                </a>
                <button
                  type="button"
                  className={styles.btnHeaderSave}
                  disabled={savingSettings}
                  onClick={() => handleSaveSettings('Thiệp Cô dâu')}
                >
                  <Save size={14} />
                  <span>Lưu</span>
                  <span className={styles.hideOnMobile}>thay đổi</span>
                </button>
              </>
            )}

            {activeTab === 'groom' && (
              <>
                <a
                  href="/chu-re"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.quickHeaderLink}
                >
                  Mở Thiệp Chú rể ↗
                </a>
                <button
                  type="button"
                  className={styles.btnHeaderSave}
                  disabled={savingSettings}
                  onClick={() => handleSaveSettings('Thiệp Chú rể')}
                >
                  <Save size={14} />
                  <span>Lưu</span>
                  <span className={styles.hideOnMobile}>thay đổi</span>
                </button>
              </>
            )}

            {activeTab === 'dashboard' && (
              <>
                <a href="/" target="_blank" rel="noopener noreferrer" className={styles.quickHeaderLink}>
                  👰 Cô dâu ↗
                </a>
                <a
                  href="/chu-re"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.quickHeaderLink}
                >
                  🤵 Chú rể ↗
                </a>
                <button
                  type="button"
                  className={styles.btnHeaderSave}
                  disabled={savingSettings}
                  onClick={() => handleSaveSettings('nội dung chung & Footer')}
                >
                  <Save size={14} />
                  <span>Lưu</span>
                  <span className={styles.hideOnMobile}>thay đổi</span>
                </button>
              </>
            )}

            {!isStudioTab && activeTab !== 'dashboard' && (
              <>
                <a href="/" target="_blank" rel="noopener noreferrer" className={styles.quickHeaderLink}>
                  👰 Cô dâu ↗
                </a>
                <a
                  href="/chu-re"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.quickHeaderLink}
                >
                  🤵 Chú rể ↗
                </a>
                {activeTab === 'images' && (
                  <button
                    type="button"
                    className={styles.btnHeaderSave}
                    disabled={savingSettings}
                    onClick={() => handleSaveSettings('Hình ảnh & Album cưới')}
                  >
                    <Save size={14} />
                    <span>Lưu</span>
                    <span className={styles.hideOnMobile}>hình ảnh</span>
                  </button>
                )}
                {activeTab === 'super-admin' && isSuperAdmin && (
                  <button
                    type="button"
                    className={styles.btnHeaderSave}
                    disabled={savingSettings}
                    onClick={() => handleSaveSettings('hiển thị giao diện Section')}
                  >
                    <Save size={14} />
                    <span>Lưu</span>
                    <span className={styles.hideOnMobile}>hiển thị</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              className={`${styles.syncTextIndicator} ${
                syncStatusState === 'synced'
                  ? styles.syncTextSynced
                  : syncStatusState === 'syncing'
                    ? styles.syncTextSyncing
                    : styles.syncTextUnsynced
              }`}
              title="Bấm để kiểm tra & đồng bộ dữ liệu mới nhất"
              disabled={syncing || savingSettings}
              onClick={handleSync}
            >
              {syncStatusState === 'syncing'
                ? '● Đang đồng bộ…'
                : syncStatusState === 'synced'
                  ? '● Đã đồng bộ'
                  : '● Chưa đồng bộ'}
            </button>

            <div className={styles.adminProfile}>
              <div
                className={`${styles.adminAvatar} ${
                  isSuperAdmin ? styles.adminAvatarSuper : ''
                }`}
              >
                {extractProfileInitials(
                  currentAdmin?.displayName,
                  isSuperAdmin ? 'HH' : 'AD'
                )}
              </div>
              <div className={styles.adminMeta}>
                <strong>
                  {currentAdmin?.displayName || (isSuperAdmin ? 'Hoàng Huynh' : 'Admin')}
                  {isSuperAdmin && (
                    <span className={styles.superAdminPill}>
                      <Crown size={10} />
                      Cấp Cao
                    </span>
                  )}
                </strong>
              </div>
            </div>
          </div>
        </header>

        {/* Content Body */}
        <main className={`${styles.contentBody} ${isStudioTab ? styles.contentBodyStudio : ''}`}>
          {/* ═══════════════════════════════════════════════════
              1. DASHBOARD (TỔNG QUAN)
              ═══════════════════════════════════════════════════ */}
          {activeTab === 'dashboard' && (
            <div className={styles.sectionStack}>
              {/* Compact 4 KPI Summary Cards */}
              <div className={styles.kpiGrid}>
                <div
                  className={`${styles.kpiCard} ${styles.kpiWaveBlue} ${styles.kpiClickable}`}
                  onClick={() => switchTab('guests')}
                >
                  <div className={styles.kpiIconBox}>
                    <Users size={19} />
                  </div>
                  <div className={styles.kpiMeta}>
                    <span className={styles.kpiLabel}>Tổng thiệp đã tạo</span>
                    <strong className={styles.kpiValue}>{invitations.length}</strong>
                    <span className={styles.kpiSub}>
                      Cô dâu: {brideInvCount} • Chú rể: {groomInvCount}
                    </span>
                  </div>
                </div>

                <div
                  className={`${styles.kpiCard} ${styles.kpiWaveMint} ${styles.kpiClickable}`}
                  onClick={() => switchTab('music')}
                >
                  <div className={styles.kpiIconBox}>
                    <Music size={19} />
                  </div>
                  <div className={styles.kpiMeta}>
                    <span className={styles.kpiLabel}>Kho nhạc nền</span>
                    <strong className={styles.kpiValue}>{playlist.length}</strong>
                    <span className={styles.kpiSub}>
                      Mặc định: {globalDefaultSong?.title || 'Young and Beautiful'}
                    </span>
                  </div>
                </div>

                <div
                  className={`${styles.kpiCard} ${styles.kpiWaveCyan} ${styles.kpiClickable}`}
                  onClick={() => switchTab('rsvp')}
                >
                  <div className={styles.kpiIconBox}>
                    <MailCheck size={19} />
                  </div>
                  <div className={styles.kpiMeta}>
                    <span className={styles.kpiLabel}>Xác nhận tham dự</span>
                    <strong className={styles.kpiValue}>{rsvps.length}</strong>
                    <span className={styles.kpiSub}>
                      Cô dâu: {brideRsvpCount} • Chú rể: {groomRsvpCount}
                    </span>
                  </div>
                </div>

                <div className={`${styles.kpiCard} ${styles.kpiWaveBlue}`}>
                  <div className={styles.kpiIconBox}>
                    <Calendar size={19} />
                  </div>
                  <div className={styles.kpiMeta}>
                    <span className={styles.kpiLabel}>Lịch cưới 2 bên</span>
                    <strong className={styles.kpiValueSmall}>
                      {settings?.bride?.dateShort} &amp; {settings?.groom?.dateShort}
                    </strong>
                    <span className={styles.kpiSub}>Cập nhật: {lastUpdatedLabel}</span>
                  </div>
                </div>
              </div>

              <div className={styles.panelCard} style={{ padding: '14px 16px' }}>
                <div className={styles.panelHeaderFlex} style={{ marginBottom: 12 }}>
                  <div>
                    <h3 className={styles.panelTitle} style={{ marginBottom: 2 }}>
                      Lượt truy cập website
                    </h3>
                    <p className={styles.panelHint} style={{ margin: 0 }}>
                      Theo dõi riêng lượng người mở link chung mặc định (/) và /chu-re — không tính thiệp cá nhân hóa và không tính lượt mở từ Admin.
                    </p>
                  </div>
                  <button
                    type="button"
                    className={styles.btnSmallOutline}
                    disabled={loadingVisits}
                    onClick={() => void refreshSiteVisits()}
                  >
                    <RefreshCw size={13} />
                    <span>{loadingVisits ? 'Đang tải…' : 'Làm mới'}</span>
                  </button>
                </div>

                <div className={styles.kpiGrid} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
                  <div className={`${styles.kpiCard} ${styles.kpiWaveBlue}`}>
                    <div className={styles.kpiIconBox}>
                      <Eye size={19} />
                    </div>
                    <div className={styles.kpiMeta}>
                      <span className={styles.kpiLabel}>Tổng lượt truy cập</span>
                      <strong className={styles.kpiValue}>
                        {Number(siteVisits?.total) || 0}{' '}
                        <span className={styles.kpiUnit}>lượt</span>
                      </strong>
                      <span className={styles.kpiSub}>Gộp cả 2 đường dẫn web</span>
                    </div>
                  </div>

                  <div className={`${styles.kpiCard} ${styles.kpiWaveMint}`}>
                    <div className={styles.kpiIconBox}>
                      <Globe size={19} />
                    </div>
                    <div className={styles.kpiMeta}>
                      <span className={styles.kpiLabel}>Link mặc định (/) — Cô dâu</span>
                      <strong className={styles.kpiValue}>
                        {Number(siteVisits?.bride?.viewCount) || 0}{' '}
                        <span className={styles.kpiUnit}>lượt</span>
                      </strong>
                      <span className={styles.kpiSub}>
                        {siteVisits?.bride?.lastViewedAt
                          ? `Gần nhất: ${formatAdminDateTime(siteVisits.bride.lastViewedAt)}`
                          : 'Chưa có lượt truy cập'}
                      </span>
                    </div>
                  </div>

                  <div className={`${styles.kpiCard} ${styles.kpiWaveCyan}`}>
                    <div className={styles.kpiIconBox}>
                      <Globe size={19} />
                    </div>
                    <div className={styles.kpiMeta}>
                      <span className={styles.kpiLabel}>Link /chu-re — Chú rể</span>
                      <strong className={styles.kpiValue}>
                        {Number(siteVisits?.groom?.viewCount) || 0}{' '}
                        <span className={styles.kpiUnit}>lượt</span>
                      </strong>
                      <span className={styles.kpiSub}>
                        {siteVisits?.groom?.lastViewedAt
                          ? `Gần nhất: ${formatAdminDateTime(siteVisits.groom.lastViewedAt)}`
                          : 'Chưa có lượt truy cập'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Dashboard 2-Column Split: Shared Content & Footer | Scroll-Synced Preview */}
              <div className={styles.twoColWorkspace}>
                <div
                  ref={dashFormColRef}
                  className={styles.formColumn}
                  onFocusCapture={handleDashFocusCapture}
                >
                  {/* Shared Invitation Proclamation & Quotes */}
                  <div data-preview-section="invitation" className={styles.panelCard}>
                    <div className={styles.panelHeaderFlex}>
                      <div>
                        <h3 className={styles.panelTitle} style={{ marginBottom: 2 }}>
                          Nội dung chung trên Thiệp cưới
                        </h3>
                        <p className={styles.panelHint}>
                          Áp dụng cho cả thiệp Cô dâu và Chú rể — nhấp vào ô sửa để khung phải cuộn tới đúng vị trí.
                        </p>
                      </div>
                      <div className={styles.langPillGroup}>
                        {LANGUAGE_OPTIONS.map((l) => (
                          <button
                            key={l.code}
                            type="button"
                            className={`${styles.smallLangPill} ${
                              sharedEditLang === l.code ? styles.smallLangPillActive : ''
                            }`}
                            onClick={() => setSharedEditLang(l.code)}
                          >
                            {l.flag} {l.code.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={styles.fieldGrid2}>
                      <div className={styles.fieldGroup}>
                        <label>Tiêu đề lời mời — Dòng 1</label>
                        <input
                          type="text"
                          data-preview-focus="invitation"
                          className={styles.textInput}
                          value={draft?.shared?.[sharedEditLang]?.announcementLine1 || ''}
                          onChange={(e) =>
                            updateSharedField(sharedEditLang, 'announcementLine1', e.target.value)
                          }
                        />
                      </div>
                      <div className={styles.fieldGroup}>
                        <label>Tiêu đề lời mời — Dòng 2</label>
                        <input
                          type="text"
                          data-preview-focus="invitation"
                          className={styles.textInput}
                          value={draft?.shared?.[sharedEditLang]?.announcementLine2 || ''}
                          onChange={(e) =>
                            updateSharedField(sharedEditLang, 'announcementLine2', e.target.value)
                          }
                        />
                      </div>
                    </div>

                    <div className={styles.fieldGroup}>
                      <label>Câu trích dẫn tình yêu — Dòng 1</label>
                      <input
                        type="text"
                        data-preview-focus="invitation"
                        className={styles.textInput}
                        value={draft?.shared?.[sharedEditLang]?.quoteLine1 || ''}
                        onChange={(e) =>
                          updateSharedField(sharedEditLang, 'quoteLine1', e.target.value)
                        }
                      />
                    </div>

                    <div className={styles.fieldGroup}>
                      <label>Câu trích dẫn tình yêu — Dòng 2</label>
                      <input
                        type="text"
                        data-preview-focus="invitation"
                        className={styles.textInput}
                        value={draft?.shared?.[sharedEditLang]?.quoteLine2 || ''}
                        onChange={(e) =>
                          updateSharedField(sharedEditLang, 'quoteLine2', e.target.value)
                        }
                      />
                    </div>

                    <div className={styles.fieldGrid2}>
                      <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                        <label>Chữ ký dưới khung Đếm ngược</label>
                        <input
                          type="text"
                          data-preview-focus="countdown"
                          className={styles.textInput}
                          value={draft?.shared?.[sharedEditLang]?.countdownScript || ''}
                          onChange={(e) =>
                            updateSharedField(sharedEditLang, 'countdownScript', e.target.value)
                          }
                        />
                      </div>
                      <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                        <label>Câu trích dẫn mở đầu phần RSVP</label>
                        <input
                          type="text"
                          data-preview-focus="rsvp"
                          className={styles.textInput}
                          value={draft?.shared?.[sharedEditLang]?.rsvpQuote || ''}
                          onChange={(e) =>
                            updateSharedField(sharedEditLang, 'rsvpQuote', e.target.value)
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {/* Shared Footer Content Editor */}
                  <div data-preview-section="footer" className={styles.panelCard}>
                    <div className={styles.panelHeaderFlex}>
                      <div>
                        <h3 className={styles.panelTitle} style={{ marginBottom: 2 }}>
                          Nội dung Chân trang (Footer — {sharedEditLang.toUpperCase()})
                        </h3>
                        <p className={styles.panelHint}>
                          Hai câu cảm ơn và chữ ký hiển thị trên nền rèm nhung ở cuối thiệp.
                        </p>
                      </div>
                    </div>

                    <div className={styles.fieldGroup}>
                      <label>Câu cảm ơn 1</label>
                      <textarea
                        rows={2}
                        data-preview-focus="footer"
                        className={styles.textareaInput}
                        value={draft?.shared?.[sharedEditLang]?.footerLine1 || ''}
                        onChange={(e) =>
                          updateSharedField(sharedEditLang, 'footerLine1', e.target.value)
                        }
                      />
                    </div>

                    <div className={styles.fieldGroup}>
                      <label>Câu cảm ơn 2</label>
                      <textarea
                        rows={2}
                        data-preview-focus="footer"
                        className={styles.textareaInput}
                        value={draft?.shared?.[sharedEditLang]?.footerLine2 || ''}
                        onChange={(e) =>
                          updateSharedField(sharedEditLang, 'footerLine2', e.target.value)
                        }
                      />
                    </div>

                    <div className={styles.fieldGroup}>
                      <label>Chữ ký nghệ thuật (ví dụ: Thank you!)</label>
                      <input
                        type="text"
                        data-preview-focus="footer"
                        className={styles.textInput}
                        value={draft?.shared?.[sharedEditLang]?.footerThankYou || ''}
                        onChange={(e) =>
                          updateSharedField(sharedEditLang, 'footerThankYou', e.target.value)
                        }
                      />
                    </div>

                    <div
                      className={
                        isSuperAdmin ? styles.panelFooterBetween : styles.panelFooterRight
                      }
                    >
                      {isSuperAdmin && (
                        <button
                          type="button"
                          className={styles.btnGhostDanger}
                          disabled={savingSettings}
                          onClick={handleResetAllSettings}
                        >
                          <RotateCcw size={14} />
                          <span>Khôi phục mặc định</span>
                        </button>
                      )}

                      <button
                        type="button"
                        className={styles.btnPrimary}
                        disabled={savingSettings}
                        onClick={() => handleSaveSettings('nội dung chung & Footer')}
                      >
                        <Save size={15} />
                        <span>Lưu nội dung chung &amp; Footer</span>
                      </button>
                    </div>
                  </div>

                  {/* Auxiliary UI Content & Theme Editor (Stored in Neon Database) */}
                  <div
                    data-preview-section={auxSectionTab === 'theme' ? 'hero' : auxSectionTab}
                    className={styles.panelCard}
                  >
                    <div className={styles.panelHeaderFlex}>
                      <div>
                        <h3 className={styles.panelTitle} style={{ marginBottom: 2 }}>
                          Nội dung phụ &amp; Giao diện các phần ({sharedEditLang.toUpperCase()})
                        </h3>
                        <p className={styles.panelHint}>
                          Chỉnh sửa nhãn nút bấm, tiêu đề phụ, phong bì, form RSVP và bảng màu hiển thị trên thiệp.
                        </p>
                      </div>
                    </div>

                    <div className={styles.auxSubTabs}>
                      {[
                        { id: 'rsvp', label: 'Phiếu RSVP' },
                        { id: 'envelope', label: 'Phong bì & Mở đầu' },
                        { id: 'countdown', label: 'Đếm ngược' },
                        { id: 'invitation', label: 'Nhãn Thiệp chính' },
                        { id: 'schedule', label: 'Lịch trình & Địa điểm' },
                        { id: 'gallery', label: 'Album & Liên hệ' },
                        { id: 'theme', label: 'Màu sắc & Tác giả' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          className={`${styles.sectionJumpPill} ${
                            auxSectionTab === tab.id ? styles.sectionJumpPillActive : ''
                          }`}
                          onClick={() => {
                            setAuxSectionTab(tab.id);
                            const previewSec =
                              tab.id === 'envelope' || tab.id === 'theme' ? 'hero' : tab.id;
                            setDashActiveSection(previewSec);
                            postToIframe(dashIframeRef.current, {
                              type: 'WEDDING_CMS_SYNC_SCROLL',
                              sectionId: previewSec,
                              progress: 0,
                            });
                          }}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {auxSectionTab === 'rsvp' && (
                      <div className={styles.fieldGrid2}>
                        <div className={styles.fieldGroup}>
                          <label>Tiêu đề phiếu RSVP</label>
                          <input
                            type="text"
                            data-preview-focus="rsvp"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.rsvp?.formTitle || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'rsvp', 'formTitle', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Câu hỏi nhóm khách mời</label>
                          <input
                            type="text"
                            data-preview-focus="rsvp"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.rsvp?.sideLabel || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'rsvp', 'sideLabel', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nhãn ô Họ và Tên</label>
                          <input
                            type="text"
                            data-preview-focus="rsvp"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.rsvp?.nameLabel || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'rsvp', 'nameLabel', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Gợi ý ô Họ và Tên</label>
                          <input
                            type="text"
                            data-preview-focus="rsvp"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.rsvp?.namePlaceholder || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'rsvp', 'namePlaceholder', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nhãn ô Lời chúc</label>
                          <input
                            type="text"
                            data-preview-focus="rsvp"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.rsvp?.messageLabel || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'rsvp', 'messageLabel', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nút Gửi xác nhận</label>
                          <input
                            type="text"
                            data-preview-focus="rsvp"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.rsvp?.submitBtn || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'rsvp', 'submitBtn', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    )}

                    {auxSectionTab === 'envelope' && (
                      <div className={styles.fieldGrid2}>
                        <div className={styles.fieldGroup}>
                          <label>Lời chào trên phong bì</label>
                          <input
                            type="text"
                            data-preview-focus="hero"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.envelope?.salutation || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'envelope', 'salutation', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nhãn hướng dẫn mở con dấu</label>
                          <input
                            type="text"
                            data-preview-focus="hero"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.envelope?.tapToOpen || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'envelope', 'tapToOpen', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Dòng chữ nhỏ trên Bìa mở đầu (Save the Date)</label>
                          <input
                            type="text"
                            data-preview-focus="hero"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.hero?.subtitle || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'hero', 'subtitle', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Khách mặc định (khi không có tên riêng)</label>
                          <input
                            type="text"
                            data-preview-focus="hero"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.envelope?.defaultGuest || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'envelope', 'defaultGuest', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    )}

                    {auxSectionTab === 'countdown' && (
                      <div className={styles.fieldGrid2}>
                        <div className={styles.fieldGroup}>
                          <label>Nhãn Ngày</label>
                          <input
                            type="text"
                            data-preview-focus="countdown"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.countdown?.days || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'countdown', 'days', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nhãn Giờ</label>
                          <input
                            type="text"
                            data-preview-focus="countdown"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.countdown?.hours || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'countdown', 'hours', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nhãn Phút</label>
                          <input
                            type="text"
                            data-preview-focus="countdown"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.countdown?.minutes || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'countdown', 'minutes', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nhãn Giây</label>
                          <input
                            type="text"
                            data-preview-focus="countdown"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.countdown?.seconds || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'countdown', 'seconds', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    )}

                    {auxSectionTab === 'invitation' && (
                      <div className={styles.fieldGrid2}>
                        <div className={styles.fieldGroup}>
                          <label>Tiêu đề cột Nhà Gái</label>
                          <input
                            type="text"
                            data-preview-focus="invitation"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.formal?.brideSideTitle || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'formal', 'brideSideTitle', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Tiêu đề cột Nhà Trai</label>
                          <input
                            type="text"
                            data-preview-focus="invitation"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.formal?.groomSideTitle || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'formal', 'groomSideTitle', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nhãn &ldquo;Tổ chức tại&rdquo;</label>
                          <input
                            type="text"
                            data-preview-focus="invitation"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.formal?.venueIntro || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'formal', 'venueIntro', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nút Chỉ đường trên thiệp chính</label>
                          <input
                            type="text"
                            data-preview-focus="invitation"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.formal?.directionsBtn || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'formal', 'directionsBtn', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    )}

                    {auxSectionTab === 'schedule' && (
                      <div className={styles.fieldGrid2}>
                        <div className={styles.fieldGroup}>
                          <label>Tiêu đề Lịch trình — Từ trên</label>
                          <input
                            type="text"
                            data-preview-focus="schedule"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.schedule?.headingTop || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'schedule', 'headingTop', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Tiêu đề Lịch trình — Từ dưới</label>
                          <input
                            type="text"
                            data-preview-focus="schedule"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.schedule?.headingBottom || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'schedule', 'headingBottom', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Tiêu đề mục Địa điểm</label>
                          <input
                            type="text"
                            data-preview-focus="venue"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.venue?.heading || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'venue', 'heading', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nhãn đang tải bản đồ</label>
                          <input
                            type="text"
                            data-preview-focus="venue"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.venue?.mapLoading || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'venue', 'mapLoading', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    )}

                    {auxSectionTab === 'gallery' && (
                      <div className={styles.fieldGrid2}>
                        <div className={styles.fieldGroup}>
                          <label>Tiêu đề Album ảnh cưới</label>
                          <input
                            type="text"
                            data-preview-focus="gallery"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.gallery?.title || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'gallery', 'title', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Dòng mô tả Album (Cô dâu)</label>
                          <input
                            type="text"
                            data-preview-focus="gallery"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.gallery?.brideIntro || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'gallery', 'brideIntro', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Dòng mô tả Album (Chú rể)</label>
                          <input
                            type="text"
                            data-preview-focus="gallery"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.gallery?.groomIntro || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'gallery', 'groomIntro', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Mô tả chia sẻ link Zalo/FB (Thiệp Cô dâu)</label>
                          <input
                            type="text"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.seo?.brideDescription || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'seo', 'brideDescription', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Mô tả chia sẻ link Zalo/FB (Thiệp Chú rể)</label>
                          <input
                            type="text"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.seo?.groomDescription || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'seo', 'groomDescription', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nút Gọi điện nhanh (nổi dưới màn hình)</label>
                          <input
                            type="text"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.quickActions?.callBtn || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'quickActions', 'callBtn', e.target.value)
                            }
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Nút Chỉ đường nhanh (nổi dưới màn hình)</label>
                          <input
                            type="text"
                            className={styles.textInput}
                            value={draft?.auxiliary?.[sharedEditLang]?.quickActions?.directionsBtn || ''}
                            onChange={(e) =>
                              updateAuxiliaryField(sharedEditLang, 'quickActions', 'directionsBtn', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    )}

                    {auxSectionTab === 'theme' && (
                      <div className={styles.fieldGrid2}>
                        {[
                          { key: 'ivory', label: 'Màu nền giấy chính (Ivory)' },
                          { key: 'pearl', label: 'Màu ngọc trai sáng (Pearl)' },
                          { key: 'champagne', label: 'Màu viền Champagne' },
                          { key: 'navy', label: 'Màu chữ chính (Plum Navy)' },
                        ].map((c) => (
                          <div key={c.key} className={styles.fieldGroup}>
                            <label>{c.label}</label>
                            <div className={styles.colorFieldRow}>
                              <input
                                type="color"
                                className={styles.colorSwatchInput}
                                value={draft?.theme?.[c.key] || '#E8E1E8'}
                                onChange={(e) => updateThemeField(c.key, e.target.value)}
                              />
                              <input
                                type="text"
                                className={styles.textInput}
                                value={draft?.theme?.[c.key] || ''}
                                onChange={(e) => updateThemeField(c.key, e.target.value)}
                              />
                            </div>
                          </div>
                        ))}
                        <div className={styles.fieldGroup}>
                          <label>Tên tác giả cuối trang (Powered by)</label>
                          <input
                            type="text"
                            data-preview-focus="footer"
                            className={styles.textInput}
                            value={draft?.theme?.creditLabel || ''}
                            onChange={(e) => updateThemeField('creditLabel', e.target.value)}
                          />
                        </div>
                        <div className={styles.fieldGroup}>
                          <label>Liên kết tác giả cuối trang</label>
                          <input
                            type="text"
                            data-preview-focus="footer"
                            className={styles.textInput}
                            value={draft?.theme?.creditUrl || ''}
                            onChange={(e) => updateThemeField('creditUrl', e.target.value)}
                          />
                        </div>
                      </div>
                    )}

                    <div className={styles.panelFooterRight}>
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        disabled={savingSettings}
                        onClick={() => handleSaveSettings('nội dung phụ & giao diện')}
                      >
                        <Save size={15} />
                        <span>Lưu nội dung phụ &amp; giao diện</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Sticky Live Card Preview */}
                <div className={styles.previewStickyCol}>
                  <div className={styles.panelCardCompact}>
                    <div className={styles.previewSwitchRow}>
                      <div className={styles.segmentedTabs}>
                        <button
                          type="button"
                          className={previewSide === 'bride' ? styles.segActive : ''}
                          onClick={() => setPreviewSide('bride')}
                        >
                          👰 Cô dâu
                        </button>
                        <button
                          type="button"
                          className={previewSide === 'groom' ? styles.segActive : ''}
                          onClick={() => setPreviewSide('groom')}
                        >
                          🤵 Chú rể
                        </button>
                      </div>

                      <div className={styles.previewToolbar}>
                        <span className={styles.syncMiniTag}>
                          {SECTION_LABELS[dashActiveSection] || 'Xem trước'}
                        </span>
                        <button
                          type="button"
                          className={`${styles.iconToggle} ${
                            previewDevice === 'mobile' ? styles.iconToggleActive : ''
                          }`}
                          title="Điện thoại (390 × 844)"
                          onClick={() => setPreviewDevice('mobile')}
                        >
                          <Smartphone size={13} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconToggle} ${
                            previewDevice === 'tablet' ? styles.iconToggleActive : ''
                          }`}
                          title="Tablet / iPad (820 × 1180)"
                          onClick={() => setPreviewDevice('tablet')}
                        >
                          <Tablet size={13} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconToggle} ${
                            previewDevice === 'desktop' ? styles.iconToggleActive : ''
                          }`}
                          title="Máy tính (1440 × 860)"
                          onClick={() => setPreviewDevice('desktop')}
                        >
                          <Monitor size={13} />
                        </button>
                        <button
                          type="button"
                          className={styles.iconBtn}
                          title="Làm mới"
                          onClick={() => setPreviewKey((k) => k + 1)}
                        >
                          <RefreshCw size={13} />
                        </button>
                      </div>
                    </div>

                    <div className={styles.dashPreviewStageWrap}>
                      <ScaledDeviceFrame
                        device={previewDevice}
                        src={previewUrl}
                        iframeKey={`${previewUrl}-${previewKey}`}
                        iframeRef={dashIframeRef}
                        title="Xem trước thiệp cưới"
                        routeLabel={previewSide === 'groom' ? '/chu-re' : '/'}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════
              2 & 3. THIỆP CÔ DÂU & THIỆP CHÚ RỂ (SPLIT STUDIO)
              ═══════════════════════════════════════════════════ */}
          {activeTab === 'bride' && renderSideStudio('bride')}
          {activeTab === 'groom' && renderSideStudio('groom')}

          {/* ═══════════════════════════════════════════════════
              3B. HÌNH ẢNH & ALBUM CƯỚI TRÊN NEON DATABASE
              ═══════════════════════════════════════════════════ */}
          {activeTab === 'images' && (
            <div className={styles.sectionStack}>
              {/* Block 1: 21 Theme, Portrait & Decorative Media Slots */}
              <div className={styles.panelCard}>
                <div className={styles.panelHeaderFlex}>
                  <div>
                    <h3 className={styles.panelTitle} style={{ marginBottom: 2 }}>
                      Hình ảnh chính &amp; Chất liệu giao diện trên Thiệp
                    </h3>
                    <p className={styles.panelHint}>
                      Dán đường dẫn ảnh hoặc tải ảnh trực tiếp từ máy tính / điện thoại lên hệ thống.
                    </p>
                  </div>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    disabled={savingSettings}
                    onClick={() => handleSaveSettings('Hình ảnh giao diện & Album')}
                  >
                    <Save size={14} />
                    <span>Lưu toàn bộ Hình ảnh</span>
                  </button>
                </div>

                <div className={styles.catFilterPills} style={{ marginBottom: 12 }}>
                  {[
                    { id: 'all', label: 'Tất cả vị trí' },
                    { id: 'portrait', label: 'Chân dung & Ảnh chính' },
                    { id: 'hero', label: 'Bìa mở đầu' },
                    { id: 'envelope', label: 'Phong bì & Con dấu' },
                    { id: 'scratch', label: 'Khung ảnh cào' },
                    { id: 'schedule', label: 'Lịch trình' },
                    { id: 'venue', label: 'Địa điểm' },
                    { id: 'footer', label: 'Chân trang' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`${styles.catPill} ${
                        mediaCatFilter === cat.id ? styles.catPillActive : ''
                      }`}
                      onClick={() => setMediaCatFilter(cat.id)}
                    >
                      <span>{cat.label}</span>
                    </button>
                  ))}
                </div>

                <div className={styles.mediaGrid}>
                  {Object.entries(DEFAULT_MEDIA_SLOTS)
                    .filter(([, defSlot]) =>
                      mediaCatFilter === 'all' ? true : defSlot.category === mediaCatFilter
                    )
                    .map(([slotKey, defSlot]) => {
                      const slot = { ...defSlot, ...(draft?.media?.[slotKey] || {}) };
                      const isDataImg = String(slot.src || '').startsWith('data:image/');
                      return (
                        <div key={slotKey} className={styles.mediaSlotCard}>
                          <div className={styles.mediaSlotTop}>
                            <div className={styles.mediaThumbBox}>
                              <img
                                src={slot.src}
                                alt={slot.label}
                                style={{ objectPosition: slot.position || '50% 50%' }}
                                loading="lazy"
                              />
                            </div>
                            <div className={styles.mediaSlotMeta}>
                              <h4 className={styles.mediaSlotTitle}>{slot.label}</h4>
                              <span className={styles.mediaSlotKey}>{slotKey}</span>
                            </div>
                          </div>

                          <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                            <label>Đường dẫn ảnh</label>
                            <input
                              type="text"
                              className={styles.textInput}
                              value={isDataImg ? '[Ảnh đã tải trực tiếp từ máy]' : slot.src || ''}
                              readOnly={isDataImg}
                              placeholder="/photos/tuan-0992.webp hoặc https://..."
                              onChange={(e) => updateMediaSlot(slotKey, { src: e.target.value })}
                            />
                          </div>

                          {(slot.category === 'portrait' || slot.category === 'scratch' || slotKey === 'hero_main') && (
                            <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                              <label>Tâm khung hình (object-position, VD: 48% 42%)</label>
                              <input
                                type="text"
                                className={styles.textInput}
                                value={slot.position || ''}
                                onChange={(e) =>
                                  updateMediaSlot(slotKey, { position: e.target.value })
                                }
                              />
                            </div>
                          )}

                          <div className={styles.mediaSlotBtnRow}>
                            <label className={styles.uploadFileLabel}>
                              <Upload size={13} />
                              <span>Tải ảnh từ máy</span>
                              <input
                                type="file"
                                accept="image/*"
                                className={styles.hiddenFileInput}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f) void handleUploadMediaSlot(slotKey, f);
                                }}
                              />
                            </label>
                            {slot.src !== defSlot.src && (
                              <button
                                type="button"
                                className={styles.btnSmallOutline}
                                onClick={() => resetMediaSlot(slotKey)}
                              >
                                <RotateCcw size={12} />
                                <span>Ảnh gốc</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Block 2: All 40 Wedding Album Photos & Cameo Slideshow */}
              <div className={styles.panelCard}>
                <div className={styles.panelHeaderFlex}>
                  <div>
                    <h3 className={styles.panelTitle} style={{ marginBottom: 2 }}>
                      Album Ảnh Cưới &amp; Slideshow Khung Ảnh Cào ({(draft?.gallery || []).length} ảnh)
                    </h3>
                    <p className={styles.panelHint}>
                      Chỉnh sửa tiêu đề theo ngôn ngữ, bật/tắt hiển thị hoặc thêm ảnh mới vào Album cưới.
                    </p>
                  </div>

                  <div className={styles.rsvpOptionsActions}>
                    <div className={styles.langPillGroup}>
                      {LANGUAGE_OPTIONS.map((l) => (
                        <button
                          key={l.code}
                          type="button"
                          className={`${styles.smallLangPill} ${
                            galleryEditLang === l.code ? styles.smallLangPillActive : ''
                          }`}
                          onClick={() => setGalleryEditLang(l.code)}
                        >
                          {l.flag} {l.code.toUpperCase()}
                        </button>
                      ))}
                    </div>

                    <label className={styles.uploadFileLabel}>
                      <Plus size={13} />
                      <span>Tải ảnh mới vào Album</span>
                      <input
                        type="file"
                        accept="image/*"
                        className={styles.hiddenFileInput}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleAddGalleryPhoto(f);
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      className={styles.btnSmallOutline}
                      onClick={() => void handleAddGalleryPhoto(null)}
                    >
                      <Plus size={13} />
                      <span>Thêm bằng URL</span>
                    </button>
                  </div>
                </div>

                <div className={styles.catFilterPills} style={{ marginBottom: 12 }}>
                  {[
                    { id: 'all', label: 'Tất cả Album', count: (draft?.gallery || []).length },
                    {
                      id: 'grand-hall',
                      label: 'Sảnh Hoàng Gia',
                      count: (draft?.gallery || []).filter((p) => p.category === 'grand-hall').length,
                    },
                    {
                      id: 'street-heritage',
                      label: 'Phố Cổ & Di Sản',
                      count: (draft?.gallery || []).filter((p) => p.category === 'street-heritage').length,
                    },
                    {
                      id: 'traditional',
                      label: 'Áo Dài Truyền Thống',
                      count: (draft?.gallery || []).filter((p) => p.category === 'traditional').length,
                    },
                    {
                      id: 'artistic',
                      label: 'Nghệ Thuật',
                      count: (draft?.gallery || []).filter((p) => p.category === 'artistic').length,
                    },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`${styles.catPill} ${
                        galleryCatFilter === cat.id ? styles.catPillActive : ''
                      }`}
                      onClick={() => setGalleryCatFilter(cat.id)}
                    >
                      <span>{cat.label}</span>
                      <span className={styles.catPillCount}>{cat.count}</span>
                    </button>
                  ))}
                </div>

                <div className={styles.galleryAdminGrid}>
                  {(draft?.gallery || [])
                    .filter((item) =>
                      galleryCatFilter === 'all' ? true : item.category === galleryCatFilter
                    )
                    .map((photo, idx) => {
                      const isPhotoActive = photo.active !== false;
                      const isDataPhoto = String(photo.src || '').startsWith('data:image/');
                      const locTitle =
                        galleryEditLang === 'vi'
                          ? photo.title || ''
                          : photo.i18n?.[galleryEditLang]?.title || '';
                      const locCaption =
                        galleryEditLang === 'vi'
                          ? photo.caption || ''
                          : photo.i18n?.[galleryEditLang]?.caption || '';

                      return (
                        <div
                          key={photo.id}
                          className={`${styles.galleryAdminCard} ${
                            !isPhotoActive ? styles.galleryAdminCardInactive : ''
                          }`}
                        >
                          <div className={styles.galleryAdminPreview}>
                            <img
                              src={photo.thumbnail || photo.src}
                              alt={photo.title || `Ảnh #${photo.id}`}
                              style={{ objectPosition: photo.position || '50% 28%' }}
                              loading="lazy"
                            />
                            <span className={styles.galleryAdminBadge}>#{idx + 1}</span>
                          </div>

                          <div className={styles.galleryAdminToggles}>
                            <label className={styles.rsvpOptionCheckLabel}>
                              <input
                                type="checkbox"
                                checked={isPhotoActive}
                                onChange={(e) =>
                                  updateGalleryPhoto(photo.id, { active: e.target.checked }, 'vi')
                                }
                              />
                              <span>Hiện Album</span>
                            </label>

                            <label className={styles.rsvpOptionCheckLabel}>
                              <input
                                type="checkbox"
                                checked={photo.inCameo !== false}
                                onChange={(e) =>
                                  updateGalleryPhoto(photo.id, { inCameo: e.target.checked }, 'vi')
                                }
                              />
                              <span>Ảnh Cào</span>
                            </label>

                            <div className={styles.rowActions}>
                              <button
                                type="button"
                                className={styles.tableIconBtn}
                                title="Đưa lên trước"
                                onClick={() => moveGalleryPhoto(photo.id, -1)}
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                className={styles.tableIconBtn}
                                title="Đưa xuống sau"
                                onClick={() => moveGalleryPhoto(photo.id, 1)}
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                className={`${styles.tableIconBtn} ${styles.tableIconDanger}`}
                                title="Xoá ảnh này khỏi Album"
                                onClick={() =>
                                  openPinDeleteDialog({
                                    title: 'Xác nhận xóa ảnh khỏi Album',
                                    description: `Bạn có chắc chắn muốn xóa ảnh "${
                                      locTitle || `#${idx + 1}`
                                    }" khỏi Album cưới không? Nhập mật mã Admin để xác nhận.`,
                                    confirmLabel: 'Xác nhận xóa ảnh',
                                    onConfirm: async () => {
                                      removeGalleryPhoto(photo.id);
                                      showToast('✓ Đã xoá ảnh khỏi Album (bấm Lưu hình ảnh để cập nhật)!');
                                    },
                                  })
                                }
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                            <label>Tiêu đề ({galleryEditLang.toUpperCase()})</label>
                            <input
                              type="text"
                              className={styles.textInput}
                              value={locTitle}
                              onChange={(e) =>
                                updateGalleryPhoto(
                                  photo.id,
                                  { title: e.target.value },
                                  galleryEditLang
                                )
                              }
                            />
                          </div>

                          <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                            <label>Chú thích ({galleryEditLang.toUpperCase()})</label>
                            <input
                              type="text"
                              className={styles.textInput}
                              value={locCaption}
                              onChange={(e) =>
                                updateGalleryPhoto(
                                  photo.id,
                                  { caption: e.target.value },
                                  galleryEditLang
                                )
                              }
                            />
                          </div>

                          <div className={styles.fieldGrid2}>
                            <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                              <label>Nhóm ảnh</label>
                              <select
                                className={styles.textInput}
                                value={photo.category || 'grand-hall'}
                                onChange={(e) =>
                                  updateGalleryPhoto(photo.id, { category: e.target.value }, 'vi')
                                }
                              >
                                <option value="grand-hall">Sảnh Hoàng Gia</option>
                                <option value="street-heritage">Phố Cổ &amp; Di Sản</option>
                                <option value="traditional">Áo Dài Truyền Thống</option>
                                <option value="artistic">Nghệ Thuật</option>
                              </select>
                            </div>
                            <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                              <label>Tâm ảnh</label>
                              <input
                                type="text"
                                className={styles.textInput}
                                value={photo.position || '50% 28%'}
                                onChange={(e) =>
                                  updateGalleryPhoto(photo.id, { position: e.target.value }, 'vi')
                                }
                              />
                            </div>
                          </div>

                          <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                            <label>Nguồn ảnh</label>
                            <input
                              type="text"
                              className={styles.textInput}
                              value={isDataPhoto ? '[Ảnh đã tải trực tiếp từ máy]' : photo.src || ''}
                              readOnly={isDataPhoto}
                              onChange={(e) =>
                                updateGalleryPhoto(
                                  photo.id,
                                  { src: e.target.value, fullSrc: '', thumbnail: '' },
                                  'vi'
                                )
                              }
                            />
                          </div>

                          <div className={styles.mediaSlotBtnRow}>
                            <label className={styles.uploadFileLabel}>
                              <Upload size={12} />
                              <span>Đổi ảnh từ máy</span>
                              <input
                                type="file"
                                accept="image/*"
                                className={styles.hiddenFileInput}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f) void handleUploadGalleryPhoto(photo.id, f);
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                </div>

                <div className={styles.panelFooterRight} style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    disabled={savingSettings}
                    onClick={() => handleSaveSettings('Hình ảnh & Album cưới')}
                  >
                    <Save size={15} />
                    <span>Lưu toàn bộ Hình ảnh &amp; Album</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════
              4. NHẠC NỀN (DEFAULT MUSIC & 285-TRACK LIBRARY)
              ═══════════════════════════════════════════════════ */}
          {activeTab === 'music' && (
            <div className={styles.sectionStack}>
              <div className={styles.defaultMusicGrid}>
                <div className={styles.defaultMusicCard}>
                  <div className={styles.defaultBadgeRow}>
                    <span className={styles.defaultPillPrimary}>🎵 Mặc định chung (Cả 2 thiệp)</span>
                  </div>
                  <h4 className={styles.defaultSongTitle}>{globalDefaultSong?.title}</h4>
                  <p className={styles.defaultSongArtist}>
                    {globalDefaultSong?.artist} • {globalDefaultSong?.country}
                  </p>
                </div>

                <div className={styles.defaultMusicCard}>
                  <div className={styles.defaultBadgeRow}>
                    <span className={styles.defaultPillSub}>👰 Thiệp Cô dâu (/)</span>
                    {brideDefaultSong && (
                      <button
                        type="button"
                        className={styles.linkResetBtn}
                        onClick={() => handleSetDefaultMusic('', 'bride')}
                      >
                        Dùng chung
                      </button>
                    )}
                  </div>
                  <h4 className={styles.defaultSongTitle}>
                    {(brideDefaultSong || globalDefaultSong)?.title}
                  </h4>
                  <p className={styles.defaultSongArtist}>
                    {brideDefaultSong
                      ? `${brideDefaultSong.artist} (Riêng Nhà Gái)`
                      : `${globalDefaultSong?.artist} (Theo mặc định chung)`}
                  </p>
                </div>

                <div className={styles.defaultMusicCard}>
                  <div className={styles.defaultBadgeRow}>
                    <span className={styles.defaultPillSub}>🤵 Thiệp Chú rể (/chu-re)</span>
                    {groomDefaultSong && (
                      <button
                        type="button"
                        className={styles.linkResetBtn}
                        onClick={() => handleSetDefaultMusic('', 'groom')}
                      >
                        Dùng chung
                      </button>
                    )}
                  </div>
                  <h4 className={styles.defaultSongTitle}>
                    {(groomDefaultSong || globalDefaultSong)?.title}
                  </h4>
                  <p className={styles.defaultSongArtist}>
                    {groomDefaultSong
                      ? `${groomDefaultSong.artist} (Riêng Nhà Trai)`
                      : `${globalDefaultSong?.artist} (Theo mặc định chung)`}
                  </p>
                </div>
              </div>

              <div className={styles.panelCard}>
                {isSuperAdmin && (
                  <div className={styles.superMusicBar}>
                    <div className={styles.superMusicBarMeta}>
                      <strong>
                        <Crown size={14} color="#d97706" />
                        Quản lý kho nhạc (Admin cấp cao)
                      </strong>
                      <span>
                        Bạn có toàn quyền thêm bản nhạc mới hoặc xóa bớt bản nhạc khỏi danh sách.
                        {Array.isArray(settings?.music?.deletedTrackIds) &&
                        settings.music.deletedTrackIds.length > 0
                          ? ` Hiện đang ẩn/xóa ${settings.music.deletedTrackIds.length} bản nhạc mặc định.`
                          : ''}
                      </span>
                    </div>
                    <div className={styles.rowActions}>
                      {Array.isArray(settings?.music?.deletedTrackIds) &&
                        settings.music.deletedTrackIds.length > 0 && (
                          <button
                            type="button"
                            className={styles.btnOutline}
                            disabled={savingSettings}
                            onClick={handleRestoreDeletedBuiltInTracks}
                          >
                            <RotateCcw size={14} />
                            <span>Khôi phục nhạc mặc định ({settings.music.deletedTrackIds.length})</span>
                          </button>
                        )}
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        onClick={() => setShowAddSongForm((v) => !v)}
                      >
                        {showAddSongForm ? <X size={14} /> : <Plus size={14} />}
                        <span>{showAddSongForm ? 'Đóng biểu mẫu' : 'Thêm bản nhạc mới'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {isSuperAdmin && showAddSongForm && (
                  <form className={styles.superMusicForm} onSubmit={handleAddCustomTrack}>
                    <div className={styles.fieldGrid2}>
                      <div className={styles.fieldGroup}>
                        <label>Tên bài hát *</label>
                        <input
                          type="text"
                          className={styles.textInput}
                          placeholder="Ví dụ: A Thousand Years (Piano)"
                          value={newSongTitle}
                          onChange={(e) => setNewSongTitle(e.target.value)}
                          required
                        />
                      </div>
                      <div className={styles.fieldGroup}>
                        <label>Nghệ sĩ / Ca sĩ</label>
                        <input
                          type="text"
                          className={styles.textInput}
                          placeholder="Ví dụ: Christina Perri"
                          value={newSongArtist}
                          onChange={(e) => setNewSongArtist(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className={styles.fieldGroup}>
                      <label>Đường dẫn âm thanh (.mp3 / .m4a / URL trực tiếp) *</label>
                      <input
                        type="text"
                        className={styles.textInput}
                        placeholder="/audio/ten-bai-hat.m4a hoặc https://example.com/song.mp3"
                        value={newSongSrc}
                        onChange={(e) => setNewSongSrc(e.target.value)}
                        required
                      />
                    </div>

                    <div className={styles.fieldGrid3}>
                      <div className={styles.fieldGroup}>
                        <label>Phân loại danh mục</label>
                        <select
                          className={styles.textInput}
                          value={newSongCategory}
                          onChange={(e) => {
                            const nextCat = e.target.value;
                            setNewSongCategory(nextCat);
                            const matchedCat = MUSIC_CATEGORY_OPTIONS.find((c) => c.id === nextCat);
                            if (matchedCat) setNewSongCountry(matchedCat.country);
                          }}
                        >
                          {MUSIC_CATEGORY_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className={styles.fieldGroup}>
                        <label>Quốc gia / Thẻ hiển thị</label>
                        <input
                          type="text"
                          className={styles.textInput}
                          placeholder="Việt Nam, Âu - Mỹ..."
                          value={newSongCountry}
                          onChange={(e) => setNewSongCountry(e.target.value)}
                        />
                      </div>
                      <div className={styles.fieldGroup}>
                        <label>Thời lượng</label>
                        <input
                          type="text"
                          className={styles.textInput}
                          placeholder="1:06"
                          value={newSongDuration}
                          onChange={(e) => setNewSongDuration(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className={styles.panelFooterRight}>
                      {newSongSrc.trim() && (
                        <button
                          type="button"
                          className={styles.btnOutline}
                          onClick={(e) =>
                            handleTogglePreview(e, {
                              id: '__new_song_preview__',
                              title: newSongTitle || 'Bản nhạc mới',
                              src: newSongSrc.trim(),
                            })
                          }
                        >
                          {previewSongId === '__new_song_preview__' ? (
                            <Pause size={14} />
                          ) : (
                            <Play size={14} />
                          )}
                          <span>
                            {previewSongId === '__new_song_preview__' ? 'Dừng nghe thử' : 'Nghe thử URL'}
                          </span>
                        </button>
                      )}
                      <button
                        type="submit"
                        className={styles.btnPrimary}
                        disabled={savingSettings}
                      >
                        <Plus size={14} />
                        <span>Lưu bản nhạc vào danh sách</span>
                      </button>
                    </div>
                  </form>
                )}

                <div className={styles.musicPickerTopRow} style={{ marginBottom: 8 }}>
                  <span className={styles.musicCountBadge}>
                    Hiển thị <strong>{filteredPlaylist.length}</strong> / {playlist.length} bài hát
                  </span>
                  {(musicCategory !== 'all' || musicSearch.trim() !== '' || musicSort !== 'default') && (
                    <button
                      type="button"
                      className={styles.resetFilterMiniBtn}
                      onClick={() => {
                        setMusicCategory('all');
                        setMusicSearch('');
                        setMusicSort('default');
                      }}
                    >
                      Đặt lại bộ lọc
                    </button>
                  )}
                </div>

                <div className={styles.musicSearchSortRow}>
                  <div className={styles.searchInputWrap} style={{ flex: 1 }}>
                    <Search size={15} className={styles.searchIcon} />
                    <input
                      type="text"
                      className={styles.searchBarInput}
                      placeholder={`Tìm trong đủ ${playlist.length} bài hát (số #1–${playlist.length}, tên bài, ca sĩ, quốc gia, gõ không dấu)...`}
                      value={musicSearch}
                      onChange={(e) => setMusicSearch(e.target.value)}
                    />
                    {musicSearch && (
                      <button
                        type="button"
                        className={styles.clearInputBtn}
                        onClick={() => setMusicSearch('')}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  <select
                    className={styles.musicSortSelect}
                    value={musicSort}
                    onChange={(e) => setMusicSort(e.target.value)}
                    aria-label="Sắp xếp danh sách nhạc"
                  >
                    <option value="default">Thứ tự #1 → #{playlist.length}</option>
                    <option value="title">Tên bài hát (A → Z)</option>
                    <option value="artist">Nghệ sĩ (A → Z)</option>
                  </select>
                </div>

                <div className={styles.catFilterPills}>
                  {musicCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`${styles.catPill} ${
                        musicCategory === cat.id ? styles.catPillActive : ''
                      }`}
                      onClick={() => setMusicCategory(cat.id)}
                    >
                      <span>{cat.label}</span>
                      <span className={styles.catPillCount}>{cat.count}</span>
                    </button>
                  ))}
                </div>

                {filteredPlaylist.length === 0 ? (
                  <div className={styles.emptyPrompt}>
                    Không tìm thấy bài hát phù hợp. Hãy thử từ khoá khác hoặc bấm Đặt lại bộ lọc.
                  </div>
                ) : (
                  <>
                    <div className={styles.tableWrap}>
                      <table className={styles.dataTable}>
                        <thead>
                          <tr>
                            <th style={{ width: 56 }}>#</th>
                            <th>Tên bài hát &amp; Nghệ sĩ</th>
                            <th>Quốc gia / Phân loại</th>
                            <th style={{ width: 86 }}>Thời lượng</th>
                            <th style={{ width: 280 }}>Thao tác đặt mặc định</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pagedMusicList.map((song, idx) => {
                            const isGlobalDef =
                              globalDefaultSong?.id === song.id && !brideDefaultSong && !groomDefaultSong;
                            const isCommonDef = settings?.music?.defaultSongId === song.id;
                            const isBrideDef = settings?.music?.brideDefaultSongId === song.id;
                            const isGroomDef = settings?.music?.groomDefaultSongId === song.id;
                            const isPlayingThis = previewSongId === song.id;
                            const rowNum =
                              song.stt || (safeMusicPage - 1) * musicPageSize + idx + 1;

                            return (
                              <tr
                                key={song.id}
                                style={{ cursor: 'pointer' }}
                                className={`${isCommonDef ? styles.rowHighlight : ''} ${
                                  isPlayingThis ? styles.rowPlayingMobile : ''
                                }`}
                                onClick={(e) => {
                                  if (e.target.closest('button')) return;
                                  handleTogglePreview(null, song);
                                }}
                              >
                                <td data-label="#">{rowNum}</td>
                                <td data-label="Bài hát">
                                  <div className={styles.songCellMain}>
                                    <strong>
                                      {isPlayingThis && (
                                        <span className={styles.mobilePlayingInline}>🔊 </span>
                                      )}
                                      {song.title}
                                      {song.isCustom && (
                                        <span className={styles.customTrackBadge}>Tùy chỉnh</span>
                                      )}
                                    </strong>
                                    <span>{song.artist}</span>
                                  </div>
                                </td>
                                <td data-label="Phân loại">
                                  <span className={styles.tagBadge}>{song.tag || song.country}</span>
                                </td>
                                <td data-label="Thời lượng">
                                  <span className={styles.monoBadge}>{song.duration || '1:06'}</span>
                                </td>
                                <td data-label="Thao tác">
                                  <div className={styles.rowActions}>
                                    <button
                                      type="button"
                                      className={`${styles.actionIconPill} ${styles.hidePlayBtnMobile} ${
                                        isPlayingThis ? styles.actionIconPlaying : ''
                                      }`}
                                      onClick={(e) => handleTogglePreview(e, song)}
                                      title="Nghe thử (cao trào ở giây thứ 6)"
                                    >
                                      {isPlayingThis ? <Pause size={14} /> : <Play size={14} />}
                                    </button>

                                    <button
                                      type="button"
                                      className={`${styles.miniSetBtn} ${
                                        isCommonDef || isGlobalDef ? styles.miniSetBtnActive : ''
                                      }`}
                                      onClick={() => handleSetDefaultMusic(song.id, 'all')}
                                    >
                                      <Star size={12} />
                                      <span>{isCommonDef ? 'Mặc định' : 'Đặt mặc định'}</span>
                                    </button>

                                    <button
                                      type="button"
                                      className={`${styles.miniSideBtn} ${
                                        isBrideDef ? styles.miniSideBtnActive : ''
                                      }`}
                                      title="Đặt làm nhạc mặc định riêng cho Thiệp Cô dâu"
                                      onClick={() => handleSetDefaultMusic(song.id, 'bride')}
                                    >
                                      👰
                                    </button>
                                    <button
                                      type="button"
                                      className={`${styles.miniSideBtn} ${
                                        isGroomDef ? styles.miniSideBtnActive : ''
                                      }`}
                                      title="Đặt làm nhạc mặc định riêng cho Thiệp Chú rể"
                                      onClick={() => handleSetDefaultMusic(song.id, 'groom')}
                                    >
                                      🤵
                                    </button>
                                    {isSuperAdmin && (
                                      <button
                                        type="button"
                                        className={`${styles.tableIconBtn} ${styles.tableIconDanger}`}
                                        title="Xóa bản nhạc này khỏi danh sách"
                                        onClick={() =>
                                          openPinDeleteDialog({
                                            title: 'Xác nhận xóa bản nhạc',
                                            description: `Bạn có chắc chắn muốn xóa bản nhạc "${song.title} — ${song.artist}" khỏi danh sách nhạc nền không? Nhập mật mã Admin cấp cao để xác nhận.`,
                                            confirmLabel: 'Xác nhận xóa nhạc',
                                            onConfirm: async () => {
                                              await handleDeleteTrackConfirmed(song);
                                            },
                                          })
                                        }
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <PaginationBar
                      totalItems={filteredPlaylist.length}
                      currentPage={safeMusicPage}
                      pageSize={musicPageSize}
                      onPageChange={setMusicPage}
                      onPageSizeChange={(sz) => {
                        setMusicPageSize(sz);
                        setMusicPage(1);
                      }}
                      unitLabel="bài hát"
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════
              5. KHÁCH MỜI — TÁCH RIÊNG CÔ DÂU & CHÚ RỂ
              ═══════════════════════════════════════════════════ */}
          {isGuestTab && (
            <div className={styles.sectionStack}>
              {/* Clear Side Banner so Admin Immediately Sees Bride vs Groom Context */}
              <div
                className={`${styles.guestSideBanner} ${
                  guestCardSide === 'groom'
                    ? styles.guestSideBannerGroom
                    : styles.guestSideBannerBride
                }`}
              >
                <div className={styles.guestSideBannerLeft}>
                  <span className={styles.guestSideAvatar}>
                    {guestCardSide === 'groom' ? '🤵' : '👰'}
                  </span>
                  <div>
                    <h2 className={styles.guestSideBannerTitle}>
                      {guestCardSide === 'groom'
                        ? `Tạo thiệp mời Khách Chú rể • Lễ Thành Hôn (${settings?.groom?.dateShort || '24.01.2027'})`
                        : `Tạo thiệp mời Khách Cô dâu • Lễ Vu Quy (${settings?.bride?.dateShort || '17.01.2027'})`}
                    </h2>
                    <p className={styles.guestSideBannerSub}>
                      {guestCardSide === 'groom'
                        ? `${settings?.groom?.venueHall || 'Nhà hàng White Palace'} — Đã tạo ${groomInvCount} thiệp bên Nhà Trai`
                        : `${settings?.bride?.venueHall || 'Tư gia Nhà Gái'} — Đã tạo ${brideInvCount} thiệp bên Nhà Gái`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  className={styles.btnSmallOutline}
                  onClick={() =>
                    switchTab(guestCardSide === 'groom' ? 'guests-bride' : 'guests-groom')
                  }
                >
                  <span>
                    {guestCardSide === 'groom'
                      ? '👰 Chuyển sang Khách Cô dâu →'
                      : '🤵 Chuyển sang Khách Chú rể →'}
                  </span>
                </button>
              </div>

              <div className={styles.panelCard}>
                {/* STEP 1 UP FRONT: Guest Name (supports comma-separated batch) + Honorifics + Batch Controls */}
                <div className={styles.fieldGroup}>
                  <label>
                    1. Nhập Tên Khách Mời {guestCardSide === 'groom' ? '(Nhà Trai)' : '(Nhà Gái)'}{' '}
                    — ngăn cách bằng dấu phẩy &ldquo;,&rdquo; để tự động tách thành nhiều thiệp
                  </label>
                  <div className={styles.searchInputWrap}>
                    <UserPlus size={16} className={styles.searchIcon} />
                    <input
                      ref={guestInputRef}
                      type="text"
                      className={`${styles.textInputLarge} ${styles.guestNameInputWithIcon}`}
                      placeholder={
                        selectedLang === 'en'
                          ? 'Ví dụ: Mr. David & Mrs. Sarah, Ms. Emily, Dr. John...'
                          : selectedLang === 'zh'
                            ? 'Ví dụ: 王伟先生, 亲爱的陈明, 李总阖家...'
                            : 'Ví dụ: Anh Tí, Anh Tèo, Anh Minh, Anh Phong...'
                      }
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && generatedGuestCards.length > 0) {
                          e.preventDefault();
                          void handleCreateAllGuestCards();
                        }
                      }}
                    />
                    {guestName && (
                      <button
                        type="button"
                        className={styles.clearInputBtn}
                        title="Xoá tên để nhập khách mới"
                        onClick={() => {
                          setGuestName('');
                          guestInputRef.current?.focus();
                        }}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>

                  <div className={styles.prefixRow}>
                    <span className={styles.prefixHint}>
                      Danh xưng nhanh ({selectedLang.toUpperCase()}):
                    </span>
                    {(PREFIXES_BY_LANG[selectedLang] || PREFIXES_BY_LANG.vi).map((prefix) => {
                      const isZhSuffix =
                        selectedLang === 'zh' && ZH_SUFFIX_HONORIFICS.has(prefix);
                      return (
                        <button
                          key={prefix}
                          type="button"
                          className={styles.prefixChip}
                          onClick={() => handleAddPrefix(prefix)}
                        >
                          {isZhSuffix ? `+…${prefix}` : `+${prefix}`}
                        </button>
                      );
                    })}
                  </div>

                  {generatedGuestCards.length > 0 && (
                    <div className={styles.batchActionBar}>
                      <div className={styles.batchActionInfo}>
                        <span className={styles.batchCountPill}>
                          {generatedGuestCards.length > 1
                            ? `Đã tách ${generatedGuestCards.length} thiệp mời`
                            : '1 thiệp mời sẵn sàng'}
                        </span>
                      </div>
                      <div className={styles.batchActionBtns}>
                        <button
                          type="button"
                          className={styles.btnPrimary}
                          disabled={creatingBatch || Boolean(batchQrProgress)}
                          onClick={() => void handleCreateAllGuestCards()}
                        >
                          <UserPlus size={15} />
                          <span>
                            {creatingBatch
                              ? 'Đang tạo thiệp…'
                              : generatedGuestCards.length > 1
                                ? `Tạo tất cả thiệp (${generatedGuestCards.length})`
                                : 'Tạo thiệp'}
                          </span>
                        </button>

                        <button
                          type="button"
                          className={styles.btnOutline}
                          disabled={creatingBatch || Boolean(batchQrProgress)}
                          onClick={() => void handleDownloadAllQrs()}
                        >
                          <Download size={14} />
                          <span>
                            {batchQrProgress
                              ? `Đang tải QR (${batchQrProgress.done}/${batchQrProgress.total})…`
                              : generatedGuestCards.length > 1
                                ? `Tải đồng loạt QR (${generatedGuestCards.length})`
                                : 'Tải QR'}
                          </span>
                        </button>

                        {generatedGuestCards.length === 1 && (
                          <button
                            type="button"
                            className={styles.btnOutline}
                            onClick={() => void handleCopyMessage(generatedGuestCards[0])}
                          >
                            <Share2 size={14} />
                            <span>Sao chép lời mời mẫu</span>
                          </button>
                        )}

                        <button
                          type="button"
                          className={styles.btnSmallOutline}
                          disabled={creatingBatch || Boolean(batchQrProgress)}
                          onClick={() => {
                            setGuestName('');
                            guestInputRef.current?.focus();
                          }}
                        >
                          <Plus size={13} />
                          <span>Khách tiếp theo</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Individual Generated Cards Below (1 card per comma-separated guest) */}
                {generatedGuestCards.length > 0 ? (
                  <div className={styles.generatedCardsList} style={{ marginBottom: 14 }}>
                    {generatedGuestCards.map((card) => {
                      const isAlreadyCreated = syncedInvitationIdSet.has(String(card.id));
                      return (
                        <div key={card.key} className={styles.generatedBox}>
                          <div className={styles.generatedLeft}>
                            <div className={styles.generatedGuestHeader}>
                              {generatedGuestCards.length > 1 && (
                                <span className={styles.generatedGuestIndex}>
                                  #{card.index + 1}
                                </span>
                              )}
                              <strong className={styles.generatedGuestName}>
                                {card.guestName}
                              </strong>
                              {isAlreadyCreated && (
                                <span className={styles.statusActivePill}>✓ Đã tạo</span>
                              )}
                            </div>
                            <span className={styles.generatedLabel}>
                              ✨ Thiệp đã sẵn sàng (
                              {guestCardSide === 'groom' ? '🤵 Khách Chú rể' : '👰 Khách Cô dâu'} •{' '}
                              {activeLangObj.flag} {activeLangObj.name} • 🎵 {activeSong?.title}):
                            </span>
                            <div className={styles.generatedUrlText}>{card.url}</div>
                            <div className={styles.generatedActions}>
                              <button
                                type="button"
                                className={styles.btnPrimary}
                                onClick={() => void handleCopySingleCardLink(card)}
                              >
                                <Copy size={14} />
                                <span>Sao chép link</span>
                              </button>
                              <a
                                href={card.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.btnOutline}
                                onClick={(e) => void handlePreviewSingleCard(e, card)}
                              >
                                <ExternalLink size={14} />
                                <span>Mở xem thử</span>
                              </a>
                            </div>
                          </div>

                          <div
                            className={styles.generatedQrBox}
                            ref={(el) => {
                              if (el) {
                                cardQrRefs.current.set(card.id, el);
                              } else {
                                cardQrRefs.current.delete(card.id);
                              }
                            }}
                          >
                            <QRCodeCanvas
                              value={card.url}
                              size={512}
                              style={{ width: 98, height: 98 }}
                              level="H"
                              includeMargin={false}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className={styles.emptyPrompt} style={{ marginBottom: 14, padding: '0.85rem' }}>
                    Gõ tên một hoặc nhiều khách mời (ngăn cách bằng dấu phẩy &ldquo;,&rdquo;) vào ô số 1 ở trên — hệ thống sẽ tự động tách từng thiệp kèm link và mã QR ngay tại đây.
                  </div>
                )}

                {/* STEP 2: Inviter (Own Full Row — Auto-Localized with Selected Language) */}
                <div className={styles.fieldGroup}>
                  <label>
                    2. Danh nghĩa người mời ({guestCardSide === 'groom' ? 'Nhà Trai' : 'Nhà Gái'})
                  </label>
                  <div className={styles.chipWrap}>
                    {activePresets.map((p, idx) => (
                      <button
                        key={`${idx}-${p}`}
                        type="button"
                        className={`${styles.choiceChip} ${
                          !isCustomInviter && activePresetIdx === idx ? styles.choiceChipActive : ''
                        }`}
                        onClick={() => {
                          setIsCustomInviter(false);
                          setPresetIdx(idx);
                        }}
                      >
                        {p}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`${styles.choiceChip} ${
                        isCustomInviter ? styles.choiceChipActive : ''
                      }`}
                      onClick={() => setIsCustomInviter(true)}
                    >
                      + Tự nhập...
                    </button>
                  </div>
                  {isCustomInviter && (
                    <input
                      type="text"
                      className={styles.textInput}
                      style={{ marginTop: 8 }}
                      placeholder={
                        selectedLang === 'zh'
                          ? 'Ví dụ: 新娘姑姑, 李叔叔阖家...'
                          : selectedLang === 'en'
                            ? "e.g. Bride's Aunt, Uncle John..."
                            : 'Nhập tên người mời (ví dụ: Cô Lan, Ba Mẹ...)'
                      }
                      value={customInviter}
                      onChange={(e) => setCustomInviter(e.target.value)}
                    />
                  )}
                </div>

                {/* STEP 3: Language (Own Full Row — Compact Natural-Width Buttons, Zero Stretching) */}
                <div className={styles.fieldGroup}>
                  <label>3. Ngôn ngữ hiển thị thiệp cho khách</label>
                  <div className={styles.langChoiceRow}>
                    {LANGUAGE_OPTIONS.map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        className={`${styles.langOptionBtn} ${
                          selectedLang === l.code ? styles.langOptionBtnActive : ''
                        }`}
                        onClick={() => setSelectedLang(l.code)}
                      >
                        <span className={styles.langFlagBig}>{l.flag}</span>
                        <span className={styles.langOptionText}>
                          <strong>{l.name}</strong>
                          <small>{l.badge}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* STEP 4: Full 285-Track Music Selector */}
                <div className={styles.fieldGroup} style={{ marginBottom: 0 }}>
                  <div className={styles.musicPickerTopRow}>
                    <label style={{ marginBottom: 0 }}>
                      4. Nhạc nền cho khách này — Đang chọn:{' '}
                      <button
                        type="button"
                        className={styles.selectedSongJumpBtn}
                        title="Nhấp để cuộn tới bài đang chọn"
                        onClick={() => {
                          setMusicCategory('all');
                          setMusicSearch('');
                          setMusicSort('default');
                          const songIndex = playlist.findIndex((s) => s.id === selectedSongId);
                          if (songIndex >= 0) {
                            setGuestMusicPage(Math.floor(songIndex / guestMusicPageSize) + 1);
                          }
                          window.requestAnimationFrame(() => {
                            window.requestAnimationFrame(() => {
                              const el = guestMusicListRef.current?.querySelector(
                                `[data-song-id="${selectedSongId}"]`
                              );
                              el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                            });
                          });
                        }}
                      >
                        {activeSong?.title} ({activeSong?.artist})
                      </button>
                    </label>

                    <div className={styles.musicPickerMetaRight}>
                      <span className={styles.musicCountBadge}>
                        Hiển thị <strong>{filteredPlaylist.length}</strong> / {playlist.length} bài hát
                      </span>
                      {(musicCategory !== 'all' || musicSearch.trim() !== '' || musicSort !== 'default') && (
                        <button
                          type="button"
                          className={styles.resetFilterMiniBtn}
                          onClick={() => {
                            setMusicCategory('all');
                            setMusicSearch('');
                            setMusicSort('default');
                          }}
                        >
                          Đặt lại bộ lọc
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Preset Country & Genre Filter Pills */}
                  <div className={styles.catFilterPills} style={{ marginBottom: 6 }}>
                    {musicCategories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        className={`${styles.catPill} ${
                          musicCategory === cat.id ? styles.catPillActive : ''
                        }`}
                        onClick={() => setMusicCategory(cat.id)}
                      >
                        <span>{cat.label}</span>
                        <span className={styles.catPillCount}>{cat.count}</span>
                      </button>
                    ))}
                  </div>

                  {/* Search Input + Quick Sort Selector */}
                  <div className={styles.musicSearchSortRow}>
                    <div className={styles.searchInputWrap} style={{ flex: 1 }}>
                      <Search size={15} className={styles.searchIcon} />
                      <input
                        type="text"
                        className={styles.searchBarInput}
                        placeholder={`Tìm trong đủ ${playlist.length} bài hát (số #1–${playlist.length}, tên bài, ca sĩ, quốc gia, không dấu)...`}
                        value={musicSearch}
                        onChange={(e) => setMusicSearch(e.target.value)}
                      />
                      {musicSearch && (
                        <button
                          type="button"
                          className={styles.clearInputBtn}
                          onClick={() => setMusicSearch('')}
                          title="Xoá từ khoá"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>

                    <select
                      className={styles.musicSortSelect}
                      value={musicSort}
                      onChange={(e) => setMusicSort(e.target.value)}
                      aria-label="Sắp xếp danh sách nhạc"
                    >
                      <option value="default">Thứ tự #1 → #{playlist.length}</option>
                      <option value="title">Tên bài hát (A → Z)</option>
                      <option value="artist">Nghệ sĩ (A → Z)</option>
                    </select>
                  </div>

                  {/* Paginated 285-Track Grid (30 / 50 / 70 / 100 per page) */}
                  {filteredPlaylist.length === 0 ? (
                    <div className={styles.emptyPrompt}>
                      Không tìm thấy bài hát phù hợp. Hãy thử từ khoá khác hoặc bấm Đặt lại bộ lọc.
                    </div>
                  ) : (
                    <>
                      <div ref={guestMusicListRef} className={styles.compactMusicList}>
                        {pagedGuestMusicList.map((song, idx) => {
                          const isSel = selectedSongId === song.id;
                          const isPlay = previewSongId === song.id;
                          const num =
                            song.stt ||
                            playlist.indexOf(song) + 1 ||
                            (safeGuestMusicPage - 1) * guestMusicPageSize + idx + 1;
                          return (
                            <div
                              key={song.id}
                              data-song-id={song.id}
                              className={`${styles.compactSongItem} ${
                                isSel ? styles.compactSongItemActive : ''
                              } ${isPlay ? styles.compactSongItemPlaying : ''}`}
                              onClick={() => {
                                setSelectedSongId(song.id);
                                handleTogglePreview(null, song);
                              }}
                            >
                              <span className={styles.compactSongStt}>#{num}</span>
                              <div className={styles.compactSongMeta}>
                                <strong>{song.title}</strong>
                                <span>
                                  {song.artist} • {song.country}
                                </span>
                              </div>
                              <div className={styles.compactSongBtns}>
                                {isPlay && (
                                  <span className={styles.mobilePlayingPill}>🔊 Đang phát</span>
                                )}
                                <button
                                  type="button"
                                  className={`${styles.actionIconPill} ${styles.hidePlayBtnMobile} ${
                                    isPlay ? styles.actionIconPlaying : ''
                                  }`}
                                  title="Nghe thử"
                                  onClick={(e) => handleTogglePreview(e, song)}
                                >
                                  {isPlay ? <Pause size={13} /> : <Play size={13} />}
                                </button>
                                {isSel && <Check size={15} color="#0f5ec9" />}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <PaginationBar
                        totalItems={filteredPlaylist.length}
                        currentPage={safeGuestMusicPage}
                        pageSize={guestMusicPageSize}
                        onPageChange={(nextPage) => {
                          setGuestMusicPage(nextPage);
                          if (guestMusicListRef.current) {
                            guestMusicListRef.current.scrollTop = 0;
                          }
                        }}
                        onPageSizeChange={(sz) => {
                          setGuestMusicPageSize(sz);
                          setGuestMusicPage(1);
                          if (guestMusicListRef.current) {
                            guestMusicListRef.current.scrollTop = 0;
                          }
                        }}
                        unitLabel="bài hát"
                      />
                    </>
                  )}
                </div>
              </div>

              {/* Side-Dedicated Created Invitations Table */}
              <div className={styles.panelCard}>
                <div className={styles.tableHeaderBar}>
                  <div>
                    <h3 className={styles.panelTitle} style={{ marginBottom: 2 }}>
                      {guestCardSide === 'groom'
                        ? `🤵 Danh sách thiệp Khách Chú rể đã tạo (${filteredInvitations.length})`
                        : `👰 Danh sách thiệp Khách Cô dâu đã tạo (${filteredInvitations.length})`}
                    </h3>
                    <p className={styles.panelHint}>
                      Chỉ hiển thị riêng khách mời bên {guestCardSide === 'groom' ? 'Nhà Trai (24.01.2027)' : 'Nhà Gái (17.01.2027)'}.
                    </p>
                  </div>

                  <div className={styles.tableHeaderControls}>
                    <button
                      type="button"
                      className={styles.btnOutline}
                      disabled={syncing}
                      onClick={() => {
                        setSyncing(true);
                        void Promise.all([syncInvitations(true), syncRsvpConfirmations()])
                          .then(() => showToast('✓ Đã cập nhật danh sách thiệp mời và trạng thái xác nhận!'))
                          .catch(() => showToast('Chưa thể làm mới danh sách thiệp. Vui lòng thử lại.'))
                          .finally(() => setSyncing(false));
                      }}
                    >
                      <RefreshCw size={14} />
                      <span>Làm mới</span>
                    </button>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      disabled={filteredInvitations.length === 0}
                      onClick={() =>
                        downloadExcelFile(
                          guestCardSide === 'groom'
                            ? 'danh-sach-thiep-khach-chu-re.xlsx'
                            : 'danh-sach-thiep-khach-co-dau.xlsx',
                          [
                            'STT',
                            'Tên khách mời',
                            'Trạng thái',
                            'Lượt xem',
                            'Người mời',
                            'Ngôn ngữ',
                            'Nhạc nền',
                            'Thời gian tạo',
                            'Link thiệp',
                          ],
                          filteredInvitations.map((x, idx) => [
                            idx + 1,
                            x.guestName,
                            invitationStatusLabels[invitationStatuses.get(x.id)] || '',
                            x.viewCount ?? '—',
                            localizeInviterName(x.inviter, x.lang || 'vi', settings),
                            x.langLabel || x.lang,
                            `${x.songTitle || ''} - ${x.songArtist || ''}`,
                            formatAdminDateTime(x),
                            x.url,
                          ]),
                          guestCardSide === 'groom' ? 'Thiep Chu Re' : 'Thiep Co Dau'
                        )
                      }
                    >
                      <FileSpreadsheet size={14} />
                      <span>Xuất Excel ({guestCardSide === 'groom' ? 'Chú rể' : 'Cô dâu'})</span>
                    </button>

                    {sideInvitations.length > 0 && (
                      <button
                        type="button"
                        className={styles.btnGhostDanger}
                        disabled={invDeletePending || selectedInvIds.size === 0}
                        title={
                          selectedInvIds.size === 0
                            ? 'Chọn 1 hoặc nhiều thiệp để xóa'
                            : selectedInvIds.size === 1
                              ? 'Xóa 1 thiệp đã chọn'
                              : `Xóa cùng lúc ${selectedInvIds.size} thiệp đã chọn`
                        }
                        onClick={() => {
                          const ids = Array.from(selectedInvIds);
                          if (ids.length === 1) {
                            const matched = sideInvitations.find((inv) => inv.id === ids[0]);
                            requestInvitationDelete({ ids, guestName: matched?.guestName || '' });
                          } else {
                            requestInvitationDelete({ ids });
                          }
                        }}
                      >
                        <Trash2 size={14} />
                        <span>
                          {invDeletePending
                            ? 'Đang xóa…'
                            : selectedInvIds.size > 0
                              ? `Xóa (${selectedInvIds.size})`
                              : 'Xóa'}
                        </span>
                      </button>
                    )}

                    {selectedInvIds.size > 0 && (
                      <button
                        type="button"
                        className={styles.btnOutline}
                        disabled={invDeletePending}
                        onClick={() => setInvSelection(null)}
                      >
                        <span>Bỏ chọn</span>
                      </button>
                    )}

                    {isSuperAdmin && sideInvitations.length > 0 && (
                      <button
                        type="button"
                        className={styles.btnGhostDanger}
                        disabled={invDeletePending}
                        onClick={() => requestInvitationDelete({ clearAll: true })}
                      >
                        <Trash2 size={14} />
                        <span>Xoá toàn bộ danh sách</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className={styles.invSearchFilterRow}>
                  <div className={styles.searchInputWrap}>
                    <Search size={15} className={styles.searchIcon} />
                    <input
                      type="text"
                      className={styles.searchBarInput}
                      placeholder="Tìm khách mời theo tên, người mời hoặc tên bài hát..."
                      value={invSearch}
                      onChange={(e) => {
                        setInvSearch(e.target.value);
                        setInvPage(1);
                      }}
                    />
                    {invSearch && (
                      <button
                        type="button"
                        className={styles.clearInputBtn}
                        title="Xoá từ khoá"
                        onClick={() => {
                          setInvSearch('');
                          setInvPage(1);
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  <select
                    className={`${styles.invFilterSelect} ${styles.invStatusSelect}`}
                    value={invStatusFilter}
                    aria-label="Lọc theo trạng thái"
                    onChange={(e) => {
                      setInvStatusFilter(e.target.value);
                      setInvPage(1);
                    }}
                  >
                    <option value="all">Trạng thái: Tất cả</option>
                    <option value="confirmed">Đã xác nhận</option>
                    <option value="declined">Không tham dự</option>
                    <option value="unconfirmed">Chưa xác nhận</option>
                  </select>

                  <select
                    className={styles.invFilterSelect}
                    value={invInviterFilter}
                    aria-label="Lọc theo người mời"
                    onChange={(e) => {
                      setInvInviterFilter(e.target.value);
                      setInvPage(1);
                    }}
                  >
                    <option value="all">Người mời: Tất cả ({sideInvitations.length})</option>
                    {inviterFilterOptions.map((opt) => (
                      <option key={opt.label} value={opt.label}>
                        {opt.label} ({opt.count})
                      </option>
                    ))}
                  </select>
                </div>

                {pagedInvitations.length > 0 && (
                  <label className={styles.invSelectPageMobile}>
                    <InvitationPageCheckbox {...pageSelectionProps} />
                    Chọn cả trang này
                  </label>
                )}

                {pagedInvitations.length === 0 ? (
                  <div className={styles.emptyPrompt}>
                    {sideInvitations.length > 0
                      ? 'Không tìm thấy thiệp mời phù hợp với bộ lọc đang chọn.'
                      : 'Chưa có thiệp mời nào trong danh sách.'}
                  </div>
                ) : (
                  <>
                    <div className={styles.tableWrap}>
                      <table className={styles.dataTable}>
                        <thead>
                          <tr>
                            <th scope="col" className={styles.invSelectionCell}>
                              <InvitationPageCheckbox {...pageSelectionProps} />
                            </th>
                            <th style={{ width: 52 }}>STT</th>
                            <th>Khách mời</th>
                            <th>Trạng thái</th>
                            <th style={{ width: 92 }}>Lượt xem</th>
                            <th>Người mời</th>
                            <th>Ngôn ngữ</th>
                            <th>Nhạc nền</th>
                            <th>Tạo lúc</th>
                            <th style={{ width: 184 }}>Thao tác</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pagedInvitations.map((item, idx) => {
                            const rowNum = (safeInvPage - 1) * invPageSize + idx + 1;
                            const status = invitationStatuses.get(item.id);
                            const isSelected = selectedInvIds.has(item.id);
                            return (
                              <tr
                                key={item.id}
                                className={styles.invSelectableRow}
                                data-selected={isSelected || undefined}
                                onClick={(event) => {
                                  if (invDeletePending || event.target.closest('a, button, input')) return;
                                  const selection = window.getSelection();
                                  if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) {
                                    return;
                                  }
                                  changeInvitationSelection([item.id], !isSelected);
                                }}
                              >
                                <td data-label="Chọn" className={styles.invSelectionCell}>
                                  <input
                                    type="checkbox"
                                    className={styles.invSelectionCheckbox}
                                    aria-label={`Chọn thiệp của ${item.guestName}`}
                                    checked={isSelected}
                                    disabled={invDeletePending}
                                    onChange={(event) => changeInvitationSelection([item.id], event.target.checked)}
                                  />
                                </td>
                                <td data-label="STT">{rowNum}</td>
                                <td data-label="Khách mời">
                                  <strong>{item.guestName}</strong>
                                  {item.syncedToDb === false && (
                                    <span style={{ marginLeft: 6, fontSize: '0.68rem', color: '#b45309', fontWeight: 600 }}>
                                      (Chờ đồng bộ)
                                    </span>
                                  )}
                                </td>
                                <td data-label="Trạng thái" className={styles.invStatusCell}>
                                  {status && (
                                    <span className={status === 'declined' ? styles.statusDeclinedPill : styles.statusActivePill}>
                                      {invitationStatusLabels[status]}
                                    </span>
                                  )}
                                </td>
                                <td data-label="Lượt xem">
                                  <span
                                    className={styles.monoBadge}
                                    title={
                                      item.viewCount == null
                                        ? 'Chưa có dữ liệu lượt xem. Kiểm tra cấu hình theo dõi trên Neon.'
                                        : item.lastViewedAt
                                          ? `Xem gần nhất: ${formatAdminDateTime(item.lastViewedAt)}`
                                          : status
                                            ? 'Đã có phản hồi nhưng chưa ghi nhận lượt mở thiệp riêng.'
                                            : 'Chưa ghi nhận lượt mở thiệp riêng.'
                                    }
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                                  >
                                    <Eye size={12} />
                                    <span>{item.viewCount ?? '—'}</span>
                                  </span>
                                </td>
                                <td data-label="Người mời">
                                  {localizeInviterName(item.inviter, item.lang || 'vi', settings)}
                                </td>
                                <td data-label="Ngôn ngữ">
                                  <span className={styles.langBadge}>
                                    <Globe size={12} />
                                    {item.langFlag || '🇻🇳'} {(item.lang || 'vi').toUpperCase()}
                                  </span>
                                </td>
                                <td data-label="Nhạc nền">
                                  <span className={styles.songTruncate}>{item.songTitle}</span>
                                </td>
                                <td data-label="Tạo lúc">{formatAdminDateTime(item)}</td>
                                <td data-label="Thao tác">
                                  <div className={styles.rowActions}>
                                    <button
                                      type="button"
                                      className={styles.tableIconBtn}
                                      title="Sao chép lại link"
                                      onClick={() =>
                                        handleReCopyExistingLink(item.url, item.guestName)
                                      }
                                    >
                                      <Copy size={14} />
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.tableIconBtn}
                                      title="Tải thiệp QR dập nổi HH"
                                      onClick={() => void handleDownloadRowQrCard(item)}
                                    >
                                      <Download size={14} />
                                    </button>
                                    <a
                                      href={item.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={styles.tableIconBtn}
                                      title="Mở xem thiệp"
                                    >
                                      <ExternalLink size={14} />
                                    </a>
                                    <button
                                      type="button"
                                      className={styles.tableIconBtn}
                                      title="Sửa thông tin thiệp"
                                      aria-label={`Sửa thông tin thiệp của ${item.guestName}`}
                                      disabled={invDeletePending}
                                      onClick={() => setInvAction({
                                        type: 'edit',
                                        invitation: item,
                                        side: guestCardSide,
                                        title: 'Sửa thông tin thiệp',
                                        confirmLabel: 'Lưu thay đổi',
                                      })}
                                    >
                                      <PenLine size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <PaginationBar
                      totalItems={filteredInvitations.length}
                      currentPage={safeInvPage}
                      pageSize={invPageSize}
                      onPageChange={setInvPage}
                      onPageSizeChange={(sz) => {
                        setInvPageSize(sz);
                        setInvPage(1);
                      }}
                      unitLabel="thiệp"
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════
              6. XÁC NHẬN THAM DỰ (RSVP)
              ═══════════════════════════════════════════════════ */}
          {activeTab === 'rsvp' && (
            <div className={styles.sectionStack}>
              {/* Dedicated Attending Headcount Row (by Guest Group: Total, Bride, Groom, Mutual) */}
              <div className={styles.kpiGrid}>
                <div className={`${styles.kpiCard} ${styles.kpiWaveBlue}`}>
                  <div className={styles.kpiIconBox}>
                    <Users size={19} />
                  </div>
                  <div className={styles.kpiMeta}>
                    <span className={styles.kpiLabel}>Tổng số lượng khách tham dự</span>
                    <strong className={styles.kpiValue}>
                      {totalAttendingPeople}{' '}
                      <span className={styles.kpiUnit}>người</span>
                    </strong>
                  </div>
                </div>

                <div className={`${styles.kpiCard} ${styles.kpiWaveMint}`}>
                  <div className={styles.kpiIconBox}>
                    <Users size={19} />
                  </div>
                  <div className={styles.kpiMeta}>
                    <span className={styles.kpiLabel}>
                      Số lượng khách tham dự - {rsvpGroupMeta.brideLabel}
                    </span>
                    <strong className={styles.kpiValue}>
                      {brideAttendingPeople}{' '}
                      <span className={styles.kpiUnit}>người</span>
                    </strong>
                  </div>
                </div>

                <div className={`${styles.kpiCard} ${styles.kpiWaveCyan}`}>
                  <div className={styles.kpiIconBox}>
                    <Users size={19} />
                  </div>
                  <div className={styles.kpiMeta}>
                    <span className={styles.kpiLabel}>
                      Số lượng khách tham dự - {rsvpGroupMeta.groomLabel}
                    </span>
                    <strong className={styles.kpiValue}>
                      {groomAttendingPeople}{' '}
                      <span className={styles.kpiUnit}>người</span>
                    </strong>
                  </div>
                </div>

                <div className={`${styles.kpiCard} ${styles.kpiWaveBlue}`}>
                  <div className={styles.kpiIconBox}>
                    <Users size={19} />
                  </div>
                  <div className={styles.kpiMeta}>
                    <span className={styles.kpiLabel}>Số lượng khách chung</span>
                    <strong className={styles.kpiValue}>
                      {mutualAttendingPeople}{' '}
                      <span className={styles.kpiUnit}>người</span>
                    </strong>
                  </div>
                </div>
              </div>

              <div className={styles.panelCard}>
                <div className={`${styles.tableHeaderBar} ${styles.rsvpHeaderBar}`}>
                  <div className={styles.rsvpHeaderSummary}>
                    <h3 className={styles.panelTitle} style={{ marginBottom: 4 }}>
                      Danh sách khách xác nhận tham dự ({filteredRsvps.length})
                    </h3>
                    <div className={styles.rsvpMealSummaryStack}>
                      <p className={styles.panelHint} style={{ color: '#000', margin: 0 }}>
                        Số khách không tham dự:{' '}
                        <strong style={{ color: '#dc2626' }}>{declinedRsvpCount} người</strong>
                      </p>
                      <p className={styles.panelHint} style={{ color: '#000', margin: 0 }}>
                        Số người chọn món mặn:{' '}
                        <strong style={{ color: '#1d4ed8' }}>{savoryMealPeople} người</strong>
                      </p>
                      <p className={styles.panelHint} style={{ color: '#000', margin: 0 }}>
                        Số người chọn món chay:{' '}
                        <strong style={{ color: '#15803d' }}>{vegetarianMealPeople} người</strong>
                      </p>
                    </div>
                  </div>

                  <div className={`${styles.tableHeaderControls} ${styles.rsvpHeaderControls}`}>
                    <div className={styles.segmentedTabs}>
                      <button
                        type="button"
                        className={rsvpFilter === 'all' ? styles.segActive : ''}
                        onClick={() => {
                          setRsvpFilter('all');
                          setRsvpPage(1);
                        }}
                      >
                        Tất cả ({rsvps.length})
                      </button>
                      <button
                        type="button"
                        className={rsvpFilter === 'bride' ? styles.segActive : ''}
                        onClick={() => {
                          setRsvpFilter('bride');
                          setRsvpPage(1);
                        }}
                      >
                        👰 {rsvpGroupMeta.brideLabel} ({brideRsvpCount})
                      </button>
                      <button
                        type="button"
                        className={rsvpFilter === 'groom' ? styles.segActive : ''}
                        onClick={() => {
                          setRsvpFilter('groom');
                          setRsvpPage(1);
                        }}
                      >
                        🤵 {rsvpGroupMeta.groomLabel} ({groomRsvpCount})
                      </button>
                      <button
                        type="button"
                        className={rsvpFilter === 'mutual' ? styles.segActive : ''}
                        onClick={() => {
                          setRsvpFilter('mutual');
                          setRsvpPage(1);
                        }}
                      >
                        🤝 {rsvpGroupMeta.mutualLabel} ({mutualRsvpCount})
                      </button>
                      {rsvpGroupMeta.customGroups.map((cg) => {
                        const cgCount = rsvps.filter(
                          (x) => resolveRsvpGuestGroup(x, rsvpOptionSources) === cg.id
                        ).length;
                        return (
                          <button
                            key={cg.id}
                            type="button"
                            className={rsvpFilter === cg.id ? styles.segActive : ''}
                            onClick={() => {
                              setRsvpFilter(cg.id);
                              setRsvpPage(1);
                            }}
                          >
                            {cg.label} ({cgCount})
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      disabled={rsvpAction}
                      onClick={() => handleRsvpAction(syncRsvpConfirmations, '✓ Đã làm mới danh sách xác nhận tham dự!')}
                    >
                      <RefreshCw size={14} />
                      <span>Làm mới</span>
                    </button>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      disabled={filteredRsvps.length === 0}
                      onClick={() => {
                        const excelFilename =
                          rsvpFilter === 'bride'
                            ? 'xac-nhan-tham-du-co-dau.xlsx'
                            : rsvpFilter === 'groom'
                              ? 'xac-nhan-tham-du-chu-re.xlsx'
                              : rsvpFilter === 'mutual'
                                ? 'xac-nhan-tham-du-nhom-chung.xlsx'
                                : 'danh-sach-xac-nhan-tham-du-tat-ca.xlsx';
                        downloadExcelFile(
                          excelFilename,
                          [
                            'STT',
                            'Họ và tên khách',
                            'Thiệp xác nhận',
                            'Khách của',
                            'Số người tham dự',
                            'Phần đồ ăn',
                            'Ghi chú phần ăn',
                            'Trạng thái',
                            'Lời chúc',
                            'Thời gian xác nhận',
                          ],
                          filteredRsvps.map((r, idx) => [
                            idx + 1,
                            r.fullName,
                            r.invitationType === 'groom'
                              ? 'Nhà Trai (24/01/2027)'
                              : 'Nhà Gái (17/01/2027)',
                            formatRsvpDisplaySide(r),
                            formatRsvpCount(r),
                            formatRsvpMeal(r, rsvpMealLabelLookup),
                            r.attendance === false ? '' : (r.mealNote || ''),
                            r.attendance === false ? 'Không tham dự' : 'Xác nhận tham dự',
                            r.message,
                            formatAdminDateTime(r),
                          ]),
                          'Xac Nhan Tham Du'
                        );
                      }}
                    >
                      <FileSpreadsheet size={14} />
                      <span>
                        {rsvpFilter === 'bride'
                          ? `Xuất Excel (${rsvpGroupMeta.brideLabel})`
                          : rsvpFilter === 'groom'
                            ? `Xuất Excel (${rsvpGroupMeta.groomLabel})`
                            : rsvpFilter === 'mutual'
                              ? `Xuất Excel (${rsvpGroupMeta.mutualLabel})`
                              : rsvpFilter === 'all'
                                ? 'Xuất Excel (Tất cả)'
                                : `Xuất Excel (${
                                    rsvpGroupMeta.customGroups.find((g) => g.id === rsvpFilter)?.label ||
                                    'Nhóm chọn'
                                  })`}
                      </span>
                    </button>

                    {isSuperAdmin && filteredRsvps.length > 0 && (
                      <button
                        type="button"
                        className={`${styles.btnGhostDanger} ${styles.rsvpClearIconBtn}`}
                        disabled={rsvpAction}
                        title={
                          rsvpFilter === 'all' && !rsvpSearch.trim()
                            ? 'Xoá toàn bộ danh sách xác nhận'
                            : `Xoá mục đang lọc (${filteredRsvps.length})`
                        }
                        aria-label={
                          rsvpFilter === 'all' && !rsvpSearch.trim()
                            ? 'Xoá toàn bộ danh sách xác nhận'
                            : `Xoá mục đang lọc (${filteredRsvps.length})`
                        }
                        onClick={() => {
                          const isClearingAll =
                            rsvpFilter === 'all' && rsvpSearch.trim() === '';
                          const targetIds = isClearingAll
                            ? null
                            : filteredRsvps.map((row) => row.id).filter(Boolean);
                          openPinDeleteDialog({
                            title: 'Xác nhận xóa lời chúc & xác nhận tham dự',
                            description: isClearingAll
                              ? `Bạn có chắc chắn muốn xóa toàn bộ ${rsvps.length} lượt xác nhận & lời chúc không? Nhập mật mã Admin cấp cao để xác nhận.`
                              : `Bạn có chắc chắn muốn xóa ${filteredRsvps.length} lượt xác nhận & lời chúc đang lọc không? Nhập mật mã Admin cấp cao để xác nhận.`,
                            confirmLabel: 'Xác nhận xóa',
                            onConfirm: async (verifiedPin) => {
                              try {
                                await clearRsvpConfirmations('', verifiedPin, targetIds);
                                showToast(
                                  isClearingAll
                                    ? '✓ Đã xóa toàn bộ danh sách xác nhận & lời chúc!'
                                    : `✓ Đã xóa ${filteredRsvps.length} lượt xác nhận & lời chúc đã lọc!`
                                );
                              } catch (err) {
                                showToast(
                                  err?.response?.data?.message ||
                                    'Chưa thể xóa danh sách lời chúc. Vui lòng thử lại.'
                                );
                              }
                            },
                          });
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                <div className={styles.searchInputWrap} style={{ marginBottom: 12 }}>
                  <Search size={15} className={styles.searchIcon} />
                  <input
                    type="text"
                    className={styles.searchBarInput}
                    placeholder="Tìm khách xác nhận theo họ tên, bên khách hoặc lời chúc..."
                    value={rsvpSearch}
                    onChange={(e) => {
                      setRsvpSearch(e.target.value);
                      setRsvpPage(1);
                    }}
                  />
                </div>

                {pagedRsvps.length === 0 ? (
                  <div className={styles.emptyPrompt}>
                    Chưa có lượt xác nhận tham dự nào trên website.
                  </div>
                ) : (
                  <>
                    <div className={styles.tableWrap}>
                      <table className={`${styles.dataTable} ${styles.rsvpTable}`}>
                        <thead>
                          <tr>
                            <th style={{ width: 38 }}>#</th>
                            <th className={styles.rsvpNameCol}>Họ và tên khách mời</th>
                            <th className={styles.rsvpNowrapCol}>Thiệp xác nhận</th>
                            <th className={styles.rsvpNowrapCol}>Khách của</th>
                            <th className={styles.rsvpNowrapCol}>Số người</th>
                            <th className={styles.rsvpNowrapCol}>Phần đồ ăn</th>
                            <th className={styles.rsvpNowrapCol}>Trạng thái</th>
                            <th className={styles.rsvpMessageCol}>Lời chúc</th>
                            <th className={styles.rsvpNowrapCol}>Thời gian</th>
                            {isSuperAdmin && <th className={styles.rsvpActionCol}>Xóa</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {pagedRsvps.map((r, idx) => {
                            const rowNum = (safeRsvpPage - 1) * rsvpPageSize + idx + 1;
                            const guestCountNum = r.attendance === false ? 0 : Number(r.guestCount) || 1;
                            const isLargeGroup = guestCountNum >= 4;
                            return (
                              <tr
                                key={r.id || rowNum}
                                className={isLargeGroup ? styles.rsvpRowManyGuests : undefined}
                                data-count={guestCountNum >= 6 ? 6 : guestCountNum}
                              >
                                <td data-label="#">{rowNum}</td>
                                <td data-label="Họ và tên" className={styles.rsvpNameCol}>
                                  <strong>{r.fullName}</strong>
                                </td>
                                <td data-label="Thiệp" className={styles.rsvpNowrapCol}>
                                  <span
                                    className={
                                      r.invitationType === 'groom'
                                        ? styles.sideBadgeGroom
                                        : styles.sideBadgeBride
                                    }
                                  >
                                    {r.invitationType === 'groom'
                                      ? '🤵 Nhà Trai (24.01)'
                                      : '👰 Nhà Gái (17.01)'}
                                  </span>
                                </td>
                                <td data-label="Khách của" className={styles.rsvpNowrapCol}>
                                  {formatRsvpDisplaySide(r)}
                                </td>
                                <td data-label="Số người" className={styles.rsvpNowrapCol}>
                                  {r.attendance === false ? '—' : (
                                    <span className={isLargeGroup ? styles.guestCountPlusBadge : styles.monoBadge}>
                                      {formatRsvpCount(r)}
                                    </span>
                                  )}
                                </td>
                                <td data-label="Phần đồ ăn" className={styles.rsvpNowrapCol}>
                                  {(() => {
                                    if (r.attendance === false) return '—';
                                    const counts = resolveRsvpMealCounts(r, rsvpMealLabelLookup);
                                    const mealText = resolveSavedRsvpMealText(r, rsvpMealLabelLookup);
                                    const hasNote = Boolean(String(r.mealNote || '').trim());
                                    const hasUnreadNote = hasNote && !r.mealNoteReviewed;
                                    return (
                                      <div className={styles.mealCellWrap}>
                                        {counts.isSplit ? (
                                          <span className={styles.mealSplitGroup}>
                                            <span className={styles.mealSavoryBadge}>
                                              {counts.savory} Mặn
                                            </span>
                                            <span className={styles.mealVegBadge}>
                                              {counts.vegetarian} Chay
                                            </span>
                                          </span>
                                        ) : counts.isUnknown ? (
                                          <span className={styles.mealUnknownText}>- chưa biết</span>
                                        ) : counts.vegetarian > 0 ? (
                                          <span className={styles.mealVegBadge}>
                                            {mealText && r.mealPreferenceId !== 'mixed'
                                              ? mealText
                                              : 'Món chay'}
                                          </span>
                                        ) : (
                                          <span className={styles.mealSavoryBadge}>
                                            {mealText && r.mealPreferenceId !== 'mixed'
                                              ? mealText
                                              : 'Món mặn'}
                                          </span>
                                        )}

                                        <button
                                          type="button"
                                          className={`${styles.mealAdjustBtn} ${
                                            hasUnreadNote ? styles.mealAdjustBtnHasNote : ''
                                          }`}
                                          title={
                                            hasNote
                                              ? `Ghi chú phần ăn: ${r.mealNote} (Bấm để xem & điều chỉnh)`
                                              : 'Điều chỉnh số phần ăn Mặn / Chay'
                                          }
                                          aria-label={
                                            hasNote
                                              ? `Xem ghi chú và điều chỉnh phần đồ ăn của ${r.fullName}`
                                              : `Điều chỉnh phần đồ ăn của ${r.fullName}`
                                          }
                                          onClick={() => openMealEditModal(r)}
                                        >
                                          <PenLine size={12} />
                                          {hasUnreadNote && (
                                            <span
                                              className={styles.mealNoteCountBadge}
                                              aria-hidden="true"
                                            >
                                              1
                                            </span>
                                          )}
                                        </button>
                                      </div>
                                    );
                                  })()}
                                </td>
                                <td data-label="Trạng thái" className={styles.rsvpNowrapCol}>
                                  <span className={r.attendance === false ? styles.statusDeclinedPill : styles.statusActivePill}>
                                    {r.attendance === false ? 'Không tham dự' : 'Xác nhận tham dự'}
                                  </span>
                                </td>
                                <td data-label="Lời chúc" className={styles.rsvpMessageCol}>
                                  {r.message || '—'}
                                </td>
                                <td data-label="Thời gian" className={styles.rsvpNowrapCol}>
                                  {formatAdminDateTime(r)}
                                </td>
                                {isSuperAdmin && (
                                  <td data-label="Xóa" className={styles.rsvpActionCol}>
                                    <button
                                      type="button"
                                      className={`${styles.tableIconBtn} ${styles.tableIconDanger}`}
                                      title="Xóa lời chúc & xác nhận này"
                                      onClick={() =>
                                        openPinDeleteDialog({
                                          title: 'Xác nhận xóa lời chúc',
                                          description: `Bạn có chắc chắn muốn xóa lời chúc và xác nhận tham dự của "${r.fullName}" không? Nhập mật mã Admin cấp cao để xác nhận.`,
                                          confirmLabel: 'Xác nhận xóa',
                                          onConfirm: async (verifiedPin) => {
                                            try {
                                              await deleteRsvpConfirmation(r.id, verifiedPin);
                                              showToast(`✓ Đã xóa lời chúc của ${r.fullName}!`);
                                            } catch (err) {
                                              showToast(
                                                err?.response?.data?.message ||
                                                  'Chưa thể xóa lời chúc. Vui lòng thử lại.'
                                              );
                                            }
                                          },
                                        })
                                      }
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <PaginationBar
                      totalItems={filteredRsvps.length}
                      currentPage={safeRsvpPage}
                      pageSize={rsvpPageSize}
                      onPageChange={setRsvpPage}
                      onPageSizeChange={(sz) => {
                        setRsvpPageSize(sz);
                        setRsvpPage(1);
                      }}
                      unitLabel="lượt xác nhận"
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════
              7. QUẢN TRỊ CẤP CAO (SECTION VISIBILITY & ADMIN ACCOUNTS)
              ═══════════════════════════════════════════════════ */}
          {activeTab === 'super-admin' && isSuperAdmin && (
            <div className={styles.sectionStack}>
              {/* Panel 1: Show / Hide Wedding Invitation Sections */}
              <div className={styles.panelCard}>
                <div className={styles.tableHeaderBar}>
                  <div>
                    <h3 className={styles.panelTitle} style={{ marginBottom: 2 }}>
                      <LayoutGrid
                        size={16}
                        style={{ verticalAlign: '-2px', marginRight: 6, color: '#0f4c81' }}
                      />
                      Ẩn / Hiển thị giao diện từng Section trên thiệp cưới
                    </h3>
                    <p className={styles.panelHint}>
                      Chọn ẩn hoặc hiển thị độc lập các phần giao diện trên Thiệp Cô dâu và Thiệp Chú rể. Thay đổi có hiệu lực ngay sau khi bấm Lưu.
                    </p>
                  </div>

                  <div className={styles.tableHeaderControls}>
                    <div className={styles.segmentedTabs}>
                      <button
                        type="button"
                        className={visibilitySide === 'bride' ? styles.segActive : ''}
                        onClick={() => setVisibilitySide('bride')}
                      >
                        👰 Thiệp Cô dâu (/)
                      </button>
                      <button
                        type="button"
                        className={visibilitySide === 'groom' ? styles.segActive : ''}
                        onClick={() => setVisibilitySide('groom')}
                      >
                        🤵 Thiệp Chú rể (/chu-re)
                      </button>
                    </div>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      onClick={() => showAllSectionsForSide(visibilitySide)}
                    >
                      <Eye size={14} />
                      <span>Hiện tất cả</span>
                    </button>

                    <button
                      type="button"
                      className={styles.btnOutline}
                      onClick={() => copySectionVisibilityToOtherSide(visibilitySide)}
                    >
                      <Copy size={14} />
                      <span>
                        Áp dụng sang {visibilitySide === 'bride' ? 'Thiệp Chú rể' : 'Thiệp Cô dâu'}
                      </span>
                    </button>

                    <button
                      type="button"
                      className={styles.btnPrimary}
                      disabled={savingSettings}
                      onClick={() => handleSaveSettings('hiển thị giao diện Section')}
                    >
                      <Save size={14} />
                      <span>Lưu hiển thị Section</span>
                    </button>
                  </div>
                </div>

                {(() => {
                  const activeVis = resolveSectionVisibility(
                    draft?.[visibilitySide]?.sectionVisibility
                  );
                  return (
                    <div className={styles.superSectionGrid}>
                      {SUPER_ADMIN_SECTION_OPTIONS.map((sec) => {
                        const isVisible = activeVis[sec.key] !== false;
                        return (
                          <div
                            key={sec.key}
                            className={`${styles.sectionToggleCard} ${
                              !isVisible ? styles.sectionToggleCardHidden : ''
                            }`}
                          >
                            <div className={styles.sectionToggleInfo}>
                              <div className={styles.sectionToggleTitleRow}>
                                <strong>{sec.title}</strong>
                              </div>
                              <span className={styles.sectionToggleDesc}>{sec.desc}</span>
                            </div>

                            <button
                              type="button"
                              className={`${styles.sectionVisBtn} ${
                                isVisible ? styles.sectionVisBtnOn : styles.sectionVisBtnOff
                              }`}
                              onClick={() =>
                                toggleSectionVisibilityField(visibilitySide, sec.key)
                              }
                            >
                              {isVisible ? <Eye size={14} /> : <EyeOff size={14} />}
                              <span>{isVisible ? 'Đang hiển thị' : 'Đang ẩn'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Panel 2: Subordinate Admin Accounts Management */}
              <div className={styles.panelCard}>
                <div className={styles.tableHeaderBar}>
                  <div>
                    <h3 className={styles.panelTitle} style={{ marginBottom: 2 }}>
                      <ShieldCheck
                        size={16}
                        style={{ verticalAlign: '-2px', marginRight: 6, color: '#d97706' }}
                      />
                      Quản lý tài khoản Admin dưới quyền ({adminAccounts.length})
                    </h3>
                    <p className={styles.panelHint}>
                      Tạo nhiều tài khoản Admin với mật mã riêng, đổi mật mã đăng nhập hoặc khóa quyền truy cập bất kỳ tài khoản Admin dưới quyền nào.
                    </p>
                  </div>

                  <div className={styles.tableHeaderControls}>
                    <button
                      type="button"
                      className={styles.btnOutline}
                      disabled={loadingAccounts}
                      onClick={() => void fetchAdminAccounts()}
                    >
                      <RefreshCw size={14} />
                      <span>Làm mới</span>
                    </button>
                  </div>
                </div>

                {/* Create Subordinate Admin Form */}
                <form className={styles.createAdminGrid} onSubmit={handleCreateSubAdmin}>
                  <div className={styles.fieldGroup}>
                    <label>Tên hiển thị tài khoản Admin</label>
                    <input
                      type="text"
                      className={styles.textInput}
                      maxLength={60}
                      placeholder="Ví dụ: Admin, Admin Nhà Gái, Admin 2..."
                      value={newAdminName}
                      onChange={(e) => setNewAdminName(e.target.value)}
                    />
                  </div>

                  <div className={styles.fieldGroup}>
                    <label>Mật mã đăng nhập (1–32 chữ số) *</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type={showNewAdminPin ? 'text' : 'password'}
                        inputMode="numeric"
                        autoComplete="new-password"
                        maxLength={32}
                        className={styles.textInput}
                        placeholder="Nhập mật mã số riêng cho tài khoản này..."
                        value={newAdminPin}
                        onChange={(e) =>
                          setNewAdminPin(e.target.value.replace(/[^0-9]/g, ''))
                        }
                        required
                      />
                      <button
                        type="button"
                        className={styles.btnOutline}
                        title={showNewAdminPin ? 'Ẩn mật mã' : 'Hiện mật mã'}
                        onClick={() => setShowNewAdminPin((v) => !v)}
                      >
                        {showNewAdminPin ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className={styles.btnPrimary}
                    disabled={creatingAccount || !newAdminPin.trim()}
                  >
                    <UserPlus size={14} />
                    <span>{creatingAccount ? 'Đang tạo…' : 'Tạo tài khoản Admin'}</span>
                  </button>
                </form>

                {/* Accounts List */}
                {loadingAccounts && adminAccounts.length === 0 ? (
                  <div className={styles.emptyPrompt}>Đang tải danh sách tài khoản Admin…</div>
                ) : adminAccounts.length === 0 ? (
                  <div className={styles.emptyPrompt}>Chưa có tài khoản Admin nào.</div>
                ) : (
                  <div className={styles.accountList}>
                    {adminAccounts.map((acc) => {
                      const isSuperRow = acc.role === 'super_admin';
                      const isEditing = editingAccountId === acc.id;
                      const isBusy = busyAccountId === acc.id;
                      return (
                        <div
                          key={acc.id}
                          className={`${styles.accountCard} ${
                            isSuperRow
                              ? styles.accountCardSuper
                              : acc.isLocked
                                ? styles.accountCardLocked
                                : ''
                          }`}
                        >
                          <div className={styles.accountCardTop}>
                            <div className={styles.accountIdentity}>
                              <div
                                className={`${styles.accountAvatar} ${
                                  isSuperRow ? styles.adminAvatarSuper : ''
                                }`}
                              >
                                {extractProfileInitials(
                                  acc.displayName,
                                  isSuperRow ? 'HH' : 'AD'
                                )}
                              </div>
                              <div className={styles.accountNameBlock}>
                                <div className={styles.accountNameRow}>
                                  <strong>{acc.displayName}</strong>
                                  {isSuperRow ? (
                                    <span className={styles.superRoleTag}>
                                      <Crown size={11} />
                                      Admin cấp cao
                                    </span>
                                  ) : (
                                    <span className={styles.normalRoleTag}>Admin</span>
                                  )}
                                  {acc.isLocked ? (
                                    <span className={styles.statusLockedPill}>
                                      <Ban size={11} />
                                      Đã khóa truy cập
                                    </span>
                                  ) : (
                                    <span className={styles.statusActivePill}>
                                      <CheckCircle2 size={11} />
                                      Đang hoạt động
                                    </span>
                                  )}
                                </div>
                                <span className={styles.accountMetaLine}>
                                  Mã tài khoản: <code>{acc.id}</code> • Phiên đang mở:{' '}
                                  <strong>{acc.activeSessionsCount || 0}</strong>
                                  {acc.updatedAt
                                    ? ` • Cập nhật: ${formatAdminDateTime(acc.updatedAt)}`
                                    : ''}
                                </span>
                              </div>
                            </div>

                            <div className={styles.accountActionsRow}>
                              {isSuperRow ? (
                                <span className={styles.accountMetaLine}>
                                  Toàn quyền hệ thống
                                </span>
                              ) : (
                                <>
                                  {!acc.isLocked && (
                                    <button
                                      type="button"
                                      className={styles.btnPromoteSuper}
                                      disabled={isBusy}
                                      title="Nâng tài khoản này lên Admin cấp cao"
                                      onClick={() =>
                                        openPinDeleteDialog({
                                          title: 'Nâng quyền lên Admin cấp cao',
                                          description: `Bạn có chắc chắn muốn nâng tài khoản "${acc.displayName}" (${acc.id}) lên Admin cấp cao không? Tài khoản này sẽ có toàn quyền quản trị hệ thống, xóa dữ liệu, ẩn/hiện section và quản lý các Admin khác. Nhập mật mã Admin cấp cao để xác nhận.`,
                                          confirmLabel: 'Xác nhận nâng quyền',
                                          onConfirm: async (verifiedPin) => {
                                            setBusyAccountId(acc.id);
                                            try {
                                              const res = await updateAdminAccount(
                                                acc.id,
                                                { role: 'super_admin' },
                                                verifiedPin
                                              );
                                              setAdminAccounts((prev) =>
                                                prev
                                                  .map((item) =>
                                                    item.id === acc.id ? res.account : item
                                                  )
                                                  .sort((a, b) =>
                                                    a.role === b.role
                                                      ? 0
                                                      : a.role === 'super_admin'
                                                        ? -1
                                                        : 1
                                                  )
                                              );
                                              if (editingAccountId === acc.id) {
                                                setEditingAccountId(null);
                                                setEditAccountName('');
                                                setEditAccountPin('');
                                              }
                                              showToast(
                                                `✓ Đã nâng quyền "${res.account.displayName}" lên Admin cấp cao!`
                                              );
                                            } catch (err) {
                                              showToast(
                                                err?.message ||
                                                  'Chưa thể nâng quyền tài khoản Admin. Vui lòng thử lại.'
                                              );
                                            } finally {
                                              setBusyAccountId('');
                                            }
                                          },
                                        })
                                      }
                                    >
                                      <Crown size={13} />
                                      <span>Nâng cấp cao</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    className={styles.btnOutline}
                                    disabled={isBusy}
                                    onClick={() => {
                                      if (isEditing) {
                                        setEditingAccountId(null);
                                        setEditAccountName('');
                                        setEditAccountPin('');
                                      } else {
                                        setEditingAccountId(acc.id);
                                        setEditAccountName(acc.displayName || 'Admin');
                                        setEditAccountPin('');
                                      }
                                    }}
                                  >
                                    <KeyRound size={13} />
                                    <span>{isEditing ? 'Đóng' : 'Đổi mật mã / Tên'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    className={
                                      acc.isLocked
                                        ? styles.btnSuccessOutline
                                        : styles.btnWarnOutline
                                    }
                                    disabled={isBusy}
                                    onClick={() => void handleToggleLockSubAdmin(acc)}
                                  >
                                    {acc.isLocked ? (
                                      <>
                                        <Unlock size={13} />
                                        <span>Mở khóa</span>
                                      </>
                                    ) : (
                                      <>
                                        <LockKeyhole size={13} />
                                        <span>Khóa tài khoản</span>
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    className={`${styles.tableIconBtn} ${styles.tableIconDanger}`}
                                    title="Xóa tài khoản Admin này"
                                    disabled={isBusy}
                                    onClick={() =>
                                      openPinDeleteDialog({
                                        title: 'Xác nhận xóa tài khoản Admin',
                                        description: `Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản "${acc.displayName}" (${acc.id}) không? Tài khoản này sẽ mất toàn bộ quyền truy cập trang Admin ngay lập tức.`,
                                        confirmLabel: 'Xác nhận xóa tài khoản',
                                        onConfirm: async (verifiedPin) => {
                                          try {
                                            await deleteAdminAccount(acc.id, verifiedPin);
                                            setAdminAccounts((prev) =>
                                              prev.filter((item) => item.id !== acc.id)
                                            );
                                            showToast(
                                              `✓ Đã xóa tài khoản "${acc.displayName}"!`
                                            );
                                          } catch (err) {
                                            showToast(
                                              err?.message ||
                                                'Chưa thể xóa tài khoản Admin. Vui lòng thử lại.'
                                            );
                                          }
                                        },
                                      })
                                    }
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {isEditing && !isSuperRow && (
                            <div className={styles.accountEditBox}>
                              <div className={styles.fieldGroup}>
                                <label>Tên hiển thị</label>
                                <input
                                  type="text"
                                  maxLength={60}
                                  className={styles.textInput}
                                  value={editAccountName}
                                  onChange={(e) => setEditAccountName(e.target.value)}
                                />
                              </div>
                              <div className={styles.fieldGroup}>
                                <label>Mật mã số mới (để trống nếu giữ nguyên)</label>
                                <input
                                  type="password"
                                  inputMode="numeric"
                                  autoComplete="new-password"
                                  maxLength={32}
                                  className={styles.textInput}
                                  placeholder="Nhập mật mã mới bằng số..."
                                  value={editAccountPin}
                                  onChange={(e) =>
                                    setEditAccountPin(e.target.value.replace(/[^0-9]/g, ''))
                                  }
                                />
                              </div>
                              <div className={styles.rowActions}>
                                <button
                                  type="button"
                                  className={styles.btnPrimary}
                                  disabled={isBusy}
                                  onClick={() => void handleSaveSubAdminEdit(acc.id)}
                                >
                                  <Save size={13} />
                                  <span>{isBusy ? 'Đang lưu…' : 'Lưu thay đổi'}</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Hidden High-DPI QR Generator for Existing Invitation Rows */}
      <div
        ref={rowQrWrapRef}
        style={{ position: 'fixed', left: '-9999px', top: '-9999px', pointerEvents: 'none', opacity: 0 }}
        aria-hidden="true"
      >
        {rowQrTargetUrl && (
          <QRCodeCanvas value={rowQrTargetUrl} size={512} level="H" includeMargin={false} />
        )}
      </div>

      {invAction && (
        <InvitationActionDialog
          action={invAction}
          playlist={draft?.music === settings?.music ? playlist : resolveEffectivePlaylist(settings?.music)}
          settings={settings}
          onConfirm={confirmInvitationAction}
          onDismiss={() => setInvAction(null)}
        />
      )}

      {/* Meal Note Viewer & Savory / Vegetarian Count Adjustment Modal */}
      {mealEditModal && (
        <div
          className={styles.pinModalOverlay}
          onClick={() => !mealEditSaving && setMealEditModal(null)}
          role="presentation"
        >
          <form
            className={`${styles.pinModalCard} ${styles.mealModalCard}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-meal-edit-title"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveMealModal}
          >
            <div className={styles.pinModalHeader}>
              <div className={styles.mealModalTitleWrap}>
                <h3 id="admin-meal-edit-title" className={styles.pinModalTitle} style={{ margin: 0 }}>
                  Điều chỉnh phần đồ ăn
                </h3>
                <p className={styles.mealModalSub}>
                  <strong>{mealEditModal.record.fullName}</strong> · Tổng{' '}
                  <strong>{formatRsvpCount(mealEditModal.record)}</strong>
                </p>
              </div>
              <button
                type="button"
                className={styles.pinModalCloseBtn}
                onClick={() => setMealEditModal(null)}
                disabled={mealEditSaving}
                aria-label="Đóng hộp thoại"
              >
                <X size={16} />
              </button>
            </div>

            {mealEditModal.record.mealNote && (
              <div className={styles.mealNoteCallout}>
                <div className={styles.mealNoteCalloutHead}>
                  <Eye size={14} />
                  <span>Ghi chú từ khách mời:</span>
                </div>
                <p className={styles.mealNoteCalloutBody}>{mealEditModal.record.mealNote}</p>
              </div>
            )}

            <div className={styles.mealStepperGrid}>
              <div className={`${styles.mealStepperBox} ${styles.mealStepperSavory}`}>
                <span className={styles.mealStepperLabel}>Số người ăn mặn</span>
                <div className={styles.mealStepperControls}>
                  <button
                    type="button"
                    className={styles.mealStepBtn}
                    disabled={mealEditSaving || (!mealEditModal.isUnknown && mealEditModal.savoryCount <= 0)}
                    onClick={() =>
                      adjustMealModalCount(
                        'savory',
                        (mealEditModal.isUnknown ? mealEditModal.total : mealEditModal.savoryCount) - 1
                      )
                    }
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={mealEditModal.total}
                    className={styles.mealStepInput}
                    value={mealEditModal.isUnknown ? '' : mealEditModal.savoryCount}
                    placeholder="—"
                    disabled={mealEditSaving}
                    onChange={(e) => {
                      const val = e.target.value === '' ? 0 : parseInt(e.target.value, 10);
                      adjustMealModalCount('savory', val);
                    }}
                  />
                  <button
                    type="button"
                    className={styles.mealStepBtn}
                    disabled={
                      mealEditSaving ||
                      (!mealEditModal.isUnknown && mealEditModal.savoryCount >= mealEditModal.total)
                    }
                    onClick={() =>
                      adjustMealModalCount(
                        'savory',
                        (mealEditModal.isUnknown ? 0 : mealEditModal.savoryCount) + 1
                      )
                    }
                  >
                    +
                  </button>
                </div>
              </div>

              <div className={`${styles.mealStepperBox} ${styles.mealStepperVeg}`}>
                <span className={styles.mealStepperLabel}>Số người ăn chay</span>
                <div className={styles.mealStepperControls}>
                  <button
                    type="button"
                    className={styles.mealStepBtn}
                    disabled={
                      mealEditSaving || (!mealEditModal.isUnknown && mealEditModal.vegetarianCount <= 0)
                    }
                    onClick={() =>
                      adjustMealModalCount(
                        'vegetarian',
                        (mealEditModal.isUnknown ? 0 : mealEditModal.vegetarianCount) - 1
                      )
                    }
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={mealEditModal.total}
                    className={styles.mealStepInput}
                    value={mealEditModal.isUnknown ? '' : mealEditModal.vegetarianCount}
                    placeholder="—"
                    disabled={mealEditSaving}
                    onChange={(e) => {
                      const val = e.target.value === '' ? 0 : parseInt(e.target.value, 10);
                      adjustMealModalCount('vegetarian', val);
                    }}
                  />
                  <button
                    type="button"
                    className={styles.mealStepBtn}
                    disabled={
                      mealEditSaving ||
                      (!mealEditModal.isUnknown && mealEditModal.vegetarianCount >= mealEditModal.total)
                    }
                    onClick={() =>
                      adjustMealModalCount(
                        'vegetarian',
                        (mealEditModal.isUnknown ? 0 : mealEditModal.vegetarianCount) + 1
                      )
                    }
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div className={styles.mealQuickPresets}>
              <button
                type="button"
                className={styles.btnSmallOutline}
                disabled={mealEditSaving}
                onClick={() => adjustMealModalCount('savory', mealEditModal.total)}
              >
                Tất cả Mặn ({mealEditModal.total})
              </button>
              <button
                type="button"
                className={styles.btnSmallOutline}
                disabled={mealEditSaving}
                onClick={() => adjustMealModalCount('vegetarian', mealEditModal.total)}
              >
                Tất cả Chay ({mealEditModal.total})
              </button>
              <button
                type="button"
                className={styles.btnSmallOutline}
                disabled={mealEditSaving}
                onClick={() =>
                  setMealEditModal((prev) =>
                    prev ? { ...prev, isUnknown: true, savoryCount: 0, vegetarianCount: 0 } : prev
                  )
                }
              >
                Đặt - chưa biết
              </button>
            </div>

            <div className={styles.fieldGroup} style={{ marginTop: 12, marginBottom: 0 }}>
              <label htmlFor="admin-meal-note-edit">Ghi chú phần đồ ăn</label>
              <textarea
                id="admin-meal-note-edit"
                rows={3}
                maxLength={300}
                className={`${styles.textareaInput} ${styles.mealNoteTextarea}`}
                placeholder="Ghi chú thêm (VD: 1 người ăn chay, kiêng hải sản...)"
                value={mealEditModal.mealNote}
                disabled={mealEditSaving}
                onChange={(e) =>
                  setMealEditModal((prev) => (prev ? { ...prev, mealNote: e.target.value } : prev))
                }
              />
            </div>

            <div className={styles.pinModalFooter} style={{ marginTop: 16 }}>
              <button
                type="button"
                className={styles.btnOutline}
                disabled={mealEditSaving}
                onClick={() => setMealEditModal(null)}
              >
                Huỷ
              </button>
              <button
                type="submit"
                className={styles.btnPrimary}
                disabled={mealEditSaving}
              >
                <Save size={14} />
                <span>{mealEditSaving ? 'Đang lưu…' : 'Lưu điều chỉnh'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin PIN Confirmation Modal */}
      {pinConfirmDialog && (
        <div
          className={styles.pinModalOverlay}
          onClick={closePinDeleteDialog}
          role="presentation"
        >
          <form
            className={styles.pinModalCard}
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-pin-delete-title"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmPinDelete}
            noValidate
          >
            <div className={styles.pinModalHeader}>
              <div className={styles.pinModalIconWrap} aria-hidden="true">
                <LockKeyhole size={20} strokeWidth={2} />
              </div>
              <button
                type="button"
                className={styles.pinModalCloseBtn}
                onClick={closePinDeleteDialog}
                disabled={pinVerifying}
                aria-label="Đóng hộp thoại"
              >
                <X size={16} />
              </button>
            </div>

            <h3 id="admin-pin-delete-title" className={styles.pinModalTitle}>
              {pinConfirmDialog.title}
            </h3>
            <p className={styles.pinModalDesc}>{pinConfirmDialog.description}</p>

            <label htmlFor="admin-delete-pin-input" className={styles.pinModalLabel}>
              {isSuperAdmin ? 'Mật mã Admin cấp cao *' : 'Mật mã đăng nhập Admin *'}
            </label>
            <input
              ref={pinInputRef}
              id="admin-delete-pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={32}
              placeholder={
                isSuperAdmin
                  ? 'Nhập mật mã số của Admin cấp cao...'
                  : 'Nhập mật mã số của Admin...'
              }
              className={`${styles.pinModalInput} ${
                pinDialogError ? styles.pinModalInputError : ''
              }`}
              value={pinInputValue}
              readOnly={pinVerifying}
              onChange={(e) => {
                setPinInputValue(e.target.value.replace(/[^0-9]/g, ''));
                if (pinDialogError) setPinDialogError('');
              }}
            />

            {pinDialogError && (
              <p className={styles.pinModalError} role="alert">
                {pinDialogError}
              </p>
            )}

            <div className={styles.pinModalFooter}>
              <button
                type="button"
                className={styles.pinModalCancelBtn}
                onClick={closePinDeleteDialog}
                disabled={pinVerifying}
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                className={styles.pinModalConfirmBtn}
                disabled={pinVerifying}
              >
                <Trash2 size={14} />
                <span>{pinVerifying ? 'Đang xác thực…' : pinConfirmDialog.confirmLabel}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Floating Feedback Toast */}
      {toastMessage && (
        <div className={styles.toast} role="status">
          {!/chưa|không|lỗi|hết hạn/i.test(toastMessage) && <Check size={15} />}
          <span>{toastMessage.replace(/^✓\s*/, '')}</span>
        </div>
      )}
    </div>
  );
}

function formatRsvpCount(record) {
  if (record.attendance === false) return '—';
  const n = Number(record.guestCount) || 1;
  const plus = record.guestCountPlus ?? (n >= 4);
  return String(n) + (plus ? "+" : "") + " người";
}

function resolveSavedRsvpMealText(record, mealLookup) {
  if (!record || record.attendance === false) return '';
  const sideKey = record.invitationType === 'groom' ? 'groom' : 'bride';
  const mealId = String(record.mealPreferenceId || '').trim();
  if (mealId && mealId !== 'mixed' && mealLookup) {
    const bySide = mealLookup[sideKey]?.get(mealId) || mealLookup.all?.get(mealId);
    if (bySide) return bySide;
  }
  return String(record.mealPreference || '').trim();
}

function resolveRsvpMealCounts(record, mealLookup) {
  if (!record || record.attendance === false) {
    return { savory: 0, vegetarian: 0, total: 0, isSplit: false, isUnknown: false };
  }
  const total = Number(record.guestCount) || 1;
  const hasExplicit =
    record.savoryCount !== null &&
    record.savoryCount !== undefined &&
    record.vegetarianCount !== null &&
    record.vegetarianCount !== undefined;
  if (hasExplicit) {
    const savory = Math.max(0, Number(record.savoryCount) || 0);
    const vegetarian = Math.max(0, Number(record.vegetarianCount) || 0);
    return {
      savory,
      vegetarian,
      total,
      isSplit: savory > 0 && vegetarian > 0,
      isUnknown: savory === 0 && vegetarian === 0,
    };
  }
  const mealText = resolveSavedRsvpMealText(record, mealLookup);
  if (!mealText) {
    return { savory: 0, vegetarian: 0, total, isSplit: false, isUnknown: true };
  }
  const isVeg =
    record.mealPreferenceId === 'vegetarian' ||
    /\bchay\b|vegetarian|vegan|素/i.test(mealText);
  return {
    savory: isVeg ? 0 : total,
    vegetarian: isVeg ? total : 0,
    total,
    isSplit: false,
    isUnknown: false,
  };
}

function formatRsvpMeal(record, mealLookup) {
  if (!record || record.attendance === false) return '—';
  const counts = resolveRsvpMealCounts(record, mealLookup);
  if (counts.isSplit) {
    return `${counts.savory} Mặn, ${counts.vegetarian} Chay`;
  }
  if (counts.isUnknown) return '- chưa biết';
  const text = resolveSavedRsvpMealText(record, mealLookup);
  if (counts.vegetarian > 0) return text && record.mealPreferenceId !== 'mixed' ? text : 'Món chay';
  return text && record.mealPreferenceId !== 'mixed' ? text : 'Món mặn';
}
