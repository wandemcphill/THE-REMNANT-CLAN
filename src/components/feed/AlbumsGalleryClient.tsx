"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Images, Film, X, ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/ui/StatePrimitives";
import type { PostMedia } from "@/types/database";
import { isFillerMedia } from "@/lib/presentation";
import { GatedVideoPlayer } from "@/components/media/GatedVideoPlayer";

export interface AlbumWithMedia {
  id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  created_at: string;
  author?: {
    username: string;
    display_name: string;
    avatar_url: string | null;
    role: string;
  };
  media: PostMedia[];
}

export function AlbumsGalleryClient({
  albums,
  standaloneClips,
  isRegistered = false,
}: {
  albums: AlbumWithMedia[];
  standaloneClips: (PostMedia & { caption?: string; authorUsername?: string })[];
  isRegistered?: boolean;
}) {
  const [activeAlbum, setActiveAlbum] = useState<AlbumWithMedia | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const visibleClips = standaloneClips.filter((item) => !isFillerMedia(item.media_url));
  const visibleAlbums = albums
    .map((album) => {
      const realMedia = album.media.filter((item) => !isFillerMedia(item.media_url));
      const previewUrl =
        (album.cover_url && !isFillerMedia(album.cover_url) ? album.cover_url : null) ||
        realMedia[0]?.media_url ||
        null;
      return { album, realMedia, previewUrl };
    })
    .filter((entry): entry is { album: AlbumWithMedia; realMedia: PostMedia[]; previewUrl: string } =>
      Boolean(entry.previewUrl)
    );

  useEffect(() => {
    if (!activeAlbum) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setActiveAlbum(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeAlbum]);

  return (
    <div className="space-y-8">
      <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Images className="h-3.5 w-3.5" /> Official Clan Vault
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Photo Albums &amp; 2-Minute Video Highlights
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300">
            Curated multi-photo albums and short highlight reels (≤2 minutes) uploaded by Mumcy Imisi, Chief Moderators, Official Gifters, and Sponsors.
          </p>
        </div>
        <Link
          href="/"
          className="trc-gold-btn rounded-xl px-4 py-2.5 text-xs"
        >
          Upload from HQ Feed →
        </Link>
      </section>

      {/* Photo Albums Grid */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
          <Images className="h-4 w-4 text-amber-300" /> Curated Photo Albums ({visibleAlbums.length})
        </h2>

        {visibleAlbums.length === 0 ? (
          <EmptyState
            title="No clan photos yet"
            description="Highlights will appear here when the clan posts its own photos."
          />
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleAlbums.map(({ album, realMedia, previewUrl }) => {
            const mediaForLightbox: PostMedia[] =
              realMedia.length > 0
                ? realMedia
                : [
                    {
                      id: `cover-${album.id}`,
                      post_id: album.id,
                      album_id: album.id,
                      media_url: previewUrl,
                      media_type: "image",
                      thumbnail_url: previewUrl,
                      duration_seconds: null,
                      storage_provider: "external",
                      sort_order: 0,
                    },
                  ];
            return (
              <button
                key={album.id}
                type="button"
                onClick={() => {
                  setActiveAlbum({
                    ...album,
                    media: mediaForLightbox,
                  });
                  setSlideIdx(0);
                }}
                className="trc-card group cursor-pointer overflow-hidden rounded-3xl text-left transition hover:border-amber-400/50"
              >
                <div className="h-48 relative bg-black overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt={album.title}
                    loading="lazy"
                    className="h-full w-full object-cover group-hover:scale-105 transition duration-500"
                  />
                  <div className="absolute right-3 top-3 rounded-full bg-black/80 border border-amber-400/40 px-2.5 py-1 text-[10px] font-bold text-amber-300">
                    {realMedia.length || 1} photos
                  </div>
                </div>
                <div className="p-4">
                  <h3 className="font-display text-sm font-bold text-white group-hover:text-amber-300">
                    {album.title}
                  </h3>
                  {album.description && (
                    <p className="mt-1 text-xs text-zinc-400 line-clamp-2">
                      {album.description}
                    </p>
                  )}
                  <div className="mt-2.5 text-[11px] text-amber-300 font-semibold">
                    By {album.author?.display_name || "Mumcy Imisi"} · Tap to open album
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Media & Short Clips Vault */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
          <Film className="h-4 w-4 text-rose-400" /> Recent Clan Photos &amp; Short Clips
        </h2>
        {visibleClips.length === 0 ? (
          <EmptyState
            title="No clips yet"
            description="Highlights will appear here."
          />
        ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {visibleClips.map((item) => (
            <div
              key={item.id}
              className="trc-card group relative aspect-square overflow-hidden rounded-3xl"
            >
              {item.media_type === "video" ? (
                <GatedVideoPlayer
                  src={item.media_url}
                  isRegistered={isRegistered}
                  className="h-full w-full object-cover"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.media_url}
                  alt={item.caption || "Clan media"}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              )}
              {item.authorUsername && (
                <Link
                  href={`/profile/${item.authorUsername}`}
                  className="absolute bottom-2 left-2 rounded-full bg-black/80 px-2.5 py-1 text-[10px] font-bold text-amber-200 border border-white/10"
                >
                  @{item.authorUsername}
                </Link>
              )}
            </div>
          ))}
        </div>
        )}
      </section>

      {/* Fullscreen Album Lightbox */}
      {activeAlbum && activeAlbum.media.length > 0 && (
        <div
          data-surface="dark"
          role="dialog"
          aria-modal="true"
          aria-label={activeAlbum.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4"
        >
          <div className="relative w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-3xl border border-white/15 bg-[#121417] text-[#F4F6F8] shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <div>
                <h3 className="font-display text-sm font-bold text-white">
                  {activeAlbum.title}
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Item {slideIdx + 1} of {activeAlbum.media.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveAlbum(null)}
                aria-label="Close album lightbox"
                className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="relative bg-black flex items-center justify-center min-h-[340px] max-h-[70vh]">
              {activeAlbum.media[slideIdx]?.media_type === "video" ? (
                <GatedVideoPlayer
                  src={activeAlbum.media[slideIdx].media_url}
                  isRegistered={isRegistered}
                  className="max-h-[68vh] w-full object-contain"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeAlbum.media[slideIdx]?.media_url}
                  alt=""
                  className="max-h-[68vh] w-full object-contain"
                />
              )}

              {activeAlbum.media.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous item"
                    onClick={() =>
                      setSlideIdx((i) =>
                        i === 0 ? activeAlbum.media.length - 1 : i - 1
                      )
                    }
                    className="absolute left-3 rounded-full bg-black/80 p-2.5 text-white hover:bg-amber-400 hover:text-black cursor-pointer"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next item"
                    onClick={() =>
                      setSlideIdx((i) =>
                        i === activeAlbum.media.length - 1 ? 0 : i + 1
                      )
                    }
                    className="absolute right-3 rounded-full bg-black/80 p-2.5 text-white hover:bg-amber-400 hover:text-black cursor-pointer"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
