import { handle, json, requirePhone } from "@/server/http";
import { riderLocation } from "@/server/fulfil";

/** The rider's live position for one of the signed-in customer's orders (only while it is on the way). */
export const GET = handle(async (req) => {
  const phone = await requirePhone();
  const id = (new URL(req.url).searchParams.get("id") ?? "").slice(0, 24);
  return json({ loc: id ? await riderLocation(phone, id) : null });
});
