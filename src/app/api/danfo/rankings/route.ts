import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { danfoSchemaErrorResponse } from "@/lib/danfo/schemaErrors";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const season = Number(new URL(request.url).searchParams.get("season") || "1");
  const { data, error } = await supabase
    .from("trc_danfo_season_results")
    .select(
      "player_id, display_name, season_number, net_profit_naira, gross_revenue_naira, operating_expenses_naira, completed_trips, primary_vehicle",
    )
    .eq("season_number", season)
    .order("net_profit_naira", { ascending: false })
    .limit(50);

  const schema = danfoSchemaErrorResponse(error);
  if (schema) return NextResponse.json(schema.body, { status: schema.status });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ rows: data ?? [], viewerId: user.id });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body || body.playerId !== user.id) {
    return NextResponse.json({ error: "Rankings can only be submitted for the signed-in player" }, { status: 400 });
  }

  const { error } = await supabase.from("trc_danfo_season_results").upsert({
    player_id: user.id,
    season_number: Number(body.seasonNumber) || 1,
    display_name: String(body.displayName || "TRC Driver"),
    net_profit_naira: Number(body.netProfitNaira) || 0,
    gross_revenue_naira: Number(body.grossRevenueNaira) || 0,
    operating_expenses_naira: Number(body.operatingExpensesNaira) || 0,
    completed_trips: Number(body.completedTrips) || 0,
    primary_vehicle: String(body.primaryVehicle || "keke_napep"),
    updated_at: new Date().toISOString(),
  });

  const schema = danfoSchemaErrorResponse(error);
  if (schema) return NextResponse.json(schema.body, { status: schema.status });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ accepted: true });
}
