// Run with: node --experimental-strip-types --test tests/treffen-beispiel.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { beispielabend } from "../lib/treffen-beispiel.ts";
import { BEISPIEL } from "../lib/treffen-beispiel-daten.ts";
import { GAESTE } from "../lib/treffen-beispiel-gaeste.ts";
import * as store from "../lib/treffen-store.ts";

test("the recording knows only the invented guests, each pair once", () => {
  const names = new Set(GAESTE.map((guest) => guest.name));
  const pairs = BEISPIEL.paare.map(({ wer }) => [...wer].sort().join("|"));
  assert.ok(BEISPIEL.paare.every(({ wer }) => wer[0] !== wer[1] && wer.every((name) => names.has(name))));
  assert.equal(new Set(pairs).size, pairs.length);
  for (const { fragen } of BEISPIEL.paare) for (const question of fragen) assert.match(question, /\?$/);
});

test("the example evening is complete without a language model", async () => {
  const pg = new PGlite();
  const sql: store.Sql = async (strings, ...values) => (await pg.query(strings.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows;
  await store.schema(sql);
  const event = await beispielabend(sql);
  const links = (await sql`SELECT a, b, strength, approved, question FROM e23_treffen_verbindungen WHERE event=${event}`) as { a: string; b: string; strength: number; approved: boolean; question: string }[];
  const met = new Set(links.flatMap(({ a, b }) => [a, b]));
  assert.ok(links.length >= 20);
  assert.ok(met.size >= GAESTE.length - 2, `${GAESTE.length - met.size} guests have nobody`);
  assert.ok(links.every(({ a, b, strength, question }) => a < b && strength > 0 && question));
  assert.ok(links.some(({ approved }) => approved) && links.some(({ approved }) => !approved));
  const [{ count }] = (await sql`SELECT count(*)::int AS count FROM e23_treffen_auftraege WHERE event=${event}`) as [{ count: number }];
  assert.equal(count, 0);
});
