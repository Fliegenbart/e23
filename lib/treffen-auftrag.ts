import { randomUUID } from "node:crypto";
import { antworten } from "./treffen-fragen.ts";
import { begegnungAuftrag, leseBegegnung, leseSaal, saalAuftrag } from "./treffen-saal.ts";
import type { Sql } from "./treffen-store.ts";
import { Ungueltig, anlass, bildePaare, frageAuftrag, leseFragen, leseProfil, profil, profilAuftrag, type Person, type Regler } from "./treffen-wahl.ts";

/**
 * The work list for the model (worker/ in this repo) and what the hosts do
 * around it:
 *
 *   lese      one task per guest: read the answers, note a profile
 *   vorschau  what the two sliders would give, without changing anything
 *   bilde     choose the connections by rule and ask for questions for each
 *   schreibe  ask for new questions for one connection
 *
 * Events set to the AI service ("extern") go another way, without profiles
 * and rules (see treffen-saal.ts):
 *
 *   saal      ask for the whole room to be read and connections suggested
 *   erledige  do that work here, in the app, with the service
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
  return guests.length;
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
  const pairs = bildePaare(guests, regler, taken, load);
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
  for (const pair of bildePaare(await people(sql, event), regler, taken, load)) {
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

/**
 * The hosts want the whole room read by the AI service. Replaces a run that
 * is still going. The work itself is done by `erledige`.
 */
export async function saal(sql: Sql, event: string) {
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event} AND kind IN ('saal','frage')`;
  await sql`INSERT INTO e23_treffen_auftraege (id, event, kind, subject) VALUES (${randomUUID()}, ${event}, 'saal', ${event})`;
}

/** Asks the AI service: instructions and input in, its text out. `gross` for the one big task of reading the room. */
export type Modell = (system: string, user: string, gross: boolean) => Promise<string>;

/** Events being worked on in this process; shared by everything Next bundles separately. */
const amWerk: Set<string> = ((globalThis as { e23TreffenAmWerk?: Set<string> }).e23TreffenAmWerk ??= new Set());
/** Only matters after a restart in the middle of the work: then a task is picked up again after this long. Writing for a pair is quick, reading the room is not. */
const APP_LEASE_MINUTES = { saal: 15, frage: 3, profil: 3 } as const;
const PARALLEL = 4;

async function claim(sql: Sql, event: string, kind: Row["kind"]) {
  const now = new Date();
  const stale = new Date(now.getTime() - APP_LEASE_MINUTES[kind] * 60_000).toISOString();
  const [row] = (await sql`UPDATE e23_treffen_auftraege SET state='laeuft', leased_at=${now.toISOString()} WHERE id=(
      SELECT j.id FROM e23_treffen_auftraege j JOIN e23_treffen t ON t.id=j.event
      WHERE j.event=${event} AND t.ki='extern' AND j.kind=${kind} AND (j.state='offen' OR (j.state='laeuft' AND j.leased_at < ${stale}))
      ORDER BY j.created_at, j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED)
    RETURNING id, event, kind, subject`) as Row[];
  return row ?? null;
}

/**
 * Reads the room: every answer of every guest who agreed, without names.
 * All that comes back are pairs of numbers, so nothing a guest wrote can
 * reach anyone from here. Suggestions the hosts have not taken over are
 * replaced; everything they decided stays and counts.
 */
async function saalLauf(sql: Sql, row: Row, model: Modell) {
  const [setting] = (await sql`SELECT pro_gast FROM e23_treffen WHERE id=${row.event}`) as { pro_gast: number }[];
  const rows = (await sql`SELECT id, welt, answers FROM e23_treffen_gaeste WHERE event=${row.event} AND consent_at IS NOT NULL ORDER BY id`) as { id: string; welt: string; answers: unknown }[];
  const guests = rows.map((guest) => ({ id: guest.id, welt: guest.welt, answers: antworten(guest.answers) })).filter((guest) => guest.answers.length);
  let pairs: { a: string; b: string; staerke: number }[] = [];
  if (setting && guests.length > 1) {
    const { taken, load } = await settled(sql, row.event);
    const nr = new Map(guests.map((guest, index) => [guest.id, index + 1]));
    const schon = taken.flatMap((key) => {
      const [x, y] = key.split(":").map((id) => nr.get(id));
      return x && y ? [[Math.min(x, y), Math.max(x, y)] as [number, number]] : [];
    });
    const frei = guests.map((guest) => Math.max(0, setting.pro_gast - (load.get(guest.id) ?? 0)));
    const task = saalAuftrag(guests, setting.pro_gast, schon);
    const read = leseSaal(await model(task.system, task.user, true), frei, schon.map(([x, y]) => `${x}:${y}`));
    pairs = read.map((pair) => {
      const [a, b] = [guests[pair.a - 1]!.id, guests[pair.b - 1]!.id].sort() as [string, string];
      return { a, b, staerke: pair.staerke };
    });
  }
  // Only now, with a usable answer in hand, do the old suggestions go.
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${row.event} AND kind='frage'`;
  await sql`DELETE FROM e23_treffen_verbindungen WHERE event=${row.event} AND source='ki' AND NOT approved AND NOT declined`;
  for (const pair of pairs) {
    const id = randomUUID();
    const made = (await sql`INSERT INTO e23_treffen_verbindungen (id, event, a, b, source, kind, strength, anlass, approved) VALUES (${id}, ${row.event}, ${pair.a}, ${pair.b}, 'ki', 'saal', ${pair.staerke}, '', false) ON CONFLICT (a, b) DO NOTHING RETURNING id`) as unknown[];
    if (made.length) await sql`INSERT INTO e23_treffen_auftraege (id, event, kind, subject) VALUES (${randomUUID()}, ${row.event}, 'frage', ${id})`;
  }
}

