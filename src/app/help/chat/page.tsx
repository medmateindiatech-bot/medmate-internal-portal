"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Guard, Icon } from "@/components/ui";
import { useApp } from "@/lib/store";

type Msg = { id: string; at: number; from: "customer" | "staff" | "auto"; by?: string; text: string; orderId?: string };
const time = (t: number) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** Chat with MedMate support. Messages go to the support team's inbox; replies show here (checked every few seconds). */
export default function SupportChat() {
  return <Guard needAddress={false}><ChatView /></Guard>;
}

function ChatView() {
  const router = useRouter();
  const { orders } = useApp();
  const recent = [...orders].sort((a, b) => b.at - a.at).slice(0, 5);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [orderId, setOrderId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const load = useCallback(() => fetch("/api/support/chat", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d: { msgs: Msg[]; status: string | null } | null) => { if (d) { setMsgs(d.msgs); setStatus(d.status); } }).catch(() => {}), []);
  useEffect(() => { void load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  const send = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/support/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, orderId: orderId || undefined }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r?.ok) { setErr(d?.error ?? "No connection. Try again."); return; }
    setText(""); void load();
  };
  return (
    <main className="flex min-h-dvh flex-1 flex-col bg-page">
      <header className="brand-zone flex items-center gap-3 rounded-b-3xl px-4 pb-4 pt-4 text-white">
        <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={() => router.back()}><Icon name="chev-l" size={20} /></button>
        <div className="flex-1"><h1 className="t-h3">Chat with MedMate</h1><p className="t-caption text-mint-200">{status === "waiting" ? "We've got your message. Someone will reply soon." : status === "answered" ? "Our team replied" : "We usually reply within a few minutes"}</p></div>
      </header>
      <section className="flex flex-1 flex-col gap-2 overflow-y-auto px-4 py-4" aria-live="polite">
        {msgs.length === 0 && <p className="t-body-s rounded-2xl border border-mint-200 bg-surface p-4 text-ink-2">Tell us what you need help with: an order, a refund, a prescription or anything else. A person from MedMate will reply here.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`flex ${m.from === "customer" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 ${m.from === "customer" ? "bg-forest text-white" : m.from === "auto" ? "border border-mint-200 bg-mint-50 text-ink-2" : "bg-surface text-ink shadow-sh1"}`}>
              <p className="t-body-s whitespace-pre-wrap">{m.text}</p>
              <p className={`t-micro mt-1 ${m.from === "customer" ? "text-mint-200" : "text-muted"}`}>{m.from === "staff" ? `${m.by} · MedMate` : m.from === "auto" ? "MedMate" : "You"} · {time(m.at)}{m.orderId ? ` · #${m.orderId}` : ""}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </section>
      <form className="sticky bottom-0 flex flex-col gap-2 border-t border-line bg-surface px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) void send(); }}>
        {recent.length > 0 && <label className="t-caption flex items-center gap-2 text-ink-2">About
          <select value={orderId} onChange={(e) => setOrderId(e.target.value)} className="h-9 rounded-lg border border-line-2 bg-surface px-2 text-sm"><option value="">No particular order</option>{recent.map((o) => <option key={o.id} value={o.id}>#{o.id}</option>)}</select></label>}
        {err && <p className="t-caption font-bold text-red" role="alert">{err}</p>}
        <div className="flex items-end gap-2">
          <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 1000))} rows={2} placeholder="Type your message" aria-label="Message" className="t-body min-h-12 flex-1 resize-none rounded-xl border border-line-2 bg-surface px-3 py-2 outline-none focus:border-green" />
          <button type="submit" disabled={!text.trim() || busy} aria-label="Send" className="press flex size-12 items-center justify-center rounded-full bg-forest text-gold disabled:opacity-40"><Icon name="chev-r" size={22} /></button>
        </div>
        <p className="t-micro text-muted">For a medical emergency call 112. Don't share card numbers or PINs here.</p>
      </form>
    </main>
  );
}
