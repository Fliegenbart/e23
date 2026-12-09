import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import {
  ensureWall,
  getNoteBody,
  listNotes,
  searchNotes,
  wallMutation,
} from "@/lib/wall";
import { db } from "@/lib/workspace/db";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const conflict = () =>
  json(
    {
      error:
        "Jemand hat diesen Text inzwischen geändert. Bitte neu laden und erneut prüfen.",
    },
    409,
  );
function failure(error: unknown) {
  console.error(
    "wall request failed",
    error instanceof Error ? error.name : "unknown",
  );
  return json(
    { error: "Die Wand ist gerade nicht erreichbar. Bitte versuche es erneut." },
    503,
  );
}

export async function GET(req: NextRequest) {
  if (!(await authenticated()))
    return json({ error: "Bitte melde dich erneut an." }, 401);
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (id) {
      if (!z.uuid().safeParse(id).success)
        return json({ error: "Ungültige Adresse." }, 400);
      const body = await getNoteBody(id);
      return body === null
        ? json({ error: "Dieser Text wurde nicht gefunden." }, 404)
        : json({ body });
    }
    const query = req.nextUrl.searchParams.get("q")?.trim().slice(0, 100);
    if (query) return json({ ids: await searchNotes(query) });
    return json({ notes: await listNotes() });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  if (!(await authenticated()))
    return json({ error: "Bitte melde dich erneut an." }, 401);
  try {
    const origin = req.headers.get("origin");
    if (!origin || new URL(origin).host !== req.headers.get("host"))
      return json({ error: "Anfrage nicht erlaubt." }, 403);
  } catch {
    return json({ error: "Anfrage nicht erlaubt." }, 403);
  }
  if (!req.headers.get("content-type")?.includes("application/json"))
    return json({ error: "Ungültiges Format." }, 415);
  const raw = await req.text();
  if (raw.length > 60000) return json({ error: "Der Text ist zu lang." }, 413);
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return json({ error: "Ungültige Eingabe." }, 400);
  }
  const result = wallMutation.safeParse(input);
  if (!result.success)
    return json({ error: result.error.issues[0].message }, 400);
  const d = result.data;
  try {
    await ensureWall();
    const sql = db();
    if (d.action === "create") {
      const id = randomUUID();
      await sql`INSERT INTO e23_wall(id,body,author,x,y) VALUES(${id},${d.body},${d.author},${d.x},${d.y})`;
      return json({ id }, 201);
    }
    if (d.action === "move") {
      const rows =
        await sql`UPDATE e23_wall SET x=${d.x},y=${d.y} WHERE id=${d.id} RETURNING id`;
      return rows.length
        ? json({ id: d.id })
        : json({ error: "Dieser Text wurde nicht gefunden." }, 404);
    }
    if (d.action === "update") {
      const rows =
        await sql`UPDATE e23_wall SET body=${d.body},author=${d.author},version=version+1,updated_at=now() WHERE id=${d.id} AND version=${d.version} RETURNING id`;
      return rows.length ? json({ id: d.id }) : conflict();
    }
    const rows =
      await sql`DELETE FROM e23_wall WHERE id=${d.id} AND version=${d.version} RETURNING id`;
    return rows.length ? json({ id: d.id }) : conflict();
  } catch (error) {
    return failure(error);
  }
}
