"use client";
import { useId, useEffect, useMemo, useRef, useState } from "react";
import { OHNE_WELT, weltFarben } from "@/lib/treffen-fragen";
import type { Kreis } from "@/lib/feier-kreis";
import { fragenFuer } from "@/lib/feier-fragen";
import { modes, useCircleMotion, usePanelFit } from "./motion";
import "./kreis.css";

/** The dot shows which host a guest comes from, so people know whom to ask. */
const hosts = [
  { id: "david", name: "David", colour: "#ff6a3d" },
  { id: "daniel", name: "Daniel", colour: "#00e08f" },
  { id: "stefan", name: "Stefan", colour: "#6aa8ff" },
] as const;
const hostColour = (host: string) =>
  hosts.find((entry) => entry.id === host)?.colour;
/** Connections are plain; the ones in the spotlight glow. */
const LINE = "#d9d6cc";
const GLOW = "#ffcb52";
/** A fixed number per guest, so everyone keeps their seat between reloads. */
const seat = (id: string) => {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++)
    hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return hash >>> 0;
};
const size = { w: 1100, h: 1100, r: 338 };
/** Server and browser disagree on the last digit of a sine; rounded, both draw the same picture. */
const round = (n: number) => Math.round(n * 100) / 100;
/** How long the spotlight stays on one connection, and how often data is fetched. */
const STAY = 12000;
const REFRESH = 15000;
/** A tapped name lets go again by itself, and the pointer hides when idle. */
const HOLD = 60000;
const IDLE = 4000;
/** How many of a guest's connections fit beside the circle. */
const SHOWN = 6;
/** Names are found without caring about case or accents. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** The circle on the big screen: everyone's name, who should meet whom. */
export function KreisScreen({
  initial,
  embedded = false,
  feed = "/api/anmeldung/kreis",
  login = "/?next=weihnachtsfeier/kreis",
  heading = ["Weihnachtsfeier", "Esplanade 23"],
  legend = true,
  ticking = true,
  pool = fragenFuer,
  bright = false,
  tint,
  wake = false,
  worlds = false,
  rahmen,
}: {
  initial: Kreis;
  /** Inside the guest page's tab instead of filling the page. */
  embedded?: boolean;
  /** Where the circle fetches its guests and connections; empty for a fixed picture. */
  feed?: string;
  login?: string;
  heading?: [string, string];
  /** The dots say which host a guest comes from; other events have no such thing. */
  legend?: boolean;
  /** Guests tick off a meeting on the screen. Where a scan does that, they cannot. */
  ticking?: boolean;
  /** Questions for two guests who meet without a connection. */
  pool?: (id: string) => string[];
  /** A light stage instead of the dark one. */
  bright?: boolean;
  /** A colour per guest, where guests do not come from a host. */
  tint?: (id: string) => string;
  /**
   * Every connection is a conversation that could happen: a quiet thread in
   * one tone. A meeting wakes it, and it stays in the two guests' colours.
   * The words invite instead of telling anyone whom to meet.
   */
  wake?: boolean;
  /**
   * Guests carry the world they come from. Each world sits together and has
   * one colour, so a thread from one colour to another crosses worlds.
   */
  worlds?: boolean;
  /**
   * Another frame around the picture. The circle then draws only itself and
   * hands over what the frame needs for the words, the search and the numbers.
   */
  rahmen?: (
    bild: React.ReactNode,
    stand: {
      guests: Kreis["guests"];
      links: Kreis["links"];
      palette: Map<string, string>;
      colour: (id: string) => string;
      chosen: string | null;
      onChoose: (id: string | null) => void;
      spot: string[] | null;
      query: string;
      onQuery: (text: string) => void;
    },
  ) => React.ReactNode;
}) {
  const [data, setData] = useState(initial);
  const palette = useMemo(() => (worlds ? weltFarben(data.guests.map((guest) => guest.welt)) : new Map<string, string>()), [worlds, data.guests]);
  const colourOf = (guest?: { id: string; host: string; welt?: string }) =>
    guest ? (palette.size ? (palette.get(guest.welt ?? "") ?? OHNE_WELT) : (tint?.(guest.id) ?? hostColour(guest.host))) : undefined;
  // Asleep threads carry the picture on their own, so they are a little darker than the plain light lines.
  const line = wake ? "#a2988a" : bright ? "#cfc6b6" : LINE;
  const frame = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState<string | null>(null);
  /** A guest someone tapped: the screen shows all of that guest's connections. */
  const [picked, setPicked] = useState<string | null>(null);
  const [idle, setIdle] = useState(false);
  /** What someone typed to find their own name. */
  const [query, setQuery] = useState("");
  const find = useRef<HTMLInputElement>(null);
  /** Counts up whenever the picked guest's panel is used, so it stays open. */
  const [used, setUsed] = useState(0);
  const prefix = useId().replace(/:/g, "");

  useEffect(() => {
    if (!picked) return;
    const timer = window.setTimeout(() => setPicked(null), HOLD);
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPicked(null);
    };
    window.addEventListener("keydown", key);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", key);
    };
  }, [picked, used]);

  // Typing anywhere starts the search, so nobody has to aim at the field.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof Element && event.target.closest("input,textarea,select,button,[contenteditable=true]")) return;
      if (event.key.length === 1 && /\p{L}/u.test(event.key)) find.current?.focus();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  // The pointer only shows while somebody is using it.
  useEffect(() => {
    let timer = 0;
    const move = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE);
    };
    move();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", move);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
    };
  }, []);

  // New guests, connections and ticks arrive without anyone touching the screen.
  useEffect(() => {
    if (!feed) return;
    const load = async () => {
      try {
        const response = await fetch(feed, {
          cache: "no-store",
        });
        if (response.status === 401) {
          window.location.href = login;
          return;
        }
        if (response.ok) {
          const next = (await response.json()) as Kreis;
          setData(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
          setPicked(id => next.guests.some(g => g.id === id) ? id : null);
        }
      } catch {
        // Offline for a moment: keep showing what is there.
      }
    };
    // In the tab the guests may have changed since the page was loaded.
    if (embedded) load();
    const timer = window.setInterval(load, REFRESH);
    return () => window.clearInterval(timer);
  }, [embedded, feed, login]);

  // The spotlight walks through the connections that have not happened yet.
  useEffect(() => {
    if (!data.links.length || picked) return;
    const open = data.links.filter(link => !link.done);
    const pool = open.length ? open : data.links;
    const at = pool.findIndex(link => link.id === lit);
    const timer = window.setTimeout(() => setLit(pool[(at+1) % pool.length].id), at < 0 ? 2500 : STAY);
    return () => window.clearTimeout(timer);
  }, [data.links, lit, picked]);

  const byId = useMemo(
    () => new Map(data.guests.map((guest) => [guest.id, guest])),
    [data.guests],
  );
  /**
   * Guests sit mixed around the circle, not next to the people they are
   * connected with: that way the lines cross the middle instead of hugging
   * the rim.
   */
  const nodes = useMemo(() => {
    // With worlds, each world sits together; the threads between them then cross the middle by themselves.
    if (palette.size) {
      const names = [...palette.keys()];
      const at = (welt?: string) => (welt && palette.has(welt) ? names.indexOf(welt) : names.length);
      return [...data.guests].sort((a, b) => at(a.welt) - at(b.welt) || seat(a.id) - seat(b.id) || a.id.localeCompare(b.id)).map((guest) => guest.id);
    }
    const order = data.guests
      .map((guest) => guest.id)
      .sort((a, b) => seat(a) - seat(b) || a.localeCompare(b));
    const linked = new Set<string>();
    for (const link of data.links)
      for (const a of link.guests)
        for (const b of link.guests) if (a !== b) linked.add(`${a} ${b}`);
    const n = order.length;
    const clash = (at: number, id: string) =>
      linked.has(`${order[(at + n - 1) % n]} ${id}`) ||
      linked.has(`${order[(at + 1) % n]} ${id}`);
    // Where chance still put two connected guests side by side, one of them
    // swaps seats with someone further round.
    for (let i = 0; i < n; i++) {
      if (!linked.has(`${order[i]} ${order[(i + 1) % n]}`)) continue;
      const at = (i + 1) % n;
      for (let step = 2; step < n - 1; step++) {
        const other = (at + step) % n;
        const [a, b] = [order[at], order[other]];
        order[at] = b;
        order[other] = a;
        if (!clash(at, b) && !clash(other, a)) break;
        order[at] = a;
        order[other] = b;
      }
    }
    return order;
  }, [data, palette]);
  /** How many connections each guest has. */
  const ties = useMemo(() => {
    const map = new Map<string, number>();
    for (const link of data.links)
      for (const id of link.guests) map.set(id, (map.get(id) ?? 0) + 1);
    return map;
  }, [data.links]);
  const seats = useMemo(
    () => new Map(nodes.map((id, index) => [id, index])),
    [nodes],
  );

  const spot = (id: string) => {
    const angle =
      ((seats.get(id) ?? 0) / Math.max(nodes.length, 1)) * Math.PI * 2 -
      Math.PI / 2;
    return {
      angle,
      x: round(size.w / 2 + Math.cos(angle) * size.r),
      y: round(size.h / 2 + Math.sin(angle) * size.r),
    };
  };
  /** Neighbours get a shallow arc, guests far apart a deep one towards the middle. */
  const curve = (a: string, b: string) => {
    const from = spot(a);
    const to = spot(b);
    const reach = Math.hypot(to.x - from.x, to.y - from.y) / (size.r * 2);
    const pull = 0.4 + 0.42 * reach;
    const cx = (from.x + to.x) / 2 + (size.w / 2 - (from.x + to.x) / 2) * pull;
    const cy = (from.y + to.y) / 2 + (size.h / 2 - (from.y + to.y) / 2) * pull;
    return `M${from.x.toFixed(1)} ${from.y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
  };

  const chosen = picked ? (byId.get(picked) ?? null) : null;
  /**
   * While a guest is picked the spotlight waits and their connections show,
   * the ones that have not happened yet first.
   */
  const own = chosen
    ? data.links
        .filter((link) => link.guests.includes(chosen.id))
        .sort((a, b) => Number(a.done) - Number(b.done))
    : [];
  /**
   * A guest nobody connected yet still gets someone to meet: another guest
   * who is coming, preferably one who is also without a connection. The
   * same two always find each other, and they get questions like everyone.
   */
  const chance = useMemo(() => {
    // The other frame has its own words for a guest without a connection.
    if (!chosen || own.length || rahmen) return null;
    const others = data.guests.filter((guest) => guest.coming && guest.id !== chosen.id);
    const loose = others.filter((guest) => !ties.get(guest.id));
    const free = loose.length ? loose : others;
    const pairKey = (id: string) => [chosen.id, id].sort().join(" ");
    const partner = [...free].sort(
      (a, b) => seat(pairKey(a.id)) - seat(pairKey(b.id)) || a.id.localeCompare(b.id),
    )[0];
    return partner ? { partner, questions: pool(pairKey(partner.id)) } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen?.id, own.length, data.guests, ties]);
  const found = useMemo(() => {
    const wanted = plain(query);
    if (!wanted) return [];
    const names = data.guests.map((guest) => ({ guest, name: plain(guest.name) }));
    const starts = names.filter(({ name }) => name.split(/\s+/).some((word) => word.startsWith(wanted)));
    const rest = names.filter((entry) => !starts.includes(entry) && entry.name.includes(wanted));
    return [...starts, ...rest].slice(0, 6).map((entry) => entry.guest);
  }, [query, data.guests]);
  const choose = (id: string) => {
    setPicked(id);
    setQuery("");
    find.current?.blur();
  };
  /** Guests tick off a meeting themselves; the screen shows it at once. */
  const tick = async (id: string, done: boolean) => {
    setUsed((n) => n + 1);
    const set = (value: boolean) =>
      setData((old) => ({
        ...old,
        links: old.links.map((link) => (link.id === id ? { ...link, done: value } : link)),
      }));
    set(done);
    try {
      const response = await fetch("/api/anmeldung/verknuepfungen", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, done }),
      });
      if (!response.ok) set(!done);
    } catch {
      set(!done);
    }
  };
  const litLink = chosen
    ? null
    : (data.links.find((link) => link.id === lit) ?? null);
  const active = new Set(chosen ? own.map((link) => link.id) : litLink ? [litLink.id] : []);
  const litGuests = new Set(
    chosen
      ? [chosen.id, ...own.flatMap((link) => link.guests), ...(chance ? [chance.partner.id] : [])]
      : litLink?.guests,
  );
  const dimming = Boolean(chosen || litLink);
  const met = data.links.filter((link) => link.done).length;
  /** The guests in the spotlight, shown with their faces if they have one. */
  const faces = chosen
    ? [chosen, ...(chance ? [chance.partner] : [])]
    : [...litGuests].slice(0, 6).flatMap((id) => byId.get(id) ?? []);
  const pair = litLink?.guests;
  const start = pair?.length ? spot(pair[0]) : null;
  const end = pair && pair.length > 1 ? spot(pair[1]) : null;
  const direction = start && end ? Math.atan2(end.y-start.y, end.x-start.x) : null;
  const motion = useCircleMotion(frame, seats, litLink?.id ?? null, direction, picked);
  usePanelFit(frame, data, chosen?.id ?? litLink?.id ?? null);

  const toggle = (id: string) => setPicked((now) => (now === id ? null : id));

  const map = (
    <svg
      className="kreis-map"
      onPointerMove={motion.hold} onPointerDown={motion.hold}
      viewBox={`0 0 ${size.w} ${size.h}`}
      role="img"
      aria-label={`Kreis aus ${data.guests.length} Gästen mit ${data.links.length} Verbindungen.`}
    >
      <g ref={motion.turn}>
      <circle
        cx={size.w / 2}
        cy={size.h / 2}
        r={size.r}
        className="kreis-track"
      />
      {data.links.map((link, index) =>
        link.guests.flatMap((a, i) =>
          link.guests.slice(i + 1).map((b) => {
            const d = curve(a, b);
            const shining = active.has(link.id);
            // Asleep: one quiet tone. Awake, or in the light: the two guests' colours.
            const asleep = wake && !link.done && !shining;
            const from = spot(a), to = spot(b);
            const gradient = prefix + "-" + index + "-" + i + "-" + seats.get(b);
            return (
              <g key={link.id + "-" + a + "-" + b}>
                <defs>
                  <linearGradient id={gradient} gradientUnits="userSpaceOnUse"
                    x1={from.x.toFixed(1)} y1={from.y.toFixed(1)} x2={to.x.toFixed(1)} y2={to.y.toFixed(1)}>
                    <stop stopColor={(asleep ? undefined : colourOf(byId.get(a))) ?? line} />
                    {/* On paper a lit connection keeps the guests' colours; in the dark room it glows. */}
                    {!(bright && shining) && !(wake && link.done) && <stop offset=".5" stopColor={shining ? "#fff6de" : line} />}
                    <stop offset="1" stopColor={(asleep ? undefined : colourOf(byId.get(b))) ?? line} />
                  </linearGradient>
                </defs>
                <path
                  d={d}
                  fill="none"
                  stroke={"url(#" + gradient + ")"}
                  strokeWidth={shining ? 2.8 : wake ? (link.done ? 2.2 : 1.1) : 1.25}
                  opacity={shining ? 1 : wake ? (link.done ? (dimming ? 0.5 : 0.95) : dimming ? 0.35 : 0.7) : dimming ? 0.32 : 0.65}
                  pathLength={1}
                  className={`kreis-line${link.done ? " is-done" : ""}${wake ? " is-wake" : ""}${link.chance ? " is-chance" : ""}`}
                  style={
                    {
                      "--d": `${0.6 + index * 0.16}s`,
                    } as React.CSSProperties
                  }
                />
                {shining ? (
                  <g className="kreis-beam" aria-hidden="true">
                    <path d={d} pathLength={1} />
                    <path d={d} pathLength={1} className="is-return" />
                  </g>
                ) : !link.done && index % 3 === 0 && (
                  <path d={d} pathLength={1} className="kreis-glint"
                    style={{ animationDelay: -(index % 7) + "s" }} />
                )}
              </g>
            );
          }),
        ),
      )}
      {nodes.map((id, index) => {
        const guest = byId.get(id)!;
        const { angle, x, y } = spot(id);
        const left = Math.cos(angle) < 0;
        const degrees = (angle * 180) / Math.PI + (left ? 180 : 0);
        const tie = ties.get(id) ?? 0;
        const from = colourOf(guest);
        const radius = tie ? Math.min(6 + tie * 1.8, 12) : 5.5;
        const shining = litGuests.has(id);
        const tx = round(x + Math.cos(angle) * 22);
        const ty = round(y + Math.sin(angle) * 22);
        return (
          <g
            key={id}
            className={`kreis-guest${tie ? "" : " is-loose"}${shining ? " is-lit" : ""}`}
            opacity={dimming && !shining ? 0.92 : 1}
            role="button"
            tabIndex={0}
            aria-pressed={picked === id}
            aria-label={`Verbindungen von ${guest.name} zeigen`}
            onClick={(event) => {
              event.stopPropagation();
              toggle(id);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                toggle(id);
              }
            }}
            style={
              {
                "--d": `${(index * 0.02).toFixed(2)}s`,
              } as React.CSSProperties
            }
          >
            {/* A generous target along the name, for fingers and remotes. */}
            <line
              x1={x}
              y1={y}
              x2={round(x + Math.cos(angle) * 230)}
              y2={round(y + Math.sin(angle) * 230)}
              className="kreis-hit"
            />
            {shining && (
              <circle
                cx={x}
                cy={y}
                r={radius+6}
                className="kreis-halo"
                style={{ stroke: from ?? GLOW }}
              />
            )}
            <circle
              cx={x}
              cy={y}
              r={radius}
              style={from ? { fill: from } : undefined}
              className="kreis-dot"
            />
            <text
              x={tx}
              y={ty}
              textAnchor={left ? "end" : "start"}
              dominantBaseline="middle"
              transform={`rotate(${degrees.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)})`}
              className="kreis-name"
            >
              {guest.name}
            </text>
          </g>
        );
      })}
      </g>
    </svg>
  );
  if (rahmen)
    return rahmen(
      <div ref={frame} className={`kreis-frame is-hell is-buehne${motion.running === "Ruhe" ? " is-still" : ""}${idle ? " is-idle" : ""}`} onClick={() => setPicked(null)}>
        {map}
      </div>,
      {
        guests: data.guests,
        links: data.links,
        palette,
        colour: (id) => colourOf(byId.get(id)) ?? OHNE_WELT,
        chosen: picked,
        onChoose: setPicked,
        spot: litLink?.guests ?? null,
        query,
        onQuery: setQuery,
      },
    );

  const Stage = embedded ? "div" : "main";
  return (
    <>
      <div
        ref={frame}
        className={`kreis-frame${motion.running === "Ruhe" ? " is-still" : ""} ${embedded ? "is-embedded" : "is-page"}${idle ? " is-idle" : ""}${bright ? " is-hell" : ""}`}
        onClick={() => setPicked(null)}
      >
        <Stage className="kreis">
          <header className="kreis-head">
            <strong>{heading[0]}</strong>
            <span>{heading[1]}</span>
          </header>
          <p className="kreis-count">
            <b>{data.guests.length}</b> Gäste · <b>{data.links.length}</b>{" "}
            {wake ? (data.links.length === 1 ? "mögliches Gespräch" : "mögliche Gespräche") : data.links.length === 1 ? "Verbindung" : "Verbindungen"}
            {met > 0 && (
              <>
                {" "}
                · <b>{met}</b> {wake ? "geweckt" : "schon getroffen"}
              </>
            )}
          </p>

          {legend && (
            <p className="kreis-legend">
              <span>Kontakt von</span>
              {hosts.map((host) => (
                <b key={host.id} style={{ "--c": host.colour } as React.CSSProperties}>
                  {host.name}
                </b>
              ))}
            </p>
          )}
          {palette.size > 0 && (
            <p className="kreis-legend is-worlds">
              {[...palette].map(([name, colour]) => (
                <b key={name} style={{ "--c": colour } as React.CSSProperties}>
                  {name}
                </b>
              ))}
            </p>
          )}

          <div className="kreis-find" onClick={(event) => event.stopPropagation()}>
            <input
              ref={find}
              type="search"
              value={query}
              placeholder="Finde dich: Namen tippen"
              aria-label="Eigenen Namen suchen"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && found[0]) choose(found[0].id);
                if (event.key === "Escape") {
                  setQuery("");
                  event.currentTarget.blur();
                }
              }}
            />
            {query.trim() && (
              <ul>
                {found.map((guest) => (
                  <li key={guest.id}>
                    <button type="button" onClick={() => choose(guest.id)}>
                      {guest.name}
                    </button>
                  </li>
                ))}
                {found.length === 0 && <li className="is-none">Kein Name passt</li>}
              </ul>
            )}
          </div>

          <div className="kreis-modes" role="group" aria-label="Bewegung"
            onClick={event => event.stopPropagation()}>
            {modes.map((mode, i) => (
              <button type="button" key={mode}
                disabled={motion.reduced && i !== 0}
                title={motion.reduced ? "Reduzierte Bewegung ist aktiv" : mode + " (" + (i+1) + ")"}
                aria-pressed={mode === motion.running}
                onClick={() => motion.setMode(mode)}>{mode}</button>
            ))}
          </div>

          {map}

          {/* Beside the circle on a wide screen, in its middle on a narrow one. */}
          <div
            className="kreis-center"
            key={chosen?.id ?? litLink?.id ?? "idle"}
            onClick={chosen ? (event) => event.stopPropagation() : undefined}
          >
            {faces.some((guest) => guest.photo) && (
              <p className="kreis-faces">
                {faces.map(
                  (guest) =>
                    guest.photo && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={guest.id}
                        src={`/api/anmeldung/foto?id=${guest.id}&v=${guest.photo}`}
                        style={{ "--host": colourOf(guest) ?? GLOW } as React.CSSProperties}
                        alt=""
                      />
                    ),
                )}
              </p>
            )}
            {chosen ? (
              <>
                <small>
                  {own.length === 0
                    ? chance
                      ? wake ? "Ein Gespräch, das der Zufall anbietet" : "Eine Begegnung für"
                      : "Noch ohne Verbindung"
                    : wake
                      ? own.length === 1 ? "Ein mögliches Gespräch für" : `${own.length} mögliche Gespräche für`
                      : own.length === 1
                        ? "Eine Verbindung von"
                        : `${own.length} Verbindungen von`}
                </small>
                <strong>{chosen.name}</strong>
                {chance && (
                  <>
                    <small className="kreis-chance">{wake ? "Vielleicht mit" : "Lern doch kennen"}</small>
                    <strong>{chance.partner.name}</strong>
                    <q>{chance.questions[0]}</q>
                  </>
                )}
                <ul className="kreis-own">
                  {own.slice(0, SHOWN).map((link) => {
                    const others = link.guests
                      .filter((id) => id !== chosen.id)
                      .flatMap((id) => byId.get(id) ?? []);
                    return (
                      <li
                        key={link.id}
                        className={link.done ? "is-done" : undefined}
                        style={
                          {
                            "--c": colourOf(others[0]) ?? (bright ? "#1f2430" : "#f3f0e8"),
                          } as React.CSSProperties
                        }
                      >
                        <span className="kreis-own-faces">
                          {others.map(
                            (guest) =>
                              guest.photo && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  key={guest.id}
                                  src={`/api/anmeldung/foto?id=${guest.id}&v=${guest.photo}`}
                                  alt=""
                                />
                              ),
                          )}
                        </span>
                        <b>
                          {others.map((guest) => guest.name).join(" · ")}
                          {wake && link.chance && <i className="kreis-zufall">Zufall</i>}
                        </b>
                        {link.hint ? (
                          <q className="is-hint">{link.hint}</q>
                        ) : (
                          link.questions.slice(0, 1).map((ask) => <q key={ask}>{ask}</q>)
                        )}
                        {ticking ? (
                          <button
                            type="button"
                            className="kreis-met"
                            aria-pressed={link.done}
                            onClick={() => tick(link.id, !link.done)}
                          >
                            {link.done ? "✓ Getroffen" : "Getroffen?"}
                          </button>
                        ) : (
                          <span className={`kreis-met is-note${link.done ? " is-done" : ""}`}>
                            {link.done ? (wake ? "✓ Geweckt" : "✓ Getroffen") : "Namensschild scannen"}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {own.length > SHOWN && <small className="kreis-more">und {own.length - SHOWN} weitere</small>}
              </>
            ) : litLink ? (
              <>
                <small>
                  {wake
                    ? litLink.done
                      ? "Dieses Gespräch ist geweckt"
                      : litLink.chance
                        ? "Der Zufall bietet ein Gespräch an"
                        : "Zwischen euch schlummert ein Gespräch"
                    : litLink.done
                      ? "Haben sich schon getroffen"
                      : "Sollten sich kennenlernen"}
                </small>
                {litLink.guests.map((id) => (
                  <strong key={id}>{byId.get(id)?.name}</strong>
                ))}
                {litLink.hint && <p className="kreis-hint">{litLink.hint}</p>}
                {litLink.questions.length > 0 && (
                  <>
                    <small className="kreis-pick">
                      {wake
                        ? "Ein möglicher Anfang"
                        : litLink.questions.length > 1
                        ? "Sucht euch eine Frage aus"
                        : "Eure Frage"}
                    </small>
                    <ol className="kreis-asks">
                      {litLink.questions.map((ask) => (
                        <li key={ask}>
                          <q>{ask}</q>
                        </li>
                      ))}
                    </ol>
                  </>
                )}
              </>
            ) : (
              <>
                <small>{wake ? "Was könnte" : "Wer sollte"}</small>
                <strong>{wake ? "hier entstehen?" : "wen kennenlernen?"}</strong>
              </>
            )}
          </div>
        </Stage>
      </div>
      {embedded && (
        <p className="kreis-tools">
          <button
            type="button"
            onClick={() => frame.current?.requestFullscreen?.()}
          >
            Vollbild für den Fernseher
          </button>
          <span>Beenden mit Esc. Zeigt nur Namen, Fotos und Fragen.</span>
          <a href="/weihnachtsfeier/kreis" target="_blank" rel="noreferrer">
            Als eigene Seite öffnen
          </a>
        </p>
      )}
    </>
  );
}
