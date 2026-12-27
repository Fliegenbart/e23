import { stand as readStand, type Stand } from "@/lib/treffen-auftrag";
import { listGaeste, listVerbindungen, rueckblick, type GastZeile, type Rueckblick, type Sql, type Verbindung } from "@/lib/treffen-store";
import { vorstellListe, type VorstellListe } from "@/lib/treffen-vorstellen";

/** Everything the hosts' page shows of one event. No answers: hosts never see them. */
export type Offen = { guests: GastZeile[]; links: Verbindung[]; stand: Stand; rueckblick: Rueckblick; /** Empty where nobody introduces guests in person. */ vorstellen: VorstellListe };

export async function ladeOffen(sql: Sql, event: string): Promise<Offen> {
  const [guests, links, stand, back, vorstellen] = await Promise.all([listGaeste(sql, event), listVerbindungen(sql, event), readStand(sql, event), rueckblick(sql, event), vorstellListe(sql, event)]);
  return { guests, links, stand, rueckblick: back, vorstellen };
}
