export type TrcWorld = "clan" | "stage" | "vault" | "ops";
export type TrcAppearance = "auto" | "dark" | "obsidian";

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

const STAGE_PREFIXES = [
  "/live",
  "/chase",
  "/arena",
  "/leaderboards",
  "/challenge",
  "/battles",
  "/quizzes",
  "/giveaways",
  "/missions",
  "/recap",
] as const;

const VAULT_PREFIXES = [
  "/wallet",
  "/marketplace",
  "/raffle",
  "/trader",
  "/traders",
  "/referrals",
  "/coins",
  "/cashout",
  "/campaigns",
] as const;

/**
 * Deterministic route-to-world resolver shared across SSR pre-hydration,
 * client WorldThemeProvider, AppShell, and automated unit tests.
 */
export function resolveWorldForPath(pathname: string): TrcWorld {
  const clean = (pathname || "/").split("?")[0].split("#")[0] || "/";
  if (matchesPrefix(clean, "/admin")) return "ops";
  if (STAGE_PREFIXES.some((prefix) => matchesPrefix(clean, prefix))) {
    return "stage";
  }
  if (VAULT_PREFIXES.some((prefix) => matchesPrefix(clean, prefix))) {
    return "vault";
  }
  return "clan";
}

export interface WorldMetadata {
  id: TrcWorld;
  label: string;
  tagline: string;
  defaultHref: string;
  surfaceScheme: "light" | "dark";
}

export const WORLD_META: Record<TrcWorld, WorldMetadata> = {
  clan: {
    id: "clan",
    label: "Clan",
    tagline: "Editorial HQ, Directory, Media & Passport",
    defaultHref: "/",
    surfaceScheme: "light",
  },
  stage: {
    id: "stage",
    label: "Stage",
    tagline: "LIVE Broadcast, Box Games, Arena & Drops",
    defaultHref: "/live",
    surfaceScheme: "dark",
  },
  vault: {
    id: "vault",
    label: "Vault",
    tagline: "TRC Coin Wallet, P2P Escrow, Raffle & Trader Desk",
    defaultHref: "/wallet",
    surfaceScheme: "light",
  },
  ops: {
    id: "ops",
    label: "Ops",
    tagline: "Staff Command, Treasury & Integrity Controls",
    defaultHref: "/admin",
    surfaceScheme: "light",
  },
};

export interface NavLinkSpec {
  href: string;
  label: string;
  shortLabel?: string;
  matchPrefixes?: readonly string[];
}

export const CLAN_PILLAR_LINKS: readonly NavLinkSpec[] = [
  { href: "/", label: "HQ Feed", matchPrefixes: ["/"] },
  {
    href: "/feed",
    label: "Social & Discover",
    matchPrefixes: ["/feed"],
  },
  {
    href: "/directory",
    label: "Directory & Pillars",
    matchPrefixes: [
      "/directory",
      "/gifters",
      "/subscribers",
      "/partners",
      "/affiliates",
      "/birthdays",
    ],
  },
  {
    href: "/stickers",
    label: "Sticker Shop",
    matchPrefixes: ["/stickers"],
  },
  {
    href: "/trailers",
    label: "Trailers & Albums",
    matchPrefixes: ["/trailers", "/albums"],
  },
  {
    href: "/clinic",
    label: "Clinic, Academy & Help",
    matchPrefixes: ["/clinic", "/tutorials", "/help"],
  },
  {
    href: "/passport",
    label: "Passport & Seal",
    matchPrefixes: ["/passport", "/verify"],
  },
  {
    href: "/dashboard",
    label: "Me & Inbox",
    matchPrefixes: ["/dashboard", "/messages", "/notifications", "/alerts"],
  },
  { href: "/advertise", label: "Advertise", matchPrefixes: ["/advertise"] },
];

export const STAGE_RAIL_LINKS: readonly NavLinkSpec[] = [
  { href: "/live", label: "LIVE Lounge", shortLabel: "LIVE" },
  { href: "/chase", label: "Chase Multiplayer", shortLabel: "Chase" },
  { href: "/arena", label: "Arena Hub", shortLabel: "Arena" },
  { href: "/leaderboards", label: "Leaderboards", shortLabel: "Ranks" },
  { href: "/live/stage", label: "TV Wheel", shortLabel: "Wheel" },
  { href: "/battles", label: "Box Games", shortLabel: "Boxes" },
  { href: "/quizzes", label: "LIVE Quizzes", shortLabel: "Quizzes" },
  { href: "/giveaways", label: "Giveaways", shortLabel: "Drops" },
  { href: "/missions", label: "Missions", shortLabel: "Missions" },
  { href: "/recap", label: "Nightly Recap", shortLabel: "Recap" },
];

export const VAULT_RAIL_LINKS: readonly NavLinkSpec[] = [
  { href: "/wallet", label: "Coin Wallet", matchPrefixes: ["/wallet"] },
  { href: "/wallet/claim", label: "Daily +5 Claim", matchPrefixes: ["/wallet/claim"] },
  {
    href: "/marketplace/buy",
    label: "P2P Marketplace",
    matchPrefixes: ["/marketplace", "/coins"],
  },
  { href: "/raffle", label: "Weekday Raffle", matchPrefixes: ["/raffle"] },
  {
    href: "/wallet/campaigns",
    label: "Promo Campaigns",
    matchPrefixes: ["/wallet/campaigns", "/campaigns"],
  },
  { href: "/referrals", label: "Invite & Referrals", matchPrefixes: ["/referrals"] },
];

export const TRADER_RAIL_LINKS: readonly NavLinkSpec[] = [
  { href: "/trader/dashboard", label: "Trader Overview" },
  { href: "/trader/offers", label: "P2P Offers" },
  { href: "/trader/orders", label: "Orders & Buyback", matchPrefixes: ["/trader/orders", "/trader/buyback"] },
  { href: "/trader/wholesale", label: "Wholesale & Payouts", matchPrefixes: ["/trader/wholesale", "/trader/payments", "/trader/history"] },
];

export function isNavLinkActive(pathname: string, item: NavLinkSpec): boolean {
  const clean = (pathname || "/").split("?")[0] || "/";
  if (item.href === "/" && (!item.matchPrefixes || item.matchPrefixes.length === 1)) {
    return clean === "/";
  }
  const prefixes = item.matchPrefixes ?? [item.href];
  return prefixes.some((p) => (p === "/" ? clean === "/" : matchesPrefix(clean, p)));
}

/**
 * Browser-safe inline resolver snippet mirrored inside RootLayout's pre-hydration
 * script so direct loads on /live or /wallet never flash the wrong color world.
 */
export const PREHYDRATION_WORLD_SCRIPT = `(function(){try{var p=window.location.pathname||"/";var w="clan";if(p==="/admin"||p.indexOf("/admin/")===0)w="ops";else if(["/live","/chase","/arena","/leaderboards","/challenge","/battles","/quizzes","/giveaways","/missions","/recap"].some(function(x){return p===x||p.indexOf(x+"/")===0;}))w="stage";else if(["/wallet","/marketplace","/raffle","/trader","/traders","/referrals","/coins","/cashout","/campaigns"].some(function(x){return p===x||p.indexOf(x+"/")===0;}))w="vault";document.documentElement.setAttribute("data-world",w);var a=localStorage.getItem("trc-appearance");if(a==="auto"||a==="dark"||a==="obsidian"){document.documentElement.setAttribute("data-appearance",a);}else{var legacy=localStorage.getItem("trc-theme");if(legacy==="sovereign-obsidian")document.documentElement.setAttribute("data-appearance","auto");}}catch(e){}})();`;
