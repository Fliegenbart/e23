import "server-only";
import { listAnmeldungen, listVerknuepfungen } from "@/lib/feier-db";

/**
 * What the big screen at the party may show: names and who is connected to
 * whom. No e-mail addresses, notes, reasons or who is unsure; guests who
 * declined are left out.
 */
export type Kreis = {
  guests: { id: string; name: string }[];
  links: { id: string; guests: string[]; done: boolean }[];
};

export async function loadKreis(): Promise<Kreis> {
  const [rows, links] = await Promise.all([listAnmeldungen(), listVerknuepfungen()]);
  const guests = rows
    .filter((row) => row.status !== "abgesagt")
    .map((row) => ({ id: row.id, name: row.name }));
  const there = new Set(guests.map((guest) => guest.id));
  return {
    guests,
    links: links
      .map((link) => ({
        id: link.id,
        guests: link.guests.filter((id) => there.has(id)),
        done: link.done,
      }))
      .filter((link) => link.guests.length >= 2),
  };
}
