"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Btn, Icon, Wordmark } from "@/components/ui";
import { useApp } from "@/lib/store";

const WAIT = 30;
/** Matches the server: a code lasts 5 minutes (server/otp.ts CODE_TTL_MS). */
const TTL = 5 * 60;
const SPIN = { width: 16, height: 16, borderWidth: 2 };

export default function Otp() {
  const app = useApp();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(WAIT);
  const [left, setLeft] = useState(TTL);
  const [sends, setSends] = useState(1);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [err, setErr] = useState("");
  const [focused, setFocused] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (app.ready && app.authed) router.replace("/home"); else if (app.ready && !app.phone) router.replace("/login"); }, [app.ready, app.authed, app.phone, router]);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const t = setInterval(() => { setWait((w) => Math.max(0, w - 1)); setLeft((l) => Math.max(0, l - 1)); }, 1000);
    return () => clearInterval(t);
  }, []);
  const expired = left === 0;
  const verify = async () => {
    if (code.length < 4 || busy) return;
    if (expired) { setErr("This code has expired. Ask for a new one."); return; }
    setBusy(true);
    setErr("");
    const r = await app.verify(code);
    setBusy(false);
    if (!r.ok) { setErr(r.error || "That code did not work. Check it and try again."); setCode(""); requestAnimationFrame(() => input.current?.focus()); return; }
    // The account's saved data has just loaded. Home sends a new account on to the Terms and an address.
    router.replace("/home");
  };
  // Four digits typed (or pasted from the SMS) is the signal; no extra tap needed.
  useEffect(() => { if (code.length === 4 && !busy) void verify(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [code]);
  const resend = async () => {
    if (resending || wait > 0) return;
    setResending(true);
    const r = await app.requestCode(app.phone);
    setResending(false);
    if (r.ok) { setWait(WAIT); setLeft(TTL); setSends((n) => n + 1); setErr(""); setCode(""); input.current?.focus(); app.notify("New code sent"); }
    else setErr(r.error || "Could not send a new code. Check your connection and try again.");
  };
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const shown = `+91 ${app.phone.replace(/(\d{5})(\d+)/, "$1 $2")}`;
  return (
    <main className="brand-zone flex flex-1 flex-col">
      <div className="flex items-center px-4 pt-4">
        <button type="button" aria-label="Back to mobile number" className="press flex size-11 items-center justify-center rounded-full bg-white/10 text-white" onClick={() => router.replace("/login")}><Icon name="chev-l" size={20} /></button>
        <span className="flex-1 text-center"><Wordmark size={26} dark /></span>
        <span className="size-11" />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 pb-8 pt-6 text-center text-white">
        <span className="relative flex size-20 items-center justify-center rounded-full bg-white/10 text-gold" aria-hidden>
          <Icon name="chat" size={36} />
          <span className="absolute -bottom-1 -right-1 flex size-8 items-center justify-center rounded-full border-[3px] border-forest bg-gold text-forest"><Icon name="shield" size={14} /></span>
        </span>
        <h1 className="t-hero mt-1">Enter the <span className="text-gold">4-digit code</span></h1>
        <p className="t-body-s text-mint-200">Sent by SMS to <b className="text-white">{shown}</b></p>
        <button type="button" className="press t-btn-s flex h-11 items-center gap-1.5 rounded-full border border-white/20 px-4 text-gold" onClick={() => router.replace("/login")}><Icon name="edit" size={14} />Wrong number? Change it</button>
      </div>
      <form noValidate className="flex flex-col items-center gap-4 rounded-t-[32px] bg-surface px-5 pb-8 pt-8" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
        <div className="relative flex gap-3" onClick={() => input.current?.focus()}>
          {[0, 1, 2, 3].map((i) => {
            const active = focused && i === code.length && !busy;
            return (
              <span key={i} aria-hidden className={`t-hero flex size-16 items-center justify-center rounded-2xl transition-colors duration-200 ${err && !code ? "border-[1.5px] border-red bg-red-bg" : code[i] ? "bg-forest text-gold" : active ? "border-[1.5px] border-green bg-surface ring-[3px] ring-mint-200" : "border border-line-2 bg-mint-50"}`}>
                {code[i] ?? (active ? <span className="h-6 w-0.5 animate-pulse bg-green" /> : "")}
              </span>
            );
          })}
          <input
            ref={input} inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={4} disabled={busy}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            onChange={(e) => { setErr(""); setCode(e.target.value.replace(/\D/g, "").slice(0, 4)); }}
            className="absolute inset-0 cursor-text opacity-0" aria-label={`One-time code sent to ${shown}`} aria-invalid={!!err} aria-describedby="otp-status"
          />
        </div>

        <div id="otp-status" className="flex flex-col items-center gap-1 text-center">
          {err && <p role="alert" className="t-caption flex items-center gap-1.5 font-bold text-red"><Icon name="alert" size={14} />{err}</p>}
          {busy && <p className="t-caption flex items-center gap-2 text-muted"><span className="spinner" style={SPIN} aria-hidden />Checking the code…</p>}
          {!busy && <p className={`t-caption ${expired ? "font-bold text-red" : "text-muted"}`}>{expired ? "This code has expired." : `Code expires in ${mmss(left)}`}</p>}
          <p className="t-body-s text-muted">
            {wait > 0
              ? <>Didn’t get it? Resend in <b className="text-ink">{mmss(wait)}</b></>
              : <>Didn’t get it? <button type="button" disabled={resending} className="t-btn-s -my-3 inline-flex min-h-11 items-center gap-1.5 px-1 text-green" onClick={resend}>{resending && <span className="spinner" style={SPIN} aria-hidden />}{resending ? "Sending…" : "Resend code"}</button></>}
          </p>
        </div>

        {app.otpDemo && <p className="t-caption flex items-center gap-2 rounded-xl border border-gold-100 bg-gold-50 px-3 py-2 text-gold-ink">Demo build, no SMS is sent. Your code is <b className="t-h3 tracking-[0.2em] text-forest">{app.otpDemo}</b></p>}
        <Btn size={52} block chevron={!busy} disabled={code.length < 4 || busy} onClick={verify}>{busy ? "Checking…" : "Verify and continue"}</Btn>

        {sends >= 2 && wait === 0 && (
          <div className="t-caption flex w-full flex-col gap-1 rounded-2xl border border-line bg-surface p-3 text-ink-2">
            <p className="t-title text-ink">Still no code?</p>
            <p>Check that {shown} is right and can receive SMS. Messages can take a minute on a weak network. You can ask for a few codes an hour.</p>
          </div>
        )}
        <p className="t-caption flex items-start gap-2 rounded-2xl bg-mint-50 p-3 text-ink-2"><Icon name="shield" size={16} className="mt-px shrink-0 text-green-700" />MedMate will never call you to ask for this code. Don’t share it with anyone.</p>
      </form>
    </main>
  );
}
