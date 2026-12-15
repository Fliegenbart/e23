/**
 * Lays out one label at the printer's resolution: the photo with its effect,
 * the E23 wordmark, the claim, the company logos and a QR code. The result is
 * pure black and white, so the DYMO prints exactly what the screen shows.
 */
import QRCode from "qrcode";
import { applyEffect, bitsToRgba, toGray, type EffectId } from "./effects";
import { labelSizes, logos, mmToPx, printArea, type Settings } from "./config";

const WIDE = "Archivo";
const BODY = "Sora";

let assets: Promise<Map<string, HTMLImageElement>> | null = null;

/** Fonts and logos, loaded once. A missing logo is left out, not fatal. */
export function loadAssets() {
  assets ??= (async () => {
    await Promise.allSettled([
      document.fonts.load(`900 40px ${WIDE}`),
      document.fonts.load(`700 40px ${BODY}`),
      document.fonts.load(`400 40px ${BODY}`),
    ]);
    const images = new Map<string, HTMLImageElement>();
    await Promise.all(
      logos.map(
        (logo) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
              images.set(logo.id, img);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = logo.src;
          }),
      ),
    );
    return images;
  })();
  return assets;
}

type Box = { x: number; y: number; w: number; h: number };

type Layout = {
  width: number;
  height: number;
  /** The "Kunst" layout: big picture, wordmark inside it, no sentence. */
  art: boolean;
  photo: Box;
  header: Box;
  text: Box;
  qr: Box | null;
  logos: Box;
};

/** Where everything goes, in printer dots. */
export function layout(settings: Settings): Layout {
  const size = labelSizes[settings.size] ?? labelSizes.gross;
  // Only the part the printer can reach: the canvas maps 1:1 onto it.
  const area = printArea(size);
  const W = mmToPx(area.width);
  const H = mmToPx(area.height);
  const m = mmToPx(2.5);
  const gap = mmToPx(1.5);
  const hasQr = settings.qrUrl.trim().length > 0;

  if (W >= H) {
    // Landscape label (address size): photo on the left, words on the right.
    const ph = H - 2 * m;
    const pw = Math.min(Math.round((ph * 4) / 3), Math.round(W * 0.48));
    const x0 = m + pw + gap * 1.5;
    const cw = W - x0 - m;
    const headerH = mmToPx(5.5);
    const qrSize = hasQr ? Math.min(mmToPx(13), H - 2 * m - headerH - gap - mmToPx(2)) : 0;
    const logosH = mmToPx(4.2);
    const textW = cw - (hasQr ? qrSize + gap : 0);
    const textY = m + headerH + gap;
    return {
      width: W,
      height: H,
      art: false,
      photo: { x: m, y: m, w: pw, h: ph },
      header: { x: x0, y: m, w: cw, h: headerH },
      text: { x: x0, y: textY, w: textW, h: H - m - logosH - gap - textY },
      qr: hasQr ? { x: W - m - qrSize, y: H - m - qrSize - mmToPx(2), w: qrSize, h: qrSize } : null,
      logos: { x: x0, y: H - m - logosH, w: textW, h: logosH },
    };
  }

  // Portrait label: header, photo, then claim with QR code, logos at the foot.
  // Keep 2.5 mm from every edge of the paper where the printer allows it,
  // and as much room on the left as on the right of the label itself.
  const side = Math.max(2.5, area.left + 0.5, area.right + 0.5);
  const l = mmToPx(side - area.left);
  const r = mmToPx(side - area.right);
  const t = mmToPx(Math.max(0.5, 2.5 - area.top));
  const b = mmToPx(Math.max(0.5, 2.5 - area.bottom));
  const iw = W - l - r;
  const headerH = mmToPx(7);
  // The tall "Ins Wandeln" mark needs a taller foot to stay readable.
  const logosH = mmToPx(settings.logos.inswandeln ? 11 : 6.5);
  if (settings.art) {
    // Picture from the top down to the logos; the wordmark goes into it.
    const ph = H - t - b - logosH - mmToPx(3);
    return {
      width: W,
      height: H,
      art: true,
      header: { x: l, y: t, w: iw, h: headerH },
      photo: { x: l, y: t, w: iw, h: ph },
      text: { x: l, y: t + ph, w: iw, h: 0 },
      qr: null,
      logos: { x: l, y: H - b - logosH, w: iw, h: logosH },
    };
  }
  const qrSize = hasQr ? mmToPx(H > mmToPx(80) ? 17 : 14) : 0;
  // Without a QR code the words need less height and the photo gets it.
  const textH = Math.max(qrSize + mmToPx(2.2), mmToPx(settings.words ?? (hasQr ? 12 : 10)));
  const footer = textH + gap + logosH;
  const photoTop = t + headerH + gap;
  const room = H - b - footer - gap - photoTop;
  const ph = Math.min(Math.round(iw * 1.25), room);
  const textY = photoTop + ph + gap;
  return {
    width: W,
    height: H,
    art: false,
    header: { x: l, y: t, w: iw, h: headerH },
    photo: { x: l, y: photoTop, w: iw, h: ph },
    text: { x: l, y: textY, w: iw - (hasQr ? qrSize + gap : 0), h: textH },
    qr: hasQr ? { x: W - r - qrSize, y: textY, w: qrSize, h: qrSize } : null,
    logos: { x: l, y: H - b - logosH, w: iw, h: logosH },
  };
}

