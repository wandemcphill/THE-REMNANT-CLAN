import { NextResponse } from "next/server";
import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { getAjoService } from "@/lib/ajo/runtime";
import { toAjoErrorResponse } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const csv = await getAjoService().buildStatementCsv(actor.userId);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="trc-ajo-statement-${actor.username}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
