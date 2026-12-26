// Run with: node --experimental-strip-types --test tests/treffen-store.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import * as store from "../lib/treffen-store.ts";
import { amBildschirm, bogen, knapp } from "../lib/treffen-fragen.ts";
import { karte } from "../lib/treffen-karte.ts";

/** The same tagged-template shape as the real database client. */
async function database() {
  const pg = new PGlite();
  const sql: store.Sql = async (strings, ...values) =>
    (await pg.query(strings.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
  await store.schema(sql);
  await store.schema(sql); // setting up twice must be harmless
  return sql;
}

test("an event with guests, answers, scans and ratings", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "12. März");
  assert.equal(await store.addGaeste(sql, event, ["Clara Öztürk", "Jonas Beispiel"]), 2);
  const [clara, jonas] = await store.listGaeste(sql, event);
  assert.equal(clara!.name, "Clara Öztürk");
  assert.equal(clara!.answered, false);
  assert.notEqual(clara!.token, jonas!.token);
  assert.notEqual(clara!.tag, jonas!.tag);

  assert.equal(
    await store.saveAntworten(
      sql,
      clara!.token,
      [
        { key: "arbeit", text: "Ich baue eine Druckerei um.", share: true },
        { key: "privat", text: "Meine Tochter kommt in die Schule.", share: false },
      ],
    ),
    true,
  );
  assert.equal(await store.saveAntworten(sql, "gibt-es-nicht-0000", []), false);
  const loaded = await store.gastByToken(sql, clara!.token);
  assert.equal(loaded!.consented, true);
  assert.equal(loaded!.event_name, "Empfang");
  assert.equal(loaded!.answers.length, 2);
  assert.equal((await store.gastByTag(sql, clara!.tag))!.id, clara!.id);
  assert.equal(await store.gastByTag(sql, clara!.token), null);

  const scan = await store.saveScan(sql, { event, scanner: jonas!.id, scanned: clara!.id, question: "Erste Frage?", source: "ki" });
  const again = await store.saveScan(sql, { event, scanner: jonas!.id, scanned: clara!.id, question: "Zweite Frage?", source: "pool" });
  assert.equal(again.id, scan.id);
  assert.equal(again.question, "Erste Frage?");
  assert.equal(await store.countScans(sql, jonas!.id), 1);
  assert.equal(await store.rateScan(sql, scan.id, clara!.id, 3), false, "only the scanner rates");
  assert.equal(await store.rateScan(sql, scan.id, jonas!.id, 3), true);
  await store.checkIn(sql, clara!.id);

  const globe = await store.listBegegnungen(sql, event);
  assert.deepEqual(globe.guests.map((guest) => [guest.name, guest.present]), [["Clara Öztürk", true], ["Jonas Beispiel", false]]);
  // A scan nobody suggested still counts as a meeting that happened.
  assert.deepEqual(globe.links.map((link) => [[...link.guests].sort(), link.done]), [[[jonas!.id, clara!.id].sort(), true]]);

  const [summary] = await store.listTreffen(sql);
  assert.deepEqual(
    { guests: summary!.guests, answered: summary!.answered, checked_in: summary!.checked_in, scans: summary!.scans, rated: summary!.rated, good: summary!.good },
    { guests: 2, answered: 1, checked_in: 1, scans: 1, rated: 1, good: 1 },
  );

  // Taking the answers back also removes questions written from them.
  assert.equal(await store.clearAntworten(sql, clara!.token), true);
  assert.equal((await store.gastByToken(sql, clara!.token))!.answers.length, 0);
  assert.equal(await store.findScan(sql, jonas!.id, clara!.id), null);

  await store.deleteTreffen(sql, event);
  assert.equal((await store.listTreffen(sql)).length, 0);
  assert.equal(await store.gastByToken(sql, jonas!.token), null);
});

