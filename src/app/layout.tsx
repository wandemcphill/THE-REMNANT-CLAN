import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Outfit, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { createClient, getServerAuthUser } from "@/lib/supabase/server";
import { getSiteUrl, organizationJsonLd } from "@/lib/seo";
import { AppShell } from "@/components/layout/AppShell";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import type { ClanSettings, Profile } from "@/types/database";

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

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-trc-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: "The Remnant Clan (TRC) — Mumcy Imisi Official Digital HQ",
  description:
    "Official Digital Headquarters for Mumcy Imisi's TikTok Community. Apply for State, Church (C&S, CAC, CCC), Akewi & Bible Quiz Box Battles, enter Recharge Card & Subscriber Giveaways, explore Official Gifters, Partners & Affiliate Creators.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "TRC Clan",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    siteName: "The Remnant Clan (TRC)",
    title: "The Remnant Clan (TRC) — Mumcy Imisi Official HQ",
    description:
      "Community Box Battles, Automated Giveaways, Official Gifters, Corporate Sponsors & Affiliate Creator Hub.",
    images: [
      {
        url: "/brand/trc-hero.jpg",
        alt: "The Remnant Clan (TRC) — Mumcy Imisi Official HQ",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "The Remnant Clan (TRC) — Mumcy Imisi Official HQ",
    description:
      "Community Box Battles, Automated Giveaways, Official Gifters, Corporate Sponsors & Affiliate Creator Hub.",
    images: ["/brand/trc-hero.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#070709",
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createClient();

  const [
    user,
    { data: settingsRow },
    { count: registeredMemberCount, error: registeredCountError },
  ] = await Promise.all([
    getServerAuthUser(),
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
  ]);

  let currentUser: Profile | null = null;
  let initialUnreadDmCount = 0;
  if (user) {
    const [{ data: profile }, { count: unreadCount }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("dm_messages")
        .select("id", { count: "exact", head: true })
        .eq("is_read", false)
        .neq("sender_id", user.id),
    ]);
    currentUser = (profile as Profile | null) ?? null;
    initialUnreadDmCount = unreadCount ?? 0;
  }

  return (
    <html
      lang="en"
      className={`dark ${fontSans.variable} ${fontDisplay.variable} ${fontMono.variable}`}
      data-theme="sovereign-obsidian"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('trc-theme');if(t){document.documentElement.setAttribute('data-theme',t)}}catch(e){}`,
          }}
        />
      </head>
      <body className="antialiased selection:bg-amber-400/30 selection:text-amber-100">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd(getSiteUrl())).replace(/</g, "\\u003c") }} />
        <ThemeProvider>
          <AppShell
            currentUser={currentUser}
            settings={(settingsRow as ClanSettings | null) ?? DEFAULT_SETTINGS}
            initialUnreadDmCount={initialUnreadDmCount}
            registeredMemberCount={registeredCountError ? null : (registeredMemberCount ?? null)}
          >
            {children}
          </AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