/** Writes for one pair what connects the two and their questions, from what both released and nothing else. */
async function begegnungLauf(sql: Sql, row: Row, model: Modell) {
  const pair = (await sql`SELECT g.answers FROM e23_treffen_verbindungen v JOIN e23_treffen_gaeste g ON g.id IN (v.a, v.b) WHERE v.id=${row.subject} ORDER BY g.id`) as { answers: unknown }[];
  if (pair.length !== 2) return;
  const [a, b] = pair.map((guest) => antworten(guest.answers)) as [ReturnType<typeof antworten>, ReturnType<typeof antworten>];
  const task = begegnungAuftrag(a, b);
  if (!task) return;
  const { anlass, fragen } = leseBegegnung(await model(task.system, task.user, false));
  // A reason needs two sides. Where one released nothing, there is none to name.
  const both = [a, b].every((list) => list.some((entry) => entry.share));
  await sql`UPDATE e23_treffen_verbindungen SET anlass=${both ? anlass : ""}, question=${fragen[0]!}, fragen=${JSON.stringify(fragen)}::jsonb WHERE id=${row.subject}`;
}

/**
 * Does the open work of an event set to the AI service: first the room,
 * then the pairs, a few at a time. Safe to call at any time and more than
 * once; returns when nothing is left. A task that fails is tried again, at
 * most TRIES times in all.
 */
export async function erledige(sql: Sql, event: string, model: Modell) {
  if (amWerk.has(event)) return;
  amWerk.add(event);
  try {
    const work = async (kind: Row["kind"], run: typeof saalLauf) => {
      for (let row = await claim(sql, event, kind); row; row = await claim(sql, event, kind)) {
        try {
          await run(sql, row, model);
          await done(sql, row.id);
        } catch (error) {
          // No word of what guests wrote belongs in a log.
          console.error("treffen", kind, "failed", error instanceof Ungueltig ? error.message : error instanceof Error ? error.name : "unknown");
          await scheitere(sql, row.id);
        }
      }
    };
    await work("saal", saalLauf);
    await Promise.all(Array.from({ length: PARALLEL }, () => work("frage", begegnungLauf)));
  } finally {
    amWerk.delete(event);
  }
}

type Row = { id: string; event: string; kind: "profil" | "frage" | "saal"; subject: string };

