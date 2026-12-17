"use client";

import { useState } from "react";
import { Heart, MessageCircle, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import {
  ChatStickerBubble,
  ChatStickerComposer,
  type JoinedSticker,
} from "@/components/stickers/ChatSticker";
import type { CatalogSticker } from "@/components/stickers/TrcEmojiStickerPicker";

export interface RecapCommentItem {
  id: string;
  user_id: string;
  author_label: string;
  body: string;
  created_at: string;
  sticker_id?: string | null;
  sticker?: JoinedSticker | null;
}

export function NightlyRecap({
  recapKey = "nightly:latest",
  isRegistered,
  currentUserId = null,
  currentUserLabel = null,
  initialLikesCount = 0,
  initialLiked = false,
  initialComments = [],
  winnerName,
  winnerWhen,
  topGifterName,
  topGifterHandle,
  clipUrl,
}: {
  recapKey?: string;
  isRegistered: boolean;
  currentUserId?: string | null;
  currentUserLabel?: string | null;
  initialLikesCount?: number;
  initialLiked?: boolean;
  initialComments?: RecapCommentItem[];
  winnerName: string | null;
  winnerWhen: string | null;
  topGifterName: string | null;
  topGifterHandle: string | null;
  clipUrl: string | null;
}) {
  const [prompt, setPrompt] = useState(false);
  const [likes, setLikes] = useState(initialLikesCount);
  const [liked, setLiked] = useState(initialLiked);
  const [likeBusy, setLikeBusy] = useState(false);
  const [comment, setComment] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [comments, setComments] = useState<RecapCommentItem[]>(initialComments);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function requireAccount() {
    if (isRegistered && currentUserId) return false;
    setPrompt(true);
    return true;
  }

  async function toggleLike() {
    if (requireAccount() || !currentUserId || likeBusy) return;
    setLikeBusy(true);
    setErrorMsg(null);
    const nextLiked = !liked;
    setLiked(nextLiked);
    setLikes((count) => Math.max(0, count + (nextLiked ? 1 : -1)));
    try {
      const supabase = createClient();
      if (nextLiked) {
        const { error } = await supabase.from("trc_recap_likes").insert({
          recap_key: recapKey,
          user_id: currentUserId,
        });
        if (error && error.code !== "23505") {
          throw error;
        }
      } else {
        const { error } = await supabase
          .from("trc_recap_likes")
          .delete()
          .eq("recap_key", recapKey)
          .eq("user_id", currentUserId);
        if (error) {
          throw error;
        }
      }
    } catch (err) {
      setLiked(!nextLiked);
      setLikes((count) => Math.max(0, count + (nextLiked ? -1 : 1)));
      setErrorMsg(
        err instanceof Error ? err.message : "Could not save your like right now."
      );
    } finally {
      setLikeBusy(false);
    }
  }

  async function submitComment(event: React.FormEvent) {
    event.preventDefault();
    await postComment({ text: comment.trim() });
  }

  async function postComment({ text, sticker }: { text?: string; sticker?: CatalogSticker }) {
    if (requireAccount() || !currentUserId || commentBusy) return;
    if (!text && !sticker) return;
    setCommentBusy(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("trc_recap_comments")
        .insert({
          recap_key: recapKey,
          user_id: currentUserId,
          author_label: (currentUserLabel || "Clan Member").slice(0, 80),
          body: sticker ? sticker.phrase.slice(0, 400) : (text ?? "").slice(0, 400),
          ...(sticker ? { sticker_id: sticker.id } : {}),
        })
        .select("id, user_id, author_label, body, created_at")
        .single();
      if (error) throw error;
      if (data) {
        const stickerView: JoinedSticker | null = sticker
          ? {
              id: sticker.id,
              phrase: sticker.phrase,
              asset_url: sticker.asset_url,
              animated_asset_url: sticker.animated_asset_url ?? null,
            }
          : null;
        setComments((prev) => [{ ...(data as RecapCommentItem), sticker: stickerView }, ...prev]);
      }
      if (!sticker) setComment("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not post your comment."
      );
    } finally {
      setCommentBusy(false);
    }
  }

  async function deleteComment(commentId: string) {
    if (!currentUserId) return;
    setErrorMsg(null);
    const snapshot = comments;
    setComments((prev) => prev.filter((item) => item.id !== commentId));
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("trc_recap_comments")
        .delete()
        .eq("id", commentId);
      if (error) throw error;
    } catch (err) {
      setComments(snapshot);
      setErrorMsg(
        err instanceof Error ? err.message : "Could not remove comment."
      );
    }
  }

  return (
    <article className="space-y-4" data-nightly-recap="public">
      <div>
        <p className="trc-eyebrow">Tonight’s recap</p>
        <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">One public recap</h1>
        <p className="mt-2 text-sm text-zinc-300">
          Guests can watch. Commenting and liking save directly to the clan ledger once signed in.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <section className="trc-card space-y-2 rounded-3xl p-5 sm:p-6">
          <p className="text-sm font-semibold text-amber-200">Winner</p>
          <p className="mt-1 text-sm text-zinc-100">
            {winnerName ? `${winnerName}${winnerWhen ? ` · ${winnerWhen}` : ""}` : "No winner is posted yet."}
          </p>
        </section>
        <section className="trc-card space-y-2 rounded-3xl p-5 sm:p-6">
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
            disabled={likeBusy}
            onClick={toggleLike}
            aria-pressed={liked}
            className={`inline-flex items-center gap-1.5 text-sm font-semibold cursor-pointer transition disabled:opacity-60 ${
              liked ? "text-rose-400" : "text-zinc-200 hover:text-rose-300"
            }`}
          >
            <Heart className={`h-4 w-4 ${liked ? "fill-rose-400" : ""}`} /> {likes}
          </button>
          <span className="inline-flex items-center gap-1.5 text-sm text-zinc-300">
            <MessageCircle className="h-4 w-4" /> {comments.length}
          </span>
        </div>
        {errorMsg ? (
          <div className="px-4 pb-3">
            <StatusBanner tone="error" message={errorMsg} />
          </div>
        ) : null}
        <form
          className="flex gap-2 border-t border-white/10 px-4 py-3"
          onSubmit={submitComment}
        >
          <input
            value={comment}
            maxLength={400}
            onChange={(event) => setComment(event.target.value)}
            placeholder={isRegistered ? "Write a comment" : "Register to comment"}
            className="trc-field flex-1"
          />
          {isRegistered ? (
            <ChatStickerComposer
              disabled={commentBusy}
              onPickSticker={(stk) => void postComment({ sticker: stk })}
              onPickEmoji={(em) => setComment((prev) => (prev + em).slice(0, 400))}
            />
          ) : null}
          <button
            type="submit"
            disabled={commentBusy}
            className="trc-gold-btn rounded-xl px-3 py-2 text-sm cursor-pointer disabled:opacity-60"
          >
            {commentBusy ? "Posting..." : "Comment"}
          </button>
        </form>
        {comments.length > 0 && (
          <ul className="space-y-1.5 border-t border-white/10 px-4 py-3 text-xs text-zinc-200">
            {comments.map((entry) => (
              <li
                key={entry.id}
                className="flex items-start justify-between gap-2 rounded-lg bg-white/5 px-3 py-2"
              >
                <div className="min-w-0">
                  <span className="font-bold text-amber-200">{entry.author_label}: </span>
                  {entry.sticker ? (
                    <ChatStickerBubble sticker={entry.sticker} />
                  ) : (
                    <span className="break-words">{entry.body}</span>
                  )}
                </div>
                {currentUserId && entry.user_id === currentUserId ? (
                  <button
                    type="button"
                    onClick={() => deleteComment(entry.id)}
                    aria-label="Delete comment"
                    className="shrink-0 text-zinc-400 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <RegistrationPromptModal
        open={prompt}
        onClose={() => setPrompt(false)}
        reason="like or comment on the nightly recap"
      />
    </article>
  );
}

