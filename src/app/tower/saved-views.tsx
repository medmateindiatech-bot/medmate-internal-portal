"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui";
import { field } from "./kit";
import { URL_EVENT } from "./grid";
import type { Tab } from "./shell";

/**
 * Saved views: the filters of one section kept under a name, for yourself or shared with the team, and one of them
 * picked as the view a section opens with. The bar sits at the top of every section; ⌘K finds views too.
 */
export type View = { id: string; tab: Tab; name: string; params: string; by: string; byName: string; shared: boolean; at: number; updatedAt: number; mine: boolean; canEdit: boolean };
export type ViewsData = { items: View[]; defaults: Partial<Record<Tab, string>>; canShare: boolean };

/** The filter part of an address, in a fixed order so two can be compared. */
export const filterParams = (search: string) => {
  const p = new URLSearchParams(search);
  p.delete("tab"); p.delete("order");
  p.sort();
  return p.toString();
};
const norm = (params: string) => filterParams(params);

export async function viewsPost(body: Record<string, unknown>): Promise<ViewsData & { error?: string }> {
  const r = await fetch("/api/tower/views", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const d = (await r?.json().catch(() => null)) ?? {};
  return r?.ok ? d : { ...d, error: d.error ?? "No connection" };
}

/** The current filters, kept up to date as screens change them. */
function useCurrentParams() {
  const [p, setP] = useState(() => (typeof window === "undefined" ? "" : filterParams(window.location.search)));
  useEffect(() => {
    const read = () => setP(filterParams(window.location.search));
    read();
    window.addEventListener(URL_EVENT, read);
    window.addEventListener("popstate", read);
    return () => { window.removeEventListener(URL_EVENT, read); window.removeEventListener("popstate", read); };
  }, []);
  return p;
}

export function ViewsBar({ tab, data, setData, apply, clear, toast }: {
  tab: Tab; data: ViewsData | null; setData: (d: ViewsData) => void; apply: (v: View) => void; clear: () => void; toast: (m: string) => void;
}) {
  const cur = useCurrentParams();
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => { setLast(null); setMenu(null); setSaving(false); }, [tab]);
  if (!data) return null;
  const list = data.items.filter((v) => v.tab === tab);
  const start = data.defaults[tab];
  const match = list.find((v) => norm(v.params) === cur);
  const lastView = list.find((v) => v.id === last);
  // Whichever view is on screen (clicked, opened as the start view or from a link) is the one "changed" refers to.
  if (match && match.id !== last) queueMicrotask(() => setLast(match.id));
  const changed = !match && lastView && lastView.canEdit && cur;
  const act = async (body: Record<string, unknown>, ok: string) => {
    const d = await viewsPost(body);
    if (d.error) { toast(d.error); return false; }
    setData({ items: d.items, defaults: d.defaults, canShare: d.canShare }); toast(ok); return true;
  };
  const pick = (v: View) => { setLast(v.id); setMenu(null); apply(v); };
  const count = cur ? new URLSearchParams(cur).size : 0;

  return (
    <div className="mb-3 flex flex-wrap items-center gap-1.5" aria-label="Saved views">
      <span className="t-eyebrow mr-1 text-[10px] text-muted">Views</span>
      <button type="button" onClick={() => { setLast(null); clear(); }} aria-pressed={!cur}
        className={`h-7 rounded-full px-3 text-[12.5px] font-semibold ${!cur ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2 hover:border-green"}`}>Everything</button>
      {list.map((v) => {
        const on = match?.id === v.id;
        return (
          <span key={v.id} className={`relative inline-flex h-7 items-center rounded-full text-[12.5px] font-semibold ${on ? "bg-forest text-white" : "border border-line-2 bg-surface text-ink-2 hover:border-green"}`}>
            <button type="button" onClick={() => pick(v)} aria-pressed={on} className="flex h-full items-center gap-1 pl-3 pr-1.5" title={`${v.shared ? `Team view by ${v.byName}` : "Only you see this"}${start === v.id ? " · opens when you come to this section" : ""}`}>
              {start === v.id && <span aria-label="Start view" className={on ? "text-gold" : "text-gold-ink"}>★</span>}
              {v.name}
              {v.shared && <span className={`t-micro rounded px-1 ${on ? "bg-white/20" : "bg-surface-2 text-muted"}`}>Team</span>}
            </button>
            <button type="button" onClick={() => setMenu(menu === v.id ? null : v.id)} aria-label={`More for ${v.name}`} aria-expanded={menu === v.id} className={`flex h-full items-center rounded-r-full pl-0.5 pr-2 ${on ? "text-white/80" : "text-muted"}`}>
              <Icon name="chev-d" size={14} />
            </button>
            {menu === v.id && <ViewMenu v={v} cur={cur} isStart={start === v.id} canShare={data.canShare} close={() => setMenu(null)} act={act} />}
          </span>
        );
      })}
      {changed && (
        <span className="t-caption inline-flex items-center gap-2 rounded-full bg-gold-100 px-3 py-1 font-semibold text-gold-ink">
          “{lastView.name}” changed
          <button type="button" className="underline" onClick={() => void act({ action: "update", id: lastView.id, params: cur }, `Saved “${lastView.name}”`)}>Save</button>
          <button type="button" className="underline" onClick={() => apply(lastView)}>Undo</button>
        </span>
      )}
      {cur && !match && !saving && (
        <button type="button" onClick={() => setSaving(true)} className="flex h-7 items-center gap-1 rounded-full border border-dashed border-green px-3 text-[12.5px] font-semibold text-green-700 hover:bg-mint-50">
          <Icon name="plus" size={14} />Save view{count ? ` (${count} filter${count === 1 ? "" : "s"})` : ""}
        </button>
      )}
      {!cur && list.length === 0 && <span className="t-caption text-muted">Set filters, then save them as a view for you or the team.</span>}
      {saving && <SaveForm canShare={data.canShare} close={() => setSaving(false)} save={async (name, shared, startIt) => {
        const d = await viewsPost({ action: "save", tab, name, params: cur, shared });
        if (d.error) { toast(d.error); return; }
        const id = (d as unknown as { view: View }).view?.id;
        let final: ViewsData = d;
        if (startIt && id) { const d2 = await viewsPost({ action: "default", tab, id }); if (!d2.error) final = d2; }
        setData({ items: final.items, defaults: final.defaults, canShare: final.canShare });
        setLast(id ?? null); setSaving(false);
        toast(shared ? `Saved “${name}” for the team` : `Saved “${name}”`);
      }} />}
      {cur && <button type="button" className="t-caption ml-auto font-semibold text-green-700 underline" onClick={() => void navigator.clipboard?.writeText(window.location.href).then(() => toast("Link copied: it opens these filters"), () => toast("Couldn't copy; use the address bar"))}>Copy link to these filters</button>}
    </div>
  );
}

