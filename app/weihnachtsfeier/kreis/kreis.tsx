"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Kreis } from "@/lib/feier-kreis";
import "./kreis.css";

/** The dot shows which host a guest comes from, so people know whom to ask. */
const hosts = [
  { id: "david", name: "David", colour: "#ff6a3d" },
  { id: "daniel", name: "Daniel", colour: "#00e08f" },
  { id: "stefan", name: "Stefan", colour: "#6aa8ff" },
] as const;
const hostColour = (host: string) =>
  hosts.find((entry) => entry.id === host)?.colour;
/** A guest nobody has assigned yet; the spotlight's own colour. */
const LINE = "#8c8f86";
const GLOW = "#ffcb52";
/** Faint stars behind the circle, always in the same places. */
const stars = Array.from({ length: 70 }, (_, i) => {
  const angle = i * 2.39996;
  const reach = 70 + ((i * 97) % 470);
  return {
    x: 550 + Math.cos(angle) * reach,
    y: 550 + Math.sin(angle) * reach,
    r: 0.6 + ((i * 37) % 10) / 9,
    d: ((i * 53) % 60) / 10,
  };
});
/** A fixed number per guest, so everyone keeps their seat between reloads. */
const seat = (id: string) => {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++)
    hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return hash >>> 0;
};
const size = { w: 1100, h: 1100, r: 300 };
/** How long the spotlight stays on one connection, and how often data is fetched. */
const STAY = 12000;
const REFRESH = 15000;
/** A tapped name lets go again by itself, and the pointer hides when idle. */
const HOLD = 45000;
const IDLE = 4000;

