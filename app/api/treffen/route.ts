import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { failure, json, read } from "@/lib/feier-http";
import { bilde, lese, saal, schreibe, vorschau } from "@/lib/treffen-auftrag";
import { treffenDb } from "@/lib/treffen-db";
import { arbeite, claudeBereit } from "@/lib/treffen-ki";
import { KI_MODI, addGaeste, addVerbindung, approveVerbindung, clearZufall, createTreffen, deleteTreffen, fillVerbindungen, listTreffen, removeGast, removeVerbindung, setEnde, setFrage, setHinweis, setKi, setRegler, setWelt } from "@/lib/treffen-store";
import { PRO_GAST_MAX } from "@/lib/treffen-wahl";
import { darf } from "@/lib/treffen-zugang";

export const dynamic = "force-dynamic";

const event = z.uuid();
const regler = z.object({ pro: z.number().int().min(1).max(PRO_GAST_MAX), schwelle: z.number().int().min(0).max(100) });
const input = z.union([
  z.object({ create: z.object({ name: z.string().trim().min(1).max(120), day: z.string().trim().max(40), end: z.iso.datetime().nullish() }) }),
  z.object({ event, remove: z.literal(true) }),
  z.object({ event, names: z.array(z.string().trim().min(1).max(130)).min(1).max(400) }),
  z.object({ event, removeGuest: z.uuid() }),
  z.object({ event, connect: z.tuple([z.uuid(), z.uuid()]) }),
  z.object({ event, removeLink: z.uuid() }),
  z.object({ event, fill: z.literal(true) }),
  z.object({ event, clearChance: z.literal(true) }),
  z.object({ event, end: z.iso.datetime().nullable() }),
  z.object({ event, guest: z.uuid(), welt: z.string().trim().max(40) }),
  z.object({ event, link: z.uuid(), hint: z.string().trim().max(200) }),
  z.object({ event, ki: z.enum(KI_MODI) }),
  z.object({ event, lesen: z.enum(["neue", "alle"]) }),
  z.object({ event, vorschau: regler }),
  z.object({ event, bilden: regler }),
  z.object({ event, saal: z.object({ pro: z.number().int().min(1).max(PRO_GAST_MAX) }) }),
  z.object({ event, link: z.uuid(), question: z.string().trim().max(240) }),
  z.object({ event, neu: z.uuid() }),
  z.object({ event, approve: z.union([z.uuid(), z.literal("alle")]) }),
]);

/**
 * The hosts set up events and guest lists. Needs the site session, or for
 * one event its own link (see lib/treffen-zugang); every change names its
 * event and only reaches rows of that event.
 */
export async function POST(req: NextRequest) {
  const { body, refusal } = await read(req, 40_000);
  if (refusal) return refusal;
  const parsed = input.safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  const data = parsed.data;
  try {
    const sql = await treffenDb();
    if ("create" in data) {
      if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
      return json({ id: await createTreffen(sql, data.create.name, data.create.day, data.create.end ?? null) });
    }
    if (!(await darf(req, sql, data.event))) return json({ error: "unauthorized" }, 401);
    if ("remove" in data) await deleteTreffen(sql, data.event);
    else if ("removeGuest" in data) await removeGast(sql, data.event, data.removeGuest);
    else if ("removeLink" in data) await removeVerbindung(sql, data.event, data.removeLink);
    else if ("connect" in data) return (await addVerbindung(sql, data.event, ...data.connect)) ? json({ ok: true }) : json({ error: "invalid" }, 400);
    else if ("fill" in data) {
      // One more than the slider gives from the questionnaires: a place for chance.
      const each = ((await listTreffen(sql)).find((entry) => entry.id === data.event)?.pro_gast ?? 2) + 1;
      return json({ added: await fillVerbindungen(sql, data.event, Math.random, each) });
    }
    else if ("clearChance" in data) await clearZufall(sql, data.event);
    else if ("end" in data) await setEnde(sql, data.event, data.end);
    else if ("welt" in data) await setWelt(sql, data.event, data.guest, data.welt);
    else if ("hint" in data) await setHinweis(sql, data.event, data.link, data.hint);
    else if ("ki" in data) await setKi(sql, data.event, data.ki);
    else if ("question" in data) await setFrage(sql, data.event, data.link, data.question);
    else if ("lesen" in data || "vorschau" in data || "bilden" in data || "saal" in data || "neu" in data) {
      // Everything that reads questionnaires needs an event that uses AI.
      const found = (await listTreffen(sql)).find((entry) => entry.id === data.event);
      if (!found || found.ki === "aus") return json({ error: "invalid" }, 400);
      if (found.ki === "extern") {
        // The AI service reads the whole room and writes for each pair; the work runs on after the answer.
        if (!("saal" in data || "neu" in data)) return json({ error: "invalid" }, 400);
        if (!claudeBereit()) return json({ error: "kein-schluessel" }, 503);
        if ("saal" in data) {
          await setRegler(sql, data.event, data.saal.pro, found.schwelle);
          await saal(sql, data.event);
        } else if (!(await schreibe(sql, data.event, data.neu))) return json({ error: "invalid" }, 400);
        arbeite(sql, data.event);
        return json({ ok: true });
      }
      if ("saal" in data) return json({ error: "invalid" }, 400);
      if ("lesen" in data) return json({ added: await lese(sql, data.event, data.lesen === "alle") });
      if ("vorschau" in data) return json({ vorschau: await vorschau(sql, data.event, data.vorschau) });
      if ("neu" in data) return (await schreibe(sql, data.event, data.neu)) ? json({ ok: true }) : json({ error: "invalid" }, 400);
      await setRegler(sql, data.event, data.bilden.pro, data.bilden.schwelle);
      return json({ added: await bilde(sql, data.event, data.bilden) });
    } else if ("approve" in data) await approveVerbindung(sql, data.event, data.approve === "alle" ? null : data.approve);
    else return json({ added: await addGaeste(sql, data.event, data.names) });
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
