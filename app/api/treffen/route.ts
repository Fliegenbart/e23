import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { failure, json, read } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { addGaeste, createTreffen, deleteTreffen, removeGast } from "@/lib/treffen-store";

export const dynamic = "force-dynamic";

const input = z.union([
  z.object({ create: z.object({ name: z.string().trim().min(1).max(120), day: z.string().trim().max(40) }) }),
  z.object({ remove: z.uuid() }),
  z.object({ event: z.uuid(), names: z.array(z.string().trim().min(1).max(80)).min(1).max(400) }),
  z.object({ removeGuest: z.uuid() }),
]);

/** Internal: the hosts set up events and guest lists. Needs the site session. */
export async function POST(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const { body, refusal } = await read(req, 40_000);
  if (refusal) return refusal;
  const parsed = input.safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  const data = parsed.data;
  try {
    const sql = await treffenDb();
    if ("create" in data) return json({ id: await createTreffen(sql, data.create.name, data.create.day) });
    if ("remove" in data) await deleteTreffen(sql, data.remove);
    else if ("removeGuest" in data) await removeGast(sql, data.removeGuest);
    else return json({ added: await addGaeste(sql, data.event, data.names) });
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
