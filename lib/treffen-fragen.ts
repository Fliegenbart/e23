import type { Kreis } from "@/lib/feier-kreis";

/**
 * What a guest is asked before an event, and what of it may reach someone
 * else. Shared by the form, the interfaces and the question writer.
 *
 * The promise to guests: every answer helps to bring people together, but
 * only answers they release themselves can ever turn into a question on
 * another guest's phone or, with what connects the two, on the big screen.
 *
 * Beginnings of sentences rather than questions: they are easier to answer
 * and bring out something concrete. None of them asks for a job. The keys
 * are what is stored, so they stay when the wording changes.
 */
export const bogen = [
  {
    key: "thema",
    anfang: "Ich könnte stundenlang reden über …",
    hilfe: "Alte Landkarten, den perfekten Pizzateig, Nachtzüge: alles gilt.",
    nachfrage: "Was genau daran? Je genauer, desto besser die Frage.",
  },
  {
    key: "arbeit",
    anfang: "Gerade tüftle ich an …",
    hilfe: "Im Beruf, im Garten oder nur im Kopf.",
    nachfrage: "Und was daran ist gerade knifflig?",
  },
  {
    key: "suche",
    anfang: "Ich wollte schon immer mal jemanden fragen, …",
    hilfe: "Wie man mit dem Imkern anfängt, zum Beispiel. Vielleicht ist genau dieser Mensch da.",
    nachfrage: "Und warum gerade das?",
  },
  {
    key: "privat",
    anfang: "Man sieht es mir nicht an, aber ich …",
    hilfe: "Nur, was du gern erzählst.",
    nachfrage: "Wie kam es dazu?",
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

/** Too short to ask anything particular about ("Fußball"): the form then asks back once, and leaves it at that. */
export const knapp = (text: string) => text.trim() !== "" && text.trim().split(/\s+/).length < 4;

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

/** Answers the way every model gets them: the beginning we gave, and how the guest went on. */
export const saetze = (list: Antwort[]) => list.map((entry) => ({ satzanfang: bogen.find(({ key }) => key === entry.key)!.anfang, antwort: entry.text }));

/**
 * Everything the question writer may see for one scan. The person scanning
 * reads the question, so their own answers may all be used; of the person
 * being scanned only what they released. Unreleased answers never leave
 * this function, so no wording of a prompt can leak them.
 */
export function material(scanner: Antwort[], scanned: Antwort[]) {
  return { du: saetze(scanner), gegenueber: saetze(scanned.filter((entry) => entry.share)) };
}

/** Three steps, because "wie gut war die Frage" needs no finer scale at a party. */
export const bewertungen = [
  { wert: 3, text: "Hat getragen" },
  { wert: 2, text: "Ging so" },
  { wert: 1, text: "Passte nicht" },
] as const;

/**
 * General conversation openers, in the spirit of the mission cards at the
 * E23 Christmas party: anyone can answer them, and they are about the person
 * rather than the job title. Used when nothing personal is known about a
 * pair, and as the tone the written questions aim for.
 */
export const einstiege = [
  "Wofür bist du in diesem Jahr besonders dankbar?",
  "Was ist dir im letzten Jahr gelungen, worauf du stolz bist?",
  "Welchen Rat würdest du deinem 20-jährigen Ich fürs Berufsleben geben?",
  "Wenn du drei Wünsche für dein Berufsleben frei hättest: Welche wären das?",
  "Welche Superkraft wäre in deinem Job besonders praktisch – und warum?",
  "Was kannst du besonders gut, das kaum jemand über dich weiß?",
  "Wie sähe dein perfekter Arbeitstag aus, wenn Zeit und Geld keine Rolle spielten?",
  "Welcher Mensch hat dich in diesem Jahr besonders beeindruckt oder unterstützt?",
  "In welchen völlig anderen Beruf würdest du gern einen Tag hineinschnuppern?",
  "Was wolltest du früher unbedingt einmal ausprobieren – und hast du es gewagt?",
  "Wenn du ein Jahr nicht arbeiten müsstest: Was würdest du tun?",
  "Was würde man dir auf den ersten Blick nicht zutrauen?",
  "Was möchtest du in den nächsten fünf Jahren unbedingt erleben oder erreichen?",
  "Welche kleine Sache macht dir im Alltag zuverlässig gute Laune?",
  "Was war dein lustigstes oder chaotischstes Erlebnis im Berufsleben?",
  "Was wünschst du dir für das kommende Jahr?",
  "Stell dir vor, du bist 85 und blickst zurück: Was war wirklich wichtig?",
  "Von welcher verrückten Geschäftsidee träumst du schon lange?",
  "Wann warst du im letzten Jahr richtig glücklich?",
  "Wenn wir beide heute ein Unternehmen gründen würden: Was würden wir anbieten?",
  "Was haben wir beide wohl gemeinsam, ohne es zu wissen? Lass uns drei Dinge finden.",
  "Was hat dich zuletzt so begeistert, dass du die Zeit vergessen hast?",
];

/**
 * One scan in three gets a general opener even when both guests have
 * answered, so an evening is not made of tailored questions only. Decided
 * by the pair, so the same two people always get the same kind.
 */
export function ausListe(pair: string): boolean {
  let seed = 2166136261;
  for (let i = 0; i < pair.length; i++) seed = Math.imul(seed ^ pair.charCodeAt(i), 16777619) >>> 0;
  // The low bits pick the opener itself; these decide independently of them.
  return (seed >>> 16) % 3 === 0;
}

/** What the big screen shows of an event; the circle and the globe read the same thing. */
export type Welt = {
  name: string;
  /** welt: where a guest comes from, as the hosts named it; empty if they named none. */
  guests: { id: string; name: string; present: boolean; welt?: string }[];
  /** Who should meet whom, with questions to start on, and whether they have met. */
  links: { id: string; guests: [string, string]; questions: string[]; done: boolean; /** Drawn by chance, not chosen by the hosts. */ chance: boolean; /** What the two could start from: the hosts' own sentence, else what was written from released answers. */ hint?: string }[];
};
/**
 * What the big screen says about one meeting. The hosts' own sentence comes
 * before the written one, and the questions written for this pair (the one
 * the hosts settled on first) before the general ones.
 */
export function amBildschirm(link: { hint: string; anlass: string; question: string; fragen: string[] }, allgemein: string[]) {
  const eigene = [link.question, ...link.fragen].map((text) => text.trim()).filter((text, i, all) => text && all.indexOf(text) === i);
  return { hint: link.hint.trim() || link.anlass.trim(), questions: eigene.length ? eigene : allgemein };
}
/** Up to this many guests the circle is the better picture, above it the globe. */
export const KREIS_BIS = 80;

/** The same event in the shape the circle of the Christmas party draws. */
export function alsKreis(welt: Welt): Kreis {
  return {
    guests: welt.guests.map((guest) => ({ id: guest.id, name: guest.name, photo: null, host: "" as const, coming: true, welt: guest.welt ?? "", present: guest.present })),
    links: welt.links,
  };
}

/** Friendly colours for guests on the big screen; every guest keeps theirs. */
export const FARBEN = ["#ff5a4e", "#ff9a1f", "#f2b705", "#22b573", "#10b3a8", "#2f96f5", "#7d68f0", "#ee5aa0"] as const;
export function farbe(id: string) {
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = (Math.imul(seed, 31) + id.charCodeAt(i)) >>> 0;
  return FARBEN[seed % FARBEN.length]!;
}

/** Guests of a world that the hosts did not name. */
export const OHNE_WELT = "#a39b8e";

/** A colour for every world the hosts named, the same wherever the event is drawn. Empty if they named none. */
export function weltFarben(names: Iterable<string | undefined>): Map<string, string> {
  const sorted = [...new Set([...names].filter((name): name is string => !!name))].sort((a, b) => a.localeCompare(b, "de"));
  // Three steps round the palette, so neighbouring worlds are easy to tell apart.
  return new Map(sorted.map((name, i) => [name, FARBEN[(i * 3) % FARBEN.length]!]));
}

/** Guests of one world next to each other; those without one come last. */
export function nachWelt<T extends { name: string; welt?: string }>(guests: T[]): T[] {
  return [...guests].sort((a, b) => Number(!a.welt) - Number(!b.welt) || (a.welt ?? "").localeCompare(b.welt ?? "", "de") || a.name.localeCompare(b.name, "de"));
}
