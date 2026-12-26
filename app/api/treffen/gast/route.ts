import { NextRequest } from "next/server";
import { z } from "zod";
import { failure, json, read } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { ANTWORT_MAX, bogenKeys } from "@/lib/treffen-fragen";
import { KARTE_MAX, THEMEN, karte, type ThemaId } from "@/lib/treffen-karte";
import { clearAntworten, declineVerbindung, gastByToken, saveAntworten, vorschlaege } from "@/lib/treffen-store";

export const dynamic = "force-dynamic";

const token = z.string().regex(/^[A-Za-z0-9_-]{16,40}$/);
const thema = z.enum(THEMEN.map((entry) => entry.id) as [ThemaId, ...ThemaId[]]);
const input = z.object({
  token,
  answers: z
    .array(z.object({ key: z.enum(bogenKeys), text: z.string().trim().max(ANTWORT_MAX), share: z.boolean() }))
    .max(bogenKeys.length),
  karte: z.object({
    kann: z.array(thema).max(KARTE_MAX),
    neugierig: z.array(thema).max(KARTE_MAX),
    takt: z.record(z.string().max(12), z.string().max(12)),
  }),
  behalten: z.object({ saetze: z.array(z.object({ key: z.enum(bogenKeys), share: z.boolean() })).max(bogenKeys.length), takt: z.boolean() }).optional(),
});

/** Public, but only with a guest's personal link: save the answers. Saving is the consent. */
export async function POST(req: NextRequest) {
  const { body, refusal } = await read(req, 8000);
  if (refusal) return refusal;
  const parsed = input.safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  const answers = parsed.data.answers.filter((entry, index, all) => entry.text && all.findIndex((other) => other.key === entry.key) === index);
  try {
    const sql = await treffenDb();
    if (!(await saveAntworten(sql, parsed.data.token, answers, karte(parsed.data.karte), parsed.data.behalten))) return json({ error: "missing" }, 404);
    // Taking something back can take suggestions with it, so the page gets the list as it is now.
    const guest = await gastByToken(sql, parsed.data.token);
    return json({ offers: guest ? await vorschlaege(sql, guest.id) : [] });
  } catch (error) {
    return failure(error);
  }
}

/** Public, with the personal link: take everything back. */
export async function DELETE(req: NextRequest) {
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ token }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    const cleared = await clearAntworten(await treffenDb(), parsed.data.token);
    return cleared ? json({ ok: true }) : json({ error: "missing" }, 404);
  } catch (error) {
    return failure(error);
  }
}

/** Public, with the personal link: take a suggested conversation off the list. */
export async function PATCH(req: NextRequest) {
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ token, decline: z.uuid() }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    const sql = await treffenDb();
    const guest = await gastByToken(sql, parsed.data.token);
    if (!guest) return json({ error: "missing" }, 404);
    return (await declineVerbindung(sql, guest.id, parsed.data.decline)) ? json({ ok: true }) : json({ error: "missing" }, 404);
  } catch (error) {
    return failure(error);
  }
}
