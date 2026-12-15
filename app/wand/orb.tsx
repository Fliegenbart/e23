"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  hintKinds,
  maxLength,
  type AgentState,
  type Feed,
  type Hint,
  type Link,
  type Note,
  type WallData,
} from "@/lib/wall-shared";
import { allKinds, kindOf, type Kind, type KindId } from "./kinds";
import { Words } from "./words";

/**
 * The wall as an orb: every text a point on or inside a sphere. How deep it
 * sits says how fundamental it is; the AI's links run as arcs through the
 * inside. Writing, uploading, the AI's hints and the feeds open on a sheet
 * at the side.
 */

type Placed = {
  note: Note;
  kind: Kind;
  pos: [number, number, number];
  title: string;
  quote: string;
};
type Focus = { kind: KindId } | { note: string } | null;
type Panel =
  | { mode: "write"; note?: Note; body: string }
  | { mode: "hints" }
  | { mode: "feeds" }
  | { mode: "help" }
  | null;
type Vec = [number, number, number];

const R = 10;
const PAPER = "#f4f0e4";
const kindLabel = Object.fromEntries(hintKinds.map((k) => [k.id, k.label]));
const uploadTypes = ".pdf,.docx,.txt,.md,.markdown,.text";

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Point i of n spread evenly over the unit sphere. */
function fib(i: number, n: number): Vec {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(1 - y * y);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(a) * r, y, Math.sin(a) * r];
}
const norm = ([x, y, z]: Vec): Vec => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
/** Plain words: no **bold**, *italic* or #tags, no quote marks of Markdown; gender stars stay. */
const clean = (s: string) =>
  s
    .replace(/\*\*/g, "")
    .replace(/(?<![\p{L}\p{N}])\*([^*\n]+)\*(?![\p{L}\p{N}])/gu, "$1")
    .replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, "")
    .replace(/^> ?/gm, "")
    .replace(/^#{2,3} /gm, "")
    .trim();
const title = (body: string) => clean(body.split("\n", 1)[0]).slice(0, 90) || "ohne Titel";
/** What a text says in one breath: a translated quote, the AI's digest, or its opening. */
function quoteOf(n: Note) {
  const lines = n.body.split("\n").slice(1);
  const said = lines.find((l) => /^\*[^*\s].*[^*\s]\*$/.test(l.trim()));
  if (said) return clean(said);
  if (n.digest) return n.digest;
  const first = lines.map(clean).find((l) => l.length > 20);
  return (first || "").slice(0, 240);
}

/**
 * Where each text sits. Every kind has a home direction on the sphere, each
 * theme (#tag) pulls a little towards its own, so related texts cluster; the
 * kind decides the depth.
 */
function place(notes: Note[]): Placed[] {
  const home = new Map(allKinds.map((k, i) => [k.id, fib(i, allKinds.length)]));
  return notes.map((note) => {
    const kind = kindOf(note);
    const theme = note.tags.find((t) => !(kind.tags as readonly string[]).includes(t) && t !== "e23");
    const h = home.get(kind.id)!;
    const t = theme ? fib(hash(theme) % 97, 97) : ([0, 0, 0] as Vec);
    const s = hash(note.id);
    const j = fib(s % 211, 211);
    const dir = norm([
      h[0] + t[0] * 0.3 + j[0] * 0.42,
      h[1] + t[1] * 0.3 + j[1] * 0.42,
      h[2] + t[2] * 0.3 + j[2] * 0.42,
    ]);
    const r = R * kind.depth * (0.93 + ((s >>> 8) % 100) / 700);
    return {
      note,
      kind,
      pos: [dir[0] * r, dir[1] * r, dir[2] * r],
      title: title(note.body),
      quote: quoteOf(note),
    };
  });
}

async function api(url: string, options?: RequestInit) {
  const response = await fetch(url, { ...options, cache: "no-store" });
  const body = await response.json();
  if (!response.ok)
    throw new Error(
      response.status === 401
        ? "Deine Sitzung ist abgelaufen. Bitte melde dich auf der Startseite erneut an."
        : body.error || "Das hat leider nicht funktioniert.",
    );
  return body;
}
const post = (data: unknown, url = "/api/wand") =>
  api(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });

/** Fingerprints, so a reload that brings nothing new leaves the orb alone. */
const noteSig = (list: Note[]) =>
  list.map((n) => `${n.id}:${n.version}:${n.tags.join(",")}:${n.digest ? 1 : 0}:${n.keywords.length}`).join("|");
const linkSig = (list: Link[]) => list.map((l) => l.a + l.b + l.reason).join("|");

