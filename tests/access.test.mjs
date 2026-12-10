import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
process.loadEnvFile(".env.local");
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3001";
const phrase = "Wir verwechseln die Zusammenführung";
const post = (path, password, origin = base) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ password }),
    redirect: "manual",
  });
test("anonymous HTML and RSC do not contain the manifesto", async () => {
  for (const headers of [{}, { RSC: "1" }]) {
    const r = await fetch(base, { headers });
    const body = await r.text();
    assert.equal(r.status, 200);
    assert(!body.includes(phrase));
    assert(!body.includes(process.env.SITE_PASSWORD));
    assert.match(r.headers.get("cache-control"), /no-store|private/);
  }
});
test("incorrect password does not issue a session", async () => {
  const r = await post("/api/login", "wrong");
  assert.equal(r.status, 303);
  assert.match(r.headers.get("location"), /error=1/);
  assert.equal(r.headers.get("set-cookie"), null);
});
test("cross-origin login is rejected", async () => {
  assert.equal(
    (await post("/api/login", process.env.SITE_PASSWORD, "https://example.com"))
      .status,
    403,
  );
});
test("correct password grants access, secure cookie, logout clears it", async () => {
  const r = await post("/api/login", process.env.SITE_PASSWORD);
  assert.equal(r.status, 303);
  const cookie = r.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /Secure/i);
  assert.match(cookie, /SameSite=lax/i);
  const content = await fetch(base, {
    headers: { Cookie: cookie.split(";")[0] },
  });
  assert((await content.text()).includes(phrase));
  const out = await post("/api/logout", "");
  assert.equal(out.status, 303);
  assert.match(out.headers.get("set-cookie"), /Max-Age=0/);
});
test("forged and expired cookies do not grant access", async () => {
  for (const token of ["9999999999.forged", "1.forged"]) {
    const r = await fetch(base, {
      headers: { Cookie: `e23-session=${token}` },
    });
    assert(!(await r.text()).includes(phrase));
  }
});
test("manifest never appears in client JavaScript", () => {
  const fs = process.getBuiltinModule("node:fs");
  for (const file of fs
    .readdirSync(".next/static/chunks", { recursive: true })
    .filter((p) => p.endsWith(".js")))
    assert(
      !readFileSync(`.next/static/chunks/${file}`, "utf8").includes(phrase),
    );
});
test("the former blog is protected and leads to the wall after sign-in", async () => {
  const slug = "wenn-intelligenz-zur-commodity-wird";
  const article = "Souveränität bedeutet Handlungsfähigkeit";
  for (const path of ["/blog", `/blog/${slug}`, "/wand"]) {
    const r = await fetch(`${base}${path}`, { redirect: "manual" });
    assert.notEqual(r.status, 200);
    assert(!(await r.text()).includes(article));
  }
  assert.equal((await fetch(`${base}/api/wand`)).status, 401);
  const login = await fetch(`${base}/api/login`, {
    method: "POST",
    headers: {
      Origin: base,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      password: process.env.SITE_PASSWORD,
      next: `blog/${slug}`,
    }),
    redirect: "manual",
  });
  assert.equal(new URL(login.headers.get("location")).pathname, `/blog/${slug}`);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  for (const path of ["/blog", `/blog/${slug}`]) {
    const r = await fetch(`${base}${path}`, {
      headers: { Cookie: cookie },
      redirect: "manual",
    });
    assert(r.status >= 300 && r.status < 400);
    assert.equal(new URL(r.headers.get("location"), base).pathname, "/wand");
  }
  const evil = await post("/api/login", process.env.SITE_PASSWORD);
  assert.equal(new URL(evil.headers.get("location")).pathname, "/");
});
test("login ignores next targets outside the site", async () => {
  const r = await fetch(`${base}/api/login`, {
    method: "POST",
    headers: {
      Origin: base,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ password: "wrong", next: "//example.com" }),
    redirect: "manual",
  });
  assert.equal(r.headers.get("location").includes("example.com"), false);
});
test("timeline page and API require a session", async () => {
  const page = await fetch(`${base}/zeitstrahl`, { redirect: "manual" });
  assert.notEqual(page.status, 200);
  assert.match(page.headers.get("location"), /next=zeitstrahl/);
  const api = await fetch(`${base}/api/timeline`);
  assert.equal(api.status, 401);
  const write = await fetch(`${base}/api/timeline`, {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "create", title: "x" }),
  });
  assert.equal(write.status, 401);
});
test("timeline rejects invalid entries before touching the database", async () => {
  const login = await post("/api/login", process.env.SITE_PASSWORD);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const send = (body, origin = base) =>
    fetch(`${base}/api/timeline`, {
      method: "POST",
      headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const valid = {
    action: "create",
    title: "Test",
    lane: "kunden",
    status: "idee",
    starts: "2027-03-10",
    ends: "",
    owner: "",
    note: "",
  };
  assert.equal((await send(valid, "https://example.com")).status, 403);
  assert.equal((await send({ ...valid, ends: "2027-03-01" })).status, 400);
  assert.equal((await send({ ...valid, lane: "unbekannt" })).status, 400);
  assert.equal((await send({ ...valid, title: " " })).status, 400);
});
test("team page stays switched off until it is released", async () => {
  const login = await post("/api/login", process.env.SITE_PASSWORD);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const r = await fetch(`${base}/wir`, { headers: { Cookie: cookie } });
  assert.equal(r.status, 404);
});
test("goals API requires a session and validates input", async () => {
  assert.equal((await fetch(`${base}/api/goals`)).status, 401);
  const login = await post("/api/login", process.env.SITE_PASSWORD);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const send = (body, origin = base) =>
    fetch(`${base}/api/goals`, {
      method: "POST",
      headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const valid = { action: "create", due: "2027-06-30", body: "Test", owner: "" };
  assert.equal((await send(valid, "https://example.com")).status, 403);
  assert.equal((await send({ ...valid, body: " " })).status, 400);
  assert.equal((await send({ ...valid, due: "2027-02-31" })).status, 400);
  assert.equal((await send({ action: "toggle", id: "x", version: 1, done: true })).status, 400);
});
test("the AI worker door opens only with its own key, never with the site password or a session", async () => {
  const url = `${base}/api/wand/worker`;
  const take = (headers) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ action: "take" }),
    });
  assert.equal((await fetch(url)).status, 405);
  const closed = process.env.WALL_WORKER_KEY ? 401 : 503;
  assert.equal((await take({})).status, closed);
  assert.equal(
    (await take({ Authorization: `Bearer ${process.env.SITE_PASSWORD}` })).status,
    closed,
  );
  const login = await fetch(`${base}/api/login`, {
    method: "POST",
    redirect: "manual",
    headers: { Origin: base, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ password: process.env.SITE_PASSWORD }),
  });
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert(cookie);
  assert.equal((await take({ Cookie: cookie })).status, closed);
  // The wall's own button needs a session, and only asks for a reading.
  assert.equal(
    (
      await fetch(`${base}/api/wand/agent`, {
        method: "POST",
        headers: { Origin: base, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run" }),
      })
    ).status,
    401,
  );
});
