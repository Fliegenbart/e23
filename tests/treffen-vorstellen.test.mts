// Run with: node --experimental-strip-types --test tests/treffen-vorstellen.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { beispielabend } from "../lib/treffen-beispiel.ts";
import { finde, liefere, nimm } from "../lib/treffen-auftrag.ts";
import { karte } from "../lib/treffen-karte.ts";
import { leseVorstellung, vorstellAuftrag } from "../lib/treffen-schreiben.ts";
import { BEISPIEL } from "../lib/treffen-beispiel-daten.ts";
import * as store from "../lib/treffen-store.ts";
import { setGastgeber, setVorgestellt, verteile, vorstellListe, vorstellSatz, type Paar } from "../lib/treffen-vorstellen.ts";

async function database() {
  const pg = new PGlite();
  const sql: store.Sql = async (strings, ...values) => (await pg.query(strings.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
  await store.schema(sql);
  await store.schema(sql);
  return sql;
}
const paar = (id: string, a: string, b: string, more: Partial<Paar> = {}): Paar => ({ id, a, b, namen: [a, b], vorsteller: "", erledigt: false, ...more });
const zahl = (given: Map<string, string>, name: string) => [...given.values()].filter((entry) => entry === name).length;

test("pairs are spread evenly, over different guests first", () => {
  const paare = [paar("1", "a", "b"), paar("2", "a", "c"), paar("3", "d", "e"), paar("4", "a", "f"), paar("5", "g", "h")];
  const given = verteile(["Mia", "Tom"], paare);
  assert.deepEqual([zahl(given, "Mia"), zahl(given, "Tom")], [2, 2]);
  assert.equal(given.has("4"), false, "nobody is introduced a third time");
  assert.deepEqual([...given.keys()], ["1", "3", "5", "2"]);
  const many = Array.from({ length: 20 }, (_, i) => paar(`${i}`, `x${i}`, `y${i}`));
  assert.equal(verteile(["Mia", "Tom"], many).size, 6);
  assert.equal(verteile([], many).size, 0);
});

test("hosts do not introduce themselves, and what is settled is not given out", () => {
  const given = verteile(["Mia Beispiel"], [paar("1", "a", "b", { namen: ["mia beispiel", "Ben"] }), paar("2", "c", "d", { erledigt: true }), paar("3", "e", "f")]);
  assert.deepEqual([...given], [["3", "Mia Beispiel"]]);
});

test("a list that was given out does not change when something better comes", () => {
  const before = [paar("1", "a", "b"), paar("2", "c", "d"), paar("3", "e", "f"), paar("4", "g", "h")];
  const first = verteile(["Mia", "Tom"], before);
  const after = [paar("0", "y", "z"), ...before.filter(({ id }) => id !== "2").map((pair) => ({ ...pair, vorsteller: first.get(pair.id) ?? "", erledigt: pair.id === "1" }))];
  const second = verteile(["Mia", "Tom"], after);
  for (const id of ["1", "3", "4"]) assert.equal(second.get(id), first.get(id));
  assert.equal(second.get("0"), "Tom", "the free place is filled");
});

test("the sentence says the reason and nothing else", () => {
  assert.equal(vorstellSatz("Britta Engelhardt", "Matthias Brunner", "Ein alter Haltepunkt und jemand, der über Nachtzüge redet"), "Britta, das ist Matthias. Mein Stichwort für euch: Ein alter Haltepunkt und jemand, der über Nachtzüge redet.");
  assert.equal(vorstellSatz("Anna", "Ben", "Beide: Bienen"), "Anna, das ist Ben. Ihr habt etwas gemeinsam: Bienen.");
  assert.equal(vorstellSatz("Dr. Anna Weiß", "Frau Seitz", "Neugier trifft Erfahrung: Garten."), "Dr. Anna Weiß, das ist Frau Seitz. Hier trifft Neugier auf Erfahrung: Garten.");
});

test("what the model writes is only used in the form a host can say", () => {
  assert.equal(vorstellSatz("Britta Engelhardt", "Matthias Brunner", "x", "{B} kennt jeden Nachtzug, und du wohnst in einem Bahnhof."), "Britta, das ist Matthias. Matthias kennt jeden Nachtzug, und du wohnst in einem Bahnhof.");
  assert.equal(vorstellSatz("Miriam Askeland", "Tobias Renz", "x", "{A} fragt nach Bienen, und du hast vier Völker."), "Tobias, das ist Miriam. Miriam fragt nach Bienen, und du hast vier Völker.");
  assert.equal(leseVorstellung('{"satz":"{A}, das ist {B}. {B} kennt jeden Nachtzug, und du wohnst in einem Bahnhof."}'), "{B} kennt jeden Nachtzug, und du wohnst in einem Bahnhof.");
  for (const bad of ["Er kennt jeden Nachtzug, und du wohnst im Bahnhof.", "{B} kennt jeden Nachtzug, und er wohnt bei dir im Bahnhof.", "{B} kennt jeden Nachtzug und jeden Fahrplan.", "{B} kennt {C}, und du wohnst in einem Bahnhof.", "{B} kennt jeden 夜 Zug, und du wohnst im Bahnhof."]) assert.throws(() => leseVorstellung(JSON.stringify({ satz: bad })), bad);
  const open = { key: "thema", text: "Nachtzüge", share: true } as const;
  const secret = { key: "privat", text: "geheim", share: false } as const;
  assert.ok(!vorstellAuftrag([open, secret], [open])!.user.includes("geheim"));
  assert.equal(vorstellAuftrag([secret], [open]), null);
});

test("the sentence is asked for once, without names, and goes when a guest takes the words back", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["Anna", "Ben"]);
  const guests = await store.listGaeste(sql, event);
  for (const guest of guests) await store.saveAntworten(sql, guest.token, [{ key: "thema", text: "Bienen", share: true }, { key: "privat", text: "geheim", share: false }], karte({ kann: ["tiere"] }));
  await finde(sql, event, "ohne");
  await sql`DELETE FROM e23_treffen_auftraege WHERE event=${event}`;
  const [link] = await store.listVerbindungen(sql, event);
  await store.approveVerbindungen(sql, event, [link!]);
  await vorstellListe(sql, event);
  assert.equal(await nimm(sql), null, "no hosts, no work");
  await setGastgeber(sql, event, ["Mia"]);
  assert.match((await vorstellListe(sql, event))[0]!.paare[0]!.satz, /gemeinsam: Leben mit Tieren\.$/);
  const task = (await nimm(sql))!;
  assert.equal(task.kind, "satz");
  assert.doesNotMatch(task.user, /Anna|Ben\b|Mia|geheim/);
  await assert.rejects(liefere(sql, task.job, '{"satz":"kurz"}'));
  assert.equal(await liefere(sql, task.job, '{"satz":"{B} hat Bienen, und du hast auch welche."}'), true);
  const satz = async () => (await vorstellListe(sql, event))[0]!.paare[0]?.satz;
  assert.match((await satz())!, /^(Anna, das ist Ben\. Ben|Ben, das ist Anna\. Anna) hat Bienen, und du hast auch welche\.$/);
  assert.equal(await nimm(sql), null);
  await store.setHinweis(sql, event, link!.id, "Beide: Honig");
  assert.match((await satz())!, /gemeinsam: Honig\.$/, "the hosts' own reason goes first");
  await store.clearAntworten(sql, guests[0]!.token);
  assert.equal(await satz(), undefined);
  assert.ok(!JSON.stringify(await sql`SELECT * FROM e23_treffen_verbindungen`).includes("Bienen"));
});

