import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Scan } from "./scan";

export const metadata: Metadata = { title: "Begegnung — Zwirn", robots: { index: false, follow: false } };

/**
 * Where the code on a name tag leads. The page itself knows nothing: the
 * phone has to prove with its guest link that it belongs to the event
 * before it learns whose tag this is.
 */
export default async function TagPage(props: PageProps<"/b/[tag]">) {
  const { tag } = await props.params;
  if (!/^[A-Za-z0-9_-]{6,16}$/.test(tag)) notFound();
  return <Scan tag={tag} />;
}