/** Width over height of the whole label, for showing it on screen. */
export function labelAspect(settings: Settings) {
  const area = printArea(labelSizes[settings.size] ?? labelSizes.gross);
  return area.width / area.height;
}

/** Width over height of the photo on the label, to crop the camera picture. */
export function photoAspect(settings: Settings) {
  const { photo } = layout(settings);
  return photo.w / photo.h;
}

/**
 * Cut the middle of the camera picture to the given size and run the effect
 * on it. Used for the live preview (small) and for the label (full size).
 */
export function renderPhoto(
  source: CanvasImageSource & { width?: number; height?: number },
  sourceW: number,
  sourceH: number,
  w: number,
  h: number,
  effect: EffectId,
  settings: Settings,
  target?: HTMLCanvasElement,
  moments: CanvasImageSource[] = [],
) {
  const canvas = target ?? document.createElement("canvas");
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const aspect = w / h;
  let sw = sourceW;
  let sh = sourceW / aspect;
  if (sh > sourceH) {
    sh = sourceH;
    sw = sourceH * aspect;
  }
  // Zoom: a smaller piece of the middle, so faces fill the photo.
  const zoom = Math.min(4, Math.max(1, settings.zoom || 1));
  sw /= zoom;
  sh /= zoom;
  const sx = (sourceW - sw) / 2;
  const sy = (sourceH - sh) / 2;
  // The same crop of every picture, mirrored if asked.
  const crop = (src: CanvasImageSource) => {
    ctx.save();
    if (settings.mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
    ctx.restore();
    return ctx.getImageData(0, 0, w, h);
  };
  // Kubismus mixes in moments from the countdown; the others don't need them.
  const extra = effect === "kubismus" ? moments.map((m) => toGray(crop(m).data, w, h)) : [];
  const image = crop(source);
  const bits = applyEffect(effect, toGray(image.data, w, h), w / 600, settings.brightness, extra);
  bitsToRgba(bits, image.data);
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function font(ctx: CanvasRenderingContext2D, weight: number, px: number, family: string, wide = false) {
  ctx.font = `${weight} ${px}px "${family}", system-ui, sans-serif`;
  (ctx as CanvasRenderingContext2D & { fontStretch?: string }).fontStretch = wide ? "expanded" : "normal";
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= maxW || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** The claim in bold and the invitation below it, as large as the box allows. */
function drawText(ctx: CanvasRenderingContext2D, box: Box, claim: string, cta: string) {
  for (let px = mmToPx(3.4); px >= mmToPx(1.6); px -= 2) {
    font(ctx, 700, px, BODY);
    const a = wrap(ctx, claim, box.w);
    const small = Math.round(px * 0.92);
    font(ctx, 400, small, BODY);
    const b = cta ? wrap(ctx, cta, box.w) : [];
    const lh = px * 1.18;
    const total = a.length * lh + (b.length ? px * 0.35 + b.length * small * 1.2 : 0);
    if (total <= box.h || px - 2 < mmToPx(1.6)) {
      let y = box.y + px;
      font(ctx, 700, px, BODY);
      for (const line of a) {
        ctx.fillText(line, box.x, y);
        y += lh;
      }
      y += px * 0.35 - lh + small * 1.2;
      font(ctx, 400, small, BODY);
      for (const line of b) {
        ctx.fillText(line, box.x, y);
        y += small * 1.2;
      }
      return;
    }
  }
}

function drawHeader(ctx: CanvasRenderingContext2D, box: Box, headline: string, event: string) {
  let px = Math.round(box.h * 1.05);
  font(ctx, 900, px, WIDE, true);
  // Without the occasion beside it, a name may use the whole width.
  while (ctx.measureText(headline).width > box.w * (event ? 0.55 : 1) && px > 10) {
    px -= 2;
    font(ctx, 900, px, WIDE, true);
  }
  const headW = ctx.measureText(headline).width;
  const base = box.y + box.h * 0.86;
  ctx.fillText(headline, box.x, base);
  if (!event) return;
  const room = box.w - headW - mmToPx(2);
  let small = mmToPx(2.6);
  font(ctx, 600, small, BODY);
  while (ctx.measureText(event).width > room && small > 10) {
    small -= 1;
    font(ctx, 600, small, BODY);
  }
  ctx.textAlign = "right";
  ctx.fillText(event, box.x + box.w, base);
  ctx.textAlign = "left";
}

/**
 * The "Kunst" layout: the wordmark cut into the picture's top left corner,
 * on a white plate so it reads over any picture, the occasion small below.
 */
function drawArtHeader(ctx: CanvasRenderingContext2D, photo: Box, headline: string, event: string) {
  const pad = mmToPx(1.2);
  const px = mmToPx(7.5);
  font(ctx, 900, px, WIDE, true);
  const headW = ctx.measureText(headline).width;
  let small = mmToPx(2.3);
  font(ctx, 600, small, BODY);
  while (event && ctx.measureText(event).width > photo.w * 0.7 && small > 10) {
    small -= 1;
    font(ctx, 600, small, BODY);
  }
  const eventW = event ? ctx.measureText(event).width : 0;
  const plateW = Math.round(Math.max(headW, eventW) + pad * 2);
  const headBase = photo.y + pad + px * 0.8;
  const plateH = Math.round(headBase - photo.y + (event ? small * 1.5 : 0) + pad);
  ctx.fillStyle = "#fff";
  ctx.fillRect(photo.x, photo.y, plateW, plateH);
  ctx.fillStyle = "#000";
  font(ctx, 900, px, WIDE, true);
  ctx.fillText(headline, photo.x + pad, headBase);
  if (event) {
    font(ctx, 600, small, BODY);
    ctx.fillText(event, photo.x + pad, headBase + small * 1.45);
  }
}

function drawQr(ctx: CanvasRenderingContext2D, box: Box, url: string, caption: string) {
  const captionPx = caption ? mmToPx(1.7) : 0;
  const room = box.h - (caption ? captionPx * 1.3 : 0);
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const cell = Math.max(1, Math.floor(Math.min(box.w, room) / n));
  const size = cell * n;
  const x0 = box.x + Math.round((box.w - size) / 2);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) ctx.fillRect(x0 + c * cell, box.y + r * cell, cell, cell);
    }
  }
  if (caption) {
    let px = captionPx;
    font(ctx, 600, px, BODY);
    while (ctx.measureText(caption).width > box.w && px > 8) {
      px -= 1;
      font(ctx, 600, px, BODY);
    }
    ctx.textAlign = "center";
    ctx.fillText(caption, box.x + box.w / 2, box.y + size + px * 1.15);
    ctx.textAlign = "left";
  }
}

