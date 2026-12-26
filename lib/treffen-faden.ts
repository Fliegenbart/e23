import { THEMEN, thema, type Karte, type ThemaId } from "./treffen-karte.ts";
import { VORRAT } from "./treffen-vorrat.ts";

/**
 * How Zwirn decides who should meet. A connection is spun from up to four
 * threads, each with a value from 0 to 1, and two circumstances that make
 * it hold better or worse:
 *
 *   neugier   one wants to know what the other can tell; counts per direction
 *   funke     both love the same particular thing
 *   weg       both have been through something alike, or are about to
 *   antrieb   quite different things, done in strikingly the same way
 *
 *   takt      how the two like to talk
 *   abstand   whether they come from different worlds
 *
 * Where the values come from does not matter to the formula. Topics tapped
 * on the board give some without any AI. A language model fills in the same
 * form from what guests wrote (treffen-lesen.ts), and any model that can
 * fill in a form will do. The formula, the weights and the choice of pairs
 * are plain code: the same values always give the same evening.
 */

export const FAEDEN = ["neugier", "funke", "weg", "antrieb"] as const;
export type Faden = (typeof FAEDEN)[number];

export const fadenText: Record<Faden, { name: string; kurz: string }> = {
  neugier: { name: "Neugier", kurz: "Der eine will wissen, was der andere erzählen kann." },
  funke: { name: "Funke", kurz: "Beide lieben dieselbe Sache." },
  weg: { name: "Weg", kurz: "Beide haben Ähnliches erlebt oder vor sich." },
  antrieb: { name: "Antrieb", kurz: "Verschiedene Dinge, dieselbe Art, daran zu gehen." },
};

/** ab: a is curious and b can tell; ba: the other way round. All 0 to 1. */
export type Werte = { ab: number; ba: number; funke: number; weg: number; antrieb: number };
export const NULLWERTE: Werte = { ab: 0, ba: 0, funke: 0, weg: 0, antrieb: 0 };

/** How sure a thread at full strength makes a good conversation. Set by judgement, then checked (docs/treffen-ki.md); the ratings after an evening say whether they are right. */
export const GEWICHT: Record<Faden, number> = { neugier: 0.85, funke: 0.8, weg: 0.55, antrieb: 0.4 };
/** When both directions of curiosity are met, the weaker one adds this share. */
const ZWEITE_RICHTUNG = 0.6;

/** From two sources for the same thread the stronger one counts: they see the same thing, not two things. */
export const staerker = (x: Werte, y: Werte): Werte => ({ ab: Math.max(x.ab, y.ab), ba: Math.max(x.ba, y.ba), funke: Math.max(x.funke, y.funke), weg: Math.max(x.weg, y.weg), antrieb: Math.max(x.antrieb, y.antrieb) });

/** The value of a thread, whichever way round the two are named. */
export const fadenWert = (w: Werte, faden: Faden) => (faden === "neugier" ? Math.max(w.ab, w.ba) : w[faden]);

/**
 * The threads twisted together, before circumstances: each may break with
 * the probability its value leaves open, and the connection holds as long
 * as one does. Two threads hold better than one, and nothing exceeds 1.
 */
export function halt(w: Werte) {
  const [strong, weak] = w.ab >= w.ba ? [w.ab, w.ba] : [w.ba, w.ab];
  const breaks = (1 - GEWICHT.neugier * strong) * (1 - GEWICHT.neugier * ZWEITE_RICHTUNG * weak) * (1 - GEWICHT.funke * w.funke) * (1 - GEWICHT.weg * w.weg) * (1 - GEWICHT.antrieb * w.antrieb);
  return 1 - breaks;
}

