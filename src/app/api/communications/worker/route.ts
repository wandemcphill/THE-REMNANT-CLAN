import { NextRequest } from "next/server";
import { handleWorkerPost } from "@/lib/communications/worker-http";

export async function POST(req: NextRequest) {
  return handleWorkerPost(req);
}
