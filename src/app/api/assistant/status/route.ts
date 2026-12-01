import { assistantGate, handle, json, requirePhone } from "@/server/http";
import { listEvents, loadOps, saveOps, snapshot, tick } from "@/server/assistant";
import { loadUser } from "@/server/user";
import type { AssistantStatus } from "@/lib/assistant";

/** What the app’s Assistant screens show: is each device online, pending refills, an active SOS, recent events. */
export const GET = handle(async () => {
  assistantGate();
  const phone = await requirePhone();
  await tick(phone);
  const doc = await loadUser(phone);
  const snap = doc ? snapshot(doc) : null;
  const ops = await loadOps(phone);
  const now = Date.now();
  const body: AssistantStatus = {
    devices: (snap?.assistant.devices ?? []).map((d) => ({ id: d.id, lastSeen: ops.lastSeen[d.id] ?? null, online: !!ops.lastSeen[d.id] && now - ops.lastSeen[d.id] < 120_000 })),
    refills: ops.refills.filter((r) => r.status === "pending"),
    sos: ops.sos,
    events: await listEvents(phone, 40),
    outbox: ops.outbox.slice(0, 15).map((o) => ({ id: o.id, at: o.at, channel: o.channel, to: o.to, text: o.text })),
    announcements: ops.announcements,
  };
  await saveOps(phone, ops);
  return json(body);
});
