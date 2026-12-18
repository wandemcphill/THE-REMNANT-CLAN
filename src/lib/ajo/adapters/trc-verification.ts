import { createServiceRoleClient } from "@/lib/automation-auth";
import { diditConfig, diditConfigured } from "@/lib/connections/settings";
import { AjoDomainError } from "../errors";
import {
  VerificationSource,
  type UserVerificationReference,
} from "../types";
import type { IIdentityVerificationAdapter } from "./types";

/**
 * Integrates Ajo identity checks strictly with TRC's existing authorities:
 *  1) `public.profiles.is_verified` (TRC Admin / Passport verification)
 *  2) `public.connections_verification_records` (TRC Connections / Didit v2 live check)
 *  3) `public.ajo_verification_references` (audited manual/vault outcome)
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
          .select("id, status, provider, verified_at, expires_at, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(5),
        db
          .from("ajo_verification_references")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle(),
      ]);

    if ((profile as { is_verified?: boolean } | null)?.is_verified) {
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

    const activeConn = (
      connRows as Array<{
        id: string;
        status: string;
        verified_at: string | null;
        expires_at: string | null;
      }> | null
    )?.find(
      (r) =>
        r.status === "verified" &&
        (!r.expires_at || Date.parse(r.expires_at) > Date.now())
    );

    if (activeConn) {
      return {
        userId,
        verified: true,
        status: "VERIFIED",
        source: VerificationSource.TRC_DATING,
        verifiedAt: activeConn.verified_at,
        expiresAt: activeConn.expires_at,
        livenessChecked: true,
        voluntaryIdAttested: true,
        reusedFromTrc: true,
        opaqueProviderRef: `connections_verification:${activeConn.id}`,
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

    const pendingConn = (connRows as Array<{ status: string }> | null)?.some(
      (r) => r.status === "pending" || r.status === "manual_review"
    );

    return {
      userId,
      verified: false,
      status: ajo?.status === "PENDING" || pendingConn ? "PENDING" : "UNVERIFIED",
      source: VerificationSource.NONE,
      verifiedAt: null,
      livenessChecked: false,
      voluntaryIdAttested: Boolean(ajo?.bvn_nin_attested),
      reusedFromTrc: false,
    };
  }

  /**
   * Starts real Didit v2 face/liveness verification sharing TRC's Connections
   * signed webhook handler (`/api/webhooks/didit`). Fails closed if Didit keys
   * are not configured; never accepts a frontend `livenessConfirmed` flag.
   */
  async startDiditVerification(params: {
    userId: string;
    callbackUrl: string;
  }): Promise<{ sessionId: string; url: string }> {
    const existing = await this.getVerificationStatus(params.userId);
    if (existing.verified) {
      throw new AjoDomainError(
        "ALREADY_VERIFIED",
        "Your TRC identity verification is already active.",
        409
      );
    }

    if (!diditConfigured()) {
      throw new AjoDomainError(
        "VERIFICATION_PROVIDER_UNCONFIGURED",
        "Automated Didit liveness verification is not configured on this server yet. Contact TRC Operations or complete existing TRC profile verification.",
        503
      );
    }

    const cfg = diditConfig();
    const res = await fetch(`${cfg.baseUrl}/v2/session/`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": cfg.apiKey,
      },
      body: JSON.stringify({
        workflow_id: cfg.workflowId,
        vendor_data: params.userId,
        callback: params.callbackUrl,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      throw new AjoDomainError(
        "VERIFICATION_START_FAILED",
        `Identity verification provider returned ${res.status}.`,
        502
      );
    }

    const payload = (await res.json()) as { session_id?: string; url?: string };
    if (!payload.session_id || !payload.url) {
      throw new AjoDomainError(
        "VERIFICATION_INVALID_RESPONSE",
        "Unexpected verification session response.",
        502
      );
    }

    const db = this.requireDb();
    const nowIso = new Date().toISOString();

    await Promise.all([
      db.from("connections_verification_records").insert({
        user_id: params.userId,
        provider: "didit",
        step: "identity_liveness",
        status: "pending",
        provider_session_id: payload.session_id,
        created_at: nowIso,
        updated_at: nowIso,
      }),
      db.from("ajo_verification_references").upsert(
        {
          user_id: params.userId,
          status: "PENDING",
          source: VerificationSource.AJO_LIVENESS,
          liveness_verified: false,
          bvn_nin_attested: existing.voluntaryIdAttested,
          opaque_provider_ref: `didit:${payload.session_id}`,
          updated_at: nowIso,
        },
        { onConflict: "user_id" }
      ),
    ]);

    return { sessionId: payload.session_id, url: payload.url };
  }

  /**
   * Audited TRC Operations verification attestation (e.g., manual liveness review
   * or opaque vault confirmation reference). Never handles or stores raw BVN/NIN.
   */
  async submitOpsAttestation(params: {
    targetUserId: string;
    actorOpsUserId: string;
    status: "VERIFIED" | "REJECTED";
    source: "TRC_ADMIN" | "BVN_NIN_ATTESTED" | "AJO_LIVENESS";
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

    const opaqueRef =
      params.opaqueVaultRef?.trim().slice(0, 120) ||
      `ops:${params.actorOpsUserId.slice(0, 8)}:${Date.now()}`;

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
      throw new AjoDomainError(
        "VERIFICATION_UPDATE_FAILED",
        error.message,
        500
      );
    }

    await db.from("ajo_ops_audit_logs").insert({
      actor_user_id: params.actorOpsUserId,
      action: `VERIFICATION_${params.status}`,
      target_type: "USER",
      target_id: params.targetUserId,
      reason: `Staff verification decision (${params.source})`,
      metadata: { opaqueProviderRef: opaqueRef },
    });

    return this.getVerificationStatus(params.targetUserId);
  }
}
