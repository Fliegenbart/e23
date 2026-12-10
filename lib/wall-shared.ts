/** One piece of writing on the wall, shared by the API and the client. */
export type Note = {
  id: string;
  /** In lists only the beginning; `long` says there is more. */
  body: string;
  long: boolean;
  author: string;
  /** Lower-case #tags found anywhere in the full text. */
  tags: string[];
  /** File name, when the text came from an uploaded document. */
  source: string;
  /** What the AI took the text's core to be; empty until it has read it. */
  digest: string;
  /** Keywords the AI assigned. */
  keywords: string[];
  /** Position on the endless surface, in its own pixels. */
  x: number;
  y: number;
  version: number;
  created: string;
};
/** A connection the AI drew between two texts, and why. */
export type Link = { a: string; b: string; reason: string };
export const hintKinds = [
  { id: "artikel", label: "Neuer Artikel" },
  { id: "gedanke", label: "Neuer Gedanke" },
  { id: "produkt", label: "Produkt" },
  { id: "service", label: "Service" },
  { id: "grafik", label: "Grafik" },
] as const;
export type HintKind = (typeof hintKinds)[number]["id"];
/** Something the AI suggests after reading the wall. */
export type Hint = {
  id: string;
  kind: HintKind;
  title: string;
  body: string;
  /** A small sketch as SVG markup; only ever shown as an image. */
  svg: string;
  sources: string[];
  created: string;
};
export type AgentState = {
  /** False until the key for the computer running the AI is set on the server. */
  configured: boolean;
  /** Texts the AI has not read in their current version. */
  pending: number;
  lastRun: string | null;
  lastNote: string;
  /** Someone asked for a reading the computer has not yet taken. */
  requested: boolean;
  /** The computer is reading right now. */
  running: boolean;
  /** When the computer last asked for work. */
  workerSeen: string | null;
  /** The computer has not asked for work for a while. */
  workerAway: boolean;
};
/** An RSS or Atom feed the wall pulls articles from. */
export type Feed = {
  id: string;
  url: string;
  title: string;
  lastChecked: string | null;
  lastError: string;
};
export type WallData = {
  notes: Note[];
  links: Link[];
  hints: Hint[];
  feeds: Feed[];
  agent: AgentState;
};
/** Without a word from the computer running the AI for this long, the wall says so. */
export const awayAfterMinutes = 30;
/** How much of a text a list carries. */
export const previewLength = 700;
/** Longest text the wall takes, typed or uploaded. */
export const maxLength = 100000;
