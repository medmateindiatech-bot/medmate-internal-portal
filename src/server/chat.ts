import { randomBytes } from "crypto";
import { dbGet, dbGetMany, dbList, dbSet, keyOf } from "./db";
import { HttpError } from "./http";
import { notify } from "./notify";
import type { Staff } from "./tower/staff";

/**
 * Support chat inbox in the tower: every conversation, longest-waiting first, with replies, quick replies, closing and
 * "open a case". Conversations are stored as chats/t:<phone>. The customer side is not built: the inbox fills once
 * the customer app is connected to it. When staff reply, the customer also gets a WhatsApp/SMS nudge.
 */
export type ChatMsg = { id: string; at: number; from: "customer" | "staff" | "auto"; by?: string; text: string; orderId?: string };
export type Thread = { phone: string; name: string; status: "waiting" | "answered" | "closed"; assigned?: string; startedAt: number; lastAt: number; waitingSince?: number; seenByCustomer?: number; msgs: ChatMsg[]; caseId?: string };

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const mid = () => `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const KEY = (phone: string) => `t:${phone}`;

export const QUICK_REPLIES = [
  "Thanks for waiting. Let me check your order now.",
  "Your rider is on the way. You can follow them live on the order page.",
  "I've raised this with the pharmacy and will update you in 10 minutes.",
  "I've opened a complaint for you. You'll get a message with the outcome.",
  "Your refund is approved. MedMate Money is added at once; UPI and bank refunds take up to 5 working days.",
  "Is there anything else I can help with?",
];

// ------------------------------------------------------------------ tower
const mask = (p: string) => "••••••" + p.slice(-4);
/** Every conversation with what the inbox sorts and filters by (status filtering and sorting happen in the tower). */
export async function inbox(status?: string) {
  const all = (await dbGetMany<Thread>("chats", await dbList("chats", "t:"))).map((x) => x.value);
  return all.filter((t) => !status || t.status === status).sort((a, b) => b.lastAt - a.lastAt).slice(0, 1000).map((t) => {
    const firstIn = t.msgs.find((m) => m.from === "customer");
    const firstReply = firstIn ? t.msgs.find((m) => m.from === "staff" && m.at >= firstIn.at) : undefined;
    const lastStaff = [...t.msgs].reverse().find((m) => m.from === "staff");
    const last = t.msgs[t.msgs.length - 1];
    const closed = t.status === "closed" ? [...t.msgs].reverse().find((m) => m.from === "auto")?.at ?? t.lastAt : null;
    return {
      key: keyOf(t.phone).slice(0, 12), name: t.name, phoneMasked: mask(t.phone), last4: t.phone.slice(-4), status: t.status, assigned: t.assigned ?? null,
      startedAt: t.startedAt, lastAt: t.lastAt, closedAt: closed, waitingSince: t.status === "waiting" ? t.waitingSince ?? t.lastAt : null,
      last: last?.text.slice(0, 120) ?? "", lastFrom: last?.from ?? null, count: t.msgs.length,
      fromCustomer: t.msgs.filter((m) => m.from === "customer").length, fromStaff: t.msgs.filter((m) => m.from === "staff").length,
      firstReplyMin: firstIn && firstReply ? Math.round((firstReply.at - firstIn.at) / 60000) : null,
      staff: [...new Set(t.msgs.filter((m) => m.from === "staff" && m.by).map((m) => m.by!))],
      orders: [...new Set(t.msgs.map((m) => m.orderId).filter((x): x is string => !!x))],
      caseId: t.caseId ?? null, unseenReply: !!lastStaff && (!t.seenByCustomer || t.seenByCustomer < lastStaff.at),
      // For search: the words of the last 40 messages.
      text: t.msgs.slice(-40).map((m) => m.text).join(" ").slice(0, 4000),
    };
  });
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
  if (!t.seenByCustomer || now - t.seenByCustomer > 2 * 60_000) await notify(t.phone, `MedMate support: ${body.slice(0, 300)}`, "chat", undefined, s.name).catch(() => {});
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
