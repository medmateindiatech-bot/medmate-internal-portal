"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Btn, Guard, Icon } from "@/components/ui";
import { useAsk } from "@/components/permission";
import { ASSISTANT_ENABLED } from "@/lib/assistant";
import { COUPONS } from "@/lib/data";
import { useAssistantStatus } from "@/lib/useAssistant";
import { useApp, useBack } from "@/lib/store";
import { markRead, readIds, useNotices, type Item, type Kind } from "@/lib/notices";

const TABS = [["all", "All"], ["orders", "Orders"], ["health", "Health"], ["offers", "Offers"]] as const;
type Tab = (typeof TABS)[number][0];
const TONE: Record<Kind, string> = { orders: "bg-forest text-gold", offers: "bg-gold text-forest", health: "bg-mint-100 text-green-700" };
const EMPTY: Record<Tab, [string, string, string, string]> = {
  all: ["bell", "No updates yet", "Order, prescription and reminder updates show up here.", "/home"],
  orders: ["scooter", "No order updates", "When you place an order, its progress shows up here.", "/home"],
  health: ["pill", "No health updates", "Prescription reviews, doses due and refill reminders show up here.", "/schedule"],
  offers: ["percent", "No offers for you right now", "We only show offers that apply to your account.", "/home"],
};

/** The first-order code is for health products only; say so wherever it appears. */
const tidy = (n: Item): Item => (n.id === "first25" ? { ...n, title: "25% off health products, first order", body: `${COUPONS.MEDMATE25.desc}. Use code MEDMATE25 at checkout. Does not apply to prescription medicines.` } : n);

