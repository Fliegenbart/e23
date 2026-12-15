import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { failure, json, read } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { checkIn, listGaeste, listTreffen } from "@/lib/treffen-store";

export const dynamic = "force-dynamic";

/**
 * Internal: what the check-in station needs to print name tags for one
 * event. It carries every guest's personal link, so it needs the site session.
 */
export async function GET(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const event = z.uuid().safeParse(req.nextUrl.searchParams.get("event"));
  if (!event.success) return json({ error: "invalid" }, 400);
  try {
    const sql = await treffenDb();
    const found = (await listTreffen(sql)).find((entry) => entry.id === event.data);
    if (!found) return json({ error: "missing" }, 404);
    const guests = await listGaeste(sql, event.data);
    return json({ id: found.id, name: found.name, guests: guests.map(({ id, name, tag, token }) => ({ id, name, tag, token })) });
  } catch (error) {
    return failure(error);
  }
}

/** Internal: a guest has printed their name tag. */
export async function POST(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ id: z.uuid() }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    await checkIn(await treffenDb(), parsed.data.id);
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
