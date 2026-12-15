import type { Metadata } from "next";
import { Fotobox } from "./fotobox";

export const metadata: Metadata = { title: "Fotobox — E23" };

/**
 * The photo booth for the party: runs on the laptop, guests use the mouse.
 * No password: it stores nothing and sends pictures only to the printer.
 */
export default function FotoboxPage() {
  return <Fotobox />;
}
