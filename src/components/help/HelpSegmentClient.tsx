"use client";

import { useState } from "react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { useRouter } from "next/navigation";
import { HeartHandshake, CheckCircle2, Clock, Plus, MapPin } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { HelpRequest, Profile } from "@/types/database";
import { isClanStaff } from "@/lib/clan-config";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import { CitySelect, CountrySelect } from "@/components/ui/LocationPickers";
import { normalizeCountryLabel } from "@/lib/geography";

interface HelpSegmentClientProps {
  currentUser: Profile | null;
  requests: HelpRequest[];
}

export function HelpSegmentClient({
  currentUser,
  requests,
}: HelpSegmentClientProps) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [category, setCategory] =
    useState<HelpRequest["category"]>("Business Support");
  const [title, setTitle] = useState("");
  const [story, setStory] = useState("");
  const [helpCountry, setHelpCountry] = useState(
    currentUser?.country && normalizeCountryLabel(currentUser.country) !== "Unspecified"
      ? normalizeCountryLabel(currentUser.country)
      : "Nigeria"
  );
  const [helpCity, setHelpCity] = useState(currentUser?.city || "");
  const [location, setLocation] = useState(
    [currentUser?.city, currentUser?.country].filter(Boolean).join(", ")
  );
  const [statusFilter, setStatusFilter] = useState<"all" | "helped" | "queued" | "pending">("all");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const helpedTotal = requests.filter((r) => r.status === "helped").length;
  const queuedTotal = requests.filter((r) => r.status === "queued").length;
  const filteredRequests =
    statusFilter === "all"
      ? requests
      : requests.filter((r) => r.status === statusFilter);

  async function handleSubmitHelp(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    setSubmitting(true);
    setError(null);
    const supabase = createClient();

    const { error: err } = await supabase.from("help_requests").insert({
      user_id: currentUser.id,
      category,
      title: title.trim(),
      story: story.trim(),
      location: location.trim() || null,
      status: "pending",
      is_public: true,
    });

    setSubmitting(false);
    if (err) {
      setError(err.message);
      return;
    }

    setTitle("");
    setStory("");
    setShowForm(false);
    setNotice({
      tone: "success",
      message: "Your request has been submitted for Moderator verification.",
    });
    router.refresh();
  }

  async function updateHelpStatus(
    id: string,
    status: "queued" | "helped" | "declined"
  ) {
    if (busyId) return;
    setBusyId(id);
    setNotice(null);
    try {
      const supabase = createClient();
      const { error: upErr } = await supabase
        .from("help_requests")
        .update({
          status,
          helped_at: status === "helped" ? new Date().toISOString() : null,
        })
        .eq("id", id);
      if (upErr) {
        setNotice({ tone: "error", message: upErr.message });
        return;
      }
      setNotice({
        tone: "success",
        message:
          status === "helped"
            ? "Marked as Helped & Fulfilled."
            : `Request updated to ${status}.`,
      });
      router.refresh();
    } catch (err) {
      setNotice({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not update request.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="trc-sheet trc-texture-adire trc-fade-in rounded-2xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <HeartHandshake className="h-3.5 w-3.5" /> Clan Welfare &amp; Outreach List
          </div>
          <h1 className="trc-editorial-title mt-1 font-display text-2xl font-bold text-[var(--trc-ink)] sm:text-3xl">
            Community Help Segment
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-[var(--trc-ink-muted)]">
            In The Remnant Clan, nobody stands alone. Registered members in genuine need can submit a request to join the transparent Clan Support List reviewed by Mumcy Imisi, Chief Moderators &amp; Gifters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center divide-x divide-[var(--trc-border)] rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)]">
            <div className="px-4 py-2 text-center">
              <div className="font-display text-lg font-bold text-[var(--trc-mint)] tabular-nums">{helpedTotal}</div>
              <div className="trc-eyebrow">Fulfilled</div>
            </div>
            <div className="px-4 py-2 text-center">
              <div className="font-display text-lg font-bold text-[var(--trc-blue)] tabular-nums">{queuedTotal}</div>
              <div className="trc-eyebrow">In queue</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!currentUser) {
                setRegModalOpen(true);
                return;
              }
              setShowForm(!showForm);
            }}
            className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-3 text-xs cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Request Help</span>
          </button>
        </div>
      </section>

      {showForm && (
        <form
          onSubmit={handleSubmitHelp}
          className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4 border-[var(--trc-blue)]/35"
        >
          <h2 className="font-display text-sm font-bold text-[var(--trc-ink)]">
            Submit a Clan Help Request
          </h2>
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as HelpRequest["category"])
              }
              className="trc-field"
            >
              <option value="Business Support">Business Support</option>
              <option value="Education / Fees">Education / Fees</option>
              <option value="Medical">Medical</option>
              <option value="Food & Welfare">Food &amp; Welfare</option>
              <option value="Emergency Rent">Emergency Rent</option>
              <option value="Other">Other</option>
            </select>
            <CountrySelect
              value={helpCountry}
              onChange={(nextCountry) => {
                setHelpCountry(nextCountry);
                setHelpCity("");
                setLocation(nextCountry);
              }}
              className="trc-field"
              ariaLabel="Help Request Country"
            />
            <CitySelect
              country={helpCountry}
              value={helpCity}
              onChange={(nextCity) => {
                setHelpCity(nextCity);
                setLocation([nextCity, helpCountry].filter(Boolean).join(", "));
              }}
              placeholder="City / State (Optional)"
              className="trc-field"
              ariaLabel="Help Request City or State"
            />
          </div>
          <input
            type="text"
            required
            minLength={4}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Brief Summary of Need (e.g. Small Tailoring Machine Support)"
            className="trc-field w-full"
          />
          <textarea
            rows={3}
            required
            minLength={10}
            value={story}
            onChange={(e) => setStory(e.target.value)}
            placeholder="Share clear, honest context so moderators can verify and queue your request..."
            className="trc-field w-full"
          />
          <button
            type="submit"
            disabled={submitting}
            className="trc-btn-primary rounded-xl px-5 py-2.5 text-xs cursor-pointer"
          >
            {submitting ? "Submitting..." : "Add to Clan Help Queue"}
          </button>
        </form>
      )}

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="trc-chip-row">
          {(
            [
              { id: "all", label: `All (${requests.length})` },
              { id: "queued", label: `In Queue (${queuedTotal})` },
              { id: "helped", label: `Fulfilled ✓ (${helpedTotal})` },
              {
                id: "pending",
                label: `Pending (${requests.filter((r) => r.status === "pending").length})`,
              },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                statusFilter === f.id
                  ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                  : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {notice && <StatusBanner tone={notice.tone} message={notice.message} />}

      {/* Structured Support List */}
      <section className="trc-sheet rounded-2xl p-5 sm:p-6">
        {filteredRequests.length === 0 ? (
          <EmptyState
            variant="inline"
            eyebrow="Community Help"
            title="No requests in this filter"
            description="Switch filters to view queued or fulfilled outreach requests, or submit a new request."
          />
        ) : (
        <div className="trc-hairline-list">
        {filteredRequests.map((req, idx) => (
          <div
            key={req.id}
            className="trc-hairline-item flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-1"
          >
            <div className="space-y-1.5 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black text-[var(--trc-blue)] tabular-nums">
                  #{idx + 1}
                </span>
                <span className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--trc-ink-muted)]">
                  {req.category}
                </span>
                {req.status === "helped" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-[var(--trc-mint)]/40 px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--trc-mint)]">
                    <CheckCircle2 className="h-3 w-3" /> HELPED &amp; FULFILLED
                  </span>
                ) : req.status === "queued" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-blue)]/12 border border-[var(--trc-blue)]/35 px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--trc-blue)]">
                    <Clock className="h-3 w-3" /> QUEUED FOR OUTREACH
                  </span>
                ) : (
                  <span className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold text-[var(--trc-ink-muted)]">
                    Pending Moderator Verification
                  </span>
                )}
              </div>

              <h3 className="font-display text-base font-bold text-[var(--trc-ink)]">{req.title}</h3>
              <p className="text-xs text-[var(--trc-ink-muted)] leading-relaxed">{req.story}</p>

              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-[var(--trc-ink-muted)]">
                <span>
                  Requested by{" "}
                  <strong className="text-[var(--trc-blue)]">
                    @{req.requester?.username || "member"}
                  </strong>
                </span>
                {req.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3 text-[var(--trc-ink-muted)]" /> {req.location}
                  </span>
                )}
              </div>

              {req.admin_note && (
                <div className="mt-2 rounded-lg bg-[var(--trc-blue)]/8 border border-[var(--trc-blue)]/25 px-3 py-1.5 text-[11px] text-[var(--trc-ink)]">
                  <strong>Leadership Note:</strong> {req.admin_note}
                </div>
              )}
            </div>

            {isClanStaff(currentUser?.role) && req.status !== "helped" && (
              <div className="flex sm:flex-col gap-2 shrink-0">
                {req.status === "pending" && (
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => updateHelpStatus(req.id, "queued")}
                    className="trc-btn-quiet cursor-pointer disabled:opacity-50"
                  >
                    Approve to Queue
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={() => updateHelpStatus(req.id, "helped")}
                  className="trc-btn-primary cursor-pointer rounded-xl px-3.5 text-xs disabled:opacity-50"
                >
                  Mark Helped
                </button>
                {req.status !== "declined" && (
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => updateHelpStatus(req.id, "declined")}
                    className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                  >
                    Decline
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        </div>
        )}
      </section>

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason="join the Community Help Seeker List and submit a support request"
      />
    </div>
  );
}
