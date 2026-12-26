"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { GastZeile } from "@/lib/treffen-store";
import "./treffen.css";
import "./schilder.css";

const PRO_SEITE = 10;

/** Name tags to print, ten to a page of A4. The code on each opens the question for whoever scans it. */
export function Schilder({ name, guests }: { name: string; guests: Pick<GastZeile, "id" | "name" | "welt" | "tag">[] }) {
  const [codes, setCodes] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    void Promise.all(guests.map(async ({ id, tag }) => [id, await QRCode.toDataURL(`${location.origin}/b/${tag}`, { margin: 0, width: 420, errorCorrectionLevel: "M", color: { dark: "#1f2430", light: "#ffffff" } })] as const)).then((list) => setCodes(new Map(list)));
  }, [guests]);
  const pages = Array.from({ length: Math.ceil(guests.length / PRO_SEITE) }, (_, i) => guests.slice(i * PRO_SEITE, (i + 1) * PRO_SEITE));
  return (
    <main className="sch">
      <header className="tr sch-leiste">
        <h1>Namensschilder</h1>
        <p>
          {guests.length} Schilder auf {pages.length} {pages.length === 1 ? "Seite" : "Seiten"}. Im Druckfenster „Tatsächliche Größe“ oder 100 % wählen, ohne Kopf- und Fußzeilen.
        </p>
        <button type="button" className="tr-go" disabled={codes.size < guests.length || !guests.length} onClick={() => window.print()}>
          Drucken
        </button>
      </header>
      {pages.map((page, i) => (
        <section key={i} className="sch-seite">
          {page.map((guest) => {
            const [first = "", ...rest] = guest.name.trim().split(/\s+/);
            return (
              <article key={guest.id}>
                <div>
                  <p className="sch-anlass">{name}</p>
                  <h2 style={{ fontSize: `${Math.min(8.6, 74 / Math.max(first.length, 1))}mm` }}>{first}</h2>
                  <p className="sch-nach">{rest.join(" ")}</p>
                  {guest.welt && <p className="sch-welt">{guest.welt}</p>}
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element -- drawn in this browser, nothing to optimise */}
                <figure>{codes.has(guest.id) && <img src={codes.get(guest.id)} alt="" />}<figcaption>Scann mich</figcaption></figure>
              </article>
            );
          })}
        </section>
      ))}
    </main>
  );
}
