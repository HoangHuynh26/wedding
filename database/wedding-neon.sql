-- Run in the target Neon database.
BEGIN;

CREATE TABLE IF NOT EXISTS wedding_admin_accounts (
    id TEXT PRIMARY KEY,
    pin_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wedding_admin_sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL,
    account_id TEXT NOT NULL DEFAULT 'admin' REFERENCES wedding_admin_accounts (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS wedding_admin_sessions_expires_at_idx
    ON wedding_admin_sessions (expires_at);

CREATE TABLE IF NOT EXISTS wedding_admin_login_attempts (
    client_key TEXT PRIMARY KEY,
    attempts SMALLINT NOT NULL CHECK (attempts > 0),
    reset_at TIMESTAMPTZ NOT NULL
);

-- Bootstrap the requested PIN (supports both bcrypt $2a$/$2b$/$2y$ and scrypt). Preserve PIN changes on rerun.
INSERT INTO wedding_admin_accounts (id, pin_hash)
VALUES ('admin', '$2b$12$zdRWBI5qqE4nX5GvY4FKsORDOg9hGZwNKmWkzfUWZc1m.cAThXVDq')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS wedding_cms_settings (
  id smallint PRIMARY KEY CHECK (id = 1),
  revision integer NOT NULL CHECK (revision > 0),
  settings jsonb NOT NULL CHECK (jsonb_typeof(settings) = 'object')
);

CREATE TABLE IF NOT EXISTS wedding_cms_invitations (
  id text PRIMARY KEY,
  side text NOT NULL CHECK (side IN ('bride', 'groom')),
  created_at timestamptz NOT NULL,
  invitation jsonb NOT NULL CHECK (jsonb_typeof(invitation) = 'object')
);

CREATE INDEX IF NOT EXISTS wedding_cms_invitations_created_idx
  ON wedding_cms_invitations (created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS wedding_cms_blob_imports (
  key text PRIMARY KEY,
  imported_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wedding_rsvps (
    id text PRIMARY KEY,
    full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 80),
    side text NOT NULL CHECK (char_length(side) BETWEEN 1 AND 80),
    invitation_type text NOT NULL CHECK (invitation_type IN ('bride', 'groom')),
    language text NOT NULL CHECK (language IN ('vi', 'en', 'zh')),
    attendance boolean NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    request_fingerprint text,
    make_status text NOT NULL CHECK (make_status IN ('pending', 'sent', 'skipped', 'legacy')),
    message text NOT NULL DEFAULT '' CHECK (char_length(message) <= 1000),
    make_attempts integer NOT NULL DEFAULT 0,
    next_make_attempt_at timestamptz NOT NULL DEFAULT now(),
    make_lease_id uuid,
    make_lease_expires_at timestamptz,
    make_delivered_at timestamptz
);

CREATE INDEX IF NOT EXISTS wedding_rsvps_submitted_at_idx
    ON wedding_rsvps (submitted_at DESC, id);
CREATE INDEX IF NOT EXISTS wedding_rsvps_invitation_type_idx
    ON wedding_rsvps (invitation_type, submitted_at DESC, id);
CREATE INDEX IF NOT EXISTS wedding_rsvps_make_pending_idx
    ON wedding_rsvps (next_make_attempt_at, submitted_at)
    WHERE make_status = 'pending';
CREATE INDEX IF NOT EXISTS wedding_rsvps_fingerprint_idx
    ON wedding_rsvps (request_fingerprint, submitted_at DESC)
    WHERE request_fingerprint IS NOT NULL;

-- Keep only old IDs after a deletion so a later re-import cannot restore deleted records.
CREATE TABLE IF NOT EXISTS wedding_rsvp_legacy_imports (
    id text PRIMARY KEY
);

-- =============================================================================
-- ADDITIVE SCHEMA EXTENSIONS FOR GUEST INVITATION LINKS & MAKE-FIRST RSVP FLOW
-- =============================================================================

ALTER TABLE wedding_cms_invitations
    ADD COLUMN IF NOT EXISTS guest_name text,
    ADD COLUMN IF NOT EXISTS inviter text,
    ADD COLUMN IF NOT EXISTS lang text DEFAULT 'vi',
    ADD COLUMN IF NOT EXISTS song_id text DEFAULT 'young-and-beautiful',
    ADD COLUMN IF NOT EXISTS song_title text,
    ADD COLUMN IF NOT EXISTS song_artist text,
    ADD COLUMN IF NOT EXISTS url text,
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS wedding_cms_invitations_side_created_idx
    ON wedding_cms_invitations (side, created_at DESC, id DESC);

-- Backfill structured columns on any pre-existing JSONB invitation rows
UPDATE wedding_cms_invitations
SET guest_name = COALESCE(guest_name, invitation ->> 'guestName'),
    inviter    = COALESCE(inviter, invitation ->> 'inviter'),
    lang       = COALESCE(lang, invitation ->> 'lang', 'vi'),
    song_id    = COALESCE(song_id, invitation ->> 'songId', 'young-and-beautiful'),
    song_title = COALESCE(song_title, invitation ->> 'songTitle'),
    song_artist = COALESCE(song_artist, invitation ->> 'songArtist'),
    url        = COALESCE(url, invitation ->> 'url')
WHERE guest_name IS NULL OR url IS NULL;

-- Track first Make.com webhook dispatch timestamp & HTTP status (Make FIRST -> Database SECOND)
-- Mutual friends ("Cả hai / Bạn chung") save directly to Neon DB with make_status = 'skipped' (no Make webhook).
ALTER TABLE wedding_rsvps
    ADD COLUMN IF NOT EXISTS make_first_attempted_at timestamptz,
    ADD COLUMN IF NOT EXISTS make_http_status smallint;

ALTER TABLE wedding_rsvps
    DROP CONSTRAINT IF EXISTS wedding_rsvps_make_status_check;

ALTER TABLE wedding_rsvps
    ADD CONSTRAINT wedding_rsvps_make_status_check
    CHECK (make_status IN ('pending', 'sent', 'skipped', 'legacy'));

-- =============================================================================
-- 1. THEME & PALETTE SETTINGS (MAUVE COUTURE PALETTE & BRANDING)
-- =============================================================================
CREATE TABLE IF NOT EXISTS wedding_theme_settings (
    id smallint PRIMARY KEY CHECK (id = 1),
    ivory text NOT NULL DEFAULT '#E8E1E8',
    champagne text NOT NULL DEFAULT '#D8CDD5',
    pearl text NOT NULL DEFAULT '#F3EEF3',
    navy text NOT NULL DEFAULT '#453E4B',
    gold text NOT NULL DEFAULT '#8F7E89',
    slate text NOT NULL DEFAULT '#6B7084',
    monogram text NOT NULL DEFAULT 'HH',
    credit_label text NOT NULL DEFAULT 'Hoàng Huynh',
    credit_url text NOT NULL DEFAULT 'https://hoanghuynh-portfolio.netlify.app/',
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO wedding_theme_settings (
    id, ivory, champagne, pearl, navy, gold, slate, monogram, credit_label, credit_url
)
VALUES (
    1, '#E8E1E8', '#D8CDD5', '#F3EEF3', '#453E4B', '#8F7E89', '#6B7084',
    'HH', 'Hoàng Huynh', 'https://hoanghuynh-portfolio.netlify.app/'
)
ON CONFLICT (id) DO NOTHING;

-- =============================================================================
-- 2. DEFAULT BACKGROUND MUSIC SELECTION (Audio files stay static in project)
-- =============================================================================
CREATE TABLE IF NOT EXISTS wedding_music_settings (
    id smallint PRIMARY KEY CHECK (id = 1),
    default_song_id text NOT NULL DEFAULT 'young-and-beautiful',
    bride_default_song_id text NOT NULL DEFAULT '',
    groom_default_song_id text NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO wedding_music_settings (
    id, default_song_id, bride_default_song_id, groom_default_song_id
)
VALUES (1, 'young-and-beautiful', '', '')
ON CONFLICT (id) DO NOTHING;

-- =============================================================================
-- 3. BRIDE & GROOM CARD PROFILES, VENUE DETAILS & CUSTOM RSVP GUEST OPTIONS
-- =============================================================================
CREATE TABLE IF NOT EXISTS wedding_card_profiles (
    side text PRIMARY KEY CHECK (side IN ('bride', 'groom')),
    full_name text NOT NULL,
    short_name text NOT NULL,
    dob text NOT NULL DEFAULT '',
    phone text NOT NULL DEFAULT '',
    father_name text NOT NULL DEFAULT '',
    mother_name text NOT NULL DEFAULT '',
    bio text NOT NULL DEFAULT '',
    avatar_url text NOT NULL DEFAULT '',
    ceremony_title text NOT NULL,
    card_title text NOT NULL,
    date_short text NOT NULL,
    time_day_header text NOT NULL,
    month_box text NOT NULL,
    day_number text NOT NULL,
    year_box text NOT NULL,
    lunar_date text NOT NULL DEFAULT '',
    iso_date text NOT NULL,
    venue_host_name text NOT NULL,
    venue_hall text NOT NULL,
    region_caps text NOT NULL DEFAULT '',
    address text NOT NULL DEFAULT '',
    coordinates_lat double precision,
    coordinates_lng double precision,
    google_maps_url text NOT NULL DEFAULT '',
    embed_map_url text NOT NULL DEFAULT '',
    venue_intro text NOT NULL DEFAULT '',
    venue_etching_url text NOT NULL DEFAULT '',
    rsvp_subtitle text NOT NULL DEFAULT '',
    rsvp_side_options jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(rsvp_side_options) = 'array'),
    i18n jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(i18n) = 'object'),
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO wedding_card_profiles (
    side, full_name, short_name, dob, phone, father_name, mother_name, bio, avatar_url,
    ceremony_title, card_title, date_short, time_day_header, month_box, day_number, year_box,
    lunar_date, iso_date, venue_host_name, venue_hall, region_caps, address,
    coordinates_lat, coordinates_lng, google_maps_url, embed_map_url, venue_intro, venue_etching_url,
    rsvp_subtitle, rsvp_side_options, i18n
)
VALUES
(
    'bride',
    'Nguyễn Thị Thu Hiền',
    'Thu Hiền',
    '23.11.1999',
    '077 418 2334',
    'Ông: Nguyễn Thanh Tâm',
    'Bà: Nguyễn Xuân Mai',
    'Cô gái dịu dàng, thông minh và tràn đầy năng lượng tích cực, luôn mang lại nụ cười và sự ấm áp cho mọi người.',
    '/bride.webp',
    'LỄ VU QUY',
    'THIỆP MỜI LỄ VU QUY',
    '17.01.2027',
    '11:20 AM, CHỦ NHẬT',
    'THÁNG 01',
    '17',
    'NĂM 2027',
    '( Tức ngày 10 tháng 12 năm Bính Ngọ )',
    '2027-01-17T11:20:00+07:00',
    'TƯ GIA NHÀ GÁI',
    'Tư gia Nhà Gái',
    'PHƯỜNG TRẢNG DÀI, THÀNH PHỐ ĐỒNG NAI',
    '1322/768, Phường Trảng Dài, Thành Phố Đồng Nai',
    11.015761,
    106.864617,
    'https://www.google.com/maps/search/?api=1&query=11.015761%2C106.864617',
    'https://www.google.com/maps?q=11.015761,106.864617&z=16&output=embed',
    'Tọa lạc tại không gian ấm cúng của gia đình tại Phường Trảng Dài, Thành Phố Đồng Nai, nơi lưu giữ những nụ cười, tiếng chúc phúc và khoảnh khắc thiêng liêng của ngày Lễ Vu Quy.',
    '/mauve-theme/venue-etching.webp',
    'Để gia đình chuẩn bị chu đáo nhất, xin Quý khách vui lòng xác nhận trước ngày 05.01.2027.',
    '[{"id":"bride","enabled":true,"label":{"vi":"Nhà Gái (Cô Dâu)","en":"Bride''s Side","zh":"女方亲友（新娘方）"}},{"id":"groom","enabled":true,"label":{"vi":"Nhà Trai (Chú Rể)","en":"Groom''s Side","zh":"男方亲友（新郎方）"}},{"id":"mutual","enabled":true,"label":{"vi":"Cả hai (Bạn chung)","en":"Both / Mutual Friends","zh":"双方共同好友"}}]'::jsonb,
    '{"en":{"fullName":"Nguyen Thi Thu Hien","shortName":"Thu Hien","father":"Mr. Nguyen Thanh Tam","mother":"Mrs. Nguyen Xuan Mai","bio":"Gentle, intelligent, and full of positive energy, she brings smiles and warmth to everyone around her.","ceremonyTitle":"BRIDE''S WEDDING CEREMONY","cardTitle":"BRIDE''S WEDDING INVITATION","timeDayHeader":"11:20 AM, SUNDAY","monthBox":"JANUARY","dayNumber":"17","yearBox":"2027","lunarDate":"( 10th Day of the 12th Lunar Month, Year of the Fire Horse )","venueHostName":"BRIDE''S FAMILY RESIDENCE","venueHall":"Bride''s Family Residence","regionCaps":"TRANG DAI WARD, DONG NAI CITY","address":"1322/768, Trang Dai Ward, Dong Nai City, Vietnam","venueIntro":"Set in the warm embrace of the Bride''s family home in Trang Dai Ward, Dong Nai City, surrounded by loving family and heartfelt blessings for our celebration.","rsvpSubtitle":"Please confirm your attendance before January 5, 2027, so our family can prepare for your visit.","scheduleItems":[{"time":"10:30 AM","title":"WELCOME","detail":"Warm welcome, guest seating & commemorative photos with our family"},{"time":"11:20 AM","title":"BRIDE''S WEDDING CEREMONY","detail":"We will hold the wedding ceremony in the presence of both families and our guests."},{"time":"11:45 AM","title":"WEDDING LUNCH","detail":"An intimate lunch begins with toasts and celebration among family and friends."}]},"zh":{"fullName":"阮氏秋贤","shortName":"秋贤","father":"父：阮清心","mother":"母：阮春梅","bio":"温柔聪慧、充满阳光与正能量，总能为身边的人带来温暖的笑容。","ceremonyTitle":"女方婚礼仪式","cardTitle":"女方婚礼请柬","timeDayHeader":"上午 11:20 · 星期日","monthBox":"01月","dayNumber":"17日","yearBox":"2027年","lunarDate":"（农历丙午年腊月初十）","venueHostName":"女方府邸","venueHall":"女方府邸","regionCaps":"越南同奈市 · 长台坊","address":"越南同奈市长台坊 1322/768 号","venueIntro":"席设于同奈市长台坊温馨典雅的女方府邸，鲜花与亲友的真挚祝福将伴随我们开启幸福新篇章。","rsvpSubtitle":"为便于家人周全准备席位与招待，烦请您于 2027年01月05日 前确认出席。","scheduleItems":[{"time":"上午 10:30","title":"迎宾接待","detail":"欢迎各位宾客到场，合影留念并与家人一同入座"},{"time":"上午 11:20","title":"女方婚礼仪式","detail":"在双方亲友与宾客的见证下，举行庄重温馨的女方婚礼仪式"},{"time":"上午 11:45","title":"喜宴开席","detail":"午间喜宴正式开席，与至亲好友举杯同庆美好佳期"}]}}'::jsonb
),
(
    'groom',
    'Trần Lê Đình Huy',
    'Đình Huy',
    '14.10.1997',
    '0921 779 799',
    'Ông: Trần Đình Lý',
    'Bà: Lê Thị Kim Dung',
    'Một chàng trai chân thành, ấm áp và luôn trân trọng từng khoảnh khắc bình yên bên gia đình và người thương.',
    '/groom.webp',
    'LỄ THÀNH HÔN',
    'THIỆP MỜI LỄ THÀNH HÔN',
    '24.01.2027',
    '17:30 PM, CHỦ NHẬT',
    'THÁNG 01',
    '24',
    'NĂM 2027',
    '( Tức ngày 17 tháng 12 năm Bính Ngọ )',
    '2027-01-24T17:30:00+07:00',
    'NHÀ HÀNG WHITE PALACE',
    'Nhà hàng White Palace',
    '588 PHẠM VĂN ĐỒNG, P. HIỆP BÌNH CHÁNH,
TP. THỦ ĐỨC, THÀNH PHỐ HỒ CHÍ MINH',
    '588 Phạm Văn Đồng, Phường Hiệp Bình Chánh, TP. Thủ Đức, TP. Hồ Chí Minh',
    10.82588,
    106.716443,
    'https://www.google.com/maps/search/?api=1&query=White+Palace+588+Pham+Van+Dong+Thu+Duc+Ho+Chi+Minh',
    'https://www.google.com/maps?q=White+Palace+588+Pham+Van+Dong+Thu+Duc+Ho+Chi+Minh&z=16&output=embed',
    'Tọa lạc tại không gian sảnh tiệc sang trọng bậc nhất của Nhà hàng Tiệc Cưới White Palace, nơi lưu giữ những nụ cười, tiếng chúc phúc và khoảnh khắc thiêng liêng của đêm tiệc Lễ Thành Hôn.',
    '/mauve-theme/white-palace-etching.webp',
    'Để gia đình chuẩn bị chu đáo nhất cho buổi tiệc tối tại Nhà Hàng White Palace, xin Quý khách vui lòng xác nhận trước ngày 10.01.2027.',
    '[{"id":"groom","enabled":true,"label":{"vi":"Nhà Trai (Chú Rể)","en":"Groom''s Side","zh":"男方亲友（新郎方）"}},{"id":"bride","enabled":true,"label":{"vi":"Nhà Gái (Cô Dâu)","en":"Bride''s Side","zh":"女方亲友（新娘方）"}},{"id":"mutual","enabled":true,"label":{"vi":"Cả hai (Bạn chung)","en":"Both / Mutual Friends","zh":"双方共同好友"}}]'::jsonb,
    '{"en":{"fullName":"Tran Le Dinh Huy","shortName":"Dinh Huy","father":"Mr. Tran Dinh Ly","mother":"Mrs. Le Thi Kim Dung","bio":"Sincere and warmhearted, he cherishes peaceful moments with family and loved ones.","ceremonyTitle":"GROOM''S WEDDING CEREMONY","cardTitle":"GROOM''S WEDDING INVITATION","timeDayHeader":"17:30 PM, SUNDAY","monthBox":"JANUARY","dayNumber":"24","yearBox":"2027","lunarDate":"( 17th Day of the 12th Lunar Month, Year of the Fire Horse )","venueHostName":"WHITE PALACE RESTAURANT","venueHall":"White Palace Restaurant","regionCaps":"588 PHAM VAN DONG, HIEP BINH CHANH WARD,\nTHU DUC CITY, HO CHI MINH CITY","address":"588 Pham Van Dong, Hiep Binh Chanh Ward, Thu Duc City, Ho Chi Minh City","venueIntro":"We will celebrate in the elegant banquet hall at White Palace Wedding Restaurant, surrounded by smiles and heartfelt blessings.","rsvpSubtitle":"Please confirm your attendance before January 10, 2027, so our family can prepare for the evening banquet at White Palace.","scheduleItems":[{"time":"17:30 PM","title":"WELCOME","detail":"Evening guest welcome, seating & commemorative photos at the White Palace hall"},{"time":"19:30 PM","title":"EVENING BANQUET","detail":"Dinner begins with toasts and celebration among family and friends."}]},"zh":{"fullName":"陈黎廷辉","shortName":"廷辉","father":"父：陈廷理","mother":"母：黎氏金蓉","bio":"真诚温暖、体贴稳重，珍视与家人及挚爱共度的每一刻平静时光。","ceremonyTitle":"新婚喜宴","cardTitle":"新婚喜宴请柬","timeDayHeader":"17:30 PM · 星期日","monthBox":"01月","dayNumber":"24日","yearBox":"2027年","lunarDate":"（农历丙午年腊月十七）","venueHostName":"WHITE PALACE 婚礼宴会厅","venueHall":"White Palace 宴会厅","regionCaps":"胡志明市守德市 · 协平政坊范文同街 588 号","address":"胡志明市守德市协平政坊范文同街 588 号 (White Palace)","venueIntro":"席设于高雅璀璨的 White Palace 婚礼宴会中心，温馨灯火与亲友的真挚祝福将伴随我们开启幸福新篇章。","rsvpSubtitle":"为便于家人周全准备 White Palace 晚宴席位与招待，烦请您于 2027年01月10日 前确认出席。","scheduleItems":[{"time":"17:30 PM","title":"迎宾接待","detail":"在 White Palace 宴会厅迎接各位宾客，合影留念并安排入座"},{"time":"19:30 PM","title":"晚宴开席","detail":"新婚晚宴正式开席，与至亲好友举杯共庆美好夜晚"}]}}'::jsonb
)
ON CONFLICT (side) DO NOTHING;

-- =============================================================================
-- 4. CEREMONY SCHEDULE TIMELINE ITEMS (BRIDE & GROOM)
-- =============================================================================
CREATE TABLE IF NOT EXISTS wedding_schedule_items (
    side text NOT NULL REFERENCES wedding_card_profiles (side) ON DELETE CASCADE,
    sort_order smallint NOT NULL CHECK (sort_order > 0),
    time_display text NOT NULL,
    title text NOT NULL,
    detail text NOT NULL DEFAULT '',
    i18n jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(i18n) = 'object'),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (side, sort_order)
);

INSERT INTO wedding_schedule_items (side, sort_order, time_display, title, detail, i18n)
VALUES
('bride', 1, '10:30 AM', 'ĐÓN KHÁCH', 'Đón tiếp Quý Khách, chụp ảnh lưu niệm và ổn định chỗ ngồi cùng gia đình', '{"en":{"time":"10:30 AM","title":"WELCOME","detail":"Warm welcome, guest seating & commemorative photos with our family"},"zh":{"time":"上午 10:30","title":"迎宾接待","detail":"欢迎各位宾客到场，合影留念并与家人一同入座"}}'::jsonb),
('bride', 2, '11:20 AM', 'LỄ VU QUY', 'Cử hành nghi thức Lễ Vu Quy trang trọng trước sự chứng kiến của hai họ và Quý Khách', '{"en":{"time":"11:20 AM","title":"BRIDE''S WEDDING CEREMONY","detail":"We will hold the wedding ceremony in the presence of both families and our guests."},"zh":{"time":"上午 11:20","title":"女方婚礼仪式","detail":"在双方亲友与宾客的见证下，举行庄重温馨的女方婚礼仪式"}}'::jsonb),
('bride', 3, '11:45 AM', 'KHAI TIỆC', 'Khai tiệc trưa thân mật, cùng nâng ly chúc phúc và chung vui bên gia đình, bạn bè', '{"en":{"time":"11:45 AM","title":"WEDDING LUNCH","detail":"An intimate lunch begins with toasts and celebration among family and friends."},"zh":{"time":"上午 11:45","title":"喜宴开席","detail":"午间喜宴正式开席，与至亲好友举杯同庆美好佳期"}}'::jsonb),
('groom', 1, '17:30 PM', 'ĐÓN KHÁCH', 'Đón tiếp Quý Khách, chụp ảnh lưu niệm và ổn định chỗ ngồi tại sảnh tiệc', '{"en":{"time":"17:30 PM","title":"WELCOME","detail":"Evening guest welcome, seating & commemorative photos at the White Palace hall"},"zh":{"time":"17:30 PM","title":"迎宾接待","detail":"在 White Palace 宴会厅迎接各位宾客，合影留念并安排入座"}}'::jsonb),
('groom', 2, '19:30 PM', 'KHAI TIỆC TỐI', 'Khai tiệc tối ấm cúng, cùng nâng ly chúc phúc và chung vui bên gia đình, bạn bè', '{"en":{"time":"19:30 PM","title":"EVENING BANQUET","detail":"Dinner begins with toasts and celebration among family and friends."},"zh":{"time":"19:30 PM","title":"晚宴开席","detail":"新婚晚宴正式开席，与至亲好友举杯共庆美好夜晚"}}'::jsonb)
ON CONFLICT (side, sort_order) DO NOTHING;

-- =============================================================================
-- 5. ALL WEDDING MEDIA & IMAGE SLOTS (Supports URLs, paths & uploaded base64 WebP)
-- =============================================================================
CREATE TABLE IF NOT EXISTS wedding_media_assets (
    slot_key text PRIMARY KEY,
    category text NOT NULL,
    label text NOT NULL,
    src text NOT NULL,
    object_position text NOT NULL DEFAULT '50% 50%',
    alt_text text NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wedding_media_assets_category_idx
    ON wedding_media_assets (category, slot_key);

INSERT INTO wedding_media_assets (slot_key, category, label, src, object_position, alt_text)
VALUES
('formal_photo', 'portrait', 'Ảnh cưới chính trên Thiệp Mời (Formal Card)', '/photos/tuan-0992.webp', '48% 42%', 'Thu Hiền & Đình Huy trên cầu thang hoàng gia'),
('couple_photo', 'scratch', 'Ảnh mở màn khung Cào Nhẹ Mở Ảnh Cưới (Cameo Portrait)', '/photos/tuan-1515.webp', '48% 8%', 'Khoảnh khắc chung đôi Thu Hiền & Đình Huy'),
('hero_main', 'hero', 'Ảnh đại diện chia sẻ liên kết & Hero (OG / Hero Photo)', '/photos/tuan-0923.webp', '48% 38%', 'Đình Huy và Thu Hiền hạnh phúc tay trong tay'),
('bride_avatar', 'portrait', 'Ảnh đại diện Cô dâu (Liên hệ nhanh)', '/bride.webp', '50% 25%', 'Cô dâu Nguyễn Thị Thu Hiền'),
('groom_avatar', 'portrait', 'Ảnh đại diện Chú rể (Liên hệ nhanh)', '/groom.webp', '50% 25%', 'Chú rể Trần Lê Đình Huy'),
('hero_card_bg', 'hero', 'Nền giấy hoa hồng dập nổi Bìa Mở Đầu (Điện thoại)', '/mauve-theme/embossed-rose-card.webp?v=7', '50% 50%', ''),
('hero_card_bg_tablet', 'hero', 'Nền giấy hoa hồng dập nổi Bìa Mở Đầu (Tablet)', '/mauve-theme/embossed-rose-card-tablet.webp?v=6', '50% 50%', ''),
('hero_card_bg_wide', 'hero', 'Nền giấy hoa hồng dập nổi Bìa Mở Đầu (Máy tính)', '/mauve-theme/embossed-rose-card-wide.webp?v=6', '50% 50%', ''),
('envelope_pocket', 'envelope', 'Thân dưới phong bì cánh hoa (Điện thoại)', '/mauve-theme/petal-envelope.webp?v=4', '50% 50%', ''),
('envelope_pocket_wide', 'envelope', 'Thân dưới phong bì cánh hoa (Máy tính)', '/mauve-theme/petal-envelope-wide.webp?v=4', '50% 50%', ''),
('envelope_flap', 'envelope', 'Nắp trên phong bì cánh hoa (Điện thoại)', '/mauve-theme/petal-flap-top.webp?v=4', '50% 50%', ''),
('envelope_flap_wide', 'envelope', 'Nắp trên phong bì cánh hoa (Máy tính)', '/mauve-theme/petal-flap-top-wide.webp?v=4', '50% 50%', ''),
('wax_seal', 'envelope', 'Con dấu sáp HH niêm phong phong bì & phiếu RSVP', '/mauve-theme/wax-seal-hh.webp?v=4', '50% 50%', 'Con dấu sáp HH'),
('mother_of_pearl_bg', 'scratch', 'Nền khảm xà cừ ánh ngọc trai (Khung ảnh cào & RSVP)', '/mauve-theme/mother-of-pearl.webp', '50% 50%', ''),
('jeweled_frame', 'scratch', 'Khung đá pha lê & ngọc trai 3D bao quanh ảnh cào', '/mauve-theme/jeweled-frame-cutout.webp?v=4', '50% 50%', ''),
('schedule_paper', 'schedule', 'Nền giấy mỹ thuật phần Lịch Trình', '/mauve-theme/schedule-paper.webp', '50% 50%', ''),
('schedule_velvet', 'schedule', 'Rèm nhung chuyển động mở màn phần Lịch Trình', '/mauve-theme/schedule-velvet.webp', '50% 50%', ''),
('bride_venue_etching', 'venue', 'Tranh khắc nghệ thuật địa điểm Nhà Gái', '/mauve-theme/venue-etching.webp', '50% 50%', 'Tư gia Nhà Gái'),
('groom_venue_etching', 'venue', 'Tranh khắc nghệ thuật địa điểm Nhà Trai (White Palace)', '/mauve-theme/white-palace-etching.webp', '50% 50%', 'Nhà hàng White Palace'),
('footer_velvet_mobile', 'footer', 'Nền rèm nhung Chân trang (Điện thoại)', '/mauve-theme/footer-velvet-mobile.webp', '50% 50%', ''),
('footer_velvet_wide', 'footer', 'Nền rèm nhung Chân trang (Máy tính / Tablet)', '/mauve-theme/footer-velvet-wide.webp', '50% 50%', '')
ON CONFLICT (slot_key) DO NOTHING;

-- =============================================================================
-- 6. ALL 40 STUDIO GALLERY PHOTOS & CAMEO SLIDESHOW METADATA
-- =============================================================================
CREATE TABLE IF NOT EXISTS wedding_gallery_photos (
    photo_id integer PRIMARY KEY CHECK (photo_id > 0),
    sort_order smallint NOT NULL CHECK (sort_order > 0),
    src text NOT NULL,
    full_src text NOT NULL DEFAULT '',
    thumbnail_src text NOT NULL DEFAULT '',
    category text NOT NULL DEFAULT 'grand-hall' CHECK (category IN ('grand-hall', 'street-heritage', 'traditional', 'artistic')),
    object_position text NOT NULL DEFAULT '50% 28%',
    cameo_position text NOT NULL DEFAULT '50% 28%',
    cameo_zoom numeric(4, 2) NOT NULL DEFAULT 1.15,
    in_cameo boolean NOT NULL DEFAULT true,
    is_active boolean NOT NULL DEFAULT true,
    title_vi text NOT NULL DEFAULT '',
    caption_vi text NOT NULL DEFAULT '',
    title_en text NOT NULL DEFAULT '',
    caption_en text NOT NULL DEFAULT '',
    title_zh text NOT NULL DEFAULT '',
    caption_zh text NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wedding_gallery_photos_sort_idx
    ON wedding_gallery_photos (is_active, sort_order, photo_id);

INSERT INTO wedding_gallery_photos (
    photo_id, sort_order, src, full_src, thumbnail_src, category,
    object_position, cameo_position, cameo_zoom, in_cameo, is_active,
    title_vi, caption_vi, title_en, caption_en, title_zh, caption_zh
)
VALUES
(1, 1, '/photos/tuan-1515.webp', '/photos/studio/TUAN1515.webp', '/photos/thumbs/tuan-1515.webp', 'grand-hall', '50% 22%', '48% 8%', 1, true, true, 'Vén Khăn Voan Tình Yêu', 'Chàng rể dịu dàng nâng tà khăn voan trao ánh nhìn đắm say bên khung cửa sổ', 'Lifting the Bridal Veil', 'The groom gently lifts the veil with a loving gaze beside the window', '轻掀头纱', '新郎在窗畔温柔掀开头纱，目光深情而专注'),
(2, 2, '/photos/tuan-1157.webp', '/photos/studio/TUAN1157.webp', '/photos/thumbs/tuan-1157.webp', 'grand-hall', '50% 28%', '50% 34%', 1.18, true, true, 'Sánh Bước Thành Đôi', 'Khoảnh khắc thiêng liêng sánh bước bên nhau tại sảnh đường cổ kính', 'Walking Side by Side', 'A special moment walking side by side through the historic grand hall', '并肩同行', '在古典殿堂中，两人并肩走过这庄重而幸福的一刻'),
(3, 3, '/photos/tuan-0992.webp', '/photos/studio/TUAN0992.webp', '/photos/thumbs/tuan-0992.webp', 'grand-hall', '46% 38%', '49% 40%', 1.16, true, true, 'Tà Khăn Voan Bay', 'Gió cuốn tà khăn voan trắng bồng bềnh trong ánh sáng dịu êm', 'Flowing White Veil', 'A gentle breeze lifting the white bridal veil in soft light', '白纱轻扬', '微风轻拂洁白头纱，在柔和光影中温柔飘逸'),
(4, 4, '/photos/tuan-1196.webp', '/photos/studio/TUAN1196.webp', '/photos/thumbs/tuan-1196.webp', 'grand-hall', '50% 26%', '48% 54%', 1.22, true, true, 'Nụ Hôn Ngọt Ngào', 'Trao nhau nụ hôn say đắm dưới vòm thánh đường nguy nga', 'Sweet Kiss', 'Sharing a tender kiss beneath the majestic vaulted dome', '甜蜜一吻', '在宏伟穹顶之下定格深情甜蜜的一吻'),
(5, 5, '/photos/tuan-0923.webp', '/photos/studio/TUAN0923.webp', '/photos/thumbs/tuan-0923.webp', 'grand-hall', '50% 42%', '50% 36%', 1.18, true, true, 'Khoảnh Khắc Hoàng Gia', 'Toàn cảnh đại sảnh đường tráng lệ cùng nụ cười hạnh phúc rạng ngời', 'Royal Grandeur', 'A panoramic view of the grand hall lit up by radiant smiles', '华美殿堂', '恢弘大厅全景与新人灿烂幸福的笑容交相辉映'),
(6, 6, '/photos/tuan-0974.webp', '/photos/studio/TUAN0974.webp', '/photos/thumbs/tuan-0974.webp', 'grand-hall', '50% 34%', '50% 36%', 1.18, true, true, 'Chạm Vào Hạnh Phúc', 'Ánh mắt trao nhau ngọt ngào giữa bậc thang sảnh đường cổ điển', 'Touch of Happiness', 'Sweet, loving glances shared on the classical grand staircase', '触碰幸福', '在古典阶梯间深情对望，流露满满爱意'),
(7, 7, '/photos/tuan-0876.webp', '/photos/studio/TUAN0876.webp', '/photos/thumbs/tuan-0876.webp', 'grand-hall', '52% 22%', '50% 18%', 1.14, true, true, 'Điểm Tựa Bình Yên', 'Chàng rể đứng sau làm điểm tựa vững chãi cho nàng dâu', 'Quiet Reassurance', 'The groom stands behind the bride, a steady presence she can lean on', '安心依靠', '新郎伫立身后，成为新娘最温暖坚实的依靠'),
(8, 8, '/photos/tuan-1202.webp', '/photos/studio/TUAN1202.webp', '/photos/thumbs/tuan-1202.webp', 'grand-hall', '46% 24%', '46% 52%', 1.22, true, true, 'Giai Điệu Tình Yêu', 'Góc máy lãng mạn nâng niu từng khoảnh khắc chung đôi', 'Melody of Love', 'Romantic framing cherishing every moment side by side', '爱的旋律', '浪漫视角珍藏相依相伴的每一个美好瞬间'),
(9, 9, '/photos/tuan-1235.webp', '/photos/studio/TUAN1235.webp', '/photos/thumbs/tuan-1235.webp', 'grand-hall', '50% 28%', '50% 38%', 1.22, true, true, 'Ánh Mắt Say Đắm', 'Đôi mắt chứa chan niềm tin và tình yêu trọn vẹn', 'Devoted Gaze', 'Eyes brimming with trust and unconditional love', '深情凝望', '眼眸中盛满信任与圆满真挚的爱意'),
(10, 10, '/photos/tuan-1341.webp', '/photos/studio/TUAN1341.webp', '/photos/thumbs/tuan-1341.webp', 'grand-hall', '48% 36%', '50% 38%', 1.16, true, true, 'Vòng Xoay Hạnh Phúc', 'Góc nhìn từ trên cao ôm trọn vẻ đẹp cổ điển và tà váy cưới xòe rộng', 'Circle of Happiness', 'An overhead view embracing classical architecture and the flowing bridal gown', '幸福回旋', '俯瞰视角将古典建筑与盛放的裙摆尽收眼底'),
(11, 11, '/photos/tuan-1369.webp', '/photos/studio/TUAN1369.webp', '/photos/thumbs/tuan-1369.webp', 'grand-hall', '50% 28%', '51% 38%', 1.22, true, true, 'Nắm Tay Em Đi', 'Từng bậc thang nối dài bước đường tương lai của hai đứa mình', 'Take My Hand', 'Each step along the staircase leads toward our shared future', '执子之手', '每一级台阶都延伸向两人共同的美好未来'),
(12, 12, '/photos/tuan-1423.webp', '/photos/studio/TUAN1423.webp', '/photos/thumbs/tuan-1423.webp', 'grand-hall', '50% 24%', '50% 14%', 1.02, true, true, 'Nụ Cười Rạng Rỡ', 'Nụ cười tươi tắn thắp sáng cả không gian sảnh đường', 'Radiant Smiles', 'Bright, joyful smiles lighting up the entire grand hall', '笑靥如花', '灿烂明媚的笑容点亮整座古典礼堂'),
(13, 13, '/photos/tuan-1514.webp', '/photos/studio/TUAN1514.webp', '/photos/thumbs/tuan-1514.webp', 'grand-hall', '50% 38%', '50% 38%', 1.15, false, true, 'Bình Yên Bên Ban Công', 'Những phút giây tựa vào ban công trò chuyện đầy tình tứ', 'Serene Balcony Moments', 'Quiet, affectionate conversation on the balcony', '露台絮语', '凭栏相依，在静谧时光里轻声细语'),
(14, 14, '/photos/tuan-0998.webp', '/photos/studio/TUAN0998.webp', '/photos/thumbs/tuan-0998.webp', 'grand-hall', '50% 30%', '50% 34%', 1.22, true, true, 'Bàn Tay Nắm Chặt', 'Nắm chặt tay nhau cùng bước qua mọi thăng trầm cuộc sống', 'Hands Intertwined', 'Holding hands tightly through life’s ups and downs', '十指紧扣', '紧握彼此双手，携手走过人生的起伏'),
(15, 15, '/photos/tuan-1212.webp', '/photos/studio/TUAN1212.webp', '/photos/thumbs/tuan-1212.webp', 'grand-hall', '50% 44%', '50% 44%', 1.15, false, true, 'Bước Chân Chung Đôi', 'Bước đi bên nhau trong niềm hân hoan của ngày trọng đại', 'Steps Together', 'Walking side by side in the joy of our milestone celebration', '携手同行', '满怀大喜之日的欢欣，并肩迈步向前'),
(16, 16, '/photos/tuan-0782.webp', '/photos/studio/TUAN0782.webp', '/photos/thumbs/tuan-0782.webp', 'grand-hall', '45% 22%', '45% 22%', 1.15, false, true, 'Nàng Dâu Kiều Diễm', 'Nụ cười rạng ngời và nét đẹp dịu dàng của cô dâu Thu Hiền', 'Graceful Bride', 'Radiant smile and gentle beauty of Bride Thu Hien', '明艳新娘', '新娘秋贤温婉动人的气质与灿烂笑容'),
(17, 17, '/photos/tuan-1682.webp', '/photos/studio/TUAN1682.webp', '/photos/thumbs/tuan-1682.webp', 'grand-hall', '55% 22%', '55% 22%', 1.15, false, true, 'Phong Độ Chú Rể', 'Chân dung lịch lãm, ấm áp của chú rể Đình Huy', 'Dashing Groom', 'Warm, refined portrait of Groom Dinh Huy', '温润新郎', '新郎廷辉优雅俊朗而温暖的肖像'),
(18, 18, '/photos/tuan-1664.webp', '/photos/studio/TUAN1664.webp', '/photos/thumbs/tuan-1664.webp', 'grand-hall', '50% 24%', '50% 24%', 1.15, false, true, 'Bên Khung Cửa Sổ Vòm', 'Dáng hình thanh lịch của chàng rể bên khung cửa sổ vòm đón nắng', 'By the Arched Window', 'Refined silhouette of the groom beside the sunlit arched window', '拱窗沐光', '新郎伫立在洒满暖阳的拱形窗畔，尽显儒雅风度'),
(19, 19, '/photos/tuan-0389.webp', '/photos/studio/TUAN0389.webp', '/photos/thumbs/tuan-0389.webp', 'street-heritage', '48% 20%', '50% 18%', 1.04, true, true, 'Tình Say', 'Ánh nhìn trìu mến và nụ cười hạnh phúc bên nhau giữa phố cổ', 'Fond Affection', 'Tender glances and happy smiles together along the heritage street', '情深意浓', '在古街上相视而笑，眼中满是柔情与幸福'),
(20, 20, '/photos/tuan-0269.webp', '/photos/studio/TUAN0269.webp', '/photos/thumbs/tuan-0269.webp', 'street-heritage', '50% 28%', '50% 34%', 1.18, true, true, 'Vòng Tay Ấm Áp', 'Cái ôm dịu dàng xua tan mọi âu lo phố thị', 'Warm Embrace', 'A gentle embrace that melts away the worries of city life', '温暖相拥', '温柔的拥抱驱散了都市的喧嚣与烦忧'),
(21, 21, '/photos/tuan-0150.webp', '/photos/studio/TUAN0150.webp', '/photos/thumbs/tuan-0150.webp', 'street-heritage', '48% 42%', '51% 46%', 1.24, true, true, 'Thanh Xuân Có Nhau', 'Cùng nhau băng qua phố xá với nụ cười ngập tràn sức trẻ', 'Youth Together', 'Crossing the lively city street with bright, youthful smiles', '青春有你', '携手走过繁华街道，绽放充满朝气的笑容'),
(22, 22, '/photos/tuan-0229.webp', '/photos/studio/TUAN0229.webp', '/photos/thumbs/tuan-0229.webp', 'street-heritage', '50% 40%', '48% 52%', 1.2, true, true, 'Vũ Điệu Ban Mai', 'Nắng mai rọi sáng niềm hạnh phúc ngập tràn đôi mắt', 'Morning Dance', 'Morning sunlight illuminating the boundless joy in their eyes', '晨光之舞', '清晨暖阳映照着眼眸中满溢的幸福'),
(23, 23, '/photos/tuan-0058.webp', '/photos/studio/TUAN0058.webp', '/photos/thumbs/tuan-0058.webp', 'street-heritage', '50% 34%', '48% 36%', 1.14, true, true, 'Ngoại Cảnh Phố Thị', 'Dạo bước bên kiến trúc cổ kính giữa lòng thành phố phồn hoa', 'City Heritage Stroll', 'Strolling beside timeless architecture in the heart of the vibrant city', '漫步城央', '在繁华都市中心漫步于古典建筑之间'),
(24, 24, '/photos/tuan-0375.webp', '/photos/studio/TUAN0375.webp', '/photos/thumbs/tuan-0375.webp', 'street-heritage', '50% 38%', '48% 46%', 1.24, true, true, 'Những Hàng Cột Đá', 'Dạo bước thong dong bên những hàng cột đá uy nghiêm', 'Stone Colonnade', 'Walking leisurely beside stately classical stone columns', '古典石廊', '在庄重典雅的石柱长廊旁悠然漫步'),
(25, 25, '/photos/tuan-0558.webp', '/photos/studio/TUAN0558.webp', '/photos/thumbs/tuan-0558.webp', 'street-heritage', '50% 34%', '50% 38%', 1.18, true, true, 'Hiện Đại & Năng Động', 'Tự tin thể hiện cá tính trong từng khung hình nghệ thuật', 'Modern & Vibrant', 'Confident individuality shining through every artistic frame', '时尚活力', '在每一帧艺术画面中自信展现独特个性'),
(26, 26, '/photos/tuan-0620.webp', '/photos/studio/TUAN0620.webp', '/photos/thumbs/tuan-0620.webp', 'street-heritage', '50% 34%', '46% 50%', 1.2, true, true, 'Nụ Cười Tỏa Nắng', 'Niềm vui tự nhiên, mộc mạc và chân thành nhất', 'Sunlit Laughter', 'Pure, natural, and heartfelt joy shared together', '阳光笑颜', '最自然纯真、发自内心的欢乐时刻'),
(27, 27, '/photos/tuan-0544.webp', '/photos/studio/TUAN0544.webp', '/photos/thumbs/tuan-0544.webp', 'street-heritage', '50% 42%', '50% 42%', 1.15, false, true, 'Cá Tính & Phong Cách', 'Khoảnh khắc độc đáo, hiện đại và tràn đầy phong cách riêng', 'Distinctive Style', 'A bold, contemporary moment filled with signature charm', '摩登格调', '独具匠心、充满现代时尚魅力的定格瞬间'),
(28, 28, '/photos/tuan-0654.webp', '/photos/studio/TUAN0654.webp', '/photos/thumbs/tuan-0654.webp', 'street-heritage', '54% 32%', '50% 38%', 1.2, true, true, 'Nghịch Ngợm & Đáng Yêu', 'Những khoảnh khắc đùa vui đáng yêu của hai đứa', 'Playful & Sweet', 'Lighthearted, adorable moments of laughter between the two of us', '俏皮甜蜜', '属于两人轻松欢快又可爱的嬉笑瞬间'),
(29, 29, '/photos/tuan-0733.webp', '/photos/studio/TUAN0733.webp', '/photos/thumbs/tuan-0733.webp', 'street-heritage', '50% 18%', '50% 18%', 1.15, false, true, 'Góc Nghiêng Bản Lĩnh', 'Khí chất lịch thiệp của chú rể Đình Huy', 'Composed Profile', 'Gentlemanly poise and charisma of Groom Dinh Huy', '儒雅侧影', '新郎廷辉沉稳绅士的优雅气质'),
(30, 30, '/photos/tuan-0728.webp', '/photos/studio/TUAN0728.webp', '/photos/thumbs/tuan-0728.webp', 'street-heritage', '50% 24%', '50% 24%', 1.15, false, true, 'Tự Tin Bước Đi', 'Chàng rể trẻ trung, bản lĩnh tiến về phía tương lai', 'Confident Stride', 'The young groom stepping confidently toward a bright future', '笃定前行', '年轻自信的新郎满怀热忱迈向美好未来'),
(31, 31, '/photos/tuan-2031.webp', '/photos/studio/TUAN2031.webp', '/photos/thumbs/tuan-2031.webp', 'traditional', '50% 26%', '50% 36%', 1.2, true, true, 'Gắn Kết Trọn Đời', 'Giao thoa giữa nét truyền thống trang trọng và tình yêu hiện đại', 'Lifelong Bond', 'A harmonious blend of solemn tradition and modern romance', '百年好合', '庄重传统礼韵与现代真挚爱情的美好交融'),
(32, 32, '/photos/tuan-2135.webp', '/photos/studio/TUAN2135.webp', '/photos/thumbs/tuan-2135.webp', 'traditional', '52% 20%', '50% 16%', 1.02, true, true, 'Trọn Vẹn Yêu Thương', 'Ánh mắt trao nhau đong đầy sự chở che và thấu hiểu', 'Wholehearted Love', 'Shared glances filled with tender care and deep understanding', '情深意长', '目光交汇间尽是温柔呵护与彼此默契'),
(33, 33, '/photos/tuan-2015.webp', '/photos/studio/TUAN2015.webp', '/photos/thumbs/tuan-2015.webp', 'traditional', '50% 28%', '50% 36%', 1.2, true, true, 'Áo Dài Duyên Dáng', 'Duyên dáng trong tà áo dài trắng truyền thống kết hợp khăn voan', 'Graceful Ao Dai', 'Timeless elegance in a traditional white Ao Dai paired with a bridal veil', '温婉奥黛', '传统白色越南奥黛搭配轻盈头纱的曼妙风姿'),
(34, 34, '/photos/tuan-2109.webp', '/photos/studio/TUAN2109.webp', '/photos/thumbs/tuan-2109.webp', 'traditional', '48% 30%', '49% 34%', 1.18, true, true, 'Hành Lang Kỷ Niệm', 'Sải bước trong hành lang hoa văn cổ xưa đầy hoài niệm', 'Corridor of Memories', 'Walking down a nostalgic heritage corridor adorned with vintage patterns', '时光回廊', '漫步在充满复古花纹与怀旧韵味的长廊'),
(35, 35, '/photos/tuan-2171.webp', '/photos/studio/TUAN2171.webp', '/photos/thumbs/tuan-2171.webp', 'traditional', '50% 36%', '51% 42%', 1.22, true, true, 'Bên Nhau Bình Yên', 'Khoảnh khắc bình yên và ấm áp bên người bạn đời', 'Peaceful Together', 'A quiet, heartwarming moment beside a lifelong partner', '岁月静好', '与相伴一生的挚爱共度宁静温馨时光'),
(36, 36, '/photos/tuan-1817.webp', '/photos/studio/TUAN1817.webp', '/photos/thumbs/tuan-1817.webp', 'traditional', '50% 22%', '50% 22%', 1.15, false, true, 'Nét Đẹp Duyên Quê', 'Vẻ đẹp thuần khiết, dịu dàng của cô dâu Việt Nam', 'Pure Vietnamese Charm', 'Pure, gentle grace of a Vietnamese bride in traditional attire', '东方温婉', '越南新娘纯净柔美、温婉动人的传统风采'),
(37, 37, '/photos/tuan-9751.webp', '/photos/studio/TUAN9751.webp', '/photos/thumbs/tuan-9751.webp', 'artistic', '52% 22%', '50% 14%', 1, true, true, 'Thanh Lịch & Sang Trọng', 'Nụ cười rạng rỡ và ánh nhìn đắm say trong từng đường nét', 'Refined Elegance', 'Radiant smiles and affectionate glances in every graceful detail', '高雅风姿', '灿烂笑容与深情目光勾勒出隽永高雅格调'),
(38, 38, '/photos/tuan-9792.webp', '/photos/studio/TUAN9792.webp', '/photos/thumbs/tuan-9792.webp', 'artistic', '50% 26%', '50% 28%', 1.14, true, true, 'Hẹn Ước Trăm Năm', 'Khoác tay nhau bước vào ngưỡng cửa hôn nhân viên mãn', 'Forever Vow', 'Arm in arm stepping across the threshold of a fulfilling marriage', '白首之约', '挽手并肩迈入美满幸福的婚姻殿堂'),
(39, 39, '/photos/tuan-9741.webp', '/photos/studio/TUAN9741.webp', '/photos/thumbs/tuan-9741.webp', 'artistic', '50% 30%', '50% 30%', 1.15, false, true, 'Khoảnh Khắc Nghệ Thuật', 'Nét nghệ thuật độc đáo: thời gian lướt qua nhưng tình yêu vẫn ở lại', 'Artistic Moment', 'An artful moment in which time slips by and love endures', '光影定格', '光影流转间时光匆匆掠过，唯有真爱恒久驻留'),
(40, 40, '/photos/tuan-9722.webp', '/photos/studio/TUAN9722.webp', '/photos/thumbs/tuan-9722.webp', 'artistic', '46% 24%', '46% 24%', 1.15, false, true, 'Kiêu Sa Nàng Dâu', 'Vóc dáng kiêu sa của cô dâu trong chiếc đầm đuôi cá ren cao cấp', 'Poised Bridal Silhouette', 'Regal silhouette of the bride in a couture lace mermaid gown', '曼妙身姿', '高定蕾丝鱼尾婚纱映衬新娘绰约高贵身姿')
ON CONFLICT (photo_id) DO NOTHING;

-- =============================================================================
-- 7. LOVE STORY TIMELINE MILESTONES & PHOTOS (VI / EN / ZH)
-- =============================================================================
CREATE TABLE IF NOT EXISTS wedding_story_milestones (
    sort_order smallint PRIMARY KEY CHECK (sort_order > 0),
    year_label text NOT NULL,
    image_src text NOT NULL,
    object_position text NOT NULL DEFAULT '50% 25%',
    title_vi text NOT NULL,
    subtitle_vi text NOT NULL DEFAULT '',
    description_vi text NOT NULL DEFAULT '',
    title_en text NOT NULL DEFAULT '',
    subtitle_en text NOT NULL DEFAULT '',
    description_en text NOT NULL DEFAULT '',
    title_zh text NOT NULL DEFAULT '',
    subtitle_zh text NOT NULL DEFAULT '',
    description_zh text NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO wedding_story_milestones (
    sort_order, year_label, image_src, object_position,
    title_vi, subtitle_vi, description_vi,
    title_en, subtitle_en, description_en,
    title_zh, subtitle_zh, description_zh
)
VALUES
(1, '2022', '/photos/tuan-0389.webp', '50% 20%', 'Lần Đầu Gặp Gỡ', 'Một chiều thu dịu dàng tại góc quán quen', 'Chúng mình tình cờ gặp nhau tại một buổi workshop nghệ thuật. Ánh nhìn đầu tiên, nụ cười bỡ ngỡ và câu chuyện kéo dài đến khi phố xá đã lên đèn.', 'When We First Met', 'A gentle autumn afternoon at a familiar café', 'We met by chance at an art workshop. There were first glances, shy smiles, and a conversation that lasted until the city lights came on.', '初次相遇', '一个温柔的秋日下午，在熟悉的小店一角', '在一场艺术工作坊中不期而遇。初见的目光、羞涩的微笑，让畅谈一直延续到华灯初上。'),
(2, '2023', '/photos/tuan-0269.webp', '50% 28%', 'Hẹn Hò & Gắn Kết', 'Khi hai trái tim cùng chung nhịp đập', 'Buổi hẹn hò chính thức đầu tiên với bao bồi hồi rung động. Những lời sẻ chia chân thành về ước mơ và tương lai đã gắn kết hai tâm hồn lại gần nhau hơn.', 'Falling In Love', 'When two hearts harmonized into one melody', 'Our first official date filled with excitement. Sincere conversations about dreams and our future drew our souls closer than ever.', '相恋相惜', '两颗心同频共振的美好时刻', '第一次正式约会满载心动与欢喜。关于梦想与未来的真诚倾诉，让彼此的心紧紧相连。'),
(3, '2025', '/photos/tuan-0923.webp', '50% 42%', 'Trưởng Thành Bên Nhau', 'Vượt qua thử thách và cùng nhau đi khắp nơi', 'Cùng nhau đi qua nhiều vùng đất mới, học cách thấu hiểu, kiên nhẫn và luôn là điểm tựa bình yên nhất của nhau trong mọi chặng đường.', 'Growing Together', 'Facing challenges and exploring new places together', 'Traveling hand in hand across new places, learning empathy and patience, and becoming each other’s most peaceful sanctuary.', '携手成长', '并肩走过风雨，看遍世间风景', '一起走过许多崭新的地方，学会理解、包容与耐心，成为彼此最安心的港湾。'),
(4, '2026', '/photos/tuan-1196.webp', '50% 24%', 'Lời Hứa Trọn Đời', 'Khoảnh khắc thiêng liêng dưới ánh hoàng hôn', 'Dưới ánh hoàng hôn rực rỡ, chiếc nhẫn được trao đi cùng lời hẹn ước trăm năm. Giọt nước mắt hạnh phúc và nụ cười rạng ngời: "Em đồng ý!".', 'A Lifelong Promise', 'A sacred moment beneath a golden sunset', 'Under a glowing sunset, a ring was offered with a lifelong promise. Then came tears of joy, a radiant smile, and a heartfelt “Yes!”', '一生承诺', '夕阳余晖下的浪漫求婚', '在璀璨的晚霞下，戒指与相守一生的诺言一同献上，幸福的泪光化作最甜美的一句：“我愿意！”'),
(5, '2027', '/photos/tuan-2031.webp', '50% 26%', 'Ngày Chung Đôi', 'Khởi đầu cho chương hạnh phúc trăm năm', 'Ngày 17.01.2027, trong sự chúc phúc của hai bên gia đình và bè bạn, Thu Hiền & Đình Huy chính thức nắm tay nhau bước vào ngưỡng cửa hôn nhân.', 'Our Wedding Day', 'The beginning of our lifelong chapter together', 'On January 17, 2027, surrounded by the blessings of our beloved families and friends, Thu Hien & Dinh Huy step hand in hand into marriage.', '喜结连理', '开启百年好合的幸福新篇', '2027年01月17日，在双方家人与挚友的祝福声中，秋贤与廷辉正式携手步入婚姻殿堂。')
ON CONFLICT (sort_order) DO NOTHING;

-- =============================================================================
-- 8. AUXILIARY & SHARED UI CONTENT ACROSS LANGUAGES (VI / EN / ZH)
-- =============================================================================
CREATE TABLE IF NOT EXISTS wedding_auxiliary_content (
    locale text PRIMARY KEY CHECK (locale IN ('vi', 'en', 'zh')),
    announcement_line1 text NOT NULL DEFAULT '',
    announcement_line2 text NOT NULL DEFAULT '',
    quote_line1 text NOT NULL DEFAULT '',
    quote_line2 text NOT NULL DEFAULT '',
    countdown_script text NOT NULL DEFAULT '',
    rsvp_quote text NOT NULL DEFAULT '',
    footer_line1 text NOT NULL DEFAULT '',
    footer_line2 text NOT NULL DEFAULT '',
    footer_thank_you text NOT NULL DEFAULT 'Thank you!',
    envelope_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(envelope_texts) = 'object'),
    hero_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(hero_texts) = 'object'),
    countdown_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(countdown_texts) = 'object'),
    formal_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(formal_texts) = 'object'),
    scratch_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(scratch_texts) = 'object'),
    schedule_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(schedule_texts) = 'object'),
    venue_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(venue_texts) = 'object'),
    gallery_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(gallery_texts) = 'object'),
    rsvp_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(rsvp_texts) = 'object'),
    quick_actions_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(quick_actions_texts) = 'object'),
    seo_texts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(seo_texts) = 'object'),
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO wedding_auxiliary_content (
    locale,
    announcement_line1, announcement_line2, quote_line1, quote_line2,
    countdown_script, rsvp_quote, footer_line1, footer_line2, footer_thank_you,
    envelope_texts, hero_texts, countdown_texts, formal_texts, scratch_texts,
    schedule_texts, venue_texts, gallery_texts, rsvp_texts, quick_actions_texts, seo_texts
)
VALUES
('vi', 'KÍNH MỜI QUÝ KHÁCH DỰ TIỆC CHUNG VUI', 'CỦA GIA ĐÌNH CHÚNG TÔI', 'Tình yêu và sự gắn kết đưa hai trái tim về chung một mái nhà,', 'rất mong sự hiện diện của Quý Khách để cùng sẻ chia khoảnh khắc ý nghĩa này.', 'Hẹn sớm gặp bạn!', '“Sự hiện diện và lời chúc phúc của Quý khách là niềm vinh hạnh to lớn cho gia đình chúng mình.”', 'Cảm ơn Quý khách đã hiện diện và cùng chia sẻ niềm vui trong ngày đặc biệt này.', 'Sự hiện diện của Quý khách chính là món quà ý nghĩa nhất dành cho chúng tôi.', 'Thank you!', '{"salutation":"Trân Trọng Kính Mời","defaultGuest":"Quý Khách Quý","tapToOpen":"Chạm vào con dấu để mở thiệp","subHeader":"KÍNH BÁO TIN VUI"}'::jsonb, '{"subtitle":"Save the Date","scroll":"Cuộn xuống để khám phá"}'::jsonb, '{"heading":"Đếm Ngược","seeYouSoonGuest":"Hẹn sớm gặp {guest}!","days":"NGÀY","hours":"GIỜ","minutes":"PHÚT","seconds":"GIÂY"}'::jsonb, '{"brideSideTitle":"NHÀ GÁI","groomSideTitle":"NHÀ TRAI","honorTag":"TRÂN TRỌNG KÍNH MỜI","defaultGuest":"Quý Khách Quý","venueIntro":"Tổ chức tại","directionsBtn":"CHỈ ĐƯỜNG"}'::jsonb, '{"promptLine1":"Cào nhẹ để","promptLine2":"mở ảnh cưới","tapFallback":"Chạm mở nhanh","brideRevealedCaption":"Khoảnh khắc chung đôi • Thu Hiền & Đình Huy","groomRevealedCaption":"Khoảnh khắc chung đôi • Đình Huy & Thu Hiền"}'::jsonb, '{"headingTop":"Lịch","headingBottom":"Trình"}'::jsonb, '{"heading":"Địa Điểm","mapLoading":"Đang tải bản đồ...","addressTitle":"Địa Chỉ Tổ Chức"}'::jsonb, '{"title":"Album Ảnh Cưới","brideIntro":"Những khoảnh khắc đong đầy yêu thương của Thu Hiền & Đình Huy.","groomIntro":"Những khoảnh khắc đong đầy yêu thương của Đình Huy & Thu Hiền.","expandBtn":"Phóng To Ảnh","closeLabel":"Đóng xem ảnh","prevLabel":"Ảnh trước","nextLabel":"Ảnh tiếp theo","lightboxSwipeHint":"Vuốt sang trái hoặc phải để chuyển ảnh","categories":{"all":"Tất Cả","grand-hall":"Sảnh Hoàng Gia","street-heritage":"Phố Cổ & Di Sản","traditional":"Lễ Phục Truyền Thống","artistic":"Nghệ Thuật"}}'::jsonb, '{"formTitle":"Xác Nhận Tham Dự","nameLabel":"Họ và Tên của bạn *","namePlaceholder":"Ví dụ: Nguyễn Văn Nam","sideLabel":"Bạn là khách của ai? *","sideBride":"Nhà Gái (Cô Dâu)","sideGroom":"Nhà Trai (Chú Rể)","sideMutual":"Cả hai (Bạn chung)","messageLabel":"Gửi lời chúc mừng đến cặp đôi","messagePlaceholder":"Gửi lời chúc mừng...","submitBtn":"TÔI SẼ ĐẾN CHUNG VUI","confirming":"Đang gửi xác nhận...","successHeading":"RẤT HÂN HẠNH ĐƯỢC ĐÓN TIẾP BẠN!","thankYou":"Trân trọng cảm ơn,","successMsg":"“Cảm ơn bạn đã xác nhận tham dự. Gia đình rất mong chờ được đón tiếp và chung vui cùng bạn trong ngày trọng đại!”","guestLabel":"Khách mời:","sideSummary":"Khách của:","messageSummary":"Lời chúc:","statusLabel":"Tình trạng:","statusConfirmed":"Đã xác nhận tham dự ✓"}'::jsonb, '{"callBtn":"Gọi điện","directionsBtn":"Chỉ đường","header":"LIÊN HỆ TRỰC TIẾP","brideLabel":"Cô Dâu","groomLabel":"Chú Rể","callBadge":"Gọi","musicPlay":"Phát nhạc nền","musicMute":"Tắt nhạc nền"}'::jsonb, '{"bridePageTitle":"Lễ Vu Quy | Thu Hiền & Đình Huy • 17.01.2027","groomPageTitle":"Lễ Thành Hôn | Đình Huy & Thu Hiền • 24.01.2027","brideDescription":"Trân trọng kính mời Quý Khách đến dự tiệc mừng Lễ Vu Quy của chúng mình.","groomDescription":"Trân trọng kính mời Quý Khách đến dự tiệc mừng Lễ Thành Hôn của chúng mình tại Nhà Hàng White Palace."}'::jsonb),
('en', 'YOU ARE CORDIALLY INVITED TO', 'OUR FAMILY''S WEDDING RECEPTION', 'Love and devotion bring two hearts together under one roof,', 'we warmly hope for your presence to share this meaningful moment with our family.', 'See you soon!', '“Your presence and heartfelt blessings are the greatest honor for our families.”', 'Thank you for your presence and for sharing the joy with us on this special day.', 'Your presence is truly the most meaningful gift to us.', 'Thank you!', '{"salutation":"Cordially Invited","defaultGuest":"Distinguished Guest","tapToOpen":"Tap the seal to open the invitation","subHeader":"JOYFULLY ANNOUNCING OUR WEDDING"}'::jsonb, '{"subtitle":"Save the Date","scroll":"Scroll to explore"}'::jsonb, '{"heading":"Countdown","seeYouSoonGuest":"See you soon, {guest}!","days":"DAYS","hours":"HOURS","minutes":"MINUTES","seconds":"SECONDS"}'::jsonb, '{"brideSideTitle":"BRIDE''S FAMILY","groomSideTitle":"GROOM''S FAMILY","honorTag":"CORDIALLY INVITED","defaultGuest":"Distinguished Guest","venueIntro":"Held at","directionsBtn":"GET DIRECTIONS"}'::jsonb, '{"promptLine1":"Scratch","promptLine2":"to reveal","tapFallback":"Tap to reveal","brideRevealedCaption":"Cherished Moments • Thu Hien & Dinh Huy","groomRevealedCaption":"Cherished Moments • Dinh Huy & Thu Hien"}'::jsonb, '{"headingTop":"The","headingBottom":"Day"}'::jsonb, '{"heading":"Location","mapLoading":"Loading map...","addressTitle":"Venue Address"}'::jsonb, '{"title":"Wedding Photo Album","brideIntro":"Cherished moments of Thu Hien & Dinh Huy.","groomIntro":"Cherished moments of Dinh Huy & Thu Hien.","expandBtn":"Expand Photo","closeLabel":"Close photo viewer","prevLabel":"Previous photo","nextLabel":"Next photo","lightboxSwipeHint":"Swipe left or right to browse photos","categories":{"all":"All Photos","grand-hall":"Royal Hall","street-heritage":"Heritage & Street","traditional":"Traditional Ao Dai","artistic":"Artistic Portraits"}}'::jsonb, '{"formTitle":"Confirm Attendance","nameLabel":"Your Full Name *","namePlaceholder":"e.g. Emily Johnson / Nguyen Van Nam","sideLabel":"Whose guest are you? *","sideBride":"Bride''s Side","sideGroom":"Groom''s Side","sideMutual":"Both / Mutual Friends","messageLabel":"Wedding Wish / Message for the Couple","messagePlaceholder":"Write your wedding wishes here...","submitBtn":"YES, I''LL BE THERE","confirming":"Submitting confirmation...","successHeading":"WE''RE HONORED TO WELCOME YOU!","thankYou":"Warmest thanks,","successMsg":"“Thank you for confirming your attendance. Our family looks forward to celebrating this joyful day with you!”","guestLabel":"Guest:","sideSummary":"Guest of:","messageSummary":"Wish:","statusLabel":"Status:","statusConfirmed":"Attendance Confirmed ✓"}'::jsonb, '{"callBtn":"Call","directionsBtn":"Directions","header":"DIRECT CONTACT","brideLabel":"Bride","groomLabel":"Groom","callBadge":"Call","musicPlay":"Play background music","musicMute":"Mute background music"}'::jsonb, '{"bridePageTitle":"Bride''s Wedding Invitation | Thu Hien & Dinh Huy • 17.01.2027","groomPageTitle":"Groom''s Wedding Invitation | Dinh Huy & Thu Hien • 24.01.2027","brideDescription":"We warmly invite you to our wedding reception, hosted by the bride''s family.","groomDescription":"We warmly invite you to our evening wedding banquet at White Palace."}'::jsonb),
('zh', '谨定良辰 • 诚邀莅临', '共赴我们全家的婚礼喜宴', '爱与缘分让两颗心携手同心、共筑温馨家园，', '我们全家诚挚期盼您的莅临，共同分享这份珍贵而美好的喜悦。', '期待与您相见！', '“您的莅临与诚挚祝福，是我们全家人莫大的荣幸与喜悦。”', '感谢您的莅临，与我们共同分享这特别之日的喜悦。', '您的到来，便是赐予我们最珍贵、最有意义的礼物。', 'Thank you!', '{"salutation":"诚挚邀请","defaultGuest":"尊贵的宾客","tapToOpen":"轻触火漆印开启请柬","subHeader":"喜结良缘 • 诚挚邀请"}'::jsonb, '{"subtitle":"Save the Date","scroll":"向下滑动探索"}'::jsonb, '{"heading":"婚礼倒计时","seeYouSoonGuest":"期待与 {guest} 相见！","days":"天","hours":"时","minutes":"分","seconds":"秒"}'::jsonb, '{"brideSideTitle":"女方家长","groomSideTitle":"男方家长","honorTag":"诚挚敬邀","defaultGuest":"尊贵的宾客","venueIntro":"席设于","directionsBtn":"地图导航"}'::jsonb, '{"promptLine1":"轻刮开启","promptLine2":"新人合影","tapFallback":"轻触直接揭晓","brideRevealedCaption":"幸福瞬间 · 秋贤 & 廷辉","groomRevealedCaption":"幸福瞬间 · 廷辉 & 秋贤"}'::jsonb, '{"headingTop":"婚礼","headingBottom":"流程"}'::jsonb, '{"heading":"喜宴地点","mapLoading":"正在加载地图...","addressTitle":"喜宴地址"}'::jsonb, '{"title":"婚纱纪念相册","brideIntro":"记录秋贤与廷辉充满爱意的美好瞬间。","groomIntro":"记录廷辉与秋贤充满爱意的美好瞬间。","expandBtn":"全屏查看","closeLabel":"关闭图片预览","prevLabel":"上一张照片","nextLabel":"下一张照片","lightboxSwipeHint":"左右滑动切换照片","categories":{"all":"全部照片","grand-hall":"古典殿堂","street-heritage":"古街与文化遗产","traditional":"越南传统奥黛","artistic":"艺术写真"}}'::jsonb, '{"formTitle":"出席回执确认","nameLabel":"您的姓名 *","namePlaceholder":"例如：王伟、李明","sideLabel":"您是哪一方的宾客？*","sideBride":"女方亲友（新娘方）","sideGroom":"男方亲友（新郎方）","sideMutual":"双方共同好友","messageLabel":"送给新人的祝福寄语","messagePlaceholder":"请写下您送给新人的新婚祝福…","submitBtn":"确认出席喜宴","confirming":"正在提交回执...","successHeading":"衷心期待您的莅临！","thankYou":"诚挚感谢，","successMsg":"“感谢您确认出席！我们与家人满怀喜悦，期待在婚礼当天欢迎您的到来！”","guestLabel":"尊贵宾客：","sideSummary":"所属亲友：","messageSummary":"祝福语：","statusLabel":"回执状态：","statusConfirmed":"已确认出席 ✓"}'::jsonb, '{"callBtn":"电话联系","directionsBtn":"地图导航","header":"直接联系新人","brideLabel":"新娘","groomLabel":"新郎","callBadge":"拨打","musicPlay":"播放背景音乐","musicMute":"静音背景音乐"}'::jsonb, '{"bridePageTitle":"女方婚礼请柬｜秋贤与廷辉 · 2027.01.17","groomPageTitle":"新婚喜宴请柬｜廷辉与秋贤 · 2027.01.24","brideDescription":"谨以满怀喜悦之心，诚邀您拨冗莅临参加女方婚礼仪式暨喜宴，共证幸福时刻。","groomDescription":"谨以满怀喜悦之心，诚邀您拨冗莅临 White Palace 宴会厅参加我们的新婚晚宴，共证幸福时刻。"}'::jsonb)
ON CONFLICT (locale) DO NOTHING;

