import { authenticated } from "@/lib/auth";
import { failure, json } from "@/lib/feier-http";
import { loadKreis } from "@/lib/feier-kreis";

export const dynamic = "force-dynamic";

/** Internal: the circle for the big screen, fetched again every few seconds. */
export async function GET() {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  try {
    return json(await loadKreis());
  } catch (error) {
    return failure(error);
  }
}
