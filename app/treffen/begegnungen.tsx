"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Vorschau } from "@/lib/treffen-auftrag";
import { ANSPRUCH, FAEDEN, PRO_GAST_MAX, fadenText } from "@/lib/treffen-faden";
import type { Offen } from "@/lib/treffen-seite";
import type { GastZeile, Treffen, Verbindung } from "@/lib/treffen-store";
import type { Hilfe } from "./hilfe";
import { FADEN_FARBE, Garn, Zwirn } from "./zwirn";

const herkunft = { hand: "Von euch verbunden", zufall: "Vom Los verbunden", ki: "" } as const;

/** One connection: the two guests with the yarn between them, what they share, and the question they will get. */
function Paar({ link, a, b, schreibt, ki, hilfe }: { link: Verbindung; a: GastZeile; b: GastZeile; schreibt: boolean; ki: boolean; hilfe: Hilfe }) {
  const { busy, run, send } = hilfe;
  const change = (body: Record<string, unknown>) => void run(async () => void (await send({ link: link.id, ...body })), true);
  const others = link.fragen.filter((question) => question !== link.question);
  const pair = `${a.name} und ${b.name}`;
  return (
    <li className="tr-paar">
      <div className="tr-verbunden">
        <p>
          <b>{a.name}</b>
          <span>{a.welt}</span>
        </p>
        {link.werte ? <Zwirn werte={link.werte} staerke={link.strength} /> : <Garn straenge={[{ farbe: "#a39b8e", dicke: 0.3 }]} dreh={0} />}
        <p>
          <b>{b.name}</b>
          <span>{b.welt}</span>
        </p>
      </div>
      <div className="tr-inhalt">
        <textarea
          key={`h${link.hint}${link.anlass}`}
          rows={1}
          className="tr-anlass"
          defaultValue={link.hint || link.anlass}
          maxLength={200}
          placeholder={herkunft[link.source] || "Was die beiden verbindet, ist nicht freigegeben"}
          aria-label={`Anlass für ${pair}`}
          onBlur={(e) => {
            const text = e.target.value.replace(/\s+/g, " ").trim();
            if (text !== (link.hint || link.anlass)) change({ hint: text });
          }}
        />
        <textarea
          key={`q${link.question}`}
          rows={2}
          maxLength={240}
          defaultValue={link.question}
          placeholder={schreibt ? "Die Fragen werden gerade geschrieben …" : "Eigene Frage für die beiden; ohne kommt eine allgemeine"}
          aria-label={`Frage für ${pair}`}
          onBlur={(e) => {
            const question = e.target.value.trim();
            if (question !== link.question) change({ question });
          }}
        />
        {schreibt && link.question && <p className="tr-quiet">Vorläufige Frage. Eine persönlichere wird gerade geschrieben; gebt ihr jetzt frei, bleibt es bei dieser.</p>}
        {!schreibt && (others.length > 0 || (ki && link.source === "ki")) && (
          <details>
            <summary>{others.length ? "Weitere Fragen für die beiden" : "Andere Frage"}</summary>
            <div className="tr-alternativen">
              {others.length > 0 && <p className="tr-quiet">Wer zuerst scannt, bekommt die Frage oben, der andere eine von diesen. Tippt eine an, um sie nach oben zu holen.</p>}
              {others.map((question) => (
                <button key={question} type="button" disabled={busy} onClick={() => change({ question })}>
                  {question}
                </button>
              ))}
              {ki && link.source === "ki" && (
                <button type="button" className="tr-plain" disabled={busy} onClick={() => void run(async () => void (await send({ neu: link.id })))}>
                  {link.approved ? "Zurückziehen und drei neue schreiben lassen" : "Drei neue schreiben lassen"}
                </button>
              )}
            </div>
          </details>
        )}
      </div>
      <div className="tr-entscheid">
        {!link.approved && (
          <button type="button" className="tr-ja" disabled={busy} onClick={() => void run(() => freigeben(send, [link]))}>
            Freigeben
          </button>
        )}
        <button type="button" className="tr-danger" disabled={busy} onClick={() => void run(async () => void (await send({ removeLink: link.id })))}>
          {link.approved ? "Trennen" : "Verwerfen"}
        </button>
      </div>
    </li>
  );
}

