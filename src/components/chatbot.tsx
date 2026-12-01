"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, ProductArt, useDialog } from "@/components/ui";
import { telHref, waHref, SUPPORT_HOURS } from "@/lib/contact";
import { COUPONS, EXPRESS_FEE, HANDLING, SECOND_PICKUP_FEE, inr, pharmacy, product } from "@/lib/data";
import { REQUEST_EXAMPLE, REQUEST_REPLY } from "@/lib/requests";
import { search } from "@/lib/search";
import { STAGES, orderStage, useApp, type Order } from "@/lib/store";

/**
 * MedMate chat: a rule-based helper for orders, prescriptions, delivery, offers and finding products.
 * It never gives medical advice (dose, whether to take something, symptoms): it sends those to the pharmacist or a
 * registered doctor, and shows emergency numbers when a message sounds like an emergency. No AI model, nothing leaves the phone.
 */

type LinkBtn = { label: string; href: string };
type Msg = { from: "bot" | "me"; text: string; links?: LinkBtn[]; products?: string[] };

const KEY = "medmate-chat";
const QUICK = ["Track my order", "Upload prescription", "Medicine not available", "Delivery charges", "Offers", "Talk to support"];

const has = (t: string, re: RegExp) => re.test(t);
const EMERGENCY = /chest pain|can'?t breathe|cannot breathe|breathless|unconscious|fainted|seizure|fits|heavy bleeding|bleeding a lot|stroke|heart attack|poison|overdose|swallowed|snake ?bite|suicid|kill myself|end my life|self.?harm/i;
const MEDICAL = /\b(dose|dosage|how (much|many)|should i take|can i take|safe (to|for|in)|side ?effects?|pregnan|breast ?feed|interact|instead of|substitute|which (medicine|tablet)|what (medicine|tablet)|suggest (a )?(medicine|tablet)|cure|treat(ment)?|diagnos)/i;

function supportLinks(): LinkBtn[] {
  const out: LinkBtn[] = [];
  if (waHref()) out.push({ label: "WhatsApp support", href: waHref("Hi MedMate, I need help with") });
  if (telHref) out.push({ label: "Call support", href: telHref });
  out.push({ label: "Help centre", href: "/help" });
  return out;
}

function active(orders: Order[]) {
  const now = Date.now();
  return orders.filter((o) => o.status !== "cancelled" && orderStage(o, now) < 3);
}

