"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { KiModus, Treffen } from "@/lib/treffen-store";
import type { Hilfe } from "./hilfe";

const modi: { wert: KiModus; name: string; text: string }[] = [
  { wert: "lokal", name: "Themen und Sätze", text: "Gäste tippen Themen an und schreiben, wenn sie mögen, ein paar Sätze. Eine KI auf eurem eigenen Rechner liest sie ohne Namen und schreibt die Fragen. Nichts geht an einen KI-Dienst." },
  { wert: "aus", name: "Nur Themen, ganz ohne KI", text: "Gäste tippen nur Themen an. Eine feste Formel vergleicht sie, die Fragen kommen aus einem geschriebenen Vorrat." },
];
const zeit = (at: string | Date) => new Date(at).toLocaleString("de-DE", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export function Einstellungen({ event, host, hilfe }: { event: Treffen; host: string; hilfe: Hilfe }) {
  const { busy, copied, copy, run, send } = hilfe;
  const router = useRouter();
  const [later, setLater] = useState("");
  return (
    <>
      <section>
        <h2>Was Gäste gefragt werden</h2>
        <fieldset className="tr-ki" disabled={busy}>
          <legend className="tr-nur-vorlesen">Was Gäste gefragt werden</legend>
          {modi.map((mode) => (
            <label key={mode.wert}>
              <input
                type="radio"
                name="tr-ki"
                checked={event.ki === mode.wert}
                onChange={() => {
                  if (mode.wert === "aus" && event.answered > 0 && !confirm("Ohne KI haben die Sätze keinen Zweck mehr: Sie werden gelöscht, ebenso alle Vorschläge. Die angetippten Themen bleiben. Fortfahren?")) return;
                  void run(async () => void (await send({ ki: mode.wert })));
                }}
              />
              <span>
                <b>{mode.name}</b>
                {mode.text}
              </span>
            </label>
          ))}
        </fieldset>
      </section>
      <section>
        <h2>Wann alles gelöscht wird</h2>
        {event.ends_at ? (
          <p>
            Die Veranstaltung endet am {zeit(event.ends_at)} Uhr. Am <b>{zeit(new Date(new Date(event.ends_at).getTime() + 24 * 3_600_000))} Uhr</b> werden Gäste, Angaben und Begegnungen automatisch gelöscht.
          </p>
        ) : (
          <p className="tr-note is-bad">Es ist kein Ende eingetragen. Diese Veranstaltung wird nicht automatisch gelöscht, obwohl den Gästen das zugesagt ist.</p>
        )}
        <form
          className="tr-row"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await send({ end: new Date(later).toISOString() });
              setLater("");
            });
          }}
        >
          <input type="datetime-local" value={later} onChange={(e) => setLater(e.target.value)} aria-label="Neues Ende" required />
          <button disabled={busy || !later}>Ende ändern</button>
        </form>
      </section>
      {!host && (
        <section>
          <h2>Mit anderen vorbereiten</h2>
          <p>Dieser Link öffnet nur diese eine Veranstaltung, ohne Passwort. Wer ihn hat, kann alles darin ändern.</p>
          <button type="button" onClick={() => void copy("host", `${location.origin}/v/${event.host_key}`)}>
            {copied === "host" ? "Kopiert" : "Link für Mitgastgeber kopieren"}
          </button>
        </section>
      )}
      <section>
        <h2>Sofort löschen</h2>
        <button
          type="button"
          className="tr-danger"
          disabled={busy}
          onClick={() => {
            if (confirm(`„${event.name}“ mit allen Gästen, Angaben und Begegnungen löschen? Das lässt sich nicht rückgängig machen.`))
              void run(async () => {
                await send({ remove: true });
                router.push(host ? "/zwirn" : "/treffen");
              });
          }}
        >
          Veranstaltung und alle Daten löschen
        </button>
      </section>
    </>
  );
}
