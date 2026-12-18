import { randomBytes, randomUUID } from "node:crypto";
import { antworten, type Antwort } from "./treffen-fragen.ts";

/**
 * Events with guests who scan each other's name tags. Every function takes
 * the database as its first argument, so the same statements run against
 * the real database and against the one in the tests.
 *
 * Kept apart from the Weihnachtsfeier tables: deleting an event removes its
 * guests, their answers and every scan with it.
 */
export type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => PromiseLike<unknown>;

/** Enough for a large reception; also the ceiling against runaway lists. */
export const GUEST_LIMIT = 400;
/** Nobody scans more people than this in an evening; caps what one link can cost. */
export const SCAN_LIMIT = 300;

/**
 * How much AI an event uses. "aus": none, guests are asked nothing.
 * "lokal": the questionnaires are read on the hosts' own computer before
 * the event (worker/). "extern": a question is written by a cloud service
 * at the moment of a scan.
 */
export const KI_MODI = ["aus", "lokal", "extern"] as const;
export type KiModus = (typeof KI_MODI)[number];

export type Treffen = {
  id: string;
  name: string;
  day: string;
  ki: KiModus;
  /** The secret in the hosts' link (/v/<key>): opens this one event without the site password. */
  host_key: string;
  /** The hosts' two sliders for suggestions from the questionnaires: connections per guest, and the weakest score (0 to 100) that still counts. */
  pro_gast: number;
  schwelle: number;
  /** When the event is over; everything is deleted FRIST_STUNDEN later. Null: nothing is deleted by itself. */
  ends_at: string | Date | null;
  guests: number;
  answered: number;
  checked_in: number;
  scans: number;
  rated: number;
  good: number;
};

/** What the hosts see of a guest: never the answers themselves. */
export type GastZeile = {
  id: string;
  name: string;
  /** Where the guest comes from, as the hosts name it: a trade, a department, a city. Empty if they named none. */
  welt: string;
  token: string;
  tag: string;
  answered: boolean;
  checked_in: boolean;
};

export type Gast = {
  id: string;
  event: string;
  event_name: string;
  name: string;
  answers: Antwort[];
  profile: string;
  consented: boolean;
  ki: KiModus;
};

export type Scan = { id: string; question: string; source: "ki" | "pool"; rating: number | null };

