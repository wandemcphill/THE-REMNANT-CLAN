"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, CheckCircle2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";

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
  const [tiktokHandle, setTiktokHandle] = useState(
    currentUser?.tiktok_handle || (currentUser ? `@${currentUser.username}` : "")
  );
  const [memberCount, setMemberCount] = useState("2500");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (requestType === "subscriber" && currentUser?.is_subscriber) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-300">
        <CheckCircle2 className="h-4 w-4" /> Verified Subscriber
      </span>
    );
  }

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    setSubmitting(true);
    setErr(null);
    const supabase = createClient();

    const { error } = await supabase.from("verification_requests").insert({
      user_id: currentUser.id,
      request_type: requestType,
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
        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-400/25 transition cursor-pointer"
      >
        <ShieldCheck className="h-4 w-4" />
        <span>{buttonLabel}</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="trc-card-glow relative w-full max-w-md rounded-2xl p-6">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-zinc-400 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>

            {done ? (
              <div className="text-center py-4 space-y-2">
                <CheckCircle2 className="h-9 w-9 text-emerald-400 mx-auto" />
                <h3 className="text-base font-extrabold text-white">
                  Verification Sent to Leadership!
                </h3>
                <p className="text-xs text-zinc-300">
                  Mumcy Imisi or a Chief Moderator will verify your TikTok handle and unlock your status &amp; TRC Seal shortly.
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
                <h3 className="text-base font-extrabold text-white">
                  {requestType === "subscriber"
                    ? "Verify Your Mumcy Imisi TikTok Subscription"
                    : "Apply as Official TRC Affiliate Box Host"}
                </h3>
                <p className="text-xs text-zinc-400">
                  {requestType === "subscriber"
                    ? "Enter the exact TikTok @username you subscribed to Mumcy Imisi with so Chief Moderators can confirm you."
                    : "Share your TikTok host handle, community size (number), and the box games you run."}
                </p>

                {err && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                    {err}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Your TikTok @Handle *
                  </label>
                  <input
                    type="text"
                    required
                    value={tiktokHandle}
                    onChange={(e) => setTiktokHandle(e.target.value)}
                    placeholder="@yourtiktok"
                    className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                  />
                </div>

                {requestType === "affiliate" && (
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Community Member Count (Number Only) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={memberCount}
                      onChange={(e) => setMemberCount(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {requestType === "subscriber"
                      ? "Optional Note"
                      : "What Box Games & Weekly Schedule Do You Host?"}
                  </label>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={
                      requestType === "subscriber"
                        ? "e.g. Subscribed for 3 months!"
                        : "e.g. Football & Trivia Boxes Tue/Fri 8PM WAT"
                    }
                    className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full trc-gold-btn rounded-xl py-2.5 text-xs cursor-pointer"
                >
                  {submitting ? "Submitting..." : "Submit for Verification"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
