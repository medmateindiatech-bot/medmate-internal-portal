"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Chips, Field, inputCls } from "@/components/form";
import { ActionBar, BrandHeader, Btn, CheckBox, Guard, Icon } from "@/components/ui";
import { api } from "@/lib/api";
import { useApp } from "@/lib/store";

const ROOMS = ["Bedroom", "Living room", "Dining room", "Other"];

function PairScreen() {
  const app = useApp();
  const router = useRouter();
  const people: [string, string][] = [["self", app.profile.name.trim().split(" ")[0] || "Me"], ...app.family.map((m): [string, string] => [m.id, m.name.split(" ")[0]])];
  const [code, setCode] = useState("");
  const [room, setRoom] = useState("Bedroom");
  const [name, setName] = useState("");
  const [who, setWho] = useState<string[]>(app.family[0] ? [app.family[0].id] : ["self"]);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [tried, setTried] = useState(false);
  const toggle = (v: string) => setWho((x) => (x.includes(v) ? x.filter((i) => i !== v) : [...x, v]));

  const go = async () => {
    setTried(true); setErr("");
    if (code.length !== 6 || who.length === 0 || !agreed) return;
    setBusy(true);
    const r = await api<{ device: { id: string } }>("/api/devices/claim", { body: { code, name: name.trim() || `${room === "Other" ? "MedMate Assistant" : room + " Assistant"}`, room, memberIds: who } });
    if (!r.ok) { setBusy(false); return setErr(r.error); }
    await app.reload();
    setBusy(false);
    app.notify("Device connected. Choose each person’s language next.");
    router.replace(who[0] ? `/assistant/person/${who[0]}` : "/assistant");
  };

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-6">
      <BrandHeader title="Add device" back="/assistant" overlap>
        <p className="t-hero mt-5">Enter the code <span className="text-gold">on the device</span></p>
        <p className="t-body-s mt-1 text-mint-200">Plug the MedMate Assistant in. Its screen shows 6 digits.</p>
      </BrandHeader>
      <div className="-mt-14 flex flex-col gap-4">
        <Card>
          <Field label="Pairing code" error={tried && code.length !== 6 ? "Enter all 6 digits" : undefined}>
            <input className={`${inputCls} t-display !text-[28px] h-16 text-center tracking-[0.3em]`} inputMode="numeric" autoComplete="off" value={code} onChange={(e) => { setErr(""); setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); }} placeholder="······" />
          </Field>
          <Field label="Which room is it in?"><Chips value={room} onChange={setRoom} options={ROOMS.map((r) => [r, r])} /></Field>
          <Field label="Name (optional)"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value.slice(0, 30))} placeholder="For example Amma’s room" /></Field>
        </Card>
        <Card title="Who is it for?">
          <p className="t-caption -mt-2 text-muted">It speaks to each person by name. You can change this later.</p>
          <Chips multi value={who} onChange={toggle} options={people} />
          {tried && who.length === 0 && <span className="t-caption text-red">Choose at least one person</span>}
        </Card>
        <Card title="Their agreement">
          <p className="t-body-s text-ink-2">The people who will hear this device should know it is there. When it first starts it reads this aloud in their language: “This is MedMate Assistant. It will remind you about your medicines and tell your family if a dose is missed. You can ask for it to stop at any time.”</p>
          <CheckBox on={agreed} onChange={setAgreed}>The people it is for have agreed to this.</CheckBox>
          {tried && !agreed && <span className="t-caption text-red">Please confirm</span>}
        </Card>
        {err && <p className="t-caption mx-4 flex items-start gap-2 rounded-xl bg-red-bg p-3 font-bold text-red"><Icon name="info" size={16} className="mt-px shrink-0" />{err}</p>}
      </div>
      <ActionBar><Btn size={52} block chevron disabled={busy} onClick={go}>{busy ? "Connecting…" : "Connect device"}</Btn></ActionBar>
    </main>
  );
}

export default function Pair() {
  return <Guard><PairScreen /></Guard>;
}
