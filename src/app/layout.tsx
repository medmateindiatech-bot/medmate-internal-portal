import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/lib/store";
import { Toaster } from "@/components/ui";
import { PermissionHost } from "@/components/permission";
import { NavTracker } from "@/components/nav";
import { DoseReminders } from "@/components/reminders";
import { ServiceWorker } from "@/components/pwa";
import { OrderAlerts } from "@/components/order-alerts";
import { AppFrame } from "@/components/app-frame";
import { StoreStatus } from "@/components/store-status";

/** Reads the saved appearance and follows the phone's setting when it is "system". Kept tiny and inline. */
const THEME_BOOT = `(function(){try{var k="medmate-theme",m=window.matchMedia("(prefers-color-scheme: dark)");var f=function(){var v=localStorage.getItem(k)||"system";document.documentElement.dataset.theme=v==="system"?(m.matches?"dark":"light"):v};f();m.addEventListener("change",f);window.__mmTheme=f}catch(e){}})()`;

const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "MedMate — Your neighbourhood pharmacy, delivered",
  description:
    "Order medicines from trusted local pharmacies near you and get them delivered in minutes.",
  applicationName: "MedMate",
  icons: { apple: "/icons/apple-touch-180.png" },
  appleWebApp: { capable: true, title: "MedMate", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1B3D29",
};

/** Shown only on wide screens, beside the phone-sized app: who we are, and a QR code to open the app on a phone. */
function DesktopPanel() {
  return (
    <aside aria-label="About MedMate" className="hidden lg:flex lg:w-[380px] lg:shrink-0 lg:flex-col lg:justify-center lg:gap-6 lg:py-8">
      <p className="text-[44px] font-bold leading-none tracking-[-0.035em]"><span className="text-forest">Med</span><span className="text-gold">Mate</span></p>
      <p className="t-eyebrow -mt-3 text-green-700">Care · delivered in minutes</p>
      <p className="t-h2 text-ink">Medicines from licensed neighbourhood pharmacies, delivered to your door in Bengaluru.</p>
      <ul className="flex flex-col gap-2 text-ink-2">
        <li className="flex gap-2"><span className="text-green-700">✓</span>No delivery fee on Standard at many stores, Express when you need it</li>
        <li className="flex gap-2"><span className="text-green-700">✓</span>Prescriptions checked by a registered pharmacist</li>
        <li className="flex gap-2"><span className="text-green-700">✓</span>Talk to a registered doctor for prescription medicines</li>
        <li className="flex gap-2"><span className="text-green-700">✓</span>Reminders and refills for the whole family</li>
      </ul>
      <div className="flex items-center gap-4 rounded-3xl border border-mint-200 bg-surface p-4 shadow-sh1">
        <img src="/qr-medmate.svg" alt="QR code that opens MedMate on your phone" width={112} height={112} className="size-28 rounded-xl" />
        <div className="flex flex-col gap-1">
          <p className="t-title">Better on your phone</p>
          <p className="t-caption text-muted">Scan to open MedMate on your phone, or keep using the preview on the right.</p>
          <p className="t-caption text-muted">Android and iOS apps are coming soon.</p>
        </div>
      </div>
      <p className="t-caption text-muted">© 2026 Medmate India Technology Private Limited</p>
    </aside>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${outfit.variable} antialiased`} suppressHydrationWarning>
      <head>
        {/* Applies the saved appearance (System / Light / Dark) before first paint, so dark mode never flashes white. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        <AppProvider>
          <PermissionHost>
            <AppFrame panel={<DesktopPanel />}>{children}</AppFrame>
            <Toaster />
            <NavTracker />
            <DoseReminders />
            <ServiceWorker />
            <OrderAlerts />
            <StoreStatus />
          </PermissionHost>
        </AppProvider>
      </body>
    </html>
  );
}
