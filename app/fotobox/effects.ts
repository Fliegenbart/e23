/**
 * Image effects for the photo booth. The DYMO LabelWriter prints thermal,
 * black or white and nothing between, so every effect ends in one bit per
 * pixel: 1 is a black dot, 0 is paper. Doing that here, at the printer's own
 * resolution, keeps the driver from dithering the picture a second time.
 *
 * Pure functions on plain arrays: no DOM, so they run in tests as well.
 */

export type EffectId =
  | "klassik"
  | "zeitung"
  | "tusche"
  | "stich"
  | "pixel"
  | "flocken"
  | "spirale"
  | "barcode"
  | "glitch"
  | "hoehen"
  | "duerer"
  | "kubismus"
  | "verwischt"
  | "kreise"
  | "ki-duerer"
  | "ki-picasso"
  | "ki-arcimboldo";

export const effects: { id: EffectId; name: string; hint: string; ki?: true }[] = [
  { id: "klassik", name: "Klassik", hint: "Fein gerastert, wie ein Foto" },
  { id: "zeitung", name: "Zeitung", hint: "Punktraster wie im Druck" },
  { id: "tusche", name: "Comic", hint: "Tusche-Linien und Flächen" },
  { id: "stich", name: "Kupferstich", hint: "Linien wie auf einem Geldschein" },
  { id: "pixel", name: "8-Bit", hint: "Große Pixel, Retro-Look" },
  { id: "flocken", name: "Schneeflocken", hint: "Raster aus kleinen Flocken" },
  { id: "spirale", name: "Spirale", hint: "Eine einzige Linie" },
  { id: "barcode", name: "Strichcode", hint: "Gesicht aus Balken" },
  { id: "glitch", name: "Glitch", hint: "Wie ein kaputtes Fax" },
  { id: "hoehen", name: "Höhenlinien", hint: "Gesicht als Wanderkarte" },
  { id: "duerer", name: "Dürer", hint: "Kreuzschraffur wie ein Holzschnitt" },
  { id: "kubismus", name: "Kubismus", hint: "Scherben aus mehreren Momenten" },
  { id: "verwischt", name: "Verwischt", hint: "Linien im Wellenspiegel" },
  { id: "kreise", name: "Kreise", hint: "Wie durch einen Haufen Glaskugeln" },
  // Drawn by ComfyUI on this Mac after the photo (app/api/fotobox/ki); shown only when it runs.
  { id: "ki-duerer", name: "KI: Dürer", hint: "Die KI sticht dich in Holz", ki: true },
  { id: "ki-picasso", name: "KI: Picasso", hint: "Die KI malt dich kubistisch", ki: true },
  { id: "ki-arcimboldo", name: "KI: Arcimboldo", hint: "Dein Gesicht aus Obst", ki: true },
];

/** The KI looks: ComfyUI redraws the photo, the preview shows what it gets. */
export const isKi = (id: EffectId) => id.startsWith("ki-");

export type Gray = { data: Float32Array; width: number; height: number };
export type Bits = { data: Uint8Array; width: number; height: number };

/** RGBA bytes (as from a canvas) to brightness 0 (black) to 1 (white). */
export function toGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Gray {
  const data = new Float32Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    data[i] = (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) / 255;
  }
  return { data, width, height };
}

/**
 * Stretch the contrast so the darkest 1 % turn black and the brightest 1 %
 * white, then lift the mid tones a little: thermal paper prints dark.
 */
export function levels(gray: Gray, brightness = 0): Gray {
  const hist = new Uint32Array(256);
  for (const v of gray.data) hist[Math.max(0, Math.min(255, Math.round(v * 255)))]++;
  const cut = gray.data.length * 0.01;
  let lo = 0;
  let hi = 255;
  for (let s = 0; lo < 255 && (s += hist[lo]) < cut; ) lo++;
  for (let s = 0; hi > 0 && (s += hist[hi]) < cut; ) hi--;
  if (hi - lo < 32) {
    lo = Math.max(0, lo - 16);
    hi = Math.min(255, hi + 16);
  }
  const gamma = 0.85 - brightness * 0.35;
  const out = new Float32Array(gray.data.length);
  for (let i = 0; i < out.length; i++) {
    const v = Math.max(0, Math.min(1, (gray.data[i] * 255 - lo) / (hi - lo)));
    out[i] = Math.pow(v, gamma);
  }
  return { data: out, width: gray.width, height: gray.height };
}

