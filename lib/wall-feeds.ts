import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { db } from "./workspace/db";
import { ensureWall } from "./wall";

/**
 * News from outside: the wall pulls new articles from RSS and Atom feeds and
 * hangs each one up as a text with its title, a short excerpt and the link.
 */

export const maxFeeds = 20;
const maxBytes = 2 * 1024 * 1024;
const firstPull = 3;
const perPull = 5;
const freshDays = 14;

export type FeedItem = {
  guid: string;
  title: string;
  link: string;
  excerpt: string;
  date: Date | null;
};

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  auml: "ä",
  ouml: "ö",
  uuml: "ü",
  Auml: "Ä",
  Ouml: "Ö",
  Uuml: "Ü",
  szlig: "ß",
  laquo: "«",
  raquo: "»",
  bdquo: "„",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
};
const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return entities[code] ?? whole;
    const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
  });
/** Markup of any kind down to plain words. */
const plain = (raw: string) =>
  decode(
    decode(raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"))
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
const field = (block: string, ...tags: string[]) => {
  for (const tag of tags) {
    const m = block.match(
      new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"),
    );
    if (m && m[1].trim()) return m[1];
  }
  return "";
};

/** Reads RSS 2.0 and Atom well enough for titles, links, dates and excerpts. */
export function parseFeed(xml: string): { title: string; items: FeedItem[] } {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  const head = blocks.length ? xml.slice(0, xml.indexOf(blocks[0]!)) : xml;
  const items = blocks.map((block): FeedItem => {
    const atom =
      block.match(/<link\b[^>]*\brel=["']alternate["'][^>]*\bhref=["']([^"']+)["']/i) ??
      block.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i);
    const link = decode(atom?.[1] ?? plain(field(block, "link"))).trim();
    const stamp = plain(field(block, "pubDate", "published", "updated", "dc:date"));
    const date = stamp ? new Date(stamp) : null;
    const text = plain(field(block, "description", "summary", "content:encoded", "content"));
    return {
      guid: plain(field(block, "guid", "id")) || link,
      title: plain(field(block, "title")).slice(0, 200),
      link: /^https?:\/\//i.test(link) ? link : "",
      excerpt: text.length > 500 ? text.slice(0, 500).replace(/\s+\S*$/, "") + " …" : text,
      date: date && !Number.isNaN(+date) ? date : null,
    };
  });
  return {
    title: plain(field(head, "title")).slice(0, 120),
    items: items.filter((i) => i.title && i.guid),
  };
}

const privateAddress = (ip: string) =>
  isIP(ip) === 4
    ? /^(0|10|127)\./.test(ip) ||
      /^169\.254\./.test(ip) ||
      /^192\.168\./.test(ip) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)
    : /^(::1?$|f[cd]|fe[89ab]|::ffff:)/i.test(ip);

/** Only public https addresses, so a feed can never point into a private network. */
export async function publicUrl(value: string): Promise<URL> {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    throw new Error("Bitte eine https-Adresse ohne Port und Zugangsdaten angeben.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) || !host.includes(".") || /\.(local|internal|localhost)$/i.test(host))
    throw new Error("Diese Adresse ist nicht erlaubt.");
  const found = await lookup(host, { all: true }).catch(() => []);
  if (!found.length || found.some((a) => privateAddress(a.address)))
    throw new Error("Diese Adresse ist nicht erreichbar oder nicht erlaubt.");
  return url;
}

async function download(address: string, hops = 0): Promise<string> {
  const url = await publicUrl(address);
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(12000),
    headers: {
      "User-Agent": "feed-reader/1.0",
      Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5",
    },
  });
  if (response.status >= 300 && response.status < 400) {
    const next = response.headers.get("location");
    if (!next || hops >= 3) throw new Error("Zu viele Weiterleitungen.");
    return download(new URL(next, url).toString(), hops + 1);
  }
  if (!response.ok) throw new Error(`Der Feed antwortet mit ${response.status}.`);
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("Der Feed ist zu groß.");
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}

const reason = (error: unknown) =>
  error instanceof Error && /^(Bitte|Diese|Zu viele|Der Feed)/.test(error.message)
    ? error.message
    : error instanceof Error && error.name === "TimeoutError"
      ? "Der Feed antwortet nicht."
      : "Der Feed ließ sich nicht lesen.";

export async function addFeed(value: string) {
  const url = (await publicUrl(value)).toString();
  await ensureWall();
  const sql = db();
  const [{ n }] = (await sql`SELECT count(*)::int AS n FROM e23_wall_feeds`) as { n: number }[];
  if (n >= maxFeeds) throw new Error(`Bitte höchstens ${maxFeeds} Feeds.`);
  const parsed = parseFeed(await download(url).catch((e) => {
    throw new Error(reason(e));
  }));
  if (!parsed.items.length)
    throw new Error("Unter dieser Adresse wurde kein RSS- oder Atom-Feed gefunden.");
  // Each feed gets its own column to the right of everything else.
  const rows = await sql`INSERT INTO e23_wall_feeds(id, url, title, lane) SELECT ${randomUUID()}, ${url}, ${parsed.title || new URL(url).hostname}, greatest(coalesce((SELECT max(x) FROM e23_wall), 0) + 900, coalesce((SELECT max(lane) FROM e23_wall_feeds), 0) + 440) ON CONFLICT (url) DO NOTHING RETURNING id`;
  if (!rows.length) throw new Error("Diesen Feed gibt es schon.");
}

export async function removeFeed(id: string) {
  await ensureWall();
  const rows = await db()`DELETE FROM e23_wall_feeds WHERE id = ${id} RETURNING id`;
  return rows.length > 0;
}

/** Pulls every feed and hangs up what is new. One failing feed never stops the others. */
export async function pullFeeds(): Promise<{ added: number; failed: number; note: string }> {
  await ensureWall();
  const sql = db();
  const feeds = (await sql`SELECT id, url, title, lane, last_checked IS NULL AS first FROM e23_wall_feeds ORDER BY created_at, id`) as {
    id: string;
    url: string;
    title: string;
    lane: number;
    first: boolean;
  }[];
  let added = 0;
  let failed = 0;
  for (const feed of feeds) {
    try {
      const parsed = parseFeed(await download(feed.url));
      const keyed = parsed.items.map((item) => ({
        ...item,
        key: createHash("sha256").update(feed.id + "\n" + item.guid).digest("hex"),
      }));
      const seen = new Set(
        ((await sql`SELECT key FROM e23_wall_feed_items WHERE key = ANY(${keyed.map((i) => i.key)}::text[])`) as { key: string }[]).map((r) => r.key),
      );
      const cutoff = Date.now() - freshDays * 86400000;
      const fresh = keyed
        .filter((i) => !seen.has(i.key) && (feed.first || !i.date || +i.date >= cutoff))
        .sort((a, b) => +(b.date ?? 0) - +(a.date ?? 0))
        .slice(0, feed.first ? firstPull : perPull)
        .reverse();
      const name = (parsed.title || feed.title).slice(0, 80);
      for (const item of fresh) {
        const id = randomUUID();
        const body = [item.title, item.excerpt, item.link, "#news"].filter(Boolean).join("\n\n");
        const when = item.date && +item.date <= Date.now() ? item.date.toISOString() : null;
        // Newest on top of the feed's column; what was seen once never comes back.
        await sql.transaction([
          sql`INSERT INTO e23_wall_feed_items(key, feed_id, note_id) VALUES(${item.key}, ${feed.id}, ${id})`,
          sql`INSERT INTO e23_wall(id, body, author, source, x, y, created_at) SELECT ${id}, ${body}, ${name}, ${item.link ? new URL(item.link).hostname.replace(/^www\./, "") : ""}, ${feed.lane}, coalesce(min(y), 320) - 320, coalesce(${when}::timestamptz, now()) FROM e23_wall WHERE x = ${feed.lane} AND author = ${name}`,
        ]);
        added++;
      }
      // Everything else in the feed counts as seen, so old items never flood the wall.
      const rest = keyed.filter((i) => !seen.has(i.key) && !fresh.includes(i));
      if (rest.length)
        await sql`INSERT INTO e23_wall_feed_items(key, feed_id) SELECT k, ${feed.id} FROM unnest(${rest.map((i) => i.key)}::text[]) AS k ON CONFLICT DO NOTHING`;
      await sql`UPDATE e23_wall_feeds SET last_checked = now(), last_error = '', title = ${name || feed.title} WHERE id = ${feed.id}`;
    } catch (error) {
      failed++;
      console.error("wall feed failed", error instanceof Error ? error.name : "unknown");
      await sql`UPDATE e23_wall_feeds SET last_checked = now(), last_error = ${reason(error)} WHERE id = ${feed.id}`.catch(() => {});
    }
  }
  const note = !feeds.length
    ? "Es ist noch kein Feed eingetragen."
    : `${added} ${added === 1 ? "neuer Artikel" : "neue Artikel"} aus ${feeds.length} ${feeds.length === 1 ? "Feed" : "Feeds"}${failed ? `, ${failed} nicht erreichbar` : ""}.`;
  return { added, failed, note };
}
