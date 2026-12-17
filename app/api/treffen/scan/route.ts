import { NextRequest } from "next/server";
import { z } from "zod";
import { failure, json, read } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { ausPool, frageFuer } from "@/lib/treffen-ki";
import { SCAN_LIMIT, countScans, findScan, gastByTag, gastByToken, pairQuestion, rateScan, saveScan } from "@/lib/treffen-store";

export const dynamic = "force-dynamic";
/** Writing a question can take a few seconds. */
export const maxDuration = 30;

const token = z.string().regex(/^[A-Za-z0-9_-]{16,40}$/);
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * Public, but only for guests: someone scanned a name tag. The personal
 * link says who is asking, the tag who is being asked. Without a valid
 * link a tag reveals nothing, not even the name on it.
 */
export async function POST(req: NextRequest) {
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ token, tag: z.string().regex(/^[A-Za-z0-9_-]{6,16}$/) }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    const sql = await treffenDb();
    const [scanner, scanned] = await Promise.all([gastByToken(sql, parsed.data.token), gastByTag(sql, parsed.data.tag)]);
    if (!scanner) return json({ error: "unknown" }, 401);
    if (!scanned || scanned.event !== scanner.event) return json({ error: "missing" }, 404);
    if (scanned.id === scanner.id) return json({ self: true, name: firstName(scanner.name) });
    let scan = await findScan(sql, scanner.id, scanned.id);
    if (!scan) {
      if ((await countScans(sql, scanner.id)) >= SCAN_LIMIT) return json({ error: "limit" }, 429);
      const pair = [scanner.id, scanned.id].sort().join(":");
      // A question written beforehand for these two comes first. Only an event that chose the
      // cloud service has one written now; without AI it is always a general opener.
      const ready = scanner.ki === "aus" ? "" : await pairQuestion(sql, scanner.id, scanned.id);
      const written = ready ? { question: ready, source: "ki" as const } : scanner.ki === "extern" ? await frageFuer(pair, scanner.answers, scanned.answers) : ausPool(pair);
      scan = await saveScan(sql, { event: scanner.event, scanner: scanner.id, scanned: scanned.id, ...written });
    }
    return json({ scan: scan.id, name: firstName(scanned.name), question: scan.question, rating: scan.rating });
  } catch (error) {
    return failure(error);
  }
}

/** Public, for the guest who scanned: how well the question worked. */
export async function PATCH(req: NextRequest) {
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ token, scan: z.uuid(), rating: z.number().int().min(1).max(3) }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    const sql = await treffenDb();
    const scanner = await gastByToken(sql, parsed.data.token);
    if (!scanner) return json({ error: "unknown" }, 401);
    return (await rateScan(sql, parsed.data.scan, scanner.id, parsed.data.rating)) ? json({ ok: true }) : json({ error: "missing" }, 404);
  } catch (error) {
    return failure(error);
  }
}
