import { expandGuestTitle } from './guestTitle';
/**
 * Couture Raised-Embossed "HH" Wedding QR Invitation Card Renderer
 * Renders a high-resolution (1680 × 1120 px) luxury warm-cream cotton card matching the physical reference:
 *  - Paper Stock: Warm champagne-cream (#F5EADE) with subtle cotton-rag texture & hairline frame
 *  - Raised Embossed Ink: Rich warm cocoa-bronze (#7D533A) with tactile 3D raised bevel & interlocking HH weave
 *  - Left / Main Panel: Woven interlocking "HH", side-accurate date from Neon DB, couple names, and "KÍNH MỜI: ........."
 *  - Right Fold Panel: Enlarged, crisp readable QR header, scannable cocoa-espresso QR plaque, scan prompt, venue & inviter
 */

import { localizeInviterName } from '../config/chineseInvitation';

const PALETTE = {
  paperLight: '#F8EFE5',
  paperBase: '#F5EADE',
  paperEdgeHex: '#ECDECE',
  inkPrimary: '#7D533A',
  inkHighlight: '#8E6248',
  inkDeep: '#6A442E',
  inkSoft: '#8A6047',
  qrDarkRgb: [0x4f, 0x31, 0x20], // Deep espresso (#4F3120) for crisp >9:1 QR contrast
  qrLightHex: '#FBF6EF',
  qrLightRgb: [0xfb, 0xf6, 0xef],
};

function drawTrackedText(ctx, text, x, y, trackingPx = 0, align = 'center') {
  const chars = Array.from(String(text || ''));
  if (chars.length === 0) return;
  if (!trackingPx) {
    const prevAlign = ctx.textAlign;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
    ctx.textAlign = prevAlign;
    return;
  }

  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((sum, w) => sum + w, 0) + trackingPx * Math.max(0, chars.length - 1);

  let cursorX = x;
  if (align === 'center') cursorX = x - totalWidth / 2;
  else if (align === 'right') cursorX = x - totalWidth;

  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i += 1) {
    ctx.fillText(chars[i], cursorX, y);
    cursorX += widths[i] + trackingPx;
  }
  ctx.textAlign = prevAlign;
}

function measureTrackedTextWidth(ctx, text, trackingPx = 0) {
  const chars = Array.from(String(text || ''));
  if (chars.length === 0) return 0;
  const sum = chars.reduce((acc, ch) => acc + ctx.measureText(ch).width, 0);
  return sum + trackingPx * Math.max(0, chars.length - 1);
}

function drawRaisedTrackedText(ctx, text, x, y, trackingPx = 0, align = 'center', fill = PALETTE.inkPrimary) {
  ctx.save();
  ctx.fillStyle = 'rgba(255, 251, 246, 0.72)';
  drawTrackedText(ctx, text, x - 0.7, y - 0.8, trackingPx, align);
  ctx.fillStyle = 'rgba(88, 52, 31, 0.16)';
  drawTrackedText(ctx, text, x + 1.0, y + 1.3, trackingPx, align);
  ctx.fillStyle = fill;
  drawTrackedText(ctx, text, x, y, trackingPx, align);
  ctx.restore();
}