const help = `Hier schreibt jede und jeder aus dem Kreis von E23 hin, was ihr oder ihm zu KI durch den Kopf geht – und was sie mit uns Menschen macht. Ein Satz, ein Aphorismus, ein Widerspruch, ein ganzer Aufsatz. Nichts muss fertig sein.

**Der Orb.** Jeder Text ist ein Punkt in einer Kugel. Je grundsätzlicher er ist, desto tiefer sitzt er: außen Kritzeleien und Stimmen, weiter innen Fragen und Ideen, im Kern die Essays. Die Linien durch das Innere sind Verbindungen, die die KI gezogen hat. Ziehen dreht die Kugel, Scrollen oder zwei Finger holen sie näher, ein Punkt öffnet seinen Text.

**Hinschreiben.** „+ schreiben“. Die erste Zeile ist die Überschrift, die im Orb neben dem Punkt steht. Mit #wort gibst du dem Text ein Thema. Wohin er im Orb gehört, sagen diese Wörter: #frage, #idee, #essay, #stimme oder #wissen. Ohne sie ist er eine Kritzelei.

**Artikel einfügen.** Einen Text von woanders einfach hineinkopieren. Schreib dazu, woher er stammt.

**Dokumente hochladen.** PDF, Word (.docx) oder Textdatei über „hochladen“ – oder die Datei auf den Orb ziehen. Die Wand liest den Text heraus und hängt ihn als eigenen Text auf. Die Datei selbst wird nicht gespeichert. Bilder und gescannte Seiten ohne Texterkennung kann sie nicht lesen.

**Nachrichten von außen.** Unter „Feeds“ stehen RSS-Feeds, aus denen sich die Wand einmal am Tag neue Artikel holt. Sie hängen mit Titel, Anriss und Link im Orb, ganz außen, markiert mit #news. Feeds kann jede und jeder hinzufügen oder entfernen.

**Finden.** Oben die Suche über alle Texte und die Themen; unten die Kategorien. Was passt, leuchtet, der Rest tritt zurück.

**Was die KI tut.** Eine KI liest alles, was neu ist oder geändert wurde – von selbst, sobald ein Text etwa zehn Minuten in Ruhe hängt, und auf Anfrage unter „KI“. Sie

– notiert zu jedem Text die Kernaussage und Stichwörter,
– zieht Verbindungen zwischen Texten, die einander stützen, widersprechen oder weiterführen. Das sind die Bögen im Orb; im geöffneten Text steht, warum,
– schlägt vor, was daraus folgen könnte: ein Artikel, der noch fehlt, ein Gedanke, der offen ist, ein Produkt, ein Service,
– entwirft gelegentlich eine Skizze, die einen Zusammenhang sichtbar macht.

Die KI ändert keinen Text und löscht nichts. Ihre Hinweise sind Vorschläge; was nicht taugt, hakt ihr mit „erledigt“ ab.

**Wo die KI läuft.** Es ist ein offenes Sprachmodell (Qwen) auf Davids Mac Studio, kein KI-Dienst im Netz. Der Rechner fragt alle paar Minuten bei der Wand nach, ob es etwas zu lesen gibt, holt die Texte ab, liest sie bei sich und schickt nur das Ergebnis zurück. Ist er aus, bleibt die Arbeit liegen, bis er wieder da ist. Ein Durchgang dauert je nach Menge einige Minuten.

**Gut zu wissen.** Alles an der Wand sehen alle, die das Passwort von E23 haben, und alle können alles bearbeiten und löschen. Zum Lesen gehen die Texte von der Wand zu Davids Mac Studio; dort werden sie gelesen, aber nicht gespeichert. An einen KI-Anbieter gehen sie nicht.`;

type SceneApi = {
  /** The texts this scene was built from. */
  placed: Placed[];
  fly: (to: Vec, distance: number) => void;
  shade: (lit: Set<string> | null, hot: Set<string>) => void;
  reset: () => void;
  /** Moves the picture left by this many pixels, to make room for a sheet. */
  aside: (px: number) => void;
  /** Holds the slow turn while something is under the mouse. */
  hold: (on: boolean) => void;
};

