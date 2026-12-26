import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { treffenDb } from "@/lib/treffen-db";
import { listGaeste, listTreffen } from "@/lib/treffen-store";
import { Schilder } from "../schilder";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Namensschilder", robots: { index: false, follow: false } };

export default async function SchilderPage(props: PageProps<"/treffen/schilder">) {
  if (!(await authenticated())) redirect("/?next=treffen");
  const { event } = await props.searchParams;
  const sql = await treffenDb();
  const found = (await listTreffen(sql)).find((entry) => entry.id === event);
  if (!found) notFound();
  // Only what is printed goes to the browser, not the personal links.
  return <Schilder name={found.name} guests={(await listGaeste(sql, found.id)).map(({ id, name, welt, tag }) => ({ id, name, welt, tag }))} />;
}