test("the guest limit holds and unknown events take no guests", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Messe", "");
  const names = Array.from({ length: store.GUEST_LIMIT + 5 }, (_, i) => `Gast ${i}`);
  assert.equal(await store.addGaeste(sql, event, names), store.GUEST_LIMIT);
  assert.equal(await store.addGaeste(sql, event, ["Noch einer"]), 0);
  assert.equal(await store.addGaeste(sql, "00000000-0000-4000-8000-000000000000", ["Niemand"]), 0);
});

test("a guest is asked back only about answers too short to go on", () => {
  assert.ok(knapp("Fußball") && knapp("  der perfekte Pizzateig "));
  assert.ok(!knapp("") && !knapp("   ") && !knapp("Schallplatten aus den Siebzigern"));
  // What is stored refers to these; a new wording must not orphan it.
  assert.deepEqual(bogen.map((entry) => entry.key).sort(), ["arbeit", "privat", "suche", "thema"]);
});

test("hosts suggest who should meet; chance fills up, and a scan ticks a suggestion off", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  const other = await store.createTreffen(sql, "Anderswo", "");
  await store.addGaeste(sql, event, Array.from({ length: 12 }, (_, i) => `Gast ${String(i).padStart(2, "0")}`));
  await store.addGaeste(sql, other, ["Fremd"]);
  const guests = (await store.listGaeste(sql, event)).map((guest) => guest.id);
  const [stranger] = await store.listGaeste(sql, other);

  assert.equal(await store.addVerbindung(sql, event, guests[0]!, guests[1]!), true);
  // The same two the other way round are the same connection.
  assert.equal(await store.addVerbindung(sql, event, guests[1]!, guests[0]!), true);
  assert.equal(await store.addVerbindung(sql, event, guests[0]!, guests[0]!), false);
  assert.equal(await store.addVerbindung(sql, event, guests[0]!, stranger!.id), false);
  assert.equal((await store.listVerbindungen(sql, event)).length, 1);

  let seed = 7;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const added = await store.fillVerbindungen(sql, event, random);
  const links = await store.listVerbindungen(sql, event);
  assert.equal(links.length, added + 1);
  const count = new Map<string, number>();
  for (const link of links) for (const id of [link.a, link.b]) count.set(id, (count.get(id) ?? 0) + 1);
  for (const id of guests) assert.ok((count.get(id) ?? 0) >= store.PRO_GAST, "everyone has enough people to meet");
  assert.equal(new Set(links.map((link) => `${link.a} ${link.b}`)).size, links.length);
  // A second run finds nothing left to do.
  assert.equal(await store.fillVerbindungen(sql, event, random), 0);

  const before = await store.listBegegnungen(sql, event);
  assert.equal(before.links.length, links.length);
  assert.ok(before.links.every((link) => !link.done));
  await store.saveScan(sql, { event, scanner: guests[1]!, scanned: guests[0]!, question: "Was hat dich zuletzt überrascht?", source: "pool" });
  const after = await store.listBegegnungen(sql, event);
  assert.deepEqual(after.links.filter((link) => link.done).map((link) => [...link.guests].sort()), [[guests[0]!, guests[1]!].sort()]);

  await store.clearZufall(sql, event);
  const kept = await store.listVerbindungen(sql, event);
  assert.deepEqual(kept.map((link) => link.source), ["hand"]);
  await store.removeVerbindung(sql, event, kept[0]!.id);
  assert.equal((await store.listVerbindungen(sql, event)).length, 0);
});

