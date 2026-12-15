"use client";
import { useEffect, useState } from "react";
import type { EffectId } from "../effects";
import { defaults, loadSettings, type Settings } from "../config";
import { effects } from "../effects";
import { CHANNEL, LivePreview, useCamera, type TvMessage } from "../live";
import { labelAspect } from "../label";
import { GalleryShow } from "../gallery";
import "../fotobox.css";

type State = Extract<TvMessage, { type: "state" }>;

/**
 * The big picture for the TV: the camera with the chosen effect, the
 * countdown, then the finished label. It follows the laptop window, which
 * sends what happens over a BroadcastChannel (same browser, same computer).
 */
export function TvScreen() {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [state, setState] = useState<State>({ type: "state", phase: "live", count: 0, effect: "klassik", label: "" });
  const camera = useCamera(settings.cameraId);

  useEffect(() => {
    setSettings(loadSettings());
    const onStorage = () => setSettings(loadSettings());
    window.addEventListener("storage", onStorage);
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event: MessageEvent<TvMessage>) => {
      if (event.data?.type === "state") setState(event.data);
    };
    channel.postMessage({ type: "hello" } satisfies TvMessage);
    return () => {
      window.removeEventListener("storage", onStorage);
      channel.close();
    };
  }, []);

  const name = effects.find((fx) => fx.id === state.effect)?.name ?? "";
  const showLabel = state.label && (state.phase === "review" || state.phase === "printing" || state.phase === "done");

  return (
    <main className="fb fb-tv" onDoubleClick={() => void document.documentElement.requestFullscreen?.()}>
      <div className="fb-tv-view">
        {showLabel ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="fb-label" src={state.label} alt="Das Etikett" style={{ ["--ar" as string]: labelAspect(settings) }} />
        ) : camera.error ? (
          <p className="fb-error">{camera.error}</p>
        ) : (
          <>
            <LivePreview camera={camera} effect={state.effect as EffectId} settings={settings} width={540} className="fb-live" />
            {state.phase === "countdown" && state.count > 0 && (
              <span key={state.count} className="fb-count">
                {state.count}
              </span>
            )}
            {state.phase === "countdown" && state.count === 0 && <span className="fb-flash" />}
          </>
        )}
      </div>
      <aside className="fb-tv-side">
        <p className="fb-brand">
          E23<span>.</span>
        </p>
        <h1>
          {state.phase === "done"
            ? "Dein Etikett kommt!"
            : showLabel
              ? "Drucken oder nochmal?"
              : state.phase === "countdown"
                ? "Lächeln!"
                : "Fotobox"}
        </h1>
        <p className="fb-tv-fx">{showLabel ? "" : `Look: ${name}`}</p>
        <p className="fb-tv-how">Bedienung mit der Maus am Laptop.</p>
        {state.phase === "live" && <GalleryShow />}
        <p className="fb-made">
          {settings.claim} {settings.cta}
        </p>
      </aside>
    </main>
  );
}
