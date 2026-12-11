import { authenticated } from "@/lib/auth";
import { failure, json } from "@/lib/feier-http";
import { loadNetwork } from "@/lib/feier-netz-server";
import { loadKreis } from "@/lib/feier-kreis";

export const dynamic = "force-dynamic";

/** Internal: the circle for the big screen, fetched again every few seconds. */
export async function GET(request: Request) {
  if (!(await authenticated())) return json({ error: "unauthorized" }, 401);
  try {
    if (new URL(request.url).searchParams.get("view") === "netzwerk") {
      return json(await loadNetwork());
    }
    return json(await loadKreis());
  } catch (error) {
    return failure(error);
  }
}
