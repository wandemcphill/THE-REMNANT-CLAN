"use client";

import { useState } from "react";
import { Heart, MessageCircle } from "lucide-react";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";

export function NightlyRecap({
  isRegistered,
  winnerName,
  winnerWhen,
  topGifterName,
  topGifterHandle,
  clipUrl,
}: {
  isRegistered: boolean;
  winnerName: string | null;
  winnerWhen: string | null;
  topGifterName: string | null;
  topGifterHandle: string | null;
  clipUrl: string | null;
}) {
  const [prompt, setPrompt] = useState(false);
  const [likes, setLikes] = useState(0);
  const [comment, setComment] = useState("");
  const [comments, setComments] = useState<string[]>([]);

  function requireAccount() {
    if (isRegistered) return false;
    setPrompt(true);
    return true;
  }

  return (
    <article className="space-y-4" data-nightly-recap="public">
      <div>
        <p className="text-sm font-semibold text-amber-200">Tonight’s recap</p>
        <h1 className="text-2xl sm:text-3xl font-black text-white">One public recap</h1>
        <p className="mt-2 text-sm text-zinc-300">
          Guests can watch. Commenting and liking need a clan account.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <section className="trc-card rounded-2xl p-4">
          <p className="text-sm font-semibold text-amber-200">Winner</p>
          <p className="mt-1 text-sm text-zinc-100">
            {winnerName ? `${winnerName}${winnerWhen ? ` · ${winnerWhen}` : ""}` : "No winner is posted yet."}
          </p>
        </section>
        <section className="trc-card rounded-2xl p-4">
          <p className="text-sm font-semibold text-amber-200">Top gifter</p>
          <p className="mt-1 text-sm text-zinc-100">
            {topGifterName
              ? `${topGifterName}${topGifterHandle ? ` (${topGifterHandle})` : ""}`
              : "No top gifter is posted yet."}
          </p>
        </section>
      </div>
      <section className="trc-card overflow-hidden rounded-3xl">
        <p className="px-4 pt-4 text-sm font-semibold text-amber-200">Clip</p>
        {clipUrl ? (
          <video
            src={clipUrl}
            controls
            playsInline
            preload="metadata"
            className="mt-3 max-h-[420px] w-full bg-black"
          />
        ) : (
          <p className="px-4 py-8 text-sm text-zinc-300">The clip will appear here after the show.</p>
        )}
        <div className="flex items-center gap-4 px-4 py-3">
          <button
            type="button"
            onClick={() => {
              if (requireAccount()) return;
              setLikes((count) => count + 1);
            }}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-200"
          >
            <Heart className="h-4 w-4" /> {likes}
          </button>
          <span className="inline-flex items-center gap-1.5 text-sm text-zinc-300">
            <MessageCircle className="h-4 w-4" /> {comments.length}
          </span>
        </div>
        <form
          className="flex gap-2 border-t border-white/10 px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (requireAccount()) return;
            if (!comment.trim()) return;
            setComments((prev) => [...prev, comment.trim()]);
            setComment("");
          }}
        >
          <input
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder={isRegistered ? "Write a comment" : "Register to comment"}
            className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-sm text-white"
          />
          <button type="submit" className="trc-gold-btn rounded-xl px-3 py-2 text-sm">
            Comment
          </button>
        </form>
      </section>
      <RegistrationPromptModal
        open={prompt}
        onClose={() => setPrompt(false)}
        reason="like or comment on the nightly recap"
      />
    </article>
  );
}
