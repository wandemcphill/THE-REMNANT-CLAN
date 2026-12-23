import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "TRC Gaming & Community Platform — The Remnant Clan",
    short_name: "TRC",
    description:
      "Play multiplayer games, join live quizzes, watch creator shows and connect with the TRC online community.",
    start_url: "/",
    scope: "/",
    lang: "en",
    dir: "ltr",
    display: "standalone",
    orientation: "portrait",
    background_color: "#070709",
    theme_color: "#070709",
    categories: ["games", "entertainment", "social"],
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