function SaveForm({ canShare, close, save }: { canShare: boolean; close: () => void; save: (name: string, shared: boolean, start: boolean) => Promise<void> }) {
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const [start, setStart] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const go = async () => { if (name.trim().length < 2 || busy) return; setBusy(true); await save(name.trim(), shared, start); setBusy(false); };
  return (
    <form className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1.5 shadow-sh1" onSubmit={(e) => { e.preventDefault(); void go(); }} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <input ref={ref} className={`${field} h-8 w-56`} value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder="Name, e.g. Koramangala late" aria-label="View name" />
      {canShare && <label className="t-caption flex items-center gap-1.5 text-ink-2"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />Share with the team</label>}
      <label className="t-caption flex items-center gap-1.5 text-ink-2"><input type="checkbox" checked={start} onChange={(e) => setStart(e.target.checked)} />Open this section with it</label>
      <button type="submit" disabled={name.trim().length < 2 || busy} className="h-8 rounded-lg bg-forest px-3 text-[13px] font-semibold text-white disabled:opacity-50">Save</button>
      <button type="button" onClick={close} className="t-caption font-semibold text-muted underline">Cancel</button>
    </form>
  );
}

function ViewMenu({ v, cur, isStart, canShare, close, act }: {
  v: View; cur: string; isStart: boolean; canShare: boolean; close: () => void; act: (body: Record<string, unknown>, ok: string) => Promise<boolean>;
}) {
  const [rename, setRename] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const item = "flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-ink-2 hover:bg-surface-2";
  const run = async (body: Record<string, unknown>, ok: string) => { if (await act(body, ok)) close(); };
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={close} />
      <div role="menu" className="absolute left-0 top-8 z-50 w-72 overflow-hidden rounded-xl bg-surface py-1 font-normal shadow-sh3 ring-1 ring-line">
        <p className="t-caption border-b border-line px-3 py-1.5 text-muted">{v.shared ? `Team view by ${v.mine ? "you" : v.byName}` : "Only you see this view"} · {new URLSearchParams(v.params).size} filter{new URLSearchParams(v.params).size === 1 ? "" : "s"}</p>
        <button type="button" role="menuitem" className={item} onClick={() => void run({ action: "default", tab: v.tab, id: isStart ? null : v.id }, isStart ? "This section now opens with everything" : `This section now opens with “${v.name}”`)}>
          <span className="w-4 text-gold-ink">★</span>{isStart ? "Stop opening with this view" : "Open this section with it"}
        </button>
        {v.canEdit && cur && cur !== filterParams(v.params) && <button type="button" role="menuitem" className={item} onClick={() => void run({ action: "update", id: v.id, params: cur }, `“${v.name}” now has the current filters`)}><Icon name="refill" size={15} />Replace with the current filters</button>}
        {v.canEdit && (rename === null
          ? <button type="button" role="menuitem" className={item} onClick={() => setRename(v.name)}><Icon name="edit" size={15} />Rename</button>
          : <form className="flex gap-1.5 px-3 py-1.5" onSubmit={(e) => { e.preventDefault(); void run({ action: "update", id: v.id, name: rename }, "Renamed"); }}>
              <input autoFocus className={`${field} h-8 flex-1`} value={rename} onChange={(e) => setRename(e.target.value.slice(0, 40))} aria-label="New name" />
              <button type="submit" className="rounded-lg bg-forest px-2.5 text-[12px] font-semibold text-white">Save</button>
            </form>)}
        {v.mine && canShare && <button type="button" role="menuitem" className={item} onClick={() => void run({ action: "update", id: v.id, shared: !v.shared }, v.shared ? "Only you see it now" : "Shared with the team")}><Icon name="share" size={15} />{v.shared ? "Make it private" : "Share with the team"}</button>}
        <button type="button" role="menuitem" className={item} onClick={() => {
          const u = new URL(window.location.origin + window.location.pathname); u.search = `tab=${v.tab}${v.params ? `&${v.params}` : ""}`;
          void navigator.clipboard?.writeText(u.href).then(() => { close(); }, () => close());
        }}><Icon name="share" size={15} />Copy link</button>
        {v.canEdit && (!sure
          ? <button type="button" role="menuitem" className={`${item} border-t border-line text-red`} onClick={() => setSure(true)}><Icon name="trash" size={15} />Remove</button>
          : <div className="flex items-center gap-2 border-t border-line px-3 py-1.5 text-[13px]"><span className="text-red">Remove “{v.name}”{v.shared ? " for everyone" : ""}?</span>
              <button type="button" className="ml-auto rounded-lg bg-red px-2.5 py-1 text-[12px] font-semibold text-white" onClick={() => void run({ action: "delete", id: v.id }, "View removed")}>Remove</button>
              <button type="button" className="t-caption underline" onClick={() => setSure(false)}>Keep</button></div>)}
      </div>
    </>
  );
}
