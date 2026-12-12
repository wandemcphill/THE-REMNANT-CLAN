"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, ShieldCheck, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";
import {
  DEFAULT_HOST_FORMATS,
  TIKTOK_LIVE_FORMATS,
  type TikTokFormatId,
} from "@/lib/tiktok-formats";

export function VerificationRequestTrigger({
  currentUser,
  requestType,
  buttonLabel,
}: {
  currentUser: Profile | null;
  requestType: "subscriber" | "affiliate" | "gifter" | "partner";
  buttonLabel: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [communityName, setCommunityName] = useState(
    currentUser ? `${currentUser.display_name} Arena` : ""
  );
  const [tiktokHandle, setTiktokHandle] = useState(
    currentUser?.tiktok_handle || (currentUser ? `@${currentUser.username}` : "")
  );
  const [memberCount, setMemberCount] = useState("2500");
  const [selectedFormats, setSelectedFormats] =
    useState<TikTokFormatId[]>(DEFAULT_HOST_FORMATS);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (requestType === "subscriber" && currentUser?.is_subscriber) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-300">
        <CheckCircle2 className="h-4 w-4" /> Verified Subscriber
      </span>
    );
  }

  function toggleFormat(fid: TikTokFormatId) {
    setSelectedFormats((prev) =>
      prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid]
    );
  }

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if (requestType === "affiliate" && selectedFormats.length === 0) {
      setErr("Select at least one TikTok Box Game or Growth format to host.");
      return;
    }

    setSubmitting(true);
    setErr(null);
    const supabase = createClient();

    const { error } = await supabase.from("verification_requests").insert({
      user_id: currentUser.id,
      request_type: requestType,
      community_name:
        requestType === "affiliate" ? communityName.trim() || null : null,
      subscribed_formats:
        requestType === "affiliate"
          ? selectedFormats
          : ["rep_box_battles", "follow_for_follow"],
      tiktok_handle: tiktokHandle.trim() || `@${currentUser.username}`,
      community_member_count:
        requestType === "affiliate"
          ? Math.max(0, parseInt(memberCount, 10) || 0)
          : null,
      note: note.trim() || null,
    });

    setSubmitting(false);
    if (error) {
      setErr(error.message);
      return;
    }
    setDone(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (!currentUser) {
            router.push("/auth");
            return;
          }
          setOpen(true);
        }}
        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-400/20 transition cursor-pointer"
      >
        <ShieldCheck className="h-4 w-4" />
        <span>{buttonLabel}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="trc-verify-modal-title"
            className="trc-card-glow relative w-full max-w-xl rounded-2xl p-6 my-8 max-h-[90dvh] overflow-y-auto"
          >
            <button
              type="button"
              aria-label="Close verification dialog"
              onClick={() => setOpen(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-elevated)] hover:text-[var(--trc-ink)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            {done ? (
              <div className="text-center py-4 space-y-2">
                <CheckCircle2 className="h-9 w-9 text-[var(--trc-mint)] mx-auto" />
                <h3 id="trc-verify-modal-title" className="text-base font-extrabold text-[var(--trc-ink)]">
                  {requestType === "affiliate"
                    ? "Affiliate Hub Application Submitted!"
                    : "Verification Sent to Leadership!"}
                </h3>
                <p className="text-xs text-[var(--trc-ink-soft)] leading-relaxed">
                  {requestType === "affiliate"
                    ? "Once Mumcy Imisi or a Chief Moderator approves your application, your dedicated Affiliate Landing Page, shareable URL, TikTok sync, and subscribed game tools will activate automatically."
                    : "Mumcy Imisi or a Chief Moderator will verify your TikTok handle and unlock your status & TRC Seal shortly."}
                </p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="mt-3 trc-gold-btn rounded-xl px-5 py-2 text-xs cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={submitRequest} className="space-y-3.5">
                <h3 id="trc-verify-modal-title" className="text-base font-extrabold text-[var(--trc-ink)]">
                  {requestType === "subscriber"
                    ? "Verify Your Mumcy Imisi TikTok Subscription"
                    : "Apply as Official TRC Affiliate Host"}
                </h3>
                <p className="text-xs text-[var(--trc-ink-muted)] leading-relaxed">
                  {requestType === "subscriber"
                    ? "Enter the exact TikTok @username you subscribed to Mumcy Imisi with so Chief Moderators can confirm you."
                    : "Get your own dedicated Landing Hub on TRC with a shareable URL, internal Box Games & voting, Follow-for-Follow train, Top Gifters, Moderators, and Community Directory."}
                </p>

                {err && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300">
                    {err}
                  </div>
                )}

                {requestType === "affiliate" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[var(--trc-ink-muted)] mb-1">
                        Your Community / Arena Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={communityName}
                        onChange={(e) => setCommunityName(e.target.value)}
                        placeholder="e.g. Royal Vibes Box Arena"
                        className="trc-field"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--trc-ink-muted)] mb-1">
                        Estimated Community Size *
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={memberCount}
                        onChange={(e) => setMemberCount(e.target.value)}
                        className="trc-field"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] text-[var(--trc-ink-muted)] mb-1">
                    Your TikTok @Handle (Auto-Syncs Followers &amp; Likes) *
                  </label>
                  <input
                    type="text"
                    required
                    value={tiktokHandle}
                    onChange={(e) => setTiktokHandle(e.target.value)}
                    placeholder="@yourtiktok"
                    className="trc-field"
                  />
                </div>

                {requestType === "affiliate" && (
                  <div className="space-y-2 pt-1">
                    <label className="block text-[11px] font-bold text-[var(--trc-blue)]">
                      Subscribe to the TikTok Box Games &amp; Formats You Host *
                    </label>
                    <p className="text-[11px] text-[var(--trc-ink-muted)]">
                      Each format you subscribe to automatically unlocks its
                      interactive tools on your Affiliate Landing Page.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                      {TIKTOK_LIVE_FORMATS.map((fmt) => {
                        const checked = selectedFormats.includes(fmt.id);
                        return (
                          <button
                            key={fmt.id}
                            type="button"
                            onClick={() => toggleFormat(fmt.id)}
                            className={`text-left transition cursor-pointer ${
                              checked
                                ? "rounded-xl border border-[var(--trc-blue)] bg-[var(--trc-blue-soft)] p-2.5"
                                : "trc-card rounded-xl p-2.5 hover:border-[var(--trc-blue)]/40"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-[var(--trc-ink)]">
                                {fmt.shortLabel}
                              </span>
                              <span
                                className={`h-4 w-4 rounded flex items-center justify-center border ${
                                  checked
                                    ? "border-[var(--trc-blue)] bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                                    : "border-[var(--trc-border-strong)]"
                                }`}
                              >
                                {checked && <Check className="h-3 w-3" />}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-[var(--trc-ink-muted)] line-clamp-2">
                              {fmt.tagline}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] text-[var(--trc-ink-muted)] mb-1">
                    {requestType === "subscriber"
                      ? "Optional Note"
                      : "Weekly Show Schedule & Bio"}
                  </label>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={
                      requestType === "subscriber"
                        ? "e.g. Subscribed for 3 months!"
                        : "e.g. Pop the Balloon & Follow Train every Tue/Fri 9PM UK / WAT"
                    }
                    className="trc-field"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full trc-gold-btn rounded-xl py-2.5 text-xs cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? "Submitting..."
                    : requestType === "affiliate"
                    ? "Submit Affiliate Hub Application"
                    : "Submit for Verification"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
