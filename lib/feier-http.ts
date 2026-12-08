import "server-only";
import { NextRequest, NextResponse } from "next/server";

/** Shared by the Weihnachtsfeier API routes: answers are never cached. */
export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Same-origin JSON only; returns the parsed body or the refusal to send. */
export async function read(req: NextRequest, limit = 4000) {
  try {
    const origin = req.headers.get("origin");
    if (!origin || new URL(origin).host !== req.headers.get("host"))
      return { refusal: json({ error: "forbidden" }, 403) };
  } catch {
    return { refusal: json({ error: "forbidden" }, 403) };
  }
  if (!req.headers.get("content-type")?.includes("application/json"))
    return { refusal: json({ error: "invalid" }, 415) };
  const raw = await req.text();
  if (raw.length > limit) return { refusal: json({ error: "invalid" }, 413) };
  try {
    return { body: JSON.parse(raw) as unknown };
  } catch {
    return { refusal: json({ error: "invalid" }, 400) };
  }
}

export function failure(error: unknown) {
  console.error(
    "feier request failed",
    error instanceof Error ? error.name : "unknown",
  );
  return json({ error: "unavailable" }, 503);
}
