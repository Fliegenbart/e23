"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Kreis } from "@/lib/feier-kreis";
import "./kreis.css";

/** One colour per connection, repeated when there are more connections. */
const palette = [
  "#ff6a3d",
  "#00e08f",
  "#6aa8ff",
  "#ffcb52",
  "#c58bff",
  "#ff7aa8",
  "#4fd8e0",
  "#c5e063",
];
const colour = (index: number) => palette[index % palette.length];
const size = { w: 1100, h: 1100, r: 300 };
/** How long the spotlight stays on one connection, and how often data is fetched. */
const STAY = 8000;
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
  /** Connected guests first, in the order of their connections, then everyone else. */
  const nodes = useMemo(() => {
    const seen = new Set<string>();
    for (const link of data.links) for (const id of link.guests) seen.add(id);
    for (const guest of data.guests) seen.add(guest.id);
    return [...seen].filter((id) => byId.has(id));
  }, [data, byId]);
  const ties = useMemo(() => {
    const map = new Map<string, { colour: string; count: number }>();
    data.links.forEach((link, index) => {
      for (const id of link.guests) {
        const tie = map.get(id);
        if (tie) tie.count += 1;
        else map.set(id, { colour: colour(index), count: 1 });
      }
    });
    return map;
  }, [data.links]);

  const spot = (id: string) => {
    const angle =
      (nodes.indexOf(id) / Math.max(nodes.length, 1)) * Math.PI * 2 -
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
  /** The guests in the spotlight, shown with their faces at the sides. */
  const faces = [...litGuests].slice(0, 6).flatMap((id) => byId.get(id) ?? []);
  const litColour = chosen
    ? (ties.get(chosen.id)?.colour ?? palette[0])
    : litLink
      ? colour(data.links.indexOf(litLink))
      : palette[0];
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

          <svg
            className="kreis-map"
            viewBox={`0 0 ${size.w} ${size.h}`}
            role="img"
            aria-label={`Kreis aus ${data.guests.length} Gästen mit ${data.links.length} Verbindungen.`}
          >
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
                  return (
                    <g key={`${link.id}-${a}-${b}`}>
                      <path
                        d={d}
                        fill="none"
                        stroke={colour(index)}
                        strokeWidth={shining ? 4.5 : 2}
                        opacity={dimming && !shining ? 0.22 : 0.9}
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
                          r={6}
                          fill={colour(index)}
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
              const tie = ties.get(id);
              const radius = tie ? Math.min(6 + tie.count * 1.8, 12) : 4.5;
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
                      style={{ stroke: tie?.colour }}
                    />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={radius}
                    style={tie ? { fill: tie.colour } : undefined}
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

          <div className="kreis-center" key={chosen?.id ?? litLink?.id ?? "idle"}>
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
                          "--c": colour(data.links.indexOf(link)),
                        } as React.CSSProperties
                      }
                    >
                      <b>
                        {link.guests
                          .filter((id) => id !== chosen.id)
                          .map((id) => byId.get(id)?.name)
                          .join(" · ")}
                      </b>
                      {link.question ? (
                        <q>{link.question}</q>
                      ) : (
                        link.reason && <span>{link.reason}</span>
                      )}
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
                {litLink.question && <q>{litLink.question}</q>}
                {litLink.reason && <p>{litLink.reason}</p>}
              </>
            ) : (
              <>
                <small>Wer sollte</small>
                <strong>wen kennenlernen?</strong>
              </>
            )}
          </div>

          {faces.some((guest) => guest.photo) && (
            <div className="kreis-faces" key={`faces-${chosen?.id ?? litLink?.id}`}>
              {faces.map((guest, index) => (
                <figure
                  key={guest.id}
                  className={index % 2 ? "is-right" : "is-left"}
                  style={
                    {
                      "--row": Math.floor(index / 2),
                      "--rows":
                        index % 2
                          ? Math.floor(faces.length / 2)
                          : Math.ceil(faces.length / 2),
                      "--c": litColour,
                    } as React.CSSProperties
                  }
                >
                  {guest.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/anmeldung/foto?id=${guest.id}&v=${guest.photo}`}
                      alt=""
                    />
                  ) : (
                    <span aria-hidden>
                      {guest.name
                        .split(/\s+/)
                        .map((part) => part[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase()}
                    </span>
                  )}
                  <figcaption>{guest.name}</figcaption>
                </figure>
              ))}
            </div>
          )}

          <p className="kreis-hint">
            Dein Name leuchtet? Dann such die anderen. Oder tippe auf deinen
            Namen.
          </p>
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
          <span>Beenden mit Esc. Zeigt nur Namen, Fotos und Themen.</span>
          <a href="/weihnachtsfeier/kreis" target="_blank" rel="noreferrer">
            Als eigene Seite öffnen
          </a>
        </p>
      )}
    </>
  );
}
