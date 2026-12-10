import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import {
  addVerknuepfung,
  deleteVerknuepfung,
  setVerknuepfungDone,
} from "@/lib/feier-db";
import { failure, json, read } from "@/lib/feier-http";

export const dynamic = "force-dynamic";

const link = z.object({
  guests: z.array(z.uuid()).min(2).max(8),
  reason: z.string().trim().max(300),
  question: z.string().trim().max(200).default(""),
  host: z.string().trim().max(80),
});
/**
 * One connection from the form, or several at once from the import. Guests
 * that are connected already get their connection updated.
 */
const input = z.object({ items: z.array(link).min(1).max(30) });

/** Internal: connect guests who should talk to each other. Needs the site session. */
export async function POST(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const { body, refusal } = await read(req, 40000);
  if (refusal) return refusal;
  const parsed = input.safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    const saved = [];
    for (const item of parsed.data.items) {
      const row = await addVerknuepfung(item);
      if (row) saved.push(row);
    }
    return saved.length
      ? json({ ok: true, saved, skipped: parsed.data.items.length - saved.length })
      : json({ error: "invalid" }, 400);
  } catch (error) {
    return failure(error);
  }
}

/** Internal: tick off a connection once the guests have been introduced. */
export async function PATCH(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ id: z.uuid(), done: z.boolean() }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    return (await setVerknuepfungDone(parsed.data.id, parsed.data.done))
      ? json({ ok: true })
      : json({ error: "missing" }, 404);
  } catch (error) {
    return failure(error);
  }
}

/** Internal: remove a connection. Already gone counts as done. */
export async function DELETE(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ id: z.uuid() }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    await deleteVerknuepfung(parsed.data.id);
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
