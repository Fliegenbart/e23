// Run with: node --experimental-strip-types --test tests/treffen-wahl.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import * as store from "../lib/treffen-store.ts";
import * as auftrag from "../lib/treffen-auftrag.ts";
import { KANDIDATEN, Ungueltig, frageAuftrag, kandidaten, leseFrage, leseWahl, waehlePaare, type Person } from "../lib/treffen-wahl.ts";

async function database() {
  const pg = new PGlite();
  const sql: store.Sql = async (strings, ...values) =>
    (await pg.query(strings.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
  await store.schema(sql);
  return sql;
}

const person = (id: string, welt: string, text = ""): Person => ({ id, welt, answers: text ? [{ key: "thema", text, share: true }] : [] });

test("candidates: everyone when few, a fixed mixed draw when many", () => {
  const few = [person("a", "X"), person("b", "X"), person("c", "Y")];
  assert.deepEqual(kandidaten(few[0]!, few).sort(), ["b", "c"]);

  const many = Array.from({ length: 200 }, (_, i) => person(`g${String(i).padStart(3, "0")}`, i % 2 ? "Logistik" : "Musik", i === 150 || i === 0 ? "Bienenzucht auf dem Dach" : `Thema ${i}`));
  const self = many[0]!;
  const drawn = kandidaten(self, many);
  assert.equal(drawn.length, KANDIDATEN);
  assert.equal(new Set(drawn).size, KANDIDATEN);
  assert.ok(!drawn.includes(self.id));
  assert.deepEqual(kandidaten(self, many), drawn, "the same draw every time");
  // The one guest who shares a rare word is in, although 199 others compete for 30 places.
  assert.ok(drawn.includes("g150"));
  const other = drawn.filter((id) => many.find((guest) => guest.id === id)!.welt !== self.welt).length;
  assert.ok(other >= 20, `mostly other worlds, got ${other}`);
});

test("reading the model's picks", () => {
  assert.deepEqual(leseWahl('Gern:\n```json\n{"wahl":[{"nr":2,"staerke":4,"art":"bruecke"},{"nr":2,"staerke":1,"art":"gemeinsam"},{"nr":1,"staerke":5,"art":"ergaenzung"}]}\n```', 3), [
    { nr: 1, staerke: 5, art: "ergaenzung" },
    { nr: 2, staerke: 4, art: "bruecke" },
  ]);
  assert.deepEqual(leseWahl('<think>{"wahl":[{"nr":9}]}</think>{"wahl":[]}', 3), []);
  assert.throws(() => leseWahl('{"wahl":[{"nr":4,"staerke":3,"art":"bruecke"}]}', 3), Ungueltig);
  assert.throws(() => leseWahl('{"wahl":[{"nr":1,"staerke":3,"art":"sympathie"}]}', 3), Ungueltig);
  assert.throws(() => leseWahl("keine Ahnung", 3), Ungueltig);
  assert.equal(leseFrage('{"frage":"„Was hat dich zuletzt wirklich überrascht?“"}'), "Was hat dich zuletzt wirklich überrascht?");
  assert.throws(() => leseFrage('{"frage":"Na?"}'), Ungueltig);
});

test("picks become pairs: mutual and across worlds first, nobody overbooked, weak one-sided picks dropped", () => {
  const guests = [
    { id: "a", welt: "Logistik" },
    { id: "b", welt: "Musik" },
    { id: "c", welt: "Logistik" },
    { id: "d", welt: "Verlag" },
    { id: "e", welt: "Musik" },
  ];
  const pairs = waehlePaare(guests, [
    { from: "a", to: "b", staerke: 4, art: "bruecke" },
    { from: "b", to: "a", staerke: 3, art: "gemeinsam" },
    { from: "a", to: "c", staerke: 5, art: "ergaenzung" },
    { from: "a", to: "d", staerke: 4, art: "ergaenzung" },
    { from: "e", to: "d", staerke: 2, art: "gemeinsam" },
    { from: "c", to: "e", staerke: 3, art: "bruecke" },
    { from: "x", to: "a", staerke: 5, art: "bruecke" },
  ]);
  // a–b: 4+3, mutual, across = 10. a–c: 5. a–d: 4+1 = 5 but a is full after two. e–d: too weak alone. c–e: 3+1.
  assert.deepEqual(pairs, [
    { a: "a", b: "b", art: "bruecke", strength: 5 },
    { a: "a", b: "c", art: "ergaenzung", strength: 5 },
    { a: "c", b: "e", art: "bruecke", strength: 3 },
  ]);
  // A pair that is connected already is not suggested again.
  assert.ok(!waehlePaare(guests, [{ from: "a", to: "b", staerke: 5, art: "bruecke" }], ["a:b"]).length);
});

test("a question is only written from what both released", () => {
  assert.equal(frageAuftrag([{ key: "privat", text: "geheim", share: false }], []), null);
  const task = frageAuftrag([{ key: "privat", text: "geheim", share: false }, { key: "thema", text: "Bienen", share: true }], [{ key: "arbeit", text: "auch geheim", share: false }])!;
  assert.ok(task.user.includes("Bienen"));
  assert.ok(!task.user.includes("geheim"));
});

test("from questionnaires to suggestions the hosts take over", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["Anna Unverwechselbar; Logistik", "Ben; Musik", "Cem; Verlag", "Dana; Musik"]);
  const guests = await store.listGaeste(sql, event);
  const [anna, ben, cem, dana] = guests;
  await store.saveAntworten(sql, anna!.token, [{ key: "suche", text: "Ich suche jemanden, der Lager umgebaut hat.", share: true }, { key: "privat", text: "Streng vertraulich.", share: false }], "");
  await store.saveAntworten(sql, ben!.token, [{ key: "arbeit", text: "Ich habe ein Lager zum Proberaum umgebaut.", share: true }], "");
  await store.saveAntworten(sql, cem!.token, [{ key: "thema", text: "Papierpreise.", share: false }], "");
  // Dana fills in nothing: she is neither read nor suggested.

  assert.equal(await auftrag.plane(sql, event), 3);
  assert.deepEqual((await auftrag.stand(sql, event)).reading, { open: 3, done: 0, failed: 0 });

  // A model that always picks the first on its list; the first answer is unusable once.
  let stumbled = false;
  const prompts: string[] = [];
  for (;;) {
    const task = await auftrag.nimm(sql);
    if (!task) break;
    prompts.push(task.user);
    assert.ok(!task.user.includes("Unverwechselbar"), "no names go to the model");
    if (task.kind === "wahl") {
      if (!stumbled) {
        stumbled = true;
        await assert.rejects(auftrag.liefere(sql, task.job, "Ich würde sagen: die Erste."), Ungueltig);
      }
      assert.equal(await auftrag.liefere(sql, task.job, '{"wahl":[{"nr":1,"staerke":4,"art":"ergaenzung"}]}'), true);
      assert.equal(await auftrag.liefere(sql, task.job, '{"wahl":[]}'), false, "a task is taken once");
    } else {
      assert.ok(!task.user.includes("vertraulich") && !task.user.includes("Papierpreise"), "unreleased answers never reach the question");
      await auftrag.liefere(sql, task.job, '{"frage":"Was war dein mutigster Umbau?"}');
    }
  }
  assert.ok(prompts.some((prompt) => prompt.includes("Streng vertraulich")), "choosing may read everything");

  const links = await store.listVerbindungen(sql, event);
  assert.ok(links.length >= 1 && links.length <= 3);
  assert.ok(links.every((link) => link.source === "ki" && !link.approved && link.kind === "ergaenzung" && link.strength >= 4));
  assert.ok(links.every((link) => link.a !== dana!.id && link.b !== dana!.id));
  const state = await auftrag.stand(sql, event);
  assert.equal(state.reading.done, 3);
  assert.equal(state.writing.open, 0);

  // Until the hosts take a suggestion over, neither the big screen nor a scan shows it.
  const annaBen = links.find((link) => [link.a, link.b].includes(anna!.id) && [link.a, link.b].includes(ben!.id));
  assert.ok(annaBen?.asked);
  assert.equal((await store.listBegegnungen(sql, event)).links.length, 0);
  assert.equal(await store.pairQuestion(sql, anna!.id, ben!.id), "");
  await store.approveVerbindung(sql, event, annaBen!.id);
  assert.equal((await store.listBegegnungen(sql, event)).links.length, 1);
  assert.equal(await store.pairQuestion(sql, ben!.id, anna!.id), "Was war dein mutigster Umbau?");

  // Whoever withdraws their answers takes the suggestions read from them along.
  await store.clearAntworten(sql, anna!.token);
  assert.ok((await store.listVerbindungen(sql, event)).every((link) => link.a !== anna!.id && link.b !== anna!.id));

  // Another event's key cannot touch this one.
  const other = await store.createTreffen(sql, "Fremd", "");
  await store.removeGast(sql, other, ben!.id);
  await store.setWelt(sql, other, ben!.id, "Gekapert");
  assert.equal((await store.listGaeste(sql, event)).find((guest) => guest.id === ben!.id)!.welt, "Musik");
  const [mine, theirs] = [event, other].map(async (id) => (await store.listTreffen(sql)).find((entry) => entry.id === id)!.host_key);
  assert.notEqual(await mine, await theirs);
  assert.equal(await store.treffenByKey(sql, await mine!), event);
  assert.equal(await store.treffenByKey(sql, "gibt-es-nicht"), null);

  // Without AI nothing is handed out and the suggestions are gone.
  await auftrag.plane(sql, event);
  await store.setKi(sql, event, "aus");
  assert.equal(await auftrag.nimm(sql), null);
  assert.ok((await store.listVerbindungen(sql, event)).every((link) => link.source !== "ki"));
  assert.ok((await store.listGaeste(sql, event)).every((guest) => !guest.answered), "and the answers are not kept");
  assert.deepEqual((await store.gastByToken(sql, ben!.token))!.answers, []);
});

test("a task that keeps failing is given up, one that was never answered is handed out again", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["Anna", "Ben"]);
  for (const guest of await store.listGaeste(sql, event)) await store.saveAntworten(sql, guest.token, [{ key: "thema", text: "Bienen", share: true }], "");
  await auftrag.plane(sql, event);
  const first = (await auftrag.nimm(sql, new Date("2027-01-01T10:00:00Z")))!;
  const second = (await auftrag.nimm(sql, new Date("2027-01-01T10:01:00Z")))!;
  assert.notEqual(first.job, second.job);
  assert.equal(await auftrag.nimm(sql, new Date("2027-01-01T10:05:00Z")), null);
  assert.equal((await auftrag.nimm(sql, new Date("2027-01-01T10:40:00Z")))!.job, first.job);
  for (let i = 0; i < 3; i++) {
    assert.equal(await auftrag.scheitere(sql, second.job), true);
    if (i < 2) assert.equal((await auftrag.nimm(sql, new Date("2027-01-01T10:41:00Z")))!.job, second.job);
  }
  assert.equal((await auftrag.stand(sql, event)).reading.failed, 1);
});