const done = (sql: Sql, id: string) => sql`UPDATE e23_treffen_auftraege SET state='fertig', leased_at=NULL WHERE id=${id}`;

/** The next task with everything the model needs, or null when there is none. Only events set to the hosts' own computer are served here. */
export async function nimm(sql: Sql, now = new Date()): Promise<{ job: string; kind: Row["kind"]; system: string; user: string; waiting: number } | null> {
  const stale = new Date(now.getTime() - LEASE_MINUTES * 60_000).toISOString();
  // Bounded, so a row that can never be served cannot keep this busy.
  for (let round = 0; round < 500; round++) {
    // Questions first: there the hosts are waiting in front of the screen.
    const [row] = (await sql`SELECT j.id, j.event, j.kind, j.subject FROM e23_treffen_auftraege j JOIN e23_treffen t ON t.id=j.event
      WHERE t.ki = 'lokal' AND j.kind IN ('profil','frage') AND (j.state='offen' OR (j.state='laeuft' AND j.leased_at < ${stale})) ORDER BY j.kind, j.created_at, j.id LIMIT 1`) as Row[];
    if (!row) return null;
    const task = row.kind === "profil" ? await profilTask(sql, row) : await frageTask(sql, row);
    if (!task) {
      // Nothing to read any more (answers withdrawn, guest or connection gone, nothing released).
      await done(sql, row.id);
      continue;
    }
    await sql`UPDATE e23_treffen_auftraege SET state='laeuft', leased_at=${now.toISOString()} WHERE id=${row.id}`;
    const [left] = (await sql`SELECT count(*)::int AS n FROM e23_treffen_auftraege j JOIN e23_treffen t ON t.id=j.event WHERE t.ki = 'lokal' AND j.state='offen'`) as { n: number }[];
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

/**
 * Takes the model's answer for a task. Throws `Ungueltig` when it cannot be
 * used, so the model can be asked once more. Returns false for a task that
 * is not out (delivered twice, or asked for anew in between).
 */
export async function liefere(sql: Sql, job: string, text: string) {
  const [row] = (await sql`SELECT id, event, kind, subject FROM e23_treffen_auftraege WHERE id=${job} AND state='laeuft'`) as Row[];
  if (!row) return false;
  if (row.kind === "profil") {
    // Checked against the answers as they are now: what is released is decided here, not by the model.
    const answers = await guestAnswers(sql, row.subject);
    if (answers.length) await sql`UPDATE e23_treffen_gaeste SET profil=${JSON.stringify(leseProfil(text, answers))}::jsonb WHERE id=${row.subject}`;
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
export type Stand = { reading: Zahl; writing: Zahl; /** The whole room, read by the AI service. */ saal: Zahl; /** Guests whose answers have been read. */ gelesen: number; /** Links whose questions are being written right now. */ schreibt: string[] };

/** How far the reading and writing are, for the hosts. */
export async function stand(sql: Sql, event: string): Promise<Stand> {
  const rows = (await sql`SELECT kind, state, count(*)::int AS n FROM e23_treffen_auftraege WHERE event=${event} GROUP BY kind, state`) as { kind: string; state: string; n: number }[];
  const of = (kind: Row["kind"]) => {
    const count = (...states: string[]) => rows.filter((row) => row.kind === kind && states.includes(row.state)).reduce((sum, row) => sum + row.n, 0);
    return { open: count("offen", "laeuft"), done: count("fertig"), failed: count("fehler") };
  };
  const [read] = (await sql`SELECT count(*)::int AS n FROM e23_treffen_gaeste WHERE event=${event} AND profil IS NOT NULL`) as { n: number }[];
  const busy = (await sql`SELECT subject FROM e23_treffen_auftraege WHERE event=${event} AND kind='frage' AND state IN ('offen','laeuft')`) as { subject: string }[];
  return { reading: of("profil"), writing: of("frage"), saal: of("saal"), gelesen: read?.n ?? 0, schreibt: busy.map((row) => row.subject) };
}

export { Ungueltig };
