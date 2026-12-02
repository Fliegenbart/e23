import { redirect } from "next/navigation";
import { authenticated } from "@/lib/auth";
import { Wall } from "./wall";
import "./wand.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Die Wand — E23" };

export default async function WallPage() {
  if (!(await authenticated())) redirect("/?next=wand");
  return <Wall />;
}
