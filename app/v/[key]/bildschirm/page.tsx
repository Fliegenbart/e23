import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { treffenDb } from "@/lib/treffen-db";
import { treffenByKey } from "@/lib/treffen-store";
import { loadWelt } from "@/lib/treffen-welt";
import { HOST_KEY } from "@/lib/treffen-zugang";
import { Ansicht } from "../../../treffen/globus/ansicht";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Großer Bildschirm", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The big screen of one event, opened with the event's own link. */
export default async function HostScreen(props: PageProps<"/v/[key]/bildschirm">) {
  const { key } = await props.params;
  if (!HOST_KEY.test(key)) notFound();
  const query = await props.searchParams;
  const sql = await treffenDb();
  const id = await treffenByKey(sql, key);
  const welt = id && (await loadWelt(sql, id));
  if (!id || !welt) notFound();
  return <Ansicht event={id} welt={welt} wanted={query.ansicht === "kreis" || query.ansicht === "globus" ? query.ansicht : ""} zugang={key} />;
}
