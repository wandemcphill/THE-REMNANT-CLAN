"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import type { TrcTraderProfile, TrcTraderStatus } from "@/lib/finance/types";
import { feedbackTone } from "@/lib/ui/feedback-tone";

export type TraderDocumentRow = {
  id: string;
  trader_profile_id: string;
  doc_type: string;
  storage_path: string;
  mime_type: string | null;
  uploaded_at: string;
};

type Decision = "approve" | "reject" | "suspend" | "freeze" | "request_info";

const NEEDS_REASON = new Set<Decision>(["reject", "suspend", "freeze"]);

const STATUS_FOR_DECISION: Record<Decision, TrcTraderStatus> = {
  approve: "approved",
  reject: "rejected",
  suspend: "suspended",
  freeze: "frozen",
  request_info: "pending_review",
};

const fieldClass =
  "mt-1 trc-field px-3 py-2 text-sm text-zinc-100";

function stamp(value: string | null | undefined): string {
  if (!value) return "—";
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

export function TraderReviewClient({
  traders,
  documents,
  loadError,
  canVerifyIdentity = false,
}: {
  traders: TrcTraderProfile[];
  documents: TraderDocumentRow[];
  loadError: string | null;
  canVerifyIdentity?: boolean;
}) {
  const router = useRouter();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [signedDocLink, setSignedDocLink] = useState<string | null>(null);

  async function viewDocument(documentId: string) {
    setMsg(null);
    setSignedDocLink(null);
    try {
      const res = await fetch("/api/finance/kyc/document-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
        expiresInSeconds?: number;
      };
      if (!res.ok || !json.url) {
        setMsg(json.error || "Could not open document");
        return;
      }
      const opened = window.open(json.url, "_blank", "noopener,noreferrer");
      if (!opened) {
        setSignedDocLink(json.url);
      }
      setMsg(
        `Signed document link ready (expires in ${json.expiresInSeconds ?? 120}s).`
      );
    } catch {
      setMsg("Network error requesting signed KYC document link.");
    }
  }

  const docsByProfile = documents.reduce<Record<string, TraderDocumentRow[]>>((acc, doc) => {
    const list = acc[doc.trader_profile_id] || [];
    list.push(doc);
    acc[doc.trader_profile_id] = list;
    return acc;
  }, {});

  async function decidePlatformIdentity(
    trader: TrcTraderProfile,
    decision: "verified" | "rejected"
  ) {
    const reason = (reasons[trader.id] || "").trim();
    if (!reason) {
      setMsg("A reason is required for a platform identity decision.");
      return;
    }
    setBusy(trader.id);
    setMsg(null);
    try {
      const response = await fetch("/api/admin/identity-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUserId: trader.user_id,
          decision,
          reason,
          sourceContext: "trader",
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) {
        setMsg(payload.error || "Could not update platform identity status.");
        return;
      }
      setMsg(
        decision === "verified"
          ? "Identity verified across Connections, Ajo and Trader. The Trader application still needs a separate finance approval."
          : "Platform identity verification rejected and recorded. The member cannot be approved as a Trader until a later identity review succeeds."
      );
      router.refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Network error recording identity decision.");
    } finally {
      setBusy(null);
    }
  }

  async function review(profileId: string, decision: Decision) {
    const reason = (reasons[profileId] || "").trim();
    if (NEEDS_REASON.has(decision) && !reason) {
      setMsg("A reason is required to reject, suspend, or freeze.");
      return;
    }
    setBusy(profileId);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_trader_review_application", {
        p_profile_id: profileId,
        p_decision: decision,
        p_reason: reason || null,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg(`Recorded ${decision.replace("_", " ")}.`);
      router.refresh();
    } catch (err) {
      setMsg(
        err instanceof Error ? err.message : "Network error submitting review."
      );
    } finally {
      setBusy(null);
    }
  }

  if (loadError) {
    return (
      <StatusBanner tone="error" title="Could not load trader KYC" message={loadError} />
    );
  }

  if (traders.length === 0) {
    return (
      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
        <div>
          <p className="trc-eyebrow">Queue</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Applications</h2>
        </div>
        <EmptyState
          title="No trader applications"
          description="New KYC submissions appear here for manual review."
        />
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {msg ? (
        <StatusBanner
          tone={feedbackTone(msg)}
          message={msg}
          action={
            signedDocLink ? (
              <a
                href={signedDocLink}
                target="_blank"
                rel="noopener noreferrer"
                className="trc-btn-primary inline-flex items-center rounded-xl px-3.5 py-2 text-xs"
              >
                Open KYC Document
              </a>
            ) : null
          }
        />
      ) : null}
      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Queue</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Applications</h2>
        </div>
      <ul>
        {traders.map((trader) => {
          const docs = docsByProfile[trader.id] || [];
          return (
            <li key={trader.id} className="trc-row space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-display font-bold text-zinc-50">
                  {trader.legal_name}{" "}
                  <span className="text-zinc-500">@{trader.username}</span>
                </p>
                <p className="trc-eyebrow">
                  {trader.status}
                </p>
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                Nationality {trader.nationality} · Operates in {trader.country_of_operation} ·
                Submitted {stamp(trader.created_at)}
              </p>
              {trader.trading_experience ? (
                <p className="mt-2 max-w-2xl text-sm text-zinc-300">{trader.trading_experience}</p>
              ) : null}
              {trader.rejection_reason ? (
                <p className="mt-2 text-sm text-rose-200">Reason: {trader.rejection_reason}</p>
              ) : null}
              <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 space-y-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-200">Shared TRC identity</p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Identity verification applies across Connections, Ajo and Trader. Verifying identity does not approve the trader application or unlock the trader desk by itself.
                  </p>
                </div>
                {canVerifyIdentity ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy === trader.id}
                      onClick={() => void decidePlatformIdentity(trader, "verified")}
                      className="trc-gold-btn rounded-xl px-3 text-xs disabled:opacity-50"
                    >
                      Verify identity across TRC
                    </button>
                    <button
                      type="button"
                      disabled={busy === trader.id}
                      onClick={() => void decidePlatformIdentity(trader, "rejected")}
                      className="trc-btn-quiet rounded-xl px-3 text-xs disabled:opacity-50"
                    >
                      Reject identity
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">Only the Clan Admin or Founder can make a manual platform identity decision.</p>
                )}
              </div>
              <div className="mt-3">
                <p className="trc-eyebrow">Private KYC documents</p>
                {docs.length === 0 ? (
                  <p className="trc-empty mt-1 text-xs text-zinc-500">
                    No private documents in trc-trader-kyc. Applicant-supplied external links are
                    not shown.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {docs.map((doc) => (
                      <li key={doc.id} className="trc-row flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                        <span className="font-mono">
                          {doc.doc_type} · {doc.mime_type || "file"}
                        </span>
                        <button
                          type="button"
                          className="trc-btn-quiet !min-h-0 !px-2.5 !py-1 text-amber-200"
                          onClick={() => void viewDocument(doc.id)}
                        >
                          View signed (2m)
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <label className="mt-3 block max-w-lg text-xs text-zinc-400">
                Review note
                <input
                  className={fieldClass}
                  value={reasons[trader.id] || ""}
                  onChange={(e) =>
                    setReasons((prev) => ({ ...prev, [trader.id]: e.target.value }))
                  }
                />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                {(
                  [
                    ["approve", "Approve"],
                    ["request_info", "Request info"],
                    ["reject", "Reject"],
                    ["suspend", "Suspend"],
                    ["freeze", "Freeze"],
                  ] as const
                ).map(([decision, label]) => (
                  <button
                    key={decision}
                    type="button"
                    disabled={busy === trader.id || trader.status === STATUS_FOR_DECISION[decision]}
                    onClick={() => void review(trader.id, decision)}
                    className={
                      decision === "approve"
                        ? "trc-gold-btn rounded-xl px-3 text-sm disabled:opacity-50"
                        : "trc-btn-quiet disabled:opacity-50"
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      </section>
    </div>
  );
}

export function traderReviewRank(status: TrcTraderStatus): number {
  const rank: Record<TrcTraderStatus, number> = {
    submitted: 0,
    pending_review: 1,
    draft: 2,
    rejected: 3,
    suspended: 4,
    frozen: 5,
    approved: 6,
  };
  return rank[status] ?? 9;
}
