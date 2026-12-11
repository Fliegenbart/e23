import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

export const modes = ["Ruhe", "Rotation", "Choreografie"] as const;
type Mode = typeof modes[number];
const { PI, sin, cos, atan2, abs } = Math;

// Take the shortest meaningful turn towards one of four diagonal orientations.
export function cueTurn(direction: number, angle: number) {
  const turns = [-32, 32, 148, 212].map(deg => {
    const d = deg * PI / 180 - direction - angle;
    return atan2(sin(d), cos(d));
  });
  return turns.sort((a,b) => abs(a) - abs(b)).find(d => abs(d) > .12) ?? 0;
}

export function useCircleMotion(
  frame: RefObject<HTMLDivElement | null>,
  positions: Map<string, number>,
  cue: string | null,
  direction: number | null,
  picked: string | null,
) {
  const [mode, setMode] = useState<Mode>("Choreografie");
  const turn = useRef<SVGGElement>(null);
  const angle = useRef(0);
  const holdUntil = useRef(0);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
      if (e.target instanceof Element && e.target.closest("input,textarea,select,[contenteditable=true]")) return;
      const option = modes[Number(e.key) - 1];
      if (option) setMode(option);
    };
    window.addEventListener("keydown", key);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("keydown", key);
    };
  }, []);

  const running = reduced ? "Ruhe" : mode;
  useLayoutEffect(() => {
    const group = turn.current;
    if (!group) return;
    const labels = Array.from(group.querySelectorAll<SVGTextElement>(".kreis-name"), el => {
      const x = Number(el.getAttribute("x")), y = Number(el.getAttribute("y"));
      return { el, x, y, a: atan2(y-550, x-550), left: null as boolean | null };
    });
    function fit() {
      for (const { el } of labels) {
        el.removeAttribute("textLength");
        if (el.getComputedTextLength() > 178) {
          el.setAttribute("lengthAdjust", "spacingAndGlyphs");
          el.setAttribute("textLength", "178");
        }
      }
    }
    fit();
    let alive = true;
    document.fonts.ready.then(() => { if (alive) fit(); });
    function paint(moving: boolean) {
      group!.setAttribute("transform", "rotate(" + angle.current * 180/PI + " 550 550)");
      for (const label of labels) {
        const { el, x, y, a } = label;
        const horizontal = cos(a + angle.current);
        const left = horizontal < 0;
        if (left !== label.left) {
          label.left = left;
          el.setAttribute("text-anchor", left ? "end" : "start");
          el.setAttribute("transform", "rotate(" + (a*180/PI + (left ? 180 : 0)) + " " + x + " " + y + ")");
        }
        const fade = moving ? Math.min(1, abs(horizontal) * 54) : 1;
        if (fade < 1 || el.style.opacity) el.style.opacity = fade === 1 ? "" : String(.36 + .64*fade);
      }
    }
    if (running === "Ruhe") angle.current = 0;
    paint(false);
    const origin = angle.current;
    const delta = direction === null ? 0 : cueTurn(direction, origin);
    const drift = running === "Rotation";
    let last = performance.now(), age = 0, id = 0;
    function tick(now: number) {
      const dt = Math.min(.07, (now-last)/1000);
      last = now;
      if (!document.hidden && now >= holdUntil.current && !frame.current?.querySelector(".kreis-guest:focus-visible")) {
        age += dt;
        const f = Math.min(1, age/3.6);
        angle.current = drift ? angle.current + dt*PI/90 : origin + delta*f*f*f*(10+f*(6*f-15));
        paint(drift || f < 1);
      }
      if (drift || age < 3.6) id = requestAnimationFrame(tick);
    }
    if (!picked && (drift || (running === "Choreografie" && delta))) id = requestAnimationFrame(tick);
    return () => { alive = false; cancelAnimationFrame(id); };
  }, [positions, cue, direction, picked, running, frame]);
  return { turn, running, setMode, reduced, hold: () => { holdUntil.current = performance.now()+1600; } };
}

// Fit long questions and group introductions without changing the map's scale.
export function usePanelFit(frame: RefObject<HTMLDivElement | null>, content: unknown, key: string | null) {
  useLayoutEffect(() => {
    const area = frame.current;
    const panel = area?.querySelector<HTMLElement>(".kreis-center");
    if (!area || !panel) return;
    let active = true;
    const fit = () => {
      if (!active || !area.clientWidth) return;
      const wide = area.clientWidth >= area.clientHeight * 1.6;
      const available = wide ? area.clientHeight * .66 : Math.min(area.clientWidth,area.clientHeight) * .44;
      panel.style.scale = String(Math.min(1, available / Math.max(panel.scrollHeight,1)));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    observer.observe(panel);
    document.fonts.ready.then(fit);
    fit();
    return () => { active = false; observer.disconnect(); };
  }, [frame, content, key]);
}
