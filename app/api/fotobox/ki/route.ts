import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { json, local, pngFrom } from "../local";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * KI looks for the photo booth: ComfyUI on this Mac redraws the photo as a
 * woodcut, a cubist painting or a face made of fruit (Z-Image-Turbo, image
 * to image). The booth sends a black-and-white ink version of the photo:
 * that steers the model towards drawing while it keeps the face's shape.
 *
 * Off unless FOTOBOX_COMFYUI names the ComfyUI server (on the Studio
 * http://127.0.0.1:8188), and only for requests to 127.0.0.1 or localhost.
 * The photo goes to ComfyUI's temp folder, which ComfyUI empties when it
 * restarts; nothing goes to the internet.
 */
const comfy = (process.env.FOTOBOX_COMFYUI ?? "").trim().replace(/\/+$/, "");

const STYLES = {
  duerer:
    "a black and white woodcut engraving portrait in the style of Albrecht Duerer, 1500s, fine cross-hatching, bold black lines on white paper, high contrast, no color",
  picasso:
    "a cubist portrait painting in the style of Pablo Picasso 1910, fragmented geometric planes, face seen from front and side at once, black and white, bold black outlines, high contrast",
  arcimboldo:
    "a portrait in the style of Giuseppe Arcimboldo, the face composed entirely of fruits and vegetables, still life, black and white ink drawing, high contrast, white background",
} as const;
type Style = keyof typeof STYLES;

/** How strongly the model may change the picture: more is more art, less is more likeness. */
const DENOISE = 0.62;
const TIMEOUT_MS = 60_000;

function workflow(image: string, prompt: string) {
  return {
    "1": { class_type: "UNETLoader", inputs: { unet_name: "z_image_turbo_bf16.safetensors", weight_dtype: "default" } },
    "2": { class_type: "CLIPLoader", inputs: { clip_name: "qwen_3_4b.safetensors", type: "lumina2" } },
    "3": { class_type: "VAELoader", inputs: { vae_name: "ae.safetensors" } },
    "4": { class_type: "ModelSamplingAuraFlow", inputs: { model: ["1", 0], shift: 3 } },
    "5": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: prompt } },
    "6": { class_type: "ConditioningZeroOut", inputs: { conditioning: ["5", 0] } },
    "7": { class_type: "LoadImage", inputs: { image: `${image} [temp]` } },
    "8": { class_type: "VAEEncode", inputs: { pixels: ["7", 0], vae: ["3", 0] } },
    "9": {
      class_type: "KSampler",
      inputs: {
        model: ["4", 0],
        positive: ["5", 0],
        negative: ["6", 0],
        latent_image: ["8", 0],
        seed: Math.floor(Math.random() * 2 ** 31),
        steps: 9,
        cfg: 1,
        sampler_name: "res_multistep",
        scheduler: "simple",
        denoise: DENOISE,
      },
    },
    "10": { class_type: "VAEDecode", inputs: { samples: ["9", 0], vae: ["3", 0] } },
    "11": { class_type: "PreviewImage", inputs: { images: ["10", 0] } },
  };
}

async function reachable() {
  if (!comfy) return false;
  try {
    const res = await fetch(`${comfy}/system_stats`, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  return json({ ki: local(req) && (await reachable()) });
}

type History = Record<
  string,
  { status?: { status_str?: string }; outputs?: Record<string, { images?: { filename: string; subfolder: string; type: string }[] }> }
>;

export async function POST(req: NextRequest) {
  if (!comfy || !local(req)) return json({ error: "off" }, 404);
  const body = (await req.json().catch(() => null)) as { image?: unknown; style?: unknown } | null;
  const png = pngFrom(body?.image);
  const style = typeof body?.style === "string" && body.style in STYLES ? (body.style as Style) : null;
  if (!png || !style) return json({ error: "invalid" }, 400);

  const deadline = AbortSignal.timeout(TIMEOUT_MS);
  try {
    // Into ComfyUI's temp folder, not its input folder: guests' photos don't stay.
    const form = new FormData();
    form.append("type", "temp");
    form.append("overwrite", "true");
    form.append("image", new Blob([new Uint8Array(png)], { type: "image/png" }), `fotobox-${randomUUID()}.png`);
    const up = await fetch(`${comfy}/upload/image`, { method: "POST", body: form, signal: deadline });
    if (!up.ok) throw new Error(`upload ${up.status}`);
    const { name } = (await up.json()) as { name: string };

    const queued = await fetch(`${comfy}/prompt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: workflow(name, STYLES[style]) }),
      signal: deadline,
    });
    if (!queued.ok) throw new Error(`prompt ${queued.status}: ${(await queued.text()).slice(0, 200)}`);
    const { prompt_id: id } = (await queued.json()) as { prompt_id: string };

    for (;;) {
      await new Promise((r) => setTimeout(r, 400));
      if (deadline.aborted) throw new Error("timeout");
      const history = (await (await fetch(`${comfy}/history/${id}`, { signal: deadline })).json()) as History;
      const entry = history[id];
      if (!entry) continue;
      if (entry.status?.status_str === "error") throw new Error("comfyui error");
      const image = entry.outputs?.["11"]?.images?.[0];
      if (!image) continue;
      const view = await fetch(`${comfy}/view?${new URLSearchParams(image)}`, { signal: deadline });
      if (!view.ok) throw new Error(`view ${view.status}`);
      const out = Buffer.from(await view.arrayBuffer());
      return json({ image: `data:image/png;base64,${out.toString("base64")}` });
    }
  } catch (error) {
    console.error("fotobox ki failed", error instanceof Error ? error.message : error);
    return json({ error: "ki" }, 502);
  }
}
