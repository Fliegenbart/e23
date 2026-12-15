import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { Globus } from "./globus";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Globus — E23" };

/**
 * The big screen for an event with hundreds of guests: everyone is a point
 * on a turning globe, every scan an arc. Without ?event= it shows 400
 * invented guests, so the picture can be judged before a real event.
 */
export default async function GlobusPage(props: PageProps<"/treffen/globus">) {
  if (!(await authenticated())) redirect("/?next=treffen/globus");
  const query = await props.searchParams;
  const event = typeof query.event === "string" && /^[0-9a-f-]{36}$/i.test(query.event) ? query.event : "";
  return <Globus event={event} />;
}