/** A light unsharp mask: faces stay recognisable after the dithering. */
function sharpen(gray: Gray, amount: number): Gray {
  const { width: w, height: h, data } = gray;
  const out = new Float32Array(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = data[x > 0 ? i - 1 : i];
      const r = data[x < w - 1 ? i + 1 : i];
      const u = data[y > 0 ? i - w : i];
      const d = data[y < h - 1 ? i + w : i];
      const blur = (l + r + u + d + data[i] * 4) / 8;
      out[i] = Math.max(0, Math.min(1, data[i] + (data[i] - blur) * amount));
    }
  }
  return { data: out, width: w, height: h };
}

function blur(gray: Gray, radius: number): Gray {
  const { width: w, height: h } = gray;
  let src = gray.data;
  // Three box passes come close to a Gaussian.
  for (let pass = 0; pass < 3; pass++) {
    const tmp = new Float32Array(src.length);
    for (let y = 0; y < h; y++) {
      let acc = 0;
      for (let x = -radius; x <= radius; x++) acc += src[y * w + Math.max(0, Math.min(w - 1, x))];
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = acc / (radius * 2 + 1);
        acc += src[y * w + Math.min(w - 1, x + radius + 1)] - src[y * w + Math.max(0, x - radius)];
      }
    }
    const next = new Float32Array(src.length);
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -radius; y <= radius; y++) acc += tmp[Math.max(0, Math.min(h - 1, y)) * w + x];
      for (let y = 0; y < h; y++) {
        next[y * w + x] = acc / (radius * 2 + 1);
        acc += tmp[Math.min(h - 1, y + radius + 1) * w + x] - tmp[Math.max(0, y - radius) * w + x];
      }
    }
    src = next;
  }
  return { data: src, width: w, height: h };
}

/** Floyd–Steinberg error diffusion, serpentine so no diagonal streaks show. */
function diffuse(gray: Gray): Bits {
  const { width: w, height: h } = gray;
  const buf = Float32Array.from(gray.data);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const ltr = y % 2 === 0;
    for (let k = 0; k < w; k++) {
      const x = ltr ? k : w - 1 - k;
      const i = y * w + x;
      const old = buf[i];
      const black = old < 0.5;
      out[i] = black ? 1 : 0;
      const err = old - (black ? 0 : 1);
      const dx = ltr ? 1 : -1;
      if (x + dx >= 0 && x + dx < w) buf[i + dx] += (err * 7) / 16;
      if (y + 1 < h) {
        if (x - dx >= 0 && x - dx < w) buf[i + w - dx] += (err * 3) / 16;
        buf[i + w] += (err * 5) / 16;
        if (x + dx >= 0 && x + dx < w) buf[i + w + dx] += (err * 1) / 16;
      }
    }
  }
  return { data: out, width: w, height: h };
}

/** Round dots on a 45° grid, bigger where the picture is darker. */
function halftone(gray: Gray, cell: number): Bits {
  const { width: w, height: h } = gray;
  const soft = blur(gray, Math.max(1, Math.round(cell / 3)));
  const out = new Uint8Array(w * h);
  const c = Math.SQRT1_2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Rotate into the grid and find the distance to the nearest dot centre.
      const u = (x * c + y * c) / cell;
      const v = (-x * c + y * c) / cell;
      const fu = u - Math.floor(u) - 0.5;
      const fv = v - Math.floor(v) - 0.5;
      const dist = Math.sqrt(fu * fu + fv * fv);
      const dark = 1 - soft.data[y * w + x];
      // A dot of radius r covers about pi*r^2 of the cell.
      const r = Math.sqrt(dark / Math.PI) * 1.05;
      out[y * w + x] = dist < r ? 1 : 0;
    }
  }
  return { data: out, width: w, height: h };
}

/** Flat areas in three tones plus black ink lines along the edges. */
function ink(gray: Gray, scale: number): Bits {
  const { width: w, height: h } = gray;
  const soft = blur(gray, Math.max(1, Math.round(2 * scale)));
  const out = new Uint8Array(w * h);
  const step = Math.max(2, Math.round(4 * scale));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = soft.data[x > 0 ? i - 1 : i];
      const r = soft.data[x < w - 1 ? i + 1 : i];
      const u = soft.data[y > 0 ? i - w : i];
      const d = soft.data[y < h - 1 ? i + w : i];
      const edge = Math.hypot(r - l, d - u) * scale;
      const v = soft.data[i];
      let black: boolean;
      if (edge > 0.09) black = true;
      else if (v < 0.28) black = true;
      else if (v < 0.6) black = (x + y) % step === 0 || (x - y + h * step) % step === 0; // cross hatching
      else black = false;
      out[i] = black ? 1 : 0;
    }
  }
  return { data: out, width: w, height: h };
}

