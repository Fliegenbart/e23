import "server-only";
import { listAnmeldungen, listVerknuepfungen, type Host } from "@/lib/feier-db";

/**
 * What the big screen at the party may show: names, portraits the hosts
 * uploaded, which host they come from, who is connected to whom and the
 * question for that connection.
 * No e-mail addresses, guest notes, status or the hosts' topic notes:
 * everyone on the list is shown, also guests who are unsure or declined.
 */
export type Kreis = {
  guests: { id: string; name: string; photo: string | null; host: Host | "" }[];
  links: { id: string; guests: string[]; questions: string[]; done: boolean }[];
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
    host: row.host ?? "",
  }));
  const there = new Set(guests.map((guest) => guest.id));
  return {
    guests,
    links: links
      .map((link) => ({
        id: link.id,
        guests: link.guests.filter((id) => there.has(id)),
        questions: (link.question ?? "")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 3),
        done: link.done,
      }))
      .filter((link) => link.guests.length >= 2),
  };
}
