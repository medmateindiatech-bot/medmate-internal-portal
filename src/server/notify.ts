import { randomBytes } from "crypto";
import { dbGet, dbGetMany, dbList, dbSet } from "./db";

/**
 * Messages to customers that reach them outside the app (Tier 2, item 11): order updates from MedMate staff, "on the
 * way" with the delivery code, delivered, support case updates and refunds.
 *
 * Channel, in order: WhatsApp Business (WHATSAPP_TOKEN + WHATSAPP_PHONE_ID), else SMS through Twilio (the TWILIO_*
 * settings sign-in codes already use). With neither, it runs in test mode: nothing leaves the server, and the message
 * is kept in the outbox so the tower can see exactly what customers would get.
 *
 * Note for go-live: WhatsApp only delivers free text within 24 hours of the customer's last message; other messages
 * need approved templates (and Indian SMS needs DLT-registered templates). Until those are approved, failed sends show
 * in the outbox with the provider's reason.
 *
 * Every message is kept in `outbox` / `msg:<time>-<rand>` for 90 days of audit, phone masked in the tower view.
 */
export type MsgKind = "update" | "on_the_way" | "delivered" | "case" | "refund" | "test" | "chat" | "partner" | "escalation";
export type OutMsg = { id: string; at: number; phone: string; orderId?: string; kind: MsgKind; text: string; channel: "whatsapp" | "sms" | "test"; status: "sent" | "failed" | "test"; error?: string; providerId?: string; by?: string };

const stamp = () => `${Date.now().toString(36).padStart(9, "0")}-${randomBytes(3).toString("hex")}`;
export const channel = (): OutMsg["channel"] => (process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID ? "whatsapp" : process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM ? "sms" : "test");

async function deliver(ch: OutMsg["channel"], phone: string, text: string): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (ch === "test") return { ok: true };
  try {
    if (ch === "whatsapp") {
      const r = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
        method: "POST", headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to: `91${phone}`, type: "text", text: { body: text } }),
      });
      const j = (await r.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
      return r.ok ? { ok: true, id: j.messages?.[0]?.id } : { ok: false, error: j.error?.message ?? `HTTP ${r.status}` };
    }
    const sid = process.env.TWILIO_ACCOUNT_SID!;
    const from = process.env.TWILIO_FROM!;
    const body = new URLSearchParams({ To: `+91${phone}`, Body: text, ...(from.startsWith("MG") ? { MessagingServiceSid: from } : { From: from }) });
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST", headers: { Authorization: "Basic " + Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" }, body,
    });
    const j = (await r.json().catch(() => ({}))) as { sid?: string; message?: string };
    return r.ok ? { ok: true, id: j.sid } : { ok: false, error: j.message ?? `HTTP ${r.status}` };
  } catch (e) { return { ok: false, error: String((e as Error).message ?? e).slice(0, 200) }; }
}

/** SMS only (Twilio), or test mode without it: for staff alerts, which must not depend on a WhatsApp 24-hour window. */
export const smsChannel = (): OutMsg["channel"] => (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM ? "sms" : "test");

/** Sends one message (to a customer, or to staff with `smsOnly`). Never throws: a failed send is recorded for the tower and the work goes on. */
export async function notify(phone: string, text: string, kind: MsgKind, orderId?: string, by?: string, smsOnly = false): Promise<OutMsg> {
  const p = phone.replace(/\D/g, "").slice(-10);
  const ch = smsOnly ? smsChannel() : channel();
  const res = p.length === 10 ? await deliver(ch, p, text.slice(0, 900)) : { ok: false, error: "No mobile number" };
  const m: OutMsg = { id: stamp(), at: Date.now(), phone: p, orderId, kind, text: text.slice(0, 900), channel: ch, status: ch === "test" ? "test" : res.ok ? "sent" : "failed", error: res.error, providerId: res.id, by };
  await dbSet("outbox", `msg:${m.id}`, m).catch(() => {});
  return m;
}

/** Outbox for the tower, newest first. */
export async function outbox(opts: { since: number; status?: string; limit?: number }) {
  const keys = (await dbList("outbox", "msg:")).filter((k) => parseInt(k.slice(4, 13), 36) >= opts.since).reverse().slice(0, opts.limit ?? 300);
  return (await dbGetMany<OutMsg>("outbox", keys)).map((x) => x.value).filter((m) => !opts.status || m.status === opts.status);
}

/** Sends a failed message again (a lead or manager presses Resend). */
export async function resend(id: string, by: string) {
  const m = await dbGet<OutMsg>("outbox", `msg:${id}`);
  if (!m) return null;
  return notify(m.phone, m.text, m.kind, m.orderId, by, m.kind === "escalation");
}
