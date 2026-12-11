import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "The Remnant Clan (TRC) — Mumcy Imisi HQ",
    short_name: "TRC Clan",
    description:
      "Official Digital Headquarters of The Remnant Clan (TRC) — Box Battles, Giveaways, Gifters, Sponsors, Subscribers & Affiliates.",
    start_url: "/",
    scope: "/",
    lang: "en",
    dir: "ltr",
    display: "standalone",
    orientation: "portrait",
    background_color: "#070709",
    theme_color: "#070709",
    categories: ["social", "entertainment", "lifestyle"],
    prefer_related_applications: false,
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
    shortcuts: [
      {
        name: "Watch LIVE",
        short_name: "LIVE",
        description: "Open Mumcy Imisi LIVE and clan alerts",
        url: "/live",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Arena",
        short_name: "Arena",
        description: "Join interactive clan Arena matches",
        url: "/arena",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Install TRC App",
        short_name: "Install",
        description: "Browser install guide and Android APK",
        url: "/download",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
