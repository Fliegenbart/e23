import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authenticated } from "@/lib/auth";
import { ensureWall } from "@/lib/wall";
import { maxLength } from "@/lib/wall-shared";
import { documentText, maxUpload } from "@/lib/wall-upload";
import { db } from "@/lib/workspace/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

/** A document becomes a text on the wall: its words are read out, the file is dropped. */
export async function POST(req: NextRequest) {
  if (!(await authenticated()))
    return json({ error: "Bitte melde dich erneut an." }, 401);
  try {
    const origin = req.headers.get("origin");
    if (!origin || new URL(origin).host !== req.headers.get("host"))
      return json({ error: "Anfrage nicht erlaubt." }, 403);
  } catch {
    return json({ error: "Anfrage nicht erlaubt." }, 403);
  }
  if (Number(req.headers.get("content-length") ?? 0) > maxUpload + 20000)
    return json({ error: "Die Datei ist zu groß (höchstens 4 MB)." }, 413);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ error: "Ungültiges Format." }, 400);
  }
  const file = form.get("file");
  if (!(file instanceof File) || !file.size)
    return json({ error: "Bitte eine Datei auswählen." }, 400);
  if (file.size > maxUpload)
    return json({ error: "Die Datei ist zu groß (höchstens 4 MB)." }, 413);
  const x = Number(form.get("x"));
  const y = Number(form.get("y"));
  if (![x, y].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e7))
    return json({ error: "Ungültige Eingabe." }, 400);
  const author = String(form.get("author") ?? "").trim().slice(0, 80);
  const name = file.name.replace(/[\u0000-\u001f]/g, "").slice(0, 200);

  let text: string;
  try {
    text = await documentText(file);
  } catch (error) {
    return json(
      {
        error:
          error instanceof Error && error.message === "TYPE"
            ? "Dieses Format kann die Wand nicht lesen. Möglich sind PDF, Word (.docx) und Textdateien (.txt, .md)."
            : "Die Datei ließ sich nicht lesen. Ist sie beschädigt oder mit einem Passwort geschützt?",
      },
      422,
    );
  }
  if (!text)
    return json(
      {
        error:
          "In der Datei wurde kein Text gefunden. Gescannte Seiten ohne Texterkennung kann die Wand nicht lesen.",
      },
      422,
    );
  // The file name is the headline unless the document brings its own first line.
  const title = name.replace(/\.[a-z0-9]+$/i, "");
  const body = text.split("\n", 1)[0].length <= 120 ? text : `${title}\n\n${text}`;
  if (body.length > maxLength)
    return json(
      {
        error: `Das Dokument enthält ${body.length.toLocaleString("de-DE")} Zeichen. Die Wand nimmt höchstens ${maxLength.toLocaleString("de-DE")} je Text – bitte in Teilen hochladen.`,
      },
      413,
    );
  try {
    await ensureWall();
    const id = randomUUID();
    await db()`INSERT INTO e23_wall(id, body, author, source, x, y) VALUES(${id}, ${body}, ${author}, ${name}, ${x}, ${y})`;
    return json({ id, length: body.length }, 201);
  } catch (error) {
    console.error(
      "wall upload failed",
      error instanceof Error ? error.name : "unknown",
    );
    return json(
      { error: "Die Wand ist gerade nicht erreichbar. Bitte versuche es erneut." },
      503,
    );
  }
}
