import { PageFrame } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { WalletClient } from "@/components/finance/WalletClient";
import {
  getWalletSummary,
  listPurchaseOrdersForTrader,
  listWalletTransactions,
} from "@/lib/finance/ledger";
import type { Profile } from "@/types/database";

export default async function WalletPage({
  searchParams,
}: {
  searchParams: Promise<{ purchase?: string }>;
}) {
  const { purchase: purchaseReturnRef } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth?mode=login&next=/wallet");
  }

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!me) {
    redirect("/auth?mode=login&next=/wallet");
  }

  const currentUser = me as Profile;
  const [{ summary, error: summaryError }, { rows: transactions, error: txError }] =
    await Promise.all([
      getWalletSummary(user.id),
      listWalletTransactions(user.id),
    ]);

  const { rows: purchaseOrders, error: poError } =
    await listPurchaseOrdersForTrader(user.id);

  return (
    
    <PageFrame>
    <WalletClient
      currentUser={currentUser}
      summary={summary}
      summaryError={summaryError}
      transactions={transactions}
      transactionsError={txError}
      purchaseOrders={purchaseOrders}
      purchaseOrdersError={poError}
      purchaseReturnRef={purchaseReturnRef ?? null}
    />
    </PageFrame>
  );
}
