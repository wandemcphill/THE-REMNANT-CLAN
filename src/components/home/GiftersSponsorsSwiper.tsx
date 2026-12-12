"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Crown,
  Building2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  CheckCircle2,
  ShieldCheck,
  ArrowRight,
  Briefcase,
} from "lucide-react";
import type { Profile } from "@/types/database";
import { EmptyState } from "@/components/ui/StatePrimitives";

const AUTO_SWIPE_INTERVAL_MS = 4300;

export function GiftersSponsorsSwiper({ pillars }: { pillars: Profile[] }) {
  const [filter, setFilter] = useState<"all" | "gifter" | "partner">("all");
  const [pageIdx, setPageIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cardsPerPage, setCardsPerPage] = useState(2);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    function syncViewport() {
      if (window.innerWidth < 768) {
        setCardsPerPage(1);
      } else {
        setCardsPerPage(2);
      }
    }
    syncViewport();
    window.addEventListener("resize", syncViewport);
    return () => window.removeEventListener("resize", syncViewport);
  }, []);

  const filtered = useMemo(() => {
    if (filter === "all") return pillars;
    return pillars.filter((p) => p.role === filter);
  }, [pillars, filter]);

  const pages = useMemo(() => {
    const chunks: Profile[][] = [];
    for (let i = 0; i < filtered.length; i += cardsPerPage) {
      chunks.push(filtered.slice(i, i + cardsPerPage));
    }
    return chunks;
  }, [filtered, cardsPerPage]);

  const totalPages = Math.max(1, pages.length);

  useEffect(() => {
    setPageIdx(0);
  }, [filter, cardsPerPage]);

  // Continuous Page-to-Page Automatic Swiping
  useEffect(() => {
    if (totalPages <= 1 || paused) return;
    const id = setInterval(() => {
      setPageIdx((prev) => (prev + 1) % totalPages);
    }, AUTO_SWIPE_INTERVAL_MS);
    return () => clearInterval(id);
  }, [totalPages, paused]);

  if (pillars.length === 0) return null;

  function prevPage() {
    setPageIdx((p) => (p === 0 ? totalPages - 1 : p - 1));
  }

  function nextPage() {
    setPageIdx((p) => (p + 1) % totalPages);
  }

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="trc-card-glow rounded-3xl p-5 sm:p-7"
    >
      {/* Bold Header & Filter Tabs */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div>
          <div className="trc-eyebrow inline-flex items-center gap-2">
            <Crown className="h-3.5 w-3.5" /> Hall of Honour · Auto-Swiping Showcase
          </div>
          <h2 className="trc-editorial-title mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[var(--trc-ink)]">
            Official <span className="text-[var(--trc-blue)]">Gifters</span> &amp;{" "}
            <span className="text-[var(--trc-flame)]">Program Sponsors</span>
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[var(--trc-ink-muted)]">
            Swiping live across the visionaries, luxury brands, and sponsors powering The Remnant Clan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-1">
            {[
              { id: "all", label: "All Pillars" },
              { id: "gifter", label: "Gifters" },
              { id: "partner", label: "Sponsors" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as "all" | "gifter" | "partner")}
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  filter === tab.id
                    ? "bg-[var(--trc-cta-bg)] text-[var(--trc-cta-ink)] shadow-sm"
                    : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={prevPage}
              aria-label="Previous page"
              className="trc-btn-quiet cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={nextPage}
              aria-label="Next page"
              className="trc-btn-quiet cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Continuous Horizontal Page-to-Page Track */}
      {filtered.length === 0 ? (
        <EmptyState
          eyebrow={filter === "partner" ? "Program Sponsors" : "Official Gifters"}
          title={
            filter === "partner"
              ? "No featured program sponsors yet"
              : "No official gifters in this filter yet"
          }
          description="Switch back to All Pillars or browse the full community directory."
          actionLabel="Show All Pillars"
          onAction={() => setFilter("all")}
        />
      ) : (
      <div
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current === null) return;
          const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
          if (delta > 45) prevPage();
          else if (delta < -45) nextPage();
          touchStartX.current = null;
        }}
        className="overflow-hidden rounded-2xl"
      >
        <div
          style={{ transform: `translateX(-${(pageIdx % totalPages) * 100}%)` }}
          className="flex transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
        >
          {pages.map((group, gIdx) => (
            <div
              key={gIdx}
              className="w-full shrink-0 grid grid-cols-1 md:grid-cols-2 gap-4 px-0.5"
            >
              {group.map((item) => {
                const isGifter = item.role === "gifter";
                return (
                  <Link
                    key={item.id}
                    href={`/profile/${item.username}`}
                    className="trc-card group relative overflow-hidden rounded-2xl p-5 sm:p-6 hover:border-[var(--trc-border-strong)] transition flex flex-col justify-between min-h-[250px]"
                  >
                    <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[var(--trc-blue-soft)] blur-2xl opacity-60 group-hover:opacity-100 transition" />

                    <div>
                      {/* Top Ribbon */}
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-wider border ${
                            isGifter
                              ? "bg-[var(--trc-blue-soft)] text-[var(--trc-blue)] border-[var(--trc-border-strong)]"
                              : "bg-[var(--trc-mint-soft)] text-[var(--trc-mint)] border-[var(--trc-border)]"
                          }`}
                        >
                          {isGifter ? (
                            <>
                              <Crown className="h-3.5 w-3.5" />
                              {item.top_gifter_rank
                                ? `#${item.top_gifter_rank} OFFICIAL CLAN GIFTER`
                                : "OFFICIAL CLAN GIFTER"}
                            </>
                          ) : (
                            <>
                              <Building2 className="h-3.5 w-3.5" />
                              OFFICIAL PROGRAM SPONSOR
                            </>
                          )}
                        </span>

                        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-[var(--trc-mint)]">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {item.seal_serial_code}
                        </span>
                      </div>

                      {/* Bold Avatar + Display Name + Business Headline */}
                      <div className="flex items-center gap-4">
                        <div className="h-20 w-20 sm:h-24 sm:w-24 shrink-0 rounded-2xl overflow-hidden border-2 border-[var(--trc-border-strong)] bg-[var(--trc-surface-elevated)] shadow-sm">
                          {item.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.avatar_url}
                              alt={item.display_name}
                              loading="lazy"
                              className="h-full w-full object-cover group-hover:scale-105 transition duration-500"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center text-xl font-black text-[var(--trc-blue)]">
                              {item.display_name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-lg sm:text-2xl font-black text-[var(--trc-ink)] group-hover:text-[var(--trc-blue)] truncate">
                              {item.display_name}
                            </h3>
                            <CheckCircle2 className="h-5 w-5 text-[var(--trc-blue)] shrink-0" />
                          </div>

                          {item.business_name && (
                            <div className="mt-1 inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[var(--trc-blue)] truncate">
                              <Briefcase className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{item.business_name}</span>
                            </div>
                          )}

                          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--trc-ink-muted)]">
                            <span>{item.tiktok_handle || `@${item.username}`}</span>
                            {(item.city || item.country) && (
                              <span className="inline-flex items-center gap-1 text-[var(--trc-ink-soft)]">
                                <MapPin className="h-3 w-3 text-[var(--trc-flame)]" />
                                {[item.city, item.country].filter(Boolean).join(", ")}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <p className="mt-4 text-xs sm:text-sm text-[var(--trc-ink-soft)] leading-relaxed line-clamp-2">
                        {item.business_description || item.bio}
                      </p>
                    </div>

                    {/* Footer CTA & Highlight */}
                    <div className="mt-5 pt-3.5 border-t border-[var(--trc-border)] flex items-center justify-between gap-2">
                      {isGifter && item.gifter_coins_manual > 0 ? (
                        <span className="text-xs font-extrabold text-[var(--trc-blue)]">
                          Impact Score: {Number(item.gifter_coins_manual).toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-[var(--trc-mint)]">
                          {item.business_category || "Verified Brand Partner"}
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--trc-blue-soft)] border border-[var(--trc-border-strong)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--trc-blue)] group-hover:bg-[var(--trc-cta-bg)] group-hover:text-[var(--trc-cta-ink)] transition">
                        <span>Open Official Page</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Page Dots + Quick Directory Links */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {pages.map((_, idx) => {
            const active = idx === pageIdx % totalPages;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setPageIdx(idx)}
                aria-label={`Go to slide page ${idx + 1}`}
                className={`relative h-2 rounded-full overflow-hidden transition-all cursor-pointer ${
                  active ? "w-10 bg-[var(--trc-blue-soft)]" : "w-2.5 bg-[var(--trc-border-strong)] hover:bg-[var(--trc-blue)]"
                }`}
              >
                {active && !paused && (
                  <span
                    key={`${pageIdx}-${filter}`}
                    style={{ animationDuration: `${AUTO_SWIPE_INTERVAL_MS}ms` }}
                    className="absolute inset-0 bg-[var(--trc-blue)] animate-ad-progress"
                  />
                )}
                {active && paused && (
                  <span className="absolute inset-0 bg-[var(--trc-blue)]" />
                )}
              </button>
            );
          })}
          <span className="ml-2 text-[11px] font-semibold text-[var(--trc-ink-muted)]">
            Page {(pageIdx % totalPages) + 1} of {totalPages}
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs font-extrabold">
          <Link href="/gifters" className="text-[var(--trc-blue)] hover:underline">
            View All Gifters →
          </Link>
          <Link href="/partners" className="text-[var(--trc-mint)] hover:underline">
            View All Sponsors →
          </Link>
        </div>
      </div>
    </section>
  );
}
