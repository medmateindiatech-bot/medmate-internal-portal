"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IC } from "@/lib/icons";
import { etaLabel, inr, off, offAt, pharmacy, plural, priceAt, sellers, stocks, type Pack, type Pharmacy, type Product } from "@/lib/data";
import { CONSENT_VERSION, useApp, useCart } from "@/lib/store";

const cv = (c: string) => `var(--color-${c})`;

export function Icon({ name, size = 20, className = "", fill = false }: { name: string; size?: number; className?: string; fill?: boolean }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" aria-hidden
      fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}
      dangerouslySetInnerHTML={{ __html: IC[name] ?? "" }}
    />
  );
}

export function Wordmark({ size = 26, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className="font-bold leading-none tracking-[-0.035em]" style={{ fontSize: size }}>
      <span className={dark ? "text-white" : "text-forest"}>Med</span>
      <span className="text-gold">Mate</span>
    </span>
  );
}

/** PackArt: drawn pack with the name on the label, used until real pack shots exist. */
export function PackArt({ pack, scale = 1 }: { pack: Pack; scale?: number }) {
  const col = cv(pack.color);
  let art;
  if (pack.kind === "bottle")
    art = (
      <div className="flex flex-col items-center">
        <div className="h-[10px] w-6 rounded-[3px]" style={{ background: col }} />
        <div className="flex h-[54px] w-12 items-center rounded-lg border border-line-2 bg-surface p-1">
          <div className="t-tag w-full truncate rounded-[3px] px-0.5 text-center text-white" style={{ background: col }}>{pack.label}</div>
        </div>
      </div>
    );
  else if (pack.kind === "device")
    art = (
      <div className="flex h-14 w-16 flex-col items-center justify-center rounded-lg bg-forest">
        <span className="t-price text-mint">{pack.label}</span>
        <span className="t-tag text-mint-300">Digital</span>
      </div>
    );
  else
    art = (
      <div className="flex flex-col items-center gap-1">
        <div className="h-9 w-20 overflow-hidden rounded-[5px] border border-line-2 bg-surface">
          <div className="h-2" style={{ background: col }} />
          <div className="t-tag truncate px-[5px] pt-0.5 text-ink">{pack.label}</div>
        </div>
        <div className="flex gap-[3px] rounded-md border border-line-2 bg-surface px-[5px] py-[3px]">
          {[0, 1, 2, 3, 4].map((i) => <span key={i} className="size-2 rounded-full" style={{ background: col }} />)}
        </div>
      </div>
    );
  return <div style={{ transform: `scale(${scale})` }}>{art}</div>;
}

type BtnProps = {
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "forest" | "gold" | "soft" | "danger";
  size?: 52 | 48 | 36;
  block?: boolean;
  chevron?: boolean;
  icon?: string;
  disabled?: boolean;
  href?: string;
  onClick?: () => void;
  className?: string;
};
const VARIANT = {
  primary: "bg-green text-white active:bg-green-700",
  secondary: "border-[1.5px] border-green bg-surface text-green",
  ghost: "text-green",
  forest: "bg-forest text-white",
  gold: "bg-gold text-forest",
  soft: "bg-mint-100 text-green-700",
  danger: "border-[1.5px] border-red bg-surface text-red",
};
/** Real pack photo when the product has one, drawn PackArt otherwise. */
export function ProductArt({ p, scale = 1, className = "" }: { p: Product; scale?: number; className?: string }) {
  if (p.img) return <img src={p.img} alt={p.name} loading="lazy" className={`object-contain mix-blend-multiply ${className}`} />;
  return <PackArt pack={p.pack ?? { label: p.name.split(" ")[0], color: "green" }} scale={scale} />;
}

export function Btn({ children, variant = "primary", size = 48, block, chevron, icon, disabled, href, onClick, className = "" }: BtnProps) {
  const big = size >= 44;
  const cls = `press inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${big ? "t-btn rounded-xl px-5" : "t-btn-s rounded-lg px-3.5"} ${
    disabled ? "bg-surface-3 text-muted" : VARIANT[variant]
  } ${block ? "w-full" : ""} ${className}`;
  const inner = (
    <>
      {icon && <Icon name={icon} size={16} />}
      {children}
      {chevron && <Icon name="chev-r" size={16} />}
    </>
  );
  if (href && !disabled) return <Link href={href} onClick={onClick} className={cls} style={{ height: size }}>{inner}</Link>;
  return <button type="button" disabled={disabled} onClick={onClick} className={cls} style={{ height: size }}>{inner}</button>;
}

export function Badge({ children, tone = "mint" }: { children: React.ReactNode; tone?: "mint" | "gold" | "red" | "plain" | "forest" | "goldSoft" }) {
  const t = {
    mint: "bg-mint-100 text-green-700", gold: "bg-gold text-forest", red: "bg-red-bg text-red",
    plain: "bg-surface-2 text-ink-2", forest: "bg-forest text-white", goldSoft: "border border-gold-100 bg-gold-50 text-gold-ink",
  }[tone];
  return <span className={`t-micro inline-flex items-center gap-1 rounded-md px-[7px] py-px ${t}`}>{children}</span>;
}

