/** Skeleton while a page loads: the shape of a typical screen (header, search, cards) with a soft shimmer. */
export default function Loading() {
  return (
    <main className="flex flex-1 flex-col gap-4 bg-page" aria-busy="true" aria-label="Loading">
      <div className="brand-zone flex flex-col gap-3 rounded-b-3xl px-4 pb-5 pt-5">
        <div className="h-6 w-32 rounded-lg bg-white/15" />
        <div className="h-4 w-48 rounded-lg bg-white/10" />
        <div className="h-11 rounded-xl bg-white/15" />
      </div>
      <div className="flex flex-col gap-3 px-4">
        <div className="skeleton h-5 w-40 rounded-lg" />
        <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-44 rounded-2xl" />)}</div>
        <div className="skeleton h-5 w-32 rounded-lg" />
        {[0, 1, 2].map((i) => <div key={i} className="skeleton h-16 rounded-2xl" />)}
      </div>
      <span className="sr-only">Loading…</span>
    </main>
  );
}
