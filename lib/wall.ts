import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { readSources } from "./blog";
import { db } from "./workspace/db";
import {
  awayAfterMinutes,
  maxLength,
  previewLength,
  type Feed,
  type Hint,
  type Link,
  type Note,
  type WallData,
} from "./wall-shared";

/**
 * The wall: short and long texts about AI and what it does to us, each with a
 * place on an endless surface. One row per text in e23_wall.
 */

const place = z.number().min(-1e7).max(1e7);
const text = {
  body: z
    .string()
    .trim()
    .min(1, "Bitte etwas schreiben.")
    .max(maxLength, "Der Text darf höchstens 100.000 Zeichen haben."),
  author: z.string().trim().max(80),
};
const ref = { id: z.uuid(), version: z.number().int().positive() };
export const wallMutation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), ...text, x: place, y: place }),
  z.object({ action: z.literal("update"), ...ref, ...text }),
  // Moving is not versioned: where a text hangs never conflicts with its words.
  z.object({ action: z.literal("move"), id: z.uuid(), x: place, y: place }),
  z.object({ action: z.literal("delete"), ...ref }),
]);

/** Topics for the essays that moved from the former blog onto the wall. */
const essayTags: Record<string, string> = {
  "vita-activa-2030": "#arendt #arbeit #identität #glaube",
  "wenn-intelligenz-zur-commodity-wird": "#ökonomie #souveränität #marx #hegel",
  moeglichkeitsraeume: "#gadamer #gespräch #begegnung #matchmaking",
};
const seedKey = (slug: string) => "blog:" + slug;

/**
 * Hangs each essay from content/blog on the wall, once. e23_wall_seeds
 * remembers what was hung, so an essay edited or taken down there stays so.
 */
async function hangEssays() {
  const sql = db();
  const done = new Set(
    ((await sql`SELECT key FROM e23_wall_seeds`) as { key: string }[]).map(
      (r) => r.key,
    ),
  );
  const fresh = (await readSources()).filter((p) => !done.has(seedKey(p.slug)));
  for (const [i, post] of fresh.entries()) {
    const id = randomUUID();
    const body = [
      post.title,
      post.dek,
      post.body,
      ("#blog " + (essayTags[post.slug] ?? "")).trim(),
    ]
      .filter(Boolean)
      .join("\n\n");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(post.date) ? post.date : null;
    try {
      // To the left of everything already there, so nothing is covered.
      await sql.transaction([
        sql`INSERT INTO e23_wall_seeds(key, note_id) VALUES(${seedKey(post.slug)}, ${id})`,
        sql`INSERT INTO e23_wall(id, body, author, x, y, created_at) SELECT ${id}, ${body}, 'E23', coalesce(min(x), 0) - ${420 * (i + 1)}, 0, coalesce(${date}::date + interval '12 hours', now()) FROM e23_wall`,
      ]);
    } catch (error) {
      // Another instance hung it at the same moment.
      console.error(
        "wall seed skipped",
        error instanceof Error ? error.name : "unknown",
      );
    }
  }
}