export function IconTile({ name, tone = "mint", size = 40 }: { name: string; tone?: "mint" | "white" | "gold" | "red"; size?: number }) {
  const t = { mint: "bg-mint-100 text-green-700", white: "bg-surface text-green-700 border border-line", gold: "bg-gold-50 text-gold-ink", red: "bg-red-bg text-red" }[tone];
  return <span className={`flex shrink-0 items-center justify-center rounded-xl ${t}`} style={{ width: size, height: size }}><Icon name={name} /></span>;
}

export function Radio({ on }: { on: boolean }) {
  return (
    <span className={`flex size-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] ${on ? "border-green" : "border-line-2"}`}>
      {on && <span className="size-2.5 rounded-full bg-green" />}
    </span>
  );
}

export function OptionCard({ on, icon, title, sub, right, badge, onClick }: { on: boolean; icon: string; title: string; sub: string; right?: string; badge?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`press flex w-full items-center gap-3 rounded-2xl p-3.5 text-left ${on ? "border-[1.5px] border-green bg-mint-50" : "border border-line bg-surface"}`}>
      <IconTile name={icon} tone={on ? "white" : "mint"} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2"><span className="t-title">{title}</span>{badge && <Badge tone="gold">{badge}</Badge>}</span>
        <span className="t-caption block text-muted">{sub}</span>
      </span>
      {right && <span className="t-btn-s text-green">{right}</span>}
      <Radio on={on} />
    </button>
  );
}

/** `onBack` replaces the default (push `back`, or history back) so a screen can run its own check first, e.g. unsaved changes. */
export function Header({ title, sub, right, back, onBack }: { title: string; sub?: string; right?: React.ReactNode; back?: string; onBack?: () => void }) {
  const router = useRouter();
  return (
    <header className="brand-zone sticky top-0 z-30 flex shrink-0 items-center gap-3 rounded-b-3xl px-4 pb-4 pt-4 text-white">
      <button type="button" aria-label="Back" className="press flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10" onClick={() => (onBack ? onBack() : back ? router.push(back) : router.back())}>
        <Icon name="chev-l" size={20} />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="t-h3 truncate">{title}</h1>
        {sub && <p className="t-caption truncate text-mint-200">{sub}</p>}
      </div>
      {right}
    </header>
  );
}

/** Dark green page top used across the app. `overlap` leaves room for a card that sits over its bottom edge. */
export function BrandHeader({ title, back, onBack, right, overlap = false, children }: { title: string; back?: string; onBack?: () => void; right?: React.ReactNode; overlap?: boolean; children?: React.ReactNode }) {
  const router = useRouter();
  return (
    <section className={`brand-zone rounded-b-[32px] px-4 pt-4 text-white ${overlap ? "pb-20" : "pb-6"}`}>
      <div className="flex items-center gap-3">
        <button type="button" aria-label="Back" className="press flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10" onClick={() => (onBack ? onBack() : back ? router.push(back) : router.back())}><Icon name="chev-l" size={20} /></button>
        <h1 className="t-h3 min-w-0 flex-1 truncate">{title}</h1>
        {right}
      </div>
      {children}
    </section>
  );
}

export function SectionHeader({ a, b, href, label = "See all" }: { a: string; b?: string; href?: string; label?: string }) {
  return (
    <div className="flex w-full min-w-0 flex-1 items-center gap-2">
      <h2 className="t-h1 min-w-0 flex-1">{a} {b && <span className="text-green">{b}</span>}</h2>
      {href && <Link href={href} className="t-body -my-2 flex min-h-10 shrink-0 items-center gap-0.5 text-green">{label}<Icon name="chev-r" size={16} /></Link>}
    </div>
  );
}

