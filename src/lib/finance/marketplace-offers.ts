import type { SupabaseClient } from "@supabase/supabase-js";

export type ApprovedTraderCard = {
  id: string;
  user_id: string;
  username: string;
  nationality: string;
  country_of_operation: string;
  status: string;
  payment_methods: unknown;
};

export type MarketplaceTraderSummary = {
  id: string;
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  nationality: string;
  country_of_operation: string;
  city: string | null;
  status: string;
  payment_methods: unknown;
  trading_experience: string | null;
  verified_at: string | null;
  completed_orders: number;
  rating_avg: number | string | null;
  active_trc_offers: number;
  active_tiktok_offers: number;
  supports_tiktok_coin: boolean;
};

type OfferWithProfileRef = {
  trader_profile_id?: string | null;
  profile?: {
    nationality: string;
    country_of_operation: string;
    city?: string | null;
    status: string;
    username: string;
    supports_tiktok_coin?: boolean;
  };
  [key: string]: unknown;
};

/**
 * Attach non-PII approved trader card fields via SECURITY DEFINER RPC
 * so marketplace pages do not require broad SELECT access on trc_trader_profiles.
 */
export async function attachApprovedTraderCards<T extends OfferWithProfileRef>(
  supabase: SupabaseClient,
  offers: T[] | null | undefined
): Promise<T[]> {
  if (!offers || offers.length === 0) return [];

  const profileIds = Array.from(
    new Set(
      offers
        .map((offer) => offer.trader_profile_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  );
  if (profileIds.length === 0) return offers;

  const { data: extended, error: extError } = await supabase.rpc(
    "trc_list_marketplace_traders",
    { p_profile_ids: profileIds }
  );

  if (!extError && Array.isArray(extended)) {
    const byId = new Map<string, MarketplaceTraderSummary>();
    for (const row of extended as MarketplaceTraderSummary[]) {
      if (row?.id) byId.set(row.id, row);
    }
    return offers.map((offer) => {
      const card = offer.trader_profile_id
        ? byId.get(offer.trader_profile_id)
        : undefined;
      if (!card) return offer;
      return {
        ...offer,
        profile: {
          nationality: card.nationality,
          country_of_operation: card.country_of_operation,
          city: card.city,
          status: card.status,
          username: card.username,
          supports_tiktok_coin: card.supports_tiktok_coin,
        },
      };
    });
  }

  const { data: cards, error } = await supabase.rpc(
    "trc_list_approved_trader_cards",
    { p_profile_ids: profileIds }
  );
  if (error || !Array.isArray(cards)) {
    return offers;
  }

  const byId = new Map<string, ApprovedTraderCard>();
  for (const row of cards as ApprovedTraderCard[]) {
    if (row?.id) byId.set(row.id, row);
  }

  return offers.map((offer) => {
    const card = offer.trader_profile_id
      ? byId.get(offer.trader_profile_id)
      : undefined;
    if (!card) return offer;
    return {
      ...offer,
      profile: {
        nationality: card.nationality,
        country_of_operation: card.country_of_operation,
        status: card.status,
        username: card.username,
      },
    };
  });
}

export async function listApprovedMarketplaceTraders(
  supabase: SupabaseClient
): Promise<MarketplaceTraderSummary[]> {
  const { data, error } = await supabase.rpc("trc_list_marketplace_traders", {
    p_profile_ids: null,
  });
  if (!error && Array.isArray(data)) {
    return data as MarketplaceTraderSummary[];
  }
  const { data: legacy, error: legacyErr } = await supabase.rpc(
    "trc_list_approved_trader_cards",
    { p_profile_ids: null }
  );
  if (legacyErr || !Array.isArray(legacy)) return [];
  return (legacy as ApprovedTraderCard[]).map((c) => ({
    id: c.id,
    user_id: c.user_id,
    username: c.username,
    display_name: c.username,
    avatar_url: null,
    nationality: c.nationality,
    country_of_operation: c.country_of_operation,
    city: null,
    status: c.status,
    payment_methods: c.payment_methods,
    trading_experience: null,
    verified_at: null,
    completed_orders: 0,
    rating_avg: null,
    active_trc_offers: 0,
    active_tiktok_offers: 0,
    supports_tiktok_coin: false,
  }));
}
