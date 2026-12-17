import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { treffenDb } from "@/lib/treffen-db";
import { gastByToken } from "@/lib/treffen-store";
import { Bogen } from "./bogen";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dein Abend — E23", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * A guest's personal page, reached through the link in their invitation.
 * The link is the key: no password, and nothing here is visible to anyone
 * who does not have it.
 */
export default async function GastPage(props: PageProps<"/g/[token]">) {
  const { token } = await props.params;
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) notFound();
  const guest = await gastByToken(await treffenDb(), token);
  if (!guest) notFound();
  return <Bogen token={token} name={guest.name} event={guest.event_name} answers={guest.answers} profile={guest.profile} consented={guest.consented} ki={guest.ki} />;
}
