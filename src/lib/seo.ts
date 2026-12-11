import type { Metadata } from "next";

export const PRODUCTION_SITE_URL = "https://theremnantclan.com";
export const DEVELOPMENT_SITE_URL = "http://localhost:3000";
export const FOUNDER_TIKTOK_URL = "https://www.tiktok.com/@mumcyimisiioluwa";

/**
 * Canonical public origin for metadata, robots and sitemap output.
 * NEXT_PUBLIC_APP_URL wins when it is a valid http(s) URL. Otherwise production
 * uses the real domain, so crawlers never receive localhost URLs from a deploy
 * that forgot the variable.
 */
export function getSiteUrl(
  env: { NODE_ENV?: string; NEXT_PUBLIC_APP_URL?: string } = process.env,
): string {
  const configured = env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // fall through to the default below
    }
  }
  return env.NODE_ENV === "production" ? PRODUCTION_SITE_URL : DEVELOPMENT_SITE_URL;
}

export type SeoRoute = {
  path: string;
  changeFrequency: "daily" | "weekly" | "monthly";
  priority: number;
};

/**
 * Logged-out public pages only. Every entry must render without a session.
 * Dynamic routes (/profile/[username], /verify/[serial], /sponsors/[slug],
 * /affiliates/[slug]) are excluded until they can be enumerated from data.
 */
export const PUBLIC_SEO_ROUTES: readonly SeoRoute[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/live", changeFrequency: "daily", priority: 0.9 },
  { path: "/battles", changeFrequency: "daily", priority: 0.9 },
  { path: "/giveaways", changeFrequency: "daily", priority: 0.8 },
  { path: "/raffle", changeFrequency: "weekly", priority: 0.8 },
  { path: "/directory", changeFrequency: "weekly", priority: 0.8 },
  { path: "/gifters", changeFrequency: "weekly", priority: 0.7 },
  { path: "/partners", changeFrequency: "weekly", priority: 0.7 },
  { path: "/affiliates", changeFrequency: "weekly", priority: 0.7 },
  { path: "/subscribers", changeFrequency: "weekly", priority: 0.6 },
  { path: "/trailers", changeFrequency: "weekly", priority: 0.6 },
  { path: "/birthdays", changeFrequency: "weekly", priority: 0.5 },
  { path: "/advertise", changeFrequency: "monthly", priority: 0.5 },
  { path: "/download", changeFrequency: "monthly", priority: 0.5 },
  { path: "/tutorials", changeFrequency: "monthly", priority: 0.4 },
  { path: "/recap", changeFrequency: "weekly", priority: 0.4 },
];

/**
 * Member, staff and money areas. Keep these out of search crawlers. They are
 * still protected by auth and RLS, so this is a crawl hint, not an access control.
 */
export const PRIVATE_SEO_PATHS: readonly string[] = [
  "/admin",
  "/api/",
  "/auth",
  "/alerts",
  "/cashout",
  "/dashboard",
  "/messages",
  "/notifications",
  "/trader",
  "/wallet",
];

export type PageSeo = { title: string; description: string };

/**
 * Titles and descriptions for public pages. Copy describes only features the
 * product actually runs today. Raffles are paid-ticket draws with an 18+
 * attestation, so the copy must not call them free. Keep giveaways, paid raffle,
 * and Live Stage wheel as separate products in public copy.
 */
