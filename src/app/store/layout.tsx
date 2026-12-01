import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "MedMate Pharmacy Dashboard",
  description: "Orders for your pharmacy: accept, pack and hand over. MedMate partner pharmacies only.",
  robots: { index: false, follow: false },
};

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return children;
}
