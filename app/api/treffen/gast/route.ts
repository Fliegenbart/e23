import { NextRequest } from "next/server";
import { z } from "zod";
import { failure, json, read } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { ANTWORT_MAX, bogenKeys } from "@/lib/treffen-fragen";
import { clearAntworten, declineVerbindung, gastByToken, saveAntworten } from "@/lib/treffen-store";

export const dynamic = "force-dynamic";

const token = z.string().regex(/^[A-Za-z0-9_-]{16,40}$/);
const input = z.object({
  token,
  answers: z
    .array(z.object({ key: z.enum(bogenKeys), text: z.string().trim().max(ANTWORT_MAX), share: z.boolean() }))
    .max(bogenKeys.length),
  /** The guest's own link to a profile or website; never fetched automatically. */
  profile: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(300)]),
});

/** Public, but only with a guest's personal link: save the answers. Saving is the consent. */
export async function POST(req: NextRequest) {
  const { body, refusal } = await read(req, 8000);
  if (refusal) return refusal;
  const parsed = input.safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  const answers = parsed.data.answers.filter((entry, index, all) => entry.text && all.findIndex((other) => other.key === entry.key) === index);
  try {
    const saved = await saveAntworten(await treffenDb(), parsed.data.token, answers, parsed.data.profile);
    return saved ? json({ ok: true }) : json({ error: "missing" }, 404);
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