function paintCottonPaperStock(ctx, width, height) {
  // Exact warm champagne-cream (#F5EADE) matching the uploaded reference card
  const bgGrad = ctx.createRadialGradient(
    width * 0.44,
    height * 0.44,
    width * 0.06,
    width * 0.5,
    height * 0.5,
    width * 0.84
  );
  bgGrad.addColorStop(0, PALETTE.paperLight);
  bgGrad.addColorStop(0.58, PALETTE.paperBase);
  bgGrad.addColorStop(1, PALETTE.paperEdgeHex);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle top-left directional daylight sheen across the cotton stock
  const lightGrad = ctx.createLinearGradient(0, 0, width, height);
  lightGrad.addColorStop(0, 'rgba(255, 252, 247, 0.32)');
  lightGrad.addColorStop(0.52, 'rgba(255, 250, 244, 0.04)');
  lightGrad.addColorStop(1, 'rgba(138, 96, 71, 0.08)');
  ctx.fillStyle = lightGrad;
  ctx.fillRect(0, 0, width, height);

  // Tactile fine cotton micro-grain
  const tileSize = 180;
  const grainCanvas = document.createElement('canvas');
  grainCanvas.width = tileSize;
  grainCanvas.height = tileSize;
  const gCtx = grainCanvas.getContext('2d');
  const imgData = gCtx.createImageData(tileSize, tileSize);
  const data = imgData.data;
  let seed = 17012027;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < tileSize; y += 1) {
    for (let x = 0; x < tileSize; x += 1) {
      const idx = (y * tileSize + x) * 4;
      const r = nextRand();
      const linen = (x % 6 === 0 ? 1.5 : 0) + (y % 6 === 0 ? -1.5 : 0);
      const delta = Math.round((r - 0.5) * 10 + linen);
      if (delta >= 0) {
        data[idx] = 255;
        data[idx + 1] = 250;
        data[idx + 2] = 244;
        data[idx + 3] = Math.min(20, delta * 3);
      } else {
        data[idx] = 138;
        data[idx + 1] = 98;
        data[idx + 2] = 72;
        data[idx + 3] = Math.min(18, -delta * 3);
      }
    }
  }
  gCtx.putImageData(imgData, 0, 0);
  const pattern = ctx.createPattern(grainCanvas, 'repeat');
  if (pattern) {
    ctx.save();
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Subtle warm cocoa-taupe perimeter frame matching the reference card border
  const inset = 28;
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 83, 58, 0.24)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(inset + 0.5, inset + 0.5, width - inset * 2 - 1, height - inset * 2 - 1);
  ctx.strokeStyle = 'rgba(255, 251, 246, 0.58)';
  ctx.lineWidth = 1;
  ctx.strokeRect(inset + 1.8, inset + 1.8, width - inset * 2 - 3.6, height - inset * 2 - 3.6);
  ctx.restore();
}

/**
 * Draws a single classical Roman Serif capital 'H' with bracketed serifs onto `mCtx`.
 */
function drawClassicalRomanH(mCtx, cx, cy, hHeight, spanX, stemW, barH, serifExt, serifCapH, bracketH) {
  const topY = cy - hHeight / 2;
  const botY = cy + hHeight / 2;
  const leftStemX = cx - spanX / 2;
  const rightStemX = cx + spanX / 2;

  const drawStemWithBracketedSerifs = (stemCx) => {
    const halfStem = stemW / 2;
    const halfSerif = halfStem + serifExt;

    mCtx.beginPath();
    // Top-left serif cap -> curved bracket into left side of stem
    mCtx.moveTo(stemCx - halfSerif, topY);
    mCtx.lineTo(stemCx + halfSerif, topY);
    mCtx.lineTo(stemCx + halfSerif, topY + serifCapH);
    mCtx.quadraticCurveTo(
      stemCx + halfStem,
      topY + serifCapH,
      stemCx + halfStem,
      topY + serifCapH + bracketH
    );
    // Down right side of stem -> curved bracket out to bottom-right serif
    mCtx.lineTo(stemCx + halfStem, botY - serifCapH - bracketH);
    mCtx.quadraticCurveTo(
      stemCx + halfStem,
      botY - serifCapH,
      stemCx + halfSerif,
      botY - serifCapH
    );
    mCtx.lineTo(stemCx + halfSerif, botY);
    mCtx.lineTo(stemCx - halfSerif, botY);
    mCtx.lineTo(stemCx - halfSerif, botY - serifCapH);
    mCtx.quadraticCurveTo(
      stemCx - halfStem,
      botY - serifCapH,
      stemCx - halfStem,
      botY - serifCapH - bracketH
    );
    // Up left side of stem -> curved bracket out to top-left serif
    mCtx.lineTo(stemCx - halfStem, topY + serifCapH + bracketH);
    mCtx.quadraticCurveTo(
      stemCx - halfStem,
      topY + serifCapH,
      stemCx - halfSerif,
      topY + serifCapH
    );
    mCtx.closePath();
    mCtx.fill();
  };

  drawStemWithBracketedSerifs(leftStemX);
  drawStemWithBracketedSerifs(rightStemX);

  // Horizontal crossbar
  mCtx.fillRect(leftStemX, cy - barH / 2, spanX, barH);
}

