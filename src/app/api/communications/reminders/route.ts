import { NextRequest } from "next/server";
import { handleRemindersPost } from "@/lib/communications/worker-http";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return handleRemindersPost(req);
}
