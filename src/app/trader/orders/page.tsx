import { createClient } from "@/lib/supabase/server";
import {
  TraderOrdersClient,
  type TraderP2pOrder,
} from "@/components/finance/TraderOrdersClient";

export default async function TraderOrdersPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("trc_p2p_orders")
    .select(
      "id, direction, coin_qty, quoted_rate_ngn, fiat_total, payment_method, status, payment_window_expires_at, proof_json, created_at, customer:profiles!trc_p2p_orders_customer_user_id_fkey(username, display_name)"
    )
    .eq("trader_user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <div>
      <h1 className="font-serif text-3xl text-zinc-50">Orders</h1>
      <p className="mt-2 mb-8 max-w-2xl text-sm text-zinc-400">
        Confirm release only after you have received fiat on a customer buy. Open a dispute
        while the payment window is still live. Expired orders are restored by the desk worker.
      </p>
      <TraderOrdersClient
        orders={(data || []) as TraderP2pOrder[]}
        loadError={error?.message ?? null}
      />
    </div>
  );
}
