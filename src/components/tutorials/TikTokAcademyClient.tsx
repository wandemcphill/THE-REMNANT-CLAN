"use client";

import { useEffect, useState } from "react";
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
  const [activeTutorial, setActiveTutorial] = useState<TikTokTutorial | null>(
    tutorials[0] || null
  );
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

  const filtered = tutorials.filter((t) => {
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
      setActiveTutorial(data as TikTokTutorial);
    }
    setTitle("");
    setSummary("");
    setStepsMultiline("");
    setVideoUrl("");
    setShowUploadForm(false);
    router.refresh();
  }

  return (
    <div className="space-y-7">
      {/* Header */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
            <GraduationCap className="h-3.5 w-3.5" /> Mumcy Imisi Creator Academy
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-black text-white">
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
          className="trc-card rounded-2xl p-5 sm:p-6 space-y-4 border border-amber-400/45 relative"
        >
          <button
            type="button"
            onClick={() => setShowUploadForm(false)}
            className="absolute right-4 top-4 rounded-full p-1 text-zinc-400 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="text-sm font-extrabold text-amber-300">
            Upload New &ldquo;How to Operate on TikTok&rdquo; Video Guide
          </div>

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
              className="sm:col-span-2 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
            />
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as TikTokTutorial["category"])
              }
              className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-amber-400/45 bg-black/50 hover:border-amber-400 p-4 text-center text-xs cursor-pointer transition">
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

            <label className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-white/20 bg-black/50 hover:border-amber-400/50 p-4 text-center text-xs cursor-pointer transition">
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
            className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
          />

          <textarea
            rows={3}
            value={stepsMultiline}
            onChange={(e) => setStepsMultiline(e.target.value)}
            placeholder="Key Action Steps (one step per line)..."
            className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
          />

          <button
            type="submit"
            disabled={uploadingVideo || publishing}
            className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
          >
            {publishing ? "Publishing..." : "Publish Tutorial Video"}
          </button>
        </form>
      )}

      {/* Featured Active Video Player Stage */}
      {activeTutorial && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 trc-card rounded-3xl overflow-hidden border border-amber-400/35">
            {isFillerMedia(activeTutorial.video_url) ? (
              <div className="flex aspect-video items-center justify-center bg-[#120e09] px-6 text-center">
                <p className="text-sm text-zinc-200">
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
                <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                  {activeTutorial.category}
                </span>
                <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-amber-300" />
                    {activeTutorial.duration_label}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="h-3.5 w-3.5 text-emerald-400" />
                    {activeTutorial.views_count.toLocaleString()} views
                  </span>
                </div>
              </div>

              <h2 className="text-lg sm:text-xl font-black text-white">
                {activeTutorial.title}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                {activeTutorial.summary}
              </p>
            </div>
          </div>

          {/* Step-by-Step Checklist (Steps 2+ Gated for Unregistered Visitors!) */}
          <div className="lg:col-span-5 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="text-sm font-extrabold text-white">
              Step-by-Step Action Checklist
            </div>

            {activeTutorial.key_steps && activeTutorial.key_steps.length > 0 ? (
              <div className="space-y-2.5">
                {activeTutorial.key_steps.map((step, idx) => {
                  const locked = !currentUser && idx >= 1;
                  return (
                    <div
                      key={idx}
                      className={`rounded-xl border p-3.5 text-xs flex items-start gap-2.5 ${
                        locked
                          ? "border-white/5 bg-black/30 opacity-55 select-none"
                          : "border-white/10 bg-black/45"
                      }`}
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-[10px] font-black text-amber-300">
                        {idx + 1}
                      </span>
                      <span className={locked ? "blur-[3px]" : "text-zinc-200"}>
                        {step}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-zinc-400">
                Watch the full video walkthrough for complete guidance.
              </p>
            )}

            {!currentUser ? (
              <button
                type="button"
                onClick={() => setRegModalOpen(true)}
                className="w-full trc-gold-btn inline-flex items-center justify-center gap-2 rounded-xl py-3 text-xs cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Register Free to Unlock Full Video &amp; Steps</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-400/35 px-3.5 py-2.5 text-xs font-bold text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Full TRC Member Access Unlocked</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => toggleLessonComplete(activeTutorial.id)}
              className={`w-full rounded-xl border py-2.5 text-xs font-extrabold transition cursor-pointer ${
                completedIds.includes(activeTutorial.id)
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                  : "border-white/15 bg-white/5 text-zinc-200 hover:border-amber-400/45"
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
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search lessons: withdraw, go LIVE, box setup, safety..."
            className="w-full rounded-xl border border-white/15 bg-black/50 pl-10 pr-4 py-2 text-xs text-white"
          />
        </div>
        <span className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2 text-xs font-extrabold text-emerald-300 tabular-nums">
          {completedIds.filter((id) => tutorials.some((t) => t.id === id)).length}/
          {tutorials.length} Lessons Completed
        </span>
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {["All", ...CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold border transition cursor-pointer ${
              selectedCategory === cat
                ? "bg-amber-400 text-black border-amber-400"
                : "border-white/15 bg-white/5 text-zinc-300 hover:border-amber-400/40"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* All Tutorial Videos Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
              className={`text-left rounded-2xl p-4 flex items-center gap-4 transition cursor-pointer ${
                isCurrent
                  ? "trc-card-glow border-amber-400"
                  : "trc-card hover:border-amber-400/45"
              }`}
            >
              <div className="relative h-20 w-32 shrink-0 rounded-xl overflow-hidden bg-black border border-white/10">
                {tut.thumbnail_url && !isFillerMedia(tut.thumbnail_url) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={tut.thumbnail_url}
                    alt=""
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
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  {tut.category}
                </span>
                <h3 className="mt-0.5 text-sm font-extrabold text-white line-clamp-2">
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

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason="watch Mumcy Imisi's full TikTok Academy tutorials (how to withdraw, go LIVE & grow)"
      />
    </div>
  );
}