-- =============================================================================
-- 9. BOOTSTRAP INITIAL CMS SETTINGS SNAPSHOT (Preserves existing revision if set)
-- =============================================================================
INSERT INTO wedding_cms_settings (id, revision, settings)
VALUES (1, 1, '{"theme":{"ivory":"#E8E1E8","champagne":"#D8CDD5","pearl":"#F3EEF3","navy":"#453E4B","gold":"#8F7E89","slate":"#6B7084","monogram":"HH","creditLabel":"Hoàng Huynh","creditUrl":"https://hoanghuynh-portfolio.netlify.app/"},"music":{"defaultSongId":"young-and-beautiful","brideDefaultSongId":"","groomDefaultSongId":""},"media":{"formal_photo":{"src":"/photos/tuan-0992.webp","position":"48% 42%","alt":"Thu Hiền & Đình Huy trên cầu thang hoàng gia","label":"Ảnh cưới chính trên Thiệp Mời (Formal Card)","category":"portrait"},"couple_photo":{"src":"/photos/tuan-1515.webp","position":"48% 8%","alt":"Khoảnh khắc chung đôi Thu Hiền & Đình Huy","label":"Ảnh mở màn khung Cào Nhẹ Mở Ảnh Cưới (Cameo Portrait)","category":"scratch"},"hero_main":{"src":"/photos/tuan-0923.webp","position":"48% 38%","alt":"Đình Huy và Thu Hiền hạnh phúc tay trong tay","label":"Ảnh đại diện chia sẻ liên kết & Hero (OG / Hero Photo)","category":"hero"},"bride_avatar":{"src":"/bride.webp","position":"50% 25%","alt":"Cô dâu Nguyễn Thị Thu Hiền","label":"Ảnh đại diện Cô dâu (Liên hệ nhanh)","category":"portrait"},"groom_avatar":{"src":"/groom.webp","position":"50% 25%","alt":"Chú rể Trần Lê Đình Huy","label":"Ảnh đại diện Chú rể (Liên hệ nhanh)","category":"portrait"},"hero_card_bg":{"src":"/mauve-theme/embossed-rose-card.webp?v=7","position":"50% 50%","alt":"","label":"Nền giấy hoa hồng dập nổi Bìa Mở Đầu (Điện thoại)","category":"hero"},"hero_card_bg_tablet":{"src":"/mauve-theme/embossed-rose-card-tablet.webp?v=6","position":"50% 50%","alt":"","label":"Nền giấy hoa hồng dập nổi Bìa Mở Đầu (Tablet)","category":"hero"},"hero_card_bg_wide":{"src":"/mauve-theme/embossed-rose-card-wide.webp?v=6","position":"50% 50%","alt":"","label":"Nền giấy hoa hồng dập nổi Bìa Mở Đầu (Máy tính)","category":"hero"},"envelope_pocket":{"src":"/mauve-theme/petal-envelope.webp?v=4","position":"50% 50%","alt":"","label":"Thân dưới phong bì cánh hoa (Điện thoại)","category":"envelope"},"envelope_pocket_wide":{"src":"/mauve-theme/petal-envelope-wide.webp?v=4","position":"50% 50%","alt":"","label":"Thân dưới phong bì cánh hoa (Máy tính)","category":"envelope"},"envelope_flap":{"src":"/mauve-theme/petal-flap-top.webp?v=4","position":"50% 50%","alt":"","label":"Nắp trên phong bì cánh hoa (Điện thoại)","category":"envelope"},"envelope_flap_wide":{"src":"/mauve-theme/petal-flap-top-wide.webp?v=4","position":"50% 50%","alt":"","label":"Nắp trên phong bì cánh hoa (Máy tính)","category":"envelope"},"wax_seal":{"src":"/mauve-theme/wax-seal-hh.webp?v=4","position":"50% 50%","alt":"Con dấu sáp HH","label":"Con dấu sáp HH niêm phong phong bì & phiếu RSVP","category":"envelope"},"mother_of_pearl_bg":{"src":"/mauve-theme/mother-of-pearl.webp","position":"50% 50%","alt":"","label":"Nền khảm xà cừ ánh ngọc trai (Khung ảnh cào & RSVP)","category":"scratch"},"jeweled_frame":{"src":"/mauve-theme/jeweled-frame-cutout.webp?v=4","position":"50% 50%","alt":"","label":"Khung đá pha lê & ngọc trai 3D bao quanh ảnh cào","category":"scratch"},"schedule_paper":{"src":"/mauve-theme/schedule-paper.webp","position":"50% 50%","alt":"","label":"Nền giấy mỹ thuật phần Lịch Trình","category":"schedule"},"schedule_velvet":{"src":"/mauve-theme/schedule-velvet.webp","position":"50% 50%","alt":"","label":"Rèm nhung chuyển động mở màn phần Lịch Trình","category":"schedule"},"bride_venue_etching":{"src":"/mauve-theme/venue-etching.webp","position":"50% 50%","alt":"Tư gia Nhà Gái","label":"Tranh khắc nghệ thuật địa điểm Nhà Gái","category":"venue"},"groom_venue_etching":{"src":"/mauve-theme/white-palace-etching.webp","position":"50% 50%","alt":"Nhà hàng White Palace","label":"Tranh khắc nghệ thuật địa điểm Nhà Trai (White Palace)","category":"venue"},"footer_velvet_mobile":{"src":"/mauve-theme/footer-velvet-mobile.webp","position":"50% 50%","alt":"","label":"Nền rèm nhung Chân trang (Điện thoại)","category":"footer"},"footer_velvet_wide":{"src":"/mauve-theme/footer-velvet-wide.webp","position":"50% 50%","alt":"","label":"Nền rèm nhung Chân trang (Máy tính / Tablet)","category":"footer"}},"gallery":[{"id":1,"sortOrder":1,"src":"/photos/tuan-1515.webp","fullSrc":"/photos/studio/TUAN1515.webp","thumbnail":"/photos/thumbs/tuan-1515.webp","category":"grand-hall","position":"50% 22%","cameoPosition":"48% 8%","cameoZoom":1,"inCameo":true,"active":true,"title":"Vén Khăn Voan Tình Yêu","caption":"Chàng rể dịu dàng nâng tà khăn voan trao ánh nhìn đắm say bên khung cửa sổ","i18n":{"en":{"title":"Lifting the Bridal Veil","caption":"The groom gently lifts the veil with a loving gaze beside the window"},"zh":{"title":"轻掀头纱","caption":"新郎在窗畔温柔掀开头纱，目光深情而专注"}}},{"id":2,"sortOrder":2,"src":"/photos/tuan-1157.webp","fullSrc":"/photos/studio/TUAN1157.webp","thumbnail":"/photos/thumbs/tuan-1157.webp","category":"grand-hall","position":"50% 28%","cameoPosition":"50% 34%","cameoZoom":1.18,"inCameo":true,"active":true,"title":"Sánh Bước Thành Đôi","caption":"Khoảnh khắc thiêng liêng sánh bước bên nhau tại sảnh đường cổ kính","i18n":{"en":{"title":"Walking Side by Side","caption":"A special moment walking side by side through the historic grand hall"},"zh":{"title":"并肩同行","caption":"在古典殿堂中，两人并肩走过这庄重而幸福的一刻"}}},{"id":3,"sortOrder":3,"src":"/photos/tuan-0992.webp","fullSrc":"/photos/studio/TUAN0992.webp","thumbnail":"/photos/thumbs/tuan-0992.webp","category":"grand-hall","position":"46% 38%","cameoPosition":"49% 40%","cameoZoom":1.16,"inCameo":true,"active":true,"title":"Tà Khăn Voan Bay","caption":"Gió cuốn tà khăn voan trắng bồng bềnh trong ánh sáng dịu êm","i18n":{"en":{"title":"Flowing White Veil","caption":"A gentle breeze lifting the white bridal veil in soft light"},"zh":{"title":"白纱轻扬","caption":"微风轻拂洁白头纱，在柔和光影中温柔飘逸"}}},{"id":4,"sortOrder":4,"src":"/photos/tuan-1196.webp","fullSrc":"/photos/studio/TUAN1196.webp","thumbnail":"/photos/thumbs/tuan-1196.webp","category":"grand-hall","position":"50% 26%","cameoPosition":"48% 54%","cameoZoom":1.22,"inCameo":true,"active":true,"title":"Nụ Hôn Ngọt Ngào","caption":"Trao nhau nụ hôn say đắm dưới vòm thánh đường nguy nga","i18n":{"en":{"title":"Sweet Kiss","caption":"Sharing a tender kiss beneath the majestic vaulted dome"},"zh":{"title":"甜蜜一吻","caption":"在宏伟穹顶之下定格深情甜蜜的一吻"}}},{"id":5,"sortOrder":5,"src":"/photos/tuan-0923.webp","fullSrc":"/photos/studio/TUAN0923.webp","thumbnail":"/photos/thumbs/tuan-0923.webp","category":"grand-hall","position":"50% 42%","cameoPosition":"50% 36%","cameoZoom":1.18,"inCameo":true,"active":true,"title":"Khoảnh Khắc Hoàng Gia","caption":"Toàn cảnh đại sảnh đường tráng lệ cùng nụ cười hạnh phúc rạng ngời","i18n":{"en":{"title":"Royal Grandeur","caption":"A panoramic view of the grand hall lit up by radiant smiles"},"zh":{"title":"华美殿堂","caption":"恢弘大厅全景与新人灿烂幸福的笑容交相辉映"}}},{"id":6,"sortOrder":6,"src":"/photos/tuan-0974.webp","fullSrc":"/photos/studio/TUAN0974.webp","thumbnail":"/photos/thumbs/tuan-0974.webp","category":"grand-hall","position":"50% 34%","cameoPosition":"50% 36%","cameoZoom":1.18,"inCameo":true,"active":true,"title":"Chạm Vào Hạnh Phúc","caption":"Ánh mắt trao nhau ngọt ngào giữa bậc thang sảnh đường cổ điển","i18n":{"en":{"title":"Touch of Happiness","caption":"Sweet, loving glances shared on the classical grand staircase"},"zh":{"title":"触碰幸福","caption":"在古典阶梯间深情对望，流露满满爱意"}}},{"id":7,"sortOrder":7,"src":"/photos/tuan-0876.webp","fullSrc":"/photos/studio/TUAN0876.webp","thumbnail":"/photos/thumbs/tuan-0876.webp","category":"grand-hall","position":"52% 22%","cameoPosition":"50% 18%","cameoZoom":1.14,"inCameo":true,"active":true,"title":"Điểm Tựa Bình Yên","caption":"Chàng rể đứng sau làm điểm tựa vững chãi cho nàng dâu","i18n":{"en":{"title":"Quiet Reassurance","caption":"The groom stands behind the bride, a steady presence she can lean on"},"zh":{"title":"安心依靠","caption":"新郎伫立身后，成为新娘最温暖坚实的依靠"}}},{"id":8,"sortOrder":8,"src":"/photos/tuan-1202.webp","fullSrc":"/photos/studio/TUAN1202.webp","thumbnail":"/photos/thumbs/tuan-1202.webp","category":"grand-hall","position":"46% 24%","cameoPosition":"46% 52%","cameoZoom":1.22,"inCameo":true,"active":true,"title":"Giai Điệu Tình Yêu","caption":"Góc máy lãng mạn nâng niu từng khoảnh khắc chung đôi","i18n":{"en":{"title":"Melody of Love","caption":"Romantic framing cherishing every moment side by side"},"zh":{"title":"爱的旋律","caption":"浪漫视角珍藏相依相伴的每一个美好瞬间"}}},{"id":9,"sortOrder":9,"src":"/photos/tuan-1235.webp","fullSrc":"/photos/studio/TUAN1235.webp","thumbnail":"/photos/thumbs/tuan-1235.webp","category":"grand-hall","position":"50% 28%","cameoPosition":"50% 38%","cameoZoom":1.22,"inCameo":true,"active":true,"title":"Ánh Mắt Say Đắm","caption":"Đôi mắt chứa chan niềm tin và tình yêu trọn vẹn","i18n":{"en":{"title":"Devoted Gaze","caption":"Eyes brimming with trust and unconditional love"},"zh":{"title":"深情凝望","caption":"眼眸中盛满信任与圆满真挚的爱意"}}},{"id":10,"sortOrder":10,"src":"/photos/tuan-1341.webp","fullSrc":"/photos/studio/TUAN1341.webp","thumbnail":"/photos/thumbs/tuan-1341.webp","category":"grand-hall","position":"48% 36%","cameoPosition":"50% 38%","cameoZoom":1.16,"inCameo":true,"active":true,"title":"Vòng Xoay Hạnh Phúc","caption":"Góc nhìn từ trên cao ôm trọn vẻ đẹp cổ điển và tà váy cưới xòe rộng","i18n":{"en":{"title":"Circle of Happiness","caption":"An overhead view embracing classical architecture and the flowing bridal gown"},"zh":{"title":"幸福回旋","caption":"俯瞰视角将古典建筑与盛放的裙摆尽收眼底"}}},{"id":11,"sortOrder":11,"src":"/photos/tuan-1369.webp","fullSrc":"/photos/studio/TUAN1369.webp","thumbnail":"/photos/thumbs/tuan-1369.webp","category":"grand-hall","position":"50% 28%","cameoPosition":"51% 38%","cameoZoom":1.22,"inCameo":true,"active":true,"title":"Nắm Tay Em Đi","caption":"Từng bậc thang nối dài bước đường tương lai của hai đứa mình","i18n":{"en":{"title":"Take My Hand","caption":"Each step along the staircase leads toward our shared future"},"zh":{"title":"执子之手","caption":"每一级台阶都延伸向两人共同的美好未来"}}},{"id":12,"sortOrder":12,"src":"/photos/tuan-1423.webp","fullSrc":"/photos/studio/TUAN1423.webp","thumbnail":"/photos/thumbs/tuan-1423.webp","category":"grand-hall","position":"50% 24%","cameoPosition":"50% 14%","cameoZoom":1.02,"inCameo":true,"active":true,"title":"Nụ Cười Rạng Rỡ","caption":"Nụ cười tươi tắn thắp sáng cả không gian sảnh đường","i18n":{"en":{"title":"Radiant Smiles","caption":"Bright, joyful smiles lighting up the entire grand hall"},"zh":{"title":"笑靥如花","caption":"灿烂明媚的笑容点亮整座古典礼堂"}}},{"id":13,"sortOrder":13,"src":"/photos/tuan-1514.webp","fullSrc":"/photos/studio/TUAN1514.webp","thumbnail":"/photos/thumbs/tuan-1514.webp","category":"grand-hall","position":"50% 38%","cameoPosition":"50% 38%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Bình Yên Bên Ban Công","caption":"Những phút giây tựa vào ban công trò chuyện đầy tình tứ","i18n":{"en":{"title":"Serene Balcony Moments","caption":"Quiet, affectionate conversation on the balcony"},"zh":{"title":"露台絮语","caption":"凭栏相依，在静谧时光里轻声细语"}}},{"id":14,"sortOrder":14,"src":"/photos/tuan-0998.webp","fullSrc":"/photos/studio/TUAN0998.webp","thumbnail":"/photos/thumbs/tuan-0998.webp","category":"grand-hall","position":"50% 30%","cameoPosition":"50% 34%","cameoZoom":1.22,"inCameo":true,"active":true,"title":"Bàn Tay Nắm Chặt","caption":"Nắm chặt tay nhau cùng bước qua mọi thăng trầm cuộc sống","i18n":{"en":{"title":"Hands Intertwined","caption":"Holding hands tightly through life’s ups and downs"},"zh":{"title":"十指紧扣","caption":"紧握彼此双手，携手走过人生的起伏"}}},{"id":15,"sortOrder":15,"src":"/photos/tuan-1212.webp","fullSrc":"/photos/studio/TUAN1212.webp","thumbnail":"/photos/thumbs/tuan-1212.webp","category":"grand-hall","position":"50% 44%","cameoPosition":"50% 44%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Bước Chân Chung Đôi","caption":"Bước đi bên nhau trong niềm hân hoan của ngày trọng đại","i18n":{"en":{"title":"Steps Together","caption":"Walking side by side in the joy of our milestone celebration"},"zh":{"title":"携手同行","caption":"满怀大喜之日的欢欣，并肩迈步向前"}}},{"id":16,"sortOrder":16,"src":"/photos/tuan-0782.webp","fullSrc":"/photos/studio/TUAN0782.webp","thumbnail":"/photos/thumbs/tuan-0782.webp","category":"grand-hall","position":"45% 22%","cameoPosition":"45% 22%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Nàng Dâu Kiều Diễm","caption":"Nụ cười rạng ngời và nét đẹp dịu dàng của cô dâu Thu Hiền","i18n":{"en":{"title":"Graceful Bride","caption":"Radiant smile and gentle beauty of Bride Thu Hien"},"zh":{"title":"明艳新娘","caption":"新娘秋贤温婉动人的气质与灿烂笑容"}}},{"id":17,"sortOrder":17,"src":"/photos/tuan-1682.webp","fullSrc":"/photos/studio/TUAN1682.webp","thumbnail":"/photos/thumbs/tuan-1682.webp","category":"grand-hall","position":"55% 22%","cameoPosition":"55% 22%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Phong Độ Chú Rể","caption":"Chân dung lịch lãm, ấm áp của chú rể Đình Huy","i18n":{"en":{"title":"Dashing Groom","caption":"Warm, refined portrait of Groom Dinh Huy"},"zh":{"title":"温润新郎","caption":"新郎廷辉优雅俊朗而温暖的肖像"}}},{"id":18,"sortOrder":18,"src":"/photos/tuan-1664.webp","fullSrc":"/photos/studio/TUAN1664.webp","thumbnail":"/photos/thumbs/tuan-1664.webp","category":"grand-hall","position":"50% 24%","cameoPosition":"50% 24%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Bên Khung Cửa Sổ Vòm","caption":"Dáng hình thanh lịch của chàng rể bên khung cửa sổ vòm đón nắng","i18n":{"en":{"title":"By the Arched Window","caption":"Refined silhouette of the groom beside the sunlit arched window"},"zh":{"title":"拱窗沐光","caption":"新郎伫立在洒满暖阳的拱形窗畔，尽显儒雅风度"}}},{"id":19,"sortOrder":19,"src":"/photos/tuan-0389.webp","fullSrc":"/photos/studio/TUAN0389.webp","thumbnail":"/photos/thumbs/tuan-0389.webp","category":"street-heritage","position":"48% 20%","cameoPosition":"50% 18%","cameoZoom":1.04,"inCameo":true,"active":true,"title":"Tình Say","caption":"Ánh nhìn trìu mến và nụ cười hạnh phúc bên nhau giữa phố cổ","i18n":{"en":{"title":"Fond Affection","caption":"Tender glances and happy smiles together along the heritage street"},"zh":{"title":"情深意浓","caption":"在古街上相视而笑，眼中满是柔情与幸福"}}},{"id":20,"sortOrder":20,"src":"/photos/tuan-0269.webp","fullSrc":"/photos/studio/TUAN0269.webp","thumbnail":"/photos/thumbs/tuan-0269.webp","category":"street-heritage","position":"50% 28%","cameoPosition":"50% 34%","cameoZoom":1.18,"inCameo":true,"active":true,"title":"Vòng Tay Ấm Áp","caption":"Cái ôm dịu dàng xua tan mọi âu lo phố thị","i18n":{"en":{"title":"Warm Embrace","caption":"A gentle embrace that melts away the worries of city life"},"zh":{"title":"温暖相拥","caption":"温柔的拥抱驱散了都市的喧嚣与烦忧"}}},{"id":21,"sortOrder":21,"src":"/photos/tuan-0150.webp","fullSrc":"/photos/studio/TUAN0150.webp","thumbnail":"/photos/thumbs/tuan-0150.webp","category":"street-heritage","position":"48% 42%","cameoPosition":"51% 46%","cameoZoom":1.24,"inCameo":true,"active":true,"title":"Thanh Xuân Có Nhau","caption":"Cùng nhau băng qua phố xá với nụ cười ngập tràn sức trẻ","i18n":{"en":{"title":"Youth Together","caption":"Crossing the lively city street with bright, youthful smiles"},"zh":{"title":"青春有你","caption":"携手走过繁华街道，绽放充满朝气的笑容"}}},{"id":22,"sortOrder":22,"src":"/photos/tuan-0229.webp","fullSrc":"/photos/studio/TUAN0229.webp","thumbnail":"/photos/thumbs/tuan-0229.webp","category":"street-heritage","position":"50% 40%","cameoPosition":"48% 52%","cameoZoom":1.2,"inCameo":true,"active":true,"title":"Vũ Điệu Ban Mai","caption":"Nắng mai rọi sáng niềm hạnh phúc ngập tràn đôi mắt","i18n":{"en":{"title":"Morning Dance","caption":"Morning sunlight illuminating the boundless joy in their eyes"},"zh":{"title":"晨光之舞","caption":"清晨暖阳映照着眼眸中满溢的幸福"}}},{"id":23,"sortOrder":23,"src":"/photos/tuan-0058.webp","fullSrc":"/photos/studio/TUAN0058.webp","thumbnail":"/photos/thumbs/tuan-0058.webp","category":"street-heritage","position":"50% 34%","cameoPosition":"48% 36%","cameoZoom":1.14,"inCameo":true,"active":true,"title":"Ngoại Cảnh Phố Thị","caption":"Dạo bước bên kiến trúc cổ kính giữa lòng thành phố phồn hoa","i18n":{"en":{"title":"City Heritage Stroll","caption":"Strolling beside timeless architecture in the heart of the vibrant city"},"zh":{"title":"漫步城央","caption":"在繁华都市中心漫步于古典建筑之间"}}},{"id":24,"sortOrder":24,"src":"/photos/tuan-0375.webp","fullSrc":"/photos/studio/TUAN0375.webp","thumbnail":"/photos/thumbs/tuan-0375.webp","category":"street-heritage","position":"50% 38%","cameoPosition":"48% 46%","cameoZoom":1.24,"inCameo":true,"active":true,"title":"Những Hàng Cột Đá","caption":"Dạo bước thong dong bên những hàng cột đá uy nghiêm","i18n":{"en":{"title":"Stone Colonnade","caption":"Walking leisurely beside stately classical stone columns"},"zh":{"title":"古典石廊","caption":"在庄重典雅的石柱长廊旁悠然漫步"}}},{"id":25,"sortOrder":25,"src":"/photos/tuan-0558.webp","fullSrc":"/photos/studio/TUAN0558.webp","thumbnail":"/photos/thumbs/tuan-0558.webp","category":"street-heritage","position":"50% 34%","cameoPosition":"50% 38%","cameoZoom":1.18,"inCameo":true,"active":true,"title":"Hiện Đại & Năng Động","caption":"Tự tin thể hiện cá tính trong từng khung hình nghệ thuật","i18n":{"en":{"title":"Modern & Vibrant","caption":"Confident individuality shining through every artistic frame"},"zh":{"title":"时尚活力","caption":"在每一帧艺术画面中自信展现独特个性"}}},{"id":26,"sortOrder":26,"src":"/photos/tuan-0620.webp","fullSrc":"/photos/studio/TUAN0620.webp","thumbnail":"/photos/thumbs/tuan-0620.webp","category":"street-heritage","position":"50% 34%","cameoPosition":"46% 50%","cameoZoom":1.2,"inCameo":true,"active":true,"title":"Nụ Cười Tỏa Nắng","caption":"Niềm vui tự nhiên, mộc mạc và chân thành nhất","i18n":{"en":{"title":"Sunlit Laughter","caption":"Pure, natural, and heartfelt joy shared together"},"zh":{"title":"阳光笑颜","caption":"最自然纯真、发自内心的欢乐时刻"}}},{"id":27,"sortOrder":27,"src":"/photos/tuan-0544.webp","fullSrc":"/photos/studio/TUAN0544.webp","thumbnail":"/photos/thumbs/tuan-0544.webp","category":"street-heritage","position":"50% 42%","cameoPosition":"50% 42%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Cá Tính & Phong Cách","caption":"Khoảnh khắc độc đáo, hiện đại và tràn đầy phong cách riêng","i18n":{"en":{"title":"Distinctive Style","caption":"A bold, contemporary moment filled with signature charm"},"zh":{"title":"摩登格调","caption":"独具匠心、充满现代时尚魅力的定格瞬间"}}},{"id":28,"sortOrder":28,"src":"/photos/tuan-0654.webp","fullSrc":"/photos/studio/TUAN0654.webp","thumbnail":"/photos/thumbs/tuan-0654.webp","category":"street-heritage","position":"54% 32%","cameoPosition":"50% 38%","cameoZoom":1.2,"inCameo":true,"active":true,"title":"Nghịch Ngợm & Đáng Yêu","caption":"Những khoảnh khắc đùa vui đáng yêu của hai đứa","i18n":{"en":{"title":"Playful & Sweet","caption":"Lighthearted, adorable moments of laughter between the two of us"},"zh":{"title":"俏皮甜蜜","caption":"属于两人轻松欢快又可爱的嬉笑瞬间"}}},{"id":29,"sortOrder":29,"src":"/photos/tuan-0733.webp","fullSrc":"/photos/studio/TUAN0733.webp","thumbnail":"/photos/thumbs/tuan-0733.webp","category":"street-heritage","position":"50% 18%","cameoPosition":"50% 18%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Góc Nghiêng Bản Lĩnh","caption":"Khí chất lịch thiệp của chú rể Đình Huy","i18n":{"en":{"title":"Composed Profile","caption":"Gentlemanly poise and charisma of Groom Dinh Huy"},"zh":{"title":"儒雅侧影","caption":"新郎廷辉沉稳绅士的优雅气质"}}},{"id":30,"sortOrder":30,"src":"/photos/tuan-0728.webp","fullSrc":"/photos/studio/TUAN0728.webp","thumbnail":"/photos/thumbs/tuan-0728.webp","category":"street-heritage","position":"50% 24%","cameoPosition":"50% 24%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Tự Tin Bước Đi","caption":"Chàng rể trẻ trung, bản lĩnh tiến về phía tương lai","i18n":{"en":{"title":"Confident Stride","caption":"The young groom stepping confidently toward a bright future"},"zh":{"title":"笃定前行","caption":"年轻自信的新郎满怀热忱迈向美好未来"}}},{"id":31,"sortOrder":31,"src":"/photos/tuan-2031.webp","fullSrc":"/photos/studio/TUAN2031.webp","thumbnail":"/photos/thumbs/tuan-2031.webp","category":"traditional","position":"50% 26%","cameoPosition":"50% 36%","cameoZoom":1.2,"inCameo":true,"active":true,"title":"Gắn Kết Trọn Đời","caption":"Giao thoa giữa nét truyền thống trang trọng và tình yêu hiện đại","i18n":{"en":{"title":"Lifelong Bond","caption":"A harmonious blend of solemn tradition and modern romance"},"zh":{"title":"百年好合","caption":"庄重传统礼韵与现代真挚爱情的美好交融"}}},{"id":32,"sortOrder":32,"src":"/photos/tuan-2135.webp","fullSrc":"/photos/studio/TUAN2135.webp","thumbnail":"/photos/thumbs/tuan-2135.webp","category":"traditional","position":"52% 20%","cameoPosition":"50% 16%","cameoZoom":1.02,"inCameo":true,"active":true,"title":"Trọn Vẹn Yêu Thương","caption":"Ánh mắt trao nhau đong đầy sự chở che và thấu hiểu","i18n":{"en":{"title":"Wholehearted Love","caption":"Shared glances filled with tender care and deep understanding"},"zh":{"title":"情深意长","caption":"目光交汇间尽是温柔呵护与彼此默契"}}},{"id":33,"sortOrder":33,"src":"/photos/tuan-2015.webp","fullSrc":"/photos/studio/TUAN2015.webp","thumbnail":"/photos/thumbs/tuan-2015.webp","category":"traditional","position":"50% 28%","cameoPosition":"50% 36%","cameoZoom":1.2,"inCameo":true,"active":true,"title":"Áo Dài Duyên Dáng","caption":"Duyên dáng trong tà áo dài trắng truyền thống kết hợp khăn voan","i18n":{"en":{"title":"Graceful Ao Dai","caption":"Timeless elegance in a traditional white Ao Dai paired with a bridal veil"},"zh":{"title":"温婉奥黛","caption":"传统白色越南奥黛搭配轻盈头纱的曼妙风姿"}}},{"id":34,"sortOrder":34,"src":"/photos/tuan-2109.webp","fullSrc":"/photos/studio/TUAN2109.webp","thumbnail":"/photos/thumbs/tuan-2109.webp","category":"traditional","position":"48% 30%","cameoPosition":"49% 34%","cameoZoom":1.18,"inCameo":true,"active":true,"title":"Hành Lang Kỷ Niệm","caption":"Sải bước trong hành lang hoa văn cổ xưa đầy hoài niệm","i18n":{"en":{"title":"Corridor of Memories","caption":"Walking down a nostalgic heritage corridor adorned with vintage patterns"},"zh":{"title":"时光回廊","caption":"漫步在充满复古花纹与怀旧韵味的长廊"}}},{"id":35,"sortOrder":35,"src":"/photos/tuan-2171.webp","fullSrc":"/photos/studio/TUAN2171.webp","thumbnail":"/photos/thumbs/tuan-2171.webp","category":"traditional","position":"50% 36%","cameoPosition":"51% 42%","cameoZoom":1.22,"inCameo":true,"active":true,"title":"Bên Nhau Bình Yên","caption":"Khoảnh khắc bình yên và ấm áp bên người bạn đời","i18n":{"en":{"title":"Peaceful Together","caption":"A quiet, heartwarming moment beside a lifelong partner"},"zh":{"title":"岁月静好","caption":"与相伴一生的挚爱共度宁静温馨时光"}}},{"id":36,"sortOrder":36,"src":"/photos/tuan-1817.webp","fullSrc":"/photos/studio/TUAN1817.webp","thumbnail":"/photos/thumbs/tuan-1817.webp","category":"traditional","position":"50% 22%","cameoPosition":"50% 22%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Nét Đẹp Duyên Quê","caption":"Vẻ đẹp thuần khiết, dịu dàng của cô dâu Việt Nam","i18n":{"en":{"title":"Pure Vietnamese Charm","caption":"Pure, gentle grace of a Vietnamese bride in traditional attire"},"zh":{"title":"东方温婉","caption":"越南新娘纯净柔美、温婉动人的传统风采"}}},{"id":37,"sortOrder":37,"src":"/photos/tuan-9751.webp","fullSrc":"/photos/studio/TUAN9751.webp","thumbnail":"/photos/thumbs/tuan-9751.webp","category":"artistic","position":"52% 22%","cameoPosition":"50% 14%","cameoZoom":1,"inCameo":true,"active":true,"title":"Thanh Lịch & Sang Trọng","caption":"Nụ cười rạng rỡ và ánh nhìn đắm say trong từng đường nét","i18n":{"en":{"title":"Refined Elegance","caption":"Radiant smiles and affectionate glances in every graceful detail"},"zh":{"title":"高雅风姿","caption":"灿烂笑容与深情目光勾勒出隽永高雅格调"}}},{"id":38,"sortOrder":38,"src":"/photos/tuan-9792.webp","fullSrc":"/photos/studio/TUAN9792.webp","thumbnail":"/photos/thumbs/tuan-9792.webp","category":"artistic","position":"50% 26%","cameoPosition":"50% 28%","cameoZoom":1.14,"inCameo":true,"active":true,"title":"Hẹn Ước Trăm Năm","caption":"Khoác tay nhau bước vào ngưỡng cửa hôn nhân viên mãn","i18n":{"en":{"title":"Forever Vow","caption":"Arm in arm stepping across the threshold of a fulfilling marriage"},"zh":{"title":"白首之约","caption":"挽手并肩迈入美满幸福的婚姻殿堂"}}},{"id":39,"sortOrder":39,"src":"/photos/tuan-9741.webp","fullSrc":"/photos/studio/TUAN9741.webp","thumbnail":"/photos/thumbs/tuan-9741.webp","category":"artistic","position":"50% 30%","cameoPosition":"50% 30%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Khoảnh Khắc Nghệ Thuật","caption":"Nét nghệ thuật độc đáo: thời gian lướt qua nhưng tình yêu vẫn ở lại","i18n":{"en":{"title":"Artistic Moment","caption":"An artful moment in which time slips by and love endures"},"zh":{"title":"光影定格","caption":"光影流转间时光匆匆掠过，唯有真爱恒久驻留"}}},{"id":40,"sortOrder":40,"src":"/photos/tuan-9722.webp","fullSrc":"/photos/studio/TUAN9722.webp","thumbnail":"/photos/thumbs/tuan-9722.webp","category":"artistic","position":"46% 24%","cameoPosition":"46% 24%","cameoZoom":1.15,"inCameo":false,"active":true,"title":"Kiêu Sa Nàng Dâu","caption":"Vóc dáng kiêu sa của cô dâu trong chiếc đầm đuôi cá ren cao cấp","i18n":{"en":{"title":"Poised Bridal Silhouette","caption":"Regal silhouette of the bride in a couture lace mermaid gown"},"zh":{"title":"曼妙身姿","caption":"高定蕾丝鱼尾婚纱映衬新娘绰约高贵身姿"}}}],"story":[{"sortOrder":1,"year":"2022","image":"/photos/tuan-0389.webp","position":"50% 20%","title":"Lần Đầu Gặp Gỡ","subtitle":"Một chiều thu dịu dàng tại góc quán quen","description":"Chúng mình tình cờ gặp nhau tại một buổi workshop nghệ thuật. Ánh nhìn đầu tiên, nụ cười bỡ ngỡ và câu chuyện kéo dài đến khi phố xá đã lên đèn.","i18n":{"en":{"title":"When We First Met","subtitle":"A gentle autumn afternoon at a familiar café","description":"We met by chance at an art workshop. There were first glances, shy smiles, and a conversation that lasted until the city lights came on."},"zh":{"title":"初次相遇","subtitle":"一个温柔的秋日下午，在熟悉的小店一角","description":"在一场艺术工作坊中不期而遇。初见的目光、羞涩的微笑，让畅谈一直延续到华灯初上。"}}},{"sortOrder":2,"year":"2023","image":"/photos/tuan-0269.webp","position":"50% 28%","title":"Hẹn Hò & Gắn Kết","subtitle":"Khi hai trái tim cùng chung nhịp đập","description":"Buổi hẹn hò chính thức đầu tiên với bao bồi hồi rung động. Những lời sẻ chia chân thành về ước mơ và tương lai đã gắn kết hai tâm hồn lại gần nhau hơn.","i18n":{"en":{"title":"Falling In Love","subtitle":"When two hearts harmonized into one melody","description":"Our first official date filled with excitement. Sincere conversations about dreams and our future drew our souls closer than ever."},"zh":{"title":"相恋相惜","subtitle":"两颗心同频共振的美好时刻","description":"第一次正式约会满载心动与欢喜。关于梦想与未来的真诚倾诉，让彼此的心紧紧相连。"}}},{"sortOrder":3,"year":"2025","image":"/photos/tuan-0923.webp","position":"50% 42%","title":"Trưởng Thành Bên Nhau","subtitle":"Vượt qua thử thách và cùng nhau đi khắp nơi","description":"Cùng nhau đi qua nhiều vùng đất mới, học cách thấu hiểu, kiên nhẫn và luôn là điểm tựa bình yên nhất của nhau trong mọi chặng đường.","i18n":{"en":{"title":"Growing Together","subtitle":"Facing challenges and exploring new places together","description":"Traveling hand in hand across new places, learning empathy and patience, and becoming each other’s most peaceful sanctuary."},"zh":{"title":"携手成长","subtitle":"并肩走过风雨，看遍世间风景","description":"一起走过许多崭新的地方，学会理解、包容与耐心，成为彼此最安心的港湾。"}}},{"sortOrder":4,"year":"2026","image":"/photos/tuan-1196.webp","position":"50% 24%","title":"Lời Hứa Trọn Đời","subtitle":"Khoảnh khắc thiêng liêng dưới ánh hoàng hôn","description":"Dưới ánh hoàng hôn rực rỡ, chiếc nhẫn được trao đi cùng lời hẹn ước trăm năm. Giọt nước mắt hạnh phúc và nụ cười rạng ngời: \"Em đồng ý!\".","i18n":{"en":{"title":"A Lifelong Promise","subtitle":"A sacred moment beneath a golden sunset","description":"Under a glowing sunset, a ring was offered with a lifelong promise. Then came tears of joy, a radiant smile, and a heartfelt “Yes!”"},"zh":{"title":"一生承诺","subtitle":"夕阳余晖下的浪漫求婚","description":"在璀璨的晚霞下，戒指与相守一生的诺言一同献上，幸福的泪光化作最甜美的一句：“我愿意！”"}}},{"sortOrder":5,"year":"2027","image":"/photos/tuan-2031.webp","position":"50% 26%","title":"Ngày Chung Đôi","subtitle":"Khởi đầu cho chương hạnh phúc trăm năm","description":"Ngày 17.01.2027, trong sự chúc phúc của hai bên gia đình và bè bạn, Thu Hiền & Đình Huy chính thức nắm tay nhau bước vào ngưỡng cửa hôn nhân.","i18n":{"en":{"title":"Our Wedding Day","subtitle":"The beginning of our lifelong chapter together","description":"On January 17, 2027, surrounded by the blessings of our beloved families and friends, Thu Hien & Dinh Huy step hand in hand into marriage."},"zh":{"title":"喜结连理","subtitle":"开启百年好合的幸福新篇","description":"2027年01月17日，在双方家人与挚友的祝福声中，秋贤与廷辉正式携手步入婚姻殿堂。"}}}],"shared":{"vi":{"announcementLine1":"KÍNH MỜI QUÝ KHÁCH DỰ TIỆC CHUNG VUI","announcementLine2":"CỦA GIA ĐÌNH CHÚNG TÔI","quoteLine1":"Tình yêu và sự gắn kết đưa hai trái tim về chung một mái nhà,","quoteLine2":"rất mong sự hiện diện của Quý Khách để cùng sẻ chia khoảnh khắc ý nghĩa này.","countdownScript":"Hẹn sớm gặp bạn!","rsvpQuote":"“Sự hiện diện và lời chúc phúc của Quý khách là niềm vinh hạnh to lớn cho gia đình chúng mình.”","footerLine1":"Cảm ơn Quý khách đã hiện diện và cùng chia sẻ niềm vui trong ngày đặc biệt này.","footerLine2":"Sự hiện diện của Quý khách chính là món quà ý nghĩa nhất dành cho chúng tôi.","footerThankYou":"Thank you!"},"en":{"announcementLine1":"YOU ARE CORDIALLY INVITED TO","announcementLine2":"OUR FAMILY''S WEDDING RECEPTION","quoteLine1":"Love and devotion bring two hearts together under one roof,","quoteLine2":"we warmly hope for your presence to share this meaningful moment with our family.","countdownScript":"See you soon!","rsvpQuote":"“Your presence and heartfelt blessings are the greatest honor for our families.”","footerLine1":"Thank you for your presence and for sharing the joy with us on this special day.","footerLine2":"Your presence is truly the most meaningful gift to us.","footerThankYou":"Thank you!"},"zh":{"announcementLine1":"谨定良辰 • 诚邀莅临","announcementLine2":"共赴我们全家的婚礼喜宴","quoteLine1":"爱与缘分让两颗心携手同心、共筑温馨家园，","quoteLine2":"我们全家诚挚期盼您的莅临，共同分享这份珍贵而美好的喜悦。","countdownScript":"期待与您相见！","rsvpQuote":"“您的莅临与诚挚祝福，是我们全家人莫大的荣幸与喜悦。”","footerLine1":"感谢您的莅临，与我们共同分享这特别之日的喜悦。","footerLine2":"您的到来，便是赐予我们最珍贵、最有意义的礼物。","footerThankYou":"Thank you!"}},"auxiliary":{"vi":{"envelope":{"salutation":"Trân Trọng Kính Mời","defaultGuest":"Quý Khách Quý","tapToOpen":"Chạm vào con dấu để mở thiệp","subHeader":"KÍNH BÁO TIN VUI"},"hero":{"subtitle":"Save the Date","scroll":"Cuộn xuống để khám phá"},"countdown":{"heading":"Đếm Ngược","seeYouSoonGuest":"Hẹn sớm gặp {guest}!","days":"NGÀY","hours":"GIỜ","minutes":"PHÚT","seconds":"GIÂY"},"formal":{"brideSideTitle":"NHÀ GÁI","groomSideTitle":"NHÀ TRAI","honorTag":"TRÂN TRỌNG KÍNH MỜI","defaultGuest":"Quý Khách Quý","venueIntro":"Tổ chức tại","directionsBtn":"CHỈ ĐƯỜNG"},"scratch":{"promptLine1":"Cào nhẹ để","promptLine2":"mở ảnh cưới","tapFallback":"Chạm mở nhanh","brideRevealedCaption":"Khoảnh khắc chung đôi • Thu Hiền & Đình Huy","groomRevealedCaption":"Khoảnh khắc chung đôi • Đình Huy & Thu Hiền"},"schedule":{"headingTop":"Lịch","headingBottom":"Trình"},"venue":{"heading":"Địa Điểm","mapLoading":"Đang tải bản đồ...","addressTitle":"Địa Chỉ Tổ Chức"},"gallery":{"title":"Album Ảnh Cưới","brideIntro":"Những khoảnh khắc đong đầy yêu thương của Thu Hiền & Đình Huy.","groomIntro":"Những khoảnh khắc đong đầy yêu thương của Đình Huy & Thu Hiền.","expandBtn":"Phóng To Ảnh","closeLabel":"Đóng xem ảnh","prevLabel":"Ảnh trước","nextLabel":"Ảnh tiếp theo","lightboxSwipeHint":"Vuốt sang trái hoặc phải để chuyển ảnh","categories":{"all":"Tất Cả","grand-hall":"Sảnh Hoàng Gia","street-heritage":"Phố Cổ & Di Sản","traditional":"Lễ Phục Truyền Thống","artistic":"Nghệ Thuật"}},"rsvp":{"formTitle":"Xác Nhận Tham Dự","nameLabel":"Họ và Tên của bạn *","namePlaceholder":"Ví dụ: Nguyễn Văn Nam","sideLabel":"Bạn là khách của ai? *","sideBride":"Nhà Gái (Cô Dâu)","sideGroom":"Nhà Trai (Chú Rể)","sideMutual":"Cả hai (Bạn chung)","messageLabel":"Gửi lời chúc mừng đến cặp đôi","messagePlaceholder":"Gửi lời chúc mừng...","submitBtn":"TÔI SẼ ĐẾN CHUNG VUI","confirming":"Đang gửi xác nhận...","successHeading":"RẤT HÂN HẠNH ĐƯỢC ĐÓN TIẾP BẠN!","thankYou":"Trân trọng cảm ơn,","successMsg":"“Cảm ơn bạn đã xác nhận tham dự. Gia đình rất mong chờ được đón tiếp và chung vui cùng bạn trong ngày trọng đại!”","guestLabel":"Khách mời:","sideSummary":"Khách của:","messageSummary":"Lời chúc:","statusLabel":"Tình trạng:","statusConfirmed":"Đã xác nhận tham dự ✓"},"quickActions":{"callBtn":"Gọi điện","directionsBtn":"Chỉ đường","header":"LIÊN HỆ TRỰC TIẾP","brideLabel":"Cô Dâu","groomLabel":"Chú Rể","callBadge":"Gọi","musicPlay":"Phát nhạc nền","musicMute":"Tắt nhạc nền"},"seo":{"bridePageTitle":"Lễ Vu Quy | Thu Hiền & Đình Huy • 17.01.2027","groomPageTitle":"Lễ Thành Hôn | Đình Huy & Thu Hiền • 24.01.2027","brideDescription":"Trân trọng kính mời Quý Khách đến dự tiệc mừng Lễ Vu Quy của chúng mình.","groomDescription":"Trân trọng kính mời Quý Khách đến dự tiệc mừng Lễ Thành Hôn của chúng mình tại Nhà Hàng White Palace."}},"en":{"envelope":{"salutation":"Cordially Invited","defaultGuest":"Distinguished Guest","tapToOpen":"Tap the seal to open the invitation","subHeader":"JOYFULLY ANNOUNCING OUR WEDDING"},"hero":{"subtitle":"Save the Date","scroll":"Scroll to explore"},"countdown":{"heading":"Countdown","seeYouSoonGuest":"See you soon, {guest}!","days":"DAYS","hours":"HOURS","minutes":"MINUTES","seconds":"SECONDS"},"formal":{"brideSideTitle":"BRIDE''S FAMILY","groomSideTitle":"GROOM''S FAMILY","honorTag":"CORDIALLY INVITED","defaultGuest":"Distinguished Guest","venueIntro":"Held at","directionsBtn":"GET DIRECTIONS"},"scratch":{"promptLine1":"Scratch","promptLine2":"to reveal","tapFallback":"Tap to reveal","brideRevealedCaption":"Cherished Moments • Thu Hien & Dinh Huy","groomRevealedCaption":"Cherished Moments • Dinh Huy & Thu Hien"},"schedule":{"headingTop":"The","headingBottom":"Day"},"venue":{"heading":"Location","mapLoading":"Loading map...","addressTitle":"Venue Address"},"gallery":{"title":"Wedding Photo Album","brideIntro":"Cherished moments of Thu Hien & Dinh Huy.","groomIntro":"Cherished moments of Dinh Huy & Thu Hien.","expandBtn":"Expand Photo","closeLabel":"Close photo viewer","prevLabel":"Previous photo","nextLabel":"Next photo","lightboxSwipeHint":"Swipe left or right to browse photos","categories":{"all":"All Photos","grand-hall":"Royal Hall","street-heritage":"Heritage & Street","traditional":"Traditional Ao Dai","artistic":"Artistic Portraits"}},"rsvp":{"formTitle":"Confirm Attendance","nameLabel":"Your Full Name *","namePlaceholder":"e.g. Emily Johnson / Nguyen Van Nam","sideLabel":"Whose guest are you? *","sideBride":"Bride''s Side","sideGroom":"Groom''s Side","sideMutual":"Both / Mutual Friends","messageLabel":"Wedding Wish / Message for the Couple","messagePlaceholder":"Write your wedding wishes here...","submitBtn":"YES, I''LL BE THERE","confirming":"Submitting confirmation...","successHeading":"WE''RE HONORED TO WELCOME YOU!","thankYou":"Warmest thanks,","successMsg":"“Thank you for confirming your attendance. Our family looks forward to celebrating this joyful day with you!”","guestLabel":"Guest:","sideSummary":"Guest of:","messageSummary":"Wish:","statusLabel":"Status:","statusConfirmed":"Attendance Confirmed ✓"},"quickActions":{"callBtn":"Call","directionsBtn":"Directions","header":"DIRECT CONTACT","brideLabel":"Bride","groomLabel":"Groom","callBadge":"Call","musicPlay":"Play background music","musicMute":"Mute background music"},"seo":{"bridePageTitle":"Bride''s Wedding Invitation | Thu Hien & Dinh Huy • 17.01.2027","groomPageTitle":"Groom''s Wedding Invitation | Dinh Huy & Thu Hien • 24.01.2027","brideDescription":"We warmly invite you to our wedding reception, hosted by the bride''s family.","groomDescription":"We warmly invite you to our evening wedding banquet at White Palace."}},"zh":{"envelope":{"salutation":"诚挚邀请","defaultGuest":"尊贵的宾客","tapToOpen":"轻触火漆印开启请柬","subHeader":"喜结良缘 • 诚挚邀请"},"hero":{"subtitle":"Save the Date","scroll":"向下滑动探索"},"countdown":{"heading":"婚礼倒计时","seeYouSoonGuest":"期待与 {guest} 相见！","days":"天","hours":"时","minutes":"分","seconds":"秒"},"formal":{"brideSideTitle":"女方家长","groomSideTitle":"男方家长","honorTag":"诚挚敬邀","defaultGuest":"尊贵的宾客","venueIntro":"席设于","directionsBtn":"地图导航"},"scratch":{"promptLine1":"轻刮开启","promptLine2":"新人合影","tapFallback":"轻触直接揭晓","brideRevealedCaption":"幸福瞬间 · 秋贤 & 廷辉","groomRevealedCaption":"幸福瞬间 · 廷辉 & 秋贤"},"schedule":{"headingTop":"婚礼","headingBottom":"流程"},"venue":{"heading":"喜宴地点","mapLoading":"正在加载地图...","addressTitle":"喜宴地址"},"gallery":{"title":"婚纱纪念相册","brideIntro":"记录秋贤与廷辉充满爱意的美好瞬间。","groomIntro":"记录廷辉与秋贤充满爱意的美好瞬间。","expandBtn":"全屏查看","closeLabel":"关闭图片预览","prevLabel":"上一张照片","nextLabel":"下一张照片","lightboxSwipeHint":"左右滑动切换照片","categories":{"all":"全部照片","grand-hall":"古典殿堂","street-heritage":"古街与文化遗产","traditional":"越南传统奥黛","artistic":"艺术写真"}},"rsvp":{"formTitle":"出席回执确认","nameLabel":"您的姓名 *","namePlaceholder":"例如：王伟、李明","sideLabel":"您是哪一方的宾客？*","sideBride":"女方亲友（新娘方）","sideGroom":"男方亲友（新郎方）","sideMutual":"双方共同好友","messageLabel":"送给新人的祝福寄语","messagePlaceholder":"请写下您送给新人的新婚祝福…","submitBtn":"确认出席喜宴","confirming":"正在提交回执...","successHeading":"衷心期待您的莅临！","thankYou":"诚挚感谢，","successMsg":"“感谢您确认出席！我们与家人满怀喜悦，期待在婚礼当天欢迎您的到来！”","guestLabel":"尊贵宾客：","sideSummary":"所属亲友：","messageSummary":"祝福语：","statusLabel":"回执状态：","statusConfirmed":"已确认出席 ✓"},"quickActions":{"callBtn":"电话联系","directionsBtn":"地图导航","header":"直接联系新人","brideLabel":"新娘","groomLabel":"新郎","callBadge":"拨打","musicPlay":"播放背景音乐","musicMute":"静音背景音乐"},"seo":{"bridePageTitle":"女方婚礼请柬｜秋贤与廷辉 · 2027.01.17","groomPageTitle":"新婚喜宴请柬｜廷辉与秋贤 · 2027.01.24","brideDescription":"谨以满怀喜悦之心，诚邀您拨冗莅临参加女方婚礼仪式暨喜宴，共证幸福时刻。","groomDescription":"谨以满怀喜悦之心，诚邀您拨冗莅临 White Palace 宴会厅参加我们的新婚晚宴，共证幸福时刻。"}}},"bride":{"fullName":"Nguyễn Thị Thu Hiền","shortName":"Thu Hiền","dob":"23.11.1999","phone":"077 418 2334","father":"Ông: Nguyễn Thanh Tâm","mother":"Bà: Nguyễn Xuân Mai","bio":"Cô gái dịu dàng, thông minh và tràn đầy năng lượng tích cực, luôn mang lại nụ cười và sự ấm áp cho mọi người.","avatar":"/bride.webp","ceremonyTitle":"LỄ VU QUY","cardTitle":"THIỆP MỜI LỄ VU QUY","dateShort":"17.01.2027","timeDayHeader":"11:20 AM, CHỦ NHẬT","monthBox":"THÁNG 01","dayNumber":"17","yearBox":"NĂM 2027","lunarDate":"( Tức ngày 10 tháng 12 năm Bính Ngọ )","isoDate":"2027-01-17T11:20:00+07:00","venueHostName":"TƯ GIA NHÀ GÁI","venueHall":"Tư gia Nhà Gái","regionCaps":"PHƯỜNG TRẢNG DÀI, THÀNH PHỐ ĐỒNG NAI","address":"1322/768, Phường Trảng Dài, Thành Phố Đồng Nai","googleMapsUrl":"https://www.google.com/maps/search/?api=1&query=11.015761%2C106.864617","embedMapUrl":"https://www.google.com/maps?q=11.015761,106.864617&z=16&output=embed","venueIntro":"Tọa lạc tại không gian ấm cúng của gia đình tại Phường Trảng Dài, Thành Phố Đồng Nai, nơi lưu giữ những nụ cười, tiếng chúc phúc và khoảnh khắc thiêng liêng của ngày Lễ Vu Quy.","venueEtching":"/mauve-theme/venue-etching.webp","rsvpSubtitle":"Để gia đình chuẩn bị chu đáo nhất, xin Quý khách vui lòng xác nhận trước ngày 05.01.2027.","rsvpSideOptions":[{"id":"bride","enabled":true,"label":{"vi":"Nhà Gái (Cô Dâu)","en":"Bride''s Side","zh":"女方亲友（新娘方）"}},{"id":"groom","enabled":true,"label":{"vi":"Nhà Trai (Chú Rể)","en":"Groom''s Side","zh":"男方亲友（新郎方）"}},{"id":"mutual","enabled":true,"label":{"vi":"Cả hai (Bạn chung)","en":"Both / Mutual Friends","zh":"双方共同好友"}}],"scheduleItems":[{"time":"10:30 AM","title":"ĐÓN KHÁCH","detail":"Đón tiếp Quý Khách, chụp ảnh lưu niệm và ổn định chỗ ngồi cùng gia đình"},{"time":"11:20 AM","title":"LỄ VU QUY","detail":"Cử hành nghi thức Lễ Vu Quy trang trọng trước sự chứng kiến của hai họ và Quý Khách"},{"time":"11:45 AM","title":"KHAI TIỆC","detail":"Khai tiệc trưa thân mật, cùng nâng ly chúc phúc và chung vui bên gia đình, bạn bè"}],"i18n":{"en":{"fullName":"Nguyen Thi Thu Hien","shortName":"Thu Hien","father":"Mr. Nguyen Thanh Tam","mother":"Mrs. Nguyen Xuan Mai","bio":"Gentle, intelligent, and full of positive energy, she brings smiles and warmth to everyone around her.","ceremonyTitle":"BRIDE''S WEDDING CEREMONY","cardTitle":"BRIDE''S WEDDING INVITATION","timeDayHeader":"11:20 AM, SUNDAY","monthBox":"JANUARY","dayNumber":"17","yearBox":"2027","lunarDate":"( 10th Day of the 12th Lunar Month, Year of the Fire Horse )","venueHostName":"BRIDE''S FAMILY RESIDENCE","venueHall":"Bride''s Family Residence","regionCaps":"TRANG DAI WARD, DONG NAI CITY","address":"1322/768, Trang Dai Ward, Dong Nai City, Vietnam","venueIntro":"Set in the warm embrace of the Bride''s family home in Trang Dai Ward, Dong Nai City, surrounded by loving family and heartfelt blessings for our celebration.","rsvpSubtitle":"Please confirm your attendance before January 5, 2027, so our family can prepare for your visit.","scheduleItems":[{"time":"10:30 AM","title":"WELCOME","detail":"Warm welcome, guest seating & commemorative photos with our family"},{"time":"11:20 AM","title":"BRIDE''S WEDDING CEREMONY","detail":"We will hold the wedding ceremony in the presence of both families and our guests."},{"time":"11:45 AM","title":"WEDDING LUNCH","detail":"An intimate lunch begins with toasts and celebration among family and friends."}]},"zh":{"fullName":"阮氏秋贤","shortName":"秋贤","father":"父：阮清心","mother":"母：阮春梅","bio":"温柔聪慧、充满阳光与正能量，总能为身边的人带来温暖的笑容。","ceremonyTitle":"女方婚礼仪式","cardTitle":"女方婚礼请柬","timeDayHeader":"上午 11:20 · 星期日","monthBox":"01月","dayNumber":"17日","yearBox":"2027年","lunarDate":"（农历丙午年腊月初十）","venueHostName":"女方府邸","venueHall":"女方府邸","regionCaps":"越南同奈市 · 长台坊","address":"越南同奈市长台坊 1322/768 号","venueIntro":"席设于同奈市长台坊温馨典雅的女方府邸，鲜花与亲友的真挚祝福将伴随我们开启幸福新篇章。","rsvpSubtitle":"为便于家人周全准备席位与招待，烦请您于 2027年01月05日 前确认出席。","scheduleItems":[{"time":"上午 10:30","title":"迎宾接待","detail":"欢迎各位宾客到场，合影留念并与家人一同入座"},{"time":"上午 11:20","title":"女方婚礼仪式","detail":"在双方亲友与宾客的见证下，举行庄重温馨的女方婚礼仪式"},{"time":"上午 11:45","title":"喜宴开席","detail":"午间喜宴正式开席，与至亲好友举杯同庆美好佳期"}]}}},"groom":{"fullName":"Trần Lê Đình Huy","shortName":"Đình Huy","dob":"14.10.1997","phone":"0921 779 799","father":"Ông: Trần Đình Lý","mother":"Bà: Lê Thị Kim Dung","bio":"Một chàng trai chân thành, ấm áp và luôn trân trọng từng khoảnh khắc bình yên bên gia đình và người thương.","avatar":"/groom.webp","ceremonyTitle":"LỄ THÀNH HÔN","cardTitle":"THIỆP MỜI LỄ THÀNH HÔN","dateShort":"24.01.2027","timeDayHeader":"17:30 PM, CHỦ NHẬT","monthBox":"THÁNG 01","dayNumber":"24","yearBox":"NĂM 2027","lunarDate":"( Tức ngày 17 tháng 12 năm Bính Ngọ )","isoDate":"2027-01-24T17:30:00+07:00","venueHostName":"NHÀ HÀNG WHITE PALACE","venueHall":"Nhà hàng White Palace","regionCaps":"588 PHẠM VĂN ĐỒNG, P. HIỆP BÌNH CHÁNH,\nTP. THỦ ĐỨC, THÀNH PHỐ HỒ CHÍ MINH","address":"588 Phạm Văn Đồng, Phường Hiệp Bình Chánh, TP. Thủ Đức, TP. Hồ Chí Minh","googleMapsUrl":"https://www.google.com/maps/search/?api=1&query=White+Palace+588+Pham+Van+Dong+Thu+Duc+Ho+Chi+Minh","embedMapUrl":"https://www.google.com/maps?q=White+Palace+588+Pham+Van+Dong+Thu+Duc+Ho+Chi+Minh&z=16&output=embed","venueIntro":"Tọa lạc tại không gian sảnh tiệc sang trọng bậc nhất của Nhà hàng Tiệc Cưới White Palace, nơi lưu giữ những nụ cười, tiếng chúc phúc và khoảnh khắc thiêng liêng của đêm tiệc Lễ Thành Hôn.","venueEtching":"/mauve-theme/white-palace-etching.webp","rsvpSubtitle":"Để gia đình chuẩn bị chu đáo nhất cho buổi tiệc tối tại Nhà Hàng White Palace, xin Quý khách vui lòng xác nhận trước ngày 10.01.2027.","rsvpSideOptions":[{"id":"groom","enabled":true,"label":{"vi":"Nhà Trai (Chú Rể)","en":"Groom''s Side","zh":"男方亲友（新郎方）"}},{"id":"bride","enabled":true,"label":{"vi":"Nhà Gái (Cô Dâu)","en":"Bride''s Side","zh":"女方亲友（新娘方）"}},{"id":"mutual","enabled":true,"label":{"vi":"Cả hai (Bạn chung)","en":"Both / Mutual Friends","zh":"双方共同好友"}}],"scheduleItems":[{"time":"17:30 PM","title":"ĐÓN KHÁCH","detail":"Đón tiếp Quý Khách, chụp ảnh lưu niệm và ổn định chỗ ngồi tại sảnh tiệc"},{"time":"19:30 PM","title":"KHAI TIỆC TỐI","detail":"Khai tiệc tối ấm cúng, cùng nâng ly chúc phúc và chung vui bên gia đình, bạn bè"}],"i18n":{"en":{"fullName":"Tran Le Dinh Huy","shortName":"Dinh Huy","father":"Mr. Tran Dinh Ly","mother":"Mrs. Le Thi Kim Dung","bio":"Sincere and warmhearted, he cherishes peaceful moments with family and loved ones.","ceremonyTitle":"GROOM''S WEDDING CEREMONY","cardTitle":"GROOM''S WEDDING INVITATION","timeDayHeader":"17:30 PM, SUNDAY","monthBox":"JANUARY","dayNumber":"24","yearBox":"2027","lunarDate":"( 17th Day of the 12th Lunar Month, Year of the Fire Horse )","venueHostName":"WHITE PALACE RESTAURANT","venueHall":"White Palace Restaurant","regionCaps":"588 PHAM VAN DONG, HIEP BINH CHANH WARD,\nTHU DUC CITY, HO CHI MINH CITY","address":"588 Pham Van Dong, Hiep Binh Chanh Ward, Thu Duc City, Ho Chi Minh City","venueIntro":"We will celebrate in the elegant banquet hall at White Palace Wedding Restaurant, surrounded by smiles and heartfelt blessings.","rsvpSubtitle":"Please confirm your attendance before January 10, 2027, so our family can prepare for the evening banquet at White Palace.","scheduleItems":[{"time":"17:30 PM","title":"WELCOME","detail":"Evening guest welcome, seating & commemorative photos at the White Palace hall"},{"time":"19:30 PM","title":"EVENING BANQUET","detail":"Dinner begins with toasts and celebration among family and friends."}]},"zh":{"fullName":"陈黎廷辉","shortName":"廷辉","father":"父：陈廷理","mother":"母：黎氏金蓉","bio":"真诚温暖、体贴稳重，珍视与家人及挚爱共度的每一刻平静时光。","ceremonyTitle":"新婚喜宴","cardTitle":"新婚喜宴请柬","timeDayHeader":"17:30 PM · 星期日","monthBox":"01月","dayNumber":"24日","yearBox":"2027年","lunarDate":"（农历丙午年腊月十七）","venueHostName":"WHITE PALACE 婚礼宴会厅","venueHall":"White Palace 宴会厅","regionCaps":"胡志明市守德市 · 协平政坊范文同街 588 号","address":"胡志明市守德市协平政坊范文同街 588 号 (White Palace)","venueIntro":"席设于高雅璀璨的 White Palace 婚礼宴会中心，温馨灯火与亲友的真挚祝福将伴随我们开启幸福新篇章。","rsvpSubtitle":"为便于家人周全准备 White Palace 晚宴席位与招待，烦请您于 2027年01月10日 前确认出席。","scheduleItems":[{"time":"17:30 PM","title":"迎宾接待","detail":"在 White Palace 宴会厅迎接各位宾客，合影留念并安排入座"},{"time":"19:30 PM","title":"晚宴开席","detail":"新婚晚宴正式开席，与至亲好友举杯共庆美好夜晚"}]}}},"updatedAt":null}'::jsonb)
ON CONFLICT (id) DO NOTHING;

COMMIT;
