"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Guest } from "./guest-list";

export type Link = {
  id: string;
  guests: string[];
  reason: string;
  /** A question to get them talking; shown on the big screen. */
  question: string;
  host: string;
  done: boolean;
};
/** Up to three questions per connection, stored one per line. */
const several = (asks: string[]) =>
  asks
    .map((ask) => ask.trim().slice(0, 190))
    .filter(Boolean)
    .slice(0, 3)
    .join("\n");
const quoted = (question: string) =>
  question
    .split("\n")
    .map((ask) => `„${ask}“`)
    .join("\n");
type Draft = { guests: string[]; reason: string; question: string; host: string };

const login = "/?next=weihnachtsfeier/anmeldungen";
const hosts = ["David", "Daniel", "Stefan"];
/** One colour per connection, repeated when there are more; bright, for the dark picture. */
const palette = ["#ff6a3d", "#00e08f", "#6aa8ff", "#ffcb52", "#c58bff", "#ff7aa8", "#4fd8e0", "#c5e063"];
const colour = (index: number) => palette[index % palette.length];
const plain = (value: string) =>
  value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

async function send(method: string, body: object) {
  const response = await fetch("/api/anmeldung/verknuepfungen", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 401) window.location.href = login;
  return response;
}

/** Finds the one guest a typed name means; null if none or several fit. */
function match(name: string, guests: Guest[]) {
  const wanted = plain(name);
  if (!wanted) return null;
  const exact = guests.filter((guest) => plain(guest.name) === wanted);
  if (exact.length === 1) return exact[0];
  const partial = guests.filter(
    (guest) => plain(guest.name).includes(wanted) || wanted.includes(plain(guest.name)),
  );
  return partial.length === 1 ? partial[0] : null;
}

