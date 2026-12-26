/**
 * The part of the questionnaire that is tapped, not written: a board of
 * topics and four either-ors. It needs no language model to be understood,
 * so suggestions work even where no AI is in use.
 *
 * Tapping a topic is what allows it to be named ("Beide: Ein Haus
 * umbauen"); the form says so next to the board. The either-ors are never
 * shown to anyone.
 */

/** weg: an experience two people can have in common, rather than a hobby. */
type Thema = { id: string; name: string; weg?: true };

export const THEMEN = [
  { id: "kueche", name: "Kochen und Backen" },
  { id: "garten", name: "Garten" },
  { id: "tiere", name: "Leben mit Tieren" },
  { id: "natur", name: "Vögel, Pilze, Sterne" },
  { id: "berge", name: "Berge und lange Wege" },
  { id: "wasser", name: "Auf und im Wasser" },
  { id: "ausdauer", name: "Laufen und Radeln" },
  { id: "mannschaft", name: "Sportverein" },
  { id: "bauen", name: "Mit den Händen bauen" },
  { id: "reparieren", name: "Altes flott machen" },
  { id: "haus", name: "Ein Haus umbauen", weg: true },
  { id: "technik", name: "KI und Technik" },
  { id: "musik", name: "Musik machen" },
  { id: "buehne", name: "Vor Leuten auftreten" },
  { id: "buecher", name: "Bücher und Schreiben" },
  { id: "fotos", name: "Fotos und Filme" },
  { id: "spiele", name: "Spiele und Rätsel" },
  { id: "geschichte", name: "Familien- und Ortsgeschichte" },
  { id: "reisen", name: "Reisen abseits der Route" },
  { id: "ausland", name: "Länger woanders leben", weg: true },
  { id: "neuanfang", name: "Beruflich neu anfangen", weg: true },
  { id: "gruenden", name: "Etwas gründen", weg: true },
  { id: "fuehren", name: "Ein Team führen", weg: true },
  { id: "ehrenamt", name: "Ehrenamt", weg: true },
] as const satisfies Thema[];

export type ThemaId = (typeof THEMEN)[number]["id"];
const themaVon = new Map<string, Thema>(THEMEN.map((thema) => [thema.id, thema]));
export const thema = (id: ThemaId) => themaVon.get(id)!;

/** How someone likes to talk. Two answers each; every one may be left out. */
export const TAKTE = [
  { key: "rolle", frage: "Im Gespräch bin ich eher …", a: { wert: "erzaehlen", name: "am Erzählen" }, b: { wert: "fragen", name: "am Fragen" } },
  { key: "tiefe", frage: "Am liebsten geht es …", a: { wert: "tief", name: "gleich ans Eingemachte" }, b: { wert: "locker", name: "erst mal locker los" } },
  { key: "arbeit", frage: "Über die Arbeit reden?", a: { wert: "gern", name: "Sehr gern" }, b: { wert: "nicht", name: "Heute mal nicht" } },
  { key: "naehe", frage: "Neugierig bin ich auf Menschen, die …", a: { wert: "gleich", name: "ticken wie ich" }, b: { wert: "anders", name: "ganz anders sind" } },
] as const;

type TaktWert = { rolle: "erzaehlen" | "fragen"; tiefe: "tief" | "locker"; arbeit: "gern" | "nicht"; naehe: "gleich" | "anders" };
export type Takt = Partial<TaktWert>;

/** kann: what they could tell about. neugierig: what they would like to hear about. A topic is in one of the two at most. */
export type Karte = { kann: ThemaId[]; neugierig: ThemaId[]; takt: Takt };

export const leereKarte = (): Karte => ({ kann: [], neugierig: [], takt: {} });
/** The most topics per side. More would say less. */
export const KARTE_MAX = 6;

/** A stored or sent card, read defensively. */
export function karte(value: unknown): Karte {
  const { kann, neugierig, takt } = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const ids = (raw: unknown, not: string[] = []) =>
    [...new Set(Array.isArray(raw) ? raw : [])].filter((id): id is ThemaId => typeof id === "string" && themaVon.has(id) && !not.includes(id)).slice(0, KARTE_MAX);
  const can = ids(kann);
  const given = (takt && typeof takt === "object" ? takt : {}) as Record<string, unknown>;
  return {
    kann: can,
    neugierig: ids(neugierig, can),
    takt: Object.fromEntries(TAKTE.flatMap(({ key, a, b }) => (given[key] === a.wert || given[key] === b.wert ? [[key, given[key]]] : []))) as Takt,
  };
}

export const karteLeer = (card: Karte) => !card.kann.length && !card.neugierig.length && !Object.keys(card.takt).length;