export const PAGE_SEO: Record<string, PageSeo> = {
  "/": {
    title: "The Remnant Clan (TRC) — Box Battles, Raffles & Giveaways",
    description:
      "Official digital HQ of Mumcy Imisi's TikTok community: box battles, recharge card giveaways, paid TRC Coin raffles, top gifters and affiliate hosts.",
  },
  "/live": {
    title: "Mumcy Imisi LIVE — Box Battles, TV Wheel & Recharge Drops | TRC",
    description:
      "Watch the TRC live stage: box battle nights, TV entertainment wheel and recharge card drops. Register free on TRC HQ to vote and enter.",
  },
  "/battles": {
    title: "Box Games Arena — State, Church, Akewi & Bible Quiz Box Battles | TRC",
    description:
      "Apply for TRC box battles: State, Church hymn clashes (C&S, CAC, CCC), Country, Most Beautiful, Most Handsome, Football, Akewi and Bible Quiz. Vote finalists.",
  },
  "/giveaways": {
    title: "Giveaways & Recharge Card PINs | The Remnant Clan",
    description:
      "Enter legacy lucky draws and recharge card PIN drops on TRC. Separate from the paid weekday TRC Coin raffle on /raffle.",
  },
  "/raffle": {
    title: "Raffle Draws — Paid Tickets, Published Draw Rules | TRC",
    description:
      "Buy paid weekday TRC Coin raffle tickets from your wallet. 18+ only, seed commitments published before each draw. Not the free giveaways board.",
  },
  "/directory": {
    title: "Clan Directory — Leadership & Community Members | TRC",
    description:
      "Browse The Remnant Clan leadership and community directory, with official roles shown for every registered member.",
  },
  "/gifters": {
    title: "Top Gifters Hall — Official TRC Gifters | TRC",
    description:
      "Meet the official TRC gifters on the Top Gifters leaderboard, with their profiles, businesses and products showcased by Mumcy Imisi.",
  },
  "/partners": {
    title: "Official Partners & Sponsors | The Remnant Clan",
    description:
      "The official partners and sponsors of The Remnant Clan (TRC) and Mumcy Imisi's TikTok community.",
  },
  "/affiliates": {
    title: "Affiliate Creators & Community Hosts | TRC",
    description:
      "Find TRC affiliate hosts and their communities, with links to their TikTok live rooms and official TRC pages.",
  },
  "/subscribers": {
    title: "Subscribers — Mumcy Imisi TikTok Subscribers | TRC",
    description:
      "The verified TikTok subscribers of Mumcy Imisi who are eligible for subscriber-only giveaways and raffles on TRC.",
  },
  "/trailers": {
    title: "Trailers — Box Battles & Community Highlights | TRC",
    description:
      "Watch official trailers for TRC box battle nights, community highlights and clan announcements.",
  },
  "/birthdays": {
    title: "Member Birthdays | The Remnant Clan (TRC)",
    description:
      "Today's and this month's birthdays across The Remnant Clan community.",
  },
  "/advertise": {
    title: "Advertise with TRC — Verified Community Reach | The Remnant Clan",
    description:
      "Reach a verified registered community through TRC box battles, live shows and giveaways. Download the media kit and see placements.",
  },
  "/download": {
    title: "Download The Remnant Clan App — Android & iOS | TRC",
    description:
      "Install The Remnant Clan (TRC) app on Android or iPhone from your browser, or get the APK and store builds.",
  },
  "/tutorials": {
    title: "TikTok Live Tutorials — Go Live & Host Box Battles | TRC",
    description:
      "Practical TikTok live guides from Mumcy Imisi: going live, hosting box battles, withdrawing LIVE rewards and protecting your account.",
  },
  "/recap": {
    title: "Weekly Recap — Box Battles & Giveaways | The Remnant Clan",
    description:
      "The weekly recap of TRC box battle results, giveaway winners and community highlights.",
  },
};

/** Default social card shared with the root layout. */
export const DEFAULT_OG_IMAGE_PATH = "/brand/trc-hero.jpg";

export function defaultOgImageUrl(siteUrl: string = getSiteUrl()): string {
  return new URL(DEFAULT_OG_IMAGE_PATH, `${siteUrl}/`).toString();
}

/** Per-page metadata for a public route. Throws for routes missing copy, so a new page cannot ship without it. */
export function pageMetadata(path: string): Metadata {
  const seo = PAGE_SEO[path];
  if (!seo) {
    throw new Error(`No SEO copy registered for ${path}`);
  }
  const imageUrl = defaultOgImageUrl();
  const images = [
    {
      url: imageUrl,
      width: 1200,
      height: 630,
      alt: "The Remnant Clan — Mumcy Imisi Official Digital HQ",
    },
  ];
  return {
    title: seo.title,
    description: seo.description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: "The Remnant Clan (TRC)",
      title: seo.title,
      description: seo.description,
      url: path,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: seo.title,
      description: seo.description,
      images: [imageUrl],
    },
  };
}

/**
 * schema.org Organization and WebSite data for the root layout. The founder TikTok
 * link is the only sameAs entry, because it is the only verified external profile.
 */
export function organizationJsonLd(siteUrl: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: "The Remnant Clan (TRC)",
        alternateName: ["TRC", "TRC Clan", "Mumcy Imisi Official HQ"],
        url: siteUrl,
        logo: `${siteUrl}/icons/icon-512.png`,
        sameAs: [FOUNDER_TIKTOK_URL],
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: "The Remnant Clan (TRC)",
        publisher: { "@id": `${siteUrl}/#organization` },
        inLanguage: "en",
      },
    ],
  };
}
