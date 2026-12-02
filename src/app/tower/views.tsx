"use client";

import { useEffect, useMemo, useState } from "react";
import { ago, Button, Chip, clock, FIX, LEVEL, post, promise, SPEED, type LogLine, type Prob, type Snap, type TowerOrder } from "./kit";

type Open = (id: string) => void;
type Done = (msg: string) => void;

// ------------------------------------------------------------------ S1 · Exceptions queue
type QFilter = "all" | "unclaimed" | "mine" | "red";
export function Queue({ snap, open, onDone, goTab }: { snap: Snap; open: Open; onDone: Done; goTab?: (t: "pharmacies" | "riders") => void }) {
  const [f, setF] = useState<QFilter>("all");
  const [showGrey, setShowGrey] = useState(false);
  const byId = useMemo(() => new Map(snap.orders.map((o) => [o.id, o])), [snap.orders]);
  const list = snap.problems.filter((p) => {
    const c = snap.claims[p.id];
    if (!showGrey && p.level === "grey") return false;
    if (f === "unclaimed") return !c;
    if (f === "mine") return c?.by === snap.me.id;
    if (f === "red") return p.level === "red";
    return true;
  });
  const grey = snap.problems.filter((p) => p.level === "grey").length;
  const claim = async (p: Prob) => { const r = await post({ action: "claim", problemId: p.id }); onDone(r.ok ? "Claimed" : r.error ?? "Could not claim"); };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "unclaimed", "mine", "red"] as QFilter[]).map((k) => (
          <button key={k} type="button" onClick={() => setF(k)} className={`h-8 rounded-full px-3 text-[13px] font-semibold ${f === k ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2"}`}>{{ all: "All", unclaimed: "Unclaimed", mine: "Mine", red: "Urgent only" }[k]}</button>
        ))}
        <label className="t-caption ml-auto flex items-center gap-2 text-ink-2"><input type="checkbox" checked={showGrey} onChange={(e) => setShowGrey(e.target.checked)} /> Show {grey} being watched</label>
      </div>
      {list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-2 bg-surface px-6 py-14 text-center">
          <p className="t-h3">Nothing needs a person right now</p>
          <p className="t-caption mt-1 text-muted">{snap.stats.live} live orders are moving on their own. New problems appear here with a sound.</p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
          {list.map((p) => {
            const o = byId.get(p.orderId);
            const c = snap.claims[p.id];
            return (
              <li key={p.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0 hover:bg-mint-50/50">
                <span className={`size-2.5 shrink-0 rounded-full ${LEVEL[p.level].dot}`} title={LEVEL[p.level].label} />
                <button type="button" onClick={() => (p.target ? goTab?.(p.target.kind === "store" ? "pharmacies" : "riders") : open(p.orderId))} className="min-w-0 flex-1 text-left">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="t-title">{p.title}</span>
                    <Chip tone={p.level === "red" ? "red" : p.level === "amber" ? "amber" : "plain"}>{p.code}</Chip>
                  </div>
                  {p.target ? <p className="t-caption mt-0.5 text-muted">{p.target.kind === "store" ? "Pharmacy" : "Rider"}</p> : <p className="t-caption mt-0.5 text-muted">#{p.orderId} · {o?.phName ?? ""} → {o?.address?.label ?? "customer"}{o ? ` · ${SPEED[o.speed] ?? o.speed}` : ""}{o?.lines.some((l) => l.rx) ? " · Rx" : ""}{o?.pay === "cod" ? " · cash" : ""}</p>}
                  <p className="t-caption text-ink-2">Try: {FIX[p.rule]}</p>
                </button>
                <span className="t-caption w-20 shrink-0 text-right text-muted">{ago(snap.now - p.since)}</span>
                <div className="flex w-40 shrink-0 justify-end gap-2">
                  {c ? <span className="t-caption self-center text-right font-semibold text-ink-2">{c.by === snap.me.id ? "You" : c.name}</span>
                    : snap.me.canAct && <Button small tone="secondary" onClick={() => claim(p)}>Claim</Button>}
                  <Button small onClick={() => (p.target ? goTab?.(p.target.kind === "store" ? "pharmacies" : "riders") : open(p.orderId))}>Open</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ S2 · Live board
const COLS: { key: string; title: string; test: (o: TowerOrder) => boolean }[] = [
  { key: "confirm", title: "Waiting for pharmacy", test: (o) => o.stage === 0 && !o.issue && !o.rxPending },
  { key: "customer", title: "Waiting for customer", test: (o) => o.stage === 0 && !!o.issue },
  { key: "rx", title: "Rx check", test: (o) => o.stage === 0 && !o.issue && o.rxPending },
  { key: "packing", title: "Packing, no rider", test: (o) => o.stage === 1 && !o.rider && !o.parcels.some((p) => p.rider) },
  { key: "pickup", title: "Rider on the way to store", test: (o) => o.stage === 1 && (!!o.rider || o.parcels.some((p) => p.rider)) },
  { key: "out", title: "Out for delivery", test: (o) => o.stage === 2 },
  { key: "done", title: "Delivered today", test: (o) => o.stage === 3 },
];
export function Board({ snap, open }: { snap: Snap; open: Open }) {
  const live = snap.orders.filter((o) => o.status !== "cancelled");
  const worst = (id: string) => snap.problems.find((p) => p.orderId === id && p.level !== "grey")?.level;
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {COLS.map((c) => {
        const list = live.filter(c.test);
        return (
          <section key={c.key} className="flex min-w-[190px] flex-1 flex-col rounded-2xl bg-surface-2 p-2">
            <h3 className="t-caption flex items-center justify-between px-1.5 py-1 font-bold text-ink-2">{c.title}<span className="rounded-full bg-surface px-2 text-ink">{list.length}</span></h3>
            <div className="flex flex-col gap-2">
              {list.map((o) => {
                const p = promise(o, snap.now), lv = worst(o.id);
                const since = o.stageAt[o.stage] ?? o.at;
                return (
                  <button key={o.id} type="button" onClick={() => open(o.id)} className={`rounded-xl border bg-surface p-2.5 text-left shadow-sh1 hover:border-green ${lv === "red" ? "border-red" : lv === "amber" ? "border-gold" : "border-line"}`}>
                    <div className="flex items-center gap-1.5"><span className="t-title flex-1">#{o.id}</span>{o.lines.some((l) => l.rx) && <Chip tone="red">Rx</Chip>}{o.speed === "express" && <Chip tone="amber">Express</Chip>}</div>
                    <p className="t-caption truncate text-muted">{o.phName} → {o.address?.label ?? "customer"}</p>
                    <p className="t-caption text-ink-2">{c.key === "done" ? `Delivered ${clock(o.stageAt[3] ?? o.at)}` : `${ago(snap.now - since)} in this stage`}{o.parcels.length ? ` · ${o.parcels.filter((x) => !x.cancelled).length} parcels` : ""}</p>
                    {c.key !== "done" && (
                      <div className="mt-1.5">
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className={`h-full ${p.late ? "bg-red" : p.pct > 80 ? "bg-gold" : "bg-green"}`} style={{ width: `${o.deadline ? p.pct : 0}%` }} /></div>
                        <p className={`t-micro mt-0.5 ${p.late ? "font-bold text-red" : "text-muted"}`}>{p.label}</p>
                      </div>
                    )}
                  </button>
                );
              })}
              {list.length === 0 && <p className="t-caption px-1.5 py-3 text-center text-muted">None</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ S5 · Pharmacies now
export function Pharmacies({ snap, onDone }: { snap: Snap; onDone: Done }) {
  const rows = snap.pharmacies.map((ph) => {
    const mine = snap.orders.filter((o) => o.phId === ph.id || o.via.some((v) => v.id === ph.id));
    const waiting = mine.filter((o) => o.status !== "cancelled" && o.stage === 0 && !o.rxPending && !o.issue);
    const packing = mine.filter((o) => o.status !== "cancelled" && o.stage === 1);
    const confirmed = mine.filter((o) => o.stageAt[1]);
    const avg = confirmed.length ? confirmed.reduce((s, o) => s + ((o.stageAt[1] ?? o.at) - o.at), 0) / confirmed.length : null;
    const problems = snap.problems.filter((p) => p.rule === "confirm" && waiting.some((o) => o.id === p.orderId)).length;
    return { ph, waiting: waiting.length, packing: packing.length, today: mine.length, avg, problems, closed: !!snap.closed[ph.id] };
  });
  const toggle = async (id: string, closed: boolean) => { const r = await post({ action: "close_store", phId: id, closed }); onDone(r.ok ? (closed ? "Marked closed for today" : "Reopened") : r.error ?? "Could not save"); };
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="bg-surface-2 text-left text-ink-2"><tr>{["Pharmacy", "Status", "Waiting to confirm", "Packing", "Open or today", "Avg time to confirm", "Not confirming now", ""].map((h) => <th key={h} className="t-caption px-3 py-2 font-bold">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.ph.id} className="border-t border-line">
              <td className="px-3 py-2.5"><p className="font-semibold">{r.ph.name}</p><p className="t-caption text-muted">{r.ph.area}</p></td>
              <td className="px-3">{r.closed ? <Chip tone="red">Closed today</Chip> : r.ph.open ? <Chip tone="green">Open</Chip> : <Chip>Closed</Chip>}<p className="t-micro mt-0.5 text-muted">{r.ph.hours}</p></td>
              <td className="px-3">{r.waiting}</td>
              <td className="px-3">{r.packing}</td>
              <td className="px-3">{r.today}</td>
              <td className="px-3">{r.avg === null ? "–" : ago(r.avg)}</td>
              <td className="px-3">{r.problems ? <Chip tone="amber">{r.problems}</Chip> : "0"}</td>
              <td className="px-3 text-right">{snap.me.canLead && <Button small tone={r.closed ? "secondary" : "ghost"} onClick={() => toggle(r.ph.id, !r.closed)}>{r.closed ? "Reopen" : "Mark closed today"}</Button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="t-caption border-t border-line px-3 py-2 text-muted">"Mark closed today" is recorded for the team and Partner Success. Until the pharmacy dashboard is live it does not stop the customer app from offering the store.</p>
    </div>
  );
}

// ------------------------------------------------------------------ S6 · Riders now
// ------------------------------------------------------------------ S7 · Shift handover
export function Handover({ snap, onDone }: { snap: Snap; onDone: Done }) {
  const [text, setText] = useState("");
  const open = snap.problems.filter((p) => p.level !== "grey");
  const byWho = open.reduce<Record<string, number>>((m, p) => { const k = snap.claims[p.id]?.name ?? "Unclaimed"; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const save = async () => { const r = await post({ action: "handover", text, open: open.length }); if (r.ok) setText(""); onDone(r.ok ? "Handover saved" : r.error ?? "Could not save"); };
  const ack = async (key: string) => { const r = await post({ action: "handover_ack", key }); onDone(r.ok ? "Handover acknowledged" : r.error ?? "Could not save"); };
  const s = snap.stats;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <h3 className="t-h3">This shift so far</h3>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          {[["Delivered today", s.deliveredToday], ["On time", s.onTimePct === null ? "–" : `${s.onTimePct}%`], ["Cancelled today", s.cancelledToday], ["Live orders", s.live], ["Open problems", open.length], ["Orders needing a person", `${s.needsPerson}%`]].map(([k, v]) => (
            <div key={String(k)} className="rounded-lg bg-surface-2 px-3 py-2"><dt className="t-caption text-muted">{k}</dt><dd className="t-h3">{v}</dd></div>
          ))}
        </dl>
        <p className="t-caption text-ink-2">Open problems by person: {Object.entries(byWho).map(([k, v]) => `${k} ${v}`).join(" · ") || "none"}</p>
        {snap.me.canLead ? (
          <>
            <textarea rows={6} className="w-full rounded-lg border border-line-2 bg-surface px-3 py-2 text-sm outline-none focus:border-green" placeholder="What the next shift must know: open problems, pharmacies acting up, riders short, incidents (accident, theft, abuse, cold-chain)…" value={text} onChange={(e) => setText(e.target.value)} />
            <Button disabled={!text.trim()} onClick={save}>Save handover</Button>
          </>
        ) : <p className="t-caption text-muted">The shift lead writes the handover.</p>}
      </section>
      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <h3 className="t-h3">Recent handovers</h3>
        {snap.handovers.length === 0 && <p className="t-caption text-muted">None yet.</p>}
        {snap.handovers.map((h) => (
          <article key={h.key} className="rounded-xl border border-line p-3">
            <p className="t-caption text-muted">{new Date(h.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {h.name} · {h.open} open problems</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">{h.text}</p>
            <div className="mt-2">{h.ackBy ? <Chip tone="green">Acknowledged by {h.ackBy} at {clock(h.ackAt ?? h.at)}</Chip> : snap.me.canLead && h.by !== snap.me.id ? <Button small tone="secondary" onClick={() => ack(h.key)}>I've read this</Button> : <Chip tone="amber">Waiting for the next lead</Chip>}</div>
          </article>
        ))}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ Activity log
export function Activity({ open }: { open: Open }) {
  const [items, setItems] = useState<LogLine[] | null>(null);
  useEffect(() => {
    const load = () => fetch("/api/tower/activity", { cache: "no-store" }).then((r) => r.json()).then((d: { items?: LogLine[] }) => setItems(d.items ?? [])).catch(() => {});
    void load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);
  if (!items) return <p className="t-caption text-muted">Loading…</p>;
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="bg-surface-2 text-left text-ink-2"><tr>{["Time", "Who", "Action", "Order", "Detail"].map((h) => <th key={h} className="t-caption px-3 py-2 font-bold">{h}</th>)}</tr></thead>
        <tbody>
          {items.map((l, i) => (
            <tr key={i} className="border-t border-line align-top">
              <td className="t-caption whitespace-nowrap px-3 py-2 text-muted">{clock(l.at)}</td>
              <td className="px-3 py-2"><p className="font-semibold">{l.name}</p><p className="t-micro text-muted">{l.role}</p></td>
              <td className="px-3 py-2 capitalize">{l.action.replace(/_/g, " ")}</td>
              <td className="px-3 py-2">{l.orderId ? <button type="button" className="font-semibold text-green-700 underline" onClick={() => open(l.orderId!)}>#{l.orderId}</button> : "–"}{l.parcel ? ` · P${l.parcel}` : ""}</td>
              <td className="px-3 py-2 text-ink-2">{l.detail ?? ""}</td>
            </tr>
          ))}
          {items.length === 0 && <tr><td colSpan={5} className="t-caption px-3 py-8 text-center text-muted">No staff actions today yet.</td></tr>}
        </tbody>
      </table>
      <p className="t-caption border-t border-line px-3 py-2 text-muted">Every staff action is recorded here and cannot be edited. Today and yesterday are shown.</p>
    </div>
  );
}

