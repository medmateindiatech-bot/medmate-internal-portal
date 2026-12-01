/** Re-mounts on every navigation, so each page fades in (180 ms, opacity only; off with Reduce Motion). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="anim-page flex flex-1 flex-col">{children}</div>;
}
