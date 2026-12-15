/**
 * Settings of the photo booth. The defaults are what prints when nobody
 * changes anything; the hidden settings panel (gear, bottom right, or the
 * key "E") overrides them on this computer only (localStorage).
 */

type LabelSpec = {
  name: string;
  /** The label in millimetres, as the guest holds it. */
  width: number;
  height: number;
  /**
   * What the DYMO driver can print on, in points, from its PPD: the paper
   * (PaperDimension) and the printable part of it (ImageableArea: left,
   * bottom, right, top). The printer leaves the rest blank, most of all at
   * the top, so the label is laid out inside this area only.
   */
  driver?: { paper: readonly [number, number]; area: readonly [number, number, number, number] };
};

/** DYMO LabelWriter labels the booth can lay out. Sizes in millimetres. */
export const labelSizes: Record<"karte" | "gross" | "mittel" | "adresse", LabelSpec> = {
  karte: {
    name: "51 × 89 mm (Termin-/Visitenkarte, 30374)",
    width: 51,
    height: 89,
    driver: { paper: [144, 252], area: [8.64, 4.32, 141.12, 225.12] },
  },
  gross: {
    name: "54 × 101 mm (Versand, 99014 / S0722430)",
    width: 54,
    height: 101,
    driver: { paper: [153.12, 285.84], area: [4.32, 4.32, 150.24, 270.48] },
  },
  mittel: {
    name: "54 × 70 mm (Mehrzweck, 99015 / S0722440)",
    width: 54,
    height: 70,
    driver: { paper: [153.12, 198], area: [2.88, 4.32, 150.24, 182.16] },
  },
  adresse: { name: "36 × 89 mm (Adresse groß, 99012 / S0722400)", width: 89, height: 36 },
};
export type LabelSize = keyof typeof labelSizes;

/**
 * The part of the label the printer can reach, in millimetres, with the
 * blank margins around it. The booth renders exactly this area, so the
 * driver places it 1:1 and nothing is cut off or scaled.
 */
export function printArea(size: LabelSpec) {
  if (!size.driver) return { width: size.width, height: size.height, top: 0, right: 0, bottom: 0, left: 0 };
  const mm = (pt: number) => (pt * 25.4) / 72;
  const [pw, ph] = size.driver.paper;
  const [llx, lly, urx, ury] = size.driver.area;
  return { width: mm(urx - llx), height: mm(ury - lly), top: mm(ph - ury), right: mm(pw - urx), bottom: mm(lly), left: mm(llx) };
}

/** The LabelWriter 550 Turbo prints 300 dots per inch. */
export const DPI = 300;
export const mmToPx = (mm: number) => Math.round((mm / 25.4) * DPI);

/** In this order along the foot of the label, as on the invitation. */
export const logos = [
  { id: "practical", name: "practical", src: "/feier/practical.svg" },
  { id: "inswandeln", name: "Ins Wandeln kommen", src: "/feier/inswandeln.svg" },
  { id: "tyrnon", name: "TYRN.ON", src: "/feier/tyrnon.svg" },
] as const;
export type LogoId = (typeof logos)[number]["id"];

export type Settings = {
  size: LabelSize;
  /** Big wordmark at the top of the label. */
  headline: string;
  /** Small line next to it: the occasion and the date. */
  event: string;
  /** What the guest should understand: this was built by the team. */
  claim: string;
  /** The invitation to talk. */
  cta: string;
  /** Where the QR code leads; empty leaves the code out. */
  qrUrl: string;
  /** Printed under the QR code, for people who type. */
  qrLabel: string;
  logos: Record<LogoId, boolean>;
  /** Show and print the picture like a mirror, as people expect from a booth. */
  mirror: boolean;
  /** -1 darker … +1 lighter. Thermal paper tends to print dark. */
  brightness: number;
  /** Digital zoom into the middle of the camera picture: 1 is the whole picture. */
  zoom: number;
  /** Seconds of countdown before the picture is taken. */
  countdown: number;
  /** Camera chosen in the settings; empty picks a Logitech camera if there is one. */
  cameraId: string;
  /**
   * Experiment "Kunst": the picture fills the label without a frame, E23.
   * sits in it, and the sentence underneath is left out (portrait labels).
   */
  art: boolean;
  /**
   * Height of the words under the picture in millimetres, for the name tag
   * of the check-in; the picture gives way. Not set: the usual height.
   */
  words?: number;
};

export const defaults: Settings = {
  size: "karte",
  headline: "E23.",
  event: "Weihnachtsfeier · 14.12.2026",
  claim: "Kamera, Bildeffekt, Etikettendruck: Diese Fotobox hat unser Team mit KI gebaut.",
  cta: "Was sollen wir für dich bauen?",
  qrUrl: "",
  qrLabel: "",
  logos: { inswandeln: true, tyrnon: true, practical: true },
  mirror: true,
  brightness: 0.15,
  zoom: 2,
  countdown: 5,
  cameraId: "",
  art: true,
};

// v2: new defaults (label 51 × 89, all logos, zoom, no QR) replace what a booth saved before.
const KEY = "e23-fotobox-settings-v2";

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw) as Partial<Settings>;
    return { ...defaults, ...saved, logos: { ...defaults.logos, ...saved.logos } };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private mode or full storage: the settings last until the page reloads.
  }
}
