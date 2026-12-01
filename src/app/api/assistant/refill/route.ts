import { assistantGate, handle, HttpError, json, readJson, requirePhone } from "@/server/http";
import { addEvent, loadOps, saveOps } from "@/server/assistant";

/** The family approves or dismisses a drafted refill. Approving only marks it; the order itself is placed in the app’s normal checkout. */
export const POST = handle(async (req) => {
  assistantGate();
  const phone = await requirePhone();
  const b = (await readJson(req)) as { id?: unknown; action?: unknown };
  if (typeof b.id !== "string" || (b.action !== "approve" && b.action !== "dismiss")) throw new HttpError(400, "id and action are required");
  const ops = await loadOps(phone);
  const r = ops.refills.find((x) => x.id === b.id);
  if (!r) throw new HttpError(404, "Refill not found");
  r.status = b.action === "approve" ? "approved" : "dismissed";
  await saveOps(phone, ops);
  await addEvent(phone, "refill_due", `Refill of ${r.medName} was ${r.status}.`, { memberId: r.memberId });
  return json({ ok: true });
});
