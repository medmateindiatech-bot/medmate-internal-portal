import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "MedMate Control Tower",
  description: "Live orders and the problems that need a person. MedMate staff only.",
  robots: { index: false, follow: false },
};

export default function TowerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
