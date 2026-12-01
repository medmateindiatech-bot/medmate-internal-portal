"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BrandHeader, Btn, Guard, Icon, IconTile, Modal } from "@/components/ui";
import { api } from "@/lib/api";
import { LANGS, prefsOf } from "@/lib/assistant";
import { dateKey, dosesOn, initials } from "@/lib/family";
import { useAssistantStatus } from "@/lib/useAssistant";
import { useApp } from "@/lib/store";

const ago = (ms: number | null) => {
  if (!ms) return "never";
  const s = Math.round((Date.now() - ms) / 1000);
  return s < 90 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
};

function AssistantScreen() {
  const app = useApp();
  const router = useRouter();
  const { status, reload } = useAssistantStatus();
  const [unpair, setUnpair] = useState<string | null>(null);
  const a = app.assistant;
  const people = [{ id: "self", name: app.profile.name.trim() || "Me" }, ...app.family.map((m) => ({ id: m.id, name: m.name }))];
  const covered = new Set(a.devices.flatMap((d) => d.memberIds));
  const today = dateKey();
  const doses = [...covered].flatMap((id) => dosesOn(app.meds, id, today));
  const taken = doses.filter((d) => app.medLog[d.key] === "taken").length;

  const approve = async (id: string, medId: string, productId?: string) => {
    await api("/api/assistant/refill", { body: { id, action: "approve" } });
    if (productId) { app.add(productId); app.notify("Refill added to your basket"); router.push("/cart"); }
    else { app.notify("Search for the medicine to refill it"); router.push("/search"); }
    void reload();
  };
  const dismiss = async (id: string) => { await api("/api/assistant/refill", { body: { id, action: "dismiss" } }); void reload(); };
  const unpairNow = async () => {
    if (!unpair) return;
    const r = await api(`/api/devices/${unpair}`, { method: "DELETE", body: {} });
    setUnpair(null);
    if (r.ok) { await app.reload(); app.notify("Device removed"); } else app.notify(r.error);
  };
  const test = async (memberId: string) => {
    const r = await api("/api/assistant/test", { body: { memberId } });
    app.notify(r.ok ? "Test reminder sent. The device will say it within a few seconds." : r.error);
  };

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <BrandHeader title="MedMate Assistant" back="/account" overlap>
        <p className="t-hero mt-5">Reminders at home, <span className="text-gold">in their own voice</span></p>
        <p className="t-body-s mt-1 text-mint-200">A small device that speaks to each person by name, hears “taken”, and tells you when something is missed or running out.</p>
      </BrandHeader>

      <div className="-mt-14 flex flex-col gap-4 px-4">
        {status?.sos && (
          <div className="anim-rise flex flex-col gap-2 rounded-2xl bg-red p-4 text-white shadow-sh3">
            <p className="t-eyebrow">SOS · {ago(status.sos.at)}</p>
            <p className="t-h3">The Help button was pressed</p>
            <p className="t-body-s">Your emergency contacts have been alerted. Call them now, and call 112 if needed.</p>
            <div className="flex gap-2">
              <a href="tel:112" className="press t-btn flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white text-red"><Icon name="phone" size={16} />Call 112</a>
              <button type="button" onClick={async () => { await api("/api/assistant/sos", { body: {} }); void reload(); }} className="press t-btn h-11 flex-1 rounded-xl border border-white/50">Mark as handled</button>
            </div>
          </div>
        )}

        {a.devices.length === 0 ? (
          <section className="flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-sh2">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-forest text-gold"><Icon name="speaker" size={26} /></span>
            <h2 className="t-h2">Set up your home device</h2>
            <ol className="flex flex-col gap-2 text-ink-2">
              {["Plug in the MedMate Assistant. It shows a 6-digit code.", "Enter the code here and choose who it is for.", "It reads out their medicine times, in their language, and tells you when a dose is missed."].map((t, i) => (
                <li key={t} className="t-body-s flex gap-2.5"><span className="t-micro flex size-5 shrink-0 items-center justify-center rounded-full bg-forest text-gold">{i + 1}</span>{t}</li>
              ))}
            </ol>
            <Btn size={52} block icon="plus" onClick={() => router.push("/assistant/pair")}>Add device</Btn>
            <a href="/device-sim" target="_blank" rel="noreferrer" className="t-caption self-center text-muted underline">No device yet? Open the device simulator</a>
          </section>
        ) : (
          <>
            <section className="flex flex-col gap-2.5">
              {a.devices.map((d) => {
                const st = status?.devices.find((x) => x.id === d.id);
                return (
                  <div key={d.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3.5 shadow-sh2">
                    <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-forest text-gold"><Icon name="speaker" size={24} /><span className={`absolute -right-0.5 -top-0.5 size-3.5 rounded-full border-2 border-surface ${st?.online ? "bg-green" : "bg-faint"}`} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="t-title truncate">{d.name}</p>
                      <p className="t-caption text-muted">{d.room ? d.room + " · " : ""}{st?.online ? "Online" : st?.lastSeen ? `Offline · seen ${ago(st.lastSeen)}` : "Waiting for first contact"}</p>
                    </div>
                    <button type="button" onClick={() => setUnpair(d.id)} className="t-btn-s text-red">Remove</button>
                  </div>
                );
              })}
              <Btn variant="soft" block icon="plus" onClick={() => router.push("/assistant/pair")} disabled={a.devices.length >= 5}>Add another device</Btn>
            </section>

            <section className="flex items-center gap-4 rounded-2xl border border-mint-200 bg-surface p-4">
              <span className="flex size-[60px] shrink-0 items-center justify-center rounded-full" style={{ background: `conic-gradient(var(--color-green) ${doses.length ? (taken / doses.length) * 100 : 0}%, var(--color-mint-200) 0)` }}>
                <span className="t-title flex size-[46px] items-center justify-center rounded-full bg-surface">{taken}/{doses.length}</span>
              </span>
              <div className="min-w-0 flex-1"><p className="t-title">Doses taken today</p><p className="t-caption text-muted">{doses.length ? "Across everyone with a device" : "No doses scheduled today"}</p></div>
              <Link href="/schedule" className="t-btn-s text-green">Schedule</Link>
            </section>
          </>
        )}

        {status && status.refills.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="t-h3">Refills <span className="text-green">to approve</span></h2>
            {status.refills.map((r) => (
              <div key={r.id} className="flex flex-col gap-2.5 rounded-2xl border border-gold-100 bg-gold-50 p-3.5">
                <div className="flex items-center gap-3">
                  <IconTile name="refill" tone="white" />
                  <div className="min-w-0 flex-1"><p className="t-title truncate">{r.medName}</p><p className="t-caption text-ink-2">Lasts about {r.daysLeft} more day{r.daysLeft === 1 ? "" : "s"}. The device has told them.</p></div>
                </div>
                <div className="flex gap-2"><Btn variant="forest" block size={48} onClick={() => approve(r.id, r.medId, r.productId)}>Approve and order</Btn><Btn variant="secondary" size={48} onClick={() => dismiss(r.id)}>Not now</Btn></div>
              </div>
            ))}
          </section>
        )}

        {a.devices.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="t-h3">Who it <span className="text-green">speaks to</span></h2>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-mint-200 bg-surface">
              {people.map((p) => {
                const on = covered.has(p.id);
                const pr = prefsOf(a, p.id);
                return (
                  <Link key={p.id} href={`/assistant/person/${p.id}`} className="press flex items-center gap-3 px-3.5 py-3">
                    <span className={`t-title flex size-10 shrink-0 items-center justify-center rounded-full ${on ? "bg-forest text-gold" : "bg-surface-3 text-muted"}`}>{initials(p.name)[0]}</span>
                    <span className="min-w-0 flex-1"><span className="t-title block truncate">{p.name}</span><span className="t-caption block text-muted">{on ? `${LANGS.find((l) => l.id === pr.lang)?.label} · ${pr.voice === "family" ? "family voice" : "MedMate voice"}` : "No device yet"}</span></span>
                    {on && <button type="button" onClick={(e) => { e.preventDefault(); void test(p.id); }} className="t-btn-s rounded-lg bg-mint-100 px-2.5 py-1.5 text-green-700">Test</button>}
                    <Icon name="chev-r" size={18} className="text-faint" />
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-2">
          <Link href="/assistant/emergency" className="press flex items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-3.5"><IconTile name="alert" tone="red" /><span className="flex-1"><span className="t-title block">Emergency</span><span className="t-caption text-muted">{a.contacts.length ? `${a.contacts.length} contact${a.contacts.length === 1 ? "" : "s"} · national numbers` : "Add who to alert when Help is pressed"}</span></span><Icon name="chev-r" size={18} className="text-faint" /></Link>
          <Link href="/assistant/activity" className="press flex items-center gap-3 rounded-2xl border border-mint-200 bg-surface p-3.5"><IconTile name="clock" /><span className="flex-1"><span className="t-title block">Activity</span><span className="t-caption block truncate text-muted">{status?.events[0]?.text ?? "Reminders, answers and alerts show here"}</span></span><Icon name="chev-r" size={18} className="text-faint" /></Link>
        </section>
        <p className="t-caption px-1 text-muted">MedMate Assistant is not an emergency service. In an emergency call 112.</p>
      </div>

      {unpair && (
        <Modal onClose={() => setUnpair(null)}>
          <span className="flex size-14 items-center justify-center rounded-full bg-red-bg text-red"><Icon name="trash" size={26} /></span>
          <h3 className="t-h3">Remove this device?</h3>
          <p className="t-body-s text-center text-muted">It stops reminding at once and loses access to the account. You can pair it again with a new code.</p>
          <div className="mt-1 flex w-full gap-3"><Btn variant="secondary" block onClick={() => setUnpair(null)}>Keep</Btn><Btn variant="danger" block onClick={unpairNow}>Remove</Btn></div>
        </Modal>
      )}
    </main>
  );
}

export default function Assistant() {
  return <Guard><AssistantScreen /></Guard>;
}
