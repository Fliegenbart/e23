"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Guest } from "./guest-list";

export type Link = {
  id: string;
  guests: string[];
  reason: string;
  host: string;
  done: boolean;
};

const login = "/?next=weihnachtsfeier/anmeldungen";
const hosts = ["David", "Daniel", "Stefan"];
/** One colour per connection, repeated when there are more connections. */
const palette = ["#ed592f", "#2f7d5b", "#3b6fb6", "#b0862f", "#8a4fa3", "#c2436b", "#2f8f9d", "#6b6f2a"];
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
export function Links({ guests, initial }: { guests: Guest[]; initial: Link[] }) {
  const [links, setLinks] = useState(initial);
  const [active, setActive] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [host, setHost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paste, setPaste] = useState("");
  const [report, setReport] = useState("");
  /** The popup on the picture: one connection or one guest, and where it sits. */
  const [popup, setPopup] = useState<
    { kind: "link" | "guest"; id: string; left: number; top: number } | null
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
  const resting = !running || hovering || popup !== null || active !== null;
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
   * order, then the rest. Guests who declined only appear if they are linked.
   */
  const nodes = useMemo(() => {
    const seen = new Set<string>();
    for (const link of links)
      for (const id of link.guests) if (byId.has(id)) seen.add(id);
    for (const guest of guests) if (guest.status !== "abgesagt") seen.add(guest.id);
    return [...seen];
  }, [links, guests, byId]);
  const linked = useMemo(
    () => new Set(links.flatMap((link) => link.guests)),
    [links],
  );

  /** Opens the popup next to where the picture was clicked or focused. */
  function show(kind: "link" | "guest", id: string, target: Element, point?: { x: number; y: number }) {
    const box = stage.current?.getBoundingClientRect();
    if (!box) return;
    const at = target.getBoundingClientRect();
    const x = (point?.x ?? at.left + at.width / 2) - box.left;
    const y = (point?.y ?? at.top + at.height / 2) - box.top;
    const width = Math.min(320, box.width - 16);
    setPopup({
      kind,
      id,
      left: Math.max(8, Math.min(x - width / 2, box.width - width - 8)),
      top: y + 14,
    });
    if (kind === "link") setActive(id);
  }

  async function create(items: { guests: string[]; reason: string; host: string }[]) {
    const response = await send("POST", { items });
    if (!response.ok) return null;
    const result = (await response.json()) as { saved: Link[] };
    setLinks((list) => [...list, ...result.saved]);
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
      if ((await create([{ guests: picked, reason: reason.trim(), host }])) !== null) {
        setPicked([]);
        setReason("");
        setHost("");
        setBusy(false);
        return;
      }
    } catch {}
    setBusy(false);
    setError("Die Verknüpfung wurde nicht gespeichert. Bitte versuche es erneut.");
  }

  /** Lines like "Anna Beispiel, Ben Muster | Worum es geht | Daniel". */
  async function importLines() {
    const lines = paste.split("\n").map((line) => line.trim()).filter(Boolean);
    const items: { guests: string[]; reason: string; host: string }[] = [];
    const problems: string[] = [];
    for (const line of lines) {
      const [names = "", why = "", who = ""] = line.split("|").map((part) => part.trim());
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
        items.push({ guests: found.slice(0, 8), reason: why.slice(0, 300), host: who.slice(0, 80) });
      else problems.push(`Übersprungen (weniger als zwei Gäste erkannt): ${names}`);
    }
    if (!items.length) {
      setReport(problems.join(" · ") || "Keine Zeilen zum Importieren.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const saved = await create(items.slice(0, 30));
      if (saved !== null) {
        setReport(
          [`${saved} ${saved === 1 ? "Verknüpfung" : "Verknüpfungen"} importiert.`, ...problems].join(" · "),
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
  // Lines bow towards the middle: halfway between the straight line and the centre.
  const bend = (from: number, to: number, extent: number) =>
    ((from + to) / 2 + extent / 2) / 2;
  /** What is highlighted: what someone points at, otherwise the spotlight. */
  const lit = active ?? auto;
  const litLink = links.find((link) => link.id === lit);
  const activeGuests = new Set(litLink?.guests);
  const open = guests.filter((guest) => !picked.includes(guest.id));

  return (
    <div className="feier-links">
      <p className="feier-list-lead">
        Wen ihr am Abend miteinander ins Gespräch bringen wollt. Jede Verknüpfung
        hat eine Begründung und einen Gastgeber, der vorstellt. Ein Klick auf
        einen Gast oder eine Linie im Bild zeigt die Begründung. Die Liste
        darunter lässt sich aufklappen; dort hakt ihr ab, sobald es passiert ist.
      </p>

      {nodes.length > 0 && (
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
            {links.map((link, index) => {
              const ids = link.guests.filter((id) => byId.has(id));
              return ids.flatMap((a, i) =>
                ids.slice(i + 1).map((b) => {
                  const from = spot(a);
                  const to = spot(b);
                  const d = `M${from.x.toFixed(1)} ${from.y.toFixed(1)} Q${bend(from.x, to.x, size.w).toFixed(1)} ${bend(from.y, to.y, size.h).toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
                  return (
                    <g
                      key={`${link.id}-${a}-${b}`}
                      className="feier-links-line"
                      onClick={(event) => {
                        event.stopPropagation();
                        show("link", link.id, event.currentTarget, { x: event.clientX, y: event.clientY });
                      }}
                    >
                      <path
                        d={d}
                        fill="none"
                        stroke={colour(index)}
                        strokeWidth={lit === link.id ? 3.5 : 1.8}
                        opacity={lit && lit !== link.id ? 0.12 : 0.8}
                        // Open connections draw themselves in, one after the other.
                        {...(link.done
                          ? { strokeDasharray: "5 6" }
                          : {
                              pathLength: 1,
                              className: "feier-links-stroke",
                              style: { "--d": `${0.5 + index * 0.14}s` } as React.CSSProperties,
                            })}
                      />
                      {lit === link.id && (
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
              const faded = lit !== null && !activeGuests.has(id);
              const shining = lit !== null && activeGuests.has(id);
              const open = (target: Element) => show("guest", id, target);
              return (
                <g
                  key={id}
                  className={`feier-links-guest${linked.has(id) ? "" : " is-loose"}${shining ? " is-lit" : ""}`}
                  opacity={faded ? 0.3 : 1}
                  style={{ "--d": `${(nodes.indexOf(id) * 0.018).toFixed(3)}s` } as React.CSSProperties}
                  role="button"
                  tabIndex={0}
                  aria-label={`${guest.name}: Begründungen anzeigen`}
                  onClick={(event) => {
                    event.stopPropagation();
                    setActive(null);
                    open(event.currentTarget.querySelector("circle")!);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    setActive(null);
                    open(event.currentTarget.querySelector("circle")!);
                  }}
                >
                  {shining && <circle cx={x} cy={y} r={6} className="feier-links-halo" />}
                  <circle cx={x} cy={y} r={6} className={`feier-links-dot is-${guest.status}`} />
                  <text
                    x={x + Math.cos(angle) * 14}
                    y={y + Math.sin(angle) * 14}
                    textAnchor={left ? "end" : "start"}
                    dominantBaseline="middle"
                    transform={`rotate(${degrees.toFixed(1)} ${(x + Math.cos(angle) * 14).toFixed(1)} ${(y + Math.sin(angle) * 14).toFixed(1)})`}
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
              {litLink.reason && <p>{litLink.reason}</p>}
              {litLink.host && <small>Stellt vor: {litLink.host}</small>}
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
              style={{ left: popup.left, top: popup.top }}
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

      <details className="feier-links-import">
        <summary>Vorschläge importieren</summary>
        <p>
          Eine Verknüpfung je Zeile: Namen mit Komma getrennt, dann Aufhänger,
          dann wer vorstellt – getrennt mit senkrechtem Strich. Beispiel:{" "}
          <code>Anna Beispiel, Ben Muster | Beide bauen Lernplattformen | Daniel</code>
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
