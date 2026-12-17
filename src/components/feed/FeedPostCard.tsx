"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Heart,
  MessageCircle,
  Share2,
  Pin,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Trash2,
  CheckCircle2,
  Images,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Post, PostComment, Profile } from "@/types/database";
import { ChatStickerBubble, ChatStickerComposer } from "@/components/stickers/ChatSticker";
import type { CatalogSticker } from "@/components/stickers/TrcEmojiStickerPicker";
import { ROLE_META, isClanStaff } from "@/lib/clan-config";
import { deriveFallbackMediaUrl, resolvePublicMediaUrl } from "@/lib/public-profile";
import { GatedVideoPlayer } from "@/components/media/GatedVideoPlayer";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import { EmptyState } from "@/components/ui/StatePrimitives";

interface FeedPostCardProps {
  post: Post;
  currentUser: Profile | null;
  initiallyLiked: boolean;
  initialComments: PostComment[];
}

export function FeedPostCard({
  post,
  currentUser,
  initiallyLiked,
  initialComments,
}: FeedPostCardProps) {
  const router = useRouter();
  const [liked, setLiked] = useState(initiallyLiked);
  const [likesCount, setLikesCount] = useState(post.likes_count);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<PostComment[]>(initialComments);
  const [commentText, setCommentText] = useState("");
  const [mediaIdx, setMediaIdx] = useState(0);
  const [copiedShare, setCopiedShare] = useState(false);
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [failedMediaUrls, setFailedMediaUrls] = useState<Record<string, boolean>>({});
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const author = post.author;
  const mediaList = post.media || [];
  const activeMedia = mediaList[mediaIdx];
  const resolvedAuthorAvatar = avatarFailed
    ? null
    : resolvePublicMediaUrl(author?.avatar_url);
  const resolvedActiveMediaUrl = activeMedia
    ? failedMediaUrls[activeMedia.media_url]
      ? deriveFallbackMediaUrl(activeMedia.media_url)
      : resolvePublicMediaUrl(activeMedia.media_url)
    : null;

  async function toggleLike() {
    if (!currentUser) {
      setRegModalOpen(true);
      return;
    }
    setActionError(null);
    const supabase = createClient();
    const nextLiked = !liked;
    setLiked(nextLiked);
    setLikesCount((c) => Math.max(0, c + (nextLiked ? 1 : -1)));

    const { error } = nextLiked
      ? await supabase
          .from("post_likes")
          .insert({ post_id: post.id, user_id: currentUser.id })
      : await supabase
          .from("post_likes")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", currentUser.id);

    if (error && error.code !== "23505") {
      setLiked(!nextLiked);
      setLikesCount((c) => Math.max(0, c + (nextLiked ? -1 : 1)));
      setActionError(error.message);
    }
  }

  async function handleCommentSubmit(e: React.FormEvent) {
    e.preventDefault();
    await postComment({ text: commentText.trim() });
  }

  async function postComment({ text, sticker }: { text?: string; sticker?: CatalogSticker }) {
    if (!currentUser) {
      setRegModalOpen(true);
      return;
    }
    if (!text && !sticker) return;
    setActionError(null);

    const supabase = createClient();
    const { data, error } = await supabase
      .from("post_comments")
      .insert({
        post_id: post.id,
        author_id: currentUser.id,
        body: sticker ? sticker.phrase : text,
        ...(sticker ? { sticker_id: sticker.id } : {}),
      })
      .select("*")
      .single();

    if (error) {
      setActionError(error.message);
      return;
    }
    if (data) {
      setComments((prev) => [
        ...prev,
        {
          ...(data as PostComment),
          sticker: sticker
            ? {
                id: sticker.id,
                phrase: sticker.phrase,
                asset_url: sticker.asset_url,
                animated_asset_url: sticker.animated_asset_url ?? null,
              }
            : null,
          author: {
            username: currentUser.username,
            display_name: currentUser.display_name,
            avatar_url: currentUser.avatar_url,
            role: currentUser.role,
            is_verified: currentUser.is_verified,
          },
        },
      ]);
      if (!sticker) setCommentText("");
    }
  }

  async function handleDeleteComment(commentId: string) {
    setActionError(null);
    const supabase = createClient();
    const { error } = await supabase
      .from("post_comments")
      .delete()
      .eq("id", commentId);
    if (error) {
      setActionError(error.message);
      return;
    }
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  }

  function handleShare() {
    const shareUrl = author?.username
      ? `${window.location.origin}/profile/${author.username}`
      : window.location.origin;
    if (navigator.share) {
      navigator
        .share({
          title: `${author?.display_name || "The Remnant Clan"} on TRC`,
          text: post.caption.slice(0, 120),
          url: shareUrl,
        })
        .catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard
        .writeText(shareUrl)
        .then(() => {
          setCopiedShare(true);
          setTimeout(() => setCopiedShare(false), 2000);
        })
        .catch(() => {});
    }
  }

  return (
    <article className="trc-sheet overflow-hidden rounded-2xl">
      {/* Header */}
      <div className="flex items-center justify-between p-4 pb-3">
        <div className="flex items-center gap-3 min-w-0">
          {author?.username ? (
            <Link
              href={`/profile/${author.username}`}
              className="h-11 w-11 shrink-0 rounded-full overflow-hidden border border-[var(--trc-border-strong)] bg-[var(--trc-surface-elevated)] flex items-center justify-center font-bold text-[var(--trc-blue)]"
            >
              {resolvedAuthorAvatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resolvedAuthorAvatar}
                  alt={author.display_name || "Member"}
                  loading="lazy"
                  onError={() => setAvatarFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                (author.display_name || "TC").slice(0, 2).toUpperCase()
              )}
            </Link>
          ) : (
            <div className="h-11 w-11 shrink-0 rounded-full overflow-hidden border border-[var(--trc-border-strong)] bg-[var(--trc-surface-elevated)] flex items-center justify-center font-bold text-[var(--trc-blue)]">
              {(author?.display_name || "TC").slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {author?.username ? (
                <Link
                  href={`/profile/${author.username}`}
                  className="text-sm font-bold text-[var(--trc-ink)] hover:text-[var(--trc-blue)] truncate"
                >
                  {author.display_name || "Clan Leader"}
                </Link>
              ) : (
                <span className="text-sm font-bold text-[var(--trc-ink)] truncate">
                  {author?.display_name || "Clan Leader"}
                </span>
              )}
              {author?.is_verified && (
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--trc-blue)] shrink-0" />
              )}
              {author && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                    ROLE_META[author.role].badgeClass
                  }`}
                >
                  {ROLE_META[author.role].shortBadge}
                </span>
              )}
            </div>
            <div className="text-[11px] text-[var(--trc-ink-muted)] flex items-center gap-2">
              <span>@{author?.username}</span>
              {post.album?.title && (
                <span className="inline-flex items-center gap-1 text-[var(--trc-blue)]">
                  · <Images className="h-3 w-3" /> {post.album.title}
                </span>
              )}
            </div>
          </div>
        </div>

        {post.is_pinned && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-blue)]/10 border border-[var(--trc-blue)]/30 px-2.5 py-1 text-[10px] font-bold text-[var(--trc-blue)]">
            <Pin className="h-3 w-3" /> Pinned
          </span>
        )}
      </div>

      {/* Caption */}
      {post.caption && (
        <p className="px-4 pb-3 text-sm text-[var(--trc-ink)] leading-relaxed whitespace-pre-line">
          {post.caption}
        </p>
      )}

      {/* Media Viewer (Photo, Multi-Photo Album, or 2-Minute Video) */}
      {activeMedia && (
        <div className="relative bg-black border-y border-white/5">
          {activeMedia.media_type === "video" ? (
            <GatedVideoPlayer
              src={activeMedia.media_url}
              poster={activeMedia.thumbnail_url}
              isRegistered={Boolean(currentUser)}
              previewSeconds={8}
            />
          ) : resolvedActiveMediaUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resolvedActiveMediaUrl}
              alt={post.caption.slice(0, 60) || "Clan media"}
              loading="lazy"
              className="max-h-[520px] w-full object-cover"
              onError={() =>
                setFailedMediaUrls((prev) => ({
                  ...prev,
                  [activeMedia.media_url]: true,
                }))
              }
              onDoubleClick={() => {
                if (!liked) toggleLike();
                setHeartBurst(true);
                setTimeout(() => setHeartBurst(false), 700);
              }}
            />
          ) : (
            <div className="flex h-52 w-full items-center justify-center bg-zinc-900 px-6 text-center text-xs text-zinc-400">
              Media preview unavailable right now.
            </div>
          )}

          {heartBurst && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <Heart className="h-20 w-20 fill-rose-500 text-rose-500 animate-ping" />
            </div>
          )}

          {mediaList.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous photo"
                onClick={() =>
                  setMediaIdx((i) => (i === 0 ? mediaList.length - 1 : i - 1))
                }
                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/75 p-2 text-white hover:bg-black cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next photo"
                onClick={() =>
                  setMediaIdx((i) => (i === mediaList.length - 1 ? 0 : i + 1))
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/75 p-2 text-white hover:bg-black cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <div className="absolute right-3 top-3 rounded-full bg-zinc-950/80 px-2.5 py-1 text-[10px] font-bold text-white border border-white/20">
                Album {mediaIdx + 1} / {mediaList.length}
              </div>
            </>
          )}
        </div>
      )}

      {/* Optional Business / Partner CTA */}
      {post.sponsor_cta_url && (
        <div className="px-4 pt-3">
          {post.sponsor_cta_url.startsWith("/") ? (
            <Link
              href={post.sponsor_cta_url}
              className="flex items-center justify-between rounded-xl border border-[var(--trc-blue)]/30 bg-[var(--trc-blue)]/10 px-3.5 py-2.5 text-xs font-bold text-[var(--trc-blue)] hover:bg-[var(--trc-blue)]/18 transition"
            >
              <span>{post.sponsor_cta_label || "View Partner Details"}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <a
              href={post.sponsor_cta_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-xl border border-[var(--trc-blue)]/30 bg-[var(--trc-blue)]/10 px-3.5 py-2.5 text-xs font-bold text-[var(--trc-blue)] hover:bg-[var(--trc-blue)]/18 transition"
            >
              <span>{post.sponsor_cta_label || "Explore Offer"}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Engagement Actions */}
      <div className="flex items-center justify-between px-4 py-3 text-xs text-[var(--trc-ink-muted)]">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={toggleLike}
            className={`inline-flex items-center gap-1.5 font-semibold transition cursor-pointer ${
              liked ? "text-rose-500" : "hover:text-rose-400"
            }`}
          >
            <Heart className={`h-4 w-4 ${liked ? "fill-rose-500 text-rose-500" : ""}`} />
            <span>{likesCount.toLocaleString()}</span>
          </button>

          <button
            type="button"
            onClick={() => setCommentsOpen(!commentsOpen)}
            className="inline-flex items-center gap-1.5 font-semibold hover:text-[var(--trc-blue)] transition cursor-pointer"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{comments.length.toLocaleString()} Comments</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleShare}
          className="inline-flex items-center gap-1.5 font-semibold hover:text-[var(--trc-ink)] transition cursor-pointer"
        >
          <Share2 className="h-4 w-4" />
          <span>{copiedShare ? "Link Copied!" : "Share"}</span>
        </button>
      </div>

      {actionError && (
        <div className="px-4 pb-2 text-xs font-semibold text-rose-400">
          {actionError}
        </div>
      )}

      {/* Comments Section */}
      {commentsOpen && (
        <div className="trc-fade-in space-y-3 border-t border-[var(--trc-border)] px-4 py-3">
          {comments.length === 0 ? (
            <EmptyState
              variant="inline"
              title="No comments yet"
              description="Be the first Clan member to respond to this post."
            />
          ) : (
            <div className="trc-hairline-list max-h-60 overflow-y-auto pr-1">
              {comments.map((c) => {
                const canDelete =
                  currentUser &&
                  (currentUser.id === c.author_id || isClanStaff(currentUser.role));
                return (
                  <div
                    key={c.id}
                    className="trc-hairline-item flex items-start justify-between gap-2 px-1 text-xs"
                  >
                    <div>
                      <span className="font-bold text-[var(--trc-blue)] mr-1.5">
                        @{c.author?.username || "member"}
                      </span>
                      {c.sticker ? (
                        <ChatStickerBubble sticker={c.sticker} />
                      ) : (
                        <span className="text-[var(--trc-ink)]">{c.body}</span>
                      )}
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(c.id)}
                        className="text-[var(--trc-ink-muted)] hover:text-rose-400 p-0.5 cursor-pointer"
                        title="Remove comment"
                        aria-label="Remove comment"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleCommentSubmit} className="flex gap-2">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={
                currentUser
                  ? "Write a public comment..."
                  : "Sign in with username to comment..."
              }
              className="trc-field flex-1"
            />
            {currentUser ? (
              <ChatStickerComposer
                label="Open stickers for comment"
                onPickSticker={(stk) => void postComment({ sticker: stk })}
                onPickEmoji={(em) => setCommentText((prev) => prev + em)}
              />
            ) : null}
            <button
              type="submit"
              className="trc-btn-primary rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
            >
              Reply
            </button>
          </form>
        </div>
      )}

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason="like, comment, and watch full videos on The Remnant Clan"
      />
    </article>
  );
}

