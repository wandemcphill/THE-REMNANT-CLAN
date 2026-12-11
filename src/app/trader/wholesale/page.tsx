import { PageHeader } from "@/components/layout/PageChrome";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import { createClient } from "@/lib/supabase/server";
import { TraderWholesaleClient } from "@/components/finance/TraderWholesaleClient";

export default async function TraderWholesalePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: settings, error }, manualRes] = await Promise.all([
    supabase
      .from("trc_coin_finance_settings")
      .select(
        "wholesale_sell_rate_ngn, payment_mode, paystack_enabled, korapay_enabled, min_order_qty, max_order_qty, manual_bank_name, manual_account_number, manual_account_name, manual_payment_instructions"
      )
      .eq("id", "trc")
      .maybeSingle(),
    user
      ? supabase
          .from("trc_coin_purchase_orders")
          .select(
            "id, coin_qty, fiat_amount, wholesale_rate_snapshot, internal_reference, status, evidence_path, transfer_reference, created_at"
          )
          .eq("trader_user_id", user.id)
          .eq("provider", "manual")
          .order("created_at", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [] }),
  ]);

  return (
    
    <div>
      <PageHeader
        title="Wholesale"
        description="Approved traders buy inventory from treasury. Coins land in the trader wallet after payment settles."
      />
      {error ? (
        <StatusBanner
          tone="error"
          title="Wholesale unavailable"
          message={error.message}
        />
      ) : (
        <TraderWholesaleClient
          sellRate={(settings?.wholesale_sell_rate_ngn as string | number | null) ?? null}
          paymentMode={(settings?.payment_mode as string | null) ?? null}
          paystackEnabled={Boolean(settings?.paystack_enabled)}
          korapayEnabled={Boolean(settings?.korapay_enabled)}
          minQty={(settings?.min_order_qty as string | number | null) ?? null}
          maxQty={(settings?.max_order_qty as string | number | null) ?? null}
          manualBankName={(settings?.manual_bank_name as string | null) ?? null}
          manualAccountNumber={(settings?.manual_account_number as string | null) ?? null}
          manualAccountName={(settings?.manual_account_name as string | null) ?? null}
          manualInstructions={(settings?.manual_payment_instructions as string | null) ?? null}
          manualOrders={(manualRes?.data as never[]) ?? []}
        />
      )}
    </div>
  );
}
