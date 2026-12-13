import { randomBytes } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { json, local, pngFrom } from "../local";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The booth's gallery: labels guests chose to share ("Auch in die Galerie"),
 * shown at the party on the booth screen and the TV. They are stored as PNG
 * in the folder FOTOBOX_GALLERY names (e.g. ~/Fotobox-Galerie), outside the
 * repository; without it the gallery is off. Like the other booth routes it
 * answers only requests to 127.0.0.1 or localhost, so nothing leaves the Mac.
 * After the party the settings empty it with one click.
 */
const raw = (process.env.FOTOBOX_GALLERY ?? "").trim();
const dir = raw ? path.resolve(raw.startsWith("~/") ? path.join(homedir(), raw.slice(2)) : raw) : "";

/** Only files the booth wrote itself: time stamp, random part, .png. */
const NAME = /^(\d{13})-([0-9a-f]{8})\.png$/;

async function list() {
  try {
    const names = await readdir(dir);
    return names.filter((n) => NAME.test(n)).sort().reverse();
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  if (!dir || !local(req)) return json({ galerie: false, items: [] });
  const id = req.nextUrl.searchParams.get("id");
  if (id === null) return json({ galerie: true, items: (await list()).slice(0, 500) });
  if (!NAME.test(id)) return json({ error: "invalid" }, 400);
  try {
    const png = await readFile(path.join(dir, id));
    return new Response(new Uint8Array(png), {
      headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=31536000, immutable" },
    });
  } catch {
    return json({ error: "gone" }, 404);
  }
}

export async function POST(req: NextRequest) {
  if (!dir || !local(req)) return json({ error: "off" }, 404);
  const body = (await req.json().catch(() => null)) as { image?: unknown } | null;
  const png = pngFrom(body?.image);
  if (!png) return json({ error: "invalid" }, 400);
  const id = `${Date.now()}-${randomBytes(4).toString("hex")}.png`;
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, id), png);
  return json({ id });
}

/** `?id=…` takes one label out, `?all=1` empties the gallery. */
export async function DELETE(req: NextRequest) {
  if (!dir || !local(req)) return json({ error: "off" }, 404);
  const params = req.nextUrl.searchParams;
  const ids = params.get("all") === "1" ? await list() : [params.get("id") ?? ""];
  if (!ids.every((id) => NAME.test(id))) return json({ error: "invalid" }, 400);
  let removed = 0;
  for (const id of ids) {
    try {
      await unlink(path.join(dir, id));
      removed++;
    } catch {
      // Already gone.
    }
  }
  return json({ removed });
}
