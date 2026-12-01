"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Btn, Icon, Wordmark, loginReason, peekNext } from "@/components/ui";
import { useApp } from "@/lib/store";

const POINTS = [
  { icon: "bolt", a: "Delivery", b: "in minutes" },
  { icon: "shield", a: "Licensed", b: "pharmacies" },
  { icon: "steth", a: "Talk to a", b: "doctor" },
];

/** Pasted or autofilled numbers often carry +91, 91 or a leading 0. Keep only the 10-digit mobile number. */
const clean = (raw: string) => {
  let d = raw.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  if (d.length > 10 && d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
};
const pretty = (d: string) => (d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d);
/** The number typed so far, kept while the Terms or Privacy Policy is open so it is still there on the way back. */
const DRAFT_KEY = "medmate-login-phone";
const saveDraft = (d: string) => { try { if (d) sessionStorage.setItem(DRAFT_KEY, d); else sessionStorage.removeItem(DRAFT_KEY); } catch { /* storage blocked */ } };

export default function Login() {
  const app = useApp();
  const router = useRouter();
  const [phone, setPhone] = useState(app.phone);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [why, setWhy] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => { if (app.ready && app.authed) router.replace("/home"); }, [app.ready, app.authed, router]);
  // Why the visitor is here: a screen they were sent from in the last 30 minutes (an older one is dropped here).
  useEffect(() => { setReason(loginReason(peekNext())); }, []);
  // A number typed before opening the Terms, or from an earlier attempt ("Change number" on the code screen), arrives after saved state loads.
  useEffect(() => {
    if (!app.ready || phone) return;
    let draft = "";
    try { draft = sessionStorage.getItem(DRAFT_KEY) ?? ""; } catch { /* storage blocked */ }
    if (draft || app.phone) setPhone(clean(draft || app.phone));
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [app.ready]);
  const change = (d: string) => { setErr(""); setPhone(d); saveDraft(d); };
  const ok = /^[6-9]\d{9}$/.test(phone);
  const startsWrong = phone.length > 0 && !/^[6-9]/.test(phone);
  const go = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setErr("");
    const r = await app.requestCode(phone);
    setBusy(false);
    // Replace, not push: the sign-in steps should not pile up behind Home.
    if (r.ok) { saveDraft(""); router.replace("/otp"); }
    else setErr(r.error || "Something went wrong. Check your connection and try again.");
  };
  const hint = err
    ? err
    : startsWrong
      ? "Indian mobile numbers start with 6, 7, 8 or 9."
      : phone.length > 0 && phone.length < 10
        ? `${10 - phone.length} more digit${10 - phone.length === 1 ? "" : "s"} to go.`
        : ok
          ? `We’ll send a 4-digit code to +91 ${pretty(phone)}.`
          : "Enter your 10-digit number. We’ll send a 4-digit code by SMS.";
  const bad = !!err || startsWrong;
  return (
    <main className="brand-zone flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-7 pt-10">
        <div className="flex flex-col items-center gap-1.5">
          <Wordmark size={34} dark />
          <p className="t-micro tracking-[0.08em] text-mint-200">CARE · DELIVERED IN MINUTES</p>
        </div>
        <div className="relative flex items-end justify-center" aria-hidden>
          <span className="absolute -bottom-2 left-1/2 h-24 w-64 -translate-x-1/2 rounded-full bg-white/10 blur-2xl" />
          <img src="/products/hero-ab62.png" alt="" className="relative h-[84px] w-auto drop-shadow-lg" />
          <img src="/products/hero-ab78.png" alt="" className="relative -ml-2 h-[116px] w-auto drop-shadow-lg" />
          <img src="/products/hero-ab73.png" alt="" className="relative -ml-3 h-[84px] w-auto drop-shadow-lg" />
        </div>
        <ul className="flex w-full rounded-2xl border border-white/10 bg-white/[0.07] py-3">
          {POINTS.map((p, i) => (
            <li key={p.icon} className={`flex flex-1 flex-col items-center gap-1.5 text-center ${i ? "border-l border-white/10" : ""}`}>
              <Icon name={p.icon} size={20} fill={p.icon === "bolt"} className="text-gold" />
              <span className="t-micro text-white">{p.a}<br />{p.b}</span>
            </li>
          ))}
        </ul>
      </div>
      <form noValidate className="flex flex-col gap-2 rounded-t-[32px] bg-surface px-5 pb-8 pt-7" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <h1 className="t-hero">{reason ?? <>Medicines from your <span className="text-green">neighbourhood pharmacy</span></>}</h1>
        <p className="t-body text-muted">Log in or sign up with your mobile number. New here? The same code creates your account.</p>
        <label className="mt-3 flex flex-col gap-1.5" htmlFor="phone">
          <span className="t-caption text-ink-2">Mobile number</span>
          <span className={`flex h-14 items-center gap-3 rounded-2xl border-[1.5px] bg-mint-50 px-4 focus-within:bg-surface focus-within:ring-[3px] ${bad ? "border-red focus-within:ring-red-bg" : "border-line-2 focus-within:border-green focus-within:ring-mint-200"}`}>
            <span className="t-title" aria-hidden>+91</span>
            <span className="h-6 w-px bg-line-2" aria-hidden />
            <input
              id="phone" name="phone" type="tel" autoFocus inputMode="numeric" autoComplete="tel-national" placeholder="98450 12345"
              value={pretty(phone)} aria-invalid={bad} aria-describedby="phone-hint"
              onChange={(e) => change(clean(e.target.value))}
              className="t-h3 w-full min-w-0 bg-transparent tracking-wide outline-none placeholder:font-medium placeholder:text-muted"
            />
            {phone && !busy && (
              <button type="button" aria-label="Clear number" onClick={() => { change(""); document.getElementById("phone")?.focus(); }} className="press -mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted">
                {ok ? <span className="flex size-6 items-center justify-center rounded-full bg-green text-white"><Icon name="check" size={14} /></span> : <Icon name="x" size={18} />}
              </button>
            )}
          </span>
          <span id="phone-hint" role={bad ? "alert" : undefined} className={`t-caption ${bad ? "text-red" : ok ? "text-green-700" : "text-muted"}`}>{hint}</span>
        </label>
        <Btn size={52} block chevron={!busy} disabled={!ok || busy} onClick={go} className="mt-2">{busy ? <><span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} aria-hidden />Sending code…</> : "Get code"}</Btn>

        <button type="button" aria-expanded={why} onClick={() => setWhy(!why)} className="t-btn-s mt-1 flex min-h-11 items-center justify-center gap-1 text-green-700">
          <Icon name="shield" size={16} />What happens to my number?<Icon name="chev-d" size={14} className={`transition-transform duration-200 ${why ? "rotate-180" : ""}`} />
        </button>
        {why && (
          <ul className="anim-fade t-caption flex flex-col gap-1.5 rounded-2xl bg-mint-50 p-3.5 text-ink-2">
            <li className="flex gap-2"><Icon name="check" size={14} className="mt-px text-green-700" />It signs you in. The code works once and expires after 5 minutes.</li>
            <li className="flex gap-2"><Icon name="check" size={14} className="mt-px text-green-700" />The pharmacy and rider see it only for an order you place, so they can reach you.</li>
            <li className="flex gap-2"><Icon name="check" size={14} className="mt-px text-green-700" />We never sell it. Offers come only if you turn them on.</li>
          </ul>
        )}

        <p className="t-caption mt-1 text-center text-muted">You will review our <Link href="/legal/terms" className="font-bold text-green underline">Terms</Link> and <Link href="/legal/privacy" className="font-bold text-green underline">Privacy Policy</Link> on the next step. MedMate is for people aged 18 and over.</p>
        <Link href="/home" className="t-btn-s flex min-h-11 items-center justify-center gap-1 text-green">Browse medicines first<Icon name="chev-r" size={14} /></Link>
      </form>
    </main>
  );
}
