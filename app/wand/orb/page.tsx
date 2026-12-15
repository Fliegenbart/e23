import { redirect } from "next/navigation";

/** The orb used to live here, beside the flat wall; now it is the wall. */
export default function OldOrbPage() {
  redirect("/wand");
}
