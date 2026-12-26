"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { KREIS_BIS } from "@/lib/treffen-fragen";
import type { GastZeile, Treffen } from "@/lib/treffen-store";
import { gastLink, type Hilfe } from "./hilfe";

/** Names are found without caring about case or accents. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function Abend({ event, guests, released, host, hilfe }: { event: Treffen; guests: GastZeile[]; released: number; host: string; hilfe: Hilfe }) {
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
                <input type="checkbox" checked={guest.checked_in} disabled={busy} onChange={(e) => void run(async () => void (await send({ guest: guest.id, da: e.target.checked })))} />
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
