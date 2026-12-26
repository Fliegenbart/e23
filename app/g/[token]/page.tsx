import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { treffenDb } from "@/lib/treffen-db";
import { gastByToken, vorschlaege } from "@/lib/treffen-store";
import { Bogen } from "./bogen";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dein Abend — Zwirn", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * A guest's personal page, reached through the link in their invitation.
 * The link is the key: no password, and nothing here is visible to anyone
 * who does not have it.
 */
export default async function GastPage(props: PageProps<"/g/[token]">) {
  const { token } = await props.params;
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) notFound();
  const sql = await treffenDb();
  const guest = await gastByToken(sql, token);
  if (!guest) notFound();
  const offers = await vorschlaege(sql, guest.id);
  // The hosts hand these links out, so they can open them too. What a guest wrote and how they like to talk therefore never comes back to this page, only that it is there.
  const saetze = guest.answers.map(({ key, share }) => ({ key, share }));
  return <Bogen token={token} name={guest.name} event={guest.event_name} saetze={saetze} karte={{ ...guest.karte, takt: {} }} takt={Object.keys(guest.karte.takt).length > 0} consented={guest.consented} ki={guest.ki} offers={offers} />;
}
