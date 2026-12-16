import { timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { json } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { purgeAbgelaufen } from "@/lib/treffen-store";

export const dynamic = "force-dynamic";

/** The daily tidy-up: Vercel Cron calls this with the project's CRON_SECRET. Deletes events that ended more than a day ago. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) return json({ error: "unauthorized" }, 401);
  try {
    return json({ deleted: await purgeAbgelaufen(await treffenDb()) });
  } catch (error) {
    console.error("treffen purge failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "failed" }, 502);
  }
}
