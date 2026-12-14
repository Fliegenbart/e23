// Run with: node --experimental-strip-types --test tests/fotobox-effects.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEffect, effects, toGray } from "../app/fotobox/effects.ts";

/** A grey ramp from black on the left to white on the right. */
function ramp(w: number, h: number) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      rgba[p] = rgba[p + 1] = rgba[p + 2] = Math.round((255 * x) / (w - 1));
      rgba[p + 3] = 255;
    }
  }
  return toGray(rgba, w, h);
}

test("every effect prints only black or white, and some of each", () => {
  const gray = ramp(300, 200);
  for (const fx of effects) {
    const bits = applyEffect(fx.id, gray, 0.5);
    assert.equal(bits.data.length, 300 * 200);
    assert.ok(bits.data.every((b) => b === 0 || b === 1), fx.id);
    const ink = bits.data.reduce((a, b) => a + b, 0) / bits.data.length;
    assert.ok(ink > 0.15 && ink < 0.85, `${fx.id}: ${ink}`);
  }
});

test("dark side gets more ink than the light side", () => {
  const gray = ramp(300, 200);
  for (const fx of effects) {
    const bits = applyEffect(fx.id, gray, 0.5);
    let left = 0;
    let right = 0;
    for (let y = 0; y < 200; y++) {
      for (let x = 0; x < 60; x++) left += bits.data[y * 300 + x];
      for (let x = 240; x < 300; x++) right += bits.data[y * 300 + x];
    }
    assert.ok(left > right * 2, `${fx.id}: ${left} vs ${right}`);
  }
});

test("Kubismus takes shards from the other moments", () => {
  const gray = ramp(300, 200);
  const flipped = { ...gray, data: gray.data.map((v) => 1 - v) };
  const alone = applyEffect("kubismus", gray, 0.5);
  const mixed = applyEffect("kubismus", gray, 0.5, 0, [flipped, flipped]);
  let diff = 0;
  for (let i = 0; i < alone.data.length; i++) diff += alone.data[i] !== mixed.data[i] ? 1 : 0;
  assert.ok(diff > alone.data.length * 0.1, `${diff}`);
});

test("every effect copes with odd picture sizes, like the live preview's", () => {
  for (const [w, h] of [[160, 90], [90, 160], [333, 211], [517, 518], [41, 77]]) {
    const gray = ramp(w, h);
    for (const fx of effects) {
      const bits = applyEffect(fx.id, gray, w / 600);
      assert.equal(bits.data.length, w * h, `${fx.id} ${w}x${h}`);
    }
  }
});
