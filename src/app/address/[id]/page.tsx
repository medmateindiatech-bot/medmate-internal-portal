"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Card, Chips, Field, inputCls } from "@/components/form";
import { ActionBar, BrandHeader, Btn, CheckBox, Guard, Icon, Modal } from "@/components/ui";
import { lastFix, useAsk } from "@/components/permission";
import { DEFAULT_COORDS, newId, type Address } from "@/lib/family";
import { useApp } from "@/lib/store";
import { readNext, withNext } from "../../location/next";

const ICON: Record<string, string> = { Home: "home", Work: "briefcase", Other: "pin" };
/**
 * Landmark and rider instructions are kept as extra fields on the saved address (the server keeps unknown keys).
 * The landmark is also written into `line`, so every other screen that shows the address shows it too.
 */
type Addr = Address & { landmark?: string; note?: string };
const NOTES = ["Call when you arrive", "Leave with security", "Don’t ring the bell", "Lift is not working"];

/** Adds or removes one quick instruction, keeping whatever else was typed. */
const toggleNote = (note: string, n: string) => {
  const parts = note.split(/\.\s*/).map((x) => x.trim()).filter(Boolean);
  return (parts.includes(n) ? parts.filter((x) => x !== n) : [...parts, n]).join(". ");
};

/** Splits a saved `line` ("house, area, Near landmark, City 560011") back into its fields. */
function parse(a?: Addr) {
  if (!a) return { house: "", area: "", landmark: "", city: "Bengaluru" };
  const parts = a.line.split(", ");
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  const middle = parts.slice(1, parts.length > 1 ? -1 : undefined);
  const near = middle.find((p) => /^near /i.test(p));
  return {
    house: parts[0] ?? "",
    area: middle.filter((p) => p !== near).join(", "),
    landmark: a.landmark ?? (near ? near.replace(/^near /i, "") : ""),
    city: last.replace(/\s*\d{6}$/, "") || "Bengaluru",
  };
}

