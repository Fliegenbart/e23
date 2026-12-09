import { authenticated } from "@/lib/auth";
import { getDemoConfig } from "@/lib/chat-demo/config";
import manifest from "@/lib/manifest.json";
import { ReadingTools } from "./reading-tools";
import { Arrow, Mark } from "./marks";
import { safeNext } from "@/lib/next-path";
import { teamPageLive } from "@/lib/site";
import { TogetherArt, SharingArt, DialogueArt } from "./collaboration-art";
import { MotionDirector } from "./motion-director";
import { GateMotion } from "./gate-motion";
import { Words, Line, Overlap, More, count, vars } from "./typography";
export const dynamic = "force-dynamic";
function Circles() {
  return (
    <div className="circles" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  );
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const access = await authenticated();
  if (!access) {
    const query = await searchParams;
    const error = query.error;
    const next = safeNext(query.next);
    return (
      <main className="gate">
        <GateMotion />
        <header className="gate-header">
          <Mark />
          <span>Esplanade 23</span>
        </header>
        <div className="gate-art" aria-hidden="true">
          <Circles />
          <span className="gate-art-word">Miteinander.</span>
        </div>
        <section className="gate-content">
          <span className="eyebrow">Ein gemeinsamer Anfang</span>
          <h1>
            <Line index={0}>Mehr möglich.</Line>
            <Line index={1}>
              <em>Miteinander.</em>
            </Line>
          </h1>
          <p>
            Ein Ort. Viele Möglichkeiten.
            <br />
            Unser Manifest für eine gemeinsame Haltung zur Arbeit.
          </p>
          <form action="/api/login" method="post">
            {next && <input type="hidden" name="next" value={next} />}
            <label htmlFor="password">Passwort</label>
            <div className="password-row">
              <input
                id="password"
                name="password"
                type="password"
                placeholder="Dein Zugang zu E23"
                required
                maxLength={256}
                autoComplete="current-password"
                aria-describedby={error ? "login-error" : undefined}
              />
              <button type="submit" aria-label="Manifest öffnen">
                <Arrow />
              </button>
            </div>
            {error && (
              <p className="login-error" id="login-error" role="alert">
                Das Passwort stimmt noch nicht. Versuch es erneut.
              </p>
            )}
          </form>
          <span className="gate-note">
            Ein kleiner Kreis. Ein offener Gedanke.
          </span>
        </section>
        <footer className="gate-footer">
          <span>E23 — Das Manifest</span>
          <span>Mehr möglich. Miteinander.</span>
        </footer>
      </main>
    );
  }
  const chapters = manifest.chapters.slice(0, 6);
  const kickers = [
    "Menschlicher Kern",
    "Großzügigkeit",
    "Das Gespräch",
    "Gute Werkzeuge",
    "Begleitung",
    "Verantwortung",
  ];
  // The one sentence per chapter shown before "Weiterlesen".
  const emphasis = [1, 1, 2, 3, 2, -1];
  // Layout classes are tied to the design, not to the chapter number.
  const layouts = ["1", "2", "3", "4", "care", "5"];
  const kernels = chapters.map((chapter, i) =>
    emphasis[i] >= 0
      ? chapter.paragraphs[emphasis[i]]
      : "Was wir empfangen haben, können wir weitergeben.",
  );
  const final = manifest.chapters[6].paragraphs[3];
  return (
    <>
      <div className="curtain" aria-hidden="true">
        <Mark />
      </div>
      <MotionDirector />
      <a className="skip-link" href="#anfang">
        Zum Manifest
      </a>
      <ReadingTools />
      <header className="site-header">
        <a href="#" aria-label="E23 – zum Anfang">
          <Mark />
        </a>
        <nav className="manifest-nav" aria-label="Hauptnavigation">
          <a className="header-link" href="#anfang">
            Das Manifest <Arrow diagonal />
          </a>
          <a className="header-link" href="/projekte">
            Projekte & Ideen <Arrow diagonal />
          </a>
          {teamPageLive && (
            <a className="header-link" href="/wir">
              Wer wir sind <Arrow diagonal />
            </a>
          )}
          <a className="header-link" href="/zeitstrahl">
            Zeitstrahl <Arrow diagonal />
          </a>
          <a className="header-link" href="/blog">
            Blog <Arrow diagonal />
          </a>
          <a className="header-link" href="/wand">
            Die Wand <Arrow diagonal />
          </a>
          <a className="header-link" href="/weihnachtsfeier/anmeldungen">
            Weihnachtsfeier <Arrow diagonal />
          </a>
          {getDemoConfig() && (
            <a className="header-link" href="/ki-demo">
              KI-Demo <Arrow diagonal />
            </a>
          )}
        </nav>
      </header>
      <main>
        <section className="hero" aria-labelledby="hero-title" data-scroll>
          <div className="hero-heading">
            <h1 id="hero-title">
              <Line index={0}>Mehr möglich.</Line>
              <Line index={1} className="hero-accent">
                Miteinander.
              </Line>
            </h1>
          </div>
          <div className="hero-image hero-stage">
            <div className="stage-discs" aria-hidden="true">
              <i />
              <i />
              <i />
              <b />
              <b />
              <b />
            </div>
            <a
              className="hero-scroll"
              href="#anfang"
              aria-label="Manifest lesen"
            >
              <Arrow />
            </a>
          </div>
        </section>
        <section className="intro section-pad" id="anfang" data-chapter="0">
          <div className="section-kicker" data-reveal>
            <span>00 / Der Anfang</span>
            <span className="little-line" />
          </div>
          <div className="intro-layout">
            <h2 data-reveal>
              <Line index={0}>Ein Ort.</Line>
              <Line index={1}>Und alles,</Line>
              <Line index={2}>was daraus</Line>
              <Line index={3}>
                <em>werden kann.</em>
              </Line>
            </h2>
            <div className="prose" data-reveal>
              <p>{manifest.intro[0]}</p>
              <More>
                {manifest.intro.slice(1, 3).map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </More>
              <p className="quiet">{manifest.intro[3]}</p>
            </div>
          </div>
        </section>
        <section className="question-band" data-scroll>
          <span className="eyebrow">Sondern:</span>
          <h2 data-reveal>
            <Line index={0}>Was könnte</Line>
            <Line index={1}>
              <em>zwischen uns</em>
            </Line>
            <Line index={2}>entstehen?</Line>
          </h2>
          <TogetherArt />
        </section>
        {chapters.map((chapter, i) => (
          <section
            key={chapter.title}
            id={`kapitel-${i + 1}`}
            data-chapter={i + 1}
            data-scroll
            className={`chapter section-pad chapter-${layouts[i]}`}
          >
            <span className="chapter-number" aria-hidden="true">
              0{i + 1}
            </span>
            <div className="section-kicker" data-reveal>
              <span>
                0{i + 1} / {kickers[i]}
              </span>
              <span className="little-line" />
            </div>
            <div className="chapter-layout">
              <div className="chapter-heading">
                <h2 data-reveal>
                  <span className="reveal-block">{chapter.title}</span>
                </h2>
                {i === 0 && <Overlap variant="core" />}
                {i === 1 && <SharingArt />}
                {i === 2 && <DialogueArt />}
                {i === 3 && <Overlap variant="tools" />}
                {i === 4 && <Overlap variant="care" />}

              </div>
              <div className="prose">
                <p
                  className="emphasis fill"
                  data-scroll
                  style={vars({ n: count(kernels[i]) })}
                >
                  <Words text={kernels[i]} />
                </p>
                <More>
                  {chapter.paragraphs
                    .filter((_, j) => j !== emphasis[i])
                    .map((p) => (
                      <p key={p}>{p}</p>
                    ))}
                </More>
              </div>
            </div>
          </section>
        ))}
        <section
          className="closing section-pad"
          id="kapitel-7"
          data-chapter="7"
          data-scroll
        >
          <div className="section-kicker">
            <span>07 / Unser Labor</span>
            <span className="little-line" />
          </div>
          <h2 data-reveal>
            <Line index={0}>E23 ist unser Labor</Line>
            <Line index={1}>
              <em>für eine neue Art zu arbeiten.</em>
            </Line>
          </h2>
          <div className="closing-intro" data-reveal>
            <p className="lab-intro">
              Hier geben wir einem neuen Paradigma der Arbeit Raum.
            </p>
            {manifest.chapters[6].paragraphs.slice(0, 2).map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
          <div
            className="closing-statement"
            data-scroll
            style={vars({ n: count(final) })}
          >
            <p data-reveal>{manifest.chapters[6].paragraphs[2]}</p>
            <p className="build">
              <Words text={final} accent={(i) => i >= 4} />
            </p>
            <svg
              className="closing-mark"
              viewBox="0 0 400 360"
              fill="none"
              aria-hidden="true"
            >
              <circle className="c1" cx="150" cy="140" r="110" />
              <circle className="c2" cx="250" cy="140" r="110" />
              <circle className="c3" cx="200" cy="226" r="110" />
              <path
                className="spark"
                d="M200 146v44m-22-22h44m-37-15 30 30m-30 0 30-30"
              />
            </svg>
          </div>
          <a href="#" className="back-top">
            Zurück zum Anfang <Arrow />
          </a>
        </section>
      </main>
      <footer className="site-footer">
        <Mark />
        <span>Mehr möglich. Miteinander.</span>
        <form method="post" action="/api/logout">
          <button type="submit">
            Abmelden <Arrow diagonal />
          </button>
        </form>
      </footer>
    </>
  );
}
