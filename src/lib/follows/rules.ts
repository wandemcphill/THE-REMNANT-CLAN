import {
  OFFICIAL_PLATFORM_DISPLAY_NAME,
  type TrcFollowTargetType,
} from "@/lib/follows/types";

export function isOfficialPlatformDisplayName(name: string | null | undefined): boolean {
  return (name || "").trim() === OFFICIAL_PLATFORM_DISPLAY_NAME;
}

export function canUnfollowTarget(targetType: TrcFollowTargetType, isMandatory: boolean): boolean {
  if (isMandatory) return false;
  if (targetType === "platform") return false;
  return true;
}

export function assertFollowTargetType(value: unknown): TrcFollowTargetType {
  const allowed = new Set([
    "platform",
    "affiliate",
    "gifter",
    "sponsor",
    "member",
    "boxer",
  ]);
  if (typeof value !== "string" || !allowed.has(value)) {
    throw new Error("Unsupported follow target type");
  }
  return value as TrcFollowTargetType;
}

/** Map profile role to optional follow target (non-platform). */
export function followTargetForProfileRole(
  role: string,
  profileId: string,
  options?: { isOfficialPlatform?: boolean }
): { targetType: TrcFollowTargetType; targetId: string } | null {
  if (options?.isOfficialPlatform || role === "mumcy_imisi") {
    return { targetType: "platform", targetId: profileId };
  }
  if (role === "gifter") return { targetType: "gifter", targetId: profileId };
  if (role === "partner") return { targetType: "sponsor", targetId: profileId };
  if (role === "member" || role === "affiliate" || role === "moderator" || role === "chief_moderator") {
    return { targetType: "member", targetId: profileId };
  }
  return null;
}
