import "server-only";
import { listAnmeldungen, listVerknuepfungen } from "@/lib/feier-db";

/**
 * What the big screen at the party may show: names, portraits the hosts
 * uploaded, who is connected to whom and the topic of that connection. No
 * e-mail addresses, guest notes or status: everyone on the list is shown,
 * also guests who are unsure or declined.
 */
export type Kreis = {
  guests: { id: string; name: string; photo: string | null }[];
  links: { id: string; guests: string[]; reason: string; question: string; done: boolean }[];
};

export async function loadKreis(): Promise<Kreis> {
  const [rows, links] = await Promise.all([
    listAnmeldungen(),
    listVerknuepfungen(),
  ]);
  const guests = rows.map((row) => ({
    id: row.id,
    name: row.name,
    photo: row.photo ?? null,
  }));
  const there = new Set(guests.map((guest) => guest.id));
  return {
    guests,
    links: links
      .map((link) => ({
        id: link.id,
        guests: link.guests.filter((id) => there.has(id)),
        reason: link.reason,
        question: link.question ?? "",
        done: link.done,
      }))
      .filter((link) => link.guests.length >= 2),
  };
}
