"use client";
import { useEffect, useRef, useState } from "react";
import type { EffectId } from "./effects";
import type { Settings } from "./config";
import { photoAspect, renderPhoto } from "./label";

/** Prefer the Logitech webcam over the laptop's own camera. */
function pick(devices: MediaDeviceInfo[], wanted: string) {
  const cams = devices.filter((d) => d.kind === "videoinput");
  return (
    cams.find((d) => d.deviceId === wanted) ??
    cams.find((d) => /logi|brio|c9[0-9]{2}|streamcam/i.test(d.label)) ??
    cams[0]
  );
}

export type Camera = {
  video: HTMLVideoElement | null;
  ready: boolean;
  error: string;
  cameras: MediaDeviceInfo[];
  active: string;
};

/** Opens the camera in full HD and keeps it open while the page lives. */
export function useCamera(wanted: string): Camera {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [state, setState] = useState<Omit<Camera, "video">>({ ready: false, error: "", cameras: [], active: "" });

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    videoRef.current = video;

    async function open() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Dieser Browser gibt keine Kamera frei.");
        // Ask once without a device, so the labels become readable.
        let devices = await navigator.mediaDevices.enumerateDevices();
        if (!devices.some((d) => d.kind === "videoinput" && d.label)) {
          const probe = await navigator.mediaDevices.getUserMedia({ video: true });
          probe.getTracks().forEach((t) => t.stop());
          devices = await navigator.mediaDevices.enumerateDevices();
        }
        const cam = pick(devices, wanted);
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: cam ? { exact: cam.deviceId } : undefined,
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) return;
        video.srcObject = stream;
        await video.play();
        setState({
          ready: true,
          error: "",
          cameras: devices.filter((d) => d.kind === "videoinput"),
          active: stream.getVideoTracks()[0]?.getSettings().deviceId ?? cam?.deviceId ?? "",
        });
      } catch (error) {
        if (cancelled) return;
        const name = error instanceof Error ? error.name : "";
        setState((s) => ({
          ...s,
          ready: false,
          error:
            name === "NotAllowedError"
              ? "Der Browser darf die Kamera nicht benutzen. Bitte in der Adressleiste erlauben."
              : name === "NotFoundError" || name === "OverconstrainedError"
                ? "Keine Kamera gefunden. Ist die Logitech eingesteckt?"
                : error instanceof Error
                  ? error.message
                  : "Die Kamera startet nicht.",
        }));
      }
    }
    void open();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    };
  }, [wanted]);

  return { video: videoRef.current, ...state };
}

/**
 * The camera picture with the effect applied, live. Drawn small and scaled
 * up without smoothing, so the screen shows the same dots the label will.
 */
export function LivePreview({
  camera,
  effect,
  settings,
  width = 480,
  className,
}: {
  camera: Camera;
  effect: EffectId;
  settings: Settings;
  width?: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const aspect = photoAspect(settings);
  const height = Math.round(width / aspect);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = camera.video;
    if (!canvas || !video || !camera.ready) return;
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 45 || !video.videoWidth) return;
      last = now;
      renderPhoto(video, video.videoWidth, video.videoHeight, width, height, effect, settings, canvas);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [camera.video, camera.ready, effect, settings, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={className}
      style={{ aspectRatio: `${width} / ${height}`, ["--ar" as string]: width / height }}
      aria-label="Live-Bild der Kamera mit Effekt"
    />
  );
}

/** One still frame of the camera at full resolution, not mirrored yet. */
export function grab(video: HTMLVideoElement) {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d")!.drawImage(video, 0, 0);
  return canvas;
}

/** Messages from the laptop to the TV window. */
export type TvMessage =
  | { type: "state"; phase: "live" | "countdown" | "review" | "printing" | "done"; count: number; effect: EffectId; label: string }
  | { type: "hello" };

export const CHANNEL = "e23-fotobox";
