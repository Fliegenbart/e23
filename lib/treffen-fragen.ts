/**
 * What a guest is asked before an event, and what of it may reach someone
 * else. Shared by the form, the interfaces and the question writer.
 *
 * The promise to guests: every answer helps to bring people together, but
 * only answers they release themselves can ever turn into a question on
 * another guest's phone.
 */
export const bogen = [
  {
    key: "arbeit",
    frage: "Womit befasst du dich gerade?",
    hilfe: "Beruflich oder als eigenes Projekt. Ein, zwei Sätze reichen.",
  },
  {
    key: "thema",
    frage: "Welches Thema lässt dich gerade nicht los?",
    hilfe: "Muss nichts mit deinem Beruf zu tun haben.",
  },
  {
    key: "suche",
    frage: "Wobei könntest du gerade einen guten Rat oder Kontakt gebrauchen?",
    hilfe: "",
  },
  {
    key: "privat",
    frage: "Was sollte man über dich wissen, das in keinem Lebenslauf steht?",
    hilfe: "",
  },
] as const;

export type BogenKey = (typeof bogen)[number]["key"];
export const bogenKeys = bogen.map((entry) => entry.key) as [BogenKey, ...BogenKey[]];

export type Antwort = {
  key: BogenKey;
  text: string;
  /** Released by the guest as a way into a conversation. Off unless they say so. */
  share: boolean;
};

export const ANTWORT_MAX = 400;

/** Stored answers, read defensively: the column is plain JSON. */
export function antworten(value: unknown): Antwort[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const { key, text, share } = (entry ?? {}) as Record<string, unknown>;
    return typeof text === "string" && text.trim() && bogenKeys.includes(key as BogenKey)
      ? [{ key: key as BogenKey, text: text.trim().slice(0, ANTWORT_MAX), share: share === true }]
      : [];
  });
}

/**
 * Everything the question writer may see for one scan. The person scanning
 * reads the question, so their own answers may all be used; of the person
 * being scanned only what they released. Unreleased answers never leave
 * this function, so no wording of a prompt can leak them.
 */
export function material(scanner: Antwort[], scanned: Antwort[]) {
  const label = (key: BogenKey) => bogen.find((entry) => entry.key === key)!.frage;
  const lines = (list: Antwort[]) => list.map((entry) => ({ frage: label(entry.key), antwort: entry.text }));
  return { du: lines(scanner), gegenueber: lines(scanned.filter((entry) => entry.share)) };
}

/** Three steps, because "wie gut war die Frage" needs no finer scale at a party. */
export const bewertungen = [
  { wert: 3, text: "Hat getragen" },
  { wert: 2, text: "Ging so" },
  { wert: 1, text: "Passte nicht" },
] as const;
