import { NextRequest } from "next/server";
import { handleWorkerGet, handleWorkerPost } from "@/lib/communications/worker-http";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return handleWorkerGet(req);
}

export async function POST(req: NextRequest) {
  return handleWorkerPost(req);
}
