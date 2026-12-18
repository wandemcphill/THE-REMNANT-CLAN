"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, Flame, Share2, Swords, Users, X } from "lucide-react";
import {
  CHALLENGE_GAME_CONFIG,
  PRESET_DARING_MESSAGES,
} from "@/lib/challenges/challenge-service";

export type ChallengeGameType = "chase" | "quiz_arena" | "penalty_clash" | "drop_zone";

export interface CreateChallengeModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultGameType?: ChallengeGameType;
  defaultMode?: string;
  defaultTargetUsername?: string | null;
}

export function CreateChallengeModal({
  isOpen,
  onClose,
  defaultGameType = "chase",
  defaultMode,
  defaultTargetUsername = null,
}: CreateChallengeModalProps) {
  const [gameType, setGameType] = useState<ChallengeGameType>(defaultGameType);
  const initialMode =
    defaultMode &&
    CHALLENGE_GAME_CONFIG[defaultGameType]?.modes.some((m) => m.id === defaultMode)
      ? defaultMode
      : CHALLENGE_GAME_CONFIG[defaultGameType].modes[0].id;
  const [mode, setMode] = useState<string>(initialMode);
  const [challengeType, setChallengeType] = useState<"open" | "direct">(
    defaultTargetUsername ? "direct" : "open",
  );
  const [targetUsername, setTargetUsername] = useState<string>(
    defaultTargetUsername ?? "",
  );
  const [daringMessage, setDaringMessage] = useState<string>(
    PRESET_DARING_MESSAGES[0],
  );
  const [expiresHours, setExpiresHours] = useState<number>(24);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [createdPath, setCreatedPath] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setGameType(defaultGameType);
    const resolvedMode =
      defaultMode &&
      CHALLENGE_GAME_CONFIG[defaultGameType]?.modes.some((m) => m.id === defaultMode)
        ? defaultMode
        : CHALLENGE_GAME_CONFIG[defaultGameType].modes[0].id;
    setMode(resolvedMode);
    setChallengeType(defaultTargetUsername ? "direct" : "open");
    setTargetUsername(defaultTargetUsername ?? "");
    setError(null);
    setCreatedUrl(null);
    setCreatedPath(null);
    setCopied(false);
  }, [isOpen, defaultGameType, defaultMode, defaultTargetUsername]);

  if (!isOpen) return null;

  const modes = CHALLENGE_GAME_CONFIG[gameType]?.modes ?? [];
  const canWebShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  function handleGameChange(next: ChallengeGameType) {
    setGameType(next);
    const firstMode = CHALLENGE_GAME_CONFIG[next]?.modes[0]?.id ?? "";
    setMode(firstMode);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/challenges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameType,
          mode,
          challengeType,
          targetUsername: challengeType === "direct" ? targetUsername.trim() : null,
          daringMessage: daringMessage.trim(),
          expiresHours,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error ?? "Could not create challenge");
        return;
      }
      setCreatedUrl(json.shareUrl);
      setCreatedPath(json.sharePath);
    } catch {
      setError("Network error while creating challenge");
    } finally {
      setSubmitting(false);
    }
  }

  async function copyInvite() {
    if (!createdUrl) return;
    try {
      await navigator.clipboard.writeText(createdUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed — select and copy the link manually.");
    }
  }

  async function triggerNativeShare() {
    if (!createdUrl || !canWebShare) return;
    try {
      await navigator.share({
        title: `TRC ${CHALLENGE_GAME_CONFIG[gameType]?.label ?? "Game"} Challenge`,
        text: daringMessage,
        url: createdUrl,
      });
    } catch {
      // User dismissed native share sheet
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-challenge-title"
    >
      <div
        data-surface="dark"
        className="trc-sheet trc-texture-studio w-full max-w-lg rounded-2xl border-[var(--trc-flame)]/35 p-5 text-[var(--trc-ink)] shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between border-b border-[var(--trc-border)] pb-3">
          <div className="flex items-center gap-2">
            <Swords className="h-5 w-5 text-[var(--trc-flame)]" />
            <h2 id="create-challenge-title" className="text-lg font-bold text-[var(--trc-ink)]">
              Send a Game Challenge
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-elevated)] hover:text-[var(--trc-ink)] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createdUrl && createdPath ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--trc-mint)]/35 bg-emerald-500/10 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--trc-mint)]">
                Challenge Link Live
              </p>
              <p className="mt-1 text-sm text-[var(--trc-ink)]">{daringMessage}</p>
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-2">
                <input
                  readOnly
                  value={createdUrl}
                  aria-label="Challenge share URL"
                  className="w-full bg-transparent text-xs text-[var(--trc-ink)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={copyInvite}
                  className="trc-btn-primary inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${daringMessage} — ${createdUrl}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"
              >
                WhatsApp
              </a>
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(createdUrl)}&text=${encodeURIComponent(daringMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/20"
              >
                Telegram
              </a>
              <a
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(daringMessage)}&url=${encodeURIComponent(createdUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-2 text-xs font-semibold text-[var(--trc-ink)] hover:border-[var(--trc-border-strong)]"
              >
                Post on X
              </a>
              {canWebShare && (
                <button
                  type="button"
                  onClick={triggerNativeShare}
                  className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl border border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/12 px-3 py-2 text-xs font-semibold text-[var(--trc-flame)] hover:bg-[var(--trc-flame)]/20 sm:col-span-3"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share via Device Sheet (TikTok / Instagram / More)
                </button>
              )}
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setCreatedUrl(null);
                  setCreatedPath(null);
                }}
                className="text-xs text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
              >
                Create another invite
              </button>
              <Link
                href={createdPath}
                onClick={onClose}
                className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
              >
                Open Challenge Lobby <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {(["chase", "quiz_arena", "penalty_clash", "drop_zone"] as const).map((gt) => (
                <button
                  key={gt}
                  type="button"
                  onClick={() => handleGameChange(gt)}
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                    gameType === gt
                      ? "border-[var(--trc-flame)] bg-[var(--trc-flame)]/15 text-[var(--trc-ink)]"
                      : "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
                  }`}
                >
                  {CHALLENGE_GAME_CONFIG[gt].label}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--trc-ink-muted)]">
                Match Format
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {modes.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      mode === m.id
                        ? "border-[var(--trc-flame)] bg-[var(--trc-flame)]/15 text-[var(--trc-ink)]"
                        : "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--trc-ink-muted)]">
                Invitation Type
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setChallengeType("open")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                    challengeType === "open"
                      ? "border-[var(--trc-flame)] bg-[var(--trc-flame)]/15 text-[var(--trc-ink)]"
                      : "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
                  }`}
                >
                  <Users className="h-3.5 w-3.5" /> Open Link Invite
                </button>
                <button
                  type="button"
                  onClick={() => setChallengeType("direct")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                    challengeType === "direct"
                      ? "border-[var(--trc-flame)] bg-[var(--trc-flame)]/15 text-[var(--trc-ink)]"
                      : "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" /> Direct 1-to-1
                </button>
              </div>
            </div>

            {challengeType === "direct" && (
              <div>
                <label
                  htmlFor="challenge-target-username"
                  className="mb-1 block text-xs font-medium text-[var(--trc-ink-muted)]"
                >
                  Target Player Username
                </label>
                <input
                  id="challenge-target-username"
                  type="text"
                  required
                  value={targetUsername}
                  onChange={(e) => setTargetUsername(e.target.value)}
                  placeholder="e.g. ada_ng"
                  className="trc-field"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="challenge-daring-message"
                className="mb-1.5 block text-xs font-medium text-[var(--trc-ink-muted)]"
              >
                Daring Message
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {PRESET_DARING_MESSAGES.slice(0, 3).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDaringMessage(preset)}
                    className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-1 text-[11px] text-[var(--trc-ink-muted)] hover:border-[var(--trc-flame)]/50 hover:text-[var(--trc-ink)] cursor-pointer"
                  >
                    {preset.slice(0, 34)}...
                  </button>
                ))}
              </div>
              <textarea
                id="challenge-daring-message"
                rows={2}
                maxLength={220}
                required
                value={daringMessage}
                onChange={(e) => setDaringMessage(e.target.value)}
                className="trc-field"
              />
            </div>

            <div className="flex items-center justify-between">
              <label htmlFor="challenge-expiry" className="text-xs text-[var(--trc-ink-muted)]">
                Link Expires In
              </label>
              <select
                id="challenge-expiry"
                value={expiresHours}
                onChange={(e) => setExpiresHours(Number(e.target.value))}
                className="trc-field !w-auto px-2.5 py-1.5 text-xs"
              >
                <option value={24}>24 Hours</option>
                <option value={48}>48 Hours</option>
                <option value={168}>7 Days</option>
              </select>
            </div>

            {error && (
              <p className="rounded-lg border border-red-500/30 bg-red-950/40 px-3 py-2 text-xs text-red-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="trc-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60"
            >
              {submitting ? "Generating Challenge Link..." : "Create Shareable Challenge Link"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
