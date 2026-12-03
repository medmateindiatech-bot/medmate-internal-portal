"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/ui";
import { LEVEL, RULE_NAME, STAGE, type Snap } from "./kit";
import { textMatch } from "./grid";
import type { View } from "./saved-views";

/**
 * The tower's frame: the section list (grouped for search), the command palette (⌘K), keyboard shortcuts and the help sheet.
 * Patterns follow ops consoles staff already know (dispatch dashboards, incident tools, issue trackers):
 * counts on the sections that need a person, one search box that jumps anywhere or opens
 * any live order, and single-key shortcuts that never fire while typing.
 */
export const NAV = [
  { title: "Live", items: [["queue", "Problems", "alert", "p"], ["board", "Live board", "board", "b"], ["map", "Map", "pin", "m"], ["chat", "Support chat", "chat", "c"]] },
  { title: "Network", items: [["pharmacies", "Pharmacies", "store", "h"], ["riders", "Riders", "scooter", "r"], ["customers", "Customers", "user", "u"]] },
  { title: "After delivery", items: [["cases", "Complaints and refunds", "wallet", "x"], ["returns", "Returns", "refill", "t"]] },
  { title: "Business and numbers", items: [["business", "Pharmacy business", "briefcase", "e"], ["ops", "Operations", "bolt", "o"], ["reports", "Reports", "chart", "n"]] },
  { title: "Shift and admin", items: [["handover", "Shift handover", "clock", "d"], ["activity", "Activity log", "list", "a"], ["compliance", "Compliance", "shield", "l"], ["settings", "Settings", "cog", "s"]] },
] as const;
export type Tab = (typeof NAV)[number]["items"][number][0];
export const TAB_LIST = NAV.flatMap((g) => g.items.map(([k, label, icon, key]) => ({ k: k as Tab, label: label as string, icon: icon as string, key: key as string, group: g.title as string })));
/** The order of the tab row across the top (as the tower has always had it). */
export const TOP_ORDER: Tab[] = ["queue", "board", "map", "pharmacies", "business", "riders", "customers", "chat", "cases", "returns", "ops", "reports", "compliance", "handover", "activity", "settings"];
export const tabLabel = (t: Tab) => TAB_LIST.find((x) => x.k === t)?.label ?? "";
/** Shorter names for the tab row, so more of it fits; the page title and search keep the full name. */
const SHORT: Partial<Record<Tab, string>> = { business: "Business", chat: "Chat", cases: "Complaints", handover: "Handover", activity: "Activity" };

type Count = { n: number; tone: "red" | "gold" | "plain" };
const badge = (c: Count, on: boolean) => `min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-[18px] tabular-nums ${c.tone === "red" ? "bg-[#c2392d] text-white" : c.tone === "gold" ? "bg-gold text-[#1b3d29]" : on ? "bg-surface-3 text-ink" : "bg-white/15 text-white"}`;

/**
 * The tab row across the top. Tabs that don't fit the width go into a "More" menu at the end of the row (the
 * pattern of Gmail, Jira and GitHub), so no section is ever hidden off the edge; the current tab always shows, in the
 * row or as the More button's name. On a phone the row scrolls sideways instead.
 */
