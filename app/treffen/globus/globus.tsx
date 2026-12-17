"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { farbe, OHNE_WELT, weltFarben, type Welt } from "@/lib/treffen-fragen";

/** With worlds a guest has the colour of their world; without, a colour of their own. */
function faerbung(welt: Welt) {
  const palette = weltFarben(welt.guests.map((guest) => guest.welt));
  const of = new Map(welt.guests.map((guest) => [guest.id, palette.size ? (palette.get(guest.welt ?? "") ?? OHNE_WELT) : farbe(guest.id)]));
  return { palette, colour: (id: string) => of.get(id) ?? OHNE_WELT };
}
import "./globus.css";

const REFRESH = 15_000;
/** How long a chosen guest stays in front before the globe turns on. */
const HOLD = 45_000;
/** Names shown at once; more than this and nobody can read any of them. */
const LABELS = 26;
/** How long one suggested pair stays in the light. */
const SPOT = 7_000;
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
function arc(a: THREE.Vector3, b: THREE.Vector3, steps = 40) {
  const angle = a.angleTo(b);
  const lift = 0.014 + 0.11 * (angle / Math.PI);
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
  /** Lights one suggested pair that faces the room and says which; null if there is none or someone is chosen. */
  spotlight(on: boolean): [string, string] | null;
  dispose(): void;
};

/** A ball of milky glass: light, with a hint of colour at its edge, and the far side shining through. */
const BODY = {
  vertexShader: `varying vec3 vNormal; varying vec3 vView;
    void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vNormal = normalize(normalMatrix * normal); vView = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec3 vNormal; varying vec3 vView;
    void main() {
      vec3 n = normalize(vNormal);
      float light = clamp(dot(n, normalize(vec3(-0.55, 0.65, 0.6))) * 0.5 + 0.5, 0.0, 1.0);
      float rim = pow(1.0 - clamp(dot(n, normalize(vView)), 0.0, 1.0), 2.6);
      vec3 color = mix(vec3(0.945, 0.915, 0.89), vec3(1.0), light * light);
      // Warm on the lit side, cool in the shade, like a ball in daylight.
      vec3 edge = mix(vec3(0.60, 0.78, 1.0), vec3(1.0, 0.70, 0.58), light);
      // A soft highlight where the light meets the glass.
      float shine = pow(clamp(dot(n, normalize(vec3(-0.45, 0.6, 0.66))), 0.0, 1.0), 26.0) * 0.5;
      gl_FragColor = vec4(mix(color, edge, rim * 0.8) + shine, 0.8 + 0.2 * rim);
    }`,
};

/** The glow around the ball: strongest at its edge, gone a little further out. */
const HALO = {
  vertexShader: `varying vec3 vNormal;
    void main() { vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec3 vNormal; uniform float edge;
    void main() { float d = clamp(-normalize(vNormal).z / edge, 0.0, 1.0); gl_FragColor = vec4(vec3(1.0, 0.76, 0.6), pow(d, 3.0) * 0.45); }`,
};

/** Guests as coloured dots with a white rim, like pins. `back` draws the ones on the far side, smaller. */
const DOTS = {
  vertexShader: `attribute float size; attribute vec4 tint; attribute float beat; uniform float scale; uniform float time; uniform float back; varying vec4 vTint;
    void main() {
      vTint = tint;
      float facing = normalize(normalMatrix * normalize(position)).z;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = size * (1.0 + beat * 0.16 * sin(time * 2.2)) * scale / -mv.z * (back > 0.5 ? 0.7 : 1.0);
      gl_Position = projectionMatrix * mv;
      if ((back > 0.5) == (facing > 0.0)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`,
  fragmentShader: `varying vec4 vTint; uniform float back;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float disc = smoothstep(0.8, 0.72, d);
      float shade = smoothstep(1.0, 0.72, d) * 0.16;
      vec3 color = mix(vec3(1.0), vTint.rgb, smoothstep(0.56, 0.48, d));
      float alpha = max(disc, shade * (1.0 - disc));
      gl_FragColor = vec4(mix(vec3(0.25, 0.2, 0.15), color, disc), alpha * vTint.a * (back > 0.5 ? 0.3 : 1.0));
    }`,
};

/**
 * A connection as a soft ribbon that runs from one guest's colour into the
 * other's, with a small light travelling along it.
 */
