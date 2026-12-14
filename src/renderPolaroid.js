// Draws the full polaroid composition (background + card + photo + caption) onto a canvas.
// The same function drives both the live preview and the PNG export, so they always match.

export const SIZES = {
  square: { label: 'Square', ratio: 1, hint: '1:1' },
  portrait: { label: 'Portrait', ratio: 11 / 8, hint: '8:11' },
  wide: { label: 'Wide', ratio: 5 / 8, hint: '8:5' },
};

export const FONTS = {
  caveat: { label: 'Caveat', family: 'Caveat', weight: 700, scale: 1 },
  marker: { label: 'Marker', family: 'Permanent Marker', weight: 400, scale: 0.78 },
  shadows: { label: 'Shadows', family: 'Shadows Into Light', weight: 400, scale: 0.92 },
  apple: { label: 'Script', family: 'Homemade Apple', weight: 400, scale: 0.62 },
};

export const FILTERS = {
  none: { label: 'None', css: 'none' },
  vintage: { label: 'Vintage', css: 'sepia(0.35) contrast(1.05) saturate(1.2) brightness(1.03)' },
  warm: { label: 'Warm', css: 'sepia(0.2) saturate(1.35) hue-rotate(-8deg)' },
  fade: { label: 'Fade', css: 'contrast(0.85) brightness(1.1) saturate(0.8)' },
  mono: { label: 'B&W', css: 'grayscale(1) contrast(1.1)' },
};

const BASE_PHOTO_W = 1000; // logical width of the photo area at export scale 1

