"use client";

import { useState } from "react";
import Link from "next/link";
import { Images, Film, X, ChevronLeft, ChevronRight } from "lucide-react";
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

  return (
    <div className="space-y-8">
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
            <Images className="h-3.5 w-3.5" /> Official Clan Vault
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-black text-white">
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
        <h2 className="text-base font-extrabold text-white flex items-center gap-2">
          <Images className="h-4 w-4 text-amber-300" /> Curated Photo Albums ({albums.length})
        </h2>

        {!albums.some(
          (album) =>
            (Boolean(album.cover_url) && !isFillerMedia(album.cover_url)) ||
            album.media.some((item) => !isFillerMedia(item.media_url))
        ) ? (
          <div className="trc-card rounded-2xl p-8 text-center">
            <p className="text-sm text-zinc-200">
              Highlights will appear here when the clan posts its own photos.
            </p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {albums.map((album) => {
            const realMedia = album.media.filter((item) => !isFillerMedia(item.media_url));
            const previewUrl =
              (album.cover_url && !isFillerMedia(album.cover_url) ? album.cover_url : null) ||
              realMedia[0]?.media_url ||
              null;
            if (!previewUrl) return null;
            return (
              <button
                key={album.id}
                type="button"
                onClick={() => {
                  setActiveAlbum({
                    ...album,
                    media: realMedia.length ? realMedia : album.media,
                  });
                  setSlideIdx(0);
                }}
                className="text-left trc-card rounded-2xl overflow-hidden group hover:border-amber-400/50 transition cursor-pointer"
              >
                <div className="h-48 relative bg-black overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt={album.title}
                    className="h-full w-full object-cover group-hover:scale-105 transition duration-500"
                  />
                  <div className="absolute right-3 top-3 rounded-full bg-black/80 border border-amber-400/40 px-2.5 py-1 text-[10px] font-bold text-amber-300">
                    {realMedia.length || 1} photos
                  </div>
                </div>
                <div className="p-4">
                  <h3 className="text-sm font-extrabold text-white group-hover:text-amber-300">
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
        <h2 className="text-base font-extrabold text-white flex items-center gap-2">
          <Film className="h-4 w-4 text-rose-400" /> Recent Clan Photos &amp; Short Clips
        </h2>
        {visibleClips.length === 0 ? (
          <div className="trc-card rounded-2xl p-8 text-center">
            <p className="text-sm text-zinc-200">Highlights will appear here.</p>
          </div>
        ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {visibleClips.map((item) => (
            <div
              key={item.id}
              className="trc-card rounded-2xl overflow-hidden bg-black aspect-square relative group"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4">
          <div className="relative w-full max-w-3xl trc-card-glow rounded-3xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  {activeAlbum.title}
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Item {slideIdx + 1} of {activeAlbum.media.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveAlbum(null)}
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