/** Who should talk to whom: a picture of the connections, the list, and a form. */
export function Links({
  guests,
  initial,
  visible = true,
}: {
  guests: Guest[];
  initial: Link[];
  /** False while another tab is in front: the picture waits and starts afresh. */
  visible?: boolean;
}) {
  const [links, setLinks] = useState(initial);
  const [active, setActive] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [question, setQuestion] = useState("");
  const [host, setHost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paste, setPaste] = useState("");
  const [report, setReport] = useState("");
  /** The popup on the picture: one connection or one guest, and where it sits. */
  const [popup, setPopup] = useState<
    { kind: "link" | "guest"; id: string } | null
  >(null);
  /** The connection the spotlight is on while nobody is pointing at anything. */
  const [auto, setAuto] = useState<string | null>(null);
  const [running, setRunning] = useState(true);
  const [hovering, setHovering] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!popup) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPopup(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [popup]);

  const byId = useMemo(() => new Map(guests.map((guest) => [guest.id, guest])), [guests]);
  // The spotlight moves from one open connection to the next. It rests while
  // someone points at the picture, has a popup open or prefers less motion.
  const resting = !visible || !running || hovering || popup !== null || active !== null;
  useEffect(() => {
    if (resting || links.length === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const next = () =>
      setAuto((current) => {
        const open = links.filter((link) => !link.done);
        const pool = open.length ? open : links;
        const at = pool.findIndex((link) => link.id === current);
        return pool[(at + 1) % pool.length].id;
      });
    // The first one comes sooner, after that each stays for the same time.
    let timer = 0;
    const first = window.setTimeout(
      () => {
        next();
        timer = window.setInterval(next, 3800);
      },
      auto ? 3800 : 1800,
    );
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
    // The spotlight itself must not restart its own timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resting, links]);

  /**
   * Everyone on the picture: first the guests the connections name, in that
   * order, then the rest, including guests who declined.
   */
  const nodes = useMemo(() => {
    const seen = new Set<string>();
    for (const link of links)
      for (const id of link.guests) if (byId.has(id)) seen.add(id);
    for (const guest of guests) seen.add(guest.id);
    return [...seen];
  }, [links, guests, byId]);
  const linked = useMemo(
    () => new Set(links.flatMap((link) => link.guests)),
    [links],
  );

  /** Opens the popup next to where the picture was clicked or focused. */
  /** Opens the panel in the middle of the circle for a connection or a guest. */
  function show(kind: "link" | "guest", id: string) {
    setPopup({ kind, id });
    setActive(kind === "link" ? id : null);
  }

  async function create(items: Draft[]) {
    const response = await send("POST", { items });
    if (!response.ok) return null;
    const result = (await response.json()) as { saved: Link[] };
    // Guests that were connected already come back updated, under their old id.
    setLinks((list) => {
      const next = [...list];
      for (const row of result.saved) {
        const at = next.findIndex((entry) => entry.id === row.id);
        if (at >= 0) next[at] = row;
        else next.push(row);
      }
      return next;
    });
    return result.saved.length;
  }

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (picked.length < 2) {
      setError("Bitte mindestens zwei Gäste auswählen.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if ((await create([{ guests: picked, reason: reason.trim(), question: several(question.split(" / ")), host }])) !== null) {
        setPicked([]);
        setReason("");
        setQuestion("");
        setHost("");
        setBusy(false);
        return;
      }
    } catch {}
    setBusy(false);
    setError("Die Verknüpfung wurde nicht gespeichert. Bitte versuche es erneut.");
  }

  /** Lines like "Anna Beispiel, Ben Muster | Worum es geht | Daniel | Frage? | Noch eine?". */
  async function importLines() {
    const lines = paste.split("\n").map((line) => line.trim()).filter(Boolean);
    const items: Draft[] = [];
    const problems: string[] = [];
    for (const line of lines) {
      const [names = "", why = "", who = "", ...asks] = line.split("|").map((part) => part.trim());
      const found: string[] = [];
      const missing: string[] = [];
      for (const name of names.split(",").map((part) => part.trim()).filter(Boolean)) {
        const guest = match(name, guests);
        if (guest) {
          if (!found.includes(guest.id)) found.push(guest.id);
        } else missing.push(name);
      }
      if (missing.length) problems.push(`Nicht gefunden: ${missing.join(", ")}`);
      if (found.length >= 2)
        items.push({
          guests: found.slice(0, 8),
          reason: why.slice(0, 300),
          question: several(asks),
          host: who.slice(0, 80),
        });
      else problems.push(`Übersprungen (weniger als zwei Gäste erkannt): ${names}`);
    }
    if (!items.length) {
      setReport(problems.join(" · ") || "Keine Zeilen zum Importieren.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      // The server takes 30 connections per request; longer lists go in turns.
      let saved: number | null = 0;
      for (let at = 0; at < items.length && saved !== null; at += 30) {
        const part = await create(items.slice(at, at + 30));
        saved = part === null ? null : saved + part;
      }
      if (saved !== null) {
        const asked = items.filter((item) => item.question).length;
        setReport(
          [
            `${saved} ${saved === 1 ? "Verknüpfung" : "Verknüpfungen"} importiert oder aktualisiert, ${asked} davon mit Frage.`,
            ...problems,
          ].join(" · "),
        );
        setPaste("");
        setBusy(false);
        return;
      }
    } catch {}
    setBusy(false);
    setError("Der Import wurde nicht gespeichert. Bitte versuche es erneut.");
  }

  async function toggle(link: Link) {
    const mark = (done: boolean) =>
      setLinks((list) => list.map((entry) => (entry.id === link.id ? { ...entry, done } : entry)));
    mark(!link.done);
    setError("");
    try {
      const response = await send("PATCH", { id: link.id, done: !link.done });
      if (response.ok || response.status === 401) return;
    } catch {}
    mark(link.done);
    setError("Das Häkchen wurde nicht gespeichert. Bitte versuche es erneut.");
  }

  async function remove(link: Link) {
    if (!window.confirm("Diese Verknüpfung löschen?")) return;
    setError("");
    try {
      const response = await send("DELETE", { id: link.id });
      if (response.ok) {
        setLinks((list) => list.filter((entry) => entry.id !== link.id));
        return;
      }
      if (response.status === 401) return;
    } catch {}
    setError("Die Verknüpfung wurde nicht gelöscht. Bitte versuche es erneut.");
  }

  // The picture: guests on a circle, one line per pair inside a connection.
  const size = { w: 1000, h: 1000, r: 290 };
  const spot = (id: string) => {
    const angle = (nodes.indexOf(id) / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2;
    return {
      angle,
      x: size.w / 2 + Math.cos(angle) * size.r,
      y: size.h / 2 + Math.sin(angle) * size.r,
    };
  };
  /**
   * A line between two guests. Neighbours get a shallow arc, guests far apart
   * a deep one towards the middle, so the lines do not pile up at the rim.
   */
  const curve = (a: string, b: string) => {
    const from = spot(a);
    const to = spot(b);
    const reach = Math.hypot(to.x - from.x, to.y - from.y) / (size.r * 2);
    const pull = 0.4 + 0.42 * reach;
    const cx = (from.x + to.x) / 2 + (size.w / 2 - (from.x + to.x) / 2) * pull;
    const cy = (from.y + to.y) / 2 + (size.h / 2 - (from.y + to.y) / 2) * pull;
    return `M${from.x.toFixed(1)} ${from.y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
  };
  /**
   * What is highlighted. A guest whose popup is open lights up all of their
   * connections; otherwise it is what someone points at, or the spotlight.
   */
  const focus = popup?.kind === "guest" ? popup.id : null;
  const lit = focus ? null : (active ?? auto);
  const litLink = links.find((link) => link.id === lit);
  const litIds = new Set(
    focus
      ? links.filter((link) => link.guests.includes(focus)).map((link) => link.id)
      : lit
        ? [lit]
        : [],
  );
  const dimming = focus !== null || litIds.size > 0;
  const activeGuests = new Set(
    links.filter((link) => litIds.has(link.id)).flatMap((link) => link.guests),
  );
  if (focus) activeGuests.add(focus);
  /** For each guest: the colour of their first connection and how many they have. */
  const ties = new Map<string, { colour: string; count: number }>();
  links.forEach((link, index) => {
    for (const id of link.guests) {
      const tie = ties.get(id);
      if (tie) tie.count += 1;
      else ties.set(id, { colour: colour(index), count: 1 });
    }
  });
  const open = guests.filter((guest) => !picked.includes(guest.id));

  return (
    <div className="feier-links">
      <p className="feier-list-lead">
        Wen ihr am Abend miteinander ins Gespräch bringen wollt. Jede Verknüpfung
        hat eine Begründung und einen Gastgeber, der vorstellt. Ein Klick auf
        einen Gast oder eine Linie im Bild zeigt die Begründung. Die Liste
        darunter lässt sich aufklappen; dort hakt ihr ab, sobald es passiert ist. Für den
        großen Bildschirm gibt es den Tab „Fernseher“.
      </p>

      {visible && nodes.length > 0 && (
        <div
          className="feier-links-stage"
          ref={stage}
          onPointerEnter={() => setHovering(true)}
          onPointerLeave={() => setHovering(false)}
        >
          <svg
            className="feier-links-map"
            viewBox={`0 0 ${size.w} ${size.h}`}
            role="group"
            aria-label={`Netz aus ${links.length} Verknüpfungen zwischen ${nodes.length} Gästen. Ein Gast oder eine Linie öffnet die Begründung; die Liste darunter nennt jede Verknüpfung einzeln.`}
            onClick={() => {
              setPopup(null);
              setActive(null);
            }}
          >
            <circle
              cx={size.w / 2}
              cy={size.h / 2}
              r={size.r}
              className="feier-links-track"
            />
            {links.map((link, index) => {
              const ids = link.guests.filter((id) => byId.has(id));
              return ids.flatMap((a, i) =>
                ids.slice(i + 1).map((b) => {
                  const d = curve(a, b);
                  const shining = litIds.has(link.id);
                  return (
                    <g
                      key={`${link.id}-${a}-${b}`}
                      className="feier-links-line"
                      onClick={(event) => {
                        event.stopPropagation();
                        show("link", link.id);
                      }}
                    >
                      <path
                        d={d}
                        fill="none"
                        stroke={colour(index)}
                        strokeWidth={shining ? 3.5 : 1.8}
                        opacity={dimming && !shining ? 0.2 : 0.9}
                        // Open connections draw themselves in, one after the other.
                        {...(link.done
                          ? { strokeDasharray: "5 6" }
                          : {
                              pathLength: 1,
                              className: "feier-links-stroke",
                              style: { "--d": `${0.5 + index * 0.14}s` } as React.CSSProperties,
                            })}
                      />
                      {shining && (
                        <circle r={4.5} fill={colour(index)} className="feier-links-pulse">
                          <animateMotion dur="2.2s" repeatCount="indefinite" path={d} />
                        </circle>
                      )}
                      {/* A wide invisible line, so the thin one is easy to hit. */}
                      <path d={d} fill="none" stroke="transparent" strokeWidth={16} />
                    </g>
                  );
                }),
              );
            })}
            {nodes.map((id) => {
              const guest = byId.get(id)!;
              const { angle, x, y } = spot(id);
              const left = Math.cos(angle) < 0;
              const degrees = (angle * 180) / Math.PI + (left ? 180 : 0);
              const faded = dimming && !activeGuests.has(id);
              const shining = dimming && activeGuests.has(id);
              const tie = ties.get(id);
              // Guests with more connections get a bigger dot, in the colour of their first one.
              const radius = tie ? Math.min(5 + tie.count * 1.5, 10) : 4;
              const hollow = guest.status === "vielleicht";
              const open = () => show("guest", id);
              return (
                <g
                  key={id}
                  className={`feier-links-guest${linked.has(id) ? "" : " is-loose"}${shining ? " is-lit" : ""}`}
                  opacity={faded ? 0.45 : 1}
                  style={{ "--d": `${(nodes.indexOf(id) * 0.018).toFixed(3)}s` } as React.CSSProperties}
                  role="button"
                  tabIndex={0}
                  aria-label={`${guest.name}: Begründungen anzeigen`}
                  onClick={(event) => {
                    event.stopPropagation();
                    open();
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    open();
                  }}
                >
                  {shining && (
                    <circle
                      cx={x}
                      cy={y}
                      r={radius}
                      className="feier-links-halo"
                      style={tie ? { stroke: tie.colour } : undefined}
                    />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={radius}
                    className={`feier-links-dot is-${guest.status}`}
                    style={
                      tie && guest.status !== "abgesagt"
                        ? hollow
                          ? { stroke: tie.colour }
                          : { fill: tie.colour }
                        : undefined
                    }
                  />
                  <text
                    x={x + Math.cos(angle) * 18}
                    y={y + Math.sin(angle) * 18}
                    textAnchor={left ? "end" : "start"}
                    dominantBaseline="middle"
                    transform={`rotate(${degrees.toFixed(1)} ${(x + Math.cos(angle) * 18).toFixed(1)} ${(y + Math.sin(angle) * 18).toFixed(1)})`}
                    className={`feier-links-name is-${guest.status}`}
                  >
                    {guest.name}
                  </text>
                </g>
              );
            })}
          </svg>

          {litLink && !popup && (
            <div className="feier-links-center" key={litLink.id} aria-hidden="true">
              <strong>
                {litLink.guests
                  .filter((id) => byId.has(id))
                  .map((id) => byId.get(id)!.name)
                  .join(" · ")}
              </strong>
              {litLink.question && <p className="feier-links-ask">{quoted(litLink.question)}</p>}
              {litLink.reason && <p>{litLink.reason}</p>}
              {litLink.host && <small>Stellt vor: {litLink.host}</small>}
            </div>
          )}
          {!dimming && !popup && (
            <div className="feier-links-center is-idle" aria-hidden="true">
              <b>{links.length}</b>
              <span>{links.length === 1 ? "Verknüpfung" : "Verknüpfungen"}</span>
              <small>zwischen {nodes.filter((id) => linked.has(id)).length} von {nodes.length} Gästen</small>
            </div>
          )}
          {links.length > 1 && (
            <button
              type="button"
              className="feier-links-play"
              aria-pressed={running}
              onClick={() => {
                setRunning(!running);
                if (running) setAuto(null);
              }}
            >
              {running ? "Spotlight anhalten" : "Spotlight starten"}
            </button>
          )}

          {popup && (
            <div
              className="feier-links-popup"
              role="dialog"
              aria-label="Begründung"
            >
              <button
                type="button"
                className="feier-links-popup-close"
                onClick={() => {
                  setPopup(null);
                  setActive(null);
                }}
                aria-label="Schließen"
              >
                ×
              </button>
              {popup.kind === "link"
                ? (() => {
                    const link = links.find((entry) => entry.id === popup.id);
                    if (!link) return <p>Diese Verknüpfung gibt es nicht mehr.</p>;
                    return (
                      <>
                        <strong>
                          {link.guests
                            .filter((id) => byId.has(id))
                            .map((id) => byId.get(id)!.name)
                            .join(" · ")}
                        </strong>
                        {link.question && <p className="feier-links-ask">{quoted(link.question)}</p>}
                        <p>{link.reason || "Noch keine Begründung eingetragen."}</p>
                        {link.host && <small>Stellt vor: {link.host}</small>}
                        {link.done && <small>Schon vorgestellt.</small>}
                      </>
                    );
                  })()
                : (() => {
                    const guest = byId.get(popup.id);
                    if (!guest) return <p>Diesen Gast gibt es nicht mehr.</p>;
                    const own = links.filter((link) => link.guests.includes(guest.id));
                    return (
                      <>
                        <strong>{guest.name}</strong>
                        {guest.note && <p className="feier-links-popup-note">{guest.note}</p>}
                        {own.length === 0 ? (
                          <p>Noch mit niemandem verknüpft.</p>
                        ) : (
                          <ul>
                            {own.map((link) => (
                              <li key={link.id}>
                                <b>
                                  {link.guests
                                    .filter((id) => id !== guest.id && byId.has(id))
                                    .map((id) => byId.get(id)!.name)
                                    .join(", ")}
                                </b>
                                {link.reason && <span>{link.reason}</span>}
                                {link.host && <small>Stellt vor: {link.host}</small>}
                              </li>
                            ))}
                          </ul>
                        )}
                        <button
                          type="button"
                          className="feier-links-popup-add"
                          disabled={picked.includes(guest.id) || picked.length >= 8}
                          onClick={() => {
                            setPicked([...picked, guest.id]);
                            setPopup(null);
                            form.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                          }}
                        >
                          Neue Verknüpfung mit {guest.name}
                        </button>
                      </>
                    );
                  })()}
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="feier-list-error" role="alert">
          {error}
        </p>
      )}

      {links.length === 0 ? (
        <p>Noch keine Verknüpfungen. Legt unten die erste an oder importiert Vorschläge.</p>
      ) : (
        <details className="feier-links-all">
          <summary>
            Alle Verknüpfungen <span>{links.length}</span>
          </summary>
          <ol className="feier-links-list">
          {links.map((link, index) => (
            <li
              key={link.id}
              className={link.done ? "is-done" : undefined}
              style={{ borderLeftColor: colour(index) }}
              onMouseEnter={() => setActive(link.id)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(link.id)}
              onBlur={() => setActive(null)}
            >
              <label className="feier-links-done">
                <input type="checkbox" checked={link.done} onChange={() => toggle(link)} />
                <span>vorgestellt</span>
              </label>
              <div>
                <p className="feier-links-people">
                  {link.guests
                    .filter((id) => byId.has(id))
                    .map((id) => {
                      const guest = byId.get(id)!;
                      return (
                        <span key={id} className={`feier-chip is-${guest.status}`}>
                          {guest.name}
                          {guest.status === "vielleicht" && <small> unsicher</small>}
                          {guest.status === "abgesagt" && <small> abgesagt</small>}
                        </span>
                      );
                    })}
                </p>
                {link.reason && <p className="feier-links-reason">{link.reason}</p>}
                {link.question && (
                  <p className="feier-links-reason feier-links-asks">
                    <em>{quoted(link.question)}</em>
                  </p>
                )}
                {link.host && <p className="feier-links-host">Stellt vor: {link.host}</p>}
              </div>
              <button type="button" className="feier-delete" onClick={() => remove(link)}>
                Löschen
              </button>
            </li>
          ))}
          </ol>
        </details>
      )}

      <form className="feier-add" onSubmit={add} ref={form}>
        <strong>Neue Verknüpfung</strong>
        <label>
          <span>Gast hinzufügen</span>
          <select
            value=""
            onChange={(event) => {
              if (event.target.value) setPicked([...picked, event.target.value]);
            }}
            disabled={picked.length >= 8}
          >
            <option value="">Bitte wählen …</option>
            {open.map((guest) => (
              <option key={guest.id} value={guest.id}>
                {guest.name}
              </option>
            ))}
          </select>
        </label>
        <label className="feier-add-note">
          <span>Begründung</span>
          <input
            maxLength={300}
            placeholder="Worüber sollten sie sprechen?"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <label className="feier-add-note">
          <span>Icebreaker-Fragen (optional)</span>
          <input
            maxLength={590}
            placeholder="Bis zu drei Fragen zur Auswahl, getrennt mit  / "
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
          />
        </label>
        <label>
          <span>Stellt vor</span>
          <select value={host} onChange={(event) => setHost(event.target.value)}>
            <option value="">offen</option>
            {hosts.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={busy}>
          {busy ? "Speichert …" : "Verknüpfen"}
        </button>
        {picked.length > 0 && (
          <p className="feier-links-picked">
            {picked.map((id) => (
              <button
                key={id}
                type="button"
                className="feier-chip"
                onClick={() => setPicked(picked.filter((entry) => entry !== id))}
                aria-label={`${byId.get(id)?.name} entfernen`}
              >
                {byId.get(id)?.name} ×
              </button>
            ))}
          </p>
        )}
      </form>

      {links.length > 0 && (
        <p className="feier-links-host">
          {links.filter((link) => link.question).length} von {links.length}{" "}
          Verknüpfungen haben eine Icebreaker-Frage.
        </p>
      )}
      <details className="feier-links-import">
        <summary>Vorschläge importieren</summary>
        <p>
          Eine Verknüpfung je Zeile: Namen mit Komma getrennt, dann Aufhänger,
          dann wer vorstellt, dann bis zu drei Icebreaker-Fragen zur Auswahl –
          getrennt mit senkrechtem Strich. Sind genau diese Gäste schon verknüpft, wird die
          bestehende Verknüpfung ergänzt statt doppelt angelegt. Beispiel:{" "}
          <code>
            Anna Beispiel, Ben Muster | Beide bauen Lernplattformen | Daniel | Was
            hat euch zuletzt überrascht? | Was würdet ihr heute anders bauen?
          </code>
        </p>
        <textarea
          rows={6}
          value={paste}
          onChange={(event) => setPaste(event.target.value)}
          aria-label="Vorschläge, eine Verknüpfung je Zeile"
        />
        <button type="button" disabled={busy || !paste.trim()} onClick={importLines}>
          Importieren
        </button>
        {report && <p role="status">{report}</p>}
      </details>
    </div>
  );
}
