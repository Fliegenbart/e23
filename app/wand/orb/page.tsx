import { redirect } from "next/navigation";
import { Caveat, Permanent_Marker } from "next/font/google";
import { authenticated } from "@/lib/auth";
import { Orb } from "./orb";
import "./orb.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Die Wand als Orb — E23" };

const marker = Permanent_Marker({ weight: "400", subsets: ["latin"], variable: "--marker" });
const hand = Caveat({ subsets: ["latin"], variable: "--hand" });

export default async function OrbPage() {
  if (!(await authenticated())) redirect("/?next=wand/orb");
  return (
    <div className={`${marker.variable} ${hand.variable}`}>
      <Orb />
    </div>
  );
}
