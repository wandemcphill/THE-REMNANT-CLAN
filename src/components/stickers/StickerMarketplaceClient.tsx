"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Gift, Lock, Search, Sparkles, X } from "lucide-react";
import { PageHeader } from "@/components/layout/PageChrome";
import {
  type CatalogCategory,
  type CatalogPack,
  type CatalogSticker,
} from "@/components/stickers/TrcEmojiStickerPicker";
import { StickerArt } from "@/components/stickers/StickerArt";
import { StatusBanner } from "@/components/ui/StatePrimitives";

interface StickerMarketplaceClientProps {
  isAuthenticated: boolean;
  categories: CatalogCategory[];
  packs: CatalogPack[];
  stickers: CatalogSticker[];
  initialOwnedPackIds: string[];
}

export function StickerMarketplaceClient({
  isAuthenticated,
  categories,
  packs,
  stickers,
  initialOwnedPackIds,
}: StickerMarketplaceClientProps) {
  const [view, setView] = useState<"browse" | "library">("browse");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedLanguage, setSelectedLanguage] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [ownedIds, setOwnedIds] = useState<string[]>(initialOwnedPackIds);
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [giftPackTarget, setGiftPackTarget] = useState<CatalogPack | null>(null);
  const [recipientQuery, setRecipientQuery] = useState("");
  const [recipientResults, setRecipientResults] = useState<
    Array<{ id: string; username: string; display_name: string }>
  >([]);
  const [selectedRecipient, setSelectedRecipient] = useState<{
    id: string;
    username: string;
    display_name: string;
  } | null>(null);
  const [giftingBusy, setGiftingBusy] = useState(false);
  const [banner, setBanner] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const attemptKeysRef = useRef<Map<string, string>>(new Map());

  const getAttemptKey = (sig: string) => {
    const existing = attemptKeysRef.current.get(sig);
    if (existing) return existing;
    const key =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    attemptKeysRef.current.set(sig, key);
    return key;
  };

  useEffect(() => {
    if (!giftPackTarget) return;
    let active = true;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/discovery?tab=active&limit=12&q=${encodeURIComponent(recipientQuery.trim())}`,
        );
        const json = (await res.json().catch(() => ({}))) as {
          items?: Array<{ id: string; username: string; display_name: string }>;
        };
        if (active && Array.isArray(json.items)) {
          setRecipientResults(json.items);
        }
      } catch {
        // ignore transient search failures
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [giftPackTarget, recipientQuery]);

  async function handleConfirmGiftPack() {
    if (!giftPackTarget || !selectedRecipient || giftingBusy) return;
    const sig = `gift:${giftPackTarget.id}:${selectedRecipient.id}`;
    const idempotencyKey = getAttemptKey(sig);
    setGiftingBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/stickers/gift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          packId: giftPackTarget.id,
          recipientUserId: selectedRecipient.id,
          contextType: "sticker_marketplace",
          idempotencyKey,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500) attemptKeysRef.current.delete(sig);
        setBanner({ tone: "error", text: data.error || "Could not gift sticker pack." });
        return;
      }
      attemptKeysRef.current.delete(sig);
      setBanner({
        tone: "success",
        text: `Gifted ${giftPackTarget.title} permanently to @${selectedRecipient.username}!`,
      });
      setGiftPackTarget(null);
      setSelectedRecipient(null);
      setRecipientQuery("");
    } catch {
      setBanner({ tone: "error", text: "Network error gifting sticker pack. Retry safely." });
    } finally {
      setGiftingBusy(false);
    }
  }

  const ownedSet = useMemo(() => {
    const s = new Set(ownedIds);
    for (const p of packs) {
      if (p.is_free || Number(p.price_trc) === 0) s.add(p.id);
    }
    return s;
  }, [ownedIds, packs]);

  const languages = useMemo(() => {
    const langs = new Set<string>();
    for (const st of stickers) {
      if (st.language) langs.add(st.language);
    }
    return Array.from(langs).sort();
  }, [stickers]);

  const filteredStickers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stickers.filter((s) => {
      if (view === "library" && !ownedSet.has(s.pack_id)) return false;
      if (selectedCategory !== "all" && s.category_id !== selectedCategory) return false;
      if (selectedLanguage !== "all" && s.language !== selectedLanguage) return false;
      if (!q) return true;
      return (
        s.phrase.toLowerCase().includes(q) ||
        s.meaning.toLowerCase().includes(q) ||
        s.variant_spellings.some((v) => v.toLowerCase().includes(q)) ||
        s.search_tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [stickers, view, ownedSet, selectedCategory, selectedLanguage, search]);

  const handleBuyPack = async (pack: CatalogPack) => {
    if (!isAuthenticated) {
      setBanner({ tone: "error", text: "Sign in to unlock TRC sticker packs." });
      return;
    }
    const sig = `buy:${pack.id}`;
    const idempotencyKey = getAttemptKey(sig);
    setBusyPackId(pack.id);
    setBanner(null);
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
        if (res.status >= 400 && res.status < 500) attemptKeysRef.current.delete(sig);
        setBanner({ tone: "error", text: json.error || "Purchase did not confirm ownership. Please retry." });
        return;
      }
      attemptKeysRef.current.delete(sig);
      setOwnedIds((prev) => Array.from(new Set([...prev, pack.id])));
      setBanner({
        tone: "success",
        text: `Unlocked "${pack.title}" permanently! Use it across Chase, Arena, and DMs with no extra per-send cost.`,
      });
    } catch {
      setBanner({ tone: "error", text: "Network error purchasing sticker pack. Retry safely." });
    } finally {
      setBusyPackId(null);
    }
  };

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );
  const packById = useMemo(() => new Map(packs.map((p) => [p.id, p])), [packs]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="TRC Shop · Stickers & Stage Gifts"
        title="TRC Digital Shop"
        description="Browse free and paid Nigerian slang sticker packs permanently unlocked with Ordinary TRC Coins, plus contextual animated Stage Gifts used across LIVE shows, CHASE, board games, and DMs."
        action={
          <div className="flex flex-wrap gap-2">
            {!isAuthenticated ? (
              <Link
                href="/auth?mode=login&next=/stickers"
                className="inline-flex min-h-10 items-center rounded-xl bg-[#8B5CF6] px-3.5 text-xs font-extrabold text-white hover:brightness-110 transition"
              >
                Sign in to Unlock
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => setView("browse")}
              className={`min-h-10 rounded-xl px-3.5 text-xs font-bold cursor-pointer ${
                view === "browse" ? "trc-gold-btn" : "trc-btn-quiet"
              }`}
            >
              Browse Shop
            </button>
            <button
              type="button"
              onClick={() => setView("library")}
              className={`min-h-10 rounded-xl px-3.5 text-xs font-bold cursor-pointer ${
                view === "library" ? "trc-gold-btn" : "trc-btn-quiet"
              }`}
            >
              My Library ({ownedSet.size})
            </button>
          </div>
        }
      />

      {/* Contextual Stage Gifts Showcase (Genuine Gift Catalog Preview) */}
      <section className="rounded-2xl border border-[#A78BFA]/30 bg-[var(--trc-surface)] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#C4B5FD]">
            Live Stage &amp; Room Virtual Gifts
          </p>
          <p className="text-sm font-bold text-white">
            Send animated gifts directly inside LIVE shows, games, profiles, and DMs
          </p>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            Virtual gifts use your Ordinary TRC Coin balance with transparent creator splits
            (70/30 standard, or 40/30/30 on hosted stages) and trigger real-time stage overlays.
          </p>
        </div>
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1 lg:pb-0 no-scrollbar shrink-0">
          {[
            { src: "/gift-engine/gifts/royal-crown.webp", name: "Royal Crown" },
            { src: "/gift-engine/gifts/champion-trophy.webp", name: "Trophy" },
            { src: "/gift-engine/gifts/talking-drum.webp", name: "Talking Drum" },
            { src: "/gift-engine/gifts/party-jollof.webp", name: "Party Jollof" },
            { src: "/gift-engine/gifts/owambe-spray.webp", name: "Owambe Spray" },
          ].map((gift) => (
            <div
              key={gift.name}
              className="flex flex-col items-center rounded-xl border border-white/10 bg-[#081026] px-2.5 py-2 shrink-0 w-20"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={gift.src}
                alt={gift.name}
                loading="lazy"
                className="h-10 w-10 object-contain"
              />
              <span className="mt-1 text-[10px] font-bold text-[#D5E0F5] truncate max-w-full">
                {gift.name}
              </span>
            </div>
          ))}
        </div>
      </section>

      {banner ? <StatusBanner tone={banner.tone} message={banner.text} /> : null}

      {/* Pack Shelf */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
          <Sparkles className="h-4 w-4" />
          {view === "library" ? "Your Owned Sticker Packs" : "Featured Sticker Packs"}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {packs
            .filter((p) => view === "browse" || ownedSet.has(p.id))
            .map((pack) => {
              const owned = ownedSet.has(pack.id);
              const count = stickers.filter((s) => s.pack_id === pack.id).length;
              return (
                <article
                  key={pack.id}
                  className="trc-card rounded-3xl border border-white/10 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pack.cover_asset_url}
                      alt={pack.title}
                      className="h-14 w-16 shrink-0 object-contain"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1">
                        {pack.is_limited_edition ? (
                          <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                            Limited
                          </span>
                        ) : null}
                        <span className="text-[10px] text-zinc-400">
                          {categoryNameById.get(pack.category_id)}
                        </span>
                      </div>
                      <h3 className="font-display text-sm font-bold text-white mt-0.5">
                        {pack.title}
                      </h3>
                      <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
                        {pack.description}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-1">{count} stickers</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                    {owned ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" /> Owned Permanently
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyPackId === pack.id}
                        onClick={() => void handleBuyPack(pack)}
                        className="trc-gold-btn inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-50"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        {busyPackId === pack.id
                          ? "Unlocking..."
                          : `Unlock ${pack.price_trc} TRC`}
                      </button>
                    )}

                    {pack.is_giftable ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (!isAuthenticated) {
                            setBanner({
                              tone: "error",
                              text: "Sign in to gift a sticker pack to another member.",
                            });
                            return;
                          }
                          setGiftPackTarget(pack);
                          setSelectedRecipient(null);
                          setRecipientQuery("");
                        }}
                        title="Gift this sticker pack permanently to a player"
                        className="trc-btn-quiet inline-flex min-h-9 items-center gap-1 px-2.5 text-xs cursor-pointer"
                      >
                        <Gift className="h-3.5 w-3.5 text-amber-300" /> Gift
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
        </div>
      </section>

      {/* Search & Filter Slang Explorer */}
      <section className="trc-card rounded-3xl border border-white/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Nigerian phrases, spellings, meanings..."
              className="w-full rounded-xl border border-white/10 bg-white/5 pl-9 pr-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter sticker category"
              className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
            >
              <option value="all">All 15 Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              aria-label="Filter sticker language"
              className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
            >
              <option value="all">All Languages</option>
              {languages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredStickers.map((stk) => {
            const pk = packById.get(stk.pack_id);
            const owned = ownedSet.has(stk.pack_id);
            return (
              <div
                key={stk.id}
                className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3"
              >
                <StickerArt
                  sticker={stk}
                  animate="hover"
                  className="h-16 w-20 shrink-0 object-contain"
                />
                <div className="min-w-0 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-white">{stk.phrase}</span>
                    {stk.cultural_verification_status === "pending_native_review" ? (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-200">
                        Pending native review
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-zinc-400">{stk.language}</p>
                  <p className="text-[11px] text-zinc-200 leading-relaxed">
                    {stk.meaning}
                  </p>
                  <p className="text-[10px] text-zinc-500">
                    Pack: {pk?.title ?? "Sticker Pack"} ·{" "}
                    {owned ? "Owned" : `${pk?.price_trc ?? 0} TRC`}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {giftPackTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Gift sticker pack"
        >
          <div className="trc-sheet w-full max-w-md rounded-2xl border border-amber-400/35 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-white truncate">
                  Gift {giftPackTarget.title}
                </h3>
                <p className="text-xs text-amber-300">
                  {giftPackTarget.price_trc} TRC · Permanent recipient unlock
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGiftPackTarget(null)}
                className="rounded-lg p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Close gift modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              type="search"
              value={recipientQuery}
              onChange={(e) => setRecipientQuery(e.target.value)}
              placeholder="Search member username or display name..."
              className="trc-field w-full text-sm"
            />

            <div className="max-h-48 space-y-1.5 overflow-y-auto">
              {recipientResults.length === 0 ? (
                <p className="text-xs text-zinc-400">No matching members found.</p>
              ) : (
                recipientResults.map((member) => {
                  const active = selectedRecipient?.id === member.id;
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => setSelectedRecipient(member)}
                      className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs cursor-pointer ${
                        active
                          ? "border-amber-400 bg-amber-500/15 text-amber-100"
                          : "border-white/10 bg-white/[0.03] text-zinc-200 hover:border-white/25"
                      }`}
                    >
                      <span className="font-semibold truncate">{member.display_name}</span>
                      <span className="text-zinc-400">@{member.username}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setGiftPackTarget(null)}
                className="trc-btn-quiet rounded-xl px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedRecipient || giftingBusy}
                onClick={() => void handleConfirmGiftPack()}
                className="trc-gold-btn rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                {giftingBusy
                  ? "Sending..."
                  : `Gift Pack (${giftPackTarget.price_trc} TRC)`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
