import { NextRequest } from "next/server";
import { z } from "zod";
import { failure, json, read } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { kostprobe } from "@/lib/treffen-ki";
import { gastByToken } from "@/lib/treffen-store";

export const dynamic = "force-dynamic";
/** Writing a question can take a few seconds. */
export const maxDuration = 30;

/**
 * Public, with the personal link: a question others might ask this guest,
 * for the guest alone. Written from what is stored, so never before they
 * agreed, and only for events that chose the AI service. Nothing is kept.
 */
export async function POST(req: NextRequest) {
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{16,40}$/) }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    const guest = await gastByToken(await treffenDb(), parsed.data.token);
    if (!guest) return json({ error: "missing" }, 404);
    return json({ question: guest.ki === "extern" && guest.consented ? await kostprobe(guest.id, guest.answers) : null });
  } catch (error) {
    return failure(error);
  }
}
