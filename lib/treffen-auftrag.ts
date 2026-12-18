import { randomUUID } from "node:crypto";
import { antworten } from "./treffen-fragen.ts";
import { themenNeu, type Sql } from "./treffen-store.ts";
import { Ungueltig, anlass, bildePaare, frageAuftrag, gruppen, leseFragen, leseProfil, leseThemen, profil, profilAuftrag, themenAuftraege, themenListe, type Gruppen, type Person, type Regler } from "./treffen-wahl.ts";

/**
 * The work list for the model (worker/ in this repo) and what the hosts do
 * around it:
 *
 *   lese      one task per guest: read the answers, note a profile;
 *             then one for the event: which of the keywords mean the same
 *   vorschau  what the two sliders would give, without changing anything
 *   bilde     choose the connections by rule and ask for questions for each
 *   schreibe  ask for new questions for one connection
 *
 * A task row holds ids only. Answers are read fresh when a task is handed
 * out, so whoever withdraws theirs is left out from then on.
 */

/** A task that was fetched but never answered is handed out again after this long. */
const LEASE_MINUTES = 30;
const TRIES = 3;

/** Asks for the profile of every guest who has answers but no profile yet (or of all, to start over). Returns how many. */
export async function lese(sql: Sql, event: string, alle = false) {
  if (alle) await sql`UPDATE e23_treffen_gaeste SET profil=NULL WHERE event=${event}`;
  const rows = (await sql`SELECT id, answers FROM e23_treffen_gaeste WHERE event=${event} AND consent_at IS NOT NULL AND profil IS NULL`) as { id: string; answers: unknown }[];
  const guests = rows.filter((row) => antworten(row.answers).length);
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event} AND kind='profil'`;
  for (const guest of guests) await sql`INSERT INTO e23_treffen_auftraege (id, event, kind, subject) VALUES (${randomUUID()}, ${event}, 'profil', ${guest.id})`;
  // New keywords are on their way, the event was never compared, or the last comparison failed.
  const [row] = (await sql`SELECT themen IS NULL OR EXISTS (SELECT 1 FROM e23_treffen_auftraege j WHERE j.event=t.id AND j.kind='themen' AND j.state='fehler') AS ohne FROM e23_treffen t WHERE t.id=${event}`) as { ohne: boolean }[];
  if (row && (guests.length || row.ohne)) await themenNeu(sql, event);
  return guests.length;
}

/** Which keywords the model found to mean the same in this event. */
async function same(sql: Sql, event: string): Promise<Gruppen> {
  const [row] = (await sql`SELECT themen FROM e23_treffen WHERE id=${event}`) as { themen: unknown }[];
  return gruppen(row?.themen);
}

async function people(sql: Sql, event: string): Promise<Person[]> {
  const rows = (await sql`SELECT id, welt, profil FROM e23_treffen_gaeste WHERE event=${event} AND profil IS NOT NULL ORDER BY id`) as { id: string; welt: string; profil: unknown }[];
  return rows.flatMap((row) => {
    const read = profil(row.profil);
    return read ? [{ id: row.id, welt: row.welt, profil: read }] : [];
  });
}

/** Pairs the hosts decided on stay as they are: taken over, made by hand, drawn by chance, or refused by a guest. */
async function settled(sql: Sql, event: string) {
  const links = (await sql`SELECT a, b, source, approved, declined FROM e23_treffen_verbindungen WHERE event=${event}`) as { a: string; b: string; source: string; approved: boolean; declined: boolean }[];
  const kept = links.filter((link) => link.source !== "ki" || link.approved || link.declined);
  const load = new Map<string, number>();
  for (const link of kept) if (link.source === "ki" && !link.declined) for (const id of [link.a, link.b]) load.set(id, (load.get(id) ?? 0) + 1);
  return { taken: kept.map((link) => `${link.a}:${link.b}`), load };
}

export type Vorschau = { /** Guests whose answers have been read. */ gelesen: number; /** Connections these settings would add. */ paare: number; /** Read guests who would get none. */ ohne: number };

/** What the sliders would give. Changes nothing. */
export async function vorschau(sql: Sql, event: string, regler: Regler): Promise<Vorschau> {
  const guests = await people(sql, event);
  const { taken, load } = await settled(sql, event);
  const pairs = bildePaare(guests, regler, taken, load, await same(sql, event));
  const served = new Set([...pairs.flatMap((pair) => [pair.a, pair.b]), ...load.keys()]);
  return { gelesen: guests.length, paare: pairs.length, ohne: guests.filter((guest) => !served.has(guest.id)).length };
}

/**
 * Chooses the connections by rule. Suggestions the hosts have not taken over
 * yet are replaced; everything they decided stays. Each new connection gets
 * a task to write its questions. Returns how many were added.
 */
export async function bilde(sql: Sql, event: string, regler: Regler) {
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event} AND kind='frage'`;
  await sql`DELETE FROM e23_treffen_verbindungen WHERE event=${event} AND source='ki' AND NOT approved AND NOT declined`;
  const { taken, load } = await settled(sql, event);
  let added = 0;
  for (const pair of bildePaare(await people(sql, event), regler, taken, load, await same(sql, event))) {
    const id = randomUUID();
    const made = (await sql`INSERT INTO e23_treffen_verbindungen (id, event, a, b, source, kind, strength, anlass, approved) VALUES (${id}, ${event}, ${pair.a}, ${pair.b}, 'ki', ${pair.gruende[0]?.art ?? ""}, ${pair.score}, ${anlass(pair.gruende)}, false) ON CONFLICT (a, b) DO NOTHING RETURNING id`) as unknown[];
    if (!made.length) continue;
    added++;
    await sql`INSERT INTO e23_treffen_auftraege (id, event, kind, subject) VALUES (${randomUUID()}, ${event}, 'frage', ${id})`;
  }
  return added;
}

