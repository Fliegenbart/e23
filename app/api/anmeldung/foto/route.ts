import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { failure, json, read } from "@/lib/feier-http";
import { deleteFoto, getFoto, setFoto } from "@/lib/feier-db";

export const dynamic = "force-dynamic";

/** Internal: a guest's portrait. Only for people signed in to the site. */
export async function GET(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const id = z.uuid().safeParse(req.nextUrl.searchParams.get("id"));
  if (!id.success) return json({ error: "invalid" }, 400);
  try {
    const foto = await getFoto(id.data);
    if (!foto) return json({ error: "missing" }, 404);
    return new Response(Buffer.from(foto.image, "base64"), {
      headers: {
        "Content-Type": foto.mime,
        // The address carries a version, so the browser may keep the picture.
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return failure(error);
  }
}

const upload = z.object({
  id: z.uuid(),
  /** A data address as the browser's canvas produces it. */
  image: z
    .string()
    .max(120000)
    .regex(/^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/]+=*$/),
});

/** The bytes must really be a JPEG or WebP, whatever the label says. */
function real(mime: string, base64: string) {
  const head = Buffer.from(base64.slice(0, 24), "base64");
  return mime === "image/jpeg"
    ? head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
    : head.subarray(0, 4).toString("latin1") === "RIFF" &&
        head.subarray(8, 12).toString("latin1") === "WEBP";
}

/** Internal: set or replace a guest's portrait. Needs the site session. */
export async function PUT(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const { body, refusal } = await read(req, 130000);
  if (refusal) return refusal;
  const parsed = upload.safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  const [label, base64] = parsed.data.image.split(",");
  const mime = label.includes("webp") ? "image/webp" : "image/jpeg";
  if (!real(mime, base64)) return json({ error: "invalid" }, 400);
  try {
    const photo = await setFoto(parsed.data.id, mime, base64);
    return photo ? json({ ok: true, photo }) : json({ error: "missing" }, 404);
  } catch (error) {
    return failure(error);
  }
}

/** Internal: remove a guest's portrait. Needs the site session. */
export async function DELETE(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ id: z.uuid() }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    await deleteFoto(parsed.data.id);
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
