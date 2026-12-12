import { NextResponse } from "next/server";
import {
  QUIZ_PACK_CATALOG,
  TOTAL_QUIZ_PACK_QUESTIONS,
} from "@/lib/quiz-packs/catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    totalQuestions: TOTAL_QUIZ_PACK_QUESTIONS,
    totalPacks: QUIZ_PACK_CATALOG.length,
    packs: QUIZ_PACK_CATALOG,
  });
}
