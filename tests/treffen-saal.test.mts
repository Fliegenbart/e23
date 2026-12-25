// Run with: node --experimental-strip-types --test tests/treffen-saal.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { erledige, nimm, saal, schreibe, stand, type Modell } from "../lib/treffen-auftrag.ts";
import type { Antwort } from "../lib/treffen-fragen.ts";
import { begegnungAuftrag, kostprobeAuftrag, leseBegegnung, leseSaal, saalAuftrag } from "../lib/treffen-saal.ts";
import * as store from "../lib/treffen-store.ts";
import { Ungueltig } from "../lib/treffen-wahl.ts";

const a = (key: Antwort["key"], text: string, share: boolean): Antwort => ({ key, text, share });

test("the room goes out without names and without where guests come from", () => {
  const task = saalAuftrag(
    [
      { welt: "Stadtwerke Musterstadt", answers: [a("thema", "Ich imkere seit zwei Jahren.", true), a("privat", "Mein Vater ist krank.", false)] },
      { welt: "Brauerei Beispiel", answers: [a("arbeit", "Wir bauen die Abfüllung um.", true)] },
      { welt: "Stadtwerke Musterstadt", answers: [a("suche", "Jemanden, der Bienen hält.", true)] },
      { welt: "", answers: [a("thema", "Go, das Brettspiel.", false)] },
    ],
    2,
    [[1, 3]],
  );
  assert.ok(!task.user.includes("Stadtwerke") && !task.user.includes("Brauerei"));
  const sent = JSON.parse(task.user) as { hoechstens: number; schon: number[][]; gaeste: { nr: number; gruppe: string; antworten: { antwort: string; freigegeben: boolean }[] }[] };
  assert.equal(sent.hoechstens, 2);
  assert.deepEqual(sent.schon, [[1, 3]]);
  assert.deepEqual(sent.gaeste.map((guest) => [guest.nr, guest.gruppe]), [[1, "Gruppe 1"], [2, "Gruppe 2"], [3, "Gruppe 1"], [4, ""]]);
  // Reading the room, the model sees everything and is told what is released.
  assert.deepEqual(sent.gaeste[0]!.antworten.map((entry) => entry.freigegeben), [true, false]);
});

test("pairs are checked against the room, not taken on trust", () => {
  const answer = '```json\n{"verbindungen":[{"a":3,"b":1,"s":3},{"a":1,"b":3,"s":2},{"a":1,"b":2,"s":1},{"a":2,"b":2,"s":3},{"a":1,"b":4,"s":2},{"a":2,"b":4}]}\n```';
  // Guest 1 may get two more, guest 4 none; 2 and 4 are a pair already.
  assert.deepEqual(leseSaal(answer, [2, 2, 2, 1], ["2:4"]), [
    { a: 1, b: 3, staerke: 95 },
    { a: 1, b: 2, staerke: 65 },
  ]);
  assert.deepEqual(leseSaal('{"verbindungen":[]}', [1, 1]), []);
  assert.throws(() => leseSaal('{"verbindungen":[{"a":1,"b":7}]}', [1, 1, 1]), Ungueltig);
  assert.throws(() => leseSaal('{"verbindungen":[{"a":"1","b":2}]}', [1, 1, 1]), Ungueltig);
  assert.throws(() => leseSaal('{"paare":[]}', [1, 1]), Ungueltig);
  assert.throws(() => leseSaal("Gern! Hier sind meine Vorschläge.", [1, 1]), Ungueltig);
});

test("writing for a pair sees only what the two released", () => {
  const one = [a("thema", "Ich imkere seit zwei Jahren.", true), a("privat", "Mein Vater ist krank.", false)];
  const other = [a("suche", "Jemanden, der Bienen hält.", true)];
  const task = begegnungAuftrag(one, other)!;
  assert.ok(task.user.includes("imkere") && task.user.includes("Bienen"));
  assert.ok(!task.user.includes("Vater"));
  assert.equal(begegnungAuftrag([a("privat", "Mein Vater ist krank.", false)], []), null);

  const read = leseBegegnung('{"anlass":"„Beide: Bienen“","fragen":["Was hat dich zu den Bienen gebracht?","Was hat dich zu den Bienen gebracht?","Was haben dir die Bienen beigebracht, womit du nicht gerechnet hast?","Zu kurz"]}');
  assert.equal(read.anlass, "Beide: Bienen");
  assert.equal(read.fragen.length, 2);
  // A reason that turned into a paragraph is no reason.
  assert.equal(leseBegegnung(`{"anlass":"${"Sehr lang ".repeat(20)}","fragen":["Was hat dich zu den Bienen gebracht?"]}`).anlass, "");
  assert.throws(() => leseBegegnung('{"anlass":"Beide: Bienen","fragen":[]}'), Ungueltig);
});

