import test from "node:test";
import assert from "node:assert/strict";
import { network } from "../lib/feier-netz.ts";

const rows = ["angemeldet", "sicher", "sicher", "vielleicht", "abgesagt"].map((status,i) =>
  ({ id: String(i), name: "Alex", status, guests: 3, email: "private", note: "private" }));

test("Confirmed name records only, even when names coincide", () => {
  assert.deepEqual(network(rows, []).people, ["0","1","2"].map(id => ({ id, name: "Alex" })));
});
test("Groups: no self links, stale IDs, duplicates or unconfirmed guests", () => {
  const groups = [
    { guests: ["1","0","2","0","3","4","5"], done: false, reason: "private" },
    { guests: ["1","0"], done: true },
    { guests: ["0","1"], done: false },
  ];
  assert.deepEqual(network(rows, groups).pairs, [
    { a: "0", b: "1", done: true }, { a: "0", b: "2", done: false }, { a: "1", b: "2", done: false }
  ]);
  assert.deepEqual(network([], groups), { people: [], pairs: [] });
});

import { makeGraph } from "../app/weihnachtsfeier/netzwerk/graph.js";
test("One edge per possible pair for typical attendance, bounded background for large events", () => {
  for (const n of [0,1,2,80,118,400]) {
    const people = Array.from({ length:n }, (_, i) => ({ id:String(i), name:"Test Person" }));
    const graph = makeGraph(people, []);
    assert.equal(graph.nodes.length, n);
    if (n <= 118) assert.equal(graph.background.length, n*(n-1)/2 || 0);
    else assert.ok(graph.background.length < 7500);
  }
});
