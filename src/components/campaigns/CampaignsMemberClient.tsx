"use client";

import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";

type PublicCampaign = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  campaign_type: string;
  reward_amount: number | string;
  status: string;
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
  const [pending, start] = useTransition();

  function record(campaignId: string) {
    if (!signedIn) {
      setMsg("Sign in to participate.");
      return;
    }
    start(async () => {
      setMsg(null);
      setPendingId(campaignId);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_campaign_record_action", {
        p_campaign_id: campaignId,
        p_action_kind: "click",
        p_external_ref: null,
      });
      setPendingId(null);
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg(
        `Participation recorded${data?.receipt_id ? ` (${data.receipt_id})` : ""}. Staff will grant the Promotional reward after verification.`
      );
    });
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <p className="text-[11px] uppercase tracking-[0.2em] text-amber-300/80">
        Promotional TRC
      </p>
      <h1 className="mt-2 font-serif text-3xl text-zinc-50">Campaigns</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Complete an active campaign action to create a receipt. Rewards are
        Promotional TRC (raffle use only) and are granted by staff after review.
        Budget and remaining slots are never shown publicly.
      </p>

      {msg ? <p className="mt-4 text-sm text-amber-200">{msg}</p> : null}

      <ul className="mt-8 divide-y divide-zinc-800 border-t border-zinc-800">
        {campaigns.length === 0 ? (
          <li className="py-6 text-sm text-zinc-500">No active campaigns right now.</li>
        ) : (
          campaigns.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-5">
              <div>
                <p className="font-semibold text-zinc-100">{c.title}</p>
                <p className="text-xs text-zinc-500">
                  {c.campaign_type} · up to {c.reward_amount} Promotional TRC
                </p>
                {c.description ? (
                  <p className="mt-1 text-sm text-zinc-400">{c.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                disabled={pending || !signedIn}
                onClick={() => record(c.id)}
                className="rounded-md bg-amber-500/90 px-3 py-2 text-sm font-semibold text-zinc-950 disabled:opacity-50"
              >
                {pendingId === c.id ? "Recording…" : "I completed this"}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
