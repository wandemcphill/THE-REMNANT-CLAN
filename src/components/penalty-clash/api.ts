/** Tiny typed fetch helper for /api/penalty-clash/*. Errors never throw: callers get a discriminated result. */

export type PcApiResult<T> =
  | { ok: true; data: T; status: number }
  | { ok: false; error: string; code?: string; status: number };

export async function pcApi<T>(path: string, init?: { method?: string; body?: unknown }): Promise<PcApiResult<T>> {
  try {
    const res = await fetch(`/api/penalty-clash${path}`, {
      method: init?.method ?? (init?.body !== undefined ? "POST" : "GET"),
      headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof json.error === "string" ? json.error : "Request failed.",
        code: typeof json.code === "string" ? json.code : undefined,
      };
    }
    return { ok: true, data: json as T, status: res.status };
  } catch {
    return { ok: false, status: 0, error: "Network error. Check your connection and try again." };
  }
}

/** A fresh idempotency key. Keep ONE per confirmed intent and reuse it for retries of that same intent. */
export function newIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${rand}`;
}

export interface PcQuoteView {
  operation: "room" | "tournament" | "career";
  amount: number;
  pricesEnabled: boolean;
  pricingVersion: number;
  requiresConfirmation: boolean;
  seasonPassActive?: boolean;
  careerModel?: "session" | "challenge" | "season_pass";
}

export interface PcConfigView {
  enabled: boolean;
  balance: number | null;
  rulesVersion: string;
  pricesEnabled: boolean;
  quotes: { room: PcQuoteView; tournament: PcQuoteView; career: PcQuoteView };
  tournamentSizes: number[];
  tournamentFormats: ("single_elimination" | "round_robin")[];
  penaltiesPerTeamDefault: number;
  careerModel: "session" | "challenge" | "season_pass";
  careerSessionAttempts: number;
  lockTimeoutSeconds: number;
}
