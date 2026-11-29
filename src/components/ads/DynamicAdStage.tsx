"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  Sparkles,
  Megaphone,
  ChevronRight,
  X,
  ArrowUpRight,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { AdCampaign } from "@/types/database";

const DISPLAY_DURATION_MS = 6800;
const COLLAPSE_PAUSE_MS = 2400;

export function DynamicAdStage({ campaigns }: { campaigns: AdCampaign[] }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [visible, setVisible] = useState(true);
  const [hovered, setHovered] = useState(false);

  // Floating Lower-Third Auto-Appearing / Auto-Dismissing Broadcast Ad
  const [toastIdx, setToastIdx] = useState(1);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMuted, setToastMuted] = useState(false);

  const count = campaigns.length;

  // Main Inline Kinetic Billboard: Displays -> Goes Away Smoothly on Its Own -> Re-appears with Next Ad Continuously!
  useEffect(() => {
    if (count === 0 || hovered) return;

    const timer = setTimeout(
      () => {
        if (visible) {
          setVisible(false);
        } else {
          setActiveIdx((prev) => (prev + 1) % count);
          setVisible(true);
        }
      },
      visible ? DISPLAY_DURATION_MS : COLLAPSE_PAUSE_MS
    );

    return () => clearTimeout(timer);
  }, [visible, activeIdx, hovered, count]);

  // Track ad impressions whenever a new slide becomes visible
  useEffect(() => {
    if (!visible || count === 0) return;
    const current = campaigns[activeIdx % count];
    if (!current) return;
    const supabase = createClient();
    supabase
      .rpc("track_ad_interaction", {
        p_campaign_id: current.id,
        p_event_type: "impression",
      })
      .then(() => {});
  }, [activeIdx, visible, campaigns, count]);

  // Secondary Floating Broadcast Ad Toast: Slides in on its own -> Goes away on its own -> Cycles continuously!
  useEffect(() => {
    if (count === 0 || toastMuted) return;

    const initialDelay = setTimeout(() => {
      setToastVisible(true);
    }, 3200);

    return () => clearTimeout(initialDelay);
  }, [count, toastMuted]);

  useEffect(() => {
    if (count === 0 || toastMuted) return;

    const cycle = setTimeout(
      () => {
        if (toastVisible) {
          setToastVisible(false);
        } else {
          setToastIdx((prev) => (prev + 1) % count);
          setToastVisible(true);
        }
      },
      toastVisible ? 5800 : 7500
    );

    return () => clearTimeout(cycle);
  }, [toastVisible, toastIdx, count, toastMuted]);

  if (count === 0) return null;

  const current = campaigns[activeIdx % count];
  const toastAd = campaigns[toastIdx % count];

  function recordClick(campaignId: string) {
    const supabase = createClient();
    supabase.rpc("track_ad_interaction", {
      p_campaign_id: campaignId,
      p_event_type: "click",
    });
  }

  return (
    <>
      {/* 1. Self-Appearing & Self-Dismissing Front-Page Kinetic Billboard */}
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="relative"
      >
        <div
          className={`transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] overflow-hidden ${
            visible
              ? "max-h-[420px] opacity-100 translate-y-0 scale-100"
              : "max-h-11 opacity-85 translate-y-0 scale-[0.99]"
          }`}
        >
          {visible ? (
            <div className="relative overflow-hidden rounded-3xl border border-amber-400/40 bg-[#0b0b12] shadow-[0_20px_60px_-15px_rgba(230,185,83,0.22)]">
              {/* Animated Top Auto-Dismiss Progress Bar */}
              <div className="h-1 w-full bg-white/10 overflow-hidden">
                {!hovered && (
                  <div
                    key={`${current.id}-${activeIdx}`}
                    style={{ animationDuration: `${DISPLAY_DURATION_MS}ms` }}
                    className="h-full w-full bg-gradient-to-r from-amber-300 via-amber-500 to-rose-500 animate-ad-progress"
                  />
                )}
              </div>

              {/* Ambient Background Image Blur + Crisp Split View */}
              <div className="relative grid grid-cols-1 md:grid-cols-12 items-center">
                {current.media_url && (
                  <div className="md:col-span-5 h-48 md:h-60 relative overflow-hidden bg-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={current.media_url}
                      alt={current.brand_name}
                      className="h-full w-full object-cover transition-transform duration-[6500ms] ease-out scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-[#0b0b12] hidden md:block" />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b12] via-transparent to-transparent md:hidden" />

                    <span className="absolute left-3.5 top-3.5 inline-flex items-center gap-1.5 rounded-full bg-black/75 backdrop-blur-md border border-amber-400/45 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-amber-300">
                      <Sparkles className="h-3 w-3" /> {current.tier} SPOTLIGHT
                    </span>
                  </div>
                )}

                <div
                  className={`${
                    current.media_url ? "md:col-span-7" : "md:col-span-12"
                  } p-5 sm:p-7 flex flex-col justify-between`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="inline-flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                          <Megaphone className="h-3 w-3" /> {current.brand_name}
                        </span>
                        <span className="text-[10px] text-zinc-400 uppercase tracking-wider">
                          Auto-Rotating Billboard · {activeIdx + 1}/{count}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setVisible(false)}
                        className="text-[10px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Hide Now ×
                      </button>
                    </div>

                    <h3 className="text-lg sm:text-2xl font-black text-white leading-snug tracking-tight">
                      {current.headline}
                    </h3>
                    <p className="mt-2 text-xs sm:text-sm text-zinc-300 leading-relaxed line-clamp-2">
                      {current.body}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <a
                        href={current.target_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => recordClick(current.id)}
                        className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm"
                      >
                        <span>{current.cta_label}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>

                      <Link
                        href="/advertise"
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-zinc-200 hover:border-amber-400/40 hover:text-amber-200 transition"
                      >
                        <span>Place Your Advert</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    {/* Sleek Campaign Indicator Dots */}
                    <div className="flex items-center gap-1.5">
                      {campaigns.map((c, idx) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setActiveIdx(idx);
                            setVisible(true);
                          }}
                          aria-label={`View ad ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            idx === activeIdx % count
                              ? "w-6 bg-amber-400"
                              : "w-1.5 bg-white/25 hover:bg-white/50"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Sleek Minimal Pulse Strip while Collapsed Between Auto-Transitions */
            <button
              type="button"
              onClick={() => setVisible(true)}
              className="w-full h-10 rounded-2xl border border-amber-400/20 bg-gradient-to-r from-amber-400/10 via-[#0d0d14] to-rose-500/10 px-4 flex items-center justify-between text-[11px] text-zinc-300 hover:border-amber-400/45 transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                <strong className="text-amber-200">TRC Brand Pulse:</strong> Next partner showcase loading automatically...
              </span>
              <span className="text-amber-300 font-bold shrink-0">Expand →</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Floating Self-Appearing & Self-Dismissing Broadcast Promo Card */}
      {!toastMuted && toastAd && (
        <div
          className={`fixed bottom-20 lg:bottom-6 right-4 z-40 w-[calc(100vw-2rem)] max-w-sm transition-all duration-500 ease-out ${
            toastVisible
              ? "translate-y-0 opacity-100 pointer-events-auto"
              : "translate-y-8 opacity-0 pointer-events-none"
          }`}
        >
          <div className="rounded-2xl border border-amber-400/45 bg-[#0c0c14]/95 backdrop-blur-xl p-3.5 shadow-[0_18px_50px_rgba(0,0,0,0.85)]">
            <div className="flex items-start gap-3">
              {toastAd.media_url && (
                <div className="h-14 w-14 shrink-0 rounded-xl overflow-hidden border border-amber-400/30 bg-black">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={toastAd.media_url}
                    alt={toastAd.brand_name}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[9px] font-black uppercase tracking-widest text-amber-300">
                    Sponsored Flash · {toastAd.brand_name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setToastMuted(true)}
                    aria-label="Dismiss flash ad"
                    className="rounded p-0.5 text-zinc-500 hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-0.5 text-xs font-extrabold text-white line-clamp-1">
                  {toastAd.headline}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <a
                    href={toastAd.target_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => recordClick(toastAd.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-black text-black hover:bg-amber-300 transition"
                  >
                    <span>{toastAd.cta_label}</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </a>
                  <span className="text-[9px] text-zinc-500">Auto-closes</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
