"use client";

import Link from "next/link";
import { ChatButton } from "@/components/chatbot";
import { BottomChrome } from "@/components/ui";
import { NEW_ARRIVALS, PROMO_FAB, product } from "@/lib/data";

/** The round ad slot inside the footer bar: a product photo with a "New" tag, linking to PROMO_FAB (data.ts). */
function FooterAd() {
  const p = product(NEW_ARRIVALS[0]);
  return (
    <Link href={PROMO_FAB.href} aria-label={PROMO_FAB.title} className="press relative flex size-12 items-center justify-center overflow-hidden rounded-full border border-line bg-gold-50">
      {p?.img ? <img src={p.img} alt="" className="size-full object-contain p-1.5 pb-3 mix-blend-multiply" /> : null}
      <span className="t-tag absolute inset-x-0 bottom-0 bg-forest py-px text-center text-gold">{PROMO_FAB.label}</span>
    </Link>
  );
}

/** Footer for the main screens: Home/Pharmacy tabs, the ad slot and MedMate chat. */
export function MainFooter({ nav }: { nav: "home" | "pharmacy" }) {
  return <BottomChrome nav={nav} ad={<FooterAd />} side={<ChatButton />} />;
}
