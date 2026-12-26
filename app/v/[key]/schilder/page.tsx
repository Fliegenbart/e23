import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { treffenDb } from "@/lib/treffen-db";
import { listGaeste, listTreffen, treffenByKey } from "@/lib/treffen-store";
import { HOST_KEY } from "@/lib/treffen-zugang";
import { Schilder } from "../../../treffen/schilder";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Namensschilder", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The name tags of one event, opened with the event's own link. */
export default async function HostSchilder(props: PageProps<"/v/[key]/schilder">) {
  const { key } = await props.params;
  if (!HOST_KEY.test(key)) notFound();
  const sql = await treffenDb();
  const id = await treffenByKey(sql, key);
  const found = id && (await listTreffen(sql)).find((entry) => entry.id === id);
  if (!found) notFound();
  return <Schilder name={found.name} guests={(await listGaeste(sql, found.id)).map(({ id, name, welt, tag }) => ({ id, name, welt, tag }))} />;
}
