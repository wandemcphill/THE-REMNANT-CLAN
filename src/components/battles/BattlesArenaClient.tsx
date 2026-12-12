"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Swords,
  Plus,
  CheckCircle2,
  Vote,
  Upload,
  Trophy,
  Calendar,
  X,
  Sparkles,
  Share2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia } from "@/lib/upload-media";
import type { BoxApplication, BoxCategory, BoxEvent, Profile } from "@/types/database";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import { formatWat, isFillerMedia } from "@/lib/presentation";
import { entryIntroMode } from "@/lib/box-games/rules";
import {
  BattleFlyerModal,
  type BattleFlyerPreset,
} from "@/components/battles/BattleFlyerModal";
import { BattleNightKit } from "@/components/battles/BattleNightKit";
import { GiftPickerModal } from "@/components/gifts/GiftPickerModal";
import { CreateChallengeModal } from "@/components/challenges/CreateChallengeModal";
import { PlayerProfileDrawer } from "@/components/profile/PlayerProfileDrawer";
import { ReactionBar } from "@/components/stickers/ReactionBar";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";

type OperatorSponsor = {
  id: string;
  company_name: string;
  slug: string;
  role: string;
};

interface BattlesArenaClientProps {
  currentUser: Profile | null;
  categories: BoxCategory[];
  events: BoxEvent[];
  myAppliedEventIds: string[];
  myVotesByEvent: Record<string, string>;
  operatorSponsors?: OperatorSponsor[];
  affiliateScope?: {
    affiliateId: string;
    communityName: string;
    canManage: boolean;
  };
}

