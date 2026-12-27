import type { Sql } from "./treffen-store.ts";

/**
 * Some evenings have hosts who like to introduce people themselves. Each of
 * them gets a few pairs and a sentence to start with. It is optional: with
 * nobody named as a host there is no list, and nothing here does anything.
 *
 * Only released connections with a reason count. The sentence comes from
 * the model on the hosts' own computer, which sees released answers and no
 * names; without it, or where the hosts wrote a reason of their own, the
 * reason itself is put into one.
 */
export const GASTGEBER_MAX = 12;
export const PRO_GASTGEBER = 3;
/** Being introduced is nice; being passed around all evening is not. */
const JE_GAST = 2;

/** One connection as the distribution sees it, best first. */
export type Paar = { id: string; a: string; b: string; /** The names of the two, to keep hosts from introducing themselves. */ namen: [string, string]; /** Who has it already, or "". */ vorsteller: string; /** Already introduced, or already talking. */ erledigt: boolean };

const gleich = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

/**
 * Who introduces whom. What was given out stays with its host, so nobody's
 * list changes under their eyes; only free places are filled, always at the
 * host with the fewest, first with guests nobody introduces yet.
 */
export function verteile(gastgeber: string[], paare: Paar[]): Map<string, string> {
  const given = new Map<string, string>();
  const load = new Map(gastgeber.map((name) => [name, 0]));
  const uses = new Map<string, number>();
  const used = (pair: Paar) => Math.max(uses.get(pair.a) ?? 0, uses.get(pair.b) ?? 0);
  const give = (pair: Paar, name: string) => {
    given.set(pair.id, name);
    load.set(name, load.get(name)! + 1);
    for (const id of [pair.a, pair.b]) uses.set(id, (uses.get(id) ?? 0) + 1);
  };
  for (const pair of paare) if ((load.get(pair.vorsteller) ?? PRO_GASTGEBER) < PRO_GASTGEBER) give(pair, pair.vorsteller);
  const full = new Set<string>();
  for (;;) {
    const next = gastgeber.filter((name) => !full.has(name) && load.get(name)! < PRO_GASTGEBER).sort((x, y) => load.get(x)! - load.get(y)!)[0];
    if (next === undefined) return given;
    const open = paare.filter((pair) => !given.has(pair.id) && !pair.erledigt && used(pair) < JE_GAST && !pair.namen.some((name) => gleich(name, next)));
    const best = open.find((pair) => used(pair) === 0) ?? open[0];
    if (best) give(best, next);
    else full.add(next);
  }
}

/** "Britta Engelhardt" is Britta; whoever is on the list with a title or as "Frau Seitz" stays that. */
const rufname = (name: string) => (/^(dr|prof|dipl|mag|frau|herr)\b/i.test(name.trim()) ? name.trim() : (name.trim().split(/\s+/)[0] ?? name));

/**
 * What the host can say. `written` names whoever is introduced as {A} or
 * {B}; the other one is spoken to, so their name comes first.
 * Without it the reason has to do; that is a keyword more often than a
 * sentence, so it is handed over as one.
 */
export function vorstellSatz(a: string, b: string, anlass: string, written = "") {
  if (written.includes("{A}")) return vorstellSatz(b, a, "", written.replaceAll("{A}", "{B}"));
  const start = `${rufname(a)}, das ist ${rufname(b)}. `;
  if (written) return start + written.replaceAll("{B}", () => rufname(b));
  const reason = anlass.trim().replace(/[.\s]+$/, "");
  const topic = /^(Beide|Neugier trifft Erfahrung): (.+)$/.exec(reason);
  const text = !topic ? `Mein Stichwort für euch: ${reason}` : topic[1] === "Beide" ? `Ihr habt etwas gemeinsam: ${topic[2]}` : `Hier trifft Neugier auf Erfahrung: ${topic[2]}`;
  return `${start}${text}${/[!?…]$/.test(text) ? "" : "."}`;
}

export type Vorstellung = { id: string; namen: [string, string]; da: [boolean, boolean]; satz: string; vorgestellt: boolean; /** They have scanned each other. */ gesprochen: boolean };
export type VorstellListe = { gastgeber: string; paare: Vorstellung[] }[];

