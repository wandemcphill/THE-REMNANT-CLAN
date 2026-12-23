/**
 * Product separation for FP-GIVEAWAY vs paid weekday TRC Coin raffle vs Live Stage wheel.
 *
 * Keep all three systems. Do not share winner APIs or prize authority.
 * - `/giveaways` — recharge PIN / lucky / cash draws via `enter_clan_giveaway` + `draw_giveaway_winners`
 * - `/raffle` — paid weekday TRC Coin raffle via `trc_raffle_buy_tickets` + commit-reveal settle
 * - `/live/stage` — TV entertainment wheel; client Math.random() never settles valuable prizes
 *
 * `profiles.raffle_tickets` are loyalty tickets spent on giveaway entry costs — not TRC Coin
 * raffle tickets (`trc_raffle_tickets`).
 */

export const PRODUCT_ROUTES = {
  giveaways: "/giveaways",
  raffle: "/raffle",
  liveStage: "/live/stage",
} as const;

export type LegacyGiveawayType =
  | "lucky_draw"
  | "recharge_card"
  | "raffle"
  | "cash";

/** Member-facing name for profiles.raffle_tickets (giveaway entry currency). */
export function loyaltyTicketLabel(count?: number): string {
  if (count === 1) return "loyalty ticket";
  return "loyalty tickets";
}

export function loyaltyTicketCounterLabel(): string {
  return "My loyalty tickets";
}

/** Admin form: ticket_cost burns profiles.raffle_tickets on enter. */
export function loyaltyTicketCostPlaceholder(): string {
  return "Loyalty ticket cost (0 = free)";
}

export function giveawayTypeLabel(type: LegacyGiveawayType | string): string {
  switch (type) {
    case "recharge_card":
      return "Recharge card";
    case "cash":
      return "Cash / bank grant";
    case "lucky_draw":
      return "Lucky draw";
    case "raffle":
      // Legacy enum value — not the paid TRC Coin board on /raffle.
      return "Loyalty-ticket draw";
    default:
      return String(type).replace(/_/g, " ");
  }
}

export function giveawayEnterCta(ticketCost: number): string {
  const cost = Math.max(0, Math.trunc(Number(ticketCost) || 0));
  if (cost <= 0) return "Enter giveaway free";
  return `Enter with ${cost} ${loyaltyTicketLabel(cost)}`;
}

export function giveawayEmptyStateDescription(): string {
  return "Daily recharge card drops, subscriber grants, and lucky draws appear here as soon as they open. Paid weekday TRC Coin raffles live on /raffle.";
}

export function giveawayRegistrationReason(): string {
  return "partake in recharge card drops, lucky draws, and cash giveaways";
}

export function giveawaysHeaderDisclaimer(): string {
  return "Recharge Card drops (hidden PINs revealed solely to winners), lucky draws, and exclusive Mumcy Imisi Subscribers-Only appreciation grants. Every draw requires at least two distinct entrant accounts. Live Stage TV wheel spins are entertainment only and are not prize authority. Paid TRC Coin raffles settle separately";
}

export function raffleBoardDisclaimer(): string {
  return "This is the paid weekday TRC Coin raffle. Legacy recharge PIN / lucky draws are on /giveaways. Live Stage wheel spins do not settle this board.";
}

/** Surfaces that must stay distinct in routing and prize authority. */
export function productSurfaceSeparation(): {
  giveaways: { route: string; winnerAuthority: string };
  raffle: { route: string; winnerAuthority: string };
  liveWheel: { route: string; winnerAuthority: string };
} {
  return {
    giveaways: {
      route: PRODUCT_ROUTES.giveaways,
      winnerAuthority: "draw_giveaway_winners (server RPC)",
    },
    raffle: {
      route: PRODUCT_ROUTES.raffle,
      winnerAuthority: "trc_raffle_settle_draw (commit-reveal server)",
    },
    liveWheel: {
      route: PRODUCT_ROUTES.liveStage,
      winnerAuthority: "entertainment only — never client Math.random for valuable prizes",
    },
  };
}
