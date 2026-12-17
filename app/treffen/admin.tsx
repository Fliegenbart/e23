"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Stand } from "@/lib/treffen-auftrag";
import { KREIS_BIS } from "@/lib/treffen-fragen";
import type { GastZeile, KiModus, Treffen, Verbindung } from "@/lib/treffen-store";
import { artText, type Art } from "@/lib/treffen-wahl";
import "./treffen.css";

const modi: { wert: KiModus; name: string; text: string }[] = [
  { wert: "aus", name: "Ohne KI", text: "Kein Fragebogen, keine Auswertung. Verbindungen legt ihr von Hand an oder lost sie aus; die Fragen kommen aus einer festen Liste." },
  {
    wert: "lokal",
    name: "KI auf eigenem Rechner",
    text: "Gäste füllen freiwillig einen Fragebogen aus. Vor der Veranstaltung liest ein Rechner von E23 die Antworten, ohne Namen, und schlägt Verbindungen und Fragen vor. Nichts geht an einen KI-Dienst.",
  },
  { wert: "extern", name: "KI-Dienst beim Scan", text: "Wie oben, zusätzlich schreibt ein KI-Dienst in den USA (Anthropic) beim Scannen eine Frage aus den Antworten der beiden, ohne Namen." },
];

async function send(body: unknown, host = "") {
  const response = await fetch(`/api/treffen${host ? `?key=${host}` : ""}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(response.status === 401 ? "Bitte neu anmelden." : "Das hat nicht geklappt.");
  return (await response.json()) as { id?: string; added?: number };
}

const zeit = (at: string | Date) => new Date(at).toLocaleString("de-DE", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) + " Uhr";

export function Admin({
  events,
  open,
  guests,
  links: every,
  failed,
  stand,
  host = "",
}: {
  events: Treffen[];
  open: string;
  guests: GastZeile[];
  links: Verbindung[];
  failed: boolean;
  /** How far the reading of the questionnaires is. */
  stand: Stand | null;
  /** Set when the page was opened with an event's own link: that event only, no list, no site navigation. */
  host?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [day, setDay] = useState("");
  const [end, setEnd] = useState("");
  const [later, setLater] = useState("");
  const [names, setNames] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");
  const [one, setOne] = useState("");
  const [other, setOther] = useState("");
  const nameOf = new Map(guests.map((guest) => [guest.id, guest.name]));
  const links = every.filter((entry) => entry.approved);
  const offered = every.filter((entry) => !entry.approved).sort((x, y) => y.strength - x.strength);
  const answered = guests.filter((guest) => guest.answered).length;
  const reading = stand ? stand.reading.open + stand.writing.open : 0;
  const home = host ? `/v/${host}` : "/treffen";
  const byChance = links.filter((entry) => entry.source === "zufall").length;
  const current = events.find((event) => event.id === open);

  const run = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setNote("");
    try {
      setNote((await work()) ?? "");
      router.refresh();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Das hat nicht geklappt.");
    } finally {
      setBusy(false);
    }
  };
  const link = (guest: GastZeile) => `${location.origin}/g/${guest.token}`;
  /** What the QR code on the name tag opens; hosts need it when a tag has to be reprinted or tested. */
  const tagLink = (guest: GastZeile) => `${location.origin}/b/${guest.tag}`;
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
    } catch {
      setNote("Kopieren ist in diesem Browser gesperrt.");
    }
  };

  return (
    <main className="tr tr-admin">
      <header>
        {host ? (
          <p className="tr-mark">
            E23<span>.</span>
          </p>
        ) : (
          <a href="/" className="tr-mark">
            E23<span>.</span>
          </a>
        )}
        <h1>{host ? (current?.name ?? "Treffen") : "Treffen"}</h1>
        <p>{host ? "Eure Veranstaltung: Gästeliste, Verbindungen und der große Bildschirm. Wer diesen Link hat, kann alles hier ändern." : "Veranstaltungen, bei denen Gäste ihre Namensschilder scannen und eine Frage füreinander bekommen."}</p>
      </header>
      {failed && <p className="tr-note is-bad">Die Datenbank antwortet gerade nicht.</p>}
      {note && <p className="tr-note">{note}</p>}

      {!host && (
      <section>
        <h2>Veranstaltungen</h2>
        {events.length === 0 && <p className="tr-quiet">Noch keine.</p>}
        <ul className="tr-events">
          {events.map((event) => (
            <li key={event.id} className={event.id === open ? "is-open" : ""}>
              <a href={`/treffen?e=${event.id}`}>
                <b>{event.name}</b>
                <span>{event.day}</span>
              </a>
              <dl>
                <div>
                  <dt>Gäste</dt>
                  <dd>{event.guests}</dd>
                </div>
                <div>
                  <dt>Fragebogen</dt>
                  <dd>{event.answered}</dd>
                </div>
                <div>
                  <dt>Eingecheckt</dt>
                  <dd>{event.checked_in}</dd>
                </div>
                <div>
                  <dt>Scans</dt>
                  <dd>{event.scans}</dd>
                </div>
                <div>
                  <dt>Frage hat getragen</dt>
                  <dd>{event.rated ? `${event.good} von ${event.rated}` : "–"}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
        <form
          className="tr-row"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const made = await send({ create: { name, day, end: new Date(end).toISOString() } }, host);
              setName("");
              setDay("");
              setEnd("");
              if (made.id) router.push(`/treffen?e=${made.id}`);
            });
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name der Veranstaltung" maxLength={120} required />
          <input value={day} onChange={(e) => setDay(e.target.value)} placeholder="Datum (frei)" maxLength={40} />
          <label className="tr-end">
            Ende der Veranstaltung
            <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} required />
          </label>
          <button disabled={busy}>Anlegen</button>
        </form>
        <p className="tr-quiet">
          <a href="/treffen/globus?ansicht=kreis">Beispiel ansehen: Kreis mit 60, Globus mit 400 erfundenen Gästen</a>
        </p>
      </section>
      )}

      {current && (
        <section>
          {!host && <h2>{current.name}</h2>}
          <p className="tr-links">
            {!host && <a href={`/fotobox/checkin?event=${current.id}`}>Check-in-Station öffnen</a>}
            <a href={host ? `/v/${host}/bildschirm` : `/treffen/globus?event=${current.id}`}>Großer Bildschirm</a>
            {!host && (
              <button type="button" onClick={() => void copy("host", `${location.origin}/v/${current.host_key}`)}>
                {copied === "host" ? "Kopiert" : "Link für Veranstalter kopieren"}
              </button>
            )}
            <button
              type="button"
              className="tr-danger"
              disabled={busy}
              onClick={() => {
                if (confirm(`„${current.name}“ mit allen Gästen, Antworten und Scans löschen?`))
                  void run(async () => {
                    await send({ event: current.id, remove: true }, host);
                    router.push(home);
                  });
              }}
            >
              Veranstaltung und alle Daten löschen
            </button>
          </p>
          {!host && <p className="tr-quiet">Der Link für Veranstalter öffnet nur diese eine Veranstaltung, ohne Passwort für die E23-Seite. Gebt ihn nur an die Menschen, die sie ausrichten.</p>}
          <form
            className="tr-row tr-frist"
            onSubmit={(e) => {
              e.preventDefault();
              if (!later) return;
              void run(async () => {
                await send({ event: current.id, end: new Date(later).toISOString() }, host);
                setLater("");
              });
            }}
          >
            {current.ends_at ? (
              <p>
                Endet am {zeit(current.ends_at)}. Alles wird am <strong>{zeit(new Date(new Date(current.ends_at).getTime() + 24 * 3_600_000))}</strong> automatisch gelöscht: Gäste, Antworten, Verbindungen, Begegnungen.
              </p>
            ) : (
              <p className="tr-warn">Kein Ende eingetragen. Diese Veranstaltung wird nicht automatisch gelöscht.</p>
            )}
            <label className="tr-end">
              {current.ends_at ? "Ende ändern" : "Ende der Veranstaltung"}
              <input type="datetime-local" value={later} onChange={(e) => setLater(e.target.value)} required />
            </label>
            <button disabled={busy}>Speichern</button>
          </form>
          <fieldset className="tr-ki" disabled={busy}>
            <legend>Künstliche Intelligenz</legend>
            {modi.map((mode) => (
              <label key={mode.wert}>
                <input
                  type="radio"
                  name="tr-ki"
                  checked={current.ki === mode.wert}
                  onChange={() => {
                    if (mode.wert === "aus" && answered > 0 && !confirm(`Ohne KI gibt es keinen Fragebogen: Die Antworten von ${answered} Gästen und alle daraus gelesenen Vorschläge werden gelöscht. Fortfahren?`)) return;
                    void run(async () => void (await send({ event: current.id, ki: mode.wert }, host)));
                  }}
                />
                <span>
                  <b>{mode.name}</b>
                  {mode.text}
                </span>
              </label>
            ))}
          </fieldset>
          <form
            className="tr-add"
            onSubmit={(e) => {
              e.preventDefault();
              const list = names
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean);
              if (!list.length) return;
              void run(async () => {
                const result = await send({ event: current.id, names: list }, host);
                setNames("");
                return result.added === list.length ? `${result.added} Gäste hinzugefügt.` : `${result.added ?? 0} von ${list.length} hinzugefügt; mehr als 400 Gäste passen nicht.`;
              });
            }}
          >
            <label htmlFor="tr-names">Gäste hinzufügen, ein Name pro Zeile. Wer mag, ergänzt nach einem Semikolon die Welt, aus der jemand kommt (Branche, Bereich, Ort).</label>
            <textarea id="tr-names" value={names} onChange={(e) => setNames(e.target.value)} rows={5} placeholder={"Clara Öztürk; Logistik\nJonas Beispiel; Musik"} />
            <button disabled={busy || !names.trim()}>Hinzufügen</button>
          </form>

          {guests.length > 1 && (
            <div className="tr-meet">
              <h3>Wer wen treffen sollte</h3>
              <p className="tr-quiet">
                Diese Verbindungen sehen die Gäste von Anfang an auf dem großen Bildschirm, mit ein paar Fragen dazu. Ein Scan des Namensschilds hakt sie ab. Bis {KREIS_BIS} Gäste zeigt der Bildschirm den Kreis, darüber den Globus.
              </p>
              <p className="tr-links">
                <span>
                  {links.length} {links.length === 1 ? "Verbindung" : "Verbindungen"}, davon {byChance} per Zufall und {links.filter((entry) => entry.source === "ki").length} aus den Fragebögen
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await send({ event: current.id, fill: true }, host);
                      return result.added ? `${result.added} Verbindungen ergänzt.` : "Alle Gäste haben schon genug Verbindungen.";
                    })
                  }
                >
                  Per Zufall auffüllen (3 pro Gast)
                </button>
                {byChance > 0 && (
                  <button
                    type="button"
                    className="tr-danger"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Alle zufälligen Verbindungen entfernen? Die von Hand angelegten bleiben.")) void run(async () => void (await send({ event: current.id, clearChance: true }, host)));
                    }}
                  >
                    Zufällige entfernen
                  </button>
                )}
              </p>
              {current.ki === "lokal" && (
                <div className="tr-lesen">
                  <h4>Vorschläge aus den Fragebögen</h4>
                  <p className="tr-quiet">
                    {answered} von {guests.length} Gästen haben den Fragebogen ausgefüllt. Ein Rechner von E23 liest die Antworten ohne Namen und schlägt für jeden Gast bis zu zwei Gespräche vor, die unerwartet sind und trotzdem einen Anknüpfungspunkt haben. Ihr seht, wen er vorschlägt und warum der Art nach, nie die Antworten. Erst was ihr übernehmt, erscheint auf dem Bildschirm.
                  </p>
                  <p className="tr-links">
                    <button
                      type="button"
                      disabled={busy || answered < 2}
                      onClick={() => {
                        if (offered.length && !confirm("Neu lesen lassen? Vorschläge, die ihr noch nicht übernommen habt, werden ersetzt.")) return;
                        void run(async () => {
                          const result = await send({ event: current.id, plan: true }, host);
                          return result.added ? `${result.added} Fragebögen liegen zum Lesen bereit. Der Rechner holt sie innerhalb von zehn Minuten ab.` : "Dafür braucht es mindestens zwei ausgefüllte Fragebögen.";
                        });
                      }}
                    >
                      {stand && stand.reading.done + stand.reading.open > 0 ? "Fragebögen neu lesen lassen" : "Fragebögen lesen lassen"}
                    </button>
                    {reading > 0 && (
                      <>
                        <span>
                          Liest: {stand!.reading.done} von {stand!.reading.done + stand!.reading.open + stand!.reading.failed} Fragebögen
                          {stand!.writing.done + stand!.writing.open > 0 && `, ${stand!.writing.done} von ${stand!.writing.done + stand!.writing.open} Fragen geschrieben`}
                        </span>
                        <button type="button" onClick={() => router.refresh()}>
                          Stand aktualisieren
                        </button>
                      </>
                    )}
                    {stand && reading === 0 && stand.reading.done > 0 && <span>Fertig gelesen.{stand.reading.failed + stand.writing.failed > 0 && ` ${stand.reading.failed + stand.writing.failed} Aufträge sind gescheitert.`}</span>}
                  </p>
                  {offered.length > 0 && (
                    <>
                      <p className="tr-links">
                        <span>
                          {offered.length} {offered.length === 1 ? "Vorschlag wartet" : "Vorschläge warten"} auf euch
                        </span>
                        <button type="button" disabled={busy} onClick={() => void run(async () => void (await send({ event: current.id, approve: "alle" }, host)))}>
                          Alle übernehmen
                        </button>
                      </p>
                      <ul className="tr-pairs is-offered">
                        {offered.map((entry) => (
                          <li key={entry.id}>
                            <span>
                              {nameOf.get(entry.a)} – {nameOf.get(entry.b)}
                              <em> {artText[entry.kind as Art] ?? ""}</em>
                            </span>
                            <span className="tr-staerke" title={`Stärke ${entry.strength} von 5`} aria-label={`Stärke ${entry.strength} von 5`}>
                              {"●".repeat(entry.strength)}
                              {"○".repeat(Math.max(0, 5 - entry.strength))}
                            </span>
                            <span className="tr-actions">
                              <button type="button" disabled={busy} onClick={() => void run(async () => void (await send({ event: current.id, approve: entry.id }, host)))}>
                                Übernehmen
                              </button>
                              <button type="button" className="tr-danger" disabled={busy} onClick={() => void run(async () => void (await send({ event: current.id, removeLink: entry.id }, host)))}>
                                Verwerfen
                              </button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
              <form
                className="tr-pair"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!one || !other || one === other) return;
                  void run(async () => {
                    await send({ event: current.id, connect: [one, other] }, host);
                    setOther("");
                  });
                }}
              >
                <select value={one} onChange={(e) => setOne(e.target.value)} aria-label="Erster Gast">
                  <option value="">Gast wählen</option>
                  {guests.map((guest) => (
                    <option key={guest.id} value={guest.id}>
                      {guest.name}
                    </option>
                  ))}
                </select>
                <span>sollte treffen</span>
                <select value={other} onChange={(e) => setOther(e.target.value)} aria-label="Zweiter Gast">
                  <option value="">Gast wählen</option>
                  {guests
                    .filter((guest) => guest.id !== one)
                    .map((guest) => (
                      <option key={guest.id} value={guest.id}>
                        {guest.name}
                      </option>
                    ))}
                </select>
                <button disabled={busy || !one || !other || one === other}>Verbinden</button>
              </form>
              {links.length > 0 && (
                <details>
                  <summary>Alle Verbindungen und ihre Anknüpfungspunkte</summary>
                  <p className="tr-quiet">
                    Ein Anknüpfungspunkt sagt in einem Satz, wovon die beiden ausgehen könnten. Er steht für alle sichtbar auf dem großen Bildschirm: also nichts aus den Fragebögen, nur was ihr öffentlich sagen würdet.
                  </p>
                  <ul className="tr-pairs">
                    {links.map((entry) => (
                      <li key={entry.id}>
                        <span>
                          {nameOf.get(entry.a)} – {nameOf.get(entry.b)}
                          {entry.source === "zufall" && <em> Zufall</em>}
                          {entry.source === "ki" && <em> {artText[entry.kind as Art] ?? "Fragebogen"}</em>}
                        </span>
                        <input
                          defaultValue={entry.hint}
                          maxLength={200}
                          placeholder="Anknüpfungspunkt (optional)"
                          aria-label={`Anknüpfungspunkt für ${nameOf.get(entry.a)} und ${nameOf.get(entry.b)}`}
                          onBlur={(e) => {
                            const hint = e.target.value.trim();
                            if (hint !== entry.hint) void run(async () => void (await send({ event: current.id, link: entry.id, hint }, host)));
                          }}
                        />
                        <button type="button" className="tr-danger" disabled={busy} onClick={() => void run(async () => void (await send({ event: current.id, removeLink: entry.id }, host)))}>
                          Entfernen
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}

          {guests.length > 0 && (
            <>
              <p className="tr-links">
                <button type="button" onClick={() => void copy("all", guests.map((guest) => `${guest.name}\t${link(guest)}`).join("\n"))}>
                  {copied === "all" ? "Kopiert" : "Alle Namen mit Links kopieren"}
                </button>
                <span className="tr-quiet">Für den Serienbrief der Einladung. Jeder Link gehört genau einem Gast.</span>
              </p>
              <table>
                <thead>
                  <tr>
                    <th>Gast</th>
                    <th>Welt</th>
                    <th>Fragebogen</th>
                    <th>Eingecheckt</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {guests.map((guest) => (
                    <tr key={guest.id}>
                      <td>{guest.name}</td>
                      <td>
                        <input
                          className="tr-welt"
                          defaultValue={guest.welt}
                          maxLength={40}
                          placeholder="–"
                          aria-label={`Welt von ${guest.name}`}
                          onBlur={(e) => {
                            const welt = e.target.value.trim();
                            if (welt !== guest.welt) void run(async () => void (await send({ event: current.id, guest: guest.id, welt }, host)));
                          }}
                        />
                      </td>
                      <td>{guest.answered ? "ausgefüllt" : "offen"}</td>
                      <td>{guest.checked_in ? "ja" : "–"}</td>
                      <td className="tr-actions">
                        <button type="button" onClick={() => void copy(guest.id, link(guest))}>
                          {copied === guest.id ? "Kopiert" : "Einladungslink kopieren"}
                        </button>
                        <button type="button" onClick={() => void copy(`tag-${guest.id}`, tagLink(guest))}>
                          {copied === `tag-${guest.id}` ? "Kopiert" : "Schild-Link kopieren"}
                        </button>
                        <button
                          type="button"
                          className="tr-danger"
                          disabled={busy}
                          onClick={() => {
                            if (confirm(`${guest.name} mit Antworten und Scans entfernen?`)) void run(async () => void (await send({ event: current.id, removeGuest: guest.id }, host)));
                          }}
                        >
                          Entfernen
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      )}
    </main>
  );
}
