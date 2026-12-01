"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { CONSENT_VERSION, useApp } from "@/lib/store";

export default function Splash() {
  const { ready, authed, addressId, consent } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    // Visitors browse first; sign-in is asked for at checkout. A signed-in account still finishes current Terms and an address.
    // A known, signed-in customer goes straight in; a visitor sees the logo briefly.
    const to = !authed ? "/home" : !consent.at || consent.version !== CONSENT_VERSION ? "/consent" : !addressId ? "/location" : "/home";
    const t = setTimeout(() => router.replace(to), authed ? 0 : 800);
    return () => clearTimeout(t);
  }, [ready, authed, addressId, consent.at, consent.version, router]);
  return (
    <main className="brand-zone flex flex-1 flex-col items-center justify-center gap-2">
      <div className="splash-pop flex flex-col items-center">
        <span className="relative flex items-center justify-center">
          <span className="splash-glow absolute h-24 w-56 rounded-full bg-gold/25 blur-2xl" />
          <span className="relative text-[52px] font-bold leading-none tracking-[-0.035em]">
            <span className="splash-in inline-block text-white">Med</span>
            <span className="splash-in inline-block text-gold" style={{ animationDelay: "180ms" }}>Mate</span>
          </span>
        </span>
        <svg width="190" height="26" viewBox="0 0 190 26" fill="none" aria-hidden className="mt-1 text-gold">
          <path className="splash-beat" pathLength={1} d="M2 14h58l8-10 10 19 9-15 6 6h95" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <p className="t-eyebrow splash-in mt-1 text-mint-200" style={{ animationDelay: "900ms" }}>Care · delivered in minutes</p>
      <p className="t-caption splash-in absolute bottom-12 text-mint-300" style={{ animationDelay: "1100ms" }}>Made in Bengaluru</p>
    </main>
  );
}
