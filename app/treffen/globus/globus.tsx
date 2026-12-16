"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { farbe, type Welt } from "@/lib/treffen-fragen";
import "./globus.css";

const REFRESH = 15_000;
/** How long a chosen guest stays in front before the globe turns on. */
const HOLD = 45_000;
/** Names shown at once; more than this and nobody can read any of them. */
const LABELS = 26;
/** Suggested meetings, meetings that happened, and the chosen guest's own. */
const PLAIN = 0x8a8fa0;
const MET = 0x22b573;
const OWN = 0xff5a4e;
const FOV = 30;
/** How far the camera stands back on a wide screen. */
const FAR = 4.7;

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
  const lift = 0.012 + 0.07 * (angle / Math.PI);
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

/** A light, softly lit ball with a hint of colour at its edge: the light stays with the room while the globe turns under it. */
const BODY = {
  vertexShader: `varying vec3 vNormal; varying vec3 vView;
    void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vNormal = normalize(normalMatrix * normal); vView = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec3 vNormal; varying vec3 vView;
    void main() {
      vec3 n = normalize(vNormal);
      float light = clamp(dot(n, normalize(vec3(-0.55, 0.65, 0.6))) * 0.5 + 0.5, 0.0, 1.0);
      float rim = pow(1.0 - clamp(dot(n, normalize(vView)), 0.0, 1.0), 3.2);
      vec3 color = mix(vec3(0.93, 0.90, 0.875), vec3(1.0, 1.0, 1.0), light * light);
      // Warm on the lit side, cool in the shade, like a ball in daylight.
      vec3 edge = mix(vec3(0.62, 0.80, 1.0), vec3(1.0, 0.72, 0.60), light);
      gl_FragColor = vec4(mix(color, edge, rim * 0.85), 1.0);
    }`,
};

/** The glow around the ball: strongest at its edge, gone a little further out. */
const HALO = {
  vertexShader: `varying vec3 vNormal;
    void main() { vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec3 vNormal; uniform float edge;
    void main() { float d = clamp(-normalize(vNormal).z / edge, 0.0, 1.0); gl_FragColor = vec4(vec3(1.0, 0.78, 0.62), pow(d, 3.0) * 0.42); }`,
};

