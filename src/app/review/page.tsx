"use client";

import { useCallback, useEffect, useState } from "react";
import { Btn, Icon, Wordmark } from "@/components/ui";
import { PRODUCTS, inr, pharmacy, product } from "@/lib/data";
import type { MedRequest, RequestStatus } from "@/lib/requests";

/**
 * The prescription review queue for MedMate's pharmacists and doctors. Not part of the customer app. Each person signs
 * in with their own staff ID and PIN (REVIEW_STAFF), so every decision carries their name and registration number;
 * desk staff can work orders and requests but cannot decide prescriptions. Every decision lands on the customer's
 * account at once.
 */
type LiveOrder = { phone: string; rxStatus: string | null; address: { label?: string; line?: string; receiver?: string; phone?: string } | null; order: { id: string; at: number; phId: string; lines: { id: string; qty: number; price?: number }[]; total: number; pay: string; speed: string; note?: string; rxPending?: boolean; stage: number; rider?: { name: string; phone: string }; delayed?: boolean; issue?: { kind: string; id?: string; ph: string; at: number }; parcels?: DeskParcel[] } };
type DeskParcel = { n: number; stops: string[]; ids: string[]; amount: number; rx: boolean; stage: number; rider?: { name: string; phone: string }; delayed?: boolean; cancelled?: boolean };
type OpenRequest = { phone: string; request: MedRequest; address: { label?: string; line?: string; receiver?: string; phone?: string } | null; rxStatus: string | null; rxFileId: string | null };
type Lead = { id: string; shop: string; phone: string; area: string; at: number };
type DeskReturn = { id: string; at: number; items: { id: string; qty: number }[]; reason: string; note?: string; want: "refund" | "replace"; status: string; amount?: number; refundTo?: string; pickup?: boolean; pickedAt?: number; decision?: string };
type DoneOrder = { phone: string; order: { id: string; at: number; phId: string; total: number; pay?: string; stageAt?: number[]; lines: { id: string; qty: number; price?: number }[]; rider?: { name: string; phone: string }; rating?: { stars: number; tags: string[] }; cash?: { amount: number; by: { name: string } }; ret?: DeskReturn } };
type Item = { phone: string; orderIds: string[]; reused: { phone: string; at: number; by: string }[]; rx: { id: string; kind: "e" | "upload"; meds: string[]; at: number; fileId?: string; consult?: { mode: string } } };
type Me = { name: string; role: string; reg: string; canDecide: boolean };
type Session = { user: { id: string; name: string; roleName: string } | null; ready: boolean; key: boolean; demo: { id: string; name: string; role: string; pin: string }[] | null };

const KEY = "medmate-review-key";
/** The old shared key, sent only when someone opened the desk with it (signed-in staff use their session cookie). */
const rk = (k: string): Record<string, string> => (k && k !== SESSION ? { "x-review-secret": k } : {});
const SESSION = "session";
const SCHED_TAG: Record<string, string> = { H1: "Schedule H1", H: "Rx" };

