import { randomUUID } from "node:crypto";
import { antworten } from "./treffen-fragen.ts";
import type { Sql } from "./treffen-store.ts";
import { ARTEN, Ungueltig, frageAuftrag, kandidaten, leseFrage, leseWahl, waehlePaare, wahlAuftrag, type Art, type Person, type Wahl } from "./treffen-wahl.ts";

/**
 * The work list for the computer that reads the questionnaires (worker/ in
 * this repo). The hosts ask for suggestions; that lays out one reading task
 * per guest. The computer fetches task after task, and when the last one is
 * back the picks become connections, each with a task to write its question.
 * Nothing is shown to guests until the hosts take the suggestions over.
 *
 * A task row holds ids and results only. The answers are read fresh when a
 * task is handed out, so whoever withdraws theirs is left out from then on.
 */

/** A task that was fetched but never answered is handed out again after this long. */
const LEASE_MINUTES = 30;
const TRIES = 3;

async function people(sql: Sql, event: string): Promise<Person[]> {
  const rows = (await sql`SELECT id, welt, answers FROM e23_treffen_gaeste WHERE event=${event} AND consent_at IS NOT NULL ORDER BY id`) as { id: string; welt: string; answers: unknown }[];
  return rows.map((row) => ({ id: row.id, welt: row.welt, answers: antworten(row.answers) })).filter((person) => person.answers.length);
}

/**
 * Starts over for one event: earlier tasks and suggestions the hosts have
 * not taken over are dropped, then every guest with answers gets a reading
 * task. Returns how many; fewer than two guests with answers means nothing to do.
 */
