import "server-only";
import { neon } from "@neondatabase/serverless";
import { db } from "@/lib/workspace/db";
import { isNeon, postgres } from "./treffen-pg";
import { purgeAbgelaufen, schema, type Sql } from "./treffen-store";

let ready: Promise<unknown> | null = null;
let swept = 0;
/** The database for the Treffen tables; they are created on first use. */
export async function treffenDb(): Promise<Sql> {
  // Guest data can live in a database of its own, apart from everything else on this site.
  const own = process.env.TREFFEN_DATABASE_URL;
  // On the product's own server that is a plain Postgres next to the app, one per customer.
  const sql = own && !isNeon(own) ? postgres(own) : ((own ? neon(own) : db()) as unknown as Sql);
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
