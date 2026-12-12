"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Film,
  ImagePlus,
  Images,
  Link2,
  Loader2,
  Send,
  UploadCloud,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  uploadClanMediaBatch,
  type UploadedMediaResult,
} from "@/lib/upload-media";
import { resolvePublicMediaUrl } from "@/lib/public-profile";
import type { Profile } from "@/types/database";
import { canPublishControlledPosts, ROLE_META } from "@/lib/clan-config";

const MAX_ALBUM_ITEMS = 8;

export function MediaComposer({
  currentUser,
  affiliateScope,
}: {
  currentUser: Profile | null;
  affiliateScope?: {
    affiliateId: string;
    communityName: string;
    canPublish: boolean;
  };
}) {
  const router = useRouter();
  const [caption, setCaption] = useState("");
  const [albumTitle, setAlbumTitle] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [showCta, setShowCta] = useState(false);
  const [showAlbum, setShowAlbum] = useState(false);
  const [uploadedItems, setUploadedItems] = useState<UploadedMediaResult[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadCountLabel, setUploadCountLabel] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allowed = affiliateScope
    ? Boolean(currentUser && affiliateScope.canPublish)
    : Boolean(currentUser && canPublishControlledPosts(currentUser.role));

  if (!currentUser || !allowed) {
    return null;
  }

  async function processFiles(files: File[]) {
    if (!files.length) return;
    const remainingSlots = Math.max(0, MAX_ALBUM_ITEMS - uploadedItems.length);
    if (remainingSlots <= 0) {
      setError(`An album or post can include up to ${MAX_ALBUM_ITEMS} photos/videos.`);
      return;
    }

    const batch = files.slice(0, remainingSlots);
    setError(null);
    setUploading(true);
    setUploadProgress(2);
    setUploadCountLabel(`0 / ${batch.length}`);

    try {
      const results = await uploadClanMediaBatch(batch, "feed", {
        maxFiles: remainingSlots,
        onProgress: (pct, done, total) => {
          setUploadProgress(pct);
          setUploadCountLabel(`${done} / ${total}`);
        },
      });
      setUploadedItems((prev) => {
        const next = [...prev, ...results];
        if (next.length > 1) {
          setShowAlbum(true);
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Media upload failed");
    } finally {
      setUploading(false);
      setUploadProgress(0);
      setUploadCountLabel("");
    }
  }

  async function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    await processFiles(files);
  }

  async function handleDrop(e: React.DragEvent<HTMLFormElement>) {
    e.preventDefault();
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      await processFiles(files);
    }
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!caption.trim() && uploadedItems.length === 0) return;

    setPublishing(true);
    setError(null);
    const supabase = createClient();

    try {
      let albumId: string | null = null;
      if (showAlbum && albumTitle.trim()) {
        const { data: album, error: albumErr } = await supabase
          .from("albums")
          .insert({
            author_id: currentUser!.id,
            affiliate_id: affiliateScope?.affiliateId ?? null,
            title: albumTitle.trim(),
            cover_url: uploadedItems[0]?.url ?? null,
          })
          .select("id")
          .single();
        if (albumErr) throw albumErr;
        albumId = album.id;
      }

      const hasVideo = uploadedItems.some((m) => m.mediaType === "video");
      const postType = hasVideo
        ? "video"
        : uploadedItems.length > 1 || albumId
          ? "album"
          : uploadedItems.length === 1
            ? "photo"
            : "announcement";

      const { data: post, error: postErr } = await supabase
        .from("posts")
        .insert({
          author_id: currentUser!.id,
          affiliate_id: affiliateScope?.affiliateId ?? null,
          album_id: albumId,
          caption: caption.trim(),
          post_type: postType,
          sponsor_cta_label: affiliateScope ? null : ctaLabel.trim() || null,
          sponsor_cta_url: affiliateScope ? null : ctaUrl.trim() || null,
        })
        .select("id")
        .single();

      if (postErr) throw postErr;

      if (uploadedItems.length > 0) {
        const mediaRows = uploadedItems.map((item, index) => ({
          post_id: post.id,
          album_id: albumId,
          media_url: item.url,
          thumbnail_url: item.thumbnailUrl ?? null,
          media_type: item.mediaType,
          duration_seconds: item.durationSeconds,
          storage_provider: item.provider,
          sort_order: index,
        }));
        const { error: mediaErr } = await supabase.from("post_media").insert(mediaRows);
        if (mediaErr) throw mediaErr;
      }

      setCaption("");
      setAlbumTitle("");
      setCtaLabel("");
      setCtaUrl("");
      setUploadedItems([]);
      setShowAlbum(false);
      setShowCta(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish post");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <form
      onSubmit={handlePublish}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
      className={`trc-card-glow rounded-2xl p-4 sm:p-5 mb-6 transition ${
        dragActive ? "ring-2 ring-amber-400 border-amber-400" : ""
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-white">
            {affiliateScope
              ? `Publish to ${affiliateScope.communityName}`
              : "Publish to Clan Feed"}
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
              ROLE_META[currentUser.role].badgeClass
            }`}
          >
            {ROLE_META[currentUser.role].shortBadge} · Controlled Posting
          </span>
        </div>
        <span className="text-[11px] text-zinc-400">
          Up to {MAX_ALBUM_ITEMS} Photos (Auto-WebP) &amp; ≤2-Min Videos
        </span>
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      <textarea
        rows={3}
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder={`Share an update, business spotlight, multi-photo album, or 2-minute video clip as ${currentUser.display_name}… (or drag & drop pictures here)`}
        className="trc-field"
      />

      {uploading ? (
        <div className="mt-2.5 rounded-xl border border-amber-400/35 bg-amber-400/10 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-amber-200">
            <span className="inline-flex items-center gap-1.5">
              <UploadCloud className="h-3.5 w-3.5 animate-bounce" />
              Optimizing &amp; uploading pictures ({uploadCountLabel})
            </span>
            <span className="font-mono tabular-nums">{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/40">
            <div
              className="h-full rounded-full bg-amber-400 transition-all duration-200"
              style={{ width: `${Math.max(5, uploadProgress)}%` }}
            />
          </div>
        </div>
      ) : null}

      {showAlbum && (
        <div className="mt-2.5">
          <input
            type="text"
            value={albumTitle}
            onChange={(e) => setAlbumTitle(e.target.value)}
            placeholder="Photo Album Title (e.g. Friday Box Championship Highlights)"
            className="trc-field"
          />
        </div>
      )}

      {showCta && (
        <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={ctaLabel}
            onChange={(e) => setCtaLabel(e.target.value)}
            placeholder="Action Button Text (e.g. Shop Collection / Follow on TikTok)"
            className="trc-field"
          />
          <input
            type="url"
            value={ctaUrl}
            onChange={(e) => setCtaUrl(e.target.value)}
            placeholder="Target URL (https://...)"
            className="trc-field"
          />
        </div>
      )}

      {uploadedItems.length > 0 && (
        <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2">
          {uploadedItems.map((item, i) => {
            const src = resolvePublicMediaUrl(item.url) ?? item.url;
            return (
              <div
                key={`${item.url}-${i}`}
                className="relative aspect-square rounded-xl overflow-hidden border border-amber-400/30 bg-black"
              >
                {item.mediaType === "video" ? (
                  <video src={src} className="h-full w-full object-cover" muted />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={src}
                    alt={`Uploaded item ${i + 1}`}
                    onError={(e) => {
                      if (item.fallbackUrl && e.currentTarget.src !== item.fallbackUrl) {
                        e.currentTarget.src = item.fallbackUrl;
                      }
                    }}
                    className="h-full w-full object-cover"
                  />
                )}
                <span className="absolute left-1.5 bottom-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                  #{i + 1}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setUploadedItems((prev) => prev.filter((_, idx) => idx !== i))
                  }
                  aria-label="Remove uploaded item"
                  className="absolute right-1.5 top-1.5 rounded-full bg-black/80 p-1 text-white hover:bg-rose-600 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
        <div className="flex flex-wrap items-center gap-2">
          <label className="trc-btn-quiet cursor-pointer">
            <ImagePlus className="h-3.5 w-3.5 text-amber-300" />
            <span>Photos / Album</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif"
              multiple
              disabled={uploading}
              onChange={handleFilesSelected}
              className="hidden"
            />
          </label>

          <label className="trc-btn-quiet cursor-pointer">
            <Film className="h-3.5 w-3.5 text-rose-400" />
            <span>≤2-Min Video</span>
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              disabled={uploading}
              onChange={handleFilesSelected}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setShowAlbum(!showAlbum)}
            className={`cursor-pointer text-xs font-semibold ${
              showAlbum
                ? "inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-amber-200"
                : "trc-btn-quiet"
            }`}
          >
            <Images className="h-3.5 w-3.5" />
            <span>Album Title</span>
          </button>

          {!affiliateScope && (
            <button
              type="button"
              onClick={() => setShowCta(!showCta)}
              className={`cursor-pointer text-xs font-semibold ${
                showCta
                  ? "inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-amber-200"
                  : "trc-btn-quiet"
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>Promo Link</span>
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={uploading || publishing || (!caption.trim() && !uploadedItems.length)}
          className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
        >
          {uploading || publishing ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{uploading ? `Uploading ${uploadProgress}%…` : "Publishing..."}</span>
            </>
          ) : (
            <>
              <Send className="h-3.5 w-3.5" />
              <span>Publish Post</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
