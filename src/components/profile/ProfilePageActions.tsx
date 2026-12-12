"use client";

import { useState } from "react";
import Link from "next/link";
import { Gift, Loader2, MessageSquare, Star, Swords } from "lucide-react";
import { CreateChallengeModal } from "@/components/challenges/CreateChallengeModal";
import { GiftPickerModal } from "@/components/gifts/GiftPickerModal";

export function ProfilePageActions({
  targetUserId,
  targetUsername,
  targetDisplayName,
  signedIn,
  initialIsFavourite,
  canMessage,
  dmLinkHref,
}: {
  targetUserId: string;
  targetUsername?: string;
  targetDisplayName?: string;
  signedIn: boolean;
  initialIsFavourite: boolean;
  canMessage: boolean;
  dmLinkHref?: string;
}) {
  const [isFavourite, setIsFavourite] = useState(initialIsFavourite);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [giftOpen, setGiftOpen] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function toggleFavourite() {
    if (!signedIn) {
      setError("Sign in to save favourites.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/favourites", {
        method: isFavourite ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favouriteUserId: targetUserId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Could not update favourite");
        return;
      }
      setIsFavourite(!isFavourite);
    } catch {
      setError("Network error updating favourite.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      {signedIn ? (
        <button
          type="button"
          onClick={toggleFavourite}
          disabled={busy}
          className="trc-btn-quiet inline-flex items-center gap-1.5 text-xs cursor-pointer disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Star
              className={`h-3.5 w-3.5 ${
                isFavourite ? "fill-amber-400 text-amber-400" : ""
              }`}
            />
          )}
          <span>{isFavourite ? "Favourited" : "Favourite"}</span>
        </button>
      ) : null}
      {signedIn && targetUsername ? (
        <button
          type="button"
          onClick={() => setChallengeOpen(true)}
          className="trc-btn-quiet inline-flex items-center gap-1.5 text-xs cursor-pointer"
        >
          <Swords className="h-3.5 w-3.5 text-amber-300" />
          <span>Challenge</span>
        </button>
      ) : null}
      {signedIn ? (
        <button
          type="button"
          onClick={() => setGiftOpen(true)}
          className="trc-btn-quiet inline-flex items-center gap-1.5 text-xs cursor-pointer"
        >
          <Gift className="h-3.5 w-3.5 text-amber-300" />
          <span>Send Gift</span>
        </button>
      ) : null}
      {canMessage && dmLinkHref ? (
        <Link href={dmLinkHref} className="trc-btn-quiet gap-1.5 text-xs">
          <MessageSquare className="h-4 w-4" />
          <span>Message</span>
        </Link>
      ) : null}
      {error ? <span className="text-xs text-rose-300">{error}</span> : null}
      {feedback ? <span className="text-xs text-emerald-300">{feedback}</span> : null}

      {giftOpen ? (
        <GiftPickerModal
          open={giftOpen}
          onClose={() => setGiftOpen(false)}
          recipientUserId={targetUserId}
          recipientName={targetDisplayName || targetUsername || "Member"}
          contextType="profile"
          contextId={targetUserId}
          onSuccess={(msg) => setFeedback(msg)}
        />
      ) : null}

      <CreateChallengeModal
        isOpen={challengeOpen}
        onClose={() => setChallengeOpen(false)}
        defaultGameType="chase"
        defaultTargetUsername={targetUsername ?? null}
      />
    </div>
  );
}
