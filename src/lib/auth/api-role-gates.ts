import { NextResponse } from "next/server";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import type { ClanRole } from "@/types/database";

/**
 * Privilege levels used by sensitive Next.js API routes.
 * Keep these aligned with route handlers — matrix tests assert every ClanRole.
 */
export type ApiPrivilege =
  | "platform_owner"
  | "clan_admin"
  | "clan_staff"
  | "finance_reviewer";

export type SessionActor = {
  userId: string | null;
  role?: ClanRole | null;
};

export const ALL_CLAN_ROLES: readonly ClanRole[] = [
  "mumcy_imisi",
  "chief_moderator",
  "moderator",
  "gifter",
  "partner",
  "affiliate",
  "member",
] as const;

export function roleMeetsPrivilege(
  role: ClanRole | null | undefined,
  privilege: ApiPrivilege
): boolean {
  switch (privilege) {
    case "platform_owner":
      return isPlatformOwnerRole(role);
    case "clan_admin":
      return isClanAdmin(role);
    case "clan_staff":
    case "finance_reviewer":
      // Finance KYC review matches staff (owner / chief / moderator).
      return isClanStaff(role);
  }
}

/** `null` means the actor may proceed past the role gate. */
export function forbiddenStatusForApi(
  actor: SessionActor,
  privilege: ApiPrivilege
): 401 | 403 | null {
  if (!actor.userId) return 401;
  if (!roleMeetsPrivilege(actor.role, privilege)) return 403;
  return null;
}

export function denyUnlessPrivilege(
  actor: SessionActor,
  privilege: ApiPrivilege,
  messages?: { unauth?: string; forbid?: string }
): Response | null {
  const status = forbiddenStatusForApi(actor, privilege);
  if (status === 401) {
    return NextResponse.json(
      { error: messages?.unauth ?? "Sign in required" },
      { status: 401 }
    );
  }
  if (status === 403) {
    return NextResponse.json(
      { error: messages?.forbid ?? "Forbidden" },
      { status: 403 }
    );
  }
  return null;
}

/**
 * Catalog of sensitive HTTP surfaces covered by the forbidden-role matrix.
 * Session-auth path only (worker secrets / webhooks are separate).
 */
export const SENSITIVE_API_ROLE_MATRIX = [
  {
    id: "finance.raffle.draw",
    method: "POST",
    path: "/api/finance/raffle/draw",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.raffle.cancel",
    method: "POST",
    path: "/api/finance/raffle/cancel",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.raffle.generate",
    method: "POST",
    path: "/api/finance/raffle/generate",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.raffle.process-due",
    method: "POST",
    path: "/api/finance/raffle/process-due",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.opening-inventory",
    method: "POST",
    path: "/api/finance/opening-inventory",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.p2p.expire",
    method: "POST",
    path: "/api/finance/p2p/expire",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.arena.prize-payouts.list",
    method: "GET",
    path: "/api/finance/arena/prize-payouts",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.arena.prize-payouts.post",
    method: "POST",
    path: "/api/finance/arena/prize-payouts",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.arena.prize-reserves.list",
    method: "GET",
    path: "/api/finance/arena/prize-reserves",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.arena.prize-reserves.write",
    method: "POST",
    path: "/api/finance/arena/prize-reserves",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.wholesale.recover",
    method: "POST",
    path: "/api/finance/wholesale/recover",
    privilege: "platform_owner" as const,
  },
  {
    id: "finance.kyc.document-url",
    method: "POST",
    path: "/api/finance/kyc/document-url",
    privilege: "finance_reviewer" as const,
  },
  {
    id: "arena.matches.create",
    method: "POST",
    path: "/api/arena/matches",
    privilege: "clan_admin" as const,
  },
  {
    id: "arena.matches.start",
    method: "POST",
    path: "/api/arena/matches/[matchId]/start",
    privilege: "clan_admin" as const,
  },
  {
    id: "arena.sweep",
    method: "POST",
    path: "/api/arena/sweep",
    privilege: "clan_admin" as const,
  },
  {
    id: "communications.worker.status",
    method: "GET",
    path: "/api/communications/worker",
    privilege: "clan_admin" as const,
  },
  {
    id: "communications.worker.run",
    method: "POST",
    path: "/api/communications/worker",
    privilege: "clan_admin" as const,
  },
  {
    id: "communications.reminders.enqueue",
    method: "POST",
    path: "/api/communications/reminders",
    privilege: "clan_admin" as const,
  },
  {
    id: "quizzes.create-pack",
    method: "POST",
    path: "/api/quizzes/create-pack",
    privilege: "clan_staff" as const,
  },
  {
    id: "automation.go-live-blast",
    method: "POST",
    path: "/api/automation/go-live-blast",
    privilege: "clan_admin" as const,
  },
  {
    id: "ajo.worker.process-due",
    method: "POST",
    path: "/api/ajo/process-due",
    privilege: "clan_admin" as const,
  },
  {
    id: "ajo.ops.read",
    method: "GET",
    path: "/api/ajo/ops",
    privilege: "clan_staff" as const,
  },
  {
    id: "ajo.ops.intervene",
    method: "POST",
    path: "/api/ajo/ops",
    privilege: "clan_admin" as const,
  },
  {
    id: "quiz-arena.admin.read",
    method: "GET",
    path: "/api/admin/quiz-arena",
    privilege: "clan_staff" as const,
  },
  {
    id: "quiz-arena.admin.write",
    method: "POST",
    path: "/api/admin/quiz-arena",
    privilege: "clan_admin" as const,
  },
  {
    id: "boxing.admin.read",
    method: "GET",
    path: "/api/admin/boxing",
    privilege: "clan_admin" as const,
  },
  {
    id: "boxing.admin.settings",
    method: "PUT",
    path: "/api/admin/boxing",
    privilege: "clan_admin" as const,
  },
  {
    id: "boxing.admin.catalog",
    method: "PATCH",
    path: "/api/admin/boxing",
    privilege: "clan_admin" as const,
  },
  {
    id: "boxing.admin.actions",
    method: "POST",
    path: "/api/admin/boxing",
    privilege: "clan_admin" as const,
  },
  {
    id: "boxing.championship.admin",
    method: "PUT",
    path: "/api/boxing/championship",
    privilege: "clan_admin" as const,
  },
  {
    id: "admin.asset-health.read",
    method: "GET",
    path: "/api/admin/asset-health",
    privilege: "clan_admin" as const,
  },
  {
    id: "admin.age-attestation.read",
    method: "GET",
    path: "/api/admin/age-attestation",
    privilege: "clan_admin" as const,
  },
  {
    id: "admin.age-attestation.resolve",
    method: "POST",
    path: "/api/admin/age-attestation",
    privilege: "clan_admin" as const,
  },
] as const;

export type SensitiveApiRouteId = (typeof SENSITIVE_API_ROLE_MATRIX)[number]["id"];
