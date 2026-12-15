"use client";
import { useCallback, useEffect, useState } from "react";

/**
 * The gallery: labels guests chose to share. It lives on this Mac only
 * (app/api/fotobox/galerie) and is shown at the party, nowhere else.
 */
const API = "/api/fotobox/galerie";
export const galleryImage = (id: string) => `${API}?id=${encodeURIComponent(id)}`;

/** The labels in the gallery, newest first; `on` is false when the gallery is off. */
export async function loadGallery(): Promise<{ on: boolean; items: string[] }> {
  try {
    const res = await fetch(API, { cache: "no-store" });
    const body = (await res.json()) as { galerie?: boolean; items?: string[] };
    return { on: Boolean(body.galerie), items: body.items ?? [] };
  } catch {
    return { on: false, items: [] };
  }
}

export async function shareLabel(image: string) {
  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image }),
  });
  if (!res.ok) throw new Error("Die Galerie hat das Bild nicht angenommen.");
}

export async function removeFromGallery(id: string | "all") {
  const query = id === "all" ? "all=1" : `id=${encodeURIComponent(id)}`;
  const res = await fetch(`${API}?${query}`, { method: "DELETE" });
  return res.ok;
}

/** Closes by itself after this long without a click, so the booth is ready again. */
const IDLE_MS = 60_000;

/** Full-screen gallery for the booth screen: a grid of labels, a click enlarges one. */
export function Gallery({ close }: { close: () => void }) {
  const [items, setItems] = useState<string[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [touched, setTouched] = useState(0);

  const reload = useCallback(() => {
    void loadGallery().then((g) => setItems(g.items));
  }, []);
  useEffect(reload, [reload]);

  useEffect(() => {
    const t = setTimeout(close, IDLE_MS);
    return () => clearTimeout(t);
  }, [touched, close]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (open) setOpen(null);
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  const remove = async (id: string) => {
    if (!window.confirm("Dieses Etikett aus der Galerie nehmen?")) return;
    await removeFromGallery(id);
    setOpen(null);
    reload();
  };

  return (
    <div className="fb-gallery" role="dialog" aria-label="Galerie" onPointerDown={() => setTouched((n) => n + 1)}>
      <header className="fb-gallery-top">
        <h2>Galerie {items ? <span>{items.length}</span> : null}</h2>
        <button type="button" className="fb-again" onClick={close}>
          Zurück zur Kamera
        </button>
      </header>
      {items === null ? (
        <p className="fb-wait">Lädt …</p>
      ) : items.length === 0 ? (
        <p className="fb-gallery-empty">Noch leer. Mach ein Foto und hak beim Drucken „Auch in die Galerie“ an.</p>
      ) : (
        <div className="fb-gallery-grid">
          {items.map((id) => (
            <button key={id} type="button" onClick={() => setOpen(id)} aria-label="Etikett groß ansehen">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={galleryImage(id)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {open && (
        <div className="fb-gallery-big" onClick={() => setOpen(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={galleryImage(open)} alt="Etikett aus der Galerie" />
          <div className="fb-gallery-actions" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="fb-again" onClick={() => setOpen(null)}>
              Zurück
            </button>
            <button type="button" className="fb-gallery-remove" onClick={() => void remove(open)}>
              Aus der Galerie nehmen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** For the TV: one label from the gallery after the other. */
export function GalleryShow({ every = 6000 }: { every?: number }) {
  const [items, setItems] = useState<string[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const load = () => void loadGallery().then((g) => setItems(g.items.slice(0, 60)));
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (items.length < 2) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % items.length), every);
    return () => clearInterval(t);
  }, [items.length, every]);

  if (!items.length) return null;
  const id = items[index % items.length];
  return (
    <figure className="fb-tv-gallery">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={id} src={galleryImage(id)} alt="Etikett aus der Galerie" />
      <figcaption>Aus der Galerie · {items.length}</figcaption>
    </figure>
  );
}
