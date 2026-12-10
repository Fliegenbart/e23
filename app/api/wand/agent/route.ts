import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { dismissHint, requestRun } from "@/lib/wall-agent";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("run") }),
  z.object({ action: z.literal("dismiss"), id: z.uuid() }),
]);

/**
 * Someone signed in asks the AI to read now, or sets a hint aside. Reading is
 * only requested here: the computer running the AI takes it on its next visit.
 */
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
  if (!req.headers.get("content-type")?.includes("application/json"))
    return json({ error: "Ungültiges Format." }, 415);
  let input: unknown;
  try {
    input = JSON.parse((await req.text()).slice(0, 1000));
  } catch {
    return json({ error: "Ungültige Eingabe." }, 400);
  }
  const parsed = action.safeParse(input);
  if (!parsed.success) return json({ error: "Ungültige Eingabe." }, 400);
  try {
    if (parsed.data.action === "run") {
      if (!process.env.WALL_WORKER_KEY)
        return json({ error: "Die KI ist noch nicht eingerichtet." }, 503);
      await requestRun();
      return json({
        note: "Angefragt. Der Rechner mit der KI holt die Texte beim nächsten Nachfragen ab, meist innerhalb von zehn Minuten.",
      });
    }
    return (await dismissHint(parsed.data.id))
      ? json({ id: parsed.data.id })
      : json({ error: "Dieser Hinweis wurde nicht gefunden." }, 404);
  } catch {
    return json(
      { error: "Die Wand ist gerade nicht erreichbar. Bitte versuche es erneut." },
      503,
    );
  }
}
