"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { effects, type EffectId } from "./effects";
import { defaults, labelSizes, loadSettings, logos, printArea, saveSettings, type LabelSize, type Settings } from "./config";
import { labelAspect, loadAssets, renderLabel } from "./label";
import { CHANNEL, LivePreview, grab, useCamera, type TvMessage } from "./live";
import "./fotobox.css";

type Phase = "live" | "countdown" | "review" | "printing" | "done";

/** After this long without a click, a finished picture gives way to the camera. */
const IDLE_MS = 90_000;
const DONE_MS = 7_000;

export function Fotobox() {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [effect, setEffect] = useState<EffectId>("klassik");
  const [phase, setPhase] = useState<Phase>("live");
  const [count, setCount] = useState(0);
  const [label, setLabel] = useState("");
  const [message, setMessage] = useState("");
  const [direct, setDirect] = useState(false);
  const [panel, setPanel] = useState(false);
  const frameRef = useRef<HTMLCanvasElement | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const camera = useCamera(settings.cameraId);

  useEffect(() => {
    setSettings(loadSettings());
    void loadAssets();
    fetch("/api/fotobox/print")
      .then((r) => (r.ok ? r.json() : { direct: false }))
      .then((r: { direct?: boolean }) => setDirect(Boolean(r.direct)))
      .catch(() => setDirect(false));
  }, []);

  const update = (patch: Partial<Settings>) =>
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveSettings(next);
      return next;
    });

  // Keep the TV window in step.
  useEffect(() => {
    const channel = new BroadcastChannel(CHANNEL);
    channelRef.current = channel;
    return () => channel.close();
  }, []);
  const stateRef = useRef<TvMessage>({ type: "state", phase, count, effect, label });
  useEffect(() => {
    stateRef.current = { type: "state", phase, count, effect, label };
    channelRef.current?.postMessage(stateRef.current);
  }, [phase, count, effect, label]);
  useEffect(() => {
    const channel = channelRef.current;
    if (!channel) return;
    const onMessage = (event: MessageEvent<TvMessage>) => {
      if (event.data?.type === "hello") channel.postMessage(stateRef.current);
    };
    channel.addEventListener("message", onMessage);
    return () => channel.removeEventListener("message", onMessage);
  }, []);

  const compose = useCallback(
    async (fx: EffectId) => {
      const frame = frameRef.current;
      if (!frame) return;
      const canvas = await renderLabel(frame, fx, settings);
      setLabel(canvas.toDataURL("image/png"));
    },
    [settings],
  );

  const shoot = useCallback(async () => {
    if (!camera.video || !camera.ready || phase === "countdown" || phase === "printing") return;
    setMessage("");
    setPhase("countdown");
    for (let n = Math.max(0, Math.round(settings.countdown)); n > 0; n--) {
      setCount(n);
      await new Promise((r) => setTimeout(r, 1000));
    }
    setCount(0);
    frameRef.current = grab(camera.video);
    await compose(effect);
    setPhase("review");
  }, [camera.video, camera.ready, phase, settings.countdown, compose, effect]);

  // A new effect on a finished picture: lay out the label again.
  const choose = (fx: EffectId) => {
    setEffect(fx);
    if (phase === "review") void compose(fx);
  };
  // So do new settings.
  useEffect(() => {
    if (phase === "review") void compose(effect);
    // Only when the settings change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  const print = useCallback(async () => {
    if (!label || phase !== "review") return;
    setPhase("printing");
    setMessage("");
    try {
      if (direct) {
        const res = await fetch("/api/fotobox/print", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: label }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { detail?: string };
          throw new Error(body.detail || "Der Drucker antwortet nicht.");
        }
      } else {
        // The browser's own dialog. Chrome started with --kiosk-printing skips it.
        await new Promise((r) => setTimeout(r, 50));
        window.print();
      }
      setPhase("done");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Drucken hat nicht geklappt.");
      setPhase("review");
    }
  }, [label, phase, direct]);

  const again = () => {
    setPhase("live");
    setLabel("");
    setMessage("");
    frameRef.current = null;
  };

  // Back to the camera by itself, so the next guest finds it ready.
  useEffect(() => {
    if (phase !== "done" && phase !== "review") return;
    const t = setTimeout(again, phase === "done" ? DONE_MS : IDLE_MS);
    return () => clearTimeout(t);
  }, [phase, label]);

  // Space takes the picture or prints it; Escape starts over; E opens settings.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (panel || (event.target as HTMLElement)?.closest?.("input, textarea, select")) return;
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        if (phase === "live") void shoot();
        else if (phase === "review") void print();
      } else if (event.key === "Escape" && phase !== "printing") again();
      else if (event.key.toLowerCase() === "e") setPanel(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, shoot, print, panel]);

  const size = labelSizes[settings.size] ?? labelSizes.gross;
  // The printed image covers only the part the printer reaches; the rest stays margin.
  const area = printArea(size);

  return (
    <main className="fb">
      <style>{`@page { size: ${size.width}mm ${size.height}mm; margin: ${area.top}mm ${area.right}mm ${area.bottom}mm ${area.left}mm; }`}</style>
      <header className="fb-top">
        <p className="fb-brand">
          E23<span>.</span> <em>Fotobox</em>
        </p>
        <p className="fb-steps">
          <b className={phase === "live" || phase === "countdown" ? "on" : ""}>1 Effekt wählen</b>
          <b className={phase === "countdown" ? "on" : ""}>2 Foto machen</b>
          <b className={phase === "review" || phase === "printing" || phase === "done" ? "on" : ""}>3 Etikett drucken</b>
        </p>
      </header>

      <section className="fb-stage">
        <div className="fb-view">
          {phase === "review" || phase === "printing" || phase === "done" ? (
            label ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="fb-label" src={label} alt="Vorschau des Etiketts" style={{ ["--ar" as string]: labelAspect(settings) }} />
            ) : null
          ) : camera.error ? (
            <p className="fb-error">{camera.error}</p>
          ) : (
            <>
              <LivePreview camera={camera} effect={effect} settings={settings} className="fb-live" />
              {!camera.ready && <p className="fb-wait">Kamera startet …</p>}
              {phase === "countdown" && count > 0 && (
                <span key={count} className="fb-count">
                  {count}
                </span>
              )}
              {phase === "countdown" && count === 0 && <span className="fb-flash" />}
            </>
          )}
          {phase === "done" && (
            <div className="fb-done">
              <strong>Dein Etikett kommt!</strong>
              <span>Nimm es mit. Und frag uns, was wir sonst so bauen.</span>
            </div>
          )}
        </div>

        <aside className="fb-side">
          <h2>{phase === "review" ? "Gefällt’s dir?" : "Wähle deinen Look"}</h2>
          <div className="fb-effects" role="radiogroup" aria-label="Effekt">
            {effects.map((fx) => (
              <button
                key={fx.id}
                type="button"
                role="radio"
                aria-checked={effect === fx.id}
                className={effect === fx.id ? "on" : ""}
                onClick={() => choose(fx.id)}
                disabled={phase === "countdown" || phase === "printing"}
              >
                <b>{fx.name}</b>
                <span>{fx.hint}</span>
              </button>
            ))}
          </div>

          {phase === "review" || phase === "printing" || phase === "done" ? (
            <div className="fb-actions">
              <button type="button" className="fb-go" onClick={() => void print()} disabled={phase !== "review"}>
                {phase === "printing" ? "Druckt …" : phase === "done" ? "Gedruckt" : "Drucken"}
              </button>
              <button type="button" className="fb-again" onClick={again} disabled={phase === "printing"}>
                Nochmal
              </button>
            </div>
          ) : (
            <div className="fb-actions">
              <button
                type="button"
                className="fb-go"
                onClick={() => void shoot()}
                disabled={!camera.ready || phase === "countdown"}
              >
                {phase === "countdown" ? "Lächeln!" : "Foto machen"}
              </button>
            </div>
          )}
          {message && <p className="fb-message">{message}</p>}
          <p className="fb-made">
            {settings.claim} {settings.cta}
          </p>
        </aside>
      </section>

      <button type="button" className="fb-gear" aria-label="Einstellungen" onClick={() => setPanel(true)}>
        ⚙
      </button>
      {panel && (
        <SettingsPanel
          settings={settings}
          update={update}
          cameras={camera.cameras}
          active={camera.active}
          direct={direct}
          close={() => setPanel(false)}
        />
      )}

      {/* Only this goes to the printer. */}
      {label && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="fb-print" src={label} alt="" style={{ width: `${area.width}mm`, height: `${area.height}mm` }} />
      )}
    </main>
  );
}

