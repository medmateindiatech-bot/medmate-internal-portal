"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Card, Chips, Field, inputCls } from "@/components/form";
import { BrandHeader, Btn, CheckBox, Guard, Icon, Modal } from "@/components/ui";
import { useAsk } from "@/components/permission";
import { api } from "@/lib/api";
import { LANGS, prefsOf, speech, ttsTag, type Lang, type MemberPrefs, type Voice } from "@/lib/assistant";
import { initials } from "@/lib/family";
import { useApp } from "@/lib/store";

const MAX_SECONDS = 20;

function PersonScreen() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const router = useRouter();
  const ask = useAsk();
  const a = app.assistant;
  const member = id === "self" ? { name: app.profile.name.trim() || "Me" } : app.family.find((m) => m.id === id);
  const prefs = prefsOf(a, id);
  const first = member?.name.split(" ")[0] ?? "";
  const [rec, setRec] = useState<"idle" | "recording" | "ready">("idle");
  const [secs, setSecs] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [del, setDel] = useState(false);
  const mr = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); mr.current?.stream.getTracks().forEach((t) => t.stop()); }, []);
  if (!member) return <main className="flex flex-1 items-center justify-center text-muted">Person not found</main>;

  const set = (patch: Partial<MemberPrefs>) => app.set({ assistant: { ...a, prefs: { ...a.prefs, [id]: { ...prefs, ...patch } } } });
  const devicesOf = a.devices.filter((d) => d.memberIds.includes(id));
  const toggleDevice = (devId: string) => app.set({ assistant: { ...a, devices: a.devices.map((d) => (d.id === devId ? { ...d, memberIds: d.memberIds.includes(id) ? d.memberIds.filter((x) => x !== id) : [...d.memberIds, id] } : d)) } });

  const hear = () => {
    if (typeof speechSynthesis === "undefined") return app.notify("This browser cannot play speech");
    const u = new SpeechSynthesisUtterance(speech("remind", prefs.lang, { name: first, time: "8:00 am", meds: ["Metformin", "Amlodipine"] }));
    u.lang = ttsTag(prefs.lang); u.rate = 0.85; speechSynthesis.cancel(); speechSynthesis.speak(u);
  };
  const test = async () => {
    const r = await api("/api/assistant/test", { body: { memberId: id } });
    app.notify(r.ok ? "Test reminder sent to the device" : r.error);
  };

  const start = async () => {
    if (!(await ask("microphone"))) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m));
      const m = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      m.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      m.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const b = new Blob(chunks, { type: m.mimeType || "audio/webm" });
        setBlob(b); setUrl(URL.createObjectURL(b)); setRec("ready");
      };
      mr.current = m; m.start();
      setRec("recording"); setSecs(0);
      timer.current = setInterval(() => setSecs((s) => { if (s + 1 >= MAX_SECONDS) stop(); return s + 1; }), 1000);
    } catch {
      app.notify("Recording is not available on this device");
    }
  };
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; if (mr.current?.state === "recording") mr.current.stop(); };
  const save = async () => {
    if (!blob || !consent) return;
    setSaving(true);
    const dataUrl = await new Promise<string>((ok) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.readAsDataURL(blob); });
    const r = await api<{ clipId: string }>("/api/voice", { body: { memberId: id, dataUrl, seconds: secs, replace: prefs.clipId } });
    setSaving(false);
    if (!r.ok) return app.notify(r.error);
    set({ voice: "family", clipId: r.data.clipId, clipSeconds: secs });
    setRec("idle"); setBlob(null); setUrl(""); setConsent(false);
    app.notify("Voice message saved. The device will play it before each reminder.");
  };
  const removeClip = async () => {
    if (prefs.clipId) await api(`/api/voice/${prefs.clipId}`, { method: "DELETE", body: {} });
    set({ voice: prefs.voice === "family" ? "female" : prefs.voice, clipId: undefined, clipSeconds: undefined });
    setDel(false); app.notify("Voice message deleted");
  };

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <BrandHeader title="Reminder settings" back="/assistant" overlap>
        <div className="mt-5 flex items-center gap-3.5">
          <span className="t-hero flex size-16 shrink-0 items-center justify-center rounded-full bg-gold text-forest ring-4 ring-white/15">{initials(member.name)[0]}</span>
          <div className="min-w-0"><p className="t-h2 truncate">{member.name}</p><p className="t-body-s text-mint-200">{devicesOf.length ? `On ${devicesOf.map((d) => d.name).join(", ")}` : "Not on a device yet"}</p></div>
        </div>
      </BrandHeader>

      <div className="-mt-14 flex flex-col gap-4">
        <Card title="Language">
          <p className="t-caption -mt-2 text-muted">The device speaks to {first} in this language. Hindi and the South Indian languages are first drafts and will be checked by native speakers before launch.</p>
          <Chips value={prefs.lang} onChange={(v) => set({ lang: v as Lang })} options={LANGS.map((l) => [l.id, `${l.native}`])} />
          <div className="flex items-start gap-3 rounded-xl bg-mint-50 p-3">
            <Icon name="speaker" size={18} className="mt-0.5 shrink-0 text-green-700" />
            <p className="t-body-s min-w-0 flex-1 text-ink-2">{speech("remind", prefs.lang, { name: first, time: "8:00 am", meds: ["Metformin", "Amlodipine"] })}</p>
            <button type="button" onClick={hear} className="t-btn-s shrink-0 text-green">Hear</button>
          </div>
        </Card>

        <Card title="Voice">
          <Chips value={prefs.voice} onChange={(v) => { if (v === "family" && !prefs.clipId) return app.notify("Record a message first"); set({ voice: v as Voice }); }} options={[["female", "MedMate voice (female)"], ["male", "MedMate voice (male)"], ["family", "Family voice"]]} />
          <p className="t-caption text-muted">A family voice message plays first, then the reminder. It is the voice {first} knows best.</p>

          {prefs.clipId && rec === "idle" && (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-mint-200 bg-mint-50 p-3">
              <p className="t-title flex items-center gap-1.5"><Icon name="check" size={16} className="text-green" />Message saved · {prefs.clipSeconds ?? 0}s</p>
              <audio controls src={`/api/voice/${prefs.clipId}`} className="h-10 w-full" />
              <div className="flex gap-2"><Btn variant="secondary" size={36} onClick={start}>Record again</Btn><Btn variant="danger" size={36} onClick={() => setDel(true)}>Delete</Btn></div>
            </div>
          )}

          {!prefs.clipId && rec === "idle" && (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-dashed border-green/50 p-3.5">
              <p className="t-title">Record a message for {first}</p>
              <p className="t-caption text-muted">For example: “Amma, time for your tablets. Please press the green button after.” Up to {MAX_SECONDS} seconds.</p>
              <Btn icon="mic" onClick={start}>Start recording</Btn>
            </div>
          )}

          {rec === "recording" && (
            <div className="flex flex-col items-center gap-3 rounded-2xl bg-forest p-4 text-white">
              <span className="flex size-14 animate-pulse items-center justify-center rounded-full bg-red"><Icon name="mic" size={26} /></span>
              <p className="t-h2">0:{String(secs).padStart(2, "0")} <span className="t-caption text-mint-200">of 0:{MAX_SECONDS}</span></p>
              <Btn variant="gold" icon="stop" onClick={stop}>Stop</Btn>
            </div>
          )}

          {rec === "ready" && (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-mint-200 bg-mint-50 p-3">
              <audio controls src={url} className="h-10 w-full" />
              <CheckBox on={consent} onChange={setConsent}>The person speaking agrees that MedMate keeps this recording and plays it on {first}’s device. It can be deleted any time.</CheckBox>
              <div className="flex gap-2"><Btn block disabled={!consent || saving} onClick={save}>{saving ? "Saving…" : "Save message"}</Btn><Btn variant="secondary" onClick={() => { setRec("idle"); setBlob(null); setUrl(""); }}>Discard</Btn></div>
            </div>
          )}
        </Card>

        <Card title="If a dose is missed">
          <p className="t-caption -mt-2 text-muted">The device repeats twice. Then the family is told, step by step. Minutes after the dose time.</p>
          <Field label="App alert to the family"><Chips small value={String(prefs.appAfter)} onChange={(v) => set({ appAfter: Number(v) })} options={[15, 30, 45, 60].map((n) => [String(n), `${n} min`])} /></Field>
          <Field label="WhatsApp or SMS to emergency contacts"><Chips small value={String(prefs.textAfter)} onChange={(v) => set({ textAfter: Number(v) })} options={[30, 45, 60, 90].map((n) => [String(n), `${n} min`])} /></Field>
          <Field label="Phone call to the first contact"><Chips small value={String(prefs.callAfter)} onChange={(v) => set({ callAfter: Number(v) })} options={[45, 60, 90, 120].map((n) => [String(n), `${n} min`])} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="No calls from"><input type="time" className={inputCls} value={prefs.quietFrom} onChange={(e) => set({ quietFrom: e.target.value })} /></Field>
            <Field label="Until"><input type="time" className={inputCls} value={prefs.quietTo} onChange={(e) => set({ quietTo: e.target.value })} /></Field>
          </div>
          {a.contacts.length === 0 && <p className="t-caption flex items-start gap-1.5 rounded-xl bg-gold-50 p-3 text-gold-ink"><Icon name="info" size={14} className="mt-px shrink-0" />No emergency contacts yet, so texts and calls have nobody to go to. <button type="button" className="font-bold underline" onClick={() => router.push("/assistant/emergency")}>Add contacts</button></p>}
        </Card>

        {a.devices.length > 0 && (
          <Card title="Which device">
            <Chips multi value={devicesOf.map((d) => d.id)} onChange={toggleDevice} options={a.devices.map((d) => [d.id, d.name])} />
            {devicesOf.length > 0 && <Btn variant="soft" icon="speaker" onClick={test}>Send a test reminder</Btn>}
          </Card>
        )}
      </div>
      {del && (
        <Modal onClose={() => setDel(false)}>
          <span className="flex size-14 items-center justify-center rounded-full bg-red-bg text-red"><Icon name="trash" size={26} /></span>
          <h3 className="t-h3">Delete this message?</h3>
          <p className="t-body-s text-center text-muted">The device goes back to the MedMate voice.</p>
          <div className="mt-1 flex w-full gap-3"><Btn variant="secondary" block onClick={() => setDel(false)}>Keep</Btn><Btn variant="danger" block onClick={removeClip}>Delete</Btn></div>
        </Modal>
      )}
    </main>
  );
}

export default function Person() {
  return <Guard><PersonScreen /></Guard>;
}