/** The hosts want other questions for one connection. False when it is not one of this event's. */
export async function schreibe(sql: Sql, event: string, link: string) {
  const found = (await sql`SELECT id FROM e23_treffen_verbindungen WHERE id=${link} AND event=${event}`) as unknown[];
  if (!found.length) return false;
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event} AND kind='frage' AND subject=${link}`;
  await sql`INSERT INTO e23_treffen_auftraege (id, event, kind, subject) VALUES (${randomUUID()}, ${event}, 'frage', ${link})`;
  return true;
}

type Row = { id: string; event: string; kind: "profil" | "frage" | "themen"; subject: string; payload: unknown; result: unknown };

const done = (sql: Sql, id: string) => sql`UPDATE e23_treffen_auftraege SET state='fertig', leased_at=NULL WHERE id=${id}`;

/** The next task with everything the model needs, or null when there is none. Events without AI are never served. */
export async function nimm(sql: Sql, now = new Date()): Promise<{ job: string; kind: Row["kind"]; system: string; user: string; waiting: number } | null> {
  const stale = new Date(now.getTime() - LEASE_MINUTES * 60_000).toISOString();
  // Bounded, so a row that can never be served cannot keep this busy.
  for (let round = 0; round < 500; round++) {
    // Questions first: there the hosts are waiting in front of the screen.
    // Keywords are compared last, once every questionnaire of the event has been read.
    const [row] = (await sql`SELECT j.id, j.event, j.kind, j.subject, j.payload, j.result FROM e23_treffen_auftraege j JOIN e23_treffen t ON t.id=j.event
      WHERE t.ki <> 'aus' AND j.kind IN ('profil','frage','themen') AND (j.state='offen' OR (j.state='laeuft' AND j.leased_at < ${stale}))
      AND (j.kind <> 'themen' OR NOT EXISTS (SELECT 1 FROM e23_treffen_auftraege p WHERE p.event=j.event AND p.kind='profil' AND p.state IN ('offen','laeuft')))
      ORDER BY j.kind, j.created_at, j.id LIMIT 1`) as Row[];
    if (!row) return null;
    const task = row.kind === "profil" ? await profilTask(sql, row) : row.kind === "frage" ? await frageTask(sql, row) : await themenTask(sql, row);
    if (!task) {
      // Nothing to read any more (answers withdrawn, guest or connection gone, nothing released).
      await done(sql, row.id);
      continue;
    }
    await sql`UPDATE e23_treffen_auftraege SET state='laeuft', leased_at=${now.toISOString()} WHERE id=${row.id}`;
    const [left] = (await sql`SELECT count(*)::int AS n FROM e23_treffen_auftraege j JOIN e23_treffen t ON t.id=j.event WHERE t.ki <> 'aus' AND j.state='offen'`) as { n: number }[];
    return { job: row.id, kind: row.kind, system: task.system, user: task.user, waiting: left?.n ?? 0 };
  }
  return null;
}

async function guestAnswers(sql: Sql, id: string) {
  const [row] = (await sql`SELECT answers FROM e23_treffen_gaeste WHERE id=${id} AND consent_at IS NOT NULL`) as { answers: unknown }[];
  return antworten(row?.answers);
}

async function profilTask(sql: Sql, row: Row) {
  const answers = await guestAnswers(sql, row.subject);
  return answers.length ? profilAuftrag(answers) : null;
}

async function frageTask(sql: Sql, row: Row) {
  const pair = (await sql`SELECT g.answers, v.anlass FROM e23_treffen_verbindungen v JOIN e23_treffen_gaeste g ON g.id IN (v.a, v.b) WHERE v.id=${row.subject} ORDER BY g.id`) as { answers: unknown; anlass: string }[];
  if (pair.length !== 2) return null;
  return frageAuftrag(antworten(pair[0]!.answers), antworten(pair[1]!.answers), pair[0]!.anlass);
}

/** How far a comparison of keywords is: which part is out, and with which keywords. */
function lage(payload: unknown) {
  const { teil, themen } = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  return { teil: Number.isInteger(teil) ? (teil as number) : 0, themen: Array.isArray(themen) ? themen.filter((entry): entry is string => typeof entry === "string") : [] };
}

const themenTeile = async (sql: Sql, event: string) => themenAuftraege(themenListe(await people(sql, event)));

/** The next part of the event's keywords, without names. The list that went out is kept, so the answer is checked against exactly that. */
async function themenTask(sql: Sql, row: Row) {
  const { teil } = lage(row.payload);
  const task = (await themenTeile(sql, row.event))[teil];
  if (!task) {
    // Nothing (left) to compare: what was found so far stands.
    await sql`UPDATE e23_treffen SET themen=${JSON.stringify(gruppen(row.result))}::jsonb WHERE id=${row.event}`;
    return null;
  }
  await sql`UPDATE e23_treffen_auftraege SET payload=${JSON.stringify({ teil, themen: task.themen })}::jsonb WHERE id=${row.id}`;
  return task;
}

/**
 * Takes the model's answer for a task. Throws `Ungueltig` when it cannot be
 * used, so the model can be asked once more. Returns false for a task that
 * is not out (delivered twice, or asked for anew in between).
 */
export async function liefere(sql: Sql, job: string, text: string) {
  const [row] = (await sql`SELECT id, event, kind, subject, payload, result FROM e23_treffen_auftraege WHERE id=${job} AND state='laeuft'`) as Row[];
  if (!row) return false;
  if (row.kind === "profil") {
    // Checked against the answers as they are now: what is released is decided here, not by the model.
    const answers = await guestAnswers(sql, row.subject);
    if (answers.length) await sql`UPDATE e23_treffen_gaeste SET profil=${JSON.stringify(leseProfil(text, answers))}::jsonb WHERE id=${row.subject}`;
  } else if (row.kind === "themen") {
    const { teil, themen } = lage(row.payload);
    const found = JSON.stringify([...gruppen(row.result), ...leseThemen(text, themen)]);
    if ((await themenTeile(sql, row.event)).length > teil + 1) {
      // A large room is compared in parts; the task goes back for the next one.
      await sql`UPDATE e23_treffen_auftraege SET result=${found}::jsonb, payload=${JSON.stringify({ teil: teil + 1 })}::jsonb, state='offen', leased_at=NULL, tries=0 WHERE id=${row.id}`;
      return true;
    }
    await sql`UPDATE e23_treffen SET themen=${found}::jsonb WHERE id=${row.event}`;
  } else {
    const fragen = leseFragen(text);
    await sql`UPDATE e23_treffen_verbindungen SET question=${fragen[0]!}, fragen=${JSON.stringify(fragen)}::jsonb WHERE id=${row.subject}`;
  }
  await done(sql, row.id);
  return true;
}

/** A task could not be done. It is tried again, at most TRIES times in all. */
export async function scheitere(sql: Sql, job: string) {
  const rows = (await sql`UPDATE e23_treffen_auftraege SET tries=tries+1, leased_at=NULL, state=CASE WHEN tries+1 >= ${TRIES} THEN 'fehler' ELSE 'offen' END WHERE id=${job} AND state='laeuft' RETURNING id`) as unknown[];
  return rows.length > 0;
}

type Zahl = { open: number; done: number; failed: number };
export type Stand = { reading: Zahl; writing: Zahl; /** Comparing the event's keywords: one task. */ ordnen: Zahl; /** Guests whose answers have been read. */ gelesen: number; /** Links whose questions are being written right now. */ schreibt: string[] };

/** How far the reading and writing are, for the hosts. */
export async function stand(sql: Sql, event: string): Promise<Stand> {
  const rows = (await sql`SELECT kind, state, count(*)::int AS n FROM e23_treffen_auftraege WHERE event=${event} GROUP BY kind, state`) as { kind: string; state: string; n: number }[];
  const of = (kind: Row["kind"]) => {
    const count = (...states: string[]) => rows.filter((row) => row.kind === kind && states.includes(row.state)).reduce((sum, row) => sum + row.n, 0);
    return { open: count("offen", "laeuft"), done: count("fertig"), failed: count("fehler") };
  };
  const [read] = (await sql`SELECT count(*)::int AS n FROM e23_treffen_gaeste WHERE event=${event} AND profil IS NOT NULL`) as { n: number }[];
  const busy = (await sql`SELECT subject FROM e23_treffen_auftraege WHERE event=${event} AND kind='frage' AND state IN ('offen','laeuft')`) as { subject: string }[];
  return { reading: of("profil"), writing: of("frage"), ordnen: of("themen"), gelesen: read?.n ?? 0, schreibt: busy.map((row) => row.subject) };
}

export { Ungueltig };