test("an event is deleted a day after it ended, and not before", async () => {
  const sql = await database();
  const now = new Date("2026-03-13T12:00:00Z");
  const old = await store.createTreffen(sql, "Vorbei", "11. März", "2026-03-12T11:00:00Z");
  const fresh = await store.createTreffen(sql, "Gestern Abend", "12. März", "2026-03-12T22:00:00Z");
  const open = await store.createTreffen(sql, "Ohne Ende", "");
  for (const event of [old, fresh, open]) await store.addGaeste(sql, event, ["Clara Öztürk", "Jonas Beispiel"]);
  const [clara, jonas] = await store.listGaeste(sql, old);
  await store.addVerbindung(sql, old, clara!.id, jonas!.id, "hand");

  assert.equal(await store.purgeAbgelaufen(sql, now), 1);
  assert.deepEqual((await store.listTreffen(sql)).map((event) => event.name).sort(), ["Gestern Abend", "Ohne Ende"]);
  // Nothing of the guests is left behind.
  assert.equal((await store.listGaeste(sql, old)).length, 0);
  assert.equal((await store.listVerbindungen(sql, old)).length, 0);
  assert.equal(await store.gastByToken(sql, clara!.token), null);

  // Moving the end forward brings the deletion forward.
  await store.setEnde(sql, open, "2026-03-10T20:00:00Z");
  assert.equal(await store.purgeAbgelaufen(sql, now), 1);
  assert.equal(await store.purgeAbgelaufen(sql, now), 0);
});

test("the screen knows which connections chance drew", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["A", "B", "C", "D"]);
  const [a, b] = await store.listGaeste(sql, event);
  await store.addVerbindung(sql, event, a!.id, b!.id, "hand");
  await store.fillVerbindungen(sql, event);
  const { links } = await store.listBegegnungen(sql, event);
  assert.equal(links.find((link) => link.guests.includes(a!.id) && link.guests.includes(b!.id))!.chance, false);
  assert.ok(links.some((link) => link.chance));
});

test("guests come from worlds, chance crosses them, and hosts name what connects two", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  assert.equal(await store.addGaeste(sql, event, ["Anna; Logistik", "Ben\tLogistik", "Cem; Musik", "Dana ;Musik", "Eli"]), 5);
  const guests = await store.listGaeste(sql, event);
  assert.deepEqual(guests.map((guest) => [guest.name, guest.welt]), [["Anna", "Logistik"], ["Ben", "Logistik"], ["Cem", "Musik"], ["Dana", "Musik"], ["Eli", ""]]);
  await store.setWelt(sql, event, guests[4]!.id, "Verlag");

  // One connection each: with a partner of another world available, nobody is paired inside their own.
  const weltOf = new Map((await store.listGaeste(sql, event)).map((guest) => [guest.id, guest.welt]));
  assert.equal(weltOf.get(guests[4]!.id), "Verlag");
  const four = guests.slice(0, 4);
  const small = await store.createTreffen(sql, "Klein", "");
  await store.addGaeste(sql, small, four.map((guest) => `${guest.name}; ${guest.welt}`));
  await store.fillVerbindungen(sql, small);
  const world = new Map((await store.listGaeste(sql, small)).map((guest) => [guest.id, guest.welt]));
  const drawn = await store.listVerbindungen(sql, small);
  assert.ok(drawn.filter((link) => world.get(link.a) !== world.get(link.b)).length >= 4);

  const [first] = drawn;
  await store.setHinweis(sql, small, first!.id, "Beide haben schon einmal ganz von vorn angefangen.");
  const seen = await store.listBegegnungen(sql, small);
  assert.equal(seen.links.find((link) => link.id === first!.id)!.hint, "Beide haben schon einmal ganz von vorn angefangen.");
  assert.equal(seen.guests[0]!.welt, "Logistik");
});

test("the big screen says what was written for a pair, and the hosts' own sentence first", () => {
  const allgemein = ["Wofür bist du dankbar?"];
  const leer = { hint: "", anlass: "", question: "", fragen: [] };
  // Nothing written for the pair: the general questions, and no reason given.
  assert.deepEqual(amBildschirm(leer, allgemein), { hint: "", questions: allgemein });
  // Written from released answers: that reason, and the question the hosts settled on before its alternatives.
  const geschrieben = { ...leer, anlass: "Beide: Langlauf", question: "Welche Loipe war deine schönste?", fragen: ["Klassisch oder Skating?", "Welche Loipe war deine schönste?"] };
  assert.deepEqual(amBildschirm(geschrieben, allgemein), { hint: "Beide: Langlauf", questions: ["Welche Loipe war deine schönste?", "Klassisch oder Skating?"] });
  // The hosts' own sentence stands in place of the written reason.
  assert.equal(amBildschirm({ ...geschrieben, hint: "Ihr kennt beide Oslo." }, allgemein).hint, "Ihr kennt beide Oslo.");
});

