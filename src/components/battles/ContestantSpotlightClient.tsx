"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Vote,
  Share2,
  Download,
  ExternalLink,
  CheckCircle2,
  Sparkles,
  Copy,
  Check,
  Users,
  Heart,
  Lock,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { BoxApplication, BoxEvent, Profile } from "@/types/database";
import { isClanStaff } from "@/lib/clan-config";
import { formatTikTokCompact } from "@/lib/tiktok-stats";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import { GiftButton } from "@/components/gifts/GiftButton";
import { ShareButton } from "@/components/interactions/ShareButton";
import { EmptyState } from "@/components/ui/StatePrimitives";

interface ContestantSpotlightClientProps {
  currentUser: Profile | null;
  application: BoxApplication;
  event: BoxEvent;
  hasVotedInEvent: boolean;
  votedForThisCandidate: boolean;
  syncedTikTok: { followers: number; likes: number } | null;
  canFeatureOnHost?: boolean;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth || !line) {
      line = test;
    } else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

export function ContestantSpotlightClient({
  currentUser,
  application,
  event,
  hasVotedInEvent: initialHasVoted,
  votedForThisCandidate: initialVotedThis,
  syncedTikTok,
  canFeatureOnHost = false,
}: ContestantSpotlightClientProps) {
  const router = useRouter();
  const staff = isClanStaff(currentUser?.role);
  const slide1Ref = useRef<HTMLCanvasElement | null>(null);
  const slide2Ref = useRef<HTMLCanvasElement | null>(null);

  const [votesCount, setVotesCount] = useState(application.votes_count);
  const [hasVoted, setHasVoted] = useState(initialHasVoted);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [votedThis, setVotedThis] = useState(initialVotedThis);
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [publishStatus, setPublishStatus] = useState<string | null>(null);
  const [featureMsg, setFeatureMsg] = useState<string | null>(null);

  async function featureOnHost() {
    if (!canFeatureOnHost) return;
    const hostType = event.host_page_type || "main";
    const hostId = event.host_page_id || event.created_by;
    if (!hostId) {
      setFeatureMsg("Host page is not configured on this event.");
      return;
    }
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_box_feature_entry", {
      p_application_id: application.id,
      p_host_page_type: hostType,
      p_host_page_id: hostId,
    });
    setFeatureMsg(error ? error.message : "Featured on host page.");
  }

  const displayName = (
    application.full_name ||
    application.applicant?.display_name ||
    application.tiktok_handle
  ).trim();
  const groupLabel =
    application.representing_group || event.category?.name || "Contestant";
  const qaList = Array.isArray(application.qa_responses)
    ? application.qa_responses
    : [];

  const defaultCaption =
    application.tiktok_caption ||
    `Meet ${displayName} (${application.tiktok_handle}) representing ${groupLabel} in ${event.title} on @mumcyimisiioluwa LIVE! Swipe to read their Q&A answers & vote for your favorite candidate on The Remnant Clan (TRC) HQ! #TheRemnantClan #MumcyImisi #BoxBattle`;

  // Render 2-Slide TikTok Photo Mode Carousel (Slide 1: Cover Profile, Slide 2: Q&A Intrigue Card)
  const renderTikTokSlides = useCallback(() => {
    const W = 1080;
    const H = 1920;

    // SLIDE 1: Cover Spotlight
    const c1 = slide1Ref.current;
    if (c1) {
      const ctx = c1.getContext("2d");
      if (ctx) {
        c1.width = W;
        c1.height = H;
        const bg = ctx.createLinearGradient(0, 0, W, H);
        bg.addColorStop(0, "#09080f");
        bg.addColorStop(0.5, "#190a12");
        bg.addColorStop(1, "#08080c");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        ctx.strokeStyle = "#f5c542";
        ctx.lineWidth = 5;
        ctx.strokeRect(48, 48, W - 96, H - 96);

        ctx.textAlign = "center";
        ctx.fillStyle = "#f5c542";
        ctx.font = "900 32px system-ui";
        ctx.fillText("THE REMNANT CLAN · CONTESTANT SPOTLIGHT", W / 2, 155);

        ctx.fillStyle = "#fecdd3";
        ctx.font = "800 26px system-ui";
        ctx.fillText(
          (event.category?.name || "OFFICIAL BOX GAME").toUpperCase(),
          W / 2,
          210
        );

        // Monogram Medallion
        ctx.beginPath();
        ctx.arc(W / 2, 610, 210, 0, Math.PI * 2);
        ctx.fillStyle = "#17141f";
        ctx.fill();
        ctx.lineWidth = 10;
        ctx.strokeStyle = "#f5c542";
        ctx.stroke();

        ctx.fillStyle = "#f5c542";
        ctx.font = "900 115px system-ui";
        ctx.fillText(
          displayName.replace(/^@/, "").slice(0, 2).toUpperCase(),
          W / 2,
          650
        );

        // Representing Ribbon
        ctx.fillStyle = "#f5c542";
        ctx.beginPath();
        ctx.roundRect(W / 2 - 310, 800, 620, 74, 37);
        ctx.fill();
        ctx.fillStyle = "#09090b";
        ctx.font = "900 30px system-ui";
        ctx.fillText(
          `REPRESENTING ${groupLabel.toUpperCase()}`.slice(0, 32),
          W / 2,
          848
        );

        ctx.fillStyle = "#ffffff";
        ctx.font = "900 64px system-ui";
        ctx.fillText(displayName.slice(0, 24), W / 2, 990);

        ctx.fillStyle = "#fbbf24";
        ctx.font = "800 36px system-ui";
        ctx.fillText(application.tiktok_handle, W / 2, 1055);

        ctx.fillStyle = "#e4e4e7";
        ctx.font = "800 38px system-ui";
        const evLines = wrapText(ctx, event.title, W - 220, 2);
        evLines.forEach((l, i) => ctx.fillText(l, W / 2, 1185 + i * 52));

        ctx.fillStyle = "#34d399";
        ctx.font = "900 34px system-ui";
        ctx.fillText("👉 SWIPE TO READ MY Q&A ANSWERS →", W / 2, 1430);

        ctx.fillStyle = "rgba(245,197,66,0.14)";
        ctx.beginPath();
        ctx.roundRect(90, 1520, W - 180, 250, 30);
        ctx.fill();

        ctx.fillStyle = "#fde68a";
        ctx.font = "900 32px system-ui";
        ctx.fillText("VOTE FOR ME ON TRC HQ!", W / 2, 1605);
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 27px system-ui";
        ctx.fillText("Hosted LIVE by Mumcy Imisi (@mumcyimisiioluwa)", W / 2, 1675);
      }
    }

    // SLIDE 2: Intrigue Q&A Answers Card
    const c2 = slide2Ref.current;
    if (c2) {
      const ctx = c2.getContext("2d");
      if (ctx) {
        c2.width = W;
        c2.height = H;
        const bg = ctx.createLinearGradient(0, 0, W, H);
        bg.addColorStop(0, "#09080f");
        bg.addColorStop(1, "#120d18");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        ctx.strokeStyle = "#f5c542";
        ctx.lineWidth = 5;
        ctx.strokeRect(48, 48, W - 96, H - 96);

        ctx.textAlign = "center";
        ctx.fillStyle = "#f5c542";
        ctx.font = "900 34px system-ui";
        ctx.fillText(
          `${displayName.toUpperCase()} · ${groupLabel.toUpperCase()}`,
          W / 2,
          145
        );
        ctx.fillStyle = "#a1a1aa";
        ctx.font = "700 24px system-ui";
        ctx.fillText("GET TO KNOW YOUR CONTESTANT", W / 2, 190);

        ctx.textAlign = "left";
        let y = 250;
        qaList.slice(0, 4).forEach((qa, idx) => {
          ctx.fillStyle = "rgba(255,255,255,0.06)";
          ctx.strokeStyle = "rgba(245,197,66,0.4)";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(80, y, W - 160, 325, 28);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = "#fbbf24";
          ctx.font = "900 28px system-ui";
          const qLines = wrapText(ctx, `Q${idx + 1}: ${qa.question}`, W - 230, 2);
          qLines.forEach((ql, qi) => ctx.fillText(ql, 115, y + 58 + qi * 38));

          ctx.fillStyle = "#ffffff";
          ctx.font = "700 29px system-ui";
          const aLines = wrapText(ctx, `"${qa.answer}"`, W - 230, 3);
          aLines.forEach((al, ai) => ctx.fillText(al, 115, y + 162 + ai * 42));

          y += 352;
        });

        ctx.textAlign = "center";
        ctx.fillStyle = "#34d399";
        ctx.font = "900 30px system-ui";
        ctx.fillText(
          "CAST YOUR OFFICIAL VOTE ON TRC HQ · @mumcyimisiioluwa",
          W / 2,
          1765
        );
      }
    }
  }, [displayName, groupLabel, application.tiktok_handle, event, qaList]);

  useEffect(() => {
    renderTikTokSlides();
  }, [renderTikTokSlides]);

  async function handleVote() {
    if (!currentUser) {
      setRegModalOpen(true);
      return;
    }
    if (hasVoted) return;
    const supabase = createClient();
    setVoteError(null);
    const { error } = await supabase.rpc("trc_box_cast_vote", {
      p_event_id: event.id,
      p_application_id: application.id,
    });
    if (error) {
      setVoteError(error.message);
      return;
    }
    setHasVoted(true);
    setVotedThis(true);
    setVotesCount((v) => v + 1);
    router.refresh();
  }

  async function handleCopyVoteLink() {
    const url = window.location.href;
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2200);
  }

  function downloadSlide(canvas: HTMLCanvasElement | null, suffix: string) {
    if (!canvas) return;
    const a = document.createElement("a");
    a.download = `TRC-TikTok-${application.tiktok_handle.replace(
      /[^a-zA-Z0-9]/g,
      ""
    )}-${suffix}.png`;
    a.href = canvas.toDataURL("image/png");
    a.click();
  }

  async function handlePublishStraightToTikTok() {
    setPublishStatus("Preparing TikTok Photo Carousel & Caption...");
    await navigator.clipboard.writeText(defaultCaption).catch(() => {});

    // Download both 9:16 Carousel Slides automatically
    downloadSlide(slide1Ref.current, "Slide1-Cover");
    setTimeout(() => downloadSlide(slide2Ref.current, "Slide2-QA"), 350);

    // Call Direct TikTok Publish Bridge (uses Direct API if token set, else launches TikTok Studio)
    const res = await fetch("/api/automation/tiktok-publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caption: defaultCaption,
        imageUrls: application.media_url ? [application.media_url] : [],
      }),
    }).catch(() => null);

    const data = res ? await res.json().catch(() => null) : null;
    if (data?.mode === "direct_tiktok_api") {
      setPublishStatus(
        "✓ Published directly to @mumcyimisiioluwa TikTok via Content Posting API!"
      );
    } else {
      setPublishStatus(
        "✓ 2-Slide 9:16 TikTok Carousel downloaded & Viral Caption copied! Opening TikTok Studio Upload..."
      );
      window.open(
        "https://www.tiktok.com/tiktokstudio/upload",
        "_blank",
        "noopener,noreferrer"
      );
    }
  }

  return (
    <div className="space-y-7">
      {/* Top Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/battles"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Box Games Arena
        </Link>

        <button
          type="button"
          onClick={handleCopyVoteLink}
          className="trc-btn-quiet cursor-pointer"
        >
          {copiedLink ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>Copied Direct Voting Link!</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy Candidate Voting URL for LIVE Chat</span>
            </>
          )}
        </button>
      </div>

      {/* Candidate Spotlight Hero */}
      <section className="trc-sheet trc-texture-studio trc-fade-in rounded-2xl p-6 sm:p-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-4 flex flex-col items-center">
            <div className="h-48 w-48 sm:h-56 sm:w-56 rounded-2xl overflow-hidden border-2 border-[var(--trc-flame)] bg-[var(--trc-surface-elevated)] shadow-2xl flex items-center justify-center text-5xl font-black text-[var(--trc-flame)]">
              {(() => {
                const videoUrl =
                  (application as { intro_video_url?: string | null }).intro_video_url ||
                  (application.media_url &&
                  /\.(mp4|webm|mov)(\?|$)/i.test(application.media_url)
                    ? application.media_url
                    : null);
                const photoUrl =
                  (application as { intro_photo_url?: string | null }).intro_photo_url ||
                  (application.media_url && !videoUrl ? application.media_url : null) ||
                  application.applicant?.avatar_url ||
                  null;
                if (videoUrl) {
                  return (
                    <video
                      src={videoUrl}
                      poster={
                        (application as { intro_thumbnail_url?: string | null })
                          .intro_thumbnail_url || photoUrl || undefined
                      }
                      controls
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  );
                }
                if (photoUrl) {
                  return (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoUrl}
                      alt={displayName}
                      className="h-full w-full object-cover"
                    />
                  );
                }
                return displayName.replace(/^@/, "").slice(0, 2).toUpperCase();
              })()}
            </div>
          </div>

          <div className="md:col-span-8 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[var(--trc-flame)] px-3.5 py-1 text-xs font-black uppercase text-white">
                Representing {groupLabel}
              </span>
              <span className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-1 text-xs font-bold text-[var(--trc-ink-muted)]">
                {event.category?.name} · {event.title}
              </span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-display font-bold text-[var(--trc-ink)]">
              Hi, I&apos;m <span className="text-[var(--trc-flame)]">{displayName}</span>
            </h1>

            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--trc-ink-muted)]">
              <a
                href={`https://www.tiktok.com/${
                  application.tiktok_handle.startsWith("@")
                    ? application.tiktok_handle
                    : `@${application.tiktok_handle}`
                }`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-[var(--trc-flame)] hover:underline inline-flex items-center gap-1"
              >
                TikTok: {application.tiktok_handle}
                <ExternalLink className="h-3 w-3" />
              </a>

              {syncedTikTok && syncedTikTok.followers > 0 && (
                <>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-0.5 font-bold text-[var(--trc-ink)]">
                    <Users className="h-3 w-3 text-[var(--trc-mint)]" />
                    {formatTikTokCompact(syncedTikTok.followers)} Followers
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 border border-rose-500/25 px-2.5 py-0.5 font-bold text-rose-300">
                    <Heart className="h-3 w-3 text-rose-400" />
                    {formatTikTokCompact(syncedTikTok.likes)} Likes
                  </span>
                </>
              )}
            </div>

            {application.pitch_note && (
              <p className="text-sm text-[var(--trc-ink-muted)] italic leading-relaxed">
                &ldquo;{application.pitch_note}&rdquo;
              </p>
            )}

            <div className="pt-2 flex flex-wrap items-center gap-3">
              {application.user_id ? (
                <GiftButton
                  beneficiaryProfileId={application.user_id}
                  signedIn={Boolean(currentUser)}
                  boxEventId={event.id}
                  boxApplicationId={application.id}
                  context={{
                    pageType: "box_entry",
                    pageId: event.id,
                    contentType: "box_application",
                    contentId: application.id,
                  }}
                />
              ) : null}
              {canFeatureOnHost ? (
                <button
                  type="button"
                  onClick={() => void featureOnHost()}
                  className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100"
                >
                  Feature on host page
                </button>
              ) : null}
              {featureMsg ? (
                <span className="text-xs text-amber-200">{featureMsg}</span>
              ) : null}
              <ShareButton
                url={`/battles/contestant/${application.id}`}
                title={`Vote for ${displayName}`}
                signedIn={Boolean(currentUser)}
                context={{
                  pageType: "box_entry",
                  pageId: event.id,
                  contentType: "box_application",
                  contentId: application.id,
                }}
              />
              {voteError ? (
                <p className="text-xs text-rose-300" role="alert">
                  {voteError}
                </p>
              ) : null}
              <button
                type="button"
                disabled={hasVoted}
                onClick={handleVote}
                className={`inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-xs sm:text-sm font-black transition cursor-pointer ${
                  votedThis
                    ? "border border-emerald-400 bg-emerald-500/25 text-emerald-200"
                    : hasVoted
                    ? "border border-white/10 bg-zinc-900 text-zinc-400"
                    : "trc-gold-btn shadow-xl"
                }`}
              >
                {!currentUser && <Lock className="h-4 w-4" />}
                {votedThis ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Voted for {displayName} ✓</span>
                  </>
                ) : hasVoted ? (
                  <span>Vote Recorded in This Battle</span>
                ) : (
                  <>
                    <Vote className="h-4 w-4" />
                    <span>Vote for {displayName} Now</span>
                  </>
                )}
              </button>

              <div className="border-l-2 border-[var(--trc-flame)] pl-4 py-1 text-left">
                <div className="text-xl font-black text-[var(--trc-flame)] tabular-nums">
                  {votesCount.toLocaleString()}
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                  Official TRC Votes
                </div>
              </div>
            </div>

            {(() => {
              const trc = Number(
                (application as { support_trc_coins?: number | string }).support_trc_coins || 0
              );
              const tiktok = Number(
                (application as { support_tiktok_coins?: number | string })
                  .support_tiktok_coins || 0
              );
              const target = Number(
                (application as { support_target_coins?: number | string | null })
                  .support_target_coins ||
                  (event as { support_target_coins?: number | string | null })
                    .support_target_coins ||
                  0
              );
              if (!target && trc <= 0 && tiktok <= 0) return null;
              const pct =
                target > 0
                  ? Math.min(100, ((trc + tiktok) / target) * 100)
                  : null;
              return (
                <div className="pt-3 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--trc-ink-muted)]">
                    Combined support target
                  </p>
                  <p className="text-sm text-[var(--trc-ink)]">
                    TRC gifts {trc.toLocaleString()} · TikTok coins{" "}
                    {tiktok.toLocaleString()}
                    {target > 0 ? ` · target ${target.toLocaleString()}` : ""}
                  </p>
                  {pct != null ? (
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--trc-surface-elevated)]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[var(--trc-flame)] to-[var(--trc-mint)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  ) : null}
                </div>
              );
            })()}
          </div>
        </div>
      </section>

      {/* Readable Intrigue Q&A Spotlight Answers */}
      <section className="space-y-4">
        <div>
          <span className="trc-eyebrow flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" /> Contestant Intrigue Q&amp;A
          </span>
          <h2 className="text-lg sm:text-2xl font-display font-bold text-[var(--trc-ink)]">
            Get to Know {displayName} &amp; {groupLabel}
          </h2>
        </div>

        <div className="trc-sheet rounded-2xl p-5 sm:p-6">
          {qaList.length === 0 ? (
            <EmptyState variant="inline" title="No answers are posted yet." />
          ) : (
            <div className="trc-hairline-list">
              {qaList.map((qa, idx) => (
                <div
                  key={idx}
                  className="trc-hairline-item px-1 py-4 space-y-1.5"
                >
                  <div className="trc-eyebrow">
                    Question {idx + 1}
                  </div>
                  <h3 className="text-sm sm:text-base font-display font-bold text-[var(--trc-ink)]">
                    {qa.question}
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--trc-ink-muted)] leading-relaxed pt-0.5">
                    {qa.answer}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Publish Profile Straight to TikTok Carousel Studio */}
      <section className="trc-sheet trc-texture-studio rounded-2xl p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="trc-eyebrow">
              TikTok Photo-Mode Carousel Studio
            </span>
            <h2 className="text-lg font-display font-bold text-white">
              Publish {displayName}&apos;s Q&amp;A Profile Straight to TikTok
            </h2>
            <p className="text-xs text-zinc-400">
              Auto-generates Slide 1 (Cover Portrait) + Slide 2 (Full Q&amp;A Answers) in 1080×1920 for swipeable TikTok Photo Carousels!
            </p>
          </div>

          {staff ? (
            <button
              type="button"
              onClick={handlePublishStraightToTikTok}
              className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-3 text-xs cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
              <span>Publish Profile Straight to TikTok</span>
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => downloadSlide(slide1Ref.current, "Slide1")}
                className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Slide 1
              </button>
              <button
                type="button"
                onClick={() => downloadSlide(slide2Ref.current, "Slide2")}
                className="trc-btn-quiet cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Slide 2 (Q&amp;A)
              </button>
            </div>
          )}
        </div>

        {publishStatus && (
          <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300">
            {publishStatus}
          </div>
        )}

        <div className="grid grid-cols-2 max-w-lg gap-4 mx-auto pt-2">
          <div className="aspect-[9/16] rounded-2xl overflow-hidden border border-amber-400/40 bg-black">
            <canvas ref={slide1Ref} className="h-full w-full object-contain" />
          </div>
          <div className="aspect-[9/16] rounded-2xl overflow-hidden border border-amber-400/40 bg-black">
            <canvas ref={slide2Ref} className="h-full w-full object-contain" />
          </div>
        </div>
      </section>

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason={`cast your official vote for ${displayName} (${groupLabel}) in ${event.title}`}
      />
    </div>
  );
}
