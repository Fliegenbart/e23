import { spawn } from "node:child_process";
import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Direct printing for the photo booth: the label goes to the DYMO through
 * the Mac's own print system (CUPS, `lp`), without a print dialog.
 *
 * Only on the laptop the booth runs on: it is off unless FOTOBOX_PRINTER
 * names a printer (`lpstat -p` lists the names), and it answers only
 * requests to 127.0.0.1 or localhost. Without it the page falls back to the
 * browser's print dialog.
 */
const printer = process.env.FOTOBOX_PRINTER?.trim() ?? "";
/** The paper as CUPS names it, e.g. from `lpoptions -p <printer> -l`. */
const media = process.env.FOTOBOX_MEDIA?.trim() ?? "";
/** Further `-o` options, separated by spaces, e.g. "DymoPrintQuality=Graphics". */
const extra = (process.env.FOTOBOX_LP_OPTIONS ?? "").split(/\s+/).filter(Boolean);

function local(req: NextRequest) {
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

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: NextRequest) {
  return json({ direct: Boolean(printer) && local(req), printer: local(req) ? printer : "" });
}

const PNG = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/;

export async function POST(req: NextRequest) {
  if (!printer || !local(req)) return json({ error: "off" }, 404);
  const body = (await req.json().catch(() => null)) as { image?: unknown; copies?: unknown } | null;
  const match = typeof body?.image === "string" && body.image.length < 4_000_000 ? PNG.exec(body.image) : null;
  if (!match) return json({ error: "invalid" }, 400);
  const png = Buffer.from(match[1], "base64");
  if (png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return json({ error: "invalid" }, 400);
  const copies = Math.min(3, Math.max(1, Number(body?.copies) || 1));

  // No fit-to-page: that stretches the image over the whole label, and the
  // printer cuts off what lies outside its printable area (most of all at the
  // top). Without it the driver places the image in that area, and the booth
  // renders it at exactly that size, so it lands 1:1.
  const args = ["-d", printer, "-n", String(copies), "-t", "E23 Fotobox"];
  if (media) args.push("-o", `media=${media}`);
  for (const option of extra) args.push("-o", option);
  args.push("-");

  const result = await new Promise<{ ok: boolean; out: string }>((resolve) => {
    const child = spawn("lp", args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("error", (error) => resolve({ ok: false, out: error.message }));
    child.on("close", (code) => resolve({ ok: code === 0, out: out.trim() }));
    child.stdin.end(png);
  });
  if (!result.ok) {
    console.error("fotobox print failed", result.out);
    return json({ error: "print", detail: result.out.slice(0, 300) }, 502);
  }
  return json({ ok: true, job: result.out.slice(0, 200) });
}