export async function schema(sql: Sql) {
  await sql`CREATE TABLE IF NOT EXISTS e23_treffen (id uuid PRIMARY KEY, name varchar(120) NOT NULL, day varchar(40) NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now())`;
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS ends_at timestamptz`;
  // token: the guest's own secret link. tag: printed on the name tag for everyone to scan.
  await sql`CREATE TABLE IF NOT EXISTS e23_treffen_gaeste (id uuid PRIMARY KEY, event uuid NOT NULL REFERENCES e23_treffen(id) ON DELETE CASCADE, name varchar(80) NOT NULL, token text NOT NULL UNIQUE, tag text NOT NULL UNIQUE, answers jsonb NOT NULL DEFAULT '[]', profile varchar(300) NOT NULL DEFAULT '', consent_at timestamptz, checked_in_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`;
  await sql`CREATE INDEX IF NOT EXISTS e23_treffen_gaeste_event ON e23_treffen_gaeste(event)`;
  await sql`CREATE TABLE IF NOT EXISTS e23_treffen_scans (id uuid PRIMARY KEY, event uuid NOT NULL REFERENCES e23_treffen(id) ON DELETE CASCADE, scanner uuid NOT NULL REFERENCES e23_treffen_gaeste(id) ON DELETE CASCADE, scanned uuid NOT NULL REFERENCES e23_treffen_gaeste(id) ON DELETE CASCADE, question text NOT NULL, source text NOT NULL CHECK(source IN ('ki','pool')), rating smallint CHECK(rating BETWEEN 1 AND 3), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(scanner, scanned))`;
  // Who the hosts suggest should meet. a < b, so a pair exists once whichever way round it was entered.
  await sql`CREATE TABLE IF NOT EXISTS e23_treffen_verbindungen (id uuid PRIMARY KEY, event uuid NOT NULL REFERENCES e23_treffen(id) ON DELETE CASCADE, a uuid NOT NULL REFERENCES e23_treffen_gaeste(id) ON DELETE CASCADE, b uuid NOT NULL REFERENCES e23_treffen_gaeste(id) ON DELETE CASCADE, source varchar(8) NOT NULL DEFAULT 'hand', created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (a, b))`;
  await sql`ALTER TABLE e23_treffen_gaeste ADD COLUMN IF NOT EXISTS welt varchar(40) NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS hint varchar(200) NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS ki varchar(8) NOT NULL DEFAULT 'lokal'`;
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS host_key text UNIQUE`;
  for (const { id } of (await sql`SELECT id FROM e23_treffen WHERE host_key IS NULL`) as { id: string }[])
    await sql`UPDATE e23_treffen SET host_key=${randomBytes(24).toString("base64url")} WHERE id=${id} AND host_key IS NULL`;
  // Suggestions read from the questionnaires: the question for the pair, why they fit, and whether the hosts took them over.
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS question text NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS kind varchar(12) NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS strength smallint NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS approved boolean NOT NULL DEFAULT true`;
  // Work for the computer that reads the questionnaires (lib/treffen-auftrag.ts). Holds ids and results, never answers.
  await sql`CREATE TABLE IF NOT EXISTS e23_treffen_auftraege (id uuid PRIMARY KEY, event uuid NOT NULL REFERENCES e23_treffen(id) ON DELETE CASCADE, kind varchar(8) NOT NULL, subject uuid NOT NULL, state varchar(8) NOT NULL DEFAULT 'offen' CHECK(state IN ('offen','laeuft','fertig','fehler')), tries smallint NOT NULL DEFAULT 0, leased_at timestamptz, payload jsonb NOT NULL DEFAULT '[]', result jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(event, kind, subject))`;
  // The first version of this table only allowed two kinds of work.
  await sql`ALTER TABLE e23_treffen_auftraege DROP CONSTRAINT IF EXISTS e23_treffen_auftraege_kind_check`;
  // What the reading noted about a guest (lib/treffen-wahl.ts); null until read, and again when the answers change.
  await sql`ALTER TABLE e23_treffen_gaeste ADD COLUMN IF NOT EXISTS profil jsonb`;
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS pro_gast smallint NOT NULL DEFAULT 3`;
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS schwelle smallint NOT NULL DEFAULT 40`;
  // anlass: what connects the two, from released answers only. fragen: the alternatives written for them. declined: a guest said no.
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS anlass varchar(200) NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS fragen jsonb NOT NULL DEFAULT '[]'`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS declined boolean NOT NULL DEFAULT false`;
  // Keywords of this event's guests that mean the same (lib/treffen-wahl.ts). Null until compared, and again when a read guest changes.
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS themen jsonb`;
}

/**
 * Asks for the event's keywords to be compared anew. What was found before
 * goes at once when `forget` is set: it may hold words of a guest who has
 * just taken theirs back.
 */
export async function themenNeu(sql: Sql, event: string, forget = false) {
  if (forget) await sql`UPDATE e23_treffen SET themen=NULL WHERE id=${event}`;
  await sql`INSERT INTO e23_treffen_auftraege (id, event, kind, subject) VALUES (${randomUUID()}, ${event}, 'themen', ${event})
    ON CONFLICT (event, kind, subject) DO UPDATE SET state='offen', tries=0, leased_at=NULL, payload='[]'::jsonb, result='[]'::jsonb`;
}

export async function listTreffen(sql: Sql) {
  return (await sql`SELECT t.id, t.name, t.day, t.ends_at, t.ki, t.host_key, t.pro_gast, t.schwelle,
    (SELECT count(*)::int FROM e23_treffen_gaeste g WHERE g.event=t.id) AS guests,
    (SELECT count(*)::int FROM e23_treffen_gaeste g WHERE g.event=t.id AND g.consent_at IS NOT NULL) AS answered,
    (SELECT count(*)::int FROM e23_treffen_gaeste g WHERE g.event=t.id AND g.checked_in_at IS NOT NULL) AS checked_in,
    (SELECT count(*)::int FROM e23_treffen_scans s WHERE s.event=t.id) AS scans,
    (SELECT count(*)::int FROM e23_treffen_scans s WHERE s.event=t.id AND s.rating IS NOT NULL) AS rated,
    (SELECT count(*)::int FROM e23_treffen_scans s WHERE s.event=t.id AND s.rating=3) AS good
    FROM e23_treffen t ORDER BY t.created_at DESC`) as Treffen[];
}

export async function createTreffen(sql: Sql, name: string, day: string, end: string | null = null) {
  const id = randomUUID();
  await sql`INSERT INTO e23_treffen (id, name, day, ends_at, host_key) VALUES (${id}, ${name}, ${day}, ${end}, ${randomBytes(24).toString("base64url")})`;
  return id;
}

/** The event a hosts' link opens; null for a key nobody was given. */
export async function treffenByKey(sql: Sql, key: string) {
  const [row] = (await sql`SELECT id FROM e23_treffen WHERE host_key=${key}`) as { id: string }[];
  return row?.id ?? null;
}

/** Turning the AI off also throws away what it has suggested so far, and the answers it would have read. */
export async function setKi(sql: Sql, event: string, ki: KiModus) {
  await sql`UPDATE e23_treffen SET ki=${ki} WHERE id=${event}`;
  if (ki === "lokal") return;
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event}`;
  if (ki !== "aus") return;
  // Without AI the answers have no purpose left, so they are not kept.
  await sql`DELETE FROM e23_treffen_verbindungen WHERE event=${event} AND source='ki'`;
  await sql`DELETE FROM e23_treffen_scans WHERE event=${event} AND source='ki'`;
  await sql`UPDATE e23_treffen SET themen=NULL WHERE id=${event}`;
  await sql`UPDATE e23_treffen_gaeste SET answers='[]'::jsonb, profile='', profil=NULL, consent_at=NULL WHERE event=${event}`;
}

export async function setRegler(sql: Sql, event: string, pro: number, schwelle: number) {
  await sql`UPDATE e23_treffen SET pro_gast=${pro}, schwelle=${schwelle} WHERE id=${event}`;
}

export async function setEnde(sql: Sql, event: string, end: string | null) {
  await sql`UPDATE e23_treffen SET ends_at=${end} WHERE id=${event}`;
}

/** Guests are promised that everything is gone this long after the event. */
export const FRIST_STUNDEN = 24;

/** Deletes every event that ended more than FRIST_STUNDEN ago, with guests, answers, connections and scans. */
export async function purgeAbgelaufen(sql: Sql, now = new Date()) {
  const before = new Date(now.getTime() - FRIST_STUNDEN * 3_600_000).toISOString();
  return ((await sql`DELETE FROM e23_treffen WHERE ends_at IS NOT NULL AND ends_at < ${before} RETURNING id`) as unknown[]).length;
}

/** Removes the event with all guests, answers and scans. */
export async function deleteTreffen(sql: Sql, id: string) {
  await sql`DELETE FROM e23_treffen WHERE id=${id}`;
}

/** Adds the names that fit under the limit and says how many were added. */
export async function addGaeste(sql: Sql, event: string, names: string[]) {
  const [found] = (await sql`SELECT (SELECT count(*)::int FROM e23_treffen WHERE id=${event}) AS events, (SELECT count(*)::int FROM e23_treffen_gaeste WHERE event=${event}) AS guests`) as {
    events: number;
    guests: number;
  }[];
  if (!found?.events) return 0;
  const room = names.slice(0, Math.max(0, GUEST_LIMIT - found.guests));
  for (const line of room) {
    // "Name; Welt", or the two columns of a spreadsheet pasted in.
    const [name = "", welt = ""] = line.split(/[;\t]/).map((part) => part.trim());
    if (!name) continue;
    await sql`INSERT INTO e23_treffen_gaeste (id, event, name, welt, token, tag) VALUES (${randomUUID()}, ${event}, ${name.slice(0, 80)}, ${welt.slice(0, 40)}, ${randomBytes(16).toString("base64url")}, ${randomBytes(6).toString("base64url")})`;
  }
  return room.length;
}

// The event is part of every change below: a hosts' link may only touch its own event.
export async function setWelt(sql: Sql, event: string, id: string, welt: string) {
  await sql`UPDATE e23_treffen_gaeste SET welt=${welt} WHERE id=${id} AND event=${event}`;
}

export async function removeGast(sql: Sql, event: string, id: string) {
  const gone = (await sql`DELETE FROM e23_treffen_gaeste WHERE id=${id} AND event=${event} RETURNING profil IS NOT NULL AS read`) as { read: boolean }[];
  if (gone[0]?.read) await themenNeu(sql, event, true);
}

export async function listGaeste(sql: Sql, event: string) {
  return (await sql`SELECT id, name, welt, token, tag, consent_at IS NOT NULL AS answered, checked_in_at IS NOT NULL AS checked_in FROM e23_treffen_gaeste WHERE event=${event} ORDER BY lower(name)`) as GastZeile[];
}

type Row = {
  id: string;
  event: string;
  event_name: string;
  name: string;
  answers: unknown;
  profile: string;
  consented: boolean;
};
const gast = (row: (Row & { ki: KiModus }) | undefined): Gast | null => (row ? { ...row, answers: antworten(row.answers) } : null);

/** The guest behind a personal link. */
export async function gastByToken(sql: Sql, token: string) {
  const [row] = (await sql`SELECT g.id, g.event, t.name AS event_name, g.name, g.answers, g.profile, g.consent_at IS NOT NULL AS consented, t.ki FROM e23_treffen_gaeste g JOIN e23_treffen t ON t.id=g.event WHERE g.token=${token}`) as (Row & { ki: KiModus })[];
  return gast(row);
}

/** The guest behind the code printed on a name tag. */
export async function gastByTag(sql: Sql, tag: string) {
  const [row] = (await sql`SELECT g.id, g.event, t.name AS event_name, g.name, g.answers, g.profile, g.consent_at IS NOT NULL AS consented, t.ki FROM e23_treffen_gaeste g JOIN e23_treffen t ON t.id=g.event WHERE g.tag=${tag}`) as (Row & { ki: KiModus })[];
  return gast(row);
}

/** Saving the form is the consent; the time is kept as proof. */
export async function saveAntworten(sql: Sql, token: string, answers: Antwort[], profile: string) {
  const [before] = (await sql`SELECT id, answers FROM e23_treffen_gaeste WHERE token=${token}`) as { id: string; answers: unknown }[];
  if (!before) return false;
  await sql`UPDATE e23_treffen_gaeste SET answers=${JSON.stringify(answers)}::jsonb, profile=${profile}, consent_at=now() WHERE id=${before.id}`;
  // Changed answers: what was read from the old ones no longer holds, least of all a question built on something since taken back.
  if (JSON.stringify(antworten(before.answers)) !== JSON.stringify(antworten(answers))) await forget(sql, before.id);
  return true;
}

/** Drops everything derived from a guest's answers: the notes, the suggestions, the questions. */
async function forget(sql: Sql, id: string) {
  const read = (await sql`UPDATE e23_treffen_gaeste SET profil=NULL WHERE id=${id} AND profil IS NOT NULL RETURNING event`) as { event: string }[];
  if (read[0]) await themenNeu(sql, read[0].event, true);
  await sql`DELETE FROM e23_treffen_scans WHERE source='ki' AND (scanner=${id} OR scanned=${id})`;
  await sql`DELETE FROM e23_treffen_verbindungen WHERE source='ki' AND (a=${id} OR b=${id})`;
  await sql`DELETE FROM e23_treffen_auftraege WHERE subject=${id}`;
}

/** Withdrawal: answers, profile and consent go; questions written from them go too. */
export async function clearAntworten(sql: Sql, token: string) {
  const rows = (await sql`UPDATE e23_treffen_gaeste SET answers='[]'::jsonb, profile='', consent_at=NULL WHERE token=${token} RETURNING id`) as { id: string }[];
  const id = rows[0]?.id;
  if (!id) return false;
  await forget(sql, id);
  return true;
}

export async function checkIn(sql: Sql, id: string) {
  await sql`UPDATE e23_treffen_gaeste SET checked_in_at=COALESCE(checked_in_at, now()) WHERE id=${id}`;
}

export async function findScan(sql: Sql, scanner: string, scanned: string) {
  const [row] = (await sql`SELECT id, question, source, rating FROM e23_treffen_scans WHERE scanner=${scanner} AND scanned=${scanned}`) as Scan[];
  return row ?? null;
}

export async function countScans(sql: Sql, scanner: string) {
  const [row] = (await sql`SELECT count(*)::int AS n FROM e23_treffen_scans WHERE scanner=${scanner}`) as { n: number }[];
  return row?.n ?? 0;
}

/** Two phones asking at once: the first question stays. */
export async function saveScan(sql: Sql, scan: { event: string; scanner: string; scanned: string; question: string; source: "ki" | "pool" }) {
  await sql`INSERT INTO e23_treffen_scans (id, event, scanner, scanned, question, source) VALUES (${randomUUID()}, ${scan.event}, ${scan.scanner}, ${scan.scanned}, ${scan.question}, ${scan.source}) ON CONFLICT (scanner, scanned) DO NOTHING`;
  return (await findScan(sql, scan.scanner, scan.scanned))!;
}

/** Only the guest who scanned may rate that scan. */
export async function rateScan(sql: Sql, id: string, scanner: string, rating: number) {
  const rows = (await sql`UPDATE e23_treffen_scans SET rating=${rating} WHERE id=${id} AND scanner=${scanner} RETURNING id`) as unknown[];
  return rows.length > 0;
}

export type Verbindung = {
  id: string;
  a: string;
  b: string;
  /** "ki": read from the questionnaires on the hosts' own computer. */
  source: "hand" | "zufall" | "ki";
  /** What the two could start from, in the hosts' words. Shown on the big screen, so never from a guest's answers. */
  hint: string;
  /** For "ki": why the two fit (see ARTEN in treffen-wahl) and how strongly, 0 to 100. */
  kind: string;
  strength: number;
  /** A suggestion from the questionnaires counts only once the hosts have taken it over. */
  approved: boolean;
  /** One of the two guests said no; kept so that it is not suggested again. */
  declined: boolean;
  /** What connects the two, from released answers only. For the hosts and the two guests, not for the big screen. */
  anlass: string;
  /** The question the two get at a scan, written from released answers; the hosts may change it. */
  question: string;
  /** The alternatives it was chosen from. */
  fragen: string[];
};
/** How many suggested meetings every guest should have, unless the hosts say otherwise. */
export const PRO_GAST = 3;

export async function listVerbindungen(sql: Sql, event: string) {
  return ((await sql`SELECT id, a, b, source, hint, kind, strength, approved, declined, anlass, question, fragen FROM e23_treffen_verbindungen WHERE event=${event} ORDER BY created_at, id`) as (Verbindung & { fragen: unknown })[]).map((link) => ({ ...link, fragen: Array.isArray(link.fragen) ? (link.fragen as unknown[]).filter((entry): entry is string => typeof entry === "string") : [] }) as Verbindung);
}

/** Suggest that two guests of the same event meet. Returns false if they are not two guests of this event. */
export async function addVerbindung(sql: Sql, event: string, one: string, other: string, source: Verbindung["source"] = "hand") {
  if (one === other) return false;
  const [a, b] = [one, other].sort() as [string, string];
  const found = (await sql`SELECT id FROM e23_treffen_gaeste WHERE event=${event} AND id IN (${a}, ${b})`) as unknown[];
  if (found.length !== 2) return false;
  await sql`INSERT INTO e23_treffen_verbindungen (id, event, a, b, source) VALUES (${randomUUID()}, ${event}, ${a}, ${b}, ${source}) ON CONFLICT (a, b) DO NOTHING`;
  return true;
}

export async function setHinweis(sql: Sql, event: string, id: string, hint: string) {
  await sql`UPDATE e23_treffen_verbindungen SET hint=${hint} WHERE id=${id} AND event=${event}`;
}

export async function removeVerbindung(sql: Sql, event: string, id: string) {
  await sql`DELETE FROM e23_treffen_verbindungen WHERE id=${id} AND event=${event}`;
}

/** The hosts take over one suggestion from the questionnaires, or all of them. */
export async function approveVerbindung(sql: Sql, event: string, id: string | null) {
  if (id) await sql`UPDATE e23_treffen_verbindungen SET approved=true WHERE event=${event} AND id=${id}`;
  else await sql`UPDATE e23_treffen_verbindungen SET approved=true WHERE event=${event} AND source='ki'`;
}

/** The question written for these two, if the hosts took their connection over. */
export async function pairQuestion(sql: Sql, one: string, other: string) {
  const [a, b] = [one, other].sort() as [string, string];
  const [row] = (await sql`SELECT question FROM e23_treffen_verbindungen WHERE a=${a} AND b=${b} AND approved AND NOT declined AND question <> ''`) as { question: string }[];
  return row?.question ?? "";
}

/** The hosts change the question for a pair, or write their own. */
export async function setFrage(sql: Sql, event: string, id: string, question: string) {
  await sql`UPDATE e23_treffen_verbindungen SET question=${question} WHERE id=${id} AND event=${event}`;
}

export type Vorschlag = { id: string; name: string; welt: string; anlass: string; hint: string; done: boolean };

/** What a guest is offered: who a conversation is suggested with and, where released, why. Offers, not orders. */
export async function vorschlaege(sql: Sql, guest: string) {
  return (await sql`SELECT v.id, g.name, g.welt, v.anlass, v.hint,
    EXISTS (SELECT 1 FROM e23_treffen_scans s WHERE (s.scanner=v.a AND s.scanned=v.b) OR (s.scanner=v.b AND s.scanned=v.a)) AS done
    FROM e23_treffen_verbindungen v JOIN e23_treffen_gaeste g ON g.id = CASE WHEN v.a=${guest} THEN v.b ELSE v.a END
    WHERE (v.a=${guest} OR v.b=${guest}) AND v.approved AND NOT v.declined ORDER BY v.strength DESC, v.created_at`) as Vorschlag[];
}

/** A guest takes a suggestion off their list. It disappears for both and from the big screen. */
export async function declineVerbindung(sql: Sql, guest: string, id: string) {
  const rows = (await sql`UPDATE e23_treffen_verbindungen SET declined=true WHERE id=${id} AND (a=${guest} OR b=${guest}) RETURNING id`) as unknown[];
  return rows.length > 0;
}

/** Takes back the suggestions drawn by chance; the ones the hosts made by hand stay. */
export async function clearZufall(sql: Sql, event: string) {
  await sql`DELETE FROM e23_treffen_verbindungen WHERE event=${event} AND source='zufall'`;
}

/**
 * Draws suggestions by chance until every guest has `each` of them, as far
 * as the numbers allow. What the hosts entered by hand counts and is kept.
 * `random` is a parameter so that tests get the same draw every time.
 */
export async function fillVerbindungen(sql: Sql, event: string, random: () => number = Math.random, each = PRO_GAST) {
  const rows = (await sql`SELECT id, welt FROM e23_treffen_gaeste WHERE event=${event}`) as { id: string; welt: string }[];
  const guests = rows.map((guest) => guest.id);
  const weltOf = new Map(rows.map((guest) => [guest.id, guest.welt]));
  const have = new Map(guests.map((id) => [id, new Set<string>()]));
  for (const link of await listVerbindungen(sql, event)) {
    have.get(link.a)?.add(link.b);
    have.get(link.b)?.add(link.a);
  }
  const want = Math.min(each, guests.length - 1);
  const drawn: [string, string][] = [];
  // Whoever has the fewest goes first and is paired with someone who also still needs one.
  for (let round = 0; round < guests.length * want; round++) {
    const open = guests.filter((id) => have.get(id)!.size < want).sort((x, y) => have.get(x)!.size - have.get(y)!.size);
    const first = open[0];
    if (!first) break;
    const free = (list: string[]) => list.filter((id) => id !== first && !have.get(first)!.has(id));
    // The interesting conversations cross from one world into another, so chance looks there first.
    const far = (list: string[]) => list.filter((id) => weltOf.get(id) !== weltOf.get(first));
    const pool = [far(free(open)), free(open), far(free(guests)), free(guests)].find((list) => list.length) ?? [];
    const other = pool[Math.floor(random() * pool.length)];
    if (!other) break;
    have.get(first)!.add(other);
    have.get(other)!.add(first);
    drawn.push([first, other]);
  }
  for (const [a, b] of drawn) await addVerbindung(sql, event, a, b, "zufall");
  return drawn.length;
}

/**
 * For the circle and the globe on the big screen: who is there, who should
 * meet whom, and which of these meetings have happened (a scan in either
 * direction). Two guests who scanned each other without a suggestion show
 * up as a meeting too.
 */
export async function listBegegnungen(sql: Sql, event: string) {
  const [guests, links, scans] = await Promise.all([
    sql`SELECT id, name, welt, checked_in_at IS NOT NULL AS present FROM e23_treffen_gaeste WHERE event=${event} ORDER BY lower(name)`,
    listVerbindungen(sql, event).then((all) => all.filter((link) => link.approved && !link.declined)),
    sql`SELECT scanner, scanned FROM e23_treffen_scans WHERE event=${event} ORDER BY created_at`,
  ]);
  const key = (a: string, b: string) => [a, b].sort().join(":");
  const met = new Set((scans as { scanner: string; scanned: string }[]).map((scan) => key(scan.scanner, scan.scanned)));
  const suggested = new Set(links.map((link) => key(link.a, link.b)));
  return {
    guests: guests as { id: string; name: string; welt: string; present: boolean }[],
    links: [
      ...links.map((link) => ({ id: link.id, guests: [link.a, link.b] as [string, string], done: met.has(key(link.a, link.b)), chance: link.source === "zufall", hint: link.hint })),
      ...[...met].filter((pair) => !suggested.has(pair)).map((pair) => ({ id: pair, guests: pair.split(":") as [string, string], done: true, chance: false, hint: "" })),
    ],
  };
}
