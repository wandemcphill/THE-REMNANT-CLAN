"use client";

/** Thin typed client for /api/connections/*. The server is authoritative: this never decides eligibility or access. */

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export type Json = Record<string, unknown>;

export async function api<T = Json>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/connections/${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok || j.ok === false) {
    throw new ApiError(res.status, String(j.code ?? "error"), String(j.error ?? `Request failed (${res.status})`));
  }
  return j as T;
}

export const get = <T = Json>(path: string) => api<T>("GET", path);
export const post = <T = Json>(path: string, body: unknown = {}) => api<T>("POST", path, body);
export const patch = <T = Json>(path: string, body: unknown) => api<T>("PATCH", path, body);
export const put = <T = Json>(path: string, body: unknown) => api<T>("PUT", path, body);
export const del = <T = Json>(path: string) => api<T>("DELETE", path);

export async function upload<T = Json>(path: string, form: FormData): Promise<T> {
  const res = await fetch(`/api/connections/${path}`, { method: "POST", body: form, cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok || j.ok === false) throw new ApiError(res.status, String(j.code ?? "error"), String(j.error ?? `Upload failed (${res.status})`));
  return j as T;
}

export const qs = (o: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    p.set(k, Array.isArray(v) ? v.join(",") : v === true ? "1" : typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

// ---------------------------------------------------------------- shapes the UI relies on (mirrors server projections)
export type Pillar = "love" | "friends" | "nikah";

export interface MediaView {
  id: string; kind: "photo" | "video"; variant: string; url: string | null; posterUrl: string | null;
  playable: boolean; locked: boolean; isPrimary: boolean; isIntro: boolean; isPrivateAlbum: boolean; durationSeconds: number | null;
}
export interface ProfileCard {
  userId: string; displayName: string; age: number; gender: string; headline: string; bio: string; location: string;
  distance: string | null; verified: boolean; pillars: Pillar[]; intentions: string[]; interests: string[]; languages: string[];
  attributes: Record<string, unknown>; religion: string | null; denomination: string | null; ethnicity: string | null;
  nikah: Record<string, unknown> | null; media: MediaView[]; introVideo: MediaView | null; completionScore: number;
  labels: Array<"featured" | "boosted">; compat: { scorePercent: number | null; confidence: string } | null;
  ajoTrust?: { completedCleanCycles: number; greenAjoStars: number; trustScore: number; activeRedDefaults: number } | null;
}
export interface Compatibility {
  pillar: Pillar; scorePercent: number | null; comparedQuestions: number; sharedAnswers: number; confidence: string;
  dimensions: Array<{ dimension: string; label: string; scorePercent: number | null; compared: number }>;
  highlights: string[]; watchouts: string[]; disclaimer: string;
}
export interface MeResponse {
  activated: boolean; age?: number;
  accountRole?: string;
  ageStatus?: { state: "unattested" | "adult" | "underage" | "conflict_pending_review"; attested: boolean; isAdult: boolean; requiresReconciliation: boolean; ageYears: number | null } | null;
  profile?: Record<string, any>;
  sensitive?: Record<string, any>;
  whatsapp?: { set: boolean; masked: string | null };
  verified?: boolean; verification?: string | null;
}
export interface ConfigResponse {
  categories: { relationship: Cat[]; friendship: Cat[]; request: Cat[] };
  religions: string[]; ethnicities: string[];
  blueprint: { defaultThreshold: number; minThreshold: number; maxThreshold: number };
  countries: Array<{ code: string; name: string; regions: Array<{ name: string; cities: Array<{ name: string; localities: string[] }> }> }>;
  limits: { maxPhotos: number; maxVideos: number; maxIntroVideoSeconds: number; maxVideoSeconds: number };
}
export interface Cat { id: string; label: string; active: boolean; pillar?: Pillar; adultOnly?: boolean }

export const PILLAR_LABEL: Record<Pillar, string> = { love: "Love", friends: "Friends", nikah: "Nikah" };
/** `data` is where the API puts bare-array results. */
export const rows = <T,>(j: { items?: T[]; data?: T[] }): T[] => j.items ?? j.data ?? [];
