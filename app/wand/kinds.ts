import type { Note } from "@/lib/wall-shared";

/**
 * The kinds of text on the wall, each with its colour, and how deep it sits in
 * the orb: 1 is the skin, 0 the core. What people scrawl and say hangs outside,
 * questions and ideas further in, essays and fundamentals at the centre.
 *
 * Kept in step with the kinds of the flat wall; once those are in flux, both
 * should read from one module.
 */
export const kinds = [
  { id: "news", label: "Aus dem Netz", color: "#6d685c", depth: 0.97, tags: ["news"] },
  { id: "essay", label: "Essay", color: "#27407a", depth: 0.3, tags: ["essay", "aufsatz"] },
  { id: "frage", label: "Frage", color: "#9a6a0e", depth: 0.62, tags: ["frage", "fragen"] },
  {
    id: "idee",
    label: "Idee & Projekt",
    color: "#2c6a43",
    depth: 0.7,
    tags: ["idee", "ideen", "konzept", "projekt", "workshop", "angebot"],
  },
  {
    id: "wissen",
    label: "Wissen",
    color: "#1b6572",
    depth: 0.5,
    tags: ["wissen", "studie", "daten", "forschung", "quelle"],
  },
  {
    id: "stimme",
    label: "Stimme",
    color: "#a3412a",
    depth: 0.9,
    tags: ["stimme", "stimmen", "zitat"],
  },
] as const;
export const thought = {
  id: "gedanke" as const,
  label: "Kritzeleien",
  color: "#3b3a35",
  depth: 1,
  tags: [] as readonly string[],
};
export type Kind = (typeof kinds)[number] | typeof thought;
export type KindId = Kind["id"];
export const allKinds: readonly Kind[] = [...kinds, thought];

export function kindOf(n: Note): Kind {
  for (const k of kinds) if (k.tags.some((t) => n.tags.includes(t))) return k;
  if (n.long) return kinds[1];
  return thought;
}
