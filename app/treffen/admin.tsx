"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Stand } from "@/lib/treffen-auftrag";
import { KREIS_BIS } from "@/lib/treffen-fragen";
import type { GastZeile, KiModus, Treffen, Verbindung } from "@/lib/treffen-store";
import type { Vorschau } from "@/lib/treffen-auftrag";
import { PRO_GAST_MAX, artText, type Art } from "@/lib/treffen-wahl";
import "./treffen.css";

const modi: { wert: KiModus; name: string; text: string }[] = [
  { wert: "aus", name: "Ohne KI", text: "Kein Fragebogen, keine Auswertung. Verbindungen legt ihr von Hand an oder lost sie aus; die Fragen kommen aus einer festen Liste." },
  {
    wert: "lokal",
    name: "KI auf eigenem Rechner",
    text: "Gäste füllen freiwillig einen Fragebogen aus. Ein eigener Rechner liest die Antworten ohne Namen und schreibt die Fragen; wer zu wem passt, entscheiden feste Regeln. Nichts geht an einen KI-Dienst.",
  },
  {
    wert: "extern",
    name: "KI-Dienst (Claude)",
    text: "Gäste füllen freiwillig einen Fragebogen aus. Claude, ein KI-Dienst von Anthropic in den USA, liest alle Antworten ohne Namen, schlägt vor, wer sich etwas zu sagen hätte, und schreibt die Fragen. Keine Stichworte, keine Regeln.",
  },
];

