type Person = { id: string; name: string };
type Group = { guests: string[]; done: boolean };
type Pair = { a: string; b: string; done: boolean };
export type Network = { people: Person[]; pairs: Pair[] };

/** One node per named RSVP. A group of three contributes three distinct pairs.
 * A completed introduction takes precedence over another pending suggestion. */
export function network(rows: (Person & { status: string })[], groups: Group[]): Network {
  const people = rows
    .filter(({ status }) => status === "sicher" || status === "angemeldet")
    .map(({ id, name }) => ({ id, name }));
  const present = new Set(people.map(({ id }) => id));
  const pairs = new Map<string, Pair>();
  for (const group of groups) {
    const ids = [...new Set(group.guests.filter(id => present.has(id)))].sort();
    ids.forEach((a, i) => {
      for (const b of ids.slice(i + 1)) {
        const key = JSON.stringify([a, b]);
        if (!pairs.has(key) || group.done) pairs.set(key, { a, b, done: group.done });
      }
    });
  }
  return { people, pairs: [...pairs.values()] };
}
