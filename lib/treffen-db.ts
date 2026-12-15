import "server-only";
import { db } from "@/lib/workspace/db";
import { schema, type Sql } from "./treffen-store";

let ready: Promise<unknown> | null = null;
/** The database for the Treffen tables; they are created on first use. */
export async function treffenDb(): Promise<Sql> {
  const sql = db() as unknown as Sql;
  ready ??= schema(sql).catch((error) => {
    ready = null;
    throw error;
  });
  await ready;
  return sql;
}
