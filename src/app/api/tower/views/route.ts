import { handle, json, readJson } from "@/server/http";
import { requireStaff, touchStaffSession } from "@/server/tower/staff";
import { listViews, viewAction } from "@/server/tower/views";

/** Saved views of the tower's sections: GET lists mine and the team's; POST saves, changes, removes or picks a start view. */
export const GET = handle(async () => json(await listViews(await requireStaff())));

export const POST = handle(async (req) => {
  const me = await requireStaff();
  await touchStaffSession();
  const r = await viewAction(me, (await readJson(req)) as Record<string, unknown>);
  return json({ ok: true, view: r, ...(await listViews(me)) });
});
