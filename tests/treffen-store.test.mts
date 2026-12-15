// Run with: node --experimental-strip-types --test tests/treffen-store.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import * as store from "../lib/treffen-store.ts";
import { antworten, ausListe, material } from "../lib/treffen-fragen.ts";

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
      "https://example.com/clara",
    ),
    true,
  );
  assert.equal(await store.saveAntworten(sql, "gibt-es-nicht-0000", [], ""), false);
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
  assert.deepEqual(globe.links, [[jonas!.id, clara!.id]]);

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

test("only released answers of the scanned person reach the question writer", () => {
  const scanner = antworten([{ key: "suche", text: "Ich suche einen Drucker.", share: false }]);
  const scanned = antworten([
    { key: "arbeit", text: "Ich baue eine Druckerei um.", share: true },
    { key: "privat", text: "Meine Tochter kommt in die Schule.", share: false },
    { key: "thema", text: "Geheim", share: "ja" },
    { key: "unbekannt", text: "x", share: true },
  ]);
  const seen = material(scanner, scanned);
  assert.equal(seen.du.length, 1);
  assert.deepEqual(seen.gegenueber.map((entry) => entry.antwort), ["Ich baue eine Druckerei um."]);
  assert.ok(!JSON.stringify(seen).includes("Tochter"));
  assert.ok(!JSON.stringify(seen).includes("Geheim"));
});

test("about one pair in three gets a general opener, always the same pairs", () => {
  const pairs = Array.from({ length: 3000 }, (_, i) => `${crypto.randomUUID()}:${crypto.randomUUID()}:${i}`);
  const share = pairs.filter(ausListe).length / pairs.length;
  assert.ok(share > 0.29 && share < 0.38, `share was ${share}`);
  for (const pair of pairs.slice(0, 50)) assert.equal(ausListe(pair), ausListe(pair));
});
