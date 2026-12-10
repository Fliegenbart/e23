import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/workspace/db";

export type Anmeldung = {
  id: string;
  name: string;
  /** Empty for guests the hosts added by hand. */
  email: string | null;
  guests: number;
  note: string;
  lang: string;
  status: Status;
  attended: boolean;
  created_at: string;
  updated_at: string;
  /** Changes whenever the portrait changes; empty without a portrait. */
  photo?: string | null;
  /** Which host knows this guest and can introduce them; empty if not set. */
  host: Host | "";
};

/** The three hosts a guest can come from. */
export const hosts = ["david", "daniel", "stefan"] as const;
export type Host = (typeof hosts)[number];

/**
 * "angemeldet": signed up on the page. "sicher": the hosts added them by hand.
 * Both count as coming. "vielleicht" and "abgesagt" can be set on any entry.
 */
export type Status = "angemeldet" | "sicher" | "vielleicht" | "abgesagt";
/** What the hosts choose in the list; "zugesagt" is stored as angemeldet or sicher. */
export const answers = ["zugesagt", "unsicher", "abgesagt"] as const;
export type Answer = (typeof answers)[number];
/** What can be chosen when adding a guest by hand. */
export const manualAnswers = ["zugesagt", "unsicher"] as const;

/** Hard ceiling, so a flood of fake sign-ups cannot fill the database. */
const LIMIT = 400;

