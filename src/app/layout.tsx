import type { Metadata, Viewport } from "next";
import {
  Plus_Jakarta_Sans,
  Outfit,
  JetBrains_Mono,
  Newsreader,
} from "next/font/google";
import "./globals.css";
import { createClient, getServerAuthUser } from "@/lib/supabase/server";
import { getSiteUrl, organizationJsonLd } from "@/lib/seo";
import { AppShell } from "@/components/layout/AppShell";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { PREHYDRATION_WORLD_SCRIPT } from "@/lib/layout/world-config";
import { isClanStaff } from "@/lib/clan-config";
import {
  canViewTreasuryPage,
  isPlatformOwnerRole,
  type TreasuryPermissionFlags,
} from "@/lib/finance/permissions";
import { getWalletSummary } from "@/lib/finance/ledger";
import type { WalletDrawerSnapshot } from "@/components/finance/QuickWalletDrawer";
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
  title: "The Remnant Clan (TRC) — Play. Compete. Connect. Build.",
  description:
    "Play 3D board & arcade games, join live quizzes and CHASE, connect with adults 18+, explore TRC Ajo / Isusu circles, trade TRC Coins via verified merchants, and discover Mumcy Imisi's community.",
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
    siteName: "The Remnant Clan (TRC)",
    title: "The Remnant Clan (TRC) — Play. Compete. Connect. Build.",
    description:
      "Games, Quiz, Connections, Platform Host, Buy & Sell Coin, Raffle, Ajo / Isusu, Shop, Advertise, and Community in one platform.",
    images: [
      {
        url: "/brand/trc-hero.jpg",
        alt: "The Remnant Clan (TRC) — Play. Compete. Connect. Build.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "The Remnant Clan (TRC) — Play. Compete. Connect. Build.",
    description:
      "Games, Quiz, Connections, Platform Host, Buy & Sell Coin, Raffle, Ajo / Isusu, Shop, Advertise, and Community in one platform.",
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
  let walletSnapshot: WalletDrawerSnapshot | null = null;
  let isApprovedTrader = false;
  let hasTreasuryAccess = false;

  if (user) {
    const [
      { data: profile },
      { count: unreadCount },
      { summary: walletSummary },
      { data: traderRow },
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("dm_messages")
        .select("id", { count: "exact", head: true })
        .eq("is_read", false)
        .neq("sender_id", user.id),
      getWalletSummary(user.id),
      supabase
        .from("trc_trader_profiles")
        .select("status")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    currentUser = (profile as Profile | null) ?? null;
    initialUnreadDmCount = unreadCount ?? 0;
    isApprovedTrader =
      (traderRow as { status?: string } | null)?.status === "approved";

    if (walletSummary) {
      walletSnapshot = {
        ordinary: Number(
          walletSummary.classifications?.ordinary ?? walletSummary.available ?? 0
        ),
        promotional: Number(walletSummary.classifications?.promotional ?? 0),
        withdrawablePrize: Number(
          walletSummary.classifications?.withdrawable_prize ?? 0
        ),
      };
    }

    if (isClanStaff(currentUser?.role)) {
      const isOwner = isPlatformOwnerRole(currentUser?.role);
      if (isOwner) {
        hasTreasuryAccess = true;
      } else {
        const { data: perm } = await supabase
          .from("trc_coin_treasury_permissions")
          .select("*")
          .eq("grantee_user_id", user.id)
          .maybeSingle();
        const flags: TreasuryPermissionFlags | null = perm
          ? {
              can_transfer: Boolean(perm.can_transfer),
              can_view_treasury: Boolean(perm.can_view_treasury),
              can_view_history: Boolean(perm.can_view_history),
              max_transaction_amount: perm.max_transaction_amount ?? null,
              daily_transfer_limit: perm.daily_transfer_limit ?? null,
              approval_threshold: perm.approval_threshold ?? null,
              expires_at: perm.expires_at ?? null,
              active: Boolean(perm.active),
            }
          : null;
        hasTreasuryAccess = canViewTreasuryPage(false, flags);
      }
    }
  }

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
          <AppShell
            currentUser={currentUser}
            settings={(settingsRow as ClanSettings | null) ?? DEFAULT_SETTINGS}
            initialUnreadDmCount={initialUnreadDmCount}
            registeredMemberCount={
              registeredCountError ? null : (registeredMemberCount ?? null)
            }
            walletSnapshot={walletSnapshot}
            isApprovedTrader={isApprovedTrader}
            hasTreasuryAccess={hasTreasuryAccess}
          >
            {children}
          </AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
