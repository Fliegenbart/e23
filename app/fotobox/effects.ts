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
  | "hoehen";

export const effects: { id: EffectId; name: string; hint: string }[] = [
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
];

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
 * Apply an effect. `scale` is the picture's width divided by 600, so the
 * screen preview (small) and the print (300 dpi) show the same pattern.
 */
export function applyEffect(id: EffectId, gray: Gray, scale: number, brightness = 0): Bits {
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
