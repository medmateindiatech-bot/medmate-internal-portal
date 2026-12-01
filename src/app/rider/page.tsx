"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Btn, Icon, Wordmark } from "@/components/ui";
import { inr, pharmacy } from "@/lib/data";

/**
 * MedMate Rider (pilot web app). Riders sign in with the rider key from MedMate ops plus their name and phone, then go
 * on duty to get trips. Trip: accept → at the pharmacy, read the pickup code from its screen → deliver with the
 * customer's 4-digit code (and confirm cash on cash orders). Live location is shared only while delivering.
 * Safety and medicine rules from the rider spec: SOS, three wrong delivery codes lock the hand-over, cold-chain
 * parcels show their time limit, and a customer who can't be reached means waiting, then taking the sealed parcel back
 * once MedMate approves.
 */
type Addr = { label?: string; line?: string; pin?: string; area?: string; receiver?: string; phone?: string; lat?: number; lng?: number } | null;
type Trip = {
  kind: "offer" | "pickup" | "deliver" | "return" | "goback"; ref: string; phone: string | null; id: string; at: number; phId: string; via?: string; pay?: string; total?: number;
  items: number; collect?: number; address: Addr; delayed?: boolean; reason?: string; cold?: boolean; pickedAt?: number | null; rx?: boolean; ready?: boolean; needsPickupCode?: boolean;
  otpFails?: number; otpLocked?: boolean; unreachable?: { at: number } | null; returning?: { at: number; by: string } | null; sos?: { at: number } | null;
};
type Summary = { delivered: number; cash: number; cashLimit: number; overCash: boolean; onDuty: boolean; since: number | null; sos: { at: number } | null; coldLimit: number; unreachableWait: number };
type Me = { key: string; name: string; phone: string };
const ME_KEY = "medmate-rider";
const REASON_TEXT: Record<string, string> = { wrong: "Wrong item", damaged: "Damaged", missing: "Missing item", expired: "Expired" };
const FAILS = ["Wrong address", "Customer refused", "Vehicle problem"];
const maps = (lat?: number, lng?: number) => (lat && lng ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}` : null);
const mins = (ms: number) => Math.max(0, Math.floor(ms / 60000));
const EMPTY: Summary = { delivered: 0, cash: 0, cashLimit: 0, overCash: false, onDuty: false, since: null, sos: null, coldLimit: 45, unreachableWait: 10 };

export default function RiderApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [form, setForm] = useState<Me>({ key: "", name: "", phone: "" });
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [summary, setSummary] = useState<Summary>(EMPTY);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [sosAsk, setSosAsk] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, []);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(ME_KEY) ?? "null") as Omit<Me, "key"> | null;
      const key = sessionStorage.getItem(ME_KEY + "-key") ?? "";
      if (v) setForm({ key, name: v.name, phone: v.phone });
      if (v && key) setMe({ key, ...v });
    } catch { /* storage blocked */ }
  }, []);
  const headers = useCallback((m: Me) => ({ "content-type": "application/json", "x-rider-key": m.key, "x-rider-name": m.name, "x-rider-phone": m.phone }), []);
  const load = useCallback(async (m: Me) => {
    const r = await fetch("/api/rider", { headers: headers(m), cache: "no-store" }).catch(() => null);
    const d = r ? ((await r.json().catch(() => ({}))) as { items?: Trip[]; summary?: Summary; error?: string }) : { error: "No connection" };
    if (!r || !r.ok) { setErr(d.error ?? "Could not load trips"); return false; }
    setErr(""); setTrips(d.items ?? []); if (d.summary) setSummary(d.summary);
    return true;
  }, [headers]);
  useEffect(() => {
    if (!me) return;
    void load(me);
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(me); }, 10000);
    return () => clearInterval(t);
  }, [me, load]);

  const post = async (body: Record<string, unknown>) => {
    if (!me) return false;
    const r = await fetch("/api/rider", { method: "POST", headers: headers(me), body: JSON.stringify(body) }).catch(() => null);
    const d = r ? ((await r.json().catch(() => ({}))) as { error?: string }) : { error: "No connection" };
    if (!r || !r.ok) { setMsg(d.error ?? "Something went wrong"); await load(me); return false; }
    setMsg("");
    await load(me);
    return true;
  };
  const act = (t: Trip, action: string, extra: Record<string, unknown> = {}) => post({ ref: t.ref, orderId: t.id, action, ...extra });
  const where = () => new Promise<{ lat?: number; lng?: number }>((res) => {
    if (!("geolocation" in navigator)) return res({});
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res({}), { timeout: 4000, maximumAge: 30000 });
  });

  // Live location while delivering: watch the phone's position and share it about every 15 s.
  const delivering = (trips ?? []).filter((t) => t.kind === "deliver" || t.kind === "goback");
  const last = useRef(0);
  const [sharing, setSharing] = useState<"off" | "on" | "denied">("off");
  useEffect(() => {
    if (!me || !delivering.length || !("geolocation" in navigator)) { setSharing("off"); return; }
    const id = navigator.geolocation.watchPosition((p) => {
      setSharing("on");
      if (Date.now() - last.current < 15000) return;
      last.current = Date.now();
      for (const t of delivering) void fetch("/api/rider", { method: "POST", headers: headers(me), body: JSON.stringify({ ref: t.ref, orderId: t.id, action: "loc", lat: p.coords.latitude, lng: p.coords.longitude }) }).catch(() => {});
    }, () => setSharing("denied"), { enableHighAccuracy: true, maximumAge: 10000 });
    return () => navigator.geolocation.clearWatch(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, delivering.map((t) => t.id).join(",")]);

  if (!me) {
    const ok = form.key.length >= 8 && form.name.trim().length > 1 && form.phone.replace(/\D/g, "").length === 10;
    const go = async () => {
      const m = { key: form.key, name: form.name.trim(), phone: form.phone.replace(/\D/g, "").slice(-10) };
      if (await load(m)) {
        setMe(m);
        try { localStorage.setItem(ME_KEY, JSON.stringify({ name: m.name, phone: m.phone })); sessionStorage.setItem(ME_KEY + "-key", m.key); } catch { /* storage blocked */ }
      }
    };
    const inp = "h-12 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green";
    return (
      <main className="brand-zone flex flex-1 flex-col items-center justify-center gap-4 px-6 text-white">
        <Wordmark size={30} dark />
        <p className="t-eyebrow text-gold">Rider</p>
        <form className="flex w-full max-w-sm flex-col gap-3 rounded-3xl bg-surface p-5 text-ink" onSubmit={(e) => { e.preventDefault(); if (ok) void go(); }}>
          <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">Your name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" className={inp} /></label>
          <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">Mobile number</span><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="numeric" autoComplete="tel-national" placeholder="10 digits" className={inp} /></label>
          <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">Rider key from MedMate</span><input type="password" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} autoComplete="current-password" className={inp} /></label>
          {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
          <Btn block disabled={!ok} onClick={go}>Start</Btn>
          <p className="t-caption text-muted">Customers see your name and number only on the orders you deliver.</p>
        </form>
      </main>
    );
  }

  const groups: [Trip["kind"], string][] = [["goback", "Take back to the pharmacy"], ["deliver", "Delivering"], ["pickup", "Pick up"], ["return", "Return pickups"], ["offer", "New trips"]];
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <section className="brand-zone rounded-b-[32px] px-4 pb-5 pt-4 text-white">
        <div className="flex items-center gap-3">
          <Wordmark size={22} dark /><span className="t-eyebrow flex-1 text-gold">Rider</span>
          <button type="button" className="t-btn-s flex min-h-11 items-center text-mint-200" onClick={() => { setMe(null); setTrips(null); try { sessionStorage.removeItem(ME_KEY + "-key"); } catch { /* storage blocked */ } }}>Sign out</button>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <p className="t-h2 flex-1">Hi {me.name.split(" ")[0]}</p>
          <button type="button" onClick={async () => post({ action: "duty", on: !summary.onDuty, ...(await where()) })} className={`press t-btn-s h-11 rounded-full px-4 font-bold ${summary.onDuty ? "bg-gold text-forest" : "bg-white/15 text-white"}`}>{summary.onDuty ? "On duty · go off" : "Go on duty"}</button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-white/10 p-3"><p className="t-micro text-mint-200">DELIVERED TODAY</p><p className="t-h2">{summary.delivered}</p></div>
          <div className={`rounded-2xl p-3 ${summary.overCash ? "bg-red" : "bg-white/10"}`}><p className="t-micro text-mint-200">CASH TO DEPOSIT</p><p className="t-h2 text-gold">{inr(summary.cash)}</p>{summary.overCash && <p className="t-micro">Over the {inr(summary.cashLimit)} limit: deposit before more cash orders</p>}</div>
        </div>
        {delivering.length > 0 && <p className="t-caption mt-3 flex items-center gap-2 text-mint-200"><span className={`size-2 rounded-full ${sharing === "on" ? "bg-gold" : "bg-white/40"}`} />{sharing === "on" ? "Sharing your location with the customer while you deliver" : sharing === "denied" ? "Location is off. Allow it so the customer can see you coming." : "Starting location…"}</p>}
        <div className="mt-3">
          {summary.sos ? <p className="t-caption rounded-xl bg-red px-3 py-2 font-bold">SOS sent at {new Date(summary.sos.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}. MedMate is calling you. Call 112 if you are in danger.</p>
            : !sosAsk ? <button type="button" onClick={() => setSosAsk(true)} className="press t-btn-s h-11 w-full rounded-xl border-2 border-red bg-red/20 font-bold text-white">SOS · I need help</button>
            : <div className="flex gap-2"><button type="button" onClick={async () => { setSosAsk(false); await post({ action: "sos", ...(await where()) }); }} className="press t-btn-s h-11 flex-1 rounded-xl bg-red font-bold text-white">Send SOS to MedMate now</button><button type="button" onClick={() => setSosAsk(false)} className="t-btn-s h-11 rounded-xl px-3 text-mint-200">Cancel</button></div>}
        </div>
      </section>
      {(err || msg) && <p className="t-caption mx-4 rounded-xl bg-red-bg px-3 py-2 font-bold text-red" role="alert">{err || msg}</p>}
      {trips === null ? <div className="flex justify-center py-10"><span className="spinner" /></div> : trips.length === 0 ? (
        <div className="mx-4 flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-10 text-center"><Icon name="scooter" size={32} className="text-green-700" /><p className="t-title">{summary.onDuty ? "No trips right now" : "You're off duty"}</p><p className="t-caption text-muted">{summary.onDuty ? "New trips appear here as soon as a pharmacy starts packing. This refreshes every 10 seconds." : "Go on duty to get new trips."}</p></div>
      ) : groups.map(([k, label]) => {
        const list = trips.filter((t) => t.kind === k);
        if (!list.length) return null;
        return (
          <section key={k} className="flex flex-col gap-2 px-4">
            <h2 className="t-h3">{label} <span className="text-muted">· {list.length}</span></h2>
            {list.map((t) => <TripCard key={t.kind + t.id} t={t} act={act} now={now} s={summary} />)}
          </section>
        );
      })}
    </main>
  );
}

function TripCard({ t, act, now, s }: { t: Trip; act: (t: Trip, action: string, extra?: Record<string, unknown>) => Promise<boolean>; now: number; s: Summary }) {
  const ph = pharmacy(t.phId);
  const [code, setCode] = useState("");
  const [pick, setPick] = useState("");
  const [cash, setCash] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState(false);
  const run = async (action: string, extra?: Record<string, unknown>) => { setBusy(true); await act(t, action, extra); setBusy(false); };
  const a = t.address;
  const dropNav = maps(a?.lat, a?.lng);
  const shopNav = maps(ph.lat, ph.lng);
  const coldLeft = t.cold && t.pickedAt ? s.coldLimit - mins(now - t.pickedAt) : null;
  const payLine = t.pay === "cod" ? <span className="t-micro rounded-md bg-gold-50 px-2 py-0.5 text-gold-ink">Collect {inr(t.collect ?? 0)} cash</span> : <span className="t-micro rounded-md bg-mint-100 px-2 py-0.5 text-green-700">Prepaid · collect nothing</span>;
  return (
    <article className={`flex flex-col gap-3 rounded-2xl border bg-surface p-3.5 ${t.cold ? "border-[1.5px] border-forest" : "border-line"}`}>
      <div className="flex flex-wrap items-center gap-2"><span className="t-title flex-1">#{t.id}</span>{t.cold && <span className="t-micro rounded-md bg-forest px-2 py-0.5 font-bold text-gold">COLD-CHAIN</span>}{t.rx && <span className="t-micro rounded-md bg-red-bg px-2 py-0.5 text-red">RX</span>}{t.kind !== "return" && t.kind !== "goback" && payLine}</div>
      {coldLeft !== null && <p className={`t-caption rounded-xl px-3 py-2 font-bold ${coldLeft <= 10 ? "bg-red text-white" : "bg-mint-50 text-forest"}`}>{coldLeft > 0 ? `Cold-chain: ${coldLeft} min left to reach the patient` : "Cold-chain limit passed: call MedMate now"}</p>}
      <div className="flex gap-3">
        <div className="flex flex-col items-center pt-1"><span className="size-2.5 rounded-full bg-green" /><span className="w-px flex-1 bg-line-2" /><span className="size-2.5 rounded-full bg-forest ring-2 ring-gold" /></div>
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <div><p className="t-caption text-muted">{t.kind === "return" || t.kind === "goback" ? "Return to" : "Pick up from"}</p><p className="t-title">{ph.name}</p><p className="t-caption text-ink-2">{ph.area}</p></div>
          {t.kind !== "goback" && <div><p className="t-caption text-muted">{t.kind === "return" ? "Collect from" : "Deliver to"}</p>
            {t.kind === "offer" ? <p className="t-title">{a?.area || "Area shown after you accept"}{a?.pin && !a.area?.includes(a.pin) ? ` · ${a.pin}` : ""}</p> : <><p className="t-title">{a?.label ?? "Customer"}{a?.receiver ? ` · ${a.receiver}` : ""}</p><p className="t-caption text-ink-2">{a?.line}</p></>}
          </div>}
        </div>
      </div>
      <p className="t-caption text-ink-2">{t.items} {t.items === 1 ? "item" : "items"} · sealed parcel{t.kind === "return" && t.reason ? ` · ${REASON_TEXT[t.reason] ?? t.reason}` : ""}{t.delayed ? " · reported delayed" : ""}</p>

      {t.kind === "offer" && <Btn block disabled={busy} onClick={() => run("accept")}>Accept trip</Btn>}

      {t.kind === "pickup" && (
        <div className="flex flex-col gap-2">
          {!t.ready && <p className="t-caption rounded-xl bg-gold-50 px-3 py-2 text-gold-ink">The pharmacy is still packing. Wait at the counter; take only a sealed parcel.</p>}
          {t.needsPickupCode && <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">Pickup code from the pharmacy&apos;s screen</span>
            <input value={pick} onChange={(e) => setPick(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="4 digits" className="t-h2 h-14 rounded-xl border border-line-2 bg-mint-50 px-3 text-center tracking-[0.4em] outline-none focus:border-green" /></label>}
          {t.cold && <p className="t-caption text-ink-2">Cold-chain: take it in the insulated pouch, upright. Pick it up last and deliver it first.</p>}
          <div className="flex gap-2">
            {shopNav && <a href={shopNav} target="_blank" rel="noreferrer" className="press t-btn-s flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-green text-green"><Icon name="pin" size={16} />Navigate</a>}
            <Btn block disabled={busy || !t.ready || (t.needsPickupCode && pick.length !== 4)} onClick={() => run("pickup", { code: pick })}>Picked up</Btn>
          </div>
        </div>
      )}

      {t.kind === "deliver" && (
        <>
          <div className="flex gap-2">
            {dropNav && <a href={dropNav} target="_blank" rel="noreferrer" className="press t-btn-s flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-green text-green"><Icon name="pin" size={16} />Navigate</a>}
            {(a?.phone || t.phone) && <a href={`tel:+91${a?.phone || t.phone}`} className="press t-btn-s flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-green text-green"><Icon name="phone" size={16} />Call</a>}
          </div>
          {(t.rx || t.cold) && <p className="t-caption text-ink-2">Hand over only to the patient or an adult family member. Never leave it at the door or with security.</p>}
          {t.otpLocked ? <p className="t-caption rounded-xl bg-red px-3 py-2 font-bold text-white">Too many wrong codes. Don&apos;t hand over. Call MedMate; they&apos;ll check who is at the door and unlock it.</p> : (
            <label className="flex flex-col gap-1.5">
              <span className="t-caption text-ink-2">Delivery code from the customer&apos;s app{t.otpFails ? ` · ${t.otpFails} wrong so far` : ""}</span>
              <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" autoComplete="one-time-code" placeholder="4 digits" className="t-h2 h-14 rounded-xl border border-line-2 bg-mint-50 px-3 text-center tracking-[0.4em] outline-none focus:border-green" />
            </label>
          )}
          {t.pay === "cod" && !t.otpLocked && (
            <button type="button" role="checkbox" aria-checked={cash} onClick={() => setCash(!cash)} className={`press flex min-h-12 items-center gap-3 rounded-xl px-3 text-left ${cash ? "border-[1.5px] border-green bg-mint-50" : "border border-line"}`}>
              <span className={`flex size-6 shrink-0 items-center justify-center rounded-md ${cash ? "bg-green text-white" : "border-[1.5px] border-line-2"}`}>{cash && <Icon name="check" size={14} />}</span>
              <span className="t-title">I collected {inr(t.collect ?? 0)} in cash</span>
            </button>
          )}
          {!t.otpLocked && <Btn block size={52} disabled={busy || code.length !== 4 || (t.pay === "cod" && !cash)} onClick={() => run("deliver", { code, cash })}>Mark delivered</Btn>}
          {t.unreachable ? (
            <p className="t-caption rounded-xl bg-gold-50 px-3 py-2 text-gold-ink">Customer not reachable since {new Date(t.unreachable.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}. Wait {Math.max(0, s.unreachableWait - mins(now - t.unreachable.at))} more min; MedMate will tell you to take it back. Keep the parcel sealed.</p>
          ) : !fail ? (
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => run("unreachable")} className="t-btn-s flex min-h-11 flex-1 items-center justify-center rounded-xl border border-line text-ink-2">Customer not answering</button>
              <button type="button" onClick={() => setFail(true)} className="t-btn-s flex min-h-11 items-center justify-center px-3 text-red">Can&apos;t deliver</button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">{FAILS.map((f) => <button key={f} type="button" disabled={busy} onClick={() => { setFail(false); void run("fail", { reason: f }); }} className="press t-caption h-10 rounded-full border border-line-2 px-3 text-ink-2">{f}</button>)}</div>
          )}
        </>
      )}

      {t.kind === "goback" && (
        <div className="flex flex-col gap-2">
          <p className="t-caption rounded-xl bg-surface-2 px-3 py-2 text-ink-2">MedMate approved taking it back ({t.returning?.by}). Hand the sealed parcel to the pharmacist. This trip is paid as a return.</p>
          <div className="flex gap-2">
            {shopNav && <a href={shopNav} target="_blank" rel="noreferrer" className="press t-btn-s flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-green text-green"><Icon name="pin" size={16} />Navigate</a>}
            <Btn block disabled={busy} onClick={() => run("returned")}>Handed back to pharmacy</Btn>
          </div>
        </div>
      )}

      {t.kind === "return" && (
        <div className="flex gap-2">
          {dropNav && <a href={dropNav} target="_blank" rel="noreferrer" className="press t-btn-s flex h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-green text-green"><Icon name="pin" size={16} />Navigate</a>}
          <Btn block disabled={busy} onClick={() => run("return")}>Collected from customer</Btn>
        </div>
      )}
    </article>
  );
}