/** Horizontal lines that swell in the dark and bend with the picture. */
function engrave(gray: Gray, period: number): Bits {
  const { width: w, height: h } = gray;
  const soft = blur(gray, Math.max(1, Math.round(period / 3)));
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = soft.data[y * w + x];
      const wave = Math.sin((x / period) * 0.9) * period * 0.25 + v * period * 0.6;
      const t = (((y + wave) % period) + period) % period / period; // 0..1 across one line
      const thickness = (1 - v) * 0.92;
      out[y * w + x] = Math.abs(t - 0.5) * 2 < thickness ? 1 : 0;
    }
  }
  return { data: out, width: w, height: h };
}

/** Big square pixels, dithered at block size, like an old game console. */
function pixel(gray: Gray, block: number): Bits {
  const { width: w, height: h, data } = gray;
  const bw = Math.ceil(w / block);
  const bh = Math.ceil(h / block);
  const means = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let acc = 0;
      let n = 0;
      for (let y = by * block; y < Math.min(h, (by + 1) * block); y++) {
        for (let x = bx * block; x < Math.min(w, (bx + 1) * block); x++) {
          acc += data[y * w + x];
          n++;
        }
      }
      means[by * bw + bx] = acc / n;
    }
  }
  const small = diffuse({ data: means, width: bw, height: bh });
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      out[y * w + x] = small.data[Math.floor(y / block) * bw + Math.floor(x / block)];
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * Local contrast: each pixel moves away from the average of its
 * surroundings. Coarse patterns (flakes, one spiral line) lose the fine
 * detail, so this keeps eyes, nose and mouth apart from the background.
 */
function clarity(gray: Gray, radius: number, amount: number): Gray {
  const around = blur(gray, Math.max(2, Math.round(radius)));
  const out = new Float32Array(gray.data.length);
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(0, Math.min(1, gray.data[i] + (gray.data[i] - around.data[i]) * amount));
  }
  return { data: out, width: gray.width, height: gray.height };
}

/** Small, repeatable random numbers: the live preview must not flicker. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Halftone with six-armed snowflakes instead of dots: they grow and their
 * arms get thicker where the picture is darker. Rows are offset by half a
 * cell, like a honeycomb, so the flakes don't line up in columns.
 */
