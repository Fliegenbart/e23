import type { Kreis } from "@/lib/feier-kreis";
import { fragenFuer } from "@/lib/feier-fragen";
import { publicOrigin } from "@/lib/site";
import type { Settings } from "./config";

/**
 * The check-in station: the photo booth joined with the circle. A guest
 * picks their name, takes a picture and prints a name tag that says whom
 * to meet and what to ask. The plain booth at /fotobox stays as it is.
 */
export type Guest = Kreis["guests"][number];

/** The circle's guests and connections; needs the site session. */
export async function loadKreisData(): Promise<Kreis | "signin" | null> {
  try {
    const response = await fetch("/api/anmeldung/kreis", { cache: "no-store" });
    if (response.status === 401) return "signin";
    return response.ok ? ((await response.json()) as Kreis) : null;
  } catch {
    return null;
  }
}

/**
 * An event of its own (see /treffen): the same station, but the tag carries
 * a code to scan instead of names to look for.
 */
export type Station = {
  id: string;
  name: string;
  /** Per guest: the public code for the tag and the personal link for their phone. */
  codes: Record<string, { tag: string; token: string }>;
};

/** Phones cannot reach a booth that runs on the laptop itself. */
const origin = () => (/^(localhost|127\.|\[::1\])/.test(location.host) ? publicOrigin : location.origin);
export const tagUrl = (station: Station, guest: Guest) => `${origin()}/b/${station.codes[guest.id]?.tag ?? ""}`;
export const linkUrl = (station: Station, guest: Guest) => `${origin()}/g/${station.codes[guest.id]?.token ?? ""}`;

/** The guests of one event, in the shape the station already knows. */
export async function loadStationData(event: string): Promise<{ kreis: Kreis | "signin" | null; station: Station | null }> {
  try {
    const response = await fetch(`/api/treffen/station?event=${encodeURIComponent(event)}`, { cache: "no-store" });
    if (response.status === 401) return { kreis: "signin", station: null };
    if (!response.ok) return { kreis: null, station: null };
    const body = (await response.json()) as { id: string; name: string; guests: { id: string; name: string; tag: string; token: string }[] };
    return {
      kreis: { guests: body.guests.map(({ id, name }) => ({ id, name, photo: null, host: "" as const, coming: true })), links: [] },
      station: { id: body.id, name: body.name, codes: Object.fromEntries(body.guests.map(({ id, tag, token }) => [id, { tag, token }])) },
    };
  } catch {
    return { kreis: null, station: null };
  }
}

/** Tells the event that this guest has their tag. */
export async function markCheckedIn(id: string) {
  await fetch("/api/treffen/station", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => undefined);
}

/** Names are found without caring about case or accents. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export function findGuests(guests: Guest[], query: string, limit = 5) {
  const wanted = plain(query);
  if (!wanted) return [];
  const names = guests.map((guest) => ({ guest, name: plain(guest.name) }));
  const starts = names.filter(({ name }) => name.split(/\s+/).some((word) => word.startsWith(wanted)));
  const rest = names.filter((entry) => !starts.includes(entry) && entry.name.includes(wanted));
  return [...starts, ...rest].slice(0, limit).map((entry) => entry.guest);
}

/** Whom the tag sends this guest to, and with which question. */
export function introductions(kreis: Kreis, guest: Guest) {
  const names = new Map(kreis.guests.map((entry) => [entry.id, entry.name]));
  const own = kreis.links
    .filter((link) => link.guests.includes(guest.id))
    .sort((a, b) => Number(a.done) - Number(b.done));
  const people = [
    ...new Set(own.flatMap((link) => link.guests.filter((id) => id !== guest.id).map((id) => names.get(id) ?? ""))),
  ].filter(Boolean);
  return {
    people: people.slice(0, 3),
    more: Math.max(0, people.length - 3),
    question: own[0]?.questions[0] ?? fragenFuer(guest.id)[0]!,
  };
}

/**
 * The same label, laid out as a name tag: first name instead of the
 * wordmark, the people to meet and one question instead of the claim.
 */
export function tagSettings(settings: Settings, kreis: Kreis, guest: Guest, station?: Station | null): Settings {
  if (station)
    return {
      ...settings,
      art: false,
      headline: guest.name.trim().split(/\s+/)[0] ?? guest.name,
      event: "",
      claim: "Scann mich.",
      cta: "Dein Handy zeigt dir, was du mich fragen kannst.",
      qrUrl: tagUrl(station, guest),
      qrLabel: "",
    };
  const { people, more, question } = introductions(kreis, guest);
  const meet = people.length
    ? `Lern kennen: ${people.join(" · ")}${more ? ` +${more}` : ""}`
    : "Sprich jemanden an, den du noch nicht kennst.";
  return {
    ...settings,
    art: false,
    headline: guest.name.trim().split(/\s+/)[0] ?? guest.name,
    event: "",
    claim: meet,
    cta: `„${question}“`,
    qrUrl: "",
    words: 19,
  };
}

/** A square face from the camera picture, small enough for the circle. */
export function portrait(frame: HTMLCanvasElement, settings: Settings) {
  const FACE = 256;
  const side = Math.min(frame.width, frame.height) / Math.max(1, settings.zoom);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = FACE;
  const ctx = canvas.getContext("2d")!;
  if (settings.mirror) {
    ctx.translate(FACE, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(frame, (frame.width - side) / 2, (frame.height - side) / 2, side, side, 0, 0, FACE, FACE);
  return canvas.toDataURL("image/jpeg", 0.82);
}

/** Puts the picture on the guest's dot in the circle. */
export async function savePortrait(id: string, image: string) {
  const response = await fetch("/api/anmeldung/foto", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, image }),
  });
  if (!response.ok) throw new Error("Das Foto kam nicht im Kreis an.");
}
