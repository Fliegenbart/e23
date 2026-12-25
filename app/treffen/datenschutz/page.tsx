import type { Metadata } from "next";
import { legal } from "@/lib/feier";
import { FRIST_STUNDEN } from "@/lib/treffen-store";
import "../treffen.css";

export const metadata: Metadata = { title: "Datenschutz — Zwirn", robots: { index: false, follow: false } };

/**
 * What guests of an event are told about their data. Public: it is linked
 * from the guest's page and from a scanned name tag.
 *
 * A draft until a lawyer has read it; the note at the top says so. The
 * technical statements are kept in step with the code (docs/treffen-datenschutz.md).
 */
export default function TreffenDatenschutz() {
  return (
    <main className="tr tr-guest tr-legal">
      <header>
        <p className="tr-mark">
          Zwirn<span>.</span>
        </p>
        <h1>Datenschutz</h1>
        <p className="tr-note">Entwurf. Dieser Text ist technisch geprüft, aber noch nicht rechtlich.</p>
      </header>

      <section>
        <h2>Wer verantwortlich ist</h2>
        <p>Verantwortlich für deine Daten ist der Veranstalter, der dich eingeladen hat. Er nennt dir in der Einladung, an wen du dich wenden kannst.</p>
        <p>
          Das Werkzeug betreibt in seinem Auftrag: {legal.name}, {legal.street}, {legal.city}, <a href={`mailto:${legal.email}`}>{legal.email}</a>.
        </p>
      </section>

      <section>
        <h2>Was gespeichert wird</h2>
        <ul>
          <li>Dein Name und, wenn der Veranstalter sie einträgt, woher du kommst (Branche, Bereich oder Ort).</li>
          <li>Wenn du den Fragebogen ausfüllst: deine Antworten, deine Freigaben und der Zeitpunkt deiner Einwilligung.</li>
          <li>Am Abend: dass du dein Namensschild abgeholt hast, wessen Schild du gescannt hast, welche Frage du bekommen und wie du sie bewertet hast.</li>
        </ul>
        <p>Keine E-Mail-Adresse, kein Standort, keine Recherche über dich im Netz. Niemand wird geortet: Eine Begegnung entsteht nur, wenn jemand ein Schild scannt.</p>
      </section>

      <section>
        <h2>Wozu</h2>
        <p>Um Gäste miteinander ins Gespräch zu bringen: mit Vorschlägen, wer wen treffen könnte, und mit einer Frage für den Einstieg. Für nichts anderes, insbesondere nicht für Werbung.</p>
        <p>Der Fragebogen ist freiwillig. Rechtsgrundlage für alles, was du dort angibst, ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Für deinen Namen auf Gästeliste, Namensschild und Bildschirm ist es das berechtigte Interesse des Veranstalters an der Durchführung der Veranstaltung (Art. 6 Abs. 1 lit. f DSGVO).</p>
      </section>

      <section>
        <h2>Wer was sieht</h2>
        <ul>
          <li>Deine Antworten im Wortlaut sieht kein Mensch: kein Gast, nicht der Veranstalter.</li>
          <li>Ein Bildschirm auf der Veranstaltung zeigt Namen, woher jemand kommt, und zwischen wem ein Gespräch vorgeschlagen ist oder stattgefunden hat. Zu einem Vorschlag können dort der Anlass und die Frage stehen.</li>
          <li>Nur Antworten, die du ausdrücklich freigibst, können in eine Frage einfließen, die ein anderer Gast über dich bekommt, und als Anlass genannt werden (etwa „Beide: Langlauf“). Der Veranstalter liest diese Fragen und Anlässe vorher gegen. Erst danach stehen sie bei den beiden Gästen und auf dem Bildschirm.</li>
          <li>Auf deiner persönlichen Seite siehst du, mit wem dir ein Gespräch vorgeschlagen wird. Du kannst jeden Vorschlag streichen.</li>
        </ul>
      </section>

      <section>
        <h2>Künstliche Intelligenz</h2>
        <p>Der Veranstalter entscheidet je Veranstaltung, ob und wie künstliche Intelligenz eingesetzt wird. Welche Variante gilt, steht auf deiner persönlichen Seite.</p>
        <ul>
          <li>
            <b>Ohne KI:</b> Es gibt keinen Fragebogen. Fragen kommen aus einer festen Liste.
          </li>
          <li>
            <b>KI auf eigenem Rechner:</b> Deine Antworten werden ohne deinen Namen von einem Sprachmodell gelesen, das auf einem eigenen Rechner des Betreibers läuft. Es notiert Stichworte und schreibt Fragen; wer zu wem passt, entscheiden feste Regeln. Nichts geht an einen KI-Dienst.
          </li>
          <li>
            <b>KI-Dienst:</b> Deine Antworten gehen ohne deinen Namen an Claude, einen Dienst des Anbieters Anthropic (USA). Er liest die Antworten aller Gäste, schlägt vor, zwischen wem ein Gespräch lohnt, und schreibt die Fragen. In eine Frage fließt nur ein, was die beiden Beteiligten freigegeben haben. Direkt nach dem Speichern zeigt er dir, und nur dir, eine Beispielfrage aus dem, was du freigegeben hast.
          </li>
        </ul>
        <p>In keinem Fall werden deine Antworten zum Training eines Modells verwendet. Die Vorschläge sind Anregungen; niemand ist verpflichtet, ihnen zu folgen, und sie haben keine rechtliche Wirkung für dich.</p>
      </section>

      <section>
        <h2>Wo die Daten liegen</h2>
        <p>Die Seite läuft bei Vercel, die Datenbank bei Neon. Beide sind als Auftragsverarbeiter eingebunden. Beim Aufruf der Seite verarbeitet Vercel technisch notwendige Daten wie die IP-Adresse in Server-Protokollen.</p>
      </section>

      <section>
        <h2>Löschung</h2>
        <p>
          {FRIST_STUNDEN} Stunden nach dem Ende der Veranstaltung wird alles automatisch gelöscht: Name, Antworten, Vorschläge und Begegnungen. Vorher kannst du deine Antworten jederzeit selbst auf deiner persönlichen Seite löschen; damit verschwinden auch die Vorschläge und Fragen, die daraus entstanden sind.
        </p>
      </section>

      <section>
        <h2>Deine Rechte</h2>
        <p>Du kannst Auskunft, Berichtigung, Löschung und Einschränkung der Verarbeitung verlangen, der Verarbeitung widersprechen, deine Einwilligung jederzeit widerrufen und dich bei einer Datenschutz-Aufsichtsbehörde beschweren. Wende dich dafür an den Veranstalter oder an die oben genannte Adresse.</p>
      </section>
    </main>
  );
}
