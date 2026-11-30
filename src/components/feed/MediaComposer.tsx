"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Film, Images, Send, Link2, X, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia, type UploadedMediaResult } from "@/lib/upload-media";
import type { Profile } from "@/types/database";
import { canPublishControlledPosts, ROLE_META } from "@/lib/clan-config";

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
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allowed = affiliateScope
    ? Boolean(currentUser && affiliateScope.canPublish)
    : Boolean(currentUser && canPublishControlledPosts(currentUser.role));

  if (!currentUser || !allowed) {
    return null;
  }

  async function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setError(null);
    setUploading(true);

    try {
      const results: UploadedMediaResult[] = [];
      for (const file of files.slice(0, 6)) {
        const res = await uploadClanMedia(file, "feed");
        results.push(res);
      }
      setUploadedItems((prev) => [...prev, ...results]);
      if (results.length > 1) {
        setShowAlbum(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Media upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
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
    <form onSubmit={handlePublish} className="trc-card-glow rounded-2xl p-4 sm:p-5 mb-6">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2.5">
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
          Photos, Albums &amp; ≤2-Min Videos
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
        placeholder={`Share an update, business spotlight, photo album, or 2-minute video clip as ${currentUser.display_name}...`}
        className="w-full rounded-xl border border-white/10 bg-black/45 p-3 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
      />

      {showAlbum && (
        <div className="mt-2.5">
          <input
            type="text"
            value={albumTitle}
            onChange={(e) => setAlbumTitle(e.target.value)}
            placeholder="Photo Album Title (e.g. Friday Box Championship Highlights)"
            className="w-full rounded-xl border border-amber-400/30 bg-black/50 px-3 py-2 text-xs text-white"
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
            className="rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
          />
          <input
            type="url"
            value={ctaUrl}
            onChange={(e) => setCtaUrl(e.target.value)}
            placeholder="Target URL (https://...)"
            className="rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
          />
        </div>
      )}

      {uploadedItems.length > 0 && (
        <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2">
          {uploadedItems.map((item, i) => (
            <div
              key={item.url}
              className="relative aspect-square rounded-xl overflow-hidden border border-amber-400/30 bg-black"
            >
              {item.mediaType === "video" ? (
                <video src={item.url} className="h-full w-full object-cover" muted />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.url} alt="" className="h-full w-full object-cover" />
              )}
              <button
                type="button"
                onClick={() =>
                  setUploadedItems((prev) => prev.filter((_, idx) => idx !== i))
                }
                className="absolute right-1.5 top-1.5 rounded-full bg-black/80 p-1 text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 cursor-pointer">
            <ImagePlus className="h-3.5 w-3.5 text-amber-300" />
            <span>Photo / Album</span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleFilesSelected}
              className="hidden"
            />
          </label>

          <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 cursor-pointer">
            <Film className="h-3.5 w-3.5 text-rose-400" />
            <span>≤2-Min Video</span>
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={handleFilesSelected}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setShowAlbum(!showAlbum)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              showAlbum
                ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                : "border-white/10 bg-white/5 text-zinc-300"
            }`}
          >
            <Images className="h-3.5 w-3.5" />
            <span>Album Title</span>
          </button>

          {!affiliateScope && (
            <button
              type="button"
              onClick={() => setShowCta(!showCta)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                showCta
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                  : "border-white/10 bg-white/5 text-zinc-300"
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
              <span>{uploading ? "Uploading Media..." : "Publishing..."}</span>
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
