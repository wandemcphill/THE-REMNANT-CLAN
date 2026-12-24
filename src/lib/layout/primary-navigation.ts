export type PrimaryShellNavId =
  | "home"
  | "play"
  | "live"
  | "connections"
  | "community"
  | "wallet";

export const PRIMARY_SHELL_NAV: ReadonlyArray<{
  id: PrimaryShellNavId;
  label: string;
  href: string;
}> = [
  { id: "home", label: "Home", href: "/" },
  { id: "play", label: "Play", href: "/games" },
  { id: "live", label: "LIVE", href: "/live" },
  { id: "connections", label: "Connections", href: "/connections" },
  { id: "community", label: "Community", href: "/community" },
  { id: "wallet", label: "Wallet", href: "/wallet" },
] as const;

const PRIMARY_ROUTE_PREFIXES: Record<
  Exclude<PrimaryShellNavId, "home">,
  readonly string[]
> = {
  play: [
    "/games",
    "/ludo",
    "/property-tycoon",
    "/penalty-clash",
    "/boxing",
    "/danfo",
    "/japa",
    "/chase",
    "/arena",
    "/quiz",
    "/quizzes",
    "/leaderboards",
    "/challenge",
  ],
  live: ["/live", "/battles"],
  connections: ["/connections"],
  community: [
    "/community",
    "/feed",
    "/directory",
    "/gifters",
    "/subscribers",
    "/birthdays",
    "/albums",
    "/trailers",
    "/affiliates",
    "/help",
    "/passport",
    "/messages",
    "/notifications",
    "/alerts",
    "/profile",
  ],
  wallet: [
    "/wallet",
    "/marketplace",
    "/coins",
    "/cashout",
    "/raffle",
    "/active-giveaways",
    "/giveaways",
    "/ajo",
    "/rooms",
    "/trader",
    "/traders",
    "/campaigns",
    "/missions",
    "/referrals",
    "/recap",
  ],
};

function matchesPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Returns whether a route belongs to one of the five primary destinations. */
export function isPrimaryShellNavActive(
  pathname: string,
  destinationId: PrimaryShellNavId
): boolean {
  const clean = (pathname || "/").split("?")[0].split("#")[0] || "/";
  if (destinationId === "home") return clean === "/";
  return PRIMARY_ROUTE_PREFIXES[destinationId].some((prefix) =>
    matchesPath(clean, prefix)
  );
}

export const EXPLORE_MORE_GROUPS = [
  {
    id: "rewards",
    title: "Rewards & prizes",
    description: "Free rewards, paid draws and ways to earn loyalty points.",
    links: [
      { href: "/giveaways", label: "Free giveaways" },
      { href: "/active-giveaways", label: "Active giveaways" },
      { href: "/raffle", label: "Weekly raffle · 18+" },
      { href: "/missions", label: "Daily missions" },
      { href: "/referrals", label: "Invite friends" },
      { href: "/recap", label: "Nightly recap" },
    ],
  },
  {
    id: "wallet-savings",
    title: "Wallet & savings",
    description: "Money tools, savings circles and trader services.",
    links: [
      { href: "/marketplace/buy", label: "Buy & sell TRC Coin" },
      { href: "/ajo", label: "Ajo / Isusu circles" },
      { href: "/wallet/claim", label: "Daily free coins" },
      { href: "/wallet/campaigns", label: "Promotional campaigns" },
      { href: "/traders/apply", label: "Become a verified trader" },
    ],
  },
  {
    id: "creator-business",
    title: "Creator & business",
    description: "Tools for hosts, creators, affiliates and commercial partners.",
    links: [
      { href: "/host", label: "Host studio" },
      { href: "/live/stage", label: "TV stage & show tools" },
      { href: "/clinic", label: "Creator clinic" },
      { href: "/tutorials", label: "TikTok academy" },
      { href: "/affiliates", label: "Affiliate communities" },
      { href: "/advertise", label: "Advertise with TRC" },
      { href: "/partners", label: "Partners & sponsors" },
    ],
  },
  {
    id: "shop-gifts",
    title: "Shop & gifts",
    description: "Digital sticker packs and gifts for shows and chats.",
    links: [{ href: "/stickers", label: "Sticker packs & gifts" }],
  },
  {
    id: "community-account",
    title: "Community & account",
    description: "People, media, identity, messages and account support.",
    links: [
      { href: "/feed", label: "Community feed" },
      { href: "/directory", label: "Member directory" },
      { href: "/connections", label: "Connections · 18+" },
      { href: "/gifters", label: "Top gifters" },
      { href: "/subscribers", label: "Verified subscribers" },
      { href: "/birthdays", label: "Birthdays & wishes" },
      { href: "/albums", label: "Photo albums" },
      { href: "/trailers", label: "Movie trailers" },
      { href: "/help", label: "Community help" },
      { href: "/passport", label: "Clan Passport" },
      { href: "/dashboard", label: "My dashboard" },
      { href: "/messages", label: "Messages" },
      { href: "/notifications", label: "Notifications" },
      { href: "/alerts", label: "LIVE alerts" },
      { href: "/download", label: "Install the TRC app" },
    ],
  },
] as const;
