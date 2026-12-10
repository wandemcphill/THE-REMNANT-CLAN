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

type OfferWithProfileRef = {
  trader_profile_id?: string | null;
  profile?: {
    nationality: string;
    country_of_operation: string;
    status: string;
    username: string;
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
