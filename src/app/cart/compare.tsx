"use client";

import { Btn, Sheet } from "@/components/ui";
import { bill, etaLabel, inr, type Plan } from "@/lib/data";
import { useApp, useCart } from "@/lib/store";
import { HIT } from "./parts";

const shortName = (p: Plan) => p.stops.map((x) => x.name.split(" ")[0]).join(" + ") + (p.parcels ? " (2 partners)" : "");

/** Every medicine, offer and fee side by side for up to three options. Totals come from the same bill() the checkout uses. */
export function CompareSheet({ options, activeId, onChoose, onClose }: { options: Plan[]; activeId: string | null; onChoose: (p: Plan) => void; onClose: () => void }) {
  const app = useApp();
  const opts = { firstOrder: app.orders.length === 0, walletAvail: app.wallet, useWallet: app.useWallet };
  const cols = options.slice(0, 3).map((p) => ({ plan: p, b: bill(app.cart, app.coupon, app.speed, p.ph, p.stops.slice(1), { ...opts, riders: p.parcels ? 2 : 1 }) }));
  const ids = [...new Set(cols.flatMap((c) => [...c.b.lines.map((l) => l.product.id), ...c.b.missing.map((l) => l.product.id)]))];
  const line = (c: (typeof cols)[number], id: string) => c.b.lines.find((l) => l.product.id === id);
  const Row = ({ k, vals, strong }: { k: React.ReactNode; vals: string[]; strong?: boolean }) => (
    <tr className="border-t border-line">
      <th scope="row" className={`py-1.5 pr-1 text-left font-normal ${strong ? "t-title" : ""}`}>{k}</th>
      {vals.map((v, i) => <td key={i} className={`px-1 py-1.5 text-right ${strong ? "t-title" : ""}`}>{v}</td>)}
    </tr>
  );
  return (
    <Sheet onClose={onClose}>
      <h2 className="t-h3">Compare prices by shop</h2>
      <table className="t-caption w-full table-fixed border-collapse">
        <thead><tr><th scope="col" className="w-[36%] py-1 text-left">Your items</th>{cols.map((c) => <th key={c.plan.id} scope="col" className="px-1 py-1 text-right">{shortName(c.plan)}</th>)}</tr></thead>
        <tbody>
          {ids.map((id) => {
            const first = cols.map((c) => line(c, id)).find(Boolean);
            const name = first?.product ?? cols.flatMap((c) => c.b.missing).find((l) => l.product.id === id)?.product;
            const prices = cols.map((c) => { const l = line(c, id); return l ? l.price * l.qty : null; });
            const low = Math.min(...prices.filter((x): x is number => x !== null));
            return (
              <tr key={id} className="border-t border-line">
                <th scope="row" className="py-1.5 pr-1 text-left font-normal"><span className="line-clamp-2">{name?.name}</span>{name?.rx && <span className="t-micro rounded-md bg-red-bg px-1 text-red">Rx</span>}</th>
                {prices.map((v, i) => <td key={i} className={`px-1 py-1.5 text-right ${v === low && !name?.rx && cols.length > 1 ? "bg-mint-100 font-bold text-green-700" : ""}`}>{v === null ? "Not here" : inr(v)}</td>)}
              </tr>
            );
          })}
          <Row strong k="Medicines" vals={cols.map((c) => inr(c.b.subtotal))} />
          <Row k="Pharmacy offers" vals={cols.map((c) => (c.b.offers.shopTotal ? `−${inr(c.b.offers.shopTotal)}` : "None"))} />
          <Row k="MedMate offers" vals={cols.map((c) => (c.b.offers.medmateTotal + c.b.discount ? `−${inr(c.b.offers.medmateTotal + c.b.discount)}` : "None"))} />
          <Row k="Delivery" vals={cols.map((c) => inr(c.b.delivery))} />
          <Row k="Handling" vals={cols.map((c) => inr(c.b.handling))} />
          {cols.some((c) => c.b.walletUsed) && <Row k="MedMate Money" vals={cols.map((c) => `−${inr(c.b.walletUsed)}`)} />}
          <Row strong k="To pay" vals={cols.map((c) => inr(c.b.toPay))} />
          <Row k="Arrives in" vals={cols.map((c) => etaLabel(c.plan.eta))} />
        </tbody>
      </table>
      <p className="t-caption text-muted">Green marks the lowest price on health products. Prices are each pharmacy’s own, at or below MRP. Sample prices and offers.</p>
      <div className="flex flex-col gap-2">
        {cols.filter((c) => c.plan.id !== activeId).map((c) => <Btn key={c.plan.id} variant="secondary" block onClick={() => onChoose(c.plan)}>Choose {shortName(c.plan)} · {inr(c.b.toPay)}</Btn>)}
        <button type="button" className={`t-btn-s w-full justify-center text-green ${HIT} !my-0`} onClick={onClose}>Close</button>
      </div>
    </Sheet>
  );
}

/** The bill's offers, one calculation at a time. Every figure comes from the bill itself. */
export function OfferWorking() {
  const cart = useCart();
  const rxTotal = cart.lines.filter((l) => l.product.rx).reduce((a, l) => a + l.price * l.qty, 0);
  const itemOff = Object.values(cart.offers.items).flat().reduce((a, x) => a + x.amount, 0);
  const health = cart.subtotal - rxTotal - itemOff;
  const pcts = cart.offers.shops.flatMap((s) => s.lines.filter((l) => l.label.includes("%")));
  const steps: [string, string][] = [
    ["Pharmacy prices", `All your medicines: ${inr(cart.subtotal)}`],
    ...(itemOff ? [["Take off item offers", `−${inr(itemOff)}, leaves ${inr(cart.subtotal - itemOff)}`] as [string, string]] : []),
    ...(rxTotal ? [["Set prescription medicines aside", `${inr(rxTotal)} gets no offers. Health products: ${inr(health)}`] as [string, string]] : []),
    ...pcts.map((l) => [l.label, `−${inr(l.amount)}`] as [string, string]),
    ...(cart.discount ? [[`MedMate coupon on ${inr(cart.otcAfter)}`, `−${inr(cart.discount)}`] as [string, string]] : []),
    ["Add the rest", `${inr(cart.otcAfter - cart.discount)}${rxTotal ? ` + ${inr(rxTotal)} prescription` : ""} + ${inr(cart.delivery)} delivery + ${inr(cart.handling)} handling${cart.walletUsed ? ` − ${inr(cart.walletUsed)} MedMate Money` : ""} = ${inr(cart.toPay)}`],
  ];
  return (
    <ol className="flex flex-col gap-2">
      {steps.map(([t, d], i) => (
        <li key={t} className="flex gap-2">
          <span className="t-micro flex size-5 shrink-0 items-center justify-center rounded-full bg-forest text-gold">{i + 1}</span>
          <span><b className="text-ink">{t}</b><span className="block">{d}</span></span>
        </li>
      ))}
    </ol>
  );
}
