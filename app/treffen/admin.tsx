"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { KREIS_BIS } from "@/lib/treffen-fragen";
import type { GastZeile, Treffen, Verbindung } from "@/lib/treffen-store";
import "./treffen.css";

async function send(body: unknown) {
  const response = await fetch("/api/treffen", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(response.status === 401 ? "Bitte neu anmelden." : "Das hat nicht geklappt.");
  return (await response.json()) as { id?: string; added?: number };
}

const zeit = (at: string | Date) => new Date(at).toLocaleString("de-DE", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) + " Uhr";

export function Admin({ events, open, guests, links, failed }: { events: Treffen[]; open: string; guests: GastZeile[]; links: Verbindung[]; failed: boolean }) {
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
        <a href="/" className="tr-mark">
          E23<span>.</span>
        </a>
        <h1>Treffen</h1>
        <p>Veranstaltungen, bei denen Gäste ihre Namensschilder scannen und eine Frage füreinander bekommen.</p>
      </header>
      {failed && <p className="tr-note is-bad">Die Datenbank antwortet gerade nicht.</p>}
      {note && <p className="tr-note">{note}</p>}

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
              const made = await send({ create: { name, day, end: new Date(end).toISOString() } });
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

      {current && (
        <section>
          <h2>{current.name}</h2>
          <p className="tr-links">
            <a href={`/fotobox/checkin?event=${current.id}`}>Check-in-Station öffnen</a>
            <a href={`/treffen/globus?event=${current.id}`}>Großer Bildschirm</a>
            <button
              type="button"
              className="tr-danger"
              disabled={busy}
              onClick={() => {
                if (confirm(`„${current.name}“ mit allen Gästen, Antworten und Scans löschen?`))
                  void run(async () => {
                    await send({ remove: current.id });
                    router.push("/treffen");
                  });
              }}
            >
              Veranstaltung und alle Daten löschen
            </button>
          </p>
          <form
            className="tr-row tr-frist"
            onSubmit={(e) => {
              e.preventDefault();
              if (!later) return;
              void run(async () => {
                await send({ event: current.id, end: new Date(later).toISOString() });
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
                const result = await send({ event: current.id, names: list });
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
                  {links.length} {links.length === 1 ? "Verbindung" : "Verbindungen"}, davon {byChance} per Zufall
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await send({ event: current.id, fill: true });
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
                      if (confirm("Alle zufälligen Verbindungen entfernen? Die von Hand angelegten bleiben.")) void run(async () => void (await send({ event: current.id, clearChance: true })));
                    }}
                  >
                    Zufällige entfernen
                  </button>
                )}
              </p>
              <form
                className="tr-pair"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!one || !other || one === other) return;
                  void run(async () => {
                    await send({ event: current.id, connect: [one, other] });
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
                        </span>
                        <input
                          defaultValue={entry.hint}
                          maxLength={200}
                          placeholder="Anknüpfungspunkt (optional)"
                          aria-label={`Anknüpfungspunkt für ${nameOf.get(entry.a)} und ${nameOf.get(entry.b)}`}
                          onBlur={(e) => {
                            const hint = e.target.value.trim();
                            if (hint !== entry.hint) void run(async () => void (await send({ link: entry.id, hint })));
                          }}
                        />
                        <button type="button" className="tr-danger" disabled={busy} onClick={() => void run(async () => void (await send({ removeLink: entry.id })))}>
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
                            if (welt !== guest.welt) void run(async () => void (await send({ guest: guest.id, welt })));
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
                            if (confirm(`${guest.name} mit Antworten und Scans entfernen?`)) void run(async () => void (await send({ removeGuest: guest.id })));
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