/** How rarely a board topic was tapped, from 1 (hardly anyone) to 0.35 (half the room): what everyone shares connects nobody in particular. */
export function seltenheit(cards: Karte[]) {
  const count = new Map<string, number>();
  for (const card of cards) for (const id of card.kann) count.set(id, (count.get(id) ?? 0) + 1);
  const size = cards.filter((card) => card.kann.length).length;
  return (id: ThemaId) => (size < 6 ? 1 : Math.max(0.35, Math.min(1, 1.15 - (1.6 * (count.get(id) ?? 0)) / size)));
}

/** A tapped word is broader than a written sentence, so it never counts in full. */
const BRETT = { neugier: 0.7, funke: 0.55, weg: 0.65 };

export type Grund = { faden: Faden; id: ThemaId; wert: number; /** For neugier: whether the first of the two is the curious one. */ ab?: boolean };

/** What the board alone says about two guests, strongest first. */
export function brettGruende(a: Karte, b: Karte, rare: (id: ThemaId) => number): Grund[] {
  const found: Grund[] = [];
  for (const { id } of THEMEN) {
    const [canA, canB] = [a.kann.includes(id), b.kann.includes(id)];
    const isWay = "weg" in thema(id);
    // A search is worth something even when many could answer it, hence the floor.
    if (a.neugierig.includes(id) && canB) found.push({ faden: "neugier", id, wert: BRETT.neugier * Math.max(0.7, rare(id)), ab: true });
    if (b.neugierig.includes(id) && canA) found.push({ faden: "neugier", id, wert: BRETT.neugier * Math.max(0.7, rare(id)), ab: false });
    if (canA && canB) found.push({ faden: isWay ? "weg" : "funke", id, wert: (isWay ? BRETT.weg : BRETT.funke) * rare(id) });
  }
  return found.sort((x, y) => y.wert * GEWICHT[y.faden] - x.wert * GEWICHT[x.faden] || (x.id < y.id ? -1 : 1));
}

export function brettWerte(gruende: Grund[]): Werte {
  const of = (test: (grund: Grund) => boolean) => {
    // Two topics are better than one, but not twice as good.
    const [first = 0, second = 0] = gruende.filter(test).map((grund) => grund.wert);
    return first + (1 - first) * second * 0.5;
  };
  return { ab: of((g) => g.faden === "neugier" && g.ab === true), ba: of((g) => g.faden === "neugier" && g.ab === false), funke: of((g) => g.faden === "funke"), weg: of((g) => g.faden === "weg"), antrieb: 0 };
}

/** How well the two get into a conversation, from 0 to 1; 0.5 when nothing is known. */
export function takt(a: Karte, b: Karte) {
  const values: number[] = [];
  const { takt: x } = a;
  const { takt: y } = b;
  // Someone who asks is good company for everyone; two who only tell are not.
  if (x.rolle && y.rolle) values.push(x.rolle !== y.rolle ? 1 : x.rolle === "fragen" ? 0.6 : 0.25);
  if (x.tiefe && y.tiefe) values.push(x.tiefe === y.tiefe ? 1 : 0.3);
  if (x.arbeit && y.arbeit) values.push(x.arbeit === y.arbeit ? 0.8 : 0.2);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0.5;
}

/** Curious about people unlike oneself, or like oneself: what each guest said shifts what counts. 1 changes nothing. */
function geschmack(a: Karte, b: Karte, w: Werte) {
  const alike = Math.max(w.funke, w.weg);
  let factor = 1;
  for (const { naehe } of [a.takt, b.takt]) {
    if (naehe === "gleich") factor *= 0.95 + 0.12 * alike;
    if (naehe === "anders") factor *= 0.95 + 0.12 * Math.max(w.ab, w.ba, w.antrieb);
  }
  return factor;
}

export type Seite = { karte: Karte; welt: string };
export type Urteil = { /** 0 to 100. */ staerke: number; werte: Werte; takt: number; /** null: the hosts named no worlds. */ fremd: boolean | null };

