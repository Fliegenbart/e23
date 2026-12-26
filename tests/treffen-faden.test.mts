// Run with: node --experimental-strip-types --test tests/treffen-faden.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import * as faden from "../lib/treffen-faden.ts";
import { KARTE_MAX, THEMEN, karte, leereKarte } from "../lib/treffen-karte.ts";
import { VORRAT } from "../lib/treffen-vorrat.ts";

const w = (values: Partial<faden.Werte>): faden.Werte => ({ ...faden.NULLWERTE, ...values });
const seite = (raw: unknown, welt = "") => ({ karte: karte(raw), welt });

test("a board is read defensively", () => {
  const read = karte({ kann: ["garten", "garten", "raketen", 7], neugierig: ["garten", "musik"], takt: { rolle: "fragen", tiefe: "egal" } });
  assert.deepEqual(read, { kann: ["garten"], neugierig: ["musik"], takt: { rolle: "fragen" } });
  for (const odd of [null, "x", [], { kann: "garten" }]) assert.deepEqual(karte(odd), leereKarte());
  assert.equal(karte({ kann: THEMEN.map((entry) => entry.id) }).kann.length, KARTE_MAX);
});

test("threads twist: two hold better than one, none exceeds the whole", () => {
  assert.equal(faden.halt(faden.NULLWERTE), 0);
  assert.ok(faden.halt(w({ ab: 1, funke: 1 })) > faden.halt(w({ ab: 1 })));
  assert.ok(faden.halt(w({ ab: 1, ba: 1 })) > faden.halt(w({ ab: 1 })), "being useful to each other counts for more");
  assert.equal(faden.halt(w({ ab: 0.4, ba: 0.9 })), faden.halt(w({ ab: 0.9, ba: 0.4 })), "whose turn it is does not matter");
  assert.ok(faden.halt({ ab: 1, ba: 1, funke: 1, weg: 1, antrieb: 1 }) < 1);
});

test("circumstances shift a connection but cannot make one", () => {
  const talk = seite({ takt: { rolle: "erzaehlen", tiefe: "tief", arbeit: "gern" } }, "Zoll");
  const ask = seite({ takt: { rolle: "fragen", tiefe: "tief", arbeit: "gern" } }, "Musik");
  const twin = seite({ takt: { rolle: "erzaehlen", tiefe: "locker", arbeit: "nicht" } }, "Zoll");
  assert.ok(faden.urteile(talk, ask, w({ ab: 0.7 })).staerke > faden.urteile(talk, twin, w({ ab: 0.7 })).staerke);
  assert.equal(faden.urteile(talk, ask, faden.NULLWERTE).staerke, 0);
  assert.equal(faden.urteile(talk, seite({}), w({ ab: 0.7 })).fremd, null, "no world named, no judgement about it");
});

test("the board finds curiosity that meets experience, in both directions", () => {
  const rare = () => 1;
  const [a, b] = [karte({ kann: ["musik"], neugierig: ["garten"] }), karte({ kann: ["garten", "musik"], neugierig: [] })];
  const reasons = faden.brettGruende(a, b, rare);
  assert.deepEqual(reasons.map((entry) => [entry.faden, entry.id]), [["neugier", "garten"], ["funke", "musik"]]);
  assert.equal(faden.brettAnlass(reasons), "Neugier trifft Erfahrung: Garten");
  const [one, other] = [faden.brettWerte(reasons), faden.brettWerte(faden.brettGruende(b, a, rare))];
  assert.equal(one.ab, other.ba);
  assert.equal(faden.halt(one), faden.halt(other));
  assert.equal(faden.brettAnlass([]), "");
});

test("what half the room loves connects nobody in particular", () => {
  const cards = [...Array.from({ length: 10 }, () => karte({ kann: ["reisen"] })), karte({ kann: ["buehne"] }), karte({ kann: ["buehne"] })];
  const rare = faden.seltenheit(cards);
  assert.ok(rare("buehne") > 2 * rare("reisen"));
});

test("every topic makes three proper questions for every thread", () => {
  for (const { id } of THEMEN)
    for (const kind of ["neugier", "funke", "weg"] as const) {
      const questions = faden.brettFragen([{ faden: kind, id, wert: 1 }]);
      assert.equal(new Set(questions).size, 3);
      for (const question of questions) assert.ok(question.endsWith("?") && question.length <= 140 && !question.includes("undefined"), question);
    }
  const all = Object.values(VORRAT).flatMap(({ kenner, alle }) => [...kenner, ...alle]);
  assert.equal(new Set(all).size, THEMEN.length * 6, "no question twice");
});

test("nobody is left out while someone popular has more than one", () => {
  // The star would take p and q; r knows only the star.
  const edges = [
    { a: "p", b: "stern", staerke: 90 },
    { a: "q", b: "stern", staerke: 80 },
    { a: "p", b: "q", staerke: 70 },
    { a: "r", b: "stern", staerke: 60 },
    { a: "stern", b: "z", staerke: 20 },
  ];
  const chosen = faden.waehle(edges, 2, 50);
  assert.deepEqual(chosen.map((edge) => edge.staerke), [90, 70, 60]);
  const count = new Map<string, number>();
  for (const edge of chosen) for (const id of [edge.a, edge.b]) count.set(id, (count.get(id) ?? 0) + 1);
  assert.ok([...count.values()].every((n) => n <= 2));
  assert.ok(!count.has("z"), "a connection too weak is not made only to be fair");
  assert.deepEqual(faden.waehle([...edges].reverse(), 2, 50), chosen, "the order the pairs come in changes nothing");
  assert.equal(faden.waehle(edges, 2, 50, new Map([["stern", 2]])).length, 1, "what the hosts took over counts");
});
