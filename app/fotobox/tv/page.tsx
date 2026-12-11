import type { Metadata } from "next";
import { TvScreen } from "./tv";

export const metadata: Metadata = { title: "Fotobox TV — E23" };

/** Second window for the TV when it is a separate screen, not a mirror. */
export default function FotoboxTvPage() {
  return <TvScreen />;
}