const RIBBON = {
  vertexShader: `attribute vec3 color; attribute float along; attribute float across; attribute float seed;
    varying vec3 vColor; varying float vAlong; varying float vAcross; varying float vSeed; varying float vFacing;
    void main() { vColor = color; vAlong = along; vAcross = across; vSeed = seed; vFacing = normalize(normalMatrix * normalize(position)).z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform float strength; uniform float time; uniform float speed; uniform float back; uniform float mono; uniform float dash; uniform vec3 tone;
    varying vec3 vColor; varying float vAlong; varying float vAcross; varying float vSeed; varying float vFacing;
    void main() {
      // The far side shines through the glass, faintly; the near side softens towards the edge of the ball.
      float side = back > 0.5 ? smoothstep(-0.04, -0.4, vFacing) * 0.3 : smoothstep(0.0, 0.42, vFacing);
      float edge = 1.0 - smoothstep(0.3, 1.0, abs(vAcross));
      float ends = smoothstep(0.0, 0.05, vAlong) * smoothstep(1.0, 0.95, vAlong);
      float at = fract(time * speed * (0.7 + 0.6 * vSeed) + vSeed * 7.0);
      float spark = exp(-pow((vAlong - at) * 12.0, 2.0)) * step(0.001, speed);
      float body = 0.6 + 0.4 * sin(3.14159 * vAlong);
      // A thread drawn by chance is dashed; one that is asleep has one quiet tone instead of the guests' colours.
      float gaps = dash > 0.5 ? smoothstep(0.2, 0.27, abs(fract(vAlong * dash) - 0.5)) : 1.0;
      float alpha = (strength * body + spark * min(1.0, strength * 2.4)) * edge * ends * side * gaps;
      gl_FragColor = vec4(mix(mix(vColor, tone, mono), vec3(1.0), spark * 0.7 * (1.0 - mono)), alpha);
    }`,
};

