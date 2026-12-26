"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Offen } from "@/lib/treffen-seite";
import type { Treffen } from "@/lib/treffen-store";
import { Abend } from "./abend";
import { Begegnungen } from "./begegnungen";
import { Einladen } from "./einladen";
import { Einstellungen } from "./einstellungen";
import { Gaeste } from "./gaeste";
import { Rueckschau } from "./rueckschau";
import { senden, type Hilfe } from "./hilfe";
import "./treffen.css";

const SCHRITTE = ["gaeste", "einladen", "begegnungen", "abend", "rueckblick", "einstellungen"] as const;
type Schritt = (typeof SCHRITTE)[number];

/** One event, from the guest list to what came of it. The steps follow the calendar, and each says where it stands. */
function Veranstaltung({ event, offen, host, hilfe }: { event: Treffen; offen: Offen; host: string; hilfe: Hilfe }) {
  const { guests, links, stand } = offen;
  const released = links.filter((link) => link.approved && !link.declined).length;
  const waiting = links.filter((link) => !link.approved && !link.declined).length;
  const [schritt, setSchritt] = useState<Schritt>(event.scans > 0 || event.checked_in > 0 ? "abend" : !guests.length ? "gaeste" : event.answered > 1 || links.length ? "begegnungen" : "einladen");
  useEffect(() => {
    // The address remembers the step, so reloading or going back keeps the place.
    const read = () => {
      const wanted = location.hash.slice(1) as Schritt;
      if (SCHRITTE.includes(wanted)) setSchritt(wanted);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  // On a phone the five steps are wider than the screen: bring the current one into it, sideways only.
  const leiste = useRef<HTMLElement>(null);
  useEffect(() => {
    const at = leiste.current?.querySelector<HTMLElement>("[aria-current]");
    if (at) leiste.current!.scrollLeft = at.offsetLeft - leiste.current!.offsetLeft - 40;
  }, [schritt]);
  const steps: { id: Schritt; name: string; text: string }[] = [
    { id: "gaeste", name: "Gäste", text: guests.length ? `${guests.length} auf der Liste` : "Liste anlegen" },
    { id: "einladen", name: "Einladen", text: `${event.answered} ${event.answered === 1 ? "Antwort" : "Antworten"}` },
    { id: "begegnungen", name: "Begegnungen", text: ["stimme", "sichten", "probe"].includes(stand.phase) ? "wird gesucht …" : waiting ? `${waiting} zum Durchsehen` : `${released} freigegeben` },
    { id: "abend", name: "Abend", text: `${event.checked_in} angekommen` },
    { id: "rueckblick", name: "Rückblick", text: `${event.scans} Fragen gestellt` },
  ];
  return (
    <>
      <nav ref={leiste} className="tr-schrittleiste" aria-label="Schritte">
        {steps.map(({ id, name, text }) => (
          <a key={id} href={`#${id}`} aria-current={schritt === id ? "step" : undefined}>
            <b>{name}</b>
            <span>{text}</span>
          </a>
        ))}
      </nav>
      {hilfe.note && (
        <p className="tr-note" role="status">
          {hilfe.note}
        </p>
      )}
      {schritt === "gaeste" && <Gaeste event={event} guests={guests} hilfe={hilfe} />}
      {schritt === "einladen" && <Einladen event={event} guests={guests} hilfe={hilfe} />}
      {schritt === "begegnungen" && <Begegnungen event={event} offen={offen} hilfe={hilfe} />}
      {schritt === "abend" && <Abend event={event} guests={guests} released={released} vorstellen={offen.vorstellen} host={host} hilfe={hilfe} />}
      {schritt === "rueckblick" && <Rueckschau event={event} daten={offen.rueckblick} hilfe={hilfe} />}
      {schritt === "einstellungen" && <Einstellungen event={event} host={host} hilfe={hilfe} />}
      {schritt !== "einstellungen" && (
        <p className="tr-fuss">
          <a href="#einstellungen">Einstellungen und Löschfrist</a>
        </p>
      )}
    </>
  );
}

function Liste({ events, hilfe }: { events: Treffen[]; hilfe: Hilfe }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [day, setDay] = useState("");
  const [end, setEnd] = useState("");
  const open = (id?: string) => id && router.push(`/treffen?e=${id}`);
  return (
    <>
      {events.length > 0 && (
        <ul className="tr-events">
          {events.map((event) => (
            <li key={event.id}>
              <a href={`/treffen?e=${event.id}`}>
                <b>{event.name}</b>
                <span>{event.day}</span>
                <span>
                  {event.guests} {event.guests === 1 ? "Gast" : "Gäste"}, {event.answered} {event.answered === 1 ? "Antwort" : "Antworten"}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <section>
        <h2>Neue Veranstaltung</h2>
        <form
          className="tr-neu"
          onSubmit={(e) => {
            e.preventDefault();
            void hilfe.run(async () => {
              const made = await senden({ create: { name, day, end: new Date(end).toISOString() } });
              open(made.id);
            });
          }}
        >
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
          </label>
          <label>
            Datum, wie es auf der Einladung steht
            <input value={day} onChange={(e) => setDay(e.target.value)} maxLength={40} placeholder="Freitag, 12. März" />
          </label>
          <label>
            Ende. 24 Stunden danach wird alles gelöscht
            <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} required />
          </label>
          <button className="tr-go" disabled={hilfe.busy}>
            Anlegen
          </button>
        </form>
      </section>
      <section>
        <h2>Erst einmal ansehen?</h2>
        <p>Der Beispielabend hat 24 erfundene Gäste, fertige Begegnungen und schon ein paar geführte Gespräche. Alex Muster ist noch leer: Unter „Abend“ verbindet ihr damit euer eigenes Handy. Ihr könnt darin alles ausprobieren; nach zwei Tagen löscht er sich selbst.</p>
        <button type="button" disabled={hilfe.busy} onClick={() => void hilfe.run(async () => open((await senden({ beispiel: true })).id))}>
          Beispielabend anlegen
        </button>
      </section>
    </>
  );
}

export function Admin({
  events,
  open,
  offen,
  failed,
  host = "",
}: {
  events: Treffen[];
  open: string;
  offen: Offen | null;
  failed: boolean;
  /** Set when the page was opened with an event's own link: that event only, no list, no site navigation. */
  host?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");
  const current = events.find((event) => event.id === open);

  const queue = useRef<Promise<void>>(Promise.resolve());
  const run = useCallback<Hilfe["run"]>(
    (work, still = false) => {
      if (!still) setBusy(true);
      queue.current = queue.current.then(async () => {
        setNote("");
        try {
          setNote((await work()) ?? "");
          router.refresh();
        } catch (error) {
          setNote(error instanceof Error ? error.message : "Das hat nicht geklappt. Versucht es noch einmal.");
        } finally {
          if (!still) setBusy(false);
        }
      });
      return queue.current;
    },
    [router],
  );
  const send = useCallback<Hilfe["send"]>((body) => senden({ event: open, ...body }, host), [open, host]);
  const copy = useCallback<Hilfe["copy"]>(async (key, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
    } catch {
      setNote("Kopieren ist in diesem Browser gesperrt.");
    }
  }, []);
  const hilfe: Hilfe = { busy, note, copied, run, send, copy };

  return (
    <main className="tr tr-admin">
      <header>
        {host ? (
          <p className="tr-mark">
            Zwirn<span>.</span>
          </p>
        ) : (
          <a href="/treffen" className="tr-mark">
            Zwirn<span>.</span>
          </a>
        )}
        <h1>{current ? current.name : "Veranstaltungen"}</h1>
        {current ? current.day && <p>{current.day}</p> : <p>Gäste, die sich etwas zu sagen haben, finden zueinander und bekommen eine Frage für den Anfang.</p>}
      </header>
      {failed && <p className="tr-note is-bad">Die Datenbank antwortet gerade nicht. Ladet die Seite in einer Minute noch einmal.</p>}
      {current && offen ? (
        <Veranstaltung key={current.id} event={current} offen={offen} host={host} hilfe={hilfe} />
      ) : (
        <>
          {note && <p className="tr-note">{note}</p>}
          <Liste events={events} hilfe={hilfe} />
        </>
      )}
    </main>
  );
}