test("no hosts, no list; with hosts only what was released and has a reason", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["Anna", "Ben", "Cem", "Dana"]);
  const id = new Map((await store.listGaeste(sql, event)).map((guest) => [guest.name, guest.id]));
  const pair = async (one: string, other: string) => {
    await store.addVerbindung(sql, event, id.get(one)!, id.get(other)!);
    return (await store.listVerbindungen(sql, event)).at(-1)!.id;
  };
  const [link] = [await pair("Anna", "Ben"), await pair("Cem", "Dana")];
  await store.setHinweis(sql, event, link!, "Beide: Bienen");
  assert.deepEqual(await vorstellListe(sql, event), []);

  await setGastgeber(sql, event, ["Mia", "", "mia", "Tom"]);
  assert.deepEqual((await store.listTreffen(sql))[0]!.gastgeber, ["Mia", "Tom"]);
  const [mia, tom] = await vorstellListe(sql, event);
  assert.deepEqual([mia!.paare.length, tom!.paare.length], [1, 0], "the pair without a reason is left out");
  assert.match(mia!.paare[0]!.satz, /Ihr habt etwas gemeinsam: Bienen\.$/);
  assert.deepEqual(mia!.paare[0]!.da, [false, false]);

  await setVorgestellt(sql, event, link!, true);
  assert.equal((await vorstellListe(sql, event))[0]!.paare[0]!.vorgestellt, true);
  const other = await store.createTreffen(sql, "Anderes", "");
  await setVorgestellt(sql, other, link!, false);
  assert.equal((await vorstellListe(sql, event))[0]!.paare[0]!.vorgestellt, true, "another event's hosts cannot touch it");

  // One of the two says no: it is gone from the list as from everywhere else.
  await store.declineVerbindung(sql, id.get("Anna")!, link!);
  assert.deepEqual((await vorstellListe(sql, event)).map(({ paare }) => paare.length), [0, 0]);
  await setGastgeber(sql, event, []);
  assert.deepEqual(await vorstellListe(sql, event), []);
});

test("the example evening has hosts with something to do", async () => {
  const sql = await database();
  const event = await beispielabend(sql);
  const lists = await vorstellListe(sql, event);
  assert.equal(lists.length, 2);
  assert.ok(lists.every(({ paare }) => paare.length === 3 && paare.every(({ gesprochen }) => !gesprochen)));
  assert.deepEqual(await vorstellListe(sql, event), lists);
  // Whichever way round a pair is stored: the one introduced is the one the sentence is about.
  const by = new Map(BEISPIEL.paare.map(({ wer, vorstellung }) => [[...wer].sort().join(), { wer, vorstellung }]));
  for (const { namen, satz } of lists.flatMap(({ paare }) => paare)) {
    const { wer, vorstellung } = by.get([...namen].sort().join())!;
    const [first, second] = wer.map((name) => name.split(" ")[0]!);
    assert.equal(satz, `${first}, das ist ${second}. ${vorstellung!.replaceAll("{B}", second!)}`);
  }
  assert.equal((await sql`SELECT id FROM e23_treffen_auftraege WHERE event=${event}`).length, 0, "it needs no model");
});
