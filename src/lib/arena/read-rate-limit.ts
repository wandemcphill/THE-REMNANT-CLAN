const hits = new Map<string, number[]>();

/**
 * Process-local guard for unauthenticated Arena reads. It limits a single instance;
 * it is not a global quota. Enough to reject a tight loop without storing match state.
 */
export function allowArenaRead(
  key: string,
  nowMs = Date.now(),
  limit = 60,
  windowMs = 60_000
): boolean {
  const recent = (hits.get(key) ?? []).filter((at) => nowMs - at < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(nowMs);
  hits.set(key, recent);
  if (hits.size > 5_000) {
    const oldest = hits.keys().next().value;
    if (oldest) hits.delete(oldest);
  }
  return true;
}

export function arenaReadKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || "local";
  return `${ip}:${new URL(request.url).pathname}`;
}

export function arenaReadLimitResponse(request: Request): Response | null {
  if (allowArenaRead(arenaReadKey(request))) return null;
  return new Response(
    JSON.stringify({ error: "Too many Arena reads. Retry shortly." }),
    { status: 429, headers: { "content-type": "application/json" } }
  );
}
