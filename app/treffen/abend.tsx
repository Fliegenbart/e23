"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { KREIS_BIS } from "@/lib/treffen-fragen";
import type { GastZeile, Treffen } from "@/lib/treffen-store";
import type { VorstellListe } from "@/lib/treffen-vorstellen";
import { gastLink, type Hilfe } from "./hilfe";

/** Names are found without caring about case or accents. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function Abend({ event, guests, released, vorstellen, host, hilfe }: { event: Treffen; guests: GastZeile[]; released: number; vorstellen: VorstellListe; host: string; hilfe: Hilfe }) {
  const { busy, run, send } = hilfe;
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [phone, setPhone] = useState<{ guest: GastZeile; code: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const root = host ? `/v/${host}` : "/treffen";
  const shown = guests.filter((guest) => plain(guest.name).includes(plain(query.trim())));

  // Several people may stand at the door with this list.
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 10_000);
    return () => clearInterval(timer);
  }, [router]);
  useEffect(() => {
    if (phone) dialog.current?.showModal();
  }, [phone]);

  // What a tick changes is taken from the data: by the time a change is sent, React has set the box back.
  return (
    <>
      <section>
        <h2>Vorbereiten</h2>
        <ul className="tr-bereit">
          <li>
            <a href={host ? `${root}/schilder` : `${root}/schilder?event=${event.id}`} target="_blank">
              Namensschilder drucken
            </a>
            <p>Zehn auf einer Seite A4, 90 × 54 Millimeter, jedes mit eigenem Code. Passt in Steckhüllen dieser Größe.</p>
          </li>
          <li>
            <a href={host ? `${root}/bildschirm` : `${root}/globus?event=${event.id}`} target="_blank">
              Großen Bildschirm öffnen
            </a>
            <p>Zeigt {released} Begegnungen und hakt ab, wer sich getroffen hat. Bis {KREIS_BIS} Gäste als Kreis, darüber als Globus.</p>
          </li>
          {!host && !process.env.ZWIRN_PRODUCT && (
            <li>
              <a href={`/fotobox/checkin?event=${event.id}`}>Fotobox als Check-in</a>
              <p>Druckt die Schilder einzeln am Eingang, mit Foto.</p>
            </li>
          )}
        </ul>
      </section>
      {vorstellen.length > 0 && (
        <section>
          <h2>Persönlich vorstellen</h2>
          <p>Bringt diese Gäste im Lauf des Abends zusammen. Der Satz ist nur ein Anfang: Lest ihn vorher einmal und sagt ihn, wie ihr redet.</p>
          {vorstellen.map(({ gastgeber, paare }) => (
            <div key={gastgeber} className="tr-vorstellen">
              <h3>{gastgeber}</h3>
              {!paare.length && <p className="tr-quiet">Noch niemand. Hier erscheinen Begegnungen, die ihr freigegeben habt und bei denen ein Anlass steht.</p>}
              <ul className="tr-tuer">
                {paare.map(({ id, namen, da, satz, vorgestellt, gesprochen }) => {
                  const missing = namen.filter((_, i) => !da[i]);
                  const state = gesprochen ? "Haben sich schon gefunden" : vorgestellt || !missing.length ? "" : missing.length === 2 ? "Beide sind noch nicht da" : `${missing[0]} ist noch nicht da`;
                  return (
                    <li key={id}>
                      <label className="tr-check">
                        <input type="checkbox" checked={vorgestellt || gesprochen} disabled={busy || gesprochen} onChange={() => void run(async () => void (await send({ link: id, vorgestellt: !vorgestellt })))} />
                        <span>
                          <b>{namen.join(" und ")}</b>
                          {!vorgestellt && !gesprochen && <q>{satz}</q>}
                          {state && <small>{state}</small>}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      )}
      <section>
        <h2>
          {event.checked_in} von {guests.length} angekommen
        </h2>
        <p>Hakt ab, wer da ist; auf dem Bildschirm leuchtet der Name dann auf. Wer seinen Link auf dem Handy nicht geöffnet hat, scannt ihn hier.</p>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name suchen" aria-label="Name suchen" />
        <ul className="tr-tuer">
          {shown.map((guest) => (
            <li key={guest.id}>
              <label className="tr-check">
                <input type="checkbox" checked={guest.checked_in} disabled={busy} onChange={() => void run(async () => void (await send({ guest: guest.id, da: !guest.checked_in })))} />
                <span>
                  {guest.name}
                  {guest.welt && <small>{guest.welt}</small>}
                </span>
              </label>
              <button type="button" onClick={() => void QRCode.toDataURL(gastLink(guest), { margin: 1, width: 640 }).then((code) => setPhone({ guest, code }))}>
                Handy verbinden
              </button>
            </li>
          ))}
        </ul>
        {!shown.length && <p>Niemand auf der Liste heißt so. {query && <a href="#gaeste">Gast nachtragen</a>}</p>}
      </section>
      <dialog ref={dialog} className="tr-dialog" aria-label="Handy verbinden" onClose={() => setPhone(null)}>
        {phone && (
          <>
            <h2>{phone.guest.name}</h2>
            {/* eslint-disable-next-line @next/next/no-img-element -- drawn in this browser, nothing to optimise */}
            <img src={phone.code} alt={`Code mit dem persönlichen Link von ${phone.guest.name}`} />
            <p>Mit der Handykamera scannen. Danach weiß das Handy, wem es gehört.</p>
            <button type="button" className="tr-go" onClick={() => dialog.current?.close()}>
              Fertig
            </button>
          </>
        )}
      </dialog>
    </>
  );
}
