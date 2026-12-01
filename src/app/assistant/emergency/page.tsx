"use client";

import { useState } from "react";
import { Card, Chips, Field, inputCls } from "@/components/form";
import { BrandHeader, Btn, Guard, Icon, Modal } from "@/components/ui";
import { EMERGENCY_NUMBERS, type Contact } from "@/lib/assistant";
import { newId } from "@/lib/family";
import { useApp } from "@/lib/store";

const REL = ["Son", "Daughter", "Spouse", "Brother", "Sister", "Neighbour", "Friend", "Doctor", "Caregiver"];

function EmergencyScreen() {
  const app = useApp();
  const a = app.assistant;
  const [edit, setEdit] = useState<Contact | null>(null);
  const [tried, setTried] = useState(false);
  const setContacts = (contacts: Contact[]) => app.set({ assistant: { ...a, contacts } });
  const bad = edit && (!edit.name.trim() || !/^[6-9]\d{9}$/.test(edit.phone));
  const save = () => {
    setTried(true);
    if (!edit || bad) return;
    const c = { ...edit, name: edit.name.trim() };
    setContacts(a.contacts.some((x) => x.id === c.id) ? a.contacts.map((x) => (x.id === c.id ? c : x)) : [...a.contacts, c]);
    setEdit(null); setTried(false);
  };
  const move = (i: number, d: number) => {
    const list = [...a.contacts]; const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setContacts(list);
  };
  const people = [{ id: "self", name: app.profile.name.trim() || "Me", blood: app.profile.blood, allergies: app.profile.allergies, conditions: "" }, ...app.family.map((m) => ({ id: m.id, name: m.name, blood: "", allergies: m.allergies, conditions: m.conditions }))];

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <BrandHeader title="Emergency" back="/assistant" overlap>
        <p className="t-hero mt-5">If <span className="text-gold">Help</span> is pressed</p>
        <p className="t-body-s mt-1 text-mint-200">After a short countdown, these people are alerted by app, message and phone call.</p>
      </BrandHeader>
      <div className="-mt-14 flex flex-col gap-4">
        <Card title="Who to alert">
          <p className="t-caption -mt-2 text-muted">Up to 5. The first is called first; if they do not answer, the next one is tried.</p>
          {a.contacts.length === 0 && <p className="t-body-s rounded-xl bg-gold-50 p-3 text-gold-ink">No one yet. Without a contact, pressing Help only shows the national numbers.</p>}
          <div className="divide-y divide-line">
            {a.contacts.map((c, i) => (
              <div key={c.id} className="flex items-center gap-2.5 py-2.5">
                <span className="t-micro flex size-6 shrink-0 items-center justify-center rounded-full bg-forest text-gold">{i + 1}</span>
                <button type="button" onClick={() => setEdit(c)} className="min-w-0 flex-1 text-left"><span className="t-title block truncate">{c.name}</span><span className="t-caption block text-muted">{c.relation} · +91 {c.phone.replace(/(\d{5})(\d+)/, "$1 $2")}</span></button>
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="flex size-8 items-center justify-center rounded-lg bg-surface-2 text-ink-2 disabled:opacity-30"><Icon name="chev-d" size={16} className="rotate-180" /></button>
                <button type="button" aria-label="Move down" disabled={i === a.contacts.length - 1} onClick={() => move(i, 1)} className="flex size-8 items-center justify-center rounded-lg bg-surface-2 text-ink-2 disabled:opacity-30"><Icon name="chev-d" size={16} /></button>
              </div>
            ))}
          </div>
          <Btn variant="soft" icon="plus" disabled={a.contacts.length >= 5} onClick={() => { setTried(false); setEdit({ id: newId("c"), name: "", phone: "", relation: "Son" }); }}>Add a contact</Btn>
        </Card>

        <Card title="Countdown">
          <p className="t-caption -mt-2 text-muted">Seconds the device waits after Help is pressed, so an accidental press can be cancelled with the green button.</p>
          <Chips small value={String(a.countdown)} onChange={(v) => app.set({ assistant: { ...a, countdown: Number(v) } })} options={[5, 10, 15, 20].map((n) => [String(n), `${n} s`])} />
        </Card>

        <Card title="Medical card">
          <p className="t-caption -mt-2 text-muted">Sent with the alert. Edit it in each person’s profile.</p>
          <div className="divide-y divide-line">
            {people.map((p) => (
              <div key={p.id} className="py-2.5"><p className="t-title">{p.name}</p><p className="t-caption text-muted">{[p.blood && `Blood group ${p.blood}`, p.allergies && `Allergies: ${p.allergies}`, p.conditions && `Conditions: ${p.conditions}`].filter(Boolean).join(" · ") || "Nothing added yet"}</p></div>
            ))}
          </div>
        </Card>

        <Card title="National numbers">
          <p className="t-caption -mt-2 text-muted">The device reads out 112 and 108. Tap to call from this phone.</p>
          <div className="divide-y divide-line">
            {EMERGENCY_NUMBERS.map((n) => (
              <a key={n.n} href={`tel:${n.n}`} className="press flex items-center gap-3 py-2.5">
                <span className="t-title flex h-9 min-w-[58px] items-center justify-center rounded-lg bg-red-bg px-2 text-red">{n.n}</span>
                <span className="min-w-0 flex-1"><span className="t-title block">{n.label}</span>{n.note && <span className="t-caption text-muted">{n.note}</span>}</span>
                <Icon name="phone" size={18} className="text-green" />
              </a>
            ))}
          </div>
          <p className="t-caption text-muted">Numbers can change and some differ by state. Please check them against official sources.</p>
        </Card>
        <p className="t-caption px-5 text-muted">MedMate Assistant is not an emergency service and cannot call an ambulance for you. In an emergency call 112.</p>
      </div>

      {edit && (
        <Modal onClose={() => setEdit(null)}>
          <h3 className="t-h3">{a.contacts.some((x) => x.id === edit.id) ? "Edit contact" : "New contact"}</h3>
          <div className="flex w-full flex-col gap-3 text-left">
            <Field label="Name" error={tried && !edit.name.trim() ? "Please add a name" : undefined}><input className={inputCls} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value.slice(0, 40) })} /></Field>
            <Field label="Mobile number" error={tried && !/^[6-9]\d{9}$/.test(edit.phone) ? "Enter a 10-digit Indian mobile number" : undefined}><input className={inputCls} inputMode="numeric" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} placeholder="98450 12345" /></Field>
            <Field label="Relation"><Chips small value={edit.relation} onChange={(v) => setEdit({ ...edit, relation: v })} options={REL.map((r) => [r, r])} /></Field>
          </div>
          <div className="mt-1 flex w-full gap-3">
            {a.contacts.some((x) => x.id === edit.id) && <Btn variant="danger" onClick={() => { setContacts(a.contacts.filter((x) => x.id !== edit.id)); setEdit(null); }}>Delete</Btn>}
            <Btn variant="secondary" block onClick={() => setEdit(null)}>Cancel</Btn>
            <Btn block onClick={save}>Save</Btn>
          </div>
        </Modal>
      )}
    </main>
  );
}

export default function Emergency() {
  return <Guard><EmergencyScreen /></Guard>;
}
