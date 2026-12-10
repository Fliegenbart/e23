"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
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

/** screen = world * k + (x, y) */
type View = { x: number; y: number; k: number };
type Sheet =
  | { mode: "read"; note: Note; body: string | null }
  | { mode: "write"; note?: Note; body: string; x: number; y: number }
  | { mode: "hints" }
  | { mode: "feeds" }
  | { mode: "help" };
const kindLabel = Object.fromEntries(hintKinds.map((k) => [k.id, k.label]));
const uploadTypes = ".pdf,.docx,.txt,.md,.markdown,.text";

const WIDTH = 320;
const MIN = 0.03;
const MAX = 2.5;
const clamp = (k: number) => Math.min(MAX, Math.max(MIN, k));
const title = (body: string) => body.split("\n", 1)[0].slice(0, 60);

/** Pens on the wall: everyone writes in their own ink. */
const inks = ["#1d1c19", "#1f3a5f", "#7a2e1d", "#2f4a36", "#4a3566", "#5a4a1c"];
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
/**
 * How a text is written on the wall. A short line is scrawled big and a little
 * crooked, a paragraph smaller, an essay or a news item set straight with a headline.
 */
function look(n: Note) {
  const news = n.tags.includes("news");
  const lines = n.body.split("\n");
  const headed =
    news || n.long || (lines.length > 2 && lines[1] === "" && lines[0].length <= 90);
  const size = headed ? "essay" : n.body.length <= 90 ? "shout" : n.body.length <= 260 ? "say" : "plain";
  const h = hash(n.id);
  return {
    news,
    headed,
    size,
    width: size === "shout" ? 460 : size === "say" ? 400 : size === "essay" ? 360 : WIDTH,
    turn: headed ? 0 : (((h % 1000) / 1000) * 2 - 1) * (size === "plain" ? 0.7 : 2.2),
    ink: news ? "#55524a" : inks[n.author ? hash(n.author.toLowerCase()) % inks.length : 0],
  };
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

/**
 * Text with the little Markdown the essays use: ## headings, > quotes,
 * **emphasis**, and #tags turned into buttons that filter the wall.
 */
function Words({
  text,
  pick,
}: {
  text: string;
  pick: (tag: string) => void;
}) {
  const inline = (line: string, key: number) =>
    line.split(/(\*\*[^*\n]+\*\*)/).map((bold, j) => {
      const strong = bold.startsWith("**") && bold.endsWith("**") && bold.length > 4;
      const parts = (strong ? bold.slice(2, -2) : bold)
        .split(/(?<![\p{L}\p{N}_#])(#[\p{L}\p{N}_-]{2,40}|https:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/u)
        .map((part, i) =>
          i % 2 && part.startsWith("https://") ? (
            <a
              key={i}
              href={part}
              target="_blank"
              rel="noopener noreferrer"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              {part.replace(/^https:\/\/(www\.)?/, "").slice(0, 60)}
            </a>
          ) : i % 2 ? (
            <button
              key={i}
              type="button"
              className="wand-tag"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                pick(part.slice(1).toLowerCase());
              }}
            >
              {part}
            </button>
          ) : (
            part
          ),
        );
      return strong ? (
        <strong key={`${key}-${j}`}>{parts}</strong>
      ) : (
        <span key={`${key}-${j}`}>{parts}</span>
      );
    });
  return (
    <>
      {text.split("\n").map((line, i) => {
        const heading = line.match(/^#{2,3} (.*)$/);
        const quote = line.match(/^> ?(.*)$/);
        return (
          <span key={i}>
            {i > 0 && "\n"}
            {heading ? (
              <strong className="wand-heading">{inline(heading[1], i)}</strong>
            ) : quote ? (
              <em className="wand-quote">{inline(quote[1], i)}</em>
            ) : (
              inline(line, i)
            )}
          </span>
        );
      })}
    </>
  );
}

export function Wall() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [hints, setHints] = useState<Hint[]>([]);
  const [agent, setAgent] = useState<AgentState | null>(null);
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [hover, setHover] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState({ w: 1200, h: 800 });
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [tag, setTag] = useState("");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Set<string> | null>(null);
  const [author, setAuthor] = useState("");
  const [dragging, setDragging] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const idle = useRef(true);
  idle.current = !sheet && !dragging && !busy;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<
    | { kind: "pan"; x: number; y: number; view: View }
    | { kind: "pinch"; d: number; cx: number; cy: number; view: View }
    | { kind: "note"; id: string; x: number; y: number; nx: number; ny: number; moved: boolean }
    | null
  >(null);

  const load = useCallback(async () => {
    try {
      const data = (await api("/api/wand")) as WallData;
      setNotes(data.notes);
      setLinks(data.links ?? []);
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

  const fit = useCallback((list: Note[], w: number, h: number) => {
    if (!list.length) return setView({ x: w / 2 - WIDTH / 2, y: h / 3, k: 1 });
    const xs = list.map((n) => n.x);
    const ys = list.map((n) => n.y);
    const left = Math.min(...xs) - 80;
    const top = Math.min(...ys) - 80;
    const right = Math.max(...xs) + WIDTH + 80;
    const bottom = Math.max(...ys) + 320;
    const k = clamp(Math.min(w / (right - left), h / (bottom - top), 1));
    setView({
      k,
      x: w / 2 - ((left + right) / 2) * k,
      y: h / 2 - ((top + bottom) / 2) * k,
    });
  }, []);
  const flyTo = useCallback((note: Note) => {
    const k = Math.max(viewRef.current.k, 0.9);
    setView({
      k,
      x: window.innerWidth / 2 - (note.x + WIDTH / 2) * k,
      y: window.innerHeight / 3 - note.y * k,
    });
  }, []);

  useEffect(() => {
    const measure = () =>
      setSize({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    try {
      setAuthor(localStorage.getItem("e23-display-name") || "");
    } catch {}
    void load().then((list) => {
      setLoaded(true);
      if (!list) return;
      const wanted = new URLSearchParams(window.location.search).get("n");
      const target = list.find((n) => n.id === wanted);
      if (target) {
        flyTo(target);
        setSheet({ mode: "read", note: target, body: target.long ? null : target.body });
        return;
      }
      try {
        const saved = JSON.parse(localStorage.getItem("e23-wand-view") || "");
        if ([saved.x, saved.y, saved.k].every(Number.isFinite))
          return setView({ x: saved.x, y: saved.y, k: clamp(saved.k) });
      } catch {}
      fit(list, window.innerWidth, window.innerHeight);
    });
    const timer = setInterval(() => {
      if (!document.hidden && idle.current) void load();
    }, 30000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("resize", measure);
    };
  }, [load, fit, flyTo]);

  // Remember where this viewer was looking.
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem("e23-wand-view", JSON.stringify(view));
      } catch {}
    }, 400);
    return () => clearTimeout(t);
  }, [view, loaded]);

  // Wheel: pinch or mouse wheel zooms around the pointer, everything else pans.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest(".wand-sheet, .wand-bar")) return;
      e.preventDefault();
      const v = viewRef.current;
      const mouse = e.deltaX === 0 && Math.abs(e.deltaY) >= 100;
      if (e.ctrlKey || e.metaKey || mouse) {
        const k = clamp(v.k * Math.exp(-e.deltaY * (mouse ? 0.0015 : 0.01)));
        const f = k / v.k;
        setView({
          k,
          x: e.clientX - (e.clientX - v.x) * f,
          y: e.clientY - (e.clientY - v.y) * f,
        });
      } else setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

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

  const zoom = (factor: number) => {
    const v = viewRef.current;
    const k = clamp(v.k * factor);
    const f = k / v.k;
    setView({
      k,
      x: size.w / 2 - (size.w / 2 - v.x) * f,
      y: size.h / 2 - (size.h / 2 - v.y) * f,
    });
  };
  const toWorld = (sx: number, sy: number) => ({
    x: (sx - viewRef.current.x) / viewRef.current.k,
    y: (sy - viewRef.current.y) / viewRef.current.k,
  });

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    if (target.closest(".wand-sheet, .wand-bar, .wand-notice")) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    const points = [...pointers.current.values()];
    if (points.length === 2) {
      const [a, b] = points;
      gesture.current = {
        kind: "pinch",
        d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
        view: viewRef.current,
      };
      setDragging(null);
      return;
    }
    const el = target.closest<HTMLElement>("[data-note]");
    const note = el && notes.find((n) => n.id === el.dataset.note);
    gesture.current = note
      ? { kind: "note", id: note.id, x: e.clientX, y: e.clientY, nx: note.x, ny: note.y, moved: false }
      : { kind: "pan", x: e.clientX, y: e.clientY, view: viewRef.current };
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!b) return;
      const k = clamp((g.view.k * Math.hypot(a.x - b.x, a.y - b.y)) / g.d);
      const f = k / g.view.k;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      setView({ k, x: cx - (g.cx - g.view.x) * f, y: cy - (g.cy - g.view.y) * f });
    } else if (g.kind === "pan") {
      setView({ ...g.view, x: g.view.x + e.clientX - g.x, y: g.view.y + e.clientY - g.y });
    } else {
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!g.moved && Math.hypot(dx, dy) < 5) return;
      g.moved = true;
      setDragging(g.id);
      const k = viewRef.current.k;
      setNotes((list) =>
        list.map((n) =>
          n.id === g.id
            ? { ...n, x: Math.round(g.nx + dx / k), y: Math.round(g.ny + dy / k) }
            : n,
        ),
      );
    }
  }
  function up(e: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    gesture.current = null;
    if (g?.kind !== "note") return;
    setDragging(null);
    const note = notes.find((n) => n.id === g.id);
    if (!note) return;
    if (!g.moved) return open(note);
    post({ action: "move", id: note.id, x: note.x, y: note.y }).catch((err) => {
      setError((err as Error).message);
      void load();
    });
  }

  function open(note: Note) {
    setSheet({ mode: "read", note, body: note.long ? null : note.body });
    history.replaceState(null, "", "/wand?n=" + note.id);
    if (note.long)
      api("/api/wand?id=" + note.id)
        .then((d) =>
          setSheet((s) =>
            s?.mode === "read" && s.note.id === note.id ? { ...s, body: d.body } : s,
          ),
        )
        .catch((e) => setError((e as Error).message));
  }
  function close() {
    if (busy) return;
    setSheet(null);
    history.replaceState(null, "", "/wand");
  }
  // Escape closes whatever is open, wherever the focus happens to be.
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!sheet) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [sheet]);
  /** A free spot near the given point, so new texts never land on old ones. */
  function freeSpot(x: number, y: number) {
    for (let i = 0; i < 400; i++) {
      const angle = i * 0.9;
      const radius = 60 * Math.sqrt(i);
      const px = x + Math.cos(angle) * radius * 1.6;
      const py = y + Math.sin(angle) * radius;
      if (!notes.some((n) => Math.abs(n.x - px) < WIDTH + 30 && Math.abs(n.y - py) < 150))
        return { x: Math.round(px), y: Math.round(py) };
    }
    return { x: Math.round(x), y: Math.round(y) };
  }
  function write(at?: { x: number; y: number }) {
    const center = toWorld(size.w / 2 - (WIDTH / 2) * view.k, size.h / 3);
    setSheet({ mode: "write", body: "", ...(at ?? freeSpot(center.x, center.y)) });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sheet?.mode !== "write" || busy) return;
    const data = new FormData(event.currentTarget);
    const body = String(data.get("body") || "");
    const name = String(data.get("author") || "").trim();
    setBusy(true);
    setError("");
    try {
      const old = sheet.note;
      await post(
        old
          ? { action: "update", id: old.id, version: old.version, body, author: name }
          : { action: "create", body, author: name, x: sheet.x, y: sheet.y },
      );
      try {
        localStorage.setItem("e23-display-name", name);
      } catch {}
      setAuthor(name);
      await load();
      setSheet(null);
      history.replaceState(null, "", "/wand");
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
      await load();
      setSheet(null);
      history.replaceState(null, "", "/wand");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** A document becomes a text: the server reads its words and hangs them up. */
  async function upload(file: File, at?: { x: number; y: number }) {
    if (busy) return;
    const center = toWorld(size.w / 2 - (WIDTH / 2) * view.k, size.h / 3);
    const spot = at ?? freeSpot(center.x, center.y);
    const form = new FormData();
    form.set("file", file);
    form.set("author", author);
    form.set("x", String(spot.x));
    form.set("y", String(spot.y));
    setBusy(true);
    setError("");
    setNotice(`„${file.name}“ wird gelesen …`);
    try {
      const made = await api("/api/wand/upload", { method: "POST", body: form });
      const list = await load();
      const note = list?.find((n) => n.id === made.id);
      if (note) flyTo(note);
      setNotice(`„${file.name}“ hängt an der Wand.`);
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

  const byId = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);
  const tags = useMemo(() => {
    const count = new Map<string, number>();
    for (const n of notes) for (const t of n.tags) count.set(t, (count.get(t) || 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 40);
  }, [notes]);
  const matches = (n: Note) =>
    (!tag || n.tags.includes(tag)) && (!found || found.has(n.id));
  const filtering = !!tag || !!found;
  const hits = filtering ? notes.filter(matches) : [];

  // Only what is near the window is drawn, so thousands of texts stay light.
  const left = -view.x / view.k - WIDTH - 200;
  const right = (size.w - view.x) / view.k + 200;
  const top = -view.y / view.k - 1600;
  const bottom = (size.h - view.y) / view.k + 200;
  const visible = notes.filter(
    (n) => n.id === dragging || (n.x > left && n.x < right && n.y > top && n.y < bottom),
  );
  const level = view.k < 0.12 ? "dots" : view.k < 0.4 ? "titles" : "texts";
  const shown = new Set(visible.map((n) => n.id));
  const lines = links
    .filter((l) => (shown.has(l.a) || shown.has(l.b)) && byId.has(l.a) && byId.has(l.b))
    .slice(0, 3000);

  return (
    <div
      ref={root}
      className={`wand ${level}${dragging ? " is-dragging" : ""}`}
      style={(() => {
        // A dot grid that moves with the surface, so its endlessness is visible.
        let step = 48 * view.k;
        while (step < 22) step *= 4;
        return {
          ["--gs" as string]: `${step}px`,
          ["--gx" as string]: `${view.x}px`,
          ["--gy" as string]: `${view.y}px`,
        };
      })()}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files[0];
        if (!file) return;
        e.preventDefault();
        const p = toWorld(e.clientX, e.clientY);
        void upload(file, { x: Math.round(p.x), y: Math.round(p.y) });
      }}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest("[data-note], .wand-sheet, .wand-bar, .wand-notice")) return;
        const p = toWorld(e.clientX, e.clientY);
        write({ x: Math.round(p.x), y: Math.round(p.y) });
      }}
    >
      <div
        className="wand-world"
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
          ["--k" as string]: view.k,
        }}
      >
        <svg className="wand-lines" aria-hidden="true">
          {lines.map((l) => {
            const a = byId.get(l.a)!;
            const b = byId.get(l.b)!;
            const [x1, y1, x2, y2] = [a.x - 10, a.y + 14, b.x - 10, b.y + 14];
            // A slight bow, like a line drawn by hand.
            const bend = 0.12 * (hash(l.a + l.b) % 2 ? 1 : -1);
            const cx = (x1 + x2) / 2 - (y2 - y1) * bend;
            const cy = (y1 + y2) / 2 + (x2 - x1) * bend;
            return (
              <path
                key={l.a + l.b}
                d={`M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`}
                className={
                  hover && (l.a === hover || l.b === hover)
                    ? "is-hot"
                    : filtering && !(matches(a) && matches(b))
                      ? "is-dim"
                      : undefined
                }
              />
            );
          })}
        </svg>
        {visible.map((n) => {
          const style = look(n);
          const head = style.headed ? n.body.split("\n", 1)[0] : "";
          const rest = style.headed ? n.body.slice(head.length).replace(/^\n+/, "") : n.body;
          return (
            <article
              key={n.id}
              data-note={n.id}
              className={`wand-note is-${style.size}${style.news ? " is-news" : ""}${filtering && !matches(n) ? " is-dim" : ""}${n.id === dragging ? " is-held" : ""}`}
              style={{
                left: n.x,
                top: n.y,
                width: style.width,
                ["--turn" as string]: `${style.turn}deg`,
                ["--ink" as string]: style.ink,
              }}
              title={level === "texts" ? undefined : title(n.body)}
              onPointerEnter={() => setHover(n.id)}
              onPointerLeave={() => setHover((h) => (h === n.id ? null : h))}
            >
              {level === "texts" ? (
                <>
                  {style.news && <span className="wand-label">Aus dem Netz</span>}
                  {head && <h3>{head}</h3>}
                  <p>
                    <Words text={rest} pick={setTag} />
                    {n.long && <span className="wand-more"> … weiterlesen</span>}
                  </p>
                  <footer>
                    {n.author || "ohne Namen"} · {n.created}
                    {n.source && ` · aus ${n.source}`}
                  </footer>
                </>
              ) : level === "titles" ? (
                <p>{title(n.body)}</p>
              ) : (
                <i />
              )}
            </article>
          );
        })}
      </div>

      <header className="wand-bar wand-top">
        <a className="wand-home" href="/" aria-label="E23 – zum Manifest">
          E23
        </a>
        <strong>Die Wand</strong>
        <span>
          {notes.length} {notes.length === 1 ? "Text" : "Texte"}
        </span>
        <button type="button" className="wand-main" onClick={() => write()}>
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
        <button type="button" onClick={() => setSheet({ mode: "hints" })}>
          KI{hints.length ? ` · ${hints.length}` : ""}
        </button>
        <button type="button" onClick={() => setSheet({ mode: "feeds" })}>
          Feeds
        </button>
        <button type="button" onClick={() => setSheet({ mode: "help" })}>
          wie das hier funktioniert
        </button>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits[0]) flyTo(hits[0]);
          }}
          placeholder="suchen"
          aria-label="Texte durchsuchen"
        />
        {filtering && (
          <span>
            {hits.length} Treffer
            {hits[0] && (
              <>
                {" · "}
                <button type="button" onClick={() => fit(hits, size.w, size.h)}>
                  zeigen
                </button>
              </>
            )}
            {" · "}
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
      </header>

      {tags.length > 0 && (
        <nav className="wand-bar wand-tags" aria-label="Themen">
          {tags.map(([name, n]) => (
            <button
              key={name}
              type="button"
              className={name === tag ? "is-on" : ""}
              aria-pressed={name === tag}
              onClick={() => setTag(name === tag ? "" : name)}
            >
              #{name} <span>{n}</span>
            </button>
          ))}
        </nav>
      )}

      <footer className="wand-bar wand-bottom">
        <button type="button" onClick={() => zoom(1 / 1.4)} aria-label="Verkleinern">
          −
        </button>
        <span>{Math.round(view.k * 100)} %</span>
        <button type="button" onClick={() => zoom(1.4)} aria-label="Vergrößern">
          +
        </button>
        <button type="button" onClick={() => fit(notes, size.w, size.h)}>
          alles zeigen
        </button>
        <span className="wand-hint">
          Doppelklick auf eine freie Stelle: schreiben · Text ziehen: verschieben ·
          #wort: Thema
        </span>
      </footer>

      {error && (
        <p className="wand-bar wand-error" role="alert">
          {error}{" "}
          <button type="button" onClick={() => setError("")}>
            schließen
          </button>
        </p>
      )}
      {notice && !error && (
        <p className="wand-bar wand-notice" role="status">
          {notice}{" "}
          <button type="button" onClick={() => setNotice("")}>
            schließen
          </button>
        </p>
      )}
      {loaded && !notes.length && !sheet && !error && (
        <p className="wand-empty">
          Die Wand ist noch leer. Doppelklick auf eine beliebige Stelle, und der
          erste Gedanke steht da. Oder zieh ein Dokument hierher.
        </p>
      )}

      {sheet && (
        <div
          className="wand-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={
            {
              read: "Text lesen",
              write: "Text schreiben",
              hints: "Hinweise der KI",
              feeds: "Feeds",
              help: "Wie die Wand funktioniert",
            }[sheet.mode]
          }
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          {sheet.mode === "read" ? (
            <div className="wand-page">
              {look(sheet.note).headed && <h1>{sheet.note.body.split("\n", 1)[0]}</h1>}
              <div className="wand-text">
                {sheet.body === null ? (
                  "…"
                ) : (
                  <Words
                    text={
                      look(sheet.note).headed
                        ? sheet.body.slice(sheet.body.indexOf("\n") + 1).replace(/^\n+/, "")
                        : sheet.body
                    }
                    pick={(t) => {
                      setTag(t);
                      close();
                    }}
                  />
                )}
              </div>
              <p className="wand-meta">
                {sheet.note.author || "ohne Namen"} · {sheet.note.created}
                {sheet.note.source && ` · aus ${sheet.note.source}`}
              </p>
              {(() => {
                const note = byId.get(sheet.note.id) ?? sheet.note;
                const near = links
                  .filter((l) => l.a === note.id || l.b === note.id)
                  .map((l) => ({
                    other: byId.get(l.a === note.id ? l.b : l.a),
                    reason: l.reason,
                  }))
                  .filter((l) => l.other);
                if (!note.digest && !near.length) return null;
                return (
                  <aside className="wand-ai">
                    <h2>Was die KI darin sieht</h2>
                    {note.digest && <p>{note.digest}</p>}
                    {note.keywords.length > 0 && (
                      <p className="wand-meta">
                        {note.keywords.map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => {
                              setQuery(k);
                              close();
                            }}
                          >
                            {k}
                          </button>
                        ))}
                      </p>
                    )}
                    {near.length > 0 && (
                      <ul>
                        {near.map(({ other, reason }) => (
                          <li key={other!.id}>
                            <button
                              type="button"
                              onClick={() => {
                                flyTo(other!);
                                open(other!);
                              }}
                            >
                              {title(other!.body)}
                            </button>
                            {reason && <span> — {reason}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </aside>
                );
              })()}
              <p className="wand-actions">
                <button type="button" onClick={close} autoFocus>
                  schließen
                </button>
                <button
                  type="button"
                  disabled={sheet.body === null}
                  onClick={() =>
                    sheet.body !== null &&
                    setSheet({
                      mode: "write",
                      note: sheet.note,
                      body: sheet.body,
                      x: sheet.note.x,
                      y: sheet.note.y,
                    })
                  }
                >
                  bearbeiten
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(window.location.href)
                      .catch(() => {});
                  }}
                >
                  Link kopieren
                </button>
                <button type="button" disabled={busy} onClick={() => void remove(sheet.note)}>
                  löschen
                </button>
              </p>
            </div>
          ) : sheet.mode === "hints" ? (
            <div className="wand-page">
              <h1>Hinweise der KI</h1>
              <p className="wand-meta">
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
              <p className="wand-actions">
                <button
                  type="button"
                  disabled={
                    busy ||
                    !agent?.configured ||
                    agent.requested ||
                    agent.running ||
                    !agent.pending
                  }
                  onClick={() => void readNow()}
                >
                  {agent?.running
                    ? "die KI liest …"
                    : agent?.requested
                      ? "angefragt"
                      : "KI jetzt lesen lassen"}
                </button>
                <button type="button" onClick={close} autoFocus>
                  schließen
                </button>
              </p>
              {!hints.length && (
                <p className="wand-meta">
                  Noch keine Hinweise. Sie entstehen, wenn die KI neue Texte
                  gelesen hat.
                </p>
              )}
              {hints.map((h) => (
                <article className="wand-advice" key={h.id}>
                  <p className="wand-meta">
                    {kindLabel[h.kind]} · {h.created}
                  </p>
                  <h2>{h.title}</h2>
                  <p className="wand-text">{h.body}</p>
                  {h.svg && (
                    // An image cannot run scripts or load anything, whatever the markup says.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      alt={`Skizze: ${h.title}`}
                      src={"data:image/svg+xml;utf8," + encodeURIComponent(h.svg)}
                    />
                  )}
                  <p className="wand-actions">
                    {h.sources
                      .map((id) => byId.get(id))
                      .filter((n): n is Note => !!n)
                      .map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            flyTo(n);
                            open(n);
                          }}
                        >
                          {title(n.body)}
                        </button>
                      ))}
                    <button type="button" onClick={() => void dismiss(h)}>
                      erledigt
                    </button>
                  </p>
                </article>
              ))}
            </div>
          ) : sheet.mode === "feeds" ? (
            <div className="wand-page">
              <h1>Aus dem Netz</h1>
              <p className="wand-text">
                Die Wand holt sich einmal am Tag neue Artikel aus diesen Feeds und
                hängt sie mit Titel, Anriss und Link auf. Die KI liest sie mit.
              </p>
              <p className="wand-actions">
                <button
                  type="button"
                  disabled={busy || !feeds.length}
                  onClick={() => void feedAction({ action: "pull" })}
                >
                  {busy ? "wird abgerufen …" : "jetzt abrufen"}
                </button>
                <button type="button" onClick={close}>
                  schließen
                </button>
              </p>
              {feeds.map((f) => (
                <article className="wand-advice" key={f.id}>
                  <h2>{f.title || f.url}</h2>
                  <p className="wand-meta">
                    {f.url}
                    <br />
                    {f.lastChecked ? `Zuletzt abgerufen: ${f.lastChecked}` : "Noch nicht abgerufen"}
                    {f.lastError && ` · ${f.lastError}`}
                  </p>
                  <p className="wand-actions">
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
                className="wand-advice"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const url = String(new FormData(form).get("url") || "").trim();
                  void feedAction({ action: "add", url }, "Feed hinzugefügt.").then(
                    (ok) => ok && form.reset(),
                  );
                }}
              >
                <h2>Feed hinzufügen</h2>
                <input
                  name="url"
                  type="url"
                  required
                  maxLength={300}
                  placeholder="https://…/feed (RSS oder Atom)"
                  aria-label="Adresse des Feeds"
                />
                <p className="wand-actions">
                  <button type="submit" disabled={busy}>
                    hinzufügen
                  </button>
                </p>
              </form>
            </div>
          ) : sheet.mode === "help" ? (
            <div className="wand-page">
              <h1>Eine digitale Klowand der Intelligenz</h1>
              <div className="wand-text">{`Hier schreibt jede und jeder aus dem Kreis von E23 hin, was ihr oder ihm zu KI durch den Kopf geht – und was sie mit uns Menschen macht. Ein Satz, ein Aphorismus, ein Widerspruch, ein ganzer Aufsatz. Nichts muss fertig sein.

**Hinschreiben.** Doppelklick auf eine freie Stelle oder „+ schreiben“. Die erste Zeile ist die Überschrift, wenn man weit herauszoomt.

**Artikel einfügen.** Einen Text von woanders einfach hineinkopieren. Schreib dazu, woher er stammt.

**Dokumente hochladen.** PDF, Word (.docx) oder Textdatei über „Dokument hochladen“ – oder die Datei auf die Wand ziehen. Die Wand liest den Text heraus und hängt ihn als eigenen Text auf. Die Datei selbst wird nicht gespeichert. Bilder und gescannte Seiten ohne Texterkennung kann sie nicht lesen.

**Nachrichten von außen.** Unter „Feeds“ stehen RSS-Feeds, aus denen sich die Wand einmal am Tag neue Artikel holt. Sie hängen mit Titel, Anriss und Link an der Wand, markiert mit #news. Feeds kann jede und jeder hinzufügen oder entfernen.

**Ordnen.** Texte lassen sich an eine andere Stelle ziehen; was zusammengehört, rückt zusammen. Mit #wort im Text gibst du ihm ein Thema. Rechts stehen alle Themen, oben die Suche über alle Texte.

**Was die KI tut.** Eine KI liest alles, was neu ist oder geändert wurde – von selbst, sobald ein Text etwa zehn Minuten in Ruhe hängt, und auf Anfrage unter „Hinweise der KI“. Sie

– notiert zu jedem Text die Kernaussage und Stichwörter,
– zieht Verbindungen zwischen Texten, die einander stützen, widersprechen oder weiterführen. Das sind die Linien auf der Wand; im geöffneten Text steht, warum,
– schlägt vor, was daraus folgen könnte: ein Artikel, der noch fehlt, ein Gedanke, der offen ist, ein Produkt, ein Service,
– entwirft gelegentlich eine Skizze, die einen Zusammenhang sichtbar macht.

Die KI ändert keinen Text und löscht nichts. Ihre Hinweise sind Vorschläge; was nicht taugt, hakt ihr mit „erledigt“ ab.

**Wo die KI läuft.** Es ist ein offenes Sprachmodell (Qwen) auf Davids Mac Studio, kein KI-Dienst im Netz. Der Rechner fragt alle paar Minuten bei der Wand nach, ob es etwas zu lesen gibt, holt die Texte ab, liest sie bei sich und schickt nur das Ergebnis zurück. Ist er aus, bleibt die Arbeit liegen, bis er wieder da ist. Ein Durchgang dauert je nach Menge einige Minuten.

**Gut zu wissen.** Alles an der Wand sehen alle, die das Passwort von E23 haben, und alle können alles bearbeiten und löschen. Zum Lesen gehen die Texte von der Wand zu Davids Mac Studio; dort werden sie gelesen, aber nicht gespeichert. An einen KI-Anbieter gehen sie nicht.`
                .split("\n\n")
                .map((para, i) => (
                  <p key={i}>
                    <Words text={para} pick={() => {}} />
                  </p>
                ))}</div>
              <p className="wand-actions">
                <button type="button" onClick={close}>
                  schließen
                </button>
              </p>
            </div>
          ) : (
            <form className="wand-page" onSubmit={save}>
              <textarea
                name="body"
                defaultValue={sheet.body}
                required
                maxLength={maxLength}
                autoFocus
                placeholder={
                  "Ein Satz, ein Aphorismus, ein ganzer Aufsatz – oder ein Artikel, den du hier einfügst.\n\nDie erste Zeile ist die Überschrift, wenn man weit herauszoomt. Mit #wort ordnest du den Text einem Thema zu."
                }
              />
              <input
                name="author"
                defaultValue={sheet.note ? sheet.note.author : author}
                maxLength={80}
                placeholder="Dein Name (freiwillig)"
                aria-label="Dein Name"
              />
              <p className="wand-actions">
                <button type="submit" disabled={busy}>
                  {busy ? "wird gespeichert …" : "an die Wand schreiben"}
                </button>
                <button type="button" onClick={close} disabled={busy}>
                  abbrechen
                </button>
              </p>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
