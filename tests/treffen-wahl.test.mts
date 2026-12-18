// Run with: node --experimental-strip-types --test tests/treffen-wahl.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import * as store from "../lib/treffen-store.ts";
import * as auftrag from "../lib/treffen-auftrag.ts";
import { THEMEN_MAX, Ungueltig, anlass, bewerte, bildePaare, frageAuftrag, gleich, leseFragen, leseProfil, leseThemen, raum, themenAuftraege, themenListe, type Eintrag, type Person } from "../lib/treffen-wahl.ts";

async function database() {
  const pg = new PGlite();
  const sql: store.Sql = async (strings, ...values) =>
    (await pg.query(strings.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
  await store.schema(sql);
  return sql;
}

const e = (thema: string, bereich = "Sonstiges", frei = true): Eintrag => ({ thema, bereich, frei });
const person = (id: string, welt: string, profil: Partial<Person["profil"]>): Person => ({ id, welt, profil: { l: [], s: [], k: [], ...profil } });

test("two entries mean the same thing", () => {
  assert.ok(gleich("Langlauf", "Skilanglauf"));
  assert.ok(gleich("Thomas Bernhard", "bernhard"));
  assert.ok(gleich("Angeln", "Angelruten"));
  assert.ok(gleich("Programmieren", "Programmierung"));
  assert.ok(!gleich("Musik", "Musical"));
  assert.ok(!gleich("Marathon", "Marketing"));
  assert.ok(!gleich("Jazz", "Jazzdance"), "short words must match exactly");
});

test("scoring: the rare shared passion, the search that meets experience, the passion that meets a skill", () => {
  const crowd = Array.from({ length: 20 }, (_, i) => person(`x${i}`, "Vertrieb", { l: [e("Reisen", "Reisen")] }));
  const people = [
    person("anna", "Logistik", { l: [e("Thomas Bernhard", "Literatur"), e("Reisen", "Reisen")] }),
    person("ben", "Musik", { l: [e("Bernhard", "Literatur"), e("Reisen", "Reisen")] }),
    person("cem", "Verlag", { l: [e("Angeln", "Natur und Draußen", false)] }),
    person("dana", "Software", { k: [e("Angelruten-Shop", "Gründung")] }),
    person("eli", "Logistik", { s: [e("Lagerumbau", "Logistik und Produktion")] }),
    person("fatma", "Handwerk", { k: [e("Lagerumbau", "Logistik und Produktion")] }),
    person("gero", "Logistik", { l: [e("Lyrik", "Literatur")] }),
    ...crowd,
  ];
  const room = raum(people);
  const of = (id: string) => room.tagged.find((entry) => entry.id === id)!;
  const score = (a: string, b: string) => bewerte(room, of(a), of(b));

  const bernhard = score("anna", "ben");
  assert.equal(bernhard.gruende[0]!.art, "gemeinsam");
  assert.equal(bernhard.gruende[0]!.thema, "Thomas Bernhard");
  assert.ok(bernhard.score >= 60, `rare shared passion: ${bernhard.score}`);

  // What half the room shares connects nobody in particular.
  const reisen = score("x1", "x2");
  assert.ok(reisen.score < 25, `common passion: ${reisen.score}`);
  assert.ok(score("anna", "x1").score > reisen.score, "the same theme counts for more across two worlds");

  assert.equal(score("eli", "fatma").gruende[0]!.art, "ergaenzung");
  assert.ok(score("eli", "fatma").score >= 60);

  const angel = score("cem", "dana");
  assert.equal(angel.gruende[0]!.art, "bruecke");
  assert.ok(angel.score >= 45);
  assert.equal(anlass(angel.gruende), "", "an unreleased reason finds the pair but is never named");
  assert.equal(anlass(bernhard.gruende), "Beide: Thomas Bernhard");

  // Only the field in common: a thin thread.
  const lyrik = score("anna", "gero");
  assert.equal(lyrik.gruende[0]!.art, "bereich");
  assert.ok(lyrik.score > 0 && lyrik.score < 30);
  assert.equal(score("cem", "eli").score, 0);
});

test("the sliders: how many per guest, how strong at least", () => {
  const people = [
    person("a", "X", { l: [e("Bienen"), e("Jazzgitarre"), e("Segeln")] }),
    person("b", "Y", { l: [e("Bienen")] }),
    person("c", "Y", { l: [e("Jazzgitarre")] }),
    person("d", "Z", { l: [e("Segeln")] }),
    person("e", "Z", { l: [e("Stricken", "Handwerk und Garten")] }),
    person("f", "X", { l: [e("Töpfern", "Handwerk und Garten")] }),
  ];
  const keys = (pro: number, schwelle: number) => bildePaare(people, { pro, schwelle }).map((pair) => `${pair.a}:${pair.b}`);
  assert.deepEqual(keys(3, 40).sort(), ["a:b", "a:c", "a:d"]);
  assert.equal(keys(1, 40).length, 1, "nobody gets more than the slider says");
  assert.ok(keys(3, 5).includes("e:f"), "a low threshold lets the thin threads in");
  assert.ok(!keys(3, 40).includes("e:f"));
  assert.deepEqual(bildePaare(people, { pro: 3, schwelle: 40 }, ["a:b"]).map((pair) => `${pair.a}:${pair.b}`).sort(), ["a:c", "a:d"], "an existing pair is not suggested again");
  assert.equal(bildePaare(people, { pro: 3, schwelle: 40 }, [], new Map([["a", 2]])).length, 1, "what a guest already has counts");
});

test("reading the model's notes and questions", () => {
  const answers = [
    { key: "thema" as const, text: "Thomas Bernhard und Langlauf", share: true },
    { key: "privat" as const, text: "Ich angle heimlich.", share: false },
  ];
  const read = leseProfil('```json\n{"leidenschaften":[{"thema":"Thomas Bernhard","bereich":"Literatur","aus":1},{"thema":"thomas  bernhard","bereich":"Literatur","aus":1},{"thema":"Angeln","bereich":"Erfunden","aus":2}],"sucht":[],"kann":[]}\n```', answers);
  assert.deepEqual(read.l, [
    { thema: "Thomas Bernhard", bereich: "Literatur", frei: true },
    { thema: "Angeln", bereich: "Sonstiges", frei: false },
  ]);
  assert.throws(() => leseProfil('{"leidenschaften":[{"thema":"X","bereich":"Sport","aus":3}],"sucht":[],"kann":[]}', answers), Ungueltig);
  assert.throws(() => leseProfil('{"leidenschaften":[]}', answers), Ungueltig);
  assert.throws(() => leseProfil("keine Ahnung", answers), Ungueltig);
  assert.deepEqual(leseFragen('<think>{"fragen":["x"]}</think>{"fragen":["„Welches Buch hat dich zuletzt geärgert?“","Na?","Welches Buch hat dich zuletzt geärgert?","Wohin würdest du morgen fahren?"]}'), ["Welches Buch hat dich zuletzt geärgert?", "Wohin würdest du morgen fahren?"]);
  assert.throws(() => leseFragen('{"fragen":["Na?"]}'), Ungueltig);
});

test("a question is only written from what both released", () => {
  assert.equal(frageAuftrag([{ key: "privat", text: "geheim", share: false }], []), null);
  const task = frageAuftrag([{ key: "privat", text: "geheim", share: false }, { key: "thema", text: "Bienen", share: true }], [{ key: "arbeit", text: "auch geheim", share: false }], "Beide: Bienen")!;
  assert.ok(task.user.includes("Bienen"));
  assert.ok(!task.user.includes("geheim"));
});

test("keywords the model found to mean the same count as one theme", () => {
  const people = [
    person("a", "X", { l: [e("Ahnenforschung", "Familie")] }),
    person("b", "Y", { l: [e("Genealogie", "Familie", false)] }),
    person("c", "X", { s: [e("Dienstplanung", "Personal")] }),
    person("d", "Y", { k: [e("Schichtplanung", "Personal")] }),
    person("f", "Z", { l: [e("Familienrecht", "Recht")] }),
  ];
  const keys = (same: string[][]) => bildePaare(people, { pro: 3, schwelle: 40 }, [], new Map(), same).map((pair) => `${pair.a}:${pair.b}`).sort();
  assert.deepEqual(keys([]), [], "different words: no pair by the rules alone");
  // A word nobody in this room has changes nothing, and a group does not pull in what only resembles one of its words.
  const pairs = bildePaare(people, { pro: 3, schwelle: 40 }, [], new Map(), [["Genealogie", "Ahnenforschung", "Familienforschung"], ["Schichtplanung", "Dienstplanung"], ["Familie", "Sippe"]]);
  assert.deepEqual(pairs.map((pair) => `${pair.a}:${pair.b}`).sort(), ["a:b", "c:d"]);
  assert.equal(anlass(pairs.find((pair) => pair.a === "c")!.gruende), "Suche trifft Erfahrung: Dienstplanung");
  assert.equal(anlass(pairs.find((pair) => pair.a === "a")!.gruende), "", "one side did not release it, so it stays unnamed");

  const liste = themenListe([...people, person("g", "", { k: [e("ahnenforschung", "Wissenschaft")] })]);
  assert.equal(liste.length, 5, "the same spelling is listed once");
  const [task] = themenAuftraege(liste);
  assert.ok(!/"(a|b|X|Y)"/.test(task!.user), "only keywords and fields go to the model");
  const at = (thema: string) => task!.themen.indexOf(thema) + 1;
  assert.deepEqual(leseThemen(`{"gruppen":[[${at("Genealogie")},${at("Ahnenforschung")}]]}`, task!.themen), [["Genealogie", "Ahnenforschung"]]);
  assert.deepEqual(leseThemen('{"gruppen":[]}', task!.themen), []);
  for (const bad of ['{"gruppen":[[1]]}', '{"gruppen":[[1,2],[2,3]]}', '{"gruppen":[[1,99]]}', '{"gruppen":[["Genealogie","Ahnenforschung"]]}', `{"gruppen":[[${Array.from({ length: 11 }, (_, i) => i + 1)}]]}`, "{}"]) assert.throws(() => leseThemen(bad, Array.from({ length: 20 }, (_, i) => `T${i}`)), Ungueltig, bad);

  // A group joins its own words, not whatever resembles one of them.
  const care = [person("p", "X", { k: [e("Pflege", "Gesundheit")] }), person("q", "Y", { l: [e("Fossilpflege", "Wissenschaft")] }), person("r", "Z", { l: [e("Fossilien", "Wissenschaft")] })];
  const careKeys = bildePaare(care, { pro: 3, schwelle: 40 }, [], new Map(), [["Fossilien", "Fossilpflege"]]).map((pair) => `${pair.a}:${pair.b}`).sort();
  assert.ok(careKeys.includes("q:r") && !careKeys.includes("p:r"), `${careKeys}`);
  assert.deepEqual(careKeys.filter((key) => key !== "q:r"), bildePaare(care, { pro: 3, schwelle: 40 }).map((pair) => `${pair.a}:${pair.b}`).sort(), "what the rules found alone stays as it was");

  // One theme is one reason, in either direction, also when one guest names it twice in words that resemble each other.
  const twice = [person("u", "X", { l: [e("Ahnenforschung"), e("Ahnenforscher")] }), person("v", "Y", { l: [e("Ahnenforschung")] }), person("w", "Z", { l: [e("Genealogie")] })];
  const tied = raum(twice, [["Ahnenforschung", "Genealogie"]]);
  const one = (id: string) => tied.tagged.find((entry) => entry.id === id)!;
  assert.equal(bewerte(tied, one("u"), one("v")).gruende.length, 1);
  assert.equal(bewerte(tied, one("u"), one("v")).score, bewerte(tied, one("v"), one("u")).score);
  assert.equal(bewerte(tied, one("u"), one("w")).score, bewerte(tied, one("w"), one("u")).score);
  assert.equal(bewerte(tied, one("u"), one("v")).score, bewerte(raum(twice), raum(twice).tagged[0]!, raum(twice).tagged[1]!).score, "a group does not change what two guests share by the same word");

  // A word filed under two fields shows both, so the model can tell that it may be two things.
  const bank = themenListe([person("m", "", { l: [e("Bank", "Finanzen")] }), person("n", "", { l: [e("Bank", "Handwerk und Garten")] })]);
  assert.deepEqual(bank, [{ thema: "Bank", bereich: "Finanzen, Handwerk und Garten" }]);

  const large = Array.from({ length: THEMEN_MAX + 2 }, (_, i) => ({ thema: `Thema ${i}`, bereich: "Sport" }));
  assert.deepEqual(themenAuftraege(large).map((part) => part.themen.length), [THEMEN_MAX, 2]);
  assert.equal(themenAuftraege(large.slice(0, THEMEN_MAX + 1)).length, 1, "a single keyword left over has nothing to be compared with");
  assert.equal(themenAuftraege(large.slice(0, 1)).length, 0);
});

/** Which keywords the stand-in model takes to mean the same. */
const SELBE = [["Imkerei", "Bienenzucht"]];

/** Stands in for the model: notes one passion per answer, named after the answer's first word. */
async function work(sql: store.Sql, seen: string[] = []) {
  for (;;) {
    const task = await auftrag.nimm(sql);
    if (!task) return seen;
    seen.push(task.user);
    if (task.kind === "themen") {
      const { themen } = JSON.parse(task.user) as { themen: { nr: number; thema: string }[] };
      const groups = SELBE.map((group) => themen.filter((entry) => group.includes(entry.thema)).map((entry) => entry.nr)).filter((group) => group.length > 1);
      await auftrag.liefere(sql, task.job, JSON.stringify({ gruppen: groups }));
    } else if (task.kind === "profil") {
      const { antworten } = JSON.parse(task.user) as { antworten: { nr: number; antwort: string }[] };
      await auftrag.liefere(sql, task.job, JSON.stringify({ leidenschaften: antworten.map((entry) => ({ thema: entry.antwort.split(" ")[0], bereich: "Sonstiges", aus: entry.nr })), sucht: [], kann: [] }));
    } else await auftrag.liefere(sql, task.job, '{"fragen":["Was hat dich zuletzt wirklich überrascht?","Wofür stehst du gern früh auf?","Was würdest du sofort noch einmal machen?"]}');
  }
}

test("from questionnaires to connections the hosts shape and guests may refuse", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["Anna Unverwechselbar; Logistik", "Ben; Musik", "Cem; Verlag", "Dana; Musik"]);
  const [anna, ben, cem, dana] = await store.listGaeste(sql, event);
  await store.saveAntworten(sql, anna!.token, [{ key: "thema", text: "Bienenzucht auf dem Dach", share: true }, { key: "privat", text: "Fliegenfischen streng vertraulich", share: false }], "");
  await store.saveAntworten(sql, ben!.token, [{ key: "thema", text: "Bienenzucht im Garten", share: true }], "");
  await store.saveAntworten(sql, cem!.token, [{ key: "privat", text: "Fliegenfischen am Wochenende", share: true }], "");
  // Dana fills in nothing: she is neither read nor suggested.

  assert.equal(await auftrag.lese(sql, event), 3);
  assert.deepEqual((await auftrag.stand(sql, event)).reading, { open: 3, done: 0, failed: 0 });
  const first = (await auftrag.nimm(sql))!;
  await assert.rejects(auftrag.liefere(sql, first.job, "Sie mag Bienen."), Ungueltig);
  await auftrag.scheitere(sql, first.job);
  const prompts = await work(sql);
  assert.ok(prompts.every((prompt) => !prompt.includes("Unverwechselbar")), "no names go to the model");
  assert.equal((await auftrag.stand(sql, event)).gelesen, 3);
  assert.equal(await auftrag.lese(sql, event), 0, "who has been read is not read again");

  // The sliders show what they would give before anything changes.
  assert.deepEqual(await auftrag.vorschau(sql, event, { pro: 3, schwelle: 40 }), { gelesen: 3, paare: 2, ohne: 0 });
  assert.deepEqual(await auftrag.vorschau(sql, event, { pro: 1, schwelle: 40 }), { gelesen: 3, paare: 1, ohne: 1 });
  assert.equal((await store.listVerbindungen(sql, event)).length, 0);

  assert.equal(await auftrag.bilde(sql, event, { pro: 3, schwelle: 40 }), 2);
  const written = await work(sql);
  assert.ok(written.every((prompt) => !prompt.includes("vertraulich")), "unreleased answers never reach a question");
  const links = await store.listVerbindungen(sql, event);
  const bees = links.find((link) => [link.a, link.b].includes(ben!.id))!;
  const fish = links.find((link) => [link.a, link.b].includes(cem!.id))!;
  assert.equal(bees.anlass, "Beide: Bienenzucht");
  assert.equal(fish.anlass, "", "found through an unreleased answer, so the reason stays unnamed");
  assert.equal(bees.fragen.length, 3);
  assert.equal(bees.question, bees.fragen[0]);
  assert.ok(links.every((link) => link.source === "ki" && !link.approved && link.strength >= 40 && link.a !== dana!.id && link.b !== dana!.id));

  // The workshop: another alternative, own words, new questions; nothing shows until taken over.
  await store.setFrage(sql, event, bees.id, "Was hat dich an Bienen zuerst gepackt?");
  assert.equal(await auftrag.schreibe(sql, event, fish.id), true);
  assert.deepEqual((await auftrag.stand(sql, event)).schreibt, [fish.id]);
  await work(sql);
  assert.equal(await auftrag.schreibe(sql, await store.createTreffen(sql, "Fremd", ""), fish.id), false);
  assert.equal((await store.listBegegnungen(sql, event)).links.length, 0);
  assert.equal(await store.pairQuestion(sql, anna!.id, ben!.id), "");
  await store.approveVerbindung(sql, event, null);
  assert.equal(await store.pairQuestion(sql, ben!.id, anna!.id), "Was hat dich an Bienen zuerst gepackt?");

  // Sliding again keeps what the hosts took over.
  assert.equal(await auftrag.bilde(sql, event, { pro: 1, schwelle: 90 }), 0);
  assert.equal((await store.listVerbindungen(sql, event)).length, 2);

  // A guest sees the offers and may take one off the list, for both.
  const offers = await store.vorschlaege(sql, anna!.id);
  assert.deepEqual(offers.map((offer) => [offer.name, offer.anlass]).sort(), [["Ben", "Beide: Bienenzucht"], ["Cem", ""]]);
  assert.equal(await store.declineVerbindung(sql, dana!.id, bees.id), false, "only one of the two may refuse");
  assert.equal(await store.declineVerbindung(sql, anna!.id, fish.id), true);
  assert.deepEqual((await store.vorschlaege(sql, cem!.id)).length, 0);
  assert.equal((await store.listBegegnungen(sql, event)).links.length, 1);
  assert.equal(await auftrag.bilde(sql, event, { pro: 3, schwelle: 40 }), 0, "what a guest refused is not offered again");

  // Changing an answer takes back what was read from the old one.
  await store.saveAntworten(sql, ben!.token, [{ key: "thema", text: "Bienenzucht im Garten", share: false }], "");
  assert.ok((await store.listVerbindungen(sql, event)).every((link) => link.a !== ben!.id && link.b !== ben!.id));
  assert.equal((await auftrag.stand(sql, event)).gelesen, 2);

  // Another event's key cannot touch this one.
  const other = await store.createTreffen(sql, "Fremd", "");
  await store.removeGast(sql, other, ben!.id);
  await store.setWelt(sql, other, ben!.id, "Gekapert");
  await store.setFrage(sql, other, fish.id, "Gekapert?");
  assert.equal((await store.listGaeste(sql, event)).find((guest) => guest.id === ben!.id)!.welt, "Musik");
  assert.ok((await store.listVerbindungen(sql, event)).every((link) => link.question !== "Gekapert?"));
  const keyOf = async (id: string) => (await store.listTreffen(sql)).find((entry) => entry.id === id)!.host_key;
  assert.notEqual(await keyOf(event), await keyOf(other));
  assert.equal(await store.treffenByKey(sql, await keyOf(event)), event);
  assert.equal(await store.treffenByKey(sql, "gibt-es-nicht"), null);

  // Without AI nothing is handed out and nothing read is kept.
  await auftrag.lese(sql, event, true);
  await store.setKi(sql, event, "aus");
  assert.equal(await auftrag.nimm(sql), null);
  assert.ok((await store.listVerbindungen(sql, event)).every((link) => link.source !== "ki"));
  assert.ok((await store.listGaeste(sql, event)).every((guest) => !guest.answered));
  assert.equal((await auftrag.stand(sql, event)).gelesen, 0);
});

