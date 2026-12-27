import { randomUUID } from "node:crypto";
import { brettAnlass, brettFragen, brettGruende, brettWerte, hauptfaden, seltenheit, urteile, waehle, type Kante, type Urteil, type Werte } from "./treffen-faden.ts";
import { antworten, type Antwort } from "./treffen-fragen.ts";
import { karte, karteLeer, type Karte } from "./treffen-karte.ts";
import { RAUM_MAX, Ungueltig, engereWahl, leseProbe, leseStimmen, probeAuftrag, sichtbar, stimmAuftrag, stimmenWert, zusammen, type Abgegeben } from "./treffen-lesen.ts";
import { begegnungAuftrag, kostAuftrag, leseBegegnung, leseFrage, leseVorstellung, scanAuftrag, vorstellAuftrag } from "./treffen-schreiben.ts";
import type { Sql } from "./treffen-store.ts";

/**
 * The way from questionnaires to connections, and the work list for the
 * model on the hosts' own computer (worker/). The hosts press one button:
 *
 *   stimme   every guest who wrote something is given a vote on the room
 *   probe    the pairs with the best votes are looked at side by side
 *   fertig   plain code chooses the connections (treffen-faden.ts)
 *   frage    for each, a reason and three questions are written
 *   satz     where hosts introduce people in person: what they can say (treffen-vorstellen.ts)
 *
 * Without AI the first two are skipped and the tapped board decides alone.
 * Each step starts by itself when the one before is done. Task rows hold
 * ids only; answers are read fresh when a task is handed out, so whoever
 * withdraws theirs is left out from then on.
 */

/** A task that was fetched but never answered is handed out again after this long. */
const LEASE_MINUTES = 10;
const TRIES = 3;

type Art = "stimme" | "probe" | "frage" | "satz" | "live";
type Row = { id: string; event: string; kind: Art; subject: string; payload: unknown; leased_at: string | Date | null };
type Regler = { pro: number; mindest: number };

const list = (sql: Sql, event: string, kind: Art, subject: string, payload: unknown = []) =>
  sql`INSERT INTO e23_treffen_auftraege (id, event, kind, subject, payload) VALUES (${randomUUID()}, ${event}, ${kind}, ${subject}, ${JSON.stringify(payload)}::jsonb) ON CONFLICT (event, kind, subject) DO NOTHING`;

/* ---------- What the hosts do ---------- */

/**
 * The one button. "neue": reads whoever has not been read yet, then
 * chooses. "alle": reads everyone again. "ohne": does not wait for the
 * model and chooses from what is known, at least the board. Returns how
 * many questionnaires are to be read.
 */