export function BattlesArenaClient({
  currentUser,
  categories,
  events,
  myAppliedEventIds: initialApplied,
  myVotesByEvent: initialVotes,
  operatorSponsors = [],
  affiliateScope,
}: BattlesArenaClientProps) {
  const router = useRouter();
  // Roster actions (applicants, publish, winners): staff, and affiliate or sponsor operators.
  const canManageArena = affiliateScope
    ? affiliateScope.canManage
    : isClanStaff(currentUser?.role) || operatorSponsors.length > 0;
  // Scheduling and the Box Game builder (PRD 6.3): Mumcy Imisi and Chief Moderators on the main
  // platform, affiliate staff for their own community, and company sponsor operators for their
  // sponsor host. Moderators manage rosters only. The database enforces the same rule.
  const canSchedule = affiliateScope
    ? affiliateScope.canManage
    : isClanAdmin(currentUser?.role) || operatorSponsors.length > 0;
  // Deciding a Box Game (open voting, crown a champion) is narrower than roster work: Mumcy Imisi and
  // Chief Moderators on clan-hosted events, affiliate staff on their own community, and sponsor operators
  // on their own sponsor's events. Moderators are not included. Migration 20261263 enforces the same rule.
  function canDecideEvent(ev: BoxEvent): boolean {
    if (affiliateScope) return affiliateScope.canManage;
    if (isClanAdmin(currentUser?.role)) return true;
    return (
      ev.host_page_type === "sponsor" &&
      operatorSponsors.some((s) => s.id === ev.host_page_id)
    );
  }
  const [selectedCatSlug, setSelectedCatSlug] = useState<string>("all");
  const [applyingEvent, setApplyingEvent] = useState<BoxEvent | null>(null);
  const [flyerPreset, setFlyerPreset] = useState<BattleFlyerPreset | null>(null);
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);
  const [giftTarget, setGiftTarget] = useState<{ userId: string; name: string } | null>(null);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [appliedIds, setAppliedIds] = useState<string[]>(initialApplied);
  const [votesByEvent, setVotesByEvent] = useState<Record<string, string>>(initialVotes);

  // Application Form State
  const [fullName, setFullName] = useState(currentUser?.display_name || "");
  const [tiktokHandle, setTiktokHandle] = useState(
    currentUser?.tiktok_handle || (currentUser ? `@${currentUser.username}` : "")
  );
  const [representingGroup, setRepresentingGroup] = useState("");
  const [customGroup, setCustomGroup] = useState("");
  const [qaAnswers, setQaAnswers] = useState<string[]>(["", "", "", ""]);
  const [pitchNote, setPitchNote] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState<string | null>(null);
  const [mediaVerificationId, setMediaVerificationId] = useState<string | null>(
    null
  );
  const [mediaDurationSeconds, setMediaDurationSeconds] = useState<number | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [submittingApp, setSubmittingApp] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Admin: Add New Custom Box Category or Schedule Battle
  const [showAdminCreator, setShowAdminCreator] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatSubtitle, setNewCatSubtitle] = useState("");
  const [newCatDesc, setNewCatDesc] = useState("");
  const [newCatGroupLabel, setNewCatGroupLabel] = useState("Group / Team");
  const [newCatOptionsCsv, setNewCatOptionsCsv] = useState("");

  const [newEvCatId, setNewEvCatId] = useState(categories[0]?.id || "");
  const [newEvTitle, setNewEvTitle] = useState("");
  const [newEvDesc, setNewEvDesc] = useState("");
  const [newEvPrize, setNewEvPrize] = useState("₦100,000 Cash Prize");
  const [newEvSponsor, setNewEvSponsor] = useState("");
  const [newEvDate, setNewEvDate] = useState("");
  const [previousEventId, setPreviousEventId] = useState("");
  const [votingClose, setVotingClose] = useState("");
  const [newEvBannerUrl, setNewEvBannerUrl] = useState<string | null>(null);
  const [uploadingEvBanner, setUploadingEvBanner] = useState(false);
  const [hostMode, setHostMode] = useState<"main" | "sponsor">(
    !isClanAdmin(currentUser?.role) && operatorSponsors.length > 0
      ? "sponsor"
      : "main"
  );
  const [hostSponsorId, setHostSponsorId] = useState(operatorSponsors[0]?.id || "");

  async function handleEventBannerUpload(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingEvBanner(true);
    try {
      const uploaded = await uploadClanMedia(file, "battle");
      setNewEvBannerUrl(uploaded.url);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Banner upload failed");
    } finally {
      setUploadingEvBanner(false);
      e.target.value = "";
    }
  }

  const activeOnlyEvents = events.filter((e) => e.status !== "completed");
  const completedChampions = events.filter((e) => e.status === "completed");

  const filteredEvents =
    selectedCatSlug === "all"
      ? activeOnlyEvents
      : activeOnlyEvents.filter((e) => e.category?.slug === selectedCatSlug);
  const featuredEvent =
    filteredEvents.find((event) => event.status === "live") ||
    filteredEvents.find(
      (event) => event.status === "open" || event.status === "voting"
    ) ||
    filteredEvents[0] ||
    null;

  async function openEventVoting(eventId: string) {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_box_open_voting", {
      p_event_id: eventId,
      p_voting_closes_at: votingClose ? new Date(votingClose).toISOString() : null,
    });
    setFeedback(error ? error.message : "Voting is open.");
    if (!error) router.refresh();
  }

  async function crownEventChampion(ev: BoxEvent, app: BoxApplication) {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_box_crown_winner", {
      p_application_id: app.id,
    });
    setFeedback(error ? error.message : `${app.tiktok_handle} is the champion of ${ev.title}.`);
    if (!error) router.refresh();
  }

  async function handleMediaUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      const res = await uploadClanMedia(file, "battle");
      setMediaUrl(res.url);
      setMediaType(res.mediaType ?? null);
      setMediaDurationSeconds(res.durationSeconds);
      setMediaVerificationId(res.verificationId ?? null);
      if (res.mediaType === "video" && !res.verificationId) {
        throw new Error(
          "Battle video was uploaded but not verified by the server. Please try again."
        );
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingMedia(false);
    }
  }

  async function submitApplication(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if (!applyingEvent) return;

    setSubmittingApp(true);
    setFeedback(null);
    const supabase = createClient();

    const finalGroup =
      representingGroup === "__custom__" ? customGroup.trim() : representingGroup;

    const categoryQuestions =
      applyingEvent.category?.application_questions &&
      applyingEvent.category.application_questions.length > 0
        ? applyingEvent.category.application_questions
        : [
            `What do you love most about representing ${finalGroup || "your team"}?`,
            "What are the best hangout spots or must-visit places there?",
            "What will first-time visitors enjoy most?",
            "What makes your entry special for tonight's Box Battle?",
          ];

    const qaPayload = categoryQuestions
      .map((question, idx) => ({
        question,
        answer: (qaAnswers[idx] || "").trim(),
      }))
      .filter((item) => item.answer.length > 0);

    const introMode = entryIntroMode({
      mediaUrl,
      mediaType,
      verificationId: mediaVerificationId,
    });
    const isVideo = introMode === "video";
    if (isVideo && !mediaVerificationId) {
      setSubmittingApp(false);
      setFeedback(
        "Video introduction must be server-verified before submission. Re-upload your video."
      );
      return;
    }
    const { error } = await supabase.rpc("trc_box_submit_entry", {
      p_event_id: applyingEvent.id,
      p_payload: {
        full_name: fullName.trim() || currentUser.display_name,
        tiktok_handle: tiktokHandle.trim() || `@${currentUser.username}`,
        representing_group: finalGroup || null,
        qa_responses: qaPayload,
        pitch_note: pitchNote.trim() || null,
        intro_mode: introMode,
        intro_text: pitchNote.trim() || null,
        intro_photo_url: isVideo ? null : mediaUrl || null,
        intro_video_url: isVideo ? mediaUrl : null,
        intro_video_duration_seconds: isVideo ? mediaDurationSeconds : null,
        intro_thumbnail_url: null,
        media_verification_id: isVideo ? mediaVerificationId : null,
      },
    });

    setSubmittingApp(false);
    if (error) {
      setFeedback(error.message);
      return;
    }

    setAppliedIds((prev) => [...prev, applyingEvent.id]);
    setApplyingEvent(null);
    setPitchNote("");
    setMediaUrl("");
    setMediaType(null);
    setMediaDurationSeconds(null);
    setMediaVerificationId(null);
    router.refresh();
  }

  async function castBattleVote(eventId: string, applicationId: string) {
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if (votesByEvent[eventId] && votesByEvent[eventId] !== applicationId) return;

    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_box_cast_vote", {
      p_event_id: eventId,
      p_application_id: applicationId,
    });
    if (error) {
      setFeedback(error.message);
      return;
    }
    setVotesByEvent((prev) => ({ ...prev, [eventId]: applicationId }));
    void data;
    router.refresh();
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const supabase = createClient();
    const slug = newCatName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const options = newCatOptionsCsv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const { error } = await supabase.from("box_categories").insert({
      slug: `${slug}-${Date.now().toString(36).slice(-3)}`,
      name: newCatName.trim(),
      subtitle: newCatSubtitle.trim() || "Official TRC Box Battle Format",
      description: newCatDesc.trim() || "Community Box Battle hosted by Mumcy Imisi.",
      group_label: newCatGroupLabel.trim() || "Representing",
      preset_options: options,
    });

    if (error) {
      setFeedback(`Could not save the Box Battle format: ${error.message}`);
      return;
    }
    setNewCatName("");
    setNewCatSubtitle("");
    setNewCatDesc("");
    setNewCatOptionsCsv("");
    setFeedback("Box Battle format saved.");
    router.refresh();
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!newEvTitle.trim() || !newEvCatId || !currentUser) return;
    const supabase = createClient();
    const startsAt = newEvDate
      ? new Date(newEvDate).toISOString()
      : new Date(Date.now() + 86400000).toISOString();

    const hostPageType = affiliateScope
      ? "affiliate"
      : hostMode === "sponsor"
        ? "sponsor"
        : "main";
    const hostPageId = affiliateScope
      ? affiliateScope.affiliateId
      : hostMode === "sponsor"
        ? hostSponsorId
        : currentUser.id;
    if (hostPageType === "sponsor" && !hostPageId) {
      setFeedback("Select a company sponsor host before creating the event.");
      return;
    }
    const { data: created, error: rpcError } = await supabase.rpc(
      "trc_box_create_hosted_event",
      {
        p_payload: {
          title: newEvTitle.trim(),
          category_id: newEvCatId,
          description:
            newEvDesc.trim() ||
            (affiliateScope
              ? `Apply now to secure your box slot on ${affiliateScope.communityName}!`
              : hostPageType === "sponsor"
                ? "Apply now to secure your box slot on this sponsor-hosted Box Game!"
                : "Apply now to secure your box slot on Mumcy Imisi LIVE!"),
          starts_at: startsAt,
          status: "open",
          host_page_type: hostPageType,
          host_page_id: hostPageId,
          affiliate_id: affiliateScope?.affiliateId ?? null,
          winner_rule: "votes",
          previous_event_id: previousEventId || null,
        },
      }
    );
    if (rpcError) {
      setFeedback(rpcError.message);
      return;
    }

    // Banner / prize / sponsor_name are non-auth fields — patch after authorised create
    if (!rpcError && created?.event_id) {
      if (newEvBannerUrl || newEvPrize.trim() || newEvSponsor.trim()) {
        const { error: presentError } = await supabase.rpc("trc_box_update_event_presentation", {
          p_event_id: created.event_id,
          p_payload: {
            banner_url: newEvBannerUrl,
            prize_pool: newEvPrize.trim() || null,
            sponsor_name: affiliateScope ? null : newEvSponsor.trim() || null,
          },
        });
        if (presentError) setFeedback(presentError.message);
      }
      setNewEvTitle("");
      setNewEvDesc("");
      setNewEvSponsor("");
      setNewEvBannerUrl(null);
      setPreviousEventId("");
      setShowAdminCreator(false);
      router.refresh();
    }
  }

  async function updateApplicantStatus(
    appId: string,
    status: "approved" | "finalist" | "winner" | "rejected"
  ) {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_box_set_entry_status", {
      p_application_id: appId,
      p_status: status,
    });
    setFeedback(error ? error.message : "Entry updated.");
    if (!error) router.refresh();
  }

  async function publishAllEventProfiles(eventId: string) {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_box_publish_event_entries", {
      p_event_id: eventId,
    });
    setFeedback(error ? error.message : "Approved entries are published.");
    if (!error) router.refresh();
  }

  return (
    <div className="space-y-7">
      <section className="trc-sheet trc-texture-studio flex flex-wrap items-center justify-between gap-4 rounded-2xl p-6 sm:p-8">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Swords className="h-3.5 w-3.5" />{" "}
            {affiliateScope ? "Affiliate box games" : "Box games"}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            {affiliateScope
              ? `${affiliateScope.communityName} — Box Games & voting`
              : "Box Games Arena"}
          </h1>
          <p className="mt-1.5 text-xs text-zinc-300 sm:text-sm">
            {affiliateScope
              ? `Apply to compete in ${affiliateScope.communityName}'s upcoming Box Games, read contestant Q&A spotlights, and cast live votes. Multiplayer Arena matchmaking is on /arena.`
              : "Apply for State, Church (C&S, CAC, CCC & more), Country, Most Beautiful, Most Handsome, Football, Akewi & Bible Quiz Box Games — or vote for finalists. Fair-play multiplayer Arena is separate on /arena."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Link
              href="/arena"
              className="text-xs font-semibold text-amber-300 underline-offset-2 hover:underline"
            >
              Open Live Arena matchmaking →
            </Link>
            {currentUser ? (
              <button
                type="button"
                onClick={() => setChallengeOpen(true)}
                className="trc-btn-quiet inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-bold cursor-pointer"
              >
                <Swords className="h-3.5 w-3.5 text-amber-300" /> Challenge Player
              </button>
            ) : null}
          </div>
        </div>

        {canSchedule ? (
          <button
            type="button"
            onClick={() => setShowAdminCreator(!showAdminCreator)}
            className="trc-gold-btn inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs"
          >
            <Plus className="h-4 w-4" />
            <span>
              {affiliateScope ? "Host affiliate Box Game" : "Add Box Game / format"}
            </span>
          </button>
        ) : null}
      </section>

      {feedback ? (
        <StatusBanner
          tone={
            /could not|failed|error|denied|not authorised|authorised/i.test(feedback)
              ? "error"
              : "success"
          }
          message={feedback}
        />
      ) : null}

      <ReactionBar
        matchId={events[0]?.id || "trc-box-battles-live"}
        viewerUserId={currentUser?.id}
        initialMuted={Boolean(
          (currentUser?.privacy_settings as { mute_reactions?: boolean } | null)
            ?.mute_reactions,
        )}
        onOpenGiftModal={
          (events[0]?.applications ?? []).some(
            (a) =>
              (a.beneficiary_profile_id || a.user_id) &&
              (a.beneficiary_profile_id || a.user_id) !== currentUser?.id,
          )
            ? () => {
                const first = (events[0]?.applications ?? []).find(
                  (a) =>
                    (a.beneficiary_profile_id || a.user_id) &&
                    (a.beneficiary_profile_id || a.user_id) !== currentUser?.id,
                );
                const targetId = first?.beneficiary_profile_id || first?.user_id;
                if (first && targetId) {
                  setGiftTarget({
                    userId: targetId,
                    name: first.tiktok_handle || "Contestant",
                  });
                }
              }
            : undefined
        }
      />

      <BattleNightKit
        isRegistered={Boolean(currentUser)}
        title={events[0]?.title || "Tonight’s battle"}
        whenIso={events[0]?.starts_at || null}
        flyerUrl={
          events[0]?.banner_url && !isFillerMedia(events[0].banner_url)
            ? events[0].banner_url
            : null
        }
        voteTotal={(events[0]?.applications || []).reduce(
          (sum, application) => sum + (application.votes_count || 0),
          0
        )}
      />

      {/* Dynamic Box Battle & Category Builder */}
      {showAdminCreator && canSchedule && (
        <section className="trc-card rounded-3xl p-4 sm:p-5 space-y-3">
          {!affiliateScope && isClanAdmin(currentUser?.role) && (
            <details>
              <summary className="trc-btn-quiet w-full cursor-pointer list-none justify-between [&::-webkit-details-marker]:hidden">
                <span>Create a box category</span>
                <Plus className="h-4 w-4 text-amber-300" />
              </summary>
            <form
              onSubmit={handleCreateCategory}
              className="mt-4 space-y-4"
            >
              <div className="trc-eyebrow inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" /> Create Brand-New Box Battle Category
              </div>
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Category Name (e.g. Cooking / Chef Box Battle, Debate Box...)"
                className="trc-field"
              />
              <input
                type="text"
                value={newCatSubtitle}
                onChange={(e) => setNewCatSubtitle(e.target.value)}
                placeholder="Short Tagline"
                className="trc-field"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newCatGroupLabel}
                  onChange={(e) => setNewCatGroupLabel(e.target.value)}
                  placeholder="Dropdown Label (e.g. Campus / Team)"
                  className="trc-field"
                />
                <input
                  type="text"
                  value={newCatOptionsCsv}
                  onChange={(e) => setNewCatOptionsCsv(e.target.value)}
                  placeholder="Options comma-separated (Option A, B, C)"
                  className="trc-field"
                />
              </div>
              <textarea
                rows={2}
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="Category description..."
                className="trc-field"
              />
              <button
                type="submit"
                className="trc-gold-btn rounded-xl px-4 py-2 text-xs cursor-pointer"
              >
                Save New Box Format
              </button>
            </form>
            </details>
          )}

            <details>
              <summary className="trc-btn-quiet w-full cursor-pointer list-none justify-between [&::-webkit-details-marker]:hidden">
                <span>Schedule a box battle</span>
                <Plus className="h-4 w-4 text-amber-300" />
              </summary>
          <form
            onSubmit={handleCreateEvent}
            className="mt-4 space-y-4"
          >
            <div className="trc-eyebrow">
              Schedule Upcoming Box Battle Event
            </div>
            <select
              value={newEvCatId}
              onChange={(e) => setNewEvCatId(e.target.value)}
              className="trc-field"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={newEvTitle}
              onChange={(e) => setNewEvTitle(e.target.value)}
              placeholder="Battle Event Title (e.g. Friday State Knockout)"
              className="trc-field"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={newEvPrize}
                onChange={(e) => setNewEvPrize(e.target.value)}
                placeholder="Prize Pool (e.g. ₦100,000)"
                className="trc-field"
              />
              <input
                type="datetime-local"
                value={newEvDate}
                onChange={(e) => setNewEvDate(e.target.value)}
                className="trc-field"
              />
            </div>
            <select
              value={previousEventId}
              onChange={(e) => setPreviousEventId(e.target.value)}
              className="trc-field"
            >
              <option value="">Not a follow-on round</option>
              {completedChampions.map((event) => (
                <option key={event.id} value={event.id}>
                  Next round after {event.title}
                </option>
              ))}
            </select>
            {!affiliateScope && operatorSponsors.length > 0 ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={hostMode}
                  onChange={(e) =>
                    setHostMode(e.target.value === "sponsor" ? "sponsor" : "main")
                  }
                  className="trc-field"
                  disabled={!isClanAdmin(currentUser?.role)}
                >
                  {isClanAdmin(currentUser?.role) ? (
                    <option value="main">Host as main platform</option>
                  ) : null}
                  <option value="sponsor">Host as company sponsor</option>
                </select>
                {hostMode === "sponsor" ? (
                  <select
                    value={hostSponsorId}
                    onChange={(e) => setHostSponsorId(e.target.value)}
                    className="trc-field"
                  >
                    {operatorSponsors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.company_name}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            ) : null}
            {!affiliateScope && hostMode !== "sponsor" ? (
              <input
                type="text"
                value={newEvSponsor}
                onChange={(e) => setNewEvSponsor(e.target.value)}
                placeholder="Optional Sponsor Name"
                className="trc-field"
              />
            ) : null}
            <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-amber-400/40 bg-black/45 hover:border-amber-400 px-3 py-2 text-xs text-amber-200 cursor-pointer transition">
              <Upload className="h-3.5 w-3.5" />
              <span>
                {uploadingEvBanner
                  ? "Uploading Event Banner File..."
                  : newEvBannerUrl
                  ? "✓ Event Banner Image Uploaded — Tap to Replace"
                  : "Upload Event Banner Image File (Optional)"}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleEventBannerUpload}
                className="hidden"
              />
            </label>
            <textarea
              rows={2}
              value={newEvDesc}
              onChange={(e) => setNewEvDesc(e.target.value)}
              placeholder="Rules & event details..."
              className="trc-field"
            />
            <button
              type="submit"
              className="trc-gold-btn rounded-xl px-4 py-2 text-xs cursor-pointer"
            >
              Publish Battle Event
            </button>
          </form>
            </details>
        </section>
      )}

      {/* All Box Categories Filter Pills */}
      <section className="max-w-full overflow-x-clip">
        <div className="flex max-w-full flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedCatSlug("all")}
            className={`rounded-full px-4 py-2 text-xs font-bold border transition cursor-pointer ${
              selectedCatSlug === "all"
                ? "bg-amber-400 text-black border-amber-400"
                : "trc-btn-quiet !rounded-full !min-h-0 !px-4 !py-2"
            }`}
          >
            All Box Battles ({activeOnlyEvents.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCatSlug(cat.slug)}
              className={`rounded-full px-4 py-2 text-xs font-bold border transition cursor-pointer ${
                selectedCatSlug === cat.slug
                  ? "bg-[var(--trc-flame)] text-white border-[var(--trc-flame)]"
                  : "trc-btn-quiet !rounded-full !min-h-0 !px-4 !py-2"
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </section>

      {/* Scheduled & Live Box Events */}
      <section className="space-y-4 trc-fade-in">
        {filteredEvents.length === 0 ? (
          <EmptyState
            eyebrow="Box Games"
            title={
              selectedCatSlug === "all"
                ? "No open Box Games right now"
                : "No open Box Games in this category"
            }
            description="When hosts schedule a Box Game, apply and vote from this list. Affiliates run their own community Box Games from affiliate hubs."
            actionLabel={
              selectedCatSlug === "all" ? "Open LIVE companion" : "Show all categories"
            }
            onAction={
              selectedCatSlug !== "all"
                ? () => setSelectedCatSlug("all")
                : undefined
            }
            actionHref={selectedCatSlug === "all" ? "/live" : undefined}
          />
        ) : (
          (() => {
            const cards = filteredEvents.map((ev) => {
          const hasApplied = appliedIds.includes(ev.id);
          const apps = ev.applications || [];
          const approvedApps = apps.filter((a) =>
            ["approved", "finalist", "winner"].includes(a.status)
          );
          const myVotedApp = votesByEvent[ev.id];

          return {
            prominent: ev.id === featuredEvent?.id,
            node: (
            <div
              key={ev.id}
              className={
                ev.id === featuredEvent?.id
                  ? "trc-sheet trc-texture-studio rounded-2xl overflow-hidden flex flex-col justify-between border-[var(--trc-flame)]/45"
                  : "trc-sheet rounded-2xl overflow-hidden flex flex-col justify-between"
              }
            >
              <div>
                {ev.banner_url && !isFillerMedia(ev.banner_url) && (
                  <div className="h-40 relative bg-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ev.banner_url}
                      alt={ev.title}
                      className="h-full w-full object-cover opacity-80"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#101016] to-transparent" />
                    <div className="absolute left-4 top-3 flex items-center gap-2">
                      <span className="rounded-full bg-black/80 border border-amber-400/40 px-3 py-1 text-[10px] font-bold text-amber-300">
                        {ev.category?.name}
                      </span>
                      {ev.sponsor_name && (
                        <span className="text-sm font-semibold text-amber-100">
                          Sponsored by {ev.sponsor_name}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="p-5">
                  {!ev.banner_url && (
                    <div className="flex items-center justify-between mb-2">
                      <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                        {ev.category?.name}
                      </span>
                      {ev.sponsor_name && (
                        <span className="text-[10px] font-bold text-amber-300">
                          Sponsored by {ev.sponsor_name}
                        </span>
                      )}
                    </div>
                  )}

                  <h3 className="text-lg font-display font-bold text-white">{ev.title}</h3>
                  <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">
                    {ev.description}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-[var(--trc-ink-muted)]">
                    {ev.prize_pool && (
                      <span className="inline-flex items-center gap-1 font-bold text-[var(--trc-flame)]">
                        <Trophy className="h-3.5 w-3.5" /> {ev.prize_pool}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[var(--trc-ink-muted)]" />
                      {formatWat(ev.starts_at)}
                    </span>
                    <span>· {apps.length} Applied</span>
                    {canDecideEvent(ev) && ev.status !== "voting" && ev.status !== "completed" ? (
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <input
                          type="datetime-local"
                          value={votingClose}
                          onChange={(e) => setVotingClose(e.target.value)}
                          className="trc-field !min-h-0 rounded-lg px-2 py-1 text-[10px]"
                        />
                        <button
                          type="button"
                          onClick={() => void openEventVoting(ev.id)}
                          className="rounded-lg border border-[var(--trc-flame)]/40 px-2 py-1 text-[10px] font-bold text-[var(--trc-flame)] cursor-pointer"
                        >
                          Open voting
                        </button>
                      </span>
                    ) : null}
                  </div>

                  {/* Contestant Voting & Staff Approval List */}
                  {approvedApps.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-[var(--trc-border)] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] font-bold text-[var(--trc-flame)] flex items-center gap-1.5">
                          <Vote className="h-3.5 w-3.5" /> Confirmed Contestants, Q&amp;A Profiles &amp; Live Votes
                        </div>
                        {canManageArena && (
                          <button
                            type="button"
                            onClick={() => publishAllEventProfiles(ev.id)}
                            className="rounded-lg border border-[var(--trc-mint)]/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--trc-mint)] hover:bg-emerald-500/25 cursor-pointer"
                          >
                            Publish All Profiles ✓
                          </button>
                        )}
                      </div>
                      <div className="trc-hairline-list">
                      {approvedApps.map((app) => (
                        <div
                          key={app.id}
                          className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-1 text-xs"
                        >
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setDrawerUserId(app.user_id)}
                              className="font-bold text-[var(--trc-ink)] hover:text-[var(--trc-flame)] cursor-pointer text-left"
                            >
                              {app.representing_group || app.tiktok_handle}
                            </button>
                            <span className="text-[var(--trc-ink-muted)] ml-1.5 text-[11px]">
                              {app.tiktok_handle}
                            </span>
                            {(app.is_published || canManageArena) && (
                              <Link
                                href={`/battles/contestant/${app.id}`}
                                className="ml-2 inline-flex items-center rounded-md bg-[var(--trc-flame)]/12 border border-[var(--trc-flame)]/35 px-2 py-0.5 text-[10px] font-extrabold text-[var(--trc-flame)] hover:bg-[var(--trc-flame)]/20"
                              >
                                Read Q&amp;A Profile →
                              </Link>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-[var(--trc-flame)] tabular-nums">
                              {app.votes_count} votes
                            </span>
                            <button
                              type="button"
                              disabled={Boolean(myVotedApp)}
                              onClick={() => castBattleVote(ev.id, app.id)}
                              className={`min-h-10 rounded-lg px-3 py-2 text-[11px] font-bold cursor-pointer ${
                                myVotedApp === app.id
                                  ? "border border-[var(--trc-mint)]/40 bg-emerald-500/20 text-[var(--trc-mint)]"
                                  : myVotedApp
                                    ? "bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
                                    : "bg-[var(--trc-flame)]/15 text-[var(--trc-flame)] hover:bg-[var(--trc-flame)]/25"
                              }`}
                            >
                              {myVotedApp === app.id ? "Voted ✓" : "Vote"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFlyerPreset({
                                  mode: "contestant",
                                  categoryName: ev.category?.name || "TRC Box Battle",
                                  eventTitle: ev.title,
                                  contestantHandle: app.tiktok_handle,
                                  representingGroup:
                                    app.representing_group || ev.category?.name,
                                  prizePool: ev.prize_pool,
                                  startsAt: ev.starts_at,
                                  referralUsername: currentUser?.username,
                                })
                              }
                              title="Generate 9:16 TikTok Story / WhatsApp Status Flyer"
                              className="text-sm font-semibold text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)] cursor-pointer"
                            >
                              Flyer
                            </button>
                            {canDecideEvent(ev) && (
                              <button
                                type="button"
                                onClick={() => crownEventChampion(ev, app)}
                                title="Crown Champion & Close Battle"
                                className="rounded-lg bg-rose-500/20 border border-rose-400/40 px-2 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                              >
                                Crown
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                      </div>
                    </div>
                  )}

                  {/* Staff Pending Applicant Quick-Review */}
                  {canManageArena &&
                    apps.some((a) => a.status === "pending") && (
                      <div className="mt-3 pt-3 border-t border-rose-500/20 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase text-rose-300">
                          Moderator Queue: Pending Applicants
                        </div>
                        {apps
                          .filter((a) => a.status === "pending")
                          .map((a) => (
                            <div
                              key={a.id}
                              className="flex items-center justify-between rounded-lg bg-rose-500/5 border border-rose-500/20 px-2.5 py-1.5 text-[11px]"
                            >
                              <span>
                                <strong>{a.tiktok_handle}</strong>{" "}
                                {a.representing_group && `(${a.representing_group})`}
                              </span>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => updateApplicantStatus(a.id, "finalist")}
                                  className="rounded bg-emerald-500/25 px-2 py-0.5 text-[10px] font-bold text-emerald-200 cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateApplicantStatus(a.id, "rejected")}
                                  className="rounded bg-white/10 px-2 py-0.5 text-[10px] text-zinc-300 cursor-pointer"
                                >
                                  Decline
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                </div>
              </div>

              <div className="p-4 pt-0 grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-8">
                  {hasApplied ? (
                    <div className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 py-2.5 text-xs font-bold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" /> Application Submitted
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          router.push("/auth");
                          return;
                        }
                        const opts = ev.category?.preset_options || [];
                        setRepresentingGroup(opts[0] || "");
                        setApplyingEvent(ev);
                      }}
                      className="w-full trc-gold-btn rounded-xl py-2.5 text-xs cursor-pointer"
                    >
                      Apply for This Box Battle
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setFlyerPreset({
                      mode: "event",
                      categoryName: ev.category?.name || "TRC Box Battle",
                      eventTitle: ev.title,
                      contestantHandle:
                        currentUser?.tiktok_handle ||
                        (currentUser ? `@${currentUser.username}` : "@mumcyimisiioluwa"),
                      representingGroup: ev.category?.name || "Official Arena",
                      prizePool: ev.prize_pool,
                      startsAt: ev.starts_at,
                      referralUsername: currentUser?.username,
                    })
                  }
                  className="sm:col-span-4 trc-btn-quiet cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>9:16 Flyer</span>
                </button>
              </div>
            </div>
            ),
          };
            });
            const featuredNode = cards.find((card) => card.prominent)?.node ?? null;
            const restNodes = cards
              .filter((card) => !card.prominent)
              .map((card) => card.node);
            return (
              <>
                {featuredNode}
                {restNodes.length > 0 ? (
                  <div className="trc-sheet rounded-2xl p-4 sm:p-5">
                    <h3 className="mb-3 text-sm font-display font-bold text-[var(--trc-ink)]">
                      More open battles
                    </h3>
                    {restNodes}
                  </div>
                ) : null}
              </>
            );
          })()
        )}
      </section>

      {/* Hall of Champions — Completed Box Battle Winners Archive */}
      {completedChampions.length > 0 && (
        <section className="trc-sheet rounded-2xl p-5 sm:p-6">
          <div className="mb-3 flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[var(--trc-flame)]" />
            <h2 className="text-lg font-display font-bold text-[var(--trc-ink)]">
              Hall of Champions — Past Box Battle Winners
            </h2>
          </div>
          <div className="trc-hairline-list">
            {completedChampions.map((champ) => (
              <div
                key={champ.id}
                className="trc-hairline-item flex items-center justify-between gap-4 px-1"
              >
                <div>
                  <span className="rounded-full bg-[var(--trc-flame)]/12 border border-[var(--trc-flame)]/35 px-2.5 py-0.5 text-[10px] font-bold text-[var(--trc-flame)]">
                    {champ.category?.name || "Championship"}
                  </span>
                  <h3 className="mt-2 text-sm font-display font-bold text-[var(--trc-ink)]">
                    {champ.title}
                  </h3>
                  <div className="mt-1 text-xs text-[var(--trc-mint)] font-bold">
                    Champion: {champ.winner_name || champ.winner_tiktok || "Crowned"}
                  </div>
                  {champ.prize_pool && (
                    <div className="text-[11px] text-[var(--trc-ink-muted)] mt-0.5">
                      Prize Awarded: {champ.prize_pool}
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <Trophy className="h-8 w-8 text-[var(--trc-flame)] opacity-85" />
                  <button
                    type="button"
                    onClick={() =>
                      setFlyerPreset({
                        mode: "champion",
                        categoryName: champ.category?.name || "TRC Championship",
                        eventTitle: champ.title,
                        contestantHandle:
                          champ.winner_tiktok || champ.winner_name || "@champion",
                        representingGroup: "Official TRC Champion",
                        prizePool: champ.prize_pool,
                        startsAt: champ.starts_at,
                        referralUsername: currentUser?.username,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/12 px-2.5 py-1 text-[10px] font-extrabold text-[var(--trc-flame)] hover:bg-[var(--trc-flame)]/20 cursor-pointer"
                  >
                    <Share2 className="h-3 w-3" /> Poster
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <BattleFlyerModal
        preset={flyerPreset}
        onClose={() => setFlyerPreset(null)}
      />

      {/* Apply Modal */}
      {applyingEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto">
          <form
            onSubmit={submitApplication}
            className="trc-card-glow relative w-full max-w-xl rounded-3xl p-6 sm:p-8 space-y-4 my-auto max-h-[92vh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setApplyingEvent(null)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-zinc-400 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>

            <div>
              <span className="trc-eyebrow">
                {applyingEvent.category?.name}
              </span>
              <h3 className="text-lg font-display font-bold text-white mt-0.5">
                Apply &amp; Create Contestant Spotlight: {applyingEvent.title}
              </h3>
            </div>

            {feedback && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {feedback}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Your Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="My name is..."
                  className="trc-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Your TikTok @Handle *
                </label>
                <input
                  type="text"
                  required
                  value={tiktokHandle}
                  onChange={(e) => setTiktokHandle(e.target.value)}
                  placeholder="@yourtiktokhandle"
                  className="trc-field"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                {applyingEvent.category?.group_label || "Representing"} *
              </label>
              {applyingEvent.category?.preset_options &&
              applyingEvent.category.preset_options.length > 0 ? (
                <select
                  value={representingGroup}
                  onChange={(e) => setRepresentingGroup(e.target.value)}
                  className="trc-field"
                >
                  {applyingEvent.category.preset_options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  <option value="__custom__">Other (Type Custom Below)</option>
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={representingGroup}
                  onChange={(e) => setRepresentingGroup(e.target.value)}
                  placeholder="Enter your state, church, team, or category..."
                  className="trc-field"
                />
              )}
              {representingGroup === "__custom__" && (
                <input
                  type="text"
                  required
                  value={customGroup}
                  onChange={(e) => setCustomGroup(e.target.value)}
                  placeholder="Specify your church, state, or group..."
                  className="trc-field mt-2"
                />
              )}
            </div>

            <div className="trc-card rounded-3xl p-5 space-y-4">
              <div className="trc-eyebrow">
                Contestant Spotlight Q&amp;A (Published Before Your Box Game!)
              </div>
              {(applyingEvent.category?.application_questions &&
              applyingEvent.category.application_questions.length > 0
                ? applyingEvent.category.application_questions
                : [
                    "What do you love most about the State / Church / Team you are representing?",
                    "What are the best hangout spots or must-visit places there?",
                    "What will first-time visitors enjoy most?",
                    "What makes your entry special for tonight's Box Battle?",
                  ]
              ).map((qText, idx) => (
                <div key={idx}>
                  <label className="block text-[11px] font-semibold text-zinc-200 mb-1">
                    {idx + 1}. {qText} *
                  </label>
                  <input
                    type="text"
                    required
                    value={qaAnswers[idx] || ""}
                    onChange={(e) => {
                      const next = [...qaAnswers];
                      next[idx] = e.target.value;
                      setQaAnswers(next);
                    }}
                    placeholder="Share something fun & memorable..."
                    className="trc-field"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Why Should You Enter the Box? (Short Pitch)
              </label>
              <textarea
                rows={2}
                value={pitchNote}
                onChange={(e) => setPitchNote(e.target.value)}
                placeholder="Tell Mumcy Imisi & the Moderators why you're bringing fire..."
                className="trc-field"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                {applyingEvent.category?.requires_media
                  ? "Portrait Photo or ≤2-Min Audition Clip *"
                  : "Optional Photo / Audition Clip"}
              </label>
              <div className="flex items-center gap-3">
                <label className="trc-btn-quiet cursor-pointer">
                  <Upload className="h-3.5 w-3.5 text-amber-300" />
                  <span>{uploadingMedia ? "Uploading..." : "Upload Photo / Clip"}</span>
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/webm"
                    onChange={handleMediaUpload}
                    className="hidden"
                  />
                </label>
                {mediaUrl && (
                  <span className="text-xs text-emerald-300 font-semibold">
                    ✓ Media attached
                  </span>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingApp || uploadingMedia}
              className="w-full trc-gold-btn rounded-xl py-3 text-xs font-extrabold cursor-pointer"
            >
              {submittingApp ? "Submitting..." : "Lock In Box Battle Application"}
            </button>
          </form>
        </div>
      )}

      <PlayerProfileDrawer
        userId={drawerUserId}
        onClose={() => setDrawerUserId(null)}
        onOpenGift={(target) => {
          setDrawerUserId(null);
          setGiftTarget({
            userId: target.id,
            name: target.display_name || target.username,
          });
        }}
      />

      {giftTarget ? (
        <GiftPickerModal
          open={Boolean(giftTarget)}
          onClose={() => setGiftTarget(null)}
          recipientUserId={giftTarget.userId}
          recipientName={giftTarget.name}
          recipients={Array.from(
            new Map(
              (events[0]?.applications ?? [])
                .map((a) => ({
                  userId: a.beneficiary_profile_id || a.user_id || "",
                  name: a.tiktok_handle || "Contestant",
                }))
                .filter((r) => r.userId && r.userId !== currentUser?.id)
                .map((r) => [r.userId, r] as const),
            ).values(),
          )}
          contextType="box_games"
          contextId={events[0]?.id || "trc-box-battles-live"}
          onSuccess={(msg) => setFeedback(msg)}
        />
      ) : null}

      <CreateChallengeModal
        isOpen={challengeOpen}
        onClose={() => setChallengeOpen(false)}
        defaultGameType="chase"
      />
    </div>
  );
}
