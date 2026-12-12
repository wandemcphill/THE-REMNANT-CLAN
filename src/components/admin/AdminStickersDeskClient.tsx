"use client";

import { useCallback, useEffect, useState } from "react";

export function AdminStickersDeskClient() {
  const [loading, setLoading] = useState(true);
  const [packs, setPacks] = useState<Array<Record<string, unknown>>>([]);
  const [stickers, setStickers] = useState<Array<Record<string, unknown>>>([]);
  const [gifts, setGifts] = useState<Array<Record<string, unknown>>>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/stickers", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) {
      setPacks(json.packs ?? []);
      setStickers(json.stickers ?? []);
      setGifts(json.gifts ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function postAction(payload: Record<string, unknown>, message: string) {
    const res = await fetch("/api/admin/stickers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setFeedback(res.ok ? message : json?.error ?? "Update failed");
    if (res.ok) await load();
  }

  if (loading) return <p className="text-sm text-zinc-400">Loading Sticker &amp; Gift catalog...</p>;

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200">
          {feedback}
        </div>
      )}

      <section className="trc-card space-y-3 rounded-2xl p-5">
        <h2 className="text-base font-bold text-amber-100">
          Sticker Cultural Verification &amp; Moderation Queue ({stickers.length})
        </h2>
        <div className="max-h-96 space-y-2 overflow-y-auto">
          {stickers.map((s, idx) => (
            <div
              key={String(s.id)}
              className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-zinc-100">
                    {String(s.phrase)}{" "}
                    <span className="font-normal text-zinc-400">({String(s.language)})</span>
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Cultural: {String(s.cultural_verification_status)} · Approval:{" "}
                    {String(s.approval_status)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <select
                    aria-label={`${String(s.phrase)} moderation class`}
                    value={String(s.moderation_class ?? "all_ages")}
                    onChange={(e) => {
                      const next = [...stickers];
                      next[idx] = { ...s, moderation_class: e.target.value };
                      setStickers(next);
                    }}
                    className="rounded-lg border border-white/10 bg-black/50 px-2 py-1 text-[11px] text-white"
                  >
                    <option value="all_ages">All Ages</option>
                    <option value="mild_banter">Mild Banter</option>
                    <option value="restricted">Restricted</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        {
                          action: "update_sticker",
                          stickerId: s.id,
                          meaning: s.meaning,
                          example_usage: s.example_usage,
                          moderation_class: s.moderation_class,
                        },
                        `Saved edits for "${String(s.phrase)}".`,
                      )
                    }
                    className="rounded-lg bg-sky-500/20 px-2.5 py-1 font-semibold text-sky-200 cursor-pointer"
                  >
                    Save Text
                  </button>
                  {s.cultural_verification_status === "pending_native_review" && (
                    <button
                      type="button"
                      onClick={() =>
                        postAction(
                          {
                            action: "update_sticker",
                            stickerId: s.id,
                            cultural_verification_status: "native_verified",
                            approval_status: "approved",
                          },
                          `Marked "${String(s.phrase)}" native verified.`,
                        )
                      }
                      className="rounded-lg bg-emerald-500/20 px-2.5 py-1 font-semibold text-emerald-300 cursor-pointer"
                    >
                      Mark Native Verified
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        {
                          action: "update_sticker",
                          stickerId: s.id,
                          approval_status: s.approval_status === "approved" ? "retired" : "approved",
                        },
                        `Updated "${String(s.phrase)}" status.`,
                      )
                    }
                    className="rounded-lg bg-zinc-800 px-2.5 py-1 text-zinc-300 cursor-pointer"
                  >
                    {s.approval_status === "approved" ? "Retire" : "Approve"}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={String(s.meaning ?? "")}
                  onChange={(e) => {
                    const next = [...stickers];
                    next[idx] = { ...s, meaning: e.target.value };
                    setStickers(next);
                  }}
                  placeholder="Meaning"
                  className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] text-zinc-200"
                />
                <input
                  type="text"
                  value={String(s.example_usage ?? "")}
                  onChange={(e) => {
                    const next = [...stickers];
                    next[idx] = { ...s, example_usage: e.target.value };
                    setStickers(next);
                  }}
                  placeholder="Example usage"
                  className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 text-[11px] text-zinc-200"
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">Sticker Packs Pricing &amp; Gifting</h2>
          <div className="space-y-2">
            {packs.map((p, idx) => (
              <div
                key={String(p.id)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-zinc-100">{String(p.title)}</p>
                  <p className="text-[11px] text-zinc-400">
                    {String(p.status)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    aria-label={`${String(p.title)} price TRC`}
                    value={Number(p.price_trc ?? 0)}
                    onChange={(e) => {
                      const next = [...packs];
                      next[idx] = { ...p, price_trc: Number(e.target.value) };
                      setPacks(next);
                    }}
                    className="w-20 rounded-lg border border-white/10 bg-black/50 px-2 py-1 text-right text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        { action: "update_pack", packId: p.id, price_trc: p.price_trc },
                        `Saved price for ${String(p.title)}.`,
                      )
                    }
                    className="rounded-lg bg-sky-500/20 px-2.5 py-1 text-sky-200 cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        { action: "update_pack", packId: p.id, is_giftable: !p.is_giftable },
                        "Updated pack gift eligibility.",
                      )
                    }
                    className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-amber-200 cursor-pointer"
                  >
                    {p.is_giftable ? "Giftable" : "Self-Only"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        {
                          action: "update_pack",
                          packId: p.id,
                          status: p.status === "published" ? "retired" : "published",
                        },
                        "Updated pack publication status.",
                      )
                    }
                    className="rounded-lg bg-zinc-800 px-2.5 py-1 text-zinc-300 cursor-pointer"
                  >
                    {p.status === "published" ? "Retire" : "Publish"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">Simple Appreciation Gifts</h2>
          <div className="space-y-2">
            {gifts.map((g, idx) => (
              <div
                key={String(g.id)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-zinc-100">{String(g.title)}</p>
                  <p className="text-[11px] text-zinc-400">Simple appreciation item</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    aria-label={`${String(g.title)} price TRC`}
                    value={Number(g.price_trc ?? 1)}
                    onChange={(e) => {
                      const next = [...gifts];
                      next[idx] = { ...g, price_trc: Number(e.target.value) };
                      setGifts(next);
                    }}
                    className="w-20 rounded-lg border border-white/10 bg-black/50 px-2 py-1 text-right text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        { action: "update_gift_item", giftId: g.id, price_trc: g.price_trc },
                        `Saved ${String(g.title)} price.`,
                      )
                    }
                    className="rounded-lg bg-sky-500/20 px-2.5 py-1 text-sky-200 cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        { action: "update_gift_item", giftId: g.id, is_active: !g.is_active },
                        "Updated gift item availability.",
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                      g.is_active ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {g.is_active ? "Active" : "Disabled"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