let noiseCache = null;
function getNoiseCanvas() {
  if (noiseCache) return noiseCache;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 180 + Math.random() * 75;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v - 6;
    img.data[i + 3] = Math.random() * 60;
  }
  ctx.putImageData(img, 0, 0);
  // a few paper fibres
  ctx.strokeStyle = 'rgba(120,110,90,0.08)';
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const a = Math.random() * Math.PI * 2;
    const l = 4 + Math.random() * 14;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  noiseCache = c;
  return c;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawCover(ctx, img, x, y, w, h, focusX = 0.5, focusY = 0.5) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const s = Math.max(w / iw, h / ih);
  const sw = w / s;
  const sh = h / s;
  const sx = (iw - sw) * focusX;
  const sy = (ih - sh) * focusY;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawPlaceholder(ctx, x, y, w, h, dark) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#ffb199');
  g.addColorStop(0.5, '#ff7eb3');
  g.addColorStop(1, '#7a5cff');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // sun + hills for a friendly default
  ctx.fillStyle = 'rgba(255,240,200,0.9)';
  ctx.beginPath();
  ctx.arc(x + w * 0.7, y + h * 0.38, Math.min(w, h) * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(40,20,80,0.45)';
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + h * 0.72);
  ctx.quadraticCurveTo(x + w * 0.3, y + h * 0.5, x + w * 0.55, y + h * 0.74);
  ctx.quadraticCurveTo(x + w * 0.8, y + h * 0.6, x + w, y + h * 0.7);
  ctx.lineTo(x + w, y + h);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `600 ${Math.round(w * 0.045)}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Drop, paste or upload an image', x + w / 2, y + h * 0.88);
  void dark;
}

function drawBackground(ctx, W, H, bg, bgImage) {
  ctx.save();
  if (bg.type === 'transparent') {
    // nothing
  } else if (bg.type === 'image' && bgImage) {
    if (bg.blur > 0) ctx.filter = `blur(${bg.blur * (W / 1000)}px)`;
    const bleed = bg.blur > 0 ? bg.blur * 3 : 0;
    drawCover(ctx, bgImage, -bleed, -bleed, W + bleed * 2, H + bleed * 2);
    ctx.filter = 'none';
  } else if (bg.type === 'gradient') {
    const ang = ((bg.angle ?? 135) * Math.PI) / 180;
    const cx = W / 2;
    const cy = H / 2;
    const r = Math.abs(W * Math.cos(ang)) / 2 + Math.abs(H * Math.sin(ang)) / 2;
    const g = ctx.createLinearGradient(
      cx - Math.cos(ang) * r,
      cy - Math.sin(ang) * r,
      cx + Math.cos(ang) * r,
      cy + Math.sin(ang) * r
    );
    bg.colors.forEach((c, i) => g.addColorStop(i / (bg.colors.length - 1), c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = bg.color || '#ffffff';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

/**
 * Computes layout in logical units (scale 1).
 */
export function computeLayout(s) {
  const photoW = BASE_PHOTO_W;
  const photoH = photoW * SIZES[s.size].ratio;
  const border = (photoW * s.frameSize) / 100; // side/top border
  const bottom = Math.max(border * 3.4, photoW * 0.16); // the classic thick chin
  const cardW = photoW + border * 2;
  const cardH = photoH + border + bottom;

  const rad = (s.rotation * Math.PI) / 180;
  const bboxW = Math.abs(cardW * Math.cos(rad)) + Math.abs(cardH * Math.sin(rad));
  const bboxH = Math.abs(cardW * Math.sin(rad)) + Math.abs(cardH * Math.cos(rad));
  const pad = (Math.max(cardW, cardH) * s.padding) / 100;
  return {
    photoW,
    photoH,
    border,
    bottom,
    cardW,
    cardH,
    W: Math.round(bboxW + pad * 2),
    H: Math.round(bboxH + pad * 2),
  };
}

export function renderPolaroid(canvas, s, { image, bgImage, scale = 1 }) {
  const L = computeLayout(s);
  canvas.width = Math.round(L.W * scale);
  canvas.height = Math.round(L.H * scale);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, L.W, L.H);
  ctx.imageSmoothingQuality = 'high';

  drawBackground(ctx, L.W, L.H, s.background, bgImage);

  const dark = s.frame === 'dark';
  const cardColor = dark ? '#1d1d1f' : s.frame === 'cream' ? '#f6efe0' : '#fbfbf8';
  const radius = (s.borderRadius / 100) * Math.min(L.cardW, L.cardH) * 0.12;

  ctx.save();
  ctx.translate(L.W / 2, L.H / 2);
  ctx.rotate((s.rotation * Math.PI) / 180);
  const x0 = -L.cardW / 2;
  const y0 = -L.cardH / 2;

  // drop shadow
  if (s.shadow > 0) {
    const k = s.shadow / 100;
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${0.18 + 0.3 * k})`;
    ctx.shadowBlur = 20 + 90 * k;
    ctx.shadowOffsetY = 8 + 30 * k;
    roundRectPath(ctx, x0, y0, L.cardW, L.cardH, radius);
    ctx.fillStyle = cardColor;
    ctx.fill();
    ctx.restore();
    // tight contact shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.18)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    roundRectPath(ctx, x0, y0, L.cardW, L.cardH, radius);
    ctx.fillStyle = cardColor;
    ctx.fill();
    ctx.restore();
  }

  // card
  ctx.save();
  roundRectPath(ctx, x0, y0, L.cardW, L.cardH, radius);
  ctx.clip();
  ctx.fillStyle = cardColor;
  ctx.fillRect(x0, y0, L.cardW, L.cardH);

  if (s.texture) {
    const pattern = ctx.createPattern(getNoiseCanvas(), 'repeat');
    ctx.save();
    ctx.globalCompositeOperation = dark ? 'screen' : 'multiply';
    ctx.globalAlpha = dark ? 0.12 : 0.55;
    ctx.fillStyle = pattern;
    ctx.fillRect(x0, y0, L.cardW, L.cardH);
    ctx.restore();
    // soft light falloff, like real paper under light
    const sheen = ctx.createLinearGradient(x0, y0, x0 + L.cardW, y0 + L.cardH);
    sheen.addColorStop(0, dark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.35)');
    sheen.addColorStop(1, dark ? 'rgba(0,0,0,0.15)' : 'rgba(120,100,70,0.07)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x0, y0, L.cardW, L.cardH);
  }

  // photo
  const px = x0 + L.border;
  const py = y0 + L.border;
  const photoRadius = radius * 0.25;
  ctx.save();
  roundRectPath(ctx, px, py, L.photoW, L.photoH, photoRadius);
  ctx.clip();
  ctx.fillStyle = '#222';
  ctx.fillRect(px, py, L.photoW, L.photoH);
  if (image) {
    ctx.filter = FILTERS[s.filter]?.css || 'none';
    drawCover(ctx, image, px, py, L.photoW, L.photoH, s.focusX, s.focusY);
    ctx.filter = 'none';
  } else {
    drawPlaceholder(ctx, px, py, L.photoW, L.photoH, dark);
  }
  if (s.texture) {
    // light film grain + vignette on the print
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = ctx.createPattern(getNoiseCanvas(), 'repeat');
    ctx.fillRect(px, py, L.photoW, L.photoH);
    ctx.restore();
  }
  const vg = ctx.createRadialGradient(
    px + L.photoW / 2, py + L.photoH / 2, Math.min(L.photoW, L.photoH) * 0.35,
    px + L.photoW / 2, py + L.photoH / 2, Math.max(L.photoW, L.photoH) * 0.75
  );
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = vg;
  ctx.fillRect(px, py, L.photoW, L.photoH);
  ctx.restore();

  // inset edge where the print meets the frame
  ctx.save();
  roundRectPath(ctx, px, py, L.photoW, L.photoH, photoRadius);
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // caption
  const text = (s.message || '').trim();
  if (text) {
    const font = FONTS[s.font] || FONTS.caveat;
    const areaTop = py + L.photoH;
    const areaH = L.bottom;
    let fontSize = areaH * 0.42 * font.scale * (s.fontScale / 100);
    ctx.font = `${font.weight} ${fontSize}px "${font.family}", cursive`;
    const maxW = L.photoW * 0.96;
    const measured = ctx.measureText(text).width;
    if (measured > maxW) {
      fontSize *= maxW / measured;
      ctx.font = `${font.weight} ${fontSize}px "${font.family}", cursive`;
    }
    ctx.fillStyle = s.textColor || (dark ? '#f1f1f1' : '#2b2b2b');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.translate(x0 + L.cardW / 2, areaTop + areaH / 2);
    ctx.rotate(-0.012); // hand-written lines are never perfectly level
    ctx.globalAlpha = 0.92;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  ctx.restore(); // card clip
  ctx.restore(); // transform
  return L;
}
