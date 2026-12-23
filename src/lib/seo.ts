import type { Metadata } from "next";

export const PRODUCTION_SITE_URL = "https://remnantclan.co";
export const DEVELOPMENT_SITE_URL = "http://localhost:3000";
export const FOUNDER_TIKTOK_URL = "https://www.tiktok.com/@mumcyimisiioluwa";

/**
 * Canonical public origin for metadata, robots and sitemap output.
 * Production always uses the custom domain. This prevents a stale Render
 * NEXT_PUBLIC_APP_URL value from making Google treat the onrender.com host as
 * the canonical site. A configured URL remains useful in development/staging.
 */
export function getSiteUrl(
  env: { NODE_ENV?: string; NEXT_PUBLIC_APP_URL?: string } = process.env,
): string {
  if (env.NODE_ENV === "production") {
    return PRODUCTION_SITE_URL;
  }

  const configured = env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // fall through to the development default below
    }
  }
  return DEVELOPMENT_SITE_URL;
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
  { path: "/games", changeFrequency: "daily", priority: 0.95 },
  { path: "/games/trc-quiz-arena", changeFrequency: "daily", priority: 0.92 },
  { path: "/quizzes", changeFrequency: "daily", priority: 0.9 },
  { path: "/host", changeFrequency: "weekly", priority: 0.9 },
  { path: "/community", changeFrequency: "daily", priority: 0.9 },
  { path: "/connections", changeFrequency: "daily", priority: 0.85 },
  { path: "/connections/love", changeFrequency: "weekly", priority: 0.7 },
  { path: "/connections/friends", changeFrequency: "weekly", priority: 0.7 },
  { path: "/connections/requests", changeFrequency: "daily", priority: 0.75 },
  { path: "/connections/events", changeFrequency: "daily", priority: 0.8 },
  { path: "/connections/nikah", changeFrequency: "weekly", priority: 0.7 },
  { path: "/connections/introductions", changeFrequency: "weekly", priority: 0.65 },
  { path: "/connections/blueprint", changeFrequency: "weekly", priority: 0.65 },
  { path: "/live", changeFrequency: "daily", priority: 0.9 },
  { path: "/battles", changeFrequency: "daily", priority: 0.9 },
  { path: "/raffle", changeFrequency: "weekly", priority: 0.85 },
  { path: "/ajo", changeFrequency: "weekly", priority: 0.85 },
  { path: "/stickers", changeFrequency: "weekly", priority: 0.8 },
  { path: "/giveaways", changeFrequency: "daily", priority: 0.8 },
  { path: "/active-giveaways", changeFrequency: "daily", priority: 0.85 },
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
    title: "TRC Gaming & Community Platform | The Remnant Clan",
    description:
      "Remnantclan.co is the official TRC platform for multiplayer games, live quizzes, creator shows, Connections, Ajo / Isusu and TRC Coin.",
  },
  "/games": {
    title: "TRC Games — Quiz Arena, Ludo 3D, Boxing, WHOT, Danfo & JAPA",
    description:
      "Explore 11 TRC games: Quiz Arena, Ludo 3D, Property Tycoon, WHOT, Scrabble, Checkers, Drop Zone, Penalty Clash, TRC Boxing, Danfo & JAPA (18+).",
  },
  "/games/trc-quiz-arena": {
    title: "TRC Quiz Arena — Speed Challenge, Risk & Reward & Elada Match",
    description:
      "Compete in Speed Challenge, Risk & Reward, and Elada Match with 22,000+ verified global & country trivia questions and live tournaments.",
  },
  "/games/boxing": {
    title: "TRC Boxing Championship — 3D Ring Career & Arena | TRC",
    description:
      "Step into the TRC 3D Championship Ring with custom male and female fighters, Orthodox and Southpaw styles, gym progression, and permanent fight records.",
  },
  "/quizzes": {
    title: "TRC Quiz — Live Companion Quizzes, 18-Field Practice & CHASE",
    description:
      "Practice free across 18 trivia fields, join live host-run Bible & general knowledge quizzes, compete in CHASE, or queue 1v1 in Naija Quiz Arena.",
  },
  "/host": {
    title: "Platform Host — LIVE Shows, Box Battles & Creator Clinic | TRC",
    description:
      "Discover TRC hosting tools: LIVE moderation, TV Stage wheel, Box Games, Quiz-Show hosting, Gift-Stage overlays, Creator Clinic, and Affiliate Hubs.",
  },
  "/community": {
    title: "TRC Community HQ — Mumcy Imisi, Feed, Gifters & Live Shows",
    description:
      "Official community hub of The Remnant Clan and Mumcy Imisi: live broadcasts, clan updates, top gifters, birthdays, trailers, and verified members.",
  },
  "/ajo": {
    title: "TRC Ajo / Isusu — Native Rotational Savings Circles | TRC",
    description:
      "Explore structured TRC Ajo / Isusu savings circles with precommitted payout rotation, Ajo Flex sharing, and Rescue Seat safeguards (preview mode).",
  },
  "/stickers": {
    title: "TRC Shop — Nigerian Slang Sticker Packs & Digital Gifts | TRC",
    description:
      "Browse free and paid Nigerian slang sticker packs, animated studio reactions, and contextual digital gifts for TRC LIVE shows, games, and chats.",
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
  "/active-giveaways": {
    title: "Active Sponsored Giveaways & TRC Coin Raffles | TRC",
    description:
      "Search active TRC-sponsored giveaways and platform raffles. Free giveaways and paid-entry TRC Coin raffles are clearly labelled. 18+ only.",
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
  "/connections": {
    title: "TRC Connections — Love, Friends, Nikah, Events & Requests",
    description:
      "Explore Connections sections, privacy controls, sample cards and host-published public events before signing in. Participation is for adults 18+.",
  },
  "/connections/love": {
    title: "Connections Love — Consent-First Relationship Discovery | TRC",
    description:
      "Preview Connections Love privacy modes, mutual match mechanics and chat rules without creating an account.",
  },
  "/connections/friends": {
    title: "Connections Friends & Activities | TRC",
    description:
      "Explore friendship discovery and local RSVP activities on TRC Connections.",
  },
  "/connections/requests": {
    title: "Connections Requests — Public Previews & Lifecycle | TRC",
    description:
      "Preview how Connections Requests work and browse host-published public requests.",
  },
  "/connections/events": {
    title: "Connections Events — Community Meetups & Hangouts | TRC",
    description:
      "Browse public host-published hangouts, social nights and travel buddy listings on TRC Connections.",
  },
  "/connections/nikah": {
    title: "Connections Nikah — Private Marriage & Optional Wali Support | TRC",
    description:
      "Learn how TRC Nikah protects marriage profiles and gives invited Walis scoped oversight.",
  },
  "/connections/introductions": {
    title: "Connections Introductions — Mutual Consent Intros | TRC",
    description:
      "Preview how friends can introduce two TRC Connections members only when both accept.",
  },
  "/connections/blueprint": {
    title: "Connections Blueprint — Private Match Preferences | TRC",
    description:
      "Explore how private Blueprint must-haves, dealbreakers and compatibility alerts work on TRC.",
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
      alt: "TRC Gaming & Community Platform — The Remnant Clan",
    },
  ];
  return {
    title: seo.title,
    description: seo.description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: "TRC Gaming & Community Platform",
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
 * Structured data distinguishes the TRC product from other organisations that
 * use similar "Remnant" names. The founder's social profile belongs to the
 * Person entity, not the platform Organization entity.
 */
export function organizationJsonLd(siteUrl: string): Record<string, unknown> {
  const platformDescription =
    "TRC at remnantclan.co is The Remnant Clan's online gaming, live entertainment and community platform. It brings together multiplayer games, live quizzes, creator shows, social Connections, Ajo / Isusu circles, and a TRC Coin marketplace.";

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: "The Remnant Clan (TRC)",
        alternateName: [
          "TRC",
          "TRC Gaming Platform",
          "TRC Online Community",
          "Remnantclan.co",
        ],
        description: platformDescription,
        url: siteUrl,
        logo: `${siteUrl}/icons/icon-512.png`,
        founder: {
          "@type": "Person",
          name: "Mumcy Imisi",
          sameAs: [FOUNDER_TIKTOK_URL],
        },
        knowsAbout: [
          "Multiplayer online games",
          "Live quiz and trivia competitions",
          "Interactive creator shows",
          "Online social communities",
          "Ajo and Isusu savings circles",
          "TRC Coin peer-to-peer marketplace",
        ],
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: "TRC Gaming & Community Platform",
        alternateName: ["The Remnant Clan", "TRC"],
        description: platformDescription,
        publisher: { "@id": `${siteUrl}/#organization` },
        inLanguage: "en",
      },
      {
        "@type": "WebApplication",
        "@id": `${siteUrl}/#webapplication`,
        name: "TRC Gaming & Community Platform",
        url: siteUrl,
        applicationCategory: "EntertainmentApplication",
        operatingSystem: "Web browser",
        browserRequirements: "Requires JavaScript and a modern web browser.",
        description: platformDescription,
        featureList: [
          "Multiplayer games including Ludo, WHOT, Scrabble, Checkers, TRC Boxing, Danfo and JAPA",
          "Live trivia and quiz competitions",
          "Creator livestreams and interactive shows",
          "Adult Connections for social and relationship discovery",
          "Ajo and Isusu savings circles",
          "TRC Coin peer-to-peer marketplace",
        ],
        publisher: { "@id": `${siteUrl}/#organization` },
      },
    ],
  };
}
