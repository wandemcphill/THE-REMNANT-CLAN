"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { EmojiPicker } from "frimousse";
import { Clock, Heart, Lock, Search, Smile, Sparkles } from "lucide-react";
import { StickerArt } from "@/components/stickers/StickerArt";

export interface CatalogCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
}

export interface CatalogPack {
  id: string;
  slug: string;
  title: string;
  description: string;
  category_id: string;
  cover_asset_url: string;
  price_trc: number;
  is_free: boolean;
  is_giftable: boolean;
  is_limited_edition: boolean;
}

export interface CatalogSticker {
  id: string;
  slug: string;
  phrase: string;
  asset_url: string;
  animated_asset_url?: string | null;
  meaning: string;
  example_usage: string;
  language: string;
  regional_origin: string | null;
  variant_spellings: string[];
  search_tags: string[];
  category_id: string;
  pack_id: string;
  cultural_verification_status: string;
}

export interface StickerCatalogPayload {
  categories: CatalogCategory[];
  packs: CatalogPack[];
  stickers: CatalogSticker[];
  ownedPackIds: string[];
}

export interface TrcEmojiStickerPickerProps {
  onSelectEmoji?: (emoji: string) => void;
  onSelectSticker?: (sticker: CatalogSticker) => void;
  initialCatalog?: StickerCatalogPayload;
  allowUnicodeEmoji?: boolean;
  compact?: boolean;
}