test("one more topic keeps a suggestion, a topic taken back removes it", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["Anna", "Ben"]);
  const [anna, ben] = await store.listGaeste(sql, event);
  const tap = (kann: string[]) => store.saveAntworten(sql, anna!.token, [], karte({ kann }));
  await tap(["garten"]);
  assert.equal((await store.listGaeste(sql, event))[0]!.answered, true, "the board alone counts as taking part");
  await store.addVerbindung(sql, event, anna!.id, ben!.id, "ki");
  await tap(["garten", "musik"]);
  assert.equal((await store.listVerbindungen(sql, event)).length, 1);
  await tap(["musik"]);
  assert.equal((await store.listVerbindungen(sql, event)).length, 0);
});

test("afterwards the hosts see numbers, never a guest", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["A", "B", "C", "D"]);
  const [a, b, c, d] = (await store.listGaeste(sql, event)).map((guest) => guest.id);
  await store.addVerbindung(sql, event, a!, b!, "ki");
  await store.addVerbindung(sql, event, a!, c!, "hand");
  await sql`UPDATE e23_treffen_verbindungen SET kind='neugier' WHERE source='ki'`;
  for (const [scanner, scanned, rating] of [[b, a, 3], [a, b, 2], [d, c, 1]] as const) {
    const scan = await store.saveScan(sql, { event, scanner: scanner!, scanned: scanned!, question: "Wie kam es dazu?", source: "pool" });
    await store.rateScan(sql, scan.id, scanner!, rating);
  }
  assert.deepEqual(await store.rueckblick(sql, event), {
    vorgeschlagen: 2,
    passiert: 1,
    spontan: 1,
    beteiligt: 4,
    faeden: [
      { kind: "", gut: 0, mittel: 0, schlecht: 1 },
      { kind: "neugier", gut: 1, mittel: 1, schlecht: 0 },
    ],
  });
});

test("without the model no sentence is kept", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["Clara Öztürk"]);
  await store.setKi(sql, event, "aus");
  const [clara] = await store.listGaeste(sql, event);
  assert.equal(await store.saveAntworten(sql, clara!.token, [{ key: "thema", text: "Bienen", share: true }], karte({ kann: ["garten"] })), true);
  const guest = await store.gastByToken(sql, clara!.token);
  assert.deepEqual(guest!.answers, []);
  assert.deepEqual(guest!.karte.kann, ["garten"]);
});

/** Two guests with a released suggestion between them. */
async function paar(answers: Parameters<typeof store.saveAntworten>[2]) {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["Anna", "Ben"]);
  const [anna, ben] = await store.listGaeste(sql, event);
  await store.saveAntworten(sql, anna!.token, answers, karte({ kann: ["garten"], takt: { tiefe: "tief" } }));
  await store.addVerbindung(sql, event, anna!.id, ben!.id, "ki");
  await sql`UPDATE e23_treffen_verbindungen SET question='Erste?', fragen='["Erste?","Zweite?","Dritte?"]'::jsonb, anlass='Beide: Garten'`;
  const links = async () => (await store.listVerbindungen(sql, event)).filter((link) => !link.declined);
  return { sql, event, anna: anna!, ben: ben!, links };
}
const bienen = { key: "thema", text: "Bienen", share: true } as const;
const schule = { key: "privat", text: "Die Schule beginnt", share: false } as const;
const garten = karte({ kann: ["garten"], takt: { tiefe: "tief" } });

test("adding something keeps a released meeting, taking back what was released ends it", async () => {
  const { sql, anna, links } = await paar([bienen, schule]);
  const save = (...answers: Parameters<typeof store.saveAntworten>[2]) => store.saveAntworten(sql, anna.token, answers, garten);
  const chor = { key: "suche", text: "Einen Chor", share: true } as const;
  await save(bienen, schule, chor);
  assert.equal((await links()).length, 1);
  await save(bienen, chor);
  assert.equal((await links()).length, 1, "nothing was ever written from the one not released");
  await save({ ...bienen, share: false }, chor);
  assert.equal((await links()).length, 0);
});

