"use client";
import { useEffect, useRef, useState } from "react";
import { ANTWORT_MAX, bogen, einstiege, knapp, type Antwort, type BogenKey } from "@/lib/treffen-fragen";
import type { KiModus, Vorschlag } from "@/lib/treffen-store";
import "../../treffen/treffen.css";

/** Where this phone remembers whose it is, so a scanned name tag knows who asks. */
export const GAST_KEY = "e23-treffen-gast";

type Draft = Record<BogenKey, { text: string; share: boolean }>;

export function Bogen(props: { token: string; name: string; event: string; answers: Antwort[]; consented: boolean; ki: KiModus; offers: Vorschlag[] }) {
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
  const [state, setState] = useState<"idle" | "busy" | "saved" | "cleared" | "error">("idle");
  const [consented, setConsented] = useState(props.consented);
  const [offers, setOffers] = useState(props.offers);
  /** What comes back after saving: "wartet" while it is being written. */
  const [probe, setProbe] = useState<null | "wartet" | { question: string; eigen: boolean }>(null);
  const run = useRef(0);
  const probeRef = useRef<HTMLElement>(null);
  // It appears below the button, on a phone often below the edge.
  useEffect(() => {
    // Braces on purpose: newer browsers return a promise here, which React would take for a clean-up.
    probeRef.current?.scrollIntoView({ block: "nearest" });
  }, [probe]);
  const decline = async (offer: Vorschlag) => {
    if (!confirm(`Den Vorschlag „${offer.name}“ von deiner Liste nehmen? Er verschwindet auch bei ${offer.name.split(" ")[0]} und vom Bildschirm.`)) return;
    const response = await fetch("/api/treffen/gast", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: props.token, decline: offer.id }) }).catch(() => null);
    if (response?.ok) setOffers((list) => list.filter((entry) => entry.id !== offer.id));
  };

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
    const mine = ++run.current;
    setProbe(null);
    if (await call("POST", { token: props.token, answers })) {
      setConsented(true);
      setState("saved");
      await zeige(mine, answers);
    }
  };
  /** Something in return right away: a question others might ask, or what happens when nothing is released. */
  const zeige = async (mine: number, answers: Antwort[]) => {
    const written = answers.filter((entry) => entry.text);
    if (!written.length) return;
    if (!written.some((entry) => entry.share)) return setProbe({ question: einstiege[0]!, eigen: false });
    if (props.ki !== "extern") return;
    setProbe("wartet");
    const response = await fetch("/api/treffen/kostprobe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: props.token }) }).catch(() => null);
    const { question } = response?.ok ? ((await response.json().catch(() => ({}))) as { question?: string | null }) : {};
    // Saved again or deleted in the meantime: this one is out of date.
    if (mine === run.current) setProbe(question ? { question, eigen: true } : null);
  };
  const clear = async () => {
    if (!confirm("Alle deine Antworten löschen?")) return;
    run.current++;
    if (await call("DELETE", { token: props.token })) {
      setProbe(null);
      setDraft(Object.fromEntries(bogen.map(({ key }) => [key, { text: "", share: false }])) as Draft);
      setConsented(false);
      setState("cleared");
    }
  };

  return (
    <main className="tr tr-guest">
      <header>
        <p className="tr-mark">
          Zwirn<span>.</span>
        </p>
        <h1>Hallo {first}.</h1>
        <p>
          Bei <b>{props.event}</b> bekommst du ein Namensschild mit einem Code. Wer ihn scannt, bekommt eine Frage für das Gespräch mit dir. Und umgekehrt.
        </p>
        {props.ki !== "aus" && <p>Damit die Frage zu dir passt, haben wir vier Sätze für dich angefangen. Schreib sie weiter, wie es dir gerade einfällt. Das ist freiwillig; ohne die Sätze bist du genauso dabei.</p>}
      </header>

      {offers.length > 0 && (
        <section className="tr-offers">
          <h2>Mit wem sich ein Gespräch lohnen könnte</h2>
          <p className="tr-quiet">Angebote, keine Aufgaben. Du entscheidest, wen du ansprichst, und kannst jeden Vorschlag streichen.</p>
          <ul>
            {offers.map((offer) => (
              <li key={offer.id} className={offer.done ? "is-done" : ""}>
                <div>
                  <b>{offer.name}</b>
                  {offer.welt && <span> · {offer.welt}</span>}
                  {(offer.anlass || offer.hint) && <p>{offer.anlass || offer.hint}</p>}
                  {offer.done && <p className="tr-quiet">Ihr habt euch getroffen.</p>}
                </div>
                {!offer.done && (
                  <button type="button" className="tr-plain" onClick={() => void decline(offer)}>
                    Streichen
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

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
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="tr-quiet">Ein Satz genügt, und lass aus, was dir nicht liegt. Im Wortlaut liest das kein Mensch außer dir.</p>
        {bogen.map(({ key, anfang, hilfe, nachfrage }) => (
          <fieldset key={key}>
            <label htmlFor={`tr-${key}`}>{anfang}</label>
            <textarea
              id={`tr-${key}`}
              rows={2}
              maxLength={ANTWORT_MAX}
              aria-describedby={`tr-${key}-hilfe`}
              value={draft[key].text}
              onChange={(e) => setDraft((d) => ({ ...d, [key]: { ...d[key], text: e.target.value } }))}
            />
            <p id={`tr-${key}-hilfe`} className="tr-quiet">
              {knapp(draft[key].text) ? nachfrage : hilfe}
            </p>
            <label className="tr-check">
              <input type="checkbox" checked={draft[key].share} onChange={(e) => setDraft((d) => ({ ...d, [key]: { ...d[key], share: e.target.checked } }))} />
              <span>Darauf darf man mich ansprechen</span>
            </label>
          </fieldset>
        ))}
        <section className="tr-promise">
          <h2>Was mit deinen Antworten passiert</h2>
          <ul>
            <li>Deine Antworten im Wortlaut sieht niemand: kein Gast, auch die Gastgeber nicht.</li>
            <li>
              Nur was du mit <b>„Darauf darf man mich ansprechen“</b> freigibst, darf in eine Frage einfließen, die ein anderer Gast über dich bekommt, und als Anlass genannt werden, etwa „Beide: Langlauf“. Die Gastgeber lesen diese Fragen und Anlässe vorher gegen.
            </li>
            <li>Alles andere hilft nur bei der Auswahl, mit wem ein Gespräch für dich vielversprechend wäre. Dann wird vorgeschlagen, wer; nicht, warum.</li>
            <li>
              {props.ki === "lokal"
                ? "Gelesen werden die Antworten von einer künstlichen Intelligenz auf einem eigenen Rechner des Betreibers, ohne deinen Namen. Sie gehen an keinen KI-Dienst und werden für kein Training verwendet. Wer zu wem passt, entscheiden feste Regeln."
                : "Gelesen werden die Antworten von einer künstlichen Intelligenz, ohne deinen Namen: von Claude, einem KI-Dienst des Anbieters Anthropic in den USA. Er schlägt vor, wer sich etwas zu sagen hätte, und schreibt die Fragen. Für ein Training werden die Antworten nicht verwendet."}
            </li>
            <li>Auf der Veranstaltung zeigt ein Bildschirm deinen Namen und mit wem ein Gespräch möglich wäre oder stattgefunden hat. Zu einem Vorschlag können dort auch der Anlass und die Frage stehen, also nur, was du freigegeben hast.</li>
            <li>Du kannst hier jederzeit alles löschen. 24 Stunden nach der Veranstaltung wird alles automatisch gelöscht: Name, Antworten und Begegnungen.</li>
          </ul>
        </section>
        <button className="tr-go" disabled={state === "busy"}>
          {consented ? "Änderungen speichern" : "Speichern und einverstanden"}
        </button>
        <p className="tr-status" role="status">
          {state === "saved" && "Gespeichert. Du kannst diese Seite jederzeit wieder öffnen."}
          {state === "cleared" && "Alles gelöscht."}
          {state === "error" && "Das hat nicht geklappt. Bitte versuch es noch einmal."}
        </p>
        {probe && (
          <section className="tr-probe" role="status" ref={probeRef}>
            {probe === "wartet" ? (
              <p>Einen Moment, wir schauen, was daraus werden könnte …</p>
            ) : (
              <>
                <h2>{probe.eigen ? "So könnte dich jemand ansprechen" : "So klingt es ohne Freigabe"}</h2>
                <blockquote>{probe.question}</blockquote>
                <p className="tr-quiet">
                  {probe.eigen
                    ? "Nur eine Kostprobe: Auf der Veranstaltung hängt die Frage auch davon ab, wer vor dir steht. Passt sie noch nicht? Schreib einen Satz um und speichere noch einmal."
                    : "Du hast keinen Satz freigegeben, deshalb bleibt es bei allgemeineren Fragen wie dieser. Das ist völlig in Ordnung. Persönlicher wird es, wenn du bei einem Satz „Darauf darf man mich ansprechen“ ankreuzt."}
                </p>
              </>
            )}
          </section>
        )}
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
