// Run with: node --experimental-strip-types --test tests/treffen-auftrag.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import * as auftrag from "../lib/treffen-auftrag.ts";
import { frageFuer } from "../lib/treffen-begegnung.ts";
import { karte } from "../lib/treffen-karte.ts";
import { leseProbe, leseStimmen } from "../lib/treffen-lesen.ts";
import { begegnungAuftrag, kostAuftrag, leseBegegnung, leseFrage, scanAuftrag } from "../lib/treffen-schreiben.ts";
import { resonanz } from "../lib/treffen-resonanz.ts";
import * as store from "../lib/treffen-store.ts";
import { VORRAT } from "../lib/treffen-vorrat.ts";
import type { Antwort } from "../lib/treffen-fragen.ts";

async function database() {
  const pg = new PGlite();
  const sql: store.Sql = async (strings, ...values) => (await pg.query(strings.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
  await store.schema(sql);
  await store.schema(sql);
  return sql;
}
const satz = (text: string, share = true): Antwort[] => [{ key: "thema", text, share }];
const wait = () => new Promise((resolve) => setTimeout(resolve, 5));

/** An evening with guests who wrote what stands next to their name. */
async function abend(sql: store.Sql, texts: Record<string, Antwort[]>, cards: Record<string, unknown> = {}) {
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, Object.keys(texts));
  const guests = await store.listGaeste(sql, event);
  for (const guest of guests) if (texts[guest.name]!.length || cards[guest.name]) await store.saveAntworten(sql, guest.token, texts[guest.name]!, karte(cards[guest.name]));
  await wait();
  return { event, id: new Map(guests.map((guest) => [guest.name, guest.id])), token: new Map(guests.map((guest) => [guest.name, guest.token])) };
}

/** Plays the model: beekeepers want to talk to each other, about nothing else. */
async function spiele(sql: store.Sql, seen: string[] = []) {
  for (let task; (task = await auftrag.nimm(sql)); ) {
    seen.push(task.user);
    let text = "Wie bist du auf die Bienen gekommen?";
    if (task.kind === "stimme") {
      const room = [...task.user.matchAll(/^Gast (\d+): (.*)$/gm)];
      const me = Number(/Es geht um Gast (\d+)/.exec(task.user)![1]);
      const bees = room.filter((line) => /Biene|imker/i.test(line[2]!)).map((line) => Number(line[1]));
      text = JSON.stringify({ stimmen: bees.includes(me) ? bees.filter((nr) => nr !== me).map((nr) => ({ nr, faden: "funke", s: 3 })) : [] });
    } else if (task.kind === "probe") text = JSON.stringify({ pruefung: "Beide haben Bienen, geheim.", a_fragt_b: 0, b_fragt_a: 0, funke: 3, weg: 0, antrieb: 0 });
    else if (task.kind === "frage") text = JSON.stringify({ anlass: "Beide: Bienen", fragen: ["Wie fing das mit den Bienen an?", "Was hat dich zuletzt gestochen?"] });
    assert.equal(await auftrag.liefere(sql, task.job, text), true);
  }
  return seen;
}

test("one button, from sentences to connections the hosts can take over", async () => {
  const sql = await database();
  const { event, id } = await abend(sql, { Anna: satz("meine Bienen"), Ben: satz("das Imkern"), Cem: satz("alte Karten"), Dana: [] });
  assert.equal((await auftrag.stand(sql, event)).neu, 3);
  assert.equal(await auftrag.finde(sql, event), 3);
  assert.equal((await auftrag.stand(sql, event)).phase, "stimme");
  const seen = await spiele(sql);
  assert.ok(seen.every((text) => !/Anna|Ben\b|Cem|Dana/.test(text)), "names never go out");
  const state = await auftrag.stand(sql, event);
  assert.deepEqual([state.phase, state.neu, state.stimmen.done, state.proben.done, state.fragen.done, state.wach], ["fertig", 0, 6, 1, 1, true]);
  const [link, ...rest] = await store.listVerbindungen(sql, event);
  assert.equal(rest.length, 0);
  assert.deepEqual([link!.a, link!.b].sort(), [id.get("Anna"), id.get("Ben")].sort());
  assert.deepEqual([link!.kind, link!.anlass, link!.question, link!.approved], ["funke", "Beide: Bienen", "Wie fing das mit den Bienen an?", false]);
  assert.equal(link!.werte!.funke, 1);
  assert.ok(link!.strength >= 50);
  // What the model wrote down while thinking is nowhere in the database.
  assert.ok(!JSON.stringify(await sql`SELECT * FROM e23_treffen_belege`).includes("geheim"));
  assert.ok(!JSON.stringify(await sql`SELECT * FROM e23_treffen_auftraege`).includes("Biene"));

  // Nobody new: nothing is read again, the hosts' choice stays.
  assert.equal(await store.approveVerbindungen(sql, event, [link!]), 1);
  assert.equal(await auftrag.finde(sql, event), 0);
  assert.deepEqual((await store.listVerbindungen(sql, event)).map((entry) => entry.id), [link!.id]);
  assert.deepEqual((await auftrag.vorschau(sql, event, { pro: 3, mindest: 50 })).ohne, [id.get("Cem")]);
});

test("without AI the board alone brings people together, and has questions", async () => {
  const sql = await database();
  const { event } = await abend(sql, { Anna: [], Ben: [], Cem: [] }, { Anna: { neugierig: ["garten"] }, Ben: { kann: ["garten"] }, Cem: { kann: ["musik"] } });
  await store.setKi(sql, event, "aus");
  assert.equal(await auftrag.finde(sql, event), 0);
  const [link, ...rest] = await store.listVerbindungen(sql, event);
  assert.equal(rest.length, 0);
  assert.equal(link!.anlass, "Neugier trifft Erfahrung: Garten");
  assert.equal(link!.fragen.length, 3);
  assert.equal((await auftrag.stand(sql, event)).fragen.open, 0, "nothing waits for a model");
  assert.equal(await auftrag.nimm(sql), null);
});

test("hosts need not wait for a computer that is away", async () => {
  const sql = await database();
  const { event } = await abend(sql, { Anna: satz("Bienen"), Ben: satz("Bienen") }, { Anna: { kann: ["ausland"] }, Ben: { kann: ["ausland"] } });
  await auftrag.finde(sql, event);
  assert.equal((await auftrag.stand(sql, event)).wach, false);
  await auftrag.finde(sql, event, "ohne");
  const state = await auftrag.stand(sql, event);
  assert.deepEqual([state.phase, state.stimmen.open], ["fertig", 0]);
  assert.equal((await store.listVerbindungen(sql, event))[0]!.anlass, "Beide: Länger woanders leben");
});

test("sentences changed while the model reads them count anew", async () => {
  const sql = await database();
  const { event, token } = await abend(sql, { Anna: satz("Bienen"), Ben: satz("Imkern") });
  await auftrag.finde(sql, event);
  const task = (await auftrag.nimm(sql))!;
  await wait();
  await store.saveAntworten(sql, token.get("Anna")!, satz("Segeln"));
  const other = /Es geht um Gast 1/.test(task.user) ? 2 : 1;
  assert.equal(await auftrag.liefere(sql, task.job, JSON.stringify({ stimmen: [{ nr: other, faden: "funke", s: 3 }] })), true);
  assert.equal(((await sql`SELECT id FROM e23_treffen_belege`) as unknown[]).length, 0);
});

test("a task that keeps failing does not hold up the evening", async () => {
  const sql = await database();
  const { event } = await abend(sql, { Anna: satz("Bienen"), Ben: satz("Imkern") }, { Anna: { kann: ["ausland"] }, Ben: { kann: ["ausland"] } });
  await auftrag.finde(sql, event);
  for (let task; (task = await auftrag.nimm(sql)); ) {
    if (task.kind === "stimme") await assert.rejects(auftrag.liefere(sql, task.job, "keine Ahnung"), auftrag.Ungueltig);
    await auftrag.scheitere(sql, task.job);
  }
  assert.equal((await auftrag.stand(sql, event)).phase, "fertig");
  assert.equal((await store.listVerbindungen(sql, event)).length, 1, "the board still speaks");
});

test("taking everything back leaves nothing behind", async () => {
  const sql = await database();
  const { event, token } = await abend(sql, { Anna: satz("meine Bienen"), Ben: satz("das Imkern") });
  await auftrag.finde(sql, event);
  await spiele(sql);
  assert.equal((await store.listVerbindungen(sql, event)).length, 1);
  await store.clearAntworten(sql, token.get("Anna")!);
  assert.equal((await store.listVerbindungen(sql, event)).length, 0);
  assert.equal(((await sql`SELECT id FROM e23_treffen_belege`) as unknown[]).length, 0);
});

test("only released answers reach a form that writes words", () => {
  const a: Antwort[] = [{ key: "arbeit", text: "Ich baue eine Druckerei um.", share: true }, { key: "privat", text: "Meine Tochter kommt in die Schule.", share: false }];
  const b = satz("Mein Geheimnis", false);
  for (const task of [begegnungAuftrag(a, b), scanAuftrag(b, a), kostAuftrag(a)]) {
    assert.ok(task!.user.includes("Druckerei"));
    assert.ok(!/Tochter|Geheimnis/.test(task!.user));
  }
  assert.equal(begegnungAuftrag(b, b), null);
  assert.equal(scanAuftrag(a, b), null);
  assert.equal(kostAuftrag(b), null);
});

test("what a model returns is checked, whichever model it is", () => {
  const votes = '<think>hm {</think>```json\n{"stimmen":[{"nr":2,"faden":"weg","s":3},{"nr":2,"faden":"weg","s":1},{"nr":1,"faden":"weg","s":3},{"nr":9,"faden":"weg","s":3},{"nr":3,"faden":"liebe","s":3},{"nr":3,"faden":"funke","s":"2"}]}\n```';
  assert.deepEqual(leseStimmen(votes, 3, 0), [{ nr: 1, faden: "weg", s: 3 }, { nr: 2, faden: "funke", s: 2 }]);
  assert.throws(() => leseProbe('{"a_fragt_b":5,"b_fragt_a":0,"funke":0,"weg":0,"antrieb":0}'), auftrag.Ungueltig);
  assert.deepEqual(Object.keys(leseProbe('{"pruefung":"x","a_fragt_b":3,"b_fragt_a":0,"funke":1,"weg":0,"antrieb":2}')), ["ab", "ba", "funke", "weg", "antrieb"]);
  assert.deepEqual(leseBegegnung('{"anlass":"Beide: Bienen.","fragen":["„Wer hat dich zuerst gestochen?“","你好吗，朋友？你好吗，朋友?","Kurz?"]}'), { anlass: "Beide: Bienen", fragen: ["Wer hat dich zuerst gestochen?"] });
  assert.throws(() => leseFrage("Das ist keine Frage."), auftrag.Ungueltig);
});

test("a question at once: from the model if it is there, never without", async () => {
  const sql = await database();
  const { event, token } = await abend(sql, { Anna: satz("meine Bienen"), Ben: satz("das Imkern") }, { Anna: { kann: ["garten"] } });
  const [anna, ben] = await Promise.all(["Anna", "Ben"].map(async (name) => (await store.gastByToken(sql, token.get(name)!))!));
  const alone = await frageFuer(sql, ben!, anna!);
  assert.equal(alone.source, "pool");
  assert.ok(VORRAT.garten.kenner.includes(alone.question), "the board has a question even now");
  assert.equal(await auftrag.nimm(sql, new Date(), true), null); // the computer reports for work
  const asked = frageFuer(sql, ben!, anna!, 3000);
  await new Promise((resolve) => setTimeout(resolve, 100));
  const task = (await auftrag.nimm(sql, new Date(), true))!;
  assert.equal(task.kind, "live");
  await auftrag.liefere(sql, task.job, "Wie viele Völker sind es inzwischen?");
  assert.deepEqual(await asked, { question: "Wie viele Völker sind es inzwischen?", source: "ki" });
  assert.equal(((await sql`SELECT id FROM e23_treffen_auftraege WHERE event=${event}`) as unknown[]).length, 0);

  // Prepared for the pair: whoever scans second gets the next question.
  await store.addVerbindung(sql, event, anna!.id, ben!.id, "ki");
  await sql`UPDATE e23_treffen_verbindungen SET question='Erste?', fragen='["Erste?","Zweite?"]'::jsonb, approved=true`;
  const first = await frageFuer(sql, ben!, anna!);
  await store.saveScan(sql, { event, scanner: ben!.id, scanned: anna!.id, ...first });
  assert.deepEqual([first.question, (await frageFuer(sql, anna!, ben!)).question], ["Erste?", "Zweite?"]);
});

test("a guest hears about the room only when it is large enough to hide in", async () => {
  const sql = await database();
  const names = ["A", "B", "C", "D", "E", "F"];
  const { token } = await abend(sql, Object.fromEntries(names.map((name) => [name, []])), Object.fromEntries(names.map((name, i) => [name, i ? { kann: ["garten"] } : { neugierig: ["garten"], kann: ["buehne"] }])));
  const guest = (await store.gastByToken(sql, token.get("A")!))!;
  assert.deepEqual(await resonanz(sql, guest), ["5 Gäste können dir etwas erzählen von: Garten.", "Damit bist du bisher allein im Raum: Vor Leuten auftreten. Man wird dich danach fragen."]);
  await store.clearAntworten(sql, token.get("B")!);
  assert.deepEqual(await resonanz(sql, guest), []);
});

test("nobody gets a question the hosts have not seen", async () => {
  const sql = await database();
  const { event } = await abend(sql, { Anna: satz("Bienen"), Ben: satz("Imkern") }, { Anna: { kann: ["garten"] }, Ben: { kann: ["garten"] } });
  const only = async () => (await store.listVerbindungen(sql, event))[0]!;
  await auftrag.finde(sql, event, "ohne");
  // Released while the model is still writing: it stays with what the hosts saw.
  const early = await only();
  const task = (await auftrag.nimm(sql))!;
  assert.equal(task.kind, "frage");
  assert.equal(await store.approveVerbindungen(sql, event, [early]), 1);
  assert.equal(await auftrag.liefere(sql, task.job, '{"anlass":"Beide: Bienen","fragen":["Wie viele Völker sind es?"]}'), false);
  assert.equal((await only()).question, early.question);
  // New questions make it a suggestion again. An old screen cannot release them.
  assert.equal(await auftrag.schreibe(sql, event, early.id), true);
  assert.equal((await only()).approved, false);
  await spiele(sql);
  assert.equal(await store.approveVerbindungen(sql, event, [early]), 0);
  assert.equal(await store.approveVerbindungen(sql, event, [await only()]), 1);
  // What the hosts write themselves is not overwritten either.
  await auftrag.schreibe(sql, event, early.id);
  const late = (await auftrag.nimm(sql))!;
  await store.setFrage(sql, event, early.id, "Unsere eigene Frage?");
  assert.equal(await auftrag.liefere(sql, late.job, '{"anlass":"","fragen":["Wie viele Völker sind es?"]}'), false);
  assert.equal((await only()).question, "Unsere eigene Frage?");
});

test("a search cut off between two steps goes on when someone looks", async () => {
  const sql = await database();
  const { event } = await abend(sql, { Anna: satz("Bienen"), Ben: satz("Imkern") });
  await auftrag.finde(sql, event);
  await sql`UPDATE e23_treffen_auftraege SET state='fertig' WHERE kind='stimme'`;
  assert.equal((await auftrag.stand(sql, event)).phase, "fertig");
});

test("how someone likes to talk is not passed on to the hosts", async () => {
  const sql = await database();
  const { event } = await abend(sql, { Anna: [], Ben: [] }, { Anna: { kann: ["garten"], takt: { tiefe: "tief" } }, Ben: { kann: ["garten"], takt: { tiefe: "locker" } } });
  await auftrag.finde(sql, event, "ohne");
  assert.deepEqual(Object.keys((await store.listVerbindungen(sql, event))[0]!.werte!).sort(), ["ab", "antrieb", "ba", "funke", "weg"]);
});