/** The circle on the big screen: everyone's name, who should meet whom. */
export function KreisScreen({
  initial,
  embedded = false,
}: {
  initial: Kreis;
  /** Inside the guest page's tab instead of filling the page. */
  embedded?: boolean;
}) {
  const [data, setData] = useState(initial);
  const frame = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState<string | null>(null);
  /** A guest someone tapped: the screen shows all of that guest's connections. */
  const [picked, setPicked] = useState<string | null>(null);
  const [idle, setIdle] = useState(true);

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
  }, [picked]);

  // The pointer only shows while somebody is using it.
  useEffect(() => {
    let timer = 0;
    const move = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE);
    };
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
    const load = async () => {
      try {
        const response = await fetch("/api/anmeldung/kreis", {
          cache: "no-store",
        });
        if (response.status === 401) {
          window.location.href = "/?next=weihnachtsfeier/kreis";
          return;
        }
        if (response.ok) setData((await response.json()) as Kreis);
      } catch {
        // Offline for a moment: keep showing what is there.
      }
    };
    // In the tab the guests may have changed since the page was loaded.
    if (embedded) load();
    const timer = window.setInterval(load, REFRESH);
    return () => window.clearInterval(timer);
  }, [embedded]);

  // The spotlight walks through the connections that have not happened yet.
  useEffect(() => {
    if (data.links.length === 0) return;
    const next = () =>
      setLit((current) => {
        const open = data.links.filter((link) => !link.done);
        const pool = open.length ? open : data.links;
        const at = pool.findIndex((link) => link.id === current);
        return pool[(at + 1) % pool.length].id;
      });
    const first = window.setTimeout(next, lit ? STAY : 2500);
    const timer = window.setInterval(next, STAY);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
    // The spotlight itself must not restart its own timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.links]);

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
  }, [data]);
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
      x: size.w / 2 + Math.cos(angle) * size.r,
      y: size.h / 2 + Math.sin(angle) * size.r,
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
  /** While a guest is picked the spotlight waits and their connections show. */
  const own = chosen
    ? data.links.filter((link) => link.guests.includes(chosen.id))
    : [];
  const litLink = chosen
    ? null
    : (data.links.find((link) => link.id === lit) ?? null);
  const active = new Set(chosen ? own.map((link) => link.id) : litLink ? [litLink.id] : []);
  const litGuests = new Set(
    chosen
      ? [chosen.id, ...own.flatMap((link) => link.guests)]
      : litLink?.guests,
  );
  const dimming = Boolean(chosen || litLink);
  const met = data.links.filter((link) => link.done).length;
  /** The guests in the spotlight, shown with their faces if they have one. */
  const faces = [...litGuests].slice(0, 6).flatMap((id) => byId.get(id) ?? []);
  const toggle = (id: string) => setPicked((now) => (now === id ? null : id));

  const Stage = embedded ? "div" : "main";
  return (
    <>
      <div
        ref={frame}
        className={`kreis-frame ${embedded ? "is-embedded" : "is-page"}${idle ? " is-idle" : ""}`}
        onClick={() => setPicked(null)}
      >
        <Stage className="kreis">
          <header className="kreis-head">
            <strong>Weihnachtsfeier</strong>
            <span>Esplanade 23</span>
          </header>
          <p className="kreis-count">
            <b>{data.guests.length}</b> Gäste · <b>{data.links.length}</b>{" "}
            {data.links.length === 1 ? "Verbindung" : "Verbindungen"}
            {met > 0 && (
              <>
                {" "}
                · <b>{met}</b> schon getroffen
              </>
            )}
          </p>

          <p className="kreis-legend">
            <span>Kontakt von</span>
            {hosts.map((host) => (
              <b key={host.id} style={{ "--c": host.colour } as React.CSSProperties}>
                {host.name}
              </b>
            ))}
          </p>

          <svg
            className="kreis-map"
            viewBox={`0 0 ${size.w} ${size.h}`}
            role="img"
            aria-label={`Kreis aus ${data.guests.length} Gästen mit ${data.links.length} Verbindungen.`}
          >
            <defs>
              {/* Each line runs from one guest's host colour to the other's. */}
              {data.links.flatMap((link) =>
                link.guests.flatMap((a, i) =>
                  link.guests.slice(i + 1).map((b) => {
                    const from = spot(a);
                    const to = spot(b);
                    return (
                      <linearGradient
                        key={`${link.id}-${a}-${b}`}
                        id={`kg-${link.id}-${i}-${link.guests.indexOf(b)}`}
                        gradientUnits="userSpaceOnUse"
                        x1={from.x}
                        y1={from.y}
                        x2={to.x}
                        y2={to.y}
                      >
                        <stop offset="0" stopColor={hostColour(byId.get(a)?.host ?? "") ?? LINE} />
                        <stop offset="1" stopColor={hostColour(byId.get(b)?.host ?? "") ?? LINE} />
                      </linearGradient>
                    );
                  }),
                ),
              )}
              <filter id="kreis-glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="7" />
              </filter>
              <radialGradient id="kreis-core">
                <stop offset="0" stopColor="#ffcb52" stopOpacity="0.09" />
                <stop offset="1" stopColor="#ffcb52" stopOpacity="0" />
              </radialGradient>
            </defs>
            <g className="kreis-stars" aria-hidden>
              {stars.map((star, i) => (
                <circle
                  key={i}
                  cx={star.x}
                  cy={star.y}
                  r={star.r}
                  style={{ animationDelay: `${star.d}s` } as React.CSSProperties}
                />
              ))}
            </g>
            <circle
              cx={size.w / 2}
              cy={size.h / 2}
              r={size.r}
              fill="url(#kreis-core)"
              className="kreis-core"
            />
            <circle
              cx={size.w / 2}
              cy={size.h / 2}
              r={size.r}
              className="kreis-track"
            />
            <circle
              cx={size.w / 2}
              cy={size.h / 2}
              r={size.r + 62}
              className="kreis-track is-outer"
            />
            {data.links.map((link, index) =>
              link.guests.flatMap((a, i) =>
                link.guests.slice(i + 1).map((b) => {
                  const d = curve(a, b);
                  const shining = active.has(link.id);
                  const paint = `url(#kg-${link.id}-${i}-${link.guests.indexOf(b)})`;
                  return (
                    <g key={`${link.id}-${a}-${b}`}>
                      {shining && (
                        <path
                          d={d}
                          fill="none"
                          stroke={paint}
                          strokeWidth={14}
                          filter="url(#kreis-glow)"
                          className="kreis-aura"
                        />
                      )}
                      <path
                        d={d}
                        fill="none"
                        stroke={paint}
                        strokeWidth={shining ? 5 : 1.8}
                        opacity={shining ? 1 : dimming ? 0.12 : 0.55}
                        pathLength={1}
                        className={`kreis-line${link.done ? " is-done" : ""}`}
                        style={
                          {
                            "--d": `${0.6 + index * 0.16}s`,
                          } as React.CSSProperties
                        }
                      />
                      {shining && (
                        <circle
                          r={7}
                          fill="#fff"
                          className="kreis-pulse"
                        >
                          <animateMotion
                            dur="2.4s"
                            repeatCount="indefinite"
                            path={d}
                          />
                        </circle>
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
              const from = hostColour(guest.host);
              const radius = tie ? Math.min(6 + tie * 1.8, 12) : 5.5;
              const shining = litGuests.has(id);
              const tx = x + Math.cos(angle) * 22;
              const ty = y + Math.sin(angle) * 22;
              return (
                <g
                  key={id}
                  className={`kreis-guest${tie ? "" : " is-loose"}${shining ? " is-lit" : ""}`}
                  opacity={dimming && !shining ? 0.62 : 1}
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
                    x2={x + Math.cos(angle) * 230}
                    y2={y + Math.sin(angle) * 230}
                    className="kreis-hit"
                  />
                  {shining && (
                    <circle
                      cx={x}
                      cy={y}
                      r={radius}
                      className="kreis-halo"
                      style={{ stroke: from ?? GLOW }}
                    />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={radius}
                    style={
                      { fill: from ?? LINE, "--c": from ?? LINE } as React.CSSProperties
                    }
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
          </svg>

          {/* Beside the circle on a wide screen, in its middle on a narrow one. */}
          <div className="kreis-center" key={chosen?.id ?? litLink?.id ?? "idle"}>
            {faces.some((guest) => guest.photo) && (
              <p className="kreis-faces">
                {faces.map(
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
              </p>
            )}
            {chosen ? (
              <>
                <small>
                  {own.length === 0
                    ? "Noch ohne Verbindung"
                    : own.length === 1
                      ? "Eine Verbindung von"
                      : `${own.length} Verbindungen von`}
                </small>
                <strong>{chosen.name}</strong>
                <ul className="kreis-own">
                  {own.slice(0, 4).map((link) => (
                    <li
                      key={link.id}
                      style={
                        {
                          "--c":
                            hostColour(
                              byId.get(
                                link.guests.find((id) => id !== chosen.id) ?? "",
                              )?.host ?? "",
                            ) ?? "#f3f0e8",
                        } as React.CSSProperties
                      }
                    >
                      <b>
                        {link.guests
                          .filter((id) => id !== chosen.id)
                          .map((id) => byId.get(id)?.name)
                          .join(" · ")}
                      </b>
                      {link.questions.slice(0, 2).map((ask) => (
                        <q key={ask}>{ask}</q>
                      ))}
                    </li>
                  ))}
                </ul>
                {own.length > 4 && <small>und {own.length - 4} weitere</small>}
              </>
            ) : litLink ? (
              <>
                <small>
                  {litLink.done
                    ? "Haben sich schon getroffen"
                    : "Sollten sich kennenlernen"}
                </small>
                {litLink.guests.map((id) => (
                  <strong key={id}>{byId.get(id)?.name}</strong>
                ))}
                {litLink.questions.length > 0 && (
                  <>
                    <small className="kreis-pick">
                      {litLink.questions.length > 1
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
                <small>Wer sollte</small>
                <strong>wen kennenlernen?</strong>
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
