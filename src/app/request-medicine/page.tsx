"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/app/cart/parts";
import { withNext } from "@/app/location/next";
import { ActionBar, BrandHeader, Btn, Guard, Icon, Note, OptionCard, ProductArt, Radio } from "@/components/ui";
import { product, type Product } from "@/lib/data";
import { REQUEST_EXAMPLE, REQUEST_REPLY, type MedRequest } from "@/lib/requests";
import { RX_STATUS, useAddress, useApp } from "@/lib/store";

const DRAFT = "medmate-request-draft";
const SLOTS = [8, 10, 12, 14, 16, 18, 20].map((h) => `${fmt(h)}–${fmt(h + 2)}`);
/** Sourcing takes time, so a same-day slot must start at least 4 hours from now. */
const LEAD_HOURS = 4;

function fmt(h: number) {
  const x = h % 12 || 12;
  return `${x} ${h < 12 || h === 24 ? "am" : "pm"}`;
}
const startHour = (slot: string) => SLOTS.indexOf(slot) * 2 + 8;

/** The next 7 days as { key: "2026-10-30", label: "Thu 30 Oct", short: "Today" }. */
function days(now = new Date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    return { key, label, short: i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString("en-IN", { weekday: "short" }), day: d.getDate() };
  });
}

type Draft = { name: string; details: string; qty: number; rx: MedRequest["rx"]; rxId: string | null; asap: boolean; date: string; slot: string; note: string; uploadAt?: number };

