import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { equal } from "@/lib/auth";
import { Ungueltig, liefere, nimm, scheitere } from "@/lib/treffen-auftrag";
import { treffenDb } from "@/lib/treffen-db";

/**
 * The door for the hosts' own computer that reads the questionnaires
 * (worker/e23-treffen-worker.py). It knocks with its own key, never with
 * the site password: it takes a task, hands back what the model said, or
 * reports that it could not. The site never calls the computer.
 *
 * What goes out through this door: answers without names, to the hosts' own
 * computer. No AI service is involved, and there is no setting for one.
 */

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("take"), live: z.boolean().default(false) }),
  z.strictObject({ action: z.literal("deliver"), job: z.uuid(), text: z.string().max(20_000) }),
  z.strictObject({ action: z.literal("fail"), job: z.uuid() }),
]);

export async function POST(req: NextRequest) {
  // The computer that reads the wall is the same one; its key is accepted until this door has its own.
  const key = process.env.TREFFEN_WORKER_KEY || process.env.WALL_WORKER_KEY;
  if (!key || key.length < 32) return json({ error: "Die KI ist auf dem Server nicht eingerichtet." }, 503);
  if (!equal(req.headers.get("authorization") ?? "", `Bearer ${key}`)) return json({ error: "Nicht erlaubt." }, 401);
  if (!req.headers.get("content-type")?.includes("application/json")) return json({ error: "Ungültiges Format." }, 415);
  const raw = await req.text();
  if (raw.length > 40_000) return json({ error: "Zu groß." }, 413);
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return json({ error: "Ungültiges JSON." }, 400);
  }
  const parsed = action.safeParse(input);
  if (!parsed.success) return json({ error: "Ungültige Eingabe." }, 400);
  try {
    const sql = await treffenDb();
    if (parsed.data.action === "take") return json((await nimm(sql, new Date(), parsed.data.live)) ?? { job: null });
    if (parsed.data.action === "fail") return json({ ok: await scheitere(sql, parsed.data.job) });
    try {
      return (await liefere(sql, parsed.data.job, parsed.data.text)) ? json({ ok: true }) : json({ error: "Diesen Auftrag gibt es nicht mehr." }, 404);
    } catch (error) {
      // The model can be asked again with this hint.
      if (error instanceof Ungueltig) return json({ error: error.message }, 422);
      throw error;
    }
  } catch (error) {
    console.error("treffen worker failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "Gerade nicht erreichbar." }, 503);
  }
}