let ready: Promise<unknown> | null = null;
/** Creates the tables on first use, so no separate migration step is needed. */
export function ensureWall() {
  ready ??= (async () => {
    const sql = db();
    await sql`CREATE TABLE IF NOT EXISTS e23_wall (id uuid PRIMARY KEY, body text NOT NULL, author varchar(80) NOT NULL DEFAULT '', x double precision NOT NULL DEFAULT 0, y double precision NOT NULL DEFAULT 0, version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS e23_wall_seeds (key text PRIMARY KEY, note_id uuid NOT NULL)`;
    // What the AI adds: its reading of each text, the connections and its hints.
    const [{ n }] = (await sql`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='e23_wall' AND column_name IN ('source','digest','keywords','scanned_version')`) as {
      n: number;
    }[];
    if (n < 4)
      await sql`ALTER TABLE e23_wall ADD COLUMN IF NOT EXISTS source varchar(200) NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS digest text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS keywords text[] NOT NULL DEFAULT '{}', ADD COLUMN IF NOT EXISTS scanned_version integer NOT NULL DEFAULT 0`;
    await sql`CREATE TABLE IF NOT EXISTS e23_wall_links (a uuid NOT NULL REFERENCES e23_wall(id) ON DELETE CASCADE, b uuid NOT NULL REFERENCES e23_wall(id) ON DELETE CASCADE, reason varchar(400) NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (a, b), CHECK (a < b))`;
    await sql`CREATE TABLE IF NOT EXISTS e23_wall_hints (id uuid PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('artikel','gedanke','produkt','service','grafik')), title varchar(200) NOT NULL, body text NOT NULL DEFAULT '', svg text NOT NULL DEFAULT '', sources uuid[] NOT NULL DEFAULT '{}', dismissed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS e23_wall_agent (id integer PRIMARY KEY CHECK (id = 1), running_until timestamptz, last_run timestamptz, last_note text NOT NULL DEFAULT '')`;
    await sql`INSERT INTO e23_wall_agent(id) VALUES(1) ON CONFLICT DO NOTHING`;
    // The computer that runs the AI fetches its work: a request from the wall,
    // when it last asked, and the work it holds.
    const [{ m }] = (await sql`SELECT count(*)::int AS m FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='e23_wall_agent' AND column_name IN ('requested_at','worker_seen','job_id','job')`) as {
      m: number;
    }[];
    if (m < 4)
      await sql`ALTER TABLE e23_wall_agent ADD COLUMN IF NOT EXISTS requested_at timestamptz, ADD COLUMN IF NOT EXISTS worker_seen timestamptz, ADD COLUMN IF NOT EXISTS job_id uuid, ADD COLUMN IF NOT EXISTS job jsonb`;
    // Feeds the wall pulls articles from, and what it has already seen in them.
    await sql`CREATE TABLE IF NOT EXISTS e23_wall_feeds (id uuid PRIMARY KEY, url text NOT NULL UNIQUE, title varchar(120) NOT NULL DEFAULT '', lane double precision NOT NULL DEFAULT 0, last_checked timestamptz, last_error text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS e23_wall_feed_items (key text PRIMARY KEY, feed_id uuid NOT NULL REFERENCES e23_wall_feeds(id) ON DELETE CASCADE, note_id uuid, seen_at timestamptz NOT NULL DEFAULT now())`;
    await hangEssays();
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

/** The text an essay of the former blog became, if it still hangs. */
export async function essayNote(slug: string): Promise<string | null> {
  await ensureWall();
  const rows = (await db()`SELECT w.id FROM e23_wall_seeds s JOIN e23_wall w ON w.id = s.note_id WHERE s.key = ${seedKey(slug)}`) as {
    id: string;
  }[];
  return rows[0]?.id ?? null;
}

/** Every text with its place; long texts only with their beginning. */
export async function listNotes(): Promise<Note[]> {
  await ensureWall();
  return (await db()`SELECT id, left(body, ${previewLength}) AS body, char_length(body) > ${previewLength} AS long, author, ARRAY(SELECT DISTINCT lower(m[1]) FROM regexp_matches(body, '(?:^|[^[:alnum:]_#])#([[:alnum:]_-]{2,40})', 'g') AS m ORDER BY 1) AS tags, source, digest, keywords, x, y, version, to_char(created_at,'DD.MM.YYYY') AS created FROM e23_wall ORDER BY created_at, id`) as Note[];
}

/** The whole wall as the page needs it: texts, the AI's connections and hints. */
export async function readWall(): Promise<WallData> {
  const notes = await listNotes();
  const sql = db();
  const [links, hints, state, feeds] = await sql.transaction(
    [
      sql`SELECT a, b, reason FROM e23_wall_links`,
      sql`SELECT id, kind, title, body, svg, sources, to_char(created_at,'DD.MM.YYYY') AS created FROM e23_wall_hints WHERE NOT dismissed ORDER BY created_at DESC, id LIMIT 200`,
      sql`SELECT to_char(last_run AT TIME ZONE 'Europe/Berlin','DD.MM.YYYY HH24:MI') AS last_run, last_note, (SELECT count(*)::int FROM e23_wall WHERE scanned_version < version) AS pending, requested_at IS NOT NULL AS requested, coalesce(running_until > now(), false) AS running, to_char(worker_seen AT TIME ZONE 'Europe/Berlin','DD.MM.YYYY HH24:MI') AS worker_seen, coalesce(worker_seen < now() - make_interval(mins => ${awayAfterMinutes}), true) AS away FROM e23_wall_agent WHERE id = 1`,
      sql`SELECT id, url, title, to_char(last_checked AT TIME ZONE 'Europe/Berlin','DD.MM.YYYY HH24:MI') AS "lastChecked", last_error AS "lastError" FROM e23_wall_feeds ORDER BY created_at, id`,
    ],
    { readOnly: true },
  );
  const row = state[0] as
    | {
        last_run: string | null;
        last_note: string;
        pending: number;
        requested: boolean;
        running: boolean;
        worker_seen: string | null;
        away: boolean;
      }
    | undefined;
  return {
    notes,
    links: links as Link[],
    hints: hints as Hint[],
    feeds: feeds as Feed[],
    agent: {
      configured: !!process.env.WALL_WORKER_KEY,
      pending: row?.pending ?? 0,
      lastRun: row?.last_run ?? null,
      lastNote: row?.last_note ?? "",
      requested: row?.requested ?? false,
      running: row?.running ?? false,
      workerSeen: row?.worker_seen ?? null,
      workerAway: row?.away ?? true,
    },
  };
}

export async function getNoteBody(id: string): Promise<string | null> {
  await ensureWall();
  const rows = (await db()`SELECT body FROM e23_wall WHERE id=${id}`) as {
    body: string;
  }[];
  return rows[0]?.body ?? null;
}

/** Ids of the texts that contain the words, searched in the full text. */
export async function searchNotes(query: string): Promise<string[]> {
  await ensureWall();
  const pattern = "%" + query.replace(/[\\%_]/g, "\\$&") + "%";
  const rows = (await db()`SELECT id FROM e23_wall WHERE body ILIKE ${pattern} OR author ILIKE ${pattern} LIMIT 2000`) as {
    id: string;
  }[];
  return rows.map((r) => r.id);
}
