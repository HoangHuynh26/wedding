import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import weddingConfig from '../../config/weddingConfig';
import { translations, useLanguage } from '../../context/LanguageContext';
import { sanitizeValidInvitationSearch } from '../../utils/invitationCodec';
import styles from './NotFound.module.css';

const INVALID_GUEST_MESSAGES = {
  vi: [
    'Liên kết thiệp mời cá nhân này không có trong danh sách khách mời hoặc đã bị thay đổi thông tin.',
    'Vui lòng mở đúng đường dẫn thiệp mời gốc đã được gửi.',
  ],
  en: [
    'This personalized invitation link was not found in our guest list or has been modified.',
    'Please open the original invitation link sent to you.',
  ],
  zh: ['此专属请柬链接未在宾客名单中找到或信息已被更改，请打开向您发送的原始请柬链接。'],
};

export default function NotFound({ invalidGuestInvitation = false }) {
  const { search } = useLocation();
  const { language, isGroomSide, effectivePlaylist } = useLanguage();
  const languages = language === 'zh' ? ['zh'] : ['vi', 'en'];
  const query = invalidGuestInvitation
    ? language !== 'vi'
      ? `lang=${encodeURIComponent(language)}`
      : ''
    : sanitizeValidInvitationSearch(
        search,
        effectivePlaylist && effectivePlaylist.length > 0 ? effectivePlaylist : weddingConfig.playlist,
        language
      );
  const invitationPath = isGroomSide ? '/chu-re' : '/';
  const descriptions = languages.map((locale) => (
    invalidGuestInvitation ? INVALID_GUEST_MESSAGES[locale] : translations[locale].notFound.description
  ));

  return (
    <main id="invitation-not-found" className={styles.page} aria-labelledby="not-found-heading">
      <picture className={styles.art} aria-hidden="true">
        <source
          media="(min-width: 720px) and (min-aspect-ratio: 6/5)"
          srcSet="/mauve-theme/not-found-landscape.webp"
        />
        <img
          src="/mauve-theme/not-found-portrait.webp"
          alt=""
          fetchPriority="high"
          width="941"
          height="1672"
        />
      </picture>

      <div className={styles.content}>
        <h1 id="not-found-heading" className={styles.heading}>
          <span className={styles.code}>404</span>{' '}
          <span className={styles.title}>
            {languages.map((locale) => (
              <span key={locale} lang={locale}>{translations[locale].notFound.title}</span>
            ))}
          </span>
        </h1>

        <div className={styles.divider} aria-hidden="true">
          <span className={styles.rings} />
        </div>

        <div className={styles.descriptions}>
          {descriptions[0].map((line, index) => (
            <p className={styles.description} key={line}>
              {languages.map((locale, column) => (
                <span key={locale} lang={locale}>{descriptions[column][index]}</span>
              ))}
            </p>
          ))}
        </div>

        <Link
          className={styles.backLink}
          to={{ pathname: invitationPath, search: query ? `?${query}` : '' }}
        >
          {languages.map((locale) => (
            <span key={locale} lang={locale}>{translations[locale].notFound.backHome}</span>
          ))}
        </Link>
      </div>
    </main>
  );
}