export async function plane(sql: Sql, event: string) {
  const guests = await people(sql, event);
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event}`;
  await sql`DELETE FROM e23_treffen_verbindungen WHERE event=${event} AND source='ki' AND NOT approved`;
  if (guests.length < 2) return 0;
  for (const guest of guests) await sql`INSERT INTO e23_treffen_auftraege (id, event, kind, subject) VALUES (${randomUUID()}, ${event}, 'wahl', ${guest.id})`;
  return guests.length;
}

type Row = { id: string; event: string; kind: "wahl" | "frage"; subject: string; payload: unknown };

const done = (sql: Sql, id: string) => sql`UPDATE e23_treffen_auftraege SET state='fertig', leased_at=NULL WHERE id=${id}`;

/** The next task with everything the model needs, or null when there is none. Only events set to the local AI are served. */
export async function nimm(sql: Sql, now = new Date()): Promise<{ job: string; kind: Row["kind"]; system: string; user: string; waiting: number } | null> {
  const stale = new Date(now.getTime() - LEASE_MINUTES * 60_000).toISOString();
  // Bounded, so a row that can never be served cannot keep this busy.
  for (let round = 0; round < 500; round++) {
    const [row] = (await sql`SELECT j.id, j.event, j.kind, j.subject, j.payload FROM e23_treffen_auftraege j JOIN e23_treffen t ON t.id=j.event
      WHERE t.ki='lokal' AND (j.state='offen' OR (j.state='laeuft' AND j.leased_at < ${stale})) ORDER BY j.kind DESC, j.created_at, j.id LIMIT 1`) as Row[];
    if (!row) return null;
    const task = row.kind === "wahl" ? await wahl(sql, row) : await frage(sql, row);
    if (!task) {
      // Nothing to read any more (answers withdrawn, guest or connection gone).
      await done(sql, row.id);
      if (row.kind === "wahl") await schliesse(sql, row.event);
      continue;
    }
    await sql`UPDATE e23_treffen_auftraege SET state='laeuft', leased_at=${now.toISOString()}, payload=${JSON.stringify(task.payload)}::jsonb WHERE id=${row.id}`;
    const [left] = (await sql`SELECT count(*)::int AS n FROM e23_treffen_auftraege j JOIN e23_treffen t ON t.id=j.event WHERE t.ki='lokal' AND j.state='offen'`) as { n: number }[];
    return { job: row.id, kind: row.kind, system: task.system, user: task.user, waiting: left?.n ?? 0 };
  }
  return null;
}

async function wahl(sql: Sql, row: Row) {
  const guests = await people(sql, row.event);
  const self = guests.find((guest) => guest.id === row.subject);
  if (!self || guests.length < 2) return null;
  const ids = kandidaten(self, guests);
  const byId = new Map(guests.map((guest) => [guest.id, guest]));
  return { ...wahlAuftrag(self, ids.map((id) => byId.get(id)!)), payload: ids };
}

async function frage(sql: Sql, row: Row) {
  const pair = (await sql`SELECT g.answers FROM e23_treffen_verbindungen v JOIN e23_treffen_gaeste g ON g.id IN (v.a, v.b) WHERE v.id=${row.subject} AND v.source='ki' ORDER BY g.id`) as { answers: unknown }[];
  if (pair.length !== 2) return null;
  const task = frageAuftrag(antworten(pair[0]!.answers), antworten(pair[1]!.answers));
  return task && { ...task, payload: [] };
}

/**
 * Takes the model's answer for a task. Throws `Ungueltig` when it cannot be
 * used, so the computer can ask the model once more. Returns false for a
 * task that is not out (delivered twice, or planned anew in between).
 */
export async function liefere(sql: Sql, job: string, text: string) {
  const [row] = (await sql`SELECT id, event, kind, subject, payload FROM e23_treffen_auftraege WHERE id=${job} AND state='laeuft'`) as Row[];
  if (!row) return false;
  if (row.kind === "wahl") {
    const ids = Array.isArray(row.payload) ? (row.payload as string[]) : [];
    const result = leseWahl(text, ids.length).map((pick) => ({ to: ids[pick.nr - 1]!, staerke: pick.staerke, art: pick.art }));
    await sql`UPDATE e23_treffen_auftraege SET state='fertig', leased_at=NULL, payload='[]'::jsonb, result=${JSON.stringify(result)}::jsonb WHERE id=${row.id}`;
    await schliesse(sql, row.event);
  } else {
    await sql`UPDATE e23_treffen_verbindungen SET question=${leseFrage(text)} WHERE id=${row.subject} AND source='ki'`;
    await done(sql, row.id);
  }
  return true;
}

/** The computer could not do a task. It is tried again, at most TRIES times in all. */
export async function scheitere(sql: Sql, job: string) {
  const [row] = (await sql`UPDATE e23_treffen_auftraege SET tries=tries+1, leased_at=NULL, state=CASE WHEN tries+1 >= ${TRIES} THEN 'fehler' ELSE 'offen' END WHERE id=${job} AND state='laeuft' RETURNING event, kind`) as { event: string; kind: Row["kind"] }[];
  if (!row) return false;
  if (row.kind === "wahl") await schliesse(sql, row.event);
  return true;
}

/** Once every reading task is back: turn the picks into suggestions and ask for a question for each. */
async function schliesse(sql: Sql, event: string) {
  const [open] = (await sql`SELECT count(*) FILTER (WHERE kind='wahl' AND state IN ('offen','laeuft'))::int AS reading, count(*) FILTER (WHERE kind='frage')::int AS writing FROM e23_treffen_auftraege WHERE event=${event}`) as { reading: number; writing: number }[];
  if (!open || open.reading > 0 || open.writing > 0) return;
  const guests = (await sql`SELECT id, welt FROM e23_treffen_gaeste WHERE event=${event}`) as { id: string; welt: string }[];
  const jobs = (await sql`SELECT subject, result FROM e23_treffen_auftraege WHERE event=${event} AND kind='wahl' AND state='fertig'`) as { subject: string; result: unknown }[];
  const picks: Wahl[] = jobs.flatMap((job) =>
    (Array.isArray(job.result) ? job.result : []).flatMap((entry) => {
      const { to, staerke, art } = (entry ?? {}) as Record<string, unknown>;
      return typeof to === "string" && typeof staerke === "number" && ARTEN.includes(art as Art) ? [{ from: job.subject, to, staerke, art: art as Art }] : [];
    }),
  );
  const links = (await sql`SELECT a, b, source FROM e23_treffen_verbindungen WHERE event=${event}`) as { a: string; b: string; source: string }[];
  const load = new Map<string, number>();
  for (const link of links) if (link.source === "ki") for (const id of [link.a, link.b]) load.set(id, (load.get(id) ?? 0) + 1);
  for (const pair of waehlePaare(guests, picks, links.map((link) => `${link.a}:${link.b}`), load)) {
    const id = randomUUID();
    const made = (await sql`INSERT INTO e23_treffen_verbindungen (id, event, a, b, source, kind, strength, approved) VALUES (${id}, ${event}, ${pair.a}, ${pair.b}, 'ki', ${pair.art}, ${pair.strength}, false) ON CONFLICT (a, b) DO NOTHING RETURNING id`) as unknown[];
    if (made.length) await sql`INSERT INTO e23_treffen_auftraege (id, event, kind, subject) VALUES (${randomUUID()}, ${event}, 'frage', ${id})`;
  }
}

export type Stand = { reading: { open: number; done: number; failed: number }; writing: { open: number; done: number; failed: number } };

/** How far the reading is, for the hosts. */
export async function stand(sql: Sql, event: string): Promise<Stand> {
  const rows = (await sql`SELECT kind, state, count(*)::int AS n FROM e23_treffen_auftraege WHERE event=${event} GROUP BY kind, state`) as { kind: Row["kind"]; state: string; n: number }[];
  const of = (kind: Row["kind"]) => {
    const count = (...states: string[]) => rows.filter((row) => row.kind === kind && states.includes(row.state)).reduce((sum, row) => sum + row.n, 0);
    return { open: count("offen", "laeuft"), done: count("fertig"), failed: count("fehler") };
  };
  return { reading: of("wahl"), writing: of("frage") };
}

export { Ungueltig };
