import { NextRequest } from "next/server";
import { z } from "zod";
import { failure, json } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { alsKreis } from "@/lib/treffen-fragen";
import { loadWelt } from "@/lib/treffen-welt";
import { darf } from "@/lib/treffen-zugang";

export const dynamic = "force-dynamic";

/** For the hosts (site session or the event's own link): guests, suggested meetings and what has happened, for the circle and the globe; fetched again every few seconds. */
export async function GET(req: NextRequest) {
  const event = z.uuid().safeParse(req.nextUrl.searchParams.get("event"));
  if (!event.success) return json({ error: "invalid" }, 400);
  try {
    const sql = await treffenDb();
    if (!(await darf(req, sql, event.data))) return json({ error: "unauthorized" }, 401);
    const welt = await loadWelt(sql, event.data);
    if (!welt) return json({ error: "missing" }, 404);
    // The circle of the Christmas party draws the same event in its own shape.
    if (req.nextUrl.searchParams.get("form") === "kreis") return json(alsKreis(welt));
    return json(welt);
  } catch (error) {
    return failure(error);
  }
}
