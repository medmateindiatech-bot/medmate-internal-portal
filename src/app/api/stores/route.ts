import { handle, json } from "@/server/http";
import { closedStores } from "@/server/store/service";
import { allOut } from "@/server/stock";
import { appliedEta } from "@/server/eta";
import { getSettings } from "@/server/tower/settings";
import { addedStores, publicBusiness, syncStores } from "@/server/business";

/** Public: which partner pharmacies are closed for today, and what each has run out of, so the customer app doesn't offer them. */
export const GET = handle(async () => {
  await syncStores();
  return Response.json({ added: await addedStores(), ...(await publicBusiness()), closed: [...new Set((await closedStores()).map((c) => c.id))], out: await allOut(), eta: (await appliedEta()).times, extraMin: await getSettings().then((s) => (s.ops.rain ? s.ops.rainExtraMin : 0)) }, { headers: { "Cache-Control": "public, max-age=30" } });
});