function renderMonogramMask(monogramText, size) {
  const mask = document.createElement('canvas');
  mask.width = size;
  mask.height = size;
  const mCtx = mask.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const clean = String(monogramText || 'HH').trim().toUpperCase() || 'HH';
  const chars = Array.from(clean);

  mCtx.fillStyle = '#000000';

  if (clean === 'HH') {
    // Exact woven interlocking Roman Serif "HH" proportions measured from reference image:
    // H1 (upper-left) & H2 (lower-right) with over/under crossbar weave knockouts
    const hHeight = 278;
    const spanX = 184;
    const stemW = 31;
    const barH = 19;
    const serifExt = 25;
    const serifCapH = 7.5;
    const bracketH = 18;
    const offsetX = 83;
    const offsetY = 54;
    const gap = 8.5;

    const h1x = cx - offsetX / 2;
    const h1y = cy - offsetY / 2;
    const h2x = cx + offsetX / 2;
    const h2y = cy + offsetY / 2;

    // 1. Draw both classical Roman H glyphs
    drawClassicalRomanH(mCtx, h1x, h1y, hHeight, spanX, stemW, barH, serifExt, serifCapH, bracketH);
    drawClassicalRomanH(mCtx, h2x, h2y, hHeight, spanX, stemW, barH, serifExt, serifCapH, bracketH);

    // 2. Knockout #1: H1's crossbar passes IN FRONT OF H2's left vertical stem
    const h2LeftStemX = h2x - spanX / 2;
    mCtx.globalCompositeOperation = 'destination-out';
    mCtx.fillRect(
      h2LeftStemX - stemW,
      h1y - barH / 2 - gap,
      stemW * 2,
      barH + gap * 2
    );
    mCtx.globalCompositeOperation = 'source-over';
    mCtx.fillRect(h1x - spanX / 2, h1y - barH / 2, spanX, barH);

    // 3. Knockout #2: H2's crossbar passes IN FRONT OF H1's right vertical stem
    const h1RightStemX = h1x + spanX / 2;
    mCtx.globalCompositeOperation = 'destination-out';
    mCtx.fillRect(
      h1RightStemX - stemW,
      h2y - barH / 2 - gap,
      stemW * 2,
      barH + gap * 2
    );
    mCtx.globalCompositeOperation = 'source-over';
    mCtx.fillRect(h2x - spanX / 2, h2y - barH / 2, spanX, barH);
  } else if (chars.length === 2) {
    mCtx.textBaseline = 'middle';
    mCtx.textAlign = 'center';
    mCtx.font = '600 288px "Playfair Display", "Cormorant Garamond", Georgia, serif';
    mCtx.fillText(chars[0], cx - 48, cy - 30);
    mCtx.globalCompositeOperation = 'destination-out';
    mCtx.lineWidth = 12;
    mCtx.strokeStyle = '#000000';
    mCtx.strokeText(chars[1], cx + 48, cy + 30);
    mCtx.globalCompositeOperation = 'source-over';
    mCtx.fillText(chars[1], cx + 48, cy + 30);
  } else {
    mCtx.textBaseline = 'middle';
    mCtx.textAlign = 'center';
    mCtx.font = '600 260px "Playfair Display", "Cormorant Garamond", Georgia, serif';
    mCtx.fillText(clean.slice(0, 3), cx, cy);
  }

  return mask;
}

