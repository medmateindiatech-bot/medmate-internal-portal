/**
 * How sign-in codes leave the server.
 *
 * OTP_MODE=sms   The code is sent by SMS and never returned to the app. Needs one provider below.
 * OTP_MODE=demo  The code is returned to the app and shown on screen. Only for demos and local work.
 *
 * On a deployment (Netlify or NODE_ENV=production) the default is "sms"; locally the default is "demo".
 * So a live site never hands out codes unless someone sets OTP_MODE=demo on purpose.
 *
 * Providers (set the one you use):
 *   MSG91:  MSG91_AUTH_KEY, MSG91_TEMPLATE_ID  (DLT-approved OTP template with a ##OTP## variable)
 *   Twilio: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM (an Indian-capable sender or Messaging Service SID)
 */
export type OtpMode = "sms" | "demo";

const deployed = !!(process.env.NETLIFY || process.env.NODE_ENV === "production");

export function otpMode(): OtpMode {
  const m = process.env.OTP_MODE;
  if (m === "sms" || m === "demo") return m;
  return deployed ? "sms" : "demo";
}

export function smsConfigured() {
  return !!(process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID) || !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
}

/** Sends the sign-in code to an Indian mobile number. Throws when the provider refuses. */
export async function sendOtpSms(phone: string, code: string): Promise<void> {
  if (process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID) {
    const res = await fetch("https://control.msg91.com/api/v5/otp", {
      method: "POST",
      headers: { "Content-Type": "application/json", authkey: process.env.MSG91_AUTH_KEY },
      body: JSON.stringify({ template_id: process.env.MSG91_TEMPLATE_ID, mobile: `91${phone}`, otp: code, otp_length: code.length }),
    });
    const body = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
    if (!res.ok || body.type === "error") throw new Error(`MSG91: ${body.message ?? res.status}`);
    return;
  }
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const from = process.env.TWILIO_FROM;
    const form = new URLSearchParams({ To: `+91${phone}`, Body: `${code} is your MedMate sign-in code. It expires in 5 minutes. Never share it.` });
    form.set(from.startsWith("MG") ? "MessagingServiceSid" : "From", from);
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    if (!res.ok) throw new Error(`Twilio: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return;
  }
  throw new Error("No SMS provider is configured");
}
