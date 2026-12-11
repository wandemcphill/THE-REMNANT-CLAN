"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { interpretCampaignRewardResult } from "@/lib/campaigns/evidence-review";
import { feedbackTone } from "@/lib/ui/feedback-tone";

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
  starts_at?: string | null;
  ends_at?: string | null;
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

function toLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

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
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [reviewFilter, setReviewFilter] = useState<"pending" | "approved" | "rejected">(
    "pending"
  );
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reopenReason, setReopenReason] = useState<Record<string, string>>({});
  const [convertDraft, setConvertDraft] = useState<
    Record<string, { instructions: string; evidence: string; reason: string }>
  >({});
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function reload() {
    const supabase = createClient();
    const { data } = await supabase
      .from("trc_promotional_campaigns")
      .select(
        "id, code, title, description, campaign_type, reward_amount, budget_total, budget_reserved, max_recipients, recipients_funded, status, instructions, target_url, evidence_requirements, verification_method, starts_at, ends_at"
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
      const startIso = localInputToIso(startsAt);
      const endIso = localInputToIso(endsAt);
      if (startsAt.trim() && !startIso) {
        setMsg("Invalid starts_at datetime");
        return;
      }
      if (endsAt.trim() && !endIso) {
        setMsg("Invalid ends_at datetime");
        return;
      }
      if (startIso && endIso && new Date(startIso) >= new Date(endIso)) {
        setMsg("Start must be before end");
        return;
      }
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
          verification_method: "manual_evidence",
          starts_at: startIso,
          ends_at: endIso,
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
      setStartsAt("");
      setEndsAt("");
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
      if (status === "active") {
        const { error: fanoutError } = await supabase.rpc("trc_comm_fanout", {
          p_event_type: "sponsor_campaign_active",
          p_context_id: id,
          p_title: "A sponsored campaign is open",
          p_url: "/wallet/campaigns",
        });
        if (fanoutError) setMsg(fanoutError.message);
      }
      await reload();
      router.refresh();
    });
  }

  function reopen(id: string) {
    start(async () => {
      setMsg(null);
      const reason = reopenReason[id]?.trim() || "";
      if (!reason) {
        setMsg("Reopen reason required");
        return;
      }
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_campaign_reopen", {
        p_campaign_id: id,
        p_reason: reason,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg("Campaign reopened to draft");
      await reload();
      router.refresh();
    });
  }

  function clearSchedule(id: string) {
    start(async () => {
      setMsg(null);
      const row = rows.find((c) => c.id === id);
      if (!row) return;
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_campaign_upsert", {
        p_payload: {
          id,
          code: row.code,
          title: row.title,
          campaign_type: row.campaign_type,
          reward_amount: Number(row.reward_amount),
          status: row.status,
          starts_at: null,
          ends_at: null,
        },
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg("Schedule cleared");
      await reload();
      router.refresh();
    });
  }

  function saveSchedule(id: string, startLocal: string, endLocal: string) {
    start(async () => {
      setMsg(null);
      const row = rows.find((c) => c.id === id);
      if (!row) return;
      const startIso = localInputToIso(startLocal);
      const endIso = localInputToIso(endLocal);
      if (startLocal.trim() && !startIso) {
        setMsg("Invalid starts_at");
        return;
      }
      if (endLocal.trim() && !endIso) {
        setMsg("Invalid ends_at");
        return;
      }
      if (startIso && endIso && new Date(startIso) >= new Date(endIso)) {
        setMsg("Start must be before end");
        return;
      }
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_campaign_upsert", {
        p_payload: {
          id,
          code: row.code,
          title: row.title,
          campaign_type: row.campaign_type,
          reward_amount: Number(row.reward_amount),
          status: row.status,
          starts_at: startIso,
          ends_at: endIso,
        },
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg("Schedule updated");
      await reload();
      router.refresh();
    });
  }

  function convertLegacy(id: string) {
    start(async () => {
      setMsg(null);
      const draft = convertDraft[id] || { instructions: "", evidence: "", reason: "" };
      if (!draft.reason.trim()) {
        setMsg("Conversion reason required");
        return;
      }
      if (!draft.instructions.trim() || !draft.evidence.trim()) {
        setMsg("Instructions and evidence requirements are required");
        return;
      }
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_campaign_convert_to_manual_evidence", {
        p_campaign_id: id,
        p_instructions: draft.instructions.trim(),
        p_evidence_requirements: draft.evidence.trim(),
        p_reason: draft.reason.trim(),
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg("Converted to manual_evidence");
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
      if (decision === "reject" && !reviewNotes[submissionId]?.trim()) {
        setMsg("Reject reason required");
        return;
      }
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
      if (decision === "reject") {
        setMsg("Submission rejected");
      } else {
        const interpreted = interpretCampaignRewardResult(data);
        setMsg(interpreted.message);
      }
      await reloadSubmissions(reviewFilter);
      await reload();
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {msg ? <StatusBanner tone={feedbackTone(msg)} message={msg} /> : null}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 space-y-4">
        <div>
          <p className="trc-eyebrow">Promotions</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">
            Create promotional campaign
          </h2>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          New campaigns require manual evidence review. Click receipts alone are
          not treated as verified completion.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <input
            className="trc-field px-3 py-2 text-sm"
            placeholder="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <input
            className="trc-field px-3 py-2 text-sm"
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <select
            className="trc-field px-3 py-2 text-sm"
            value={type}
            onChange={(e) => setType(e.target.value as (typeof TYPES)[number])}
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <p className="trc-row text-xs text-zinc-400">
            Verification: <span className="text-amber-200">manual_evidence</span>{" "}
            (required for new campaigns)
          </p>
          <input
            className="trc-field px-3 py-2 text-sm"
            placeholder="Reward amount"
            value={reward}
            onChange={(e) => setReward(e.target.value)}
          />
          <input
            className="trc-field px-3 py-2 text-sm"
            placeholder="Budget total"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          />
          <input
            className="trc-field px-3 py-2 text-sm"
            placeholder="Max recipients"
            value={maxRecipients}
            onChange={(e) => setMaxRecipients(e.target.value)}
          />
          <input
            className="trc-field px-3 py-2 text-sm"
            placeholder="Target URL"
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
          />
          <label className="text-xs text-zinc-500">
            Starts at
            <input
              type="datetime-local"
              className="mt-1 w-full trc-field px-3 py-2 text-sm text-zinc-100"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </label>
          <label className="text-xs text-zinc-500">
            Ends at
            <input
              type="datetime-local"
              className="mt-1 w-full trc-field px-3 py-2 text-sm text-zinc-100"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
            />
          </label>
          <textarea
            className="trc-field px-3 py-2 text-sm sm:col-span-2"
            rows={2}
            placeholder="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <textarea
            className="trc-field px-3 py-2 text-sm sm:col-span-2"
            rows={2}
            placeholder="Detailed instructions for members"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
          <textarea
            className="trc-field px-3 py-2 text-sm sm:col-span-2"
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
          className="trc-gold-btn rounded-xl px-4 text-sm disabled:opacity-50"
        >
          Create draft
        </button>
      </section>

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="trc-eyebrow">Queue</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Review desk</h2>
          </div>
          <div className="trc-chip-row">
            {(["pending", "approved", "rejected"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => loadQueue(s)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                  reviewFilter === s
                    ? "bg-amber-400 text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Approve grants the promotional reward once through the ledger. Reject
          requires a reason and keeps an audit trail.
        </p>
        <ul className="space-y-2">
          {submissions.length === 0 ? (
            <li>
              <EmptyState
                title={`No ${reviewFilter} submissions`}
                description="Evidence waiting for review shows up in this queue."
              />
            </li>
          ) : (
            submissions.map((s) => (
              <li key={s.id} className="trc-row space-y-2 text-sm">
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
                        className="trc-field px-3 py-2 text-xs"
                        placeholder="Review notes (required to reject)"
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

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Ledger</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Campaigns</h2>
        </div>
        {rows.length === 0 ? (
          <EmptyState
            title="No campaigns yet"
            description="Create a draft above to start the promotional ledger."
          />
        ) : null}
        <ul className="space-y-2">
          {rows.map((c) => {
            const legacy = c.verification_method === "click_receipt_only";
            return (
              <li
                key={c.id}
                className="trc-row flex flex-col gap-3 text-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-zinc-100">
                      {c.title}{" "}
                      <span className="font-normal text-zinc-500">/{c.code}</span>
                      {legacy ? (
                        <span className="ml-2 rounded border border-amber-500/40 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-amber-200">
                          Legacy click-only
                        </span>
                      ) : null}
                    </p>
                    <p className="text-zinc-500">
                      {c.campaign_type} · {c.verification_method || "manual_evidence"} ·
                      reward {c.reward_amount} · budget {c.budget_reserved}/{c.budget_total} ·
                      recipients {c.recipients_funded}/{c.max_recipients} ·{" "}
                      <span className="text-amber-200">{c.status}</span>
                    </p>
                    <p className="text-xs text-zinc-500">
                      Schedule:{" "}
                      {c.starts_at || c.ends_at
                        ? `${c.starts_at ? new Date(c.starts_at).toLocaleString() : "—"} → ${
                            c.ends_at ? new Date(c.ends_at).toLocaleString() : "—"
                          }`
                        : "open-ended"}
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
                        className="trc-btn-quiet !min-h-0 !px-3 !py-1.5 text-xs"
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
                    {c.status !== "closed" ? (
                      <button
                        type="button"
                        className="trc-btn-quiet !min-h-0 !px-3 !py-1.5 text-xs"
                        onClick={() => clearSchedule(c.id)}
                      >
                        Clear schedule
                      </button>
                    ) : null}
                  </div>
                </div>

                {c.status !== "closed" ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="text-xs text-zinc-500">
                      Starts
                      <input
                        type="datetime-local"
                        className="mt-1 block trc-field px-2 py-1.5 text-xs"
                        defaultValue={toLocalInputValue(c.starts_at)}
                        id={`start-${c.id}`}
                      />
                    </label>
                    <label className="text-xs text-zinc-500">
                      Ends
                      <input
                        type="datetime-local"
                        className="mt-1 block trc-field px-2 py-1.5 text-xs"
                        defaultValue={toLocalInputValue(c.ends_at)}
                        id={`end-${c.id}`}
                      />
                    </label>
                    <button
                      type="button"
                      className="rounded-md border border-amber-500/40 px-3 py-1.5 text-xs text-amber-100"
                      onClick={() => {
                        const startEl = document.getElementById(
                          `start-${c.id}`
                        ) as HTMLInputElement | null;
                        const endEl = document.getElementById(
                          `end-${c.id}`
                        ) as HTMLInputElement | null;
                        saveSchedule(c.id, startEl?.value || "", endEl?.value || "");
                      }}
                    >
                      Save schedule
                    </button>
                  </div>
                ) : null}

                {c.status === "closed" && canCloseCampaigns ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      className="min-w-[220px] flex-1 trc-field px-3 py-1.5 text-xs"
                      placeholder="Reopen reason (owner only)"
                      value={reopenReason[c.id] || ""}
                      onChange={(e) =>
                        setReopenReason((prev) => ({
                          ...prev,
                          [c.id]: e.target.value,
                        }))
                      }
                    />
                    <button
                      type="button"
                      className="rounded-md border border-amber-500/40 px-3 py-1.5 text-xs text-amber-100"
                      onClick={() => reopen(c.id)}
                    >
                      Reopen to draft
                    </button>
                  </div>
                ) : null}

                {legacy && c.status !== "closed" ? (
                  <div className="trc-row space-y-2 border-amber-500/30">
                    <p className="text-xs text-amber-100/90">
                      Legacy click-only campaigns cannot grant new rewards until
                      converted to manual evidence. Conversion requires platform-owner
                      authority, a reason, instructions and evidence requirements.
                    </p>
                    {canCloseCampaigns ? (
                      <>
                        <input
                          className="w-full trc-field px-3 py-2 text-xs"
                          placeholder="Owner conversion reason (required)"
                          value={convertDraft[c.id]?.reason || ""}
                          onChange={(e) =>
                            setConvertDraft((prev) => ({
                              ...prev,
                              [c.id]: {
                                instructions: prev[c.id]?.instructions || "",
                                evidence: prev[c.id]?.evidence || "",
                                reason: e.target.value,
                              },
                            }))
                          }
                        />
                        <textarea
                          className="w-full trc-field px-3 py-2 text-xs"
                          rows={2}
                          placeholder="Instructions for members"
                          value={convertDraft[c.id]?.instructions || ""}
                          onChange={(e) =>
                            setConvertDraft((prev) => ({
                              ...prev,
                              [c.id]: {
                                instructions: e.target.value,
                                evidence: prev[c.id]?.evidence || "",
                                reason: prev[c.id]?.reason || "",
                              },
                            }))
                          }
                        />
                        <textarea
                          className="w-full trc-field px-3 py-2 text-xs"
                          rows={2}
                          placeholder="Evidence requirements"
                          value={convertDraft[c.id]?.evidence || ""}
                          onChange={(e) =>
                            setConvertDraft((prev) => ({
                              ...prev,
                              [c.id]: {
                                instructions: prev[c.id]?.instructions || "",
                                evidence: e.target.value,
                                reason: prev[c.id]?.reason || "",
                              },
                            }))
                          }
                        />
                        <button
                          type="button"
                          disabled={pending}
                          className="rounded-md border border-emerald-500/40 px-3 py-1.5 text-xs text-emerald-200 disabled:opacity-50"
                          onClick={() => convertLegacy(c.id)}
                        >
                          Convert to manual_evidence
                        </button>
                      </>
                    ) : (
                      <p className="text-xs text-zinc-400">
                        Only the platform owner can convert this legacy campaign.
                      </p>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

    </div>
  );
}
