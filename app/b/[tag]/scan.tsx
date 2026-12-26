"use client";
import { useEffect, useState } from "react";
import { bewertungen } from "@/lib/treffen-fragen";
import { GAST_KEY } from "../../g/[token]/bogen";
import { FADEN_FARBE, Garn } from "../../treffen/zwirn";
import "../../treffen/treffen.css";

type View =
  | { kind: "loading" }
  | { kind: "stranger" }
  | { kind: "self"; name: string }
  | { kind: "question"; scan: string; name: string; question: string; rating: number | null }
  | { kind: "error"; text: string };

export function Scan({ tag }: { tag: string }) {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [token, setToken] = useState("");

  useEffect(() => {
    let own = "";
    try {
      own = localStorage.getItem(GAST_KEY) ?? "";
    } catch {
      // No storage: treated like a phone that has not opened its link yet.
    }
    if (!own) return setView({ kind: "stranger" });
    setToken(own);
    fetch("/api/treffen/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: own, tag }) })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as { self?: boolean; scan?: string; name?: string; question?: string; rating?: number | null };
        if (response.status === 401) return setView({ kind: "stranger" });
        if (response.status === 404) return setView({ kind: "error", text: "Dieses Schild gehört nicht zu deiner Veranstaltung." });
        if (response.status === 429) return setView({ kind: "error", text: "Das waren sehr viele Schilder für einen Abend." });
        if (!response.ok) throw new Error();
        if (body.self) return setView({ kind: "self", name: body.name ?? "" });
        setView({ kind: "question", scan: body.scan!, name: body.name!, question: body.question!, rating: body.rating ?? null });
      })
      .catch(() => setView({ kind: "error", text: "Gerade keine Verbindung. Lade die Seite noch einmal." }));
  }, [tag]);

  const rate = async (rating: number) => {
    if (view.kind !== "question") return;
    const before = view;
    setView({ ...view, rating });
    try {
      const response = await fetch("/api/treffen/scan", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, scan: view.scan, rating }) });
      if (!response.ok) throw new Error();
    } catch {
      setView(before);
    }
  };

  return (
    <main className="tr tr-scan">
      <p className="tr-mark">
        Zwirn<span>.</span>
      </p>
      {view.kind === "loading" && (
        <div className="tr-wait" role="status">
          <Garn straenge={Object.values(FADEN_FARBE).map((farbe) => ({ farbe, dicke: 0.5 }))} dreh={0.6} breite={400} />
          <p>Eine Frage für euch wird gesucht …</p>
        </div>
      )}
      {view.kind === "stranger" && (
        <>
          <h1>Dein Handy kennt dich noch nicht.</h1>
          <p>Öffne einmal den persönlichen Link aus deiner Einladung oder lass dir am Eingang deinen Code zeigen. Danach scannst du dieses Schild einfach noch einmal.</p>
        </>
      )}
      {view.kind === "self" && (
        <>
          <h1>Das bist du, {view.name}.</h1>
          <p>Dein Schild funktioniert. Scann jetzt das Schild von jemandem, den du kennenlernen willst.</p>
        </>
      )}
      {view.kind === "error" && <h1>{view.text}</h1>}
      {view.kind === "question" && (
        <>
          <p className="tr-ask">Frag {view.name}:</p>
          <h1 className="tr-question">{view.question}</h1>
          <section className="tr-rate" aria-label="Wie gut war die Frage?">
            <h2>{view.rating ? "Danke. Das nächste Schild wartet schon." : "Nach dem Gespräch: Wie gut war die Frage?"}</h2>
            <div>
              {bewertungen.map(({ wert, text }) => (
                <button key={wert} type="button" aria-pressed={view.rating === wert} onClick={() => void rate(wert)}>
                  {text}
                </button>
              ))}
            </div>
            <p className="tr-quiet">Bewertet wird die Frage, nicht dein Gegenüber. Die Gastgeber sehen nur, wie viele Fragen insgesamt gut ankamen.</p>
          </section>
        </>
      )}
      <footer>
        {token && (
          <p>
            <a href={`/g/${token}`}>Nach wem du noch Ausschau halten kannst</a>
          </p>
        )}
        <p>
          <a href="/treffen/datenschutz">Datenschutzhinweise</a>
        </p>
      </footer>
    </main>
  );
}
