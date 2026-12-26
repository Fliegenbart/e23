import { randomInt } from "node:crypto";
import { live } from "./treffen-auftrag.ts";
import { brettGruende } from "./treffen-faden.ts";
import { einstiege } from "./treffen-fragen.ts";
import { findScan, pairQuestions, type Gast, type Scan, type Sql } from "./treffen-store.ts";
import { VORRAT } from "./treffen-vorrat.ts";

/** Two people are standing in front of each other: longer than this nobody looks at a phone. */
const GEDULD = 5000;

/**
 * The question for one scan. Best first: one written for these two in
 * advance and read by the hosts; one the model writes now; one from what
 * both tapped on the board; a general opener. The evening never depends
 * on a computer being switched on.
 */
export async function frageFuer(sql: Sql, scanner: Gast, scanned: Gast, warten = GEDULD): Promise<Pick<Scan, "question" | "source">> {
  const [ready, back] = await Promise.all([pairQuestions(sql, scanner.id, scanned.id), findScan(sql, scanned.id, scanner.id)]);
  // The other one has just asked theirs, so this is the next.
  const next = ready.find((question) => question !== back?.question);
  if (next) return { question: next, source: "ki" };
  if (scanner.ki === "lokal" && scanned.answers.some((entry) => entry.share)) {
    const question = await live(sql, scanner.event, { art: "scan", von: scanner.id, zu: scanned.id }, warten);
    if (question) return { question, source: "ki" };
  }
  // Here it is known who is asked: what they can tell about goes first, best a topic that touches the other one too.
  const shared = brettGruende(scanned.karte, scanner.karte, () => 1).map(({ id }) => id);
  const own = [...shared, ...scanned.karte.kann].find((id) => scanned.karte.kann.includes(id));
  const topical = own ? VORRAT[own].kenner : shared[0] ? VORRAT[shared[0]].alle : [];
  const pool = (topical.length ? topical : einstiege).filter((question) => question !== back?.question);
  return { question: pool[randomInt(pool.length)]!, source: "pool" };
}