function createScene(canvas: HTMLCanvasElement, layer: HTMLElement, still: boolean, onPick: (id: string | null) => void): Scene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const ratio = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(ratio);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 20);
  camera.position.set(0, 0, FAR);
  const globe = new THREE.Group();
  scene.add(globe);

  // Nothing here writes depth: the order below paints far side, glass, near side.
  const clock = { value: 0 };
  const flat = { transparent: true, depthWrite: false, depthTest: false } as const;
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.985, 96, 64), new THREE.ShaderMaterial({ ...BODY, ...flat }));
  body.renderOrder = 3;
  const haloSize = 1.16;
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(haloSize, 64, 48),
    new THREE.ShaderMaterial({ ...HALO, ...flat, uniforms: { edge: { value: Math.sqrt(1 - 1 / (haloSize * haloSize)) } }, side: THREE.BackSide }),
  );
  halo.renderOrder = 0;
  scene.add(halo);
  globe.add(body);

  const dotMaterials = [true, false].map(
    (back) => new THREE.ShaderMaterial({ ...DOTS, ...flat, uniforms: { scale: { value: 1 }, time: clock, back: { value: back ? 1 : 0 } } }),
  );
  let dots: THREE.Points[] = [];

  let welt: Welt = { name: "", guests: [], links: [] };
  let places: THREE.Vector3[] = [];
  let tints: THREE.Color[] = [];
  let colour: (id: string) => string = farbe;
  let index = new Map<string, number>();
  let chosen: number | null = null;
  let partners = new Set<number>();
  let spot: [number, number] | null = null;

  /** One set of ribbons, drawn twice: behind the glass and in front of it. */
  const ribbon = (order: number, speed: number, asleep = false, dash = 0) => {
    const materials = [true, false].map(
      (back) =>
        new THREE.ShaderMaterial({
          ...RIBBON,
          ...flat,
          uniforms: {
            strength: { value: 0 },
            speed: { value: still ? 0 : speed },
            time: clock,
            back: { value: back ? 1 : 0 },
            mono: { value: asleep ? 1 : 0 },
            dash: { value: dash },
            tone: { value: new THREE.Color("#7f8798").convertLinearToSRGB() },
          },
          side: THREE.DoubleSide,
        }),
    );
    let meshes: THREE.Mesh[] = [];
    return {
      set(list: [number, number][], width: number) {
        meshes.forEach((mesh) => globe.remove(mesh));
        meshes[0]?.geometry.dispose();
        meshes = [];
        if (!list.length) return;
        const geometry = ribbons(list, width);
        meshes = materials.map((material, i) => {
          const mesh = new THREE.Mesh(geometry, material);
          mesh.renderOrder = i === 0 ? 1 : order;
          mesh.frustumCulled = false;
          return mesh;
        });
        globe.add(...meshes);
      },
      strength(value: number) {
        materials.forEach((material) => (material.uniforms.strength!.value = value));
      },
      dispose() {
        meshes[0]?.geometry.dispose();
        materials.forEach((material) => material.dispose());
      },
    };
  };
  // Conversations that could happen: fine threads in one quiet tone, slow. Those drawn by chance are dashed.
  const open = ribbon(5, 0.05, true);
  const maybe = ribbon(5, 0.05, true, 9);
  // A meeting wakes its thread: wide, bright, in the two guests' colours.
  const met = ribbon(6, 0.16);
  const own = ribbon(7, 0.34);

  const labels = Array.from({ length: LABELS }, () => {
    const el = document.createElement("span");
    el.className = "gl-name";
    // A name can be tapped like its dot.
    el.addEventListener("click", () => onPick(el.dataset.id ?? null));
    layer.append(el);
    return el;
  });

  const ribbons = (list: [number, number][], width: number) => {
    const position: number[] = [];
    const color: number[] = [];
    const along: number[] = [];
    const across: number[] = [];
    const seed: number[] = [];
    const corners: number[] = [];
    const tangent = new THREE.Vector3();
    const out = new THREE.Vector3();
    const mixed = new THREE.Color();
    for (const [a, b] of list) {
      const points = arc(places[a]!, places[b]!);
      // The same pair always gets the same rhythm.
      const own = ((a * 7919 + b * 104729) % 1000) / 1000;
      const first = position.length / 3;
      const last = points.length - 1;
      for (let i = 0; i <= last; i++) {
        tangent.subVectors(points[Math.min(last, i + 1)]!, points[Math.max(0, i - 1)]!);
        // The ribbon lies flat over the ball, so it is seen at full width from the front.
        out.crossVectors(tangent, points[i]!).normalize().multiplyScalar(width);
        mixed.lerpColors(tints[a]!, tints[b]!, i / last);
        for (const side of [-1, 1]) {
          position.push(points[i]!.x + out.x * side, points[i]!.y + out.y * side, points[i]!.z + out.z * side);
          color.push(mixed.r, mixed.g, mixed.b);
          along.push(i / last);
          across.push(side);
          seed.push(own);
        }
        if (i < last) corners.push(first + i * 2, first + i * 2 + 1, first + i * 2 + 2, first + i * 2 + 1, first + i * 2 + 3, first + i * 2 + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
    geometry.setAttribute("along", new THREE.Float32BufferAttribute(along, 1));
    geometry.setAttribute("across", new THREE.Float32BufferAttribute(across, 1));
    geometry.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 1));
    geometry.setIndex(corners);
    return geometry;
  };
  const pairs = (which?: boolean, chance?: boolean) =>
    welt.links.flatMap((link) => {
      const x = index.get(link.guests[0]);
      const y = index.get(link.guests[1]);
      return x === undefined || y === undefined || x === y || (which !== undefined && link.done !== which) || (chance !== undefined && link.chance !== chance)
        ? []
        : [[x, y] as [number, number]];
    });

  // On a small screen the same ribbons would cover the globe, so they are drawn fainter there.
  let thin = 1;
  /** Ribbons are as wide as the room allows: fewer guests, wider ribbons. */
  const width = () => Math.min(0.012, Math.max(0.0042, 0.09 / Math.sqrt(Math.max(1, welt.links.length))));
  const paint = () => {
    if (!dots.length) return;
    const geometry = dots[0]!.geometry;
    const size = geometry.getAttribute("size") as THREE.BufferAttribute;
    const tint = geometry.getAttribute("tint") as THREE.BufferAttribute;
    const beat = geometry.getAttribute("beat") as THREE.BufferAttribute;
    const focus = chosen !== null;
    welt.guests.forEach((guest, i) => {
      const lit = chosen === i || partners.has(i) || spot?.includes(i) === true;
      // With someone chosen, everyone else steps back.
      const calm = focus && !lit ? 0.28 : 1;
      size.setX(i, chosen === i ? 0.13 : lit ? 0.1 : guest.present ? 0.058 : 0.042);
      // Everyone keeps their own colour; who is not there yet is paler.
      const color = tints[i]!;
      tint.setXYZW(i, color.r, color.g, color.b, (lit || guest.present ? 1 : 0.45) * calm);
      beat.setX(i, (chosen === i || spot?.includes(i)) && !still ? 1 : 0);
    });
    size.needsUpdate = tint.needsUpdate = beat.needsUpdate = true;
    const mine: [number, number][] = focus ? [...partners].map((other) => [chosen!, other]) : spot ? [spot] : [];
    own.set(mine, width() * 2.4);
    own.strength(1);
    open.strength((focus ? 0.07 : 0.3) * thin);
    maybe.strength((focus ? 0.07 : 0.3) * thin);
    met.strength((focus ? 0.14 : 0.9) * thin);
  };

  const setWorld = (next: Welt) => {
    const keep = chosen === null ? null : welt.guests[chosen]?.id ?? null;
    const rebuilt = next.guests.length !== welt.guests.length;
    welt = next;
    index = new Map(next.guests.map((guest, i) => [guest.id, i]));
    colour = faerbung(next).colour;
    tints = next.guests.map((guest) => new THREE.Color(colour(guest.id)).convertLinearToSRGB());
    spot = null;
    if (rebuilt || !dots.length) {
      places = next.guests.map((_, i) => place(i, next.guests.length));
      dots.forEach((mesh) => globe.remove(mesh));
      dots[0]?.geometry.dispose();
      const geometry = new THREE.BufferGeometry();
      const count = next.guests.length;
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(places.flatMap((at) => at.toArray()), 3));
      geometry.setAttribute("size", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
      geometry.setAttribute("tint", new THREE.Float32BufferAttribute(new Float32Array(count * 4), 4));
      geometry.setAttribute("beat", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
      dots = dotMaterials.map((material, i) => {
        const mesh = new THREE.Points(geometry, material);
        mesh.renderOrder = i === 0 ? 2 : 8;
        mesh.frustumCulled = false;
        return mesh;
      });
      globe.add(...dots);
    }
    open.set(pairs(false, false), width() * 0.7);
    maybe.set(pairs(false, true), width() * 0.7);
    met.set(pairs(true), width() * 1.9);
    select(keep);
  };

  let target: THREE.Quaternion | null = null;
  const select = (id: string | null) => {
    chosen = id === null ? null : index.get(id) ?? null;
    partners = new Set();
    spot = null;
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

  const world = new THREE.Vector3();
  const facing = (i: number) => world.copy(places[i]!).applyQuaternion(globe.quaternion).z;
  const spotlight = (on: boolean): [string, string] | null => {
    const before = spot;
    spot = null;
    if (on && chosen === null) {
      // Only pairs the room can see, and not the same one twice in a row.
      const seen = pairs(false).filter(([a, b]) => facing(a) > 0.45 && facing(b) > 0.45 && !(before && before[0] === a && before[1] === b));
      spot = seen[Math.floor(Math.random() * seen.length)] ?? null;
    }
    paint();
    return spot ? [welt.guests[spot[0]]!.id, welt.guests[spot[1]]!.id] : null;
  };

  let reach = FAR;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement!;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    // Keep the whole globe in view on narrow screens too.
    reach = camera.aspect < 1 ? FAR / camera.aspect : FAR;
    camera.updateProjectionMatrix();
    dotMaterials.forEach((material) => (material.uniforms.scale!.value = (h * ratio) / (2 * Math.tan((FOV * Math.PI) / 360))));
    thin = Math.min(1, Math.max(0.5, Math.min(w, h) / 900));
    paint();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas.parentElement!);
  resize();
  camera.position.z = reach * 1.12;

  // The globe can be turned by hand and keeps a little of the push.
  const push = { x: 0, y: 0 };
  let held: { id: number; x: number; y: number; moved: number } | null = null;
  let touched = -Infinity;
  const turn = new THREE.Quaternion();
  const across = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const rotate = (dx: number, dy: number) => {
    globe.quaternion.premultiply(turn.setFromAxisAngle(up, dx)).premultiply(turn.setFromAxisAngle(across, dy)).normalize();
  };
  const down = (e: PointerEvent) => {
    held = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
    push.x = push.y = 0;
  };
  const move = (e: PointerEvent) => {
    if (!held || held.id !== e.pointerId) return;
    held.moved += Math.abs(e.clientX - held.x) + Math.abs(e.clientY - held.y);
    // A finger never rests completely; only a real pull turns the globe.
    if (held.moved < 6) return;
    target = null;
    const k = 2.6 / Math.max(1, canvas.clientHeight);
    push.x = (e.clientX - held.x) * k;
    push.y = (e.clientY - held.y) * k;
    rotate(push.x, push.y);
    held.x = e.clientX;
    held.y = e.clientY;
    touched = performance.now();
  };
  const release = (e: PointerEvent) => {
    if (held?.id !== e.pointerId) return;
    const tap = held.moved < 6 && e.type === "pointerup";
    held = null;
    if (!tap) return;
    // A tap picks the nearest guest on the near side, or lets go of the chosen one.
    const box = canvas.getBoundingClientRect();
    let best: number | null = null;
    let near = 34;
    for (let i = 0; i < places.length; i++) {
      if (facing(i) < 0.12) continue;
      world.project(camera);
      const far = Math.hypot((world.x * 0.5 + 0.5) * box.width - (e.clientX - box.left), (-world.y * 0.5 + 0.5) * box.height - (e.clientY - box.top));
      if (far < near) {
        near = far;
        best = i;
      }
    }
    onPick(best === null ? null : welt.guests[best]!.id);
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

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
      if (!still) rotate(dt * 0.05 * Math.min(1, Math.max(0, (now - touched - 1200) / 2500)), 0);
    }
    // A chosen guest brings the globe a little closer.
    camera.position.z += ((chosen === null ? reach : reach * 0.94) - camera.position.z) * (1 - Math.exp(-dt * 2.2));
    globe.updateMatrixWorld();
    renderer.render(scene, camera);

    // Names: the chosen guest and the people to meet first, then whoever is closest to the room.
    const { clientWidth: w, clientHeight: h } = canvas;
    const seen: { i: number; z: number; x: number; y: number; rank: number }[] = [];
    for (let i = 0; i < places.length; i++) {
      const z = facing(i);
      if (z < 0.3) continue;
      const rank = chosen === i ? 2 : partners.has(i) || spot?.includes(i) ? 1 : 0;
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
      if (entry.rank === 0 && taken.some((other) => Math.abs(other.y - entry.y) < (other.rank === 2 ? 40 : 24) && entry.x - other.x < (other.rank === 2 ? 400 : 170) && other.x - entry.x < 170)) continue;
      taken.push(entry);
      const el = labels[used++]!;
      const guest = welt.guests[entry.i]!;
      if (el.textContent !== guest.name) el.textContent = guest.name;
      el.dataset.rank = String(entry.rank);
      el.dataset.id = guest.id;
      el.style.setProperty("--c", colour(guest.id));
      el.style.opacity = String(entry.rank ? 1 : Math.min(0.86, (entry.z - 0.3) * 1.6));
      el.style.pointerEvents = "auto";
      el.style.transform = `translate(${entry.x.toFixed(1)}px, ${entry.y.toFixed(1)}px)`;
    }
    for (let i = used; i < LABELS; i++) {
      labels[i]!.style.opacity = "0";
      labels[i]!.style.pointerEvents = "none";
    }
  };
  frame = requestAnimationFrame(tick);

  return {
    setWorld,
    select,
    spotlight,
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", release);
      canvas.removeEventListener("pointercancel", release);
      labels.forEach((el) => el.remove());
      [open, maybe, met, own].forEach((entry) => entry.dispose());
      dots[0]?.geometry.dispose();
      dotMaterials.forEach((material) => material.dispose());
      [body, halo].forEach((mesh) => {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      });
      renderer.dispose();
    },
  };
}

