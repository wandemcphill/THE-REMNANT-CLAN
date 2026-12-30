import type { Metadata, Viewport } from "next";
import {
  Plus_Jakarta_Sans,
  Outfit,
  JetBrains_Mono,
  Newsreader,
} from "next/font/google";
import "./globals.css";
import { getSiteUrl, organizationJsonLd } from "@/lib/seo";
import { AppShell } from "@/components/layout/AppShell";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { LiveGamePresenceProvider } from "@/components/games/LiveGamePresence";
import { VisitorTracker } from "@/components/analytics/VisitorTracker";
import { PREHYDRATION_WORLD_SCRIPT } from "@/lib/layout/world-config";
import type { ClanSettings } from "@/types/database";

const fontSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-trc-sans",
  display: "swap",
});

const fontDisplay = Outfit({
  subsets: ["latin"],
  variable: "--font-trc-display",
  display: "swap",
});

const fontEditorial = Newsreader({
  subsets: ["latin"],
  variable: "--font-trc-editorial",
  display: "swap",
});

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-trc-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: "TRC Gaming & Community Platform | The Remnant Clan",
  description:
    "Remnantclan.co is the official TRC platform for multiplayer games, live quizzes, creator shows, Connections, Ajo / Isusu and TRC Coin.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "TRC",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    siteName: "TRC Gaming & Community Platform",
    title: "TRC Gaming & Community Platform | The Remnant Clan",
    description:
      "Play multiplayer games, compete in live quizzes, watch creator shows, join Connections and Ajo / Isusu circles, and use the TRC Coin marketplace.",
    images: [
      {
        url: "/brand/trc-hero.jpg",
        alt: "TRC Gaming & Community Platform | The Remnant Clan",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "TRC Gaming & Community Platform | The Remnant Clan",
    description:
      "Play multiplayer games, compete in live quizzes, watch creator shows, join Connections and Ajo / Isusu circles, and use the TRC Coin marketplace.",
    images: ["/brand/trc-hero.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#060B1A",
  width: "device-width",
  initialScale: 1,
  // Required for env(safe-area-inset-*) on notched iOS / Android PWAs.
  viewportFit: "cover",
};

const DEFAULT_SETTINGS: ClanSettings = {
  id: "trc",
  clan_name: "The Remnant Clan",
  short_code: "TRC",
  founder_name: "Mumcy Imisi",
  founder_tiktok_handle: "@mumcyimisiioluwa",
  founder_tiktok_url: "https://www.tiktok.com/@mumcyimisiioluwa",
  is_live_now: true,
  live_title: "Mumcy Imisi LIVE — Community Box Games Arena",
  live_stream_url: "https://www.tiktok.com/@mumcyimisiioluwa/live",
  baseline_community_reach: 64200,
  updated_at: new Date().toISOString(),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fontSans.variable} ${fontDisplay.variable} ${fontEditorial.variable} ${fontMono.variable}`}
      data-world="clan"
      data-appearance="auto"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: PREHYDRATION_WORLD_SCRIPT,
          }}
        />
      </head>
      <body className="antialiased selection:bg-[var(--trc-blue)]/20 selection:text-[var(--trc-ink)]">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationJsonLd(getSiteUrl())).replace(
              /</g,
              "\\u003c"
            ),
          }}
        />
        <ThemeProvider>
          <VisitorTracker />
          <LiveGamePresenceProvider>
            <AppShell
            currentUser={null}
            settings={DEFAULT_SETTINGS}
            initialUnreadDmCount={0}
            registeredMemberCount={null}
            walletSnapshot={null}
            isApprovedTrader={false}
            hasTreasuryAccess={false}
          >
            {children}
            </AppShell>
          </LiveGamePresenceProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
