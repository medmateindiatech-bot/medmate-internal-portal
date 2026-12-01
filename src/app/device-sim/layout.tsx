import { notFound } from "next/navigation";
import { ASSISTANT_ENABLED } from "@/lib/assistant";

/** The home device is parked: while the flag is off these screens do not exist, the same as its API. */
export default function Layout({ children }: { children: React.ReactNode }) {
  if (!ASSISTANT_ENABLED) notFound();
  return children;
}
