import type { NextRequest } from "next/server";

/**
 * The booth's routes answer only the laptop the booth runs on: requests to
 * 127.0.0.1 or localhost, from a page on 127.0.0.1 or localhost.
 */
export function local(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (host !== "127.0.0.1" && host !== "localhost") return false;
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      const o = new URL(origin).hostname;
      if (o !== "127.0.0.1" && o !== "localhost") return false;
    } catch {
      return false;
    }
  }
  return true;
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const PNG = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/;

/** A PNG sent as a data URL, or null. */
export function pngFrom(value: unknown, maxLength = 4_000_000) {
  const match = typeof value === "string" && value.length < maxLength ? PNG.exec(value) : null;
  if (!match) return null;
  const png = Buffer.from(match[1], "base64");
  return png.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ? png : null;
}
