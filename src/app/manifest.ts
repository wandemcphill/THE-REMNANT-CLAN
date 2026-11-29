import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "The Remnant Clan (TRC) — Mumcy Imisi HQ",
    short_name: "TRC Clan",
    description:
      "Official Digital Headquarters of The Remnant Clan (TRC) — Box Battles, Giveaways, Gifters, Sponsors, Subscribers & Affiliates.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#070709",
    theme_color: "#070709",
    categories: ["social", "entertainment", "lifestyle"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
