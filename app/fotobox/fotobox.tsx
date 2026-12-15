"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Kreis } from "@/lib/feier-kreis";
import QRCode from "qrcode";
import { findGuests, introductions, linkUrl, loadKreisData, loadStationData, markCheckedIn, portrait, savePortrait, tagSettings, type Guest, type Station } from "./checkin";
import { effects, isKi, type EffectId } from "./effects";
import { defaults, labelSizes, loadSettings, logos, printArea, saveSettings, type LabelSize, type Settings } from "./config";
import { labelAspect, loadAssets, renderLabel } from "./label";
import { CHANNEL, LivePreview, grab, useCamera, type TvMessage } from "./live";
import { kiAvailable, paint } from "./ki";
import { Gallery, loadGallery, removeFromGallery, shareLabel } from "./gallery";
import "./fotobox.css";

type Phase = "live" | "countdown" | "review" | "printing" | "done";

/** After this long without a click, a finished picture gives way to the camera. */
const IDLE_MS = 90_000;
const DONE_MS = 7_000;
/** Long enough to scan the code that connects a guest's phone. */
const CONNECT_MS = 40_000;

export function Fotobox({ checkin = false }: { /** The check-in station: name first, the label becomes a name tag. */ checkin?: boolean }) {
  const [saved, setSettings] = useState<Settings>(defaults);
  // Check-in: the circle's guests, who is standing here, and their consent.
  const [kreis, setKreis] = useState<Kreis | "signin" | null>(null);
  const [guest, setGuest] = useState<Guest | null>(null);
  const [query, setQuery] = useState("");
  const [inKreis, setInKreis] = useState(false);
  // An event of its own: tags carry a code, and the screen offers the guest's link.
  const [station, setStation] = useState<Station | null>(null);
  const [connect, setConnect] = useState("");
  /** With a guest chosen the label is laid out as their name tag. */
  const settings = useMemo(
    () => (guest && kreis && kreis !== "signin" ? tagSettings(saved, kreis, guest, station) : saved),
    [saved, guest, kreis, station],
  );
  const [effect, setEffect] = useState<EffectId>("klassik");
  const [phase, setPhase] = useState<Phase>("live");
  const [count, setCount] = useState(0);
  const [label, setLabel] = useState("");
  const [message, setMessage] = useState("");
  const [direct, setDirect] = useState(false);
  const [panel, setPanel] = useState(false);
  // The KI looks show only when ComfyUI runs on this Mac.
  const [ki, setKi] = useState(false);
  const [painting, setPainting] = useState(false);
  // The gallery is on when FOTOBOX_GALLERY names a folder; guests opt in per label.
  const [gallery, setGallery] = useState(false);
  const [share, setShare] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const frameRef = useRef<HTMLCanvasElement | null>(null);
  // Frames from the countdown, for Kubismus: one shard from each moment.
  const momentsRef = useRef<HTMLCanvasElement[]>([]);
  // KI paintings of this photo, so going back to a KI look doesn't wait again.
  const paintedRef = useRef(new Map<string, HTMLCanvasElement>());
  // Only the latest choice may put its label on screen.
  const composeRef = useRef(0);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const camera = useCamera(settings.cameraId);

  useEffect(() => {
    setSettings(loadSettings());
    void loadAssets();
    void kiAvailable().then(setKi);
    void loadGallery().then((g) => setGallery(g.on));
    const event = new URLSearchParams(location.search).get("event");
    if (checkin && event)
      void loadStationData(event).then((loaded) => {
        setKreis(loaded.kreis);
        setStation(loaded.station);
      });
    else if (checkin) void loadKreisData().then(setKreis);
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
      const token = ++composeRef.current;
      if (!isKi(fx)) {
        setPainting(false);
        const canvas = await renderLabel(frame, fx, settings, momentsRef.current);
        if (token === composeRef.current) setLabel(canvas.toDataURL("image/png"));
        return;
      }
      // KI: ComfyUI paints first (a few seconds), then the painting goes on the label.
      const key = `${fx}|${settings.zoom}|${settings.mirror}|${settings.brightness}|${settings.size}|${settings.art}`;
      let painted = paintedRef.current.get(key);
      if (!painted) {
        setLabel("");
        setPainting(true);
        try {
          painted = await paint(frame, fx, settings);
          paintedRef.current.set(key, painted);
        } catch (error) {
          if (token === composeRef.current) {
            setPainting(false);
            setMessage(error instanceof Error ? error.message : "Die KI malt gerade nicht.");
          }
          return;
        }
      }
      if (token !== composeRef.current) return;
      const canvas = await renderLabel(painted, "klassik", { ...settings, zoom: 1, mirror: false });
      if (token !== composeRef.current) return;
      setPainting(false);
      setLabel(canvas.toDataURL("image/png"));
    },
    [settings],
  );

  const shoot = useCallback(async () => {
    if (!camera.video || !camera.ready || phase === "countdown" || phase === "printing") return;
    setMessage("");
    setPhase("countdown");
    const moments: HTMLCanvasElement[] = [];
    for (let n = Math.max(0, Math.round(settings.countdown)); n > 0; n--) {
      setCount(n);
      // One frame at the start of each of the last three seconds.
      if (n <= 3) moments.push(grab(camera.video));
      await new Promise((r) => setTimeout(r, 1000));
    }
    momentsRef.current = moments;
    paintedRef.current.clear();
    setCount(0);
    frameRef.current = grab(camera.video);
    setPhase("review");
    await compose(effect);
  }, [camera.video, camera.ready, phase, settings.countdown, compose, effect]);

  // A new effect on a finished picture: lay out the label again.
  const choose = (fx: EffectId) => {
    setEffect(fx);
    setMessage("");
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
      if (guest && station) {
        void markCheckedIn(guest.id);
        void QRCode.toDataURL(linkUrl(station, guest), { margin: 1, width: 360 }).then(setConnect, () => setConnect(""));
      }
      if (guest && inKreis && !station && frameRef.current) {
        try {
          await savePortrait(guest.id, portrait(frameRef.current, saved));
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Das Foto kam nicht im Kreis an.");
        }
      }
      if (gallery && share) {
        try {
          await shareLabel(label);
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Die Galerie hat das Bild nicht angenommen.");
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Drucken hat nicht geklappt.");
      setPhase("review");
    }
  }, [label, phase, direct, gallery, share, guest, inKreis, saved, station]);

  const again = () => {
    setPhase("live");
    setLabel("");
    setMessage("");
    setShare(false);
    setGuest(null);
    setQuery("");
    setInKreis(false);
    setConnect("");
    frameRef.current = null;
    momentsRef.current = [];
    paintedRef.current.clear();
    composeRef.current++;
    setPainting(false);
  };

  // Back to the camera by itself, so the next guest finds it ready.
  useEffect(() => {
    if (phase !== "done" && phase !== "review") return;
    const t = setTimeout(again, phase === "done" ? (connect ? CONNECT_MS : DONE_MS) : IDLE_MS);
    return () => clearTimeout(t);
  }, [phase, label, connect]);

  // Space takes the picture or prints it; Escape starts over; E opens settings.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (panel || showGallery || (event.target as HTMLElement)?.closest?.("input, textarea, select, button, a")) return;
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        if (phase === "live") void shoot();
        else if (phase === "review") void print();
      } else if (event.key === "Escape" && phase !== "printing") again();
      else if (event.key.toLowerCase() === "e") setPanel(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, shoot, print, panel, showGallery]);

  const size = labelSizes[settings.size] ?? labelSizes.gross;
  // The printed image covers only the part the printer reaches; the rest stays margin.
  const area = printArea(size);

  return (
    <main className="fb">
      <style>{`@page { size: ${size.width}mm ${size.height}mm; margin: ${area.top}mm ${area.right}mm ${area.bottom}mm ${area.left}mm; }`}</style>
      <header className="fb-top">
        <p className="fb-brand">
          E23<span>.</span> <em>{checkin ? "Check-in" : "Fotobox"}</em>
        </p>
        <p className="fb-steps">
          <b className={phase === "live" || phase === "countdown" ? "on" : ""}>{checkin ? "1 Namen und Look wählen" : "1 Effekt wählen"}</b>
          <b className={phase === "countdown" ? "on" : ""}>2 Foto machen</b>
          <b className={phase === "review" || phase === "printing" || phase === "done" ? "on" : ""}>{checkin ? "3 Namensschild drucken" : "3 Etikett drucken"}</b>
        </p>
      </header>

      <section className="fb-stage">
        <div className="fb-view">
          {phase === "review" || phase === "printing" || phase === "done" ? (
            label ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="fb-label" src={label} alt="Vorschau des Etiketts" style={{ ["--ar" as string]: labelAspect(settings) }} />
            ) : painting ? (
              <p className="fb-painting">
                <strong>Die KI malt dein Bild …</strong>
                <span>ein paar Sekunden, hier auf diesem Rechner</span>
              </p>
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
              <strong>{checkin ? "Dein Namensschild kommt!" : "Dein Etikett kommt!"}</strong>
              <span>{station ? "Kleb es dir an. Andere scannen den Code darauf." : "Nimm es mit. Und frag uns, was wir sonst so bauen."}</span>
            </div>
          )}
        </div>

        {phase === "done" && connect && (
          <div className="fb-connect">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={connect} alt="Code, der dein Handy verbindet" />
            <p>
              <strong>Jetzt dein Handy verbinden</strong>
              <span>Scanne diesen Code mit der Kamera. Danach zeigt dir dein Handy bei jedem Namensschild eine Frage.</span>
              <small>Der Code gehört nur dir. Dein Namensschild kommt gerade aus dem Drucker.</small>
              <button type="button" className="fb-go" onClick={again}>
                Fertig
              </button>
            </p>
          </div>
        )}

        <aside className="fb-side">
          {checkin && (
            <div className="fb-who">
              {kreis === "signin" ? (
                <p className="fb-message">
                  Für die Gästeliste bitte erst <a href="/?next=fotobox/checkin">anmelden</a>.
                </p>
              ) : kreis === null ? (
                <p className="fb-who-note">Die Gästeliste lädt oder ist gerade nicht erreichbar.</p>
              ) : guest ? (
                <>
                  <h2>Hallo {guest.name.trim().split(/\s+/)[0]}!</h2>
                  <p className="fb-who-note">
                    {(() => {
                      const { people, more } = introductions(kreis, guest);
                      if (station) return "Auf dein Schild kommt ein Code. Wer ihn scannt, bekommt eine Frage für euch beide.";
                      return people.length
                        ? `Auf deinem Schild: ${people.join(", ")}${more ? ` und ${more} weitere` : ""}.`
                        : "Für dich gibt es noch keine Verbindung. Dein Schild bekommt trotzdem eine Frage.";
                    })()}
                  </p>
                  {phase === "live" && (
                    <button type="button" className="fb-who-change" onClick={() => setGuest(null)}>
                      Ich bin jemand anderes
                    </button>
                  )}
                </>
              ) : (
                <>
                  <h2>Wer bist du?</h2>
                  <input
                    type="search"
                    value={query}
                    placeholder="Namen tippen"
                    aria-label="Eigenen Namen suchen"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={phase !== "live"}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      const first = findGuests(kreis.guests, query)[0];
                      if (e.key === "Enter" && first) {
                        setGuest(first);
                        setQuery("");
                      }
                    }}
                  />
                  {query.trim() && (
                    <ul>
                      {findGuests(kreis.guests, query).map((g) => (
                        <li key={g.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setGuest(g);
                              setQuery("");
                            }}
                          >
                            {g.name}
                          </button>
                        </li>
                      ))}
                      {findGuests(kreis.guests, query).length === 0 && <li className="is-none">Kein Name passt</li>}
                    </ul>
                  )}
                  <p className="fb-who-note">Ohne Namen druckt die Box ein Etikett ohne Verbindungen.</p>
                </>
              )}
            </div>
          )}
          <h2>{phase === "review" ? "Gefällt’s dir?" : "Wähle deinen Look"}</h2>
          <div className="fb-effects" role="radiogroup" aria-label="Effekt">
            {effects.filter((fx) => ki || !fx.ki).map((fx) => (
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
              {gallery && (
                <label className="fb-share">
                  <input
                    type="checkbox"
                    checked={share}
                    onChange={(e) => setShare(e.target.checked)}
                    disabled={phase !== "review"}
                  />
                  <span>
                    <b>Auch in die Galerie</b>
                    <small>Alle hier auf der Feier können es dann sehen.</small>
                  </span>
                </label>
              )}
              {guest && !station && (
                <label className="fb-share">
                  <input
                    type="checkbox"
                    checked={inKreis}
                    onChange={(e) => setInKreis(e.target.checked)}
                    disabled={phase !== "review"}
                  />
                  <span>
                    <b>Mein Foto im Kreis zeigen</b>
                    <small>Es erscheint neben deinem Namen auf dem großen Bildschirm.</small>
                  </span>
                </label>
              )}
              <button type="button" className="fb-go" onClick={() => void print()} disabled={phase !== "review" || !label}>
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
              {gallery && (
                <button type="button" className="fb-again" onClick={() => setShowGallery(true)} disabled={phase === "countdown"}>
                  Galerie ansehen
                </button>
              )}
            </div>
          )}
          {message && <p className="fb-message">{message}</p>}
          <p className="fb-made">
            {saved.claim} {saved.cta}
          </p>
        </aside>
      </section>

      <button type="button" className="fb-gear" aria-label="Einstellungen" onClick={() => setPanel(true)}>
        ⚙
      </button>
      {showGallery && <Gallery close={() => setShowGallery(false)} />}
      {panel && (
        <SettingsPanel
          gallery={gallery}
          settings={saved}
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
  gallery,
  settings,
  update,
  cameras,
  active,
  direct,
  close,
}: {
  gallery: boolean;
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
        <label className="fb-check">
          <input type="checkbox" checked={settings.art} onChange={(e) => update({ art: e.target.checked })} />
          Kunst-Layout: großes Bild, E23. im Bild, ohne Satz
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
        {gallery && <GalleryAdmin />}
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

/** In the settings: how full the gallery is, and emptying it after the party. */
function GalleryAdmin() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    void loadGallery().then((g) => setCount(g.items.length));
  }, []);
  const empty = async () => {
    if (!window.confirm(`Alle ${count} Etiketten aus der Galerie löschen? Das lässt sich nicht rückgängig machen.`)) return;
    await removeFromGallery("all");
    setCount((await loadGallery()).items.length);
  };
  return (
    <fieldset>
      <legend>Galerie</legend>
      <p className="fb-note">
        {count === null ? "…" : `${count} Etiketten`}, gespeichert nur auf diesem Rechner. Nach der Feier bitte leeren.
      </p>
      <div className="fb-panel-actions">
        <button type="button" onClick={() => void empty()} disabled={!count}>
          Galerie leeren
        </button>
      </div>
    </fieldset>
  );
}
