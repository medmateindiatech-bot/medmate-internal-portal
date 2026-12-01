"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui";

/**
 * A stand-in for the MedMate Assistant hardware. It speaks to the same device API the real device will use,
 * so pairing, reminders, Taken/Later, SOS and refill announcements can be tried end to end before any hardware exists.
 */
type Person = { memberId: string; name: string; lang: string; tts: string; voice: string; clipId: string | null };
type Reminder = { key: string; memberId: string; name: string; date: string; time: string; at: number; meds: string[]; done: boolean; say: string; again: string; thanks: string; later: string };
type Ann = { id: string; kind: string; memberId?: string; text: string; lang: string };
type Sync = { serverTime: number; device: { id: string; name: string }; people: Person[]; reminders: Reminder[]; announcements: Ann[]; emergency: { countdown: number; say: Record<string, { sos: string; cancelled: string; tts: string }> }; sos: unknown };
type Mode = "idle" | "speaking" | "listening" | "sos";

const LS = "mm-device-sim";
const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function DeviceSim() {
  const [serial, setSerial] = useState("");
  const [secret, setSecret] = useState("");
  const [token, setToken] = useState("");
  const [code, setCode] = useState("");
  const [data, setData] = useState<Sync | null>(null);
  const [mode, setMode] = useState<Mode>("idle");
  const [caption, setCaption] = useState("");
  const [led, setLed] = useState<"off" | "speak" | "ok" | "amber" | "red">("off");
  const [listen, setListen] = useState(0);
  const [sos, setSos] = useState(0);
  const [fast, setFast] = useState(true);
  const [mute, setMute] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [seen, setSeen] = useState(0);
  const cur = useRef<{ r: Reminder; round: number } | null>(null);
  const handled = useRef<Set<string>>(new Set());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const t = useRef(token); t.current = token;
  const d = useRef(data); d.current = data;
  const fastRef = useRef(fast); fastRef.current = fast;
  const registering = useRef(false);

  const say = useCallback((m: string) => setLog((l) => [new Date().toLocaleTimeString("en-IN") + "  " + m, ...l].slice(0, 40)), []);
  const wait = (min: number) => (fastRef.current ? min * 1000 : min * 60_000);
  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };

  const call = useCallback(async (path: string, body?: unknown) => {
    const res = await fetch(path, body === undefined ? { headers: { Authorization: `Bearer ${t.current}` } } : { ...json(body), headers: { "Content-Type": "application/json", Authorization: `Bearer ${t.current}` } });
    return res.ok ? res.json() : null;
  }, []);
  const send = useCallback((type: string, extra: Record<string, unknown> = {}) => call("/api/device/events", { type, ...extra }), [call]);

  /* ---- speaking: the family's recording first (if there is one), then the words ---- */
  const speak = useCallback(async (text: string, tts: string, clipId?: string | null) => {
    setCaption(text); setMode("speaking"); setLed("speak");
    if (clipId) {
      try {
        const res = await fetch(`/api/voice/${clipId}`, { headers: { Authorization: `Bearer ${t.current}` } });
        if (res.ok) { const url = URL.createObjectURL(await res.blob()); const a = new Audio(url); await new Promise<void>((ok) => { a.onended = () => ok(); a.onerror = () => ok(); a.play().catch(() => ok()); }); }
      } catch {}
    }
    if (typeof speechSynthesis !== "undefined") {
      await new Promise<void>((ok) => { const u = new SpeechSynthesisUtterance(text); u.lang = tts; u.rate = 0.85; u.onend = () => ok(); u.onerror = () => ok(); speechSynthesis.cancel(); speechSynthesis.speak(u); setTimeout(ok, Math.min(20000, 1500 + text.length * 90)); });
    } else await new Promise((ok) => setTimeout(ok, 2500));
  }, []);

  /* ---- one reminder: speak, listen 5 seconds, then Taken / Later / no answer ---- */
  const remind = useCallback(async (r: Reminder, round: number) => {
    const p = d.current?.people.find((x) => x.memberId === r.memberId);
    cur.current = { r, round };
    say(`${round ? "Repeat " + round + ": " : ""}reminding ${r.name} (${r.time})`);
    if (round === 0) send("spoke", { key: r.key });
    await speak(round ? r.again : r.say, p?.tts ?? "en-IN", round ? null : p?.clipId);
    setMode("listening"); setLed("amber"); setListen(5); setCaption("Press the green button when done");
    let n = 5;
    const iv = setInterval(() => { n -= 1; setListen(n); if (n <= 0) clearInterval(iv); }, 1000);
    later(() => {
      if (cur.current?.r.key !== r.key || cur.current.round !== round) return;
      cur.current = null; setMode("idle"); setLed("off"); setCaption(""); say("No answer.");
      send("none", { key: r.key });
      if (round < 2) later(() => remind(r, round + 1), wait(10));
      else say("Two repeats done. The cloud now alerts the family.");
    }, 5200);
  }, [say, send, speak]);

  const taken = useCallback(async () => {
    const c = cur.current; if (!c) return;
    cur.current = null; handled.current.add(c.r.key);
    setLed("ok"); say(`${c.r.name} pressed Taken.`);
    await send("taken", { key: c.r.key });
    await speak(c.r.thanks, d.current?.people.find((x) => x.memberId === c.r.memberId)?.tts ?? "en-IN");
    setMode("idle"); setLed("off"); setCaption(""); refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [say, send, speak]);
  const snooze = useCallback(async () => {
    const c = cur.current; if (!c) return;
    cur.current = null; say(`${c.r.name} pressed Later.`);
    send("later", { key: c.r.key });
    await speak(c.r.later, d.current?.people.find((x) => x.memberId === c.r.memberId)?.tts ?? "en-IN");
    setMode("idle"); setLed("off"); setCaption("");
    later(() => remind(c.r, 0), wait(15));
  }, [say, send, speak, remind]);

  /* ---- the red Help button: a countdown that the green button cancels ---- */
  const helpPress = useCallback(() => {
    if (mode === "sos") return;
    const secs = d.current?.emergency.countdown ?? 10;
    cur.current = null; setMode("sos"); setLed("red"); setSos(secs); setCaption("Help is on the way unless you cancel");
    say(`Help pressed. ${secs} second countdown.`);
    let n = secs;
    const iv = setInterval(async () => {
      n -= 1; setSos(n);
      if (n > 0) return;
      clearInterval(iv); sosTimer.current = null;
      const person = d.current?.people[0];
      await send("sos", { memberId: person?.memberId });
      say("SOS sent to the family.");
      await speak(d.current?.emergency.say[person?.memberId ?? ""]?.sos ?? "Help is being arranged. Please call 112.", person?.tts ?? "en-IN");
      setMode("idle"); setLed("off"); setCaption("Family alerted. Call 112 for an ambulance."); 
    }, 1000);
    sosTimer.current = iv;
  }, [mode, say, send, speak]);
  const sosTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelSos = useCallback(async () => {
    if (!sosTimer.current) return;
    clearInterval(sosTimer.current); sosTimer.current = null;
    say("Help cancelled."); send("sos_cancel");
    const person = d.current?.people[0];
    await speak(d.current?.emergency.say[person?.memberId ?? ""]?.cancelled ?? "Cancelled.", person?.tts ?? "en-IN");
    setMode("idle"); setLed("off"); setCaption("");
  }, [say, send, speak]);

  const green = () => (mode === "sos" ? cancelSos() : mode === "listening" ? taken() : undefined);

  /* ---- sync with the cloud ---- */
  const refresh = useCallback(async () => {
    if (!t.current) return;
    const res = await fetch("/api/device/sync", { headers: { Authorization: `Bearer ${t.current}` } });
    if (res.status === 401 || res.status === 404) { say("This device was removed from the account."); forget(); return; }
    if (res.ok) { setData(await res.json()); setSeen(Date.now()); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [say]);
  const forget = () => { localStorage.removeItem(LS); timers.current.forEach(clearTimeout); location.reload(); };

  useEffect(() => {
    let saved: { serial?: string; secret?: string; token?: string } = {};
    try { saved = JSON.parse(localStorage.getItem(LS) ?? "{}"); } catch {}
    const s = saved.serial || "MMA-" + Math.random().toString(36).slice(2, 8).toUpperCase();
    setSerial(s); setSecret(saved.secret ?? ""); setToken(saved.token ?? "");
    if (!saved.token && !registering.current) {
      registering.current = true;
      (async () => {
        const res = await fetch("/api/device/register", json({ serial: s, model: "MedMate Assistant One (simulator)" }));
        if (!res.ok) return;
        const r = await res.json();
        setCode(r.code); setSecret(r.secret);
        localStorage.setItem(LS, JSON.stringify({ serial: s, secret: r.secret }));
        say(`Showing pairing code ${r.code}`);
      })();
    }
    return () => timers.current.forEach(clearTimeout);
  }, [say]);

  useEffect(() => {
    if (token || !secret || !serial) return;
    const iv = setInterval(async () => {
      const res = await fetch("/api/device/status", json({ serial, secret }));
      if (!res.ok) return;
      const r = await res.json();
      if (r.paired && r.token) {
        localStorage.setItem(LS, JSON.stringify({ serial, secret, token: r.token }));
        setToken(r.token); t.current = r.token; say("Paired with a MedMate account."); refresh();
      } else if (r.expired) {
        const g = await fetch("/api/device/register", json({ serial, model: "MedMate Assistant One (simulator)" }));
        if (g.ok) { const n = await g.json(); setCode(n.code); setSecret(n.secret); localStorage.setItem(LS, JSON.stringify({ serial, secret: n.secret })); say(`New pairing code ${n.code}`); }
      }
    }, 3000);
    return () => clearInterval(iv);
  }, [token, secret, serial, refresh, say]);

  useEffect(() => {
    if (!token) return;
    refresh();
    const iv = setInterval(refresh, 8000);
    return () => clearInterval(iv);
  }, [token, refresh]);

  // Scheduled reminders and announcements.
  useEffect(() => {
    if (!data || mode !== "idle") return;
    const a = data.announcements[0];
    if (a) {
      const p = data.people.find((x) => x.memberId === a.memberId) ?? data.people[0];
      setData({ ...data, announcements: data.announcements.slice(1) });
      say(`Announcement (${a.kind}).`);
      speak(a.text, p?.tts ?? "en-IN").then(() => { setMode("idle"); setLed("off"); setCaption(""); send("ack", { announcementId: a.id }); });
      return;
    }
    const now = Date.now();
    const due = data.reminders.find((r) => !r.done && !handled.current.has(r.key) && r.at <= now && now - r.at < 90 * 60_000);
    if (due) { handled.current.add(due.key); remind(due, 0); }
  }, [data, mode, remind, send, speak, say]);

  const next = data?.reminders.find((r) => !r.done && !handled.current.has(r.key));
  const ring = { off: "#d5ddd8", speak: "#D9A648", ok: "#2F7D52", amber: "#D9A648", red: "#C2392D" }[led];
  const pulse = led === "speak" || led === "amber" || led === "red";

  return (
    <main className="flex flex-1 flex-col items-center gap-5 bg-page px-5 py-8">
      <div className="text-center">
        <p className="t-eyebrow text-green-700">Developer tool</p>
        <h1 className="t-h1">MedMate Assistant <span className="text-green">simulator</span></h1>
        <p className="t-caption mx-auto mt-1 max-w-[320px] text-muted">Behaves like the home device and uses the same device API. Not part of the customer app.</p>
      </div>

      <div className="flex w-full max-w-[320px] flex-col items-center gap-4 rounded-[40px] bg-forest p-6 text-white shadow-sh3">
        <div className={`flex size-40 items-center justify-center rounded-full ${pulse ? "animate-pulse" : ""}`} style={{ boxShadow: `0 0 0 8px ${ring}, 0 0 28px 4px ${ring}66`, background: "#14291d" }}>
          <div className="px-3 text-center">
            {!token ? (
              <>
                <p className="t-micro text-mint-200">Pairing code</p>
                <p className="t-display !text-[30px] tracking-[0.15em] text-gold">{code || "······"}</p>
              </>
            ) : mode === "sos" ? (
              <p className="t-display text-red">{sos}</p>
            ) : mode === "listening" ? (
              <p className="t-display text-gold">{listen}</p>
            ) : (
              <p className="t-title text-mint-200">{token ? (data?.device.name ?? "Connecting…") : ""}</p>
            )}
          </div>
        </div>
        <p className="t-body-s min-h-[54px] text-center text-mint-100">{caption || (token ? (next ? `Next: ${next.name} at ${next.time} · ${next.meds.join(", ")}` : "No reminders coming up") : "Open MedMate → Assistant → Add device and enter this code")}</p>
        <div className="flex w-full gap-3">
          <button type="button" onClick={green} disabled={mode !== "listening" && mode !== "sos"} className="press t-btn h-16 flex-1 rounded-3xl bg-green text-white disabled:opacity-40">{mode === "sos" ? "Cancel" : "Taken"}</button>
          <button type="button" onClick={helpPress} disabled={!token || mode === "sos"} className="press t-btn h-16 flex-1 rounded-3xl bg-red text-white disabled:opacity-40">Help</button>
        </div>
        <button type="button" onClick={snooze} disabled={mode !== "listening"} className="t-btn-s text-gold disabled:opacity-30">Later (remind in 15 min)</button>
        <label className="t-caption flex items-center gap-2 text-mint-200"><input type="checkbox" checked={mute} onChange={(e) => setMute(e.target.checked)} />Mic muted (light on)</label>
      </div>

      {token && (
        <div className="flex w-full max-w-[320px] flex-col gap-2">
          <button type="button" onClick={() => next && remind(next, 0)} disabled={!next || mode !== "idle"} className="press t-btn-s h-11 rounded-xl bg-forest text-white disabled:opacity-40"><Icon name="speaker" size={16} className="mr-1.5 inline" />Speak the next reminder now</button>
          <button type="button" onClick={refresh} className="press t-btn-s h-11 rounded-xl border border-line-2 bg-surface text-green-700">Sync now</button>
          <label className="t-caption flex items-center gap-2 text-ink-2"><input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} />Fast test mode (15 min waits take 15 seconds)</label>
          <p className="t-caption text-muted">{data ? `${data.reminders.length} reminders saved for 7 days · last sync ${Math.max(0, Math.round((Date.now() - seen) / 1000))}s ago` : "Syncing…"}</p>
          <button type="button" onClick={forget} className="t-btn-s self-start text-red">Reset this device</button>
        </div>
      )}

      <div className="w-full max-w-[320px]">
        <p className="t-eyebrow mb-1 text-muted">Device log</p>
        <div className="max-h-48 overflow-auto rounded-xl border border-line bg-surface p-2.5 font-mono text-[11px] leading-4 text-ink-2">{log.length ? log.map((l, i) => <div key={i}>{l}</div>) : "Nothing yet"}</div>
      </div>
    </main>
  );
}
