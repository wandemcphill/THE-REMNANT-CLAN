import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { TraderDeskNav } from "@/components/finance/TraderDeskNav";
import type { TrcTraderProfile } from "@/lib/finance/types";

export default async function TraderLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/trader/dashboard");

  const { data: profile } = await supabase
    .from("trc_trader_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!profile || (profile as TrcTraderProfile).status !== "approved") {
    redirect("/traders/apply");
  }

  const trader = profile as TrcTraderProfile;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <p className="text-[11px] uppercase tracking-[0.2em] text-rose-300/80">
        Trader desk
      </p>
      <p className="mt-1 text-sm text-zinc-400">
        {trader.legal_name} · {trader.country_of_operation}
      </p>
      <div className="mt-4">
        <TraderDeskNav />
      </div>
      {children}
    </div>
  );
}