/** Guests as coloured dots with a soft edge. */
const LIGHTS = {
  vertexShader: `attribute float size; attribute vec4 tint; attribute float beat; uniform float scale; uniform float time; varying vec4 vTint;
    void main() {
      vTint = tint;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = size * (1.0 + beat * 0.16 * sin(time * 2.2)) * scale / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `varying vec4 vTint;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float core = smoothstep(0.46, 0.36, d);
      float glow = exp(-d * d * 4.0) * 0.3 * smoothstep(1.0, 0.7, d);
      gl_FragColor = vec4(vTint.rgb, min(1.0, core + glow) * vTint.a);
    }`,
};

/** Arcs fade towards their ends, and a small light travels along each one. */
const ARCS = {
  vertexShader: `attribute float along; attribute float seed; varying float vAlong; varying float vSeed; varying float vFacing;
    void main() { vAlong = along; vSeed = seed; vFacing = normalize(normalMatrix * normalize(position)).z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 tint; uniform float strength; uniform float time; uniform float speed; varying float vAlong; varying float vSeed; varying float vFacing;
    void main() {
      // Arcs soften towards the edge of the ball, so its outline stays clean.
      float front = smoothstep(0.28, 0.72, vFacing);
      float body = 0.25 + 0.75 * sin(3.14159 * vAlong);
      float at = fract(time * speed * (0.7 + 0.6 * vSeed) + vSeed * 7.0);
      float spark = exp(-pow((vAlong - at) * 9.0, 2.0));
      gl_FragColor = vec4(tint, (strength * body + spark * min(1.0, strength * 4.0)) * front);
    }`,
};

function createScene(canvas: HTMLCanvasElement, layer: HTMLElement, still: boolean): Scene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const ratio = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(ratio);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 20);
  camera.position.set(0, 0, FAR);
  const globe = new THREE.Group();
  scene.add(globe);

  const clock = { value: 0 };
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.985, 96, 64), new THREE.ShaderMaterial(BODY));
  const haloSize = 1.16;
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(haloSize, 64, 48),
    new THREE.ShaderMaterial({ ...HALO, uniforms: { edge: { value: Math.sqrt(1 - 1 / (haloSize * haloSize)) } }, side: THREE.BackSide, transparent: true, blending: THREE.NormalBlending, depthWrite: false }),
  );
  scene.add(halo);

  // Fine lines of latitude and longitude, barely there: they make the turning readable when few guests are on the globe.
  const lines: number[] = [];
  const ring = (at: (t: number) => THREE.Vector3) => {
    for (let i = 0; i < 96; i++) lines.push(...at((i / 96) * Math.PI * 2).toArray(), ...at(((i + 1) / 96) * Math.PI * 2).toArray());
  };
  for (let m = 0; m < 12; m++) {
    const turn = (m / 12) * Math.PI;
    ring((t) => new THREE.Vector3(Math.cos(t) * Math.cos(turn), Math.sin(t), Math.cos(t) * Math.sin(turn)).multiplyScalar(0.99));
  }
  for (let p = 1; p < 8; p++) {
    const y = Math.cos((p / 8) * Math.PI);
    const r = Math.sqrt(1 - y * y);
    ring((t) => new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r).multiplyScalar(0.99));
  }
  const gridGeometry = new THREE.BufferGeometry();
  gridGeometry.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
  const grid = new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({ color: 0x5a4a3a, transparent: true, opacity: 0.07 }));
  globe.add(body, grid);

  const lightMaterial = new THREE.ShaderMaterial({ ...LIGHTS, uniforms: { scale: { value: 1 }, time: clock }, transparent: true, blending: THREE.NormalBlending, depthWrite: false });
  const arcLook = (tint: number, strength: number, speed: number) =>
    new THREE.ShaderMaterial({
      ...ARCS,
      uniforms: { tint: { value: new THREE.Color(tint).convertLinearToSRGB() }, strength: { value: strength }, speed: { value: still ? 0 : speed }, time: clock },
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
  const arcMaterial = arcLook(PLAIN, 0.16, 0.16);
  // Meetings that have happened carry the colour.
  const metMaterial = arcLook(MET, 0.55, 0.16);
  const brightMaterial = arcLook(OWN, 0.95, 0.32);
  let dots: THREE.Points | null = null;
  let arcs: THREE.LineSegments | null = null;
  let metArcs: THREE.LineSegments | null = null;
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
    const along: number[] = [];
    const seed: number[] = [];
    for (const [a, b] of pairs) {
      const points = arc(places[a]!, places[b]!);
      // The same pair always gets the same rhythm.
      const own = ((a * 7919 + b * 104729) % 1000) / 1000;
      for (let i = 0; i < points.length - 1; i++) {
        flat.push(...points[i]!.toArray(), ...points[i + 1]!.toArray());
        along.push(i / (points.length - 1), (i + 1) / (points.length - 1));
        seed.push(own, own);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(flat, 3));
    geometry.setAttribute("along", new THREE.Float32BufferAttribute(along, 1));
    geometry.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 1));
    return geometry;
  };
  const pairs = (which?: boolean) =>
    welt.links.flatMap((link) => {
      const x = index.get(link.guests[0]);
      const y = index.get(link.guests[1]);
      return x === undefined || y === undefined || x === y || (which !== undefined && link.done !== which) ? [] : [[x, y] as [number, number]];
    });

  // On a small screen the same hairlines would cover the globe, so they are drawn fainter there.
  let thin = 1;
  const paint = () => {
    if (!dots) return;
    const size = dots.geometry.getAttribute("size") as THREE.BufferAttribute;
    const tint = dots.geometry.getAttribute("tint") as THREE.BufferAttribute;
    const beat = dots.geometry.getAttribute("beat") as THREE.BufferAttribute;
    const color = new THREE.Color();
    welt.guests.forEach((guest, i) => {
      const lit = chosen === i || partners.has(i);
      // With someone chosen, everyone else steps back.
      const calm = chosen !== null && !lit ? 0.3 : 1;
      size.setX(i, chosen === i ? 0.1 : lit ? 0.075 : guest.present ? 0.05 : 0.034);
      // Everyone keeps their own colour; who is not there yet is paler.
      color.set(farbe(guest.id)).convertLinearToSRGB();
      tint.setXYZW(i, color.r, color.g, color.b, (lit ? 1 : guest.present ? 1 : 0.4) * calm);
      beat.setX(i, chosen === i && !still ? 1 : 0);
    });
    size.needsUpdate = tint.needsUpdate = beat.needsUpdate = true;
    if (bright) {
      globe.remove(bright);
      bright.geometry.dispose();
      bright = null;
    }
    if (chosen !== null && partners.size) {
      bright = new THREE.LineSegments(segments([...partners].map((other) => [chosen!, other])), brightMaterial);
      globe.add(bright);
    }
    arcMaterial.uniforms.strength!.value = (chosen === null ? 0.16 : 0.05) * thin;
    metMaterial.uniforms.strength!.value = (chosen === null ? 0.55 : 0.12) * thin;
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
        dots.geometry.dispose();
      }
      const geometry = new THREE.BufferGeometry();
      const count = next.guests.length;
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(places.flatMap((spot) => spot.toArray()), 3));
      geometry.setAttribute("size", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
      geometry.setAttribute("tint", new THREE.Float32BufferAttribute(new Float32Array(count * 4), 4));
      geometry.setAttribute("beat", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
      dots = new THREE.Points(geometry, lightMaterial);
      globe.add(dots);
    }
    if (arcs) {
      globe.remove(arcs);
      arcs.geometry.dispose();
    }
    if (metArcs) {
      globe.remove(metArcs);
      metArcs.geometry.dispose();
    }
    arcs = new THREE.LineSegments(segments(pairs(false)), arcMaterial);
    metArcs = new THREE.LineSegments(segments(pairs(true)), metMaterial);
    globe.add(arcs, metArcs);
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
      const front = new THREE.Vector3(0, 0.16, 1).normalize();
      target = new THREE.Quaternion().setFromUnitVectors(places[chosen]!, front);
    } else target = null;
    paint();
  };

  let reach = FAR;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement!;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    // Keep the whole globe in view on narrow screens too.
    reach = camera.aspect < 1 ? FAR / camera.aspect : FAR;
    camera.updateProjectionMatrix();
    lightMaterial.uniforms.scale!.value = (h * ratio) / (2 * Math.tan((FOV * Math.PI) / 360));
    thin = Math.min(1, Math.max(0.4, Math.min(w, h) / 900));
    paint();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas.parentElement!);
  resize();
  camera.position.z = reach * 1.12;

  // The globe can be turned by hand and keeps a little of the push.
  const push = { x: 0, y: 0 };
  let held: { id: number; x: number; y: number } | null = null;
  let touched = -Infinity;
  const turn = new THREE.Quaternion();
  const across = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const rotate = (dx: number, dy: number) => {
    globe.quaternion.premultiply(turn.setFromAxisAngle(up, dx)).premultiply(turn.setFromAxisAngle(across, dy)).normalize();
  };
  const down = (e: PointerEvent) => {
    held = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    target = null;
    push.x = push.y = 0;
  };
  const move = (e: PointerEvent) => {
    if (!held || held.id !== e.pointerId) return;
    const k = 2.6 / Math.max(1, canvas.clientHeight);
    push.x = (e.clientX - held.x) * k;
    push.y = (e.clientY - held.y) * k;
    rotate(push.x, push.y);
    held.x = e.clientX;
    held.y = e.clientY;
    touched = performance.now();
  };
  const release = (e: PointerEvent) => {
    if (held?.id === e.pointerId) held = null;
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  const world = new THREE.Vector3();
  let last = performance.now();
  let frame = 0;
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    clock.value += dt;
    if (target) globe.quaternion.slerp(target, 1 - Math.exp(-dt * 2.6));
    else if (!held) {
      if (Math.abs(push.x) + Math.abs(push.y) > 1e-4) {
        rotate(push.x, push.y);
        const drag = Math.exp(-dt * 3.2);
        push.x *= drag;
        push.y *= drag;
      }
      // After a push the slow turning comes back gently.
      if (!still) rotate(dt * 0.06 * Math.min(1, Math.max(0, (now - touched - 1200) / 2500)), 0);
    }
    // A chosen guest brings the globe a little closer.
    camera.position.z += ((chosen === null ? reach : reach * 0.94) - camera.position.z) * (1 - Math.exp(-dt * 2.2));
    globe.updateMatrixWorld();
    renderer.render(scene, camera);

    // Names: the chosen guest and the people they met first, then whoever is closest to the room.
    const { clientWidth: w, clientHeight: h } = canvas;
    const seen: { i: number; z: number; x: number; y: number; rank: number }[] = [];
    for (let i = 0; i < places.length; i++) {
      world.copy(places[i]!).applyQuaternion(globe.quaternion);
      const z = world.z;
      if (z < 0.3) continue;
      const rank = chosen === i ? 2 : partners.has(i) ? 1 : 0;
      if (chosen !== null && rank === 0 && z < 0.82) continue;
      world.multiplyScalar(1.03).project(camera);
      seen.push({ i, z, x: (world.x * 0.5 + 0.5) * w, y: (-world.y * 0.5 + 0.5) * h, rank });
    }
    seen.sort((a, b) => b.rank - a.rank || b.z - a.z);
    const taken: { x: number; y: number; rank: number }[] = [];
    let used = 0;
    for (const entry of seen) {
      if (used >= LABELS) break;
      // Two names on top of each other help nobody; the nearer one wins.
      // The chosen name is set larger and needs more room around it.
      if (entry.rank === 0 && taken.some((other) => Math.abs(other.y - entry.y) < (other.rank === 2 ? 40 : 22) && entry.x - other.x < (other.rank === 2 ? 400 : 160) && other.x - entry.x < 160)) continue;
      taken.push(entry);
      const el = labels[used++]!;
      const guest = welt.guests[entry.i]!;
      if (el.textContent !== guest.name) el.textContent = guest.name;
      el.dataset.rank = String(entry.rank);
      el.style.opacity = String(entry.rank ? 1 : Math.min(0.78, (entry.z - 0.3) * 1.5));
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
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", release);
      canvas.removeEventListener("pointercancel", release);
      labels.forEach((el) => el.remove());
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const material = mesh.material as THREE.Material | undefined;
        material?.dispose?.();
      });
      [lightMaterial, arcMaterial, metMaterial, brightMaterial].forEach((material) => material.dispose());
      renderer.dispose();
    },
  };
}

/** The globe for the big screen. Without an event the first picture stays, for the example. */
export function Globus({ event, initial }: { event: string; initial: Welt }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const scene = useRef<Scene | null>(null);
  const [welt, setWelt] = useState<Welt>(initial);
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
  /** The chosen guest's meetings, the ones still ahead first. */
  const own = useMemo(() => {
    if (!person) return [];
    const names = new Map(welt.guests.map((guest) => [guest.id, guest.name]));
    return welt.links
      .filter((link) => link.guests.includes(person.id))
      .map((link) => ({ id: link.id, name: names.get(link.guests[0] === person.id ? link.guests[1] : link.guests[0]) ?? "", question: link.questions[0] ?? "", done: link.done }))
      .filter((entry) => entry.name)
      .sort((a, b) => Number(a.done) - Number(b.done));
  }, [person, welt]);
  const pick = (id: string) => {
    setChosen(id);
    setQuery("");
    find.current?.blur();
  };
  const present = welt.guests.filter((guest) => guest.present).length;
  const happened = welt.links.filter((link) => link.done).length;

  return (
    <main className="gl" data-chosen={person ? "" : undefined}>
      <div className="gl-stage">
        <canvas ref={canvas} aria-label={`Globus mit ${welt.guests.length} Gästen`} />
        <div ref={layer} className="gl-names" aria-hidden="true" />
      </div>

      <header className="gl-top">
        <p className="gl-mark">
          E23<span>.</span>
        </p>
        <h1>{welt.name || "Treffen"}</h1>
      </header>

      <section className="gl-focus" aria-live="polite">
        {problem && <p className="gl-problem">{problem}</p>}
        {person ? (
          <div className="gl-card" key={person.id}>
            <p className="gl-eyebrow">{own.length ? "Triff heute" : "Noch niemand vorgeschlagen"}</p>
            <h2>{person.name}</h2>
            {own.length ? (
              <ul className="gl-met">
                {own.slice(0, 4).map((entry) => (
                  <li key={entry.id} data-done={entry.done ? "" : undefined}>
                    <b>{entry.name}</b>
                    {entry.done ? <small>Getroffen</small> : <q>{entry.question}</q>}
                  </li>
                ))}
                {own.length > 4 && <li className="gl-quiet">und {own.length - 4} weitere</li>}
              </ul>
            ) : (
              <p>Scanne das Namensschild von jemandem, den du noch nicht kennst. Dann erscheint hier euer Bogen.</p>
            )}
            <button type="button" className="gl-back" onClick={() => setChosen(null)}>
              Fertig
            </button>
          </div>
        ) : (
          <div className="gl-hero" key="hero">
            <h2>
              Wen solltest du <em>treffen?</em>
            </h2>
            <p>Jeder Punkt ist ein Gast, jeder Bogen eine Begegnung, die wir vorschlagen. Finde dich.</p>
          </div>
        )}
      </section>

      <div className="gl-find">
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
        <label>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="m13 13 4.5 4.5" />
          </svg>
          <input
            ref={find}
            type="search"
            value={query}
            placeholder="Finde dich"
            aria-label="Namen suchen"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && found[0]) pick(found[0].id);
            }}
          />
        </label>
      </div>

      <dl className="gl-stats">
        <div>
          <dd>{welt.guests.length}</dd>
          <dt>Gäste</dt>
        </div>
        <div>
          <dd>{present}</dd>
          <dt>sind da</dt>
        </div>
        <div>
          <dd>{welt.links.length}</dd>
          <dt>Verbindungen</dt>
        </div>
        <div>
          <dd>{happened}</dd>
          <dt>getroffen</dt>
        </div>
      </dl>
    </main>
  );
}
