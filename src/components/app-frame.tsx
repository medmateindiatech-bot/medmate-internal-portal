"use client";

import { usePathname } from "next/navigation";

/**
 * The customer app shows as a phone-shaped column (with the "About MedMate" panel beside it on wide screens).
 * Staff tools that need the whole window (the Order Control Tower at /tower, the pharmacy dashboard at /store) skip that frame.
 */
export function AppFrame({ panel, children }: { panel: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname() ?? "";
  // Staff tools that need the whole window: the control tower and the pharmacy dashboard.
  if (["/tower", "/store"].some((p) => path === p || path.startsWith(p + "/"))) return <div className="min-h-dvh w-full bg-page">{children}</div>;
  return (
    <div className="lg:flex lg:min-h-dvh lg:items-stretch lg:justify-center lg:gap-16 lg:px-10">
      {panel}
      {/* On wide screens the column becomes a phone-shaped frame that scrolls inside itself. The transform makes it the
        containing block for the app's fixed bottom bars, so they stay inside the frame instead of the window. */}
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-surface shadow-sh1 lg:mx-0 lg:my-8 lg:h-[calc(100dvh-4rem)] lg:min-h-0 lg:self-start lg:overflow-y-auto lg:rounded-[36px] lg:border-[6px] lg:border-forest lg:shadow-sh3 lg:[transform:translateZ(0)]">
        {children}
      </div>
    </div>
  );
}
