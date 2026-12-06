"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Campaign = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  campaign_type: string;
  reward_amount: number | string;
  budget_total: number | string;
  budget_reserved: number | string;
  max_recipients: number;
  recipients_funded: number;
  status: string;
};

const TYPES = [
  "website_visit",
  "app_discovery",
  "social_discovery",
  "store_discovery",
  "survey",
  "registration_task",
  "other",
] as const;

export function CampaignsAdminClient({
  initialCampaigns,
  canCloseCampaigns = false,
}: {
  initialCampaigns: Campaign[];
  /** Platform owner only — DB still enforces even if UI is wrong */
  canCloseCampaigns?: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initialCampaigns);
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<(typeof TYPES)[number]>("other");
  const [reward, setReward] = useState("5");
  const [budget, setBudget] = useState("500");
  const [maxRecipients, setMaxRecipients] = useState("100");
  const [description, setDescription] = useState("");
  const [grantCampaignId, setGrantCampaignId] = useState("");
  const [grantUserId, setGrantUserId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function reload() {
    const supabase = createClient();
    const { data } = await supabase
      .from("trc_promotional_campaigns")
      .select(
        "id, code, title, description, campaign_type, reward_amount, budget_total, budget_reserved, max_recipients, recipients_funded, status"
      )
      .order("created_at", { ascending: false });
    if (data) setRows(data as Campaign[]);
  }

  function createCampaign() {
    start(async () => {
      setMsg(null);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_campaign_upsert", {
        p_payload: {
          code: code.trim().toLowerCase(),
          title: title.trim(),
          campaign_type: type,
          reward_amount: Number(reward),
          budget_total: Number(budget),
          max_recipients: Number(maxRecipients),
          status: "draft",
          description: description.trim() || null,
        },
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg(`Created ${data?.code || code}`);
      setCode("");
      setTitle("");
      setDescription("");
      await reload();
      router.refresh();
    });
  }

  function setStatus(id: string, status: string) {
    start(async () => {
      setMsg(null);
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_campaign_set_status", {
        p_campaign_id: id,
        p_status: status,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      await reload();
      router.refresh();
    });
  }

  function grantReward() {
    start(async () => {
      setMsg(null);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_campaign_grant_reward", {
        p_campaign_id: grantCampaignId,
        p_user_id: grantUserId.trim(),
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg(`Granted reward: ${JSON.stringify(data)}`);
      setGrantUserId("");
      await reload();
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-5">
        <h2 className="text-lg font-semibold text-zinc-50">
          Create promotional campaign
        </h2>
        <p className="mt-1 text-xs text-zinc-500">
          Distinct from ad publisher campaigns. Rewards debit the promotional
          allocation pool.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            placeholder="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <select
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            value={type}
            onChange={(e) => setType(e.target.value as (typeof TYPES)[number])}
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            placeholder="Reward amount"
            value={reward}
            onChange={(e) => setReward(e.target.value)}
          />
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            placeholder="Budget total"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          />
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            placeholder="Max recipients"
            value={maxRecipients}
            onChange={(e) => setMaxRecipients(e.target.value)}
          />
          <textarea
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm sm:col-span-2"
            rows={3}
            placeholder="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <button
          type="button"
          disabled={pending || !code.trim() || !title.trim()}
          onClick={createCampaign}
          className="mt-4 rounded-md bg-amber-500/90 px-4 py-2 text-sm font-semibold text-zinc-950 disabled:opacity-50"
        >
          Create draft
        </button>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-5">
        <h2 className="text-lg font-semibold text-zinc-50">Grant campaign reward</h2>
        <p className="mt-1 text-xs text-zinc-500">
          Member must already have a receipt via trc_campaign_record_action.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <select
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            value={grantCampaignId}
            onChange={(e) => setGrantCampaignId(e.target.value)}
          >
            <option value="">Select campaign</option>
            {rows.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} ({c.status})
              </option>
            ))}
          </select>
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            placeholder="Recipient user UUID"
            value={grantUserId}
            onChange={(e) => setGrantUserId(e.target.value)}
          />
        </div>
        <button
          type="button"
          disabled={pending || !grantCampaignId || !grantUserId.trim()}
          onClick={grantReward}
          className="mt-4 rounded-md border border-amber-400/40 px-4 py-2 text-sm text-amber-100 disabled:opacity-50"
        >
          Grant reward
        </button>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-zinc-50">Campaigns</h2>
        <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800">
          {rows.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-4 text-sm">
              <div>
                <p className="font-semibold text-zinc-100">
                  {c.title}{" "}
                  <span className="font-normal text-zinc-500">/{c.code}</span>
                </p>
                <p className="text-zinc-500">
                  {c.campaign_type} · reward {c.reward_amount} · budget{" "}
                  {c.budget_reserved}/{c.budget_total} · recipients{" "}
                  {c.recipients_funded}/{c.max_recipients} ·{" "}
                  <span className="text-amber-200">{c.status}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {c.status === "draft" ? (
                  <button
                    type="button"
                    className="rounded-md border border-emerald-500/40 px-3 py-1.5 text-xs text-emerald-200"
                    onClick={() => setStatus(c.id, "active")}
                  >
                    Activate
                  </button>
                ) : null}
                {c.status === "active" ? (
                  <button
                    type="button"
                    className="rounded-md border border-zinc-600 px-3 py-1.5 text-xs text-zinc-300"
                    onClick={() => setStatus(c.id, "draft")}
                  >
                    Pause to draft
                  </button>
                ) : null}
                {c.status !== "closed" && canCloseCampaigns ? (
                  <button
                    type="button"
                    className="rounded-md border border-rose-500/40 px-3 py-1.5 text-xs text-rose-200"
                    onClick={() => setStatus(c.id, "closed")}
                  >
                    Close
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {msg ? <p className="text-sm text-amber-200">{msg}</p> : null}
    </div>
  );
}
