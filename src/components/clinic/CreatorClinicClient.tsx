"use client";

import { useEffect, useState } from "react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { useRouter } from "next/navigation";
import {
  Stethoscope,
  Radio,
  CheckCircle2,
  ShieldCheck,
  Calendar,
  Send,
  BellRing,
  ExternalLink,
  Award,
  Swords,
  Lock,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  CoachingBooking,
  CoachingBookingStatus,
  CoachingServiceType,
  LiveAlert,
  LiveAlertSlot,
  Profile,
} from "@/types/database";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";

const SERVICE_TRACKS: {
  id: CoachingServiceType;
  title: string;
  badge: string;
  desc: string;
}[] = [
  {
    id: "go_live_unlock",
    title: "GO LIVE Readiness & Unlock",
    badge: "Most Popular",
    desc: "Step-by-step account preparation to unlock TikTok LIVE, Multi-Guest Boxes, and clean streaming eligibility.",
  },
  {
    id: "box_host_training",
    title: "Box Battle Host Mastery",
    badge: "Host Track",
    desc: "Learn how Mumcy Imisi runs high-energy State, Church (C&S, CAC, CCC), Akewi & Quiz Box Battles.",
  },
  {
    id: "account_audit",
    title: "1-on-1 TikTok Account Audit",
    badge: "Growth",
    desc: "Deep review of your profile, hooks, retention, posting cadence, and why videos stall below 200–500 views.",
  },
  {
    id: "one_on_one_coaching",
    title: "Private Creator Mentorship",
    badge: "VIP Session",
    desc: "Direct strategy call with Mumcy Imisi covering audience building, gifting culture, and monetization.",
  },
  {
    id: "live_ban_appeal_guide",
    title: "LIVE Safety & Restriction Clinic",
    badge: "Account Health",
    desc: "Prevent sudden LIVE suspensions, fix unoriginal/community strikes, and structure proper appeals.",
  },
];

const STATUS_BADGE: Record<CoachingBookingStatus, string> = {
  pending: "border-amber-400/40 bg-amber-400/15 text-amber-200",
  reviewing: "border-sky-400/40 bg-sky-500/15 text-sky-200",
  scheduled: "border-emerald-400/45 bg-emerald-500/20 text-emerald-200",
  completed: "border-[var(--trc-blue)]/45 bg-[var(--trc-blue-soft)] text-[var(--trc-blue)]",
  declined: "border-rose-400/40 bg-rose-500/15 text-rose-200",
};

interface CreatorClinicClientProps {
  currentUser: Profile | null;
  myBookings: CoachingBooking[];
  staffQueue: CoachingBooking[];
  recentAlerts: LiveAlert[];
  bellSubscriberCount: number;
}

