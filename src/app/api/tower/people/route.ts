import { handle, HttpError, json, readJson } from "@/server/http";
import { resolveConcern } from "@/server/compliance";
import { inbox, QUICK_REPLIES, setThread, staffSays, threadFor } from "@/server/chat";
import { openCase } from "@/server/cases";
import { customerList, customerNote, customerProfile, recordPay, riderBoard, riderPerformance, riderProfile, walletCredit } from "@/server/people";
import { logAction } from "@/server/tower/service";
import { getSettings } from "@/server/tower/settings";
import { requireStaff } from "@/server/tower/staff";

/**
 * People screens of the tower: the rider hub (who is working now, each rider's profile, trips, money, pay, complaints,
 * concerns), customers (profile, orders, money, cases, notes) and the support chat inbox. Full phone numbers only for
 * shift leads and city managers who ask for them, and that is logged.
 */
const day = (s: string | null, end: boolean, fallback: number) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00+05:30`) + (end ? 864e5 : 0) : fallback);

export const GET = handle(async (req) => {
  const me = await requireStaff();
  const q = new URL(req.url).searchParams;
  const view = q.get("view");
  const s = await getSettings();
  const to = day(q.get("to"), true, Date.now()), from = day(q.get("from"), false, to - 30 * 864e5);
  const reveal = q.get("reveal") === "1" && (me.role === "lead" || me.role === "manager");
  if (view === "riders") return json({ ...(await riderBoard(s)), rates: s.riderPay });
  if (view === "rider_perf") return json({ from, to, items: await riderPerformance(from, to, s) });
  if (view === "rider") {
    if (me.role === "agent" && reveal) throw new HttpError(403, "Not allowed");
    const p = await riderProfile(q.get("key") ?? "", from, to, s, reveal);
    if (reveal) await logAction(me, { action: "reveal_phone", detail: `Saw the phone number of rider ${p.record.name}` });
    return json({ ...p, canPay: me.role === "manager", canAnswer: me.role !== "support" });
  }
  if (view === "customers") return json(await customerList(q.get("q") ?? ""));
  if (view === "customer") {
    const p = await customerProfile(q.get("key") ?? "", reveal);
    if (reveal) await logAction(me, { action: "reveal_phone", detail: `Saw the phone number of customer ${p.profile.name || p.phoneMasked}` });
    return json({ ...p, creditLimit: me.role === "support" ? 0 : s.creditLimit[me.role as "agent" | "lead" | "manager"] });
  }
  if (view === "inbox") return json({ items: await inbox(q.get("status") ?? undefined), replyMin: s.business.chatReplyMin, quick: QUICK_REPLIES });
  if (view === "thread") return json(await threadFor(q.get("key") ?? ""));
  throw new HttpError(400, "Unknown view");
});

export const POST = handle(async (req) => {
  const me = await requireStaff();
  if (me.role === "support") throw new HttpError(403, "Support is view only");
  const b = (await readJson(req)) as Record<string, unknown>;
  const s = await getSettings();
  const str = (k: string, n = 60) => (typeof b[k] === "string" ? (b[k] as string).trim().slice(0, n) : "");
  switch (b.action) {
    case "rider_pay": {
      const r = await recordPay(me, str("key", 10), str("from", 10), str("to", 10), b.ref, s);
      await logAction(me, { action: "rider_pay", detail: `Rider pay ••••${r.phone.slice(-4)} ${r.from} to ${r.to}: ${r.trips} trips · UTR ${r.ref}`, amount: r.amount });
      return json({ ok: true });
    }
    case "concern_answer": { await resolveConcern(str("id", 40), b.reply, me.name); await logAction(me, { action: "concern_answer", detail: "Answered a rider concern" }); return json({ ok: true }); }
    case "customer_note": { await customerNote(me, str("key", 12), b.text); return json({ ok: true }); }
    case "wallet_credit": {
      const r = await walletCredit(me, str("key", 12), b.amount, b.reason, s);
      await logAction(me, { action: "credit", detail: `MedMate Money to customer ••••${r.phone.slice(-4)}: ${str("reason", 200)}`, amount: r.amount });
      return json({ ok: true });
    }
    case "chat_reply": { await staffSays(me, str("key", 12), b.text); return json({ ok: true }); }
    case "chat_set": {
      const r = await setThread(me, str("key", 12), b);
      if (b.close === true) await logAction(me, { action: "chat_close", detail: `Closed a chat with ••••${r.phone.slice(-4)}` });
      return json({ ok: true });
    }
    case "chat_case": {
      const t = await threadFor(str("key", 12));
      const phone = (await setThread(me, str("key", 12), {})).phone;
      const c = await openCase(me.name, { phone, orderId: b.orderId || undefined, kind: b.kind, source: "chat", text: b.text ?? t.msgs.filter((m) => m.from === "customer").slice(-3).map((m) => m.text).join(" / ") });
      await setThread(me, str("key", 12), { caseId: c.id });
      await logAction(me, { action: "case_open", detail: "Case opened from support chat", orderId: c.orderId });
      return json({ ok: true, id: c.id });
    }
  }
  throw new HttpError(400, "Unknown action");
});