function AddressScreen() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const router = useRouter();
  const ask = useAsk();
  // Where the customer came from (e.g. checkout via /location?next=/cart), so saving takes them back there.
  const next = readNext();
  const existing = app.addresses.find((a) => a.id === id) as Addr | undefined;
  const first = app.addresses.length === 0;
  const start = parse(existing);
  const [label, setLabel] = useState(existing?.label ?? (first ? "Home" : "Other"));
  const [house, setHouse] = useState(start.house);
  const [area, setArea] = useState(start.area);
  const [landmark, setLandmark] = useState(start.landmark);
  const [city, setCity] = useState(start.city);
  const [pin, setPin] = useState(existing?.pin ?? "");
  const [receiver, setReceiver] = useState(existing?.receiver ?? app.profile.name);
  const [phone, setPhone] = useState(existing?.phone ?? app.phone);
  const [note, setNote] = useState(existing?.note ?? "");
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(existing ? { lat: existing.lat, lng: existing.lng } : null);
  const [exact, setExact] = useState(false);
  const [finding, setFinding] = useState(false);
  const [tried, setTried] = useState(false);
  const [del, setDel] = useState(false);
  const [useNow, setUseNow] = useState(!existing || existing.id === app.addressId);
  const std = ["Home", "Work"].includes(label) ? label : "Other";
  const [custom, setCustom] = useState(["Home", "Work", "Other"].includes(label) ? "" : label);

  const locate = async () => {
    if (finding) return;
    setFinding(true);
    const ok = await ask("location");
    setFinding(false);
    if (!ok) return app.notify("No problem. Type the address below.");
    const f = lastFix;
    if (f) { setPos(f); setExact(true); app.notify("Pinned to your current location"); }
    else app.notify("Location allowed, but this device gave no position. Type the address below.");
  };
  useEffect(() => { if (typeof window !== "undefined" && window.location.hash === "#gps") void locate(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  if (id !== "new" && !existing) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-surface-3 text-muted"><Icon name="pin" size={28} /></span>
        <p className="t-title">That address is no longer saved</p>
        <p className="t-body-s text-muted">It may have been deleted on another device.</p>
        <Btn variant="secondary" href="/location">Choose an address</Btn>
      </main>
    );
  }
  const dupLabel = app.addresses.some((a) => a.id !== existing?.id && a.label.toLowerCase() === (std === "Other" ? custom.trim() || "Other" : std).toLowerCase() && std !== "Other");
  const badPin = pin !== "" && !/^\d{6}$/.test(pin);
  // Only Bengaluru is served today; every Bengaluru pincode starts with 560.
  const farPin = /^\d{6}$/.test(pin) && !pin.startsWith("560");
  const goodPin = /^560\d{3}$/.test(pin);
  const badPhone = !/^[6-9]\d{9}$/.test(phone);
  const finalLabel = std === "Other" ? custom.trim() || "Other" : std;
  const err = {
    house: !house.trim() ? "Add the flat, house or building number" : "",
    area: !area.trim() ? "Add the area or street" : "",
    city: !city.trim() ? "Required" : "",
    pin: !pin ? "Enter the 6-digit pincode" : badPin ? "Enter 6 digits" : farPin ? "We deliver only in Bengaluru (560xxx) for now" : "",
    receiver: !receiver.trim() ? "Add the name of the person receiving the order" : "",
    phone: !phone ? "Add a mobile number the rider can call" : badPhone ? "Enter a 10-digit Indian mobile number" : "",
  };
  const show = (k: keyof typeof err) => (tried || (k === "pin" && (badPin || farPin)) || (k === "phone" && phone.length === 10) ? err[k] || undefined : undefined);
  const save = () => {
    setTried(true);
    const problems = (Object.keys(err) as (keyof typeof err)[]).filter((k) => err[k]);
    if (problems.length) {
      // Say so, and put the cursor in the first field that needs attention instead of failing quietly.
      app.notify(problems.length === 1 ? "One field needs attention" : `${problems.length} fields need attention`);
      const el = document.querySelector<HTMLInputElement>(`[data-field="${problems[0]}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
      return;
    }
    const lm = landmark.trim().replace(/^near /i, "");
    const a: Addr = {
      id: existing?.id ?? newId("a"), label: finalLabel, icon: ICON[std], pin, receiver: receiver.trim(), phone,
      line: [house.trim(), area.trim(), lm ? `Near ${lm}` : "", `${city.trim()} ${pin}`].filter(Boolean).join(", "),
      lat: pos?.lat ?? DEFAULT_COORDS.lat, lng: pos?.lng ?? DEFAULT_COORDS.lng,
      landmark: lm || undefined, note: note.trim() || undefined,
    };
    app.upsertAddress(a);
    // A new address added on the way back to checkout is the one the order goes to: select it and return straight there.
    const select = useNow || first || (!existing && !!next);
    if (select) app.set({ addressId: a.id });
    app.notify(existing ? "Address updated" : select ? `Delivering to ${finalLabel}` : "Address saved");
    if (!existing && next) router.replace(next);
    else router.replace(first ? next ?? "/home" : withNext("/location", next));
  };
  const only = app.addresses.length === 1;
  const current = existing?.id === app.addressId;
  const nextUp = app.addresses.find((a) => a.id !== existing?.id);
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-6">
      <BrandHeader title={existing ? "Edit address" : "Add address"} back={first ? undefined : withNext("/location", next)} overlap>
        <p className="t-hero mt-5">Where should we <span className="text-gold">deliver?</span></p>
        <p className="t-body-s mt-1 text-mint-200">Add a landmark and a number the rider can call, so they find you first time.</p>
      </BrandHeader>
      <div className="-mt-14 flex flex-col gap-4">
        <section className="mx-4 flex flex-col gap-2">
          <button type="button" onClick={locate} disabled={finding} aria-busy={finding} className="press flex w-full items-center gap-3 rounded-2xl bg-surface p-3.5 text-left shadow-sh2">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="pin" size={20} /></span>
            <span className="min-w-0 flex-1"><span className="t-title block">{exact ? "Pinned to your location" : existing ? "Re-pin to where I am now" : "Use my current location"}</span><span className="t-caption block text-muted">{finding ? "Finding where you are…" : exact ? "The rider will navigate to this spot" : "Pin the exact spot, then fill in the details"}</span></span>
            {finding ? <span className="spinner shrink-0" style={{ width: 20, height: 20, borderWidth: 2 }} aria-hidden /> : exact ? <Icon name="check" size={20} className="text-green" /> : <Icon name="chev-r" size={20} className="text-faint" />}
          </button>
          {!exact && !existing && <p className="t-caption flex items-start gap-2 px-1 text-muted"><Icon name="info" size={14} className="mt-px shrink-0 text-green-700" />Without a pin, the rider finds you from the address you type and may call the number below.</p>}
        </section>
        <Card title="Address details">
          <Field label="Save as">
            <Chips value={std} onChange={(v) => setLabel(v)} options={[["Home", "Home"], ["Work", "Work"], ["Other", "Other"]]} />
          </Field>
          {dupLabel && <p className="t-caption -mt-2 text-gold-ink">You already have a {finalLabel} address. Both will be kept.</p>}
          {std === "Other" && <Field label="Name this place" hint={`${custom.length}/20`}><input className={inputCls} value={custom} onChange={(e) => setCustom(e.target.value.slice(0, 20))} placeholder="For example Parents, Gym" /></Field>}
          <Field label="Flat, house or building" error={show("house")}><input data-field="house" className={inputCls} value={house} onChange={(e) => setHouse(e.target.value.replace(/,\s*/g, " ").slice(0, 80))} placeholder="Flat 302, Sri Sai Residency" autoComplete="address-line1" aria-required /></Field>
          <Field label="Area and street" error={show("area")}><input data-field="area" className={inputCls} value={area} onChange={(e) => setArea(e.target.value.slice(0, 120))} placeholder="7th Cross, Jayanagar 4th Block" autoComplete="address-line2" aria-required /></Field>
          <Field label="Landmark (optional)" hint="A shop, temple or school nearby"><input className={inputCls} value={landmark} onChange={(e) => setLandmark(e.target.value.replace(/,\s*/g, " ").slice(0, 60))} placeholder="Near Cool Joint" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="City" error={show("city")}><input data-field="city" className={inputCls} value={city} onChange={(e) => setCity(e.target.value.replace(/,\s*/g, " ").slice(0, 40))} autoComplete="address-level2" /></Field>
            <Field label="Pincode" error={show("pin")} hint={goodPin ? "We deliver here" : undefined}><input data-field="pin" className={`${inputCls} ${goodPin ? "border-green" : ""}`} inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="560011" autoComplete="postal-code" aria-required /></Field>
          </div>
        </Card>
        <Card title="Who receives it?">
          <Field label="Name" error={show("receiver")}><input data-field="receiver" className={inputCls} value={receiver} onChange={(e) => setReceiver(e.target.value.slice(0, 60))} placeholder="Name of the person at this address" autoComplete="name" aria-required /></Field>
          <Field label="Mobile number" error={show("phone")} hint="The rider calls this number if they cannot find you">
            <span className="flex h-12 items-center gap-2.5 rounded-xl border border-line-2 bg-surface px-3.5 focus-within:border-green focus-within:ring-[3px] focus-within:ring-mint-200">
              <span className="t-body text-ink-2" aria-hidden>+91</span><span className="h-5 w-px bg-line-2" aria-hidden />
              <input data-field="phone" type="tel" className="t-body w-full min-w-0 bg-transparent outline-none placeholder:text-muted" inputMode="numeric" value={phone} onChange={(e) => { const d = e.target.value.replace(/\D/g, ""); setPhone(d.length > 10 && /^(91|0)/.test(d) ? d.slice(-10) : d.slice(0, 10)); }} placeholder="98450 12345" autoComplete="tel-national" aria-required />
            </span>
          </Field>
          {phone !== app.phone && /^[6-9]\d{9}$/.test(app.phone) && <button type="button" onClick={() => { setPhone(app.phone); setReceiver(receiver || app.profile.name); }} className="t-btn-s -mt-2 flex min-h-11 items-center gap-1 self-start text-green"><Icon name="user" size={14} />Use my number</button>}
        </Card>
        <Card title="Instructions for the rider">
          <p className="t-caption -mt-2 text-muted">Optional. Shown to the rider for deliveries to this address.</p>
          <div className="flex flex-wrap gap-2">
            {NOTES.map((n) => {
              const on = note.includes(n);
              return <button key={n} type="button" aria-pressed={on} onClick={() => setNote(toggleNote(note, n).slice(0, 140))} className={`press t-btn-s flex h-11 items-center gap-1 rounded-full border-[1.5px] px-3.5 ${on ? "border-green bg-forest text-white" : "border-line-2 bg-surface text-ink-2"}`}>{on && <Icon name="check" size={12} className="text-gold" />}{n}</button>;
            })}
          </div>
          <Field label="Your instructions" hint={`${note.length}/140`}><textarea className={`${inputCls} h-20 resize-none py-3`} value={note} onChange={(e) => setNote(e.target.value.slice(0, 140))} placeholder="For example gate 2, third floor, ring twice" /></Field>
        </Card>
        {!first && (
          <div className="mx-4 rounded-2xl border border-mint-200 bg-surface p-4">
            <CheckBox on={useNow} onChange={setUseNow}><span className="t-title block text-ink">Deliver here now</span>Use this as your delivery address for the next order.</CheckBox>
          </div>
        )}
        {existing && <div className="px-4"><Btn variant="danger" block icon="trash" onClick={() => setDel(true)}>Delete this address</Btn></div>}
      </div>
      {del && existing && (
        <Modal onClose={() => setDel(false)}>
          <span className="flex size-14 items-center justify-center rounded-full bg-red-bg text-red"><Icon name="trash" size={24} /></span>
          <h3 className="t-h3">Delete {existing.label}?</h3>
          <p className="t-body-s text-center text-muted">
            {only ? "This is your only address. You will need to add another before you can order." : current && nextUp ? `Orders will go to ${nextUp.label} until you choose another.` : "Past orders keep their delivery details."}
          </p>
          <div className="mt-1 flex w-full gap-3">
            <Btn variant="secondary" block onClick={() => setDel(false)}>Keep</Btn>
            <Btn variant="danger" block onClick={() => { app.removeAddress(existing.id); app.notify("Address deleted"); router.replace(withNext("/location", next)); }}>Delete</Btn>
          </div>
        </Modal>
      )}
      <ActionBar><Btn size={52} block onClick={save}>{existing ? "Save address" : useNow || first ? "Save and deliver here" : "Save address"}</Btn></ActionBar>
    </main>
  );
}

export default function Address_() {
  return <Guard needAddress={false}><AddressScreen /></Guard>;
}