function reply(raw: string, ctx: { authed: boolean; orders: Order[] }): Msg {
  const t = raw.trim().toLowerCase();
  if (has(t, EMERGENCY))
    return {
      from: "bot",
      text: /suicid|kill myself|end my life|self.?harm/i.test(t)
        ? "I’m sorry you’re going through this. Please talk to someone right now: call Tele-MANAS on 14416 (free, 24×7), or 112 if you are in danger. You are not alone."
        : "This sounds like an emergency. Please call 112 (or 108 for an ambulance) now, or go to the nearest hospital. Don’t wait for a delivery.",
      links: [{ label: "Call 112", href: "tel:112" }, { label: "Call 108", href: "tel:108" }, ...(/suicid|kill myself|end my life|self.?harm/i.test(t) ? [{ label: "Call 14416", href: "tel:14416" }] : [])],
    };
  if (/^(hi|hello|hey|namaste|hii+|good (morning|evening|afternoon))\b/.test(t))
    return { from: "bot", text: "Hello! I can help you track an order, upload a prescription, check delivery charges and offers, or find a product. What do you need?" };
  if (has(t, /track|where is my order|order status|my order|delivery status|when will|not (yet )?(arrived|delivered)|late/)) {
    if (!ctx.authed) return { from: "bot", text: "Log in to see your orders. I’ll show live status once you’re signed in.", links: [{ label: "Log in", href: "/login" }] };
    const live = active(ctx.orders);
    if (!live.length) return { from: "bot", text: "You have no order in progress right now.", links: [{ label: "My orders", href: "/orders" }] };
    const o = live[0];
    const st = STAGES[orderStage(o, Date.now())];
    return {
      from: "bot",
      text: `Order #${o.id} from ${pharmacy(o.phId).name}: ${st.title.toLowerCase()}. ${st.sub}.${live.length > 1 ? ` You have ${live.length} orders in progress.` : ""}`,
      links: [{ label: "Track order", href: `/track/${o.id}` }, ...(live.length > 1 ? [{ label: "All orders", href: "/orders" }] : [])],
    };
  }
  if (has(t, /not available|out of stock|unavailable|can'?t find|cannot find|not found|source|arrange|request (a )?medicine|get (me )?(this|a) medicine|travel|new city|another city|out of town/))
    return { from: "bot", text: `If no pharmacy near you has a medicine, send a request: ask for it as soon as possible or pick a date and time. ${REQUEST_REPLY} ${REQUEST_EXAMPLE}`, links: [{ label: "Request a medicine", href: "/request-medicine" }, { label: "My requests", href: "/requests" }] };
  if (has(t, /cancel/))
    return { from: "bot", text: "You can cancel free of charge until the pharmacy starts packing. Open the order and tap Cancel order. Orders are Cash on Delivery, so nothing has been charged.", links: [{ label: "My orders", href: "/orders" }] };
  if (has(t, /refund|return|money back|wrong item|damaged|broken|missing item|expired/))
    return { from: "bot", text: "With Cash on Delivery nothing is charged before the medicines reach you; anything paid online is refunded to the same method. If an item is wrong, damaged, missing or near expiry, open the order and tap Help, or contact support.", links: [{ label: "My orders", href: "/orders" }, ...supportLinks()] };
  if (has(t, /consult|doctor|e-?prescription/))
    return { from: "bot", text: "Need a consultation? Place your order and a registered doctor calls you. The doctor decides independently whether a prescription is right for you; if not, you can cancel before packing at no charge.", links: [{ label: "Need a consultation?", href: "/consult" }] };
  if (has(t, /prescri|\brx\b|upload/))
    return { from: "bot", text: "Prescription medicines are dispensed only against a valid prescription. Upload a clear photo or PDF at checkout or here, or place the order and ask for a consultation with a registered doctor.", links: [{ label: "Upload prescription", href: "/upload-rx" }, { label: "My prescriptions", href: "/prescriptions" }] };
  if (has(t, /deliver|charge|fee|how fast|how long|time|express|minimum/))
    return { from: "bot", text: `Delivery charges depend on the pharmacy and its distance; several have no delivery fee above a set order value. A ${inr(HANDLING)} handling fee applies to every order. Express adds ${inr(EXPRESS_FEE)}, and a second pickup adds ${inr(SECOND_PICKUP_FEE)}. Checkout shows every option with its time and total before you order.`, links: [{ label: "Pharmacies near you", href: "/pharmacies" }] };
  if (has(t, /offer|coupon|discount|promo|code|cashback/))
    return { from: "bot", text: `Current codes: ${Object.values(COUPONS).map((c) => `${c.code} (${c.desc.toLowerCase()})`).join("; ")}. One coupon per order, and prescription medicines are never discounted.`, links: [{ label: "All offers", href: "/offers" }] };
  if (has(t, /pay|upi|card|cash|cod/))
    return { from: "bot", text: "Right now every order is Cash on Delivery: you pay the rider when your medicines arrive. UPI and cards are coming soon." };
  if (has(t, /remind|schedule|dose time|alarm/))
    return { from: "bot", text: "Medicine dosage reminder keeps your family’s medicine times and refills. Reminders show while the app is open.", links: [{ label: "Medicine dosage reminder", href: "/schedule" }] };
  if (has(t, /address|location|pincode|deliver to|area/))
    return { from: "bot", text: "We deliver in Bengaluru. You can add or change your delivery address any time.", links: [{ label: "Delivery address", href: "/location" }] };
  if (has(t, /support|human|agent|call|complain|help|talk to/))
    return { from: "bot", text: `Our team is available ${SUPPORT_HOURS}.`, links: supportLinks() };
  if (has(t, /genuine|fake|original|licen[cs]e|pharmacist/))
    return { from: "bot", text: "Every order is packed by a licensed partner pharmacy and checked by its registered pharmacist. Each pharmacy’s drug licence and pharmacist are shown at checkout.", links: [{ label: "Pharmacies near you", href: "/pharmacies" }] };
  const medical = has(t, MEDICAL);
  const found = search(raw).hits.slice(0, 3);
  if (medical)
    return {
      from: "bot",
      text: "I can’t give medical advice about doses, side effects or which medicine to take. Please ask the pharmacist when your order is packed, or talk to a registered doctor." + (found.length ? " Here are matching products if you already know what you need:" : ""),
      links: [{ label: "Need a consultation?", href: "/consult" }],
      products: found.map((p) => p.id),
    };
  if (found.length)
    return { from: "bot", text: `Here’s what I found for “${raw.trim()}”.`, products: found.map((p) => p.id), links: [{ label: "See all results", href: `/search?q=${encodeURIComponent(raw.trim())}` }] };
  if (has(t, /find|search|medicine|tablet|syrup|buy/))
    return { from: "bot", text: "Type the medicine or brand name (for example “Dolo 650”) and I’ll look it up.", links: [{ label: "Open search", href: "/search" }] };
  return { from: "bot", text: "Sorry, I didn’t get that. Try one of these, or type a medicine name.", links: [{ label: "Help centre", href: "/help" }] };
}

const HELLO: Msg = { from: "bot", text: "Hi, I’m MedMate’s chat helper. Ask about orders, prescriptions, delivery or offers, or type a medicine name. I’m automated and not a doctor." };

function ChatPanel({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const ref = useDialog(onClose);
  const [msgs, setMsgs] = useState<Msg[]>([HELLO]);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { try { const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); if (Array.isArray(saved) && saved.length) setMsgs(saved); } catch { /* storage blocked */ } }, []);
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-40))); } catch { /* storage blocked */ } end.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  const send = (q: string) => {
    if (!q.trim()) return;
    setMsgs((m) => [...m, { from: "me", text: q.trim() }, reply(q, { authed: app.authed, orders: app.orders })]);
    setText("");
  };
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-label="MedMate chat" className="fixed inset-0 z-[70] flex items-end justify-center">
      <button type="button" aria-label="Close chat" className="anim-fade absolute inset-0 bg-ink/50" onClick={onClose} />
      <div className="anim-sheet relative flex h-[86dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-3xl bg-mint-50 shadow-sh3">
        <header className="flex items-center gap-3 bg-forest px-4 py-3 text-white">
          <span className="flex size-10 items-center justify-center rounded-full bg-gold text-forest"><Icon name="chat" size={20} /></span>
          <span className="min-w-0 flex-1"><span className="t-title block">MedMate chat</span><span className="t-caption block text-mint-200">Automated help · not a doctor</span></span>
          <button type="button" aria-label="Close chat" onClick={onClose} className="flex size-11 items-center justify-center rounded-full bg-white/10"><Icon name="x" /></button>
        </header>
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
          {msgs.map((m, i) => (
            <div key={i} className={`flex flex-col gap-2 ${m.from === "me" ? "items-end" : "items-start"}`}>
              <p className={`t-body max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 ${m.from === "me" ? "rounded-br-md bg-green text-white" : "rounded-bl-md bg-surface text-ink shadow-sh1"}`}>{m.text}</p>
              {m.products && m.products.length > 0 && (
                <div className="flex w-full max-w-[85%] flex-col gap-2">
                  {m.products.map((id) => <ChatProduct key={id} id={id} onOpen={onClose} />)}
                </div>
              )}
              {m.links && m.links.length > 0 && (
                <div className="flex max-w-[90%] flex-wrap gap-2">
                  {m.links.map((l) => (/^(tel:|https?:)/.test(l.href)
                    ? <a key={l.label} href={l.href} target={l.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="t-btn-s flex min-h-10 items-center rounded-full border border-green bg-surface px-3.5 text-green-700">{l.label}</a>
                    : <Link key={l.label} href={l.href} onClick={onClose} className="t-btn-s flex min-h-10 items-center rounded-full border border-green bg-surface px-3.5 text-green-700">{l.label}</Link>))}
                </div>
              )}
            </div>
          ))}
          <div ref={end} />
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto border-t border-line bg-surface px-4 pt-2.5">
          {QUICK.map((q) => <button key={q} type="button" onClick={() => send(q)} className="t-caption h-9 shrink-0 rounded-full border border-line-2 px-3 text-ink-2">{q}</button>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex items-center gap-2 bg-surface px-4 pb-6 pt-2.5">
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type your question or a medicine name" aria-label="Message" maxLength={200} className="t-body h-12 min-w-0 flex-1 rounded-full border border-line-2 bg-mint-50 px-4 outline-none focus:border-green" />
          <button type="submit" aria-label="Send" disabled={!text.trim()} className="press flex size-12 shrink-0 items-center justify-center rounded-full bg-forest text-gold disabled:opacity-40"><Icon name="chev-r" size={24} /></button>
        </form>
      </div>
    </div>
  );
}

function ChatProduct({ id, onOpen }: { id: string; onOpen: () => void }) {
  const p = product(id);
  if (!p) return null;
  return (
    <Link href={`/product/${p.id}`} onClick={onOpen} className="flex items-center gap-3 rounded-2xl bg-surface p-2.5 shadow-sh1">
      <span className="art-bg flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl p-1"><ProductArt p={p} className="size-full" /></span>
      <span className="min-w-0 flex-1">
        <span className="t-title block truncate">{p.name}</span>
        <span className="t-caption block truncate text-muted">{p.rx ? "Prescription needed · " : ""}{p.sub}</span>
      </span>
      <span className="t-title shrink-0 text-forest">{inr(p.price)}</span>
    </Link>
  );
}

/** Chat entry: a tile beside the footer bar (default) or a round button. */
export function ChatButton({ variant = "tile" }: { variant?: "tile" | "round" }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      {variant === "tile" ? (
        <button type="button" onClick={() => setOpen(true)} aria-label="Open MedMate chat" className="press flex h-14 w-[60px] flex-col items-center justify-center rounded-[20px] bg-forest text-white shadow-sh3">
          <Icon name="chat" size={20} className="text-gold" />
          <span className="t-micro">Chat</span>
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} aria-label="Open MedMate chat" className="press pointer-events-auto relative flex size-[52px] items-center justify-center rounded-full bg-forest text-gold shadow-sh3">
          <Icon name="chat" size={24} />
        </button>
      )}
      {open && <ChatPanel onClose={close} />}
    </>
  );
}