function drawLogos(ctx: CanvasRenderingContext2D, box: Box, settings: Settings, images: Map<string, HTMLImageElement>) {
  const chosen = logos.filter((logo) => settings.logos[logo.id] && images.get(logo.id));
  // A hairline separates the logos from the rest.
  ctx.fillRect(box.x, box.y - mmToPx(0.9), box.w, Math.max(2, mmToPx(0.25)));
  if (!chosen.length) return;
  const mark = chosen.find((logo) => logo.id === "inswandeln");
  const words = chosen.length - (mark ? 1 : 0);
  if (mark && words && box.h >= mmToPx(9)) {
    // Tall foot: one row in the order of `logos`. The square "Ins Wandeln"
    // mark takes the full height, the wordmarks share the width left over,
    // each centred in its slot.
    const gap = mmToPx(2);
    const markImg = images.get(mark.id)!;
    const mw = (markImg.naturalWidth / markImg.naturalHeight) * box.h;
    const slot = (box.w - mw - gap * (chosen.length - 1)) / words;
    let x = box.x;
    for (const logo of chosen) {
      const im = images.get(logo.id)!;
      const ratio = im.naturalWidth / im.naturalHeight;
      if (logo === mark) {
        ctx.drawImage(im, x, box.y, mw, box.h);
        x += mw + gap;
        continue;
      }
      let lh = box.h * (logo.id === "practical" ? 0.4 : 0.32);
      let lw = ratio * lh;
      if (lw > slot) {
        lw = slot;
        lh = lw / ratio;
      }
      ctx.drawImage(im, x + (slot - lw) / 2, box.y + (box.h - lh) / 2, lw, lh);
      x += slot + gap;
    }
    return;
  }
  const gap = mmToPx(3);
  // The square "Ins Wandeln" mark needs more height to be readable.
  const factor = (id: string) => (id === "inswandeln" ? 1 : id === "practical" ? 0.72 : 0.58);
  const width = (h: number) =>
    chosen.reduce((sum, logo) => {
      const img = images.get(logo.id)!;
      return sum + (img.naturalWidth / img.naturalHeight) * h * factor(logo.id);
    }, 0) + gap * (chosen.length - 1);
  let h = box.h;
  if (width(h) > box.w) h = (h * (box.w - gap * (chosen.length - 1))) / (width(h) - gap * (chosen.length - 1));
  let x = box.x;
  const spread = chosen.length > 1 ? (box.w - width(h)) / (chosen.length - 1) : 0;
  for (const logo of chosen) {
    const img = images.get(logo.id)!;
    const lh = h * factor(logo.id);
    const lw = (img.naturalWidth / img.naturalHeight) * lh;
    ctx.drawImage(img, x, box.y + (box.h - lh) / 2, lw, lh);
    x += lw + gap + spread;
  }
}

