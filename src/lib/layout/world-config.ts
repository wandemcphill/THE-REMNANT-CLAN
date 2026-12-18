export type TrcWorld = "clan" | "stage" | "vault" | "ops";
export type TrcAppearance = "auto" | "dark" | "obsidian";

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

const STAGE_PREFIXES = [
  "/live",
  "/chase",
  "/arena",
  "/property-tycoon",
  "/ludo",
  "/games/whot-arena",
  "/games/scrabble",
  "/games/checkers",
  "/penalty-clash",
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
  "/ajo",
  "/rooms",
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
    label: "Community",
    tagline: "Home Feed, Members, Videos & Help",
    defaultHref: "/",
    surfaceScheme: "light",
  },
  stage: {
    id: "stage",
    label: "Live & Games",
    tagline: "TikTok Live, Box Battles, Arena & Giveaways",
    defaultHref: "/live",
    surfaceScheme: "dark",
  },
  vault: {
    id: "vault",
    label: "Wallet",
    tagline: "TRC Coins, Buy & Sell, Weekly Raffle & Referrals",
    defaultHref: "/wallet",
    surfaceScheme: "light",
  },
  ops: {
    id: "ops",
    label: "Admin",
    tagline: "Staff Tools, Treasury & Moderation",
    defaultHref: "/admin",
    surfaceScheme: "light",
  },
};

export interface NavLinkSpec {
  href: string;
  label: string;
  shortLabel?: string;
  matchPrefixes?: readonly string[];
  exact?: boolean;
}

export const CLAN_PILLAR_LINKS: readonly NavLinkSpec[] = [
  { href: "/", label: "Home", matchPrefixes: ["/"] },
  {
    href: "/feed",
    label: "Feed",
    matchPrefixes: ["/feed"],
  },
  {
    href: "/directory",
    label: "Members",
    matchPrefixes: [
      "/directory",
      "/gifters",
      "/subscribers",
      "/partners",
      "/affiliates",
      "/birthdays",
    ],
  },
  { href: "/connections", label: "Connections", matchPrefixes: ["/connections"] },
  {
    href: "/stickers",
    label: "Sticker Shop",
    matchPrefixes: ["/stickers"],
  },
  {
    href: "/trailers",
    label: "Videos & Photos",
    matchPrefixes: ["/trailers", "/albums"],
  },
  {
    href: "/clinic",
    label: "Help & Guides",
    matchPrefixes: ["/clinic", "/tutorials", "/help"],
  },
  {
    href: "/passport",
    label: "Member ID",
    matchPrefixes: ["/passport", "/verify"],
  },
  {
    href: "/dashboard",
    label: "My Account",
    matchPrefixes: ["/dashboard", "/messages", "/notifications", "/alerts"],
  },
  { href: "/advertise", label: "Advertise", matchPrefixes: ["/advertise"] },
];

export const STAGE_RAIL_LINKS: readonly NavLinkSpec[] = [
  { href: "/live", label: "Live Chat", shortLabel: "Live", exact: true },
  { href: "/chase", label: "Chase Game", shortLabel: "Chase" },
  { href: "/arena", label: "Game Arena", shortLabel: "Arena" },
  { href: "/arena/drop-zone", label: "Drop Zone", shortLabel: "Drop" },
  { href: "/property-tycoon", label: "Property Tycoon", shortLabel: "Tycoon" },
  { href: "/ludo", label: "Ludo 3D", shortLabel: "Ludo" },
  { href: "/games/whot-arena", label: "WHOT ARENA", shortLabel: "Whot" },
  { href: "/games/scrabble", label: "Scrabble", shortLabel: "Scrabble" },
  { href: "/games/checkers", label: "Checkers", shortLabel: "Checkers" },
  { href: "/penalty-clash", label: "Penalty Clash", shortLabel: "Penalty" },
  { href: "/leaderboards", label: "Rankings", shortLabel: "Ranks" },
  { href: "/live/stage", label: "Prize Wheel", shortLabel: "Wheel" },
  { href: "/battles", label: "Box Games", shortLabel: "Boxes" },
  { href: "/quizzes", label: "Live Quizzes", shortLabel: "Quizzes" },
  { href: "/giveaways", label: "Giveaways", shortLabel: "Prizes" },
  { href: "/missions", label: "Daily Tasks", shortLabel: "Tasks" },
  { href: "/recap", label: "Nightly Recap", shortLabel: "Recap" },
];

export const VAULT_RAIL_LINKS: readonly NavLinkSpec[] = [
  { href: "/wallet", label: "My Wallet", matchPrefixes: ["/wallet"], exact: true },
  { href: "/wallet/claim", label: "Daily Free Coins", matchPrefixes: ["/wallet/claim"] },
  {
    href: "/marketplace/buy",
    label: "Buy & Sell Coins",
    matchPrefixes: ["/marketplace", "/coins"],
  },
  { href: "/raffle", label: "Weekly Raffle", matchPrefixes: ["/raffle"] },
  { href: "/ajo", label: "TRC Ajo Circles", matchPrefixes: ["/ajo", "/rooms"] },
  {
    href: "/wallet/campaigns",
    label: "Bonus Tasks",
    matchPrefixes: ["/wallet/campaigns", "/campaigns"],
  },
  { href: "/referrals", label: "Invite Friends", matchPrefixes: ["/referrals"] },
];

export const TRADER_RAIL_LINKS: readonly NavLinkSpec[] = [
  { href: "/trader/dashboard", label: "Trader Overview" },
  { href: "/trader/offers", label: "P2P Offers" },
  { href: "/trader/orders", label: "Orders & Buyback", matchPrefixes: ["/trader/orders", "/trader/buyback"] },
  { href: "/trader/wholesale", label: "Wholesale & Payouts", matchPrefixes: ["/trader/wholesale", "/trader/payments", "/trader/history"] },
];

export function isNavLinkActive(pathname: string, item: NavLinkSpec): boolean {
  const clean = (pathname || "/").split("?")[0] || "/";
  if (item.exact) {
    return clean === item.href;
  }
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
export const PREHYDRATION_WORLD_SCRIPT = `(function(){try{var p=window.location.pathname||"/";var w="clan";if(p==="/admin"||p.indexOf("/admin/")===0)w="ops";else if(["/live","/chase","/arena","/property-tycoon","/ludo","/games/whot-arena","/games/scrabble","/games/checkers","/penalty-clash","/leaderboards","/challenge","/battles","/quizzes","/giveaways","/missions","/recap"].some(function(x){return p===x||p.indexOf(x+"/")===0;}))w="stage";else if(["/wallet","/marketplace","/raffle","/ajo","/rooms","/trader","/traders","/referrals","/coins","/cashout","/campaigns"].some(function(x){return p===x||p.indexOf(x+"/")===0;}))w="vault";document.documentElement.setAttribute("data-world",w);var a=localStorage.getItem("trc-appearance");if(a==="auto"||a==="dark"||a==="obsidian"){document.documentElement.setAttribute("data-appearance",a);}else{var legacy=localStorage.getItem("trc-theme");if(legacy==="sovereign-obsidian")document.documentElement.setAttribute("data-appearance","auto");}}catch(e){}})();`;
