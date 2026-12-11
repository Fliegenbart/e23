/**
 * Settings of the photo booth. The defaults are what prints when nobody
 * changes anything; the hidden settings panel (gear, bottom right, or the
 * key "E") overrides them on this computer only (localStorage).
 */

/** DYMO LabelWriter labels the booth can lay out. Sizes in millimetres. */
export const labelSizes = {
  karte: { name: "51 × 89 mm (Termin-/Visitenkarte, 30374)", width: 51, height: 89 },
  gross: { name: "54 × 101 mm (Versand, 99014 / S0722430)", width: 54, height: 101 },
  mittel: { name: "54 × 70 mm (Mehrzweck, 99015 / S0722440)", width: 54, height: 70 },
  adresse: { name: "36 × 89 mm (Adresse groß, 99012 / S0722400)", width: 89, height: 36 },
} as const;
export type LabelSize = keyof typeof labelSizes;

/** The LabelWriter 550 Turbo prints 300 dots per inch. */
export const DPI = 300;
export const mmToPx = (mm: number) => Math.round((mm / 25.4) * DPI);

export const logos = [
  { id: "tyrnon", name: "TYRN.ON", src: "/feier/tyrnon.svg" },
  { id: "practical", name: "practical", src: "/feier/practical.svg" },
  { id: "inswandeln", name: "Ins Wandeln kommen", src: "/feier/inswandeln.svg" },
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
  /** Seconds of countdown before the picture is taken. */
  countdown: number;
  /** Camera chosen in the settings; empty picks a Logitech camera if there is one. */
  cameraId: string;
};

export const defaults: Settings = {
  size: "karte",
  headline: "E23.",
  event: "Weihnachtsfeier · 14.12.2026",
  claim: "Kamera, Bildeffekt, Etikettendruck: Diese Fotobox hat unser Team mit KI gebaut.",
  cta: "Was sollen wir für dich bauen?",
  qrUrl: "https://www.tyrnon.com",
  qrLabel: "tyrnon.com",
  logos: { tyrnon: true, practical: true, inswandeln: false },
  mirror: true,
  brightness: 0.15,
  countdown: 3,
  cameraId: "",
};

const KEY = "e23-fotobox-settings";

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
