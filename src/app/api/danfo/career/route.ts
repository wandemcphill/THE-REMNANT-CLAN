import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { danfoSchemaErrorResponse } from "@/lib/danfo/schemaErrors";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const { data, error } = await supabase
    .from("trc_danfo_careers")
    .select("save, updated_at")
    .eq("player_id", user.id)
    .maybeSingle();

  const schema = danfoSchemaErrorResponse(error);
  if (schema) return NextResponse.json(schema.body, { status: schema.status });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ save: data?.save ?? null, updatedAt: data?.updated_at ?? null });
}

export async function PUT(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const save = body?.save;
  if (!save || typeof save !== "object" || save.playerId !== user.id) {
    return NextResponse.json({ error: "Career save must belong to the signed-in player" }, { status: 400 });
  }

  const { error } = await supabase.from("trc_danfo_careers").upsert({
    player_id: user.id,
    save,
    updated_at: new Date().toISOString(),
  });

  const schema = danfoSchemaErrorResponse(error);
  if (schema) return NextResponse.json(schema.body, { status: schema.status });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ savedAtIso: new Date().toISOString() });
}
