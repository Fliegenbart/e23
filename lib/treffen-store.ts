import { randomBytes, randomUUID } from "node:crypto";
import { antworten, bogenKeys, type Antwort } from "./treffen-fragen.ts";
import type { Werte } from "./treffen-faden.ts";
import { karte, karteLeer, leereKarte, type Karte } from "./treffen-karte.ts";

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
 * How much AI an event uses. "aus": none; guests tap topics on a board and
 * plain code compares them (lib/treffen-faden.ts). "lokal": guests may also
 * write a few sentences, read by a language model on the hosts' own
 * computer (worker/). Answers never go to an AI service; there is no
 * setting for it.
 */
export const KI_MODI = ["aus", "lokal"] as const;
export type KiModus = (typeof KI_MODI)[number];

export type Treffen = {
  id: string;
  name: string;
  day: string;
  ki: KiModus;
  /** The secret in the hosts' link (/v/<key>): opens this one event without the site password. */
  host_key: string;
  /** What the hosts chose for suggestions: connections per guest, and the weakest strength (0 to 100) that still counts. */
  pro_gast: number;
  schwelle: number;
  /** When the event is over; everything is deleted FRIST_STUNDEN later. Null: nothing is deleted by itself. */
  ends_at: string | Date | null;
  /** Who introduces guests to each other in person (treffen-vorstellen). Usually nobody is named. */
  gastgeber: string[];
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
  karte: Karte;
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
  // Work of earlier versions that nobody does any more, and the notes one of them kept about guests.
  await sql`DELETE FROM e23_treffen_auftraege WHERE kind NOT IN ('stimme','probe','frage','satz','live')`;
  await sql`ALTER TABLE e23_treffen_gaeste DROP COLUMN IF EXISTS profil`;
  // Answers no longer go to an AI service; events that did so are read on the hosts' own computer.
  await sql`UPDATE e23_treffen SET ki='lokal' WHERE ki NOT IN ('aus','lokal')`;
  // karte: what a guest tapped (lib/treffen-karte.ts). geaendert_at: when they last changed anything. gelesen_at: when the model last read them.
  await sql`ALTER TABLE e23_treffen_gaeste ADD COLUMN IF NOT EXISTS karte jsonb NOT NULL DEFAULT '{}'`;
  await sql`ALTER TABLE e23_treffen_gaeste ADD COLUMN IF NOT EXISTS geaendert_at timestamptz`;
  await sql`ALTER TABLE e23_treffen_gaeste ADD COLUMN IF NOT EXISTS gelesen_at timestamptz`;
  // How far the search for connections is (lib/treffen-auftrag.ts), and when it was last started.
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS phase varchar(8) NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS gefunden_at timestamptz`;
  // What the model found about two guests, in numbers only (lib/treffen-lesen.ts). a < b, as below.
  await sql`CREATE TABLE IF NOT EXISTS e23_treffen_belege (id uuid PRIMARY KEY, event uuid NOT NULL REFERENCES e23_treffen(id) ON DELETE CASCADE, a uuid NOT NULL REFERENCES e23_treffen_gaeste(id) ON DELETE CASCADE, b uuid NOT NULL REFERENCES e23_treffen_gaeste(id) ON DELETE CASCADE, stimmen jsonb NOT NULL DEFAULT '[]', probe jsonb, UNIQUE (a, b))`;
  await sql`CREATE INDEX IF NOT EXISTS e23_treffen_belege_event ON e23_treffen_belege(event)`;
  // When the computer that reads last asked for work. One row.
  await sql`CREATE TABLE IF NOT EXISTS e23_treffen_puls (id smallint PRIMARY KEY, seen_at timestamptz NOT NULL)`;
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS pro_gast smallint NOT NULL DEFAULT 3`;
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS schwelle smallint NOT NULL DEFAULT 50`;
  await sql`ALTER TABLE e23_treffen ALTER COLUMN schwelle SET DEFAULT 50`;
  // anlass: what connects the two, from released answers only. fragen: the alternatives written for them. declined: a guest said no.
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS anlass varchar(200) NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS fragen jsonb NOT NULL DEFAULT '[]'`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS declined boolean NOT NULL DEFAULT false`;
  // The value of every thread, so the hosts can see what holds a connection.
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS werte jsonb`;
  // verworfen: turned down by the hosts, not by a guest (then declined is set too). fassung: counts up with everything the model writes, so that hosts only ever release what they have seen.
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS verworfen boolean NOT NULL DEFAULT false`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS fassung integer NOT NULL DEFAULT 0`;
  // When a guest last got a taste of a question (app/api/treffen/kostprobe).
  await sql`ALTER TABLE e23_treffen_gaeste ADD COLUMN IF NOT EXISTS kost_at timestamptz`;
  // Optional introductions in person (lib/treffen-vorstellen.ts): the hosts' names, which of them has a pair, and whether it is done.
  await sql`ALTER TABLE e23_treffen ADD COLUMN IF NOT EXISTS gastgeber jsonb NOT NULL DEFAULT '[]'`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS vorsteller varchar(40) NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS vorgestellt boolean NOT NULL DEFAULT false`;
  // What the host can say, written from released answers only, with {A} or {B} for whoever is introduced.
  await sql`ALTER TABLE e23_treffen_verbindungen ADD COLUMN IF NOT EXISTS vorstellung text NOT NULL DEFAULT ''`;
}

export async function listTreffen(sql: Sql) {
  return (await sql`SELECT t.id, t.name, t.day, t.ends_at, t.gastgeber, t.ki, t.host_key, t.pro_gast, t.schwelle,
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

/** Without AI the sentences have no purpose, so they are not kept, and nothing written from them is. What was tapped stays. */
export async function setKi(sql: Sql, event: string, ki: KiModus) {
  await sql`UPDATE e23_treffen SET ki=${ki}, phase='' WHERE id=${event}`;
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event}`;
  if (ki !== "aus") return;
  await sql`DELETE FROM e23_treffen_belege WHERE event=${event}`;
  await leereAbgelehnte(sql, event);
  await sql`DELETE FROM e23_treffen_verbindungen WHERE event=${event} AND source='ki' AND NOT declined`;
  await sql`DELETE FROM e23_treffen_scans WHERE event=${event} AND source='ki'`;
  await sql`UPDATE e23_treffen_gaeste SET answers='[]'::jsonb, profile='', gelesen_at=NULL, consent_at=CASE WHEN karte='{}'::jsonb THEN NULL ELSE consent_at END WHERE event=${event}`;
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
  await sql`DELETE FROM e23_treffen_gaeste WHERE id=${id} AND event=${event}`;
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
  karte: unknown;
  consented: boolean;
};
const gast = (row: (Row & { ki: KiModus }) | undefined): Gast | null => (row ? { ...row, answers: antworten(row.answers), karte: karte(row.karte) } : null);

/** The guest behind a personal link. */
export async function gastByToken(sql: Sql, token: string) {
  const [row] = (await sql`SELECT g.id, g.event, t.name AS event_name, g.name, g.answers, g.karte, g.consent_at IS NOT NULL AS consented, t.ki FROM e23_treffen_gaeste g JOIN e23_treffen t ON t.id=g.event WHERE g.token=${token}`) as (Row & { ki: KiModus })[];
  return gast(row);
}

/** The guest behind the code printed on a name tag. */
export async function gastByTag(sql: Sql, tag: string) {
  const [row] = (await sql`SELECT g.id, g.event, t.name AS event_name, g.name, g.answers, g.karte, g.consent_at IS NOT NULL AS consented, t.ki FROM e23_treffen_gaeste g JOIN e23_treffen t ON t.id=g.event WHERE g.tag=${tag}`) as (Row & { ki: KiModus })[];
  return gast(row);
}

/** What a guest leaves as it is. Their page never gets a stored sentence back, so it can only say which ones stay. */
export type Behalten = { saetze: Pick<Antwort, "key" | "share">[]; takt: boolean };

/** Saving the form is the consent; the time is kept as proof. */
export async function saveAntworten(sql: Sql, token: string, answers: Antwort[], card: Karte = leereKarte(), behalten: Behalten = { saetze: [], takt: false }) {
  const [before] = (await sql`SELECT g.id, g.answers, g.karte, t.ki FROM e23_treffen_gaeste g JOIN e23_treffen t ON t.id=g.event WHERE g.token=${token}`) as { id: string; answers: unknown; karte: unknown; ki: string }[];
  if (!before) return false;
  const said = antworten(before.answers);
  const kept = behalten.saetze.flatMap(({ key, share }) => said.filter((entry) => entry.key === key && !answers.some((next) => next.key === key)).map((entry) => ({ ...entry, share })));
  // Without the model nobody would read the sentences, so they are not kept, whatever an old open page still sends.
  answers = before.ki === "aus" ? [] : [...answers, ...kept].sort((x, y) => bogenKeys.indexOf(x.key) - bogenKeys.indexOf(y.key));
  const old = karte(before.karte);
  const next = karte(behalten.takt ? { ...card, takt: old.takt } : card);
  const wrote = JSON.stringify(said) !== JSON.stringify(antworten(answers));
  const tapped = JSON.stringify(old) !== JSON.stringify(next);
  await sql`UPDATE e23_treffen_gaeste SET answers=${JSON.stringify(answers)}::jsonb, karte=${karteLeer(next) ? "{}" : JSON.stringify(next)}::jsonb, consent_at=now(), geaendert_at=CASE WHEN ${wrote || tapped} OR geaendert_at IS NULL THEN now() ELSE geaendert_at END WHERE id=${before.id}`;
  // What the model counted belongs to the old sentences.
  if (wrote) await vergissGelesenes(sql, before.id);
  // Taken back: a released sentence that changed or is no longer released, or a topic off the board. A question or a reason may be built on it.
  const gone = said.filter((entry) => !answers.some((now) => now.key === entry.key && now.text === entry.text && (now.share || !entry.share)));
  const topics = [...old.kann, ...old.neugierig].some((id) => ![...next.kann, ...next.neugierig].includes(id));
  if (topics || gone.some((entry) => entry.share)) await vergissVorschlaege(sql, before.id);
  // Nothing was ever written from a sentence that was not released: what the hosts already took over stays, the rest is chosen anew.
  else if (gone.length) await sql`DELETE FROM e23_treffen_verbindungen WHERE source='ki' AND NOT approved AND NOT declined AND (a=${before.id} OR b=${before.id})`;
  // Something added takes nothing back; the next search reads it.
  return true;
}

/** A refusal outlives the suggestion, so that it is not made again, but not a word of it does. */
async function leereAbgelehnte(sql: Sql, event: string | null, guest: string | null = null) {
  await sql`UPDATE e23_treffen_verbindungen SET anlass='', hint='', question='', fragen='[]'::jsonb, vorstellung='', werte=NULL, kind='', strength=0 WHERE source='ki' AND declined AND (event=${event}::uuid OR a=${guest}::uuid OR b=${guest}::uuid)`;
}

async function vergissVorschlaege(sql: Sql, id: string) {
  await sql`DELETE FROM e23_treffen_scans WHERE source='ki' AND (scanner=${id} OR scanned=${id})`;
  await leereAbgelehnte(sql, null, id);
  await sql`DELETE FROM e23_treffen_verbindungen WHERE source='ki' AND NOT declined AND (a=${id} OR b=${id})`;
}

async function vergissGelesenes(sql: Sql, id: string) {
  await sql`UPDATE e23_treffen_gaeste SET gelesen_at=NULL WHERE id=${id}`;
  await sql`DELETE FROM e23_treffen_belege WHERE a=${id} OR b=${id}`;
}

/** Drops everything derived from a guest's answers: what the model found, the suggestions, the questions. */
async function forget(sql: Sql, id: string) {
  await vergissGelesenes(sql, id);
  await vergissVorschlaege(sql, id);
}

/** A taste goes ahead of all other work, so one guest can only ask for it now and then. */
export async function darfKosten(sql: Sql, id: string, sekunden = 15) {
  return ((await sql`UPDATE e23_treffen_gaeste SET kost_at=now() WHERE id=${id} AND (kost_at IS NULL OR kost_at <= now() - make_interval(secs => ${sekunden})) RETURNING id`) as unknown[]).length > 0;
}

/** Withdrawal: answers, board and consent go; everything made from them goes too. */
export async function clearAntworten(sql: Sql, token: string) {
  const rows = (await sql`UPDATE e23_treffen_gaeste SET answers='[]'::jsonb, karte='{}'::jsonb, profile='', consent_at=NULL, geaendert_at=now() WHERE token=${token} RETURNING id`) as { id: string }[];
  const id = rows[0]?.id;
  if (!id) return false;
  await forget(sql, id);
  return true;
}

export async function checkIn(sql: Sql, id: string) {
  await sql`UPDATE e23_treffen_gaeste SET checked_in_at=COALESCE(checked_in_at, now()) WHERE id=${id}`;
}

/** At the door the hosts tick guests off, or take a wrong tick back. */
export async function setDa(sql: Sql, event: string, id: string, da: boolean) {
  await sql`UPDATE e23_treffen_gaeste SET checked_in_at=CASE WHEN ${da} THEN COALESCE(checked_in_at, now()) ELSE NULL END WHERE id=${id} AND event=${event}`;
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
  /** "ki": found by the search for connections, with a model or from the board alone. */
  source: "hand" | "zufall" | "ki";
  /** What the two could start from, in the hosts' words. Shown on the big screen in place of anlass. */
  hint: string;
  /** For "ki": the strongest thread between the two (treffen-faden), how well it all holds from 0 to 100, and the value of every thread. */
  kind: string;
  strength: number;
  werte: Werte | null;
  /** A suggestion from the questionnaires counts only once the hosts have taken it over. */
  approved: boolean;
  /** One of the two guests or the hosts said no; kept so that it is not suggested again. */
  declined: boolean;
  /** It was the hosts who said no. */
  verworfen: boolean;
  /** Counts up with everything the model writes for the two. */
  fassung: number;
  /** What connects the two, from released answers only. For the hosts and the two guests, and on the big screen once the hosts have taken the suggestion over. */
  anlass: string;
  /** The question the two get at a scan, written from released answers; the hosts may change it. */
  question: string;
  /** The alternatives it was chosen from. */
  fragen: string[];
};
/** How many suggested meetings every guest should have, unless the hosts say otherwise. */
export const PRO_GAST = 3;

export async function listVerbindungen(sql: Sql, event: string) {
  return ((await sql`SELECT id, a, b, source, hint, kind, strength, werte, approved, declined, verworfen, fassung, anlass, question, fragen FROM e23_treffen_verbindungen WHERE event=${event} ORDER BY created_at, id`) as (Verbindung & { fragen: unknown })[]).map((link) => ({ ...link, fragen: Array.isArray(link.fragen) ? (link.fragen as unknown[]).filter((entry): entry is string => typeof entry === "string") : [] }) as Verbindung);
}

/** Suggest that two guests of the same event meet. Returns false if they are not two guests of this event, or if one of them has already said no. */
export async function addVerbindung(sql: Sql, event: string, one: string, other: string, source: Verbindung["source"] = "hand") {
  if (one === other) return false;
  const [a, b] = [one, other].sort() as [string, string];
  const found = (await sql`SELECT id FROM e23_treffen_gaeste WHERE event=${event} AND id IN (${a}, ${b})`) as unknown[];
  if (found.length !== 2) return false;
  await sql`INSERT INTO e23_treffen_verbindungen (id, event, a, b, source) VALUES (${randomUUID()}, ${event}, ${a}, ${b}, ${source}) ON CONFLICT (a, b) DO NOTHING`;
  if (source !== "hand") return true;
  // By hand the hosts may bring back what they turned down themselves, never what a guest did.
  await sql`UPDATE e23_treffen_verbindungen SET source='hand', declined=false, verworfen=false, approved=true WHERE a=${a} AND b=${b} AND verworfen`;
  return ((await sql`SELECT id FROM e23_treffen_verbindungen WHERE a=${a} AND b=${b} AND NOT declined`) as unknown[]).length > 0;
}

/** The hosts' own reason. The written one again: nothing to keep. Emptied: neither is shown. */
export async function setHinweis(sql: Sql, event: string, id: string, hint: string) {
  await sql`UPDATE e23_treffen_verbindungen SET hint=CASE WHEN ${hint}::text = anlass THEN '' ELSE ${hint}::text END, anlass=CASE WHEN ${hint}::text = '' THEN '' ELSE anlass END WHERE id=${id} AND event=${event}`;
}

/** Takes a connection away. One that was found by the search is remembered as turned down, or the next search would find it again. */
export async function removeVerbindung(sql: Sql, event: string, id: string) {
  await sql`DELETE FROM e23_treffen_verbindungen WHERE id=${id} AND event=${event} AND source<>'ki'`;
  await sql`UPDATE e23_treffen_verbindungen SET declined=true, verworfen=true, approved=false, anlass='', hint='', question='', fragen='[]'::jsonb, vorstellung='', werte=NULL, kind='', strength=0 WHERE id=${id} AND event=${event}`;
}

/**
 * The hosts release suggestions as they saw them. One the model has written
 * for since is left out: nobody has read that yet. What it is still writing
 * for a released one is no longer wanted. Returns how many were released.
 */
export async function approveVerbindungen(sql: Sql, event: string, seen: { id: string; fassung: number }[]) {
  const rows = (await sql`UPDATE e23_treffen_verbindungen v SET approved=true FROM jsonb_to_recordset(${JSON.stringify(seen)}::jsonb) AS s(id uuid, fassung integer) WHERE v.event=${event} AND v.id=s.id AND v.fassung=s.fassung AND NOT v.declined RETURNING v.id`) as { id: string }[];
  await verwirfAuftraege(sql, event, rows.map(({ id }) => id));
  return rows.length;
}

const verwirfAuftraege = (sql: Sql, event: string, links: string[]) => sql`DELETE FROM e23_treffen_auftraege WHERE event=${event} AND kind='frage' AND subject = ANY(${links}::uuid[])`;

/** The questions for these two, the one the hosts settled on first, if their connection was taken over. */
export async function pairQuestions(sql: Sql, one: string, other: string) {
  const [a, b] = [one, other].sort() as [string, string];
  const [row] = (await sql`SELECT question, fragen FROM e23_treffen_verbindungen WHERE a=${a} AND b=${b} AND approved AND NOT declined AND question <> ''`) as { question: string; fragen: unknown }[];
  if (!row) return [];
  const others = Array.isArray(row.fragen) ? row.fragen.filter((entry): entry is string => typeof entry === "string") : [];
  return [...new Set([row.question, ...others])];
}

/**
 * The hosts choose another question for a pair, write their own, or leave it
 * empty. What they moved away from is not handed out behind their back:
 * chosen from the list, the old one goes to its end; replaced or emptied,
 * it is gone.
 */
export async function setFrage(sql: Sql, event: string, id: string, question: string) {
  const [link] = (await sql`SELECT question, fragen FROM e23_treffen_verbindungen WHERE id=${id} AND event=${event}`) as { question: string; fragen: unknown }[];
  if (!link) return;
  const list = Array.isArray(link.fragen) ? link.fragen.filter((entry): entry is string => typeof entry === "string") : [];
  const rest = list.filter((entry) => entry !== question && entry !== link.question);
  const next = !question ? [] : list.includes(question) ? [question, ...rest, ...(link.question && link.question !== question ? [link.question] : [])] : rest;
  await sql`UPDATE e23_treffen_verbindungen SET question=${question}, fragen=${JSON.stringify(next)}::jsonb WHERE id=${id} AND event=${event}`;
  await verwirfAuftraege(sql, event, [id]);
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
  // Turned down: not a meeting, and not to be drawn either.
  const never = new Set<string>();
  for (const link of await listVerbindungen(sql, event)) {
    if (link.declined) {
      never.add(`${link.a}:${link.b}`).add(`${link.b}:${link.a}`);
      continue;
    }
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
    const free = (list: string[]) => list.filter((id) => id !== first && !have.get(first)!.has(id) && !never.has(`${first}:${id}`));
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
      ...links.map((link) => ({ id: link.id, guests: [link.a, link.b] as [string, string], done: met.has(key(link.a, link.b)), chance: link.source === "zufall", hint: link.hint, anlass: link.anlass, question: link.question, fragen: link.fragen })),
      ...[...met].filter((pair) => !suggested.has(pair)).map((pair) => ({ id: pair, guests: pair.split(":") as [string, string], done: true, chance: false, hint: "", anlass: "", question: "", fragen: [] as string[] })),
    ],
  };
}

export type Rueckblick = {
  /** Suggested meetings, and how many of them happened. */
  vorgeschlagen: number;
  passiert: number;
  /** People who talked without anyone having suggested it. */
  spontan: number;
  /** Guests who scanned or were scanned at least once. */
  beteiligt: number;
  /** Per kind of thread, how the questions were rated. "": meetings without one. Never per guest. */
  faeden: { kind: string; gut: number; mittel: number; schlecht: number }[];
};

/** What came of the evening, in numbers. Says nothing about any single guest. */
export async function rueckblick(sql: Sql, event: string): Promise<Rueckblick> {
  const [{ links }, [part], ratings] = await Promise.all([
    listBegegnungen(sql, event),
    sql`SELECT count(DISTINCT id)::int AS n FROM (SELECT scanner AS id FROM e23_treffen_scans WHERE event=${event} UNION SELECT scanned FROM e23_treffen_scans WHERE event=${event}) x` as PromiseLike<{ n: number }[]>,
    sql`SELECT COALESCE(v.kind, '') AS kind, count(*) FILTER (WHERE s.rating=3)::int AS gut, count(*) FILTER (WHERE s.rating=2)::int AS mittel, count(*) FILTER (WHERE s.rating=1)::int AS schlecht
      FROM e23_treffen_scans s LEFT JOIN e23_treffen_verbindungen v ON v.a=LEAST(s.scanner, s.scanned) AND v.b=GREATEST(s.scanner, s.scanned) AND v.approved AND NOT v.declined
      WHERE s.event=${event} AND s.rating IS NOT NULL GROUP BY 1 ORDER BY 1` as PromiseLike<Rueckblick["faeden"]>,
  ]);
  const suggested = links.filter((link) => !link.id.includes(":"));
  return { vorgeschlagen: suggested.length, passiert: suggested.filter((link) => link.done).length, spontan: links.length - suggested.length, beteiligt: part?.n ?? 0, faeden: ratings };
}
