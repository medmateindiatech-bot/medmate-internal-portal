import { handle, json } from "@/server/http";
import { closedStores } from "@/server/store/service";

/** Public: which partner pharmacies are closed for today, so the customer app doesn't offer them. */
export const GET = handle(async () => {
  return Response.json({ closed: (await closedStores()).map((c) => c.id) }, { headers: { "Cache-Control": "public, max-age=30" } });
});
