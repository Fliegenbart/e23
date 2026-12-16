import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { failure, json, read } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { addGaeste, addVerbindung, clearZufall, createTreffen, deleteTreffen, fillVerbindungen, removeGast, removeVerbindung, setEnde, setHinweis, setWelt } from "@/lib/treffen-store";

export const dynamic = "force-dynamic";

const input = z.union([
  z.object({ create: z.object({ name: z.string().trim().min(1).max(120), day: z.string().trim().max(40), end: z.iso.datetime().nullish() }) }),
  z.object({ remove: z.uuid() }),
  z.object({ event: z.uuid(), names: z.array(z.string().trim().min(1).max(130)).min(1).max(400) }),
  z.object({ removeGuest: z.uuid() }),
  z.object({ event: z.uuid(), connect: z.tuple([z.uuid(), z.uuid()]) }),
  z.object({ removeLink: z.uuid() }),
  z.object({ event: z.uuid(), fill: z.literal(true) }),
  z.object({ event: z.uuid(), clearChance: z.literal(true) }),
  z.object({ event: z.uuid(), end: z.iso.datetime().nullable() }),
  z.object({ guest: z.uuid(), welt: z.string().trim().max(40) }),
  z.object({ link: z.uuid(), hint: z.string().trim().max(200) }),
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
    if ("create" in data) return json({ id: await createTreffen(sql, data.create.name, data.create.day, data.create.end ?? null) });
    if ("remove" in data) await deleteTreffen(sql, data.remove);
    else if ("removeGuest" in data) await removeGast(sql, data.removeGuest);
    else if ("removeLink" in data) await removeVerbindung(sql, data.removeLink);
    else if ("connect" in data) return (await addVerbindung(sql, data.event, ...data.connect)) ? json({ ok: true }) : json({ error: "invalid" }, 400);
    else if ("fill" in data) return json({ added: await fillVerbindungen(sql, data.event) });
    else if ("clearChance" in data) await clearZufall(sql, data.event);
    else if ("end" in data) await setEnde(sql, data.event, data.end);
    else if ("welt" in data) await setWelt(sql, data.guest, data.welt);
    else if ("hint" in data) await setHinweis(sql, data.link, data.hint);
    else return json({ added: await addGaeste(sql, data.event, data.names) });
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
