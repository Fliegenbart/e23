import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { addFeed, pullFeeds, removeFeed } from "@/lib/wall-feeds";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), url: z.string().trim().min(10).max(300) }),
  z.object({ action: z.literal("remove"), id: z.uuid() }),
  z.object({ action: z.literal("pull") }),
]);

/** The daily pull: Vercel Cron calls this with the project's CRON_SECRET. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted))
    return json({ error: "Nicht erlaubt." }, 401);
  try {
    await pullFeeds();
    return json({ ok: true });
  } catch (error) {
    console.error("wall feeds failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "Die Feeds konnten nicht abgerufen werden." }, 502);
  }
}

/** Add or remove a feed, or pull all of them now. */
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
    input = JSON.parse((await req.text()).slice(0, 2000));
  } catch {
    return json({ error: "Ungültige Eingabe." }, 400);
  }
  const parsed = action.safeParse(input);
  if (!parsed.success)
    return json({ error: "Bitte eine vollständige Adresse angeben." }, 400);
  const d = parsed.data;
  try {
    if (d.action === "pull") return json(await pullFeeds());
    if (d.action === "remove")
      return (await removeFeed(d.id))
        ? json({ id: d.id })
        : json({ error: "Dieser Feed wurde nicht gefunden." }, 404);
    try {
      await addFeed(d.url);
    } catch (error) {
      // What addFeed says is written for the person adding the feed.
      const message = error instanceof Error ? error.message : "";
      if (/^(Bitte|Diese|Unter|Diesen|Zu viele|Der Feed)/.test(message))
        return json({ error: message }, 422);
      if (error instanceof TypeError)
        return json({ error: "Das ist keine gültige Adresse." }, 422);
      throw error;
    }
    return json({ ok: true }, 201);
  } catch (error) {
    console.error(
      "wall feeds failed",
      error instanceof Error ? error.name : "unknown",
    );
    return json(
      { error: "Die Wand ist gerade nicht erreichbar. Bitte versuche es erneut." },
      503,
    );
  }
}