/** Releases what is on the screen. What the model has written in the meantime comes back to be read first. */
async function freigeben(send: Hilfe["send"], links: Verbindung[]) {
  const { added = 0 } = await send({ approve: links.map(({ id, fassung }) => ({ id, fassung })) });
  const rest = links.length - added;
  if (rest) return rest === 1 ? "Für eine Begegnung ist gerade eine neue Frage gekommen. Lest sie noch einmal, dann gebt frei." : `Für ${rest} Begegnungen sind gerade neue Fragen gekommen. Lest sie noch einmal, dann gebt frei.`;
  return links.length > 1 ? "Alle freigegeben. Die Gäste sehen ihre Begegnungen jetzt auf ihrer Seite." : undefined;
}

export function Begegnungen({ event, offen, hilfe }: { event: Treffen; offen: Offen; hilfe: Hilfe }) {
  const { guests, links, stand } = offen;
  const { busy, run, send } = hilfe;
  const router = useRouter();
  const ki = event.ki === "lokal";
  // Values stored by an earlier version need not be one of the three.
  const near = ANSPRUCH.reduce((best, entry) => (Math.abs(entry.wert - event.schwelle) < Math.abs(best.wert - event.schwelle) ? entry : best));
  const [pro, setPro] = useState(event.pro_gast);
  const [mindest, setMindest] = useState<number>(near.wert);
  const [preview, setPreview] = useState<Vorschau | null>(null);
  const [one, setOne] = useState("");
  const [other, setOther] = useState("");

  const byId = new Map(guests.map((guest) => [guest.id, guest]));
  const alive = links.filter((link) => !link.declined);
  const offered = alive.filter((link) => !link.approved).sort((x, y) => y.strength - x.strength);
  const released = alive.filter((link) => link.approved).sort((x, y) => y.strength - x.strength);
  const refused = links.filter((link) => link.declined && !link.verworfen).length;
  const unwritten = offered.filter((link) => stand.schreibt.includes(link.id)).length;
  const connected = new Set(alive.flatMap((link) => [link.a, link.b]));
  const lonely = guests.filter((guest) => !connected.has(guest.id));
  const sucht = ["stimme", "sichten", "probe"].includes(stand.phase);
  const active = sucht || stand.fragen.open > 0;
  const changed = pro !== event.pro_gast || mindest !== event.schwelle;
  const found = stand.phase === "fertig";

  // While something is being worked on the page keeps itself up to date.
  useEffect(() => {
    if (!active) return;
    // Not while someone is typing: a new question would take the field from under their hands.
    const timer = setInterval(() => document.activeElement?.tagName !== "TEXTAREA" && router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [active, router]);

  // The settings answer at once: what would they give?
  useEffect(() => {
    if (!found || !changed) return setPreview(null);
    let stale = false;
    send({ vorschau: { pro, mindest } }).then(
      (result) => !stale && setPreview(result.vorschau ?? null),
      () => !stale && setPreview(null),
    );
    return () => {
      stale = true;
    };
  }, [pro, mindest, changed, found, send]);

  const search = (wie: "neue" | "alle" | "ohne") => {
    if (offered.length && !confirm("Vorschläge, die ihr noch nicht freigegeben habt, werden ersetzt. Freigegebene bleiben.")) return;
    void run(async () => {
      if (changed) await send({ bilden: { pro, mindest } });
      await send({ finde: wie });
    });
  };
  const card = (link: Verbindung) => {
    const [a, b] = [byId.get(link.a), byId.get(link.b)];
    return a && b ? <Paar key={link.id} link={link} a={a} b={b} schreibt={stand.schreibt.includes(link.id)} ki={ki} hilfe={hilfe} /> : null;
  };
  const share = ({ open, done, failed }: { open: number; done: number; failed: number }) => (done + failed) / Math.max(1, open + done + failed);
  // Two passes over the room, then the closer look: about half the time each.
  const progress = stand.phase === "stimme" ? share(stand.stimmen) / 2 : stand.phase === "probe" ? 0.5 + share(stand.proben) / 2 : 0.5;

  return (
    <>
      <section className="tr-suche">
        <h2>
          {event.answered} von {guests.length} Gästen haben etwas von sich erzählt
        </h2>
        <div className="tr-regler">
          <div role="group" aria-label="Begegnungen pro Gast">
            <p>Höchstens so viele Begegnungen pro Gast</p>
            <div className="tr-wahl">
              {Array.from({ length: PRO_GAST_MAX }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" aria-pressed={pro === n} disabled={sucht} onClick={() => setPro(n)}>
                  {n}
                </button>
              ))}
            </div>
            <p className="tr-quiet">Zwei oder drei für einen Abend, mehr für einen ganzen Tag.</p>
          </div>
          <div role="group" aria-label="Anspruch">
            <p>Wie sicher soll es passen?</p>
            <div className="tr-wahl">
              {ANSPRUCH.map(({ wert, name }) => (
                <button key={wert} type="button" aria-pressed={mindest === wert} disabled={sucht} onClick={() => setMindest(wert)}>
                  {name}
                </button>
              ))}
            </div>
            <p className="tr-quiet">{ANSPRUCH.find((entry) => entry.wert === mindest)?.text}</p>
          </div>
        </div>

        {sucht ? (
          <div className="tr-arbeit" role="status">
            <div className="tr-arbeit-garn">
              <Garn straenge={Object.values(FADEN_FARBE).map((farbe) => ({ farbe, dicke: 0.5 }))} dreh={0.7} breite={600} style={{ clipPath: `inset(0 ${100 - Math.round(progress * 100)}% 0 0)` }} />
            </div>
            <p>{stand.phase === "probe" ? `Die aussichtsreichsten Paare werden nebeneinandergelegt: ${stand.proben.done} von ${stand.proben.done + stand.proben.open + stand.proben.failed}.` : `Für jeden Gast wird der ganze Raum durchgegangen: ${stand.stimmen.done} von ${stand.stimmen.done + stand.stimmen.open + stand.stimmen.failed}.`} Ihr könnt die Seite schließen, es läuft weiter.</p>
          </div>
        ) : (
          <p className="tr-links">
            {found && changed ? (
              <button type="button" className="tr-go" disabled={busy} onClick={() => void run(async () => void (await send({ bilden: { pro, mindest } })))}>
                So auswählen
              </button>
            ) : (
              <button type="button" className="tr-go" disabled={busy || event.answered < 2} onClick={() => search("neue")}>
                {found ? "Noch einmal suchen" : "Begegnungen finden"}
              </button>
            )}
            {event.answered < 2 ? (
              <span className="tr-quiet">Dafür braucht es mindestens zwei Gäste mit Angaben.</span>
            ) : preview ? (
              <span>
                Ergibt {preview.paare} neue Vorschläge; {preview.ohne.length || "niemand"} von {preview.dabei} {preview.ohne.length === 1 ? "bleibt" : "bleiben"} ohne.
              </span>
            ) : (
              found && stand.neu > 0 && <span>{stand.neu === 1 ? "Ein Gast hat" : `${stand.neu} Gäste haben`} seit der letzten Suche etwas geändert.</span>
            )}
          </p>
        )}
        {ki && !stand.wach && (active || !found) && (
          <div className="tr-note">
            <p>
              <b>Der Rechner mit der KI ist gerade nicht erreichbar.</b> {found ? "Die persönlicheren Fragen kommen, sobald er wieder da ist. Mit den vorläufigen geht der Abend auch." : `${active ? "Sobald er wieder da ist, geht es weiter." : "Die Suche beginnt, sobald er da ist."} Ihr könnt auch sofort aus den angetippten Themen auswählen und die Sätze später dazunehmen.`}
            </p>
            {!found && (
              <button type="button" disabled={busy || event.answered < 2} onClick={() => search("ohne")}>
                Jetzt aus den Themen auswählen
              </button>
            )}
          </div>
        )}
        {stand.stimmen.failed + stand.proben.failed + stand.fragen.failed > 0 && <p className="tr-quiet">{stand.stimmen.failed + stand.proben.failed + stand.fragen.failed} Teilschritte sind nicht gelungen und wurden übergangen.</p>}
      </section>

      {alive.length > 0 && (
        <details className="tr-legende">
          <summary>So lest ihr die Fäden</summary>
          <dl>
            {FAEDEN.map((faden) => (
              <div key={faden}>
                <dt>
                  <Garn straenge={[{ farbe: FADEN_FARBE[faden], dicke: 0.8 }]} dreh={0.5} breite={60} />
                  {fadenText[faden].name}
                </dt>
                <dd>{fadenText[faden].kurz}</dd>
              </div>
            ))}
          </dl>
          <p className="tr-quiet">Dicker heißt deutlicher, enger gedreht heißt insgesamt stärker. Dazu zählt, ob die beiden ähnlich gern reden und ob sie aus verschiedenen Ecken kommen. Eine feste Formel rechnet das aus; gleiche Angaben ergeben immer dieselbe Auswahl.</p>
        </details>
      )}

      {offered.length > 0 && (
        <section>
          <div className="tr-titelzeile">
            <h2>
              {offered.length} {offered.length === 1 ? "Vorschlag" : "Vorschläge"} zum Durchsehen
            </h2>
            <button type="button" className="tr-take" disabled={busy} onClick={() => (!unwritten || confirm(`Bei ${unwritten} ${unwritten === 1 ? "Vorschlag" : "Vorschlägen"} wird die persönliche Frage noch geschrieben. Trotzdem mit den vorläufigen Fragen freigeben?`)) && void run(() => freigeben(send, offered))}>
              Alle freigeben
            </button>
          </div>
          <p>Lest Anlass und Frage gegen; beides könnt ihr hier ändern. Erst was ihr freigebt, sehen die beiden Gäste und der Bildschirm.</p>
          <ul className="tr-paare">{offered.map(card)}</ul>
        </section>
      )}
      {released.length > 0 && (
        <section>
          <h2>{released.length} freigegeben</h2>
          {refused > 0 && <p className="tr-quiet">{refused === 1 ? "Eine Begegnung hat ein Gast" : `${refused} Begegnungen haben Gäste`} für sich gestrichen.</p>}
          <ul className="tr-paare">{released.map(card)}</ul>
        </section>
      )}

      {guests.length > 1 && (
        <section>
          <h2>{lonely.length && alive.length ? `${lonely.length} ${lonely.length === 1 ? "Gast" : "Gäste"} noch ohne Begegnung` : "Selbst verbinden"}</h2>
          {lonely.length > 0 && alive.length > 0 && <p>{lonely.map((guest) => guest.name).join(", ")}</p>}
          <form
            className="tr-pair"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const { added } = await send({ connect: [one, other] });
                setOther("");
                if (!added) return "Einer der beiden hat diese Begegnung für sich gestrichen. Das gilt.";
              });
            }}
          >
            {[
              { wert: one, setze: setOne, nicht: other, name: "Erster Gast" },
              { wert: other, setze: setOther, nicht: one, name: "Zweiter Gast" },
            ].map(({ wert, setze, nicht, name }) => (
              <select key={name} value={wert} onChange={(e) => setze(e.target.value)} aria-label={name}>
                <option value="">Gast wählen</option>
                {[...lonely, ...guests.filter((guest) => connected.has(guest.id))]
                  .filter((guest) => guest.id !== nicht)
                  .map((guest) => (
                    <option key={guest.id} value={guest.id}>
                      {guest.name}
                    </option>
                  ))}
              </select>
            ))}
            <button disabled={busy || !one || !other}>Verbinden</button>
          </form>
          <p className="tr-links">
            <button type="button" disabled={busy} onClick={() => void run(async () => { const { added } = await send({ fill: true }); return added ? `Das Los hat ${added} Begegnungen ergänzt.` : "Alle haben schon genug Begegnungen."; })}>
              Rest auslosen
            </button>
            {links.some((link) => link.source === "zufall") && (
              <button type="button" className="tr-danger" disabled={busy} onClick={() => void run(async () => void (await send({ clearChance: true })))}>
                Ausgeloste entfernen
              </button>
            )}
            <span className="tr-quiet">Das Los ergänzt, bis alle {event.pro_gast} haben, und mischt dabei die Ecken, aus denen eure Gäste kommen.</span>
          </p>
        </section>
      )}
    </>
  );
}
