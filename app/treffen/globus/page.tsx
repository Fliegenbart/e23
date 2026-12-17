import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { treffenDb } from "@/lib/treffen-db";
import type { Welt } from "@/lib/treffen-fragen";
import { loadWelt } from "@/lib/treffen-welt";
import { Ansicht } from "./ansicht";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Großer Bildschirm — Zwirn" };

/**
 * The big screen of an event: who should meet whom, as a circle or, with
 * many guests, as a globe. Without ?event= it shows invented guests, so
 * the picture can be judged before a real event.
 */
export default async function GlobusPage(props: PageProps<"/treffen/globus">) {
  if (!(await authenticated())) redirect("/?next=treffen/globus");
  const query = await props.searchParams;
  const event = typeof query.event === "string" && /^[0-9a-f-]{36}$/i.test(query.event) ? query.event : "";
  const wanted = query.ansicht === "kreis" || query.ansicht === "globus" ? query.ansicht : "";
  let welt: Welt | null = null;
  if (event) {
    try {
      welt = await loadWelt(await treffenDb(), event);
    } catch (error) {
      console.error("treffen screen failed", error instanceof Error ? error.name : "unknown");
    }
    // Never show invented guests under a real event's address.
    welt ??= { name: "", guests: [], links: [] };
  }
  return <Ansicht event={event} welt={welt} wanted={wanted} />;
}
