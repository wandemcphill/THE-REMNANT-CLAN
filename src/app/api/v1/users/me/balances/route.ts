import { NextResponse } from "next/server";
import {
  loadWalletBalances,
  requireV1User,
  toV1BalancesDto,
} from "@/lib/finance/raffle-v1-server";

export const runtime = "nodejs";

export async function GET() {
  const { error, supabase } = await requireV1User();
  if (error) return error;
  const balances = await loadWalletBalances(supabase);
  return NextResponse.json(toV1BalancesDto(balances));
}
