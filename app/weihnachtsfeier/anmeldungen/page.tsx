import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import {
  listAnmeldungen,
  listVerknuepfungen,
  type Anmeldung,
  type Verknuepfung,
} from "@/lib/feier-db";
import { BlogFooter } from "../../blog/blog-chrome";
import { SiteHeader } from "../../site-header";
import { Tabs } from "./tabs";
import "../../blog/blog.css";
import "../feier.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Anmeldungen Weihnachtsfeier — E23" };

const when = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

/** Internal: who has signed up. Behind the same password as the rest. */
export default async function AnmeldungenPage() {
  if (!(await authenticated())) redirect("/?next=weihnachtsfeier/anmeldungen");
  let rows: Anmeldung[] | null = null;
  let links: Verknuepfung[] | null = null;
  try {
    rows = await listAnmeldungen();
  } catch (error) {
    console.error(
      "feier list failed",
      error instanceof Error ? error.name : "unknown",
    );
  }
  // The connections are an extra: if they fail, the guest list still shows.
  if (rows)
    try {
      links = await listVerknuepfungen();
    } catch (error) {
      console.error(
        "feier links failed",
        error instanceof Error ? error.name : "unknown",
      );
    }
  return (
    <>
      <SiteHeader current="/weihnachtsfeier/anmeldungen" />
      <main className="feier feier-list">
        <span className="eyebrow">Weihnachtsfeier · 14.12.2026</span>
        <h1>Anmeldungen</h1>
        <p className="feier-list-lead">
          Wer sich für die Weihnachtsfeier angemeldet hat – und wer euch
          persönlich zugesagt hat. Der Status lässt sich je Eintrag auf zugesagt,
          unsicher oder abgesagt stellen. Am Abend ein Häkchen setzen, wer
          wirklich da war.{" "}
          <a href="/weihnachtsfeier">Zur Einladung</a>
        </p>
        {rows === null ? (
          <p>Die Anmeldungen sind gerade nicht erreichbar.</p>
        ) : (
          <Tabs
            guests={rows.map((row) => ({
              id: row.id,
              name: row.name,
              email: row.email,
              guests: row.guests,
              note: row.note,
              status: row.status,
              attended: row.attended,
              photo: row.photo ?? null,
              host: row.host ?? "",
              when: when.format(new Date(row.created_at)),
            }))}
            links={
              links &&
              links.map((link) => ({
                id: link.id,
                guests: link.guests,
                reason: link.reason,
                question: link.question ?? "",
                host: link.host,
                done: link.done,
              }))
            }
          />
        )}
      </main>
      <BlogFooter />
    </>
  );
}
