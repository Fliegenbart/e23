"use client";
import { useEffect, useRef, useState } from "react";
import { ANTWORT_MAX, bogen, einstiege, knapp, type Antwort, type BogenKey } from "@/lib/treffen-fragen";
import { KARTE_MAX, TAKTE, THEMEN, karteLeer, leereKarte, thema, type Karte, type ThemaId } from "@/lib/treffen-karte";
import type { KiModus, Vorschlag } from "@/lib/treffen-store";
import { FADEN_FARBE, Garn } from "../../treffen/zwirn";
import "../../treffen/treffen.css";

/** Where this phone remembers whose it is, so a scanned name tag knows who asks. */
export const GAST_KEY = "e23-treffen-gast";

/** da: stored earlier and not shown again; the guest keeps it, writes a new one, or deletes it. */
type Draft = Record<BogenKey, { text: string; share: boolean; da: boolean }>;
type Schritt = "start" | "kann" | "neugierig" | "saetze" | "takt" | "abend";

const farben = Object.values(FADEN_FARBE);
const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** The board, once for each of its two questions. What was picked for the other one is not offered again. */
function Brett({ gewaehlt, vergeben, onChange }: { gewaehlt: ThemaId[]; vergeben: ThemaId[]; onChange: (ids: ThemaId[]) => void }) {
  const full = gewaehlt.length >= KARTE_MAX;
  return (
    <>
      <div className="tr-brett">
        {THEMEN.filter(({ id }) => !vergeben.includes(id)).map(({ id, name }) => {
          const on = gewaehlt.includes(id);
          return (
            <button key={id} type="button" aria-pressed={on} disabled={full && !on} onClick={() => onChange(on ? gewaehlt.filter((entry) => entry !== id) : [...gewaehlt, id])}>
              {name}
            </button>
          );
        })}
      </div>
      <p className="tr-quiet" role="status">
        {full ? "Sechs sind genug. Tipp eines ab, wenn dir ein anderes lieber ist." : gewaehlt.length ? `${gewaehlt.length} gewählt` : "Noch nichts gewählt"}
      </p>
    </>
  );
}

