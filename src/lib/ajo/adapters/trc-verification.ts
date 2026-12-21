import { createServiceRoleClient } from "@/lib/automation-auth";
import { ConnectionsError } from "@/lib/connections/settings";
import { getConnectionsDeps } from "@/lib/connections/runtime";
import {
  recordPlatformIdentityDecision,
  startVerification,
} from "@/lib/connections/services/verification";
import { AjoDomainError } from "../errors";
import {
  VerificationSource,
  type UserVerificationReference,
} from "../types";
import type { IIdentityVerificationAdapter } from "./types";

/**
 * Integrates Ajo identity checks strictly with TRC's existing authorities:
 *  1) `public.connections_verification_records` (shared TRC Didit V3 / admin identity decision)
 *  2) `public.profiles.is_verified` (legacy TRC Admin / Passport verification, fallback only)
 *  3) `public.ajo_verification_references` (legacy audited manual/vault outcome, fallback only)
 *
 * Raw BVN/NIN numbers and biometric payloads are NEVER stored or accepted directly.
 */
export class TrcIdentityVerificationAdapter
  implements IIdentityVerificationAdapter
{
  private requireDb() {
    const db = createServiceRoleClient();
    if (!db) {
      throw new AjoDomainError(
        "VERIFICATION_UNAVAILABLE",
        "TRC verification service is unavailable.",
        503
      );
    }
    return db;
  }

  async getVerificationStatus(userId: string): Promise<UserVerificationReference> {
    const db = this.requireDb();
    const nowIso = new Date().toISOString();

    const [{ data: profile }, { data: connRows }, { data: ajoRow }] =
      await Promise.all([
        db
          .from("profiles")
          .select("id, is_verified, updated_at")
          .eq("id", userId)
          .maybeSingle(),
        db
          .from("connections_verification_records")
          .select("id, status, provider, verified_at, expires_at, created_at, updated_at, source_context")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(5),
        db
          .from("ajo_verification_references")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle(),
      ]);

    // A shared platform identity decision, when present, takes precedence over
    // legacy profile badges. This allows a later rejection or expiry to revoke
    // an older profile-level verification flag.
    if (
      !connRows?.length &&
      (profile as { is_verified?: boolean } | null)?.is_verified
    ) {
      return {
        userId,
        verified: true,
        status: "VERIFIED",
        source: VerificationSource.TRC_ADMIN,
        verifiedAt:
          (profile as { updated_at?: string } | null)?.updated_at ?? nowIso,
        livenessChecked: true,
        voluntaryIdAttested: true,
        reusedFromTrc: true,
        opaqueProviderRef: `trc_profile:${userId}`,
      };
    }

    // The newest platform identity decision wins. A later admin rejection must
    // not be hidden by an older successful Didit session.
    const latestConn = (connRows as Array<{
      id: string;
      status: string;
      provider: string;
      verified_at: string | null;
      expires_at: string | null;
      created_at: string;
      updated_at: string;
      source_context?: string;
    }> | null)?.[0] ?? null;

    // The shared Connections verification ledger is the platform authority.
    // Ajo's legacy reference is consulted only when no shared record exists.
    const activeConn =
      latestConn?.status === "verified" &&
      (!latestConn.expires_at || Date.parse(latestConn.expires_at) > Date.now())
        ? latestConn
        : null;

    if (activeConn) {
      return {
        userId,
        verified: true,
        status: "VERIFIED",
        source: activeConn.provider === "manual" ? VerificationSource.TRC_ADMIN : VerificationSource.TRC_DATING,
        verifiedAt: activeConn.verified_at,
        expiresAt: activeConn.expires_at,
        livenessChecked: true,
        voluntaryIdAttested: true,
        reusedFromTrc: true,
        opaqueProviderRef: activeConn.provider === "didit"
          ? `didit:${activeConn.id}`
          : `trc_admin:${activeConn.id}`,
      };
    }

    const ajo = ajoRow as {
      status: "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";
      source: VerificationSource;
      liveness_verified: boolean;
      bvn_nin_attested: boolean;
      opaque_provider_ref: string | null;
      verified_at: string | null;
      expires_at: string | null;
    } | null;

    if (
      !latestConn &&
      ajo &&
      ajo.status === "VERIFIED" &&
      (!ajo.expires_at || Date.parse(ajo.expires_at) > Date.now())
    ) {
      return {
        userId,
        verified: true,
        status: "VERIFIED",
        source: ajo.source,
        verifiedAt: ajo.verified_at,
        expiresAt: ajo.expires_at,
        livenessChecked: ajo.liveness_verified,
        voluntaryIdAttested: ajo.bvn_nin_attested,
        reusedFromTrc:
          ajo.source === VerificationSource.TRC_ADMIN ||
          ajo.source === VerificationSource.TRC_DATING,
        opaqueProviderRef: ajo.opaque_provider_ref,
      };
    }

    if (!latestConn && ajo && ajo.status === "PENDING") {
      return {
        userId,
        verified: false,
        status: "PENDING",
        source: VerificationSource.NONE,
        verifiedAt: null,
        livenessChecked: false,
        voluntaryIdAttested: Boolean(ajo.bvn_nin_attested),
        reusedFromTrc: false,
        opaqueProviderRef: ajo.opaque_provider_ref,
      };
    }

    const connectionPending =
      latestConn?.status === "pending" || latestConn?.status === "manual_review";
    const connectionRejected =
      latestConn?.status === "rejected" ||
      latestConn?.status === "failed" ||
      latestConn?.status === "expired";

    return {
      userId,
      verified: false,
      status: connectionPending ? "PENDING" : connectionRejected || ajo?.status === "REJECTED" ? "REJECTED" : "UNVERIFIED",
      source: VerificationSource.NONE,
      verifiedAt: null,
      livenessChecked: false,
      voluntaryIdAttested: Boolean(ajo?.bvn_nin_attested),
      reusedFromTrc: false,
      opaqueProviderRef: latestConn?.id ?? ajo?.opaque_provider_ref ?? null,
    };
  }

  /**
   * Starts or reuses the same Didit V3 identity session used by Connections
   * and Trader. The shared account-level record is authoritative for all TRC
   * products; Ajo does not create a second session or store separate biometrics.
   */
  async startDiditVerification(params: {
    userId: string;
    callbackUrl: string;
  }): Promise<{ sessionId: string; url: string }> {
    const deps = getConnectionsDeps({ admin: true });
    try {
      const session = await startVerification(
        deps,
        params.userId,
        params.callbackUrl,
        "ajo",
      );
      return { sessionId: session.sessionId, url: session.url };
    } catch (error) {
      if (error instanceof ConnectionsError) {
        throw new AjoDomainError(error.code, error.message, error.status);
      }
      throw new AjoDomainError(
        "VERIFICATION_START_FAILED",
        error instanceof Error ? error.message : "Could not start platform identity verification.",
        502,
      );
    }
  }

  /**
   * Audited TRC Operations verification attestation (e.g., manual liveness review
   * or opaque vault confirmation reference). Never handles or stores raw BVN/NIN.
   */
  async submitOpsAttestation(params: {
    targetUserId: string;
    actorOpsUserId: string;
    actorOpsRole: string;
    status: "VERIFIED" | "REJECTED";
    source: "TRC_ADMIN" | "BVN_NIN_ATTESTED" | "AJO_LIVENESS";
    reason: string;
    opaqueVaultRef?: string;
  }): Promise<UserVerificationReference> {
    if (params.targetUserId === params.actorOpsUserId) {
      throw new AjoDomainError(
        "SELF_VERIFICATION_FORBIDDEN",
        "Operations officers cannot verify their own Ajo verification record.",
        403
      );
    }

    const db = this.requireDb();
    const nowIso = new Date().toISOString();
    const sourceMap = {
      TRC_ADMIN: VerificationSource.TRC_ADMIN,
      BVN_NIN_ATTESTED: VerificationSource.BVN_NIN_ATTESTED,
      AJO_LIVENESS: VerificationSource.AJO_LIVENESS,
    } as const;

    const reviewReason = params.reason.trim().slice(0, 300);
    if (!reviewReason) {
      throw new AjoDomainError("VERIFICATION_REASON_REQUIRED", "A review reason is required.", 400);
    }
    const opaqueRef =
      params.opaqueVaultRef?.trim().slice(0, 120) ||
      `ops:${params.actorOpsUserId.slice(0, 8)}:${Date.now()}`;

    try {
      await recordPlatformIdentityDecision(
        getConnectionsDeps({ admin: true }),
        { id: params.actorOpsUserId, role: params.actorOpsRole },
        params.targetUserId,
        params.status === "VERIFIED" ? "verified" : "rejected",
        reviewReason,
        "ajo",
        opaqueRef,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Platform identity update failed.";
      throw new AjoDomainError("VERIFICATION_UPDATE_FAILED", message, 500);
    }

    const { error } = await db.from("ajo_verification_references").upsert(
      {
        user_id: params.targetUserId,
        status: params.status,
        source: sourceMap[params.source],
        liveness_verified: params.status === "VERIFIED",
        bvn_nin_attested: params.source === "BVN_NIN_ATTESTED" && params.status === "VERIFIED",
        opaque_provider_ref: opaqueRef,
        verified_at: params.status === "VERIFIED" ? nowIso : null,
        updated_at: nowIso,
      },
      { onConflict: "user_id" }
    );

    if (error) {
      throw new AjoDomainError("VERIFICATION_UPDATE_FAILED", error.message, 500);
    }

    await db.from("ajo_ops_audit_logs").insert({
      actor_user_id: params.actorOpsUserId,
      action: `VERIFICATION_${params.status}`,
      target_type: "USER",
      target_id: params.targetUserId,
      reason: reviewReason,
      metadata: { opaqueProviderRef: opaqueRef, source: params.source },
    });

    return this.getVerificationStatus(params.targetUserId);
  }
}
