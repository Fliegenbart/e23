import "server-only";
import { z } from "zod";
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

let ready: Promise<unknown> | null = null;
/** Creates the table on first use, so no separate migration step is needed. */
export function ensureWall() {
  ready ??= db()`CREATE TABLE IF NOT EXISTS e23_wall (id uuid PRIMARY KEY, body text NOT NULL, author varchar(80) NOT NULL DEFAULT '', x double precision NOT NULL DEFAULT 0, y double precision NOT NULL DEFAULT 0, version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`.catch(
    (error) => {
      ready = null;
      throw error;
    },
  );
  return ready;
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
