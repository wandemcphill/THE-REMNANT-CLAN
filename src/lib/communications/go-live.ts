export type LiveEventType = "platform_live" | "affiliate_live" | "host_live";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type LiveRouteInput = {
  scope?: string | null;
  affiliateId?: string | null;
  hostId?: string | null;
  officialPlatformId: string | null;
};

export type LiveRoute =
  | { ok: true; eventType: LiveEventType; contextId: string }
  | { ok: false; status: number; error: string };

export function resolveLiveRoute(input: LiveRouteInput): LiveRoute {
  const affiliateId = input.affiliateId?.trim() || "";
  const hostId = input.hostId?.trim() || "";
  const requested = input.scope?.trim() || "";
  const scope = requested || (affiliateId ? "affiliate" : hostId ? "host" : "platform");

  if (scope === "platform") {
    if (!input.officialPlatformId) {
      return { ok: false, status: 409, error: "official platform profile is not configured" };
    }
    return { ok: true, eventType: "platform_live", contextId: input.officialPlatformId };
  }
  if (scope === "affiliate") {
    if (!UUID_RE.test(affiliateId)) {
      return { ok: false, status: 400, error: "affiliate id is required" };
    }
    return { ok: true, eventType: "affiliate_live", contextId: affiliateId };
  }
  if (scope === "host") {
    if (!UUID_RE.test(hostId)) {
      return { ok: false, status: 400, error: "host id is required" };
    }
    return { ok: true, eventType: "host_live", contextId: hostId };
  }
  return { ok: false, status: 400, error: "invalid live scope" };
}

export type FanoutCounts = {
  considered?: number | null;
  pending?: number | null;
  blocked?: boolean | null;
  template_key?: string | null;
};

export type BlastView = {
  tone: "queued" | "empty" | "blocked" | "error";
  title: string;
  detail: string;
};

export function describeBlast(input: {
  ok?: boolean;
  queued?: boolean;
  sent?: boolean;
  error?: string | null;
  fanout?: FanoutCounts | null;
}): BlastView {
  if (input.ok === false || input.error) {
    return {
      tone: "error",
      title: "LIVE alert was not queued",
      detail: input.error || "The queue request failed.",
    };
  }
  const considered = Number(input.fanout?.considered ?? 0);
  const pending = Number(input.fanout?.pending ?? 0);
  const suppressed = Math.max(0, considered - pending);
  if (input.fanout?.blocked) {
    return {
      tone: "blocked",
      title: "Nothing was sent",
      detail: "Test mode blocked a real audience queue. No provider was called.",
    };
  }
  if (!input.queued || pending <= 0) {
    return {
      tone: "empty",
      title: "Queued with nobody eligible",
      detail: `Considered ${considered}. Pending ${pending}. Suppressed ${suppressed}. Nothing was delivered.`,
    };
  }
  return {
    tone: "queued",
    title: "Queued for dispatch",
    detail: `Pending ${pending}. Suppressed ${suppressed}. Queued is not sent or delivered.`,
  };
}

export function beginBlast(inFlight: boolean): boolean {
  return !inFlight;
}
