import { isKi, type EffectId } from "./effects";
import type { Settings } from "./config";
import { photoAspect, renderPhoto } from "./label";

/** Longest side of the picture ComfyUI gets and paints (a multiple of 16). */
const SIZE = 768;

/**
 * Let ComfyUI redraw the photo in a KI look. Sends the ink version of the
 * same crop the label uses and returns the painting, already cut and
 * mirrored: lay it out with zoom 1 and no mirror.
 */
export async function paint(frame: HTMLCanvasElement, effect: EffectId, settings: Settings) {
  if (!isKi(effect)) throw new Error("not a KI look");
  const aspect = photoAspect(settings);
  const w = aspect >= 1 ? SIZE : Math.round((SIZE * aspect) / 16) * 16;
  const h = aspect >= 1 ? Math.round(SIZE / aspect / 16) * 16 : SIZE;
  const sketch = renderPhoto(frame, frame.width, frame.height, w, h, effect, settings);
  const res = await fetch("/api/fotobox/ki", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: sketch.toDataURL("image/png"), style: effect.slice(3) }),
  });
  if (!res.ok) throw new Error("Die KI malt gerade nicht. Nimm einen anderen Look.");
  const { image } = (await res.json()) as { image: string };
  const img = new Image();
  img.src = image;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext("2d")!.drawImage(img, 0, 0);
  return canvas;
}

/** Whether this booth can use the KI looks (ComfyUI configured and running). */
export async function kiAvailable() {
  try {
    const res = await fetch("/api/fotobox/ki");
    return res.ok && Boolean(((await res.json()) as { ki?: boolean }).ki);
  } catch {
    return false;
  }
}