function RequestForm() {
  const app = useApp();
  const router = useRouter();
  const addr = useAddress();
  const [p, setP] = useState<Product | null>(null);
  const [d, setD] = useState<Draft>({ name: "", details: "", qty: 1, rx: "unsure", rxId: null, asap: true, date: "", slot: "", note: "" });
  const [tried, setTried] = useState(false);
  const loaded = useRef(false);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));

  // Start from ?product=<id> or ?q=<name>; a draft survives a trip to change the address or upload a prescription.
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const prod = qs.get("product") ? product(qs.get("product")!) ?? null : null;
    let draft: Partial<Draft> | null = null;
    try { draft = JSON.parse(sessionStorage.getItem(DRAFT) ?? "null"); } catch { /* storage blocked */ }
    setP(prod);
    setD((x) => ({
      ...x,
      ...(draft ?? {}),
      ...(prod && !draft?.name ? { name: prod.name, details: prod.size ?? prod.sub, rx: prod.rx ? "yes" : "no" } : {}),
      ...(!prod && !draft?.name && qs.get("q") ? { name: qs.get("q")!.slice(0, 80) } : {}),
    }));
    loaded.current = true;
  }, []);
  useEffect(() => { if (loaded.current) try { sessionStorage.setItem(DRAFT, JSON.stringify(d)); } catch { /* storage blocked */ } }, [d]);
  // Back from "Upload a prescription": attach the one just uploaded.
  const newest = app.rxs[0];
  useEffect(() => {
    if (d.uploadAt && newest && newest.at >= d.uploadAt) setD((x) => ({ ...x, rxId: newest.id, uploadAt: undefined }));
  }, [d.uploadAt, newest]);

  const dayList = useMemo(() => days(), []);
  const now = new Date();
  const slotOk = (date: string, slot: string) => date !== dayList[0].key || startHour(slot) >= now.getHours() + LEAD_HOURS;
  const rxNeeded = p ? !!p.rx : d.rx === "yes";
  const nameErr = d.name.trim().length < 2 ? "Enter the medicine name" : "";
  const whenErr = !d.asap && (!d.date || !d.slot || !slotOk(d.date, d.slot)) ? "Pick a date and a time slot" : "";
  const thisPath = `/request-medicine${p ? `?product=${p.id}` : ""}`;

  const submit = () => {
    setTried(true);
    if (nameErr || whenErr) {
      document.getElementById(nameErr ? "req-name" : "req-when")?.scrollIntoView({ block: "center", behavior: "smooth" });
      app.notify(nameErr || whenErr, undefined, "warn");
      return;
    }
    const r = app.addRequest({
      productId: p?.id ?? null,
      name: d.name.trim().slice(0, 80),
      details: d.details.trim().slice(0, 120),
      qty: d.qty,
      rx: p ? (p.rx ? "yes" : "no") : d.rx,
      rxId: rxNeeded || d.rx === "unsure" ? d.rxId : null,
      when: d.asap ? { kind: "asap" } : { kind: "scheduled", date: d.date, slot: d.slot },
      addressId: addr.id ?? null,
      note: d.note.trim().slice(0, 300),
    });
    try { sessionStorage.removeItem(DRAFT); } catch { /* storage blocked */ }
    router.replace(`/requests?new=${r.id}`);
  };

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page">
      <BrandHeader title="Request a medicine">
        <p className="t-hero mt-5">Can’t find it <span className="text-gold">nearby?</span></p>
        <p className="t-body-s mt-1 text-mint-200">Tell us what you need. The MedMate team tries to source it for you and confirms the price and delivery time before anything is ordered.</p>
      </BrandHeader>

      <div className="mx-4 flex items-start gap-3 rounded-2xl border border-gold-100 bg-gold-50 p-3.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-forest text-gold"><Icon name="pin" size={18} /></span>
        <p className="t-caption text-ink-2"><b className="text-ink">For example:</b> {REQUEST_EXAMPLE}</p>
      </div>

      <Card title="Medicine" id="req-name">
        {p && (
          <div className="flex items-center gap-3 rounded-xl bg-mint-50 p-2.5">
            <span className="art-bg flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl p-1.5"><ProductArt p={p} className="size-full" /></span>
            <span className="min-w-0 flex-1"><span className="t-title block">{p.name}</span><span className="t-caption block text-muted">{p.sub}</span></span>
          </div>
        )}
        {!p && (
          <label className="flex flex-col gap-1.5">
            <span className="t-caption text-ink-2">Medicine or brand name</span>
            <input value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} placeholder="For example Thyronorm 50" aria-invalid={tried && !!nameErr}
              className={`t-body h-12 rounded-xl border bg-surface px-3 outline-none focus:border-green ${tried && nameErr ? "border-red" : "border-line-2"}`} />
            {tried && nameErr && <span className="t-caption text-red" role="alert">{nameErr}</span>}
          </label>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="t-caption text-ink-2">Strength, pack or brand details (optional)</span>
          <input value={d.details} onChange={(e) => set({ details: e.target.value })} maxLength={120} placeholder="For example 50 mcg, strip of 10, or any brand of the same salt"
            className="t-body h-12 rounded-xl border border-line-2 bg-surface px-3 outline-none focus:border-green" />
        </label>
        <div className="flex items-center gap-3">
          <span className="t-body flex-1">Quantity</span>
          <div className="flex items-center rounded-xl bg-forest text-white">
            <button type="button" aria-label="One less" disabled={d.qty <= 1} onClick={() => set({ qty: Math.max(1, d.qty - 1) })} className="flex size-11 items-center justify-center disabled:opacity-40"><Icon name="minus" size={18} /></button>
            <span className="t-title w-8 text-center" aria-live="polite">{d.qty}</span>
            <button type="button" aria-label="One more" disabled={d.qty >= 10} onClick={() => set({ qty: Math.min(10, d.qty + 1) })} className="flex size-11 items-center justify-center disabled:opacity-40"><Icon name="plus" size={18} /></button>
          </div>
        </div>
      </Card>

      <Card title="Prescription">
        {p ? (
          <p className="t-caption flex items-start gap-1.5 text-ink-2"><Icon name={p.rx ? "rx-doc" : "check"} size={16} className={`mt-px shrink-0 ${p.rx ? "text-red" : "text-green-700"}`} />{p.rx ? "This is a prescription medicine. It is delivered only against a valid prescription." : "No prescription needed for this product."}</p>
        ) : (
          <div role="radiogroup" aria-label="Does it need a prescription?" className="flex flex-col">
            {([["yes", "Yes, it needs a prescription"], ["no", "No, it’s sold without one"], ["unsure", "I’m not sure"]] as const).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={d.rx === k} onClick={() => set({ rx: k })} className="t-body flex min-h-11 items-center gap-3 text-left"><span className="flex-1">{l}</span><Radio on={d.rx === k} /></button>
            ))}
          </div>
        )}
        {(rxNeeded || (!p && d.rx === "unsure")) && (
          <div className="flex flex-col gap-2">
            {app.rxs.length > 0 && <p className="t-caption text-ink-2">Attach one you already sent (optional):</p>}
            {app.rxs.slice(0, 4).map((x) => (
              <button key={x.id} type="button" aria-pressed={d.rxId === x.id} onClick={() => set({ rxId: d.rxId === x.id ? null : x.id })} className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-left ${d.rxId === x.id ? "border-[1.5px] border-green bg-mint-50" : "border border-line"}`}>
                <Icon name="rx-doc" size={18} className="text-green-700" />
                <span className="min-w-0 flex-1"><span className="t-title block">#{x.id}</span><span className="t-caption block text-muted">{new Date(x.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {RX_STATUS[x.status].label}</span></span>
                <Radio on={d.rxId === x.id} />
              </button>
            ))}
            <Btn variant="secondary" icon="rx-up" onClick={() => { const draft = { ...d, uploadAt: Date.now() }; try { sessionStorage.setItem(DRAFT, JSON.stringify(draft)); } catch { /* storage blocked */ } router.push(`/upload-rx?next=${encodeURIComponent(thisPath)}`); }}>Upload a prescription</Btn>
            <p className="t-caption text-muted">You can also send it later. The team asks for a valid prescription before delivery.</p>
          </div>
        )}
      </Card>

      <Card title="When do you need it?" id="req-when">
        <OptionCard on={d.asap} icon="bolt" title="As soon as it’s arranged" sub="The team tells you the delivery time with the price" onClick={() => set({ asap: true })} />
        <OptionCard on={!d.asap} icon="clock" title="Schedule a date and time" sub="Pick when it should reach you" onClick={() => set({ asap: false, date: d.date || dayList[1].key })} />
        {!d.asap && (
          <>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Date">
              {dayList.map((x) => (
                <button key={x.key} type="button" aria-pressed={d.date === x.key} aria-label={x.label} onClick={() => set({ date: x.key, slot: slotOk(x.key, d.slot) ? d.slot : "" })}
                  className={`flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-xl ${d.date === x.key ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2"}`}>
                  <span className="t-micro">{x.short}</span><span className="t-title">{x.day}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Time slot">
              {SLOTS.map((s) => {
                const ok = !!d.date && slotOk(d.date, s);
                return <button key={s} type="button" disabled={!ok} aria-pressed={d.slot === s} onClick={() => set({ slot: s })} className={`t-body h-11 rounded-xl disabled:opacity-35 ${d.slot === s ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2"}`}>{s}</button>;
              })}
            </div>
            {tried && whenErr && <p className="t-caption text-red" role="alert">{whenErr}</p>}
            <p className="t-caption text-muted">Same-day slots start at least {LEAD_HOURS} hours from now. If the team can’t make your slot, they suggest the nearest one.</p>
          </>
        )}
      </Card>

      <Card title="Deliver to" right={<Link href={withNext("/location", thisPath)} className="t-btn-s flex min-h-11 items-center text-green">Change</Link>}>
        <p className="t-body flex items-start gap-2"><Icon name="pin" size={18} className="mt-0.5 shrink-0 text-green-700" /><span><b>{addr.label}</b> · {addr.line}</span></p>
        <p className="t-caption flex items-start gap-2 text-ink-2"><Icon name="phone" size={16} className="text-green-700 shrink-0" /><span className="min-w-0">The team calls you on +91 {app.phone || "your number"}. <Link href="/account/profile" className="t-btn-s text-green">Change</Link></span></p>
      </Card>

      <Card title="Anything else? (optional)">
        <textarea value={d.note} onChange={(e) => set({ note: e.target.value })} maxLength={300} rows={3} placeholder="For example: a substitute with the same salt is fine, or the doctor’s name on the prescription"
          className="t-body rounded-xl border border-line-2 bg-surface p-3 outline-none focus:border-green" />
      </Card>

      <div className="mx-4"><Note>{REQUEST_REPLY} Nothing is ordered or charged until you confirm the price.</Note></div>

      <ActionBar>
        <Btn block chevron onClick={submit}>Send request</Btn>
      </ActionBar>
    </main>
  );
}

export default function Page() {
  return <Guard><RequestForm /></Guard>;
}
