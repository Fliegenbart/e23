import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import "../treffen/treffen.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Zwirn" };

/** The product's front door: where the tool runs on its own address, this is "/". */
export default async function ZwirnPage(props: PageProps<"/zwirn">) {
  if (await authenticated()) redirect("/treffen");
  const failed = (await props.searchParams).error === "1";
  return (
    <main className="tr tr-tor">
      <header>
        <p className="tr-mark">
          Zwirn<span>.</span>
        </p>
        <h1>Anmelden</h1>
        <p>Für Gastgeber. Gäste brauchen kein Passwort: Sie kommen über ihren persönlichen Link.</p>
      </header>
      <form action="/api/login" method="post">
        <input type="hidden" name="next" value="treffen" />
        <label htmlFor="password">Passwort</label>
        <input id="password" name="password" type="password" required maxLength={256} autoComplete="current-password" aria-describedby={failed ? "login-error" : undefined} />
        {failed && (
          <p className="tr-note is-bad" id="login-error" role="alert">
            Das Passwort stimmt nicht.
          </p>
        )}
        <button type="submit">Anmelden</button>
      </form>
    </main>
  );
}