let ready: Promise<unknown> | null = null;
/** The table is created on first use; no separate setup step is needed. */
function schema() {
  ready ??= (async () => {
    const sql = db();
    await sql`CREATE TABLE IF NOT EXISTS e23_feier_anmeldungen (id uuid PRIMARY KEY, name varchar(80) NOT NULL, email varchar(200) UNIQUE, guests integer NOT NULL CHECK(guests BETWEEN 1 AND 5), note varchar(500) NOT NULL DEFAULT '', lang text NOT NULL DEFAULT 'de', status text NOT NULL DEFAULT 'angemeldet' CONSTRAINT e23_feier_anmeldungen_status_check CHECK(status IN ('angemeldet','sicher','vielleicht','abgesagt')), attended boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`;
    // Portraits live in their own table, so reading the list stays small.
    await sql`CREATE TABLE IF NOT EXISTS e23_feier_fotos (guest uuid PRIMARY KEY REFERENCES e23_feier_anmeldungen(id) ON DELETE CASCADE, mime text NOT NULL CHECK(mime IN ('image/jpeg','image/webp')), image text NOT NULL CHECK(length(image) <= 120000), updated_at timestamptz NOT NULL DEFAULT now())`;
    // Older tables: add whose contact a guest is. Filled once from notes such
    // as "(von Daniel)"; after that only the hosts change it.
    const [known] = (await sql`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='e23_feier_anmeldungen' AND column_name='host'`) as { n: number }[];
    if (!known.n)
      await sql.transaction([
        sql`ALTER TABLE e23_feier_anmeldungen ADD COLUMN IF NOT EXISTS host text NOT NULL DEFAULT ''`,
        sql`UPDATE e23_feier_anmeldungen SET host=lower(substring(note from '(?i)\\m(?:von|über|ueber|via|durch)\\s+(david|daniel|stefan)\\M')) WHERE host='' AND note ~* '\\m(von|über|ueber|via|durch)\\s+(david|daniel|stefan)\\M'`,
      ]);
    // Older tables: add the status, allow an entry without an e-mail address
    // and allow "abgesagt". Only widens; no entry is rewritten.
    const [state] = (await sql`SELECT (SELECT count(*)::int FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='e23_feier_anmeldungen' AND column_name='email' AND is_nullable='YES') AS email, (SELECT count(*)::int FROM pg_constraint WHERE conrelid='e23_feier_anmeldungen'::regclass AND conname='e23_feier_anmeldungen_status_check' AND pg_get_constraintdef(oid) LIKE '%abgesagt%') AS status`) as {
      email: number;
      status: number;
    }[];
    if (state.email && state.status) return;
    await sql.transaction([
      sql`ALTER TABLE e23_feier_anmeldungen ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'angemeldet'`,
      sql`ALTER TABLE e23_feier_anmeldungen ALTER COLUMN email DROP NOT NULL`,
      sql`ALTER TABLE e23_feier_anmeldungen DROP CONSTRAINT IF EXISTS e23_feier_anmeldungen_status_check`,
      sql`ALTER TABLE e23_feier_anmeldungen ADD CONSTRAINT e23_feier_anmeldungen_status_check CHECK(status IN ('angemeldet','sicher','vielleicht','abgesagt'))`,
    ]);
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

/**
 * One sign-up per e-mail address: signing up again updates the entry, and
 * counts as coming again if the hosts had marked it "unsicher" or "abgesagt".
 */
export async function saveAnmeldung(input: {
  name: string;
  email: string;
  guests: number;
  note: string;
  lang: string;
}): Promise<"saved" | "full"> {
  await schema();
  const sql = db();
  const rows = await sql`INSERT INTO e23_feier_anmeldungen (id, name, email, guests, note, lang) SELECT ${randomUUID()}, ${input.name}, ${input.email}, ${input.guests}, ${input.note}, ${input.lang} WHERE (SELECT count(*) FROM e23_feier_anmeldungen) < ${LIMIT} OR EXISTS (SELECT 1 FROM e23_feier_anmeldungen WHERE email=${input.email}) ON CONFLICT (email) DO UPDATE SET name=EXCLUDED.name, guests=EXCLUDED.guests, note=EXCLUDED.note, lang=EXCLUDED.lang, status='angemeldet', updated_at=now() RETURNING id`;
  return rows.length ? "saved" : "full";
}

/** A guest the hosts add by hand: no e-mail address, "zugesagt" or "unsicher". */
export async function addManual(input: {
  name: string;
  guests: number;
  note: string;
  answer: (typeof manualAnswers)[number];
}): Promise<Anmeldung | null> {
  await schema();
  const sql = db();
  const status: Status = input.answer === "zugesagt" ? "sicher" : "vielleicht";
  const rows = (await sql`INSERT INTO e23_feier_anmeldungen (id, name, guests, note, status) SELECT ${randomUUID()}, ${input.name}, ${input.guests}, ${input.note}, ${status} WHERE (SELECT count(*) FROM e23_feier_anmeldungen) < ${LIMIT} RETURNING *`) as Anmeldung[];
  return rows[0] ?? null;
}

/**
 * Move any entry to zugesagt, unsicher or abgesagt. "Zugesagt" keeps where the
 * entry came from: sign-ups from the page stay "angemeldet", the rest "sicher".
 */
export async function setAnswer(id: string, answer: Answer): Promise<Status | null> {
  await schema();
  const sql = db();
  const rows = (await sql`UPDATE e23_feier_anmeldungen SET status=CASE WHEN ${answer}='unsicher' THEN 'vielleicht' WHEN ${answer}='abgesagt' THEN 'abgesagt' WHEN email IS NULL THEN 'sicher' ELSE 'angemeldet' END, updated_at=now() WHERE id=${id} RETURNING status`) as { status: Status }[];
  return rows[0]?.status ?? null;
}

export async function listAnmeldungen(): Promise<Anmeldung[]> {
  await schema();
  const sql = db();
  return (await sql`SELECT a.*, (SELECT floor(extract(epoch FROM f.updated_at) * 1000)::bigint::text FROM e23_feier_fotos f WHERE f.guest=a.id) AS photo FROM e23_feier_anmeldungen a ORDER BY a.created_at`) as Anmeldung[];
}

/** Record which host a guest comes from; empty clears it. */
export async function setHost(id: string, host: Host | "") {
  await schema();
  const sql = db();
  const rows = await sql`UPDATE e23_feier_anmeldungen SET host=${host} WHERE id=${id} RETURNING id`;
  return rows.length > 0;
}

/** Correct a guest's name, e.g. when someone signed up with a first name only. */
export async function setName(id: string, name: string) {
  await schema();
  const sql = db();
  const rows = await sql`UPDATE e23_feier_anmeldungen SET name=${name}, updated_at=now() WHERE id=${id} RETURNING id`;
  return rows.length > 0;
}

/**
 * Store a guest's portrait (base64, already cut small in the browser).
 * Returns the new version stamp, or null if the guest no longer exists.
 */
export async function setFoto(id: string, mime: "image/jpeg" | "image/webp", image: string) {
  await schema();
  const sql = db();
  const rows = (await sql`INSERT INTO e23_feier_fotos (guest, mime, image) SELECT id, ${mime}, ${image} FROM e23_feier_anmeldungen WHERE id=${id} ON CONFLICT (guest) DO UPDATE SET mime=EXCLUDED.mime, image=EXCLUDED.image, updated_at=now() RETURNING floor(extract(epoch FROM updated_at) * 1000)::bigint::text AS photo`) as { photo: string }[];
  return rows[0]?.photo ?? null;
}

export async function getFoto(id: string) {
  await schema();
  const sql = db();
  const rows = (await sql`SELECT mime, image FROM e23_feier_fotos WHERE guest=${id}`) as { mime: string; image: string }[];
  return rows[0] ?? null;
}

export async function deleteFoto(id: string) {
  await schema();
  const sql = db();
  await sql`DELETE FROM e23_feier_fotos WHERE guest=${id}`;
}

/** Tick off who actually came. Returns false if the entry no longer exists. */
export async function setAttended(id: string, attended: boolean) {
  await schema();
  const sql = db();
  const rows = await sql`UPDATE e23_feier_anmeldungen SET attended=${attended} WHERE id=${id} RETURNING id`;
  return rows.length > 0;
}

/** Remove one sign-up for good. Returns false if it was already gone. */
export async function deleteAnmeldung(id: string) {
  await schema();
  const sql = db();
  const rows = await sql`DELETE FROM e23_feier_anmeldungen WHERE id=${id} RETURNING id`;
  return rows.length > 0;
}

/** Guests the hosts want to bring into conversation with each other. */
export type Verknuepfung = {
  id: string;
  /** Ids of the guests; entries of deleted guests are left out when read. */
  guests: string[];
  /** What they could talk about. */
  reason: string;
  /** Questions to get them talking, one per line, so they can pick one. */
  question: string;
  /** Which host introduces them. */
  host: string;
  /** Ticked on the evening once they have been introduced. */
  done: boolean;
  created_at: string;
};
const LINK_LIMIT = 200;

let linksReady: Promise<unknown> | null = null;
function linkSchema() {
  linksReady ??= schema()
    .then(
      () =>
        db()`CREATE TABLE IF NOT EXISTS e23_feier_verknuepfungen (id uuid PRIMARY KEY, guests uuid[] NOT NULL CHECK(cardinality(guests) BETWEEN 2 AND 8), reason varchar(300) NOT NULL DEFAULT '', host varchar(80) NOT NULL DEFAULT '', done boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now())`,
    )
    // Older tables have no icebreaker question yet.
    .then(
      () =>
        db()`ALTER TABLE e23_feier_verknuepfungen ADD COLUMN IF NOT EXISTS question varchar(200) NOT NULL DEFAULT ''`,
    )
    // Room for a choice of questions instead of a single one.
    .then(
      () =>
        db()`ALTER TABLE e23_feier_verknuepfungen ALTER COLUMN question TYPE varchar(600)`,
    )
    .catch((error) => {
      linksReady = null;
      throw error;
    });
  return linksReady;
}

/** All connections; guests that were deleted since are dropped from each one. */
export async function listVerknuepfungen(): Promise<Verknuepfung[]> {
  await linkSchema();
  const sql = db();
  return (await sql`SELECT v.id, COALESCE((SELECT json_agg(g.id ORDER BY u.pos) FROM unnest(v.guests) WITH ORDINALITY AS u(id, pos) JOIN e23_feier_anmeldungen g ON g.id=u.id), '[]'::json) AS guests, v.reason, v.question, v.host, v.done, v.created_at FROM e23_feier_verknuepfungen v ORDER BY v.created_at, v.id`) as Verknuepfung[];
}

/**
 * Connect two to eight guests. Unknown ids are ignored; returns null when
 * fewer than two real guests remain or the table is full. If exactly these
 * guests are connected already, that connection is updated instead: fields
 * that are given replace the old ones, empty ones keep what was there.
 */
export async function addVerknuepfung(input: {
  guests: string[];
  reason: string;
  question: string;
  host: string;
}): Promise<Verknuepfung | null> {
  await linkSchema();
  const sql = db();
  const updated = (await sql`WITH wanted AS (SELECT DISTINCT g.id FROM jsonb_array_elements_text(${JSON.stringify(input.guests)}::jsonb) AS w(id) JOIN e23_feier_anmeldungen g ON g.id=w.id::uuid), ids AS (SELECT array_agg(id ORDER BY id) AS sorted FROM wanted) UPDATE e23_feier_verknuepfungen v SET reason=CASE WHEN ${input.reason}='' THEN v.reason ELSE ${input.reason} END, question=CASE WHEN ${input.question}='' THEN v.question ELSE ${input.question} END, host=CASE WHEN ${input.host}='' THEN v.host ELSE ${input.host} END FROM ids WHERE v.id=(SELECT o.id FROM e23_feier_verknuepfungen o WHERE (SELECT array_agg(x ORDER BY x) FROM unnest(o.guests) AS x)=ids.sorted ORDER BY o.created_at, o.id LIMIT 1) RETURNING v.id, to_json(v.guests) AS guests, v.reason, v.question, v.host, v.done, v.created_at`) as Verknuepfung[];
  if (updated[0]) return updated[0];
  const rows = (await sql`WITH wanted AS (SELECT DISTINCT ON (g.id) g.id, w.pos FROM jsonb_array_elements_text(${JSON.stringify(input.guests)}::jsonb) WITH ORDINALITY AS w(id, pos) JOIN e23_feier_anmeldungen g ON g.id=w.id::uuid ORDER BY g.id, w.pos), ids AS (SELECT array_agg(id ORDER BY pos) AS guests FROM wanted) INSERT INTO e23_feier_verknuepfungen (id, guests, reason, question, host) SELECT ${randomUUID()}, ids.guests, ${input.reason}, ${input.question}, ${input.host} FROM ids WHERE cardinality(ids.guests) BETWEEN 2 AND 8 AND (SELECT count(*) FROM e23_feier_verknuepfungen) < ${LINK_LIMIT} RETURNING id, to_json(guests) AS guests, reason, question, host, done, created_at`) as Verknuepfung[];
  return rows[0] ?? null;
}

/** Tick off a connection once the guests have been introduced. */
export async function setVerknuepfungDone(id: string, done: boolean) {
  await linkSchema();
  const sql = db();
  const rows = await sql`UPDATE e23_feier_verknuepfungen SET done=${done} WHERE id=${id} RETURNING id`;
  return rows.length > 0;
}

export async function deleteVerknuepfung(id: string) {
  await linkSchema();
  const sql = db();
  await sql`DELETE FROM e23_feier_verknuepfungen WHERE id=${id}`;
}
