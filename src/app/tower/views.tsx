"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { actionName, ago, Button, Chip, clock, EscChip, field, FIX, inr, LEVEL, post, promise, RULE_NAME, SPEED, STAGE, type LogLine, type Prob, type Snap, type TowerOrder } from "./kit";
import { countBy, DataTable, FilterBar, Pills, Search, Sel, Tiles, Toggle, textMatch, useUrlState, type Col } from "./grid";
import { Err, iso, useOps } from "./ops";

type Open = (id: string) => void;
type Done = (msg: string) => void;

// ------------------------------------------------------------------ S1 · Exceptions queue
type QFilter = "all" | "unclaimed" | "mine" | "red" | "esc";
type QSort = "urgent" | "oldest" | "newest" | "pharmacy" | "type" | "late";
const LEVEL_RANK = { red: 0, amber: 1, grey: 2 } as const;
export function Queue({ snap, open, onDone, goTab }: { snap: Snap; open: Open; onDone: Done; goTab?: (t: "pharmacies" | "riders") => void }) {
  const [f, setF] = useUrlState<QFilter>("f", "all");
  const [showGrey, setShowGrey] = useUrlState("grey", false);
  const [rule, setRule] = useUrlState("rule", "");
  const [ph, setPh] = useUrlState("ph", "");
  const [who, setWho] = useUrlState("who", "");
  const [q, setQ] = useUrlState("q", "");
  const [express, setExpress] = useUrlState("express", false);
  const [cash, setCash] = useUrlState("cash", false);
  const [rx, setRx] = useUrlState("rx", false);
  const [about, setAbout] = useUrlState("about", "");
  const [sort, setSort] = useUrlState<QSort>("sort", "urgent");
  const [view, setView] = useUrlState("view", "open");
  const [zone, setZone] = useUrlState("zone", "");
  const [stage, setStage] = useUrlState("stage", "");
  const [cold, setCold] = useUrlState("cold", false);
  const [waiting, setWaiting] = useUrlState("waiting", false);
  const byId = useMemo(() => new Map(snap.orders.map((o) => [o.id, o])), [snap.orders]);
  const base = snap.problems.filter((p) => showGrey || p.level !== "grey");
  const claimName = (p: Prob) => snap.claims[p.id]?.name ?? "";
  const phOf = (p: Prob) => byId.get(p.orderId)?.phName ?? "";
  const zoneOfP = (p: Prob) => { const id = byId.get(p.orderId)?.phId ?? (p.target?.kind === "store" ? p.target.id : ""); return id ? snap.zones.find((z) => z.pharmacies.includes(id))?.name ?? "No zone" : ""; };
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
    if (zone && zoneOfP(p) !== zone) return false;
    if (stage && String(o?.stage ?? "") !== stage) return false;
    if (cold && !o?.coldChain) return false;
    if (waiting && snap.now - p.since < 15 * 60000) return false;
    return textMatch(q, p.orderId, p.title, RULE_NAME[p.rule], o?.phName, o?.address?.label, o?.address?.pin, o?.rider?.name, o?.name, claimName(p));
  });
  const pill = (k: QFilter, p: Prob) => (k === "unclaimed" ? !snap.claims[p.id] : k === "mine" ? snap.claims[p.id]?.by === snap.me.id : k === "red" ? p.level === "red" : k === "esc" ? (p.esc?.level ?? 0) > 0 : true);
  const order: Record<QSort, (a: Prob, b: Prob) => number> = {
    urgent: (a, b) => (b.esc?.level ?? 0) - (a.esc?.level ?? 0) || LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || a.since - b.since,
    oldest: (a, b) => a.since - b.since,
    newest: (a, b) => b.since - a.since,
    pharmacy: (a, b) => phOf(a).localeCompare(phOf(b)) || a.since - b.since,
    type: (a, b) => (RULE_NAME[a.rule] ?? a.rule).localeCompare(RULE_NAME[b.rule] ?? b.rule) || a.since - b.since,
    late: (a, b) => (leftOf(a) ?? 9e15) - (leftOf(b) ?? 9e15),
  };
  const list = filtered.filter((p) => pill(f, p)).sort(order[sort]);
  const grey = snap.problems.filter((p) => p.level === "grey").length;
  const types = countBy(base, (p) => p.rule, (k) => RULE_NAME[k] ?? k);
  const active = !!(rule || ph || who || q || express || cash || rx || about || zone || stage || cold || waiting);
  const clear = () => { setRule(""); setPh(""); setWho(""); setQ(""); setExpress(false); setCash(false); setRx(false); setAbout(""); setZone(""); setStage(""); setCold(false); setWaiting(false); };
  const openP = snap.problems.filter((p) => p.level !== "grey");
  const oldest = openP.length ? Math.max(...openP.map((p) => snap.now - p.since)) : 0;
  const claimers = countBy(openP.filter((p) => snap.claims[p.id]), claimName);
  const orderIds = new Set(openP.filter((p) => p.orderId).map((p) => p.orderId));
  const go = (p: Prob) => (p.target ? goTab?.(p.target.kind === "store" ? "pharmacies" : "riders") : open(p.orderId));
  const tcols: Col<Prob>[] = [
    { key: "level", label: "Urgency", sort: (p) => LEVEL_RANK[p.level], csv: (p) => LEVEL[p.level].label, render: (p) => <span className="flex items-center gap-1.5"><span className={`size-2.5 rounded-full ${LEVEL[p.level].dot}`} /><Chip tone={p.level === "red" ? "red" : p.level === "amber" ? "amber" : "plain"}>{p.code}</Chip></span> },
    { key: "esc", label: "Escalation", sort: (p) => (p.esc?.level ? -p.esc.level : p.esc?.next ?? null), csv: (p) => (p.esc?.level === 2 ? "City manager" : p.esc?.level === 1 ? "Shift lead" : ""), render: (p) => <EscChip p={p} now={snap.now} /> },
    { key: "title", label: "Problem", sort: (p) => p.title, render: (p) => <button type="button" className="text-left font-semibold underline" onClick={() => go(p)}>{p.title}</button> },
    { key: "type", label: "Type", sort: (p) => RULE_NAME[p.rule] ?? p.rule, render: (p) => <span className="t-caption">{RULE_NAME[p.rule] ?? p.rule}</span> },
    { key: "order", label: "Order", sort: (p) => p.orderId || null, render: (p) => (p.orderId ? `#${p.orderId}` : <span className="t-caption">{p.target?.kind === "store" ? "Pharmacy" : "Rider"}</span>) },
    { key: "stage", label: "Stage", sort: (p) => byId.get(p.orderId)?.stage ?? null, csv: (p) => STAGE[byId.get(p.orderId)?.stage ?? -1] ?? "", render: (p) => <span className="t-caption">{STAGE[byId.get(p.orderId)?.stage ?? -1] ?? ""}</span> },
    { key: "ph", label: "Pharmacy", sort: (p) => phOf(p), render: (p) => <><p className="t-caption">{phOf(p)}</p><p className="t-micro text-muted">{zoneOfP(p)}</p></> },
    { key: "waiting", label: "Waiting", sort: (p) => snap.now - p.since, csv: (p) => Math.round((snap.now - p.since) / 60000), render: (p) => <span className={`t-caption ${snap.now - p.since > 15 * 60000 ? "font-semibold text-red" : ""}`}>{ago(snap.now - p.since)}<span className="block text-muted">since {clock(p.since)}</span></span> },
    { key: "promise", label: "Promise", sort: (p) => leftOf(p), csv: (p) => { const o = byId.get(p.orderId); return o?.deadline ? promise(o, snap.now).label : ""; }, render: (p) => { const o = byId.get(p.orderId); if (!o?.deadline) return ""; const pr = promise(o, snap.now); return <span className={`t-caption ${pr.late ? "font-bold text-red" : ""}`}>{pr.label}</span>; } },
    { key: "who", label: "Claimed by", sort: (p) => claimName(p) || null, render: (p) => { const c = snap.claims[p.id]; return c ? <span className="t-caption">{c.by === snap.me.id ? "You" : c.name}{"at" in c && c.at ? <span className="block text-muted">{ago(snap.now - c.at)} ago</span> : null}</span> : snap.me.canAct ? <Button small tone="secondary" onClick={() => claim(p)}>Claim</Button> : <span className="t-caption text-red">Nobody</span>; } },
    { key: "fix", label: "Try", csv: (p) => FIX[p.rule], render: (p) => <span className="t-micro text-ink-2">{FIX[p.rule]}</span> },
  ];
  const claim = async (p: Prob) => { const r = await post({ action: "claim", problemId: p.id }); onDone(r.ok ? "Claimed" : r.error ?? "Could not claim"); };
  // Keyboard triage: j / k move through the open list, Enter opens, c claims. Never while typing or with a panel open.
  const [cur, setCur] = useState(-1);
  const keys = useRef({ list, cur, go, claim, can: snap.me.canAct, claims: snap.claims, on: view === "open" });
  keys.current = { list, cur, go, claim, can: snap.me.canAct, claims: snap.claims, on: view === "open" };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const c = keys.current;
      if (!c.on || e.metaKey || e.ctrlKey || e.altKey || (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) || document.querySelector('[role="dialog"]')) return;
      const n = c.list.length;
      if (!n) return;
      if (e.key === "j") { e.preventDefault(); setCur(Math.min(n - 1, c.cur + 1)); }
      else if (e.key === "k") { e.preventDefault(); setCur(Math.max(0, c.cur - 1)); }
      else if (e.key === "Enter" && c.cur >= 0 && c.list[c.cur]) { e.preventDefault(); c.go(c.list[c.cur]); }
      else if (e.key === "c" && c.cur >= 0 && c.list[c.cur] && c.can && !c.claims[c.list[c.cur].id]) { e.preventDefault(); void c.claim(c.list[c.cur]); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => { if (cur >= 0) document.querySelector(`[data-q="${cur}"]`)?.scrollIntoView({ block: "nearest" }); }, [cur]);
  const escN = openP.filter((p) => (p.esc?.level ?? 0) > 0).length;
  const soonN = openP.filter((p) => p.esc && p.esc.next !== null && !snap.claims[p.id] && p.esc.next - snap.now <= 2 * 60000).length;
  return (
    <div className="space-y-3">
      <Tiles cols="lg:grid-cols-7" items={[
        ["Open problems", openP.length], ["Urgent", openP.filter((p) => p.level === "red").length, openP.some((p) => p.level === "red")],
        { label: "Escalated", value: escN, bad: escN > 0, active: f === "esc", onClick: () => setF(f === "esc" ? "all" : "esc"), hint: snap.escalation.on ? `Urgent and nobody working on it: shift lead after ${snap.escalation.leadMin} min, city manager after ${snap.escalation.managerMin} min. Click to show them.` : "Escalation is off in Settings" },
        { label: "Going up within 2 min", value: soonN, warn: soonN > 0, hint: "Urgent problems nobody has taken that will go to the shift lead or city manager in the next 2 minutes" },
        ["Nobody has taken", openP.filter((p) => !snap.claims[p.id]).length, openP.some((p) => !snap.claims[p.id] && p.level === "red")], ["Yours", openP.filter((p) => snap.claims[p.id]?.by === snap.me.id).length],
        ["Waiting 15+ min", openP.filter((p) => snap.now - p.since > 15 * 60000).length, openP.some((p) => snap.now - p.since > 15 * 60000)], ["Longest wait", oldest ? ago(oldest) : "–"],
        ["Orders affected", orderIds.size], ["Late orders among them", [...orderIds].filter((id) => { const o = byId.get(id); return o && promise(o, snap.now).late; }).length],
        ["About pharmacies", openP.filter((p) => p.target?.kind === "store").length], ["About riders", openP.filter((p) => p.target?.kind === "rider").length],
        ["People on problems", claimers.length], ["Being watched", grey],
      ]} />
      {claimers.length > 0 && <p className="t-caption text-ink-2"><span className="text-muted">Who has what: </span>{claimers.map(([k, , n]) => <button key={k} type="button" className={`mr-3 hover:underline ${who === k ? "font-bold text-forest" : ""}`} onClick={() => setWho(who === k ? "" : k)}>{k} <b>{n}</b></button>)}</p>}
      <Pills label="View" value={view} set={setView} options={[["open", "Open now", list.length], ["table", "Table", list.length], ["history", "History"]]} />
      {view === "history" ? <ProblemHistory snap={snap} open={open} /> : <>
      <div className="flex flex-wrap items-center gap-2">
        <Pills<QFilter> label="Show" value={f} set={setF} options={(["all", "unclaimed", "mine", "red", "esc"] as QFilter[]).map((k) => [k, { all: "All", unclaimed: "Unclaimed", mine: "Mine", red: "Urgent only", esc: "Escalated" }[k], filtered.filter((p) => pill(k, p)).length])} />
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
        {snap.zones.length > 1 && <Sel label="Zone" all="Every zone" value={zone} set={setZone} options={countBy(base.filter((p) => zoneOfP(p)), zoneOfP)} />}
        <Sel label="Order stage" all="Any stage" value={stage} set={setStage} options={countBy(base.filter((p) => byId.get(p.orderId)), (p) => String(byId.get(p.orderId)!.stage), (k) => STAGE[Number(k)] ?? k)} />
        <Toggle on={cold} set={setCold}>Cold chain</Toggle>
        <Toggle on={waiting} set={setWaiting}>Waiting 15+ min</Toggle>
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
      {view === "open" && list.length > 0 && <p className="t-caption hidden text-muted lg:block">Keys: <kbd className="font-semibold">j</kbd> / <kbd className="font-semibold">k</kbd> move · <kbd className="font-semibold">Enter</kbd> open · <kbd className="font-semibold">c</kbd> claim · <kbd className="font-semibold">?</kbd> all shortcuts</p>}
      {view === "table" ? <DataTable rows={list} cols={tcols} rowKey={(p) => p.id} initialSort={["level", "asc"]} csvName="problems" rowClass={(p) => (p.level === "red" && !snap.claims[p.id] ? "bg-red-bg/40" : "")} empty={active || f !== "all" ? "Nothing matches these filters." : "Nothing needs a person right now."} /> : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-2 bg-surface px-6 py-14 text-center">
          <p className="t-h3">{active || f !== "all" ? "Nothing matches these filters" : "Nothing needs a person right now"}</p>
          <p className="t-caption mt-1 text-muted">{active || f !== "all" ? <button type="button" className="font-semibold text-green-700 underline" onClick={() => { clear(); setF("all"); }}>Show everything</button> : `${snap.stats.live} live orders are moving on their own. New problems appear here with a sound.`}</p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
          {list.map((p, n) => {
            const o = byId.get(p.orderId);
            const c = snap.claims[p.id];
            const pr = o ? promise(o, snap.now) : null;
            return (
              <li key={p.id} data-q={n} aria-current={n === cur ? "true" : undefined} onMouseDown={() => setCur(n)} className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3 last:border-0 hover:bg-mint-50/50 sm:flex-nowrap ${n === cur ? "bg-mint-50 shadow-[inset_3px_0_0_var(--color-green)]" : ""}`}>
                <span className={`size-2.5 shrink-0 rounded-full ${LEVEL[p.level].dot}`} title={LEVEL[p.level].label} />
                <button type="button" onClick={() => (p.target ? goTab?.(p.target.kind === "store" ? "pharmacies" : "riders") : open(p.orderId))} className="min-w-0 flex-1 basis-[calc(100%-1.5rem)] text-left sm:basis-auto">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="t-title">{p.title}</span>
                    <Chip tone={p.level === "red" ? "red" : p.level === "amber" ? "amber" : "plain"}>{p.code}</Chip>
                    <EscChip p={p} now={snap.now} />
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
                <span className="t-caption ml-5 shrink-0 text-muted sm:ml-0 sm:w-20 sm:text-right" title={`Raised at ${clock(p.since)}`}>{ago(snap.now - p.since)}</span>
                <div className="ml-auto flex shrink-0 justify-end gap-2 sm:ml-0 sm:w-40">
                  {c ? <span className="t-caption self-center text-right font-semibold text-ink-2">{c.by === snap.me.id ? "You" : c.name}{"at" in c && c.at ? <span className="t-micro block font-normal text-muted">{ago(snap.now - c.at)} ago</span> : null}</span>
                    : snap.me.canAct && <Button small tone="secondary" onClick={() => claim(p)}>Claim</Button>}
                  <Button small onClick={() => (p.target ? goTab?.(p.target.kind === "store" ? "pharmacies" : "riders") : open(p.orderId))}>Open</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="t-caption text-muted">Showing {list.length} of {snap.problems.length} problems{!showGrey && grey ? ` (${grey} being watched are hidden)` : ""}.</p>
      </>}
    </div>
  );
}


/** Problems first seen in a period, whether they are still open, and how soon a person first acted on the order. */
function ProblemHistory({ snap, open }: { snap: Snap; open: Open }) {
  const now = snap.now;
  const [period, setPeriod] = useUrlState("h_period", "1");
  const [custom, setCustom] = useUrlState("h_dates", { from: iso(now - 6 * 864e5), to: iso(now) });
  const [from, to] = period === "custom" ? [custom.from, custom.to] : [iso(now - (Number(period) - 1) * 864e5), iso(now)];
  const { d, err } = useOps(`view=problems&from=${from}&to=${to}&city=${snap.city.id}`);
  const [q, setQ] = useUrlState("h_q", "");
  const [rule, setRule] = useUrlState("h_rule", "");
  const [level, setLevel] = useUrlState("h_level", "");
  const [ph, setPh] = useUrlState("h_ph", "");
  const [who, setWho] = useUrlState("h_who", "");
  const [state, setState] = useUrlState("h_state", "all");
  const [noAction, setNoAction] = useUrlState("h_noAction", false);
  type H = { id: string; at: number; rule: string; level: string; orderId: string; phId: string | null; firstAt: number | null; firstBy: string | null; firstAction: string | null };
  const openIds = new Set(snap.problems.map((p) => p.id));
  const phName = (id: string | null) => (d?.pharmacies ?? []).find((x: { id: string }) => x.id === id)?.name ?? "";
  const all: (H & { isOpen: boolean; react: number | null })[] = (d?.items ?? []).map((h: H) => ({ ...h, isOpen: openIds.has(h.id), react: h.firstAt ? Math.round((h.firstAt - h.at) / 60000) : null }));
  const base = all.filter((h) => (!rule || h.rule === rule) && (!level || h.level === level) && (!ph || h.phId === ph) && (!who || h.firstBy === who) && (!noAction || (h.orderId && h.react === null)) && textMatch(q, h.orderId, RULE_NAME[h.rule], h.firstBy, phName(h.phId)));
  const rows = base.filter((h) => state === "all" || (state === "open" ? h.isOpen : !h.isOpen));
  const reacts = all.filter((h) => h.react !== null).map((h) => h.react!).sort((a, b) => a - b);
  const median = reacts.length ? reacts[Math.floor(reacts.length / 2)] : null;
  const m = (x: number) => (x < 1 ? "under 1 min" : x < 60 ? `${x} min` : `${Math.floor(x / 60)} h ${x % 60} min`);
  const byRule = countBy(all, (h) => h.rule, (r) => RULE_NAME[r] ?? r).sort((a, b) => b[2] - a[2]);
  const cols: Col<(typeof all)[number]>[] = [
    { key: "at", label: "Seen", sort: (h) => h.at, csv: (h) => new Date(h.at).toISOString(), render: (h) => <span className="t-caption whitespace-nowrap">{new Date(h.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span> },
    { key: "level", label: "Urgency", sort: (h) => h.level, render: (h) => <Chip tone={h.level === "red" ? "red" : "amber"}>{h.level === "red" ? "Urgent" : "Soon"}</Chip> },
    { key: "rule", label: "Type", sort: (h) => RULE_NAME[h.rule] ?? h.rule, render: (h) => RULE_NAME[h.rule] ?? h.rule },
    { key: "order", label: "Order", sort: (h) => h.orderId || null, render: (h) => (h.orderId ? <button type="button" className="font-semibold text-green-700 underline" onClick={() => open(h.orderId)}>#{h.orderId}</button> : <span className="t-caption">{h.id.startsWith("store:") ? "Pharmacy" : "Rider"}</span>) },
    { key: "ph", label: "Pharmacy", sort: (h) => phName(h.phId), render: (h) => <span className="t-caption">{phName(h.phId)}</span> },
    { key: "react", label: "First action after", sort: (h) => h.react, csv: (h) => h.react, render: (h) => (h.react === null ? (h.orderId ? <span className="t-caption text-muted">No staff action</span> : "") : <span className={`t-caption ${h.react > 15 ? "font-semibold text-red" : ""}`}>{m(h.react)}</span>) },
    { key: "by", label: "By", sort: (h) => h.firstBy ?? "", render: (h) => <span className="t-caption">{h.firstBy ?? ""}{h.firstAction ? <span className="block text-muted">{actionName(h.firstAction)}</span> : null}</span> },
    { key: "state", label: "Now", sort: (h) => (h.isOpen ? 0 : 1), csv: (h) => (h.isOpen ? "Still open" : "Cleared"), render: (h) => (h.isOpen ? <Chip tone="amber">Still open</Chip> : <Chip tone="green">Cleared</Chip>) },
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Pills label="Period" value={period} set={setPeriod} options={[["1", "Today"], ["2", "Today and yesterday"], ["7", "7 days"], ["30", "30 days"], ["custom", "Choose dates"]]} />
        {period === "custom" && <span className="flex items-center gap-1.5 text-sm"><input type="date" className={`${field} h-8`} value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" />to<input type="date" className={`${field} h-8`} value={custom.to} min={custom.from} max={iso(now)} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" /></span>}
      </div>
      <Err e={err} />
      {!d ? <p className="t-caption text-muted">Loading…</p> : <>
        <Tiles cols="lg:grid-cols-6" items={[
          ["Problems raised", all.length], ["Urgent", all.filter((h) => h.level === "red").length], ["Still open", all.filter((h) => h.isOpen).length, all.some((h) => h.isOpen)],
          ["Median time to first action", median === null ? "–" : m(median)], ["Acted on after 15+ min", reacts.filter((x) => x > 15).length, reacts.some((x) => x > 15)], ["No staff action yet", all.filter((h) => h.orderId && h.react === null).length],
        ]} />
        {byRule.length > 0 && <p className="t-caption flex flex-wrap gap-x-3 gap-y-1 text-ink-2"><span className="text-muted">Most common:</span>{byRule.map(([k, t, n]) => <button key={k} type="button" className={`hover:underline ${rule === k ? "font-bold text-forest" : ""}`} onClick={() => setRule(rule === k ? "" : k)}>{t} <b>{n}</b></button>)}</p>}
        <Pills label="Now" value={state} set={setState} options={[["all", "All", base.length], ["open", "Still open", base.filter((h) => h.isOpen).length], ["cleared", "Cleared", base.filter((h) => !h.isOpen).length]]} />
        <FilterBar active={state !== "all" || !!(q || rule || level || ph || who) || noAction} clear={() => { setState("all"); setQ(""); setRule(""); setLevel(""); setPh(""); setWho(""); setNoAction(false); }}>
          <Search value={q} set={setQ} placeholder="Order, type, person, pharmacy" />
          <Sel label="Type" all="Every type" value={rule} set={setRule} options={countBy(all, (h) => h.rule, (r) => RULE_NAME[r] ?? r)} />
          <Sel label="Urgency" all="Any urgency" value={level} set={setLevel} options={countBy(all, (h) => h.level, (l) => (l === "red" ? "Urgent" : "Soon"))} />
          <Sel label="Pharmacy" all="Every pharmacy" value={ph} set={setPh} options={countBy(all.filter((h) => h.phId), (h) => h.phId, (id) => phName(id) || id)} />
          <Sel label="First acted" all="Anyone" value={who} set={setWho} options={countBy(all.filter((h) => h.firstBy), (h) => h.firstBy)} />
          <Toggle on={noAction} set={setNoAction}>No staff action</Toggle>
        </FilterBar>
        <DataTable rows={rows} cols={cols} rowKey={(h) => `${h.id}-${h.at}`} initialSort={["at", "desc"]} csvName="problem-history" empty={all.length ? "No problem matches these filters." : "No problems were raised in these dates."} />
        <p className="t-caption text-muted">Each urgent or soon problem is counted once a day, when it was first seen that day (one still open after midnight counts again the next day). &quot;First action after&quot; is the first thing a tower person did on that order afterwards (claiming, a note, a call, a change). Pharmacy and rider problems have no order, so no action is matched.</p>
      </>}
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
type BSort = "stage" | "promise" | "newest" | "pharmacy" | "value";
const COL_NAME = Object.fromEntries(COLS.map((c) => [c.key, c.title])) as Record<string, string>;
const colOf = (o: TowerOrder) => COLS.find((c) => c.test(o))?.key ?? "";
export function Board({ snap, open }: { snap: Snap; open: Open }) {
  const [view, setView] = useUrlState("view", "board");
  const [q, setQ] = useUrlState("q", "");
  const [ph, setPh] = useUrlState("ph", "");
  const [zone, setZone] = useUrlState("zone", "");
  const [rider, setRider] = useUrlState("rider", "");
  const [speed, setSpeed] = useUrlState("speed", "");
  const [rule, setRule] = useUrlState("rule", "");
  const [level, setLevel] = useUrlState("level", "");
  const [cash, setCash] = useUrlState("cash", false);
  const [rx, setRx] = useUrlState("rx", false);
  const [cold, setCold] = useUrlState("cold", false);
  const [split, setSplit] = useUrlState("split", false);
  const [risk, setRisk] = useUrlState("risk", false);
  const [prob, setProb] = useUrlState("prob", false);
  const [unclaimed, setUnclaimed] = useUrlState("unclaimed", false);
  const [hideDone, setHideDone] = useUrlState("hideDone", false);
  const [sort, setSort] = useUrlState<BSort>("sort", "stage");
  const all = snap.orders;
  const live = all.filter((o) => o.status !== "cancelled");
  const cancelled = all.filter((o) => o.status === "cancelled");
  const probsOf = (id: string) => snap.problems.filter((p) => p.orderId === id && p.level !== "grey");
  const worstP = (id: string) => probsOf(id)[0];
  const worst = (id: string) => worstP(id)?.level;
  const riderOf = (o: TowerOrder) => o.rider?.name ?? o.parcels.find((g) => g.rider)?.rider?.name ?? "";
  const zoneOf = (o: TowerOrder) => snap.zones.find((z) => z.pharmacies.includes(o.phId))?.name ?? "No zone";
  const claimedBy = (id: string) => probsOf(id).map((p) => snap.claims[p.id]?.name).find(Boolean) ?? "";
  const since = (o: TowerOrder) => o.stageAt[o.stage] ?? o.at;
  const filt = (o: TowerOrder) => {
    if (ph && o.phName !== ph) return false;
    if (zone && zoneOf(o) !== zone) return false;
    if (rider && (rider === "-" ? !!riderOf(o) : riderOf(o) !== rider)) return false;
    if (speed && o.speed !== speed) return false;
    if (rule && !probsOf(o.id).some((p) => p.rule === rule)) return false;
    if (level && worst(o.id) !== level) return false;
    if (cash && o.pay !== "cod") return false;
    if (rx && !o.lines.some((l) => l.rx)) return false;
    if (cold && !o.coldChain) return false;
    if (split && o.parcels.filter((x) => !x.cancelled).length < 2) return false;
    if (risk && !(o.stage < 3 && o.deadline && promise(o, snap.now).pct > 80)) return false;
    if (prob && !worst(o.id)) return false;
    if (unclaimed && !(worst(o.id) && !claimedBy(o.id))) return false;
    return textMatch(q, o.id, o.name, o.phName, o.address?.label, o.address?.line, o.address?.pin, riderOf(o), ...o.lines.map((l) => l.name));
  };
  const shown = live.filter(filt);
  const order: Record<BSort, (a: TowerOrder, b: TowerOrder) => number> = {
    stage: (a, b) => since(a) - since(b),
    promise: (a, b) => (a.deadline ?? 9e15) - (b.deadline ?? 9e15),
    newest: (a, b) => b.at - a.at,
    pharmacy: (a, b) => a.phName.localeCompare(b.phName) || since(a) - since(b),
    value: (a, b) => (b.total ?? 0) - (a.total ?? 0),
  };
  const active = !!(q || ph || zone || rider || speed || rule || level || cash || rx || cold || split || risk || prob || unclaimed);
  const clear = () => { setQ(""); setPh(""); setZone(""); setRider(""); setSpeed(""); setRule(""); setLevel(""); setCash(false); setRx(false); setCold(false); setSplit(false); setRisk(false); setProb(false); setUnclaimed(false); };
  // Numbers for the tiles (always the whole board, not the filters).
  const open_ = live.filter((o) => o.stage < 3);
  const done = live.filter((o) => o.stage === 3);
  const onTime = done.filter((o) => o.deadline === null || (o.stageAt[3] ?? 0) <= o.deadline).length;
  const mins = done.map((o) => ((o.stageAt[3] ?? o.at) - o.at) / 60000).sort((a, b) => a - b);
  const median = mins.length ? Math.round(mins[Math.floor(mins.length / 2)]) : null;
  const lateNow = open_.filter((o) => promise(o, snap.now).late).length;
  const atRisk = open_.filter((o) => o.deadline && !promise(o, snap.now).late && promise(o, snap.now).pct > 80).length;
  const codLive = open_.filter((o) => o.pay === "cod").reduce((t, o) => t + (o.total ?? 0), 0);
  const dur = (m: number) => (m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`);
  const ruleOpts = countBy(live.flatMap((o) => probsOf(o.id).map((p) => p.rule)), (r) => r, (r) => RULE_NAME[r] ?? r);
  const listCols: Col<TowerOrder>[] = [
    { key: "id", label: "Order", sort: (o) => o.id, render: (o) => <button type="button" className="font-semibold text-green-700 underline" onClick={() => open(o.id)}>#{o.id}</button> },
    { key: "col", label: "Where it is", sort: (o) => COLS.findIndex((c) => c.key === colOf(o)), csv: (o) => COL_NAME[colOf(o)], render: (o) => <span className="t-caption font-semibold">{COL_NAME[colOf(o)]}</span> },
    { key: "inStage", label: "In this stage", sort: (o) => (o.stage < 3 ? snap.now - since(o) : null), csv: (o) => (o.stage < 3 ? Math.round((snap.now - since(o)) / 60000) : ""), render: (o) => (o.stage < 3 ? <span className="t-caption">{ago(snap.now - since(o))}</span> : <span className="t-caption text-muted">Delivered {clock(o.stageAt[3] ?? o.at)}</span>) },
    { key: "promise", label: "Promise", sort: (o) => (o.stage < 3 ? o.deadline : null), csv: (o) => (o.stage < 3 ? promise(o, snap.now).label : ""), render: (o) => { if (o.stage === 3) return o.deadline && (o.stageAt[3] ?? 0) > o.deadline ? <span className="t-caption text-red">Delivered late</span> : <span className="t-caption text-green-700">On time</span>; const p = promise(o, snap.now); return <span className={`t-caption ${p.late ? "font-bold text-red" : p.pct > 80 ? "font-semibold text-gold-ink" : ""}`}>{p.label}</span>; } },
    { key: "problem", label: "Problem", sort: (o) => (worstP(o.id) ? `${worst(o.id) === "red" ? 0 : 1}${worstP(o.id)!.title}` : null), csv: (o) => worstP(o.id)?.title, render: (o) => { const p = worstP(o.id); return p ? <span className={`t-caption font-semibold ${p.level === "red" ? "text-red" : "text-gold-ink"}`}>{p.title}{probsOf(o.id).length > 1 ? ` (+${probsOf(o.id).length - 1})` : ""}{claimedBy(o.id) ? <span className="block font-normal text-muted">with {claimedBy(o.id)}</span> : null}</span> : ""; } },
    { key: "placed", label: "Placed", sort: (o) => o.at, csv: (o) => new Date(o.at).toISOString(), render: (o) => <span className="t-caption">{clock(o.at)}</span> },
    { key: "speed", label: "Speed", sort: (o) => SPEED[o.speed] ?? o.speed, render: (o) => SPEED[o.speed] ?? o.speed },
    { key: "ph", label: "Pharmacy", sort: (o) => o.phName, render: (o) => <><p>{o.phName}</p><p className="t-micro text-muted">{zoneOf(o)}{o.parcels.length > 1 ? ` · ${o.parcels.filter((x) => !x.cancelled).length} parcels` : ""}</p></> },
    { key: "drop", label: "Drop", sort: (o) => o.address?.pin ?? "", csv: (o) => [o.address?.label, o.address?.pin].filter(Boolean).join(" "), render: (o) => <span className="t-caption">{o.address?.label ?? "–"}{o.address?.pin ? ` · ${o.address.pin}` : ""}</span> },
    { key: "rider", label: "Rider", sort: (o) => riderOf(o), render: (o) => riderOf(o) || (o.stage === 1 ? <span className="t-caption font-semibold text-gold-ink">No rider yet</span> : "–") },
    { key: "items", label: "Items", sort: (o) => o.lines.reduce((n, l) => n + l.qty, 0), render: (o) => <span className="t-caption">{o.lines.reduce((n, l) => n + l.qty, 0)}{o.lines.some((l) => l.rx) ? " · Rx" : ""}{o.coldChain ? " · Cold" : ""}</span> },
    { key: "total", label: "Value", sort: (o) => o.total ?? 0, render: (o) => <span className="t-caption">{inr(o.total ?? 0)}{o.pay === "cod" ? " cash" : ""}</span> },
  ];
  const cxCols: Col<TowerOrder>[] = [
    { key: "id", label: "Order", sort: (o) => o.id, render: (o) => <button type="button" className="font-semibold text-green-700 underline" onClick={() => open(o.id)}>#{o.id}</button> },
    { key: "at", label: "Cancelled", sort: (o) => o.cancelledAt ?? o.at, render: (o) => <span className="t-caption">{clock(o.cancelledAt ?? o.at)}</span> },
    { key: "stage", label: "At stage", sort: (o) => o.stage, csv: (o) => STAGE[o.stage], render: (o) => <span className="t-caption">{STAGE[o.stage]}</span> },
    { key: "reason", label: "Reason", sort: (o) => o.cancelReason ?? "", render: (o) => <span className="t-caption">{o.cancelReason ?? "–"}</span> },
    { key: "by", label: "By", sort: (o) => o.cancelledBy ?? "", render: (o) => <span className="t-caption">{o.cancelledBy ?? "–"}</span> },
    { key: "ph", label: "Pharmacy", sort: (o) => o.phName, render: (o) => o.phName },
    { key: "placed", label: "Placed", sort: (o) => o.at, render: (o) => <span className="t-caption">{clock(o.at)}</span> },
    { key: "total", label: "Value", sort: (o) => o.total ?? 0, render: (o) => <span className="t-caption">{inr(o.total ?? 0)} · {o.pay === "cod" ? "cash" : o.paid ? "paid online" : "online"}</span> },
  ];
  const cxShown = cancelled.filter((o) => (!ph || o.phName === ph) && (!zone || zoneOf(o) === zone) && textMatch(q, o.id, o.phName, o.cancelReason, o.cancelledBy, o.address?.label));
  return (
    <div className="space-y-3">
      <Tiles cols="lg:grid-cols-7" items={[
        ["Live", open_.length], ["Waiting for pharmacy", open_.filter((o) => colOf(o) === "confirm").length], ["Packing, no rider", open_.filter((o) => colOf(o) === "packing").length, open_.some((o) => colOf(o) === "packing")],
        ["Out for delivery", open_.filter((o) => o.stage === 2).length], ["Late now", lateNow, lateNow > 0], ["Close to late", atRisk, atRisk > 0], ["With a problem", open_.filter((o) => worst(o.id)).length, open_.some((o) => worst(o.id) === "red")],
        ["Delivered today", done.length], ["On time today", done.length ? `${Math.round((onTime / done.length) * 100)}%` : "–", done.length > 0 && onTime / done.length < 0.9], ["Median order to door", median === null ? "–" : dur(median)],
        ["Cancelled today", cancelled.length, cancelled.length > 0], ["Cash to collect", inr(codLive)], ["Value live", inr(open_.reduce((t, o) => t + (o.total ?? 0), 0))], ["Sold today", inr(done.reduce((t, o) => t + (o.total ?? 0), 0))],
      ]} />
      <Pills label="View" value={view} set={setView} options={[["board", "Board", shown.length], ["list", "List", shown.length], ["cancelled", "Cancelled today", cancelled.length]]} />
      <FilterBar active={active} clear={clear}>
        <Search value={q} set={setQ} placeholder="Order, customer, medicine, pharmacy, PIN, rider…" width="w-72" />
        <Sel label="Pharmacy" all="Every pharmacy" value={ph} set={setPh} options={countBy(view === "cancelled" ? cancelled : live, (o) => o.phName)} />
        {snap.zones.length > 1 && <Sel label="Zone" all="Every zone" value={zone} set={setZone} options={countBy(view === "cancelled" ? cancelled : live, zoneOf)} />}
        {view !== "cancelled" && <>
          <Sel label="Rider" all="Any rider" value={rider} set={setRider} options={[["-", "No rider yet", live.filter((o) => !riderOf(o) && o.stage < 3).length], ...countBy(live, riderOf)]} />
          <Sel label="Speed" all="Any speed" value={speed} set={setSpeed} options={countBy(live, (o) => o.speed, (k) => SPEED[k] ?? k)} />
          <Sel label="Problem" all="Any problem kind" value={rule} set={setRule} options={ruleOpts} />
          <Sel label="Urgency" all="Any urgency" value={level} set={setLevel} options={countBy(live.filter((o) => worst(o.id)), (o) => worst(o.id), (l) => (l === "red" ? "Urgent (red)" : "Soon (amber)"))} />
          <Toggle on={cash} set={setCash}>Cash</Toggle>
          <Toggle on={rx} set={setRx}>Prescription</Toggle>
          <Toggle on={cold} set={setCold}>Cold chain</Toggle>
          <Toggle on={split} set={setSplit}>Split into parcels</Toggle>
          <Toggle on={risk} set={setRisk}>Late or close to late</Toggle>
          <Toggle on={prob} set={setProb}>Has a problem</Toggle>
          <Toggle on={unclaimed} set={setUnclaimed}>Problem nobody has taken</Toggle>
        </>}
        {view === "board" && <>
          <select className={`${field} h-8`} value={sort} onChange={(e) => setSort(e.target.value as BSort)} aria-label="Sort cards">
            {([["stage", "Longest in this stage first"], ["promise", "Closest to the promise first"], ["newest", "Newest order first"], ["pharmacy", "By pharmacy"], ["value", "Highest value first"]] as const).map(([k, t]) => <option key={k} value={k}>Sort: {t}</option>)}
          </select>
          <label className="t-caption flex items-center gap-1.5 text-ink-2"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide delivered</label>
        </>}
      </FilterBar>
      {view === "list" && <DataTable rows={shown} cols={listCols} rowKey={(o) => o.id} initialSort={["promise", "asc"]} csvName="live-board" rowClass={(o) => (worst(o.id) === "red" ? "bg-red-bg/40" : "")} empty={live.length ? "No order matches these filters." : "No orders today yet."} />}
      {view === "cancelled" && <DataTable rows={cxShown} cols={cxCols} rowKey={(o) => o.id} initialSort={["at", "desc"]} csvName="cancelled-today" empty={cancelled.length ? "No cancelled order matches." : "No orders cancelled today."} />}
      {view === "board" && <div className="flex gap-3 overflow-x-auto pb-2">
      {COLS.filter((c) => !(hideDone && c.key === "done")).map((c) => {
        const inCol = live.filter(c.test);
        const list = shown.filter(c.test).sort(c.key === "done" ? (a, b) => (b.stageAt[3] ?? 0) - (a.stageAt[3] ?? 0) : order[sort]);
        const late = list.filter((o) => c.key !== "done" && promise(o, snap.now).late).length;
        const oldest = c.key !== "done" && list.length ? Math.max(...list.map((o) => snap.now - since(o))) : 0;
        return (
          <section key={c.key} className="flex min-w-[190px] flex-1 flex-col rounded-2xl bg-surface-2 p-2">
            <h3 className="t-caption flex items-center justify-between gap-1 px-1.5 pt-1 font-bold text-ink-2">{c.title}
              <span className="flex items-center gap-1">{late > 0 && <span className="rounded-full bg-red-bg px-1.5 text-red" title="Late">{late} late</span>}<span className="rounded-full bg-surface px-2 text-ink">{active ? `${list.length}/${inCol.length}` : list.length}</span></span>
            </h3>
            <p className="t-micro px-1.5 pb-1 text-muted">{list.length ? `${inr(list.reduce((t, o) => t + (o.total ?? 0), 0))}${oldest ? ` · longest ${ago(oldest)}` : ""}` : " "}</p>
            <div className="flex flex-col gap-2">
              {list.map((o) => {
                const p = promise(o, snap.now), wp = worstP(o.id), lv = wp?.level;
                return (
                  <button key={o.id} type="button" onClick={() => open(o.id)} className={`rounded-xl border bg-surface p-2.5 text-left shadow-sh1 hover:border-green ${lv === "red" ? "border-red" : lv === "amber" ? "border-gold" : "border-line"}`}>
                    <div className="flex items-center gap-1.5"><span className="t-title flex-1">#{o.id}</span>{o.lines.some((l) => l.rx) && <Chip tone="red">Rx</Chip>}{o.speed === "express" && <Chip tone="amber">Express</Chip>}{o.coldChain && <Chip>Cold</Chip>}{o.pay === "cod" && <Chip>Cash</Chip>}</div>
                    <p className="t-caption truncate text-muted">{o.phName} → {o.address?.label ?? "customer"}{o.address?.pin ? ` · ${o.address.pin}` : ""}</p>
                    <p className="t-caption text-ink-2">{c.key === "done" ? `Delivered ${clock(o.stageAt[3] ?? o.at)} · took ${dur(((o.stageAt[3] ?? o.at) - o.at) / 60000)}` : `${ago(snap.now - since(o))} in this stage`}{o.parcels.length ? ` · ${o.parcels.filter((x) => !x.cancelled).length} parcels` : ""}</p>
                    <p className="t-micro text-muted">{inr(o.total ?? 0)} · {o.lines.reduce((n, l) => n + l.qty, 0)} items{riderOf(o) ? ` · 🛵 ${riderOf(o)}` : ""} · placed {clock(o.at)}</p>
                    {wp && c.key !== "done" && <p className={`t-micro mt-1 font-semibold ${lv === "red" ? "text-red" : "text-gold-ink"}`}>{wp.title}{claimedBy(o.id) ? ` · with ${claimedBy(o.id)}` : " · nobody has it"}</p>}
                    {c.key !== "done" && (
                      <div className="mt-1.5">
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className={`h-full ${p.late ? "bg-red" : p.pct > 80 ? "bg-gold" : "bg-green"}`} style={{ width: `${o.deadline ? p.pct : 0}%` }} /></div>
                        <p className={`t-micro mt-0.5 ${p.late ? "font-bold text-red" : "text-muted"}`}>{p.label}</p>
                      </div>
                    )}
                  </button>
                );
              })}
              {list.length === 0 && <p className="t-caption px-1.5 py-3 text-center text-muted">{inCol.length ? "None match" : "None"}</p>}
            </div>
          </section>
        );
      })}
      </div>}
    </div>
  );
}

// ------------------------------------------------------------------ S6 · Riders now
// ------------------------------------------------------------------ S7 · Shift handover
const TAGS: Record<string, string> = { accident: "Accident", theft: "Theft or loss", abuse: "Abuse or harassment", cold: "Cold chain", pharmacy: "Pharmacy problem", riders: "Short of riders", app: "App or system down", payment: "Payment problem", customer: "Difficult customer", other: "Other" };
export function Handover({ snap, onDone }: { snap: Snap; onDone: Done }) {
  const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [period, setPeriod] = useUrlState("period", "7");
  const [custom, setCustom] = useUrlState("dates", { from: iso(snap.now - 6 * 864e5), to: iso(snap.now) });
  const [from, to] = period === "custom" ? [custom.from, custom.to] : [iso(snap.now - (Number(period) - 1) * 864e5), iso(snap.now)];
  const { d, err, reload } = useOps(`view=handovers&from=${from}&to=${to}`);
  const [q, setQ] = useUrlState("q", "");
  const [who, setWho] = useUrlState("who", "");
  const [tag, setTag] = useUrlState("tag", "");
  const [show, setShow] = useUrlState("show", "all");
  const [sort, setSort] = useUrlState("sort", "newest");
  const open = snap.problems.filter((p) => p.level !== "grey");
  const byWho = open.reduce<Record<string, number>>((m, p) => { const k = snap.claims[p.id]?.name ?? "Unclaimed"; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const byRule = open.reduce<Record<string, number>>((m, p) => { const k = RULE_NAME[p.rule] ?? p.rule; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const s = snap.stats;
  const save = async () => {
    const r = await post({ action: "handover", text, open: open.length, tags, stats: { delivered: s.deliveredToday, onTimePct: s.onTimePct, cancelled: s.cancelledToday, live: s.live, needsPerson: s.needsPerson } });
    if (r.ok) { setText(""); setTags([]); reload(); }
    onDone(r.ok ? "Handover saved" : r.error ?? "Could not save");
  };
  const ack = async (key: string) => { const r = await post({ action: "handover_ack", key }); if (r.ok) reload(); onDone(r.ok ? "Handover acknowledged" : r.error ?? "Could not save"); };
  const fill = () => {
    const lines = [`Open problems: ${open.length}${Object.keys(byRule).length ? ` (${Object.entries(byRule).map(([k, v]) => `${k} ${v}`).join(", ")})` : ""}`, `With: ${Object.entries(byWho).map(([k, v]) => `${k} ${v}`).join(", ") || "nobody"}`,
      ...open.filter((p) => p.level === "red").slice(0, 15).map((p) => `- #${p.orderId}: ${p.title}${snap.claims[p.id] ? ` (${snap.claims[p.id].name})` : ""}`)];
    setText((t) => (t ? `${t}\n` : "") + lines.join("\n"));
  };
  type H = Snap["handovers"][number] & { tags?: string[]; stats?: { delivered: number; onTimePct: number | null; cancelled: number; live: number; needsPerson: number } };
  const items: H[] = d?.items ?? [];
  const base = items.filter((h) => (!who || h.name === who) && (!tag || (h.tags ?? []).includes(tag)) && textMatch(q, h.text, h.name, h.ackBy, ...(h.tags ?? []).map((t) => TAGS[t])));
  const shown = base.filter((h) => show === "all" || (show === "waiting" ? !h.ackBy : !!h.ackBy))
    .sort((a, b) => (sort === "oldest" ? a.at - b.at : sort === "open" ? b.open - a.open : sort === "slow" ? ((b.ackAt ?? snap.now) - b.at) - ((a.ackAt ?? snap.now) - a.at) : b.at - a.at));
  const acked = items.filter((h) => h.ackAt);
  const avgAck = acked.length ? Math.round(acked.reduce((t, h) => t + (h.ackAt! - h.at), 0) / acked.length / 60000) : null;
  const dur = (m: number) => (m < 1 ? "under 1 min" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
  const stamp = (t: number) => new Date(t).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
      <section className="space-y-3 self-start rounded-2xl border border-line bg-surface p-4">
        <h3 className="t-h3">This shift so far</h3>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          {[["Delivered today", s.deliveredToday], ["On time", s.onTimePct === null ? "–" : `${s.onTimePct}%`], ["Cancelled today", s.cancelledToday], ["Live orders", s.live], ["Open problems", open.length], ["Orders needing a person", `${s.needsPerson}%`]].map(([k, v]) => (
            <div key={String(k)} className="rounded-lg bg-surface-2 px-3 py-2"><dt className="t-caption text-muted">{k}</dt><dd className="t-h3">{v}</dd></div>
          ))}
        </dl>
        <p className="t-caption text-ink-2">Open problems by person: {Object.entries(byWho).map(([k, v]) => `${k} ${v}`).join(" · ") || "none"}</p>
        <p className="t-caption text-ink-2">By kind: {Object.entries(byRule).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ") || "none"}</p>
        {snap.me.canLead ? (
          <>
            <textarea rows={7} className="w-full rounded-lg border border-line-2 bg-surface px-3 py-2 text-sm outline-none focus:border-green" placeholder="What the next shift must know: open problems, pharmacies acting up, riders short, incidents (accident, theft, abuse, cold-chain)…" value={text} onChange={(e) => setText(e.target.value.slice(0, 2000))} />
            <div className="flex flex-wrap items-center gap-1.5"><span className="t-caption text-ink-2">Tag it:</span>{Object.entries(TAGS).map(([k, t]) => <Toggle key={k} on={tags.includes(k)} set={(v) => setTags((t) => (v ? [...t, k] : t.filter((x) => x !== k)))}>{t}</Toggle>)}</div>
            <div className="flex flex-wrap items-center gap-2"><Button disabled={!text.trim()} onClick={save}>Save handover</Button><Button tone="ghost" onClick={fill}>Add the open problems list</Button><span className="t-caption text-muted">{text.length}/2000 · today's figures are saved with it</span></div>
          </>
        ) : <p className="t-caption text-muted">The shift lead writes the handover.</p>}
      </section>
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2"><h3 className="t-h3 mr-auto">Handovers</h3>
          <Pills label="Period" value={period} set={setPeriod} options={[["1", "Today"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["custom", "Choose dates"]]} />
          {period === "custom" && <span className="flex items-center gap-1.5 text-sm"><input type="date" className={`${field} h-8`} value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" />to<input type="date" className={`${field} h-8`} value={custom.to} min={custom.from} max={iso(snap.now)} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" /></span>}
        </div>
        <Err e={err} />
        {d && <>
          <Tiles cols="lg:grid-cols-5" items={[["Handovers", items.length], ["Waiting to be read", items.filter((h) => !h.ackBy).length, items.some((h) => !h.ackBy && snap.now - h.at > 2 * 3600e3)], ["Average time to read", avgAck === null ? "–" : dur(avgAck)], ["Open problems handed over (avg)", items.length ? Math.round(items.reduce((t, h) => t + h.open, 0) / items.length) : "–"], ["Tagged with an incident", items.filter((h) => (h.tags ?? []).some((t) => ["accident", "theft", "abuse", "cold"].includes(t))).length]]} />
          <div className="space-y-2">
            <Pills label="Show" value={show} set={setShow} options={[["all", "All", base.length], ["waiting", "Waiting to be read", base.filter((h) => !h.ackBy).length], ["read", "Read", base.filter((h) => h.ackBy).length]]} />
            <FilterBar active={show !== "all" || !!(q || who || tag)} clear={() => { setShow("all"); setQ(""); setWho(""); setTag(""); }}>
              <Search value={q} set={setQ} placeholder="Words, order number, name" />
              <Sel label="Written by" all="Anyone" value={who} set={setWho} options={countBy(items, (h) => h.name)} />
              <Sel label="Tag" all="Any tag" value={tag} set={setTag} options={countBy(items.flatMap((h) => h.tags ?? []), (t) => t, (t) => TAGS[t] ?? t)} />
              <select className={`${field} h-8`} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="open">Most open problems first</option><option value="slow">Slowest to be read first</option></select>
            </FilterBar>
          </div>
          {shown.length === 0 && <p className="t-caption text-muted">{items.length ? "No handover matches these filters." : "No handovers in these dates."}</p>}
          {shown.map((h) => (
            <article key={h.key} className={`rounded-xl border p-3 ${h.ackBy ? "border-line" : "border-gold"}`}>
              <p className="t-caption flex flex-wrap items-center gap-x-2 text-muted"><b className="text-ink">{stamp(h.at)}</b><span>{h.name}</span><span>{h.open} open problems</span>{(h.tags ?? []).map((t) => <Chip key={t} tone={["accident", "theft", "abuse", "cold"].includes(t) ? "red" : "plain"}>{TAGS[t] ?? t}</Chip>)}</p>
              {h.stats && <p className="t-micro mt-0.5 text-muted">At the time: {h.stats.delivered} delivered · {h.stats.onTimePct === null ? "–" : `${h.stats.onTimePct}%`} on time · {h.stats.cancelled} cancelled · {h.stats.live} live · {h.stats.needsPerson}% needed a person</p>}
              <p className="mt-1 whitespace-pre-wrap text-sm">{h.text}</p>
              <div className="mt-2">{h.ackBy ? <Chip tone="green">Read by {h.ackBy}, {stamp(h.ackAt ?? h.at)} ({dur(Math.round(((h.ackAt ?? h.at) - h.at) / 60000))} later)</Chip> : snap.me.canLead && h.by !== snap.me.id ? <Button small tone="secondary" onClick={() => ack(h.key)}>I've read this</Button> : <Chip tone="amber">Waiting for the next lead · {dur(Math.round((snap.now - h.at) / 60000))}</Chip>}</div>
            </article>
          ))}
        </>}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ Activity log
const GROUPS: [string, string, string[]][] = [
  ["orders", "Orders and delivery", ["advance", "flag", "note", "cancel_order", "cancel_parcel", "unlock_otp", "cold_decision", "call", "auto_dispatch", "dispatch_open", "offer_missed", "eta_apply", "rain_mode", "store_accept", "store_decline", "store_packed", "store_short"]],
  ["money", "Money", ["credit", "cash_deposit", "refund_paid", "pharmacy_payout", "rider_pay", "plan_bill"]],
  ["cases", "Returns, complaints and chat", ["approve_return", "return_decision", "case_open", "case_resolve", "chat_close"]],
  ["riders", "Riders", ["clear_sos", "sos", "duty", "rider_record", "rider_status", "rider_concern", "concern_answer", "concern_resolved"]],
  ["pharmacies", "Pharmacies", ["close_store", "stock", "partner_record", "offer", "promotion", "plan", "lead", "go_live", "place", "store_stock", "store_paused", "store_closed", "store_opened"]],
  ["rx", "Prescriptions and compliance", ["rx_verified", "rx_rejected", "store_rx_view", "store_rx", "breach_logged", "breach_updated", "privacy_closed", "fraud_review"]],
  ["privacy", "Phone numbers, downloads and printing", ["reveal", "reveal_phone", "export", "printed"]],
  ["shift", "Shift and approvals", ["handover", "handover_ack", "approval_asked", "approval_given", "approval_declined", "claim", "release"]],
  ["system", "Settings and sign-in", ["settings", "sign_in", "demo_data"]],
];
const GROUP_OF = new Map(GROUPS.flatMap(([g, , acts]) => acts.map((x) => [x, g] as const)));
const GROUP_NAME = Object.fromEntries(GROUPS.map(([g, n]) => [g, n])) as Record<string, string>;
/** Actions a manager would want to look over: seeing private details, downloads, money, cancellations, overrides, settings. */
const SENSITIVE = new Set(["reveal", "reveal_phone", "export", "printed", "store_rx_view", "settings", "credit", "cancel_order", "cancel_parcel", "refund_paid", "pharmacy_payout", "rider_pay", "rider_status", "unlock_otp", "approval_given", "demo_data", "breach_logged"]);
const KIND: Record<string, string> = { staff: "Tower staff", store: "Pharmacy", rider: "Rider", review: "Prescription reviewer", system: "Automatic" };
const kindOf = (by: string) => (by === "system" ? "system" : by.startsWith("store:") ? "store" : by.startsWith("rider:") ? "rider" : by.startsWith("review:") ? "review" : "staff");
type Act = LogLine & { kind: string; group: string; label: string; day: string; hour: number; sensitive: boolean };
const stampOf = (t: number) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", second: "2-digit" });
function useActivity(q: string | null, every = 0) {
  const [d, setD] = useState<{ items: LogLine[]; more: number } | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!q) { setD(null); return; }
    let live = true;
    const load = () => fetch(`/api/tower/activity?${q}`, { cache: "no-store" }).then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.error); if (live) { setD(j); setErr(""); } }).catch((e) => live && setErr(String(e.message ?? "Could not load")));
    setD(null); void load();
    const t = every ? setInterval(load, every) : undefined;
    return () => { live = false; if (t) clearInterval(t); };
  }, [q, every]);
  return { d, err };
}
export function Activity({ open }: { open: Open }) {
  const now = Date.now();
  const today = iso(now);
  const [period, setPeriod] = useUrlState("period", "2");
  const [custom, setCustom] = useUrlState("dates", { from: iso(now - 6 * 864e5), to: today });
  const [from, to] = period === "custom" ? [custom.from, custom.to] : period === "yesterday" ? [iso(now - 864e5), iso(now - 864e5)] : [iso(now - (Number(period) - 1) * 864e5), today];
  const [orderBox, setOrderBox] = useState("");
  const [order, setOrder] = useUrlState("ord", "");
  const range = `from=${from}&to=${to}`;
  const { d, err } = useActivity(order ? `order=${encodeURIComponent(order)}` : range, !order && to >= today ? 15000 : 0);
  const [q, setQ] = useUrlState("q", "");
  const [kind, setKind] = useUrlState("kind", "all");
  const [who, setWho] = useUrlState("who", "");
  const [role, setRole] = useUrlState("role", "");
  const [group, setGroup] = useUrlState("group", "");
  const [action, setAction] = useUrlState("action", "");
  const [hour, setHour] = useUrlState("hour", "");
  const [onlyOrders, setOnlyOrders] = useUrlState("onlyOrders", false);
  const [onlySensitive, setOnlySensitive] = useUrlState("onlySensitive", false);
  const [onlyMoney, setOnlyMoney] = useUrlState("onlyMoney", false);
  const [hideAuto, setHideAuto] = useUrlState("hideAuto", false);
  const [as, setAs] = useUrlState("as", "lines");
  const all: Act[] = useMemo(() => (d?.items ?? []).map((l) => ({ ...l, kind: kindOf(l.by), group: GROUP_OF.get(l.action) ?? "other", label: actionName(l.action), day: iso(l.at), hour: Number(new Date(l.at + 5.5 * 3600e3).toISOString().slice(11, 13)), sensitive: SENSITIVE.has(l.action) })), [d]);
  const base = all.filter((l) => (!who || l.name === who) && (!role || l.role === role) && (!group || l.group === group) && (!action || l.action === action) && (hour === "" || l.hour === Number(hour))
    && (!onlyOrders || !!l.orderId) && (!onlySensitive || l.sensitive) && (!onlyMoney || !!l.amount) && (!hideAuto || l.kind !== "system")
    && textMatch(q, l.name, l.role, l.label, l.action, l.orderId, l.detail, l.amount));
  const rows = base.filter((l) => kind === "all" || l.kind === kind);
  const active = kind !== "all" || !!(q || who || role || group || action || hour) || onlyOrders || onlySensitive || onlyMoney || hideAuto;
  const clear = () => { setKind("all"); setQ(""); setWho(""); setRole(""); setGroup(""); setAction(""); setHour(""); setOnlyOrders(false); setOnlySensitive(false); setOnlyMoney(false); setHideAuto(false); };
  const money = rows.reduce((t, l) => t + (l.amount ?? 0), 0);
  const people = useMemo(() => {
    const m = new Map<string, { by: string; name: string; role: string; kind: string; n: number; orders: Set<string>; sensitive: number; money: number; first: number; last: number; top: Map<string, number> }>();
    for (const l of rows) {
      const p = m.get(l.by) ?? { by: l.by, name: l.name, role: l.role, kind: l.kind, n: 0, orders: new Set<string>(), sensitive: 0, money: 0, first: l.at, last: l.at, top: new Map() };
      p.n++; if (l.orderId) p.orders.add(l.orderId); if (l.sensitive) p.sensitive++; p.money += l.amount ?? 0; p.first = Math.min(p.first, l.at); p.last = Math.max(p.last, l.at); p.top.set(l.label, (p.top.get(l.label) ?? 0) + 1);
      m.set(l.by, p);
    }
    return [...m.values()].map((p) => ({ ...p, orders: p.orders.size, top: [...p.top].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}`).join(" · ") }));
  }, [rows]);
  const byAction = useMemo(() => {
    const m = new Map<string, { action: string; label: string; group: string; n: number; people: Set<string>; orders: Set<string>; money: number; last: number }>();
    for (const l of rows) {
      const a = m.get(l.action) ?? { action: l.action, label: l.label, group: l.group, n: 0, people: new Set<string>(), orders: new Set<string>(), money: 0, last: 0 };
      a.n++; a.people.add(l.name); if (l.orderId) a.orders.add(l.orderId); a.money += l.amount ?? 0; a.last = Math.max(a.last, l.at);
      m.set(l.action, a);
    }
    return [...m.values()].map((a) => ({ ...a, people: a.people.size, names: [...a.people].slice(0, 4).join(", "), orders: a.orders.size }));
  }, [rows]);
  const byDay = useMemo(() => {
    const m = new Map<string, { day: string; n: number; staff: number; store: number; rider: number; system: number; sensitive: number; people: Set<string> }>();
    for (const l of rows) {
      const x = m.get(l.day) ?? { day: l.day, n: 0, staff: 0, store: 0, rider: 0, system: 0, sensitive: 0, people: new Set<string>() };
      x.n++; if (l.kind === "staff") x.staff++; else if (l.kind === "store") x.store++; else if (l.kind === "rider") x.rider++; else if (l.kind === "system") x.system++;
      if (l.sensitive) x.sensitive++; x.people.add(l.by); m.set(l.day, x);
    }
    return [...m.values()].map((x) => ({ ...x, people: x.people.size }));
  }, [rows]);
  const cols: Col<Act>[] = [
    { key: "at", label: "Time", sort: (l) => l.at, csv: (l) => new Date(l.at).toISOString(), render: (l) => <span className="t-caption whitespace-nowrap text-muted">{stampOf(l.at)}</span> },
    { key: "who", label: "Who", sort: (l) => l.name, render: (l) => <><p className="font-semibold">{l.name}</p><p className="t-micro text-muted">{l.role}</p></> },
    { key: "kind", label: "Kind", sort: (l) => KIND[l.kind], render: (l) => <span className="t-caption">{KIND[l.kind]}</span> },
    { key: "action", label: "Action", sort: (l) => l.label, render: (l) => <span className="flex flex-wrap items-center gap-1">{l.label}{l.sensitive && <Chip tone="amber">Review</Chip>}</span> },
    { key: "group", label: "Area", sort: (l) => GROUP_NAME[l.group] ?? "Other", render: (l) => <span className="t-caption text-ink-2">{GROUP_NAME[l.group] ?? "Other"}</span> },
    { key: "order", label: "Order", sort: (l) => l.orderId ?? null, render: (l) => (l.orderId ? <button type="button" className="font-semibold text-green-700 underline" onClick={() => open(l.orderId!)}>#{l.orderId}</button> : "–") },
    { key: "parcel", label: "Parcel", sort: (l) => l.parcel ?? null, render: (l) => (l.parcel ? `P${l.parcel}` : "") },
    { key: "amount", label: "Amount", sort: (l) => l.amount ?? null, render: (l) => (l.amount ? inr(l.amount) : "") },
    { key: "detail", label: "Detail", sort: (l) => l.detail ?? "", render: (l) => <span className="text-ink-2">{l.detail ?? ""}</span> },
  ];
  const kinds = (["staff", "store", "rider", "review", "system"] as const).filter((k) => k === "staff" || base.some((l) => l.kind === k));
  const hours = countBy(all, (l) => String(l.hour), (h) => `${h.padStart(2, "0")}:00 to ${String(Number(h) + 1).padStart(2, "0")}:00`).sort((a, b) => Number(a[0]) - Number(b[0]));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!order && <Pills label="Period" value={period} set={setPeriod} options={[["1", "Today"], ["yesterday", "Yesterday"], ["2", "Today and yesterday"], ["7", "7 days"], ["30", "30 days"], ["custom", "Choose dates"]]} />}
        {!order && period === "custom" && <span className="flex items-center gap-1.5 text-sm"><input type="date" className={`${field} h-8`} value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" />to<input type="date" className={`${field} h-8`} value={custom.to} min={custom.from} max={today} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" /></span>}
        <form className="ml-auto flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); setOrder(orderBox.trim().toUpperCase().replace(/^#/, "")); }}>
          <input className={`${field} h-8 w-40`} placeholder="Order number" value={orderBox} onChange={(e) => setOrderBox(e.target.value)} aria-label="Order number for its whole history" />
          <Button small tone="secondary" type="submit" disabled={!orderBox.trim()}>Whole order history</Button>
          {order && <Button small tone="ghost" onClick={() => { setOrder(""); setOrderBox(""); }}>Back to dates</Button>}
        </form>
      </div>
      {order && <p className="t-caption text-ink-2">Every line ever recorded for <b>#{order}</b>, from all dates.</p>}
      <Err e={err} />
      {!d ? <p className="t-caption text-muted">Loading…</p> : <>
        {d.more > 0 && <p className="t-caption font-bold text-gold-ink">Showing the newest 20,000 lines; {d.more.toLocaleString("en-IN")} older ones are left out. Choose fewer days, or download the CSV.</p>}
        <Tiles cols="lg:grid-cols-6" items={[
          ["Actions", rows.length.toLocaleString("en-IN")],
          ["People", new Set(rows.map((l) => l.by)).size],
          ["Orders touched", new Set(rows.filter((l) => l.orderId).map((l) => l.orderId)).size],
          ["By tower staff", rows.filter((l) => l.kind === "staff").length],
          ["By pharmacies", rows.filter((l) => l.kind === "store").length],
          ["By riders", rows.filter((l) => l.kind === "rider").length],
          ["Automatic", rows.filter((l) => l.kind === "system").length],
          ["To look over", rows.filter((l) => l.sensitive).length, rows.some((l) => l.sensitive)],
          ["Phone numbers seen", rows.filter((l) => l.action === "reveal" || l.action === "reveal_phone").length],
          ["Downloads and prints", rows.filter((l) => l.action === "export" || l.action === "printed").length],
          ["Cancellations", rows.filter((l) => l.action === "cancel_order" || l.action === "cancel_parcel").length],
          ["Money recorded", money ? inr(money) : "–"],
        ]} />
        <div className="space-y-2">
          <Pills label="Done by" value={kind} set={setKind} options={[["all", "Everyone", base.length], ...kinds.map((k) => [k, KIND[k], base.filter((l) => l.kind === k).length] as [string, string, number])]} />
          <FilterBar active={active} clear={clear}>
            <Search value={q} set={setQ} placeholder="Name, action, order, detail" width="w-64" />
            <Sel label="Person" all="Anyone" value={who} set={setWho} options={countBy(all, (l) => l.name)} />
            <Sel label="Role" all="Any role" value={role} set={setRole} options={countBy(all, (l) => l.role)} />
            <Sel label="Area" all="Any area" value={group} set={setGroup} options={countBy(all, (l) => l.group, (g) => GROUP_NAME[g] ?? "Other")} />
            <Sel label="Action" all="Any action" value={action} set={setAction} options={countBy(all.filter((l) => !group || l.group === group), (l) => l.action, actionName)} />
            <Sel label="Hour" all="Any hour" value={hour} set={setHour} options={hours} />
            <Toggle on={onlyOrders} set={setOnlyOrders}>On an order</Toggle>
            <Toggle on={onlySensitive} set={setOnlySensitive}>To look over</Toggle>
            <Toggle on={onlyMoney} set={setOnlyMoney}>With an amount</Toggle>
            <Toggle on={hideAuto} set={setHideAuto}>Hide automatic</Toggle>
          </FilterBar>
          <div className="flex flex-wrap items-center gap-2">
            <Pills label="Show as" value={as} set={setAs} options={[["lines", "Every action"], ["people", "By person"], ["actions", "By action"], ["days", "By day"]]} />
            {!order && <a className="t-caption ml-auto font-semibold text-green-700 underline" href={`/api/tower/activity?${range}&format=csv`}>Download CSV of the whole period (logged)</a>}
          </div>
        </div>
        {as === "lines" && <DataTable rows={rows} cols={cols} rowKey={(l) => `${l.at}-${l.by}-${l.action}-${l.orderId ?? ""}-${l.detail ?? ""}`} initialSort={["at", "desc"]} noCsv rowClass={(l) => (l.sensitive ? "bg-gold-50/60" : "")} empty={all.length ? "No action matches these filters." : "No actions recorded in these dates."} />}
        {as === "people" && <DataTable rows={people} noCsv rowKey={(p) => p.by} initialSort={["n", "desc"]} empty="Nobody matches." cols={[
          { key: "name", label: "Who", sort: (p) => p.name, render: (p) => <button type="button" className="text-left font-semibold underline" onClick={() => { setWho(p.name); setAs("lines"); }}>{p.name}</button> },
          { key: "role", label: "Role", sort: (p) => p.role, render: (p) => p.role },
          { key: "kind", label: "Kind", sort: (p) => KIND[p.kind], render: (p) => KIND[p.kind] },
          { key: "n", label: "Actions", sort: (p) => p.n, render: (p) => p.n },
          { key: "orders", label: "Orders", sort: (p) => p.orders, render: (p) => p.orders },
          { key: "sensitive", label: "To look over", sort: (p) => p.sensitive, render: (p) => (p.sensitive ? <Chip tone="amber">{p.sensitive}</Chip> : "0") },
          { key: "money", label: "Money", sort: (p) => p.money, render: (p) => (p.money ? inr(p.money) : "") },
          { key: "first", label: "First", sort: (p) => p.first, render: (p) => <span className="t-caption">{stampOf(p.first)}</span> },
          { key: "last", label: "Last", sort: (p) => p.last, render: (p) => <span className="t-caption">{stampOf(p.last)}</span> },
          { key: "top", label: "Mostly", render: (p) => <span className="t-caption text-ink-2">{p.top}</span> },
        ]} />}
        {as === "actions" && <DataTable rows={byAction} noCsv rowKey={(a) => a.action} initialSort={["n", "desc"]} empty="No action matches." cols={[
          { key: "label", label: "Action", sort: (a) => a.label, render: (a) => <button type="button" className="text-left font-semibold underline" onClick={() => { setAction(a.action); setAs("lines"); }}>{a.label}</button> },
          { key: "group", label: "Area", sort: (a) => GROUP_NAME[a.group] ?? "Other", render: (a) => GROUP_NAME[a.group] ?? "Other" },
          { key: "n", label: "Times", sort: (a) => a.n, render: (a) => a.n },
          { key: "people", label: "People", sort: (a) => a.people, render: (a) => <span title={a.names}>{a.people}</span> },
          { key: "orders", label: "Orders", sort: (a) => a.orders, render: (a) => a.orders },
          { key: "money", label: "Money", sort: (a) => a.money, render: (a) => (a.money ? inr(a.money) : "") },
          { key: "last", label: "Last time", sort: (a) => a.last, render: (a) => <span className="t-caption">{stampOf(a.last)}</span> },
          { key: "names", label: "Who", render: (a) => <span className="t-caption text-ink-2">{a.names}{a.people > 4 ? " …" : ""}</span> },
        ]} />}
        {as === "days" && <DataTable rows={byDay} noCsv rowKey={(x) => x.day} initialSort={["day", "desc"]} empty="No days." cols={[
          { key: "day", label: "Day", sort: (x) => x.day, render: (x) => <b>{new Date(`${x.day}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</b> },
          { key: "n", label: "Actions", sort: (x) => x.n, render: (x) => x.n },
          { key: "people", label: "People", sort: (x) => x.people, render: (x) => x.people },
          { key: "staff", label: "Tower staff", sort: (x) => x.staff, render: (x) => x.staff },
          { key: "store", label: "Pharmacies", sort: (x) => x.store, render: (x) => x.store },
          { key: "rider", label: "Riders", sort: (x) => x.rider, render: (x) => x.rider },
          { key: "system", label: "Automatic", sort: (x) => x.system, render: (x) => x.system },
          { key: "sensitive", label: "To look over", sort: (x) => x.sensitive, render: (x) => x.sensitive },
        ]} />}
        <p className="t-caption text-muted">Every action by staff, pharmacies, riders and the system is recorded here and cannot be edited or deleted. Lines marked “Review” are ones a manager may want to look over: phone numbers seen, downloads, money, cancellations, overrides and settings. The download covers the whole period and is itself recorded.</p>
      </>}
    </div>
  );
}