test("a task that keeps failing is given up, one that was never answered is handed out again", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["Anna", "Ben"]);
  for (const guest of await store.listGaeste(sql, event)) await store.saveAntworten(sql, guest.token, [{ key: "thema", text: "Bienen", share: true }], "");
  await auftrag.lese(sql, event);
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

test("after reading, the event's keywords are compared once, and again when a read guest changes", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Empfang", "");
  await store.addGaeste(sql, event, ["Anna Unverwechselbar; Logistik", "Ben; Musik", "Cem; Verlag"]);
  const [anna, ben, cem] = await store.listGaeste(sql, event);
  await store.saveAntworten(sql, anna!.token, [{ key: "thema", text: "Bienenzucht auf dem Dach", share: true }], "");
  await store.saveAntworten(sql, ben!.token, [{ key: "thema", text: "Imkerei seit zehn Jahren", share: true }], "");
  await store.saveAntworten(sql, cem!.token, [{ key: "thema", text: "Segeln", share: true }], "");
  const themen = async () => ((await sql`SELECT themen FROM e23_treffen WHERE id=${event}`) as { themen: unknown }[])[0]!.themen;

  await auftrag.lese(sql, event);
  assert.deepEqual((await auftrag.stand(sql, event)).ordnen, { open: 1, done: 0, failed: 0 });
  const kinds: string[] = [];
  for (let task = await auftrag.nimm(sql); task; task = await auftrag.nimm(sql)) {
    kinds.push(task.kind);
    if (task.kind === "themen") {
      assert.ok(!task.user.includes("Unverwechselbar") && !task.user.includes("Dach"), "keywords only: no names, no answers");
      await assert.rejects(auftrag.liefere(sql, task.job, '{"gruppen":[[1,7]]}'), Ungueltig);
      const { themen: list } = JSON.parse(task.user) as { themen: { nr: number; thema: string }[] };
      await auftrag.liefere(sql, task.job, JSON.stringify({ gruppen: [list.filter((entry) => entry.thema !== "Segeln").map((entry) => entry.nr)] }));
    } else await auftrag.liefere(sql, task.job, JSON.stringify({ leidenschaften: [{ thema: (JSON.parse(task.user) as { antworten: { antwort: string }[] }).antworten[0]!.antwort.split(" ")[0], bereich: "Tiere", aus: 1 }], sucht: [], kann: [] }));
  }
  assert.deepEqual(kinds, ["profil", "profil", "profil", "themen"], "compared last, once all are read");
  assert.deepEqual(await themen(), [["Bienenzucht", "Imkerei"]]);
  assert.deepEqual(await auftrag.vorschau(sql, event, { pro: 3, schwelle: 40 }), { gelesen: 3, paare: 1, ohne: 1 });
  assert.equal(await auftrag.bilde(sql, event, { pro: 3, schwelle: 40 }), 1);
  assert.match((await store.listVerbindungen(sql, event))[0]!.anlass, /^Beide: (Bienenzucht|Imkerei)$/, "named with one guest's own word");
  assert.equal(await auftrag.lese(sql, event), 0);
  assert.equal((await auftrag.stand(sql, event)).ordnen.open, 0, "nothing new, nothing to compare again");

  // Ben takes his answers back: what was found with his words goes at once and is compared anew without him.
  await store.clearAntworten(sql, ben!.token);
  assert.equal(await themen(), null);
  assert.equal((await auftrag.vorschau(sql, event, { pro: 3, schwelle: 40 })).paare, 0);
  const again = (await auftrag.nimm(sql))!;
  assert.equal(again.kind, "themen");
  assert.ok(!again.user.includes("Imkerei"));
  await auftrag.liefere(sql, again.job, '{"gruppen":[]}');
  assert.deepEqual(await themen(), []);

  // A task that keeps failing leaves the event without groups; the next reading asks again.
  await sql`UPDATE e23_treffen SET themen=NULL WHERE id=${event}`;
  await auftrag.lese(sql, event);
  for (let i = 0; i < 3; i++) await auftrag.scheitere(sql, (await auftrag.nimm(sql))!.job);
  assert.equal(await auftrag.nimm(sql), null);
  assert.deepEqual((await auftrag.stand(sql, event)).ordnen, { open: 0, done: 0, failed: 1 });
  await auftrag.lese(sql, event);
  const retry = (await auftrag.nimm(sql))!;
  assert.equal(retry.kind, "themen");
  await auftrag.liefere(sql, retry.job, '{"gruppen":[]}');

  // The same when groups from an earlier comparison are still there: a failed comparison is asked for again.
  await sql`UPDATE e23_treffen_auftraege SET state='fehler' WHERE event=${event} AND kind='themen'`;
  assert.deepEqual(await themen(), []);
  await auftrag.lese(sql, event);
  assert.equal((await auftrag.nimm(sql))!.kind, "themen");
});

