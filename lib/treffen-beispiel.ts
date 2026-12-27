import { randomBytes, randomUUID } from "node:crypto";
import { BEISPIEL } from "./treffen-beispiel-daten.ts";
import { GAESTE } from "./treffen-beispiel-gaeste.ts";
import { hauptfaden, seltenheit, brettGruende, brettWerte, urteile } from "./treffen-faden.ts";
import { karte } from "./treffen-karte.ts";
import { sichtbar, zusammen } from "./treffen-lesen.ts";
import { createTreffen, saveAntworten, saveScan, type Sql } from "./treffen-store.ts";
import { setGastgeber } from "./treffen-vorstellen.ts";

/** The example deletes itself like every event: this long after it was made, plus the usual day. */
const STUNDEN = 24;
/** The guest nobody has filled in yet. */
const FREI = "Alex Muster";
/** Invented too: they introduce a few guests in person. */
const GASTGEBER = ["Jule Anders", "Moritz Kern"];

/**
 * An evening to look at and try out, with invented guests. What the
 * language model found and wrote for them was recorded once from a real
 * run (treffen-beispiel-daten.ts), so it works with no computer attached;
 * the connections themselves are calculated here like for any event.
 * Two thirds of them are released, the rest waits to be looked through.
 */
export async function beispielabend(sql: Sql, now = new Date()) {
  const event = await createTreffen(sql, "Beispielabend", "Mit erfundenen Gästen", new Date(now.getTime() + STUNDEN * 3_600_000).toISOString());
  const guests = GAESTE.map((guest) => ({ ...guest, id: randomUUID(), token: randomBytes(16).toString("base64url"), card: karte(guest) }));
  for (const { id, token, card, name, welt, saetze } of guests) {
    await sql`INSERT INTO e23_treffen_gaeste (id, event, name, welt, token, tag) VALUES (${id}, ${event}, ${name}, ${welt}, ${token}, ${randomBytes(6).toString("base64url")})`;
    await saveAntworten(sql, token, saetze.map(([key, text, share = true]) => ({ key, text, share })), card);
  }
  // An empty seat, to try out the guest's side without overwriting anyone.
  await sql`INSERT INTO e23_treffen_gaeste (id, event, name, welt, token, tag) VALUES (${randomUUID()}, ${event}, ${FREI}, '', ${randomBytes(16).toString("base64url")}, ${randomBytes(6).toString("base64url")})`;
  const rare = seltenheit(guests.map((guest) => guest.card));
  const strong = [...BEISPIEL.paare].map((pair) => {
    const [a, b] = pair.wer.map((name) => guests.find((guest) => guest.name === name)!) as [(typeof guests)[number], (typeof guests)[number]];
    // Recorded as seen from the first name; stored as seen from the smaller id.
    const turned = a.id > b.id;
    const [x, y] = turned ? [b, a] : [a, b];
    const probe = turned && pair.probe ? { ...pair.probe, ab: pair.probe.ba, ba: pair.probe.ab } : pair.probe;
    const votes = pair.stimmen.map(([side, faden, s]) => [turned ? (side === "a" ? "b" : "a") : side, faden, s] as typeof pair.stimmen[number]);
    const board = brettWerte(brettGruende(x.card, y.card, rare));
    const werte = sichtbar(board, probe);
    const urteil = urteile({ karte: x.card, welt: x.welt }, { karte: y.card, welt: y.welt }, werte, zusammen(board, votes, probe));
    const vorstellung = (pair.vorstellung ?? "").replaceAll("{B}", turned ? "{A}" : "{B}");
    return { ...pair, vorstellung, a: x.id, b: y.id, probe, votes, urteil };
  });
  for (const { a, b, votes, probe } of strong) await sql`INSERT INTO e23_treffen_belege (id, event, a, b, stimmen, probe) VALUES (${randomUUID()}, ${event}, ${a}, ${b}, ${JSON.stringify(votes)}::jsonb, ${probe ? JSON.stringify(probe) : null}::jsonb)`;
  const chosen = strong.filter((pair) => pair.fragen.length).sort((x, y) => y.urteil.staerke - x.urteil.staerke);
  for (const [i, { a, b, urteil, anlass, fragen, vorstellung }] of chosen.entries()) {
    const { werte, staerke } = urteil;
    await sql`INSERT INTO e23_treffen_verbindungen (id, event, a, b, source, kind, strength, werte, anlass, question, fragen, vorstellung, approved) VALUES (${randomUUID()}, ${event}, ${a}, ${b}, 'ki', ${hauptfaden(werte)}, ${staerke}, ${JSON.stringify(werte)}::jsonb, ${anlass}, ${fragen[0]}, ${JSON.stringify(fragen)}::jsonb, ${vorstellung}, ${i < (chosen.length * 2) / 3})`;
  }
  // The evening has begun: most are there, some have talked, some of them by themselves.
  await sql`UPDATE e23_treffen_gaeste SET gelesen_at=now() WHERE event=${event}`;
  await sql`UPDATE e23_treffen SET phase='fertig', gefunden_at=now() WHERE id=${event}`;
  const there = guests.filter((_, i) => i % 4 !== 3).map((guest) => guest.id);
  await sql`UPDATE e23_treffen_gaeste SET checked_in_at=now() WHERE id = ANY(${there}::uuid[])`;
  const talked = chosen.slice(0, Math.ceil((chosen.length * 2) / 3)).filter(({ a, b }) => there.includes(a) && there.includes(b)).filter((_, i) => i % 2 === 0);
  const scans = [...talked.map(({ a, b, fragen }, i) => ({ a, b, question: fragen[0]!, source: "ki" as const, rating: i % 4 === 3 ? 2 : 3 })), { a: there[0]!, b: there[there.length - 1]!, question: "Welche kleine Sache macht dir im Alltag zuverlässig gute Laune?", source: "pool" as const, rating: 2 }];
  for (const { a, b, question, source, rating } of scans) {
    const scan = await saveScan(sql, { event, scanner: a, scanned: b, question, source });
    await sql`UPDATE e23_treffen_scans SET rating=${rating} WHERE id=${scan.id}`;
  }
  await setGastgeber(sql, event, GASTGEBER);
  return event;
}
