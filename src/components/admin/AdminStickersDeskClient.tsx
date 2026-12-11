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
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {stickers.map((s) => (
            <div
              key={String(s.id)}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="font-bold text-zinc-100">
                  {String(s.phrase)}{" "}
                  <span className="font-normal text-zinc-400">({String(s.language)})</span>
                </p>
                <p className="truncate text-[11px] text-zinc-400">
                  {String(s.meaning)} · Cultural: {String(s.cultural_verification_status)} · Approval:{" "}
                  {String(s.approval_status)}
                </p>
              </div>
              <div className="flex gap-1.5">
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
                    className="rounded-lg bg-emerald-500/20 px-2.5 py-1 font-semibold text-emerald-300"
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
                  className="rounded-lg bg-zinc-800 px-2.5 py-1 text-zinc-300"
                >
                  {s.approval_status === "approved" ? "Retire" : "Approve"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">Sticker Packs Pricing &amp; Gifting</h2>
          <div className="space-y-2">
            {packs.map((p) => (
              <div
                key={String(p.id)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-zinc-100">{String(p.title)}</p>
                  <p className="text-[11px] text-zinc-400">
                    {String(p.price_trc)} TRC · {String(p.status)}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        { action: "update_pack", packId: p.id, is_giftable: !p.is_giftable },
                        "Updated pack gift eligibility.",
                      )
                    }
                    className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-amber-200"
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
                    className="rounded-lg bg-zinc-800 px-2.5 py-1 text-zinc-300"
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
            {gifts.map((g) => (
              <div
                key={String(g.id)}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-zinc-100">{String(g.title)}</p>
                  <p className="text-[11px] text-zinc-400">{String(g.price_trc)} TRC</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    postAction(
                      { action: "update_gift_item", giftId: g.id, is_active: !g.is_active },
                      "Updated gift item availability.",
                    )
                  }
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    g.is_active ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {g.is_active ? "Active" : "Disabled"}
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
