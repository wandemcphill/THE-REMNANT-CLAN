import { NextRequest } from "next/server";
import { handleWorkerPost } from "@/lib/communications/worker-http";

/** Manual id lists are ignored. The worker claims due rows itself. */
export async function POST(req: NextRequest) {
  return handleWorkerPost(req);
}
