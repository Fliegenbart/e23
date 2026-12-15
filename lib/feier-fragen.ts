/**
 * Icebreaker questions for the party. The hosts cannot know every guest's
 * job, so the questions are not tailored to anyone: they are about business
 * and AI, and anyone in the room can answer them. Every connection gets
 * three of them, always the same three for the same connection.
 */
export const fragen = [
  "Welche Aufgabe würdest du sofort an eine KI abgeben – und welche niemals?",
  "Was hat KI dieses Jahr an deiner Arbeit wirklich verändert?",
  "Wofür hast du KI zuletzt benutzt, was dir fast ein bisschen peinlich ist?",
  "Wenn Intelligenz nichts mehr kostet: Wofür zahlt man dir dann noch Geld?",
  "Welche Entscheidung würdest du nie einer Maschine überlassen?",
  "Was sollte man in deinem Beruf in fünf Jahren noch selbst können?",
  "Welches Geschäft würdest du gründen, wenn du morgen zehn KI-Mitarbeiter hättest?",
  "Womit hat dich eine KI zuletzt überrascht?",
  "Was glaubst du über KI, das die meisten hier im Raum anders sehen?",
  "Welchen Teil deiner Arbeit gibst du nicht her, auch wenn eine Maschine ihn könnte?",
  "KI schenkt dir einen freien Tag pro Woche. Was machst du damit?",
  "Welches bekannte Unternehmen gibt es in zehn Jahren nicht mehr?",
  "Wobei vertraust du einem Menschen mehr als jeder KI?",
  "Was war dein schönster Fehlversuch mit einem KI-Werkzeug?",
  "Was sollten Kinder heute lernen, das keine Maschine ersetzt?",
  "Was ist das Menschlichste an deinem Job?",
  "Welche eine Frage würdest du einer KI stellen, die alles weiß?",
  "Was wird in deiner Branche gerade überschätzt – und was unterschätzt?",
  "Was ist wertvoller geworden, seit jeder eine KI in der Tasche hat?",
  "Was machst du bewusst noch von Hand, obwohl es schneller ginge?",
  "Woran erkennst du, dass eine Idee von einem Menschen kommt?",
  "Welches Produkt fehlt der Welt noch, obwohl es jetzt möglich wäre?",
  "Was würdest du einem Unternehmen raten, das KI bisher ignoriert hat?",
  "Für welche Arbeit würdest du auch in zwanzig Jahren lieber einen Menschen bezahlen?",
];

/** Three different entries of a list, always the same three for the same id. */
export function auswahl(list: readonly string[], id: string): string[] {
  let seed = 2166136261;
  for (let i = 0; i < id.length; i++) {
    seed = Math.imul(seed ^ id.charCodeAt(i), 16777619) >>> 0;
  }
  const start = seed % list.length;
  // A step that shares no factor with the list's length visits every entry.
  const steps = [5, 7, 11].filter((n) => list.length % n !== 0);
  const step = steps[(seed >>> 8) % steps.length] ?? 1;
  return [0, 1, 2].map((n) => list[(start + n * step) % list.length]!);
}

/** Three different questions, chosen by the connection's id. */
export function fragenFuer(id: string): string[] {
  return auswahl(fragen, id);
}
