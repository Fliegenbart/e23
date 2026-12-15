"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { demo } from "./demo";
import "../treffen.css";
import "./globus.css";

export type Welt = {
  name: string;
  guests: { id: string; name: string; present: boolean }[];
  /** Who scanned whom. */
  links: [string, string][];
};

const REFRESH = 15_000;
/** How long a chosen guest stays in front before the globe turns on. */
const HOLD = 45_000;
/** Names shown at once; more than this and nobody can read any of them. */
const LABELS = 26;
const NEON = 0x00ffa1;
const PAPER = 0xf4f2ec;
const DIM = 0x5d615a;

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Evenly spread places on a sphere; guest n always gets place n. */
function place(index: number, count: number) {
  const y = count > 1 ? 1 - (2 * index) / (count - 1) : 0;
  const ring = Math.sqrt(Math.max(0, 1 - y * y));
  const turn = index * Math.PI * (3 - Math.sqrt(5));
  return new THREE.Vector3(Math.cos(turn) * ring, y * 0.96, Math.sin(turn) * ring).normalize();
}

/** An arc from a to b that lifts a little off the surface, more the further apart they are. */
function arc(a: THREE.Vector3, b: THREE.Vector3, steps = 28) {
  const angle = a.angleTo(b);
  const lift = 0.015 + 0.13 * (angle / Math.PI);
  const points: THREE.Vector3[] = [];
  const axis = new THREE.Vector3().crossVectors(a, b);
  if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0).cross(a);
  axis.normalize();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    points.push(a.clone().applyAxisAngle(axis, angle * t).multiplyScalar(1 + lift * Math.sin(Math.PI * t)));
  }
  return points;
}

type Scene = {
  setWorld(welt: Welt): void;
  select(id: string | null): void;
  dispose(): void;
};

