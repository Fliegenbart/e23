import { auswahl } from "@/lib/feier-fragen";
import { amBildschirm, einstiege, nachWelt, type Welt } from "@/lib/treffen-fragen";
import { listBegegnungen, listTreffen } from "@/lib/treffen-store";
import type { Sql } from "@/lib/treffen-store";

/** Everything the big screen shows for one event; null when the event does not exist. */
export async function loadWelt(sql: Sql, event: string): Promise<Welt | null> {
  const found = (await listTreffen(sql)).find((entry) => entry.id === event);
  if (!found) return null;
  const { guests, links } = await listBegegnungen(sql, event);
  return { name: found.name, guests: nachWelt(guests), links: links.map(({ id, guests, done, chance, ...text }) => ({ id, guests, done, chance, ...amBildschirm(text, auswahl(einstiege, id)) })) };
}
