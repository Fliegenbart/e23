import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { readSources } from "./blog";
import { db } from "./workspace/db";
import { previewLength, type Note } from "./wall-shared";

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
    .max(20000, "Der Text darf höchstens 20.000 Zeichen haben."),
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
  return (await db()`SELECT id, left(body, ${previewLength}) AS body, char_length(body) > ${previewLength} AS long, author, ARRAY(SELECT DISTINCT lower(m[1]) FROM regexp_matches(body, '(?:^|[^[:alnum:]_#])#([[:alnum:]_-]{2,40})', 'g') AS m ORDER BY 1) AS tags, x, y, version, to_char(created_at,'DD.MM.YYYY') AS created FROM e23_wall ORDER BY created_at, id`) as Note[];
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
