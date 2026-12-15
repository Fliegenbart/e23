"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { GastZeile, Treffen } from "@/lib/treffen-store";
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

export function Admin({ events, open, guests, failed }: { events: Treffen[]; open: string; guests: GastZeile[]; failed: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [day, setDay] = useState("");
  const [names, setNames] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");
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
              const made = await send({ create: { name, day } });
              setName("");
              setDay("");
              if (made.id) router.push(`/treffen?e=${made.id}`);
            });
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name der Veranstaltung" maxLength={120} required />
          <input value={day} onChange={(e) => setDay(e.target.value)} placeholder="Datum (frei)" maxLength={40} />
          <button disabled={busy}>Anlegen</button>
        </form>
        <p className="tr-quiet">
          <a href="/treffen/globus">Globus mit 400 erfundenen Gästen ansehen</a>
        </p>
      </section>

      {current && (
        <section>
          <h2>{current.name}</h2>
          <p className="tr-links">
            <a href={`/fotobox/checkin?event=${current.id}`}>Check-in-Station öffnen</a>
            <a href={`/treffen/globus?event=${current.id}`}>Globus für den großen Bildschirm</a>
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
            <label htmlFor="tr-names">Gäste hinzufügen, ein Name pro Zeile</label>
            <textarea id="tr-names" value={names} onChange={(e) => setNames(e.target.value)} rows={5} placeholder={"Clara Öztürk\nJonas Beispiel"} />
            <button disabled={busy || !names.trim()}>Hinzufügen</button>
          </form>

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
                    <th>Fragebogen</th>
                    <th>Eingecheckt</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {guests.map((guest) => (
                    <tr key={guest.id}>
                      <td>{guest.name}</td>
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
