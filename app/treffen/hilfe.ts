import type { Vorschau } from "@/lib/treffen-auftrag";
import type { GastZeile } from "@/lib/treffen-store";

export type Antwort = { id?: string; added?: number; vorschau?: Vorschau };

export async function senden(body: unknown, host = ""): Promise<Antwort> {
  const response = await fetch(`/api/treffen${host ? `?key=${host}` : ""}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!response) throw new Error("Keine Verbindung zum Server. Versucht es gleich noch einmal.");
  if (response.status === 401) throw new Error("Eure Anmeldung ist abgelaufen. Ladet die Seite neu und meldet euch an.");
  if (!response.ok) throw new Error("Das hat nicht geklappt. Versucht es noch einmal.");
  return (await response.json()) as Antwort;
}

/** What every step of the hosts' page can use. */
export type Hilfe = {
  busy: boolean;
  /** What came of the last action. */
  note: string;
  /** Which of the copy buttons was pressed last. */
  copied: string;
  /**
   * Does something, shows what it returns, and reloads the data. One after
   * the other, in the order asked for. `still`: without locking the page,
   * for fields that save when they are left; the click that left them counts.
   */
  run: (work: () => Promise<string | void>, still?: boolean) => Promise<void>;
  /** Sends a change for the open event. */
  send: (body: Record<string, unknown>) => Promise<Antwort>;
  copy: (key: string, text: string) => Promise<void>;
};

export const vorname = (name: string) => name.trim().split(/\s+/)[0] ?? name;
/** The guest's personal page. */
export const gastLink = (guest: GastZeile) => `${location.origin}/g/${guest.token}`;
