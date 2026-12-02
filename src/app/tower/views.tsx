"use client";

import { useEffect, useMemo, useState } from "react";
import { ago, Button, Chip, clock, field, FIX, inr, LEVEL, post, promise, RULE_NAME, SPEED, STAGE, type LogLine, type Prob, type Snap, type TowerOrder } from "./kit";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Toggle, textMatch } from "./grid";

type Open = (id: string) => void;
type Done = (msg: string) => void;

// ------------------------------------------------------------------ S1 · Exceptions queue
type QFilter = "all" | "unclaimed" | "mine" | "red";
type QSort = "urgent" | "oldest" | "newest" | "pharmacy" | "type" | "late";
const LEVEL_RANK = { red: 0, amber: 1, grey: 2 } as const;
export function Queue({ snap, open, onDone, goTab }: { snap: Snap; open: Open; onDone: Done; goTab?: (t: "pharmacies" | "riders") => void }) {
  const [f, setF] = useState<QFilter>("all");
  const [showGrey, setShowGrey] = useState(false);
  const [rule, setRule] = useState("");
  const [ph, setPh] = useState("");
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const [express, setExpress] = useState(false);
  const [cash, setCash] = useState(false);
  const [rx, setRx] = useState(false);
  const [about, setAbout] = useState("");
  const [sort, setSort] = useState<QSort>("urgent");
  const byId = useMemo(() => new Map(snap.orders.map((o) => [o.id, o])), [snap.orders]);
  const base = snap.problems.filter((p) => showGrey || p.level !== "grey");
  const claimName = (p: Prob) => snap.claims[p.id]?.name ?? "";
  const phOf = (p: Prob) => byId.get(p.orderId)?.phName ?? "";
  const leftOf = (p: Prob) => { const o = byId.get(p.orderId); return o?.deadline ? o.deadline - snap.now : null; };
  // Everything except the claim pills, so each pill shows how many it would leave.
  const filtered = base.filter((p) => {
    const o = byId.get(p.orderId);
    if (rule && p.rule !== rule) return false;
    if (ph && phOf(p) !== ph) return false;
    if (who && (who === "-" ? !!snap.claims[p.id] : claimName(p) !== who)) return false;
    if (about && (about === "order" ? !!p.target : p.target?.kind !== about)) return false;
    if (express && o?.speed !== "express") return false;
    if (cash && o?.pay !== "cod") return false;
    if (rx && !o?.lines.some((l) => l.rx)) return false;
    return textMatch(q, p.orderId, p.title, RULE_NAME[p.rule], o?.phName, o?.address?.label, o?.rider?.name, claimName(p));
  });
  const pill = (k: QFilter, p: Prob) => (k === "unclaimed" ? !snap.claims[p.id] : k === "mine" ? snap.claims[p.id]?.by === snap.me.id : k === "red" ? p.level === "red" : true);
  const order: Record<QSort, (a: Prob, b: Prob) => number> = {
    urgent: (a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || a.since - b.since,
    oldest: (a, b) => a.since - b.since,
    newest: (a, b) => b.since - a.since,
    pharmacy: (a, b) => phOf(a).localeCompare(phOf(b)) || a.since - b.since,
    type: (a, b) => (RULE_NAME[a.rule] ?? a.rule).localeCompare(RULE_NAME[b.rule] ?? b.rule) || a.since - b.since,
    late: (a, b) => (leftOf(a) ?? 9e15) - (leftOf(b) ?? 9e15),
  };
  const list = filtered.filter((p) => pill(f, p)).sort(order[sort]);
  const grey = snap.problems.filter((p) => p.level === "grey").length;
  const types = countBy(base, (p) => p.rule, (k) => RULE_NAME[k] ?? k);
  const active = !!(rule || ph || who || q || express || cash || rx || about);
  const clear = () => { setRule(""); setPh(""); setWho(""); setQ(""); setExpress(false); setCash(false); setRx(false); setAbout(""); };
  const claim = async (p: Prob) => { const r = await post({ action: "claim", problemId: p.id }); onDone(r.ok ? "Claimed" : r.error ?? "Could not claim"); };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Pills<QFilter> label="Show" value={f} set={setF} options={(["all", "unclaimed", "mine", "red"] as QFilter[]).map((k) => [k, { all: "All", unclaimed: "Unclaimed", mine: "Mine", red: "Urgent only" }[k], filtered.filter((p) => pill(k, p)).length])} />
        <label className="t-caption ml-auto flex items-center gap-2 text-ink-2"><input type="checkbox" checked={showGrey} onChange={(e) => setShowGrey(e.target.checked)} /> Show {grey} being watched</label>
      </div>
      <FilterBar active={active} clear={clear}>
        <Search value={q} set={setQ} placeholder="Order, pharmacy, rider, area…" />
        <Sel label="Problem type" all="Every problem type" value={rule} set={setRule} options={types} />
        <Sel label="Pharmacy" all="Every pharmacy" value={ph} set={setPh} options={countBy(base, phOf)} />
        <Sel label="Claimed by" all="Anyone or no one" value={who} set={setWho} options={[["-", "Unclaimed", base.filter((p) => !snap.claims[p.id]).length], ...countBy(base, claimName)]} />
        <Sel label="About" all="Orders, pharmacies and riders" value={about} set={setAbout} options={[["order", "Orders", base.filter((p) => !p.target).length], ["store", "Pharmacies", base.filter((p) => p.target?.kind === "store").length], ["rider", "Riders", base.filter((p) => p.target?.kind === "rider").length]]} />
        <Toggle on={express} set={setExpress}>Express</Toggle>
        <Toggle on={cash} set={setCash}>Cash</Toggle>
        <Toggle on={rx} set={setRx}>Prescription</Toggle>
        <select className={`${field} h-8`} value={sort} onChange={(e) => setSort(e.target.value as QSort)} aria-label="Sort">
          {([["urgent", "Most urgent first"], ["oldest", "Waiting longest first"], ["newest", "Newest first"], ["late", "Closest to late first"], ["pharmacy", "By pharmacy"], ["type", "By problem type"]] as const).map(([k, t]) => <option key={k} value={k}>Sort: {t}</option>)}
        </select>
      </FilterBar>
      {types.length > 1 && (
        <p className="t-caption flex flex-wrap gap-x-3 gap-y-1 text-ink-2">
          <span className="text-muted">By type:</span>
          {[...types].sort((a, b) => b[2] - a[2]).map(([k, t, n]) => <button key={k} type="button" className={`underline-offset-2 hover:underline ${rule === k ? "font-bold text-forest" : ""}`} onClick={() => setRule(rule === k ? "" : k)}>{t} <b>{n}</b></button>)}
        </p>
      )}
      {list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-2 bg-surface px-6 py-14 text-center">
          <p className="t-h3">{active || f !== "all" ? "Nothing matches these filters" : "Nothing needs a person right now"}</p>
          <p className="t-caption mt-1 text-muted">{active || f !== "all" ? <button type="button" className="font-semibold text-green-700 underline" onClick={() => { clear(); setF("all"); }}>Show everything</button> : `${snap.stats.live} live orders are moving on their own. New problems appear here with a sound.`}</p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
          {list.map((p) => {
            const o = byId.get(p.orderId);
            const c = snap.claims[p.id];
            const pr = o ? promise(o, snap.now) : null;
            return (
              <li key={p.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0 hover:bg-mint-50/50">
                <span className={`size-2.5 shrink-0 rounded-full ${LEVEL[p.level].dot}`} title={LEVEL[p.level].label} />
                <button type="button" onClick={() => (p.target ? goTab?.(p.target.kind === "store" ? "pharmacies" : "riders") : open(p.orderId))} className="min-w-0 flex-1 text-left">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="t-title">{p.title}</span>
                    <Chip tone={p.level === "red" ? "red" : p.level === "amber" ? "amber" : "plain"}>{p.code}</Chip>
                    <span className="t-micro text-muted">{RULE_NAME[p.rule] ?? p.rule}</span>
                  </div>
                  {p.target ? <p className="t-caption mt-0.5 text-muted">{p.target.kind === "store" ? "Pharmacy" : "Rider"}</p> : (
                    <p className="t-caption mt-0.5 text-muted">
                      #{p.orderId} · {o?.phName ?? ""} → {o?.address?.label ?? "customer"}{o ? ` · ${SPEED[o.speed] ?? o.speed}` : ""}{o?.lines.some((l) => l.rx) ? " · Rx" : ""}{o?.pay === "cod" ? ` · cash ${inr(o.total ?? 0)}` : ""}
                      {o ? ` · ${STAGE[o.stage] ?? ""}` : ""}{o?.rider ? ` · rider ${o.rider.name}` : ""}
                      {pr && o?.deadline ? <span className={pr.late ? " font-bold text-red" : ""}> · {pr.label}</span> : null}
                    </p>
                  )}
                  <p className="t-caption text-ink-2">Try: {FIX[p.rule]}</p>
                </button>
                <span className="t-caption w-20 shrink-0 text-right text-muted" title={`Raised at ${clock(p.since)}`}>{ago(snap.now - p.since)}</span>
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
      <p className="t-caption text-muted">Showing {list.length} of {snap.problems.length} problems{!showGrey && grey ? ` (${grey} being watched are hidden)` : ""}.</p>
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
type BSort = "stage" | "promise" | "newest" | "pharmacy";
export function Board({ snap, open }: { snap: Snap; open: Open }) {
  const [q, setQ] = useState("");
  const [ph, setPh] = useState("");
  const [rider, setRider] = useState("");
  const [speed, setSpeed] = useState("");
  const [cash, setCash] = useState(false);
  const [rx, setRx] = useState(false);
  const [risk, setRisk] = useState(false);
  const [prob, setProb] = useState(false);
  const [hideDone, setHideDone] = useState(false);
  const [sort, setSort] = useState<BSort>("stage");
  const live = snap.orders.filter((o) => o.status !== "cancelled");
  const worst = (id: string) => snap.problems.find((p) => p.orderId === id && p.level !== "grey")?.level;
  const riderOf = (o: TowerOrder) => o.rider?.name ?? o.parcels.find((g) => g.rider)?.rider?.name ?? "";
  const shown = live.filter((o) => {
    if (ph && o.phName !== ph) return false;
    if (rider && (rider === "-" ? !!riderOf(o) : riderOf(o) !== rider)) return false;
    if (speed && o.speed !== speed) return false;
    if (cash && o.pay !== "cod") return false;
    if (rx && !o.lines.some((l) => l.rx)) return false;
    if (risk && !(o.stage < 3 && o.deadline && promise(o, snap.now).pct > 80)) return false;
    if (prob && !worst(o.id)) return false;
    return textMatch(q, o.id, o.phName, o.address?.label, riderOf(o));
  });
  const since = (o: TowerOrder) => o.stageAt[o.stage] ?? o.at;
  const order: Record<BSort, (a: TowerOrder, b: TowerOrder) => number> = {
    stage: (a, b) => since(a) - since(b),
    promise: (a, b) => (a.deadline ?? 9e15) - (b.deadline ?? 9e15),
    newest: (a, b) => b.at - a.at,
    pharmacy: (a, b) => a.phName.localeCompare(b.phName) || since(a) - since(b),
  };
  const active = !!(q || ph || rider || speed || cash || rx || risk || prob);
  const clear = () => { setQ(""); setPh(""); setRider(""); setSpeed(""); setCash(false); setRx(false); setRisk(false); setProb(false); };
  return (
    <div className="space-y-3">
      <FilterBar active={active} clear={clear}>
        <Search value={q} set={setQ} placeholder="Order, pharmacy, area, rider…" />
        <Sel label="Pharmacy" all="Every pharmacy" value={ph} set={setPh} options={countBy(live, (o) => o.phName)} />
        <Sel label="Rider" all="Any rider" value={rider} set={setRider} options={[["-", "No rider yet", live.filter((o) => !riderOf(o) && o.stage < 3).length], ...countBy(live, riderOf)]} />
        <Sel label="Speed" all="Any speed" value={speed} set={setSpeed} options={countBy(live, (o) => o.speed, (k) => SPEED[k] ?? k)} />
        <Toggle on={cash} set={setCash}>Cash</Toggle>
        <Toggle on={rx} set={setRx}>Prescription</Toggle>
        <Toggle on={risk} set={setRisk}>Late or close to late</Toggle>
        <Toggle on={prob} set={setProb}>Has a problem</Toggle>
        <select className={`${field} h-8`} value={sort} onChange={(e) => setSort(e.target.value as BSort)} aria-label="Sort cards">
          {([["stage", "Longest in this stage first"], ["promise", "Closest to the promise first"], ["newest", "Newest order first"], ["pharmacy", "By pharmacy"]] as const).map(([k, t]) => <option key={k} value={k}>Sort: {t}</option>)}
        </select>
        <label className="t-caption flex items-center gap-1.5 text-ink-2"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide delivered</label>
      </FilterBar>
      <div className="flex gap-3 overflow-x-auto pb-2">
      {COLS.filter((c) => !(hideDone && c.key === "done")).map((c) => {
        const all = live.filter(c.test);
        const list = shown.filter(c.test).sort(c.key === "done" ? (a, b) => (b.stageAt[3] ?? 0) - (a.stageAt[3] ?? 0) : order[sort]);
        const late = list.filter((o) => c.key !== "done" && promise(o, snap.now).late).length;
        return (
          <section key={c.key} className="flex min-w-[190px] flex-1 flex-col rounded-2xl bg-surface-2 p-2">
            <h3 className="t-caption flex items-center justify-between gap-1 px-1.5 py-1 font-bold text-ink-2">{c.title}
              <span className="flex items-center gap-1">{late > 0 && <span className="rounded-full bg-red-bg px-1.5 text-red" title="Late">{late} late</span>}<span className="rounded-full bg-surface px-2 text-ink">{active ? `${list.length}/${all.length}` : list.length}</span></span>
            </h3>
            <div className="flex flex-col gap-2">
              {list.map((o) => {
                const p = promise(o, snap.now), lv = worst(o.id);
                return (
                  <button key={o.id} type="button" onClick={() => open(o.id)} className={`rounded-xl border bg-surface p-2.5 text-left shadow-sh1 hover:border-green ${lv === "red" ? "border-red" : lv === "amber" ? "border-gold" : "border-line"}`}>
                    <div className="flex items-center gap-1.5"><span className="t-title flex-1">#{o.id}</span>{o.lines.some((l) => l.rx) && <Chip tone="red">Rx</Chip>}{o.speed === "express" && <Chip tone="amber">Express</Chip>}{o.pay === "cod" && <Chip>Cash</Chip>}</div>
                    <p className="t-caption truncate text-muted">{o.phName} → {o.address?.label ?? "customer"}</p>
                    <p className="t-caption text-ink-2">{c.key === "done" ? `Delivered ${clock(o.stageAt[3] ?? o.at)}` : `${ago(snap.now - since(o))} in this stage`}{o.parcels.length ? ` · ${o.parcels.filter((x) => !x.cancelled).length} parcels` : ""}</p>
                    <p className="t-micro text-muted">{inr(o.total ?? 0)} · {o.lines.reduce((n, l) => n + l.qty, 0)} items{riderOf(o) ? ` · 🛵 ${riderOf(o)}` : ""} · placed {clock(o.at)}</p>
                    {c.key !== "done" && (
                      <div className="mt-1.5">
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className={`h-full ${p.late ? "bg-red" : p.pct > 80 ? "bg-gold" : "bg-green"}`} style={{ width: `${o.deadline ? p.pct : 0}%` }} /></div>
                        <p className={`t-micro mt-0.5 ${p.late ? "font-bold text-red" : "text-muted"}`}>{p.label}</p>
                      </div>
                    )}
                  </button>
                );
              })}
              {list.length === 0 && <p className="t-caption px-1.5 py-3 text-center text-muted">{all.length ? "None match" : "None"}</p>}
            </div>
          </section>
        );
      })}
      </div>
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

