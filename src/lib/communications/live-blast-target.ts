export type LiveBlastTarget =
  | { eventType: "host_live" | "affiliate_live"; contextId: string; url: "/live" | "/affiliates" }
  | { error: string };

/**
 * A platform LIVE blast follows the official host, not the admin who clicked.
 * An explicit host or affiliate id is used only when the caller names one.
 */
export function liveBlastTarget(input: {
  affiliateId?: string | null;
  hostId?: string | null;
  platformProfileId?: string | null;
}): LiveBlastTarget {
  const affiliateId = input.affiliateId?.trim() || "";
  if (affiliateId) {
    return { eventType: "affiliate_live", contextId: affiliateId, url: "/affiliates" };
  }
  const hostId = input.hostId?.trim() || "";
  if (hostId) {
    return { eventType: "host_live", contextId: hostId, url: "/live" };
  }
  const platformProfileId = input.platformProfileId?.trim() || "";
  if (!platformProfileId) {
    return { error: "Official platform host is not configured" };
  }
  return { eventType: "host_live", contextId: platformProfileId, url: "/live" };
}