function snowflakes(gray: Gray, cell: number): Bits {
  const { width: w, height: h } = gray;
  const soft = blur(gray, Math.max(1, Math.round(cell / 3)));
  const out = new Uint8Array(w * h);
  const rowH = cell * 0.87;
  for (let y = 0; y < h; y++) {
    const row = Math.floor(y / rowH);
    const cy = (row + 0.5) * rowH;
    const offset = row % 2 ? cell / 2 : 0;
    for (let x = 0; x < w; x++) {
      const col = Math.floor((x - offset) / cell);
      const cx = (col + 0.5) * cell + offset;
      // The darkness at the flake's centre decides its size, so each flake stays whole.
      const sx = Math.max(0, Math.min(w - 1, Math.round(cx)));
      const sy = Math.max(0, Math.min(h - 1, Math.round(cy)));
      const dark = 1 - soft.data[sy * w + sx];
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      const R = cell * 0.62 * Math.sqrt(dark);
      if (r > R) continue;
      // Angle to the nearest of the six arms (0°, 60°, … 300°).
      const a = Math.atan2(dy, dx);
      const sector = Math.PI / 3;
      const toArm = Math.abs((((a + sector / 2) % sector) + sector) % sector - sector / 2);
      const across = r * Math.sin(toArm);
      const along = r * Math.cos(toArm);
      const arm = cell * (0.03 + 0.2 * dark * dark) + 0.5;
      const core = r < cell * 0.32 * dark * dark;
      const onArm = across < arm;
      // A little cross bar two thirds out on every arm.
      const bar = Math.abs(along - R * 0.62) < arm && across < R * 0.22;
      out[y * w + x] = core || onArm || bar ? 1 : 0;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * One spiral line from the middle outwards, thicker where the picture is
 * darker. The middle of the photo is where the face is.
 */
function spiral(gray: Gray, period: number): Bits {
  const { width: w, height: h } = gray;
  const soft = blur(gray, Math.max(1, Math.round(period / 3)));
  const out = new Uint8Array(w * h);
  const cx = w / 2;
  const cy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const turn = Math.hypot(dx, dy) / period - (Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI);
      const t = turn - Math.floor(turn); // 0..1 across one round of the line
      const thickness = (1 - soft.data[y * w + x]) * 0.95;
      out[y * w + x] = Math.abs(t - 0.5) * 2 < thickness ? 1 : 0;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * Vertical bars of uneven width, like a barcode; each bar is as thick as the
 * picture is dark at that height.
 */
function barcode(gray: Gray, unit: number): Bits {
  const { width: w, height: h } = gray;
  const soft = blur(gray, Math.max(1, Math.round(unit)));
  const out = new Uint8Array(w * h);
  // Slots one to four units wide, always the same pattern.
  const rnd = seeded(2312);
  const slotOf = new Int32Array(w);
  const startOf: number[] = [];
  const widthOf: number[] = [];
  for (let x = 0, s = 0; x < w; s++) {
    const sw = Math.max(2, Math.round(unit * (1 + Math.floor(rnd() * 4))));
    startOf.push(x);
    widthOf.push(sw);
    for (let k = 0; k < sw && x < w; k++, x++) slotOf[x] = s;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = slotOf[x];
      const t = (x - startOf[s]) / widthOf[s];
      const dark = 1 - soft.data[y * w + x];
      out[y * w + x] = t < dark * 0.98 ? 1 : 0;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * A photo that went through a broken fax: bands slip sideways, one row
 * smears across a band, now and then a band comes out inverted, and thin
 * white scan lines run through it all. Always the same damage.
 */
function glitch(gray: Gray, scale: number): Bits {
  const { width: w, height: h } = gray;
  const base = diffuse(sharpen(gray, 0.8));
  const out = new Uint8Array(w * h);
  const rnd = seeded(23);
  let y = 0;
  while (y < h) {
    const bandH = Math.max(2, Math.round(h * (0.012 + rnd() * 0.07)));
    const kind = rnd();
    const shift = kind < 0.5 ? Math.round((rnd() * 2 - 1) * w * 0.07) : 0;
    const smear = kind >= 0.8 && kind < 0.93;
    const invert = kind >= 0.96;
    const smearRow = Math.min(h - 1, y);
    for (let yy = y; yy < Math.min(h, y + bandH); yy++) {
      const srcRow = smear ? smearRow : yy;
      for (let x = 0; x < w; x++) {
        const sx = Math.max(0, Math.min(w - 1, x - shift));
        const bit = base.data[srcRow * w + sx];
        out[yy * w + x] = invert ? 1 - bit : bit;
      }
    }
    y += bandH;
  }
  // Scan lines.
  const gap = Math.max(3, Math.round(6 * scale));
  for (let yy = 0; yy < h; yy += gap) out.fill(0, yy * w, yy * w + w);
  return { data: out, width: w, height: h };
}

/**
 * Contour lines like on a hiking map: the brightness is the height. Every
 * fifth line is bold, and the darkest areas are hatched like water.
 */
function contours(gray: Gray, scale: number): Bits {
  const { width: w, height: h } = gray;
  const soft = blur(gray, Math.max(2, Math.round(3 * scale)));
  const steps = 14;
  const level = new Int16Array(w * h);
  for (let i = 0; i < level.length; i++) level[i] = Math.min(steps - 1, Math.floor(soft.data[i] * steps));
  const out = new Uint8Array(w * h);
  const thin = Math.max(1, Math.round(1 * scale));
  const bold = Math.max(2, Math.round(2.2 * scale));
  const hatch = Math.max(3, Math.round(4 * scale));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = level[i];
      let line = false;
      // A line runs where the level changes within reach of this pixel.
      for (let d = 1; d <= bold && !line; d++) {
        const reach = (n: number) => n !== l && (d <= thin || Math.max(n, l) % 5 === 0);
        if (x + d < w && reach(level[i + d])) line = true;
        else if (y + d < h && reach(level[i + d * w])) line = true;
      }
      // The lowest levels are "water": dense hatching, solid at the very bottom.
      const water = l === 0 || (l <= 2 && (x + y) % hatch < (3 - l) * (hatch / 4));
      out[i] = line || water ? 1 : 0;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * Hatching that follows the form, like an old master's woodcut or
 * engraving: short strokes run along the contours of cheek, nose and chin
 * (across the direction in which the brightness changes). Light areas get
 * one layer, mid tones a second crossing layer, shadows a third. Thin
 * outlines and solid black in the deepest shadows hold it together.
 */
function durer(gray: Gray, scale: number): Bits {
  const { width: w, height: h } = gray;
  const n = w * h;
  const soft = blur(gray, Math.max(1, Math.round(1.5 * scale))).data;
  const smooth = blur(gray, Math.max(2, Math.round(4 * scale))).data;
  // Structure tensor: which way the brightness changes, smoothed over an area.
  const jxx = new Float32Array(n);
  const jxy = new Float32Array(n);
  const jyy = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const gx = smooth[x < w - 1 ? i + 1 : i] - smooth[x > 0 ? i - 1 : i];
      const gy = smooth[y < h - 1 ? i + w : i] - smooth[y > 0 ? i - w : i];
      jxx[i] = gx * gx;
      jxy[i] = gx * gy;
      jyy[i] = gy * gy;
    }
  }
  const R = Math.max(3, Math.round(10 * scale));
  const bxx = blur({ data: jxx, width: w, height: h }, R).data;
  const bxy = blur({ data: jxy, width: w, height: h }, R).data;
  const byy = blur({ data: jyy, width: w, height: h }, R).data;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += bxx[i] + byy[i];
  energy /= n;
  // The stroke direction per pixel. Where the picture is flat, a gentle pull
  // towards the diagonal keeps the strokes calm.
  const fx = new Float32Array(n);
  const fy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const phi = 0.5 * Math.atan2(2 * bxy[i] + energy * 0.25, bxx[i] - byy[i]);
    fx[i] = -Math.sin(phi);
    fy[i] = Math.cos(phi);
  }

  const out = new Uint8Array(n);
  const stamp = (x: number, y: number, r: number) => {
    if (r < 0.75) {
      const xi = Math.round(x);
      const yi = Math.round(y);
      if (xi >= 0 && yi >= 0 && xi < w && yi < h) out[yi * w + xi] = 1;
      return;
    }
    const k = Math.ceil(r);
    for (let dy = -k; dy <= k; dy++) {
      const yi = Math.round(y) + dy;
      if (yi < 0 || yi >= h) continue;
      for (let dx = -k; dx <= k; dx++) {
        const xi = Math.round(x) + dx;
        if (xi < 0 || xi >= w) continue;
        if ((xi - x) ** 2 + (yi - y) ** 2 <= r * r) out[yi * w + xi] = 1;
      }
    }
  };

  const period = Math.max(3, 6.5 * scale);
  const reach = Math.round(30 * scale);
  // Each layer: from which darkness on it appears, and its angle to the form.
  const layers = [
    { from: 0.2, turn: 0 },
    { from: 0.46, turn: 0.95 },
    { from: 0.7, turn: -0.95 },
  ];
  // Strokes of one layer keep their distance: a coarse grid remembers which
  // stroke went through each cell, and a stroke stops where another one is.
  const cell = period * 0.62;
  const gw = Math.ceil(w / cell);
  const gh = Math.ceil(h / cell);
  const rnd = seeded(1471);
  let stroke = 0;
  for (const layer of layers) {
    const taken = new Int32Array(gw * gh).fill(-1);
    const ct = Math.cos(layer.turn);
    const st = Math.sin(layer.turn);
    const trace = (x: number, y: number, px: number, py: number) => {
      for (let k = 0; k < reach; k++) {
        const xi = Math.round(x);
        const yi = Math.round(y);
        if (xi < 0 || yi < 0 || xi >= w || yi >= h) return;
        const c = Math.floor(yi / cell) * gw + Math.floor(xi / cell);
        if (taken[c] !== -1 && taken[c] !== stroke) return;
        taken[c] = stroke;
        const i = yi * w + xi;
        const dark = 1 - soft[i];
        if (dark < layer.from) return;
        const t = (dark - layer.from) / (1 - layer.from);
        stamp(x, y, (0.25 + 0.75 * t) * Math.max(0.8, scale));
        let dx = fx[i] * ct - fy[i] * st;
        let dy = fx[i] * st + fy[i] * ct;
        if (dx * px + dy * py < 0) {
          dx = -dx;
          dy = -dy;
        }
        x += dx;
        y += dy;
        px = dx;
        py = dy;
      }
    };
    for (let gy = period / 2; gy < h; gy += period) {
      for (let gx = period / 2; gx < w; gx += period) {
        const sx = Math.min(w - 1, Math.max(0, gx + (rnd() - 0.5) * period * 0.8));
        const sy = Math.min(h - 1, Math.max(0, gy + (rnd() - 0.5) * period * 0.8));
        if (taken[Math.floor(sy / cell) * gw + Math.floor(sx / cell)] !== -1) continue;
        const i = Math.round(sy) * w + Math.round(sx);
        const dx = fx[i] * ct - fy[i] * st;
        const dy = fx[i] * st + fy[i] * ct;
        stroke++;
        trace(sx, sy, dx, dy);
        taken[Math.floor(sy / cell) * gw + Math.floor(sx / cell)] = stroke;
        trace(sx - dx, sy - dy, -dx, -dy);
      }
    }
  }
  // Outlines and the deepest shadows.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = smooth[x > 0 ? i - 1 : i];
      const r = smooth[x < w - 1 ? i + 1 : i];
      const u = smooth[y > 0 ? i - w : i];
      const d = smooth[y < h - 1 ? i + w : i];
      if (Math.hypot(r - l, d - u) * scale > 0.075 || soft[i] < 0.08) out[i] = 1;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * Cubism: the picture breaks into angular shards, each seen from a slightly
 * different place (shifted, turned, bigger or smaller) and, when there are
 * several moments from the countdown, from a different moment as well. Every
 * shard is flat black, hatched at its own angle, or white, with bold edges.
 */
function cubist(gray: Gray, scale: number, moments: Gray[]): Bits {
  const { width: w, height: h } = gray;
  const n = w * h;
  const views = [gray, ...moments.filter((m) => m.width === w && m.height === h)].map((g) => {
    const soft = blur(g, Math.max(1, Math.round(1.2 * scale))).data;
    const edge = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const l = soft[x > 0 ? i - 1 : i];
        const r = soft[x < w - 1 ? i + 1 : i];
        const u = soft[y > 0 ? i - w : i];
        const d = soft[y < h - 1 ? i + w : i];
        edge[i] = Math.hypot(r - l, d - u) * scale;
      }
    }
    return { soft, edge };
  });

  const rnd = seeded(1907);
  const cols = 5;
  const rows = Math.max(3, Math.round((cols * h) / w) + 1);
  const shards: { x: number; y: number; view: number; dx: number; dy: number; zoom: number; cos: number; sin: number; ha: number; hb: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const angle = (rnd() * 2 - 1) * 0.14;
      const zoom = 0.85 + rnd() * 0.35;
      const hatch = (Math.floor(rnd() * 4) * Math.PI) / 4 + Math.PI / 8;
      shards.push({
        x: (c + 0.15 + 0.7 * rnd()) * (w / cols),
        y: (r + 0.15 + 0.7 * rnd()) * (h / rows),
        view: Math.floor(rnd() * views.length),
        dx: (rnd() * 2 - 1) * 0.07 * w,
        dy: (rnd() * 2 - 1) * 0.05 * h,
        zoom,
        cos: Math.cos(angle) / zoom,
        sin: Math.sin(angle) / zoom,
        ha: Math.cos(hatch),
        hb: Math.sin(hatch),
      });
    }
  }
  const owner = new Uint16Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let best = 0;
      let bestD = Infinity;
      for (let k = 0; k < shards.length; k++) {
        const d = (x - shards[k].x) ** 2 + (y - shards[k].y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
      owner[y * w + x] = best;
    }
  }

  const out = new Uint8Array(n);
  const period = Math.max(3, 5 * scale);
  const border = Math.max(1, Math.round(1.8 * scale));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const k = owner[i];
      // Bold edges between the shards.
      if (
        (x + border < w && owner[i + border] !== k) ||
        (y + border < h && owner[i + border * w] !== k)
      ) {
        out[i] = 1;
        continue;
      }
      const s = shards[k];
      const u = x - s.x;
      const v = y - s.y;
      const sx = Math.round(s.x + s.dx + u * s.cos - v * s.sin);
      const sy = Math.round(s.y + s.dy + u * s.sin + v * s.cos);
      const j = Math.min(h - 1, Math.max(0, sy)) * w + Math.min(w - 1, Math.max(0, sx));
      const view = views[s.view];
      const tone = view.soft[j];
      const along = (((x * s.ha + y * s.hb) % period) + period) % period;
      let black: boolean;
      if (view.edge[j] > 0.085 || tone < 0.24) black = true;
      else if (tone < 0.48) black = along < period * 0.5;
      else if (tone < 0.72) black = along < period * 0.22;
      else black = false;
      out[i] = black ? 1 : 0;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * Even vertical lines, thick where the picture is dark and thin where it
 * is light. Unlike the Strichcode every line sits at the same distance,
 * so faces stay readable, and in the wave mirror the lines bend like
 * op art.
 */
function lineScreen(gray: Gray, period: number): Bits {
  const { width: w, height: h } = gray;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = (x % period) / period;
      const dark = 1 - gray.data[y * w + x];
      out[y * w + x] = Math.abs(t - 0.5) * 2 < dark ? 1 : 0;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * A finished line picture seen in a wavy funhouse mirror: the whole picture,
 * person and lines alike, is pulled left and right along waves running down
 * the picture, and stretched and squeezed across it. Always the same mirror.
 */
function funhouse(bits: Bits): Bits {
  const { width: w, height: h } = bits;
  const rnd = seeded(4711);
  const wave = (n: number, f0: number, a0: number) =>
    Array.from({ length: n }, (_, i) => ({ f: f0 * (1 + i * 1.6 + rnd() * 0.6), p: rnd() * Math.PI * 2, a: a0 / (i + 1) }));
  const down = wave(3, 1.2, 0.09);
  const across = wave(2, 1.5, 0.035);
  const sum = (ws: ReturnType<typeof wave>, t: number) =>
    ws.reduce((v, s) => v + s.a * Math.sin(t * s.f * Math.PI * 2 + s.p), 0);
  const acrossShift = new Float32Array(w);
  for (let x = 0; x < w; x++) acrossShift[x] = sum(across, x / w) * w;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const rowShift = sum(down, y / h) * w;
    for (let x = 0; x < w; x++) {
      // Off the edge the mirror shows the picture folded back.
      let sx = Math.round(x + rowShift + acrossShift[x]);
      if (sx < 0) sx = -sx;
      if (sx >= w) sx = 2 * w - 2 - sx;
      out[y * w + x] = bits.data[y * w + Math.max(0, Math.min(w - 1, sx))];
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * A heap of glass balls of one size right in front of the camera, pushed
 * together so every ball leans on its neighbours, in no particular order.
 * Each ball bulges what is behind it like real glass: magnified in the
 * middle, squeezed hard towards the edge, dark at the rim, with a small
 * shine. The picture stays the right way up, so from a step back the
 * person is still there. Always the same heap.
 */
function glassBalls(gray: Gray, scale: number): Bits {
  const { width: w, height: h } = gray;
  const src = gray.data;
  const rnd = seeded(1312);
  const r = w * 0.075;
  // Scatter enough balls to fill the picture, then let them push each other
  // apart until they just touch: a jumble, but no gaps and no stragglers.
  const x0 = -r * 0.6;
  const y0 = -r * 0.6;
  const x1 = w + r * 0.6;
  const y1 = h + r * 0.6;
  const count = Math.round(((x1 - x0) * (y1 - y0) * 0.95) / (Math.PI * r * r));
  const px = Float64Array.from({ length: count }, () => x0 + rnd() * (x1 - x0));
  const py = Float64Array.from({ length: count }, () => y0 + rnd() * (y1 - y0));
  const touch = r * 1.9;
  for (let step = 0; step < 300; step++) {
    for (let a = 0; a < count; a++) {
      for (let b = a + 1; b < count; b++) {
        const dx = px[b] - px[a];
        const dy = py[b] - py[a];
        const d = Math.hypot(dx, dy) || 0.01;
        if (d >= touch) continue;
        const push = (touch - d) / 2 / d;
        px[a] -= dx * push;
        py[a] -= dy * push;
        px[b] += dx * push;
        py[b] += dy * push;
      }
    }
    for (let a = 0; a < count; a++) {
      px[a] = Math.max(x0, Math.min(x1, px[a]));
      py[a] = Math.max(y0, Math.min(y1, py[a]));
    }
  }
  // Which balls might cover a pixel: a coarse grid of ball lists.
  const cell = r * 2;
  const cols = Math.ceil((x1 - x0) / cell) + 1;
  const rows = Math.ceil((y1 - y0) / cell) + 1;
  const grid: number[][] = Array.from({ length: cols * rows }, () => []);
  const cellX = (x: number) => Math.max(0, Math.min(cols - 1, Math.floor((x - x0) / cell)));
  const cellY = (y: number) => Math.max(0, Math.min(rows - 1, Math.floor((y - y0) / cell)));
  for (let a = 0; a < count; a++) grid[cellY(py[a]) * cols + cellX(px[a])].push(a);
  const sample = (x: number, y: number) =>
    src[Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)))];
  const out = new Float32Array(w * h);
  const rim = new Uint8Array(w * h);
  const shine = new Uint8Array(w * h);
  const rimWidth = Math.max(1, 1.4 * scale);
  for (let y = 0; y < h; y++) {
    const gy = cellY(y);
    for (let x = 0; x < w; x++) {
      const gx = cellX(x);
      // The nearest ball wins, so balls pressed together meet in a seam.
      let best = Infinity;
      let second = Infinity;
      let bx = 0;
      let by = 0;
      for (let j = gy - 1; j <= gy + 1; j++) {
        for (let i = gx - 1; i <= gx + 1; i++) {
          if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
          for (const n of grid[j * cols + i]) {
            const d = Math.hypot(px[n] - x, py[n] - y);
            if (d < best) {
              second = best;
              best = d;
              bx = px[n];
              by = py[n];
            } else if (d < second) second = d;
          }
        }
      }
      const i = y * w + x;
      if (best >= r) {
        // The small gaps deep between the balls.
        out[i] = sample(x, y) * 0.3;
        continue;
      }
      const dx = x - bx;
      const dy = y - by;
      const u = best / r;
      // Strong bulge: magnified almost twice in the middle, squeezed at the edge.
      const k = 0.55 / Math.sqrt(1 - 0.85 * u * u);
      out[i] = sample(bx + dx * k, by + dy * k) * (1 - 0.5 * u ** 6);
      if (best > r - rimWidth || second - best < rimWidth) rim[i] = 1;
      if (Math.hypot(dx + r * 0.4, dy + r * 0.4) < r * 0.1) shine[i] = 1;
    }
  }
  const bits = diffuse(sharpen({ data: out, width: w, height: h }, 0.8));
  for (let i = 0; i < w * h; i++) {
    if (rim[i]) bits.data[i] = 1;
    if (shine[i]) bits.data[i] = 0;
  }
  return bits;
}

/**
 * Apply an effect. `scale` is the picture's width divided by 600, so the
 * screen preview (small) and the print (300 dpi) show the same pattern.
 * `moments` are extra frames from the countdown, the same size as `gray`;
 * only Kubismus uses them.
 */
export function applyEffect(id: EffectId, gray: Gray, scale: number, brightness = 0, moments: Gray[] = []): Bits {
  const g = levels(gray, brightness);
  switch (id) {
    case "zeitung":
      return halftone(g, Math.max(3, 9 * scale));
    case "tusche":
      return ink(g, scale);
    case "stich":
      return engrave(g, Math.max(3, 8 * scale));
    case "pixel":
      return pixel(g, Math.max(2, Math.round(7 * scale)));
    case "flocken":
      return snowflakes(clarity(g, 20 * scale, 1.6), Math.max(7, 15 * scale));
    case "spirale":
      return spiral(clarity(g, 20 * scale, 1.6), Math.max(3, 6 * scale));
    case "barcode":
      return barcode(g, Math.max(1.5, 3 * scale));
    case "glitch":
      return glitch(g, scale);
    case "hoehen":
      return contours(g, scale);
    case "duerer":
      return durer(clarity(g, 16 * scale, 1.2), scale);
    case "kubismus":
      return cubist(g, scale, moments.map((m) => levels(m, brightness)));
    case "kreise":
      return glassBalls(g, scale);
    case "verwischt":
      return funhouse(lineScreen(clarity(g, 16 * scale, 1.2), Math.max(3, 6 * scale)));
    // The KI looks get this ink drawing as their starting point, and the
    // live preview shows it.
    case "ki-duerer":
    case "ki-picasso":
    case "ki-arcimboldo":
      return ink(g, scale);
    case "klassik":
    default:
      return diffuse(sharpen(g, 0.8));
  }
}

/** Bits back to RGBA for a canvas: black ink on white paper. */
export function bitsToRgba(bits: Bits, target?: Uint8ClampedArray): Uint8ClampedArray {
  const out = target ?? new Uint8ClampedArray(bits.width * bits.height * 4);
  for (let i = 0, p = 0; i < bits.data.length; i++, p += 4) {
    const v = bits.data[i] ? 0 : 255;
    out[p] = v;
    out[p + 1] = v;
    out[p + 2] = v;
    out[p + 3] = 255;
  }
  return out;
}
