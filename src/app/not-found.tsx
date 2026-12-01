import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <span className="t-display text-forest">404</span>
      <h1 className="t-h2">That page is not here</h1>
      <p className="text-muted">The link may be old, or the item is no longer listed.</p>
      <Link href="/home" className="t-btn mt-2 flex h-12 items-center rounded-2xl bg-forest px-6 text-white">Back to home</Link>
    </main>
  );
}
