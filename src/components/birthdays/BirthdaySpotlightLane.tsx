"use client";

import { useState } from "react";
import { Calendar, Gift, Image as ImageIcon, Plus, Sparkles, Video } from "lucide-react";
import type { Profile } from "@/types/database";
import type { BirthdayCelebrationPost, BirthdayMediaItem } from "@/lib/birthdays";
import { isClanStaff } from "@/lib/clan-config";
import { StatusBanner } from "@/components/ui/StatePrimitives";

interface BirthdaySpotlightLaneProps {
  currentUser: Profile | null;
  celebrants: Profile[];
  initialPosts: BirthdayCelebrationPost[];
}

export function BirthdaySpotlightLane({
  currentUser,
  celebrants,
  initialPosts,
}: BirthdaySpotlightLaneProps) {
  const staff = isClanStaff(currentUser?.role);
  const [posts, setPosts] = useState<BirthdayCelebrationPost[]>(initialPosts);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  // Moderator/Admin scheduling form state
  const [celebrantUserId, setCelebrantUserId] = useState(celebrants[0]?.id ?? "");
  const [celebrationDate, setCelebrationDate] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [mediaItems, setMediaItems] = useState<BirthdayMediaItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [publishing, setPublishing] = useState(false);

  // Celebrant-bound gifting state
  const [giftAmounts, setGiftAmounts] = useState<Record<string, string>>({});
  const [giftingPostId, setGiftingPostId] = useState<string | null>(null);

  function addMediaItem() {
    const trimmed = mediaUrl.trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) return;
    setMediaItems((prev) => [...prev, { url: trimmed, mediaType }]);
    setMediaUrl("");
  }

  async function handleSchedulePost(e: React.FormEvent) {
    e.preventDefault();
    if (!celebrantUserId || !celebrationDate || !title.trim()) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/birthdays/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          celebrantUserId,
          celebrationDate,
          title: title.trim(),
          caption: caption.trim(),
          mediaItems,
          idempotencyKey: `bday-ui:${celebrantUserId}:${celebrationDate}:${crypto.randomUUID()}`,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        post?: BirthdayCelebrationPost;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.post) {
        setNotice({ tone: "error", message: json.error ?? "Failed to schedule birthday post" });
      } else {
        setPosts((prev) => [json.post!, ...prev]);
        setTitle("");
        setCaption("");
        setMediaItems([]);
        setNotice({
          tone: "success",
          message: "Birthday spotlight scheduled for Africa/Lagos midnight publication.",
        });
      }
    } catch {
      setNotice({ tone: "error", message: "Network error while scheduling birthday post." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePublishDue() {
    setPublishing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/birthdays/publish-due", { method: "POST" });
      const json = (await res.json()) as {
        ok?: boolean;
        result?: { published_count?: number };
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setNotice({ tone: "error", message: json.error ?? "Publish sweep failed" });
      } else {
        const listRes = await fetch("/api/birthdays/posts");
        const listJson = (await listRes.json()) as { posts?: BirthdayCelebrationPost[] };
        if (listJson.posts) setPosts(listJson.posts);
        setNotice({
          tone: "success",
          message: `Published ${json.result?.published_count ?? 0} due birthday post(s) for Africa/Lagos.`,
        });
      }
    } catch {
      setNotice({ tone: "error", message: "Network error running publish sweep." });
    } finally {
      setPublishing(false);
    }
  }

  async function handleSendGift(post: BirthdayCelebrationPost) {
    const rawAmt = Number(giftAmounts[post.id] || "100");
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) return;
    setGiftingPostId(post.id);
    setNotice(null);
    const intentStorageKey = `trc:birthday-gift-intent:${currentUser?.id ?? "guest"}:${post.id}:${rawAmt}`;
    // Persist the intent until the server confirms success. A retry after a lost
    // response therefore reuses the same idempotency key, including after reload.
    let idempotencyKey = sessionStorage.getItem(intentStorageKey);
    if (!idempotencyKey) {
      idempotencyKey = `bday-gift-ui:${post.id}:${crypto.randomUUID()}`;
      sessionStorage.setItem(intentStorageKey, idempotencyKey);
    }
    try {
      const res = await fetch(`/api/birthdays/posts/${post.id}/gift`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          amount: rawAmt,
          idempotencyKey,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        gift?: { beneficiary_amount?: number; reference?: string };
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setNotice({ tone: "error", message: json.error ?? "Birthday gift failed" });
      } else {
        sessionStorage.removeItem(intentStorageKey);
        setNotice({
          tone: "success",
          message: `Gift sent directly to celebrant @${post.celebrant?.username ?? "member"} (Ref: ${json.gift?.reference ?? "confirmed"}).`,
        });
      }
    } catch {
      setNotice({ tone: "error", message: "Network error while sending birthday gift." });
    } finally {
      setGiftingPostId(null);
    }
  }

  return (
    <section className="trc-card p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            Scheduled Birthday Spotlight Lane (Africa/Lagos)
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            Official moderator-scheduled birthday spotlights with celebrant-bound TRC gifting (active TRC gift split applied at transaction time; gifts credit the tagged celebrant only).
          </p>
        </div>
        {staff && (
          <button
            type="button"
            onClick={handlePublishDue}
            disabled={publishing}
            className="rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
          >
            {publishing ? "Publishing..." : "Publish Due Posts (Lagos)"}
          </button>
        )}
      </div>

      {notice && (
        <StatusBanner tone={notice.tone} title={notice.tone === "success" ? "Updated" : "Notice"} message={notice.message} />
      )}

      {staff && (
        <form onSubmit={handleSchedulePost} className="rounded-2xl border border-white/10 bg-black/30 p-4 space-y-3">
          <p className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-amber-300" />
            Schedule Celebrant Spotlight (Admin / Moderator)
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <select
              value={celebrantUserId}
              onChange={(e) => setCelebrantUserId(e.target.value)}
              className="trc-field text-xs"
              required
            >
              <option value="">Select Tagged Celebrant...</option>
              {celebrants.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.display_name || c.username} (@{c.username})
                </option>
              ))}
            </select>
            <input
              type="date"
              value={celebrationDate}
              onChange={(e) => setCelebrationDate(e.target.value)}
              className="trc-field text-xs"
              required
            />
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Spotlight headline..."
              className="trc-field text-xs"
              maxLength={160}
              required
            />
          </div>
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Birthday tribute caption..."
            rows={2}
            className="trc-field text-xs w-full"
            maxLength={2000}
          />
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as "image" | "video")}
              className="trc-field text-xs w-28"
            >
              <option value="image">Photo</option>
              <option value="video">Video</option>
            </select>
            <input
              type="url"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="https://... photo or video URL"
              className="trc-field text-xs flex-1"
            />
            <button
              type="button"
              onClick={addMediaItem}
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Attach Media
            </button>
          </div>
          {mediaItems.length > 0 && (
            <div className="flex flex-wrap gap-2 text-[11px] text-zinc-300">
              {mediaItems.map((m, idx) => (
                <span key={`${m.url}-${idx}`} className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1">
                  {m.mediaType === "video" ? <Video className="h-3 w-3" /> : <ImageIcon className="h-3 w-3" />}
                  Media #{idx + 1}
                </span>
              ))}
            </div>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="trc-gold-btn rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
          >
            {submitting ? "Scheduling..." : "Schedule Spotlight"}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {posts.length === 0 ? (
          <p className="text-xs text-zinc-400">No scheduled birthday spotlights published yet.</p>
        ) : (
          posts.map((post) => {
            const isSelf = currentUser?.id === post.celebrant_user_id;
            return (
              <article key={post.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-amber-200">{post.title}</h3>
                    <p className="text-[11px] text-zinc-400">
                      Celebrant: <span className="font-bold text-rose-300">@{post.celebrant?.username ?? "member"}</span>
                      {" · "}
                      {post.celebration_date} (Africa/Lagos)
                    </p>
                  </div>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-zinc-200">
                    {post.status}
                  </span>
                </div>
                {post.caption && <p className="text-xs text-zinc-200 leading-relaxed">{post.caption}</p>}
                {post.media_items?.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {post.media_items.map((item, idx) =>
                      item.mediaType === "video" ? (
                        <video
                          key={`${post.id}-m-${idx}`}
                          src={item.url}
                          controls
                          className="rounded-xl w-full max-h-48 object-cover bg-black"
                        />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={`${post.id}-m-${idx}`}
                          src={item.url}
                          alt={item.caption || post.title}
                          className="rounded-xl w-full max-h-48 object-cover"
                        />
                      )
                    )}
                  </div>
                )}
                {post.status === "PUBLISHED" && currentUser && !isSelf && (
                  <div className="pt-2 border-t border-white/10 flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      step="1"
                      value={giftAmounts[post.id] ?? "100"}
                      onChange={(e) =>
                        setGiftAmounts((prev) => ({ ...prev, [post.id]: e.target.value }))
                      }
                      className="trc-field text-xs w-28"
                      aria-label="TRC Coin gift amount"
                    />
                    <button
                      type="button"
                      disabled={giftingPostId === post.id}
                      onClick={() => handleSendGift(post)}
                      className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
                    >
                      <Gift className="h-3.5 w-3.5" />
                      {giftingPostId === post.id ? "Sending..." : "Gift Celebrant (TRC)"}
                    </button>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
