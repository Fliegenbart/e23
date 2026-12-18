import "server-only";
import { hosts, listAnmeldungen, listVerknuepfungen, type Host } from "@/lib/feier-db";
import { fragenFuer } from "@/lib/feier-fragen";

/**
 * What the big screen at the party may show: names, portraits the hosts
 * uploaded, which host they come from, who is connected to whom and the
 * questions for that connection (from the shared pool, not written per guest).
 * No e-mail addresses, guest notes or the hosts' topic notes. Everyone on
 * the list is shown, also guests who are unsure or declined; of the status
 * the screen only learns whether a guest declined.
 */
export type Kreis = {
  guests: {
    id: string;
    name: string;
    photo: string | null;
    host: Host | "";
    /** Not declined: may be suggested to a guest who has no connection yet. */
    coming: boolean;
    /** Only at events where guests come from named worlds. */
    welt?: string;
    /** Only at events where a scan checks guests in. */
    present?: boolean;
  }[];
  links: { id: string; guests: string[]; questions: string[]; done: boolean; chance?: boolean; hint?: string }[];
};

export async function loadKreis(): Promise<Kreis> {
  const [rows, links] = await Promise.all([
    listAnmeldungen(),
    listVerknuepfungen(),
  ]);
  // Until the hosts say whose contact a guest is, the host who introduces
  // them most often in their connections stands in.
  const votes = new Map<string, Map<Host, number>>();
  for (const link of links) {
    const host = hosts.find((name) => name === link.host.trim().toLowerCase());
    if (!host) continue;
    for (const id of link.guests) {
      const count = votes.get(id) ?? new Map<Host, number>();
      count.set(host, (count.get(host) ?? 0) + 1);
      votes.set(id, count);
    }
  }
  const likely = (id: string): Host | "" =>
    [...(votes.get(id) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  const guests = rows.map((row) => ({
    id: row.id,
    name: row.name,
    photo: row.photo ?? null,
    host: row.host || likely(row.id),
    coming: row.status !== "abgesagt",
  }));
  const there = new Set(guests.map((guest) => guest.id));
  return {
    guests,
    links: links
      .map((link) => ({
        id: link.id,
        guests: link.guests.filter((id) => there.has(id)),
        questions: fragenFuer(link.id),
        done: link.done,
      }))
      .filter((link) => link.guests.length >= 2),
  };
}
