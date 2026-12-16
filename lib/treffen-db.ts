import "server-only";
import { db } from "@/lib/workspace/db";
import { purgeAbgelaufen, schema, type Sql } from "./treffen-store";

let ready: Promise<unknown> | null = null;
let swept = 0;
/** The database for the Treffen tables; they are created on first use. */
export async function treffenDb(): Promise<Sql> {
  const sql = db() as unknown as Sql;
  ready ??= schema(sql).catch((error) => {
    ready = null;
    throw error;
  });
  await ready;
  // The promise to delete must not depend on the daily run alone: whoever uses the tool also tidies up.
  if (Date.now() - swept > 10 * 60_000) {
    swept = Date.now();
    await purgeAbgelaufen(sql).catch((error) => console.error("treffen purge failed", error instanceof Error ? error.name : "unknown"));
  }
  return sql;
}
