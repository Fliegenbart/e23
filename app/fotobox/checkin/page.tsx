import type { Metadata } from "next";
import { Fotobox } from "../fotobox";

export const metadata: Metadata = { title: "Check-in — E23" };

/**
 * The check-in station: pick your name, take a picture, print a name tag
 * with the people you should meet. The page itself holds no guest data;
 * names and connections come from the circle's interface, which needs the
 * site session.
 */
export default function CheckinPage() {
  return <Fotobox checkin />;
}
