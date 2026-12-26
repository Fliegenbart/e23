"use client";
import { useState } from "react";
import { GUEST_MAX } from "./grenzen";
import type { GastZeile, Treffen } from "@/lib/treffen-store";
import type { Hilfe } from "./hilfe";

export function Gaeste({ guests, hilfe }: { event: Treffen; guests: GastZeile[]; hilfe: Hilfe }) {
  const { busy, run, send } = hilfe;
  const [names, setNames] = useState("");
  const list = names
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const worlds = [...new Set(guests.map((guest) => guest.welt).filter(Boolean))].sort((a, b) => a.localeCompare(b, "de"));
  return (
    <>
      <section>
        <h2>{guests.length ? "Weitere Gäste hinzufügen" : "Wer kommt?"}</h2>
        <form
          className="tr-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (!list.length) return;
            void run(async () => {
              const { added = 0 } = await send({ names: list });
              setNames("");
              return added === list.length ? `${added} ${added === 1 ? "Gast" : "Gäste"} hinzugefügt.` : `${added} von ${list.length} hinzugefügt. Mehr als ${GUEST_MAX} Gäste passen nicht.`;
            });
          }}
        >
          <label htmlFor="tr-names">Ein Name pro Zeile, oder zwei Spalten aus einer Tabelle hineinkopieren. In der zweiten Spalte steht, woher jemand kommt: Firma, Abteilung, Branche oder Ort.</label>
          <textarea id="tr-names" value={names} onChange={(e) => setNames(e.target.value)} rows={6} placeholder={"Clara Öztürk; Logistik\nJonas Beispiel; Musik"} />
          <p className="tr-quiet">Die Herkunft lohnt sich: Zwirn bringt bevorzugt Menschen aus verschiedenen Ecken zusammen, und der Bildschirm färbt danach.</p>
          <button className="tr-go" disabled={busy || !list.length}>
            {list.length > 1 ? `${list.length} Gäste hinzufügen` : "Hinzufügen"}
          </button>
        </form>
      </section>
      {guests.length > 0 && (
        <section>
          <h2>{guests.length} auf der Liste</h2>
          <datalist id="tr-welten">
            {worlds.map((world) => (
              <option key={world} value={world} />
            ))}
          </datalist>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Kommt aus</th>
                <th>
                  <span className="tr-nur-vorlesen">Entfernen</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {guests.map((guest) => (
                <tr key={guest.id}>
                  <td>{guest.name}</td>
                  <td>
                    <input
                      className="tr-welt"
                      list="tr-welten"
                      defaultValue={guest.welt}
                      maxLength={40}
                      aria-label={`${guest.name} kommt aus`}
                      onBlur={(e) => {
                        const welt = e.target.value.trim();
                        if (welt !== guest.welt) void run(async () => void (await send({ guest: guest.id, welt })), true);
                      }}
                    />
                  </td>
                  <td className="tr-actions">
                    <button
                      type="button"
                      className="tr-danger"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`${guest.name} mit allen Angaben und Begegnungen entfernen?`)) void run(async () => void (await send({ removeGuest: guest.id })));
                      }}
                    >
                      Entfernen
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
