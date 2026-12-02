"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui";
import { ago, Button, CANCEL_REASONS, Chip, clock, CREDIT_REASONS, DELAY_REASONS, EscChip, field, FIX, inr, LEVEL, post, promise, SPEED, STAGE, type LogLine, type Prob, type Snap, type TowerOrder } from "./kit";

type Me = Snap["me"];
type Done = (msg: string) => void;
type Rider = { name: string; phone: string };

/**
 * S3 · Order detail. Everything about one order, its problems, a timeline of who did what, and the actions this
 * person's role allows. Every action asks for a reason where the spec needs one and is checked again on the server.
 */
export function OrderDrawer({ o, problems, me, now, claims, approvals = [], onClose, onDone }: { o: TowerOrder; problems: Prob[]; me: Me; now: number; claims: Snap["claims"]; approvals?: Snap["approvals"]; onClose: () => void; onDone: Done }) {
  const [log, setLog] = useState<LogLine[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState<string | null>(null);
  const load = () => fetch(`/api/tower/activity?order=${encodeURIComponent(o.id)}`, { cache: "no-store" }).then((r) => r.json()).then((d: { items?: LogLine[] }) => setLog(d.items ?? [])).catch(() => {});
  useEffect(() => { setPhone(null); setErr(""); void load(); }, [o.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const run = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setErr("");
    const r = await post({ ref: o.ref, orderId: o.id, ...body });
    setBusy(false);
    if (!r.ok) { setErr(r.error ?? "Could not save"); return r; }
    void load(); onDone(r.data.pending ? String(r.data.message ?? "Sent for approval") : ok);
    return r;
  };
  const live = o.status !== "cancelled" && o.stage < 3;
  const p = promise(o, now);

  return (
    <aside role="dialog" aria-label={`Order ${o.id}`} className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[560px] flex-col border-l border-line bg-surface shadow-sh3">
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="t-h3">#{o.id}</h2>
            <Chip tone={o.status === "cancelled" ? "plain" : o.stage === 3 ? "green" : "forest"}>{o.status === "cancelled" ? "Cancelled" : STAGE[o.stage]}</Chip>
            <Chip>{SPEED[o.speed] ?? o.speed}</Chip>
            {o.lines.some((l) => l.rx) && <Chip tone="red">Rx</Chip>}
            <Chip>{o.pay === "cod" ? "Cash on delivery" : o.paid ? "Prepaid" : o.pay}</Chip>
          </div>
          <p className="t-caption mt-1 text-muted">Placed {clock(o.at)} · {o.phName}{o.via.length ? ` + ${o.via.map((v) => v.name).join(", ")}` : ""} · {inr(o.total)}</p>
          {live && <p className={`t-caption mt-0.5 font-semibold ${p.late ? "text-red" : "text-ink-2"}`}>{o.deadline ? `Promised by ${clock(o.deadline)} · ${p.label}` : p.label}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="flex size-9 items-center justify-center rounded-lg hover:bg-surface-2"><Icon name="x" size={18} /></button>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {err && <p role="alert" className="t-caption rounded-lg bg-red-bg px-3 py-2 font-semibold text-red">{err}</p>}

        {problems.length > 0 && (
          <section className="space-y-2">
            {problems.map((x) => {
              const c = claims[x.id];
              return (
                <div key={x.id} className={`rounded-xl px-3 py-2.5 ${LEVEL[x.level].chip}`}>
                  <div className="flex items-center gap-2">
                    <span className={`size-2 rounded-full ${LEVEL[x.level].dot}`} />
                    <p className="t-title flex-1">{x.title}</p>
                    <EscChip p={x} now={now} />
                    <span className="t-micro opacity-70">{x.code}</span>
                  </div>
                  <p className="t-caption mt-1 opacity-90">Try: {FIX[x.rule]}</p>
                  {me.canAct && (
                    <div className="mt-2 flex items-center gap-2">
                      {c ? <span className="t-caption flex-1">{c.by === me.id ? "You're on it" : `${c.name} is on it`}</span> : <span className="flex-1" />}
                      {(!c || c.by !== me.id) && <Button small tone="secondary" disabled={busy || (!!c && c.by !== me.id)} onClick={() => run({ action: "claim", problemId: x.id }, "Claimed")}>Claim</Button>}
                      {c && (c.by === me.id || me.canLead) && <Button small tone="ghost" disabled={busy} onClick={() => run({ action: "release", problemId: x.id }, "Released")}>Release</Button>}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {(o.sos || o.otpLocked || o.coldHeld || (o.unreachable && !o.returning) || o.coldChain) && me.canAct && (
          <section className="space-y-2 rounded-xl border-2 border-red/40 p-3">
            {o.sos && <Safety title={`SOS from ${o.sos.by || "the rider"} at ${clock(o.sos.at)}${o.sos.lat ? ` · ${o.sos.lat.toFixed(4)}, ${o.sos.lng?.toFixed(4)}` : ""}`} hint="Call the rider now. Call 112 if there is no answer. Then close the SOS with what happened." button="Close SOS" busy={busy} onSave={(why) => run({ action: "clear_sos", reason: why }, "SOS closed")} />}
            {o.otpLocked && <Safety title={`Delivery code locked after ${o.otpFails} wrong tries`} hint="Call the customer. Confirm who is at the door before unlocking. Prescription and cold-chain parcels go only to the patient or an adult family member." button="Unlock code" busy={busy} onSave={(why) => run({ action: "unlock_otp", reason: why }, "Delivery code unlocked")} />}
            {o.coldHeld && <ColdDecision busy={busy} last={(o.cold as { temp: number; where: string }[]).filter((r) => r.temp < 2 || r.temp > 8).pop()} canReturn={o.stage === 2 && !o.returning} onSave={(decision, why) => run({ action: "cold_decision", decision, reason: why }, decision === "deliver" ? "Cleared: the rider can hand it over" : "Taking it back; the customer has been told")} />}
            {o.unreachable && !o.returning && (
              <div className="space-y-1.5">
                <p className="t-title">Rider can't reach the customer · waiting since {clock(o.unreachable.at)}</p>
                <p className="t-caption text-ink-2">Try calling the customer once more. If there is still no answer, approve taking the sealed parcel back. The customer won't be charged.</p>
                <Button small tone="danger" disabled={busy} onClick={() => run({ action: "approve_return" }, "Return approved; the customer has been told")}>Approve return to pharmacy</Button>
              </div>
            )}
            {o.coldChain && <p className="t-caption rounded-lg bg-mint-50 px-2 py-1.5"><b>Cold-chain parcel.</b> {o.stageAt[2] ? `Picked up ${clock(o.stageAt[2])}, ${ago(now - o.stageAt[2])} ago.` : "Not picked up yet."} Must reach the patient within the cold-chain limit, never left at the door.</p>}
          </section>
        )}
        {o.returning && <p className="t-caption rounded-lg bg-surface-2 px-3 py-2 text-ink-2">Going back to the pharmacy (approved by {o.returning.by} at {clock(o.returning.at)}).</p>}

        {me.canAct && live && (
          <section className="flex flex-wrap items-center gap-2">
            <span className="t-caption text-muted">Masked call:</span>
            {(["customer", "pharmacy", ...(o.rider ? ["rider"] : [])] as const).map((to) => <Button key={to} small tone="secondary" disabled={busy} onClick={async () => { const r = await run({ action: "call", to }, ""); if (r.ok) onDone(r.data.test ? `Test mode: no phone provider set up, so nothing was dialled` : `Calling: your phone rings first`); }}>Call {to}</Button>)}
          </section>
        )}

        {approvals.filter((a) => a.orderId === o.id).map((a) => <ApprovalCard key={a.key} a={a} me={me} busy={busy} run={run} />)}

        <section className="grid grid-cols-2 gap-3 rounded-xl border border-line p-3">
          <div>
            <p className="t-micro text-muted">Customer</p>
            <p className="t-title">{o.name}</p>
            <p className="t-caption text-ink-2">{phone ? <a className="font-semibold text-green-700 underline" href={`tel:+91${phone}`}>+91 {phone}</a> : `+91 ${o.phone}`}</p>
            {!phone && <RevealPhone disabled={busy} onReveal={async (why) => { const r = await run({ action: "reveal", reason: why }, "Number shown; this was logged"); if (r.ok) setPhone(String(r.data.phone ?? "")); }} />}
          </div>
          <div>
            <p className="t-micro text-muted">Deliver to</p>
            <p className="t-title">{o.address?.label ?? "Address"}</p>
            <p className="t-caption text-ink-2">{o.address?.line ?? "Not recorded"}</p>
            {o.note && <p className="t-caption mt-1 text-ink-2">Note: {o.note}</p>}
          </div>
          {o.mmMsg && <p className="t-caption col-span-2 rounded-lg bg-mint-50 px-2 py-1.5 text-ink-2"><b>Customer was told</b> ({clock(o.mmMsg.at)}): “{o.mmMsg.text}”</p>}
          {o.rxPending && <p className="t-caption col-span-2 rounded-lg bg-gold-50 px-2 py-1.5 text-gold-ink">Prescription {o.rxStatus ?? "pending"}. Packing is blocked until it is verified on the <a className="font-bold underline" href="/review" target="_blank" rel="noreferrer">Rx desk</a>.</p>}
        </section>

        <section>
          <h3 className="t-eyebrow mb-2 text-muted">Items</h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {o.lines.map((l) => (
              <li key={l.id} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm">{l.name}{l.rx && <span className="ml-1.5"><Chip tone="red">Rx</Chip></span>}</span>
                <span className="t-caption text-muted">× {l.qty} · {inr(l.price * l.qty)}</span>
                {live && me.canAct && o.stage === 0 && !o.issue && !o.parcels.length && <Button small tone="ghost" disabled={busy} title="Tell the customer this item is short at the pharmacy" onClick={() => run({ action: "flag", flag: "item", itemId: l.id }, "Customer asked: get it elsewhere or remove")}>Short</Button>}
              </li>
            ))}
          </ul>
        </section>

        {live && me.canAct && (o.parcels.length
          ? o.parcels.map((g) => <Unit key={g.n} title={`Parcel ${g.n} · ${g.stops.map((s) => s.name).join(" + ")} · ${inr(g.amount)}`} stage={g.stage} rider={g.rider} cancelled={g.cancelled} busy={busy} me={me} blocked={o.rxPending && g.rx} issue={!!o.issue} run={(b, m) => run({ ...b, parcel: g.n }, m)} canCancelParcel={me.canCancel && o.parcels.filter((x) => !x.cancelled).length > 1} />)
          : <Unit title={`${o.phName}${o.rider ? ` · rider ${o.rider.name}` : ""}`} stage={o.stage} rider={o.rider} busy={busy} me={me} blocked={o.rxPending} issue={!!o.issue} failNote={o.delayed ? o.failNote : null} run={run} />)}

        {live && me.canAct && (
          <section className="grid gap-3 sm:grid-cols-2">
            <Delay busy={busy} onSave={(reason) => run({ action: "flag", flag: "delay", reason }, "Delay shown to the customer")} disabled={o.parcels.length > 0} />
            <Credit busy={busy} limit={me.creditLimit} onSave={(amount, reason) => run({ action: "credit", amount, reason }, `${inr(amount)} added to the customer's MedMate Money`)} />
          </section>
        )}
        {!live && me.canAct && <Credit busy={busy} limit={me.creditLimit} onSave={(amount, reason) => run({ action: "credit", amount, reason }, `${inr(amount)} added to the customer's MedMate Money`)} />}

        {live && me.canCancel && <CancelOrder busy={busy} total={o.total} onSave={(reason) => run({ action: "cancel_order", reason }, "Order cancelled; the customer has been told")} />}

        {me.canAct && <NoteBox busy={busy} onSave={(text) => run({ action: "note", text }, "Note saved")} />}

        <section>
          <h3 className="t-eyebrow mb-2 text-muted">Timeline</h3>
          <Timeline o={o} log={log} />
        </section>
      </div>
    </aside>
  );
}

/** One delivery (the whole order, or one parcel): moves it on for the pharmacy or rider, or changes the rider. */
function Unit({ title, stage, rider, cancelled, busy, me, blocked, issue, failNote, run, canCancelParcel }: { title: string; stage: number; rider: Rider | null; cancelled?: boolean; busy: boolean; me: Snap["me"]; blocked?: boolean; issue?: boolean; failNote?: string | null; run: (b: Record<string, unknown>, m: string) => unknown; canCancelParcel?: boolean }) {
  const [r, setR] = useState<Rider>({ name: "", phone: "" });
  const [why, setWhy] = useState("");
  const okR = r.name.trim() && /^[6-9]\d{9}$/.test(r.phone);
  if (cancelled) return <div className="t-caption rounded-xl border border-dashed border-line-2 px-3 py-2 text-muted">{title} · cancelled</div>;
  return (
    <section className="space-y-2.5 rounded-xl border border-line p-3">
      <div className="flex items-center gap-2"><p className="t-title flex-1">{title}</p><Chip tone={stage === 3 ? "green" : "forest"}>{STAGE[stage]}</Chip></div>
      {failNote && <p className="t-caption rounded-lg bg-red-bg px-2 py-1.5 text-red">Rider reported: {failNote}</p>}
      {stage === 0 && (
        <div className="flex flex-wrap gap-2">
          <Button small disabled={busy || blocked || issue} title={blocked ? "Prescription not verified yet" : issue ? "Waiting for the customer's answer" : "Use only when the pharmacy confirmed by phone"} onClick={() => run({ action: "advance", stage: 1 }, "Confirmed for the pharmacy")}>Pharmacy confirmed by phone</Button>
          {!issue && <Button small tone="secondary" disabled={busy} onClick={() => run({ action: "flag", flag: "pharmacy" }, "Customer asked to choose another pharmacy")}>Pharmacy not responding</Button>}
        </div>
      )}
      {stage >= 1 && stage < 3 && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <input className={`${field} min-w-0 flex-1`} placeholder={rider ? `Rider: ${rider.name}` : "Rider name"} value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} aria-label="Rider name" />
            <input className={`${field} w-36`} placeholder="Mobile" inputMode="numeric" value={r.phone} onChange={(e) => setR({ ...r, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} aria-label="Rider mobile" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button small tone="secondary" disabled={busy || !okR} onClick={() => { run({ action: "flag", flag: "rider", rider: r }, `Rider set to ${r.name}`); setR({ name: "", phone: "" }); }}>{rider ? "Change rider" : "Assign rider"}</Button>
            {stage === 1 && <Button small disabled={busy || (!rider && !okR)} title="Use only when the rider app is not available" onClick={() => run({ action: "advance", stage: 2, rider: okR ? r : undefined }, "Out for delivery")}>Picked up, out for delivery</Button>}
            {stage === 2 && me.canCancel && <HandDelivered busy={busy} onSave={(proof) => run({ action: "advance", stage: 3, reason: proof }, "Sent for a second person's approval")} />}
          </div>
          {rider && <p className="t-caption text-muted">Current rider: {rider.name} · <a className="font-semibold text-green-700" href={`tel:+91${rider.phone}`}>+91 {rider.phone}</a></p>}
        </div>
      )}
      {canCancelParcel && stage < 3 && (
        <div className="flex gap-2 border-t border-line pt-2.5">
          <select className={`${field} flex-1`} value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Why cancel this parcel"><option value="">Cancel this parcel: why?</option>{CANCEL_REASONS.map((x) => <option key={x}>{x}</option>)}</select>
          <Button small tone="danger" disabled={busy || !why} onClick={() => run({ action: "cancel_parcel", reason: why }, "Parcel cancelled; the customer won't pay for it")}>Cancel parcel</Button>
        </div>
      )}
    </section>
  );
}

function HandDelivered({ busy, onSave }: { busy: boolean; onSave: (proof: string) => void }) {
  const [open, setOpen] = useState(false);
  const [proof, setProof] = useState("");
  if (!open) return <Button small tone="secondary" disabled={busy} title="Only when the rider app is down" onClick={() => setOpen(true)}>Mark delivered by hand…</Button>;
  return (
    <div className="flex w-full gap-2">
      <input className={`${field} min-w-0 flex-1`} placeholder="How you confirmed it (call with the customer…)" value={proof} onChange={(e) => setProof(e.target.value)} aria-label="How you confirmed delivery" />
      <Button small disabled={busy || proof.trim().length < 5} onClick={() => onSave(proof)}>Ask for approval</Button>
    </div>
  );
}

export function ApprovalCard({ a, me, busy, run }: { a: Snap["approvals"][number]; me: Snap["me"]; busy: boolean; run: (b: Record<string, unknown>, m: string) => unknown }) {
  const [note, setNote] = useState("");
  const kind = { hand_delivered: "Mark delivered by hand", credit: "Goodwill credit", refund: "Refund" }[a.kind];
  const mineAsk = a.by === me.id;
  return (
    <section className="space-y-2 rounded-xl border-2 border-gold p-3">
      <p className="t-title">Approval needed: {kind}{a.amount ? ` · ₹${a.amount}` : ""}</p>
      <p className="t-caption text-ink-2">Asked by {a.byName} at {clock(a.at)}: {a.reason}</p>
      {mineAsk ? <p className="t-caption text-muted">You asked for this. A different shift lead or city manager must decide.</p>
        : me.canCancel ? (
          <div className="flex flex-wrap gap-2">
            <input className={`${field} min-w-0 flex-1`} placeholder="Note (needed to decline)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
            <Button small disabled={busy} onClick={() => run({ action: "approve", key: a.key, note }, "Approved and done")}>Approve</Button>
            <Button small tone="danger" disabled={busy || !note.trim()} onClick={() => run({ action: "decline_approval", key: a.key, note }, "Declined")}>Decline</Button>
          </div>
        ) : <p className="t-caption text-muted">Waiting for a shift lead or city manager.</p>}
    </section>
  );
}

/** After an out-of-range cold-chain reading: call the pharmacist, then record their decision. */
function ColdDecision({ busy, last, canReturn, onSave }: { busy: boolean; last?: { temp: number; where: string }; canReturn: boolean; onSave: (decision: "deliver" | "return", why: string) => void }) {
  const [why, setWhy] = useState("");
  const ok = why.trim().length >= 3 && !busy;
  return (
    <div className="space-y-1.5">
      <p className="t-title text-red">Cold-chain reading {last ? `${last.temp}°C at ${last.where === "device" ? "the logger" : last.where}` : "out of range"} · hand-over held</p>
      <p className="t-caption text-ink-2">The rider keeps the parcel sealed. Call the pharmacist: only they decide if the medicine is still safe. Record who you spoke to and what they said.</p>
      <input className={`${field} w-full`} placeholder="Pharmacist's name and decision" value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Pharmacist's decision" />
      <div className="flex flex-wrap gap-2">
        {canReturn && <Button small tone="danger" disabled={!ok} onClick={() => onSave("return", why)}>Take it back to the pharmacy</Button>}
        <Button small disabled={!ok} onClick={() => onSave("deliver", why)}>Pharmacist says safe: hand over</Button>
      </div>
    </div>
  );
}

function Safety({ title, hint, button, busy, onSave }: { title: string; hint: string; button: string; busy: boolean; onSave: (why: string) => void }) {
  const [why, setWhy] = useState("");
  return (
    <div className="space-y-1.5">
      <p className="t-title text-red">{title}</p>
      <p className="t-caption text-ink-2">{hint}</p>
      <div className="flex gap-2"><input className={`${field} min-w-0 flex-1`} placeholder="What you checked or what happened" value={why} onChange={(e) => setWhy(e.target.value)} aria-label="What you checked" /><Button small tone="danger" disabled={busy || why.trim().length < 3} onClick={() => onSave(why)}>{button}</Button></div>
    </div>
  );
}

function RevealPhone({ onReveal, disabled }: { onReveal: (why: string) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState("To call about this order");
  if (!open) return <button type="button" className="t-caption mt-1 font-semibold text-green-700" onClick={() => setOpen(true)}>Show number (logged)</button>;
  return (
    <div className="mt-1.5 flex gap-1.5">
      <input className={`${field} h-8 min-w-0 flex-1 text-[13px]`} value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Why you need the number" />
      <Button small disabled={disabled || !why.trim()} onClick={() => onReveal(why)}>Show</Button>
    </div>
  );
}

function Delay({ onSave, busy, disabled }: { onSave: (reason: string) => void; busy: boolean; disabled?: boolean }) {
  const [why, setWhy] = useState("");
  return (
    <div className="space-y-2 rounded-xl border border-line p-3">
      <p className="t-title">Tell the customer it's late</p>
      <select className={`${field} w-full`} value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Why it is late" disabled={disabled}><option value="">Choose why</option>{DELAY_REASONS.map((x) => <option key={x}>{x}</option>)}</select>
      <p className="t-caption text-muted">{disabled ? "For two parcels, the rider app reports delays per parcel." : "They see: “Your order is running late.” The reason stays in the log."}</p>
      <Button small tone="secondary" disabled={busy || !why || disabled} onClick={() => { onSave(why); setWhy(""); }}>Show delay</Button>
    </div>
  );
}

function Credit({ onSave, busy, limit }: { onSave: (amount: number, reason: string) => void; busy: boolean; limit: number }) {
  const [amt, setAmt] = useState("");
  const [why, setWhy] = useState("");
  const n = Number(amt);
  return (
    <div className="space-y-2 rounded-xl border border-line p-3">
      <p className="t-title">Goodwill MedMate Money</p>
      <div className="flex gap-2">
        <input className={`${field} w-24`} inputMode="numeric" placeholder="₹" value={amt} onChange={(e) => setAmt(e.target.value.replace(/\D/g, "").slice(0, 4))} aria-label="Amount in rupees" />
        <select className={`${field} min-w-0 flex-1`} value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Why"><option value="">Why?</option>{CREDIT_REASONS.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      <p className={`t-caption ${n > limit ? "font-semibold text-red" : "text-muted"}`}>Your limit is {inr(limit)} per credit.{n > limit ? " Ask a shift lead for more." : ""}</p>
      <Button small tone="secondary" disabled={busy || !n || n > limit || !why} onClick={() => { onSave(n, why); setAmt(""); setWhy(""); }}>Add credit</Button>
    </div>
  );
}

function CancelOrder({ onSave, busy, total }: { onSave: (reason: string) => void; busy: boolean; total: number }) {
  const [why, setWhy] = useState("");
  const [sure, setSure] = useState(false);
  return (
    <section className="space-y-2 rounded-xl border border-red/30 p-3">
      <p className="t-title text-red">Cancel the whole order</p>
      <select className={`${field} w-full`} value={why} onChange={(e) => { setWhy(e.target.value); setSure(false); }} aria-label="Why cancel"><option value="">Choose why</option>{CANCEL_REASONS.map((x) => <option key={x}>{x}</option>)}</select>
      <p className="t-caption text-muted">The customer won't pay the {inr(total)}; any MedMate Money they used goes back. This cannot be undone.</p>
      {!sure ? <Button small tone="danger" disabled={busy || !why} onClick={() => setSure(true)}>Cancel order…</Button>
        : <div className="flex gap-2"><Button small tone="danger" disabled={busy} onClick={() => onSave(why)}>Yes, cancel it</Button><Button small tone="ghost" onClick={() => setSure(false)}>Keep the order</Button></div>}
    </section>
  );
}

function NoteBox({ onSave, busy }: { onSave: (t: string) => void; busy: boolean }) {
  const [t, setT] = useState("");
  return (
    <section className="space-y-2">
      <h3 className="t-eyebrow text-muted">Internal note</h3>
      <textarea rows={2} className="w-full rounded-lg border border-line-2 bg-surface px-2.5 py-2 text-sm outline-none focus:border-green" placeholder="Visible to MedMate staff only, never to the customer" value={t} onChange={(e) => setT(e.target.value)} />
      <Button small tone="secondary" disabled={busy || !t.trim()} onClick={() => { onSave(t); setT(""); }}>Save note</Button>
    </section>
  );
}

/** What happened to the order: its own stage times plus every staff action from the log. */
function Timeline({ o, log }: { o: TowerOrder; log: LogLine[] }) {
  const ev: { at: number; who: string; text: string }[] = [{ at: o.at, who: "Customer", text: `Placed · ${SPEED[o.speed] ?? o.speed}` }];
  if (o.stageAt[1]) ev.push({ at: o.stageAt[1], who: "Pharmacy", text: "Confirmed, packing" });
  if (o.stageAt[2]) ev.push({ at: o.stageAt[2], who: "Rider", text: `Picked up${o.rider ? ` by ${o.rider.name}` : ""}` });
  if (o.stageAt[3]) ev.push({ at: o.stageAt[3], who: "Rider", text: "Delivered" });
  o.parcels.forEach((g) => g.stageAt?.forEach((t, i) => i > 0 && t && ev.push({ at: t, who: i === 1 ? "Pharmacy" : "Rider", text: `Parcel ${g.n}: ${STAGE[i]}` })));
  if (o.issue) ev.push({ at: o.issue.at, who: "Pharmacy", text: o.issue.kind === "item" ? "Item short; asked the customer" : "Not responding; asked the customer" });
  if (o.cash) ev.push({ at: o.cash.at, who: "Rider", text: `Collected ${inr(o.cash.amount)} cash` });
  if (o.cancelledAt) ev.push({ at: o.cancelledAt, who: o.cancelledBy === "medmate" ? "MedMate" : "Customer", text: `Cancelled${o.cancelReason ? `: ${o.cancelReason}` : ""}` });
  log.forEach((l) => ev.push({ at: l.at, who: `${l.name} (${l.role})`, text: `${l.action.replace(/_/g, " ")}${l.parcel ? ` · parcel ${l.parcel}` : ""}${l.detail ? `: ${l.detail}` : ""}` }));
  ev.sort((a, b) => b.at - a.at);
  return (
    <ol className="space-y-2.5 border-l-2 border-line pl-4">
      {ev.map((e, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-green" />
          <p className="text-sm text-ink">{e.text}</p>
          <p className="t-caption text-muted">{clock(e.at)} · {e.who} · {ago(Date.now() - e.at)} ago</p>
        </li>
      ))}
    </ol>
  );
}
