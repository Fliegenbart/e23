"use client";
import { fadenText, type Faden } from "@/lib/treffen-faden";
import type { Rueckblick, Treffen } from "@/lib/treffen-store";
import type { Hilfe } from "./hilfe";

export function Rueckschau({ event, daten, hilfe }: { event: Treffen; daten: Rueckblick; hilfe: Hilfe }) {
  const { vorgeschlagen, passiert, spontan, beteiligt, faeden } = daten;
  if (!event.scans)
    return (
      <section>
        <h2>Noch keine Gespräche</h2>
        <p>Sobald Gäste ihre Schilder scannen, seht ihr hier, was daraus wird: wie viele Begegnungen zustande kamen und welche Art von Verbindung die besten Gespräche ergab.</p>
      </section>
    );
  // What nobody suggested goes last; it is there to compare with.
  const reihen = [...faeden].sort((x, y) => Number(y.kind in fadenText) - Number(x.kind in fadenText));
  const rated = faeden.reduce((sum, row) => sum + row.gut + row.mittel + row.schlecht, 0);
  const good = faeden.reduce((sum, row) => sum + row.gut, 0);
  const name = (kind: string) => fadenText[kind as Faden]?.name ?? "Spontan, von Hand oder ausgelost";
  const saetze = [`${passiert} von ${vorgeschlagen} vorgeschlagenen Begegnungen haben stattgefunden.`, ...(spontan ? [spontan === 1 ? "Eine weitere hat sich von selbst ergeben." : `${spontan} weitere haben sich von selbst ergeben.`] : []), `${beteiligt} von ${event.guests} Gästen haben gescannt oder wurden gescannt.`, ...(rated ? [`${good} von ${rated} bewerteten Fragen haben das Gespräch getragen.`] : [])];
  const text = [event.name, event.day, "", ...saetze, "", ...reihen.map((row) => `${name(row.kind)}: ${row.gut} haben getragen, ${row.mittel} gingen so, ${row.schlecht} passten nicht`)].join("\n");
  return (
    <section>
      <h2>Was daraus geworden ist</h2>
      <ul className="tr-bilanz">
        {saetze.map((satz) => (
          <li key={satz}>{satz}</li>
        ))}
      </ul>
      {rated > 0 && (
        <table className="tr-zahlen">
          <caption>Wie die Gäste ihre Fragen bewertet haben, nach dem stärksten Faden der Verbindung</caption>
          <thead>
            <tr>
              <th scope="col">Faden</th>
              <th scope="col">Hat getragen</th>
              <th scope="col">Ging so</th>
              <th scope="col">Passte nicht</th>
            </tr>
          </thead>
          <tbody>
            {reihen.map((row) => (
              <tr key={row.kind}>
                <th scope="row">{name(row.kind)}</th>
                <td>{row.gut}</td>
                <td>{row.mittel}</td>
                <td>{row.schlecht}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="tr-links">
        <button type="button" onClick={() => void hilfe.copy("bilanz", text)}>
          {hilfe.copied === "bilanz" ? "Kopiert" : "Zahlen kopieren"}
        </button>
        <span className="tr-quiet">Hebt sie auf, wenn ihr sie braucht: Mit der Veranstaltung werden auch sie gelöscht. Über einzelne Gäste sagen sie nichts.</span>
      </p>
    </section>
  );
}
