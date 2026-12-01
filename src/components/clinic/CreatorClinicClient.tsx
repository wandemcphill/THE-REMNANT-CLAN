"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Stethoscope,
  Radio,
  Sparkles,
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
import { isClanStaff } from "@/lib/clan-config";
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

const READINESS_QUESTIONS = [
  "Account owner is 18+ years old with real date of birth set",
  "Zero active Community Guideline strikes in the last 30 days",
  "At least 3 original TikTok videos posted in the past 7 days",
  "Clear front lighting & stable mobile/Wi-Fi data connection",
  "Ready to participate respectfully in TRC Community Box Games",
];

const STATUS_BADGE: Record<CoachingBookingStatus, string> = {
  pending: "border-amber-400/40 bg-amber-400/15 text-amber-200",
  reviewing: "border-sky-400/40 bg-sky-500/15 text-sky-200",
  scheduled: "border-emerald-400/45 bg-emerald-500/20 text-emerald-200",
  completed: "border-purple-400/45 bg-purple-500/20 text-purple-200",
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

  const [regModalOpen, setRegModalOpen] = useState(false);
  const [selectedService, setSelectedService] =
    useState<CoachingServiceType>("go_live_unlock");
  const [checks, setChecks] = useState<boolean[]>(() =>
    READINESS_QUESTIONS.map(() => false)
  );
  const [tiktokHandle, setTiktokHandle] = useState(
    currentUser?.tiktok_handle || (currentUser ? `@${currentUser.username}` : "")
  );
  const [followerCount, setFollowerCount] = useState("");
  const [preferredSchedule, setPreferredSchedule] = useState("");
  const [whatsappContact, setWhatsappContact] = useState("");
  const [challenge, setChallenge] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);

  // Staff Coaching Review Drafts
  const [slotDrafts, setSlotDrafts] = useState<Record<string, string>>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});

  // Staff 1-Tap LIVE NOW Push & WhatsApp Blast State
  const [alertSlot, setAlertSlot] = useState<LiveAlertSlot>("live_now");
  const [alertHeadline, setAlertHeadline] = useState(
    "MUMCY IMISI IS LIVE NOW ON TIKTOK — JOIN THE ARENA!"
  );
  const [alertBody, setAlertBody] = useState(
    "State & Church Box Battles + Flash Recharge Card Spin-the-Wheel starting right now on @mumcyimisiioluwa!"
  );
  const [blasting, setBlasting] = useState(false);
  const [blastMsg, setBlastMsg] = useState<string | null>(null);

  const readinessScore = Math.round(
    (checks.filter(Boolean).length / READINESS_QUESTIONS.length) * 100
  );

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
    setFormMsg(null);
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
        readiness_score: readinessScore,
        service_type: selectedService,
        preferred_schedule: preferredSchedule.trim() || null,
        whatsapp_or_contact: whatsappContact.trim(),
        current_challenge: challenge.trim(),
      })
      .select("reference_code")
      .single();

    setSubmitting(false);
    if (error) {
      setFormMsg(`Error: ${error.message}`);
      return;
    }

    setChallenge("");
    setFormMsg(
      `✓ Clinic Booking ${data.reference_code} submitted! Track Mumcy Imisi's review & session slot below.`
    );
    router.refresh();
  }

  async function updateBookingStaff(
    booking: CoachingBooking,
    nextStatus: CoachingBookingStatus
  ) {
    if (!currentUser) return;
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

    if (!error) {
      router.refresh();
    }
  }

  async function handleBlastLiveAlert(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || !alertHeadline.trim() || !alertBody.trim()) return;
    setBlasting(true);
    setBlastMsg(null);
    const supabase = createClient();

    const [{ error }] = await Promise.all([
      supabase.from("live_alerts").insert({
        sent_by: currentUser.id,
        show_slot: alertSlot,
        headline: alertHeadline.trim(),
        body: alertBody.trim(),
        target_url: "https://www.tiktok.com/@mumcyimisiioluwa/live",
      }),
      supabase
        .from("clan_settings")
        .update({ is_live_now: true, live_title: alertHeadline.trim() })
        .eq("id", "trc"),
    ]);

    setBlasting(false);
    if (error) {
      setBlastMsg(`Error: ${error.message}`);
      return;
    }
    setBlastMsg(
      `✓ Instant Web Push & Realtime Alert blasted to ${bellSubscriberCount.toLocaleString()}+ Show Bell subscribers!`
    );
    router.refresh();
  }

  const whatsappBlastHref = `https://wa.me/?text=${encodeURIComponent(
    `🔴 *${alertHeadline}*\n\n${alertBody}\n\n👉 Join TikTok LIVE: https://www.tiktok.com/@mumcyimisiioluwa/live\n👉 Vote & Enter Spin-the-Wheel on TRC HQ: ${
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"
    }/live`
  )}`;

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-amber-200">
              <Stethoscope className="h-3.5 w-3.5" /> Official TikTok Coach &amp; Creator Clinic
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white leading-tight">
              Unlock TikTok LIVE, Fix Account Growth &amp;{" "}
              <span className="trc-gold-text">Master Box Battles</span> with Mumcy Imisi
            </h1>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              Directly powered by <strong>@mumcyimisiioluwa</strong> (<em>OMO EMI · TikTok Coach · LIVE Mon–Sun 2PM &amp; 8PM</em>). Run your 30-second LIVE Readiness Check below and book a personalized clinic review or 1-on-1 session.
            </p>
          </div>

          <div
            className={`rounded-2xl border px-5 py-4 text-center ${
              readinessScore === 0
                ? "border-white/15 bg-white/5"
                : "border-emerald-400/35 bg-emerald-500/10"
            }`}
          >
            <div
              className={`text-3xl font-black tabular-nums ${
                readinessScore === 0 ? "text-zinc-300" : "text-emerald-300"
              }`}
            >
              {readinessScore}%
            </div>
            <div className="text-[11px] font-bold text-zinc-300">
              Your LIVE Readiness Score
            </div>
          </div>
        </div>
      </section>

      {/* Staff LIVE NOW Push & WhatsApp Alert Engine */}
      {staff && (
        <section className="rounded-3xl border-2 border-rose-500/45 bg-gradient-to-r from-rose-950/35 via-[#0b0b12] to-amber-950/25 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-rose-300">
                <BellRing className="h-3.5 w-3.5 animate-pulse" /> Staff Broadcast Engine
              </span>
              <h2 className="text-lg font-black text-white">
                1-Tap &ldquo;MUMCY IS LIVE NOW&rdquo; Push &amp; WhatsApp Show Bell ({bellSubscriberCount.toLocaleString()} Subscribed)
              </h2>
            </div>
            <a
              href={whatsappBlastHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-2 text-xs font-extrabold text-emerald-200 hover:bg-emerald-500/25"
            >
              <span>1-Click WhatsApp Channel / Group Alert</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <form onSubmit={handleBlastLiveAlert} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <select
              value={alertSlot}
              onChange={(e) => setAlertSlot(e.target.value as LiveAlertSlot)}
              className="md:col-span-3 rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs font-bold text-white"
            >
              <option value="live_now">🔴 LIVE Right Now</option>
              <option value="afternoon_2pm">☀️ 2:00 PM Show Bell</option>
              <option value="night_8pm">🌙 8:00 PM Arena Show</option>
              <option value="box_battle">⚔️ Box Battle Starting</option>
              <option value="flash_giveaway">🎁 Flash Recharge Drop</option>
            </select>
            <input
              type="text"
              required
              value={alertHeadline}
              onChange={(e) => setAlertHeadline(e.target.value)}
              placeholder="Alert headline..."
              className="md:col-span-4 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
            />
            <input
              type="text"
              required
              value={alertBody}
              onChange={(e) => setAlertBody(e.target.value)}
              placeholder="Short alert body..."
              className="md:col-span-3 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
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

          {blastMsg && (
            <p className="text-xs font-bold text-emerald-300">{blastMsg}</p>
          )}
        </section>
      )}

      {/* 5 Coaching Tracks */}
      <section className="space-y-3">
        <h2 className="text-base sm:text-lg font-black text-white">
          1. Select Your Coaching or Clinic Track
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {SERVICE_TRACKS.map((track) => {
            const active = selectedService === track.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => setSelectedService(track.id)}
                className={`text-left rounded-2xl p-4 border transition cursor-pointer flex flex-col justify-between ${
                  active
                    ? "border-amber-400 bg-amber-400/15 shadow-lg"
                    : "trc-card hover:border-amber-400/35"
                }`}
              >
                <div>
                  <span className="inline-block rounded-full border border-amber-400/35 bg-black/40 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                    {track.badge}
                  </span>
                  <h3 className="mt-2 text-xs sm:text-sm font-extrabold text-white">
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

      {/* Self-Check + Booking Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div>
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-300">
              Step 2 · Instant Diagnostic
            </span>
            <h2 className="text-lg font-black text-white">
              TikTok LIVE Readiness Checklist
            </h2>
          </div>

          <div className="space-y-2.5">
            {READINESS_QUESTIONS.map((q, idx) => (
              <label
                key={q}
                className="flex items-start gap-3 rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-zinc-200 cursor-pointer hover:border-amber-400/35"
              >
                <input
                  type="checkbox"
                  checked={checks[idx]}
                  onChange={(e) => {
                    const next = [...checks];
                    next[idx] = e.target.checked;
                    setChecks(next);
                  }}
                  className="mt-0.5 accent-amber-400"
                />
                <span>{q}</span>
              </label>
            ))}
          </div>

          <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-xs text-amber-100">
            <div className="font-extrabold text-amber-300 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4" /> Readiness Verdict: {readinessScore}%
            </div>
            <p className="mt-1 text-[11px] text-zinc-300">
              {readinessScore >= 80
                ? "Strong baseline! You are ready for LIVE Studio & Guest Box onboarding."
                : "No problem — Mumcy Imisi's clinic will walk you through fixing the unchecked items safely."}
            </p>
          </div>
        </section>

        <section className="lg:col-span-7 trc-card-glow rounded-3xl p-5 sm:p-6">
          <div className="mb-4">
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-300">
              Step 3 · Submit Your @Handle
            </span>
            <h2 className="text-lg font-black text-white">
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
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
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
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm text-white"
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
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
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
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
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
                className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full trc-gold-btn inline-flex items-center justify-center gap-2 rounded-xl py-3 text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-60"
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

            {formMsg && (
              <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-200">
                {formMsg}
              </div>
            )}
          </form>
        </section>
      </div>

      {/* Member's Own Bookings */}
      {currentUser && (
        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <Calendar className="h-4 w-4 text-amber-300" /> My Clinic Bookings ({myBookings.length})
            </h2>
            <span className="text-[11px] text-zinc-400">
              Private between you &amp; TRC Coaching Staff
            </span>
          </div>

          {myBookings.length === 0 ? (
            <p className="text-xs text-zinc-400">
              You haven&apos;t submitted a coaching or LIVE unlock booking yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myBookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-2xl border border-white/10 bg-black/45 p-4 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-amber-300">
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
                  <div className="font-extrabold text-white text-sm">
                    {SERVICE_TRACKS.find((t) => t.id === b.service_type)?.title} ·{" "}
                    {b.tiktok_handle}
                  </div>
                  <p className="text-zinc-300">{b.current_challenge}</p>
                  {b.scheduled_slot && (
                    <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-emerald-200 font-bold">
                      📅 Session Slot: {b.scheduled_slot}
                    </div>
                  )}
                  {b.coach_feedback && (
                    <div className="rounded-xl border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-amber-100">
                      <span className="font-bold text-amber-300">Coach Note: </span>
                      {b.coach_feedback}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Staff Clinic Operations Queue */}
      {staff && (
        <section className="trc-card-glow rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Award className="h-3.5 w-3.5" /> Coaching Staff Desk
              </span>
              <h2 className="text-lg font-black text-white">
                Creator Clinic Queue ({staffQueue.length})
              </h2>
            </div>
          </div>

          <div className="space-y-3">
            {staffQueue.map((b) => (
              <div
                key={b.id}
                className="rounded-2xl border border-white/10 bg-black/50 p-4 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-amber-300">
                      {b.reference_code}
                    </span>{" "}
                    · <strong className="text-white">{b.tiktok_handle}</strong>{" "}
                    <span className="text-zinc-400">
                      ({b.follower_count.toLocaleString()} followers · Readiness{" "}
                      {b.readiness_score}%)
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

                <div className="text-zinc-300">
                  <strong className="text-amber-200">
                    {SERVICE_TRACKS.find((t) => t.id === b.service_type)?.title}:
                  </strong>{" "}
                  {b.current_challenge}
                </div>
                <div className="text-[11px] text-zinc-400">
                  Contact: <strong className="text-white">{b.whatsapp_or_contact}</strong>{" "}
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
                    className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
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
                    className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => updateBookingStaff(b, "reviewing")}
                    className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-sky-200 cursor-pointer"
                  >
                    Mark Reviewing
                  </button>
                  <button
                    type="button"
                    onClick={() => updateBookingStaff(b, "scheduled")}
                    className="rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-200 cursor-pointer"
                  >
                    Schedule Session ✓
                  </button>
                  <button
                    type="button"
                    onClick={() => updateBookingStaff(b, "completed")}
                    className="rounded-lg border border-purple-400/45 bg-purple-500/20 px-3 py-1.5 text-[11px] font-bold text-purple-200 cursor-pointer"
                  >
                    Complete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent LIVE Show Bell History */}
      {recentAlerts.length > 0 && (
        <section className="trc-card rounded-2xl p-5 space-y-2.5">
          <div className="text-xs font-black uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> Recent Show Bell Broadcasts
          </div>
          {recentAlerts.map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs"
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
