import { randomBytes } from "crypto";
import { dbGet, dbGetMany, dbList, dbSet, keyOf } from "./db";
import { HttpError } from "./http";
import { notify } from "./notify";
import { loadUser } from "./user";
import type { Staff } from "./tower/staff";

/**
 * Support chat between a signed-in customer and MedMate staff. The customer writes from Help → Chat with us; the
 * tower's Support chat inbox shows every conversation, longest-waiting first. The first message of a conversation gets
 * an automatic reply. When staff answer and the customer has not looked at the chat for two minutes, they also get a
 * WhatsApp/SMS nudge. Staff are shown to the customer by first name only.
 */
export type ChatMsg = { id: string; at: number; from: "customer" | "staff" | "auto"; by?: string; text: string; orderId?: string };
export type Thread = { phone: string; name: string; status: "waiting" | "answered" | "closed"; assigned?: string; startedAt: number; lastAt: number; waitingSince?: number; seenByCustomer?: number; msgs: ChatMsg[]; caseId?: string };

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const mid = () => `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const KEY = (phone: string) => `t:${phone}`;
const first = (name?: string) => (name ?? "").split(" ")[0] || "MedMate";

export const QUICK_REPLIES = [
  "Thanks for waiting. Let me check your order now.",
  "Your rider is on the way. You can follow them live on the order page.",
  "I've raised this with the pharmacy and will update you in 10 minutes.",
  "I've opened a complaint for you. You'll get a message with the outcome.",
  "Your refund is approved. MedMate Money is added at once; UPI and bank refunds take up to 5 working days.",
  "Is there anything else I can help with?",
];

/** What the customer sees: their own conversation, staff by first name. Reading marks it seen. */
export async function myThread(phone: string) {
  const t = await dbGet<Thread>("chats", KEY(phone));
  if (!t) return { status: null, msgs: [] };
  await dbSet("chats", KEY(phone), { ...t, seenByCustomer: Date.now() });
  return { status: t.status, msgs: t.msgs.map(({ by, ...m }) => ({ ...m, by: m.from === "staff" ? first(by) : undefined })) };
}
export async function customerSays(phone: string, text: unknown, orderId: unknown) {
  const t0 = clip(text, 1000);
  if (t0.length < 1) throw new HttpError(400, "Write a message");
  const now = Date.now();
  const cur = await dbGet<Thread>("chats", KEY(phone));
  const u = await loadUser(phone);
  const name = ((u?.data as { profile?: { name?: string } } | undefined)?.profile?.name) || "Customer";
  const fresh = !cur || cur.status === "closed";
  const msgs = [...(cur?.msgs ?? []), { id: mid(), at: now, from: "customer" as const, text: t0, orderId: clip(orderId, 24) || undefined }];
  if (fresh) msgs.push({ id: mid(), at: now + 1, from: "auto", text: "Thanks for writing to MedMate. Someone from our team will reply here in a few minutes (8 am to 11 pm). For a medical emergency, call 112." });
  const t: Thread = { phone, name, status: "waiting", assigned: fresh ? undefined : cur?.assigned, startedAt: fresh ? now : cur!.startedAt, lastAt: now, waitingSince: cur?.status === "waiting" && cur.waitingSince ? cur.waitingSince : now, seenByCustomer: now, msgs: msgs.slice(-300), caseId: fresh ? undefined : cur?.caseId };
  await dbSet("chats", KEY(phone), t);
}

// ------------------------------------------------------------------ tower
const mask = (p: string) => "••••••" + p.slice(-4);
export async function inbox(status?: string) {
  const all = (await dbGetMany<Thread>("chats", await dbList("chats", "t:"))).map((x) => x.value);
  return all.filter((t) => !status || t.status === status).sort((a, b) => (a.status === "waiting" ? 0 : 1) - (b.status === "waiting" ? 0 : 1) || (a.status === "waiting" ? (a.waitingSince ?? a.lastAt) - (b.waitingSince ?? b.lastAt) : b.lastAt - a.lastAt))
    .slice(0, 200).map((t) => ({ key: keyOf(t.phone).slice(0, 12), name: t.name, phoneMasked: mask(t.phone), status: t.status, assigned: t.assigned, lastAt: t.lastAt, waitingSince: t.status === "waiting" ? t.waitingSince ?? t.lastAt : null, last: t.msgs[t.msgs.length - 1]?.text.slice(0, 120) ?? "", count: t.msgs.length }));
}
async function byKey(key: string) {
  const all = (await dbGetMany<Thread>("chats", await dbList("chats", "t:"))).map((x) => x.value);
  const t = all.find((x) => keyOf(x.phone).startsWith(key) && key.length >= 8);
  if (!t) throw new HttpError(404, "Conversation not found");
  return t;
}
export async function threadFor(key: string) {
  const t = await byKey(key);
  const { phone, ...rest } = t;
  return { ...rest, key, phoneMasked: mask(phone), customerKey: keyOf(phone).slice(0, 12) };
}
export async function staffSays(s: Staff, key: string, text: unknown) {
  if (s.role === "support") throw new HttpError(403, "Support is view only");
  const t = await byKey(key);
  const body = clip(text, 1000);
  if (body.length < 1) throw new HttpError(400, "Write a reply");
  const now = Date.now();
  await dbSet("chats", KEY(t.phone), { ...t, status: "answered", assigned: t.assigned ?? s.name, lastAt: now, waitingSince: undefined, msgs: [...t.msgs, { id: mid(), at: now, from: "staff" as const, by: s.name, text: body }].slice(-300) } satisfies Thread);
  if (!t.seenByCustomer || now - t.seenByCustomer > 2 * 60_000) await notify(t.phone, `MedMate support replied to your chat: "${body.slice(0, 120)}${body.length > 120 ? "…" : ""}" Open the MedMate app → Help to reply.`, "chat", undefined, s.name).catch(() => {});
}
export async function setThread(s: Staff, key: string, b: { assign?: unknown; close?: unknown; caseId?: unknown }) {
  if (s.role === "support") throw new HttpError(403, "Support is view only");
  const t = await byKey(key);
  const next: Thread = { ...t };
  if (b.assign === true) next.assigned = s.name;
  if (b.close === true) { next.status = "closed"; next.waitingSince = undefined; next.msgs = [...t.msgs, { id: mid(), at: Date.now(), from: "auto" as const, text: "This chat is closed. Write again any time if you need us." }].slice(-300); }
  if (typeof b.caseId === "string") next.caseId = clip(b.caseId, 40);
  await dbSet("chats", KEY(t.phone), next);
  return { phone: t.phone };
}
