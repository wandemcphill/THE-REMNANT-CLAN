"use client";

import { useState } from "react";
import Link from "next/link";
import { Clapperboard, ExternalLink, Film, Play, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { MovieTrailer } from "@/types/database";
import { GatedVideoPlayer } from "@/components/media/GatedVideoPlayer";
import { isFillerMedia } from "@/lib/presentation";

export function HomeTrailerSpotlight({
  trailers,
  canUpload,
  isRegistered = false,
}: {
  trailers: MovieTrailer[];
  canUpload: boolean;
  isRegistered?: boolean;
}) {
  const [activeIdx, setActiveIdx] = useState(0);

  if (trailers.length === 0) {
    if (!canUpload) return null;
    return (
      <section className="trc-card-glow rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-[var(--trc-blue-soft)] border border-[var(--trc-blue)]/35 p-3 text-[var(--trc-blue)]">
            <Clapperboard className="h-5 w-5" />
          </div>
          <div>
            <div className="font-display text-sm font-bold text-[var(--trc-ink)]">
              Movie Trailer Premiere Stage
            </div>
            <p className="text-xs text-[var(--trc-ink-muted)]">
              Upload an actual movie trailer video file to play natively on the
              homepage and send viewers to the full movie on YouTube.
            </p>
          </div>
        </div>
        <Link
          href="/trailers"
          className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
        >
          <Plus className="h-4 w-4" />
          <span>Upload First Movie Trailer</span>
        </Link>
      </section>
    );
  }

  const current = trailers[activeIdx] || trailers[0];

  function trackYoutubeClick(id: string) {
    const supabase = createClient();
    void supabase
      .rpc("record_trailer_engagement", {
        p_trailer_id: id,
        p_event: "youtube_click",
      })
      .then(() => {});
  }

  return (
    <section className="trc-sheet rounded-2xl overflow-hidden">
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--trc-border)]">
        <div className="trc-eyebrow flex items-center gap-2">
          <Film className="h-4 w-4 text-[var(--trc-flame)]" />
          <span>Official Movie Trailer Spotlight</span>
        </div>
        <Link
          href="/trailers"
          className="text-xs font-bold text-[var(--trc-blue)] hover:underline"
        >
          All Trailers {canUpload ? "& Upload Studio " : ""}→
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-7 bg-black">
          <GatedVideoPlayer
            key={current.id}
            src={current.video_file_url}
            poster={
              current.poster_file_url && !isFillerMedia(current.poster_file_url)
                ? current.poster_file_url
                : null
            }
            isRegistered={isRegistered}
            className="w-full aspect-video max-h-[380px] object-cover bg-black"
          />
        </div>

        <div className="lg:col-span-5 p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[var(--trc-flame)] px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                {current.release_badge}
              </span>
              <span className="text-[11px] font-bold text-[var(--trc-blue)]">
                {current.genre}
              </span>
            </div>
            <h2 className="trc-editorial-title text-lg font-bold text-[var(--trc-ink)] sm:text-xl">
              {current.title}
            </h2>
            {current.starring_or_director && (
              <div className="text-xs text-[var(--trc-blue)] font-semibold">
                {current.starring_or_director}
              </div>
            )}
            <p className="text-xs text-[var(--trc-ink-soft)] leading-relaxed line-clamp-3">
              {current.synopsis}
            </p>
          </div>

          <div className="space-y-2.5">
            <a
              href={current.full_movie_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackYoutubeClick(current.id)}
              className="w-full trc-btn-primary inline-flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-xs font-black"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{current.cta_label}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>

            {trailers.length > 1 && (
              <div className="trc-chip-row pt-1">
                {trailers.map((t, idx) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className={`shrink-0 cursor-pointer text-[11px] font-bold ${
                      idx === activeIdx
                        ? "rounded-xl border border-[var(--trc-border-strong)] bg-[var(--trc-blue-soft)] px-2.5 py-1 text-[var(--trc-blue)]"
                        : "trc-btn-quiet"
                    }`}
                  >
                    {t.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
