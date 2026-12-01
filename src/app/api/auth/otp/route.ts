import { dbGet, dbSet, keyOf } from "@/server/db";
import { handle, HttpError, json, readJson } from "@/server/http";
import { CODE_TTL_MS, hashCode, newCode, newSalt, validPhone, type Otp } from "@/server/otp";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { otpMode, sendOtpSms, smsConfigured } from "@/server/sms";

/**
 * Sends a sign-in code. In "sms" mode the code goes out by SMS and is never returned.
 * In "demo" mode (local work, or OTP_MODE=demo set on purpose) it is returned to the app and shown on screen.
 */
export const POST = handle(async (req) => {
  const body = (await readJson(req)) as { phone?: unknown };
  if (!validPhone(body.phone)) throw new HttpError(400, "Enter a valid 10-digit mobile number");
  const phone = body.phone;
  await rateLimit("otp-ip", clientIp(req), 20, 60 * 60_000, "Too many sign-in attempts from this connection. Please try again later.");
  await rateLimit("otp-phone", phone, 6, 60 * 60_000, "Too many codes sent to this number. Please try again in an hour.");
  const key = keyOf(phone);
  const prev = await dbGet<Otp>("otp", key);
  if (prev && Date.now() - prev.sentAt < 20_000) throw new HttpError(429, "Please wait a few seconds before asking for another code");

  const mode = otpMode();
  if (mode === "sms" && !smsConfigured()) throw new HttpError(503, "Sign-in is temporarily unavailable. Please try again soon.");

  const code = newCode();
  const salt = newSalt();
  await dbSet("otp", key, { hash: hashCode(salt, phone, code), salt, exp: Date.now() + CODE_TTL_MS, sentAt: Date.now(), tries: 0 } satisfies Otp);
  if (mode === "sms") {
    try { await sendOtpSms(phone, code); }
    catch (e) { console.error(e); throw new HttpError(502, "We could not send the SMS. Please try again."); }
    return json({ ok: true });
  }
  return json({ ok: true, demoCode: code });
});