/** Names of the evening's hosts, in their order. None: no introductions. */
export async function setGastgeber(sql: Sql, event: string, names: string[]) {
  const clean = names.filter((name, i) => name && names.findIndex((other) => gleich(other, name)) === i).slice(0, GASTGEBER_MAX);
  await sql`UPDATE e23_treffen SET gastgeber=${JSON.stringify(clean)}::jsonb WHERE id=${event}`;
  await sql`UPDATE e23_treffen_verbindungen SET vorsteller='' WHERE event=${event} AND vorsteller<>'' AND NOT vorsteller = ANY(${clean}::text[])`;
}

export async function setVorgestellt(sql: Sql, event: string, link: string, done: boolean) {
  await sql`UPDATE e23_treffen_verbindungen SET vorgestellt=${done} WHERE id=${link} AND event=${event}`;
}

/** The lists as they stand. Whoever looks fills places that have become free. */
export async function vorstellListe(sql: Sql, event: string): Promise<VorstellListe> {
  const [found] = (await sql`SELECT gastgeber, ki FROM e23_treffen WHERE id=${event}`) as { gastgeber: unknown; ki: string }[];
  const gastgeber = Array.isArray(found?.gastgeber) ? (found.gastgeber as string[]) : [];
  if (!gastgeber.length) return [];
  const rows = (await sql`SELECT v.id, v.a, v.b, x.name AS name_a, y.name AS name_b, x.checked_in_at IS NOT NULL AS da_a, y.checked_in_at IS NOT NULL AS da_b,
      COALESCE(NULLIF(v.hint, ''), v.anlass) AS anlass, CASE WHEN v.hint='' THEN v.vorstellung ELSE '' END AS vorstellung, v.source='ki' AND v.hint='' AS schreibbar, v.vorsteller, v.vorgestellt,
      EXISTS (SELECT 1 FROM e23_treffen_scans s WHERE (s.scanner=v.a AND s.scanned=v.b) OR (s.scanner=v.b AND s.scanned=v.a)) AS gesprochen
    FROM e23_treffen_verbindungen v JOIN e23_treffen_gaeste x ON x.id=v.a JOIN e23_treffen_gaeste y ON y.id=v.b
    WHERE v.event=${event} AND v.approved AND NOT v.declined AND (v.hint<>'' OR v.anlass<>'')
    ORDER BY v.strength DESC, v.created_at, v.id`) as { id: string; a: string; b: string; name_a: string; name_b: string; da_a: boolean; da_b: boolean; anlass: string; vorstellung: string; schreibbar: boolean; vorsteller: string; vorgestellt: boolean; gesprochen: boolean }[];
  // Once the evening has begun, free places go to pairs who are both there.
  const da = (row: (typeof rows)[number]) => Number(row.da_a && row.da_b);
  const given = verteile(gastgeber, [...rows].sort((x, y) => da(y) - da(x)).map((row) => ({ id: row.id, a: row.a, b: row.b, namen: [row.name_a, row.name_b], vorsteller: row.vorsteller, erledigt: row.vorgestellt || row.gesprochen })));
  for (const row of rows) {
    const name = given.get(row.id) ?? "";
    if (name !== row.vorsteller) await sql`UPDATE e23_treffen_verbindungen SET vorsteller=${name} WHERE id=${row.id}`;
    // Asked for once; until it is written, or if it cannot be, the reason stands in.
    if (name && found!.ki === "lokal" && row.schreibbar && !row.vorstellung)
      await sql`INSERT INTO e23_treffen_auftraege (id, event, kind, subject) VALUES (gen_random_uuid(), ${event}, 'satz', ${row.id}) ON CONFLICT (event, kind, subject) DO NOTHING`;
  }
  return gastgeber.map((name) => ({
    gastgeber: name,
    paare: rows
      .filter((row) => given.get(row.id) === name)
      .map((row) => ({ id: row.id, namen: [row.name_a, row.name_b], da: [row.da_a, row.da_b], satz: vorstellSatz(row.name_a, row.name_b, row.anlass, row.vorstellung), vorgestellt: row.vorgestellt, gesprochen: row.gesprochen })),
  }));
}