export default function Review() {
  const [key, setKey] = useState("");
  const [typed, setTyped] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [orders, setOrders] = useState<LiveOrder[]>([]);
  const [requests, setRequests] = useState<OpenRequest[]>([]);
  const [returns, setReturns] = useState<DoneOrder[]>([]);
  const [delivered, setDelivered] = useState<DoneOrder[]>([]);
  const [err, setErr] = useState("");
  const [me, setMe] = useState<Me | null>(null);
  const [validDays, setValidDays] = useState(180);
  const [sess, setSess] = useState<Session | null>(null);
  const [login, setLogin] = useState({ id: "", pin: "" });
  const [useKey, setUseKey] = useState(false);
  useEffect(() => {
    fetch("/api/review/session", { cache: "no-store" }).then((r) => r.json()).then((d: Session) => {
      setSess(d);
      if (d.user) setKey(SESSION);
      else try { const k = sessionStorage.getItem(KEY) ?? ""; if (k && d.key) setKey(k); } catch { /* storage blocked */ }
    }).catch(() => setSess({ user: null, ready: false, key: false, demo: null }));
  }, []);
  const load = useCallback(async (k: string) => {
    setErr("");
    const r = await fetch("/api/review/rx", { headers: rk(k), cache: "no-store" });
    const d = (await r.json().catch(() => ({}))) as { items?: Item[]; error?: string; me?: Me; rxValidDays?: number };
    if (!r.ok) { setItems(null); setErr(d.error ?? "Could not load"); return false; }
    setItems(d.items ?? []);
    if (d.me) setMe(d.me);
    if (d.rxValidDays) setValidDays(d.rxValidDays);
    fetch("/api/review/leads", { headers: rk(k), cache: "no-store" }).then((x) => x.json()).then((x: { items?: Lead[] }) => setLeads(x.items ?? [])).catch(() => {});
    fetch("/api/review/orders", { headers: rk(k), cache: "no-store" }).then((x) => x.json()).then((x: { items?: LiveOrder[] }) => setOrders(x.items ?? [])).catch(() => {});
    fetch("/api/review/requests", { headers: rk(k), cache: "no-store" }).then((x) => x.json()).then((x: { items?: OpenRequest[] }) => setRequests(x.items ?? [])).catch(() => {});
    fetch("/api/review/returns", { headers: rk(k), cache: "no-store" }).then((x) => x.json()).then((x: { items?: DoneOrder[] }) => setReturns(x.items ?? [])).catch(() => {});
    fetch("/api/review/delivered", { headers: rk(k), cache: "no-store" }).then((x) => x.json()).then((x: { items?: DoneOrder[] }) => setDelivered(x.items ?? [])).catch(() => {});
    return true;
  }, []);
  useEffect(() => { if (key) void load(key); }, [key, load]);
  useEffect(() => {
    if (!key) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(key); }, 20000);
    return () => clearInterval(t);
  }, [key, load]);

  const signIn = async () => {
    if (useKey) {
      if (await load(typed)) { setKey(typed); try { sessionStorage.setItem(KEY, typed); } catch { /* storage blocked */ } }
      return;
    }
    setErr("");
    const r = await fetch("/api/review/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(login) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) return setErr(d.error ?? "Could not sign in");
    setLogin({ id: "", pin: "" });
    if (await load(SESSION)) setKey(SESSION);
  };
  const signOut = async () => {
    if (key === SESSION) await fetch("/api/review/session", { method: "DELETE" }).catch(() => {});
    setKey(""); setItems(null); setMe(null);
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  };
  const field = "h-12 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green";

  if (!key || items === null)
    return (
      <main className="brand-zone flex flex-1 flex-col items-center justify-center gap-4 px-6 text-white">
        <Wordmark size={28} dark />
        <p className="t-eyebrow text-gold">Prescription review</p>
        <form className="flex w-full max-w-sm flex-col gap-3 rounded-3xl bg-surface p-5 text-ink" onSubmit={(e) => { e.preventDefault(); void signIn(); }}>
          {useKey ? (
            <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">Review key (desk work only; cannot approve prescriptions)</span>
              <input type="password" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="current-password" className={field} />
            </label>
          ) : (
            <>
              <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">Staff ID</span>
                <input value={login.id} onChange={(e) => setLogin({ ...login, id: e.target.value })} autoComplete="username" autoCapitalize="none" className={field} />
              </label>
              <label className="flex flex-col gap-1.5"><span className="t-caption text-ink-2">PIN</span>
                <input type="password" inputMode="numeric" value={login.pin} onChange={(e) => setLogin({ ...login, pin: e.target.value })} autoComplete="current-password" className={field} />
              </label>
            </>
          )}
          {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
          <Btn block onClick={signIn} disabled={useKey ? !typed : !login.id || !login.pin}>{useKey ? "Open the queue" : "Sign in"}</Btn>
          {sess && !sess.ready && !useKey && <p className="t-caption font-bold text-red">No Rx desk accounts are set up on this site yet (REVIEW_STAFF).</p>}
          {sess?.key && <button type="button" className="t-btn-s self-start text-green" onClick={() => { setUseKey(!useKey); setErr(""); }}>{useKey ? "Sign in with your staff ID instead" : "Use the old review key"}</button>}
          <p className="t-caption text-muted">For MedMate pharmacists, doctors and desk staff. Every decision is recorded with your name and registration number.</p>
          {sess?.demo && (
            <div className="t-caption flex flex-col gap-1 rounded-xl bg-mint-50 p-3">
              <p className="font-bold">Demo accounts (this computer only)</p>
              {sess.demo.map((d) => <button key={d.id} type="button" className="text-left text-green" onClick={() => { setUseKey(false); setLogin({ id: d.id, pin: d.pin }); }}>{d.name} · {d.role} · {d.id} / {d.pin}</button>)}
            </div>
          )}
        </form>
      </main>
    );

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <section className="brand-zone rounded-b-[32px] px-4 pb-6 pt-4 text-white">
        <div className="flex items-center gap-3"><Wordmark size={22} dark /><span className="t-eyebrow flex-1 text-gold">Pharmacy desk</span><button type="button" className="t-btn-s text-mint-200" onClick={() => void signOut()}>Sign out</button></div>
        <p className="t-hero mt-4">{items.length + orders.length + requests.length === 0 ? <>Nothing <span className="text-gold">waiting</span></> : <>{orders.length} live {orders.length === 1 ? "order" : "orders"} · {items.length} {items.length === 1 ? "prescription" : "prescriptions"}{requests.length > 0 ? ` · ${requests.length} ${requests.length === 1 ? "request" : "requests"}` : ""} <span className="text-gold">to review</span></>}</p>
        {me && <p className="t-caption mt-2 text-mint-200">Signed in as <b className="text-white">{me.name}</b> · {me.role === "desk" ? "Desk staff (cannot decide prescriptions)" : `${me.role === "doctor" ? "Doctor" : "Registered pharmacist"} · Reg. ${me.reg}`}</p>}
      </section>
      {err && <p className="t-caption mx-4 rounded-xl bg-red-bg px-3 py-2 font-bold text-red" role="alert">{err}</p>}
      {items.map((it) => <Case key={it.rx.id + it.phone} it={it} canDecide={!!me?.canDecide} validDays={validDays} secret={key} onDone={() => load(key)} />)}
      {items.length === 0 && <p className="px-6 text-center text-muted">New uploads and call requests appear here within 20 seconds.</p>}
      {orders.length > 0 && <h2 className="t-h3 px-4 pt-2">Live <span className="text-green">orders</span></h2>}
      {orders.map((lo) => <OrderCase key={lo.order.id + lo.phone} lo={lo} secret={key} onDone={() => load(key)} />)}
      {returns.length > 0 && <h2 className="t-h3 px-4 pt-2">Returns <span className="text-green">after delivery</span></h2>}
      {returns.map((d) => <ReturnCase key={d.order.id + d.phone} d={d} secret={key} onDone={() => load(key)} />)}
      {requests.length > 0 && <h2 className="t-h3 px-4 pt-2">Medicine <span className="text-green">requests</span></h2>}
      {requests.map((rq) => <RequestCase key={rq.request.id + rq.phone} rq={rq} secret={key} onDone={() => load(key)} />)}
      {delivered.length > 0 && <DeliveredList list={delivered} />}
      {leads.length > 0 && (
        <section className="mx-4 mt-2 flex flex-col gap-1 rounded-2xl border border-mint-200 bg-surface p-4">
          <h2 className="t-h3">Pharmacies asking <span className="text-green">to join</span></h2>
          <div className="divide-y divide-line">
            {leads.map((l) => (
              <div key={l.id} className="flex items-center gap-3 py-2.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-green-700"><Icon name="store" size={18} /></span>
                <div className="min-w-0 flex-1"><p className="t-title truncate">{l.shop}</p><p className="t-caption text-muted">{new Date(l.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}{l.area ? ` · ${l.area}` : ""}</p></div>
                <a href={`tel:+91${l.phone}`} className="t-btn-s text-green">+91 {l.phone}</a>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function Case({ it, canDecide, validDays, secret, onDone }: { it: Item; canDecide: boolean; validDays: number; secret: string; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [presc, setPresc] = useState({ name: "", reg: "", date: "" });
  const [reuseNote, setReuseNote] = useState("");
  const [meds, setMeds] = useState<string[]>(it.rx.meds);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState<{ url: string; pdf: boolean } | null>(null);
  useEffect(() => {
    if (!open || !it.rx.fileId || src) return;
    let url = "";
    fetch(`/api/rx/file/${it.rx.fileId}`, { headers: rk(secret) }).then(async (r) => {
      if (!r.ok) return setErr("Could not open the file");
      const b = await r.blob();
      url = URL.createObjectURL(b);
      setSrc({ url, pdf: b.type === "application/pdf" });
    });
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [open, it.rx.fileId, secret, src]);
  const decide = async (decision: "verified" | "rejected") => {
    if (busy) return;
    if (decision === "rejected" && !note.trim()) return setErr("Tell the customer why it was not accepted");
    if (decision === "verified" && it.rx.kind !== "e" && (!presc.name.trim() || !presc.reg.trim() || !presc.date)) return setErr("Enter the prescribing doctor, their registration number and the date on the prescription");
    if (decision === "verified" && it.reused.length && !reuseNote.trim()) return setErr("This file was used on another account. Write why approving it again is right, or reject it.");
    setBusy(true); setErr("");
    const r = await fetch("/api/review/rx", { method: "POST", headers: { "Content-Type": "application/json", ...rk(secret) }, body: JSON.stringify({ phone: it.phone, rxId: it.rx.id, decision, note: note.trim(), meds, prescriber: { name: presc.name.trim(), reg: presc.reg.trim() }, rxDate: presc.date, reuseNote: reuseNote.trim() }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) return setErr(d.error ?? "Could not save");
    onDone();
  };
  const hits = q.length > 1 ? PRODUCTS.filter((p) => p.rx && !meds.includes(p.id) && p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  const masked = `+91 ${it.phone.slice(0, 2)}XXX XX${it.phone.slice(-3)}`;
  return (
    <article className="mx-4 flex flex-col gap-3 rounded-3xl border border-mint-200 bg-surface p-4 shadow-sh1">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name={it.rx.kind === "e" ? "phone" : "rx-doc"} size={24} /></span>
        <div className="min-w-0 flex-1">
          <p className="t-title">{it.rx.kind === "e" ? `Doctor call · ${it.rx.consult?.mode === "video" ? "video" : "phone"}` : "Uploaded prescription"} · #{it.rx.id}</p>
          <p className="t-caption text-muted">{new Date(it.rx.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {masked}{it.orderIds.length ? ` · order ${it.orderIds.join(", ")}` : " · no order yet"}</p>
        </div>
      </div>
      {it.rx.kind === "e" && <p className="t-caption rounded-xl bg-gold-50 p-3 text-gold-ink">Call the customer on <b>+91 {it.phone}</b>, then record the outcome here. The e-prescription is issued in your name.</p>}
      {it.rx.fileId && (
        <div className="flex flex-col gap-2">
          <button type="button" className="t-btn-s self-start text-green" onClick={() => setOpen(!open)}>{open ? "Hide file" : "Open the file"}</button>
          {open && (src ? (src.pdf ? <iframe title="Prescription" src={src.url} className="h-[70vh] w-full rounded-xl border border-line" /> : <img src={src.url} alt="Prescription" className="max-h-[70vh] w-full rounded-xl border border-line object-contain" />) : <p className="t-caption text-muted">Loading…</p>)}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <p className="t-caption text-ink-2">Medicines this prescription covers</p>
        <div className="flex flex-wrap gap-1.5">
          {meds.map((id) => <span key={id} className="t-caption flex items-center gap-1 rounded-full bg-mint-100 py-1 pl-3 pr-1.5 text-green-700">{product(id)?.name ?? id}{product(id)?.sched === "H1" && <b className="rounded bg-red-bg px-1 text-red">{SCHED_TAG.H1}</b>}<button type="button" aria-label={`Remove ${product(id)?.name ?? id}`} onClick={() => setMeds(meds.filter((m) => m !== id))} className="flex size-5 items-center justify-center rounded-full bg-white/70"><Icon name="x" size={10} /></button></span>)}
          {meds.length === 0 && <span className="t-caption text-muted">None listed yet</span>}
        </div>
        <div className="relative">
          <input placeholder="Add a prescription medicine…" value={q} onChange={(e) => setQ(e.target.value)} className="h-10 w-full rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green" />
          {hits.length > 0 && <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-line bg-surface shadow-sh2">{hits.map((p) => <li key={p.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-mint-50" onClick={() => { setMeds([...meds, p.id]); setQ(""); }}>{p.name} <span className="t-caption text-muted">{p.sub}</span></button></li>)}</ul>}
        </div>
      </div>
      {it.reused.length > 0 && (
        <div className="t-caption flex flex-col gap-1.5 rounded-xl bg-red-bg p-3 text-red">
          <p className="font-bold">This exact file was already approved on another account</p>
          {it.reused.map((x, i) => <p key={i}>{x.phone} · {new Date(x.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · by {x.by}</p>)}
          <input placeholder="Why it is right to approve it again (e.g. same family, confirmed by phone)" value={reuseNote} onChange={(e) => setReuseNote(e.target.value)} maxLength={200} className="h-10 rounded-xl border border-red/30 bg-white px-3 text-ink outline-none" />
        </div>
      )}
      {it.rx.kind !== "e" && (
        <div className="flex flex-col gap-1.5">
          <p className="t-caption text-ink-2">From the prescription (needed to verify; goes into the Schedule H1 register). Valid for {validDays} days from its date.</p>
          <div className="flex flex-wrap gap-2">
            <input placeholder="Prescribing doctor" value={presc.name} onChange={(e) => setPresc({ ...presc, name: e.target.value })} maxLength={80} className="h-10 min-w-0 flex-1 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green" />
            <input placeholder="Doctor's reg. no." value={presc.reg} onChange={(e) => setPresc({ ...presc, reg: e.target.value })} maxLength={40} className="h-10 w-36 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green" />
            <input type="date" aria-label="Date on the prescription" value={presc.date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setPresc({ ...presc, date: e.target.value })} className="h-10 w-40 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green" />
          </div>
        </div>
      )}
      <textarea placeholder="Note to the customer (required when not accepting)" value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="rounded-xl border border-line-2 bg-mint-50 px-3 py-2 outline-none focus:border-green" />
      {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
      {canDecide ? (
        <div className="flex gap-2">
          <Btn block variant="secondary" disabled={busy} onClick={() => decide("rejected")}>Not accepted</Btn>
          <Btn block disabled={busy || meds.length === 0} onClick={() => decide("verified")}>Verify</Btn>
        </div>
      ) : <p className="t-caption rounded-xl bg-gold-50 p-3 text-gold-ink">Only a registered pharmacist or doctor can decide prescriptions. Ask one to sign in.</p>}
    </article>
  );
}

const NEXT_STAGE = ["Confirm order", "Mark packed, assign rider", "Mark delivered"];
const STAGE_NAME = ["Placed", "Packing", "Out for delivery", "Delivered"];

/** One parcel of a two-partner order, moved along on its own. */
function ParcelCase({ o, g, post, hold }: { o: LiveOrder["order"]; g: DeskParcel; post: (body: Record<string, unknown>) => Promise<void>; hold: boolean }) {
  const [rider, setRider] = useState({ name: g.rider?.name ?? "", phone: g.rider?.phone ?? "" });
  const [err, setErr] = useState("");
  const needRider = g.stage === 1 || g.delayed;
  const okRider = rider.name.trim() && /^[6-9]\d{9}$/.test(rider.phone);
  const blocked = hold || (g.stage === 0 && g.rx && !!o.rxPending);
  return (
    <div className={`flex flex-col gap-2 rounded-xl border p-3 ${g.delayed ? "border-red" : "border-line"}`}>
      <div className="flex items-center gap-2">
        <p className="t-title flex-1">Parcel {g.n} · {g.stops.map((x) => pharmacy(x).name.split(" ")[0]).join(" + ")} · collect {inr(g.amount)}</p>
        <span className="t-micro rounded-md bg-mint-100 px-2 py-0.5 text-green-700">{g.cancelled ? "Cancelled" : g.delayed ? "Delayed" : STAGE_NAME[g.stage]}</span>
      </div>
      <p className="t-caption text-muted">{g.ids.map((id) => product(id)?.name ?? id).join(", ")}</p>
      {!g.cancelled && g.stage < 3 && (
        <>
          {needRider && (
            <div className="flex gap-2">
              <input placeholder="Rider name" value={rider.name} onChange={(e) => setRider({ ...rider, name: e.target.value })} className="h-10 min-w-0 flex-1 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green" />
              <input placeholder="Rider mobile" inputMode="numeric" value={rider.phone} onChange={(e) => setRider({ ...rider, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} className="h-10 w-32 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green" />
            </div>
          )}
          {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
          {g.delayed
            ? <Btn block onClick={() => (okRider ? post({ flag: "rider", parcel: g.n, rider }) : setErr("Enter the new rider’s name and 10-digit mobile number"))}>Assign new rider</Btn>
            : <Btn block disabled={blocked} onClick={() => (g.stage === 1 && !okRider ? setErr("Enter the rider’s name and 10-digit mobile number") : post({ stage: g.stage + 1, parcel: g.n, rider: g.stage === 1 ? rider : undefined }))}>{NEXT_STAGE[g.stage]}</Btn>}
          {g.stage === 2 && !g.delayed && <Btn variant="secondary" block onClick={() => post({ flag: "delay", parcel: g.n })}>Rider can’t complete this trip</Btn>}
        </>
      )}
    </div>
  );
}

/** One live order: what to pack, where it goes, and the single button that moves it on. */
function OrderCase({ lo, secret, onDone }: { lo: LiveOrder; secret: string; onDone: () => void }) {
  const o = lo.order;
  const [rider, setRider] = useState({ name: o.rider?.name ?? "", phone: o.rider?.phone ?? "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ph = pharmacy(o.phId);
  const hold = !!o.issue;
  const blocked = (o.stage === 0 && !!o.rxPending) || hold;
  const post = async (body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    const r = await fetch("/api/review/orders", { method: "POST", headers: { "Content-Type": "application/json", ...rk(secret) }, body: JSON.stringify({ phone: lo.phone, orderId: o.id, ...body }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) return setErr(d.error ?? "Could not save");
    onDone();
  };
  const next = async () => {
    if (busy) return;
    if (o.stage === 1 && (!rider.name.trim() || !/^[6-9]\d{9}$/.test(rider.phone))) return setErr("Enter the rider’s name and 10-digit mobile number");
    setBusy(true); setErr("");
    const r = await fetch("/api/review/orders", { method: "POST", headers: { "Content-Type": "application/json", ...rk(secret) }, body: JSON.stringify({ phone: lo.phone, orderId: o.id, stage: o.stage + 1, rider: o.stage === 1 ? rider : undefined }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) return setErr(d.error ?? "Could not save");
    onDone();
  };
  return (
    <article className="mx-4 flex flex-col gap-3 rounded-3xl border border-mint-200 bg-surface p-4 shadow-sh1">
      <div className="flex items-center gap-3">
        <span className="t-title flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold">{ph.initials}</span>
        <div className="min-w-0 flex-1">
          <p className="t-title">#{o.id} · {ph.name}</p>
          <p className="t-caption text-muted">{new Date(o.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {o.speed} · {o.pay === "cod" ? `collect ${inr(o.total)}` : inr(o.total)}</p>
        </div>
        <span className={`t-micro rounded-md px-2 py-0.5 ${o.stage === 0 ? "bg-gold-50 text-gold-ink" : "bg-mint-100 text-green-700"}`}>{STAGE_NAME[o.stage]}</span>
      </div>
      <div className="divide-y divide-line rounded-xl border border-line px-3">
        {o.lines.map((l) => { const p = product(l.id); return <div key={l.id} className="flex items-center gap-2 py-2"><span className="t-title flex-1 truncate">{p?.name ?? l.id}{p?.rx && <span className="t-tag ml-1.5 rounded-md bg-red-bg px-[5px] text-red">Rx</span>}</span><span className="t-caption text-muted">× {l.qty}</span></div>; })}
      </div>
      <p className="t-caption text-ink-2"><b>Deliver to:</b> {lo.address?.line ?? "address missing"}{lo.address?.receiver ? ` · ${lo.address.receiver}` : ""}{lo.address?.phone ? ` · +91 ${lo.address.phone}` : ` · +91 ${lo.phone}`}{o.note ? ` · ${o.note}` : ""}</p>
      {blocked && <p className="t-caption rounded-xl bg-gold-50 p-3 text-gold-ink">Prescription {lo.rxStatus === "rejected" ? "was not accepted" : "not verified yet"}. Confirm after it is verified above.</p>}
      {hold && <p className="t-caption rounded-xl bg-gold-50 p-3 text-gold-ink">Waiting for the customer to answer: {o.issue?.kind === "item" ? `${product(o.issue.id ?? "")?.name ?? "item"} can’t be supplied by ${pharmacy(o.issue.ph).name}` : `${pharmacy(o.issue?.ph ?? o.phId).name} didn’t respond`}. If there is no answer in 5 minutes, call them.</p>}
      {o.parcels?.length ? o.parcels.map((g) => <ParcelCase key={g.n} o={o} g={g} post={post} hold={hold} />) : (
        <>
      {o.stage === 1 && (
        <div className="flex gap-2">
          <input placeholder="Rider name" value={rider.name} onChange={(e) => setRider({ ...rider, name: e.target.value })} className="h-10 min-w-0 flex-1 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green" />
          <input placeholder="Rider mobile" inputMode="numeric" value={rider.phone} onChange={(e) => setRider({ ...rider, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} className="h-10 w-36 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green" />
        </div>
      )}
      {o.stage === 2 && o.rider && !o.delayed && <p className="t-caption text-ink-2">Rider: {o.rider.name} · +91 {o.rider.phone}</p>}
      {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
      <Btn block disabled={busy || blocked} onClick={next}>{NEXT_STAGE[o.stage]}</Btn>
          {o.stage === 2 && (o.delayed
            ? <Btn variant="secondary" block disabled={busy} onClick={() => (rider.name.trim() && /^[6-9]\d{9}$/.test(rider.phone) ? post({ flag: "rider", rider }) : setErr("Enter the new rider’s name and 10-digit mobile number"))}>Assign new rider</Btn>
            : <Btn variant="secondary" block disabled={busy} onClick={() => post({ flag: "delay" })}>Rider can’t complete this trip</Btn>)}
          {o.stage === 2 && o.delayed && (
            <div className="flex gap-2">
              <input placeholder="New rider name" value={rider.name} onChange={(e) => setRider({ ...rider, name: e.target.value })} className="h-10 min-w-0 flex-1 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green" />
              <input placeholder="Rider mobile" inputMode="numeric" value={rider.phone} onChange={(e) => setRider({ ...rider, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} className="h-10 w-36 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green" />
            </div>
          )}
        </>
      )}
      {o.stage === 0 && !hold && (
        <details className="t-caption rounded-xl border border-line p-3">
          <summary className="t-btn-s cursor-pointer text-red">Report a problem from the pharmacy</summary>
          <div className="mt-2 flex flex-col gap-2">
            {o.lines.map((l) => <Btn key={l.id} variant="secondary" block disabled={busy} onClick={() => post({ flag: "item", itemId: l.id })}>Can’t supply {product(l.id)?.name ?? l.id}</Btn>)}
            <Btn variant="secondary" block disabled={busy} onClick={() => post({ flag: "pharmacy" })}>Pharmacy isn’t responding</Btn>
          </div>
        </details>
      )}
    </article>
  );
}

/** What the team sees for each request status (the customer-facing labels live in lib/requests.ts). */
const REQ_DESK: Partial<Record<RequestStatus, { label: string; cls: string }>> = {
  submitted: { label: "New", cls: "bg-gold-50 text-gold-ink" },
  checking: { label: "Checking", cls: "bg-gold-50 text-gold-ink" },
  available: { label: "Waiting for customer", cls: "bg-mint-100 text-green-700" },
  confirmed: { label: "Confirmed · arrange it", cls: "bg-forest text-white" },
};
const RX_ANSWER = { yes: "Needs a prescription", no: "No prescription needed", unsure: "Not sure about a prescription" } as const;
const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const wantedText = (w: MedRequest["when"] | undefined) => {
  if (!w || w.kind !== "scheduled") return "As soon as possible";
  const d = new Date(w.date);
  return `${Number.isNaN(d.getTime()) ? w.date : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })} · ${w.slot}`;
};
const field = "h-11 min-w-0 rounded-xl border border-line-2 bg-mint-50 px-3 outline-none focus:border-green";

/** One "Request a medicine" ask: what is wanted, where it goes, and the team's answer. */
function RequestCase({ rq, secret, onDone }: { rq: OpenRequest; secret: string; onDone: () => void }) {
  const r = rq.request;
  const [mode, setMode] = useState<"offer" | "no" | null>(null);
  const [offer, setOffer] = useState({ price: "", deliverBy: "", pharmacy: "", note: "" });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState<{ url: string; pdf: boolean } | null>(null);
  useEffect(() => {
    if (!open || !rq.rxFileId || src) return;
    let url = "";
    fetch(`/api/rx/file/${rq.rxFileId}`, { headers: rk(secret) }).then(async (x) => {
      if (!x.ok) return setErr("Could not open the file");
      const b = await x.blob();
      url = URL.createObjectURL(b);
      setSrc({ url, pdf: b.type === "application/pdf" });
    });
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [open, rq.rxFileId, secret, src]);
  const send = async (action: "checking" | "available" | "unavailable" | "delivered") => {
    if (busy) return;
    const body: Record<string, unknown> = { phone: rq.phone, id: r.id, action };
    if (action === "available") {
      const price = Number(offer.price);
      if (!Number.isInteger(price) || price <= 0 || price > 100000) return setErr("Enter the price in whole rupees (1 to 100000)");
      if (!offer.deliverBy.trim()) return setErr("Enter when it can be delivered, for example “Today 7–9 pm”");
      Object.assign(body, { price, deliverBy: offer.deliverBy.trim(), pharmacy: offer.pharmacy.trim(), note: offer.note.trim() });
    }
    if (action === "unavailable") {
      if (!reason.trim()) return setErr("Tell the customer why it could not be arranged");
      body.reason = reason.trim();
    }
    setBusy(true); setErr("");
    const x = await fetch("/api/review/requests", { method: "POST", headers: { "Content-Type": "application/json", ...rk(secret) }, body: JSON.stringify(body) }).catch(() => null);
    const d = (await x?.json().catch(() => ({}))) as { error?: string } | undefined;
    setBusy(false);
    if (!x || !x.ok) return setErr(d?.error ?? "Could not save");
    setMode(null);
    onDone();
  };
  const desk = REQ_DESK[r.status] ?? { label: r.status, cls: "bg-surface-2 text-ink-2" };
  const a = rq.address;
  const canAnswer = r.status === "submitted" || r.status === "checking";
  return (
    <article className="mx-4 flex flex-col gap-3 rounded-3xl border border-mint-200 bg-surface p-4 shadow-sh1">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="search" size={24} /></span>
        <div className="min-w-0 flex-1">
          <p className="t-title">{r.name} · × {r.qty}</p>
          <p className="t-caption text-muted">#{r.id} · {new Date(r.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {ago(r.at)}</p>
        </div>
        <span className={`t-micro rounded-md px-2 py-0.5 ${desk.cls}`}>{desk.label}</span>
      </div>
      <div className="flex flex-col gap-1 rounded-xl border border-line px-3 py-2.5">
        {r.details && <p className="t-caption text-ink-2"><b>Details:</b> {r.details}</p>}
        <p className="t-caption text-ink-2"><b>Prescription:</b> {RX_ANSWER[r.rx] ?? r.rx}{r.rxId ? (rq.rxStatus ? ` · attached, ${rq.rxStatus === "verified" ? "verified" : rq.rxStatus === "rejected" ? "not accepted" : "under review"}` : " · attached, no longer on the account") : " · none attached"}</p>
        {rq.rxFileId && (
          <div className="flex flex-col gap-2">
            <button type="button" className="t-btn-s min-h-11 self-start text-green" onClick={() => setOpen(!open)}>{open ? "Hide prescription" : "Open the prescription"}</button>
            {open && (src ? (src.pdf ? <iframe title="Prescription" src={src.url} className="h-[70vh] w-full rounded-xl border border-line" /> : <img src={src.url} alt="Prescription" className="max-h-[70vh] w-full rounded-xl border border-line object-contain" />) : <p className="t-caption text-muted">Loading…</p>)}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <p className="t-caption text-ink-2"><b>Wanted:</b> {wantedText(r.when)}</p>
        <p className="t-caption text-ink-2"><b>Deliver to:</b> {a?.line ?? "address missing"}{a?.receiver ? ` · ${a.receiver}` : ""}{a?.phone && a.phone !== rq.phone ? ` · +91 ${a.phone}` : ""}</p>
        <a href={`tel:+91${rq.phone}`} className="t-btn-s flex min-h-11 items-center self-start text-green">Call +91 {rq.phone}</a>
        {r.note && <p className="t-caption text-ink-2"><b>Note:</b> {r.note}</p>}
      </div>
      {r.status === "available" && r.offer && (
        <p className="t-caption rounded-xl bg-mint-100 p-3 text-green-700">Offered {inr(r.offer.price)} · {r.offer.deliverBy}{r.offer.pharmacy ? ` · ${r.offer.pharmacy}` : ""}{r.offer.note ? ` · ${r.offer.note}` : ""}. Waiting for the customer to confirm.</p>
      )}
      {r.status === "confirmed" && r.offer && (
        <p className="t-caption rounded-xl bg-gold-50 p-3 text-gold-ink">Customer confirmed {inr(r.offer.price)} · {r.offer.deliverBy}{r.offer.pharmacy ? ` · ${r.offer.pharmacy}` : ""}. Arrange it, then mark it delivered.</p>
      )}
      {mode === "offer" && (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <input placeholder="Total ₹ incl. delivery" inputMode="numeric" aria-label="Total price in rupees, including delivery" value={offer.price} onChange={(e) => setOffer({ ...offer, price: e.target.value.replace(/\D/g, "").slice(0, 6) })} className={`${field} w-44`} />
            <input placeholder="Deliver by, e.g. Today 7–9 pm" aria-label="Deliver by" maxLength={60} value={offer.deliverBy} onChange={(e) => setOffer({ ...offer, deliverBy: e.target.value })} className={`${field} flex-1`} />
          </div>
          <input placeholder="Pharmacy (optional)" aria-label="Pharmacy" maxLength={80} value={offer.pharmacy} onChange={(e) => setOffer({ ...offer, pharmacy: e.target.value })} className={field} />
          <input placeholder="Note to the customer (optional)" aria-label="Note to the customer" maxLength={300} value={offer.note} onChange={(e) => setOffer({ ...offer, note: e.target.value })} className={field} />
        </div>
      )}
      {mode === "no" && (
        <textarea placeholder="Why it could not be arranged (shown to the customer)" aria-label="Reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="rounded-xl border border-line-2 bg-mint-50 px-3 py-2 outline-none focus:border-green" />
      )}
      {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
      {mode === "offer" ? (
        <div className="flex gap-2"><Btn block variant="secondary" disabled={busy} onClick={() => { setMode(null); setErr(""); }}>Back</Btn><Btn block disabled={busy} onClick={() => send("available")}>Send offer</Btn></div>
      ) : mode === "no" ? (
        <div className="flex gap-2"><Btn block variant="secondary" disabled={busy} onClick={() => { setMode(null); setErr(""); }}>Back</Btn><Btn block disabled={busy} onClick={() => send("unavailable")}>Tell the customer</Btn></div>
      ) : r.status === "confirmed" ? (
        <Btn block disabled={busy} onClick={() => send("delivered")}>Mark delivered</Btn>
      ) : (
        <div className="flex flex-col gap-2">
          {r.status === "submitted" && <Btn block variant="secondary" disabled={busy} onClick={() => send("checking")}>Start checking</Btn>}
          <div className="flex gap-2">
            <Btn block variant="secondary" disabled={busy} onClick={() => { setMode("no"); setErr(""); }}>Not available</Btn>
            {canAnswer && <Btn block disabled={busy} onClick={() => { setMode("offer"); setErr(""); }}>Can arrange</Btn>}
          </div>
        </div>
      )}
    </article>
  );
}

const RET_REASON: Record<string, string> = { wrong: "Wrong item", damaged: "Damaged or seal broken", missing: "Item missing", expired: "Expired or near expiry" };

/** A problem reported after delivery: approve (refund or replacement, optional rider pickup) or decline with a reason. */
function ReturnCase({ d, secret, onDone }: { d: DoneOrder; secret: string; onDone: () => void }) {
  const o = d.order, r = o.ret!;
  const due = r.items.reduce((s, it) => s + (o.lines.find((l) => l.id === it.id)?.price ?? 0) * it.qty, 0);
  const [amount, setAmount] = useState(String(due));
  const [pickup, setPickup] = useState(r.reason === "wrong" || r.reason === "expired");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const post = async (body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    const res = await fetch("/api/review/returns", { method: "POST", headers: { "content-type": "application/json", ...rk(secret) }, body: JSON.stringify({ phone: d.phone, orderId: o.id, ...body }) }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) { setErr(res ? (((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Failed") : "No connection"); return; }
    onDone();
  };
  return (
    <section className="mx-4 flex flex-col gap-2.5 rounded-2xl border border-red/30 bg-surface p-4">
      <div className="flex items-center gap-2"><p className="t-title flex-1">#{o.id} · {RET_REASON[r.reason] ?? r.reason}</p><span className="t-micro rounded-md bg-red-bg px-2 py-0.5 text-red">{r.status === "replacing" ? "Replacing" : r.want === "refund" ? "Wants refund" : "Wants replacement"}</span></div>
      <p className="t-caption text-muted">{pharmacy(o.phId).name} · {o.pay === "cod" ? "Cash order" : "Prepaid"} · reported {new Date(r.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · +91 {d.phone}</p>
      <ul className="t-body-s flex flex-col gap-0.5 text-ink-2">{r.items.map((it) => <li key={it.id}>{product(it.id)?.name ?? it.id} × {it.qty}</li>)}</ul>
      {r.note && <p className="t-caption rounded-xl bg-mint-50 px-3 py-2 text-ink-2">“{r.note}”</p>}
      {r.status === "replacing" ? (
        <Btn block disabled={busy} onClick={() => post({ decision: "replaced" })}>Replacement delivered</Btn>
      ) : (
        <>
          {r.want === "refund" && <label className="flex items-center gap-2"><span className="t-caption flex-1 text-ink-2">Refund amount ({o.pay === "cod" ? "as MedMate Money" : "to the original method"})</span><input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={`${field} w-28 text-right`} /></label>}
          <button type="button" role="checkbox" aria-checked={pickup} onClick={() => setPickup(!pickup)} className="t-caption flex min-h-11 items-center gap-2 text-left text-ink-2"><span className={`flex size-5 items-center justify-center rounded ${pickup ? "bg-green text-white" : "border border-line-2"}`}>{pickup && <Icon name="check" size={12} />}</span>A rider collects the item from the customer</button>
          <input placeholder="Note to the customer (needed to decline)" value={note} onChange={(e) => setNote(e.target.value)} className={field} />
          {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
          <div className="flex gap-2">
            <Btn variant="secondary" block disabled={busy || !note.trim()} onClick={() => post({ decision: "decline", note })}>Decline</Btn>
            <Btn block disabled={busy} onClick={() => post({ decision: "approve", amount: Number(amount) || 0, pickup, note: note || undefined })}>{r.want === "refund" ? `Refund ${inr(Number(amount) || 0)}` : "Approve replacement"}</Btn>
          </div>
        </>
      )}
    </section>
  );
}

/** Last 14 days of delivered orders: rider, cash collected, the customer's rating and any return. */
function DeliveredList({ list }: { list: DoneOrder[] }) {
  const rated = list.filter((d) => d.order.rating);
  const avg = rated.length ? (rated.reduce((s, d) => s + (d.order.rating?.stars ?? 0), 0) / rated.length).toFixed(1) : null;
  return (
    <section className="mx-4 mt-2 flex flex-col gap-1 rounded-2xl border border-mint-200 bg-surface p-4">
      <h2 className="t-h3">Delivered <span className="text-green">· last 14 days</span></h2>
      <p className="t-caption text-muted">{list.length} delivered · {rated.length} rated{avg ? ` · average ${avg}/5` : ""}. Ratings are private: for MedMate and the pharmacy only.</p>
      <div className="divide-y divide-line">
        {list.slice(0, 40).map(({ phone, order: o }) => (
          <div key={o.id + phone} className="flex items-start gap-3 py-2.5">
            <span className="t-btn-s flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-forest">{pharmacy(o.phId).initials}</span>
            <div className="min-w-0 flex-1">
              <p className="t-title">#{o.id} · {inr(o.total)}{o.pay === "cod" ? " · cash" : " · prepaid"}</p>
              <p className="t-caption text-muted">{o.rider?.name ? `Rider ${o.rider.name}` : "No rider recorded"}{o.cash ? ` · collected ${inr(o.cash.amount)}` : ""}{o.ret ? ` · return: ${o.ret.status}` : ""}</p>
              {o.rating && <p className="t-caption text-ink-2">{"★".repeat(o.rating.stars)}<span className="text-line-2">{"★".repeat(5 - o.rating.stars)}</span>{o.rating.tags.length ? ` · ${o.rating.tags.join(", ")}` : ""}</p>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
