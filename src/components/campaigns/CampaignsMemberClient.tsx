"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";

type PublicCampaign = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  campaign_type: string;
  reward_amount: number | string;
  status: string;
  instructions?: string | null;
  target_url?: string | null;
  evidence_requirements?: string | null;
  verification_method?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  sponsor_id?: string | null;
  sponsor_name?: string | null;
  sponsor_slug?: string | null;
};

type Participation = {
  has_receipt?: boolean;
  rewarded?: boolean;
  submission_id?: string | null;
  submission_status?: string | null;
  review_notes?: string | null;
  evidence_text?: string | null;
  evidence_url?: string | null;
};

type Feedback = { tone: "error" | "success" | "warning" | "info"; message: string };

export function CampaignsMemberClient({
  signedIn,
  initialCampaigns,
}: {
  signedIn: boolean;
  initialCampaigns: PublicCampaign[];
}) {
  const [campaigns] = useState(initialCampaigns);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [evidenceById, setEvidenceById] = useState<Record<string, string>>({});
  const [urlById, setUrlById] = useState<Record<string, string>>({});
  const [participation, setParticipation] = useState<Record<string, Participation>>(
    {}
  );
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!signedIn || campaigns.length === 0) return;
    const supabase = createClient();
    void Promise.all(
      campaigns.map(async (c) => {
        const { data } = await supabase.rpc("trc_campaign_my_participation", {
          p_campaign_id: c.id,
        });
        return [c.id, (data || {}) as Participation] as const;
      })
    ).then((entries) => {
      setParticipation(Object.fromEntries(entries));
      setEvidenceById((prev) => {
        const next = { ...prev };
        for (const [cid, part] of entries) {
          if (!next[cid] && part.evidence_text) next[cid] = part.evidence_text;
        }
        return next;
      });
      setUrlById((prev) => {
        const next = { ...prev };
        for (const [cid, part] of entries) {
          if (!next[cid] && part.evidence_url) next[cid] = part.evidence_url;
        }
        return next;
      });
    });
  }, [signedIn, campaigns]);

  function openTarget(campaign: PublicCampaign) {
    if (!signedIn) {
      setFeedback({
        tone: "warning",
        message: "Sign in to record participation and submit evidence.",
      });
      return;
    }
    // Open external target synchronously inside user click gesture so mobile popup blockers allow it.
    if (campaign.target_url) {
      window.open(campaign.target_url, "_blank", "noopener,noreferrer");
    }
    start(async () => {
      setFeedback(null);
      setPendingId(campaign.id);
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_campaign_record_action", {
        p_campaign_id: campaign.id,
        p_action_kind: "click",
        p_external_ref: campaign.target_url || null,
      });
      setPendingId(null);
      if (error) {
        setFeedback({ tone: "error", message: error.message });
        return;
      }
      setParticipation((prev) => ({
        ...prev,
        [campaign.id]: { ...prev[campaign.id], has_receipt: true },
      }));
      setFeedback({
        tone: "info",
        message:
          "Click receipt recorded. A click is not proof of completion — submit evidence below.",
      });
    });
  }

  function submitEvidence(campaignId: string) {
    if (!signedIn) {
      setFeedback({
        tone: "warning",
        message: "Sign in to submit campaign evidence for review.",
      });
      return;
    }
    start(async () => {
      setFeedback(null);
      setPendingId(campaignId);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_campaign_submit_evidence", {
        p_payload: {
          campaign_id: campaignId,
          evidence_text: evidenceById[campaignId]?.trim() || null,
          evidence_url: urlById[campaignId]?.trim() || null,
        },
      });
      setPendingId(null);
      if (error) {
        setFeedback({ tone: "error", message: error.message });
        return;
      }
      setParticipation((prev) => ({
        ...prev,
        [campaignId]: {
          ...prev[campaignId],
          has_receipt: true,
          submission_id: data?.submission_id,
          submission_status: "pending",
          review_notes: null,
        },
      }));
      setFeedback({
        tone: "success",
        message:
          "Evidence submitted for staff review. Reward is granted only after approval.",
      });
    });
  }

  return (
    <div>
      <PageHeader
        eyebrow="Promotional TRC"
        title="Campaigns"
        description="Follow the instructions and submit evidence. A website click is only a participation receipt — not verified completion. Rewards are Promotional TRC granted once after staff approval."
        action={
          !signedIn ? (
            <Link
              href="/auth?mode=login&next=/wallet/campaigns"
              className="trc-gold-btn inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm"
            >
              Sign in to participate
            </Link>
          ) : (
            <Link href="/wallet" className="trc-btn-quiet">
              Back to wallet
            </Link>
          )
        }
      />

      {!signedIn ? (
        <StatusBanner
          className="mt-4"
          tone="warning"
          title="Sign-in required"
          message="Browse open campaigns below. Sign in to record a click receipt and submit evidence."
        />
      ) : null}

      {feedback ? (
        <StatusBanner className="mt-4" tone={feedback.tone} message={feedback.message} />
      ) : null}

      {campaigns.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            eyebrow="Campaigns"
            title="No active campaigns right now"
            description="New promotional tasks appear here when staff publish them. Check LIVE announcements or come back after the next clan push."
            actionLabel="Open LIVE dashboard"
            actionHref="/live"
          />
        </div>
      ) : (
        <ul className="trc-card trc-fade-in mt-6 space-y-4 rounded-3xl p-4 sm:space-y-3 sm:p-6">
          {campaigns.map((c) => {
            const part = participation[c.id];
            const status = part?.submission_status;
            return (
              <li key={c.id} className="trc-row space-y-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-zinc-100">{c.title}</p>
                      {c.sponsor_name && c.sponsor_slug ? (
                        <Link
                          href={`/sponsors/${c.sponsor_slug}`}
                          className="rounded-full border border-sky-400/35 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-200 hover:underline"
                        >
                          Sponsored by {c.sponsor_name}
                        </Link>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {c.campaign_type} · up to {c.reward_amount} Promotional TRC
                      {c.status ? ` · ${c.status}` : ""}
                    </p>
                    {c.starts_at || c.ends_at ? (
                      <p className="mt-1 text-xs text-zinc-500">
                        Schedule:{" "}
                        {c.starts_at
                          ? new Date(c.starts_at).toLocaleString()
                          : "open"}{" "}
                        →{" "}
                        {c.ends_at ? new Date(c.ends_at).toLocaleString() : "open"}
                      </p>
                    ) : null}
                    {c.description ? (
                      <p className="mt-1 text-sm text-zinc-400">{c.description}</p>
                    ) : null}
                    {c.instructions ? (
                      <p className="mt-2 text-sm text-zinc-300">
                        <span className="text-zinc-500">Instructions: </span>
                        {c.instructions}
                      </p>
                    ) : null}
                    {c.evidence_requirements ? (
                      <p className="mt-1 text-sm text-zinc-400">
                        <span className="text-zinc-500">Evidence needed: </span>
                        {c.evidence_requirements}
                      </p>
                    ) : null}
                    {status ? (
                      <p className="mt-2 text-xs text-amber-200/90">
                        Status: {status}
                        {part?.rewarded ? " · rewarded" : ""}
                        {status === "rejected" && part?.review_notes
                          ? ` · Rejection: ${part.review_notes}`
                          : ""}
                      </p>
                    ) : part?.has_receipt ? (
                      <p className="mt-2 text-xs text-sky-300">
                        Participation click recorded — submit your evidence below for staff review.
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={pending || !signedIn}
                    onClick={() => openTarget(c)}
                    className="trc-btn-quiet w-full shrink-0 disabled:opacity-50 sm:w-auto"
                  >
                    {pendingId === c.id
                      ? "Working…"
                      : c.target_url
                        ? "Open target link"
                        : "Record participation"}
                  </button>
                </div>

                {status !== "approved" ? (
                  <div className="grid gap-2">
                    <textarea
                      className="trc-field px-3 py-2 text-sm"
                      rows={2}
                      placeholder="Evidence notes / handle / confirmation text"
                      value={evidenceById[c.id] || ""}
                      onChange={(e) =>
                        setEvidenceById((prev) => ({
                          ...prev,
                          [c.id]: e.target.value,
                        }))
                      }
                    />
                    <input
                      className="trc-field px-3 py-2 text-sm"
                      placeholder="Evidence URL (screenshot/link) optional"
                      value={urlById[c.id] || ""}
                      onChange={(e) =>
                        setUrlById((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      disabled={
                        pending ||
                        !signedIn ||
                        (!(evidenceById[c.id] || "").trim() &&
                          !(urlById[c.id] || "").trim())
                      }
                      onClick={() => submitEvidence(c.id)}
                      className="trc-gold-btn w-full justify-self-stretch rounded-xl px-4 text-sm disabled:opacity-50 sm:w-auto sm:justify-self-start"
                    >
                      {status === "pending"
                        ? "Update evidence submission"
                        : "Submit evidence for review"}
                    </button>
                  </div>
                ) : (
                  <StatusBanner
                    tone="success"
                    message={`Approved${part?.rewarded ? " and rewarded" : ""}.`}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
