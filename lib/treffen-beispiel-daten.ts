import type { Werte } from "./treffen-faden.ts";
import type { Abgegeben } from "./treffen-lesen.ts";

/** Recorded from a run of the whole procedure with Qwen 4 on our own computer. */
export const BEISPIEL: { paare: { wer: [string, string]; stimmen: Abgegeben[]; probe: Werte | null; anlass: string; fragen: string[] }[] } = { paare: [] };
