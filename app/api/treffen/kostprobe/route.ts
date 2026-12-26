import { NextRequest } from "next/server";
import { z } from "zod";
import { failure, json, read } from "@/lib/feier-http";
import { live } from "@/lib/treffen-auftrag";
import { treffenDb } from "@/lib/treffen-db";
import { brettFragen } from "@/lib/treffen-faden";
import { resonanz } from "@/lib/treffen-resonanz";
import { darfKosten, gastByToken } from "@/lib/treffen-store";

export const dynamic = "force-dynamic";
/** Writing a question can take a few seconds. */
export const maxDuration = 30;

/**
 * Public, with a guest's personal link: something in return right after
 * saving. A question others might ask them, and how the room looks from
 * where they stand. For this guest's eyes only.
 */
export async function POST(req: NextRequest) {
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{16,40}$/) }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    const sql = await treffenDb();
    const guest = await gastByToken(sql, parsed.data.token);
    if (!guest) return json({ error: "missing" }, 404);
    const [echo, written] = await Promise.all([
      resonanz(sql, guest),
      guest.ki === "lokal" && guest.answers.some((entry) => entry.share) && (await darfKosten(sql, guest.id)) ? live(sql, guest.event, { art: "kost", gast: guest.id }) : null,
    ]);
    const own = guest.karte.kann[0];
    return json({ question: written ?? (own ? brettFragen([{ faden: "funke", id: own, wert: 1 }])[0] : null), resonanz: echo });
  } catch (error) {
    return failure(error);
  }
}