function NotificationsScreen() {
  const app = useApp();
  const ask = useAsk();
  const { status: live } = useAssistantStatus(ASSISTANT_ENABLED ? 15000 : 0);
  const status = ASSISTANT_ENABLED ? live : null;
  const back = useBack("/home");
  const [tab, setTab] = useState<Tab>("all");
  const [read, setReadState] = useState<string[]>([]);
  useEffect(() => setReadState(readIds()), []);
  const setRead = (ids: string[]) => { setReadState(ids); markRead(ids); };

  // Live items first, then the rest in the order the account produced them.
  const items = useNotices(status).map(tidy).sort((a, b) => Number(!!b.live) - Number(!!a.live));
  const shown = items.filter((n) => tab === "all" || n.kind === tab);
  const isUnread = (n: Item) => !read.includes(n.id);
  const unread = items.filter(isUnread).length;
  const unreadIn = (k: Tab) => items.filter((n) => (k === "all" || n.kind === k) && isUnread(n)).length;
  const perm = app.perms.notifications;
  const [icon, title, text, href] = EMPTY[tab];

  return (
    <main className="flex flex-1 flex-col gap-4 bg-page pb-10">
      <section className="brand-zone rounded-b-[32px] px-4 pb-12 pt-4 text-white">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="press flex size-11 items-center justify-center rounded-full bg-white/10" onClick={back}><Icon name="chev-l" size={20} /></button>
          <h1 className="t-h3 flex-1">Notifications</h1>
          {unread > 0 && <button type="button" onClick={() => setRead([...read, ...items.map((n) => n.id)])} className="t-btn-s flex min-h-11 items-center rounded-lg border border-white/30 px-3">Mark all read</button>}
        </div>
        <p className="t-hero mt-5" aria-live="polite">{unread > 0 ? <>{unread} new <span className="text-gold">{unread === 1 ? "update" : "updates"}</span></> : <>You’re all <span className="text-gold">caught up</span></>}</p>
        <p className="t-body-s mt-1 text-mint-200">Your orders, prescriptions and medicine reminders</p>
      </section>

      <div className="-mt-10 px-4">
        <div className="flex h-12 rounded-2xl bg-surface p-1 shadow-sh2" role="tablist" aria-label="Filter notifications">
          {TABS.map(([k, l]) => {
            const on = tab === k;
            const n = unreadIn(k);
            return (
              <button key={k} type="button" role="tab" aria-selected={on} onClick={() => setTab(k)} className={`t-btn-s flex min-w-0 flex-1 items-center justify-center gap-1 rounded-xl transition-colors duration-200 ${on ? "bg-forest text-white" : "text-ink-2"}`}>
                <span className="truncate">{l}</span>
                {n > 0 && <span className={`t-micro rounded-full px-1.5 ${on ? "bg-gold text-forest" : "bg-gold-50 text-gold-ink"}`} aria-label={`${n} unread`}>{n}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {perm !== "granted" && (perm === "denied" ? (
        <div className="mx-4 flex items-start gap-3 rounded-2xl border border-gold-100 bg-gold-50 p-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-forest text-gold"><Icon name="bell" /></span>
          <span className="min-w-0 flex-1"><span className="t-title block">Alerts are blocked</span><span className="t-caption block text-ink-2">Allow notifications for MedMate in your browser or phone settings to hear when your order moves. Updates still show here.</span></span>
        </div>
      ) : (
        <button type="button" onClick={() => ask("notifications")} className="press mx-4 flex items-center gap-3 rounded-2xl bg-forest p-3.5 text-left text-white">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gold text-forest"><Icon name="bell" /></span>
          <span className="flex-1"><span className="t-title block">Alerts are off</span><span className="t-caption block text-mint-200">Turn on to hear when your order moves</span></span>
          <span className="t-btn-s flex min-h-11 items-center text-gold">Turn on</span>
        </button>
      ))}

      {(["Today", "Earlier"] as const).map((g) => {
        const list = shown.filter((n) => n.group === g);
        if (!list.length) return null;
        return (
          <section key={g} className="flex flex-col gap-2.5 px-4" aria-label={g}>
            <p className="t-eyebrow px-1 text-green-700">{g}</p>
            {list.map((n) => {
              const isRead = !isUnread(n);
              return (
                <Link key={n.id} href={n.href} onClick={() => setRead([...read, n.id])} className={`press flex gap-3 rounded-2xl border p-3.5 ${n.live ? "border-green bg-surface shadow-sh1" : isRead ? "border-mint-200 bg-surface/60" : "border-mint-200 bg-surface"}`}>
                  <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${TONE[n.kind]}`}><Icon name={n.icon} /></span>
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <span className="flex w-full items-center gap-1.5">
                      {!isRead && <span className={`size-2 shrink-0 rounded-full ${n.live ? "animate-pulse bg-red" : "bg-gold"}`} />}
                      {!isRead && <span className="sr-only">Unread:</span>}
                      <span className={`t-title min-w-0 flex-1 truncate ${isRead ? "text-ink-2" : ""}`}>{n.title}</span>
                      <span className={`t-caption shrink-0 ${n.live ? "font-bold text-red" : "text-muted"}`}>{n.when}</span>
                    </span>
                    <span className="t-body-s text-ink-2">{n.body}</span>
                    <span className="t-btn-s flex min-h-6 items-center gap-0.5 text-green">{n.link}<Icon name="chev-r" size={14} /></span>
                  </span>
                </Link>
              );
            })}
          </section>
        );
      })}

      {shown.length === 0 ? (
        <div className="mx-4 flex flex-col items-center gap-3 rounded-3xl border border-mint-200 bg-surface px-6 py-10 text-center">
          <span className="art-bg flex size-20 items-center justify-center rounded-full text-green"><Icon name={icon} size={34} /></span>
          <h2 className="t-h2">{title}</h2>
          <p className="text-muted">{text}</p>
          {tab === "all" ? <Btn href={href} chevron>Order medicines</Btn> : <button type="button" onClick={() => setTab("all")} className="t-btn-s min-h-11 text-green">See all notifications</button>}
        </div>
      ) : (
        <p className="t-caption flex flex-col items-center gap-1 pt-2 text-muted"><Icon name="check" className="text-faint" />That’s everything for now</p>
      )}

      <p className="t-caption flex items-start gap-1.5 px-5 text-muted"><Icon name="info" size={14} className="mt-px shrink-0" />Built from your own account: orders in progress, your prescriptions and your medicine schedule. Past orders are in My orders.</p>
    </main>
  );
}

export default function Notifications() {
  return <Guard><NotificationsScreen /></Guard>;
}
