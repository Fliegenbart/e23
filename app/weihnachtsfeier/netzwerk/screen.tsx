"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Network } from "@/lib/feier-netz";
import { makeGraph, mountGraph } from "./graph";
import "./network.css";

const empty: Network = { people: [], pairs: [] };
const login = "/?next=weihnachtsfeier/netzwerk";

export function NetworkScreen({ initial }: { initial: Network | null }) {
  const [data, setData] = useState(initial);
  const [offline, setOffline] = useState(!initial);
  const [selected, select] = useState<string | null>(null);
  const [query, search] = useState("");
  const [globe, setGlobe] = useState(false);
  const [curated, setCurated] = useState(false);
  const [paused, pause] = useState(false);
  const [full, setFull] = useState(false);
  const [hint, setHint] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { people, pairs } = data ?? empty;
  const graph = useMemo(() => makeGraph(people, pairs), [people, pairs]);
  const person = people.find(p => p.id === selected);
  const state = useMemo(() => ({ graph, selected: person?.id, globe, curated, paused }),
    [graph, person, globe, curated, paused]);
  const live = useRef(state);
  useEffect(() => { live.current = state; }, [state]);
  useEffect(() => mountGraph(canvas.current!, () => live.current, select), []);
  useEffect(() => {
    const changed = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const response = await fetch("/api/anmeldung/kreis?view=netzwerk", {
          signal: controller.signal, cache: "no-store",
        });
        if (response.status === 401 || response.status === 403) {
          setData(null);
          window.location.replace(login);
          return;
        }
        if (!response.ok) throw new Error();
        const next: Network = await response.json();
        if (!Array.isArray(next.people) || !Array.isArray(next.pairs)) throw new Error();
        if (controller.signal.aborted) return;
        setData(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
        select(id => next.people.some(p => p.id === id) ? id : null);
        setOffline(false);
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      } finally { busy = false; }
    }
    const timer = window.setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const n = people.length;
  const relevant = person ? pairs.filter(p => p.a === person.id || p.b === person.id) : pairs;
  const done = relevant.filter(p => p.done).length;
  const count = person ? n - 1 : n * (n - 1) / 2;
  const matches = people.filter(p => p.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b) => a.name.localeCompare(b.name, "de"));
  function pick(id: string) { select(id); dialog.current?.close(); }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      setHint("");
    } catch { setHint("Bitte Vollbild im Browser aktivieren."); }
  }
  return (
    <main className="e23-net">
      <canvas ref={canvas} aria-label={curated ? "Eingetragene Verknüpfungen" : "Mögliche Begegnungen"} />
      <header>
        <b>E23</b><span>Weihnachtsfeier</span>
        <div>
          <button aria-pressed={!globe} onClick={() => setGlobe(false)}>Kreis</button>
          <button aria-pressed={globe} onClick={() => setGlobe(true)}>Globus</button>
        </div>
      </header>
      <aside>
        <div className="net-switch">
          <button aria-pressed={!curated} onClick={() => setCurated(false)}>Möglich</button>
          <button aria-pressed={curated} onClick={() => setCurated(true)}>Eingetragen</button>
        </div>
        <h1 className={person ? "net-name" : ""}>{person ? person.name : !data ? "Offline" :
          n === 0 ? "Noch keine Zusagen" : n === 1 ? "1 Mensch." : n + " Menschen."}</h1>
        {n > 0 && (curated ?
          <p><em>{relevant.length - done} geplant</em> · <span>{done} getroffen</span></p> :
          <p><em>{count.toLocaleString("de-DE")}</em> {count === 1 ? "mögliche Verbindung" : "mögliche Verbindungen"}</p>)}
        {n > 0 && <button className="net-find" onClick={() => {
          search(""); dialog.current?.showModal();
        }}>{person ? "Name wechseln" : "Finde dich im Netz"} ↗</button>}
        {person && <button onClick={() => select(null)}>Alle anzeigen</button>}
      </aside>
      <footer>
        <span role="status">{offline ? (data ? "Stand veraltet · Verbindung unterbrochen" : "Daten nicht erreichbar") :
          hint || (!curated && !person && n > 118 ? "Linien in Auswahl · benannte Zusagen" : "Benannte Zusagen")}</span>
        <button onClick={() => pause(!paused)}>{paused ? "Weiter" : "Pause"}</button>
        <button onClick={fullscreen}>{full ? "Zurück" : "Vollbild"}</button>
      </footer>
      <dialog ref={dialog} aria-label="Gast auswählen">
        <input aria-label="Name" placeholder="Name suchen" value={query} onChange={e => search(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && matches.length) pick(matches[0].id); }} />
        <button aria-label="Schließen" onClick={() => dialog.current?.close()}>✕</button>
        <div>{matches.map(p => <button key={p.id} onClick={() => pick(p.id)}>{p.name}</button>)}
          {!matches.length && "Kein Treffer"}</div>
      </dialog>
    </main>
  );
}
