import "server-only";
import type { NextRequest } from "next/server";
import { authenticated } from "@/lib/auth";
import { treffenByKey, type Sql } from "@/lib/treffen-store";

export const HOST_KEY = /^[A-Za-z0-9_-]{32}$/;

/**
 * Who may run an event: anyone signed in to this site, or whoever holds the
 * event's own link (?key=). The link opens that one event and nothing else,
 * so customers never need the site password.
 */
export async function darf(req: NextRequest, sql: Sql, event: string) {
  if (await authenticated()) return true;
  const key = req.nextUrl.searchParams.get("key") ?? "";
  return HOST_KEY.test(key) && (await treffenByKey(sql, key)) === event;
}
