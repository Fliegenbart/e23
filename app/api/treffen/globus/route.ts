import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { failure, json } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { alsKreis } from "@/lib/treffen-fragen";
import { loadWelt } from "@/lib/treffen-welt";

export const dynamic = "force-dynamic";

/** Internal: guests, suggested meetings and what has happened, for the circle and the globe; fetched again every few seconds. */
export async function GET(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const event = z.uuid().safeParse(req.nextUrl.searchParams.get("event"));
  if (!event.success) return json({ error: "invalid" }, 400);
  try {
    const sql = await treffenDb();
    const welt = await loadWelt(sql, event.data);
    if (!welt) return json({ error: "missing" }, 404);
    // The circle of the Christmas party draws the same event in its own shape.
    if (req.nextUrl.searchParams.get("form") === "kreis") return json(alsKreis(welt));
    return json(welt);
  } catch (error) {
    return failure(error);
  }
}
