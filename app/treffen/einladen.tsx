"use client";
import { useState } from "react";
import type { GastZeile, Treffen } from "@/lib/treffen-store";
import { gastLink, vorname, type Hilfe } from "./hilfe";

const texte = (event: Treffen) => {
  const wann = event.day ? ` (${event.day})` : "";
  return {
    einladung: {
      name: "Einladung",
      betreff: `Bevor wir uns sehen: ${event.name}`,
      text: `Hallo {Vorname},

wir freuen uns auf dich bei „${event.name}“${wann}.

Damit du dort nicht nur die triffst, die du schon kennst, haben wir etwas vorbereitet: Erzähl uns kurz, wovon du gern sprichst und worauf du neugierig bist. Wir suchen dir Menschen heraus, mit denen sich ein Gespräch lohnt, und geben euch eine Frage für den Anfang mit.

Das ist dein persönlicher Link:
{Link}

Es dauert etwa drei Minuten und ist freiwillig. Deine Angaben gehen an keinen KI-Dienst, und einen Tag nach der Veranstaltung ist alles gelöscht.

Bis bald!`,
    },
    erinnerung: {
      name: "Erinnerung",
      betreff: `Drei Minuten für bessere Gespräche: ${event.name}`,
      text: `Hallo {Vorname},

bald ist es so weit: „${event.name}“${wann}. Bisher wissen wir noch nicht, mit wem wir dich bekannt machen dürfen.

Tipp einfach ein paar Themen an, mehr muss es nicht sein:
{Link}

Und wenn du lieber einfach so kommst: auch gut. Wir freuen uns auf dich.`,
    },
  };
};

export function Einladen({ event, guests, hilfe }: { event: Treffen; guests: GastZeile[]; hilfe: Hilfe }) {
  const { copied, copy } = hilfe;
  const [art, setArt] = useState<"einladung" | "erinnerung">(event.answered ? "erinnerung" : "einladung");
  const all = texte(event);
  const [draft, setDraft] = useState({ einladung: all.einladung.text, erinnerung: all.erinnerung.text });
  const missing = guests.filter((guest) => !guest.answered);
  const to = art === "erinnerung" ? missing : guests;
  const fill = (guest: GastZeile) => draft[art].replaceAll("{Vorname}", vorname(guest.name)).replaceAll("{Name}", guest.name).replaceAll("{Link}", gastLink(guest));
  const table = () => {
    const cell = (text: string) => `"${text.replaceAll('"', '""')}"`;
    const rows = [["Vorname", "Name", "Kommt aus", "Link"], ...to.map((guest) => [vorname(guest.name), guest.name, guest.welt, gastLink(guest)])];
    // The mark at the start makes Excel read the umlauts correctly.
    const url = URL.createObjectURL(new Blob([`\ufeff${rows.map((row) => row.map(cell).join(";")).join("\r\n")}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${art}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  if (!guests.length)
    return (
      <section>
        <h2>Noch niemand auf der Liste</h2>
        <p>
          <a href="#gaeste">Tragt zuerst die Gäste ein</a>, dann bekommt jeder einen eigenen Link.
        </p>
      </section>
    );
  return (
    <>
      <section>
        <h2>
          {event.answered} von {guests.length} haben geantwortet
        </h2>
        <p>Ihr verschickt die Einladung selbst, mit eurem E-Mail-Programm. Zwirn kennt keine Adressen. Jeder Gast hat einen eigenen Link; gebt ihn nur dieser Person.</p>
        <div className="tr-wahl" role="group" aria-label="Welcher Text">
          {(["einladung", "erinnerung"] as const).map((id) => (
            <button key={id} type="button" aria-pressed={art === id} onClick={() => setArt(id)}>
              {id === "erinnerung" ? `Erinnerung an ${missing.length}` : `Einladung an ${guests.length}`}
            </button>
          ))}
        </div>
        <div className="tr-brief">
          <p>
            <b>Betreff:</b> {all[art].betreff}
          </p>
          <textarea aria-label={`Text der ${all[art].name}`} rows={16} value={draft[art]} onChange={(e) => setDraft({ ...draft, [art]: e.target.value })} />
          <p className="tr-quiet">{"{Vorname} und {Link} setzt euer Serienbrief ein; in der Tabelle stehen sie als Spalten. Beim Kopieren für einen einzelnen Gast sind sie schon eingesetzt."}</p>
        </div>
        <p className="tr-links">
          <button type="button" className="tr-go" disabled={!to.length} onClick={table}>
            Tabelle für den Serienbrief laden
          </button>
          <button type="button" onClick={() => void copy("text", `${all[art].betreff}\n\n${draft[art]}`)}>
            {copied === "text" ? "Text kopiert" : "Text kopieren"}
          </button>
        </p>
      </section>
      <section>
        <h2>Einzeln verschicken</h2>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Antwort</th>
              <th>
                <span className="tr-nur-vorlesen">Kopieren</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {to.map((guest) => (
              <tr key={guest.id}>
                <td>{guest.name}</td>
                <td>{guest.answered ? "ist da" : "fehlt noch"}</td>
                <td className="tr-actions">
                  <button type="button" onClick={() => void copy(`t${guest.id}`, fill(guest))}>
                    {copied === `t${guest.id}` ? "Kopiert" : "Text mit Link kopieren"}
                  </button>
                  <button type="button" onClick={() => void copy(`l${guest.id}`, gastLink(guest))}>
                    {copied === `l${guest.id}` ? "Kopiert" : "Nur Link"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