function drawRaisedEmbossedMonogram(ctx, monogramText, centerX, centerY) {
  const box = 520;
  const mask = renderMonogramMask(monogramText, box);
  const left = Math.round(centerX - box / 2);
  const top = Math.round(centerY - box / 2);

  // Build raised warm cocoa-bronze (#7D533A) ink face
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = box;
  faceCanvas.height = box;
  const fCtx = faceCanvas.getContext('2d');
  fCtx.drawImage(mask, 0, 0);
  fCtx.globalCompositeOperation = 'source-in';
  const faceGrad = fCtx.createLinearGradient(80, 70, box - 80, box - 70);
  faceGrad.addColorStop(0, PALETTE.inkHighlight);
  faceGrad.addColorStop(0.48, PALETTE.inkPrimary);
  faceGrad.addColorStop(1, PALETTE.inkDeep);
  fCtx.fillStyle = faceGrad;
  fCtx.fillRect(0, 0, box, box);

  // Subtle 3D raised ink top-left specular bevel & bottom-right edge depth
  const innerHighlight = document.createElement('canvas');
  innerHighlight.width = box;
  innerHighlight.height = box;
  const ihCtx = innerHighlight.getContext('2d');
  ihCtx.fillStyle = 'rgba(255, 240, 226, 0.34)';
  ihCtx.fillRect(0, 0, box, box);
  ihCtx.globalCompositeOperation = 'destination-out';
  ihCtx.drawImage(mask, 1.6, 1.6);

  const innerShade = document.createElement('canvas');
  innerShade.width = box;
  innerShade.height = box;
  const isCtx = innerShade.getContext('2d');
  isCtx.fillStyle = 'rgba(66, 37, 20, 0.28)';
  isCtx.fillRect(0, 0, box, box);
  isCtx.globalCompositeOperation = 'destination-out';
  isCtx.drawImage(mask, -1.5, -1.5);

  fCtx.globalCompositeOperation = 'source-atop';
  fCtx.drawImage(innerShade, 0, 0);
  fCtx.drawImage(innerHighlight, 0, 0);

  // 1. Soft raised-ink cast shadow onto the #F5EADE cream paper
  ctx.save();
  ctx.shadowColor = 'rgba(88, 50, 28, 0.22)';
  ctx.shadowBlur = 5.5;
  ctx.shadowOffsetX = 2.4;
  ctx.shadowOffsetY = 3.2;
  ctx.drawImage(faceCanvas, left, top);
  ctx.restore();

  // 2. Subtle top-left paper ridge catchlight + crisp raised monogram face
  ctx.save();
  ctx.shadowColor = 'rgba(255, 250, 244, 0.68)';
  ctx.shadowBlur = 1.6;
  ctx.shadowOffsetX = -1.2;
  ctx.shadowOffsetY = -1.2;
  ctx.drawImage(faceCanvas, left, top);
  ctx.restore();
}

function drawTintedQrCanvas(sourceQrCanvas, targetSize) {
  const out = document.createElement('canvas');
  out.width = targetSize;
  out.height = targetSize;
  const oCtx = out.getContext('2d');
  oCtx.fillStyle = PALETTE.qrLightHex;
  oCtx.fillRect(0, 0, targetSize, targetSize);

  const tmp = document.createElement('canvas');
  tmp.width = targetSize;
  tmp.height = targetSize;
  const tCtx = tmp.getContext('2d');
  tCtx.imageSmoothingEnabled = false;
  tCtx.drawImage(sourceQrCanvas, 0, 0, targetSize, targetSize);

  const img = tCtx.getImageData(0, 0, targetSize, targetSize);
  const d = img.data;
  const darkRgb = PALETTE.qrDarkRgb;
  const lightRgb = PALETTE.qrLightRgb;

  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    const lum = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    const isDark = a > 128 && lum < 160;
    d[i] = isDark ? darkRgb[0] : lightRgb[0];
    d[i + 1] = isDark ? darkRgb[1] : lightRgb[1];
    d[i + 2] = isDark ? darkRgb[2] : lightRgb[2];
    d[i + 3] = 255;
  }
  oCtx.putImageData(img, 0, 0);
  return out;
}

