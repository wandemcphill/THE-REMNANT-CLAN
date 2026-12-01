"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Wrench,
  PauseCircle,
  PlayCircle,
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
    const nextStatus = item.status === "active" ? "paused" : "active";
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
    setToast(`Listing ${nextStatus === "active" ? "resumed" : "paused"}.`);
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
        <section className="trc-card-glow rounded-2xl p-5 space-y-3 border border-amber-400/45">
          <div className="flex items-center justify-between">
            <div className="text-xs font-black uppercase tracking-widest text-amber-300 flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-rose-400" /> Executive Operations Workbench
            </div>
            <Link
              href="/admin"
              className="text-xs font-bold text-amber-300 hover:underline"
            >
              Full Command Center →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Link
              href="/admin/cashouts"
              className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3.5 hover:bg-emerald-500/20 transition"
            >
              <Banknote className="h-4 w-4 text-emerald-300 mb-1" />
              <div className="text-lg font-black text-white">
                {openAdminCounts.openCashouts}
              </div>
              <div className="text-[11px] font-bold text-emerald-200">
                Open Coin Cash-Outs →
              </div>
            </Link>

            <Link
              href="/admin"
              className="rounded-xl border border-amber-400/35 bg-amber-400/10 p-3.5 hover:bg-amber-400/20 transition"
            >
              <Users className="h-4 w-4 text-amber-300 mb-1" />
              <div className="text-lg font-black text-white">
                {openAdminCounts.pendingVerifications}
              </div>
              <div className="text-[11px] font-bold text-amber-200">
                Pending Verifications →
              </div>
            </Link>

            <Link
              href="/giveaways"
              className="rounded-xl border border-white/10 bg-black/40 p-3.5 hover:border-amber-400/40 transition"
            >
              <Gift className="h-4 w-4 text-rose-300 mb-1" />
              <div className="text-sm font-extrabold text-white mt-1">
                Giveaway &amp; PIN Vault
              </div>
              <div className="text-[11px] text-zinc-400">Run Fair Draws →</div>
            </Link>

            <Link
              href="/battles"
              className="rounded-xl border border-white/10 bg-black/40 p-3.5 hover:border-amber-400/40 transition"
            >
              <Swords className="h-4 w-4 text-sky-300 mb-1" />
              <div className="text-sm font-extrabold text-white mt-1">
                Box Battle Brackets
              </div>
              <div className="text-[11px] text-zinc-400">
                {openAdminCounts.pendingHelps} Help Queue Pending →
              </div>
            </Link>
          </div>

          {typeof openAdminCounts.totalMembers === "number" && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/10 text-xs">
              <Link
                href="/admin"
                className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 hover:border-amber-400/40 transition"
              >
                <div className="text-[10px] text-zinc-400">Registered Clan</div>
                <div className="text-sm font-black text-white tabular-nums">
                  {openAdminCounts.totalMembers.toLocaleString()}
                </div>
              </Link>
              <Link
                href="/admin/audience"
                className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 hover:border-emerald-400/40 transition"
              >
                <div className="text-[10px] text-zinc-400">CRM Contacts</div>
                <div className="text-sm font-black text-emerald-300 tabular-nums">
                  {(openAdminCounts.optedInContacts ?? 0).toLocaleString()} Opted-In
                </div>
              </Link>
              <Link
                href="/battles"
                className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 hover:border-amber-400/40 transition"
              >
                <div className="text-[10px] text-zinc-400">Q&amp;A Spotlights</div>
                <div className="text-sm font-black text-amber-300 tabular-nums">
                  {(openAdminCounts.publishedSpotlights ?? 0).toLocaleString()} Live
                </div>
              </Link>
              <Link
                href="/clinic"
                className="rounded-xl bg-black/35 border border-white/10 px-3 py-2 hover:border-sky-400/40 transition"
              >
                <div className="text-[10px] text-zinc-400">Coach Clinic</div>
                <div className="text-sm font-black text-sky-300 tabular-nums">
                  {(openAdminCounts.openClinicBookings ?? 0).toLocaleString()} Open
                </div>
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
              href="/coins"
              className="text-xs font-bold text-amber-300 hover:underline"
            >
              + New Offer
            </Link>
          </div>

          <div className="space-y-2">
            {listings.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs"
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
                        href="/coins"
                        className="ml-2 text-rose-300 font-bold underline"
                      >
                        (Auto-Unlisted: Renew ₦3,000/mo →)
                      </Link>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleListingStatus(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:bg-white/10 cursor-pointer"
                  >
                    {item.status === "active" ? (
                      <>
                        <PauseCircle className="h-3.5 w-3.5 text-amber-300" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <PlayCircle className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Resume</span>
                      </>
                    )}
                  </button>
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
                className="flex-1 min-w-[140px] rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={prodPrice}
                onChange={(e) => setProdPrice(e.target.value)}
                placeholder="Price / Offer (e.g. ₦35,000)"
                className="w-36 rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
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
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs"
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
              <p className="text-xs text-zinc-400">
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
                      className="rounded-xl border border-white/10 bg-black/40 p-3.5 text-xs"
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
              <div className="text-xs font-extrabold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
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
                className="rounded-xl border border-white/15 bg-white/5 hover:border-sky-400/40 px-3.5 py-2 text-xs font-bold text-white"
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
              className="w-32 rounded-xl border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white"
              placeholder="Members"
            />
            <button
              type="submit"
              className="rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-zinc-200 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5 text-amber-300" /> Save Baseline
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
