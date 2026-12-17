"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import {
  GIFT_ANIMATION_KEYS,
  GIFT_AVAILABILITY,
  GIFT_CATEGORIES,
} from "@/lib/gifts/gift-catalog-admin";

type GiftRow = Record<string, unknown>;
type PostAction = (payload: Record<string, unknown>, message: string) => Promise<void>;

interface Props {
  gifts: GiftRow[];
  setGifts: (next: GiftRow[]) => void;
  postAction: PostAction;
}

const EMPTY_NEW = {
  slug: "",
  title: "",
  description: "",
  asset_url: "",
  price_trc: 100,
  tier: 1,
  animation_key: "",
  category: "celebration",
  availability: "everywhere",
};

const field =
  "rounded-lg border border-white/10 bg-black/50 px-2 py-1 text-xs text-white placeholder:text-zinc-500";

/**
 * Admin control for the gift catalogue: add, edit, price, activate/deactivate and reorder.
 * Price edits only affect future sends; sent gifts keep the amount they were charged.
 */
export function AdminGiftCatalogue({ gifts, setGifts, postAction }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(EMPTY_NEW);

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= gifts.length) return;
    const next = [...gifts];
    [next[index], next[target]] = [next[target], next[index]];
    setGifts(next);
    void postAction(
      { action: "reorder_gift_items", orderedIds: next.map((g) => String(g.id)) },
      "Gift order saved.",
    );
  };

  const patchLocal = (index: number, patch: GiftRow) => {
    const next = [...gifts];
    next[index] = { ...gifts[index], ...patch };
    setGifts(next);
  };

  return (
    <section className="trc-card space-y-3 rounded-2xl p-5" data-testid="admin-gift-catalogue">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-amber-100">Gift Catalogue ({gifts.length})</h2>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1 text-xs font-semibold text-amber-200 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> {adding ? "Close" : "Add gift"}
        </button>
      </div>
      <p className="text-[11px] text-zinc-400">
        New gifts start deactivated. Prices apply to future sends only; past gifts keep what they cost.
        Art must be a WebP/PNG/JPG/AVIF/GIF image (SVG is rejected).
      </p>

      {adding && (
        <form
          className="grid gap-2 rounded-xl border border-amber-400/20 bg-zinc-900/60 p-3 text-xs sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            await postAction(
              { action: "create_gift_item", ...draft, animation_key: draft.animation_key || null },
              `Created ${draft.title} (inactive until you enable it).`,
            );
            setDraft(EMPTY_NEW);
            setAdding(false);
          }}
        >
          <input className={field} placeholder="slug (e.g. golden-agbada)" value={draft.slug} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} required />
          <input className={field} placeholder="Title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required />
          <input className={`${field} sm:col-span-2`} placeholder="Art URL (/gift-engine/gifts/name.webp)" value={draft.asset_url} onChange={(e) => setDraft({ ...draft, asset_url: e.target.value })} required />
          <input className={`${field} sm:col-span-2`} placeholder="Description" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
          <label className="flex items-center gap-2 text-zinc-300">
            Price TRC
            <input type="number" min={1} className={`${field} w-24`} value={draft.price_trc} onChange={(e) => setDraft({ ...draft, price_trc: Number(e.target.value) })} />
          </label>
          <label className="flex items-center gap-2 text-zinc-300">
            Tier
            <select className={field} value={draft.tier} onChange={(e) => setDraft({ ...draft, tier: Number(e.target.value) })}>
              {[1, 2, 3].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-zinc-300">
            Animation
            <select className={field} value={draft.animation_key} onChange={(e) => setDraft({ ...draft, animation_key: e.target.value })}>
              <option value="">Tier default</option>
              {GIFT_ANIMATION_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-zinc-300">
            Available in
            <select className={field} value={draft.availability} onChange={(e) => setDraft({ ...draft, availability: e.target.value })}>
              {GIFT_AVAILABILITY.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <button type="submit" className="rounded-lg bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-200 sm:col-span-2 cursor-pointer">
            Create gift
          </button>
        </form>
      )}

      <div className="space-y-2">
        {gifts.map((g, idx) => {
          const id = String(g.id);
          const editing = editingId === id;
          return (
            <div key={id} className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex flex-col">
                    <button type="button" aria-label={`Move ${String(g.title)} up`} disabled={idx === 0} onClick={() => move(idx, -1)} className="text-zinc-400 disabled:opacity-30 cursor-pointer">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" aria-label={`Move ${String(g.title)} down`} disabled={idx === gifts.length - 1} onClick={() => move(idx, 1)} className="text-zinc-400 disabled:opacity-30 cursor-pointer">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-zinc-100">{String(g.title)}</p>
                    <p className="text-[11px] text-zinc-400">
                      {String(g.slug)} · tier {String(g.tier ?? 1)} · {String(g.availability ?? "everywhere")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    aria-label={`${String(g.title)} price TRC`}
                    value={Number(g.price_trc ?? 1)}
                    onChange={(e) => patchLocal(idx, { price_trc: Number(e.target.value) })}
                    className="w-20 rounded-lg border border-white/10 bg-black/50 px-2 py-1 text-right text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => postAction({ action: "update_gift_item", giftId: g.id, price_trc: g.price_trc }, `Saved ${String(g.title)} price (future sends only).`)}
                    className="rounded-lg bg-sky-500/20 px-2.5 py-1 text-sky-200 cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(editing ? null : id)}
                    className="rounded-lg bg-white/10 px-2.5 py-1 text-zinc-200 cursor-pointer"
                  >
                    {editing ? "Done" : "Edit"}
                  </button>
                  <button
                    type="button"
                    onClick={() => postAction({ action: "update_gift_item", giftId: g.id, is_active: !g.is_active }, "Updated gift item availability.")}
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${g.is_active ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-400"}`}
                  >
                    {g.is_active ? "Active" : "Disabled"}
                  </button>
                </div>
              </div>

              {editing && (
                <div className="grid gap-2 border-t border-white/5 pt-2 sm:grid-cols-2">
                  <input className={field} aria-label="Title" value={String(g.title ?? "")} onChange={(e) => patchLocal(idx, { title: e.target.value })} />
                  <input className={field} aria-label="Art URL" value={String(g.asset_url ?? "")} onChange={(e) => patchLocal(idx, { asset_url: e.target.value })} />
                  <input className={`${field} sm:col-span-2`} aria-label="Description" value={String(g.description ?? "")} onChange={(e) => patchLocal(idx, { description: e.target.value })} />
                  <label className="flex items-center gap-2 text-zinc-300">
                    Tier
                    <select className={field} value={Number(g.tier ?? 1)} onChange={(e) => patchLocal(idx, { tier: Number(e.target.value) })}>
                      {[1, 2, 3, 4].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-zinc-300">
                    Category
                    <select className={field} value={String(g.category ?? "general")} onChange={(e) => patchLocal(idx, { category: e.target.value })}>
                      {GIFT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-zinc-300">
                    Available in
                    <select className={field} value={String(g.availability ?? "everywhere")} onChange={(e) => patchLocal(idx, { availability: e.target.value })}>
                      {GIFT_AVAILABILITY.map((a) => <option key={a} value={a}>{a}</option>)}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        {
                          action: "update_gift_item",
                          giftId: g.id,
                          title: g.title,
                          description: g.description,
                          asset_url: String(g.asset_url ?? "").toLowerCase().endsWith(".svg") ? undefined : g.asset_url,
                          tier: g.tier,
                          category: g.category,
                          availability: g.availability,
                        },
                        `Saved ${String(g.title)}.`,
                      )
                    }
                    className="rounded-lg bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-200 cursor-pointer"
                  >
                    Save changes
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

