"use client";

import { useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/ui/StatePrimitives";
import { useRouter } from "next/navigation";
import {
  GraduationCap,
  PlayCircle,
  Lock,
  Plus,
  Upload,
  CheckCircle2,
  Eye,
  Clock,
  X,
  Search,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia } from "@/lib/upload-media";
import type { Profile, TikTokTutorial } from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";
import { GatedVideoPlayer } from "@/components/media/GatedVideoPlayer";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import { isFillerMedia } from "@/lib/presentation";

const CATEGORIES: TikTokTutorial["category"][] = [
  "Withdrawals & Payouts",
  "Going LIVE & Box Setup",
  "Cheap Coins & Gifting",
  "Account Growth & Safety",
  "TikTok Monetization",
];

export function TikTokAcademyClient({
  currentUser,
  tutorials,
}: {
  currentUser: Profile | null;
  tutorials: TikTokTutorial[];
}) {
  const router = useRouter();
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [tutorialItems, setTutorialItems] = useState<TikTokTutorial[]>(tutorials);
  const [activeTutorial, setActiveTutorial] = useState<TikTokTutorial | null>(
    tutorials[0] || null
  );
  const viewedIdsRef = useRef<Set<string>>(new Set());
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [showUploadForm, setShowUploadForm] = useState(false);

  // Owner Upload New Tutorial State
  const [title, setTitle] = useState("");
  const [category, setCategory] =
    useState<TikTokTutorial["category"]>("Withdrawals & Payouts");
  const [summary, setSummary] = useState("");
  const [stepsMultiline, setStepsMultiline] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [durationLabel, setDurationLabel] = useState("05:00");
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = tutorialItems.filter((t) => {
    if (selectedCategory !== "All" && t.category !== selectedCategory) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      t.title.toLowerCase().includes(q) ||
      t.summary.toLowerCase().includes(q) ||
      (t.key_steps || []).some((s) => s.toLowerCase().includes(q))
    );
  });

  useEffect(() => {
    setTutorialItems(tutorials);
  }, [tutorials]);

  useEffect(() => {
    if (!currentUser || !activeTutorial?.id) return;
    if (viewedIdsRef.current.has(activeTutorial.id)) return;
    viewedIdsRef.current.add(activeTutorial.id);
    const targetId = activeTutorial.id;
    const supabase = createClient();
    void supabase
      .rpc("trc_increment_media_view", { p_kind: "tutorial", p_id: targetId })
      .then(({ data, error: rpcErr }) => {
        if (rpcErr || typeof data !== "number") return;
        setTutorialItems((prev) =>
          prev.map((item) =>
            item.id === targetId ? { ...item, views_count: data } : item
          )
        );
        setActiveTutorial((prev) =>
          prev && prev.id === targetId ? { ...prev, views_count: data } : prev
        );
      });
  }, [currentUser, activeTutorial?.id]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("trc_completed_lessons");
      if (raw) setCompletedIds(JSON.parse(raw));
    } catch {
      // ignore
    }
  }, []);

  function toggleLessonComplete(id: string) {
    setCompletedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem("trc_completed_lessons", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  async function handleVideoFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVideo(true);
    setError(null);
    try {
      const res = await uploadClanMedia(file, "tutorial");
      setVideoUrl(res.url);
      if (res.durationSeconds) {
        const mins = Math.floor(res.durationSeconds / 60);
        const secs = Math.round(res.durationSeconds % 60);
        setDurationLabel(
          `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Video upload failed");
    } finally {
      setUploadingVideo(false);
    }
  }

  async function handleThumbFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingThumb(true);
    setError(null);
    try {
      const res = await uploadClanMedia(file, "tutorial");
      setThumbnailUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Thumbnail upload failed");
    } finally {
      setUploadingThumb(false);
    }
  }

  async function handlePublishTutorial(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || !title.trim()) return;
    if (!videoUrl.trim()) {
      setError("Please upload an actual video file from your device first.");
      return;
    }
    setPublishing(true);
    setError(null);

    const steps = stepsMultiline
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    const supabase = createClient();
    const { data, error: err } = await supabase
      .from("tiktok_tutorials")
      .insert({
        author_id: currentUser.id,
        title: title.trim(),
        category,
        summary:
          summary.trim() ||
          "Official step-by-step TikTok guide by Mumcy Imisi.",
        key_steps: steps,
        video_url: videoUrl.trim(),
        thumbnail_url: thumbnailUrl,
        duration_label: durationLabel.trim() || "04:30",
        is_featured: true,
      })
      .select("*")
      .single();

    setPublishing(false);
    if (err) {
      setError(err.message);
      return;
    }

    if (data) {
      const created = data as TikTokTutorial;
      setTutorialItems((prev) => [created, ...prev]);
      setActiveTutorial(created);
    }
    setTitle("");
    setSummary("");
    setStepsMultiline("");
    setVideoUrl("");
    setThumbnailUrl(null);
    setDurationLabel("05:00");
    setShowUploadForm(false);
    router.refresh();
  }

  return (
    <div className="space-y-7">
      {/* Header */}
      <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <GraduationCap className="h-3.5 w-3.5" /> Mumcy Imisi Creator Academy
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-bold text-white sm:text-3xl">
            How to Operate &amp; Succeed on TikTok
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300">
            Practical video guides taught by <strong className="text-amber-300">Mumcy Imisi</strong> (<span className="font-mono text-amber-200">@mumcyimisiioluwa</span>) — how to withdraw your LIVE rewards safely, how to go LIVE &amp; host Box Battles, how to recharge coins cheaply, and how to protect your account.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!currentUser && (
            <button
              type="button"
              onClick={() => setRegModalOpen(true)}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-3 text-xs cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Register Free to Watch Full Videos</span>
            </button>
          )}

          {isClanAdmin(currentUser?.role) && (
            <button
              type="button"
              onClick={() => setShowUploadForm(!showUploadForm)}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-3 text-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Post New TikTok Tutorial</span>
            </button>
          )}
        </div>
      </section>

      {/* Owner Upload New Tutorial Video Form */}
      {showUploadForm && isClanAdmin(currentUser?.role) && (
        <form
          onSubmit={handlePublishTutorial}
          className="trc-card rounded-3xl p-5 sm:p-6 space-y-4 border border-amber-400/45 relative"
        >
          <button
            type="button"
            onClick={() => setShowUploadForm(false)}
            aria-label="Close tutorial upload form"
            className="absolute right-4 top-4 rounded-full p-1 text-zinc-400 hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <p className="trc-eyebrow">
            Upload New &ldquo;How to Operate on TikTok&rdquo; Video Guide
          </p>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Tutorial Title (e.g. How to Withdraw LIVE Diamonds) *"
              className="trc-field sm:col-span-2"
            />
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as TikTokTutorial["category"])
              }
              className="trc-field"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="trc-empty flex flex-col items-center justify-center gap-1.5 text-center text-xs cursor-pointer transition hover:border-amber-400">
              <Upload className="h-4 w-4 text-amber-300" />
              <span className="font-bold text-amber-200">
                {uploadingVideo
                  ? "Uploading Tutorial Video File..."
                  : videoUrl
                  ? `✓ Video File Uploaded (${durationLabel}) — Tap to Replace`
                  : "Select Tutorial Video File (MP4 / WebM / MOV) *"}
              </span>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={handleVideoFileUpload}
                className="hidden"
              />
            </label>

            <label className="trc-empty flex flex-col items-center justify-center gap-1.5 text-center text-xs cursor-pointer transition hover:border-amber-400">
              <Upload className="h-4 w-4 text-zinc-300" />
              <span className="font-bold text-zinc-200">
                {uploadingThumb
                  ? "Uploading Cover Thumbnail..."
                  : thumbnailUrl
                  ? "✓ Cover Thumbnail Uploaded — Tap to Replace"
                  : "Select Optional Cover Thumbnail Image File"}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleThumbFileUpload}
                className="hidden"
              />
            </label>
          </div>

          {videoUrl && (
            <video
              src={videoUrl}
              controls
              preload="metadata"
              className="w-full max-h-48 rounded-xl bg-black border border-white/10"
            />
          )}

          <textarea
            rows={2}
            required
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Brief explanation of what members will learn..."
            className="trc-field w-full"
          />

          <textarea
            rows={3}
            value={stepsMultiline}
            onChange={(e) => setStepsMultiline(e.target.value)}
            placeholder="Key Action Steps (one step per line)..."
            className="trc-field w-full"
          />

          <button
            type="submit"
            disabled={uploadingVideo || publishing}
            className="trc-btn-primary rounded-xl px-5 py-2.5 text-xs cursor-pointer"
          >
            {publishing ? "Publishing..." : "Publish Tutorial Video"}
          </button>
        </form>
      )}

      {/* Featured Active Video Player Stage */}
      {activeTutorial && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 trc-sheet rounded-2xl overflow-hidden border-[var(--trc-blue)]/30">
            {isFillerMedia(activeTutorial.video_url) ? (
              <div className="flex aspect-video items-center justify-center bg-[var(--trc-surface-elevated)] px-6 text-center">
                <p className="text-sm text-[var(--trc-ink)]">
                  This lesson does not have a clan video yet. The steps beside it are the lesson.
                </p>
              </div>
            ) : (
              <GatedVideoPlayer
                key={activeTutorial.id}
                src={activeTutorial.video_url}
                poster={
                  isFillerMedia(activeTutorial.thumbnail_url)
                    ? null
                    : activeTutorial.thumbnail_url
                }
                isRegistered={Boolean(currentUser)}
                previewSeconds={8}
                className="w-full aspect-video object-cover bg-black"
              />
            )}

            <div className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="rounded-full bg-[var(--trc-blue)]/12 border border-[var(--trc-blue)]/30 px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--trc-blue)]">
                  {activeTutorial.category}
                </span>
                <div className="flex items-center gap-3 text-[11px] text-[var(--trc-ink-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[var(--trc-blue)]" />
                    {activeTutorial.duration_label}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="h-3.5 w-3.5 text-[var(--trc-mint)]" />
                    {activeTutorial.views_count.toLocaleString()} views
                  </span>
                </div>
              </div>

              <h2 className="font-display text-lg font-bold text-[var(--trc-ink)] sm:text-xl">
                {activeTutorial.title}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-[var(--trc-ink-muted)] leading-relaxed">
                {activeTutorial.summary}
              </p>
            </div>
          </div>

          {/* Step-by-Step Checklist (Steps 2+ Gated for Unregistered Visitors!) */}
          <div className="lg:col-span-5 trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="font-display text-sm font-bold text-[var(--trc-ink)]">
              Step-by-Step Action Checklist
            </div>

            {activeTutorial.key_steps && activeTutorial.key_steps.length > 0 ? (
              <div className="trc-hairline-list">
                {activeTutorial.key_steps.map((step, idx) => {
                  const locked = !currentUser && idx >= 1;
                  return (
                    <div
                      key={idx}
                      className={`trc-hairline-item flex items-start gap-2.5 px-1 text-xs ${
                        locked ? "opacity-55 select-none" : ""
                      }`}
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--trc-blue)]/15 text-[10px] font-black text-[var(--trc-blue)]">
                        {idx + 1}
                      </span>
                      <span className={locked ? "blur-[3px]" : "text-[var(--trc-ink)]"}>
                        {step}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--trc-ink-muted)]">
                Watch the full video walkthrough for complete guidance.
              </p>
            )}

            {!currentUser ? (
              <button
                type="button"
                onClick={() => setRegModalOpen(true)}
                className="w-full trc-btn-primary inline-flex items-center justify-center gap-2 rounded-xl py-3 text-xs cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Register Free to Unlock Full Video &amp; Steps</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-[var(--trc-mint)]/35 px-3.5 py-2.5 text-xs font-bold text-[var(--trc-mint)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Full TRC Member Access Unlocked</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => toggleLessonComplete(activeTutorial.id)}
              className={`w-full cursor-pointer text-xs font-bold ${
                completedIds.includes(activeTutorial.id)
                  ? "rounded-xl border border-[var(--trc-mint)] bg-emerald-500/15 py-2.5 text-[var(--trc-mint)]"
                  : "trc-btn-quiet"
              }`}
            >
              {completedIds.includes(activeTutorial.id)
                ? "✓ Lesson Completed — Tap to Undo"
                : "Mark This Lesson as Completed"}
            </button>
          </div>
        </section>
      )}

      {/* Search + Progress */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--trc-ink-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search lessons: withdraw, go LIVE, box setup, safety..."
            className="trc-field w-full pl-10 pr-4"
          />
        </div>
        <span className="rounded-xl border border-[var(--trc-mint)]/35 bg-emerald-500/10 px-3.5 py-2 text-xs font-extrabold text-[var(--trc-mint)] tabular-nums">
          {completedIds.filter((id) => tutorialItems.some((t) => t.id === id)).length}/
          {tutorialItems.length} Lessons Completed
        </span>
      </div>

      {/* Category Filter Pills */}
      <div className="trc-chip-row">
        {["All", ...CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`shrink-0 cursor-pointer text-xs font-bold ${
              selectedCategory === cat
                ? "rounded-xl bg-[var(--trc-blue)] px-4 py-2 text-[var(--trc-blue-ink)]"
                : "trc-btn-quiet"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* All Tutorial Videos Grid */}
      {filtered.length === 0 ? (
        <EmptyState title="No lessons in this category." />
      ) : (
      <section className="trc-card rounded-3xl p-5 sm:p-6">
        {filtered.map((tut) => {
          const isCurrent = activeTutorial?.id === tut.id;
          return (
            <button
              key={tut.id}
              type="button"
              onClick={() => {
                setActiveTutorial(tut);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`trc-row w-full text-left flex items-center gap-4 transition cursor-pointer ${
                isCurrent ? "border-amber-400" : ""
              }`}
            >
              <div className="relative h-20 w-32 shrink-0 rounded-xl overflow-hidden bg-black border border-white/10">
                {tut.thumbnail_url && !isFillerMedia(tut.thumbnail_url) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={tut.thumbnail_url}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover opacity-80"
                  />
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                  <PlayCircle className="h-8 w-8 text-amber-300" />
                </div>
                <span className="absolute bottom-1 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[9px] font-bold text-white">
                  {tut.duration_label}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <span className="trc-eyebrow">
                  {tut.category}
                </span>
                <h3 className="mt-0.5 font-display text-sm font-bold text-white line-clamp-2">
                  {tut.title}
                </h3>
                <div className="mt-1.5 text-[11px] text-zinc-400">
                  {completedIds.includes(tut.id) && (
                    <span className="mr-1.5 font-bold text-emerald-300">✓ Done ·</span>
                  )}
                  {tut.views_count.toLocaleString()} views ·{" "}
                  {currentUser ? "Watch Full Lesson →" : "8s Preview / Register →"}
                </div>
              </div>
            </button>
          );
        })}
      </section>
      )}

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason="watch Mumcy Imisi's full TikTok Academy tutorials (how to withdraw, go LIVE & grow)"
      />
    </div>
  );
}
