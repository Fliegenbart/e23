import { auswahl } from "@/lib/feier-fragen";
import { einstiege, nachWelt, type Welt } from "@/lib/treffen-fragen";
import { listBegegnungen, listTreffen } from "@/lib/treffen-store";
import type { Sql } from "@/lib/treffen-store";

/** Everything the big screen shows for one event; null when the event does not exist. */
export async function loadWelt(sql: Sql, event: string): Promise<Welt | null> {
  const found = (await listTreffen(sql)).find((entry) => entry.id === event);
  if (!found) return null;
  const { guests, links } = await listBegegnungen(sql, event);
  return { name: found.name, guests: nachWelt(guests), links: links.map((link) => ({ ...link, questions: auswahl(einstiege, link.id) })) };
}