function createScene(canvas: HTMLCanvasElement, layer: HTMLElement, still: boolean): Scene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  camera.position.set(0, 0, 4.3);
  const globe = new THREE.Group();
  scene.add(globe);

  // The body hides the far side; the grid gives the turning something to read.
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.985, 64, 48), new THREE.MeshBasicMaterial({ color: 0x121511 }));
  const grid = new THREE.LineSegments(
    new THREE.WireframeGeometry(new THREE.SphereGeometry(0.99, 24, 16)),
    new THREE.LineBasicMaterial({ color: PAPER, transparent: true, opacity: 0.05 }),
  );
  globe.add(body, grid);

  const dotGeometry = new THREE.SphereGeometry(1, 12, 10);
  const dotMaterial = new THREE.MeshBasicMaterial();
  const arcMaterial = new THREE.LineBasicMaterial({ color: PAPER, transparent: true, opacity: 0.16 });
  const brightMaterial = new THREE.LineBasicMaterial({ color: NEON, transparent: true, opacity: 0.95 });
  let dots: THREE.InstancedMesh | null = null;
  let arcs: THREE.LineSegments | null = null;
  let bright: THREE.LineSegments | null = null;
  let welt: Welt = { name: "", guests: [], links: [] };
  let places: THREE.Vector3[] = [];
  let index = new Map<string, number>();
  let chosen: number | null = null;
  let partners = new Set<number>();

  const labels = Array.from({ length: LABELS }, () => {
    const el = document.createElement("span");
    el.className = "gl-name";
    layer.append(el);
    return el;
  });

  const segments = (pairs: [number, number][]) => {
    const flat: number[] = [];
    for (const [a, b] of pairs) {
      const points = arc(places[a]!, places[b]!);
      for (let i = 0; i < points.length - 1; i++) flat.push(...points[i]!.toArray(), ...points[i + 1]!.toArray());
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(flat, 3));
    return geometry;
  };
  const pairs = () =>
    welt.links.flatMap(([a, b]) => {
      const x = index.get(a);
      const y = index.get(b);
      return x === undefined || y === undefined || x === y ? [] : [[x, y] as [number, number]];
    });

  const paint = () => {
    if (!dots) return;
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    welt.guests.forEach((guest, i) => {
      const lit = chosen === i || partners.has(i);
      const size = chosen === i ? 0.03 : lit ? 0.022 : guest.present ? 0.013 : 0.009;
      matrix.makeScale(size, size, size).setPosition(places[i]!);
      dots!.setMatrixAt(i, matrix);
      dots!.setColorAt(i, color.setHex(lit ? NEON : guest.present ? PAPER : DIM));
    });
    dots.instanceMatrix.needsUpdate = true;
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
    if (bright) {
      globe.remove(bright);
      bright.geometry.dispose();
      bright = null;
    }
    if (chosen !== null && partners.size) {
      bright = new THREE.LineSegments(segments([...partners].map((other) => [chosen!, other])), brightMaterial);
      globe.add(bright);
    }
    arcMaterial.opacity = chosen === null ? 0.16 : 0.06;
  };

  const setWorld = (next: Welt) => {
    const keep = chosen === null ? null : welt.guests[chosen]?.id ?? null;
    const rebuilt = next.guests.length !== welt.guests.length;
    welt = next;
    index = new Map(next.guests.map((guest, i) => [guest.id, i]));
    if (rebuilt || !dots) {
      places = next.guests.map((_, i) => place(i, next.guests.length));
      if (dots) {
        globe.remove(dots);
        dots.dispose();
      }
      dots = new THREE.InstancedMesh(dotGeometry, dotMaterial, Math.max(1, next.guests.length));
      dots.count = next.guests.length;
      globe.add(dots);
    }
    if (arcs) {
      globe.remove(arcs);
      arcs.geometry.dispose();
    }
    arcs = new THREE.LineSegments(segments(pairs()), arcMaterial);
    globe.add(arcs);
    select(keep);
  };

  let target: THREE.Quaternion | null = null;
  const select = (id: string | null) => {
    chosen = id === null ? null : index.get(id) ?? null;
    partners = new Set();
    if (chosen !== null) {
      for (const [a, b] of pairs()) {
        if (a === chosen) partners.add(b);
        if (b === chosen) partners.add(a);
      }
      // Turn the globe so the chosen guest faces the room, slightly above the middle.
      const front = new THREE.Vector3(0, 0.18, 1).normalize();
      target = new THREE.Quaternion().setFromUnitVectors(places[chosen]!, front);
    } else target = null;
    paint();
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement!;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    // Keep the whole globe in view on narrow screens too.
    camera.position.z = camera.aspect < 1 ? 4.3 / camera.aspect : 4.3;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas.parentElement!);
  resize();

  const world = new THREE.Vector3();
  const spin = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let last = performance.now();
  let frame = 0;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (target) globe.quaternion.slerp(target, 1 - Math.exp(-dt * 3));
    else if (!still) globe.quaternion.premultiply(spin.setFromAxisAngle(up, dt * 0.07));
    globe.updateMatrixWorld();
    renderer.render(scene, camera);

    // Names: the chosen guest and the people they met first, then whoever is closest to the room.
    const { clientWidth: w, clientHeight: h } = canvas;
    const seen: { i: number; z: number; x: number; y: number; rank: number }[] = [];
    for (let i = 0; i < places.length; i++) {
      world.copy(places[i]!).applyQuaternion(globe.quaternion);
      const z = world.z;
      if (z < 0.25) continue;
      const rank = chosen === i ? 2 : partners.has(i) ? 1 : 0;
      if (chosen !== null && rank === 0 && z < 0.8) continue;
      world.multiplyScalar(1.04).project(camera);
      seen.push({ i, z, x: (world.x * 0.5 + 0.5) * w, y: (-world.y * 0.5 + 0.5) * h, rank });
    }
    seen.sort((a, b) => b.rank - a.rank || b.z - a.z);
    const taken: { x: number; y: number; rank: number }[] = [];
    let used = 0;
    for (const entry of seen) {
      if (used >= LABELS) break;
      // Two names on top of each other help nobody; the nearer one wins.
      // The chosen name is set larger and needs more room around it.
      if (entry.rank === 0 && taken.some((other) => Math.abs(other.y - entry.y) < (other.rank === 2 ? 34 : 19) && entry.x - other.x < (other.rank === 2 ? 380 : 150) && other.x - entry.x < 150)) continue;
      taken.push(entry);
      const el = labels[used++]!;
      const guest = welt.guests[entry.i]!;
      if (el.textContent !== guest.name) el.textContent = guest.name;
      el.dataset.rank = String(entry.rank);
      el.style.opacity = String(entry.rank ? 1 : Math.min(1, (entry.z - 0.25) * 1.6));
      el.style.transform = `translate(${entry.x.toFixed(1)}px, ${entry.y.toFixed(1)}px)`;
    }
    for (let i = used; i < LABELS; i++) labels[i]!.style.opacity = "0";
  };
  frame = requestAnimationFrame(tick);

  return {
    setWorld,
    select,
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      labels.forEach((el) => el.remove());
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose?.();
      });
      [dotMaterial, arcMaterial, brightMaterial].forEach((material) => material.dispose());
      renderer.dispose();
    },
  };
}

