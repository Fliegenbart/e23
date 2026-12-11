import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { loadNetwork } from "@/lib/feier-netz-server";
import { NetworkScreen } from "./screen";

export const dynamic = "force-dynamic";
export const metadata = { title: "Netzwerk — Weihnachtsfeier E23" };

export default async function NetworkPage() {
  if (!(await authenticated())) redirect("/?next=weihnachtsfeier/netzwerk");
  const initial = await loadNetwork().catch(() => null);
  return <NetworkScreen initial={initial} />;
}
