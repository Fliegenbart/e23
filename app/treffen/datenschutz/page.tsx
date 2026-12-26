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
          <li>Wenn du etwas von dir erzählst: die Themen, die du antippst, deine Sätze, deine Freigaben und der Zeitpunkt deiner Einwilligung.</li>
          <li>Am Abend: dass du dein Namensschild abgeholt hast, wessen Schild du gescannt hast, welche Frage du bekommen und wie du sie bewertet hast.</li>
        </ul>
        <p>Keine E-Mail-Adresse, kein Standort, keine Recherche über dich im Netz. Niemand wird geortet: Eine Begegnung entsteht nur, wenn jemand ein Schild scannt.</p>
      </section>

      <section>
        <h2>Wozu</h2>
        <p>Um Gäste miteinander ins Gespräch zu bringen: mit Vorschlägen, wer wen treffen könnte, und mit einer Frage für den Einstieg. Für nichts anderes, insbesondere nicht für Werbung.</p>
        <p>Etwas von dir zu erzählen ist freiwillig. Rechtsgrundlage für alles, was du dort angibst, ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Für deinen Namen auf Gästeliste, Namensschild und Bildschirm ist es das berechtigte Interesse des Veranstalters an der Durchführung der Veranstaltung (Art. 6 Abs. 1 lit. f DSGVO).</p>
      </section>

      <section>
        <h2>Wer was sieht</h2>
        <ul>
          <li>Deine Sätze im Wortlaut sieht kein Mensch: kein Gast, nicht der Veranstalter. Sind sie gespeichert, zeigt auch deine eigene Seite sie nicht mehr an. Wie du am liebsten redest, zeigen wir ebenfalls niemandem.</li>
          <li>Der Veranstalter sieht, ob du etwas angegeben hast, und zu jedem Vorschlag, welche Art von Verbindung es ist und wie stark. Dazu kann auch ein Satz beitragen, den du nicht freigegeben hast; sein Inhalt steht dort nicht.</li>
          <li>Ein Bildschirm auf der Veranstaltung zeigt Namen, woher jemand kommt, und zwischen wem ein Gespräch vorgeschlagen ist oder stattgefunden hat. Zu einem Vorschlag können dort der Anlass und die Frage stehen. Stellen Gastgeber ihre Gäste einander persönlich vor, bekommen sie dafür einen Satz, in dem stehen kann, was ihr freigegeben oder angetippt habt.</li>
          <li>Themen, die du antippst, und Sätze, die du ausdrücklich freigibst, können als Anlass genannt werden (etwa „Beide: Garten“) und in eine Frage einfließen, die ein anderer Gast an dich bekommt. Bei vorgeschlagenen Begegnungen liest der Veranstalter beides vorher gegen. Scannt dich jemand spontan, entsteht die Frage erst in dem Moment und niemand liest sie vorher.</li>
          <li>Auf deiner persönlichen Seite siehst du, mit wem dir ein Gespräch vorgeschlagen wird. Du kannst jeden Vorschlag streichen.</li>
        </ul>
      </section>

      <section>
        <h2>Wie die Vorschläge entstehen</h2>
        <p>Wer wem vorgeschlagen wird, rechnet eine feste Formel aus. Sie zählt vier Dinge: ob einer kennt, worauf der andere neugierig ist; ob ihr eine Begeisterung teilt; ob ihr einen ähnlichen Weg hinter euch habt; ob euch dasselbe umtreibt. Danach achtet sie darauf, dass möglichst niemand leer ausgeht. Der Veranstalter entscheidet, welche Vorschläge er freigibt.</p>
        <p>Der Veranstalter wählt je Veranstaltung, woher diese Angaben kommen. Was gilt, steht auf deiner persönlichen Seite.</p>
        <ul>
          <li>
            <b>Ohne künstliche Intelligenz:</b> Nur die angetippten Themen zählen. Fragen kommen aus einem geschriebenen Vorrat.
          </li>
          <li>
            <b>Mit einer KI auf eigenem Rechner:</b> Zusätzlich liest ein Sprachmodell deine Sätze, ohne deinen Namen. Es läuft auf einem eigenen Rechner des Betreibers. Es füllt einen Bewertungsbogen aus, mit dem die Formel weiterrechnet, und schreibt Vorschläge für Fragen. Dafür sieht es auch Sätze, die du nicht freigegeben hast; in Anlässe und Fragen gehen sie nicht ein.
          </li>
        </ul>
        <p>In keinem Fall gehen deine Angaben an einen KI-Dienst, und nie werden sie zum Training eines Modells verwendet. Die Vorschläge sind Anregungen; niemand ist verpflichtet, ihnen zu folgen, und sie haben keine rechtliche Wirkung für dich.</p>
      </section>

      <section>
        <h2>Wo die Daten liegen</h2>
        {process.env.ZWIRN_PRODUCT ? (
          <p>Seite und Datenbank laufen auf einem gemieteten Server der Hetzner Online GmbH; Hetzner ist als Auftragsverarbeiter eingebunden. Jeder Veranstalter hat eine eigene, getrennte Datenbank. Beim Aufruf der Seite fallen technisch notwendige Daten wie die IP-Adresse in Server-Protokollen an.</p>
        ) : (
          <p>Die Seite läuft bei Vercel, die Datenbank bei Neon. Beide sind als Auftragsverarbeiter eingebunden. Beim Aufruf der Seite verarbeitet Vercel technisch notwendige Daten wie die IP-Adresse in Server-Protokollen.</p>
        )}
      </section>

      <section>
        <h2>Löschung</h2>
        <p>
          {FRIST_STUNDEN} Stunden nach dem Ende der Veranstaltung wird alles automatisch gelöscht: Name, Angaben, Vorschläge und Begegnungen. Vorher kannst du deine Angaben jederzeit selbst auf deiner persönlichen Seite löschen; damit verschwinden auch die Vorschläge und Fragen, die daraus entstanden sind. Änderst du einen freigegebenen Satz oder nimmst ein Thema weg, verschwinden sie ebenso.
        </p>
      </section>

      <section>
        <h2>Deine Rechte</h2>
        <p>Du kannst Auskunft, Berichtigung, Löschung und Einschränkung der Verarbeitung verlangen, der Verarbeitung widersprechen, deine Einwilligung jederzeit widerrufen und dich bei einer Datenschutz-Aufsichtsbehörde beschweren. Wende dich dafür an den Veranstalter oder an die oben genannte Adresse.</p>
      </section>
    </main>
  );
}
