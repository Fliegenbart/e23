"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Link, Note, WallData } from "@/lib/wall-shared";
import { allKinds, kindOf, type Kind, type KindId } from "./kinds";

/**
 * The wall as an orb: every text a point on or inside a sphere. How deep it
 * sits says how fundamental it is; the AI's links run as arcs through the
 * inside. Only reads: nothing here writes to the wall.
 */

type Placed = {
  note: Note;
  kind: Kind;
  pos: [number, number, number];
  title: string;
  quote: string;
};
type Focus = { kind: KindId } | { note: string } | null;

const R = 10;
const PAPER = "#f4f0e4";

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Point i of n spread evenly over the unit sphere. */
function fib(i: number, n: number): [number, number, number] {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(1 - y * y);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(a) * r, y, Math.sin(a) * r];
}
const norm = ([x, y, z]: [number, number, number]): [number, number, number] => {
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
    .trim();
const title = (body: string) => clean(body.split("\n", 1)[0]).slice(0, 90);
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
    const t = theme ? fib(hash(theme) % 97, 97) : ([0, 0, 0] as [number, number, number]);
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

export function Orb() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [error, setError] = useState("");
  const [hover, setHover] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus>(null);
  const [full, setFull] = useState<{ id: string; body: string } | null>(null);
  const mount = useRef<HTMLDivElement>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const centresRef = useRef(new Map<string, [number, number, number]>());
  // The scene lives outside React; these hand it what React decides.
  const api = useRef<{
    fly: (to: [number, number, number], distance: number) => void;
    shade: (lit: Set<string> | null, hot: Set<string>) => void;
    reset: () => void;
    /** Moves the picture left by this many pixels, to make room for a sheet. */
    aside: (px: number) => void;
    /** Holds the slow turn while something is under the mouse. */
    hold: (on: boolean) => void;
  } | null>(null);

  useEffect(() => {
    fetch("/api/wand", { cache: "no-store" })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok)
          throw new Error(
            r.status === 401
              ? "Deine Sitzung ist abgelaufen. Bitte melde dich auf der Startseite erneut an."
              : body.error || "Die Wand ist gerade nicht erreichbar.",
          );
        return body as WallData;
      })
      .then((d) => {
        setNotes(d.notes);
        setLinks(d.links);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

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
          const c = ps.reduce(
            (a, p) => [a[0] + p.pos[0], a[1] + p.pos[1], a[2] + p.pos[2]],
            [0, 0, 0],
          );
          return { kind: k, pos: c.map((v) => v / ps.length) as [number, number, number] };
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

  // What is lit: a kind and everything tied to it, or a text and its neighbours.
  const lit = useMemo(() => {
    if (!focus) return null;
    if ("kind" in focus) return new Set(placed.filter((p) => p.kind.id === focus.kind).map((p) => p.note.id));
    return new Set([focus.note, ...(near.get(focus.note) || []).map((n) => n.other)]);
  }, [focus, placed, near]);

  // Build the scene once the texts are there.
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
            return new THREE.Vector3(
              Math.cos(a) * Math.cos(b) * r,
              Math.sin(a) * r,
              Math.cos(a) * Math.sin(b) * r,
            );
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
        m.position.set(...p.pos);
        m.userData.id = p.note.id;
        scene.add(m);
        dots.set(p.note.id, m);
      }

      // The AI's links: arcs that bow through the inside of the orb.
      const arcs: { a: string; b: string; line: InstanceType<typeof THREE.Line> }[] = [];
      for (const l of links) {
        const a = byId.get(l.a), b = byId.get(l.b);
        if (!a || !b) continue;
        const va = new THREE.Vector3(...a.pos), vb = new THREE.Vector3(...b.pos);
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
        const w = el.clientWidth, h = el.clientHeight;
        home = Math.min(58, w < h ? 23 / (w / h) : 30);
        renderer.setSize(w, h);
        camera.aspect = w / h;
        if (shift) camera.setViewOffset(w, h, shift, 0, w, h);
        else camera.clearViewOffset();
        camera.updateProjectionMatrix();
      };
      size();
      camera.position.setLength(home);
      const ro = new ResizeObserver(size);
      ro.observe(el);

      // Hover and tap: a tap is a press that hardly moved.
      const ray = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const pick = (e: PointerEvent) => {
        const r = renderer.domElement.getBoundingClientRect();
        pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(pointer, camera);
        const hit = ray.intersectObjects([...dots.values()].filter((d) => d.visible))[0];
        return hit ? (hit.object.userData.id as string) : null;
      };
      let down: { x: number; y: number } | null = null;
      let idle = 0;
      const onMove = (e: PointerEvent) => {
        if (e.pointerType === "mouse") setHover(pick(e));
      };
      const onDown = (e: PointerEvent) => {
        down = { x: e.clientX, y: e.clientY };
      };
      const onUp = (e: PointerEvent) => {
        if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) {
          const id = pick(e);
          if (id) setFocus({ note: id });
        }
        down = null;
      };
      const canvas = renderer.domElement;
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointerup", onUp);
      controls.addEventListener("start", () => {
        controls.autoRotate = false;
        idle = performance.now();
      });

      // Flying: the camera glides to look at a point from a given distance.
      let flight: {
        from: InstanceType<typeof THREE.Vector3>;
        to: InstanceType<typeof THREE.Vector3>;
        targetFrom: InstanceType<typeof THREE.Vector3>;
        target: InstanceType<typeof THREE.Vector3>;
        start: number;
      } | null = null;
      let focused = false;
      let held = false;
      api.current = {
        aside(px) {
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
          idle = performance.now();
        },
        shade(litSet, hot) {
          for (const [id, d] of dots) {
            const m = d.material as InstanceType<typeof THREE.MeshBasicMaterial>;
            m.opacity = !litSet || litSet.has(id) ? 1 : 0.07;
            d.scale.setScalar((d.userData.base ??= d.scale.x) * (hot.has(id) ? 1.35 : 1));
          }
          for (const { a, b, line } of arcs) {
            const m = line.material as InstanceType<typeof THREE.LineBasicMaterial>;
            m.opacity = hot.has(a) || hot.has(b) ? 0.95 : !litSet ? 0.55 : litSet.has(a) && litSet.has(b) ? 0.6 : 0.03;
          }
        },
      };

      const v = new THREE.Vector3();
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
        if (!focused && !controls.autoRotate && idle && now - idle > 8000) controls.autoRotate = true;
        const turning = controls.autoRotate;
        if (held) controls.autoRotate = false;
        controls.update();
        controls.autoRotate = turning;
        // The far side of the orb fades, wherever the camera is.
        const d = camera.position.distanceTo(controls.target);
        fog.near = d - 2;
        fog.far = d + 2.4 * R;
        renderer.render(scene, camera);
        // Labels in the air follow their point; those behind the core fade.
        const w = el.clientWidth, h = el.clientHeight;
        for (const [key, node] of labels.current) {
          const at = key.startsWith("kind:")
            ? centresRef.current.get(key.slice(5))
            : byId.get(key)?.pos;
          if (!at) continue;
          v.set(...at).project(camera);
          const behind = v.z > 1;
          const depth = camera.position.distanceTo(new THREE.Vector3(...at));
          node.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
          node.style.opacity = behind ? "0" : String(Math.max(0.25, Math.min(1, 1.6 - depth / 40)));
        }
      };
      frame = requestAnimationFrame(tick);

      cleanup = () => {
        cancelAnimationFrame(frame);
        ro.disconnect();
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointerup", onUp);
        controls.dispose();
        scene.traverse((o) => {
          const any = o as unknown as { geometry?: { dispose(): void }; material?: { dispose(): void } };
          any.geometry?.dispose();
          any.material?.dispose();
        });
        renderer.dispose();
        canvas.remove();
        api.current = null;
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

  // Tell the scene what is lit and where to fly.
  useEffect(() => {
    const hot = new Set<string>();
    if (hover) hot.add(hover);
    if (focus && "note" in focus) hot.add(focus.note);
    api.current?.shade(lit, hot);
    api.current?.hold(!!hover);
  }, [lit, hover, focus, placed]);
  useEffect(() => {
    if (!api.current) return;
    if (!focus) return api.current.reset();
    if ("kind" in focus) {
      const c = centres.find((x) => x.kind.id === focus.kind);
      const spread = Math.max(
        3,
        ...placed
          .filter((p) => p.kind.id === focus.kind)
          .map((p) => Math.hypot(p.pos[0] - c!.pos[0], p.pos[1] - c!.pos[1], p.pos[2] - c!.pos[2])),
      );
      if (c) api.current.fly(c.pos, spread * 2.6 + 4);
    } else {
      const p = byId.get(focus.note);
      if (p) api.current.fly(p.pos, 11);
    }
  }, [focus, centres, placed, byId]);

  // On a wide screen the sheet takes the right side; the orb moves over.
  useEffect(() => {
    const wide = window.innerWidth > 700;
    api.current?.aside(focus && "note" in focus && wide ? Math.min(220, window.innerWidth * 0.18) : 0);
  }, [focus]);

  // The full text of the text in focus, read on demand.
  const focusNote = focus && "note" in focus ? byId.get(focus.note) : undefined;
  useEffect(() => {
    if (!focusNote || !focusNote.note.long) return;
    let alive = true;
    fetch("/api/wand?id=" + focusNote.note.id, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && d?.body && setFull({ id: focusNote.note.id, body: d.body }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [focusNote]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && setFocus(null);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  // Which texts carry a title in the air: the lit ones, or the hovered one.
  const named = lit ? [...lit] : [];
  if (hover && !named.includes(hover)) named.push(hover);
  const ref = (key: string) => (node: HTMLElement | null) => {
    if (node) labels.current.set(key, node);
    else labels.current.delete(key);
  };
  const hovered = hover ? byId.get(hover) : undefined;
  const body = focusNote
    ? full?.id === focusNote.note.id
      ? full.body
      : focusNote.note.body
    : "";

  return (
    <div className="orb">
      <div ref={mount} className={`orb-stage${hover ? " is-hover" : ""}`} />

      <div className="orb-air" aria-hidden="true">
        {centres.map((c) => (
          <span
            key={c.kind.id}
            ref={ref("kind:" + c.kind.id)}
            className={`orb-kind${focus && !("kind" in focus && focus.kind === c.kind.id) ? " is-dim" : ""}`}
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

      {hovered && hovered.note.id !== focusNote?.note.id && (
        <aside className="orb-peek" style={{ borderColor: hovered.kind.color }}>
          <b style={{ color: hovered.kind.color }}>{hovered.kind.label}</b>
          <strong>{hovered.title}</strong>
          {hovered.quote && <q>{hovered.quote}</q>}
          <small>{hovered.note.author || "ohne Namen"}</small>
        </aside>
      )}

      <header className="orb-bar orb-top">
        <a href="/" className="orb-home">E23</a>
        <strong>Die Wand</strong>
        <em>als Orb</em>
        <span>
          {notes.length} {notes.length === 1 ? "Text" : "Texte"} · {links.length}{" "}
          {links.length === 1 ? "Verbindung" : "Verbindungen"}
        </span>
        <a href="/wand">zur flachen Wand</a>
      </header>

      {focusNote && (
        <article className="orb-sheet" style={{ ["--c" as string]: focusNote.kind.color }}>
          <p className="orb-meta">
            <b>{focusNote.kind.label}</b> · {focusNote.note.author || "ohne Namen"} ·{" "}
            {focusNote.note.created}
          </p>
          <h2>{focusNote.title}</h2>
          {focusNote.quote && <q>{focusNote.quote}</q>}
          <div className="orb-text">{clean(body.split("\n").slice(1).join("\n")).slice(0, 4000)}</div>
          {focusNote.note.keywords.length > 0 && (
            <p className="orb-meta">{focusNote.note.keywords.join(" · ")}</p>
          )}
          {(near.get(focusNote.note.id) || []).length > 0 && (
            <>
              <h3>Verbunden mit</h3>
              <ul>
                {(near.get(focusNote.note.id) || []).map(({ other, reason }) => {
                  const o = byId.get(other);
                  return o ? (
                    <li key={other}>
                      <button type="button" style={{ color: o.kind.color }} onClick={() => setFocus({ note: other })}>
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
            <button type="button" onClick={() => setFocus(null)}>
              zurück zum Orb
            </button>
          </p>
        </article>
      )}

      <nav className="orb-bar orb-kinds" aria-label="Kategorien">
        {centres.map(({ kind: k }) => (
          <button
            key={k.id}
            type="button"
            style={{ ["--c" as string]: k.color }}
            className={focus && "kind" in focus && focus.kind === k.id ? "is-on" : ""}
            aria-pressed={!!focus && "kind" in focus && focus.kind === k.id}
            onClick={() =>
              setFocus(focus && "kind" in focus && focus.kind === k.id ? null : { kind: k.id })
            }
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
        ziehen: drehen · scrollen oder zwei Finger: näher · Punkt antippen: eintauchen · innen
        liegt das Grundsätzliche, außen das Erlebte
      </p>

      {error && <p className="orb-error" role="alert">{error}</p>}
      {!error && !notes.length && <p className="orb-empty">Der Orb sammelt die Texte …</p>}
    </div>
  );
}