/** The globe for the big screen. Without an event the first picture stays, for the example. */
export function Globus({ event, feed, initial }: { event: string; /** Where the current state comes from; empty for the example. */ feed: string; initial: Welt }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const scene = useRef<Scene | null>(null);
  const [welt, setWelt] = useState<Welt>(initial);
  const [problem, setProblem] = useState("");
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  /** A suggested pair in the light while nobody is chosen: the screen keeps showing who should meet. */
  const [spot, setSpot] = useState<[string, string] | null>(null);

  useEffect(() => {
    if (!canvas.current || !layer.current) return;
    try {
      scene.current = createScene(canvas.current, layer.current, matchMedia("(prefers-reduced-motion: reduce)").matches, (id) => {
        setChosen(id);
        if (id) setQuery("");
      });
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
    if (!feed) return;
    let stopped = false;
    const load = async () => {
      try {
        const response = await fetch(feed, { cache: "no-store" });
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
  }, [feed]);

  useEffect(() => scene.current?.setWorld(welt), [welt]);
  useEffect(() => {
    scene.current?.select(chosen);
    if (!chosen) return;
    const timer = window.setTimeout(() => setChosen(null), HOLD);
    return () => window.clearTimeout(timer);
  }, [chosen]);

  // While nobody is chosen or typing, the light walks from pair to pair.
  const busy = chosen !== null || query.trim() !== "";
  useEffect(() => {
    if (busy) {
      scene.current?.spotlight(false);
      return;
    }
    const next = () => setSpot(scene.current?.spotlight(true) ?? null);
    const first = window.setTimeout(next, 2_500);
    const timer = window.setInterval(next, SPOT);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [busy, welt]);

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
      .map((link) => {
        const other = link.guests[0] === person.id ? link.guests[1] : link.guests[0];
        return { id: link.id, other, name: names.get(other) ?? "", question: link.questions[0] ?? "", done: link.done, chance: link.chance, hint: link.hint ?? "" };
      })
      .filter((entry) => entry.name)
      .sort((a, b) => Number(a.done) - Number(b.done));
  }, [person, welt]);
  const pick = (id: string) => {
    setChosen(id);
    setQuery("");
    find.current?.blur();
  };
  /** The pair in the light, with a question for them. */
  const shown = useMemo(() => {
    if (busy || !spot) return null;
    const link = welt.links.find((entry) => entry.guests.includes(spot[0]) && entry.guests.includes(spot[1]));
    const pair = spot.flatMap((id) => welt.guests.find((guest) => guest.id === id) ?? []);
    return link && pair.length === 2 ? { id: link.id, pair, question: link.questions[0] ?? "", chance: link.chance, hint: link.hint ?? "" } : null;
  }, [busy, spot, welt]);
  const { palette, colour } = useMemo(() => faerbung(welt), [welt]);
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

      {palette.size > 0 && (
        <ul className="gl-worlds" aria-label="Welten der Gäste">
          {[...palette].map(([name, tone]) => (
            <li key={name} style={{ "--c": tone } as React.CSSProperties}>
              {name}
            </li>
          ))}
        </ul>
      )}

      <section className="gl-focus" aria-live="polite">
        {problem && <p className="gl-problem">{problem}</p>}
        {person ? (
          <div className="gl-card" key={person.id}>
            <p className="gl-eyebrow">{own.length === 0 ? "Noch alles offen" : own.length === 1 ? "Ein mögliches Gespräch für" : `${own.length} mögliche Gespräche für`}</p>
            <h2>{person.name}</h2>
            {own.length ? (
              <ul className="gl-met">
                {own.slice(0, 5).map((entry) => (
                  <li key={entry.id} data-done={entry.done ? "" : undefined}>
                    <button type="button" style={{ "--c": colour(entry.other) } as React.CSSProperties} onClick={() => pick(entry.other)}>
                      {entry.name}
                    </button>
                    {entry.chance && !entry.done && <i className="gl-zufall">Zufall</i>}
                    {entry.done ? <small>Geweckt</small> : entry.hint ? <q className="is-hint">{entry.hint}</q> : <q>{entry.question}</q>}
                  </li>
                ))}
                {own.length > 5 && <li className="gl-quiet">und {own.length - 5} weitere</li>}
              </ul>
            ) : (
              <p>Scanne das Namensschild von jemandem, den du noch nicht kennst. Dann leuchtet hier euer Faden.</p>
            )}
            <button type="button" className="gl-back" onClick={() => setChosen(null)}>
              Fertig
            </button>
          </div>
        ) : (
          <div className="gl-hero" key="hero">
            <h2>
              Was könnte hier <em>entstehen?</em>
            </h2>
            {shown ? (
              <div className="gl-spot" key={shown.id}>
                <p className="gl-eyebrow">
                  {shown.chance ? "Der Zufall bietet ein Gespräch an" : "Hier schlummert ein Gespräch"}
                  {shown.chance && <i className="gl-zufall">Zufall</i>}
                </p>
                <p className="gl-pair">
                  {shown.pair.map((guest) => (
                    <button type="button" key={guest.id} style={{ "--c": colour(guest.id) } as React.CSSProperties} onClick={() => pick(guest.id)}>
                      {guest.name}
                    </button>
                  ))}
                </p>
                {shown.hint && <p className="gl-hint">{shown.hint}</p>}
                {shown.question && <q>{shown.question}</q>}
              </div>
            ) : (
              <p>Jeder Punkt ist ein Gast, jeder Faden ein Gespräch, das möglich wäre. Wo sich zwei begegnen, leuchtet er auf. Tippe auf einen Namen.</p>
            )}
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
          <dt>mögliche Gespräche</dt>
        </div>
        <div>
          <dd>{happened}</dd>
          <dt>geweckt</dt>
        </div>
      </dl>
    </main>
  );
}