export function Bogen(props: { token: string; name: string; event: string; saetze: Pick<Antwort, "key" | "share">[]; karte: Karte; /** Said earlier how they like to talk. */ takt: boolean; consented: boolean; ki: KiModus; offers: Vorschlag[] }) {
  const lokal = props.ki === "lokal";
  const schritte: Schritt[] = ["kann", "neugierig", ...(lokal ? (["saetze"] as const) : []), "takt"];
  const [draft, setDraft] = useState<Draft>(
    () =>
      Object.fromEntries(
        bogen.map(({ key }) => {
          const saved = props.saetze.find((entry) => entry.key === key);
          return [key, { text: "", share: saved?.share ?? false, da: Boolean(saved) }];
        }),
      ) as Draft,
  );
  const [card, setCard] = useState<Karte>(props.karte);
  const [taktDa, setTaktDa] = useState(props.takt);
  /** Whether anything is stored, and what: "back" without saving returns to this. */
  const [stored, setStored] = useState(props.consented ? { draft, card, taktDa } : null);
  const [step, setStep] = useState<Schritt>(props.consented ? "abend" : "start");
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [cleared, setCleared] = useState(false);
  const [offers, setOffers] = useState(props.offers);
  const [stuck, setStuck] = useState(false);
  /** What comes back after saving: "wartet" while it is being written. */
  const [echo, setEcho] = useState<null | "wartet" | { question: string; eigen: boolean; resonanz: string[] }>(null);
  const run = useRef(0);
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // Opening the personal link makes this the guest's phone for the evening.
  useEffect(() => {
    try {
      localStorage.setItem(GAST_KEY, props.token);
    } catch {
      // Private windows: scanning will ask for the link again.
    }
  }, [props.token]);
  // Every step starts at its top, and a screen reader hears which one it is.
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo({ top: 0 });
    title.current?.focus({ preventScroll: true });
  }, [step]);

  const go = (to: Schritt) => {
    moved.current = true;
    setState("idle");
    setStep(to);
  };
  const at = schritte.indexOf(step);
  const written = bogen.map(({ key }) => ({ key, text: draft[key].text.trim(), share: draft[key].share })).filter((entry) => entry.text);
  const kept = bogen.filter(({ key }) => draft[key].da).map(({ key }) => ({ key, share: draft[key].share }));
  const saetze = [...written, ...kept];
  const empty = karteLeer(card) && !saetze.length && !taktDa;
  const setze = (key: BogenKey, change: Partial<Draft[BogenKey]>) => setDraft((d) => ({ ...d, [key]: { ...d[key], ...change } }));

  const call = async (path: string, method: "POST" | "DELETE" | "PATCH", body: unknown) => {
    const response = await fetch(`/api/treffen/${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    return response?.ok ? response : null;
  };
  const save = async () => {
    setState("busy");
    const mine = ++run.current;
    const saved = await call("gast", "POST", { token: props.token, answers: written, karte: card, behalten: { saetze: kept, takt: taktDa } });
    if (!saved) return setState("error");
    const { offers: now } = (await saved.json().catch(() => ({}))) as { offers?: Vorschlag[] };
    if (now) setOffers(now);
    setStored({ draft, card, taktDa });
    setCleared(false);
    setEcho("wartet");
    go("abend");
    const response = await call("kostprobe", "POST", { token: props.token });
    const back = response ? ((await response.json().catch(() => ({}))) as { question?: string | null; resonanz?: string[] }) : {};
    // Saved again or deleted in the meantime: this one is out of date.
    if (mine === run.current) setEcho({ question: back.question || einstiege[0]!, eigen: Boolean(back.question), resonanz: back.resonanz ?? [] });
  };
  const clear = async () => {
    if (!confirm("Alles löschen, was du hier angegeben hast? Auch deine Vorschläge verschwinden.")) return;
    run.current++;
    setState("busy");
    if (!(await call("gast", "DELETE", { token: props.token }))) return setState("error");
    setEcho(null);
    setOffers([]);
    setStored(null);
    setTaktDa(false);
    setCard(leereKarte());
    setDraft(Object.fromEntries(bogen.map(({ key }) => [key, { text: "", share: false, da: false }])) as Draft);
    setCleared(true);
    go("start");
  };
  const decline = async (offer: Vorschlag) => {
    if (!confirm(`${offer.name} von deiner Liste nehmen? Der Vorschlag verschwindet auch bei ${first(offer.name)} und vom Bildschirm.`)) return;
    const done = await call("gast", "PATCH", { token: props.token, decline: offer.id });
    setStuck(!done);
    if (done) setOffers((list) => list.filter((entry) => entry.id !== offer.id));
  };
  const back = () => {
    if (at > 0) return go(schritte[at - 1]!);
    if (!stored) return go("start");
    setDraft(stored.draft);
    setCard(stored.card);
    setTaktDa(stored.taktDa);
    go("abend");
  };

  const weiter = at >= 0 && at < schritte.length - 1 ? schritte[at + 1]! : null;
  const fehler = state === "error" && (
    <p className="tr-note is-bad" role="alert">
      Das ist nicht angekommen. Prüf deine Verbindung und versuch es noch einmal; deine Eingaben sind noch da.
    </p>
  );

  return (
    <main className="tr tr-guest">
      <header className="tr-kopf">
        <p className="tr-mark">
          Zwirn<span>.</span>
        </p>
        {at >= 0 && (
          // With every step one more thread is spun in.
          <div className="tr-fortschritt" role="img" aria-label={`Schritt ${at + 1} von ${schritte.length}`}>
            <Garn straenge={farben.slice(0, at + 1).map((farbe) => ({ farbe, dicke: 0.5 }))} dreh={0.4 + at * 0.15} breite={600} />
          </div>
        )}
      </header>

      {step === "start" && (
        <section className="tr-start">
          <h1 ref={title} tabIndex={-1}>
            Hallo {first(props.name)}.
          </h1>
          {cleared && <p className="tr-note">Alles gelöscht. Dein Name steht weiter auf der Gästeliste.</p>}
          <p className="tr-gross">
            Bei <b>{props.event}</b> sind Menschen, mit denen du dich richtig gut unterhalten würdest. Du weißt nur noch nicht, wer.
          </p>
          <p>Erzähl uns ein bisschen von dir. Danach steht hier, nach wem du Ausschau halten kannst, und euer Gespräch beginnt mit einer Frage, die zu euch passt.</p>
          <button type="button" className="tr-go" onClick={() => go("kann")}>
            Anfangen
          </button>
          <p className="tr-quiet">{lokal ? "Dauert drei Minuten." : "Dauert eine Minute."} Es ist freiwillig; auch ohne bist du genauso dabei.</p>
        </section>
      )}

      {step === "kann" && (
        <section>
          <h1 ref={title} tabIndex={-1}>
            Wovon kannst du erzählen?
          </h1>
          <p>Tipp an, was du gern tust, gut kennst oder hinter dir hast. Du musst kein Profi sein.</p>
          <Brett gewaehlt={card.kann} vergeben={card.neugierig} onChange={(kann) => setCard({ ...card, kann })} />
        </section>
      )}
      {step === "neugierig" && (
        <section>
          <h1 ref={title} tabIndex={-1}>
            Worauf bist du neugierig?
          </h1>
          <p>Wovon würdest du dir gern erzählen lassen, von jemandem, der es wirklich kennt?</p>
          <Brett gewaehlt={card.neugierig} vergeben={card.kann} onChange={(neugierig) => setCard({ ...card, neugierig })} />
        </section>
      )}
      {step === "saetze" && (
        <section>
          <h1 ref={title} tabIndex={-1}>
            Vier Sätze, die du weiterschreibst
          </h1>
          <p>Einer reicht. Schreib, was dir gerade einfällt; je genauer, desto eher findet sich der passende Mensch.</p>
          {bogen.map(({ key, anfang, hilfe, nachfrage }) => (
            <fieldset key={key}>
              {draft[key].da ? (
                <>
                  <legend>{anfang}</legend>
                  <div className="tr-gespeichert">
                    <p>Dein Satz ist gespeichert. Wir zeigen ihn nicht mehr an, auch hier nicht.</p>
                    <button type="button" className="tr-plain" onClick={() => setze(key, { da: false, share: false })}>
                      Neu schreiben oder löschen
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <label htmlFor={`tr-${key}`}>{anfang}</label>
                  <textarea id={`tr-${key}`} rows={2} maxLength={ANTWORT_MAX} aria-describedby={`tr-${key}-hilfe`} value={draft[key].text} onChange={(e) => setze(key, { text: e.target.value })} />
                  <p id={`tr-${key}-hilfe`} className="tr-quiet">
                    {stored?.draft[key].da && !draft[key].text.trim() ? "Bleibt das Feld leer, wird der alte Satz beim Speichern gelöscht." : knapp(draft[key].text) ? nachfrage : hilfe}
                  </p>
                </>
              )}
              {(draft[key].da || draft[key].text.trim()) && (
                <label className="tr-check">
                  <input type="checkbox" checked={draft[key].share} onChange={(e) => setze(key, { share: e.target.checked })} />
                  <span>Darauf darf man mich ansprechen</span>
                </label>
              )}
            </fieldset>
          ))}
        </section>
      )}
      {step === "takt" && (
        <section>
          <h1 ref={title} tabIndex={-1}>
            Und wie redest du gern?
          </h1>
          <p>Wir zeigen das niemandem. Es hilft nur bei der Auswahl.</p>
          {taktDa && (
            <div className="tr-gespeichert">
              <p>Das hast du schon beantwortet.</p>
              <button type="button" className="tr-plain" onClick={() => setTaktDa(false)}>
                Neu antworten
              </button>
            </div>
          )}
          <div className="tr-takte" hidden={taktDa}>
            {TAKTE.map(({ key, frage, a, b }) => (
              <div key={key} role="group" aria-label={frage}>
                <p>{frage}</p>
                {[a, b].map(({ wert, name }) => {
                  const on = card.takt[key] === wert;
                  return (
                    <button
                      key={wert}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        const { [key]: _, ...rest } = card.takt;
                        setCard({ ...card, takt: on ? rest : { ...rest, [key]: wert } });
                      }}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="tr-promise">
            <h2>Was mit deinen Angaben passiert</h2>
            <ul>
              <li>
                <b>Was du angetippt hast,</b> darf als Anlass genannt werden, etwa „Beide: Garten“: bei der Person, die dazu passt, auf dem Bildschirm der Veranstaltung und wenn Gastgeber euch einander vorstellen.
              </li>
              {lokal && (
                <>
                  <li>
                    <b>Deine Sätze</b> liest kein Mensch, auch die Gastgeber nicht. Nur was du mit „Darauf darf man mich ansprechen“ freigibst, darf in einen Anlass oder eine Frage einfließen, oder in einen Satz, mit dem Gastgeber euch einander vorstellen. Bei vorgeschlagenen Begegnungen lesen die Gastgeber beides vorher gegen; scannt dich jemand spontan, entsteht die Frage erst in dem Moment. Anlass und Frage einer Begegnung können auch auf dem Bildschirm der Veranstaltung stehen.
                  </li>
                  <li>
                    <b>Gelesen werden sie von einer KI auf einem eigenen Rechner</b> des Betreibers, ohne deinen Namen. Sie gehen an keinen KI-Dienst und werden für kein Training verwendet. Die KI bewertet, was zwei Gäste verbindet, und schreibt Fragen; wer wem vorgeschlagen wird, entscheiden feste Regeln. Die Gastgeber sehen dabei, welche Art von Verbindung es ist und wie stark, auch wenn ein nicht freigegebener Satz dazu beiträgt.
                  </li>
                </>
              )}
              <li>Du kannst jederzeit alles löschen. {lokal ? "" : "Es ist keine KI im Spiel. "}24 Stunden nach der Veranstaltung wird alles automatisch gelöscht.</li>
            </ul>
            <p className="tr-quiet">
              <a href="/treffen/datenschutz">Ausführlich: Datenschutzhinweise</a>
            </p>
          </div>
        </section>
      )}

      {at >= 0 && (
        <nav className="tr-weiter" aria-label="Schritte">
          {fehler}
          {empty && !weiter && <p className="tr-quiet">Noch ist alles leer. Geh einen Schritt zurück und tipp wenigstens ein Thema an.</p>}
          <div>
            <button type="button" className="tr-plain" onClick={back}>
              {at === 0 && stored ? "Abbrechen" : "Zurück"}
            </button>
            {weiter ? (
              <button type="button" className="tr-go" onClick={() => go(weiter)}>
                Weiter
              </button>
            ) : (
              <button type="button" className="tr-go" disabled={state === "busy" || empty} onClick={() => void save()}>
                {state === "busy" ? "Speichert …" : "Speichern und einverstanden"}
              </button>
            )}
          </div>
        </nav>
      )}

      {step === "abend" && (
        <>
          <section className="tr-start">
            <h1 ref={title} tabIndex={-1}>
              {echo ? `Danke, ${first(props.name)}.` : `Hallo ${first(props.name)}.`}
            </h1>
            {echo && (
              <div className="tr-probe" role="status">
                {echo === "wartet" ? (
                  <p>Einen Moment, wir schauen, was daraus wird …</p>
                ) : (
                  <>
                    <h2>{echo.eigen ? "So könnte dich jemand ansprechen" : "So klingt eine Frage, wenn wir wenig wissen"}</h2>
                    <blockquote>{echo.question}</blockquote>
                    {echo.resonanz.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                    <p className="tr-quiet">{echo.eigen ? "Eine Kostprobe. Am Abend hängt die Frage auch davon ab, wer vor dir steht." : "Persönlicher wird es mit einem Thema, von dem du erzählen kannst, oder einem Satz, auf den man dich ansprechen darf."}</p>
                  </>
                )}
              </div>
            )}
          </section>

          <section className="tr-offers">
            <h2>Nach wem du Ausschau halten kannst</h2>
            {stuck && (
              <p className="tr-note is-bad" role="alert">
                Das Streichen ist nicht angekommen. Prüf deine Verbindung und versuch es noch einmal.
              </p>
            )}
            {offers.length === 0 ? (
              <p>Noch steht niemand fest. Sobald die Gastgeber die Begegnungen freigeben, findest du hier ein paar Namen. Schau kurz vor der Veranstaltung noch einmal vorbei.</p>
            ) : (
              <>
                <ul>
                  {offers.map((offer) => (
                    <li key={offer.id} className={offer.done ? "is-done" : ""}>
                      <div>
                        <h3>{offer.name}</h3>
                        {offer.welt && <p className="tr-quiet">{offer.welt}</p>}
                        {(offer.hint || offer.anlass) && <p className="tr-anlass">{offer.hint || offer.anlass}</p>}
                      </div>
                      {offer.done ? (
                        <p className="tr-getroffen">Getroffen</p>
                      ) : (
                        <button type="button" className="tr-plain" onClick={() => void decline(offer)}>
                          Streichen
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="tr-quiet">Angebote, keine Aufgaben. Streichst du jemanden, verschwindet der Vorschlag still bei euch beiden.</p>
              </>
            )}
          </section>

          <section>
            <h2>So läuft der Abend</h2>
            <ol className="tr-ablauf">
              <li>Du bekommst am Eingang ein Namensschild mit einem Code.</li>
              <li>Scann mit der Handykamera das Schild von jemandem, den du kennenlernen willst.</li>
              <li>Auf deinem Handy erscheint eine Frage. Stell sie, und hör zu.</li>
            </ol>
            <p className="tr-quiet">Öffne diese Seite einmal auf dem Handy, das du dabeihast. Dann weiß es, wer du bist.</p>
          </section>

          <section>
            <h2>Was du angegeben hast</h2>
            {card.kann.length > 0 && <p>Du kannst erzählen von: {card.kann.map((id) => thema(id).name).join(", ")}.</p>}
            {card.neugierig.length > 0 && <p>Du bist neugierig auf: {card.neugierig.map((id) => thema(id).name).join(", ")}.</p>}
            {lokal && <p>{saetze.length ? (saetze.length === 1 ? `Ein Satz, ${saetze[0]!.share ? "" : "nicht "}freigegeben.` : `${saetze.length} Sätze, davon ${saetze.filter((entry) => entry.share).length || "keiner"} freigegeben.`) : "Noch kein Satz. Mit einem oder zwei findet sich deutlich leichter jemand, der wirklich passt."}</p>}
            {fehler}
            <div className="tr-links">
              <button type="button" onClick={() => go("kann")}>
                Ändern
              </button>
              <button type="button" className="tr-plain" disabled={state === "busy"} onClick={() => void clear()}>
                Alles löschen
              </button>
            </div>
          </section>
        </>
      )}

      <footer>
        <p>
          <a href="/treffen/datenschutz">Datenschutzhinweise</a>
        </p>
      </footer>
    </main>
  );
}
