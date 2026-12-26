import { karte, thema } from "./treffen-karte.ts";
import type { Gast, Sql } from "./treffen-store.ts";

/** Below this many boards a number would point at a person. */
const AB = 5;

/**
 * What a guest learns about the room right after saving, from the board
 * alone: that someone is curious about what they know, that someone has
 * done what they would like to hear about. Never who, and nothing at all
 * while the room is small.
 */
export async function resonanz(sql: Sql, guest: Pick<Gast, "id" | "event" | "karte">): Promise<string[]> {
  const rows = (await sql`SELECT karte FROM e23_treffen_gaeste WHERE event=${guest.event} AND id<>${guest.id} AND consent_at IS NOT NULL AND karte<>'{}'::jsonb`) as { karte: unknown }[];
  if (rows.length < AB) return [];
  const others = rows.map((row) => karte(row.karte));
  const lines: string[] = [];
  const answer = guest.karte.neugierig.map((id) => ({ id, n: others.filter((other) => other.kann.includes(id)).length })).sort((a, b) => b.n - a.n)[0];
  if (answer?.n) lines.push(`${answer.n === 1 ? "Jemand kann" : `${answer.n} Gäste können`} dir etwas erzählen von: ${thema(answer.id).name}.`);
  const wanted = guest.karte.kann.map((id) => ({ id, n: others.filter((other) => other.neugierig.includes(id)).length })).sort((a, b) => b.n - a.n)[0];
  if (wanted?.n) lines.push(`${wanted.n === 1 ? "Jemand ist" : `${wanted.n} Gäste sind`} neugierig auf etwas, das du kennst: ${thema(wanted.id).name}.`);
  const alone = guest.karte.kann.find((id) => !others.some((other) => other.kann.includes(id)));
  if (alone && lines.length < 2) lines.push(`Damit bist du bisher allein im Raum: ${thema(alone).name}. Man wird dich danach fragen.`);
  return lines;
}