export function TrcEmojiStickerPicker({
  onSelectEmoji,
  onSelectSticker,
  initialCatalog,
  allowUnicodeEmoji = true,
  compact = false,
}: TrcEmojiStickerPickerProps) {
  const [tab, setTab] = useState<"stickers" | "emoji">("stickers");
  const [catalog, setCatalog] = useState<StickerCatalogPayload | null>(
    initialCatalog ?? null,
  );
  const [loading, setLoading] = useState(!initialCatalog);
  const [query, setQuery] = useState("");
  const [selectedPackId, setSelectedPackId] = useState<string>("all");
  const [buyingPackId, setBuyingPackId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const attemptKeysRef = useRef<Map<string, string>>(new Map());
  const [favouriteIds, setFavouriteIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  // Member-level favourites and recents (empty for guests).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [fav, rec] = await Promise.all([
          fetch("/api/stickers/favourites", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { ids: [] })),
          fetch("/api/stickers/recents", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { ids: [] })),
        ]);
        if (cancelled) return;
        // Merge so a tap that happened before the lists arrived is not lost.
        const favs: string[] = Array.isArray(fav.ids) ? fav.ids : [];
        const recs: string[] = Array.isArray(rec.ids) ? rec.ids : [];
        setFavouriteIds((prev) => Array.from(new Set([...prev, ...favs])));
        setRecentIds((prev) => Array.from(new Set([...prev, ...recs])).slice(0, 24));
      } catch {
        // Guests and offline clients simply start with empty lists.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (initialCatalog) {
      setCatalog(initialCatalog);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/stickers/catalog", { cache: "no-store" });
        const json = (await res.json()) as StickerCatalogPayload;
        if (!cancelled && Array.isArray(json.packs)) {
          setCatalog(json);
        }
      } catch {
        // Offline / unauthenticated fallback handles gracefully
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialCatalog]);

  const ownedSet = useMemo(() => {
    const s = new Set<string>(catalog?.ownedPackIds ?? []);
    for (const pk of catalog?.packs ?? []) {
      if (pk.is_free || Number(pk.price_trc) === 0) {
        s.add(pk.id);
      }
    }
    return s;
  }, [catalog]);

  const packMap = useMemo(() => {
    const map = new Map<string, CatalogPack>();
    for (const p of catalog?.packs ?? []) map.set(p.id, p);
    return map;
  }, [catalog]);

  const favouriteSet = useMemo(() => new Set(favouriteIds), [favouriteIds]);

  const filteredStickers = useMemo(() => {
    const items = catalog?.stickers ?? [];
    const q = query.trim().toLowerCase();
    if (selectedPackId === "recent" && !q) {
      const byId = new Map(items.map((s) => [s.id, s]));
      return recentIds.map((id) => byId.get(id)).filter((s): s is CatalogSticker => Boolean(s));
    }
    return items
      .filter((s) => {
        if (selectedPackId === "all" || selectedPackId === "recent") return true;
        if (selectedPackId === "favourites") return favouriteSet.has(s.id);
        return s.pack_id === selectedPackId;
      })
      .filter((s) => {
        if (!q) return true;
        return (
          s.phrase.toLowerCase().includes(q) ||
          s.meaning.toLowerCase().includes(q) ||
          s.language.toLowerCase().includes(q) ||
          s.variant_spellings.some((v) => v.toLowerCase().includes(q)) ||
          s.search_tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const aOwned = ownedSet.has(a.pack_id) ? 0 : 1;
        const bOwned = ownedSet.has(b.pack_id) ? 0 : 1;
        return aOwned - bOwned || a.phrase.localeCompare(b.phrase);
      });
  }, [catalog, query, selectedPackId, ownedSet, recentIds, favouriteSet]);

  const toggleFavourite = async (stickerId: string) => {
    const nextFavourite = !favouriteSet.has(stickerId);
    setFavouriteIds((prev) => (nextFavourite ? [stickerId, ...prev] : prev.filter((id) => id !== stickerId)));
    try {
      const res = await fetch("/api/stickers/favourites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stickerId, favourite: nextFavourite }),
      });
      if (!res.ok) throw new Error("favourite failed");
    } catch {
      // Roll back the optimistic change (guests, offline or cap reached).
      setFavouriteIds((prev) => (nextFavourite ? prev.filter((id) => id !== stickerId) : [stickerId, ...prev]));
      setNotice("Sign in to save favourite stickers.");
    }
  };

  const pickSticker = (stk: CatalogSticker) => {
    onSelectSticker?.(stk);
    setRecentIds((prev) => [stk.id, ...prev.filter((id) => id !== stk.id)].slice(0, 24));
    void fetch("/api/stickers/recents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stickerId: stk.id }),
    }).catch(() => undefined);
  };

  const handleQuickUnlock = async (pack: CatalogPack) => {
    const existing = attemptKeysRef.current.get(pack.id);
    const idempotencyKey =
      existing ??
      (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `buy-${pack.id}-${Date.now()}`);
    attemptKeysRef.current.set(pack.id, idempotencyKey);
    setBuyingPackId(pack.id);
    setNotice(null);
    try {
      const res = await fetch("/api/stickers/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId: pack.id, idempotencyKey }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        purchase?: { ownership_id?: string | null };
      };
      if (!res.ok || (json.purchase && !json.purchase.ownership_id)) {
        if (res.status >= 400 && res.status < 500) attemptKeysRef.current.delete(pack.id);
        setNotice(json.error || "Unable to unlock pack.");
        return;
      }
      attemptKeysRef.current.delete(pack.id);
      setCatalog((prev) =>
        prev
          ? {
              ...prev,
              ownedPackIds: Array.from(new Set([...prev.ownedPackIds, pack.id])),
            }
          : prev,
      );
      setNotice(`Unlocked "${pack.title}" permanently!`);
    } catch {
      setNotice("Network error unlocking pack. Retry safely.");
    } finally {
      setBuyingPackId(null);
    }
  };

  return (
    <div
      className={`rounded-2xl border border-white/15 bg-zinc-950/95 text-white shadow-xl ${
        compact ? "p-2.5 space-y-2.5" : "p-3.5 space-y-3"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl bg-white/5 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab("stickers")}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
              tab === "stickers"
                ? "bg-amber-400 text-black"
                : "text-zinc-300 hover:text-white"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> TRC Stickers
          </button>
          {allowUnicodeEmoji ? (
            <button
              type="button"
              onClick={() => setTab("emoji")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
                tab === "emoji"
                  ? "bg-amber-400 text-black"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              <Smile className="h-3.5 w-3.5" /> Emoji
            </button>
          ) : null}
        </div>
        <Link
          href="/stickers"
          className="text-[11px] font-semibold text-amber-300 hover:underline"
        >
          Sticker Shop
        </Link>
      </div>

      {notice ? (
        <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-100">
          {notice}
        </p>
      ) : null}

      {tab === "stickers" ? (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Naija slang, phrase or tag..."
              aria-label="Search TRC stickers"
              className="w-full rounded-xl border border-white/10 bg-white/5 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 text-[11px]">
            <button
              type="button"
              onClick={() => setSelectedPackId("recent")}
              aria-pressed={selectedPackId === "recent"}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${
                selectedPackId === "recent" ? "bg-amber-400 text-black" : "bg-white/10 text-zinc-300"
              }`}
            >
              <Clock className="h-2.5 w-2.5" /> Recent
            </button>
            <button
              type="button"
              onClick={() => setSelectedPackId("favourites")}
              aria-pressed={selectedPackId === "favourites"}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${
                selectedPackId === "favourites" ? "bg-amber-400 text-black" : "bg-white/10 text-zinc-300"
              }`}
            >
              <Heart className="h-2.5 w-2.5" /> Favourites
            </button>
            <button
              type="button"
              onClick={() => setSelectedPackId("all")}
              className={`shrink-0 rounded-full px-2.5 py-1 font-semibold ${
                selectedPackId === "all"
                  ? "bg-amber-400 text-black"
                  : "bg-white/10 text-zinc-300"
              }`}
            >
              All
            </button>
            {(catalog?.packs ?? []).map((pk) => {
              const owned = ownedSet.has(pk.id);
              return (
                <button
                  key={pk.id}
                  type="button"
                  onClick={() => setSelectedPackId(pk.id)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${
                    selectedPackId === pk.id
                      ? "bg-amber-400 text-black"
                      : owned
                        ? "bg-emerald-500/15 text-emerald-200 border border-emerald-400/30"
                        : "bg-white/10 text-zinc-300"
                  }`}
                >
                  {!owned ? <Lock className="h-2.5 w-2.5" /> : null}
                  {pk.title}
                </button>
              );
            })}
          </div>

          {loading ? (
            <p className="py-6 text-center text-xs text-zinc-400">
              Loading TRC stickers...
            </p>
          ) : filteredStickers.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-400">
              {query
                ? <>No stickers match &ldquo;{query}&rdquo;.</>
                : selectedPackId === "recent"
                  ? "Stickers you send will show up here."
                  : selectedPackId === "favourites"
                    ? "Tap the heart on a sticker to save it here."
                    : "No stickers in this pack yet."}
            </p>
          ) : (
            <div className="grid max-h-60 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
              {filteredStickers.map((stk) => {
                const pack = packMap.get(stk.pack_id);
                const owned = ownedSet.has(stk.pack_id);
                return (
                  <div
                    key={stk.id}
                    className="relative flex flex-col items-center rounded-xl border border-white/10 bg-white/[0.04] p-1.5 text-center"
                  >
                    <button
                      type="button"
                      onClick={() => void toggleFavourite(stk.id)}
                      aria-label={favouriteSet.has(stk.id) ? `Remove ${stk.phrase} from favourites` : `Favourite ${stk.phrase}`}
                      aria-pressed={favouriteSet.has(stk.id)}
                      className="absolute right-1 top-1 z-10 rounded-full bg-black/40 p-1 text-zinc-300 hover:text-rose-300"
                    >
                      <Heart className={`h-3 w-3 ${favouriteSet.has(stk.id) ? "fill-rose-400 text-rose-400" : ""}`} />
                    </button>
                    <button
                      type="button"
                      disabled={!owned}
                      onClick={() => owned && pickSticker(stk)}
                      title={
                        owned
                          ? `${stk.phrase} — ${stk.meaning}`
                          : `Unlock ${pack?.title ?? "pack"} (${pack?.price_trc ?? 0} TRC) to send`
                      }
                      className="flex w-full flex-col items-center gap-1 disabled:opacity-60"
                    >
                      <StickerArt
                        sticker={stk}
                        animate="hover"
                        className="h-14 w-16 object-contain"
                      />
                      <span className="line-clamp-1 text-[10px] font-semibold text-zinc-100">
                        {stk.phrase}
                      </span>
                    </button>

                    {!owned && pack ? (
                      <button
                        type="button"
                        disabled={buyingPackId === pack.id}
                        onClick={() => void handleQuickUnlock(pack)}
                        className="mt-1 inline-flex w-full items-center justify-center gap-1 rounded-lg bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-400/30 disabled:opacity-50"
                      >
                        <Lock className="h-2.5 w-2.5" />
                        {buyingPackId === pack.id
                          ? "..."
                          : `${pack.price_trc} TRC`}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="h-64 overflow-hidden rounded-xl border border-white/10 bg-zinc-900">
          <EmojiPicker.Root
            emojibaseUrl="/emoji-data"
            locale="en"
            columns={8}
            className="flex h-full w-full flex-col"
            onEmojiSelect={(emoji) => onSelectEmoji?.(emoji.emoji)}
          >
            <EmojiPicker.Search
              placeholder="Search Unicode emoji..."
              className="m-2 rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-xs text-white focus:outline-none"
            />
            <EmojiPicker.Viewport className="relative flex-1 overflow-y-auto px-2 pb-2">
              <EmojiPicker.Loading className="p-4 text-center text-xs text-zinc-400">
                Loading emojis...
              </EmojiPicker.Loading>
              <EmojiPicker.Empty className="p-4 text-center text-xs text-zinc-400">
                No emoji found.
              </EmojiPicker.Empty>
              <EmojiPicker.List
                components={{
                  CategoryHeader: ({ category, ...props }) => (
                    <div
                      {...props}
                      className="sticky top-0 bg-zinc-900/95 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400"
                    >
                      {category.label}
                    </div>
                  ),
                  Row: ({ children, ...props }) => (
                    <div {...props} className="flex items-center justify-between">
                      {children}
                    </div>
                  ),
                  Emoji: ({ emoji, ...props }) => (
                    <button
                      {...props}
                      type="button"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-white/10 data-[active]:bg-amber-400/20"
                    >
                      {emoji.emoji}
                    </button>
                  ),
                }}
              />
            </EmojiPicker.Viewport>
          </EmojiPicker.Root>
        </div>
      )}
    </div>
  );
}


