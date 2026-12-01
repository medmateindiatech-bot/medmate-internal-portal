import { HttpError } from "./http";

/**
 * Masked calls through a cloud phone (spec item 8). MedMate's number rings the staff member first, then connects them
 * to the customer, rider or pharmacy, so neither side sees the other's number and the call is recorded by the provider.
 *
 * Provider: Exotel "connect two numbers" (Call API). Settings, all on the server only:
 *   EXOTEL_SID, EXOTEL_API_KEY, EXOTEL_API_TOKEN   account and API credentials
 *   EXOTEL_CALLER_ID                                the ExoPhone customers see (DLT-registered)
 *   EXOTEL_SUBDOMAIN                                api.exotel.com (Singapore) or api.in.exotel.com (Mumbai, default)
 * Without them the call runs in test mode: nothing is dialled and the tower says so.
 */
export const phoneLive = () => !!(process.env.EXOTEL_SID && process.env.EXOTEL_API_KEY && process.env.EXOTEL_API_TOKEN && process.env.EXOTEL_CALLER_ID);

export type CallResult = { test: boolean; id?: string };

const e164 = (n: string) => { const d = n.replace(/\D/g, ""); return d.length === 10 ? `0${d}` : d.startsWith("91") && d.length === 12 ? `0${d.slice(2)}` : d; };

export async function connectCall(from: string, to: string, tag: string): Promise<CallResult> {
  if (!/^\d{10,12}$/.test(from.replace(/\D/g, ""))) throw new HttpError(400, "Your own phone number isn't set up for calls. Ask the administrator to add it to your staff account.");
  if (!/^\d{10,12}$/.test(to.replace(/\D/g, ""))) throw new HttpError(400, "No number on file to call");
  if (!phoneLive()) return { test: true };
  const sid = process.env.EXOTEL_SID!, host = process.env.EXOTEL_SUBDOMAIN || "api.in.exotel.com";
  const body = new URLSearchParams({ From: e164(from), To: e164(to), CallerId: process.env.EXOTEL_CALLER_ID!, Record: "true", CustomField: tag.slice(0, 60) });
  const auth = Buffer.from(`${process.env.EXOTEL_API_KEY}:${process.env.EXOTEL_API_TOKEN}`).toString("base64");
  const r = await fetch(`https://${host}/v1/Accounts/${encodeURIComponent(sid)}/Calls/connect.json`, {
    method: "POST", headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!r || !r.ok) throw new HttpError(502, "The phone provider didn't place the call. Try again, or call from the desk phone.");
  const d = (await r.json().catch(() => ({}))) as { Call?: { Sid?: string } };
  return { test: false, id: d.Call?.Sid };
}