function SettingsPanel({
  settings,
  update,
  cameras,
  active,
  direct,
  close,
}: {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  cameras: MediaDeviceInfo[];
  active: string;
  direct: boolean;
  close: () => void;
}) {
  return (
    <div className="fb-panel" role="dialog" aria-label="Einstellungen">
      <div className="fb-panel-box">
        <h2>Einstellungen</h2>
        <p className="fb-note">
          Gelten nur auf diesem Rechner. Drucken:{" "}
          {direct ? "direkt an den DYMO (ohne Dialog)." : "über den Druckdialog des Browsers."}
        </p>
        <label>
          Kamera
          <select value={settings.cameraId || active} onChange={(e) => update({ cameraId: e.target.value })}>
            {cameras.map((c, i) => (
              <option key={c.deviceId} value={c.deviceId}>
                {c.label || `Kamera ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
        <label>
          Etikett
          <select value={settings.size} onChange={(e) => update({ size: e.target.value as LabelSize })}>
            {Object.entries(labelSizes).map(([id, s]) => (
              <option key={id} value={id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Helligkeit ({settings.brightness > 0 ? "+" : ""}
          {settings.brightness.toFixed(2)})
          <input
            type="range"
            min={-1}
            max={1}
            step={0.05}
            value={settings.brightness}
            onChange={(e) => update({ brightness: Number(e.target.value) })}
          />
        </label>
        <label>
          Zoom ({settings.zoom.toFixed(1)}×)
          <input
            type="range"
            min={1}
            max={3}
            step={0.1}
            value={settings.zoom}
            onChange={(e) => update({ zoom: Number(e.target.value) })}
          />
        </label>
        <label>
          Countdown (Sekunden)
          <input
            type="number"
            min={0}
            max={10}
            value={settings.countdown}
            onChange={(e) => update({ countdown: Number(e.target.value) })}
          />
        </label>
        <label className="fb-check">
          <input type="checkbox" checked={settings.mirror} onChange={(e) => update({ mirror: e.target.checked })} />
          Spiegelbild (wie ein Spiegel)
        </label>
        <label>
          Schriftzug oben
          <input value={settings.headline} onChange={(e) => update({ headline: e.target.value })} />
        </label>
        <label>
          Anlass und Datum
          <input value={settings.event} onChange={(e) => update({ event: e.target.value })} />
        </label>
        <label>
          Botschaft
          <textarea rows={2} value={settings.claim} onChange={(e) => update({ claim: e.target.value })} />
        </label>
        <label>
          Einladung
          <input value={settings.cta} onChange={(e) => update({ cta: e.target.value })} />
        </label>
        <label>
          QR-Code führt zu (leer = kein QR-Code)
          <input value={settings.qrUrl} onChange={(e) => update({ qrUrl: e.target.value })} />
        </label>
        <label>
          Text unter dem QR-Code
          <input value={settings.qrLabel} onChange={(e) => update({ qrLabel: e.target.value })} />
        </label>
        <fieldset>
          <legend>Logos</legend>
          {logos.map((logo) => (
            <label key={logo.id} className="fb-check">
              <input
                type="checkbox"
                checked={settings.logos[logo.id]}
                onChange={(e) => update({ logos: { ...settings.logos, [logo.id]: e.target.checked } })}
              />
              {logo.name}
            </label>
          ))}
        </fieldset>
        <div className="fb-panel-actions">
          <button
            type="button"
            onClick={() => {
              update({ ...defaults, cameraId: settings.cameraId });
            }}
          >
            Texte zurücksetzen
          </button>
          <a href="/fotobox/tv" target="e23-fotobox-tv">
            Fenster für den Fernseher öffnen
          </a>
          <button type="button" className="fb-close" onClick={close}>
            Fertig
          </button>
        </div>
      </div>
    </div>
  );
}
