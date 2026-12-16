import { createServiceRoleClient } from "@/lib/automation-auth";
import { TrcFinanceError } from "@/lib/finance/ledger";
import type { TrcCoinPostTransactionInput, TrcCoinPostTransactionResult } from "@/lib/finance/types";
import type { CoinPoster, LudoLedgerDeps } from "./ledger";
import { supabaseLudoStore } from "./supabase-store";

/**
 * Production poster. It only ever calls the escrow-scoped SECURITY DEFINER wrapper `trc_ludo_post`, which
 * refuses any posting that does not match one of the four Ludo shapes (hold / settle / refund / theme).
 */
export const supabaseLudoPoster: CoinPoster = {
  async post(input: TrcCoinPostTransactionInput): Promise<TrcCoinPostTransactionResult> {
    const c = createServiceRoleClient();
    if (!c) throw new TrcFinanceError("SUPABASE_SERVICE_ROLE_KEY is not configured for financial operations");
    const { data, error } = await c.rpc("trc_ludo_post", { p_payload: input });
    if (error) throw new TrcFinanceError(error.message);
    return data as TrcCoinPostTransactionResult;
  },
};

export function productionLudoLedgerDeps(): LudoLedgerDeps {
  return { store: supabaseLudoStore, poster: supabaseLudoPoster };
}