export async function finde(sql: Sql, event: string, wie: "neue" | "alle" | "ohne" = "neue") {
  const [found] = (await sql`SELECT ki FROM e23_treffen WHERE id=${event}`) as { ki: string }[];
  if (!found) return 0;
  // Not searching while the list is taken apart and put together: a half-made one looks like a finished step.
  await sql`UPDATE e23_treffen SET phase='' WHERE id=${event}`;
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event} AND kind IN ('stimme','probe','frage')`;
  await sql`UPDATE e23_treffen SET gefunden_at=now() WHERE id=${event}`;
  if (found.ki === "aus" || wie === "ohne") {
    await sql`UPDATE e23_treffen SET phase='fertig' WHERE id=${event}`;
    await bilde(sql, event);
    return 0;
  }
  if (wie === "alle") {
    await sql`DELETE FROM e23_treffen_belege WHERE event=${event}`;
    await sql`UPDATE e23_treffen_gaeste SET gelesen_at=NULL WHERE event=${event}`;
  }
  const rows = (await sql`SELECT id, answers, gelesen_at IS NOT NULL AS gelesen FROM e23_treffen_gaeste WHERE event=${event} AND consent_at IS NOT NULL ORDER BY id`) as { id: string; answers: unknown; gelesen: boolean }[];
  const writers = rows.filter((row) => antworten(row.answers).length);
  const unread = writers.length > 1 ? writers.filter((row) => !row.gelesen) : [];
  const blocks: string[][] = [];
  for (let i = 0; i < writers.length; i += RAUM_MAX) blocks.push(writers.slice(i, i + RAUM_MAX).map((row) => row.id));
  // Everyone votes twice, the room once forwards and once backwards: models favour what they read first.
  for (const turned of [false, true])
    for (const block of blocks) {
      const room = turned ? [...block].reverse() : block;
      for (const { id } of unread) await list(sql, event, "stimme", randomUUID(), { gast: id, raum: room.includes(id) ? room : [...room, id] });
    }
  await sql`UPDATE e23_treffen SET phase='stimme' WHERE id=${event}`;
  await weiter(sql, event);
  return unread.length;
}

/** Moves an event on when a step is done. Safe to call at any time and by several at once: listing the same work twice changes nothing, and only one caller gets to choose. */
export async function weiter(sql: Sql, event: string) {
  const [ready] = (await sql`UPDATE e23_treffen SET phase='sichten' WHERE id=${event} AND phase IN ('stimme','sichten') AND NOT EXISTS (SELECT 1 FROM e23_treffen_auftraege WHERE event=${event} AND kind='stimme' AND state IN ('offen','laeuft')) RETURNING id`) as unknown[];
  if (ready) {
    const rows = (await sql`SELECT id, a, b, stimmen, probe IS NOT NULL AS geprueft FROM e23_treffen_belege WHERE event=${event}`) as { id: string; a: string; b: string; stimmen: Abgegeben[]; geprueft: boolean }[];
    for (const row of engereWahl(rows.map((row) => ({ ...row, wert: stimmenWert(row.stimmen) })))) if (!row.geprueft) await list(sql, event, "probe", row.id);
    await sql`UPDATE e23_treffen SET phase='probe' WHERE id=${event} AND phase='sichten'`;
  }
  const [last] = (await sql`UPDATE e23_treffen SET phase='fertig' WHERE id=${event} AND phase='probe' AND NOT EXISTS (SELECT 1 FROM e23_treffen_auftraege WHERE event=${event} AND kind='probe' AND state IN ('offen','laeuft')) RETURNING id`) as unknown[];
  if (last) await bilde(sql, event);
}

type Kopf = { id: string; welt: string; karte: Karte };
type Volle = Kante & { urteil: Urteil; anlass: string; fragen: string[] };

/** Every pair of the room that has any thread, with its strength. */
async function kanten(sql: Sql, event: string): Promise<{ guests: Kopf[]; edges: Volle[] }> {
  const [rows, proof] = await Promise.all([
    sql`SELECT g.id, g.welt, g.karte, g.answers FROM e23_treffen_gaeste g WHERE g.event=${event} AND g.consent_at IS NOT NULL ORDER BY g.id`,
    sql`SELECT a, b, stimmen, probe FROM e23_treffen_belege WHERE event=${event}`,
  ]);
  const guests = (rows as { id: string; welt: string; karte: unknown; answers: unknown }[])
    .map((row) => ({ id: row.id, welt: row.welt, karte: karte(row.karte), wrote: antworten(row.answers).length > 0 }))
    .filter((guest) => guest.wrote || !karteLeer(guest.karte));
  const known = new Map((proof as { a: string; b: string; stimmen: Abgegeben[]; probe: Werte | null }[]).map((row) => [`${row.a}:${row.b}`, row]));
  const rare = seltenheit(guests.map((guest) => guest.karte));
  const edges: Volle[] = [];
  for (let i = 0; i < guests.length; i++)
    for (let j = i + 1; j < guests.length; j++) {
      const [a, b] = [guests[i]!, guests[j]!];
      const row = known.get(`${a.id}:${b.id}`);
      const reasons = brettGruende(a.karte, b.karte, rare);
      const board = brettWerte(reasons);
      if (!row && !reasons.length) continue;
      const urteil = urteile(a, b, sichtbar(board, row?.probe ?? null), zusammen(board, row?.stimmen ?? [], row?.probe ?? null));
      if (urteil.staerke > 0) edges.push({ a: a.id, b: b.id, staerke: urteil.staerke, urteil, anlass: brettAnlass(reasons), fragen: brettFragen(reasons) });
    }
  return { guests, edges };
}

/** What the hosts decided stays: taken over, made by hand, drawn by chance, or refused by a guest. */
async function auswahlFuer(sql: Sql, event: string, regler: Regler) {
  const { guests, edges } = await kanten(sql, event);
  const links = (await sql`SELECT a, b, source, approved, declined FROM e23_treffen_verbindungen WHERE event=${event}`) as { a: string; b: string; source: string; approved: boolean; declined: boolean }[];
  const kept = links.filter((link) => link.source !== "ki" || link.approved || link.declined);
  const load = new Map<string, number>();
  for (const link of kept) if (link.source === "ki" && !link.declined) for (const id of [link.a, link.b]) load.set(id, (load.get(id) ?? 0) + 1);
  const taken = new Set(kept.map((link) => `${link.a}:${link.b}`));
  const chosen = waehle(edges.filter((edge) => !taken.has(`${edge.a}:${edge.b}`)), regler.pro, regler.mindest, load);
  const served = new Set([...chosen.flatMap((edge) => [edge.a, edge.b]), ...load.keys()]);
  return { chosen, dabei: guests.length, ohne: guests.filter((guest) => !served.has(guest.id)).map((guest) => guest.id) };
}

export type Vorschau = { /** Guests who filled in anything. */ dabei: number; paare: number; /** Those of them who would get nobody. */ ohne: string[] };

/** What other settings would give. Changes nothing. */
export async function vorschau(sql: Sql, event: string, regler: Regler): Promise<Vorschau> {
  const { chosen, dabei, ohne } = await auswahlFuer(sql, event, regler);
  return { dabei, paare: chosen.length, ohne };
}

/** Chooses the connections with the event's settings. Suggestions the hosts have not taken over yet are replaced. */
export async function bilde(sql: Sql, event: string) {
  const [setting] = (await sql`SELECT pro_gast, schwelle, ki FROM e23_treffen WHERE id=${event}`) as { pro_gast: number; schwelle: number; ki: string }[];
  if (!setting) return 0;
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event} AND kind='frage'`;
  await sql`DELETE FROM e23_treffen_verbindungen WHERE event=${event} AND source='ki' AND NOT approved AND NOT declined`;
  const { chosen } = await auswahlFuer(sql, event, { pro: setting.pro_gast, mindest: setting.schwelle });
  for (const edge of chosen) {
    const id = randomUUID();
    const { werte } = edge.urteil;
    const made = (await sql`INSERT INTO e23_treffen_verbindungen (id, event, a, b, source, kind, strength, werte, anlass, question, fragen, approved) VALUES (${id}, ${event}, ${edge.a}, ${edge.b}, 'ki', ${hauptfaden(werte)}, ${edge.staerke}, ${JSON.stringify(werte)}::jsonb, ${edge.anlass}, ${edge.fragen[0] ?? ""}, ${JSON.stringify(edge.fragen)}::jsonb, false) ON CONFLICT (a, b) DO NOTHING RETURNING id`) as unknown[];
    if (made.length && setting.ki !== "aus") await list(sql, event, "frage", id);
  }
  return chosen.length;
}