test("the sample a guest gets back is written from released answers alone", () => {
  const task = kostprobeAuftrag([a("thema", "Ich imkere seit zwei Jahren.", true), a("privat", "Mein Vater ist krank.", false)])!;
  assert.deepEqual(JSON.parse(task.user), [{ satzanfang: "Ich könnte stundenlang reden über …", antwort: "Ich imkere seit zwei Jahren." }]);
  assert.equal(kostprobeAuftrag([a("privat", "Mein Vater ist krank.", false)]), null);
});

async function database() {
  const pg = new PGlite();
  const sql: store.Sql = async (strings, ...values) => (await pg.query(strings.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
  await store.schema(sql);
  return sql;
}

const SECRET = "Mein Vater ist krank.";

/** Four guests; the first keeps one answer to herself, the last releases nothing. */
async function room(sql: store.Sql) {
  const event = await store.createTreffen(sql, "Empfang", "12. März");
  await store.setKi(sql, event, "extern");
  await store.addGaeste(sql, event, ["Clara Öztürk", "Jonas Beispiel", "Mira Muster", "Ole Probe"]);
  const answers: Antwort[][] = [
    [a("thema", "Ich imkere seit zwei Jahren.", true), a("privat", SECRET, false)],
    [a("suche", "Jemanden, der Bienen hält.", true)],
    [a("arbeit", "Wir bauen die Abfüllung um.", true)],
    [a("thema", "Go, das Brettspiel.", false)],
  ];
  const guests = await store.listGaeste(sql, event);
  for (const [index, guest] of guests.entries()) await store.saveAntworten(sql, guest.token, answers[index]!);
  // The model knows guests by number, in the order of their ids.
  const byId = [...guests].sort((x, y) => (x.id < y.id ? -1 : 1));
  const nr = (name: string) => byId.findIndex((guest) => guest.name === name) + 1;
  return { event, guests, nr };
}

test("the whole way with a stand-in model: room, pairs, questions", async () => {
  const sql = await database();
  const { event, guests, nr } = await room(sql);
  const seen: { gross: boolean; user: string }[] = [];
  const model: Modell = async (_system, user, gross) => {
    seen.push({ gross, user });
    if (gross) return JSON.stringify({ verbindungen: [{ a: nr("Clara Öztürk"), b: nr("Jonas Beispiel"), s: 3 }, { a: nr("Clara Öztürk"), b: nr("Ole Probe"), s: 2 }, { a: nr("Mira Muster"), b: nr("Ole Probe"), s: 1 }] });
    return '{"anlass":"Beide: Bienen","fragen":["Was hat dich zu den Bienen gebracht?","Was haben dir die Bienen beigebracht?","Wofür stehst du gern früh auf?"]}';
  };

  // The hosts' own computer is not asked for events set to the service.
  await saal(sql, event);
  assert.equal(await nimm(sql), null);
  assert.equal((await stand(sql, event)).saal.open, 1);

  await erledige(sql, event, model);
  const first = await stand(sql, event);
  assert.deepEqual([first.saal, first.writing], [{ open: 0, done: 1, failed: 0 }, { open: 0, done: 3, failed: 0 }]);

  // Reading the room, everything went out, but no name.
  const big = seen.find((call) => call.gross)!;
  assert.ok(big.user.includes(SECRET));
  assert.ok(guests.every((guest) => !big.user.includes(guest.name.split(" ")[0]!)));
  // Writing for pairs, nothing went out that was not released.
  const small = seen.filter((call) => !call.gross);
  assert.equal(small.length, 3);
  assert.ok(small.every((call) => !call.user.includes(SECRET) && !call.user.includes("Brettspiel")));

  const id = (name: string) => guests.find((guest) => guest.name === name)!.id;
  const links = await store.listVerbindungen(sql, event);
  const of = (x: string, y: string) => links.find((link) => [link.a, link.b].includes(id(x)) && [link.a, link.b].includes(id(y)))!;
  assert.equal(links.length, 3);
  assert.ok(links.every((link) => link.source === "ki" && !link.approved));
  assert.deepEqual([of("Clara Öztürk", "Jonas Beispiel").anlass, of("Clara Öztürk", "Jonas Beispiel").strength], ["Beide: Bienen", 95]);
  assert.equal(of("Clara Öztürk", "Jonas Beispiel").fragen.length, 3);
  // Ole released nothing: questions yes, but no reason is named for his pairs.
  assert.equal(of("Clara Öztürk", "Ole Probe").anlass, "");
  assert.ok(of("Mira Muster", "Ole Probe").question.length > 10);

  // A second reading replaces what the hosts left lying and keeps what they took over.
  await store.approveVerbindung(sql, event, of("Clara Öztürk", "Jonas Beispiel").id);
  seen.length = 0;
  await saal(sql, event);
  await erledige(sql, event, async (_system, user, gross) => {
    seen.push({ gross, user });
    return gross ? JSON.stringify({ verbindungen: [{ a: nr("Clara Öztürk"), b: nr("Jonas Beispiel"), s: 3 }, { a: nr("Jonas Beispiel"), b: nr("Mira Muster"), s: 2 }] }) : '{"anlass":"","fragen":["Woran arbeitest du gerade am liebsten?"]}';
  });
  const pair = [nr("Clara Öztürk"), nr("Jonas Beispiel")].sort((x, y) => x - y);
  assert.deepEqual((JSON.parse(seen[0]!.user) as { schon: number[][] }).schon, [pair]);
  const after = await store.listVerbindungen(sql, event);
  assert.equal(after.length, 2);
  assert.equal(after.find((link) => link.approved)!.anlass, "Beide: Bienen");
  assert.equal(after.find((link) => !link.approved)!.question, "Woran arbeitest du gerade am liebsten?");

  // New questions for one pair are written the same way.
  seen.length = 0;
  assert.equal(await schreibe(sql, event, after.find((link) => link.approved)!.id), true);
  await erledige(sql, event, async (_system, user, gross) => {
    seen.push({ gross, user });
    return '{"anlass":"Bienen, von zwei Seiten","fragen":["Was würdest du einem Bienenvolk gern einmal sagen?"]}';
  });
  assert.deepEqual(seen.map((call) => call.gross), [false]);
  assert.equal((await store.listVerbindungen(sql, event)).find((link) => link.approved)!.anlass, "Bienen, von zwei Seiten");
});

test("a reading that fails leaves the old suggestions alone", async () => {
  const sql = await database();
  const { event, nr } = await room(sql);
  await saal(sql, event);
  await erledige(sql, event, async (_system, _user, gross) => (gross ? JSON.stringify({ verbindungen: [{ a: nr("Clara Öztürk"), b: nr("Jonas Beispiel") }] }) : '{"anlass":"Beide: Bienen","fragen":["Was hat dich zu den Bienen gebracht?"]}'));
  assert.equal((await store.listVerbindungen(sql, event)).length, 1);

  let calls = 0;
  const quiet = console.error;
  console.error = () => {};
  try {
    await saal(sql, event);
    await erledige(sql, event, async () => {
      calls++;
      return "Dazu fällt mir nichts ein.";
    });
  } finally {
    console.error = quiet;
  }
  assert.equal(calls, 3);
  assert.deepEqual((await stand(sql, event)).saal, { open: 0, done: 0, failed: 1 });
  const [kept] = await store.listVerbindungen(sql, event);
  assert.equal(kept!.question, "Was hat dich zu den Bienen gebracht?");

  // Events on the hosts' own computer are not touched by this way.
  await store.setKi(sql, event, "lokal");
  await saal(sql, event);
  await erledige(sql, event, async () => assert.fail("must not be asked"));
  assert.equal((await stand(sql, event)).saal.open, 1);
});
