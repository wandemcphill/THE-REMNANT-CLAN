import { NextResponse } from "next/server";
import {
  requireV1User,
  toV1MyTicketsDto,
} from "@/lib/finance/raffle-v1-server";

export const runtime = "nodejs";

export async function GET() {
  const { error, supabase, user } = await requireV1User();
  if (error) return error;
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data, error: ticketError } = await supabase
    .from("trc_raffle_tickets")
    .select("id, draw_id, ticket_number")
    .eq("user_id", user.id);
  if (ticketError) {
    return NextResponse.json({ error: ticketError.message }, { status: 500 });
  }

  return NextResponse.json(
    toV1MyTicketsDto(
      (data ?? []) as Array<{
        id: string;
        draw_id: string;
        ticket_number?: string | number | null;
      }>,
    ),
  );
}