async function send(body: unknown, host = "") {
  const response = await fetch(`/api/treffen${host ? `?key=${host}` : ""}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(response.status === 401 ? "Bitte neu anmelden." : response.status === 503 ? "Auf diesem Server ist kein Schlüssel für den KI-Dienst hinterlegt." : "Das hat nicht geklappt.");
  return (await response.json()) as { id?: string; added?: number; vorschau?: Vorschau };
}

type Run = (work: () => Promise<string | void>) => Promise<void>;

/**
 * Where the suggestions are made: read the questionnaires, set how many
 * connections and how strong, then go through each pair's question. The
 * hosts see what both guests released (the reason, the question), never
 * an answer itself.
 */
function Werkstatt({ event, guests, offered, taken, stand, busy, run, host }: { event: Treffen; guests: GastZeile[]; offered: Verbindung[]; taken: Verbindung[]; stand: Stand | null; busy: boolean; run: Run; host: string }) {
  const router = useRouter();
  const [pro, setPro] = useState(event.pro_gast);
  const [schwelle, setSchwelle] = useState(event.schwelle);
  const [preview, setPreview] = useState<Vorschau | null>(null);
  const nameOf = new Map(guests.map((guest) => [guest.id, guest.name]));
  const answered = guests.filter((guest) => guest.answered).length;
  const read = stand?.gelesen ?? 0;
  /** With the AI service there are no profiles, rules or sliders: it reads the whole room. */
  const claude = event.ki === "extern";
  const working = stand ? stand.reading.open + stand.writing.open + stand.saal.open : 0;
  const failed = stand ? stand.reading.failed + stand.writing.failed + stand.saal.failed : 0;

  // While the model is at work the page keeps itself up to date.
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => router.refresh(), 6000);
    return () => clearInterval(timer);
  }, [working, router]);

  // The sliders answer at once: what would these settings give?
  useEffect(() => {
    if (!read || claude) return;
    let stale = false;
    const timer = setTimeout(() => {
      send({ event: event.id, vorschau: { pro, schwelle } }, host).then(
        (result) => !stale && setPreview(result.vorschau ?? null),
        () => !stale && setPreview(null),
      );
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [pro, schwelle, read, claude, event.id, host, offered.length, taken.length]);

  const card = (entry: Verbindung) => {
    const writing = stand?.schreibt.includes(entry.id) ?? false;
    const pair = `${nameOf.get(entry.a)} und ${nameOf.get(entry.b)}`;
    return (
      <li key={entry.id} className={entry.approved ? "is-taken" : ""}>
        <header>
          <b>
            {nameOf.get(entry.a)} – {nameOf.get(entry.b)}
          </b>
          <span className="tr-staerke" title="Stärke von 0 bis 100">
            <i style={{ width: `${entry.strength}%` }} />
            <span>{entry.strength}</span>
          </span>
        </header>
        <p className="tr-anlass">
          {entry.anlass ||
            (writing && claude
              ? "Anlass und Fragen werden geschrieben …"
              : entry.kind === "saal"
                ? "Passt nach dem, was beide geschrieben haben. Der Anlass ist nicht freigegeben und bleibt deshalb ungenannt."
                : `${artText[entry.kind as Art] ?? "Passt nach den Regeln"}, aber der Anlass ist nicht freigegeben. Die beiden bekommen eine allgemeine Frage, solange ihr keine eigene schreibt.`)}
        </p>
        <textarea
          key={entry.question}
          rows={2}
          maxLength={240}
          defaultValue={entry.question}
          placeholder={writing ? "Fragen werden geschrieben …" : "Eigene Frage für die beiden (sonst kommt eine allgemeine)"}
          aria-label={`Frage für ${pair}`}
          onBlur={(e) => {
            const question = e.target.value.trim();
            if (question !== entry.question) void run(async () => void (await send({ event: event.id, link: entry.id, question }, host)));
          }}
        />
        {entry.fragen.filter((frage) => frage !== entry.question).length > 0 && (
          <div className="tr-alternativen">
            <span>Stattdessen:</span>
            {entry.fragen
              .filter((frage) => frage !== entry.question)
              .map((frage) => (
                <button key={frage} type="button" disabled={busy} onClick={() => void run(async () => void (await send({ event: event.id, link: entry.id, question: frage }, host)))}>
                  {frage}
                </button>
              ))}
          </div>
        )}
        <p className="tr-actions">
          <button type="button" disabled={busy || writing} onClick={() => void run(async () => void (await send({ event: event.id, neu: entry.id }, host)))}>
            {writing ? "Schreibt …" : "Neue Fragen schreiben lassen"}
          </button>
          {!entry.approved && (
            <button type="button" className="tr-take" disabled={busy} onClick={() => void run(async () => void (await send({ event: event.id, approve: entry.id }, host)))}>
              Übernehmen
            </button>
          )}
          <button type="button" className="tr-danger" disabled={busy} onClick={() => void run(async () => void (await send({ event: event.id, removeLink: entry.id }, host)))}>
            {entry.approved ? "Entfernen" : "Verwerfen"}
          </button>
        </p>
      </li>
    );
  };

  return (
    <div className="tr-lesen">
      <h4>Verbindungen aus den Fragebögen</h4>
      <ol className="tr-schritte">
        {claude ? (
          <li>
            <b>Lesen und vorschlagen.</b> {answered} von {guests.length} Gästen haben den Fragebogen ausgefüllt. Claude liest alle Fragebögen ohne Namen, begreift die Menschen dahinter und schlägt vor, zwischen wem ein Gespräch lohnt. Das soll anregen, nicht vollständig sein: Die Gäste finden auch von selbst zueinander.
            <div className="tr-regler">
              <label>
                <span>
                  Höchstens pro Gast: <b>{pro}</b>
                </span>
                <input type="range" min={1} max={PRO_GAST_MAX} value={pro} onChange={(e) => setPro(Number(e.target.value))} />
                <small>Kurze Veranstaltung: wenige. Ein ganzer Tag: mehr.</small>
              </label>
            </div>
            <p className="tr-links">
              <button
                type="button"
                disabled={busy || answered < 2}
                onClick={() => {
                  if (offered.length && !confirm("Vorschläge, die ihr noch nicht übernommen habt, werden ersetzt. Übernommene bleiben.")) return;
                  void run(async () => {
                    await send({ event: event.id, saal: { pro } }, host);
                    return "Claude liest jetzt alle Fragebögen. Das dauert ein paar Minuten; die Vorschläge erscheinen hier von selbst.";
                  });
                }}
              >
                {stand && stand.saal.open > 0 ? "Noch einmal von vorn" : "Begegnungen vorschlagen"}
              </button>
              {stand && stand.saal.open > 0 && <span>Liest die Fragebögen …</span>}
              {stand && !stand.saal.open && stand.saal.done > 0 && !offered.length && !taken.length && !stand.writing.open && <span>Diesmal kam kein Vorschlag zustande.</span>}
              {failed > 0 && <span className="tr-warn">{stand && stand.saal.failed > 0 ? "Das Lesen ist gescheitert. Versucht es noch einmal." : `${failed} Aufträge sind gescheitert.`}</span>}
            </p>
          </li>
        ) : (
          <>
            <li>
              <b>Lesen.</b> {answered} von {guests.length} Gästen haben den Fragebogen ausgefüllt, {read} davon sind gelesen. Gelesen wird ohne Namen; notiert wird, was jemanden begeistert, was er sucht und was er kann.
              <p className="tr-links">
                <button
                  type="button"
                  disabled={busy || answered < 2}
                  onClick={() =>
                    void run(async () => {
                      const result = await send({ event: event.id, lesen: "neue" }, host);
                      return result.added ? `${result.added} Fragebögen liegen zum Lesen bereit.` : "Alle ausgefüllten Fragebögen sind schon gelesen.";
                    })
                  }
                >
                  Neue Fragebögen lesen lassen
                </button>
                {stand && stand.reading.open > 0 && <span>Liest noch {stand.reading.open} …</span>}
                {failed > 0 && <span className="tr-warn">{failed} Aufträge sind gescheitert.</span>}
              </p>
            </li>
            <li>
              <b>Einstellen.</b> Wer zu wem passt, entscheiden Regeln: Eine seltene gemeinsame Leidenschaft zählt viel, ebenso eine Suche, die auf Erfahrung trifft; zwei verschiedene Welten geben einen Bonus.
              <div className="tr-regler">
                <label>
                  <span>
                    Verbindungen pro Gast: <b>{pro}</b>
                  </span>
                  <input type="range" min={1} max={PRO_GAST_MAX} value={pro} onChange={(e) => setPro(Number(e.target.value))} />
                  <small>Kurze Veranstaltung: wenige. Ein ganzer Tag: mehr.</small>
                </label>
                <label>
                  <span>
                    Mindeststärke: <b>{schwelle}</b>
                  </span>
                  <input type="range" min={0} max={100} step={5} value={schwelle} onChange={(e) => setSchwelle(Number(e.target.value))} />
                  <small>Niedrig: auch lose Fäden. Hoch: nur, was wirklich trägt.</small>
                </label>
              </div>
              <p className="tr-links">
                <span className="tr-vorschau">
                  {!read
                    ? "Erst lesen lassen, dann zeigt sich hier die Wirkung."
                    : preview
                      ? `Ergibt ${preview.paare} neue ${preview.paare === 1 ? "Verbindung" : "Verbindungen"}; ${preview.ohne} von ${preview.gelesen} gelesenen Gästen blieben ohne.`
                      : "Rechnet …"}
                </span>
                <button
                  type="button"
                  disabled={busy || read < 2}
                  onClick={() => {
                    if (offered.length && !confirm("Vorschläge, die ihr noch nicht übernommen habt, werden ersetzt. Übernommene bleiben.")) return;
                    void run(async () => {
                      const result = await send({ event: event.id, bilden: { pro, schwelle } }, host);
                      return result.added ? `${result.added} Verbindungen vorgeschlagen. Die Fragen dazu werden jetzt geschrieben.` : "Mit diesen Einstellungen kommt keine neue Verbindung zustande.";
                    });
                  }}
                >
                  Verbindungen bilden
                </button>
              </p>
            </li>
          </>
        )}
        <li>
          <b>Durchgehen.</b> Zu jedem Paar seht ihr, was die beiden verbindet, und die Frage, die sie beim Scannen bekommen. Beides stammt nur aus dem, was beide freigegeben haben. Ändert die Frage, wählt eine andere oder schreibt eine eigene. Erst was ihr übernehmt, erscheint bei den Gästen und, für alle lesbar, auf dem großen Bildschirm.
          {stand && stand.writing.open > 0 && <p className="tr-quiet">Schreibt noch Fragen für {stand.writing.open} Paare …</p>}
          {offered.length > 0 && (
            <p className="tr-links">
              <span>
                {offered.length} {offered.length === 1 ? "Vorschlag wartet" : "Vorschläge warten"} auf euch
              </span>
              <button type="button" disabled={busy} onClick={() => void run(async () => void (await send({ event: event.id, approve: "alle" }, host)))}>
                Alle übernehmen
              </button>
            </p>
          )}
          <ul className="tr-karten">{offered.map(card)}</ul>
          {taken.length > 0 && (
            <details>
              <summary>{taken.length} übernommene ansehen und ändern</summary>
              <ul className="tr-karten">{taken.map(card)}</ul>
            </details>
          )}
        </li>
      </ol>
    </div>
  );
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
  const links = every.filter((entry) => entry.approved && !entry.declined);
  const refused = every.filter((entry) => entry.declined).length;
  const offered = every.filter((entry) => !entry.approved && !entry.declined).sort((x, y) => y.strength - x.strength);
  const answered = guests.filter((guest) => guest.answered).length;
  const home = host ? `/v/${host}` : "/treffen";
  const byChance = links.filter((entry) => entry.source === "zufall").length;
  const current = events.find((event) => event.id === open);

  const run: Run = async (work) => {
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
            Zwirn<span>.</span>
          </p>
        ) : (
          <a href="/treffen" className="tr-mark">
            Zwirn<span>.</span>
          </a>
        )}
        <h1>{host ? (current?.name ?? "Zwirn") : "Veranstaltungen"}</h1>
        <p>{host ? "Eure Veranstaltung: Gästeliste, Verbindungen und der große Bildschirm. Wer diesen Link hat, kann alles hier ändern." : "Veranstaltungen, bei denen Gäste ihre Namensschilder scannen und eine Frage füreinander bekommen."}</p>
      </header>
      {failed && <p className="tr-note is-bad">Die Datenbank antwortet gerade nicht.</p>}
      {note && <p className="tr-note">{note}</p>}

      {!host && (
      <section>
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
            {!host && !process.env.ZWIRN_PRODUCT && <a href={`/fotobox/checkin?event=${current.id}`}>Check-in-Station öffnen</a>}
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
                  {refused > 0 && `. ${refused} ${refused === 1 ? "hat ein Gast" : "haben Gäste"} für sich gestrichen`}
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
                  Per Zufall auffüllen ({current.pro_gast + 1} pro Gast)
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
              {current.ki !== "aus" && (
                <Werkstatt event={current} guests={guests} offered={offered} taken={links.filter((entry) => entry.source === "ki")} stand={stand} busy={busy} run={run} host={host} />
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
                    Ein Anknüpfungspunkt sagt in einem Satz, wovon die beiden ausgehen könnten. Er steht für alle sichtbar auf dem großen Bildschirm, an der Stelle des Anlasses: also nur, was ihr öffentlich sagen würdet.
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
