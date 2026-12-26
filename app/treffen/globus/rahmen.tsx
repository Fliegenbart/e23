"use client";
import { useEffect, useMemo, useRef } from "react";
import "../treffen.css";
import "./globus.css";

type Gast = { id: string; name: string; present?: boolean };
type Faden = { id: string; guests: string[]; questions: string[]; done: boolean; chance?: boolean; hint?: string };

/** How many of a guest's possible conversations fit on the card. */
const SHOWN = 4;

/** Names are found without caring about case or accents. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/**
 * Everything on the big screen except the picture: the event's name, the
 * worlds, the pair in the light or the chosen guest, the search and the
 * numbers. The circle and the globe both stand in this frame, so they read
 * the same and only the picture differs.
 */
export function Rahmen({
  name,
  guests,
  links,
  palette,
  colour,
  chosen,
  onChoose,
  spot,
  problem = "",
  query,
  onQuery,
  children,
}: {
  name: string;
  guests: Gast[];
  links: Faden[];
  /** The worlds guests come from, each with its colour; empty if the hosts named none. */
  palette: Map<string, string>;
  colour: (id: string) => string;
  /** The guest someone tapped or found. */
  chosen: string | null;
  onChoose: (id: string | null) => void;
  /** The two guests the picture has in the light while nobody is chosen. */
  spot: string[] | null;
  problem?: string;
  query: string;
  onQuery: (text: string) => void;
  /** The picture. */
  children: React.ReactNode;
}) {
  const find = useRef<HTMLInputElement>(null);

  // Typing anywhere starts the search: at a big screen nobody looks for a field first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onChoose(null);
        onQuery("");
        find.current?.blur();
      } else if (e.key.length === 1 && /\p{L}/u.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey && document.activeElement !== find.current) find.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onChoose, onQuery]);

  const found = useMemo(() => {
    const wanted = plain(query);
    if (!wanted) return [];
    const names = guests.map((guest) => ({ guest, name: plain(guest.name) }));
    const starts = names.filter((entry) => entry.name.split(/\s+/).some((word) => word.startsWith(wanted)));
    const rest = names.filter((entry) => !starts.includes(entry) && entry.name.includes(wanted));
    return [...starts, ...rest].slice(0, 6).map((entry) => entry.guest);
  }, [query, guests]);

  const person = guests.find((guest) => guest.id === chosen) ?? null;
  /** The chosen guest's possible conversations, the ones still ahead first. */
  const own = useMemo(() => {
    if (!person) return [];
    const names = new Map(guests.map((guest) => [guest.id, guest.name]));
    return links
      .filter((link) => link.guests.includes(person.id))
      .map((link) => {
        const other = link.guests.find((id) => id !== person.id) ?? "";
        return { id: link.id, other, name: names.get(other) ?? "", question: link.questions[0] ?? "", done: link.done, chance: Boolean(link.chance), hint: link.hint ?? "" };
      })
      .filter((entry) => entry.name)
      .sort((a, b) => Number(a.done) - Number(b.done));
  }, [person, guests, links]);
  const pick = (id: string) => {
    onChoose(id);
    onQuery("");
    find.current?.blur();
  };
  /** The pair in the light, with what connects them and a question to start on. */
  const shown = useMemo(() => {
    if (chosen || query.trim() || !spot || spot.length !== 2) return null;
    const link = links.find((entry) => spot.every((id) => entry.guests.includes(id)));
    const pair = spot.flatMap((id) => guests.find((guest) => guest.id === id) ?? []);
    return link && pair.length === 2 ? { id: link.id, pair, question: link.questions[0] ?? "", chance: Boolean(link.chance), hint: link.hint ?? "" } : null;
  }, [chosen, query, spot, guests, links]);
  const present = guests.filter((guest) => guest.present).length;
  const happened = links.filter((link) => link.done).length;

  return (
    <main className="gl" data-chosen={person ? "" : undefined}>
      <div className="gl-stage">{children}</div>

      <header className="gl-top">
        <p className="gl-mark">
          Zwirn<span>.</span>
        </p>
        <h1>{name || "Treffen"}</h1>
      </header>

      {palette.size > 0 && (
        <ul className="gl-worlds" aria-label="Welten der Gäste">
          {[...palette].map(([world, tone]) => (
            <li key={world} style={{ "--c": tone } as React.CSSProperties}>
              {world}
            </li>
          ))}
        </ul>
      )}

      <section className="gl-focus" aria-live="polite">
        {problem && <p className="gl-problem">{problem}</p>}
        {person ? (
          <div className="gl-card" key={person.id}>
            <p className="gl-eyebrow">{own.length === 0 ? "Noch alles offen" : own.length === 1 ? "Ein mögliches Gespräch für" : `${own.length} mögliche Gespräche für`}</p>
            <h2>{person.name}</h2>
            {own.length ? (
              <ul className="gl-met">
                {own.slice(0, SHOWN).map((entry) => (
                  <li key={entry.id} data-done={entry.done ? "" : undefined}>
                    <button type="button" style={{ "--c": colour(entry.other) } as React.CSSProperties} onClick={() => pick(entry.other)}>
                      {entry.name}
                    </button>
                    {entry.chance && !entry.done && <i className="gl-zufall">Zufall</i>}
                    {/* What connects the two reads as a statement, the question to start on as a quote. */}
                    {entry.done ? (
                      <small>Geweckt</small>
                    ) : (
                      <>
                        {entry.hint && <span className="gl-anlass">{entry.hint}</span>}
                        {entry.question && <q>{entry.question}</q>}
                      </>
                    )}
                  </li>
                ))}
                {own.length > SHOWN && <li className="gl-quiet">und {own.length - SHOWN} weitere</li>}
              </ul>
            ) : (
              <p>Scanne das Namensschild von jemandem, den du noch nicht kennst. Dann leuchtet hier euer Faden.</p>
            )}
            <button type="button" className="gl-back" onClick={() => onChoose(null)}>
              Fertig
            </button>
          </div>
        ) : (
          <div className="gl-hero" key="hero">
            <h2>
              Was könnte hier <em>entstehen?</em>
            </h2>
            {shown ? (
              <div className="gl-spot" key={shown.id}>
                <p className="gl-eyebrow">
                  {shown.chance ? "Der Zufall bietet ein Gespräch an" : "Hier schlummert ein Gespräch"}
                  {shown.chance && <i className="gl-zufall">Zufall</i>}
                </p>
                <p className="gl-pair">
                  {shown.pair.map((guest) => (
                    <button type="button" key={guest.id} style={{ "--c": colour(guest.id) } as React.CSSProperties} onClick={() => pick(guest.id)}>
                      {guest.name}
                    </button>
                  ))}
                </p>
                {shown.hint && <p className="gl-hint">{shown.hint}</p>}
                {shown.question && <q>{shown.question}</q>}
              </div>
            ) : (
              <p>Jeder Punkt ist ein Gast, jeder Faden ein Gespräch, das möglich wäre. Wo sich zwei begegnen, leuchtet er auf. Tippe auf einen Namen.</p>
            )}
          </div>
        )}
      </section>

      <div className="gl-find">
        {query.trim() && (
          <ul>
            {found.map((guest) => (
              <li key={guest.id}>
                <button type="button" onClick={() => pick(guest.id)}>
                  {guest.name}
                </button>
              </li>
            ))}
            {found.length === 0 && <li className="gl-quiet">Kein Name passt</li>}
          </ul>
        )}
        <label>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="m13 13 4.5 4.5" />
          </svg>
          <input
            ref={find}
            type="search"
            value={query}
            placeholder="Finde dich"
            aria-label="Namen suchen"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && found[0]) pick(found[0].id);
            }}
          />
        </label>
      </div>

      <dl className="gl-stats">
        <div>
          <dd>{guests.length}</dd>
          <dt>Gäste</dt>
        </div>
        <div>
          <dd>{present}</dd>
          <dt>sind da</dt>
        </div>
        <div>
          <dd>{links.length}</dd>
          <dt>mögliche Gespräche</dt>
        </div>
        <div>
          <dd>{happened}</dd>
          <dt>geweckt</dt>
        </div>
      </dl>
    </main>
  );
}