export function Globus({ event }: { event: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const scene = useRef<Scene | null>(null);
  const [welt, setWelt] = useState<Welt>(() => (event ? { name: "", guests: [], links: [] } : demo()));
  const [problem, setProblem] = useState("");
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    if (!canvas.current || !layer.current) return;
    try {
      scene.current = createScene(canvas.current, layer.current, matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch {
      setProblem("Dieser Bildschirm kann den Globus nicht zeichnen (kein WebGL).");
      return;
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  // A real event: fetch again and again, so new guests and scans appear by themselves.
  useEffect(() => {
    if (!event) return;
    let stopped = false;
    const load = async () => {
      try {
        const response = await fetch(`/api/treffen/globus?event=${event}`, { cache: "no-store" });
        if (stopped) return;
        if (response.status === 401) return setProblem("Bitte neu anmelden.");
        if (response.status === 404) return setProblem("Diese Veranstaltung gibt es nicht.");
        if (!response.ok) throw new Error();
        setWelt((await response.json()) as Welt);
        setProblem("");
      } catch {
        if (!stopped) setProblem("Gerade keine Verbindung. Der Globus zeigt den letzten Stand.");
      }
    };
    void load();
    const timer = window.setInterval(load, REFRESH);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [event]);

  useEffect(() => scene.current?.setWorld(welt), [welt]);
  useEffect(() => {
    scene.current?.select(chosen);
    if (!chosen) return;
    const timer = window.setTimeout(() => setChosen(null), HOLD);
    return () => window.clearTimeout(timer);
  }, [chosen]);

  // Typing anywhere starts the search: at a big screen nobody looks for a field first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setChosen(null);
        setQuery("");
        find.current?.blur();
      } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && document.activeElement !== find.current) find.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const found = useMemo(() => {
    const wanted = plain(query);
    if (!wanted) return [];
    const names = welt.guests.map((guest) => ({ guest, name: plain(guest.name) }));
    const starts = names.filter(({ name }) => name.split(/\s+/).some((word) => word.startsWith(wanted)));
    const rest = names.filter((entry) => !starts.includes(entry) && entry.name.includes(wanted));
    return [...starts, ...rest].slice(0, 6).map((entry) => entry.guest);
  }, [query, welt]);

  const person = welt.guests.find((guest) => guest.id === chosen) ?? null;
  const met = useMemo(() => {
    if (!person) return [];
    const names = new Map(welt.guests.map((guest) => [guest.id, guest.name]));
    const ids = new Set(welt.links.flatMap(([a, b]) => (a === person.id ? [b] : b === person.id ? [a] : [])));
    return [...ids].map((id) => names.get(id) ?? "").filter(Boolean);
  }, [person, welt]);
  const pick = (id: string) => {
    setChosen(id);
    setQuery("");
    find.current?.blur();
  };
  const present = welt.guests.filter((guest) => guest.present).length;

  return (
    <main className="gl">
      <div className="gl-stage">
        <canvas ref={canvas} aria-label={`Globus mit ${welt.guests.length} Gästen`} />
        <div ref={layer} className="gl-names" aria-hidden="true" />
      </div>

      <aside className="gl-side">
        <header>
          <p className="gl-mark">
            E23<span>.</span>
          </p>
          <h1>{welt.name || "Treffen"}</h1>
          {!event && <p className="gl-quiet">Erfundene Gäste, um das Bild zu beurteilen.</p>}
        </header>

        <div className="gl-find">
          <input
            ref={find}
            type="search"
            value={query}
            placeholder="Finde dich: Namen tippen"
            aria-label="Namen suchen"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && found[0]) pick(found[0].id);
            }}
          />
          {query.trim() && (
            <ul>
              {found.map((guest) => (
                <li key={guest.id}>
                  <button type="button" onClick={() => pick(guest.id)}>
                    {guest.name}
                  </button>
                </li>
              ))}
              {found.length === 0 && <li className="gl-quiet">Kein Name passt</li>}
            </ul>
          )}
        </div>

        <section className="gl-focus" aria-live="polite">
          {problem && <p className="gl-problem">{problem}</p>}
          {person ? (
            <>
              <p className="gl-eyebrow">{met.length ? `${met.length} ${met.length === 1 ? "Begegnung" : "Begegnungen"} von` : "Noch keine Begegnung für"}</p>
              <h2>{person.name}</h2>
              {met.length ? (
                <ul className="gl-met">
                  {met.slice(0, 8).map((name, i) => (
                    <li key={i}>{name}</li>
                  ))}
                  {met.length > 8 && <li className="gl-quiet">und {met.length - 8} weitere</li>}
                </ul>
              ) : (
                <p>Scanne das Namensschild von jemandem, den du noch nicht kennst. Dann erscheint hier euer Bogen.</p>
              )}
              <button type="button" className="gl-back" onClick={() => setChosen(null)}>
                Zurück zum ganzen Globus
              </button>
            </>
          ) : (
            <>
              <p className="gl-eyebrow">Wer hat</p>
              <h2>wen getroffen?</h2>
              <p>Jeder Punkt ist ein Gast, jeder Bogen ein gescanntes Namensschild.</p>
            </>
          )}
        </section>

        <footer>
          <b>{welt.guests.length}</b> Gäste · <b>{present}</b> da · <b>{welt.links.length}</b> Begegnungen
        </footer>
      </aside>
    </main>
  );
}
