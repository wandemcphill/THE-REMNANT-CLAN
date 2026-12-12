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
import { StatusBanner } from "@/components/ui/StatePrimitives";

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
  const [notice, setNotice] = useState<{
    tone: "success" | "error" | "info";
    message: string;
  } | null>(null);

  async function toggleListingStatus(item: CoinListing) {
    if (item.status !== "active") {
      setNotice({
        tone: "info",
        message: "Legacy coin listings are retired. Create active offers in Trader Desk (/trader/offers).",
      });
      return;
    }
    const nextStatus = "paused";
    const supabase = createClient();
    const { error } = await supabase
      .from("coin_listings")
      .update({ status: nextStatus })
      .eq("id", item.id);
    if (error) {
      setNotice({ tone: "error", message: error.message });
      return;
    }
    setListings((prev) =>
      prev.map((l) =>
        l.id === item.id
          ? { ...l, status: nextStatus, unlisted_reason: null }
          : l
      )
    );
    setNotice({ tone: "success", message: "Legacy listing paused." });
    router.refresh();
  }

  async function deleteListing(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from("coin_listings").delete().eq("id", id);
    if (error) {
      setNotice({ tone: "error", message: error.message });
      return;
    }
    setListings((prev) => prev.filter((l) => l.id !== id));
    setNotice({ tone: "success", message: "Coin listing removed." });
    router.refresh();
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

    if (error) {
      setNotice({ tone: "error", message: error.message });
      return;
    }
    setProducts(next);
    setProdName("");
    setProdPrice("");
    setNotice({ tone: "success", message: "Product added to your public TRC page." });
    router.refresh();
  }

  async function removeBusinessProduct(idx: number) {
    const next = products.filter((_, i) => i !== idx);
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ business_products: next })
      .eq("id", profile.id);
    if (error) {
      setNotice({ tone: "error", message: error.message });
      return;
    }
    setProducts(next);
    router.refresh();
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
    if (error) {
      setNotice({ tone: "error", message: error.message });
      return;
    }
    setNotice({ tone: "success", message: "Affiliate community member count updated." });
    router.refresh();
  }

  const showPartnerGifterTools = ["partner", "gifter", "mumcy_imisi"].includes(
    profile.role
  );

  return (
    <div className="space-y-6">
      {notice && <StatusBanner tone={notice.tone} message={notice.message} />}

      {/* 1. Executive Admin Operations Bar (Founder & Chief Moderators) */}
      {isClanAdmin(profile.role) && openAdminCounts && (
        <section className="trc-sheet trc-texture-vault rounded-2xl p-5 sm:p-6 space-y-3 border-[var(--trc-blue)]/35">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="trc-eyebrow inline-flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-[var(--trc-flame)]" /> Admin Controls
              </p>
              <h2 className="mt-1 font-display text-base font-bold text-[var(--trc-ink)]">
                Open queues
              </h2>
            </div>
            <Link href="/admin" className="trc-btn-quiet !min-h-0 !px-3 !py-2 text-xs">
              Admin center
            </Link>
          </div>

          <div className="trc-hairline-list">
            <Link href="/admin/cashouts" className="trc-hairline-item flex items-center justify-between gap-3 px-1 transition hover:text-[var(--trc-mint)]">
              <span className="inline-flex items-center gap-2 text-sm text-[var(--trc-ink)]">
                <Banknote className="h-4 w-4 text-[var(--trc-mint)]" /> Open cash-outs
              </span>
              <span className="font-display text-base font-bold tabular-nums text-[var(--trc-ink)]">
                {openAdminCounts.openCashouts}
              </span>
            </Link>
            <Link href="/admin" className="trc-hairline-item flex items-center justify-between gap-3 px-1 transition hover:text-[var(--trc-blue)]">
              <span className="inline-flex items-center gap-2 text-sm text-[var(--trc-ink)]">
                <Users className="h-4 w-4 text-[var(--trc-blue)]" /> Pending verifications
              </span>
              <span className="font-display text-base font-bold tabular-nums text-[var(--trc-ink)]">
                {openAdminCounts.pendingVerifications}
              </span>
            </Link>
            <Link href="/help" className="trc-hairline-item flex items-center justify-between gap-3 px-1 transition hover:text-[var(--trc-blue)]">
              <span className="inline-flex items-center gap-2 text-sm text-[var(--trc-ink)]">
                <Swords className="h-4 w-4 text-sky-400" /> Help queue
              </span>
              <span className="font-display text-base font-bold tabular-nums text-[var(--trc-ink)]">
                {openAdminCounts.pendingHelps}
              </span>
            </Link>
            <Link href="/giveaways" className="trc-hairline-item flex items-center justify-between gap-3 px-1 transition hover:text-[var(--trc-flame)]">
              <span className="inline-flex items-center gap-2 text-sm text-[var(--trc-ink)]">
                <Gift className="h-4 w-4 text-[var(--trc-flame)]" /> Giveaways
              </span>
              <span className="text-xs font-bold text-[var(--trc-blue)]">Open →</span>
            </Link>
          </div>

          {typeof openAdminCounts.totalMembers === "number" && (
            <div className="trc-hairline-list border-t border-[var(--trc-border)] pt-2">
              <Link href="/admin" className="trc-hairline-item flex items-center justify-between gap-3 px-1">
                <span className="text-sm text-[var(--trc-ink-muted)]">Registered clan</span>
                <span className="font-display text-sm font-bold tabular-nums text-[var(--trc-ink)]">
                  {openAdminCounts.totalMembers.toLocaleString()}
                </span>
              </Link>
              <Link href="/admin/audience" className="trc-hairline-item flex items-center justify-between gap-3 px-1">
                <span className="text-sm text-[var(--trc-ink-muted)]">CRM opted-in</span>
                <span className="font-display text-sm font-bold tabular-nums text-[var(--trc-mint)]">
                  {(openAdminCounts.optedInContacts ?? 0).toLocaleString()}
                </span>
              </Link>
              <Link href="/battles" className="trc-hairline-item flex items-center justify-between gap-3 px-1">
                <span className="text-sm text-[var(--trc-ink-muted)]">Q&amp;A spotlights</span>
                <span className="font-display text-sm font-bold tabular-nums text-[var(--trc-flame)]">
                  {(openAdminCounts.publishedSpotlights ?? 0).toLocaleString()}
                </span>
              </Link>
              <Link href="/clinic" className="trc-hairline-item flex items-center justify-between gap-3 px-1">
                <span className="text-sm text-[var(--trc-ink-muted)]">Coach clinic open</span>
                <span className="font-display text-sm font-bold tabular-nums text-[var(--trc-blue)]">
                  {(openAdminCounts.openClinicBookings ?? 0).toLocaleString()}
                </span>
              </Link>
            </div>
          )}
        </section>
      )}

      {/* 2. Coin Trader Listing Controls (Pause / Resume / Delete) */}
      {listings.length > 0 && (
        <section className="trc-sheet rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[var(--trc-ink)] flex items-center gap-2">
              <Wrench className="h-4 w-4 text-[var(--trc-blue)]" /> Manage My Coin Marketplace Offers
            </h2>
            <Link
              href="/trader/offers"
              className="text-xs font-bold text-[var(--trc-blue)] hover:underline"
            >
              + New Offer
            </Link>
          </div>

          <div className="trc-hairline-list">
            {listings.map((item) => (
              <div
                key={item.id}
                className="trc-hairline-item flex flex-wrap items-center justify-between gap-3 px-1 text-xs"
              >
                <div>
                  <span className="font-bold text-[var(--trc-ink)]">{item.title}</span>
                  <div className="text-[11px] text-[var(--trc-ink-muted)]">
                    {item.coins_amount.toLocaleString()} coins @ ₦
                    {Number(item.rate_per_1000).toLocaleString()}/1k · Status:{" "}
                    <strong className="uppercase text-[var(--trc-blue)]">
                      {item.status}
                    </strong>
                    {item.unlisted_reason === "subscription_expired" && (
                      <Link
                        href="/trader/offers"
                        className="ml-2 text-rose-400 font-bold underline"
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
                      <PauseCircle className="h-3.5 w-3.5 text-[var(--trc-blue)]" />
                      <span>Pause</span>
                    </button>
                  ) : (
                    <Link
                      href="/trader/offers"
                      className="trc-btn-quiet text-[11px] text-[var(--trc-blue)]"
                    >
                      Trader Desk →
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteListing(item.id)}
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                    title="Delete listing"
                    aria-label={`Delete listing ${item.title}`}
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
          <div className="trc-sheet rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-extrabold text-[var(--trc-ink)] flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[var(--trc-blue)]" /> Business Product Catalog Tool
            </h2>
            <p className="text-xs text-[var(--trc-ink-muted)]">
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
                className="trc-btn-primary inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>

            <div className="trc-hairline-list pt-1">
              {products.map((p, idx) => (
                <div
                  key={idx}
                  className="trc-hairline-item flex items-center justify-between px-1 text-xs"
                >
                  <div>
                    <span className="font-bold text-[var(--trc-ink)]">{p.name}</span>
                    {p.price && (
                      <span className="ml-2 text-[var(--trc-blue)] font-semibold">
                        {p.price}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeBusinessProduct(idx)}
                    aria-label={`Remove product ${p.name}`}
                    className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="trc-sheet rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[var(--trc-ink)] flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[var(--trc-mint)]" /> Sponsor Campaign Analytics
              </h2>
              <Link
                href="/advertise"
                className="text-xs font-bold text-[var(--trc-blue)] hover:underline"
              >
                New Campaign →
              </Link>
            </div>

            {myCampaigns.length === 0 ? (
              <p className="trc-empty text-xs text-[var(--trc-ink-muted)]">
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
                      <div className="font-bold text-[var(--trc-ink)]">{c.headline}</div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-[var(--trc-surface-elevated)] py-1.5">
                          <div className="font-black text-[var(--trc-ink)] tabular-nums">
                            {Number(c.impressions_count).toLocaleString()}
                          </div>
                          <div className="text-[10px] text-[var(--trc-ink-muted)]">Views</div>
                        </div>
                        <div className="rounded-lg bg-[var(--trc-surface-elevated)] py-1.5">
                          <div className="font-black text-[var(--trc-mint)] tabular-nums">
                            {Number(c.clicks_count).toLocaleString()}
                          </div>
                          <div className="text-[10px] text-[var(--trc-ink-muted)]">Clicks</div>
                        </div>
                        <div className="rounded-lg bg-[var(--trc-surface-elevated)] py-1.5">
                          <div className="font-black text-[var(--trc-blue)] tabular-nums">{ctr}%</div>
                          <div className="text-[10px] text-[var(--trc-ink-muted)]">CTR</div>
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
        <section className="trc-sheet trc-texture-adire rounded-2xl p-5 space-y-3 border-[var(--trc-blue)]/30">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="trc-eyebrow flex items-center gap-1.5">
                <Globe2 className="h-4 w-4" /> Autonomous Affiliate Hub ·{" "}
                {myAffiliate.community_name}
              </div>
              <div className="mt-1 text-xs text-[var(--trc-ink-muted)] flex flex-wrap items-center gap-3">
                <span>
                  Tracked TikTok Visits:{" "}
                  <strong className="text-[var(--trc-mint)]">
                    {Number(myAffiliate.tiktok_clicks).toLocaleString()} clicks
                  </strong>
                </span>
                <span>
                  Subscribed Formats:{" "}
                  <strong className="text-[var(--trc-blue)]">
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
                  navigator.clipboard
                    ?.writeText(shareUrl)
                    .then(() =>
                      setNotice({
                        tone: "success",
                        message: `Copied shareable landing URL: ${shareUrl}`,
                      })
                    )
                    .catch(() => {});
                }}
                className="rounded-xl border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/10 hover:bg-[var(--trc-blue)]/18 px-3.5 py-2 text-xs font-bold text-[var(--trc-blue)] cursor-pointer"
              >
                Copy Shareable Hub URL
              </button>
              <Link
                href={`/affiliates/${myAffiliate.slug}?tab=studio`}
                className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
              >
                Open Studio &amp; Box Games →
              </Link>
              <Link
                href="/messages"
                className="trc-btn-quiet"
              >
                Affiliate DMs
              </Link>
            </div>
          </div>

          <form
            onSubmit={saveAffiliateCount}
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--trc-border)]"
          >
            <span className="text-[11px] text-[var(--trc-ink-muted)]">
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
              <Save className="h-3.5 w-3.5 text-[var(--trc-blue)]" /> Save Baseline
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
