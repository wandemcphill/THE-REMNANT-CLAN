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
  sponsor_id?: string | null;
};

type SponsorOption = {
  id: string;
  company_name: string;
  slug: string;
  is_active: boolean;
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
  reviewed_at?: string | null;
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

function buildScheduleDrafts(
  campaigns: Campaign[]
): Record<string, { start: string; end: string }> {
  return Object.fromEntries(
    campaigns.map((c) => [
      c.id,
      { start: toLocalInputValue(c.starts_at), end: toLocalInputValue(c.ends_at) },
    ])
  );
}

export function CampaignsAdminClient({
  initialCampaigns,
  sponsors = [],
  canCloseCampaigns = false,
}: {
  initialCampaigns: Campaign[];
  sponsors?: SponsorOption[];
  canCloseCampaigns?: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initialCampaigns);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<string>("draft");
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<(typeof TYPES)[number]>("other");
  const [sponsorId, setSponsorId] = useState("");
  const [reward, setReward] = useState("5");
  const [budget, setBudget] = useState("500");
  const [maxRecipients, setMaxRecipients] = useState("100");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [evidenceReq, setEvidenceReq] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [scheduleDrafts, setScheduleDrafts] = useState<
    Record<string, { start: string; end: string }>
  >(() => buildScheduleDrafts(initialCampaigns));

  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [reviewFilter, setReviewFilter] = useState<"pending" | "approved" | "rejected">(
    "pending"
  );
  const [campaignFilterId, setCampaignFilterId] = useState<string>("");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reopenReason, setReopenReason] = useState<Record<string, string>>({});
  const [convertDraft, setConvertDraft] = useState<
    Record<string, { instructions: string; evidence: string; reason: string }>
  >({});
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function reload() {
    const supabase = createClient();
    const { data } = await supabase
      .from("trc_promotional_campaigns")
      .select(
        "id, code, title, description, campaign_type, reward_amount, budget_total, budget_reserved, max_recipients, recipients_funded, status, instructions, target_url, evidence_requirements, verification_method, starts_at, ends_at, sponsor_id"
      )
      .order("created_at", { ascending: false });
    if (data) {
      const list = data as Campaign[];
      setRows(list);
      setScheduleDrafts(buildScheduleDrafts(list));
    }
  }

  async function reloadSubmissions(
    status = reviewFilter,
    selectedCampaignId = campaignFilterId
  ) {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_campaign_list_submissions", {
      p_campaign_id: selectedCampaignId || null,
      p_status: status,
    });
    if (error) {
      setMsg(error.message);
      return;
    }
    setSubmissions(Array.isArray(data) ? (data as Submission[]) : []);
  }

  useEffect(() => {
    void reloadSubmissions("pending", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resetForm() {
    setEditingId(null);
    setEditingStatus("draft");
    setCode("");
    setTitle("");
    setType("other");
    setSponsorId("");
    setReward("5");
    setBudget("500");
    setMaxRecipients("100");
    setDescription("");
    setInstructions("");
    setTargetUrl("");
    setEvidenceReq("");
    setStartsAt("");
    setEndsAt("");
  }

  function startEditCampaign(c: Campaign) {
    setEditingId(c.id);
    setEditingStatus(c.status);
    setCode(c.code);
    setTitle(c.title);
    setType(
      TYPES.includes(c.campaign_type as (typeof TYPES)[number])
        ? (c.campaign_type as (typeof TYPES)[number])
        : "other"
    );
    setSponsorId(c.sponsor_id || "");
    setReward(String(c.reward_amount));
    setBudget(String(c.budget_total));
    setMaxRecipients(String(c.max_recipients));
    setDescription(c.description || "");
    setInstructions(c.instructions || "");
    setTargetUrl(c.target_url || "");
    setEvidenceReq(c.evidence_requirements || "");
    setStartsAt(toLocalInputValue(c.starts_at));
    setEndsAt(toLocalInputValue(c.ends_at));
    setMsg(`Editing /${c.code} — save changes below or cancel.`);
  }

  function saveCampaign() {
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
      const payload: Record<string, unknown> = {
        code: code.trim().toLowerCase(),
        title: title.trim(),
        campaign_type: type,
        sponsor_id: sponsorId || null,
        reward_amount: Number(reward),
        budget_total: Number(budget),
        max_recipients: Number(maxRecipients),
        status: editingId ? editingStatus : "draft",
        description: description.trim() || null,
        instructions: instructions.trim() || null,
        target_url: targetUrl.trim() || null,
        evidence_requirements: evidenceReq.trim() || null,
        starts_at: startIso,
        ends_at: endIso,
      };
      if (editingId) {
        payload.id = editingId;
      } else {
        payload.verification_method = "manual_evidence";
      }

      const { data, error } = await supabase.rpc("trc_campaign_upsert", {
        p_payload: payload,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setMsg(
        editingId
          ? `Updated ${data?.code || code}`
          : `Created ${data?.code || code}`
      );
      resetForm();
      await reload();
      router.refresh();
    });
  }

  function setStatus(id: string, status: string) {
    start(async () => {
      setMsg(null);
      const row = rows.find((c) => c.id === id);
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
        const announceTitle = row?.title
          ? `Campaign open: ${row.title}`
          : "A sponsored campaign is open";
        const { data: fanoutData, error: fanoutError } = await supabase.rpc(
          "trc_comm_fanout",
          {
            p_event_type: "sponsor_campaign_active",
            p_context_id: id,
            p_title: announceTitle,
            p_url: "/wallet/campaigns",
          }
        );
        if (fanoutError) {
          setMsg(`Campaign activated, but announcement failed: ${fanoutError.message}`);
        } else {
          const result = (fanoutData ?? {}) as {
            blocked?: boolean;
            reason?: string;
            pending?: number;
          };
          if (result.blocked) {
            setMsg(
              `Campaign activated. Broadcast announcement paused (${result.reason || "test_mode"} in Communications Hub).`
            );
          } else {
            setMsg(
              `Campaign activated (${result.pending ?? 0} member alert(s) queued).`
            );
          }
        }
      } else {
        setMsg(`Campaign status updated to ${status}.`);
      }
      setConfirmCloseId(null);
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
      setScheduleDrafts((prev) => ({ ...prev, [id]: { start: "", end: "" } }));
      setMsg("Schedule cleared");
      await reload();
      router.refresh();
    });
  }

  function saveSchedule(id: string) {
    start(async () => {
      setMsg(null);
      const row = rows.find((c) => c.id === id);
      if (!row) return;
      const draft = scheduleDrafts[id] || { start: "", end: "" };
      const startIso = localInputToIso(draft.start);
      const endIso = localInputToIso(draft.end);
      if (draft.start.trim() && !startIso) {
        setMsg("Invalid starts_at");
        return;
      }
      if (draft.end.trim() && !endIso) {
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

  function loadQueue(
    status: "pending" | "approved" | "rejected",
    selectedCampaignId = campaignFilterId
  ) {
    setReviewFilter(status);
    setCampaignFilterId(selectedCampaignId);
    start(async () => {
      await reloadSubmissions(status, selectedCampaignId);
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
      await reloadSubmissions(reviewFilter, campaignFilterId);
      await reload();
      router.refresh();
    });
  }

  const sponsorNameById = new Map(sponsors.map((s) => [s.id, s.company_name]));

  return (
    <div className="space-y-6">
      {msg ? <StatusBanner tone={feedbackTone(msg)} message={msg} /> : null}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="trc-eyebrow">Promotions</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
              {editingId ? "Edit promotional campaign" : "Create promotional campaign"}
            </h2>
          </div>
          {editingId ? (
            <button
              type="button"
              onClick={resetForm}
              className="trc-btn-quiet text-xs"
            >
              Cancel edit
            </button>
          ) : null}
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
          <select
            aria-label="Sponsor company"
            className="trc-field px-3 py-2 text-sm"
            value={sponsorId}
            onChange={(e) => setSponsorId(e.target.value)}
          >
            <option value="">Sponsor company (optional)</option>
            {sponsors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.company_name}
                {s.is_active ? "" : " (inactive)"}
              </option>
            ))}
          </select>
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
          <label className="text-xs text-[var(--trc-ink-muted)]">
            Starts at
            <input
              type="datetime-local"
              className="mt-1 w-full trc-field px-3 py-2 text-sm"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </label>
          <label className="text-xs text-[var(--trc-ink-muted)]">
            Ends at
            <input
              type="datetime-local"
              className="mt-1 w-full trc-field px-3 py-2 text-sm"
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
          onClick={saveCampaign}
          className="trc-gold-btn rounded-xl px-4 text-sm disabled:opacity-50"
        >
          {editingId ? "Save campaign changes" : "Create draft"}
        </button>
      </section>

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="trc-eyebrow">Queue</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Review desk</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter submissions by campaign"
              className="trc-field px-2.5 py-1.5 text-xs"
              value={campaignFilterId}
              onChange={(e) => loadQueue(reviewFilter, e.target.value)}
            >
              <option value="">All campaigns</option>
              {rows.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} (/{c.code})
                </option>
              ))}
            </select>
            <div className="trc-chip-row">
              {(["pending", "approved", "rejected"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => loadQueue(s, campaignFilterId)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold capitalize cursor-pointer ${
                    reviewFilter === s
                      ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                      : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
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
                      {s.reviewed_at
                        ? ` · reviewed ${new Date(s.reviewed_at).toLocaleString()}`
                        : ""}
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
                    {s.status !== "pending" && s.review_notes ? (
                      <p className="mt-1 text-xs text-amber-200/90">
                        Reviewer note: {s.review_notes}
                      </p>
                    ) : null}
                  </div>
                  {s.status === "pending" ? (
                    <div className="flex min-w-[220px] flex-col gap-2">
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
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Campaigns</h2>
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
            const sched = scheduleDrafts[c.id] || {
              start: toLocalInputValue(c.starts_at),
              end: toLocalInputValue(c.ends_at),
            };
            const linkedSponsor = c.sponsor_id ? sponsorNameById.get(c.sponsor_id) : null;
            return (
              <li key={c.id} className="trc-row flex flex-col gap-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-zinc-100">
                      {c.title}{" "}
                      <span className="font-normal text-zinc-500">/{c.code}</span>
                      {linkedSponsor ? (
                        <span className="ml-2 rounded border border-sky-400/35 px-1.5 py-0.5 text-[10px] text-sky-200">
                          {linkedSponsor}
                        </span>
                      ) : null}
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
                    {c.status !== "closed" ? (
                      <button
                        type="button"
                        className="rounded-md border border-sky-500/40 px-3 py-1.5 text-xs text-sky-200"
                        onClick={() => startEditCampaign(c)}
                      >
                        Edit
                      </button>
                    ) : null}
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
                      confirmCloseId === c.id ? (
                        <>
                          <button
                            type="button"
                            disabled={pending}
                            className="rounded-md border border-rose-500/50 bg-rose-500/20 px-3 py-1.5 text-xs font-bold text-rose-200 cursor-pointer disabled:opacity-50"
                            onClick={() => setStatus(c.id, "closed")}
                          >
                            Confirm Close
                          </button>
                          <button
                            type="button"
                            disabled={pending}
                            className="trc-btn-quiet !min-h-0 !px-2.5 !py-1.5 text-xs"
                            onClick={() => setConfirmCloseId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="rounded-md border border-rose-500/40 px-3 py-1.5 text-xs text-rose-200 cursor-pointer"
                          onClick={() => setConfirmCloseId(c.id)}
                        >
                          Close
                        </button>
                      )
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
                        value={sched.start}
                        onChange={(e) =>
                          setScheduleDrafts((prev) => ({
                            ...prev,
                            [c.id]: { ...sched, start: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <label className="text-xs text-zinc-500">
                      Ends
                      <input
                        type="datetime-local"
                        className="mt-1 block trc-field px-2 py-1.5 text-xs"
                        value={sched.end}
                        onChange={(e) =>
                          setScheduleDrafts((prev) => ({
                            ...prev,
                            [c.id]: { ...sched, end: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="rounded-md border border-amber-500/40 px-3 py-1.5 text-xs text-amber-100"
                      onClick={() => saveSchedule(c.id)}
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