export function Orb() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [hints, setHints] = useState<Hint[]>([]);
  const [agent, setAgent] = useState<AgentState | null>(null);
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [full, setFull] = useState<{ id: string; body: string } | null>(null);
  const [tag, setTag] = useState("");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Set<string> | null>(null);
  const [author, setAuthor] = useState("");
  const [ready, setReady] = useState(0);
  const mount = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const centresRef = useRef(new Map<string, Vec>());
  // The scene lives outside React; this hands it what React decides.
  const api3 = useRef<SceneApi | null>(null);
  // Where the camera was, so a rebuilt scene picks up where the old one stood.
  const cam = useRef<{ p: Vec; t: Vec; auto: boolean; focused: boolean } | null>(null);
  const idle = useRef(true);
  idle.current = !panel && !busy;

  const load = useCallback(async () => {
    try {
      const data = (await api("/api/wand")) as WallData;
      setNotes((old) => (noteSig(old) === noteSig(data.notes) ? old : data.notes));
      setLinks((old) => (linkSig(old) === linkSig(data.links ?? []) ? old : (data.links ?? [])));
      setHints(data.hints ?? []);
      setAgent(data.agent ?? null);
      setFeeds(data.feeds ?? []);
      setError("");
      return data.notes;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, []);

  useEffect(() => {
    try {
      setAuthor(localStorage.getItem("e23-display-name") || "");
    } catch {}
    void load().then((list) => {
      setLoaded(true);
      const wanted = new URLSearchParams(window.location.search).get("n");
      if (wanted && list?.some((n) => n.id === wanted)) setFocus({ note: wanted });
    });
    const timer = setInterval(() => {
      if (!document.hidden && idle.current) void load();
    }, 30000);
    return () => clearInterval(timer);
  }, [load]);

  // Full-text search runs on the server, because lists only carry beginnings.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return setFound(null);
    const t = setTimeout(() => {
      api("/api/wand?q=" + encodeURIComponent(q))
        .then((d) => setFound(new Set<string>(d.ids)))
        .catch((e) => setError((e as Error).message));
    }, 250);
    return () => clearTimeout(t);
  }, [query, notes]);

  const placed = useMemo(() => place(notes), [notes]);
  const byId = useMemo(() => new Map(placed.map((p) => [p.note.id, p])), [placed]);
  const counts = useMemo(() => {
    const c = new Map<KindId, number>();
    for (const p of placed) c.set(p.kind.id, (c.get(p.kind.id) || 0) + 1);
    return c;
  }, [placed]);
  /** Where each kind gathers, for its name in the air. */
  const centres = useMemo(
    () =>
      allKinds
        .filter((k) => counts.get(k.id))
        .map((k) => {
          const ps = placed.filter((p) => p.kind.id === k.id);
          const c = ps.reduce((a, p) => [a[0] + p.pos[0], a[1] + p.pos[1], a[2] + p.pos[2]], [0, 0, 0]);
          return { kind: k, pos: c.map((v) => v / ps.length) as Vec };
        }),
    [placed, counts],
  );
  const near = useMemo(() => {
    const m = new Map<string, { other: string; reason: string }[]>();
    for (const l of links) {
      m.set(l.a, [...(m.get(l.a) || []), { other: l.b, reason: l.reason }]);
      m.set(l.b, [...(m.get(l.b) || []), { other: l.a, reason: l.reason }]);
    }
    return m;
  }, [links]);
  const tags = useMemo(() => {
    const count = new Map<string, number>();
    for (const n of notes) for (const t of n.tags) count.set(t, (count.get(t) || 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 40);
  }, [notes]);

  // What a search or a theme picks out.
  const filtering = !!tag || !!found;
  const hits = useMemo(
    () => (filtering ? notes.filter((n) => (!tag || n.tags.includes(tag)) && (!found || found.has(n.id))) : []),
    [filtering, notes, tag, found],
  );
  // What is lit: a kind, a text and its neighbours, or what was found.
  const lit = useMemo(() => {
    if (focus && "kind" in focus) return new Set(placed.filter((p) => p.kind.id === focus.kind).map((p) => p.note.id));
    if (focus) return new Set([focus.note, ...(near.get(focus.note) || []).map((n) => n.other)]);
    if (filtering) return new Set(hits.map((n) => n.id));
    return null;
  }, [focus, placed, near, filtering, hits]);

  // Build the scene once the texts are there, and again when they change.
  useEffect(() => {
    const el = mount.current;
    if (!el || !placed.length) return;
    let alive = true;
    let cleanup = () => {};
    (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      if (!alive) return;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      const fog = new THREE.Fog(PAPER, 22, 48);
      scene.fog = fog;
      const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
      camera.position.set(0, 4, 30);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.minDistance = 2;
      controls.maxDistance = 70;
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.5;
      controls.enablePan = false;

      // Three shells, faint as pencil, so depth can be read: skin, middle, core.
      const shellMat = new THREE.LineBasicMaterial({ color: "#c9c1aa", transparent: true, opacity: 0.55 });
      const shells = new THREE.Group();
      for (const depth of [1, 0.62, 0.3]) {
        const r = R * depth;
        for (let lat = -60; lat <= 60; lat += 30) {
          const y = r * Math.sin((lat * Math.PI) / 180);
          const rr = r * Math.cos((lat * Math.PI) / 180);
          const pts = Array.from({ length: 73 }, (_, i) => {
            const a = (i / 72) * Math.PI * 2;
            return new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
          });
          shells.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), shellMat));
        }
        for (let m = 0; m < 6; m++) {
          const b = (m / 6) * Math.PI;
          const pts = Array.from({ length: 73 }, (_, i) => {
            const a = (i / 72) * Math.PI * 2;
            return new THREE.Vector3(Math.cos(a) * Math.cos(b) * r, Math.sin(a) * r, Math.cos(a) * Math.sin(b) * r);
          });
          shells.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), shellMat));
        }
      }
      scene.add(shells);

      // The texts.
      const dots = new Map<string, InstanceType<typeof THREE.Mesh>>();
      const geo = new THREE.SphereGeometry(1, 20, 14);
      for (const p of placed) {
        const mat = new THREE.MeshBasicMaterial({ color: p.kind.color, transparent: true });
        const m = new THREE.Mesh(geo, mat);
        const size = 0.16 + Math.min(0.26, Math.sqrt(p.note.body.length) / 160) + (p.note.long ? 0.12 : 0);
        m.scale.setScalar(size);
        m.userData.base = size;
        m.position.set(...p.pos);
        m.userData.id = p.note.id;
        scene.add(m);
        dots.set(p.note.id, m);
      }

      // The AI's links: arcs that bow through the inside of the orb.
      const arcs: { a: string; b: string; line: InstanceType<typeof THREE.Line> }[] = [];
      for (const l of links) {
        const a = byId.get(l.a),
          b = byId.get(l.b);
        if (!a || !b) continue;
        const va = new THREE.Vector3(...a.pos),
          vb = new THREE.Vector3(...b.pos);
        const mid = va.clone().add(vb).multiplyScalar(0.5).multiplyScalar(0.25);
        const curve = new THREE.QuadraticBezierCurve3(va, mid, vb);
        const col = new THREE.Color(a.kind.color).lerp(new THREE.Color(b.kind.color), 0.5);
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)),
          new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.55 }),
        );
        scene.add(line);
        arcs.push({ a: l.a, b: l.b, line });
      }

      let shift = 0;
      // How far away the whole orb fits: further on a narrow, upright screen.
      let home = 30;
      const size = () => {
        const w = el.clientWidth,
          h = el.clientHeight;
        home = Math.min(58, w < h ? 23 / (w / h) : 30);
        renderer.setSize(w, h);
        camera.aspect = w / h;
        if (shift) camera.setViewOffset(w, h, shift, 0, w, h);
        else camera.clearViewOffset();
        camera.updateProjectionMatrix();
      };
      size();
      let focused = false;
      if (cam.current) {
        camera.position.set(...cam.current.p);
        controls.target.set(...cam.current.t);
        controls.autoRotate = cam.current.auto;
        focused = cam.current.focused;
      } else camera.position.setLength(home);
      const ro = new ResizeObserver(size);
      ro.observe(el);

      // Hover and tap: a tap is a press that hardly moved.
      const ray = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const pick = (e: PointerEvent) => {
        const r = renderer.domElement.getBoundingClientRect();
        pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(pointer, camera);
        const hit = ray.intersectObjects([...dots.values()])[0];
        if (hit) return hit.object.userData.id as string;
        if (e.pointerType === "mouse") return null;
        // A finger is broad: take the nearest point within reach of it.
        let best: string | null = null;
        let reach = 24;
        const p = new THREE.Vector3();
        for (const [id, d] of dots) {
          p.copy(d.position).project(camera);
          if (p.z > 1) continue;
          const dist = Math.hypot(((p.x + 1) / 2) * r.width + r.left - e.clientX, ((1 - p.y) / 2) * r.height + r.top - e.clientY);
          if (dist < reach) {
            reach = dist;
            best = id;
          }
        }
        return best;
      };
      let down: { x: number; y: number } | null = null;
      let idleSince = 0;
      const onMove = (e: PointerEvent) => {
        if (e.pointerType === "mouse") setHover(pick(e));
      };
      const onDown = (e: PointerEvent) => {
        down = { x: e.clientX, y: e.clientY };
      };
      const onUp = (e: PointerEvent) => {
        if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) {
          const id = pick(e);
          if (id) {
            setPanel(null);
            setFocus({ note: id });
          }
        }
        down = null;
      };
      const onLeave = () => setHover(null);
      const canvas = renderer.domElement;
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointerleave", onLeave);
      controls.addEventListener("start", () => {
        controls.autoRotate = false;
        idleSince = performance.now();
      });

      // Flying: the camera glides to look at a point from a given distance.
      type V3 = InstanceType<typeof THREE.Vector3>;
      let flight: { from: V3; to: V3; targetFrom: V3; target: V3; start: number } | null = null;
      let held = false;
      api3.current = {
        placed,
        aside(px) {
          if (px === shift) return;
          shift = px;
          size();
        },
        hold(on) {
          held = on;
        },
        fly(to, distance) {
          const target = new THREE.Vector3(...to);
          // Look at the point from outside, along the line from the core through it,
          // or from where we are if it sits at the core.
          const out = target.length() > 1.5 ? target.clone().normalize() : camera.position.clone().normalize();
          flight = {
            from: camera.position.clone(),
            to: target.clone().add(out.multiplyScalar(distance)),
            targetFrom: controls.target.clone(),
            target,
            start: performance.now(),
          };
          focused = true;
          controls.autoRotate = false;
        },
        reset() {
          flight = {
            from: camera.position.clone(),
            to: camera.position.clone().normalize().multiplyScalar(home),
            targetFrom: controls.target.clone(),
            target: new THREE.Vector3(),
            start: performance.now(),
          };
          focused = false;
          idleSince = performance.now();
        },
        shade(litSet, hot) {
          for (const [id, d] of dots) {
            const m = d.material as InstanceType<typeof THREE.MeshBasicMaterial>;
            m.opacity = !litSet || litSet.has(id) ? 1 : 0.07;
            d.scale.setScalar(d.userData.base * (hot.has(id) ? 1.35 : 1));
          }
          for (const { a, b, line } of arcs) {
            const m = line.material as InstanceType<typeof THREE.LineBasicMaterial>;
            m.opacity =
              hot.has(a) || hot.has(b) ? 0.95 : !litSet ? 0.55 : litSet.has(a) && litSet.has(b) ? 0.6 : 0.03;
          }
        },
      };

      const v = new THREE.Vector3();
      const w3 = new THREE.Vector3();
      let frame = 0;
      const tick = (now: number) => {
        frame = requestAnimationFrame(tick);
        if (flight) {
          const t = Math.min(1, (now - flight.start) / 1100);
          const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
          camera.position.lerpVectors(flight.from, flight.to, e);
          controls.target.lerpVectors(flight.targetFrom, flight.target, e);
          if (t >= 1) flight = null;
        }
        // Back to a slow turn when left alone long enough.
        if (!focused && !controls.autoRotate && idleSince && now - idleSince > 8000) controls.autoRotate = true;
        const turning = controls.autoRotate;
        if (held) controls.autoRotate = false;
        controls.update();
        controls.autoRotate = turning;
        cam.current = {
          p: (flight ? flight.to : camera.position).toArray() as Vec,
          t: (flight ? flight.target : controls.target).toArray() as Vec,
          auto: turning,
          focused,
        };
        // The far side of the orb fades, wherever the camera is.
        const d = camera.position.distanceTo(controls.target);
        fog.near = d - 2;
        fog.far = d + 2.4 * R;
        renderer.render(scene, camera);
        // Labels in the air follow their point; those behind the camera hide.
        const w = el.clientWidth,
          h = el.clientHeight;
        for (const [key, node] of labels.current) {
          const at = key.startsWith("kind:") ? centresRef.current.get(key.slice(5)) : byId.get(key)?.pos;
          if (!at) continue;
          v.set(...at).project(camera);
          const behind = v.z > 1;
          // How far behind the orb's middle the point lies, as seen from the camera.
          const back = camera.position.distanceTo(w3.set(...at)) - d;
          node.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
          node.style.opacity = behind ? "0" : String(Math.max(0.25, Math.min(1, 1 - back / (1.5 * R))));
        }
      };
      frame = requestAnimationFrame(tick);
      setReady((r) => r + 1);

      cleanup = () => {
        cancelAnimationFrame(frame);
        ro.disconnect();
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointerup", onUp);
        canvas.removeEventListener("pointerleave", onLeave);
        controls.dispose();
        scene.traverse((o) => {
          const any = o as unknown as { geometry?: { dispose(): void }; material?: { dispose(): void } };
          any.geometry?.dispose();
          any.material?.dispose();
        });
        renderer.dispose();
        canvas.remove();
        api3.current = null;
      };
    })();
    return () => {
      alive = false;
      cleanup();
    };
  }, [placed, links, byId]);

  useEffect(() => {
    centresRef.current = new Map(centres.map((c) => [c.kind.id, c.pos]));
  }, [centres]);

  const focusNote = focus && "note" in focus ? byId.get(focus.note) : undefined;
  const sheetOpen = !!panel || !!focusNote;

  // Tell the scene what is lit, where to fly and where the sheet is.
  useEffect(() => {
    const hot = new Set<string>();
    if (hover) hot.add(hover);
    if (focus && "note" in focus) hot.add(focus.note);
    api3.current?.shade(lit, hot);
    api3.current?.hold(!!hover);
  }, [lit, hover, focus, ready]);
  const flown = useRef<Focus | undefined>(undefined);
  useEffect(() => {
    const scene = api3.current;
    // Wait for the scene that knows these texts; a rebuilt one keeps the camera.
    if (!scene || scene.placed !== placed || flown.current === focus) return;
    flown.current = focus;
    if (!focus) return scene.reset();
    if ("kind" in focus) {
      const c = centres.find((x) => x.kind.id === focus.kind);
      if (!c) return;
      const spread = Math.max(
        3,
        ...placed
          .filter((p) => p.kind.id === focus.kind)
          .map((p) => Math.hypot(p.pos[0] - c.pos[0], p.pos[1] - c.pos[1], p.pos[2] - c.pos[2])),
      );
      scene.fly(c.pos, spread * 2.6 + 4);
    } else {
      const p = byId.get(focus.note);
      if (p) scene.fly(p.pos, 11);
    }
  }, [focus, centres, placed, byId, ready]);
  useEffect(() => {
    const wide = window.innerWidth > 700;
    api3.current?.aside(sheetOpen && wide ? Math.min(220, window.innerWidth * 0.18) : 0);
  }, [sheetOpen, ready]);

  // The address names the open text, so it can be passed on.
  useEffect(() => {
    if (!loaded) return;
    history.replaceState(null, "", focus && "note" in focus ? "/wand?n=" + focus.note : "/wand");
  }, [focus, loaded]);

  // The full text of the text in focus, read on demand.
  useEffect(() => {
    if (!focusNote || !focusNote.note.long) return;
    let alive = true;
    api("/api/wand?id=" + focusNote.note.id)
      .then((d) => alive && setFull({ id: focusNote.note.id, body: d.body }))
      .catch((e) => setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [focusNote]);

  function closePanel() {
    if (!busy) setPanel(null);
  }
  // Escape closes the sheet, then the focus.
  const escape = useRef(() => {});
  escape.current = () => (panel ? closePanel() : setFocus(null));
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && escape.current();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  function show(id: string) {
    setPanel(null);
    setFocus({ note: id });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (panel?.mode !== "write" || busy) return;
    const data = new FormData(event.currentTarget);
    const body = String(data.get("body") || "");
    const name = String(data.get("author") || "").trim();
    setBusy(true);
    setError("");
    try {
      const old = panel.note;
      // Where a text hangs is the orb's business now; the old flat places stay unused.
      const made = await post(
        old
          ? { action: "update", id: old.id, version: old.version, body, author: name }
          : { action: "create", body, author: name, x: 0, y: 0 },
      );
      try {
        localStorage.setItem("e23-display-name", name);
      } catch {}
      setAuthor(name);
      await load();
      setPanel(null);
      setFull(null);
      setFocus({ note: made.id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(note: Note) {
    if (busy || !window.confirm("Diesen Text wirklich von der Wand nehmen?")) return;
    setBusy(true);
    try {
      await post({ action: "delete", id: note.id, version: note.version });
      setFocus(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  /** A document becomes a text: the server reads its words and hangs them up. */
  async function upload(file: File) {
    if (busy) return;
    const form = new FormData();
    form.set("file", file);
    form.set("author", author);
    form.set("x", "0");
    form.set("y", "0");
    setBusy(true);
    setError("");
    setNotice(`„${file.name}“ wird gelesen …`);
    try {
      const made = await api("/api/wand/upload", { method: "POST", body: form });
      await load();
      setNotice(`„${file.name}“ hängt jetzt im Orb.`);
      show(made.id);
    } catch (e) {
      setNotice("");
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function readNow() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await post({ action: "run" }, "/api/wand/agent");
      await load();
      setNotice(result.note);
    } catch (e) {
      setNotice("");
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function dismiss(hint: Hint) {
    setHints((list) => list.filter((h) => h.id !== hint.id));
    try {
      await post({ action: "dismiss", id: hint.id }, "/api/wand/agent");
    } catch (e) {
      setError((e as Error).message);
      void load();
    }
  }
  async function feedAction(data: Record<string, unknown>, done?: string) {
    if (busy) return false;
    setBusy(true);
    setError("");
    if (data.action === "pull") setNotice("Die Feeds werden abgerufen …");
    try {
      const result = await post(data, "/api/wand/feeds");
      await load();
      setNotice(result.note ?? done ?? "");
      return true;
    } catch (e) {
      setNotice("");
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const pickTag = (t: string) => {
    setTag(t);
    setQuery("");
    setFocus(null);
    setPanel(null);
  };

  // Which texts carry a title in the air: the lit ones, or the hovered one.
  const named = lit ? [...lit].slice(0, 60) : [];
  if (hover && !named.includes(hover)) named.push(hover);
  const ref = (key: string) => (node: HTMLElement | null) => {
    if (node) labels.current.set(key, node);
    else labels.current.delete(key);
  };
  const hovered = hover ? byId.get(hover) : undefined;
  const fullBody = focusNote
    ? focusNote.note.long
      ? full?.id === focusNote.note.id
        ? full.body
        : null
      : focusNote.note.body
    : null;
  const shownBody = fullBody ?? focusNote?.note.body ?? "";
  const rest = shownBody.split("\n").slice(1).join("\n").replace(/^\n+/, "");
  // The quote on the sheet only when it is not just the text's own first words.
  const sheetQuote =
    focusNote?.quote && !clean(rest).startsWith(focusNote.quote.slice(0, 40)) ? focusNote.quote : "";

  return (
    <div
      className={`orb${sheetOpen ? " has-sheet" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files[0];
        if (!file) return;
        e.preventDefault();
        void upload(file);
      }}
    >
      <div ref={mount} className={`orb-stage${hover ? " is-hover" : ""}`} />

      <div className="orb-air" aria-hidden="true">
        {centres.map((c) => (
          <span
            key={c.kind.id}
            ref={ref("kind:" + c.kind.id)}
            className={`orb-kind${lit && !(focus && "kind" in focus && focus.kind === c.kind.id) ? " is-dim" : ""}`}
            style={{ color: c.kind.color }}
          >
            {c.kind.label}
          </span>
        ))}
        {named.map((id) => {
          const p = byId.get(id);
          if (!p) return null;
          return (
            <span key={id} ref={ref(id)} className="orb-title" style={{ color: p.kind.color }}>
              {p.title}
            </span>
          );
        })}
      </div>

      {hovered && !sheetOpen && (
        <aside className="orb-peek" style={{ borderColor: hovered.kind.color }}>
          <b style={{ color: hovered.kind.color }}>{hovered.kind.label}</b>
          <strong>{hovered.title}</strong>
          {hovered.quote && <q>{hovered.quote}</q>}
          <small>{hovered.note.author || "ohne Namen"}</small>
        </aside>
      )}

      <header className="orb-bar orb-top">
        <a href="/" className="orb-home" aria-label="E23 – zum Manifest">
          E23
        </a>
        <strong>ORB</strong>
        <span className="orb-count">
          {notes.length} {notes.length === 1 ? "Text" : "Texte"} · {links.length}{" "}
          {links.length === 1 ? "Verbindung" : "Verbindungen"}
        </span>
        <span className="orb-tools">
          <button
            type="button"
            className="orb-main"
            onClick={() => setPanel({ mode: "write", body: "" })}
          >
            + schreiben
          </button>
          <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}>
            hochladen
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={uploadTypes}
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          <button type="button" onClick={() => setPanel({ mode: "hints" })}>
            KI{hints.length ? ` · ${hints.length}` : ""}
          </button>
          <button type="button" onClick={() => setPanel({ mode: "feeds" })}>
            Feeds
          </button>
          <button type="button" onClick={() => setPanel({ mode: "help" })}>
            wie das geht
          </button>
        </span>
        <span className="orb-find">
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setFocus(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && hits[0]) show(hits[0].id);
            }}
            placeholder="suchen"
            aria-label="Texte durchsuchen"
          />
          {tags.length > 0 && (
            <select value={tag} onChange={(e) => pickTag(e.target.value)} aria-label="Thema">
              <option value="">alle Themen</option>
              {tags.map(([name, n]) => (
                <option key={name} value={name}>
                  #{name} ({n})
                </option>
              ))}
            </select>
          )}
          {filtering && (
            <span>
              {hits.length} Treffer ·{" "}
              <button
                type="button"
                onClick={() => {
                  setTag("");
                  setQuery("");
                }}
              >
                aufheben
              </button>
            </span>
          )}
        </span>
      </header>

      {focusNote && !panel && (
        <div
          className="orb-reader"
          role="dialog"
          aria-label={focusNote.title}
          onClick={(e) => e.target === e.currentTarget && setFocus(null)}
        >
        <article className="orb-sheet orb-read" style={{ ["--c" as string]: focusNote.kind.color }}>
          <button type="button" className="orb-close" aria-label="Schließen" onClick={() => setFocus(null)}>
            ×
          </button>
          <p className="orb-meta">
            <b>{focusNote.kind.label}</b> · {focusNote.note.author || "ohne Namen"} · {focusNote.note.created}
            {focusNote.note.source && ` · aus ${focusNote.note.source}`}
          </p>
          <h2>{focusNote.title}</h2>
          {sheetQuote && <q>{sheetQuote}</q>}
          <div className="orb-text">
            <Words text={rest} pick={pickTag} />
            {fullBody === null && <span> …</span>}
          </div>
          {(focusNote.note.digest && focusNote.note.digest !== focusNote.quote) ||
          focusNote.note.keywords.length ? (
            <>
              <h3>Was die KI darin sieht</h3>
              {focusNote.note.digest && focusNote.note.digest !== focusNote.quote && (
                <p className="orb-digest">{focusNote.note.digest}</p>
              )}
              {focusNote.note.keywords.length > 0 && (
                <p className="orb-keys">
                  {focusNote.note.keywords.map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setQuery(k);
                        setFocus(null);
                      }}
                    >
                      {k}
                    </button>
                  ))}
                </p>
              )}
            </>
          ) : null}
          {(near.get(focusNote.note.id) || []).length > 0 && (
            <>
              <h3>Verbunden mit</h3>
              <ul>
                {(near.get(focusNote.note.id) || []).map(({ other, reason }) => {
                  const o = byId.get(other);
                  return o ? (
                    <li key={other}>
                      <button type="button" style={{ color: o.kind.color }} onClick={() => show(other)}>
                        {o.title}
                      </button>
                      {reason && <span> — {reason}</span>}
                    </li>
                  ) : null;
                })}
              </ul>
            </>
          )}
          <p className="orb-actions">
            <button type="button" onClick={() => setFocus({ kind: focusNote.kind.id })}>
              mehr {focusNote.kind.label}
            </button>
            <button
              type="button"
              disabled={fullBody === null}
              onClick={() =>
                fullBody !== null && setPanel({ mode: "write", note: focusNote.note, body: fullBody })
              }
            >
              bearbeiten
            </button>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(window.location.href).then(
                  () => setNotice("Der Link ist kopiert."),
                  () => {},
                );
              }}
            >
              Link kopieren
            </button>
            <button type="button" disabled={busy} onClick={() => void remove(focusNote.note)}>
              löschen
            </button>
            <button type="button" onClick={() => setFocus(null)}>
              zurück zum Orb
            </button>
          </p>
        </article>
        </div>
      )}

      {panel && (
        <div
          className="orb-sheet"
          role="dialog"
          aria-label={
            { write: "Text schreiben", hints: "Hinweise der KI", feeds: "Feeds", help: "Wie die Wand funktioniert" }[
              panel.mode
            ]
          }
        >
          {panel.mode === "write" ? (
            <form className="orb-form" onSubmit={save}>
              <h2>{panel.note ? "Text bearbeiten" : "An die Wand schreiben"}</h2>
              <textarea
                name="body"
                defaultValue={panel.body}
                required
                maxLength={maxLength}
                autoFocus
                placeholder={
                  "Ein Satz, ein Aphorismus, ein ganzer Aufsatz – oder ein Artikel, den du hier einfügst.\n\nDie erste Zeile ist die Überschrift. Mit #frage, #idee, #essay, #stimme oder #wissen bestimmst du, wohin der Text im Orb gehört, mit jedem anderen #wort sein Thema."
                }
              />
              <input
                name="author"
                defaultValue={panel.note ? panel.note.author : author}
                maxLength={80}
                placeholder="Dein Name (freiwillig)"
                aria-label="Dein Name"
              />
              <p className="orb-actions">
                <button type="submit" disabled={busy}>
                  {busy ? "wird gespeichert …" : "an die Wand schreiben"}
                </button>
                <button type="button" onClick={closePanel} disabled={busy}>
                  abbrechen
                </button>
              </p>
            </form>
          ) : panel.mode === "hints" ? (
            <>
              <h2>Hinweise der KI</h2>
              <p className="orb-meta">
                {!agent
                  ? ""
                  : !agent.configured
                    ? "Die KI ist auf dem Server noch nicht eingerichtet."
                    : [
                        `${agent.pending} ${agent.pending === 1 ? "Text wartet" : "Texte warten"} aufs Lesen.`,
                        agent.running
                          ? "Die KI liest gerade."
                          : agent.requested
                            ? "Lesen ist angefragt; der Rechner mit der KI holt die Texte beim nächsten Nachfragen ab."
                            : "",
                        agent.lastRun ? `Zuletzt gelesen: ${agent.lastRun}.` : "",
                        agent.lastNote,
                        agent.workerAway
                          ? agent.workerSeen
                            ? `Der Rechner mit der KI hat sich seit ${agent.workerSeen} nicht gemeldet.`
                            : "Der Rechner mit der KI hat sich noch nie gemeldet."
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
              </p>
              <p className="orb-actions">
                <button
                  type="button"
                  disabled={busy || !agent?.configured || agent.requested || agent.running || !agent.pending}
                  onClick={() => void readNow()}
                >
                  {agent?.running ? "die KI liest …" : agent?.requested ? "angefragt" : "KI jetzt lesen lassen"}
                </button>
                <button type="button" onClick={closePanel}>
                  schließen
                </button>
              </p>
              {!hints.length && (
                <p className="orb-meta">Noch keine Hinweise. Sie entstehen, wenn die KI neue Texte gelesen hat.</p>
              )}
              {hints.map((h) => (
                <article className="orb-advice" key={h.id}>
                  <p className="orb-meta">
                    {kindLabel[h.kind]} · {h.created}
                  </p>
                  <h3>{h.title}</h3>
                  <p className="orb-text">{h.body}</p>
                  {h.svg && (
                    // An image cannot run scripts or load anything, whatever the markup says.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img alt={`Skizze: ${h.title}`} src={"data:image/svg+xml;utf8," + encodeURIComponent(h.svg)} />
                  )}
                  <p className="orb-actions">
                    {h.sources
                      .map((id) => byId.get(id))
                      .filter((p): p is Placed => !!p)
                      .map((p) => (
                        <button key={p.note.id} type="button" onClick={() => show(p.note.id)}>
                          {p.title}
                        </button>
                      ))}
                    <button type="button" onClick={() => void dismiss(h)}>
                      erledigt
                    </button>
                  </p>
                </article>
              ))}
            </>
          ) : panel.mode === "feeds" ? (
            <>
              <h2>Aus dem Netz</h2>
              <p className="orb-text">
                Die Wand holt sich einmal am Tag neue Artikel aus diesen Feeds und hängt sie mit Titel, Anriss und
                Link auf, ganz außen im Orb. Die KI liest sie mit.
              </p>
              <p className="orb-actions">
                <button
                  type="button"
                  disabled={busy || !feeds.length}
                  onClick={() => void feedAction({ action: "pull" })}
                >
                  {busy ? "wird abgerufen …" : "jetzt abrufen"}
                </button>
                <button type="button" onClick={closePanel}>
                  schließen
                </button>
              </p>
              {feeds.map((f) => (
                <article className="orb-advice" key={f.id}>
                  <h3>{f.title || f.url}</h3>
                  <p className="orb-meta">
                    {f.url}
                    <br />
                    {f.lastChecked ? `Zuletzt abgerufen: ${f.lastChecked}` : "Noch nicht abgerufen"}
                    {f.lastError && ` · ${f.lastError}`}
                  </p>
                  <p className="orb-actions">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        window.confirm("Diesen Feed entfernen? Schon aufgehängte Artikel bleiben.") &&
                        void feedAction({ action: "remove", id: f.id }, "Feed entfernt.")
                      }
                    >
                      entfernen
                    </button>
                  </p>
                </article>
              ))}
              <form
                className="orb-advice orb-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const url = String(new FormData(form).get("url") || "").trim();
                  void feedAction({ action: "add", url }, "Feed hinzugefügt.").then((ok) => ok && form.reset());
                }}
              >
                <h3>Feed hinzufügen</h3>
                <input
                  name="url"
                  type="url"
                  required
                  maxLength={300}
                  placeholder="https://…/feed (RSS oder Atom)"
                  aria-label="Adresse des Feeds"
                />
                <p className="orb-actions">
                  <button type="submit" disabled={busy}>
                    hinzufügen
                  </button>
                </p>
              </form>
            </>
          ) : (
            <>
              <h2>Eine digitale Klowand der Intelligenz</h2>
              <div className="orb-text">
                {help.split("\n\n").map((para, i) => (
                  <p key={i}>
                    <Words text={para} pick={() => {}} />
                  </p>
                ))}
              </div>
              <p className="orb-actions">
                <button type="button" onClick={closePanel}>
                  schließen
                </button>
              </p>
            </>
          )}
        </div>
      )}

      <nav className="orb-bar orb-kinds" aria-label="Kategorien">
        {centres.map(({ kind: k }) => (
          <button
            key={k.id}
            type="button"
            style={{ ["--c" as string]: k.color }}
            className={focus && "kind" in focus && focus.kind === k.id ? "is-on" : ""}
            aria-pressed={!!focus && "kind" in focus && focus.kind === k.id}
            onClick={() => {
              setPanel(null);
              setFocus(focus && "kind" in focus && focus.kind === k.id ? null : { kind: k.id });
            }}
          >
            {k.label} <span>{counts.get(k.id)}</span>
          </button>
        ))}
        {focus && (
          <button type="button" className="orb-all" onClick={() => setFocus(null)}>
            ganzer Orb
          </button>
        )}
      </nav>
      <p className="orb-bar orb-hint">
        ziehen: drehen · scrollen: näher · Punkt antippen: lesen · Datei auf den Orb ziehen: hochladen</p>
      <p className="orb-bar orb-hint orb-hint-right">
        innen das Grundsätzliche, außen das Erlebte
      </p>

      {error && (
        <p className="orb-bar orb-alert is-error" role="alert">
          {error}{" "}
          <button type="button" onClick={() => setError("")}>
            schließen
          </button>
        </p>
      )}
      {notice && !error && (
        <p className="orb-bar orb-alert" role="status">
          {notice}{" "}
          <button type="button" onClick={() => setNotice("")}>
            schließen
          </button>
        </p>
      )}
      {!loaded && !error && <p className="orb-empty">Der Orb sammelt die Texte …</p>}
      {loaded && !notes.length && !error && !panel && (
        <p className="orb-empty">
          Die Wand ist noch leer.{" "}
          <button type="button" onClick={() => setPanel({ mode: "write", body: "" })}>
            Schreib den ersten Gedanken
          </button>{" "}
          oder zieh ein Dokument hierher.
        </p>
      )}
    </div>
  );
}
