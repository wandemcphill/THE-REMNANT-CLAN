"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share2,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import {
  buildAccomplishmentShareTargets,
  type AccomplishmentShareTargets,
} from "@/lib/accomplishments/accomplishment-service";
import { LoadingSkeleton } from "@/components/ui/StatePrimitives";

export interface ShareAccomplishmentToolbarProps {
  slug: string;
  title: string;
  username: string;
}

export function ShareAccomplishmentToolbar({
  slug,
  title,
  username,
}: ShareAccomplishmentToolbarProps) {
  const [copied, setCopied] = useState(false);
  const [tiktokNote, setTiktokNote] = useState(false);
  const [origin, setOrigin] = useState<string | undefined>(undefined);
  const [canWebShare, setCanWebShare] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanWebShare(typeof navigator.share === "function");
  }, []);

  const targets: AccomplishmentShareTargets = buildAccomplishmentShareTargets({
    slug,
    title,
    username,
    origin,
  });

  function trackShareClick() {
    fetch(`/api/accomplishments/${encodeURIComponent(slug)}/track-click`, {
      method: "POST",
    }).catch(() => undefined);
  }

  async function handleCopyLink() {
    trackShareClick();
    try {
      await navigator.clipboard.writeText(targets.canonicalUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }

  async function handleWebShare() {
    if (!canWebShare) return;
    trackShareClick();
    try {
      await navigator.share({
        title: targets.headline,
        text: targets.headline,
        url: targets.canonicalUrl,
      });
    } catch {
      // Cancelled by user
    }
  }

  async function handleTikTokExport() {
    trackShareClick();
    try {
      await navigator.clipboard.writeText(targets.tiktokCaption);
    } catch {
      // Ignore clipboard failure
    }
    const anchor = document.createElement("a");
    anchor.href = targets.imageUrl;
    anchor.download = `trc-achievement-${slug}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTiktokNote(true);
  }

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl border border-amber-500/30 bg-zinc-900">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={targets.imageUrl}
          alt={title}
          className="aspect-[1200/630] w-full object-cover"
        />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <a
          href={targets.whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={trackShareClick}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
        >
          WhatsApp
        </a>
        <a
          href={targets.xUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={trackShareClick}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-800"
        >
          Post on X
        </a>
        <a
          href={targets.telegramUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={trackShareClick}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
        >
          Telegram
        </a>
        <a
          href={targets.facebookUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={trackShareClick}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-blue-500/35 bg-blue-500/15 px-3 py-2 text-xs font-bold text-blue-200 hover:bg-blue-500/25"
        >
          Facebook
        </a>
        <button
          type="button"
          onClick={handleCopyLink}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-100 hover:bg-zinc-800"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Link Copied" : "Copy Link"}
        </button>
        <a
          href={targets.imageUrl}
          download={`trc-achievement-${slug}.png`}
          onClick={trackShareClick}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
        >
          <Download className="h-3.5 w-3.5" /> Download Card
        </a>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        {canWebShare && (
          <button
            type="button"
            onClick={handleWebShare}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
          >
            <Share2 className="h-3.5 w-3.5" /> Share via System Sheet
          </button>
        )}
        <button
          type="button"
          onClick={handleTikTokExport}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-pink-500/40 bg-pink-500/15 px-4 py-2.5 text-xs font-bold text-pink-200 hover:bg-pink-500/25"
        >
          <Sparkles className="h-3.5 w-3.5" /> Export Card &amp; Caption for TikTok / Instagram
        </button>
      </div>

      {tiktokNote && (
        <p className="rounded-xl border border-pink-500/25 bg-pink-950/20 px-3 py-2 text-[11px] text-pink-200">
          Your achievement card PNG downloaded and your caption was copied. Upload the saved image in TikTok or Instagram to post directly.
        </p>
      )}
    </div>
  );
}

export function ShareAccomplishmentModal({
  isOpen,
  onClose,
  matchId,
  preloaded,
}: {
  isOpen: boolean;
  onClose: () => void;
  matchId?: string | null;
  preloaded?: { slug: string; title: string; username: string } | null;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<{
    slug: string;
    title: string;
    username: string;
  } | null>(preloaded ?? null);

  useEffect(() => {
    if (!isOpen) return;
    if (preloaded) {
      setResolved(preloaded);
      return;
    }
    if (!matchId) return;

    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch("/api/accomplishments/from-match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matchId }),
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error ?? "Unable to generate share card");
        if (!cancelled) {
          setResolved({
            slug: json.accomplishment.share_slug,
            title: json.accomplishment.title,
            username: json.shareTargets?.canonicalUrl
              ? json.shareTargets.headline.split("@")[1]?.replace(")", "") || "player"
              : "player",
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not generate achievement card");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, matchId, preloaded]);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      data-surface="dark"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-accomplishment-title"
    >
      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-amber-500/30 bg-[#121417] p-5 text-[#F4F6F8] shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-400" />
            <h2 id="share-accomplishment-title" className="text-lg font-bold text-amber-100">
              Share Verified Accomplishment
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && (
          <div className="py-4">
            <LoadingSkeleton rows={4} />
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-4 text-xs text-red-200">
            {error}
          </div>
        )}

        {!loading && !error && resolved && (
          <div className="space-y-3">
            <ShareAccomplishmentToolbar
              slug={resolved.slug}
              title={resolved.title}
              username={resolved.username}
            />
            <div className="flex justify-end pt-1">
              <a
                href={`/results/${encodeURIComponent(resolved.slug)}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 hover:text-amber-200"
              >
                Open Public Result Page <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
