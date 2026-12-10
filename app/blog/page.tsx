import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** The blog moved onto the wall; old links keep working. */
export default async function BlogIndex() {
  if (!(await authenticated())) redirect("/?next=blog");
  redirect("/wand");
}
