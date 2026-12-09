import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { loadKreis, type Kreis } from "@/lib/feier-kreis";
import { KreisScreen } from "./kreis";
import "./kreis.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kreis — Weihnachtsfeier E23" };

/**
 * The circle for the big screen at the party: full screen, names and lines
 * only, updating by itself. Behind the same password as the guest list.
 */
export default async function KreisPage() {
  if (!(await authenticated())) redirect("/?next=weihnachtsfeier/kreis");
  let initial: Kreis = { guests: [], links: [] };
  try {
    initial = await loadKreis();
  } catch (error) {
    console.error("feier kreis failed", error instanceof Error ? error.name : "unknown");
  }
  return <KreisScreen initial={initial} />;
}
