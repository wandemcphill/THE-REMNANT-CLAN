export const MEMBER_CAMPAIGN_PATH = "/wallet/campaigns";

export function notificationHref(item: {
  payload?: { url?: unknown } | null;
  context_type?: string | null;
}): string | null {
  const url = item.payload?.url;
  if (typeof url === "string" && (url.startsWith("/") || url.startsWith("https://"))) {
    if (url === "/campaigns" || url.startsWith("/campaigns?")) {
      return `${MEMBER_CAMPAIGN_PATH}${url.slice("/campaigns".length)}`;
    }
    return url;
  }
  if (item.context_type === "raffle_draw") return "/raffle";
  if (item.context_type === "box_event") return "/battles";
  if (item.context_type === "campaign") return MEMBER_CAMPAIGN_PATH;
  if (item.context_type === "affiliate") return "/affiliates";
  if (item.context_type === "host") return "/live";
  if (item.context_type === "trc_gifts") return "/wallet";
  if (item.context_type === "trc_p2p_orders") return "/marketplace/orders";
  if (item.context_type === "trc_sticker_packs") return "/stickers";
  if (item.context_type === "trc_gifter_tier_config") return "/leaderboards";
  if (item.context_type?.startsWith("ajo")) return "/ajo";
  return null;
}
