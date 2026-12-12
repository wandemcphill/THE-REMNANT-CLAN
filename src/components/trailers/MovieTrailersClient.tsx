"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Clapperboard,
  ExternalLink,
  Eye,
  Heart,
  ImagePlus,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia } from "@/lib/upload-media";
import type { MovieTrailer, Profile } from "@/types/database";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import { GatedVideoPlayer } from "@/components/media/GatedVideoPlayer";
import { isFillerMedia } from "@/lib/presentation";
import { EmptyState } from "@/components/ui/StatePrimitives";

const GENRES = [
  "Nollywood & Faith Drama",
  "Kingdom Cinema",
  "Comedy & Family",
  "Suspense & Thriller",
  "Short Film",
  "Documentary & Biopic",
];

const RELEASE_BADGES = [
  "Official Trailer",
  "Now Streaming on YouTube",
  "World Premiere",
  "Coming Soon",
];

export function MovieTrailersClient({
  currentUser,
  initialTrailers,
  myLikedTrailerIds,
}: {
  currentUser: Profile | null;
  initialTrailers: MovieTrailer[];
  myLikedTrailerIds: string[];
}) {
  const router = useRouter();
  const canUpload = isClanStaff(currentUser?.role);
  const canDelete = isClanAdmin(currentUser?.role);

  const [trailers, setTrailers] = useState<MovieTrailer[]>(initialTrailers);
  const [selectedId, setSelectedId] = useState<string>(
    initialTrailers[0]?.id || ""
  );
  const [likedIds, setLikedIds] = useState<Set<string>>(
    () => new Set(myLikedTrailerIds)
  );
  const [genreFilter, setGenreFilter] = useState<string>("all");
  const [showStudio, setShowStudio] = useState(false);
  const [regModalOpen, setRegModalOpen] = useState(false);

  // Upload Studio State — STRICTLY ACTUAL FILES FOR VIDEO & POSTER
  const [title, setTitle] = useState("");
  const [genre, setGenre] = useState(GENRES[0]);
  const [releaseBadge, setReleaseBadge] = useState(RELEASE_BADGES[0]);
  const [starring, setStarring] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [fullMovieUrl, setFullMovieUrl] = useState("");
  const [ctaLabel, setCtaLabel] = useState("Watch Full Movie on YouTube");
  const [isFeatured, setIsFeatured] = useState(true);

  const [videoFileUrl, setVideoFileUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [posterFileUrl, setPosterFileUrl] = useState<string | null>(null);
  const [posterIsAutoFrame, setPosterIsAutoFrame] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoUploadProgress, setVideoUploadProgress] = useState(0);
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stageVideoRef = useRef<HTMLDivElement | null>(null);
  const viewedIdsRef = useRef<Set<string>>(new Set());

  const filteredTrailers = useMemo(
    () =>
      genreFilter === "all"
        ? trailers
        : trailers.filter((t) => t.genre === genreFilter),
    [trailers, genreFilter]
  );

  const activeTrailer =
    trailers.find((t) => t.id === selectedId) ||
    filteredTrailers[0] ||
    trailers[0] ||
    null;

  useEffect(() => {
    if (!currentUser || !activeTrailer?.id) return;
    if (viewedIdsRef.current.has(activeTrailer.id)) return;
    viewedIdsRef.current.add(activeTrailer.id);
    const targetId = activeTrailer.id;
    const supabase = createClient();
    void supabase
      .rpc("trc_increment_media_view", { p_kind: "trailer", p_id: targetId })
      .then(({ data, error: rpcErr }) => {
        if (rpcErr || typeof data !== "number") return;
        setTrailers((prev) =>
          prev.map((item) =>
            item.id === targetId ? { ...item, views_count: data } : item
          )
        );
      });
  }, [currentUser, activeTrailer?.id]);

  async function handleTrailerVideoSelected(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVideo(true);
    setVideoUploadProgress(2);
    setError(null);
    try {
      const uploaded = await uploadClanMedia(file, "trailer", {
        onProgress: (pct) => setVideoUploadProgress(pct),
      });
      if (uploaded.mediaType !== "video") {
        throw new Error("Please select an actual video file (MP4, WebM, or MOV).");
      }
      setVideoFileUrl(uploaded.url);
      setVideoDuration(uploaded.durationSeconds);
      if (uploaded.thumbnailUrl && (!posterFileUrl || posterIsAutoFrame)) {
        setPosterFileUrl(uploaded.thumbnailUrl);
        setPosterIsAutoFrame(true);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not upload trailer video"
      );
    } finally {
      setUploadingVideo(false);
      e.target.value = "";
    }
  }

  async function handlePosterFileSelected(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPoster(true);
    setError(null);
    try {
      const uploaded = await uploadClanMedia(file, "trailer");
      setPosterFileUrl(uploaded.url);
      setPosterIsAutoFrame(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not upload poster image"
      );
    } finally {
      setUploadingPoster(false);
      e.target.value = "";
    }
  }

  async function handlePublishTrailer(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || !canUpload) return;
    if (!videoFileUrl) {
      setError("Please upload an actual trailer video file from your device.");
      return;
    }
    if (!fullMovieUrl.trim()) {
      setError(
        "Please enter the YouTube / Full Movie link where viewers can watch the full movie."
      );
      return;
    }

    setPublishing(true);
    setError(null);
    const supabase = createClient();

    const { data, error: insErr } = await supabase
      .from("movie_trailers")
      .insert({
        uploaded_by: currentUser.id,
        title: title.trim(),
        genre,
        synopsis: synopsis.trim(),
        starring_or_director: starring.trim() || null,
        release_badge: releaseBadge,
        video_file_url: videoFileUrl,
        poster_file_url: posterFileUrl,
        duration_seconds: videoDuration,
        full_movie_url: fullMovieUrl.trim(),
        cta_label: ctaLabel.trim() || "Watch Full Movie on YouTube",
        is_featured: isFeatured,
      })
      .select(
        "*, uploader:profiles!movie_trailers_uploaded_by_fkey(username, display_name, avatar_url, role)"
      )
      .single();

    setPublishing(false);
    if (insErr) {
      setError(insErr.message);
      return;
    }

    if (data) {
      const created = data as MovieTrailer;
      setTrailers((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setTitle("");
      setStarring("");
      setSynopsis("");
      setFullMovieUrl("");
      setVideoFileUrl(null);
      setPosterFileUrl(null);
      setVideoDuration(null);
      setShowStudio(false);
      router.refresh();
    }
  }

  function handleWatchFullMovieClick(trailer: MovieTrailer) {
    const supabase = createClient();
    void supabase
      .rpc("record_trailer_engagement", {
        p_trailer_id: trailer.id,
        p_event: "youtube_click",
      })
      .then(() => {});
    setTrailers((prev) =>
      prev.map((t) =>
        t.id === trailer.id
          ? { ...t, youtube_clicks_count: t.youtube_clicks_count + 1 }
          : t
      )
    );
  }

  async function toggleLikeTrailer(trailer: MovieTrailer) {
    if (!currentUser) {
      setRegModalOpen(true);
      return;
    }
    const alreadyLiked = likedIds.has(trailer.id);
    const supabase = createClient();

    if (alreadyLiked) {
      setLikedIds((prev) => {
        const next = new Set(prev);
        next.delete(trailer.id);
        return next;
      });
      setTrailers((prev) =>
        prev.map((t) =>
          t.id === trailer.id
            ? { ...t, likes_count: Math.max(0, t.likes_count - 1) }
            : t
        )
      );
      await supabase
        .from("movie_trailer_likes")
        .delete()
        .eq("trailer_id", trailer.id)
        .eq("user_id", currentUser.id);
    } else {
      setLikedIds((prev) => new Set([...prev, trailer.id]));
      setTrailers((prev) =>
        prev.map((t) =>
          t.id === trailer.id ? { ...t, likes_count: t.likes_count + 1 } : t
        )
      );
      await supabase.from("movie_trailer_likes").insert({
        trailer_id: trailer.id,
        user_id: currentUser.id,
      });
    }
  }

  async function toggleFeatured(trailer: MovieTrailer) {
    if (!canUpload) return;
    const supabase = createClient();
    const nextVal = !trailer.is_featured;
    const { error: upErr } = await supabase
      .from("movie_trailers")
      .update({ is_featured: nextVal })
      .eq("id", trailer.id);
    if (!upErr) {
      setTrailers((prev) =>
        prev.map((t) =>
          t.id === trailer.id ? { ...t, is_featured: nextVal } : t
        )
      );
      router.refresh();
    }
  }

  async function handleDeleteTrailer(trailerId: string) {
    if (!canDelete) return;
    setError(null);
    const supabase = createClient();
    const { error: delErr } = await supabase
      .from("movie_trailers")
      .delete()
      .eq("id", trailerId);
    if (delErr) {
      setError(delErr.message);
      return;
    }
    setConfirmDeleteId(null);
    setTrailers((prev) => prev.filter((t) => t.id !== trailerId));
    router.refresh();
  }

  return (
    <div className="space-y-7">
      {/* Cinema Premiere Header */}
      <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Clapperboard className="h-3.5 w-3.5" /> TRC Cinema &amp; Premieres
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Official Movie Trailers &amp; Full-Movie Premieres
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Watch official movie trailers directly on The Remnant Clan — if a
            story grabs you, click straight through to watch the full movie on
            YouTube!
          </p>
        </div>

        {canUpload && (
          <button
            type="button"
            onClick={() => setShowStudio((v) => !v)}
            className="trc-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Upload Movie Trailer File</span>
          </button>
        )}
      </section>

      {/* Movie Trailer File Upload Studio (Strictly Actual File Uploads for Video & Poster) */}
      {showStudio && canUpload && (
        <form
          onSubmit={handlePublishTrailer}
          className="trc-sheet rounded-2xl p-5 sm:p-7 space-y-4 border-[var(--trc-blue)]/35 relative"
        >
          <button
            type="button"
            onClick={() => setShowStudio(false)}
            aria-label="Close trailer upload studio"
            className="absolute right-4 top-4 rounded-full p-1.5 text-zinc-400 hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div>
            <div className="trc-eyebrow inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" /> Movie Trailer Upload Studio · Cloudinary Adaptive Video CDN
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Upload the actual MP4/WebM/MOV trailer file from your computer or
              phone (streams natively on TRC via Cloudinary CDN), then attach
              the YouTube link for the full movie.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Dual Actual File Dropzones: Trailer Video File + Poster Image File */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                1. Trailer Video File (MP4, WebM or MOV · Plays Natively) *
              </label>
              <label className="trc-empty flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition hover:border-amber-400 min-h-[150px]">
                {uploadingVideo ? (
                  <div className="w-full max-w-xs space-y-2">
                    <span className="inline-flex items-center justify-center gap-2 text-xs font-bold text-amber-300">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Uploading Trailer Video ({videoUploadProgress}%)...
                    </span>
                    <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-200"
                        style={{ width: `${Math.max(4, videoUploadProgress)}%` }}
                      />
                    </div>
                  </div>
                ) : videoFileUrl ? (
                  <div className="w-full space-y-2">
                    <video
                      src={videoFileUrl}
                      controls
                      preload="metadata"
                      className="w-full max-h-40 rounded-xl bg-black"
                    />
                    <div className="text-[11px] font-extrabold text-emerald-300">
                      ✓ Trailer Video File Ready{" "}
                      {videoDuration ? `(${videoDuration}s)` : ""} · Click to
                      replace file
                    </div>
                  </div>
                ) : (
                  <>
                    <Upload className="h-6 w-6 text-amber-300" />
                    <span className="text-xs font-extrabold text-white">
                      Select Trailer Video File From Device
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      Actual video file upload only (up to 100MB+ HD / 10 mins)
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={handleTrailerVideoSelected}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                2. Movie Poster / Cover Image File (Optional · Auto-Frames Video)
              </label>
              <label className="trc-empty flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition hover:border-amber-400 min-h-[150px]">
                {uploadingPoster ? (
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-amber-300">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Uploading Poster File...
                  </span>
                ) : posterFileUrl ? (
                  <div className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={posterFileUrl}
                      alt="Uploaded poster"
                      className="h-28 rounded-xl object-cover mx-auto border border-amber-400/40"
                    />
                    <div className="text-[11px] font-extrabold text-emerald-300">
                      {posterIsAutoFrame
                        ? "✓ Auto-Extracted HD Frame · Click to upload custom poster"
                        : "✓ Custom Poster Image Ready · Click to replace"}
                    </div>
                  </div>
                ) : (
                  <>
                    <ImagePlus className="h-6 w-6 text-zinc-300" />
                    <span className="text-xs font-extrabold text-white">
                      Select Movie Poster Image File
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      JPG, PNG or WebP (or auto-extracted from trailer video)
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePosterFileSelected}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Movie Title *"
              className="trc-field"
            />
            <select
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="trc-field"
            >
              {GENRES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <select
              value={releaseBadge}
              onChange={(e) => setReleaseBadge(e.target.value)}
              className="trc-field"
            >
              {RELEASE_BADGES.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={starring}
              onChange={(e) => setStarring(e.target.value)}
              placeholder="Starring / Producer / Director"
              className="trc-field"
            />
            <input
              type="url"
              required
              value={fullMovieUrl}
              onChange={(e) => setFullMovieUrl(e.target.value)}
              placeholder="Full Movie Destination Link (e.g. https://youtube.com/watch?v=...) *"
              className="trc-field"
            />
            <input
              type="text"
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="Button Label (Watch Full Movie on YouTube)"
              className="trc-field"
            />
          </div>

          <textarea
            rows={2}
            required
            value={synopsis}
            onChange={(e) => setSynopsis(e.target.value)}
            placeholder="Movie storyline / synopsis..."
            className="trc-field w-full"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="accent-amber-400"
              />
              <span>Feature on TRC Homepage Cinema Spotlight</span>
            </label>

            <button
              type="submit"
              disabled={
                publishing || uploadingVideo || uploadingPoster || !videoFileUrl
              }
              className="trc-gold-btn rounded-xl px-6 py-2.5 text-xs cursor-pointer disabled:opacity-50"
            >
              {publishing
                ? "Publishing Premiere..."
                : "Publish Movie Trailer to Platform"}
            </button>
          </div>
        </form>
      )}

      {/* Main Cinema Stage Player */}
      {activeTrailer ? (
        <section className="trc-card-glow rounded-3xl overflow-hidden border border-amber-400/40">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div
              ref={stageVideoRef}
              className="lg:col-span-8 bg-black flex items-center justify-center relative"
            >
              <GatedVideoPlayer
                key={activeTrailer.id}
                src={activeTrailer.video_file_url}
                poster={
                  activeTrailer.poster_file_url &&
                  !isFillerMedia(activeTrailer.poster_file_url)
                    ? activeTrailer.poster_file_url
                    : null
                }
                isRegistered={Boolean(currentUser)}
                className="w-full aspect-video max-h-[520px] bg-black object-contain"
              />
            </div>

            <div
              data-surface="dark"
              className="lg:col-span-4 p-5 sm:p-6 flex flex-col justify-between space-y-4 bg-gradient-to-b from-[#121018] to-[#09090d] text-[#F4F6F8]"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-rose-600/90 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                    {activeTrailer.release_badge}
                  </span>
                  <span className="rounded-full border border-amber-400/35 bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                    {activeTrailer.genre}
                  </span>
                </div>

                <h2 className="font-display text-xl font-bold leading-tight text-white sm:text-2xl">
                  {activeTrailer.title}
                </h2>

                {activeTrailer.starring_or_director && (
                  <div className="text-xs font-semibold text-amber-300">
                    {activeTrailer.starring_or_director}
                  </div>
                )}

                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  {activeTrailer.synopsis}
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    <Eye className="h-3.5 w-3.5 text-amber-300" />
                    <strong className="text-white">
                      {activeTrailer.views_count.toLocaleString()}
                    </strong>{" "}
                    plays
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Heart className="h-3.5 w-3.5 text-rose-400" />
                    <strong className="text-white">
                      {activeTrailer.likes_count.toLocaleString()}
                    </strong>{" "}
                    likes
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ExternalLink className="h-3.5 w-3.5 text-emerald-400" />
                    <strong className="text-emerald-300">
                      {activeTrailer.youtube_clicks_count.toLocaleString()}
                    </strong>{" "}
                    full-movie clicks
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 pt-3">
                <a
                  href={activeTrailer.full_movie_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleWatchFullMovieClick(activeTrailer)}
                  className="w-full trc-gold-btn inline-flex items-center justify-center gap-2 rounded-2xl py-3.5 px-4 text-xs sm:text-sm font-black shadow-lg"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>{activeTrailer.cta_label}</span>
                  <ExternalLink className="h-4 w-4" />
                </a>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleLikeTrailer(activeTrailer)}
                    className={`flex-1 cursor-pointer text-xs font-bold ${
                      likedIds.has(activeTrailer.id)
                        ? "inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-400 bg-rose-500/20 py-2.5 text-rose-200"
                        : "trc-btn-quiet"
                    }`}
                  >
                    <Heart
                      className={`h-4 w-4 ${
                        likedIds.has(activeTrailer.id)
                          ? "fill-rose-400 text-rose-400"
                          : ""
                      }`}
                    />
                    <span>
                      {likedIds.has(activeTrailer.id)
                        ? "Liked Trailer"
                        : "Like This Trailer"}
                    </span>
                  </button>

                  {canUpload && (
                    <button
                      type="button"
                      onClick={() => void toggleFeatured(activeTrailer)}
                      title="Toggle Homepage Spotlight"
                      aria-label="Toggle Homepage Spotlight"
                      className={`cursor-pointer text-xs font-bold ${
                        activeTrailer.is_featured
                          ? "rounded-xl border border-amber-400 bg-amber-400/20 px-3 py-2.5 text-amber-200"
                          : "trc-btn-quiet"
                      }`}
                    >
                      <Star className="h-4 w-4" />
                    </button>
                  )}

                  {canDelete &&
                    (confirmDeleteId === activeTrailer.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDeleteTrailer(activeTrailer.id)}
                          className="rounded-xl border border-rose-500 bg-rose-600 px-2.5 py-2 text-[11px] font-extrabold text-white cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-xl border border-white/20 px-2.5 py-2 text-[11px] font-bold text-zinc-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(activeTrailer.id)}
                        title="Delete trailer"
                        aria-label="Delete trailer"
                        className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <EmptyState
          eyebrow="Trailers"
          title="Cinema Screening Room Ready"
          description={
            canUpload
              ? "Upload your first trailer video file above and link its full movie on YouTube."
              : "Official movie trailers uploaded by TRC Leadership will play right here."
          }
        />
      )}

      {/* Genre Filters & More Trailers */}
      {trailers.length > 0 && (
        <section className="space-y-4">
          <div className="trc-chip-row">
            <button
              type="button"
              onClick={() => setGenreFilter("all")}
              className={`shrink-0 cursor-pointer text-xs font-bold ${
                genreFilter === "all"
                  ? "rounded-xl bg-[var(--trc-blue)] px-3.5 py-2 text-[var(--trc-blue-ink)]"
                  : "trc-btn-quiet"
              }`}
            >
              All Trailers ({trailers.length})
            </button>
            {GENRES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGenreFilter(g)}
                className={`shrink-0 cursor-pointer text-xs font-bold ${
                  genreFilter === g
                    ? "rounded-xl bg-[var(--trc-blue)] px-3.5 py-2 text-[var(--trc-blue-ink)]"
                    : "trc-btn-quiet"
                }`}
              >
                {g}
              </button>
            ))}
          </div>

          {filteredTrailers.length === 0 ? (
            <EmptyState
              eyebrow="Trailers"
              title={`No trailers in ${genreFilter}`}
              description="Switch back to All Trailers to browse every premiere."
              actionLabel="Show All Trailers"
              onAction={() => setGenreFilter("all")}
            />
          ) : (
          <div className="trc-card rounded-3xl p-5 sm:p-6">
            {filteredTrailers.map((tr) => {
              const isSelected = activeTrailer?.id === tr.id;
              return (
                <div
                  key={tr.id}
                  className={`trc-row overflow-hidden flex flex-col justify-between transition ${
                    isSelected
                      ? "border-amber-400"
                      : "hover:border-amber-400/45"
                  }`}
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(tr.id);
                        stageVideoRef.current?.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        });
                      }}
                      className="w-full relative aspect-video bg-black overflow-hidden block cursor-pointer"
                    >
                      {tr.poster_file_url && !isFillerMedia(tr.poster_file_url) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={tr.poster_file_url}
                          alt={tr.title}
                          loading="lazy"
                          className="h-full w-full object-cover opacity-85"
                        />
                      ) : (
                        <div className="h-full w-full bg-[#120e09]" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-center justify-center">
                        <span className="h-11 w-11 rounded-full bg-amber-400/95 text-black flex items-center justify-center shadow-lg">
                          <Play className="h-5 w-5 fill-current ml-0.5" />
                        </span>
                      </div>
                      <span className="absolute left-3 top-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                        {tr.genre}
                      </span>
                    </button>

                    <div className="p-4 space-y-1.5">
                      <h3 className="font-display text-sm font-bold text-white line-clamp-1">
                        {tr.title}
                      </h3>
                      <p className="text-xs text-zinc-400 line-clamp-2">
                        {tr.synopsis}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 pb-4 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-400">
                      {tr.views_count} plays · {tr.likes_count} ♥
                    </span>
                    <a
                      href={tr.full_movie_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => handleWatchFullMovieClick(tr)}
                      className="trc-btn-quiet !min-h-0 !px-3 !py-1.5 text-[11px]"
                    >
                      <span>Watch Full Movie</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </section>
      )}

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason="save and heart your favorite Movie Trailers on The Remnant Clan"
      />
    </div>
  );
}