test("a large room is compared in parts", async () => {
  const sql = await database();
  const event = await store.createTreffen(sql, "Kongress", "");
  const count = Math.ceil((THEMEN_MAX + 20) / 6);
  await store.addGaeste(sql, event, Array.from({ length: count }, (_, i) => `Gast ${i}`));
  for (const [i, guest] of (await store.listGaeste(sql, event)).entries()) {
    const profil = { l: Array.from({ length: 6 }, (_, j) => e(`Thema${String(i * 6 + j).padStart(4, "0")}`, "Sport")), s: [], k: [] };
    await sql`UPDATE e23_treffen_gaeste SET answers='[{"key":"thema","text":"x","share":true}]'::jsonb, consent_at=now(), profil=${JSON.stringify(profil)}::jsonb WHERE id=${guest.id}`;
  }
  await auftrag.lese(sql, event);
  const first = (await auftrag.nimm(sql))!;
  assert.equal((JSON.parse(first.user) as { themen: unknown[] }).themen.length, THEMEN_MAX);
  await auftrag.liefere(sql, first.job, '{"gruppen":[[1,2]]}');
  assert.equal(((await sql`SELECT themen FROM e23_treffen WHERE id=${event}`) as { themen: unknown }[])[0]!.themen, null, "not stored before every part is done");
  const second = (await auftrag.nimm(sql))!;
  assert.equal(second.job, first.job);
  assert.equal((JSON.parse(second.user) as { themen: unknown[] }).themen.length, count * 6 - THEMEN_MAX);
  await auftrag.liefere(sql, second.job, '{"gruppen":[[1,2]]}');
  assert.equal(await auftrag.nimm(sql), null);
  assert.deepEqual(((await sql`SELECT themen FROM e23_treffen WHERE id=${event}`) as { themen: unknown }[])[0]!.themen, [["Thema0000", "Thema0001"], [`Thema${String(THEMEN_MAX).padStart(4, "0")}`, `Thema${String(THEMEN_MAX + 1).padStart(4, "0")}`]]);
});
