"use client";

import { useEffect, useMemo, useState } from "react";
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
import {
  buildSponsorLabel,
  isRenderableAdCreative,
} from "@/lib/monetization/ad-inventory";
import type { AdCampaign } from "@/types/database";

const DISPLAY_DURATION_MS = 6800;
const COLLAPSE_PAUSE_MS = 2400;

export function DynamicAdStage({ campaigns }: { campaigns: AdCampaign[] }) {
  const inventory = useMemo(
    () => campaigns.filter((c) => isRenderableAdCreative(c)),
    [campaigns]
  );
  const [activeIdx, setActiveIdx] = useState(0);
  const [visible, setVisible] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Floating Lower-Third Auto-Appearing / Auto-Dismissing Broadcast Ad
  const [toastIdx, setToastIdx] = useState(1);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMuted, setToastMuted] = useState(false);

  const count = inventory.length;

  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const syncVisibility = () => setTabVisible(document.visibilityState === "visible");
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReducedMotion(mq.matches);
    syncMotion();
    mq.addEventListener("change", syncMotion);

    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
      mq.removeEventListener("change", syncMotion);
    };
  }, []);

  // Main Inline Kinetic Billboard: Displays -> Goes Away Smoothly on Its Own -> Re-appears with Next Ad Continuously!
  useEffect(() => {
    if (count === 0 || hovered || !tabVisible || reducedMotion) return;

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
  }, [visible, activeIdx, hovered, count, tabVisible, reducedMotion]);

  // Track ad impressions whenever a new slide becomes visible in an active foreground tab
  useEffect(() => {
    if (!visible || !tabVisible || count === 0) return;
    const current = inventory[activeIdx % count];
    if (!current) return;
    const supabase = createClient();
    supabase
      .rpc("track_ad_interaction", {
        p_campaign_id: current.id,
        p_event_type: "impression",
      })
      .then(() => {});
  }, [activeIdx, visible, tabVisible, inventory, count]);

  // Secondary Floating Broadcast Ad Toast: Slides in on its own -> Goes away on its own -> Cycles continuously!
  useEffect(() => {
    if (count === 0 || toastMuted || !tabVisible || reducedMotion) return;

    const initialDelay = setTimeout(() => {
      setToastVisible(true);
    }, 3200);

    return () => clearTimeout(initialDelay);
  }, [count, toastMuted, tabVisible, reducedMotion]);

  useEffect(() => {
    if (count === 0 || toastMuted || !tabVisible || reducedMotion) return;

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
  }, [toastVisible, toastIdx, count, toastMuted, tabVisible, reducedMotion]);

  if (count === 0) return null;

  const current = inventory[activeIdx % count];
  const toastAd = inventory[toastIdx % count];
  const currentLabel = buildSponsorLabel({
    brandName: current.brand_name,
    tier: current.tier,
  });
  const toastLabel = buildSponsorLabel({
    brandName: toastAd.brand_name,
    tier: toastAd.tier,
    variant: "flash",
  });

  function recordClick(campaignId: string) {
    const supabase = createClient();
    // postgrest-js builders are lazy thenables — must subscribe or the RPC never sends.
    void supabase
      .rpc("track_ad_interaction", {
        p_campaign_id: campaignId,
        p_event_type: "click",
      })
      .then(() => {});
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
            <div className="trc-sheet relative overflow-hidden rounded-2xl">
              {/* Animated Top Auto-Dismiss Progress Bar */}
              <div className="h-1 w-full bg-[var(--trc-surface-2)] overflow-hidden">
                {!hovered && (
                  <div
                    key={`${current.id}-${activeIdx}`}
                    style={{ animationDuration: `${DISPLAY_DURATION_MS}ms` }}
                    className="h-full w-full bg-gradient-to-r from-[var(--trc-blue)] via-[var(--trc-flame)] to-[var(--trc-mint)] animate-ad-progress"
                  />
                )}
              </div>

              {/* Crisp Editorial Split View */}
              <div className="relative grid grid-cols-1 md:grid-cols-12 items-stretch">
                {current.media_url && (
                  <div className="md:col-span-5 h-48 md:h-auto md:min-h-[220px] relative overflow-hidden bg-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={current.media_url}
                      alt={current.brand_name}
                      className="h-full w-full object-cover transition-transform duration-[6500ms] ease-out scale-105"
                    />
                    <span
                      data-surface="dark"
                      className="absolute left-3.5 top-3.5 inline-flex items-center gap-1.5 rounded-lg bg-black/75 border border-white/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white backdrop-blur-sm"
                    >
                      <Sparkles className="h-3 w-3 text-[#2CEAA3]" /> Sponsored ·{" "}
                      {(current.tier || "partner").toUpperCase()}
                    </span>
                  </div>
                )}

                <div
                  className={`${
                    current.media_url ? "md:col-span-7" : "md:col-span-12"
                  } p-5 sm:p-6 flex flex-col justify-between gap-4`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="inline-flex items-center gap-2">
                        <span className="trc-eyebrow inline-flex items-center gap-1">
                          <Megaphone className="h-3 w-3" /> {currentLabel.badge}
                        </span>
                        <span className="text-[11px] text-[var(--trc-ink-muted)] tabular-nums">
                          Spotlight · {activeIdx + 1}/{count}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setVisible(false)}
                        className="text-[11px] font-semibold text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)] cursor-pointer"
                      >
                        Hide ×
                      </button>
                    </div>

                    <h3 className="trc-editorial-title text-lg font-bold leading-snug tracking-tight text-[var(--trc-ink)] sm:text-2xl">
                      {current.headline}
                    </h3>
                    <p className="mt-2 text-xs sm:text-sm text-[var(--trc-ink-soft)] leading-relaxed line-clamp-2">
                      {current.body}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <a
                        href={current.target_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => recordClick(current.id)}
                        className="trc-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm"
                      >
                        <span>{current.cta_label}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>

                      <Link
                        href="/advertise"
                        className="trc-btn-quiet"
                      >
                        <span>Place Your Advert</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    {/* Sleek Campaign Indicator Dots */}
                    <div className="flex items-center gap-1.5">
                      {inventory.map((c, idx) => (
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
                              ? "w-6 bg-[var(--trc-flame)]"
                              : "w-1.5 bg-[var(--trc-border-strong)] hover:bg-[var(--trc-blue)]"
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
              className="trc-sheet flex w-full cursor-pointer items-center justify-between rounded-2xl px-4 py-2.5 text-xs text-[var(--trc-ink-muted)] hover:border-[var(--trc-blue)] transition"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <span className="h-2 w-2 rounded-full bg-[var(--trc-flame)] animate-ping" />
                <strong className="text-[var(--trc-ink)]">TRC Brand Pulse:</strong> Next partner showcase loading automatically...
              </span>
              <span className="text-[var(--trc-blue)] font-bold shrink-0">Expand →</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Floating Self-Appearing & Self-Dismissing Broadcast Promo Card (Desktop only to prevent mobile viewport crowding) */}
      {!toastMuted && toastAd && (
        <div
          data-surface="dark"
          className={`hidden md:block fixed bottom-5 right-5 z-30 w-80 transition-all duration-500 ease-out ${
            toastVisible
              ? "translate-y-0 opacity-100 pointer-events-auto"
              : "translate-y-8 opacity-0 pointer-events-none"
          }`}
        >
          <div className="rounded-2xl border border-white/15 bg-[#121417]/95 p-3.5 text-[#F4F6F8] shadow-2xl backdrop-blur-md">
            <div className="flex items-start gap-3">
              {toastAd.media_url && (
                <div className="h-14 w-14 shrink-0 rounded-xl overflow-hidden border border-white/20 bg-black">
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
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#2CEAA3] truncate">
                    {toastLabel.badge}
                  </span>
                  <button
                    type="button"
                    onClick={() => setToastMuted(true)}
                    aria-label="Dismiss flash ad"
                    className="rounded p-0.5 text-zinc-400 hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-0.5 font-display text-sm font-bold text-white line-clamp-1">
                  {toastAd.headline}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <a
                    href={toastAd.target_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => recordClick(toastAd.id)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-xl bg-[#FF4D2E] px-2.5 py-1 text-[11px] font-bold text-white whitespace-nowrap shadow-sm transition hover:brightness-110"
                  >
                    <span className="truncate max-w-[130px]">{toastAd.cta_label}</span>
                    <ArrowUpRight className="h-3 w-3 shrink-0" />
                  </a>
                  <span className="text-[10px] text-zinc-400 whitespace-nowrap shrink-0">Auto-closes</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
