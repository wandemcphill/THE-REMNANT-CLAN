/**
 * FP-GIVEAWAY journey contracts — recharge PIN / lucky-draw enter, draw, denials.
 * RPC happy+denial paths live in scripts/db/giveaway-journeys.test.mjs.
 * Keep separate from paid weekday TRC Coin raffle (FP-RAFFLE / #273).
 */

export const GIVEAWAY_ENTER_RPC = "enter_clan_giveaway" as const;
export const GIVEAWAY_DRAW_RPC = "draw_giveaway_winners" as const;

/** Paid raffle RPCs must never be used as giveaway prize authority. */
export const PAID_RAFFLE_RPCS = [
  "trc_raffle_buy_tickets",
  "trc_raffle_settle_draw",
  "trc_raffle_freeze_draw",
] as const;

export const GIVEAWAY_DENIAL = {
  unsigned: /sign in required to enter giveaway/i,
  inactive: /no longer active/i,
  notFound: /giveaway not found/i,
  subscribersOnly: /exclusively for mumcy imisi subscribers/i,
  insufficientTickets: /not enough raffle tickets/i,
  drawForbidden: /only mumcy imisi or chief moderators can run the official draw/i,
} as const;

export type GiveawayEnterResult = {
  entered?: boolean;
  replayed?: boolean;
};

export type GiveawayDrawResult = {
  winners_selected?: number;
  replayed?: boolean;
};

export function assertGiveawayEnterResult(
  result: GiveawayEnterResult | null | undefined,
  expect: { entered: boolean; replayed: boolean }
): { ok: boolean; detail: string } {
  const entered = result?.entered === true;
  const replayed = result?.replayed === true;
  const ok = entered === expect.entered && replayed === expect.replayed;
  return {
    ok,
    detail: `entered=${String(result?.entered)} replayed=${String(result?.replayed)} (exp entered=${expect.entered} replayed=${expect.replayed})`,
  };
}

export function assertGiveawayDrawResult(
  result: GiveawayDrawResult | null | undefined,
  expect: { winners_selected: number; replayed: boolean }
): { ok: boolean; detail: string } {
  const winners = Number(result?.winners_selected ?? -1);
  const replayed = result?.replayed === true;
  const ok = winners === expect.winners_selected && replayed === expect.replayed;
  return {
    ok,
    detail: `winners_selected=${String(result?.winners_selected)} replayed=${String(result?.replayed)} (exp ${expect.winners_selected}/${expect.replayed})`,
  };
}

export function assertRechargePinAssigned(pin: {
  winner_user_id?: string | null;
  revealed_at?: string | null;
  secret_pin?: string | null;
} | null | undefined): { ok: boolean; detail: string } {
  const hasWinner = Boolean(pin?.winner_user_id);
  const revealed = Boolean(pin?.revealed_at);
  const hasSecret = Boolean(pin?.secret_pin && String(pin.secret_pin).length > 0);
  const ok = hasWinner && revealed && hasSecret;
  return {
    ok,
    detail: `winner=${String(!!hasWinner)} revealed=${String(!!revealed)} secret=${String(!!hasSecret)}`,
  };
}

export function matchesGiveawayDenial(
  message: string | null | undefined,
  kind: keyof typeof GIVEAWAY_DENIAL
): boolean {
  if (!message) return false;
  return GIVEAWAY_DENIAL[kind].test(message);
}

/** Journey inventory: surfaces that must stay off paid raffle RPCs. */
export function giveawayJourneyRpcInventory(): {
  enter: typeof GIVEAWAY_ENTER_RPC;
  draw: typeof GIVEAWAY_DRAW_RPC;
  forbiddenPaidRaffle: readonly string[];
} {
  return {
    enter: GIVEAWAY_ENTER_RPC,
    draw: GIVEAWAY_DRAW_RPC,
    forbiddenPaidRaffle: [...PAID_RAFFLE_RPCS],
  };
}
