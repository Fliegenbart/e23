"use client";
import { useEffect, useState } from "react";
import { ANTWORT_MAX, bogen, type Antwort, type BogenKey } from "@/lib/treffen-fragen";
import type { KiModus } from "@/lib/treffen-store";
import "../../treffen/treffen.css";

/** Where this phone remembers whose it is, so a scanned name tag knows who asks. */
export const GAST_KEY = "e23-treffen-gast";

type Draft = Record<BogenKey, { text: string; share: boolean }>;

export function Bogen(props: { token: string; name: string; event: string; answers: Antwort[]; profile: string; consented: boolean; ki: KiModus }) {
  const first = props.name.trim().split(/\s+/)[0] ?? props.name;
  const [draft, setDraft] = useState<Draft>(
    () =>
      Object.fromEntries(
        bogen.map(({ key }) => {
          const saved = props.answers.find((entry) => entry.key === key);
          return [key, { text: saved?.text ?? "", share: saved?.share ?? false }];
        }),
      ) as Draft,
  );
  const [profile, setProfile] = useState(props.profile);
  const [state, setState] = useState<"idle" | "busy" | "saved" | "cleared" | "error">("idle");
  const [consented, setConsented] = useState(props.consented);

  // Opening the personal link makes this the guest's phone for the evening.
  useEffect(() => {
    try {
      localStorage.setItem(GAST_KEY, props.token);
    } catch {
      // Private windows: scanning will ask for the link again.
    }
  }, [props.token]);

  const call = async (method: "POST" | "DELETE", body: unknown) => {
    setState("busy");
    try {
      const response = await fetch("/api/treffen/gast", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error();
      return true;
    } catch {
      setState("error");
      return false;
    }
  };
  const save = async () => {
    const answers = bogen.map(({ key }) => ({ key, text: draft[key].text.trim(), share: draft[key].share }));
    if (await call("POST", { token: props.token, answers, profile: profile.trim() })) {
      setConsented(true);
      setState("saved");
    }
  };
  const clear = async () => {
    if (!confirm("Alle deine Antworten löschen?")) return;
    if (await call("DELETE", { token: props.token })) {
      setDraft(Object.fromEntries(bogen.map(({ key }) => [key, { text: "", share: false }])) as Draft);
      setProfile("");
      setConsented(false);
      setState("cleared");
    }
  };

  return (
    <main className="tr tr-guest">
      <header>
        <p className="tr-mark">
          E23<span>.</span>
        </p>
        <h1>Hallo {first}.</h1>
        <p>
          Bei <b>{props.event}</b> bekommst du ein Namensschild mit einem Code. Wer dein Schild scannt, bekommt eine Frage für das Gespräch mit dir. Wenn du die Schilder anderer scannst, bekommst du eine für sie.
        </p>
        {props.ki !== "aus" && <p>Wenn du magst, erzähl uns vorher ein wenig von dir: Daraus entstehen Vorschläge, mit wem sich ein Gespräch lohnen könnte, und bessere Fragen. Alles hier ist freiwillig; ohne Fragebogen bist du genauso dabei.</p>}
      </header>

      {props.ki === "aus" ? (
        <section className="tr-promise">
          <h2>Was über dich gespeichert ist</h2>
          <ul>
            <li>Dein Name, sonst nichts. Für diese Veranstaltung gibt es keinen Fragebogen und keine künstliche Intelligenz.</li>
            <li>Die Fragen kommen aus einer festen Liste. Wer mit wem ins Gespräch kommen könnte, schlagen die Gastgeber vor oder das Los.</li>
            <li>Auf der Veranstaltung zeigt ein Bildschirm deinen Namen und mit wem ein Gespräch möglich wäre oder stattgefunden hat.</li>
            <li>24 Stunden nach der Veranstaltung wird alles automatisch gelöscht.</li>
          </ul>
        </section>
      ) : (
      <>

      <section className="tr-promise">
        <h2>Was mit deinen Antworten passiert</h2>
        <ul>
          <li>Niemand sieht deine Antworten: kein Gast, keine Gästeliste, auch die Gastgeber nicht.</li>
          <li>
            Nur was du mit <b>„Darf ein Gesprächseinstieg sein“</b> freigibst, darf in eine Frage einfließen, die ein anderer Gast über dich bekommt.
          </li>
          <li>Alle deine Antworten helfen bei der Auswahl, mit wem ein Gespräch für dich vielversprechend wäre. Vorgeschlagen wird nur, wer; nicht, warum.</li>
          <li>
            {props.ki === "lokal"
              ? "Gelesen werden die Antworten von einer künstlichen Intelligenz auf einem eigenen Rechner von E23, ohne deinen Namen. Sie gehen an keinen KI-Dienst und werden für kein Training verwendet."
              : "Gelesen werden die Antworten von einer künstlichen Intelligenz, ohne deinen Namen: vorab auf einem eigenen Rechner von E23, beim Scannen eines Schilds von einem KI-Dienst in den USA (Anthropic). Sie werden für kein Training verwendet."}
          </li>
          <li>Auf der Veranstaltung zeigt ein Bildschirm deinen Namen und mit wem ein Gespräch möglich wäre oder stattgefunden hat. Deine Antworten stehen dort nicht.</li>
          <li>Du kannst hier jederzeit alles löschen. 24 Stunden nach der Veranstaltung wird alles automatisch gelöscht: Name, Antworten und Begegnungen.</li>
        </ul>
      </section>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {bogen.map(({ key, frage, hilfe }) => (
          <fieldset key={key}>
            <label htmlFor={`tr-${key}`}>{frage}</label>
            {hilfe && <p className="tr-quiet">{hilfe}</p>}
            <textarea
              id={`tr-${key}`}
              rows={3}
              maxLength={ANTWORT_MAX}
              value={draft[key].text}
              onChange={(e) => setDraft((d) => ({ ...d, [key]: { ...d[key], text: e.target.value } }))}
            />
            <label className="tr-check">
              <input type="checkbox" checked={draft[key].share} onChange={(e) => setDraft((d) => ({ ...d, [key]: { ...d[key], share: e.target.checked } }))} />
              <span>Darf ein Gesprächseinstieg sein</span>
            </label>
          </fieldset>
        ))}
        <fieldset>
          <label htmlFor="tr-profile">Dein LinkedIn-Profil oder deine Webseite</label>
          <p className="tr-quiet">Freiwillig. Wird gespeichert, aber bisher nicht ausgewertet und nie automatisch abgerufen.</p>
          <input id="tr-profile" type="url" inputMode="url" maxLength={300} placeholder="https://" value={profile} onChange={(e) => setProfile(e.target.value)} />
        </fieldset>
        <button className="tr-go" disabled={state === "busy"}>
          {consented ? "Änderungen speichern" : "Speichern und einverstanden"}
        </button>
        <p className="tr-status" role="status">
          {state === "saved" && "Gespeichert. Du kannst diese Seite jederzeit wieder öffnen."}
          {state === "cleared" && "Alles gelöscht."}
          {state === "error" && "Das hat nicht geklappt. Bitte versuch es noch einmal."}
        </p>
        {consented && (
          <button type="button" className="tr-plain" onClick={() => void clear()} disabled={state === "busy"}>
            Alle meine Antworten löschen
          </button>
        )}
      </form>
      </>
      )}

      <footer>
        <p>Am Abend: Öffne diese Seite einmal auf dem Handy, das du dabeihast. Danach erkennt es dich, wenn du ein Namensschild scannst.</p>
        <p>
          <a href="/treffen/datenschutz">Datenschutzhinweise</a>
        </p>
      </footer>
    </main>
  );
}
