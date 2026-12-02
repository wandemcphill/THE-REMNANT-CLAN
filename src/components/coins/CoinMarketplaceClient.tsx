"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  BellRing,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Lock,
  MessageCircle,
  PhoneCall,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Upload,
  X,
  Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia } from "@/lib/upload-media";
import type {
  CoinListing,
  CoinListingContact,
  CoinSubscriptionSettings,
  CoinTraderPayment,
  CoinTraderSubscription,
  Profile,
} from "@/types/database";
import { ROLE_META, isClanAdmin } from "@/lib/clan-config";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";

function normalizeWhatsAppPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0") && digits.length === 11) {
    return `234${digits.slice(1)}`;
  }
  return digits;
}

interface CoinMarketplaceClientProps {
  currentUser: Profile | null;
  subSettings: CoinSubscriptionSettings;
  mySubscription: CoinTraderSubscription | null;
  myUnlistedCount: number;
  listings: CoinListing[];
  contactsMap: Record<string, CoinListingContact>;
  recentPayments: CoinTraderPayment[];
}

export function CoinMarketplaceClient({
  currentUser,
  subSettings,
  mySubscription,
  myUnlistedCount,
  listings,
  contactsMap,
  recentPayments,
}: CoinMarketplaceClientProps) {
  const router = useRouter();
  const [tab, setTab] = useState<"sell_coins" | "buy_request">("sell_coins");
  const [searchQuery, setSearchQuery] = useState("");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"rate" | "stock" | "trades">("rate");
  const [calcCoins, setCalcCoins] = useState("2000");
  const [unlockedListingId, setUnlockedListingId] = useState<string | null>(
    null
  );
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [showPostForm, setShowPostForm] = useState(false);
  const [showAdminDesk, setShowAdminDesk] = useState(false);

  // Subscription / Renewal Form State (Actual File Upload)
  const [receiptFileUrl, setReceiptFileUrl] = useState<string | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [paymentRef, setPaymentRef] = useState("");
  const [submittingSub, setSubmittingSub] = useState(false);
  const [copiedAcct, setCopiedAcct] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Admin Settings State
  const [feeNgn, setFeeNgn] = useState(String(subSettings.monthly_fee_ngn));
  const [bankName, setBankName] = useState(subSettings.settlement_bank_name);
  const [acctNumber, setAcctNumber] = useState(
    subSettings.settlement_account_number
  );
  const [acctName, setAcctName] = useState(subSettings.settlement_account_name);

  // Create Listing State
  const [postType, setPostType] = useState<"sell_coins" | "buy_request">(
    "sell_coins"
  );
  const [title, setTitle] = useState("");
  const [coinsAmount, setCoinsAmount] = useState("1000");
  const [priceAmount, setPriceAmount] = useState("18200");
  const [minCoins, setMinCoins] = useState("500");
  const [maxCoins, setMaxCoins] = useState("50000");
  const [deliverySpeed, setDeliverySpeed] = useState("Instant (2–5 mins)");
  const [paymentMethods, setPaymentMethods] = useState("Bank Transfer / OPay");
  const [whatsappContact, setWhatsappContact] = useState("");
  const [tiktokHandle, setTiktokHandle] = useState(
    currentUser?.tiktok_handle || (currentUser ? `@${currentUser.username}` : "")
  );
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Compute current user's subscription state
  const subStatus = useMemo(() => {
    if (!currentUser) {
      return {
        isActive: false,
        daysLeft: 0,
        isExpiringSoon: false,
        isExpired: false,
        isPending: false,
      };
    }
    if (currentUser.role === "mumcy_imisi") {
      return {
        isActive: true,
        daysLeft: 999,
        isExpiringSoon: false,
        isExpired: false,
        isPending: false,
      };
    }
    if (!mySubscription) {
      return {
        isActive: false,
        daysLeft: 0,
        isExpiringSoon: false,
        isExpired: false,
        isPending: false,
      };
    }
    const msLeft =
      new Date(mySubscription.expires_at).getTime() - Date.now();
    const daysLeft = Math.max(0, Math.ceil(msLeft / 86400_000));
    const isActive = mySubscription.status === "active" && msLeft > 0;
    return {
      isActive,
      daysLeft,
      isExpiringSoon: isActive && daysLeft <= 5,
      isExpired:
        mySubscription.status === "expired" ||
        (mySubscription.status === "active" && msLeft <= 0),
      isPending: mySubscription.status === "pending_verification",
    };
  }, [currentUser, mySubscription]);

  const sellOffers = listings.filter((l) => l.listing_type === "sell_coins");
  const buyRequests = listings.filter((l) => l.listing_type === "buy_request");
  const activeList = (tab === "sell_coins" ? sellOffers : buyRequests)
    .filter((item) => {
      if (verifiedOnly && !item.is_verified_vendor) return false;
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.trader?.username || "").toLowerCase().includes(q) ||
        (item.trader?.display_name || "").toLowerCase().includes(q) ||
        item.payment_methods.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (sortBy === "stock") return b.coins_amount - a.coins_amount;
      if (sortBy === "trades") return b.completed_trades - a.completed_trades;
      return Number(a.rate_per_1000) - Number(b.rate_per_1000);
    });

  const bestVendorRate =
    sellOffers.length > 0
      ? Math.min(...sellOffers.map((s) => Number(s.rate_per_1000)))
      : 18000;
  const appStoreRatePer1000 = 25200;
  const desiredQty = Math.max(0, parseInt(calcCoins, 10) || 0);
  const trcCost = Math.round((desiredQty / 1000) * bestVendorRate);
  const storeCost = Math.round((desiredQty / 1000) * appStoreRatePer1000);
  const savings = Math.max(0, storeCost - trcCost);

  function requireActiveCoinPass(onAuthorized: () => void) {
    if (!currentUser) {
      setRegModalOpen(true);
      return;
    }
    if (!subStatus.isActive) {
      setSubModalOpen(true);
      return;
    }
    onAuthorized();
  }

  async function handleReceiptFileChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingReceipt(true);
    setError(null);
    try {
      const res = await uploadClanMedia(file, "receipt");
      setReceiptFileUrl(res.url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not upload receipt file"
      );
    } finally {
      setUploadingReceipt(false);
      e.target.value = "";
    }
  }

  async function handleSubmitSubscription(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    if (!receiptFileUrl) {
      setError("Please upload your payment receipt image file from your device.");
      return;
    }

    setSubmittingSub(true);
    setError(null);
    const supabase = createClient();
    const { data, error: subErr } = await supabase.rpc(
      "submit_coin_trader_subscription",
      {
        p_receipt_file_url: receiptFileUrl,
        p_payment_reference: paymentRef.trim() || null,
      }
    );

    setSubmittingSub(false);
    if (subErr) {
      setError(subErr.message);
      return;
    }

    setSubModalOpen(false);
    setReceiptFileUrl(null);
    setPaymentRef("");
    if (data?.status === "active") {
      const relistedNote =
        Number(data.relisted_listings) > 0
          ? ` (${data.relisted_listings} paused listing${
              Number(data.relisted_listings) === 1 ? "" : "s"
            } automatically re-listed!)`
          : "";
      setToast(
        `✓ ₦${subSettings.monthly_fee_ngn.toLocaleString()} Monthly Coin Pass Activated for 30 days!${relistedNote}`
      );
    } else {
      setToast(
        "✓ Payment receipt submitted! Admin verification will activate your 30-day pass shortly."
      );
    }
    router.refresh();
  }

  async function handleSaveAdminSubSettings(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { error: upErr } = await supabase
      .from("coin_subscription_settings")
      .update({
        monthly_fee_ngn: Math.max(500, parseInt(feeNgn, 10) || 3000),
        settlement_bank_name: bankName.trim(),
        settlement_account_number: acctNumber.trim(),
        settlement_account_name: acctName.trim(),
        auto_activate_on_receipt: false,
        updated_at: new Date().toISOString(),
      })
      .eq("id", "trc");

    if (!upErr) {
      setToast("✓ ₦3,000 Monthly Coin Subscription settings updated!");
      router.refresh();
    }
  }

  async function handleAdminReviewPayment(
    paymentId: string,
    action: "approve" | "revoke"
  ) {
    const supabase = createClient();
    const { error: revErr } = await supabase.rpc(
      "admin_review_coin_subscription",
      {
        p_payment_id: paymentId,
        p_action: action,
      }
    );
    if (!revErr) {
      setToast(
        action === "approve"
          ? "✓ Trader subscription approved (+30 days & auto-relisted)!"
          : "✓ Trader subscription suspended & active listings automatically unlisted!"
      );
      router.refresh();
    }
  }

  async function handlePublishListing(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      setRegModalOpen(true);
      return;
    }
    if (!subStatus.isActive) {
      setSubModalOpen(true);
      return;
    }

    setSubmitting(true);
    setError(null);

    const coins = Math.max(10, parseInt(coinsAmount, 10) || 1000);
    const price = Math.max(1, parseFloat(priceAmount) || 18000);
    const ratePer1000 = Number(((price / coins) * 1000).toFixed(2));

    const supabase = createClient();
    const { data: created, error: listErr } = await supabase
      .from("coin_listings")
      .insert({
        user_id: currentUser.id,
        listing_type: postType,
        title: title.trim(),
        coins_amount: coins,
        price_amount: price,
        currency: "NGN",
        rate_per_1000: ratePer1000,
        min_coins: Math.max(1, parseInt(minCoins, 10) || 100),
        max_coins: Math.max(coins, parseInt(maxCoins, 10) || coins),
        delivery_speed: deliverySpeed.trim(),
        payment_methods: paymentMethods.trim(),
        notes: notes.trim() || null,
      })
      .select("id")
      .single();

    if (listErr || !created) {
      setSubmitting(false);
      setError(listErr?.message || "Could not create listing");
      return;
    }

    await supabase.from("coin_listing_contacts").insert({
      listing_id: created.id,
      user_id: currentUser.id,
      whatsapp_contact: whatsappContact.trim() || null,
      tiktok_handle: tiktokHandle.trim() || `@${currentUser.username}`,
      trade_instructions: notes.trim() || null,
    });

    setSubmitting(false);
    setTitle("");
    setNotes("");
    setShowPostForm(false);
    setToast("✓ Your TikTok Coin listing is now live on the marketplace!");
    router.refresh();
  }

  async function toggleVerifyVendor(listing: CoinListing) {
    const supabase = createClient();
    await supabase
      .from("coin_listings")
      .update({ is_verified_vendor: !listing.is_verified_vendor })
      .eq("id", listing.id);
    router.refresh();
  }

  async function pingTraderAndOpenWhatsApp(
    listing: CoinListing,
    waUrl: string | null
  ) {
    if (!currentUser) {
      setRegModalOpen(true);
      return;
    }
    if (!subStatus.isActive && listing.user_id !== currentUser.id) {
      setSubModalOpen(true);
      return;
    }

    setUnlockedListingId(listing.id);

    if (listing.user_id !== currentUser.id) {
      const supabase = createClient();
      await supabase.from("coin_trade_pings").insert({
        listing_id: listing.id,
        trader_id: listing.user_id,
        initiator_id: currentUser.id,
        initiator_username: currentUser.username,
        coins_requested: desiredQty || listing.coins_amount,
      });
    }

    if (waUrl && typeof window !== "undefined") {
      window.open(waUrl, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div className="space-y-7">

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-200 flex items-center justify-between gap-2">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Admin ₦3,000 Subscription Settings & Receipt Audit Panel */}
      {showAdminDesk && isClanAdmin(currentUser?.role) && (
        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-5 border border-amber-400/40">
          <div className="text-sm font-black text-amber-300 uppercase tracking-wider">
            Admin: ₦3,000/Month Coin Subscription Settings &amp; Receipt Audit
          </div>

          <form
            onSubmit={handleSaveAdminSubSettings}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">
                Monthly Fee (₦ NGN)
              </label>
              <input
                type="number"
                min="500"
                value={feeNgn}
                onChange={(e) => setFeeNgn(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">
                Settlement Bank
              </label>
              <input
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">
                Account Number
              </label>
              <input
                type="text"
                value={acctNumber}
                onChange={(e) => setAcctNumber(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">
                Account Name
              </label>
              <input
                type="text"
                value={acctName}
                onChange={(e) => setAcctName(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Receipts stay pending until leadership verifies the transfer. Uploading a receipt does not turn the pass on.
              </p>
              <button
                type="submit"
                className="trc-gold-btn rounded-xl py-2 text-xs cursor-pointer"
              >
                Save Settings
              </button>
            </div>
          </form>

          {recentPayments.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-white/10">
              <div className="text-xs font-extrabold text-white">
                Recent ₦3,000 Subscription Receipts
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto">
                {recentPayments.map((pay) => (
                  <div
                    key={pay.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/45 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        @{pay.payer?.username || "member"}{" "}
                        {pay.payer?.role && (
                          <span className="text-[10px] text-amber-300">
                            ({ROLE_META[pay.payer.role].shortBadge})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        ₦{pay.amount_ngn.toLocaleString()} ·{" "}
                        <span className="uppercase font-bold text-emerald-300">
                          {pay.status}
                        </span>{" "}
                        ·{" "}
                        <a
                          href={pay.receipt_file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-amber-300 underline"
                        >
                          View Receipt File ↗
                        </a>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {pay.status !== "approved" && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleAdminReviewPayment(pay.id, "approve")
                          }
                          className="rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1 text-[10px] font-bold text-emerald-200 cursor-pointer"
                        >
                          Approve
                        </button>
                      )}
                      {pay.status !== "revoked" && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleAdminReviewPayment(pay.id, "revoke")
                          }
                          className="rounded-lg bg-rose-500/20 border border-rose-400/40 px-2.5 py-1 text-[10px] font-bold text-rose-200 cursor-pointer"
                        >
                          Revoke &amp; Unlist
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <header className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-black text-white">TikTok coin listings</h1>
        <p className="text-sm text-zinc-300">Offers from clan members. Search and the two lists are on this screen first.</p>
      </header>

      {/* Dual-Sided Marketplace Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl bg-black/60 p-1.5 border border-white/10">
          <button
            type="button"
            onClick={() => setTab("sell_coins")}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
              tab === "sell_coins"
                ? "bg-amber-400 text-black"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Buy Coins Cheaply ({sellOffers.length} Active Sellers)
          </button>
          <button
            type="button"
            onClick={() => setTab("buy_request")}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
              tab === "buy_request"
                ? "bg-amber-400 text-black"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Active Coin Buyers ({buyRequests.length} Ready to Buy)
          </button>
        </div>

        {!subStatus.isActive && (
          <span className="text-xs text-amber-300 font-semibold flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" /> ₦
            {subSettings.monthly_fee_ngn.toLocaleString()}/mo pass unlocks
            direct buying &amp; selling
          </span>
        )}
      </div>

      {/* Instant Search, Verified Filter & Sort Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[210px]">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search trader @username, OPay, GTBank, or bundle..."
            className="w-full rounded-xl border border-white/15 bg-black/50 pl-10 pr-4 py-2 text-xs text-white"
          />
        </div>

        <button
          type="button"
          onClick={() => setVerifiedOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
            verifiedOnly
              ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
              : "border-white/15 bg-white/5 text-zinc-300 hover:border-amber-400/40"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>Verified Vendors Only</span>
        </button>

        <select
          value={sortBy}
          onChange={(e) =>
            setSortBy(e.target.value as "rate" | "stock" | "trades")
          }
          className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-bold text-white"
        >
          <option value="rate">Sort: Best Rate / 1,000</option>
          <option value="stock">Sort: Largest Bundle</option>
          <option value="trades">Sort: Most Completed Trades</option>
        </select>
      </div>

      {/* Listings Grid */}
      {activeList.length === 0 ? (
        <article className="trc-card rounded-3xl p-5" data-coin-listing="sample">
          <p className="text-sm font-semibold text-amber-200">Listing</p>
          <h3 className="mt-1 text-lg font-extrabold text-white">Coin listing</h3>
          <p className="mt-1 text-sm text-zinc-300">
            This card sits above the ₦3,000 pass. No member has posted one yet.
          </p>
          <div className="mt-3 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/50 bg-zinc-900 text-xs font-black text-amber-200">
              TR
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Clan trader</p>
              <p className="text-sm text-zinc-300">Last sale: none yet</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!currentUser) {
                setRegModalOpen(true);
                return;
              }
              setToast("Dispute opened on the sample listing. The coin desk will review it.");
            }}
            className="mt-3 rounded-xl border border-rose-400/40 px-3 py-1.5 text-sm font-semibold text-rose-200"
          >
            Dispute
          </button>
        </article>
      ) : null}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {activeList.map((item) => {
          const contact = contactsMap[item.id];
          const isUnlocked =
            Boolean(currentUser) &&
            (subStatus.isActive || item.user_id === currentUser?.id) &&
            unlockedListingId === item.id;

          return (
            <div
              key={item.id}
              className={`rounded-2xl p-5 flex flex-col justify-between ${
                item.is_verified_vendor
                  ? "trc-card-glow border-amber-400/50"
                  : "trc-card"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  {item.is_verified_vendor ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" /> TRC VERIFIED{" "}
                      {item.listing_type === "sell_coins"
                        ? "COIN VENDOR"
                        : "VIP BUYER"}
                    </span>
                  ) : (
                    <span className="rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">
                      Subscribed Trader{" "}
                      {item.trader?.role
                        ? `· ${ROLE_META[item.trader.role].shortBadge}`
                        : ""}
                    </span>
                  )}

                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                    <Zap className="h-3.5 w-3.5" /> {item.delivery_speed}
                  </span>
                </div>

                <h3 className="text-base sm:text-lg font-extrabold text-white">
                  {item.title}
                </h3>

                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-black/45 border border-white/10 p-3 text-center">
                  <div>
                    <div className="text-[10px] text-zinc-400">Bundle</div>
                    <div className="text-sm font-black text-amber-300">
                      {item.coins_amount.toLocaleString()} Coins
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-400">Bundle Price</div>
                    <div className="text-sm font-black text-white">
                      ₦{Number(item.price_amount).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-400">Rate / 1,000</div>
                    <div className="text-sm font-black text-emerald-300">
                      ₦{Number(item.rate_per_1000).toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-3 text-sm text-zinc-300">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-amber-400/50 bg-zinc-900">
                    {item.trader?.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.trader.avatar_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs font-black text-amber-200">
                        {(item.trader?.display_name || "TR").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="font-semibold text-white">
                      {item.trader?.display_name || "Clan trader"}
                    </p>
                    <p>Last sale: {item.completed_trades > 0 ? `${item.completed_trades} completed` : "none yet"}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) {
                      setRegModalOpen(true);
                      return;
                    }
                    setToast(`Dispute opened on “${item.title}”. The coin desk will review it.`);
                  }}
                  className="mt-3 rounded-xl border border-rose-400/40 px-3 py-1.5 text-sm font-semibold text-rose-200"
                >
                  Dispute
                </button>

                <div className="mt-1.5 text-[11px] text-zinc-400">
                  Limits: {item.min_coins.toLocaleString()} –{" "}
                  {item.max_coins.toLocaleString()} Coins ·{" "}
                  <span className="text-zinc-300">{item.payment_methods}</span>
                </div>

                {item.notes && (
                  <p className="mt-2.5 text-xs text-zinc-300 leading-relaxed">
                    {item.notes}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3.5 border-t border-white/10 space-y-2">
                {(() => {
                  const waDigits = normalizeWhatsAppPhone(
                    contact?.whatsapp_contact
                  );
                  const prefilledText =
                    item.listing_type === "sell_coins"
                      ? `Hello ${contact?.tiktok_handle || "Trader"}! I found your TRC TikTok Coin listing ("${item.title}" @ ₦${Number(item.rate_per_1000).toLocaleString()}/1k) on The Remnant Clan HQ. My TRC username is @${currentUser?.username || "member"} — I want to buy coins now!`
                      : `Hello ${contact?.tiktok_handle || "Buyer"}! I saw your TRC Coin Buy Request ("${item.title}") on The Remnant Clan HQ. My TRC username is @${currentUser?.username || "member"} — I have TikTok coins ready for you!`;
                  const directWaUrl = waDigits
                    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
                        prefilledText
                      )}`
                    : null;

                  if (isUnlocked && contact) {
                    return (
                      <div className="rounded-xl border border-emerald-400/45 bg-emerald-950/30 p-3.5 space-y-2 text-xs">
                        <div className="font-extrabold text-emerald-300 flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5">
                            <PhoneCall className="h-3.5 w-3.5" /> Trader Alerted
                            · Direct Desk Open
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] text-amber-200">
                            <BellRing className="h-3 w-3" /> Push Ping Sent
                          </span>
                        </div>

                        {directWaUrl ? (
                          <a
                            href={directWaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-black hover:bg-emerald-400 transition"
                          >
                            <MessageCircle className="h-4 w-4" />
                            <span>
                              Open Direct WhatsApp Chat (
                              {contact.whatsapp_contact})
                            </span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          contact.whatsapp_contact && (
                            <div className="text-white font-bold">
                              Contact: {contact.whatsapp_contact}
                            </div>
                          )
                        )}

                        <div className="text-amber-200">
                          TikTok: {contact.tiktok_handle}
                        </div>
                        {contact.trade_instructions && (
                          <p className="text-[11px] text-zinc-300">
                            {contact.trade_instructions}
                          </p>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          pingTraderAndOpenWhatsApp(item, directWaUrl)
                        }
                        className="inline-flex items-center justify-center gap-1.5 py-2 text-sm font-semibold text-emerald-200 hover:text-emerald-100 cursor-pointer"
                      >
                        <MessageCircle className="h-4 w-4 text-emerald-300" />
                        <span>
                          {!currentUser
                            ? "Register to Trade"
                            : subStatus.isActive ||
                              item.user_id === currentUser.id
                            ? "WhatsApp Trader Directly"
                            : `Subscribe ₦${subSettings.monthly_fee_ngn.toLocaleString()} to Trade`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => pingTraderAndOpenWhatsApp(item, null)}
                        className="trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-xs cursor-pointer"
                      >
                        {!subStatus.isActive && <Lock className="h-3.5 w-3.5" />}
                        <span>
                          {item.listing_type === "sell_coins"
                            ? "Ping Vendor & Buy Coins"
                            : "Ping Buyer & Sell Coins"}
                        </span>
                      </button>
                    </div>
                  );
                })()}

                {isClanAdmin(currentUser?.role) && (
                  <button
                    type="button"
                    onClick={() => toggleVerifyVendor(item)}
                    className="w-full rounded-xl border border-white/15 bg-white/5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-white/10 cursor-pointer"
                  >
                    {item.is_verified_vendor
                      ? "Remove Verified Vendor Badge (Admin)"
                      : "✓ Grant TRC Verified Coin Vendor Badge (Admin)"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* ₦3,000/Month Automatic Coin Trading Pass Status Banner */}
      <section
        className={`rounded-3xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 ${
          subStatus.isActive
            ? subStatus.isExpiringSoon
              ? "border-amber-400/60 bg-amber-500/15"
              : "border-emerald-400/45 bg-emerald-500/10"
            : subStatus.isExpired || myUnlistedCount > 0
            ? "border-rose-500/50 bg-rose-500/15"
            : "border-amber-400/40 bg-amber-400/10"
        }`}
      >
        <div className="flex items-start gap-3 max-w-2xl">
          <div className="rounded-2xl bg-black/50 border border-white/10 p-2.5 text-amber-300 shrink-0">
            <CalendarClock className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-black text-white flex flex-wrap items-center gap-2">
              <span>
                ₦{subSettings.monthly_fee_ngn.toLocaleString()} / Month Coin
                Buyer &amp; Seller Subscription
              </span>
              {subStatus.isActive ? (
                <span className="rounded-full bg-emerald-400 px-2.5 py-0.5 text-[10px] font-black text-black">
                  ACTIVE ·{" "}
                  {currentUser?.role === "mumcy_imisi"
                    ? "FOUNDER PASS"
                    : `${subStatus.daysLeft} DAYS LEFT`}
                </span>
              ) : subStatus.isExpired ? (
                <span className="rounded-full bg-rose-500 px-2.5 py-0.5 text-[10px] font-black text-white">
                  EXPIRED · AUTO-UNLISTED
                </span>
              ) : subStatus.isPending ? (
                <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black text-black">
                  PENDING VERIFICATION
                </span>
              ) : (
                <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black text-black">
                  OPEN TO ALL ROLES
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-200 leading-relaxed">
              {subStatus.isActive ? (
                currentUser?.role === "mumcy_imisi" ? (
                  "Founder account permanently authorized to buy, sell & audit Coin Trader subscriptions."
                ) : (
                  <>
                    Your monthly Coin Pass is active until{" "}
                    <strong>
                      {mySubscription
                        ? new Date(
                            mySubscription.expires_at
                          ).toLocaleDateString()
                        : ""}
                    </strong>
                    . Unrenewed accounts are automatically unlisted when their
                    30-day pass expires.
                  </>
                )
              ) : subStatus.isExpired || myUnlistedCount > 0 ? (
                <>
                  Your 30-day Coin Trading subscription expired and{" "}
                  <strong>
                    {myUnlistedCount} listing
                    {myUnlistedCount === 1 ? " was" : "s were"} automatically
                    unlisted
                  </strong>
                  . Renew for ₦{subSettings.monthly_fee_ngn.toLocaleString()} to
                  re-list immediately!
                </>
              ) : (
                "Any Member, Moderator, Gifter, Partner, or Affiliate can subscribe for ₦3,000/month to buy and sell TikTok coins on TRC. Subscriptions are tracked automatically — expired accounts are auto-unlisted."
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentUser?.role !== "mumcy_imisi" && (
            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  setRegModalOpen(true);
                  return;
                }
                setSubModalOpen(true);
              }}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
            >
              <CreditCard className="h-4 w-4" />
              <span>
                {subStatus.isActive
                  ? `Renew Early (+30 Days · ₦${subSettings.monthly_fee_ngn.toLocaleString()})`
                  : subStatus.isExpired
                  ? `Renew ₦${subSettings.monthly_fee_ngn.toLocaleString()} & Re-List`
                  : `Subscribe ₦${subSettings.monthly_fee_ngn.toLocaleString()} / Month`}
              </span>
            </button>
          )}

          {isClanAdmin(currentUser?.role) && (
            <button
              type="button"
              onClick={() => setShowAdminDesk((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs font-bold text-white hover:border-amber-400/50 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5 text-amber-300" />
              <span>Subscription Audit ({recentPayments.length})</span>
            </button>
          )}
        </div>
      </section>

      {/* Hero & Savings Calculator */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
              <Coins className="h-3.5 w-3.5" /> TRC Subscribed Coin Exchange
            </div>
            <h1 className="text-2xl sm:text-4xl font-black text-white leading-tight">
              TikTok Coin Marketplace —{" "}
              <span className="trc-gold-text">
                Buy Cheaply &amp; Find Ready Buyers
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              Skip the ~30% phone app-store fee! Active{" "}
              <strong className="text-amber-300">
                ₦{subSettings.monthly_fee_ngn.toLocaleString()}/month subscribers
              </strong>{" "}
              (Members, Moderators, Gifters, Partners &amp; Affiliates) can list
              coins for sale, post buy requests, and connect directly on
              WhatsApp.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  requireActiveCoinPass(() => {
                    setPostType("sell_coins");
                    setShowPostForm(true);
                  })
                }
                className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Sell TikTok Coins</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  requireActiveCoinPass(() => {
                    setPostType("buy_request");
                    setShowPostForm(true);
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-400/20 cursor-pointer"
              >
                <ArrowLeftRight className="h-4 w-4" />
                <span>Post Coin Buy Request</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-amber-400/35 bg-black/55 p-5 space-y-3">
            <div className="flex items-center justify-between text-xs font-extrabold text-amber-300">
              <span className="flex items-center gap-1.5">
                <Calculator className="h-4 w-4" /> Instant Coin Savings
                Calculator
              </span>
              <span className="text-emerald-300">Save ~28%</span>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Enter TikTok Coins Needed:
              </label>
              <input
                type="number"
                min="100"
                step="100"
                value={calcCoins}
                onChange={(e) => setCalcCoins(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2 text-sm font-black text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
                <div className="text-[10px] text-zinc-400">
                  In-App Store Cost
                </div>
                <div className="mt-0.5 text-sm font-bold text-zinc-400 line-through">
                  ₦{storeCost.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/35 p-3">
                <div className="text-[10px] text-emerald-300 font-bold">
                  TRC Verified Rate
                </div>
                <div className="mt-0.5 text-sm font-black text-white">
                  ₦{trcCost.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="text-center text-xs font-bold text-amber-300">
              You save ~₦{savings.toLocaleString()} buying through TRC Vendors!
            </div>
          </div>
        </div>
      </section>

      <a
        href="/cashout"
        className="trc-card-glow rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 hover:border-amber-400/60 transition"
      >
        <span className="text-sm font-extrabold text-white">
          Holding TikTok coins you want as cash? Use the Coin Cash-Out Desk.
        </span>
        <span className="text-xs font-bold text-amber-300">Cash Out Now →</span>
      </a>

      <div className="rounded-2xl border border-amber-400/25 bg-amber-400/5 px-4 py-3 flex items-start gap-3 text-xs text-zinc-300">
        <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
        <p>
          <strong className="text-amber-200">TRC Safe-Trade Rule:</strong> Every
          listed seller &amp; buyer maintains an active{" "}
          <strong className="text-emerald-300">
            ₦{subSettings.monthly_fee_ngn.toLocaleString()}/month subscription
          </strong>{" "}
          (unrenewed traders are automatically unlisted). Never share your
          TikTok password.
        </p>
      </div>

      {/* Create Sell Offer or Buy Request Form */}
      {showPostForm && currentUser && subStatus.isActive && (
        <form
          onSubmit={handlePublishListing}
          className="trc-card rounded-2xl p-5 sm:p-6 space-y-4 border border-amber-400/45 relative"
        >
          <button
            type="button"
            onClick={() => setShowPostForm(false)}
            className="absolute right-4 top-4 rounded-full p-1 text-zinc-400 hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="text-sm font-extrabold text-white">
            {postType === "sell_coins"
              ? "List TikTok Coins for Sale"
              : "Post a TikTok Coin Buy Request (So Sellers Can Reach You)"}
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={postType}
              onChange={(e) =>
                setPostType(e.target.value as "sell_coins" | "buy_request")
              }
              className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs text-white"
            >
              <option value="sell_coins">Selling TikTok Coins</option>
              <option value="buy_request">Looking to Buy Coins</option>
            </select>
            <input
              type="text"
              required
              minLength={4}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Listing Headline *"
              className="sm:col-span-2 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">
                Coins Quantity *
              </label>
              <input
                type="number"
                required
                min="50"
                value={coinsAmount}
                onChange={(e) => setCoinsAmount(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">
                Total Price (₦ NGN) *
              </label>
              <input
                type="number"
                required
                min="100"
                value={priceAmount}
                onChange={(e) => setPriceAmount(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">
                Min Order (Coins)
              </label>
              <input
                type="number"
                value={minCoins}
                onChange={(e) => setMinCoins(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">
                Max Stock / Need
              </label>
              <input
                type="number"
                value={maxCoins}
                onChange={(e) => setMaxCoins(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={whatsappContact}
              onChange={(e) => setWhatsappContact(e.target.value)}
              placeholder="WhatsApp Number (e.g. 08012345678) *"
              className="rounded-xl border border-amber-400/30 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
            <input
              type="text"
              required
              value={tiktokHandle}
              onChange={(e) => setTiktokHandle(e.target.value)}
              placeholder="Your TikTok @Handle *"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={paymentMethods}
              onChange={(e) => setPaymentMethods(e.target.value)}
              placeholder="Payment Methods (e.g. OPay, GTBank)"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={deliverySpeed}
              onChange={(e) => setDeliverySpeed(e.target.value)}
              placeholder="Delivery / Readiness Speed"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Extra trade notes..."
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
          >
            {submitting ? "Publishing..." : "Publish to Coin Marketplace"}
          </button>
        </form>
      )}

      {/* ₦3,000 / Month Subscription & Renewal Modal (Actual File Upload Only) */}
      {subModalOpen && currentUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto">
          <div className="trc-card-glow relative w-full max-w-lg rounded-3xl p-6 space-y-4 my-8">
            <button
              type="button"
              onClick={() => setSubModalOpen(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-zinc-400 hover:bg-white/10 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div>
              <span className="rounded-full border border-amber-400/45 bg-amber-400/15 px-3 py-0.5 text-[10px] font-black uppercase text-amber-200">
                MONTHLY COIN TRADER PASS · ₦
                {subSettings.monthly_fee_ngn.toLocaleString()} /{" "}
                {subSettings.duration_days} DAYS
              </span>
              <h3 className="mt-1.5 text-lg font-black text-white">
                {subStatus.isActive
                  ? "Extend Your 30-Day Coin Trading Subscription"
                  : subStatus.isExpired
                  ? "Renew Your Coin Subscription & Auto-Relist Offers"
                  : "Activate Monthly Subscription to Buy & Sell Coins"}
              </h3>
              <p className="mt-1 text-xs text-zinc-300 leading-relaxed">
                {subSettings.payment_instructions}
              </p>
            </div>

            <div className="rounded-2xl border border-amber-400/35 bg-black/55 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Monthly Fee:</span>
                <strong className="text-base font-black text-amber-300">
                  ₦{subSettings.monthly_fee_ngn.toLocaleString()}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Bank / Wallet:</span>
                <strong className="text-white">
                  {subSettings.settlement_bank_name}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-400">Account Number:</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(
                      subSettings.settlement_account_number
                    );
                    setCopiedAcct(true);
                    setTimeout(() => setCopiedAcct(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 font-mono font-black text-emerald-300 hover:underline cursor-pointer"
                >
                  <span>{subSettings.settlement_account_number}</span>
                  {copiedAcct ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Account Name:</span>
                <strong className="text-zinc-100">
                  {subSettings.settlement_account_name}
                </strong>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmitSubscription} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                  Upload Payment Receipt Image File (From Device) *
                </label>
                <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-amber-400/40 bg-black/45 hover:border-amber-400 px-4 py-5 text-xs text-zinc-300 cursor-pointer transition">
                  {uploadingReceipt ? (
                    <span className="inline-flex items-center gap-2 font-bold text-amber-300">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Uploading Receipt File...
                    </span>
                  ) : receiptFileUrl ? (
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={receiptFileUrl}
                        alt="Uploaded payment receipt"
                        className="h-14 w-14 rounded-xl object-cover border border-emerald-400"
                      />
                      <div className="text-left">
                        <div className="font-extrabold text-emerald-300">
                          ✓ Receipt File Uploaded
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Tap to choose a different receipt image
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Upload className="h-5 w-5 text-amber-300" />
                      <span className="font-bold text-white">
                        Select Transfer Receipt Screenshot / Photo
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        PNG, JPG or WebP file from your phone or computer
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleReceiptFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Transfer Session ID / Bank Reference (Optional)
                </label>
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="e.g. OPay / NIP reference"
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3.5 py-2 text-xs text-white"
                />
              </div>

              <button
                type="submit"
                disabled={submittingSub || uploadingReceipt || !receiptFileUrl}
                className="w-full trc-gold-btn rounded-xl py-3 text-xs font-black cursor-pointer disabled:opacity-50"
              >
                {submittingSub
                  ? "Activating 30-Day Pass..."
                  : `Confirm ₦${subSettings.monthly_fee_ngn.toLocaleString()} Payment & Activate 30 Days`}
              </button>
            </form>
          </div>
        </div>
      )}

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason="subscribe for ₦3,000/month and buy or sell TikTok coins on The Remnant Clan"
      />
    </div>
  );
}
