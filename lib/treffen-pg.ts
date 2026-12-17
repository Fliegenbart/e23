import "server-only";
import { Pool } from "pg";
import type { Sql } from "./treffen-store";

const pools = new Map<string, Pool>();

/**
 * An ordinary Postgres server (the product's own machine) behind the same
 * tagged-template shape as the Neon client: values travel as parameters, rows come back.
 */
export function postgres(url: string): Sql {
  let pool = pools.get(url);
  if (!pool) {
    pool = new Pool({ connectionString: url, max: 8, idleTimeoutMillis: 30_000 });
    // A dropped idle connection must not take the process down.
    pool.on("error", (error) => console.error("treffen database connection lost", error.name));
    pools.set(url, pool);
  }
  const ready = pool;
  return async (strings, ...values) => (await ready.query(strings.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
}

/** Neon is reached over HTTPS; every other host speaks the Postgres protocol. */
export function isNeon(url: string) {
  try {
    return new URL(url).hostname.endsWith(".neon.tech");
  } catch {
    return true;
  }
}
