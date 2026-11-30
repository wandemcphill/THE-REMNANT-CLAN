"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Clapperboard, ExternalLink, Film, Play, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { MovieTrailer } from "@/types/database";

export function HomeTrailerSpotlight({
  trailers,
  canUpload,
}: {
  trailers: MovieTrailer[];
  canUpload: boolean;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const viewedRef = useRef<Set<string>>(new Set());

  if (trailers.length === 0) {
    if (!canUpload) return null;
    return (
      <section className="trc-card-glow rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-amber-400/15 border border-amber-400/35 p-3 text-amber-300">
            <Clapperboard className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-black text-white">
              Movie Trailer Premiere Stage
            </div>
            <p className="text-xs text-zinc-400">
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

  function trackPlay(id: string) {
    if (viewedRef.current.has(id)) return;
    viewedRef.current.add(id);
    const supabase = createClient();
    void supabase.rpc("record_trailer_engagement", {
      p_trailer_id: id,
      p_event: "view",
    });
  }

  function trackYoutubeClick(id: string) {
    const supabase = createClient();
    void supabase.rpc("record_trailer_engagement", {
      p_trailer_id: id,
      p_event: "youtube_click",
    });
  }

  return (
    <section className="trc-card-glow rounded-3xl overflow-hidden border border-amber-400/40">
      <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 bg-black/40">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
          <Film className="h-4 w-4 text-rose-400" />
          <span>Official Movie Trailer Spotlight</span>
        </div>
        <Link
          href="/trailers"
          className="text-xs font-bold text-amber-200 hover:underline"
        >
          All Trailers {canUpload ? "& Upload Studio " : ""}→
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-7 bg-black">
          <video
            key={current.id}
            src={current.video_file_url}
            poster={current.poster_file_url || undefined}
            controls
            playsInline
            preload="metadata"
            onPlay={() => trackPlay(current.id)}
            className="w-full aspect-video max-h-[380px] object-contain bg-black"
          />
        </div>

        <div className="lg:col-span-5 p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                {current.release_badge}
              </span>
              <span className="text-[11px] font-bold text-amber-300">
                {current.genre}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white">
              {current.title}
            </h2>
            {current.starring_or_director && (
              <div className="text-xs text-amber-200 font-semibold">
                {current.starring_or_director}
              </div>
            )}
            <p className="text-xs text-zinc-300 leading-relaxed line-clamp-3">
              {current.synopsis}
            </p>
          </div>

          <div className="space-y-2.5">
            <a
              href={current.full_movie_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackYoutubeClick(current.id)}
              className="w-full trc-gold-btn inline-flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-xs font-black"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{current.cta_label}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>

            {trailers.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                {trailers.map((t, idx) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                      idx === activeIdx
                        ? "border-amber-400 bg-amber-400/20 text-amber-200"
                        : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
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
