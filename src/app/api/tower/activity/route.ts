import { handle, json } from "@/server/http";
import { activity } from "@/server/tower/service";
import { requireStaff } from "@/server/tower/staff";

/** The activity log for today and yesterday, or one order's lines with `?order=NM-…`. */
export const GET = handle(async (req) => {
  await requireStaff();
  const order = new URL(req.url).searchParams.get("order")?.slice(0, 24) || undefined;
  return json({ items: await activity(order) });
});