/** ADD button that becomes a − qty + stepper. `block` fills the parent width (product cards); `wide` is the larger fixed stepper. */
export function AddControl({ p, phId, wide = false, block = false }: { p: Product; phId?: string; wide?: boolean; block?: boolean }) {
  const app = useApp();
  const qty = app.cart[p.id] ?? 0;
  const [conflict, setConflict] = useState(false);
  const [rxSheet, setRxSheet] = useState(false);
  const [rxChoice, setRxChoice] = useState<"upload" | "consult">("upload");
  // On a storefront (phId given) the item must be stocked there. Elsewhere anything can go in the basket;
  // the pharmacy is chosen, or availability resolved, at checkout.
  const store = phId ? pharmacy(phId) : null;
  if (store && !stocks(store, p.id))
    return <span className={`t-btn-s flex h-8 items-center justify-center rounded-lg border border-line-2 bg-surface px-2.5 text-muted ${block ? "w-full" : ""}`}>Not here</span>;
  const add = () => {
    const r = app.add(p.id, phId);
    if (r === "conflict") return setConflict(true);
    // At the per-item limit the store has already said so; nothing else to do.
    if (r === "limit") return;
    // A prescription item going into an empty-of-Rx basket: ask how it will be verified right here, not at checkout.
    if (qty === 0 && p.rx && !app.rx && !app.rxLater) return setRxSheet(true);
    if (qty === 0) app.notify(p.rx ? "Added. Prescription needed at checkout" : `${p.name} added to basket`);
  };
  return (
    <>
      {qty > 0 ? (
        <span className={`anim-pop flex h-8 items-center justify-between rounded-lg bg-green px-1 text-white shadow-sh2 ${block ? "w-full" : wide ? "w-24" : "w-20"}`}>
          <button type="button" aria-label={`Remove one ${p.name}`} className="relative flex size-8 items-center justify-center after:absolute after:-inset-1.5 after:content-['']" onClick={() => app.dec(p.id)}><Icon name="minus" size={14} /></button>
          <span key={qty} className="t-btn-s anim-tick">{qty}</span>
          <button type="button" aria-label={`Add one more ${p.name}`} className="relative flex size-8 items-center justify-center after:absolute after:-inset-1.5 after:content-['']" onClick={add}><Icon name="plus" size={14} /></button>
        </span>
      ) : (
        <button type="button" onClick={add} aria-label={`Add ${p.name}`} className={`press t-btn-s relative h-8 rounded-lg border-[1.5px] border-green bg-surface text-green ${block ? "w-full" : "w-14 shadow-sh2"} after:absolute after:-inset-1.5 after:content-['']`}>ADD</button>
      )}
      {rxSheet && (
        <Sheet onClose={() => setRxSheet(false)}>
          <div className="flex items-center"><h3 className="t-h3 flex-1">Prescription needed</h3><button type="button" aria-label="Close" onClick={() => setRxSheet(false)}><Icon name="x" /></button></div>
          <p className="t-body-s text-muted">{p.name} is added. It can be dispensed only against a valid prescription. How would you like to verify it?</p>
          <OptionCard on={rxChoice === "upload"} icon="rx-up" title="Upload a prescription" sub="Photo or PDF · a pharmacist checks it before dispatch" onClick={() => setRxChoice("upload")} />
          <OptionCard on={rxChoice === "consult"} icon="steth" title="Doctor call after you order" sub="Place the order first, a doctor calls to verify" onClick={() => setRxChoice("consult")} />
          <div className="mt-1 flex gap-3">
            <Btn variant="secondary" block onClick={() => { app.remove(p.id); setRxSheet(false); }}>Remove item</Btn>
            {rxChoice === "upload" ? <Btn block href="/upload-rx" onClick={() => setRxSheet(false)}>Continue</Btn> : <Btn block onClick={() => { app.set({ rxLater: true }); setRxSheet(false); app.notify("A doctor will call after you order"); }}>Continue</Btn>}
          </div>
        </Sheet>
      )}
      {conflict && store && app.cartPh && (
        <Modal onClose={() => setConflict(false)}>
          <span className="flex size-14 items-center justify-center rounded-full bg-gold-50 text-gold-ink"><Icon name="store" size={26} /></span>
          <h3 className="t-h3">Switch pharmacy?</h3>
          <p className="t-body-s text-center text-muted">
            Your basket is set to be fulfilled by <b className="text-ink">{pharmacy(app.cartPh).name}</b>. Move it to <b className="text-ink">{store.name}</b>? Your items stay in the basket; prices and availability are rechecked there.
          </p>
          <div className="mt-2 flex w-full gap-3">
            <Btn variant="secondary" block onClick={() => { setConflict(false); app.notify(`${p.name} not added. Your basket stays with ${pharmacy(app.cartPh!).name}`, undefined, "warn"); }}>Keep {pharmacy(app.cartPh).initials}</Btn>
            <Btn block onClick={() => { app.switchTo(p.id, store.id); setConflict(false); app.notify(`Basket moved to ${store.name}`); }}>Switch</Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

export function PriceTag({ p, big = false, ph = null }: { p: Product; big?: boolean; ph?: Pharmacy | null }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`rounded-md bg-green-700 text-white ${big ? "t-amount rounded-lg px-2.5 py-0.5" : "t-price px-1.5"}`}>{inr(priceAt(p, ph))}</span>
      {!p.rx && p.mrp > priceAt(p, ph) && <span className={`${big ? "t-body" : "t-caption"} text-muted line-through`}>{inr(p.mrp)}</span>}
    </span>
  );
}

/** Rail and grid card. Photo on top, then pack size, name, delivery time, price, and a full-width ADD.
 *  Rails use the fixed 132px width; grids pass `fluid` so three cards share the row. */
export function ProductCard({ p, phId, fluid = false }: { p: Product; phId?: string; fluid?: boolean }) {
  const ph = phId ? pharmacy(phId) : null;
  const eta = ph ? (ph.open ? ph.eta : null) : (sellers(p.id)[0]?.eta ?? null);
  const pct = p.rx ? 0 : offAt(p, ph);
  const price = priceAt(p, ph);
  return (
    <div className={`flex flex-col rounded-2xl border border-line bg-surface p-1.5 ${fluid ? "w-full min-w-0" : "w-[132px] shrink-0"}`}>
      <Link href={`/product/${p.id}`} aria-label={p.name} className="art-bg relative flex aspect-square items-center justify-center overflow-hidden rounded-xl">
        <ProductArt p={p} className={p.img ? "size-full p-1.5" : ""} />
        {pct > 0 && <span className="t-tag absolute left-0 top-0 rounded-br-lg bg-gold px-[7px] py-px text-forest">{pct}% OFF</span>}
        {p.rx && <span className="t-tag absolute right-1.5 top-1.5 rounded-md bg-red-bg px-[5px] text-red">Rx</span>}
      </Link>
      <Link href={`/product/${p.id}`} className="flex flex-1 flex-col px-0.5 pt-2">
        <span className="t-micro truncate text-muted first-letter:uppercase">{p.size ?? p.sub}</span>
        <span className="t-product mt-0.5 line-clamp-2 min-h-[2lh]">{p.name}</span>
        {eta !== null && <span className="t-micro mt-1 flex items-center gap-1 text-green-700"><Icon name="scooter" size={12} />{etaLabel(eta)}</span>}
        <span className="mt-auto flex items-baseline gap-1.5 pb-2 pt-1.5">
          <span className="t-total">{inr(price)}</span>
          {pct > 0 && <span className="t-caption text-muted line-through">{inr(p.mrp)}</span>}
        </span>
      </Link>
      <AddControl p={p} phId={phId} block />
    </div>
  );
}

export function ProductRow({ p, phId }: { p: Product; phId?: string }) {
  const ph = phId ? pharmacy(phId) : null;
  return (
    <div className="flex items-center gap-3 py-3">
      <Link href={`/product/${p.id}`} className="art-bg flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-mint-200"><ProductArt p={p} scale={0.62} className="size-full p-1.5" /></Link>
      <Link href={`/product/${p.id}`} className="min-w-0 flex-1">
        <p className="t-title flex items-center gap-1.5 truncate">{p.name}{p.rx && <span className="t-tag rounded-md bg-red-bg px-[5px] text-red">Rx</span>}</p>
        <p className="t-caption truncate text-muted">{p.sub}</p>
        <span className="mt-1 flex items-center gap-1.5"><PriceTag p={p} ph={ph} />{!p.rx && offAt(p, ph) > 0 && <span className="t-caption text-gold-ink">{offAt(p, ph)}% OFF</span>}</span>
      </Link>
      <AddControl p={p} phId={phId} wide />
    </div>
  );
}

/** Menu-style line: details on the left, photo with ADD on the right. */
export function ProductLine({ p, phId }: { p: Product; phId?: string }) {
  const ph = phId ? pharmacy(phId) : null;
  return (
    <div className="flex gap-3 py-4">
      <Link href={`/product/${p.id}`} className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span className={`t-tag rounded-md px-1.5 ${p.rx ? "bg-red-bg text-red" : "bg-mint-100 text-green-700"}`}>{p.rx ? "Rx · prescription" : "No prescription"}</span>
        <span className="t-title line-clamp-2">{p.name}</span>
        <span className="flex items-center gap-1.5">
          <span className="t-total">{inr(priceAt(p, ph))}</span>
          {!p.rx && offAt(p, ph) > 0 && <span className="t-caption text-muted line-through">{inr(p.mrp)}</span>}
          {!p.rx && offAt(p, ph) > 0 && <span className="t-micro rounded-md bg-gold-50 px-1.5 py-0.5 text-gold-ink">{offAt(p, ph)}% OFF</span>}
        </span>
        <span className="t-caption line-clamp-2 text-muted">{[p.sub, p.use].filter(Boolean).join(" · ")}</span>
      </Link>
      <div className="relative h-[104px] w-[112px] shrink-0">
        <Link href={`/product/${p.id}`} className="art-bg flex size-full items-center justify-center overflow-hidden rounded-2xl border border-mint-200 p-2">
          <ProductArt p={p} scale={0.8} className="size-full" />
        </Link>
        <div className="absolute -bottom-3 left-1/2 -translate-x-1/2"><AddControl p={p} phId={phId} wide /></div>
      </div>
    </div>
  );
}

/** Two-column grid tile with a large photo. */
export function ProductTile({ p, phId }: { p: Product; phId?: string }) {
  const ph = phId ? pharmacy(phId) : null;
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-mint-200 bg-surface">
      <div className="relative">
        <Link href={`/product/${p.id}`} className="art-bg flex h-[132px] items-center justify-center p-3"><ProductArt p={p} scale={1.1} className="size-full" /></Link>
        {!p.rx && offAt(p, ph) > 0 && <span className="t-tag absolute left-0 top-0 rounded-br-lg bg-gold px-[7px] py-px text-forest">{offAt(p, ph)}% OFF</span>}
        {p.rx && <span className="t-tag absolute right-2 top-2 rounded-md bg-red-bg px-[5px] text-red">Rx</span>}
        <div className="absolute -bottom-3 right-2.5"><AddControl p={p} phId={phId} /></div>
      </div>
      <Link href={`/product/${p.id}`} className="flex flex-1 flex-col gap-0.5 px-3 pb-3 pt-4">
        <span className="t-title line-clamp-2">{p.name}</span>
        <span className="t-caption line-clamp-1 text-muted">{p.sub}</span>
        <span className="mt-auto flex items-center gap-1.5 pt-1.5"><span className="t-total">{inr(priceAt(p, ph))}</span>{!p.rx && offAt(p, ph) > 0 && <span className="t-caption text-muted line-through">{inr(p.mrp)}</span>}</span>
      </Link>
    </div>
  );
}

export function PharmacyCard({ ph, width }: { ph: Pharmacy; width?: number }) {
  return (
    <Link href={`/pharmacy/${ph.id}`} className="press block shrink-0 rounded-2xl border border-line bg-surface p-3.5" style={{ width: width ?? "100%" }}>
      <div className="flex items-center gap-3">
        <span className="t-title flex size-11 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-forest">{ph.initials}</span>
        <div className="min-w-0">
          <p className="t-title flex items-center gap-1"><span className="truncate">{ph.name}</span><Icon name="shield" size={16} className="text-green" /></p>
          <p className="t-caption truncate text-muted">{ph.area} · {ph.km} km</p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2">
        {ph.open ? <Badge><span className="size-1.5 rounded-full bg-green" />{etaLabel(ph.eta)}</Badge> : <Badge tone="plain">Closed · opens {ph.opens}</Badge>}
        <span className="t-caption truncate text-green-700">· {ph.tag}</span>
      </div>
      <div className="my-3 border-t border-dashed border-line-2" />
      <p className="t-caption flex items-start gap-1.5 text-gold-ink"><Icon name="tag" size={16} className="shrink-0" /><span className="min-w-0">{ph.offer}</span></p>
    </Link>
  );
}

const TABS = [["home", "Home", "/home", "home"], ["pharmacy", "Pharmacy", "/pharmacies", "store"]] as const;
/**
 * Footer: one white bar with the two tabs (icon over label, the open one softly highlighted) and an optional round ad
 * slot inside it; an optional tile sits beside the bar (chat). Home and Pharmacy stay the only tabs.
 */
function NavSlider({ nav, ad, side }: { nav: "home" | "pharmacy"; ad?: React.ReactNode; side?: React.ReactNode }) {
  return (
    <nav className="pointer-events-none flex items-stretch gap-2 px-3 pb-3 pt-1">
      <div className="pointer-events-auto flex h-14 min-w-0 flex-1 items-center gap-1 rounded-[22px] border border-line bg-surface p-1 shadow-sh3">
        {TABS.map(([id, label, href, ic]) => {
          const on = nav === id;
          return (
            <Link key={id} href={href} aria-current={on ? "page" : undefined} className={`flex h-full min-w-0 flex-1 flex-col items-center justify-center rounded-[18px] transition-colors duration-200 ${on ? "bg-mint-100 text-green-700" : "text-ink-2"}`}>
              <Icon name={ic} size={20} fill={on && ic === "home"} className={on ? "text-green" : ""} />
              <span className="t-micro">{label}</span>
            </Link>
          );
        })}
        {ad && <div className="flex shrink-0 items-center pl-0.5">{ad}</div>}
      </div>
      {side && <div className="pointer-events-auto flex shrink-0">{side}</div>}
    </nav>
  );
}

/** Bottom chrome: cart bar (hidden at 0 items) above an optional two-tab nav. */
const BAR_HIDDEN_KEY = "medmate-cartbar-hidden";
/** FLAT50 threshold (health products only); kept in step with bill() in lib/data.ts. */
const FLAT50_AT = 399;

/** `ad`: round slot inside the footer bar; `side`: tile beside it (chat). See components/footer.tsx. */
export function BottomChrome({ nav, ad, side }: { nav?: "home" | "pharmacy"; ad?: React.ReactNode; side?: React.ReactNode }) {
  const cart = useCart();
  const { authed } = useApp();
  const sub = cart.basketCount === 0 ? "" : !cart.chosen ? "Compare pharmacies at checkout" : cart.missing.length ? `${plural(cart.missing.length, "item")} not at ${cart.ph.name}` : !cart.rxOk ? "Prescription needed at checkout" : `${cart.ph.name} · ${etaLabel(cart.eta)}`;
  // The ✕ hides the checkout bar (the basket is kept). It comes back as soon as the basket changes,
  // and a small basket button stays in its place so the cart is always one tap away.
  const sig = `${cart.basketCount}:${cart.subtotal}`;
  const [hiddenSig, setHiddenSig] = useState<string | null>(null);
  useEffect(() => { try { setHiddenSig(sessionStorage.getItem(BAR_HIDDEN_KEY)); } catch { /* storage blocked */ } }, []);
  const hide = () => { setHiddenSig(sig); try { sessionStorage.setItem(BAR_HIDDEN_KEY, sig); } catch { /* storage blocked */ } };
  const unhide = () => { setHiddenSig(null); try { sessionStorage.removeItem(BAR_HIDDEN_KEY); } catch { /* storage blocked */ } };
  const showBar = cart.basketCount > 0 && hiddenSig !== sig;
  // The bar's nudge counts towards a real reward only: the chosen pharmacy's no-delivery-fee threshold first, else
  // FLAT50 (₹50 off at ₹399 of health products; prescription medicines never count towards an offer).
  const { coupon } = useApp();
  const otc = cart.lines.filter((l) => !l.product.rx).reduce((a, l) => a + l.price * l.qty, 0);
  const freeAt = cart.chosen && cart.ph.fee > 0 ? cart.ph.freeAbove : null;
  const goal: { icon: string; line: React.ReactNode; label: string; pct: number | null; done: boolean } =
    freeAt != null && cart.subtotal < freeAt
      ? { icon: "scooter", line: <>Add <b className="text-ink">{inr(freeAt - cart.subtotal)}</b> → <b className="text-ink">₹0 delivery</b></>, label: `Add ${inr(freeAt - cart.subtotal)} more for no delivery fee`, pct: cart.subtotal / freeAt, done: false }
      : coupon && coupon !== "FLAT50"
        ? { icon: "tag", line: <><b className="text-ink">{coupon}</b> applied{cart.discount ? <> · you save <b className="text-ink">{inr(cart.discount)}</b></> : ""}</>, label: `${coupon} applied`, pct: null, done: true }
        : otc > 0 && otc < FLAT50_AT
          ? { icon: "percent", line: <>Shop <b className="text-ink">{inr(FLAT50_AT - otc)}</b> → <b className="text-ink">₹50 OFF</b></>, label: `Shop ${inr(FLAT50_AT - otc)} more of health products to get ₹50 off with FLAT50`, pct: otc / FLAT50_AT, done: false }
          : otc >= FLAT50_AT
            ? { icon: "check", line: <><b className="text-green-700">₹50 OFF unlocked</b>{coupon === "FLAT50" ? " · applied" : " · FLAT50"}</>, label: "₹50 off unlocked with FLAT50", pct: 1, done: true }
            : { icon: "bag", line: <><b className="text-ink">{plural(cart.basketCount, "item")}</b> · {inr(cart.subtotal)}</>, label: `${plural(cart.basketCount, "item")}, ${inr(cart.subtotal)}`, pct: null, done: false };
  const compact = cart.basketCount > 0 && !showBar;
  const raised = showBar || compact;
  return (
    <>
      <div className={nav ? (raised ? "h-[156px]" : "h-[88px]") : raised ? "h-24" : "h-6"} />
      <div className="fixed bottom-0 left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2">
        {showBar && (
          <div className="anim-rise relative mx-3 mb-2 flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-2 pl-2.5 shadow-sh3">
            <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${goal.done ? "bg-mint-100 text-green-700" : "border border-line-2 text-ink"}`}><Icon name={goal.icon} size={18} /></span>
            <Link href="/cart" className="flex min-h-11 min-w-0 flex-1 flex-col justify-center" aria-label={`${goal.label}. Open cart`}>
              <span className="t-body-s block truncate text-ink-2">{goal.line}</span>
              {goal.pct !== null && !goal.done && <span className="sr-only">{goal.label}</span>}
              {goal.pct !== null && (
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
                  <span className={`block h-full rounded-full transition-[width] duration-500 ${goal.done ? "bg-green" : "bg-forest"}`} style={{ width: `${Math.max(6, Math.round(goal.pct * 100))}%` }} />
                </span>
              )}
              {goal.pct === null && <span className="t-caption block truncate text-muted">{sub}</span>}
            </Link>
            <Link href="/cart" className="press t-btn flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-forest pl-3 pr-2 text-white">
              <Icon name="bag" size={18} className="text-gold" />{authed ? "Cart" : "Log in"}
              <span key={cart.basketCount} className="anim-bump t-tag flex size-6 items-center justify-center rounded-full bg-gold text-forest">{cart.basketCount}</span>
            </Link>
            <button type="button" onClick={hide} aria-label="Hide cart bar. Your basket is kept." className="absolute -left-2 -top-2 flex size-7 items-center justify-center rounded-full bg-ink/75 text-white shadow-sh2 after:absolute after:-inset-2 after:content-['']">
              <Icon name="x" size={14} />
            </button>
          </div>
        )}
        {compact && (
          <div className="pointer-events-none mx-4 mb-2 flex h-14 items-center justify-end">
            <button type="button" onClick={unhide} aria-label={`Show basket, ${plural(cart.basketCount, "item")}`} className="anim-rise press pointer-events-auto relative flex size-12 items-center justify-center rounded-full bg-green text-white shadow-sh3">
              <Icon name="bag" />
              <span key={cart.basketCount} className="anim-bump t-tag absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-gold text-forest">{cart.basketCount}</span>
            </button>
          </div>
        )}
        {nav && <NavSlider nav={nav} ad={ad} side={side} />}
      </div>
    </>
  );
}

/** Sticky bar pinned to the bottom of the phone column for a screen's primary action. */
export function ActionBar({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="h-36 shrink-0" />
      <div className="fixed bottom-0 left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 border-t border-line bg-surface px-4 pb-6 pt-3">{children}</div>
    </>
  );
}

/** Closes on Escape and keeps keyboard focus inside while open. */
export function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  // The page behind a sheet or modal must not scroll while it is open.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prevOverflow; };
  }, []);
  useEffect(() => {
    const el = ref.current;
    const prev = document.activeElement as HTMLElement | null;
    el?.querySelector<HTMLElement>("button, [href], input, textarea, select, [tabindex]:not([tabindex='-1'])")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>("button, [href], input, textarea, select, [tabindex]:not([tabindex='-1'])")).filter((x) => !x.hasAttribute("disabled"));
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); prev?.focus?.(); };
  }, [onClose]);
  return ref;
}

export function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const ref = useDialog(onClose);
  return (
    <div ref={ref} role="dialog" aria-modal="true" className="fixed inset-0 z-[60] flex items-end justify-center">
      <button type="button" aria-label="Close" className="anim-fade absolute inset-0 bg-ink/50" onClick={onClose} />
      <div className="anim-sheet relative flex max-h-[88dvh] w-full max-w-[430px] flex-col gap-3.5 overflow-y-auto overscroll-contain rounded-t-3xl bg-surface px-4 pb-7 pt-2 shadow-sh3">
        <span className="mx-auto h-1 w-10 rounded-full bg-line-2" />
        {children}
      </div>
    </div>
  );
}

export function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const ref = useDialog(onClose);
  return (
    <div ref={ref} role="dialog" aria-modal="true" className="fixed inset-0 z-[70] flex items-center justify-center px-6">
      <button type="button" aria-label="Close" className="anim-fade absolute inset-0 bg-ink/50" onClick={onClose} />
      <div className="anim-rise relative flex w-full max-w-[342px] flex-col items-center gap-3 rounded-3xl bg-surface px-5 pb-5 pt-6 shadow-sh3">{children}</div>
    </div>
  );
}

export function Toaster() {
  const { toast } = useApp();
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-[150px] left-1/2 z-[80] flex w-full max-w-[430px] -translate-x-1/2 px-4">
      {toast && (
      <div className="anim-rise pointer-events-auto flex min-h-11 items-center gap-2.5 rounded-xl bg-forest px-4 py-2 text-white shadow-sh3">
        <Icon name={toast.tone === "warn" ? "info" : "check"} size={18} className={toast.tone === "warn" ? "text-gold" : "text-mint"} />
        <span className="t-body">{toast.msg}</span>
        {toast.action && <button type="button" onClick={toast.action.run} className="t-btn-s ml-1 rounded-md bg-gold px-2 py-1 text-forest">{toast.action.label}</button>}
      </div>
      )}
    </div>
  );
}

export function EmptyState({ icon, title, text, tone = "mint", children }: { icon: string; title: string; text: string; tone?: "mint" | "gold" | "grey"; children?: React.ReactNode }) {
  const t = { mint: "bg-mint-100 text-green", gold: "bg-gold-50 text-gold-ink", grey: "bg-surface-3 text-muted" }[tone];
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 pb-16 text-center">
      <span className={`flex size-28 items-center justify-center rounded-full ${t}`}><Icon name={icon} size={48} /></span>
      <h2 className="t-h1 mt-2">{title}</h2>
      <p className="t-body mb-2 text-muted">{text}</p>
      {children}
    </div>
  );
}

export function Row({ icon, title, sub, href, right, tone = "mint", onClick }: { icon: string; title: string; sub?: string; href?: string; right?: React.ReactNode; tone?: "mint" | "red" | "gold" | "white"; onClick?: () => void }) {
  const inner = (
    <>
      <IconTile name={icon} tone={tone} />
      <span className="min-w-0 flex-1">
        <span className={`t-title block ${tone === "red" ? "text-red" : ""}`}>{title}</span>
        {sub && <span className="t-caption block truncate text-muted">{sub}</span>}
      </span>
      {right ?? (tone !== "red" && <Icon name="chev-r" size={18} className="text-faint" />)}
    </>
  );
  const cls = "press flex w-full items-center gap-3 bg-surface px-4 py-3 text-left";
  return href ? <Link href={href} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

export function Steps({ current, labels = ["Upload", "Find pharmacy", "Confirm"] }: { current: number; labels?: string[] }) {
  return (
    <div className="flex items-start px-6">
      {labels.map((l, i) => (
        <div key={l} className={`flex items-start ${i ? "flex-1" : ""}`}>
          {i > 0 && <span className={`mt-[13px] h-0.5 flex-1 ${i <= current ? "bg-forest" : "bg-line-2"}`} />}
          <span className="flex w-[72px] flex-col items-center gap-1.5">
            <span className={`t-micro flex size-7 items-center justify-center rounded-full border-[1.5px] ${i < current ? "border-forest bg-forest text-white" : i === current ? "border-green text-green" : "border-line-2 text-muted"}`}>
              {i < current ? <Icon name="check" size={14} /> : i + 1}
            </span>
            <span className={`t-micro text-center ${i === current ? "text-ink" : "text-muted"}`}>{l}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Screen a signed-out visitor was sent to (e.g. a medicine opened from a QR code on the website), reopened after sign-in. */
const NEXT_KEY = "medmate-next";
/** A saved screen older than this is dropped, so an old bounce cannot hijack a later, unrelated login. */
const NEXT_TTL = 30 * 60_000;
/** Sign-in steps themselves are never saved as the place to come back to. */
const AUTH_PATH = /^\/(login|otp|consent)?$/;
/** Address screens finish their own flow (they carry ?next=), so a saved screen is not reopened from them. */
const ADDRESS_PATH = /^\/(location|address\/[\w-]+)$/;
let skipSaveUntil = 0;

export function saveNext(path: string) {
  try { sessionStorage.setItem(NEXT_KEY, JSON.stringify({ path, at: Date.now() })); } catch { /* storage blocked */ }
}
/** The saved screen, if it is recent. A stale one is removed. */
export function peekNext(): string | null {
  try {
    const raw = sessionStorage.getItem(NEXT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { path?: unknown; at?: unknown };
    if (typeof v?.path === "string" && v.path.startsWith("/") && !v.path.startsWith("//") && typeof v.at === "number" && Date.now() - v.at < NEXT_TTL) return v.path;
  } catch { /* storage blocked, or an old plain-text value */ }
  clearNext();
  return null;
}
export function clearNext() {
  try { sessionStorage.removeItem(NEXT_KEY); } catch { /* storage blocked */ }
}
/** Call before logging out or deleting the account: the screen being left must not be reopened at the next sign-in. */
export function forgetNextOnSignOut() {
  clearNext();
  skipSaveUntil = Date.now() + 5000;
}
/** Short heading for the login screen, so a visitor knows why they were asked to sign in. */
export function loginReason(path: string | null): string | null {
  if (!path) return null;
  const p = path.split("?")[0];
  if (p === "/cart" || p.startsWith("/cart/")) return "Log in to place your order";
  if (p === "/upload-rx" || p === "/prescriptions" || p === "/e-prescription") return "Log in to add your prescription";
  if (p === "/orders" || p.startsWith("/track/") || p.startsWith("/payment/")) return "Log in to see your orders";
  if (p.startsWith("/schedule")) return "Log in to see your medicine schedule";
  if (p.startsWith("/family")) return "Log in to manage your family";
  if (p === "/refer" || p === "/offers") return "Log in to see your offers";
  if (p.startsWith("/account")) return "Log in to your account";
  return null;
}

/**
 * Waits for saved state, then either shows the screen or sends the visitor where they need to go first.
 * `guest` screens (Home, search, catalogue, stores) open without an account: people browse first and sign in
 * when they check out. Everything else needs sign-in, accepted current Terms and, unless `needAddress` is false, an address.
 */
export function Guard({ children, needAddress = true, guest = false }: { children: React.ReactNode; needAddress?: boolean; guest?: boolean }) {
  const { ready, authed, addressId, consent } = useApp();
  const router = useRouter();
  const needAddr = needAddress && !guest;
  const termsOk = !!consent.at && consent.version === CONSENT_VERSION;
  useEffect(() => {
    if (!ready) return;
    if (guest && !authed) return;
    const here = location.pathname + location.search;
    const blocked = !authed || !termsOk || (needAddr && !addressId);
    if (blocked && !AUTH_PATH.test(location.pathname) && Date.now() > skipSaveUntil) saveNext(here);
    if (!authed) router.replace("/login");
    else if (!termsOk) router.replace("/consent");
    else if (needAddr && !addressId) router.replace(`/location?next=${encodeURIComponent(here)}`);
    else if (!ADDRESS_PATH.test(location.pathname)) {
      // Signed in with current Terms: reopen the saved screen once. If that screen still needs an address,
      // its own Guard saves it again and sends the customer to add one first.
      const next = peekNext();
      clearNext();
      if (next && next !== here) router.replace(next);
    }
  }, [ready, authed, addressId, termsOk, needAddr, guest, router]);
  if (!ready) return <main className="flex flex-1 items-center justify-center" aria-busy="true"><span className="spinner" /></main>;
  if (guest && !authed) return <>{children}</>;
  if (!authed || !termsOk || (needAddr && !addressId)) return null;
  return <>{children}</>;
}

export function Note({ icon = "info", children, tone = "mint" }: { icon?: string; children: React.ReactNode; tone?: "mint" | "gold" }) {
  return (
    <div className={`t-caption flex items-start gap-2 rounded-xl p-3 ${tone === "gold" ? "bg-gold-50 text-gold-ink" : "border border-line bg-mint-50 text-ink-2"}`}>
      <Icon name={icon} size={16} className={tone === "gold" ? "" : "text-green-700"} />
      <span className="flex-1">{children}</span>
    </div>
  );
}

/** On/off switch. Always starts off for optional consents. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${on ? "bg-green" : "bg-line-2"}`}>
      <span className={`absolute top-0.5 size-6 rounded-full bg-surface shadow-sh2 transition-all duration-200 ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export function CheckBox({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <button type="button" role="checkbox" aria-checked={on} onClick={() => onChange(!on)} className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border-[1.5px] ${on ? "border-green bg-green text-white" : "border-line-2 bg-surface"}`}>{on && <Icon name="check" size={14} />}</button>
      <div className="t-body-s min-w-0 flex-1 text-ink-2">{children}</div>
    </div>
  );
}
