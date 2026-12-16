import { NextResponse } from "next/server";
import { getWalletSummary } from "@/lib/finance/ledger";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const wallet = await getWalletSummary(user.id);
  if (wallet.error || !wallet.summary) {
    return NextResponse.json({ error: wallet.error || "Wallet unavailable" }, { status: 500 });
  }

  const summary = wallet.summary as { available?: number; total?: number };
  const balance = Number(summary.available ?? summary.total ?? 0);
  return NextResponse.json({
    trcCoinBalance: Number.isFinite(balance) ? balance : 0,
    note: "TRC Coins are read from the platform wallet. Danfo naira is not converted and cannot be minted here.",
  });
}
