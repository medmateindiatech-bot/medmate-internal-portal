"use client";

import Link from "next/link";
import { useEffect } from "react";

/** Shown instead of a blank screen when a page throws. Nothing in the error is shown to the customer. */
export default function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="t-h2">Something went wrong</h1>
      <p className="text-muted">Your orders and prescriptions are safe. Try again, or go back home.</p>
      <div className="mt-2 flex gap-3">
        <button type="button" onClick={reset} className="t-btn flex h-12 items-center rounded-2xl bg-forest px-6 text-white">Try again</button>
        <Link href="/home" className="t-btn flex h-12 items-center rounded-2xl border border-line-2 px-6">Home</Link>
      </div>
    </main>
  );
}
