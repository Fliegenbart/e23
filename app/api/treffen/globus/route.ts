import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { failure, json } from "@/lib/feier-http";
import { treffenDb } from "@/lib/treffen-db";
import { listBegegnungen, listTreffen } from "@/lib/treffen-store";

export const dynamic = "force-dynamic";

/** Internal: guests and scans of one event for the globe, fetched again every few seconds. */
export async function GET(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const event = z.uuid().safeParse(req.nextUrl.searchParams.get("event"));
  if (!event.success) return json({ error: "invalid" }, 400);
  try {
    const sql = await treffenDb();
    const found = (await listTreffen(sql)).find((entry) => entry.id === event.data);
    if (!found) return json({ error: "missing" }, 404);
    return json({ name: found.name, ...(await listBegegnungen(sql, event.data)) });
  } catch (error) {
    return failure(error);
  }
}
