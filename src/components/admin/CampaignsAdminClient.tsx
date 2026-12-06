"use client";

import { useEffect, useState, useTransition } from "react";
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
  instructions?: string | null;
  target_url?: string | null;
  evidence_requirements?: string | null;
  verification_method?: string | null;
};

type Submission = {
  id: string;
  campaign_id: string;
  campaign_code: string;
  campaign_title: string;
  user_id: string;
  username: string;
  display_name: string | null;
  evidence_text: string | null;
  evidence_url: string | null;
  status: string;
  review_notes: string | null;
  reward_granted: boolean;
  created_at: string;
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
  const [instructions, setInstructions] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [evidenceReq, setEvidenceReq] = useState("");
  const [verifyMethod, setVerifyMethod] = useState<"manual_evidence" | "click_receipt_only">(
    "manual_evidence"
  );
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [reviewFilter, setReviewFilter] = useState<"pending" | "approved" | "rejected">(
    "pending"
  );
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function reload() {
    const supabase = createClient();
    const { data } = await supabase
      .from("trc_promotional_campaigns")
      .select(
        "id, code, title, description, campaign_type, reward_amount, budget_total, budget_reserved, max_recipients, recipients_funded, status, instructions, target_url, evidence_requirements, verification_method"
      )
      .order("created_at", { ascending: false });
    if (data) setRows(data as Campaign[]);
  }

  async function reloadSubmissions(status = reviewFilter) {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_campaign_list_submissions", {
      p_campaign_id: null,
      p_status: status,
    });
    if (error) {
      setMsg(error.message);
      return;
    }
    setSubmissions(Array.isArray(data) ? (data as Submission[]) : []);
  }

  useEffect(() => {
    void reloadSubmissions("pending");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
          instructions: instructions.trim() || null,
          target_url: targetUrl.trim() || null,
          evidence_requirements: evidenceReq.trim() || null,
          verification_method: verifyMethod,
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
      setInstructions("");
      setTargetUrl("");
      setEvidenceReq("");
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

  function loadQueue(status: "pending" | "approved" | "rejected") {
    setReviewFilter(status);
    start(async () => {
      await reloadSubmissions(status);
    });
  }

  function review(submissionId: string, decision: "approve" | "reject") {
    start(async () => {
      setMsg(null);
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_campaign_review_submission", {
        p_payload: {
          submission_id: submissionId,
          decision,
          review_notes: reviewNotes[submissionId]?.trim() || null,
        },
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg(
        decision === "approve"
          ? `Approved and rewarded${data?.grant ? "" : ""}`
          : "Submission rejected"
      );
      await reloadSubmissions(reviewFilter);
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
          Default verification is manual evidence review. A click receipt alone is
          not treated as verified completion.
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
          <select
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            value={verifyMethod}
            onChange={(e) =>
              setVerifyMethod(e.target.value as "manual_evidence" | "click_receipt_only")
            }
          >
            <option value="manual_evidence">manual_evidence (required)</option>
            <option value="click_receipt_only">click_receipt_only (legacy)</option>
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
          <input
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
            placeholder="Target URL"
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
          />
          <textarea
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm sm:col-span-2"
            rows={2}
            placeholder="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <textarea
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm sm:col-span-2"
            rows={2}
            placeholder="Detailed instructions for members"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
          <textarea
            className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm sm:col-span-2"
            rows={2}
            placeholder="Evidence requirements"
            value={evidenceReq}
            onChange={(e) => setEvidenceReq(e.target.value)}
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-zinc-50">Review desk</h2>
          <div className="flex gap-2">
            {(["pending", "approved", "rejected"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => loadQueue(s)}
                className={`rounded-md px-3 py-1.5 text-xs ${
                  reviewFilter === s
                    ? "bg-amber-500/20 text-amber-100"
                    : "border border-zinc-700 text-zinc-400"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Approve grants the promotional reward once through the ledger. Reject
          keeps an audit trail.
        </p>
        <ul className="mt-4 divide-y divide-zinc-800">
          {submissions.length === 0 ? (
            <li className="py-4 text-sm text-zinc-500">No {reviewFilter} submissions.</li>
          ) : (
            submissions.map((s) => (
              <li key={s.id} className="space-y-2 py-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-zinc-100">
                      {s.campaign_title}{" "}
                      <span className="font-normal text-zinc-500">/{s.campaign_code}</span>
                    </p>
                    <p className="text-zinc-500">
                      @{s.username}
                      {s.display_name ? ` · ${s.display_name}` : ""} · {s.status}
                      {s.reward_granted ? " · rewarded" : ""}
                    </p>
                    {s.evidence_text ? (
                      <p className="mt-2 text-zinc-300">{s.evidence_text}</p>
                    ) : null}
                    {s.evidence_url ? (
                      <a
                        href={s.evidence_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-amber-300 hover:underline"
                      >
                        Evidence link
                      </a>
                    ) : null}
                  </div>
                  {s.status === "pending" ? (
                    <div className="flex flex-col gap-2 min-w-[220px]">
                      <input
                        className="rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
                        placeholder="Review notes"
                        value={reviewNotes[s.id] || ""}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({
                            ...prev,
                            [s.id]: e.target.value,
                          }))
                        }
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => review(s.id, "approve")}
                          className="rounded-md border border-emerald-500/40 px-3 py-1.5 text-xs text-emerald-200"
                        >
                          Approve + grant
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => review(s.id, "reject")}
                          className="rounded-md border border-rose-500/40 px-3 py-1.5 text-xs text-rose-200"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </li>
            ))
          )}
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-zinc-50">Campaigns</h2>
        <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800">
          {rows.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-start justify-between gap-3 py-4 text-sm"
            >
              <div>
                <p className="font-semibold text-zinc-100">
                  {c.title}{" "}
                  <span className="font-normal text-zinc-500">/{c.code}</span>
                </p>
                <p className="text-zinc-500">
                  {c.campaign_type} · {c.verification_method || "manual_evidence"} ·
                  reward {c.reward_amount} · budget {c.budget_reserved}/{c.budget_total} ·
                  recipients {c.recipients_funded}/{c.max_recipients} ·{" "}
                  <span className="text-amber-200">{c.status}</span>
                </p>
                {c.target_url ? (
                  <p className="text-xs text-zinc-500">Target: {c.target_url}</p>
                ) : null}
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
