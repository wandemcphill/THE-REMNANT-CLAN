/** Shared presentation helpers for the experience pass. No secrets. */

const FILLER_MARKERS = [
  "unsplash.com",
  "pexels.com",
  "pixabay.com",
  "placeholder.com",
  "loremflickr.com",
  "picsum.photos",
  "sample-videos.com",
  "samplelib.com",
  "bigbuckbunny",
  "/brand/trc-hero",
];

/** Stock, sample, and the repeated throne-room render. Real uploads stay. */
export function isFillerMedia(url: string | null | undefined): boolean {
  if (!url) return false;
  const value = url.toLowerCase();
  return FILLER_MARKERS.some((marker) => value.includes(marker));
}

/** Usernames inserted by the demo migrations. The founder account is not in this set. */
const DEMO_USERNAMES = new Set([
  "chiefmod_ade",
  "gifter_bayo",
  "partner_apex",
  "affiliate_kash",
  "sub_eniola",
  "sub_segun",
  "sub_amaka",
  "sub_kola",
]);

export function isDemoAccount(name: string | null | undefined): boolean {
  if (!name) return false;
  const clean = name.trim().replace(/^@/, "").toLowerCase();
  return DEMO_USERNAMES.has(clean);
}

/** Tuesday · 8:30 PM WAT — no seconds, West Africa Time. */
export function formatWat(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const period = read("dayPeriod").toUpperCase();
  return `${read("weekday")} · ${read("hour")}:${read("minute")} ${period} WAT`;
}

/** Internal path only. Rejects protocol-relative and off-site targets. */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  if (raw.includes("://") || raw.includes("\\") || raw.includes("\n")) return null;
  return raw;
}

export function destinationName(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith("/dashboard")) return "your dashboard";
  if (path.startsWith("/passport")) return "your clan passport";
  if (path.startsWith("/admin")) return "the command center";
  if (path.startsWith("/quizzes")) return "the quiz";
  if (path.startsWith("/messages")) return "your messages";
  if (path.startsWith("/live")) return "the live dashboard";
  if (path.startsWith("/coins")) return "the coin market";
  if (path.startsWith("/cashout")) return "the cash-out desk";
  if (path.startsWith("/clinic")) return "the coach clinic";
  if (path.startsWith("/tutorials")) return "the lesson";
  if (path.startsWith("/giveaways")) return "the giveaway";
  if (path.startsWith("/help")) return "the help queue";
  if (path.startsWith("/battles")) return "the battles";
  if (path.startsWith("/trailers")) return "the trailer";
  if (path.startsWith("/alerts")) return "your alerts";
  if (path.startsWith("/albums")) return "the albums";
  if (path.startsWith("/challenge")) return "your game challenge";
  if (path.startsWith("/chase")) return "CHASE";
  if (path.startsWith("/arena/drop-zone")) return "Drop Zone";
  if (path.startsWith("/arena")) return "TRC Arena";
  if (path.startsWith("/danfo")) return "TRC Danfo";
  if (path.startsWith("/japa")) return "JAPA";
  if (path.startsWith("/connections")) return "Connections";
  if (path.startsWith("/ludo")) return "Ludo";
  if (path.startsWith("/property-tycoon")) return "Property Tycoon";
  if (path.startsWith("/penalty-clash")) return "Penalty Clash";
  if (path.startsWith("/games/whot") || path.startsWith("/whot")) return "WHOT";
  if (path.startsWith("/games/scrabble")) return "Scrabble";
  if (path.startsWith("/games/checkers")) return "Checkers";
  if (path.startsWith("/games")) return "TRC Games";
  if (path.startsWith("/quiz")) return "TRC Quiz";
  if (path.startsWith("/host")) return "Platform Host";
  if (path.startsWith("/ajo") || path.startsWith("/rooms")) return "TRC Ajo / Isusu";
  if (path.startsWith("/community")) return "TRC Community";
  if (path.startsWith("/raffle")) return "the raffle";
  if (path.startsWith("/marketplace")) return "the coin marketplace";
  if (path.startsWith("/wallet")) return "your wallet";
  if (path.startsWith("/stickers") || path.startsWith("/shop")) return "the TRC Shop";
  if (path.startsWith("/advertise")) return "Advertise with TRC";
  if (path.startsWith("/partners") || path.startsWith("/sponsors")) return "TRC Sponsors";
  if (path.startsWith("/affiliates")) return "Affiliate Creator Hubs";
  if (path.startsWith("/leaderboards")) return "TRC Leaderboards";
  if (path.startsWith("/feed")) return "your feed";
  if (path.startsWith("/directory")) return "the member directory";
  if (path.startsWith("/missions")) return "missions";
  if (path.startsWith("/notifications")) return "your inbox";
  if (path.startsWith("/traders")) return "the trader desk";
  return null;
}
