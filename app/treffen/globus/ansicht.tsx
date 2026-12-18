"use client";
import { useMemo, useState } from "react";
import { auswahl } from "@/lib/feier-fragen";
import { alsKreis, einstiege, farbe, KREIS_BIS, type Welt } from "@/lib/treffen-fragen";
import { KreisScreen } from "@/app/weihnachtsfeier/kreis/kreis";
import { demo } from "./demo";
import { Globus } from "./globus";
import { Rahmen } from "./rahmen";
import "./globus.css";
import "./hell.css";

type Form = "kreis" | "globus";

/**
 * The big screen. Up to KREIS_BIS guests everyone fits round a circle and
 * can read every name; above that the globe carries them. The switch
 * overrides that, and the example brings its own guests for each. Both
 * pictures stand in the same frame (rahmen.tsx): same words, same places.
 */
export function Ansicht({ event, welt, wanted, zugang = "" }: { event: string; welt: Welt | null; wanted: Form | ""; /** The event's own link, when the hosts opened the screen with it instead of the site session. */ zugang?: string }) {
  const key = zugang ? `&key=${zugang}` : "";
  const [form, setForm] = useState<Form>(wanted || (!welt || welt.guests.length > KREIS_BIS ? "globus" : "kreis"));
  // The example shows each picture at the size it is made for.
  const shown = useMemo(() => welt ?? demo(form === "kreis" ? 60 : 400), [welt, form]);
  const kreis = useMemo(() => alsKreis(shown), [shown]);
  const choose = (next: Form) => {
    setForm(next);
    const url = new URL(location.href);
    url.searchParams.set("ansicht", next);
    history.replaceState(null, "", url);
  };
  return (
    <>
      {form === "kreis" ? (
        <KreisScreen
          key={`kreis-${shown.guests.length}`}
          initial={kreis}
          feed={event ? `/api/treffen/globus?event=${event}&form=kreis${key}` : ""}
          login={zugang ? `/v/${zugang}` : "/?next=treffen/globus"}
          legend={false}
          ticking={false}
          pool={(id) => auswahl(einstiege, id)}
          bright
          tint={farbe}
          wake
          worlds
          rahmen={(bild, stand) => (
            <Rahmen name={shown.name} {...stand}>
              {bild}
            </Rahmen>
          )}
        />
      ) : (
        <Globus key={`globus-${shown.guests.length}`} event={event} feed={event ? `/api/treffen/globus?event=${event}${key}` : ""} initial={shown} />
      )}
      <nav className="gl-switch" data-form={form} aria-label="Ansicht">
        {(["kreis", "globus"] as const).map((entry) => (
          <button key={entry} type="button" aria-pressed={form === entry} onClick={() => choose(entry)}>
            {entry === "kreis" ? "Kreis" : "Globus"}
          </button>
        ))}
      </nav>
    </>
  );
}