export function TabRow({ tab, setTab, counts }: { tab: Tab; setTab: (t: Tab) => void; counts: Partial<Record<Tab, Count>> }) {
  const box = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(TOP_ORDER.length);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const calc = () => {
      const w = box.current?.clientWidth ?? 0;
      const items = [...(measure.current?.children ?? [])] as HTMLElement[];
      if (!w || !items.length || window.innerWidth < 640) { setFit(TOP_ORDER.length); return; }
      const widths = items.map((e) => e.offsetWidth + 4);
      const total = widths.reduce((a, b) => a + b, 0);
      if (total <= w) { setFit(TOP_ORDER.length); return; }
      let used = 150, n = 0; // room for "More: Complaints ▾"
      while (n < widths.length && used + widths[n] <= w) used += widths[n++];
      setFit(Math.max(3, n));
    };
    calc();
    const ro = new ResizeObserver(calc);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [counts]);
  const shown = TOP_ORDER.slice(0, fit), rest = TOP_ORDER.slice(fit);
  const restOn = rest.includes(tab);
  const restCount = rest.reduce<Count | null>((a, k) => { const c = counts[k]; if (!c) return a; return { n: (a?.n ?? 0) + c.n, tone: a?.tone === "red" || c.tone === "red" ? "red" : a?.tone === "gold" || c.tone === "gold" ? "gold" : "plain" }; }, null);
  const btn = (k: Tab) => {
    const c = counts[k], on = tab === k;
    return (
      <button key={k} type="button" onClick={() => setTab(k)} aria-current={on ? "page" : undefined} title={`${tabLabel(k)} (g then ${TAB_LIST.find((x) => x.k === k)?.key})`}
        className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-xl px-3.5 py-2 text-sm font-semibold ${on ? "bg-page text-ink" : "text-mint-200 hover:text-white"}`}>
        {SHORT[k] ?? tabLabel(k)}{c && <span className={badge(c, on)}>{c.n}</span>}
      </button>
    );
  };
  return (
    <div ref={box} className="relative px-3 sm:px-4">
      <div ref={measure} aria-hidden className="pointer-events-none invisible absolute flex gap-1">{TOP_ORDER.map((k) => <span key={k} className="flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2 text-sm font-semibold">{SHORT[k] ?? tabLabel(k)}{counts[k] && <span className="min-w-5 px-1.5 text-[11px]">{counts[k]!.n}</span>}</span>)}</div>
      <nav className="flex gap-1 overflow-x-auto [scrollbar-width:none] sm:overflow-visible" aria-label="Control tower sections">
        {shown.map(btn)}
        {rest.length > 0 && (
          <div className="relative shrink-0">
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" aria-current={restOn ? "page" : undefined}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-t-xl px-3.5 py-2 text-sm font-semibold ${restOn ? "bg-page text-ink" : "text-mint-200 hover:text-white"}`}>
              {restOn ? `More: ${SHORT[tab] ?? tabLabel(tab)}` : "More"}{restCount && !restOn && <span className={badge(restCount, false)}>{restCount.n}</span>}<span aria-hidden className="text-[10px]">▾</span>
            </button>
            {open && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
                <div role="menu" className="absolute right-0 top-10 z-50 w-60 overflow-hidden rounded-xl bg-surface py-1 text-ink shadow-sh3 ring-1 ring-line">
                  {rest.map((k) => {
                    const t = TAB_LIST.find((x) => x.k === k)!, c = counts[k];
                    return (
                      <button key={k} type="button" role="menuitem" onClick={() => { setOpen(false); setTab(k); }} aria-current={tab === k ? "page" : undefined}
                        className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-surface-2 ${tab === k ? "font-bold text-ink" : "text-ink-2"}`}>
                        <TIcon name={t.icon} size={16} />{t.label}
                        <span className="ml-auto flex items-center gap-2">{c && <span className={badge(c, true)}>{c.n}</span>}<kbd className="t-micro rounded border border-line-2 px-1">g {t.key}</kbd></span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </nav>
    </div>
  );
}

/** Icons the shared set doesn't have. */
const EXTRA: Record<string, string> = {
  board: '<rect x="3" y="3" width="5" height="18" rx="1.5"/><rect x="10" y="3" width="5" height="12" rx="1.5"/><rect x="17" y="3" width="4" height="8" rx="1.5"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-7"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  collapse: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M15 9l-3 3 3 3"/>',
  expand: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M13 9l3 3-3 3"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  print: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  mute: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M23 9l-6 6M17 9l6 6"/>',
  desktop: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
};
export function TIcon({ name, size = 18, className = "" }: { name: string; size?: number; className?: string }) {
  if (!EXTRA[name]) return <Icon name={name} size={size} className={className} />;
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} dangerouslySetInnerHTML={{ __html: EXTRA[name] }} />;
}

/** Counts shown on the navigation: what is waiting for a person in each section. */
export function navCounts(snap: Snap | null): Partial<Record<Tab, Count>> {
  if (!snap) return {};
  const red = snap.problems.filter((p) => p.level === "red").length;
  const open = snap.problems.filter((p) => p.level !== "grey").length;
  const out: Partial<Record<Tab, Count>> = {};
  if (open) out.queue = { n: open, tone: red ? "red" : "gold" };
  if (snap.chatsWaiting) out.chat = { n: snap.chatsWaiting, tone: "gold" };
  if (snap.returns.length) out.returns = { n: snap.returns.length, tone: "plain" };
  if (snap.stats.live) out.board = { n: snap.stats.live, tone: "plain" };
  return out;
}

type Item = { id: string; group: string; label: string; hint?: string; icon: string; dot?: string; keys?: string; run: () => void };

/**
 * ⌘K: one box to go anywhere. Type a section name, an order number, a customer's or pharmacy's name, a rider or an
 * area; or a command (sound, theme, print, sign out). Arrow keys move, Enter opens, Esc closes.
 */
export function Palette({ open, close, snap, go, openOrder, actions, views, tab, applyView }: {
  open: boolean; close: () => void; snap: Snap | null; go: (t: Tab) => void; openOrder: (id: string) => void;
  views: View[]; tab: Tab; applyView: (v: View) => void;
  actions: { id: string; label: string; icon: string; hint?: string; keys?: string; run: () => void }[];
}) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { if (open) { setQ(""); setI(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    const s = q.trim();
    // The most urgent problem first when the box is empty: the one thing to do next.
    if (!s && snap) {
      const next = [...snap.problems].filter((p) => p.level === "red" && p.orderId && !snap.claims[p.id]).sort((a, b) => a.since - b.since)[0];
      if (next) out.push({ id: `next:${next.id}`, group: "Next up", label: `${RULE_NAME[next.rule] ?? next.title} · #${next.orderId}`, hint: "Oldest urgent problem nobody has taken", icon: "alert", dot: LEVEL.red.dot, run: () => openOrder(next.orderId) });
    }
    // Saved views: this section's when the box is empty, any that match when typing.
    for (const v of views.filter((v) => (s ? textMatch(s, v.name, tabLabel(v.tab), v.shared ? "team" : "") : v.tab === tab)).slice(0, 8)) {
      out.push({ id: `v:${v.id}`, group: "Saved views", label: v.name, hint: `${tabLabel(v.tab)}${v.shared ? ` · team view by ${v.byName}` : " · yours"}`, icon: "star", run: () => applyView(v) });
    }
    for (const t of TAB_LIST) if (!s || textMatch(s, t.label, t.group)) out.push({ id: `tab:${t.k}`, group: "Go to", label: t.label, hint: t.group, icon: t.icon, keys: `g ${t.key}`, run: () => go(t.k) });
    if (s && snap) {
      const worst = (id: string) => { const ps = snap.problems.filter((p) => p.orderId === id); return ps.some((p) => p.level === "red") ? "red" : ps.some((p) => p.level === "amber") ? "amber" : null; };
      const found = snap.orders.filter((o) => textMatch(s.replace(/^#/, ""), o.id, o.name, o.phName, o.address?.line, o.address?.pin, o.rider?.name, o.phone.slice(-4), ...o.via.map((v) => v.name)));
      for (const o of found.slice(0, 8)) {
        const w = worst(o.id);
        out.push({ id: `o:${o.id}`, group: `Orders · ${found.length}`, label: `#${o.id} · ${o.name}`, hint: `${o.status === "cancelled" ? "Cancelled" : STAGE[o.stage]} · ${o.phName}${o.rider ? ` · ${o.rider.name}` : ""}`, icon: "bag", dot: w ? LEVEL[w].dot : undefined, run: () => openOrder(o.id) });
      }
      const phs = snap.pharmacies.filter((p) => textMatch(s, p.name, p.area)).slice(0, 4);
      for (const p of phs) out.push({ id: `ph:${p.id}`, group: "Pharmacies", label: p.name, hint: p.area, icon: "store", run: () => go("pharmacies") });
      const rs = snap.riders.filter((r) => textMatch(s, r.name)).slice(0, 4);
      for (const r of rs) out.push({ id: `r:${r.name}`, group: "Riders", label: r.name, hint: "Open the Riders tab", icon: "scooter", run: () => go("riders") });
    }
    for (const a of actions) if (!s || textMatch(s, a.label, a.hint)) out.push({ ...a, id: `a:${a.id}`, group: "Commands" });
    return out;
  }, [q, snap, go, openOrder, actions, views, tab, applyView]);

  useEffect(() => { setI(0); }, [q]);
  useEffect(() => { list.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" }); }, [i]);
  if (!open) return null;
  const pick = (it?: Item) => { if (!it) return; close(); it.run(); };
  let last = "";
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/40 px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div role="dialog" aria-modal="true" aria-label="Search and commands" className="w-full max-w-xl overflow-hidden rounded-2xl bg-surface shadow-sh3 ring-1 ring-line">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Icon name="search" size={18} className="text-muted" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search orders, customers, pharmacies, riders, or type a command…"
            className="h-14 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted" aria-label="Search" role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={items[i] ? `pi-${i}` : undefined}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
              else if (e.key === "Enter") { e.preventDefault(); pick(items[i]); }
              else if (e.key === "Escape") { e.preventDefault(); close(); }
            }} />
          <kbd className="t-micro rounded border border-line-2 px-1.5 py-0.5 text-muted">Esc</kbd>
        </div>
        <ul ref={list} id="palette-list" role="listbox" className="max-h-[55vh] overflow-y-auto p-2">
          {items.length === 0 && <li className="t-caption px-3 py-8 text-center text-muted">Nothing matches “{q}”. Try an order number, a name or an area.</li>}
          {items.map((it, n) => {
            const head = it.group !== last; last = it.group;
            return (
              <li key={it.id}>
                {head && <p className="t-eyebrow px-3 pb-1 pt-3 text-[10px] text-muted first:pt-1">{it.group}</p>}
                <button type="button" id={`pi-${n}`} data-i={n} role="option" aria-selected={n === i} onMouseMove={() => setI(n)} onClick={() => pick(it)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${n === i ? "bg-mint-100 text-ink" : "text-ink-2"}`}>
                  <span className="relative"><TIcon name={it.icon} size={18} className="text-green-700" />{it.dot && <span className={`absolute -right-1 -top-1 size-2.5 rounded-full ring-2 ring-surface ${it.dot}`} />}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-ink">{it.label}</span>{it.hint && <span className="t-caption block truncate text-muted">{it.hint}</span>}</span>
                  {it.keys && <span className="flex gap-1">{it.keys.split(" ").map((k, j) => <kbd key={j} className="t-micro min-w-5 rounded border border-line-2 bg-surface-2 px-1 text-center text-muted">{k}</kbd>)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="t-caption flex flex-wrap gap-x-4 gap-y-1 border-t border-line bg-surface-2 px-4 py-2 text-muted">
          <span><kbd className="font-semibold">↑↓</kbd> move</span><span><kbd className="font-semibold">Enter</kbd> open</span><span><kbd className="font-semibold">?</kbd> all shortcuts</span>
        </div>
      </div>
    </div>
  );
}

/** Every keyboard shortcut on one sheet (press ?). */
export function Shortcuts({ open, close }: { open: boolean; close: () => void }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [open, close]);
  if (!open) return null;
  const general: [string, string][] = [["⌘ K  or  /", "Search and commands"], ["?", "This sheet"], ["Esc", "Close the order panel or a dialog"], ["g  then  a letter", "Go to a section (right)"], ["j  /  k", "Problems: next / previous"], ["Enter", "Problems: open the chosen one"], ["c", "Problems: claim the chosen one"]];
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 px-4" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-surface p-5 shadow-sh3 ring-1 ring-line">
        <div className="mb-4 flex items-center"><h2 className="t-h3">Keyboard shortcuts</h2><button type="button" onClick={close} className="ml-auto rounded-lg p-1.5 text-muted hover:bg-surface-2" aria-label="Close"><Icon name="x" size={18} /></button></div>
        <p className="t-caption mb-3 text-muted">Shortcuts never fire while you are typing in a box.</p>
        <div className="grid gap-6 sm:grid-cols-2">
          <dl className="space-y-1.5">{general.map(([k, v]) => <div key={k} className="flex items-center justify-between gap-3 text-sm"><dt className="text-ink-2">{v}</dt><dd><kbd className="t-micro rounded border border-line-2 bg-surface-2 px-1.5 py-0.5">{k}</kbd></dd></div>)}</dl>
          <dl className="space-y-1.5">{TAB_LIST.map((t) => <div key={t.k} className="flex items-center justify-between gap-3 text-sm"><dt className="text-ink-2">{t.label}</dt><dd><kbd className="t-micro rounded border border-line-2 bg-surface-2 px-1.5 py-0.5">g {t.key}</kbd></dd></div>)}</dl>
        </div>
      </div>
    </div>
  );
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
};

/** Global keys: ⌘K or / opens search, ? the sheet, g then a letter jumps to a section. */
export function useShortcuts(h: { palette: () => void; help: () => void; go: (t: Tab) => void; blocked: boolean }) {
  const ref = useRef(h); ref.current = h;
  useEffect(() => {
    let g = 0;
    const k = (e: KeyboardEvent) => {
      const c = ref.current;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); c.palette(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || c.blocked) return;
      if (Date.now() - g < 1200) {
        g = 0;
        const t = TAB_LIST.find((x) => x.key === e.key.toLowerCase());
        if (t) { e.preventDefault(); c.go(t.k); }
        return;
      }
      if (e.key === "/") { e.preventDefault(); c.palette(); }
      else if (e.key === "?") { e.preventDefault(); c.help(); }
      else if (e.key === "g") g = Date.now();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
}

/** "Live", or how long since the last good refresh when the connection is struggling. */
export function LiveDot({ at, stale }: { at: number | null; stale: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 5000); return () => clearInterval(t); }, []);
  const age = at ? Math.round((Date.now() - at) / 1000) : null;
  const bad = stale || (age !== null && age > 45);
  const text = age === null ? "Connecting…" : bad ? `Reconnecting · last update ${age < 60 ? `${age}s` : `${Math.round(age / 60)} min`} ago` : "Live";
  return (
    <span className={`t-caption inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${bad ? "bg-gold-100 text-gold-ink" : "bg-mint-100 text-green-700"}`} title={age !== null ? `Updated ${age}s ago. Changes arrive at once; a full refresh runs every 15 seconds.` : undefined} role="status">
      <span className="relative flex size-2">{!bad && <span className="absolute inline-flex size-full animate-ping rounded-full bg-green opacity-60" />}<span className={`relative inline-flex size-2 rounded-full ${bad ? "bg-gold" : "bg-green"}`} /></span>
      {text}
    </span>
  );
}
