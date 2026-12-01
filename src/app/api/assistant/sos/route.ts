import { assistantGate, handle, json, readJson, requirePhone } from "@/server/http";
import { addEvent, loadOps, saveOps } from "@/server/assistant";

/** The family marks an SOS as dealt with. */
export const POST = handle(async (req) => {
  assistantGate();
  const phone = await requirePhone();
  await readJson(req).catch(() => null);
  const ops = await loadOps(phone);
  if (ops.sos) {
    ops.sos = null;
    await saveOps(phone, ops);
    await addEvent(phone, "sos_resolved", "The SOS was marked as handled.");
  }
  return json({ ok: true });
});
