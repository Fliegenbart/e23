import "server-only";
import { listAnmeldungen, listVerknuepfungen } from "@/lib/feier-db";
import { network } from "@/lib/feier-netz";

export async function loadNetwork() {
  const [rows, groups] = await Promise.all([listAnmeldungen(), listVerknuepfungen()]);
  return network(rows, groups);
}