/** The whole formula for one pair. `fest`: how well the threads hold, when more is known than their values (see `zusammen`). */
export function urteile(a: Seite, b: Seite, werte: Werte, fest = halt(werte)): Urteil {
  const t = takt(a.karte, b.karte);
  const fremd = a.welt && b.welt ? a.welt !== b.welt : null;
  const pull = -Math.log(1 - Math.min(0.995, fest)) * (0.88 + 0.24 * t) * (fremd === null ? 1 : fremd ? 1.08 : 0.85) * geschmack(a.karte, b.karte, werte);
  return { staerke: Math.round(100 * (1 - Math.exp(-pull))), werte, takt: t, fremd };
}

/** The strongest thread; it says what the question is about. */
export function hauptfaden(w: Werte): Faden {
  return [...FAEDEN].sort((x, y) => fadenWert(w, y) * GEWICHT[y] - fadenWert(w, x) * GEWICHT[x])[0]!;
}

export const PRO_GAST_MAX = 8;
/** What a connection must hold at least. Hosts choose by name, not by number. */
export const ANSPRUCH = [
  { wert: 70, name: "Sicher", text: "Nur Paare, bei denen es fast sicher passt. Mehr Gäste gehen leer aus." },
  { wert: 50, name: "Ausgewogen", text: "Unsere Empfehlung." },
  { wert: 30, name: "Mutig", text: "Auch lose Fäden. Mehr Überraschungen, mehr Nieten." },
] as const;

export type Kante = { a: string; b: string; staerke: number };

/**
 * Chooses the connections for a room. Taking only the strongest pairs would
 * serve the popular ones and leave others with nobody, so after that comes
 * a second pass: whoever has none takes the place of a weaker connection
 * between two guests who can both spare it. For them a looser thread will
 * do; it is better company than nobody.
 *
 * `load`: connections a guest already has and keeps.
 */
const NACHSICHT = 20;
export function waehle<K extends Kante>(edges: K[], pro: number, mindest: number, load: Map<string, number> = new Map()): K[] {
  const order = edges.filter((edge) => edge.staerke >= mindest - NACHSICHT).sort((x, y) => y.staerke - x.staerke || (`${x.a}:${x.b}` < `${y.a}:${y.b}` ? -1 : 1));
  const have = new Map(load);
  const count = (id: string) => have.get(id) ?? 0;
  const add = (edge: Kante, by: 1 | -1) => [edge.a, edge.b].forEach((id) => have.set(id, count(id) + by));
  const chosen = new Set<K>();
  for (const edge of order)
    if (edge.staerke >= mindest && count(edge.a) < pro && count(edge.b) < pro) {
      chosen.add(edge);
      add(edge, 1);
    }
  for (const edge of order) {
    if (chosen.has(edge)) continue;
    const lonely = count(edge.a) === 0 ? edge.a : count(edge.b) === 0 ? edge.b : null;
    if (!lonely) continue;
    const other = lonely === edge.a ? edge.b : edge.a;
    if (count(other) >= pro) {
      // Give up the weakest of the other's connections whose far end keeps at least one.
      const spare = [...chosen].filter((entry) => (entry.a === other && count(entry.b) > 1) || (entry.b === other && count(entry.a) > 1)).sort((x, y) => x.staerke - y.staerke)[0];
      if (!spare) continue;
      chosen.delete(spare);
      add(spare, -1);
    }
    chosen.add(edge);
    add(edge, 1);
  }
  return order.filter((edge) => chosen.has(edge));
}

/** What the board lets us say connects the two. Tapping was the permission. */
export function brettAnlass(gruende: Grund[]) {
  const first = gruende[0];
  if (!first) return "";
  const { name } = thema(first.id);
  return first.faden === "neugier" ? `Neugier trifft Erfahrung: ${name}` : `Beide: ${name}`;
}

/** Questions that need no model, for the strongest topic two guests share on the board. Whoever scans can ask any of them. */
export function brettFragen(gruende: Grund[]): string[] {
  const first = gruende[0];
  return first ? [...VORRAT[first.id][first.faden === "neugier" ? "alle" : "kenner"]] : [];
}