/**
 * Generates a high-resolution PNG data URL of the luxury raised-embossed HH Wedding QR Card.
 */
export async function renderWeddingQrCardDataUrl({
  qrCanvas,
  side = 'bride',
  guestName = '',
  inviter = '',
  lang = 'vi',
  monogram = 'HH',
  dateShort = '',
  brideShortName = 'Thu Hiền',
  groomShortName = 'Đình Huy',
  venueHall = '',
}) {
  if (!qrCanvas) throw new Error('QR canvas not ready');

  const resolvedDate =
    String(dateShort || '').trim() || (side === 'groom' ? '24.01.2027' : '17.01.2027');
  const firstCouple = side === 'groom' ? groomShortName : brideShortName;
  const secondCouple = side === 'groom' ? brideShortName : groomShortName;
  const subtitleLine = `${String(firstCouple || '').toUpperCase()}   &   ${String(
    secondCouple || ''
  ).toUpperCase()}`;
  const invitePrefix =
    lang === 'en' ? 'CORDIALLY INVITED:' : lang === 'zh' ? '诚挚敬邀：' : 'KÍNH MỜI:';
  const cleanGuest = expandGuestTitle(guestName);
  const topQrHeader =
    lang === 'en' ? 'DIGITAL INVITATION' : lang === 'zh' ? '专属电子请柬' : 'THIỆP MỜI ĐIỆN TỬ';
  const scanPrompt =
    lang === 'en'
      ? 'SCAN QR CODE TO OPEN INVITATION'
      : lang === 'zh'
        ? '微信 / 相机扫码开启专属请柬'
        : 'QUÉT MÃ QR ĐỂ MỞ THIỆP MỜI';
  const cleanVenue =
    String(venueHall || '').trim() ||
    (side === 'groom' ? 'Nhà hàng White Palace' : 'Tư gia Nhà Gái');
  const localizedFrom =
    inviter && String(inviter).trim() ? localizeInviterName(inviter, lang) : '';
  const fromPrefix = lang === 'en' ? 'From: ' : lang === 'zh' ? '敬邀：' : 'Từ: ';
  const fullFromLine = localizedFrom ? `${fromPrefix}${localizedFrom}` : '';

  // Explicitly trigger browser font loading for every face + unicode subset used on the canvas
  // (document.fonts.ready alone skips unused @font-face rules on /admin, causing the first card
  // to fall back to bold Georgia while subsequent cards switch to a lighter webfont).
  if (typeof document !== 'undefined' && document.fonts) {
    try {
      const sampleText = `${resolvedDate}${subtitleLine}${invitePrefix}${cleanGuest}${topQrHeader}${scanPrompt}${cleanVenue}${fullFromLine}${monogram || 'HH'}ÁÀẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬĐÉÈẺẼẸÊẾỀỂỄỆÍÌỈĨỊÓÒỎÕỌÔỐỒỔỖỘƠỚỜỞỠỢÚÙỦŨỤƯỨỪỬỮỰÝỲỶỸỴ`;
      const fontSpecs =
        lang === 'zh'
          ? [
              '600 54px "Playfair Display"',
              '500 22px "Noto Serif SC"',
              '600 25px "Noto Serif SC"',
              '700 42px "Noto Serif SC"',
            ]
          : [
              '600 54px "Playfair Display"',
              '600 22px "Playfair Display"',
              'italic 700 48px "Playfair Display"',
              'italic 700 29px "Playfair Display"',
              '600 20px "Cormorant Garamond"',
              'italic 600 24px "Cormorant Garamond"',
              '600 22px "Cormorant Garamond"',
            ];
      await Promise.race([
        Promise.allSettled([
          ...fontSpecs.map((spec) => document.fonts.load(spec, sampleText)),
          document.fonts.ready,
        ]),
        new Promise((resolve) => window.setTimeout(resolve, 2500)),
      ]);
    } catch {
      // continue with available fonts
    }
  }

  const width = 1680;
  const height = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // 1. Warm champagne-cream (#F5EADE) cotton paper stock + hairline border
  paintCottonPaperStock(ctx, width, height);

  // 2. Subtle vertical paper fold crease separating Main Face (left) and QR Panel (right)
  const foldX = 1128;
  ctx.save();
  const creaseShadow = ctx.createLinearGradient(foldX - 10, 0, foldX + 8, 0);
  creaseShadow.addColorStop(0, 'rgba(125, 83, 58, 0)');
  creaseShadow.addColorStop(0.5, 'rgba(125, 83, 58, 0.20)');
  creaseShadow.addColorStop(0.66, 'rgba(255, 251, 245, 0.68)');
  creaseShadow.addColorStop(1, 'rgba(255, 251, 245, 0)');
  ctx.fillStyle = creaseShadow;
  ctx.fillRect(foldX - 10, 30, 18, height - 60);
  ctx.restore();

  // ═══════════════════════════════════════════════════════════════════════════
  // LEFT / MAIN INVITATION PANEL (Woven Raised-Embossed HH + Date + KÍNH MỜI)
  // ═══════════════════════════════════════════════════════════════════════════
  const mainCenterX = 578;

  // 3. Raised-embossed woven interlocking "HH" monogram in exact #7D533A cocoa-bronze
  drawRaisedEmbossedMonogram(ctx, monogram || 'HH', mainCenterX, 366);

  // 4. Side-specific Wedding Date right below the embossed HH (Bride: 17.01.2027 | Groom: 24.01.2027)
  ctx.save();
  ctx.font = '600 54px "Playfair Display", Georgia, serif';
  drawRaisedTrackedText(ctx, resolvedDate, mainCenterX, 642, 4.2, 'center', PALETTE.inkPrimary);
  ctx.restore();

  // Couple names ONLY beneath the date (no ceremony title like "Lễ Thành Hôn" / "Lễ Vu Quy")
  ctx.save();
  ctx.font =
    lang === 'zh'
      ? '500 22px "Noto Serif SC", "Playfair Display", serif'
      : '600 20px "Cormorant Garamond", "Playfair Display", Georgia, serif';
  drawRaisedTrackedText(
    ctx,
    subtitleLine,
    mainCenterX,
    696,
    lang === 'zh' ? 3.5 : 4.2,
    'center',
    PALETTE.inkSoft
  );
  ctx.restore();

  // 5. Bottom "KÍNH MỜI: ........................................" with Personalized Guest Name
  const lineY = 954;
  const leftMarginX = 112;
  const rightLineEndX = 1046;

  ctx.save();
  ctx.font =
    lang === 'zh'
      ? '500 23px "Noto Serif SC", serif'
      : 'italic 600 24px "Cormorant Garamond", "Playfair Display", Georgia, serif';

  const prefixTracking = lang === 'zh' ? 2.5 : 2.2;
  const prefixWidth = measureTrackedTextWidth(ctx, invitePrefix, prefixTracking);
  drawRaisedTrackedText(ctx, invitePrefix, leftMarginX, lineY, prefixTracking, 'left', PALETTE.inkPrimary);

  // Fine dotted/stippled cocoa-bronze invitation line matching the physical reference card
  const ruleStartX = leftMarginX + prefixWidth + 10;
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 83, 58, 0.62)';
  ctx.lineWidth = 1.35;
  ctx.setLineDash([2.2, 4.2]);
  ctx.beginPath();
  ctx.moveTo(ruleStartX, lineY + 2);
  ctx.lineTo(rightLineEndX, lineY + 2);
  ctx.stroke();
  ctx.restore();

  // Render Guest Name gracefully centered above the invitation line in bold raised cocoa ink
  if (cleanGuest) {
    const availLineW = rightLineEndX - ruleStartX - 32;
    let fontSize = lang === 'zh' ? 42 : 44;
    const setGuestFont = (sz) => {
      ctx.font =
        lang === 'zh'
          ? `700 ${sz}px "Noto Serif SC", "Cormorant Garamond", serif`
          : `italic 700 ${sz}px "Playfair Display", Georgia, serif`;
    };
    setGuestFont(fontSize);
    while (fontSize > 22 && ctx.measureText(cleanGuest).width > availLineW) {
      fontSize -= 2;
      setGuestFont(fontSize);
    }
    drawRaisedTrackedText(
      ctx,
      cleanGuest,
      (ruleStartX + rightLineEndX) / 2,
      lineY - 12,
      0,
      'center',
      PALETTE.inkDeep
    );
  }
  ctx.restore();

  // ═══════════════════════════════════════════════════════════════════════════
  // RIGHT FOLD PANEL: Enlarged, Crisp Readable QR Plaque & Details
  // ═══════════════════════════════════════════════════════════════════════════
  const rightCenterX = Math.round((foldX + (width - 28)) / 2); // ~1390
  const maxRightTextW = width - 28 - foldX - 48; // ~476px safe inner width

  // Enlarged Top QR Header ("THIỆP MỜI ĐIỆN TỬ")
  ctx.save();
  let headerFontSz = lang === 'zh' ? 25 : 22;
  let headerTracking = lang === 'zh' ? 4.0 : 3.8;
  const setHeaderFont = (sz) => {
    ctx.font =
      lang === 'zh'
        ? `600 ${sz}px "Noto Serif SC", serif`
        : `600 ${sz}px "Playfair Display", "Cormorant Garamond", serif`;
  };
  setHeaderFont(headerFontSz);
  while (headerFontSz > 16 && measureTrackedTextWidth(ctx, topQrHeader, headerTracking) > maxRightTextW) {
    headerFontSz -= 1;
    headerTracking = Math.max(1.8, headerTracking - 0.3);
    setHeaderFont(headerFontSz);
  }
  drawRaisedTrackedText(ctx, topQrHeader, rightCenterX, 222, headerTracking, 'center', PALETTE.inkPrimary);

  // Delicate ornamental rule with center diamond under topQrHeader
  ctx.strokeStyle = 'rgba(125, 83, 58, 0.42)';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(rightCenterX - 92, 250);
  ctx.lineTo(rightCenterX - 15, 250);
  ctx.moveTo(rightCenterX + 15, 250);
  ctx.lineTo(rightCenterX + 92, 250);
  ctx.stroke();
  ctx.fillStyle = PALETTE.inkPrimary;
  ctx.font = '15px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('✦', rightCenterX, 255);
  ctx.restore();

  // Letterpress QR Card Frame
  const frameSize = 360;
  const qrSize = 300;
  const frameX = Math.round(rightCenterX - frameSize / 2);
  const frameY = 286;

  ctx.save();
  ctx.shadowColor = 'rgba(92, 54, 32, 0.11)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = PALETTE.qrLightHex;
  ctx.fillRect(frameX, frameY, frameSize, frameSize);
  ctx.restore();

  // Outer & inner warm cocoa hairline borders + 4 corner ticks
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 83, 58, 0.48)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(frameX + 0.5, frameY + 0.5, frameSize - 1, frameSize - 1);
  ctx.strokeStyle = 'rgba(125, 83, 58, 0.28)';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(frameX + 8.5, frameY + 8.5, frameSize - 17, frameSize - 17);

  const tick = 15;
  ctx.strokeStyle = PALETTE.inkPrimary;
  ctx.lineWidth = 1.8;
  const corners = [
    [frameX + 5, frameY + 5, 1, 1],
    [frameX + frameSize - 5, frameY + 5, -1, 1],
    [frameX + 5, frameY + frameSize - 5, 1, -1],
    [frameX + frameSize - 5, frameY + frameSize - 5, -1, -1],
  ];
  for (const [cx0, cy0, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx0, cy0 + dy * tick);
    ctx.lineTo(cx0, cy0);
    ctx.lineTo(cx0 + dx * tick, cy0);
    ctx.stroke();
  }
  ctx.restore();

  // Draw crisp deep cocoa-espresso QR code inside the frame
  const qrImg = drawTintedQrCanvas(qrCanvas, qrSize);
  const qrX = Math.round(rightCenterX - qrSize / 2);
  const qrY = Math.round(frameY + (frameSize - qrSize) / 2);
  ctx.drawImage(qrImg, qrX, qrY);

  // Centered warm ivory "HH" medallion inside QR (safely within Level H 30% error recovery)
  const badgeR = 27;
  const badgeCx = rightCenterX;
  const badgeCy = frameY + frameSize / 2;
  ctx.save();
  ctx.fillStyle = PALETTE.qrLightHex;
  ctx.beginPath();
  ctx.arc(badgeCx, badgeCy, badgeR + 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(125, 83, 58, 0.62)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = PALETTE.inkPrimary;
  ctx.font = '600 23px "Playfair Display", "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(monogram || 'HH').slice(0, 3), badgeCx, badgeCy + 1);
  ctx.restore();

  // Enlarged Scan Instruction, Venue Caption & Inviter below the QR Frame
  ctx.save();
  let scanSz = lang === 'zh' ? 23 : 20;
  let scanTracking = lang === 'zh' ? 2.4 : 2.4;
  const setScanFont = (sz) => {
    ctx.font =
      lang === 'zh'
        ? `600 ${sz}px "Noto Serif SC", serif`
        : `600 ${sz}px "Playfair Display", "Cormorant Garamond", serif`;
  };
  setScanFont(scanSz);
  while (scanSz > 14 && measureTrackedTextWidth(ctx, scanPrompt, scanTracking) > maxRightTextW) {
    scanSz -= 0.5;
    scanTracking = Math.max(1.0, scanTracking - 0.2);
    setScanFont(scanSz);
  }
  drawRaisedTrackedText(
    ctx,
    scanPrompt,
    rightCenterX,
    frameY + frameSize + 56,
    scanTracking,
    'center',
    PALETTE.inkPrimary
  );

  let venueSz = lang === 'zh' ? 25 : 27;
  const setVenueFont = (sz) => {
    ctx.font =
      lang === 'zh'
        ? `600 ${sz}px "Noto Serif SC", serif`
        : `italic 700 ${sz}px "Playfair Display", Georgia, serif`;
  };
  setVenueFont(venueSz);
  while (venueSz > 17 && ctx.measureText(cleanVenue).width > maxRightTextW) {
    venueSz -= 1;
    setVenueFont(venueSz);
  }
  drawRaisedTrackedText(
    ctx,
    cleanVenue,
    rightCenterX,
    frameY + frameSize + 106,
    0,
    'center',
    PALETTE.inkDeep
  );

  if (fullFromLine) {
    let fromSz = lang === 'zh' ? 21 : 22;
    const setFromFont = (sz) => {
      ctx.font =
        lang === 'zh'
          ? `500 ${sz}px "Noto Serif SC", serif`
          : `600 ${sz}px "Cormorant Garamond", "Playfair Display", Georgia, serif`;
    };
    setFromFont(fromSz);
    while (fromSz > 16 && ctx.measureText(fullFromLine).width > maxRightTextW) {
      fromSz -= 1;
      setFromFont(fromSz);
    }
    drawRaisedTrackedText(
      ctx,
      fullFromLine,
      rightCenterX,
      frameY + frameSize + 150,
      0.4,
      'center',
      PALETTE.inkSoft
    );
  }
  ctx.restore();

  return canvas.toDataURL('image/png');
}
