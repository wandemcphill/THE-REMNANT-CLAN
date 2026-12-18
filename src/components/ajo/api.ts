"use client";

export class AjoClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export async function ajoFetch<T>(
  path: string,
  options?: { method?: string; body?: unknown }
): Promise<T> {
  const res = await fetch(`/api/ajo${path}`, {
    method: options?.method ?? "GET",
    headers:
      options?.body === undefined
        ? undefined
        : { "content-type": "application/json" },
    body: options?.body === undefined ? undefined : JSON.stringify(options.body),
    cache: "no-store",
  });

  const payload = (await res.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  if (!res.ok || payload.ok === false) {
    throw new AjoClientError(
      res.status,
      String(payload.code ?? "REQUEST_FAILED"),
      String(payload.error ?? `Request failed (${res.status})`)
    );
  }

  return payload as T;
}

/**
 * Formats integer/decimal TRC Coin balances cleanly without inventing any fiat FX rate.
 */
export function formatTrcAmount(amount: number | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return "0 TRC Coin";
  const rounded = Math.round(num * 100) / 100;
  return `${rounded.toLocaleString("en-US", { maximumFractionDigits: 2 })} TRC Coin`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