export function CreatorClinicClient({
  currentUser,
  myBookings,
  staffQueue,
  recentAlerts,
  bellSubscriberCount,
}: CreatorClinicClientProps) {
  const router = useRouter();
  const staff = isClanStaff(currentUser?.role);
  /** Push blast API is admin-only; hide the form from ordinary moderators. */
  const canBlastLive = isClanAdmin(currentUser?.role);

  const [regModalOpen, setRegModalOpen] = useState(false);
  const [selectedService, setSelectedService] =
    useState<CoachingServiceType>("go_live_unlock");
  const [tiktokHandle, setTiktokHandle] = useState("");
  const [followerCount, setFollowerCount] = useState("");
  const [preferredSchedule, setPreferredSchedule] = useState("");
  const [whatsappContact, setWhatsappContact] = useState("");
  const [challenge, setChallenge] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formNotice, setFormNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  // Staff Coaching Review Drafts
  const [slotDrafts, setSlotDrafts] = useState<Record<string, string>>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [staffBusyId, setStaffBusyId] = useState<string | null>(null);
  const [staffNotice, setStaffNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [origin, setOrigin] = useState("https://theremnantclan.com");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  // Staff 1-Tap LIVE NOW Push & WhatsApp Blast State
  const [alertSlot, setAlertSlot] = useState<LiveAlertSlot>("live_now");
  const [alertHeadline, setAlertHeadline] = useState(
    "MUMCY IMISI IS LIVE NOW ON TIKTOK — JOIN THE ARENA!"
  );
  const [alertBody, setAlertBody] = useState(
    "State & Church Box Battles + Flash Recharge Card Spin-the-Wheel starting right now on @mumcyimisiioluwa!"
  );
  const [blasting, setBlasting] = useState(false);
  const [blastNotice, setBlastNotice] = useState<{
    tone: "success" | "error" | "warning";
    message: string;
  } | null>(null);

  async function submitBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      setRegModalOpen(true);
      return;
    }
    if (!tiktokHandle.trim() || !whatsappContact.trim() || !challenge.trim()) {
      return;
    }

    setSubmitting(true);
    setFormNotice(null);
    const supabase = createClient();
    const cleanHandle = tiktokHandle.trim().startsWith("@")
      ? tiktokHandle.trim()
      : `@${tiktokHandle.trim()}`;

    const { data, error } = await supabase
      .from("coaching_bookings")
      .insert({
        user_id: currentUser.id,
        tiktok_handle: cleanHandle,
        follower_count: Math.max(0, parseInt(followerCount, 10) || 0),
        readiness_score: 0,
        service_type: selectedService,
        preferred_schedule: preferredSchedule.trim() || null,
        whatsapp_or_contact: whatsappContact.trim(),
        current_challenge: challenge.trim(),
      })
      .select("reference_code")
      .single();

    setSubmitting(false);
    if (error) {
      setFormNotice({ tone: "error", message: error.message });
      return;
    }

    setChallenge("");
    setFormNotice({
      tone: "success",
      message: `Clinic Booking ${data.reference_code} submitted! Track Mumcy Imisi's review & session slot below.`,
    });
    router.refresh();
  }

  async function updateBookingStaff(
    booking: CoachingBooking,
    nextStatus: CoachingBookingStatus
  ) {
    if (!currentUser || staffBusyId) return;
    setStaffBusyId(booking.id);
    setStaffNotice(null);
    try {
      const supabase = createClient();
      const slot =
        slotDrafts[booking.id] !== undefined
          ? slotDrafts[booking.id]
          : booking.scheduled_slot;
      const note =
        feedbackDrafts[booking.id] !== undefined
          ? feedbackDrafts[booking.id]
          : booking.coach_feedback;

      const { error } = await supabase
        .from("coaching_bookings")
        .update({
          status: nextStatus,
          scheduled_slot: slot?.trim() || null,
          coach_feedback: note?.trim() || null,
          reviewed_by: currentUser.id,
        })
        .eq("id", booking.id);

      if (error) {
        setStaffNotice({ tone: "error", message: error.message });
        return;
      }
      setStaffNotice({
        tone: "success",
        message: `Updated ${booking.reference_code} to ${nextStatus}.`,
      });
      router.refresh();
    } catch (err) {
      setStaffNotice({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not update booking.",
      });
    } finally {
      setStaffBusyId(null);
    }
  }

  async function handleBlastLiveAlert(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || !alertHeadline.trim() || !alertBody.trim()) return;
    setBlasting(true);
    setBlastNotice(null);

    try {
      const response = await fetch("/api/automation/go-live-blast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          headline: alertHeadline.trim(),
          message: alertBody.trim(),
          liveUrl: "https://www.tiktok.com/@mumcyimisiioluwa/live",
          showSlot: alertSlot,
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        queued?: boolean;
        blocked?: boolean;
        error?: string;
        fanout?: { considered?: number; pending?: number; reason?: string };
      };
      if (!response.ok || !data.ok) {
        setBlastNotice({
          tone: data.blocked ? "warning" : "error",
          message: data.blocked
            ? `Broadcast paused: ${data.error || data.fanout?.reason || "delivery disabled in settings"}`
            : data.error || "Unable to send LIVE broadcast",
        });
        return;
      }
      const pending = data.fanout?.pending ?? 0;
      const considered = data.fanout?.considered ?? bellSubscriberCount;
      setBlastNotice({
        tone: "success",
        message: `LIVE alert posted & queued for ${pending.toLocaleString()} deliverable recipients (${considered.toLocaleString()} audience matches).`,
      });
      router.refresh();
    } catch (err) {
      setBlastNotice({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Network error sending LIVE broadcast",
      });
    } finally {
      setBlasting(false);
    }
  }

  const whatsappBlastHref = `https://wa.me/?text=${encodeURIComponent(
    `*${alertHeadline}*\n\n${alertBody}\n\nJoin TikTok LIVE: https://www.tiktok.com/@mumcyimisiioluwa/live\nVote & Enter Spin-the-Wheel on TRC HQ: ${origin}/live`
  )}`;

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <div className="trc-eyebrow inline-flex items-center gap-1.5">
              <Stethoscope className="h-3.5 w-3.5" /> Official TikTok Coach &amp; Creator Clinic
            </div>
            <h1 className="font-display text-2xl font-bold leading-tight text-white sm:text-3xl">
              Unlock TikTok LIVE, Fix Account Growth &amp;{" "}
              <span className="trc-gold-text">Master Box Battles</span> with Mumcy Imisi
            </h1>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Book a time with the clinic. The form starts empty. A confirmed time and a follow-up note appear after staff reply.
            </p>
          </div>
        </div>
      </section>

      {/* Staff LIVE NOW Push & WhatsApp Alert Engine */}
      {canBlastLive && (
        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="trc-eyebrow inline-flex items-center gap-1.5">
                <BellRing className="h-3.5 w-3.5 animate-pulse" /> Staff Broadcast Engine
              </span>
              <h2 className="font-display text-lg font-bold text-white">
                1-Tap &ldquo;MUMCY IS LIVE NOW&rdquo; Push &amp; WhatsApp Show Bell ({bellSubscriberCount.toLocaleString()} Subscribed)
              </h2>
            </div>
            <a
              href={whatsappBlastHref}
              target="_blank"
              rel="noopener noreferrer"
              className="trc-btn-quiet"
            >
              <span>1-Click WhatsApp Channel / Group Alert</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <form onSubmit={handleBlastLiveAlert} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <select
              value={alertSlot}
              onChange={(e) => setAlertSlot(e.target.value as LiveAlertSlot)}
              className="trc-field md:col-span-3"
            >
              <option value="live_now">LIVE Right Now</option>
              <option value="afternoon_2pm">2:00 PM Show Bell</option>
              <option value="night_8pm">8:00 PM Arena Show</option>
              <option value="box_battle">Box Battle Starting</option>
              <option value="flash_giveaway">Flash Recharge Drop</option>
            </select>
            <input
              type="text"
              required
              value={alertHeadline}
              onChange={(e) => setAlertHeadline(e.target.value)}
              placeholder="Alert headline..."
              className="trc-field md:col-span-4"
            />
            <input
              type="text"
              required
              value={alertBody}
              onChange={(e) => setAlertBody(e.target.value)}
              placeholder="Short alert body..."
              className="trc-field md:col-span-3"
            />
            <button
              type="submit"
              disabled={blasting}
              className="md:col-span-2 trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-xs cursor-pointer"
            >
              <Radio className="h-4 w-4" />
              <span>{blasting ? "Sending..." : "Blast Push"}</span>
            </button>
          </form>

          {blastNotice && (
            <StatusBanner tone={blastNotice.tone} message={blastNotice.message} />
          )}
        </section>
      )}

      {/* 5 Coaching Tracks */}
      <section className="trc-card trc-fade-in rounded-3xl p-5 sm:p-6">
        <h2 className="mb-3 font-display text-base font-bold text-white sm:text-lg">
          1. Select Your Coaching or Clinic Track
        </h2>
        <div>
          {SERVICE_TRACKS.map((track) => {
            const active = selectedService === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => setSelectedService(track.id)}
                className={`trc-row w-full text-left cursor-pointer ${
                  active ? "border-amber-400" : ""
                }`}
              >
                <div>
                  <p className="trc-eyebrow">{track.badge}</p>
                  <h3 className="mt-2 font-display text-sm font-bold text-white">
                    {track.title}
                  </h3>
                  <p className="mt-1 text-[11px] text-zinc-400 leading-relaxed">
                    {track.desc}
                  </p>
                </div>
                <div className="mt-3 text-[11px] font-bold text-amber-300">
                  {active ? "Selected ✓" : "Choose Track →"}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6">
        <section className="trc-card rounded-3xl p-5 sm:p-6" data-clinic-booking="empty">
          <div className="mb-4">
            <span className="trc-eyebrow">
              Step 2 · Submit Your @Handle
            </span>
            <h2 className="font-display text-lg font-bold text-white">
              Book Your Coaching / LIVE Clinic Slot
            </h2>
          </div>

          <form onSubmit={submitBooking} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Your TikTok @Handle *
                </label>
                <input
                  type="text"
                  required
                  value={tiktokHandle}
                  onChange={(e) => setTiktokHandle(e.target.value)}
                  placeholder="@yourtiktok"
                  className="trc-field w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Current TikTok Followers *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={followerCount}
                  onChange={(e) => setFollowerCount(e.target.value)}
                  placeholder="How many followers you have now"
                  className="trc-field w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  WhatsApp or Contact Handle *
                </label>
                <input
                  type="text"
                  required
                  value={whatsappContact}
                  onChange={(e) => setWhatsappContact(e.target.value)}
                  placeholder="+234 80... or @telegram"
                  className="trc-field w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Preferred Time Window
                </label>
                <input
                  type="text"
                  value={preferredSchedule}
                  onChange={(e) => setPreferredSchedule(e.target.value)}
                  placeholder="e.g. Weekdays 6PM WAT"
                  className="trc-field w-full"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                What Goal or Account Challenge Should Mumcy Imisi Help You Solve? *
              </label>
              <textarea
                rows={3}
                required
                value={challenge}
                onChange={(e) => setChallenge(e.target.value)}
                placeholder="Describe your follower count, LIVE button status, or Box Battle hosting goal..."
                className="trc-field w-full"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full trc-btn-primary inline-flex items-center justify-center gap-2 rounded-xl py-3 text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-60"
            >
              {!currentUser && <Lock className="h-4 w-4" />}
              <Send className="h-4 w-4" />
              <span>
                {submitting
                  ? "Submitting Clinic Request..."
                  : currentUser
                  ? "Submit Coaching & LIVE Clinic Booking"
                  : "Register Free to Submit Clinic Booking"}
              </span>
            </button>

            {formNotice && (
              <StatusBanner tone={formNotice.tone} message={formNotice.message} />
            )}
          </form>
          <div className="mt-4 space-y-2" data-clinic-followup="booking">
            <p className="rounded-xl border border-[var(--trc-mint)]/35 bg-emerald-500/10 px-3 py-2 text-sm text-[var(--trc-ink)]">
              Confirmed time:{" "}
              {myBookings.find((booking) => booking.scheduled_slot)?.scheduled_slot ||
                "Not confirmed yet"}
            </p>
            <p className="rounded-xl border border-[var(--trc-blue)]/30 bg-[var(--trc-blue)]/8 px-3 py-2 text-sm text-[var(--trc-ink)]">
              Follow-up note:{" "}
              {myBookings.find((booking) => booking.coach_feedback)?.coach_feedback ||
                "No follow-up note yet"}
            </p>
          </div>
        </section>
      </div>

      {/* Member's Own Bookings */}
      {currentUser && (
        <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[var(--trc-ink)] sm:text-lg flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[var(--trc-blue)]" /> My Clinic Bookings ({myBookings.length})
            </h2>
            <span className="text-[11px] text-[var(--trc-ink-muted)]">
              Private between you &amp; TRC Coaching Staff
            </span>
          </div>

          {myBookings.length === 0 ? (
            <EmptyState
              variant="inline"
              title="No bookings yet"
              description="You haven't submitted a coaching or LIVE unlock booking yet."
            />
          ) : (
            <div className="trc-hairline-list">
              {myBookings.map((b) => (
                <div
                  key={b.id}
                  className="trc-hairline-item space-y-2.5 px-1 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[var(--trc-blue)]">
                      {b.reference_code}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        STATUS_BADGE[b.status]
                      }`}
                    >
                      {b.status}
                    </span>
                  </div>
                  <div className="font-extrabold text-[var(--trc-ink)] text-sm">
                    {SERVICE_TRACKS.find((t) => t.id === b.service_type)?.title} ·{" "}
                    {b.tiktok_handle}
                  </div>
                  <p className="text-[var(--trc-ink-muted)]">{b.current_challenge}</p>
                  <div className="rounded-xl border border-[var(--trc-mint)]/35 bg-emerald-500/10 px-3 py-2 text-sm text-[var(--trc-ink)]">
                    Confirmed time: {b.scheduled_slot || "Not confirmed yet"}
                  </div>
                  <div className="rounded-xl border border-[var(--trc-blue)]/30 bg-[var(--trc-blue)]/8 px-3 py-2 text-sm text-[var(--trc-ink)]">
                    Follow-up note: {b.coach_feedback || "No follow-up note yet"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Staff Clinic Operations Queue */}
      {staff && (
        <section className="trc-sheet trc-texture-vault rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="trc-eyebrow flex items-center gap-1.5">
                <Award className="h-3.5 w-3.5" /> Coaching Staff Desk
              </span>
              <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">
                Creator Clinic Queue ({staffQueue.length})
              </h2>
            </div>
          </div>

          {staffNotice && (
            <StatusBanner tone={staffNotice.tone} message={staffNotice.message} />
          )}

          <div className="trc-hairline-list">
            {staffQueue.map((b) => (
              <div
                key={b.id}
                className="trc-hairline-item space-y-3 px-1 py-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-[var(--trc-blue)]">
                      {b.reference_code}
                    </span>{" "}
                    · <strong className="text-[var(--trc-ink)]">{b.tiktok_handle}</strong>{" "}
                    <span className="text-[var(--trc-ink-muted)]">
                      ({b.follower_count.toLocaleString()} followers)
                    </span>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      STATUS_BADGE[b.status]
                    }`}
                  >
                    {b.status}
                  </span>
                </div>

                <div className="text-[var(--trc-ink-muted)]">
                  <strong className="text-[var(--trc-blue)]">
                    {SERVICE_TRACKS.find((t) => t.id === b.service_type)?.title}:
                  </strong>{" "}
                  {b.current_challenge}
                </div>
                <div className="text-[11px] text-[var(--trc-ink-muted)]">
                  Contact: <strong className="text-[var(--trc-ink)]">{b.whatsapp_or_contact}</strong>{" "}
                  {b.preferred_schedule && `· Preferred: ${b.preferred_schedule}`}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    defaultValue={b.scheduled_slot || ""}
                    onChange={(e) =>
                      setSlotDrafts((prev) => ({ ...prev, [b.id]: e.target.value }))
                    }
                    placeholder="Assign session time / Zoom / TikTok practice link..."
                    className="trc-field"
                  />
                  <input
                    type="text"
                    defaultValue={b.coach_feedback || ""}
                    onChange={(e) =>
                      setFeedbackDrafts((prev) => ({
                        ...prev,
                        [b.id]: e.target.value,
                      }))
                    }
                    placeholder="Coach feedback / action steps for creator..."
                    className="trc-field"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={staffBusyId === b.id}
                    onClick={() => updateBookingStaff(b, "reviewing")}
                    className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-sky-200 cursor-pointer disabled:opacity-50"
                  >
                    Mark Reviewing
                  </button>
                  <button
                    type="button"
                    disabled={staffBusyId === b.id}
                    onClick={() => updateBookingStaff(b, "scheduled")}
                    className="rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-200 cursor-pointer disabled:opacity-50"
                  >
                    Schedule Session
                  </button>
                  <button
                    type="button"
                    disabled={staffBusyId === b.id}
                    onClick={() => updateBookingStaff(b, "completed")}
                    className="rounded-lg border border-[var(--trc-blue)]/45 bg-[var(--trc-blue-soft)] px-3 py-1.5 text-[11px] font-bold text-[var(--trc-blue)] cursor-pointer disabled:opacity-50"
                  >
                    Complete
                  </button>
                  <button
                    type="button"
                    disabled={staffBusyId === b.id}
                    onClick={() => updateBookingStaff(b, "declined")}
                    className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-bold text-rose-200 cursor-pointer disabled:opacity-50"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent LIVE Show Bell History */}
      {recentAlerts.length > 0 && (
        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="trc-eyebrow flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> Recent Show Bell Broadcasts
          </div>
          {recentAlerts.map((a) => (
            <div
              key={a.id}
              className="trc-row flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <span className="font-extrabold text-white">{a.headline}</span>
                <span className="text-zinc-400 ml-2">{a.body}</span>
              </div>
              <span className="text-[11px] text-zinc-500">
                {new Date(a.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </section>
      )}

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason="book a personalized TikTok Coach & LIVE Readiness Clinic session with Mumcy Imisi"
      />
    </div>
  );
}