/** The whole label, at 300 dpi, black and white. */
export async function renderLabel(
  frame: HTMLCanvasElement,
  effect: EffectId,
  settings: Settings,
  moments: HTMLCanvasElement[] = [],
) {
  const images = await loadAssets();
  const l = layout(settings);
  const canvas = document.createElement("canvas");
  canvas.width = l.width;
  canvas.height = l.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, l.width, l.height);
  ctx.fillStyle = "#000";
  ctx.textBaseline = "alphabetic";

  const photo = renderPhoto(frame, frame.width, frame.height, l.photo.w, l.photo.h, effect, settings, undefined, moments);
  ctx.drawImage(photo, l.photo.x, l.photo.y);
  if (l.art) {
    drawArtHeader(ctx, l.photo, settings.headline, settings.event);
  } else {
    // A thin frame keeps light pictures from dissolving into the paper.
    const line = Math.max(2, mmToPx(0.3));
    ctx.fillRect(l.photo.x, l.photo.y, l.photo.w, line);
    ctx.fillRect(l.photo.x, l.photo.y + l.photo.h - line, l.photo.w, line);
    ctx.fillRect(l.photo.x, l.photo.y, line, l.photo.h);
    ctx.fillRect(l.photo.x + l.photo.w - line, l.photo.y, line, l.photo.h);
    drawHeader(ctx, l.header, settings.headline, settings.event);
    drawText(ctx, l.text, settings.claim, settings.cta);
  }
  if (l.qr) {
    try {
      drawQr(ctx, l.qr, settings.qrUrl.trim(), settings.qrLabel.trim());
    } catch {
      // An address too long for a QR code: the label goes out without it.
    }
  }
  drawLogos(ctx, l.logos, settings, images);

  // Everything to pure black or white: text edges and logos included.
  const image = ctx.getImageData(0, 0, l.width, l.height);
  const d = image.data;
  for (let p = 0; p < d.length; p += 4) {
    const v = d[p] * 0.299 + d[p + 1] * 0.587 + d[p + 2] * 0.114 < 140 ? 0 : 255;
    d[p] = d[p + 1] = d[p + 2] = v;
    d[p + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