test("a sentence not released takes a suggestion with it that the hosts have not taken over", async () => {
  const { sql, anna, links } = await paar([bienen, schule]);
  await sql`UPDATE e23_treffen_verbindungen SET approved=false`;
  await store.saveAntworten(sql, anna.token, [bienen], garten);
  assert.equal((await links()).length, 0);
});

test("a guest can keep sentences without the page ever getting them back", async () => {
  const { sql, anna } = await paar([bienen, schule]);
  await store.saveAntworten(sql, anna.token, [{ key: "suche", text: "Einen Chor", share: true }], karte({ kann: ["garten"] }), { saetze: [{ key: "thema", share: true }, { key: "arbeit", share: true }], takt: true });
  const guest = (await store.gastByToken(sql, anna.token))!;
  assert.deepEqual(guest.answers.map(({ key, text }) => [key, text]).sort(), [["suche", "Einen Chor"], ["thema", "Bienen"]]);
  assert.deepEqual(guest.karte.takt, { tiefe: "tief" });
  // A new sentence wins over keeping the old one.
  await store.saveAntworten(sql, anna.token, [{ ...bienen, text: "Hummeln" }], garten, { saetze: [{ key: "thema", share: true }], takt: false });
  assert.deepEqual((await store.gastByToken(sql, anna.token))!.answers.map(({ text }) => text), ["Hummeln"]);
});

test("a question or reason the hosts moved away from is not handed out", async () => {
  const { sql, event, anna, ben, links } = await paar([bienen]);
  const id = (await links())[0]!.id;
  const both = () => store.pairQuestions(sql, anna.id, ben.id);
  await store.setFrage(sql, event, id, "Zweite?");
  assert.deepEqual(await both(), ["Zweite?", "Dritte?", "Erste?"]);
  await store.setFrage(sql, event, id, "Eigene?");
  assert.deepEqual(await both(), ["Eigene?", "Dritte?", "Erste?"]);
  await store.setFrage(sql, event, id, "");
  assert.deepEqual([await both(), (await links())[0]!.fragen], [[], []]);
  await store.setHinweis(sql, event, id, "Beide: Garten");
  assert.equal((await links())[0]!.hint, "", "the written reason is not the hosts' own");
  await store.setHinweis(sql, event, id, "");
  assert.equal((await links())[0]!.anlass, "");
});

test("no means no: turned down is neither found nor drawn again", async () => {
  const { sql, event, anna, ben, links } = await paar([bienen]);
  const id = (await links())[0]!.id;
  await store.removeVerbindung(sql, event, id);
  assert.equal((await links()).length, 0);
  assert.equal(await store.fillVerbindungen(sql, event), 0);
  // The hosts may change their own mind, not the guest's.
  assert.equal(await store.addVerbindung(sql, event, anna.id, ben.id), true);
  assert.equal((await links())[0]!.source, "hand");
  await store.declineVerbindung(sql, ben.id, id);
  assert.equal(await store.addVerbindung(sql, event, anna.id, ben.id), false);
  // Changed answers do not undo a guest's no.
  await sql`UPDATE e23_treffen_verbindungen SET source='ki'`;
  await store.saveAntworten(sql, anna.token, [{ ...bienen, text: "Hummeln" }], garten);
  assert.equal(((await sql`SELECT id FROM e23_treffen_verbindungen WHERE declined`) as unknown[]).length, 1);
});

test("a taste of a question comes once in a while, not in a loop", async () => {
  const { sql, anna } = await paar([bienen]);
  assert.deepEqual([await store.darfKosten(sql, anna.id), await store.darfKosten(sql, anna.id), await store.darfKosten(sql, anna.id, 0)], [true, false, true]);
});
