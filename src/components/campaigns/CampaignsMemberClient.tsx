"use client";

import { useEffect, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";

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
};

type Participation = {
  has_receipt?: boolean;
  rewarded?: boolean;
  submission_id?: string | null;
  submission_status?: string | null;
  review_notes?: string | null;
};

export function CampaignsMemberClient({
  signedIn,
  initialCampaigns,
}: {
  signedIn: boolean;
  initialCampaigns: PublicCampaign[];
}) {
  const [campaigns] = useState(initialCampaigns);
  const [msg, setMsg] = useState<string | null>(null);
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
    });
  }, [signedIn, campaigns]);

  function openTarget(campaign: PublicCampaign) {
    if (!signedIn) {
      setMsg("Sign in to participate.");
      return;
    }
    start(async () => {
      setMsg(null);
      setPendingId(campaign.id);
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_campaign_record_action", {
        p_campaign_id: campaign.id,
        p_action_kind: "click",
        p_external_ref: campaign.target_url || null,
      });
      setPendingId(null);
      if (error) {
        setMsg(error.message);
        return;
      }
      setParticipation((prev) => ({
        ...prev,
        [campaign.id]: { ...prev[campaign.id], has_receipt: true },
      }));
      setMsg(
        "Click receipt recorded. A click is not proof of completion — submit evidence below."
      );
      if (campaign.target_url) {
        window.open(campaign.target_url, "_blank", "noopener,noreferrer");
      }
    });
  }

  function submitEvidence(campaignId: string) {
    if (!signedIn) {
      setMsg("Sign in to participate.");
      return;
    }
    start(async () => {
      setMsg(null);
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
        setMsg(error.message);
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
      setMsg("Evidence submitted for staff review. Reward is granted only after approval.");
    });
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <p className="text-[11px] uppercase tracking-[0.2em] text-amber-300/80">
        Promotional TRC
      </p>
      <h1 className="mt-2 font-serif text-3xl text-zinc-50">Campaigns</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Follow the instructions and submit evidence. A website click is only a
        participation receipt — not verified completion. Rewards are Promotional
        TRC granted once after staff approval.
      </p>

      {msg ? <p className="mt-4 text-sm text-amber-200">{msg}</p> : null}

      <ul className="mt-8 divide-y divide-zinc-800 border-t border-zinc-800">
        {campaigns.length === 0 ? (
          <li className="py-6 text-sm text-zinc-500">No active campaigns right now.</li>
        ) : (
          campaigns.map((c) => {
            const part = participation[c.id];
            const status = part?.submission_status;
            return (
              <li key={c.id} className="space-y-3 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-zinc-100">{c.title}</p>
                    <p className="text-xs text-zinc-500">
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
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={pending || !signedIn}
                    onClick={() => openTarget(c)}
                    className="rounded-md border border-amber-400/40 px-3 py-2 text-sm text-amber-100 disabled:opacity-50"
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
                      className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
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
                      className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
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
                      className="justify-self-start rounded-md bg-amber-500/90 px-3 py-2 text-sm font-semibold text-zinc-950 disabled:opacity-50"
                    >
                      {status === "pending"
                        ? "Update evidence submission"
                        : "Submit evidence for review"}
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-emerald-300">
                    Approved{part?.rewarded ? " and rewarded" : ""}.
                  </p>
                )}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
