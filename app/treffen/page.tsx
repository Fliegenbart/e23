import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { stand as readStand, type Stand } from "@/lib/treffen-auftrag";
import { treffenDb } from "@/lib/treffen-db";
import { setzeFort } from "@/lib/treffen-ki";
import { listGaeste, listTreffen, listVerbindungen, type GastZeile, type Treffen, type Verbindung } from "@/lib/treffen-store";
import { Admin } from "./admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Zwirn" };

/**
 * The hosts' side: events, guest lists and personal links. Answers are
 * deliberately not shown here; hosts only see who has filled in the form.
 */
export default async function TreffenPage(props: PageProps<"/treffen">) {
  if (!(await authenticated())) redirect("/?next=treffen");
  const query = await props.searchParams;
  const open = typeof query.e === "string" ? query.e : "";
  let events: Treffen[] = [];
  let guests: GastZeile[] = [];
  let links: Verbindung[] = [];
  let stand: Stand | null = null;
  let failed = false;
  try {
    const sql = await treffenDb();
    events = await listTreffen(sql);
    if (events.some((event) => event.id === open)) [guests, links, stand] = await Promise.all([listGaeste(sql, open), listVerbindungen(sql, open), readStand(sql, open)]);
    setzeFort(sql, events.find((event) => event.id === open), stand);
  } catch (error) {
    console.error("treffen page failed", error instanceof Error ? error.name : "unknown");
    failed = true;
  }
  return <Admin events={events} open={open} guests={guests} links={links} failed={failed} stand={stand} />;
}
