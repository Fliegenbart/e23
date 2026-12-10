import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { equal } from "@/lib/auth";
import { deliverWork, failWork, Reading, takeWork } from "@/lib/wall-agent";

/**
 * The door for the computer that runs the wall's AI (worker/ in this repo).
 * It knocks with its own key, WALL_WORKER_KEY, never with the site password:
 * it takes work, delivers the reading or reports that it could not read.
 * The site never calls the computer; it only answers here.
 */

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

const action = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("take"),
    maxChars: z.number().int().min(2000).max(400000).default(60000),
    indexChars: z.number().int().min(0).max(400000).default(30000),
  }),
  z.strictObject({ action: z.literal("deliver"), job: z.uuid(), reading: Reading }),
  z.strictObject({
    action: z.literal("fail"),
    job: z.uuid(),
    reason: z.string().max(500),
  }),
]);

/** Largest body accepted: a reading with a sketch stays far below. */
const maxBody = 1_000_000;

export async function POST(req: NextRequest) {
  const key = process.env.WALL_WORKER_KEY;
  if (!key || key.length < 32)
    return json({ error: "Die KI ist auf dem Server nicht eingerichtet." }, 503);
  if (!equal(req.headers.get("authorization") ?? "", `Bearer ${key}`))
    return json({ error: "Nicht erlaubt." }, 401);
  if (!req.headers.get("content-type")?.includes("application/json"))
    return json({ error: "Ungültiges Format." }, 415);
  const raw = await req.text();
  if (raw.length > maxBody) return json({ error: "Zu groß." }, 413);
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return json({ error: "Ungültiges JSON." }, 400);
  }
  const parsed = action.safeParse(input);
  if (!parsed.success)
    return json(
      {
        error: "Ungültige Eingabe.",
        issues: parsed.error.issues.slice(0, 10).map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      400,
    );
  const data = parsed.data;
  try {
    if (data.action === "take")
      return json(await takeWork(data.maxChars, data.indexChars));
    if (data.action === "deliver") {
      const done = await deliverWork(data.job, data.reading);
      return done
        ? json(done)
        : json({ error: "Dieser Auftrag ist abgelaufen oder vergeben." }, 409);
    }
    return (await failWork(data.job, data.reason))
      ? json({ ok: true })
      : json({ error: "Dieser Auftrag ist abgelaufen oder vergeben." }, 409);
  } catch (error) {
    console.error(
      "wall worker failed",
      error instanceof Error ? error.name : "unknown",
    );
    return json({ error: "Die Wand ist gerade nicht erreichbar." }, 503);
  }
}
