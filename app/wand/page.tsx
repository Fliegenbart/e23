import { redirect } from "next/navigation";
import { Caveat, Permanent_Marker } from "next/font/google";
import { authenticated } from "@/lib/auth";
import { Orb } from "./orb";
import "./orb.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Die Wand — E23" };

const marker = Permanent_Marker({ weight: "400", subsets: ["latin"], variable: "--marker" });
const hand = Caveat({ subsets: ["latin"], variable: "--hand" });

export default async function WallPage() {
  if (!(await authenticated())) redirect("/?next=wand");
  return (
    <div className={`${marker.variable} ${hand.variable}`}>
      <Orb />
    </div>
  );
}
