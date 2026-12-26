import type { CSSProperties } from "react";
import { FAEDEN, fadenText, fadenWert, type Werte } from "@/lib/treffen-faden";

/** One colour per kind of thread, wherever a connection is drawn. */
export const FADEN_FARBE = { neugier: "#d8402f", funke: "#e79a12", weg: "#2f6fd0", antrieb: "#1c9467" } as const;

type Strang = { farbe: string; /** 0 to 1. */ dicke: number };

const HOEHE = 24;

/**
 * A drawn piece of yarn: every strand winds round the others. More strands
 * and thicker ones are a stronger connection; `dreh` is how tightly it is
 * spun, from 0 to 1.
 */
export function Garn({ straenge, dreh = 0.6, breite = 220, titel, style }: { straenge: Strang[]; dreh?: number; breite?: number; titel?: string; style?: CSSProperties }) {
  const mid = HOEHE / 2;
  const swing = straenge.length > 1 ? 2.6 + straenge.length : 1.6;
  const turn = 62 - 30 * dreh;
  const drawn = straenge.map(({ farbe, dicke }, i) => {
    const phase = (i / straenge.length) * 2 * Math.PI;
    // Pieces in front are drawn after pieces behind, so the strands really cross.
    let front = "";
    let back = "";
    let was: boolean | null = null;
    for (let x = 0; x <= breite; x += 3) {
      const angle = (x / turn) * 2 * Math.PI + phase;
      const near = Math.cos(angle) > 0;
      const point = `${x} ${(mid + swing * Math.sin(angle)).toFixed(1)}`;
      if (near !== was) {
        // Both pieces share this point, or a gap would show.
        if (was !== null) was ? (front += `L${point}`) : (back += `L${point}`);
        near ? (front += `M${point}`) : (back += `M${point}`);
      } else near ? (front += `L${point}`) : (back += `L${point}`);
      was = near;
    }
    return { farbe, front, back, dicke: 1.4 + 2.8 * dicke };
  });
  return (
    <svg className="tr-garn" viewBox={`0 0 ${breite} ${HOEHE}`} preserveAspectRatio="none" role={titel ? "img" : undefined} aria-label={titel} aria-hidden={titel ? undefined : true} style={style}>
      {drawn.map((s, i) => (
        <path key={`b${i}`} d={s.back} stroke={s.farbe} strokeWidth={s.dicke} opacity={0.55} />
      ))}
      {drawn.map((s, i) => (
        <path key={`f${i}`} d={s.front} stroke={s.farbe} strokeWidth={s.dicke} />
      ))}
    </svg>
  );
}

/** What holds two guests together, drawn. Threads too weak to matter are left out. */
export function Zwirn({ werte, staerke }: { werte: Werte; staerke: number }) {
  const strands = FAEDEN.map((faden) => ({ faden, wert: fadenWert(werte, faden) })).filter((entry) => entry.wert >= 0.2);
  if (!strands.length) return <Garn straenge={[{ farbe: "#a39b8e", dicke: 0.2 }]} dreh={0} titel="Loser Faden" />;
  return <Garn straenge={strands.map(({ faden, wert }) => ({ farbe: FADEN_FARBE[faden], dicke: wert }))} dreh={staerke / 100} titel={`Verbunden durch ${strands.map(({ faden }) => fadenText[faden].name).join(", ")}`} />;
}
