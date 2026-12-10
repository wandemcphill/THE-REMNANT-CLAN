"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Wrench,
  PauseCircle,
  Trash2,
  BarChart3,
  ShoppingBag,
  Plus,
  Globe2,
  Users,
  Save,
  ShieldAlert,
  Banknote,
  Gift,
  Swords,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  AdCampaign,
  AffiliateCommunity,
  BusinessProduct,
  CoinListing,
  Profile,
} from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";

interface RoleToolsWorkbenchProps {
  profile: Profile;
  myListings: CoinListing[];
  myCampaigns: AdCampaign[];
  myAffiliate: AffiliateCommunity | null;
  openAdminCounts?: {
    openCashouts: number;
    pendingVerifications: number;
    pendingHelps: number;
    totalMembers?: number;
    optedInContacts?: number;
    publishedSpotlights?: number;
    openClinicBookings?: number;
  };
}

export function RoleToolsWorkbench({
  profile,
  myListings: initialListings,
  myCampaigns,
  myAffiliate,
  openAdminCounts,
}: RoleToolsWorkbenchProps) {
  const router = useRouter();
  const [listings, setListings] = useState<CoinListing[]>(initialListings);
  const [products, setProducts] = useState<BusinessProduct[]>(
    profile.business_products || []
  );
  const [prodName, setProdName] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [affMemberCount, setAffMemberCount] = useState(
    myAffiliate ? String(myAffiliate.community_member_count) : "0"
  );
  const [toast, setToast] = useState<string | null>(null);

  async function toggleListingStatus(item: CoinListing) {
    if (item.status !== "active") {
      setToast("Legacy coin listings are retired. Create active offers in Trader Desk (/trader/offers).");
      return;
    }
    const nextStatus = "paused";
    const supabase = createClient();
    const { error } = await supabase
      .from("coin_listings")
      .update({ status: nextStatus })
      .eq("id", item.id);
    if (error) {
      setToast(error.message);
      return;
    }
    setListings((prev) =>
      prev.map((l) =>
        l.id === item.id
          ? { ...l, status: nextStatus, unlisted_reason: null }
          : l
      )
    );
    setToast("Legacy listing paused.");
    router.refresh();
  }

  async function deleteListing(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from("coin_listings").delete().eq("id", id);
    if (!error) {
      setListings((prev) => prev.filter((l) => l.id !== id));
      setToast("Coin listing removed.");
      router.refresh();
    }
  }

  async function addBusinessProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!prodName.trim()) return;
    const next: BusinessProduct[] = [
      ...products,
      { name: prodName.trim(), price: prodPrice.trim() || undefined },
    ];
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ business_products: next })
      .eq("id", profile.id);

    if (!error) {
      setProducts(next);
      setProdName("");
      setProdPrice("");
      setToast("Product added to your public TRC page!");
      router.refresh();
    }
  }

  async function removeBusinessProduct(idx: number) {
    const next = products.filter((_, i) => i !== idx);
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ business_products: next })
      .eq("id", profile.id);
    if (!error) {
      setProducts(next);
      router.refresh();
    }
  }

  async function saveAffiliateCount(e: React.FormEvent) {
    e.preventDefault();
    if (!myAffiliate) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("affiliate_communities")
      .update({
        community_member_count: Math.max(0, parseInt(affMemberCount, 10) || 0),
      })
      .eq("id", myAffiliate.id);
    if (!error) {
      setToast("Affiliate community member count updated!");
      router.refresh();
    }
  }

  const showPartnerGifterTools = ["partner", "gifter", "mumcy_imisi"].includes(
    profile.role
  );

  return (
    <div className="space-y-6">
      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-200">
          {toast}
        </div>
      )}

      {/* 1. Executive Admin Operations Bar (Founder & Chief Moderators) */}
      {isClanAdmin(profile.role) && openAdminCounts && (
        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3 border-amber-400/45">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="trc-eyebrow inline-flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-rose-400" /> Executive ops
              </p>
              <h2 className="mt-1 font-display text-base font-bold text-white">
                Open queues
              </h2>
            </div>
            <Link href="/admin" className="trc-btn-quiet !min-h-0 !px-3 !py-2 text-xs">
              Command center
            </Link>
          </div>

          <Link href="/admin/cashouts" className="trc-row flex items-center justify-between gap-3 transition hover:border-emerald-400/40">
            <span className="inline-flex items-center gap-2 text-sm text-zinc-200">
              <Banknote className="h-4 w-4 text-emerald-300" /> Open cash-outs
            </span>
            <span className="font-display text-base font-bold tabular-nums text-white">
              {openAdminCounts.openCashouts}
            </span>
          </Link>
          <Link href="/admin" className="trc-row flex items-center justify-between gap-3 transition hover:border-amber-400/40">
            <span className="inline-flex items-center gap-2 text-sm text-zinc-200">
              <Users className="h-4 w-4 text-amber-300" /> Pending verifications
            </span>
            <span className="font-display text-base font-bold tabular-nums text-white">
              {openAdminCounts.pendingVerifications}
            </span>
          </Link>
          <Link href="/help" className="trc-row flex items-center justify-between gap-3 transition hover:border-amber-400/40">
            <span className="inline-flex items-center gap-2 text-sm text-zinc-200">
              <Swords className="h-4 w-4 text-sky-300" /> Help queue
            </span>
            <span className="font-display text-base font-bold tabular-nums text-white">
              {openAdminCounts.pendingHelps}
            </span>
          </Link>
          <Link href="/giveaways" className="trc-row flex items-center justify-between gap-3 transition hover:border-amber-400/40">
            <span className="inline-flex items-center gap-2 text-sm text-zinc-200">
              <Gift className="h-4 w-4 text-rose-300" /> Giveaway vault
            </span>
            <span className="text-xs font-bold text-amber-300">Open →</span>
          </Link>

          {typeof openAdminCounts.totalMembers === "number" && (
            <div className="space-y-2 border-t border-[var(--trc-card-border)] pt-3">
              <Link href="/admin" className="trc-row flex items-center justify-between gap-3">
                <span className="text-sm text-zinc-400">Registered clan</span>
                <span className="font-display text-sm font-bold tabular-nums text-white">
                  {openAdminCounts.totalMembers.toLocaleString()}
                </span>
              </Link>
              <Link href="/admin/audience" className="trc-row flex items-center justify-between gap-3">
                <span className="text-sm text-zinc-400">CRM opted-in</span>
                <span className="font-display text-sm font-bold tabular-nums text-emerald-300">
                  {(openAdminCounts.optedInContacts ?? 0).toLocaleString()}
                </span>
              </Link>
              <Link href="/battles" className="trc-row flex items-center justify-between gap-3">
                <span className="text-sm text-zinc-400">Q&amp;A spotlights</span>
                <span className="font-display text-sm font-bold tabular-nums text-amber-300">
                  {(openAdminCounts.publishedSpotlights ?? 0).toLocaleString()}
                </span>
              </Link>
              <Link href="/clinic" className="trc-row flex items-center justify-between gap-3">
                <span className="text-sm text-zinc-400">Coach clinic open</span>
                <span className="font-display text-sm font-bold tabular-nums text-sky-300">
                  {(openAdminCounts.openClinicBookings ?? 0).toLocaleString()}
                </span>
              </Link>
            </div>
          )}
        </section>
      )}

      {/* 2. Coin Trader Listing Controls (Pause / Resume / Delete) */}
      {listings.length > 0 && (
        <section className="trc-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Wrench className="h-4 w-4 text-amber-300" /> Manage My Coin Marketplace Offers
            </h2>
            <Link
              href="/trader/offers"
              className="text-xs font-bold text-amber-300 hover:underline"
            >
              + New Offer
            </Link>
          </div>

          <div className="space-y-2">
            {listings.map((item) => (
              <div
                key={item.id}
                className="trc-row flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-bold text-white">{item.title}</span>
                  <div className="text-[11px] text-zinc-400">
                    {item.coins_amount.toLocaleString()} coins @ ₦
                    {Number(item.rate_per_1000).toLocaleString()}/1k · Status:{" "}
                    <strong className="uppercase text-amber-300">
                      {item.status}
                    </strong>
                    {item.unlisted_reason === "subscription_expired" && (
                      <Link
                        href="/trader/offers"
                        className="ml-2 text-rose-300 font-bold underline"
                      >
                        (Retired pass listing. Post a trader offer →)
                      </Link>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {item.status === "active" ? (
                    <button
                      type="button"
                      onClick={() => toggleListingStatus(item)}
                      className="trc-btn-quiet cursor-pointer text-[11px]"
                    >
                      <PauseCircle className="h-3.5 w-3.5 text-amber-300" />
                      <span>Pause</span>
                    </button>
                  ) : (
                    <Link
                      href="/trader/offers"
                      className="trc-btn-quiet text-[11px] text-amber-200"
                    >
                      Trader Desk →
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteListing(item.id)}
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                    title="Delete listing"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Partner & Gifter Business Product Catalog + Ad Campaign Analytics */}
      {showPartnerGifterTools && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="trc-card rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-amber-300" /> Business Product Catalog Tool
            </h2>
            <p className="text-xs text-zinc-400">
              Add or update featured products/services shown on your public TRC Business Page:
            </p>

            <form onSubmit={addBusinessProduct} className="flex flex-wrap gap-2">
              <input
                type="text"
                required
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                placeholder="Product / Service Name"
                className="trc-field !w-auto min-w-[140px] flex-1"
              />
              <input
                type="text"
                value={prodPrice}
                onChange={(e) => setProdPrice(e.target.value)}
                placeholder="Price / Offer (e.g. ₦35,000)"
                className="trc-field !w-36"
              />
              <button
                type="submit"
                className="trc-gold-btn inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>

            <div className="space-y-2 pt-1">
              {products.map((p, idx) => (
                <div
                  key={idx}
                  className="trc-row flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-bold text-white">{p.name}</span>
                    {p.price && (
                      <span className="ml-2 text-amber-300 font-semibold">
                        {p.price}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeBusinessProduct(idx)}
                    className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="trc-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-emerald-400" /> Sponsor Campaign Analytics
              </h2>
              <Link
                href="/advertise"
                className="text-xs font-bold text-amber-300 hover:underline"
              >
                New Campaign →
              </Link>
            </div>

            {myCampaigns.length === 0 ? (
              <p className="trc-empty text-xs text-zinc-400">
                No active banner campaigns linked to your account yet. Visit Advertise to launch a spotlight!
              </p>
            ) : (
              <div className="space-y-2.5">
                {myCampaigns.map((c) => {
                  const ctr =
                    c.impressions_count > 0
                      ? ((c.clicks_count / c.impressions_count) * 100).toFixed(1)
                      : "0.0";
                  return (
                    <div
                      key={c.id}
                      className="trc-row text-xs"
                    >
                      <div className="font-bold text-white">{c.headline}</div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-white/5 py-1.5">
                          <div className="font-black text-white">
                            {Number(c.impressions_count).toLocaleString()}
                          </div>
                          <div className="text-[10px] text-zinc-400">Views</div>
                        </div>
                        <div className="rounded-lg bg-white/5 py-1.5">
                          <div className="font-black text-emerald-300">
                            {Number(c.clicks_count).toLocaleString()}
                          </div>
                          <div className="text-[10px] text-zinc-400">Clicks</div>
                        </div>
                        <div className="rounded-lg bg-white/5 py-1.5">
                          <div className="font-black text-amber-300">{ctr}%</div>
                          <div className="text-[10px] text-zinc-400">CTR</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 4. Affiliate Host Studio Tool */}
      {myAffiliate && (
        <section className="trc-card rounded-2xl p-5 space-y-3 border border-sky-400/30">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="trc-eyebrow flex items-center gap-1.5">
                <Globe2 className="h-4 w-4" /> Autonomous Affiliate Hub ·{" "}
                {myAffiliate.community_name}
              </div>
              <div className="mt-1 text-xs text-zinc-300 flex flex-wrap items-center gap-3">
                <span>
                  Tracked TikTok Visits:{" "}
                  <strong className="text-emerald-300">
                    {Number(myAffiliate.tiktok_clicks).toLocaleString()} clicks
                  </strong>
                </span>
                <span>
                  Subscribed Formats:{" "}
                  <strong className="text-amber-300">
                    {(myAffiliate.subscribed_formats || []).length} active
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const shareUrl = `${window.location.origin}/affiliates/${myAffiliate.slug}?join=1`;
                  navigator.clipboard.writeText(shareUrl);
                  setToast(`Copied shareable landing URL: ${shareUrl}`);
                }}
                className="rounded-xl border border-amber-400/40 bg-amber-400/10 hover:bg-amber-400/20 px-3.5 py-2 text-xs font-bold text-amber-200 cursor-pointer"
              >
                Copy Shareable Hub URL
              </button>
              <Link
                href={`/affiliates/${myAffiliate.slug}?tab=studio`}
                className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
              >
                Open Studio &amp; Box Games →
              </Link>
              <Link
                href="/messages"
                className="trc-btn-quiet hover:border-sky-400/40"
              >
                Affiliate DMs
              </Link>
            </div>
          </div>

          <form
            onSubmit={saveAffiliateCount}
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10"
          >
            <span className="text-[11px] text-zinc-400">
              External TikTok Community Reach Baseline:
            </span>
            <input
              type="number"
              min="0"
              value={affMemberCount}
              onChange={(e) => setAffMemberCount(e.target.value)}
              className="trc-field !w-32"
              placeholder="Members"
            />
            <button
              type="submit"
              className="trc-btn-quiet cursor-pointer"
            >
              <Save className="h-3.5 w-3.5 text-amber-300" /> Save Baseline
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
