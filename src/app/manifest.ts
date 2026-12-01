import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MedMate — Local Pharmacy Delivery",
    short_name: "MedMate",
    description:
      "Order medicines from trusted local pharmacies near you and get them delivered fast.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f8f5",
    theme_color: "#1B3D29",
    lang: "en-IN",
    categories: ["medical", "health", "shopping"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icons/any-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/any-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
