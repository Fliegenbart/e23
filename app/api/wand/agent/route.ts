import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { dismissHint, runAgent } from "@/lib/wall-agent";
import { pullFeeds } from "@/lib/wall-feeds";

export const dynamic = "force-dynamic";
// Reading many long texts takes the model a while.
export const maxDuration = 300;

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

async function run() {
  try {
    const result = await runAgent();
    return json(result, result.status === "unconfigured" ? 503 : 200);
  } catch (error) {
    return json({ error: (error as Error).message }, 502);
  }
}

/** The daily run: Vercel Cron calls this with the project's CRON_SECRET. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted))
    return json({ error: "Nicht erlaubt." }, 401);
  // First fetch what is new outside, then let the AI read everything new.
  await pullFeeds().catch((error) =>
    console.error("wall feeds failed", error instanceof Error ? error.name : "unknown"),
  );
  return run();
}

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("run") }),
  z.object({ action: z.literal("dismiss"), id: z.uuid() }),
]);

/** Someone signed in asks the AI to read now, or sets a hint aside. */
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
  let input: unknown;
  try {
    input = JSON.parse((await req.text()).slice(0, 1000));
  } catch {
    return json({ error: "Ungültige Eingabe." }, 400);
  }
  const parsed = action.safeParse(input);
  if (!parsed.success) return json({ error: "Ungültige Eingabe." }, 400);
  if (parsed.data.action === "run") return run();
  try {
    return (await dismissHint(parsed.data.id))
      ? json({ id: parsed.data.id })
      : json({ error: "Dieser Hinweis wurde nicht gefunden." }, 404);
  } catch {
    return json(
      { error: "Die Wand ist gerade nicht erreichbar. Bitte versuche es erneut." },
      503,
    );
  }
}
