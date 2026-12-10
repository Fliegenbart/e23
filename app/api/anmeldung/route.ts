import { NextRequest } from "next/server";
import { z } from "zod";
import { authenticated } from "@/lib/auth";
import { failure, json, read } from "@/lib/feier-http";
import {
  addManual,
  deleteAnmeldung,
  answers,
  hosts,
  manualAnswers,
  saveAnmeldung,
  setAttended,
  setHost,
  setName,
  setAnswer,
} from "@/lib/feier-db";

export const dynamic = "force-dynamic";

const input = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.email().max(200),
  guests: z.number().int().min(1).max(5),
  note: z.string().trim().max(500),
  lang: z.enum(["de", "en"]),
  /** Honeypot: hidden from people, so only bots fill it in. */
  website: z.string().max(200),
});

/** Public sign-up for the Weihnachtsfeier; replies with a code the form translates. */
export async function POST(req: NextRequest) {
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = input.safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  const { website, ...data } = parsed.data;
  // Bots get a friendly answer and nothing is stored.
  if (website) return json({ ok: true });
  try {
    const result = await saveAnmeldung({ ...data, email: data.email.toLowerCase() });
    return result === "saved" ? json({ ok: true }) : json({ error: "full" }, 409);
  } catch (error) {
    return failure(error);
  }
}

const change = z.union([
  z.object({ id: z.uuid(), attended: z.boolean() }),
  z.object({ id: z.uuid(), answer: z.enum(answers) }),
  z.object({ id: z.uuid(), name: z.string().trim().min(1).max(80) }),
  z.object({ id: z.uuid(), host: z.enum(["", ...hosts]) }),
]);

/** Internal: mark who actually came, or move an entry to zugesagt, unsicher or abgesagt. Needs the site session. */
export async function PATCH(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = change.safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    if ("attended" in parsed.data)
      return (await setAttended(parsed.data.id, parsed.data.attended))
        ? json({ ok: true })
        : json({ error: "missing" }, 404);
    if ("host" in parsed.data)
      return (await setHost(parsed.data.id, parsed.data.host))
        ? json({ ok: true })
        : json({ error: "missing" }, 404);
    if ("name" in parsed.data)
      return (await setName(parsed.data.id, parsed.data.name))
        ? json({ ok: true, name: parsed.data.name })
        : json({ error: "missing" }, 404);
    const status = await setAnswer(parsed.data.id, parsed.data.answer);
    return status ? json({ ok: true, status }) : json({ error: "missing" }, 404);
  } catch (error) {
    return failure(error);
  }
}

const manual = z.object({
  name: z.string().trim().min(1).max(80),
  guests: z.number().int().min(1).max(5),
  note: z.string().trim().max(500),
  answer: z.enum(manualAnswers),
});

/** Internal: add a guest by hand who has not signed up. Needs the site session. */
export async function PUT(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = manual.safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    const row = await addManual(parsed.data);
    return row
      ? json({ ok: true, id: row.id, status: row.status, created_at: row.created_at })
      : json({ error: "full" }, 409);
  } catch (error) {
    return failure(error);
  }
}

/** Internal: delete one sign-up. Needs the site session. */
export async function DELETE(req: NextRequest) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  const { body, refusal } = await read(req);
  if (refusal) return refusal;
  const parsed = z.object({ id: z.uuid() }).safeParse(body);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  try {
    // Already gone counts as done: the entry is not there either way.
    await deleteAnmeldung(parsed.data.id);
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
