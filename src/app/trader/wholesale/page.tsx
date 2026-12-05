import { createClient } from "@/lib/supabase/server";
import { TraderWholesaleClient } from "@/components/finance/TraderWholesaleClient";

export default async function TraderWholesalePage() {
  const supabase = await createClient();
  const { data: settings, error } = await supabase
    .from("trc_coin_finance_settings")
    .select(
      "wholesale_sell_rate_ngn, payment_mode, paystack_enabled, korapay_enabled, min_order_qty, max_order_qty, manual_bank_name, manual_account_number, manual_account_name, manual_payment_instructions"
    )
    .eq("id", "trc")
    .maybeSingle();

  return (
    <div>
      <h1 className="font-serif text-3xl text-zinc-50">Wholesale</h1>
      <p className="mt-2 mb-8 max-w-2xl text-sm text-zinc-400">
        Approved traders buy inventory from treasury. Coins land in the trader wallet after
        payment settles.
      </p>
      {error ? (
        <p className="text-sm text-rose-300" role="alert">
          {error.message}
        </p>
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
        />
      )}
    </div>
  );
}
