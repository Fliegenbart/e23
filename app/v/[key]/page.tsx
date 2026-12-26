import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { treffenDb } from "@/lib/treffen-db";
import { ladeOffen } from "@/lib/treffen-seite";
import { listTreffen, treffenByKey } from "@/lib/treffen-store";
import { HOST_KEY } from "@/lib/treffen-zugang";
import { Admin } from "../../treffen/admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Eure Veranstaltung", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * One event for the people who host it, reached through the event's own
 * link. The link is the key: no site password, and nothing of the rest of
 * this site. As on the internal page, answers are never shown.
 */
export default async function HostPage(props: PageProps<"/v/[key]">) {
  const { key } = await props.params;
  if (!HOST_KEY.test(key)) notFound();
  const sql = await treffenDb();
  const id = await treffenByKey(sql, key);
  const event = id && (await listTreffen(sql)).find((entry) => entry.id === id);
  if (!event) notFound();
  return <Admin events={[event]} open={event.id} offen={await ladeOffen(sql, event.id)} failed={false} host={key} />;
}