/** The hosts want other questions for one connection. Until they have read them it is a suggestion again. False when it is not one of this event's. */
export async function schreibe(sql: Sql, event: string, link: string) {
  const found = (await sql`UPDATE e23_treffen_verbindungen SET approved=false WHERE id=${link} AND event=${event} AND source='ki' AND NOT declined RETURNING id`) as unknown[];
  if (!found.length) return false;
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event} AND kind='frage' AND subject=${link}`;
  await list(sql, event, "frage", link);
  return true;
}

/* ---------- The computer that does the reading ---------- */

/** It asks for work every second or two; silent for longer than this, it is away. */
const WACH_SEKUNDEN = 20;

export async function zuletztDa(sql: Sql) {
  const [row] = (await sql`SELECT seen_at FROM e23_treffen_puls WHERE id=1`) as { seen_at: string | Date }[];
  return row ? new Date(row.seen_at) : null;
}
export const wach = (seen: Date | null, now = Date.now()) => seen !== null && now - seen.getTime() < WACH_SEKUNDEN * 1000;

export type Auftrag = { job: string; kind: Art; system: string; user: string; /** Whether the model should think before it answers. */ denken: boolean; waiting: number };

/** The next task with everything the model needs, or null when there is none. */
export async function nimm(sql: Sql, now = new Date(), nurLive = false): Promise<Auftrag | null> {
  await sql`INSERT INTO e23_treffen_puls (id, seen_at) VALUES (1, ${now.toISOString()}) ON CONFLICT (id) DO UPDATE SET seen_at=EXCLUDED.seen_at`;
  const stale = new Date(now.getTime() - LEASE_MINUTES * 60_000).toISOString();
  // Bounded, so rows that can no longer be served cannot keep this busy.
  for (let round = 0; round < 500; round++) {
    // Someone may be waiting in front of a phone, so that comes first; then what the hosts are looking at.
    const [row] = (await sql`UPDATE e23_treffen_auftraege SET state='laeuft', leased_at=${now.toISOString()} WHERE id=(
        SELECT j.id FROM e23_treffen_auftraege j JOIN e23_treffen t ON t.id=j.event
        WHERE t.ki='lokal' AND (j.kind='live' OR NOT ${nurLive}) AND (j.state='offen' OR (j.state='laeuft' AND j.leased_at < ${stale}))
        ORDER BY CASE j.kind WHEN 'live' THEN 0 WHEN 'frage' THEN 1 WHEN 'satz' THEN 1 ELSE 2 END, j.created_at, j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED)
      RETURNING id, event, kind, subject, payload`) as Row[];
    if (!row) return null;
    const task = await aufgabe(sql, row);
    if (!task) {
      // Nothing to read any more: answers withdrawn, guest or connection gone, nothing released.
      await done(sql, row.id);
      await weiter(sql, row.event);
      continue;
    }
    const [left] = (await sql`SELECT count(*)::int AS n FROM e23_treffen_auftraege j JOIN e23_treffen t ON t.id=j.event WHERE t.ki='lokal' AND j.state='offen'`) as { n: number }[];
    // The side-by-side look and the writing get better with thought; a ballot does not, and a waiting guest has no time.
    return { job: row.id, kind: row.kind, ...task, denken: row.kind === "frage" || row.kind === "satz", waiting: left?.n ?? 0 };
  }
  return null;
}

const done = (sql: Sql, id: string) => sql`UPDATE e23_treffen_auftraege SET state='fertig', leased_at=NULL WHERE id=${id}`;

async function saetzeVon(sql: Sql, ids: string[]) {
  const rows = (await sql`SELECT id, answers FROM e23_treffen_gaeste WHERE id = ANY(${ids}::uuid[]) AND consent_at IS NOT NULL`) as { id: string; answers: unknown }[];
  return new Map(rows.map((row) => [row.id, antworten(row.answers)]));
}

type Stimmzettel = { gast: string; raum: string[] };
type Live = { art: "kost"; gast: string } | { art: "scan"; von: string; zu: string };

async function aufgabe(sql: Sql, row: Row): Promise<{ system: string; user: string } | null> {
  if (row.kind === "stimme") {
    const { gast, raum } = row.payload as Stimmzettel;
    const answers = await saetzeVon(sql, raum);
    if (!answers.get(gast)?.length) return null;
    // Whoever took everything back in the meantime keeps their number but says nothing.
    return stimmAuftrag(raum.map((id) => answers.get(id) ?? []), raum.indexOf(gast));
  }
  if (row.kind === "live") {
    const task = row.payload as Live;
    if (task.art === "kost") return kostAuftrag((await saetzeVon(sql, [task.gast])).get(task.gast) ?? []);
    const both = await saetzeVon(sql, [task.von, task.zu]);
    return scanAuftrag(both.get(task.von) ?? [], both.get(task.zu) ?? []);
  }
  const pair = await paarVon(sql, row);
  if (!pair) return null;
  if (row.kind === "satz") return vorstellAuftrag(pair.a, pair.b);
  return row.kind === "probe" ? (pair.a.length && pair.b.length ? probeAuftrag(pair.a, pair.b) : null) : begegnungAuftrag(pair.a, pair.b);
}

async function paarVon(sql: Sql, row: Row): Promise<{ a: Antwort[]; b: Antwort[] } | null> {
  const [found] = (row.kind === "probe" ? await sql`SELECT a, b FROM e23_treffen_belege WHERE id=${row.subject}` : await sql`SELECT a, b FROM e23_treffen_verbindungen WHERE id=${row.subject}`) as { a: string; b: string }[];
  if (!found) return null;
  const answers = await saetzeVon(sql, [found.a, found.b]);
  return { a: answers.get(found.a) ?? [], b: answers.get(found.b) ?? [] };
}

/**
 * Takes the model's answer for a task. Throws `Ungueltig` when it cannot be
 * used, so the model can be asked once more. Returns false for a task that
 * is not out (delivered twice, or asked for anew in between).
 */
export async function liefere(sql: Sql, job: string, text: string) {
  const [row] = (await sql`SELECT id, event, kind, subject, payload, leased_at FROM e23_treffen_auftraege WHERE id=${job} AND state='laeuft'`) as Row[];
  if (!row) return false;
  if (row.kind === "stimme") {
    const { gast, raum } = row.payload as Stimmzettel;
    const votes = leseStimmen(text, raum.length, raum.indexOf(gast));
    // Someone who changed their sentences while the model was reading is read again; this vote is about the old ones.
    const same = new Set(((await sql`SELECT id FROM e23_treffen_gaeste WHERE id = ANY(${raum}::uuid[]) AND consent_at IS NOT NULL AND COALESCE(geaendert_at, consent_at) < ${new Date(row.leased_at!).toISOString()}`) as { id: string }[]).map(({ id }) => id));
    if (same.has(gast)) {
      for (const vote of votes) {
        const other = raum[vote.nr]!;
        if (!same.has(other)) continue;
        const [a, b] = [gast, other].sort() as [string, string];
        const cast = JSON.stringify([[gast === a ? "a" : "b", vote.faden, vote.s]]);
        await sql`INSERT INTO e23_treffen_belege (id, event, a, b, stimmen) VALUES (${randomUUID()}, ${row.event}, ${a}, ${b}, ${cast}::jsonb) ON CONFLICT (a, b) DO UPDATE SET stimmen = e23_treffen_belege.stimmen || EXCLUDED.stimmen`;
      }
      await sql`UPDATE e23_treffen_gaeste SET gelesen_at=now() WHERE id=${gast}`;
    }
  } else if (row.kind === "probe") {
    await sql`UPDATE e23_treffen_belege SET probe=${JSON.stringify(leseProbe(text))}::jsonb WHERE id=${row.subject}`;
  } else if (row.kind === "live") {
    await sql`UPDATE e23_treffen_auftraege SET result=${JSON.stringify([leseFrage(text)])}::jsonb WHERE id=${row.id}`;
  } else if (row.kind === "satz") {
    await sql`UPDATE e23_treffen_verbindungen SET vorstellung=${leseVorstellung(text)} WHERE id=${row.subject} AND source='ki' AND approved AND NOT declined`;
  } else {
    const { anlass, fragen } = leseBegegnung(text);
    const pair = await paarVon(sql, row);
    // A reason needs two sides. Where one released nothing, what the board says stays.
    const both = pair && [pair.a, pair.b].every((answers) => answers.some((entry) => entry.share));
    await sql`UPDATE e23_treffen_verbindungen SET anlass=CASE WHEN ${both ? anlass : ""} = '' THEN anlass ELSE ${both ? anlass : ""} END, question=${fragen[0]!}, fragen=${JSON.stringify(fragen)}::jsonb, fassung=fassung+1 WHERE id=${row.subject} AND NOT approved AND NOT declined`;
  }
  await done(sql, row.id);
  await weiter(sql, row.event);
  return true;
}

/** A task could not be done. It is tried again, at most TRIES times in all; then the evening goes on without it. */
export async function scheitere(sql: Sql, job: string) {
  const rows = (await sql`UPDATE e23_treffen_auftraege SET tries=tries+1, leased_at=NULL, state=CASE WHEN tries+1 >= ${TRIES} THEN 'fehler' ELSE 'offen' END WHERE id=${job} AND state='laeuft' RETURNING event`) as { event: string }[];
  if (rows[0]) await weiter(sql, rows[0].event);
  return rows.length > 0;
}

/**
 * One question while someone waits for it, or null when the computer is
 * away or too slow. Nothing of it is kept here.
 */
export async function live(sql: Sql, event: string, payload: Live, warten = 9000): Promise<string | null> {
  if (!wach(await zuletztDa(sql))) return null;
  const subject = randomUUID();
  await list(sql, event, "live", subject, payload);
  let question: string | null = null;
  for (const end = Date.now() + warten; Date.now() < end; ) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const [row] = (await sql`SELECT state, result FROM e23_treffen_auftraege WHERE subject=${subject} AND kind='live'`) as { state: string; result: unknown }[];
    if (!row || row.state === "fertig" || row.state === "fehler") {
      question = Array.isArray(row?.result) && typeof row.result[0] === "string" ? row.result[0] : null;
      break;
    }
  }
  await sql`DELETE FROM e23_treffen_auftraege WHERE subject=${subject} AND kind='live'`;
  return question;
}

/* ---------- How far it is ---------- */

type Zahl = { open: number; done: number; failed: number };
export type Stand = { phase: "" | "stimme" | "sichten" | "probe" | "fertig"; stimmen: Zahl; proben: Zahl; fragen: Zahl; /** Guests who filled in or changed something since the last search. */ neu: number; /** Links whose questions are being written right now. */ schreibt: string[]; /** Whether the computer that reads is there. */ wach: boolean; gesehen: string | null };

export async function stand(sql: Sql, event: string): Promise<Stand> {
  // Should a restart have come between the last answer and the next step, whoever looks sets it going again.
  await weiter(sql, event);
  const [rows, busy, news, [phase], seen] = await Promise.all([
    sql`SELECT kind, state, count(*)::int AS n FROM e23_treffen_auftraege WHERE event=${event} GROUP BY kind, state` as PromiseLike<{ kind: string; state: string; n: number }[]>,
    sql`SELECT subject FROM e23_treffen_auftraege WHERE event=${event} AND kind='frage' AND state IN ('offen','laeuft')` as PromiseLike<{ subject: string }[]>,
    sql`SELECT count(*)::int AS n FROM e23_treffen_gaeste g JOIN e23_treffen t ON t.id=g.event WHERE g.event=${event} AND g.consent_at IS NOT NULL AND (t.gefunden_at IS NULL OR g.geaendert_at > t.gefunden_at)` as PromiseLike<{ n: number }[]>,
    sql`SELECT phase FROM e23_treffen WHERE id=${event}` as PromiseLike<{ phase: Stand["phase"] }[]>,
    zuletztDa(sql),
  ]);
  const of = (kind: Art): Zahl => {
    const count = (...states: string[]) => rows.filter((row) => row.kind === kind && states.includes(row.state)).reduce((sum, row) => sum + row.n, 0);
    return { open: count("offen", "laeuft"), done: count("fertig"), failed: count("fehler") };
  };
  return { phase: phase?.phase ?? "", stimmen: of("stimme"), proben: of("probe"), fragen: of("frage"), neu: news[0]?.n ?? 0, schreibt: busy.map((row) => row.subject), wach: wach(seen), gesehen: seen?.toISOString() ?? null };
}

export { Ungueltig };
