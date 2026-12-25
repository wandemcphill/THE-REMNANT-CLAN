"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Coins,
  Globe2,
  ShieldCheck,
  Sparkles,
  Star,
  Clock,
  ArrowRight,
  SlidersHorizontal,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import {
  BankOrWalletSelect,
  CountrySelect,
  NationalitySelect,
} from "@/components/ui/LocationPickers";
import {
  COUNTRY_PAYMENT_RAILS,
  getCountryFlag,
  normalizeCountryLabel,
} from "@/lib/geography";
import type { MarketplaceTraderSummary } from "@/lib/finance/marketplace-offers";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import {
  exactOfferPaymentMethod,
  formatCurrencyAmount,
  formatOrderAssetAmount,
  normalizeWhatsAppNumber,
  whatsappChatUrl,
  offerPaymentMethods,
  openedOrderMessage,
  p2pOrderIdempotencyKey,
  type MarketplaceAssetUnit,
  type MarketplaceMode,
} from "@/lib/finance/p2p-party";

export type MarketplaceOffer = {
  id: string;
  side: "sell" | "buy";
  asset_unit: MarketplaceAssetUnit;
  tiktok_inventory_status: string | null;
  rate_ngn: string | number;
  fiat_currency?: string | null;
  available_qty: string | number | null;
  buy_capacity: string | number | null;
  min_qty: string | number;
  max_qty: string | number | null;
  payment_methods: unknown;
  payment_window_minutes?: number | null;
  terms_text?: string | null;
  completed_orders: number;
  completion_percent: string | number;
  avg_completion_minutes?: string | number | null;
  rating_avg: string | number | null;
  trader?:
    | { username: string; display_name: string; avatar_url: string | null }
    | { username: string; display_name: string; avatar_url: string | null }[]
    | null;
  profile?: {
    nationality: string;
    country_of_operation: string;
    city?: string | null;
    status: string;
    username: string;
    supports_tiktok_coin?: boolean;
  };
};

type SortMode = "best_rate" | "most_completed" | "top_rated" | "fastest";

const fieldClass = "mt-1 trc-field min-h-11 px-3 py-2 text-sm";

function resolveTrader(offer: MarketplaceOffer) {
  const trader = Array.isArray(offer.trader) ? offer.trader[0] : offer.trader;
  return {
    username: offer.profile?.username || trader?.username || null,
    label:
      trader?.display_name ||
      offer.profile?.username ||
      trader?.username ||
      "Approved trader",
    avatarUrl: trader?.avatar_url ?? null,
  };
}

function asMethods(value: unknown): string[] {
  return offerPaymentMethods(value);
}

function safeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeHandle(raw: string): string {
  const clean = raw.trim().replace(/^@+/, "");
  return clean ? `@${clean}` : "";
}

export function MarketplaceClient({
  mode,
  currentUserId,
  offers,
  loadError,
  traders = [],
  defaultAsset = "all",
  initialCountry = "",
  userWithdrawablePrize = null,
  userTiktokHandle = null,
}: {
  mode: MarketplaceMode;
  currentUserId: string | null;
  offers: MarketplaceOffer[];
  loadError: string | null;
  traders?: MarketplaceTraderSummary[];
  defaultAsset?: "all" | "trc_coin" | "tiktok_coin";
  initialCountry?: string;
  userWithdrawablePrize?: number | null;
  userTiktokHandle?: string | null;
}) {
  const router = useRouter();
  const [nationality, setNationality] = useState("");
  const [country, setCountry] = useState(initialCountry);
  const [asset, setAsset] = useState<"all" | "trc_coin" | "tiktok_coin">(defaultAsset);
  const [payment, setPayment] = useState("");
  const [sortBy, setSortBy] = useState<SortMode>("best_rate");
  const [quickTargetQty, setQuickTargetQty] = useState("");
  const [selectedTraderFilter, setSelectedTraderFilter] = useState("");

  const [qtyByOffer, setQtyByOffer] = useState<Record<string, string>>({});
  const [methodByOffer, setMethodByOffer] = useState<Record<string, string>>({});
  const [tiktokHandleByOffer, setTiktokHandleByOffer] = useState<Record<string, string>>({});
  const [payoutBankByOffer, setPayoutBankByOffer] = useState<Record<string, string>>({});
  const [payoutAcctNumByOffer, setPayoutAcctNumByOffer] = useState<Record<string, string>>({});
  const [payoutAcctNameByOffer, setPayoutAcctNameByOffer] = useState<Record<string, string>>({});
  const [whatsappNumberByOffer, setWhatsappNumberByOffer] = useState<Record<string, string>>({});
  const [inspectedOffer, setInspectedOffer] = useState<MarketplaceOffer | null>(null);
  const [attemptNonces, setAttemptNonces] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgTone, setMsgTone] = useState<"success" | "error">("success");
  const [openedOrderId, setOpenedOrderId] = useState<string | null>(null);
  const [whatsappHref, setWhatsappHref] = useState<string | null>(null);
  const [whatsappNumber, setWhatsappNumber] = useState<string | null>(null);

  const trcCount = useMemo(
    () => offers.filter((o) => o.asset_unit === "trc_coin").length,
    [offers]
  );
  const tiktokCount = useMemo(
    () => offers.filter((o) => o.asset_unit === "tiktok_coin").length,
    [offers]
  );

  const extraCountries = useMemo(() => {
    const s = new Set<string>();
    for (const o of offers) {
      if (o.profile?.country_of_operation) s.add(o.profile.country_of_operation);
    }
    for (const t of traders) {
      if (t.country_of_operation) s.add(t.country_of_operation);
    }
    return Array.from(s);
  }, [offers, traders]);

  const extraNationalities = useMemo(() => {
    const s = new Set<string>();
    for (const o of offers) {
      if (o.profile?.nationality) s.add(o.profile.nationality);
    }
    for (const t of traders) {
      if (t.nationality) s.add(t.nationality);
    }
    return Array.from(s);
  }, [offers, traders]);

  const availablePaymentRails = useMemo(() => {
    const set = new Set<string>(COUNTRY_PAYMENT_RAILS);
    for (const o of offers) {
      for (const m of asMethods(o.payment_methods)) {
        set.add(m);
      }
    }
    return Array.from(set);
  }, [offers]);

  const filtersActive = Boolean(
    nationality || country || payment || selectedTraderFilter || asset !== "all" || quickTargetQty.trim()
  );

  const filtered = useMemo(() => {
    const target = Number(quickTargetQty);
    const list = offers.filter((o) => {
      if (asset !== "all" && o.asset_unit !== asset) return false;
      if (selectedTraderFilter && o.profile?.username !== selectedTraderFilter) return false;
      if (
        nationality &&
        o.profile?.nationality?.toLowerCase() !== nationality.toLowerCase()
      ) {
        return false;
      }
      if (
        country &&
        normalizeCountryLabel(o.profile?.country_of_operation).toLowerCase() !==
          normalizeCountryLabel(country).toLowerCase() &&
        o.profile?.country_of_operation?.toLowerCase() !== country.toLowerCase()
      ) {
        return false;
      }
      if (payment) {
        const methods = asMethods(o.payment_methods);
        if (!methods.some((m) => m.toLowerCase() === payment.toLowerCase())) {
          return false;
        }
      }
      if (Number.isFinite(target) && target > 0) {
        const min = Number(o.min_qty ?? 0);
        const max = o.max_qty != null ? Number(o.max_qty) : Infinity;
        const cap =
          o.side === "sell"
            ? Number(o.available_qty ?? 0)
            : Number(o.buy_capacity ?? 0);
        if (target < min || target > max || target > cap) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "most_completed") {
        return Number(b.completed_orders ?? 0) - Number(a.completed_orders ?? 0);
      }
      if (sortBy === "top_rated") {
        return Number(b.rating_avg ?? 0) - Number(a.rating_avg ?? 0);
      }
      if (sortBy === "fastest") {
        const fa = a.avg_completion_minutes != null ? Number(a.avg_completion_minutes) : 9999;
        const fb = b.avg_completion_minutes != null ? Number(b.avg_completion_minutes) : 9999;
        return fa - fb;
      }
      const ra = Number(a.rate_ngn ?? 0);
      const rb = Number(b.rate_ngn ?? 0);
      return mode === "buy" ? ra - rb : rb - ra;
    });
  }, [
    offers,
    asset,
    selectedTraderFilter,
    nationality,
    country,
    payment,
    quickTargetQty,
    sortBy,
    mode,
  ]);

  const filteredTraders = useMemo(() => {
    return traders.filter((t) => {
      if (asset === "tiktok_coin" && !t.supports_tiktok_coin && t.active_tiktok_offers === 0) {
        return false;
      }
      if (
        nationality &&
        t.nationality.toLowerCase() !== nationality.toLowerCase()
      ) {
        return false;
      }
      if (
        country &&
        normalizeCountryLabel(t.country_of_operation).toLowerCase() !==
          normalizeCountryLabel(country).toLowerCase() &&
        t.country_of_operation.toLowerCase() !== country.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [traders, asset, nationality, country]);

  function resetFilters() {
    setNationality("");
    setCountry("");
    setAsset("all");
    setPayment("");
    setSelectedTraderFilter("");
    setQuickTargetQty("");
    setSortBy("best_rate");
  }

  function fail(message: string) {
    setMsgTone("error");
    setMsg(message);
  }

  function ok(message: string, orderId?: string) {
    setMsgTone("success");
    setMsg(message);
    setOpenedOrderId(orderId ?? null);
  }

  async function placeOrder(offer: MarketplaceOffer) {
    setMsg(null);
    setOpenedOrderId(null);
    setWhatsappHref(null);
    setWhatsappNumber(null);

    const methods = asMethods(offer.payment_methods);
    const chosenMethod = exactOfferPaymentMethod(methods, methodByOffer[offer.id]);
    if (!chosenMethod) {
      fail("Choose one of this offer's payment methods before continuing.");
      return;
    }

    if (!currentUserId) {
      fail("Sign in to open an order.");
      return;
    }

    const qty = (qtyByOffer[offer.id] ?? quickTargetQty) || String(offer.min_qty);
    const numericQty = Number(qty);
    if (!Number.isFinite(numericQty) || numericQty <= 0) {
      fail("Enter a positive coin quantity.");
      return;
    }
    if (mode === "sell" && offer.asset_unit === "trc_coin" && (offer.fiat_currency ?? "NGN").toUpperCase() === "NGN") {
      const estimatedNgn = Math.round(numericQty * Number(offer.rate_ngn) * 100) / 100;
      if (!Number.isFinite(estimatedNgn) || estimatedNgn < 1000) {
        fail(`Minimum TRC Coin cash-out per order is ₦1,000. This quantity is approximately ${formatCurrencyAmount(estimatedNgn, "NGN")}.`);
        return;
      }
      const withdrawable = Number(userWithdrawablePrize ?? 0);
      if (!Number.isFinite(withdrawable) || numericQty > withdrawable) {
        fail(
          `You can sell at most ${formatTrcCoin(Math.max(0, withdrawable))} TRC from your Withdrawable Prize wallet.`
        );
        return;
      }
    }

    const trader = resolveTrader(offer);
    const isTikTok = offer.asset_unit === "tiktok_coin";
    const typedHandle = tiktokHandleByOffer[offer.id] ?? userTiktokHandle ?? "";
    const cleanHandle = normalizeHandle(typedHandle);
    const whatsappNumber = normalizeWhatsAppNumber(whatsappNumberByOffer[offer.id] || "");

    if (!isTikTok && !normalizeWhatsAppNumber(whatsappNumber)) {
      fail("Enter your WhatsApp number with +country code, 00 prefix, or Nigerian 080… format so the trader can contact you.");
      return;
    }

    if (isTikTok && !cleanHandle) {
      fail(
        mode === "buy"
          ? "Enter your TikTok @handle so the trader knows where to send your TikTok Coins."
          : "Enter your TikTok @handle that will send the TikTok Coins."
      );
      return;
    }

    const bankName = (payoutBankByOffer[offer.id] || "").trim();
    const acctNumber = (payoutAcctNumByOffer[offer.id] || "").trim();
    const acctName = (payoutAcctNameByOffer[offer.id] || "").trim();

    if (mode === "sell" && (!bankName || !acctNumber || !acctName)) {
      fail(
        "Enter your payout bank / wallet, account number, and account name so the trader can pay you."
      );
      return;
    }

    const tradeDetails: Record<string, string> = {};
    if (isTikTok) {
      if (mode === "buy") {
        tradeDetails.recipient_tiktok_handle = cleanHandle;
      } else {
        tradeDetails.sender_tiktok_handle = cleanHandle;
      }
    }
    if (!isTikTok) tradeDetails.whatsapp_number = "+" + whatsappNumber;
    if (mode === "sell") {
      tradeDetails.bank_name = bankName;
      tradeDetails.account_number = acctNumber;
      tradeDetails.account_name = acctName;
    }

    const nonce = attemptNonces[offer.id] || safeUuid();
    setAttemptNonces((prev) => ({ ...prev, [offer.id]: nonce }));
    const idempotencyKey = p2pOrderIdempotencyKey({
      offerId: offer.id,
      customerUserId: currentUserId,
      qty,
      method: chosenMethod,
      rate: offer.rate_ngn,
      nonce,
    });

    setBusy(offer.id);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_p2p_create_order", {
        p_offer_id: offer.id,
        p_coin_qty: numericQty,
        p_expected_rate: offer.rate_ngn,
        p_idempotency_key: idempotencyKey,
        p_payment_method: chosenMethod,
        p_trade_details: tradeDetails,
      });
      if (error) {
        fail(error.message);
        return;
      }
      const row = (data || null) as {
        id?: string;
        lock_txn_id?: string | null;
        delivery_details?: {
          trader_settlement?: { whatsapp_number?: string | null };
          customer_settlement?: { whatsapp_number?: string | null };
        };
      } | null;
      setAttemptNonces((prev) => ({ ...prev, [offer.id]: safeUuid() }));
      if (!isTikTok && row?.id && row.lock_txn_id) {
        const traderPhone = row.delivery_details?.trader_settlement?.whatsapp_number;
        if (traderPhone) setWhatsappNumber(traderPhone);
        const orderUrl = window.location.origin + "/trader/orders#order-" + row.id;
        const message = mode === "buy"
          ? "Hello " + trader.label + ", I have opened an order to BUY " +
            formatOrderAssetAmount(numericQty, "trc_coin") + " at " +
            formatCurrencyAmount(offer.rate_ngn, "NGN") + " per coin. Total to pay: " +
            formatCurrencyAmount(numericQty * Number(offer.rate_ngn), "NGN") +
            " by " + chosenMethod + ". I will confirm payment inside TRC. Please open this order to continue: " + orderUrl
          : "Hello " + trader.label + ", I have opened an order to SELL " +
            formatOrderAssetAmount(numericQty, "trc_coin") + " at " +
            formatCurrencyAmount(offer.rate_ngn, "NGN") + " per coin. Total to receive: " +
            formatCurrencyAmount(numericQty * Number(offer.rate_ngn), "NGN") +
            ". My payout account is saved in this TRC order. Please make the payment there; I will confirm receipt inside TRC. Open the order: " + orderUrl;
        setWhatsappHref(whatsappChatUrl(traderPhone, message));
      }
      ok(openedOrderMessage(mode, chosenMethod, offer.asset_unit), row?.id);
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not create order.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div id="p2p-offers" className="space-y-6">
      {/* Live Market Snapshot + Escrow Trust Bar */}
      <section className="trc-card rounded-3xl p-5 sm:p-6">
        <div className="grid gap-4 lg:grid-cols-12 lg:items-center">
          <div className="space-y-2 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--trc-mint)]/35 bg-[var(--trc-mint-soft)] px-3 py-1 text-[11px] font-bold text-[var(--trc-mint)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>TRC Escrow + TikTok Delivery Protection</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[var(--trc-ink)] sm:text-xl">
              {mode === "buy"
                ? "Verified Traders Offering TRC Coin & TikTok Coins"
                : "Cash Out Prize TRC or Sell TikTok Coins to Approved Traders"}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--trc-ink-muted)]">
              {mode === "buy"
                ? "Compare verified trader rates, completion scores, and payment rails. TRC Coins lock in escrow; open WhatsApp to coordinate, then both parties confirm payment inside TRC. TikTok Coin orders use verified @handle delivery and their separate proof flow."
                : "Each TRC Coin sell must be at least ₦1,000 and use Withdrawable Prize TRC only. Coins lock in escrow; message the trader on WhatsApp and confirm receipt inside TRC. TikTok Coin sells use their separate flow."}
            </p>
            {mode === "sell" && userWithdrawablePrize != null ? (
              <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--trc-gold)]/40 bg-[var(--trc-gold-soft)] px-3 py-1.5 text-xs font-bold text-[var(--trc-ink)]">
                <Coins className="h-3.5 w-3.5 text-[var(--trc-gold)]" />
                <span>
                  Your Withdrawable Prize TRC ready to sell:{" "}
                  <strong className="font-mono">{formatTrcCoin(userWithdrawablePrize)}</strong>
                </span>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-3 gap-2.5 lg:col-span-5">
            <div className="trc-sheet flex flex-col justify-between rounded-2xl p-3 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                TRC Offers
              </p>
              <p className="mt-1 font-display text-xl font-black text-[var(--trc-ink)]">
                {trcCount}
              </p>
            </div>
            <div className="trc-sheet flex flex-col justify-between rounded-2xl p-3 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                TikTok Offers
              </p>
              <p className="mt-1 font-display text-xl font-black text-[var(--trc-flame)]">
                {tiktokCount}
              </p>
            </div>
            <div className="trc-sheet flex flex-col justify-between rounded-2xl p-3 text-center">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                Verified Traders
              </p>
              <p className="mt-1 font-display text-xl font-black text-[var(--trc-mint)]">
                {traders.length}
              </p>
            </div>
          </div>
        </div>
      </section>

      {loadError ? (
        <StatusBanner
          tone="error"
          title="Could not load marketplace offers"
          message={loadError}
        />
      ) : null}

      {!currentUserId ? (
        <StatusBanner
          tone="info"
          title="Sign in required to order"
          message="Guest visitors can compare rates, countries, payment rails, and verified traders freely. Sign in to place a protected order."
        />
      ) : null}

      {msg ? (
        <StatusBanner
          tone={msgTone}
          message={msg}
          action={
            msgTone === "success" ? (
              <div className="flex flex-wrap gap-2">
                <Link
                  href={openedOrderId ? "/marketplace/orders#order-" + openedOrderId : "/marketplace/orders"}
                  className="trc-gold-btn inline-flex items-center rounded-xl px-3.5 py-2 text-xs font-bold"
                  data-order-id={openedOrderId ?? undefined}
                >
                  Open your order
                </Link>
                {whatsappHref ? (
                  <a href={whatsappHref} target="_blank" rel="noopener noreferrer"
                    aria-label="Message trader on WhatsApp"
                    className="inline-flex items-center rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-3.5 py-2 text-xs font-bold text-emerald-200">
                    Message trader on WhatsApp
                    {whatsappNumber ? <span className="ml-2 font-mono text-emerald-100">{whatsappNumber}</span> : null}
                  </a>
                ) : null}
              </div>
            ) : undefined
          }
        />
      ) : null}

      {/* Asset Tabs + Pick-from-List Discovery Filters */}
      <section className="trc-card trc-fade-in space-y-4 rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Asset filter">
            {(
              [
                { id: "all", label: `All Coins (${offers.length})` },
                { id: "trc_coin", label: `TRC Coin (${trcCount})` },
                { id: "tiktok_coin", label: `TikTok Coins (${tiktokCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAsset(tab.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-extrabold cursor-pointer transition ${
                  asset === tab.id ? "trc-gold-btn" : "trc-btn-quiet"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--trc-ink-muted)]">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>
              Showing <strong className="text-[var(--trc-ink)]">{filtered.length}</strong> of{" "}
              {offers.length} active offers
            </span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Country of operation
            <div className="mt-1">
              <CountrySelect
                value={country}
                onChange={setCountry}
                includeAllOption
                allOptionLabel="All countries"
                extraOptions={extraCountries}
                className="trc-field min-h-11 px-3 py-2 text-sm"
                ariaLabel="Country of operation"
              />
            </div>
          </label>

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Trader nationality
            <div className="mt-1">
              <NationalitySelect
                value={nationality}
                onChange={setNationality}
                includeAllOption
                allOptionLabel="All nationalities"
                extraOptions={extraNationalities}
                className="trc-field min-h-11 px-3 py-2 text-sm"
                ariaLabel="Nationality"
              />
            </div>
          </label>

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Payment method
            <select
              className={fieldClass}
              value={payment}
              onChange={(e) => setPayment(e.target.value)}
              aria-label="Payment method filter"
            >
              <option value="">All payment methods</option>
              {availablePaymentRails.map((rail) => (
                <option key={rail} value={rail}>
                  {rail}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Desired coin quantity
            <input
              type="number"
              min="1"
              step="any"
              className={fieldClass}
              value={quickTargetQty}
              onChange={(e) => setQuickTargetQty(e.target.value)}
              placeholder="Any quantity"
              aria-label="Desired coin quantity"
            />
          </label>

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Sort offers
            <select
              className={fieldClass}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              aria-label="Sort offers"
            >
              <option value="best_rate">
                {mode === "buy" ? "Lowest price first" : "Highest payout first"}
              </option>
              <option value="most_completed">Most completed orders</option>
              <option value="top_rated">Highest trader rating</option>
              <option value="fastest">Fastest average speed</option>
            </select>
          </label>
        </div>

        {/* Preserve Asset select element accessibility for keyboard/screen-reader parity */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--trc-ink-muted)]">
            <span>Asset:</span>
            <select
              className="trc-field !min-h-9 !w-auto px-2.5 py-1 text-xs"
              value={asset}
              onChange={(e) => setAsset(e.target.value as typeof asset)}
              aria-label="Asset"
            >
              <option value="all">All (TRC Coin + TikTok Coins)</option>
              <option value="trc_coin">TRC Coin</option>
              <option value="tiktok_coin">TikTok Coin</option>
            </select>
          </label>

          {filtersActive ? (
            <button
              type="button"
              onClick={resetFilters}
              className="trc-btn-quiet text-xs cursor-pointer"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {/* Active Offers List */}
      {!loadError && filtered.length === 0 ? (
        <EmptyState
          eyebrow={mode === "buy" ? "Buy book" : "Sell book"}
          title={
            filtersActive
              ? "No offers match those filters"
              : "No live offers on this side"
          }
          description={
            filtersActive
              ? "Try broadening country, nationality, asset, or payment method filters — or inspect our verified traders below."
              : mode === "buy"
                ? "Verified TRC merchants haven't opened active sell offers on this view yet. Browse Sell offers or check approved traders below."
                : "Verified TRC merchants haven't posted buyback quotes here yet. Switch to Buy offers or check approved traders below."
          }
          actionLabel={
            filtersActive
              ? "Reset filters"
              : mode === "buy"
                ? "View sell offers"
                : "View buy offers"
          }
          onAction={filtersActive ? resetFilters : undefined}
          actionHref={
            filtersActive
              ? undefined
              : mode === "buy"
                ? "/marketplace/sell"
                : "/marketplace/buy"
          }
        />
      ) : null}

      {filtered.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((offer) => {
            const trader = resolveTrader(offer);
            const methods = asMethods(offer.payment_methods);
            const isTikTok = offer.asset_unit === "tiktok_coin";
            const currency = (offer.fiat_currency || "NGN").toUpperCase();
            const cap =
              offer.side === "sell"
                ? Number(offer.available_qty ?? 0)
                : Number(offer.buy_capacity ?? 0);
            const offerLimit =
              offer.max_qty != null ? Math.min(Number(offer.max_qty), cap) : cap;
            const withdrawableLimit =
              mode === "sell" && offer.asset_unit === "trc_coin"
                ? Math.max(0, Number(userWithdrawablePrize ?? 0))
                : Number.POSITIVE_INFINITY;
            const maxAllowed = Math.min(offerLimit, withdrawableLimit);
            const currentQty = qtyByOffer[offer.id] ?? (quickTargetQty || String(offer.min_qty));
            const numericPreviewQty = Number(currentQty);
            const estimatedFiat =
              Number.isFinite(numericPreviewQty) && numericPreviewQty > 0
                ? numericPreviewQty * Number(offer.rate_ngn)
                : 0;
            const handleValue =
              tiktokHandleByOffer[offer.id] ?? userTiktokHandle ?? "";

            return (
              <article
                key={offer.id}
                className="trc-card trc-hover-lift flex flex-col justify-between gap-4 rounded-3xl p-5 sm:p-6"
              >
                <div className="space-y-4">
                  {/* Top badge & rate */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                            isTikTok
                              ? "bg-[var(--trc-flame)]/15 text-[var(--trc-flame)] border border-[var(--trc-flame)]/35"
                              : "bg-[var(--trc-mint-soft)] text-[var(--trc-mint)] border border-[var(--trc-mint)]/35"
                          }`}
                        >
                          <Sparkles className="h-3 w-3" />
                          {isTikTok ? "TikTok Coins" : "TRC Coin · Ledger Escrow"}
                        </span>
                        {isTikTok && offer.tiktok_inventory_status ? (
                          <span className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-2 py-0.5 text-[10px] font-semibold text-[var(--trc-ink-soft)]">
                            {offer.tiktok_inventory_status === "manually_verified"
                              ? "Manually Verified"
                              : "Trader Reported"}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {trader.username ? (
                          <Link
                            href={`/profile/${trader.username}`}
                            className="font-display text-lg font-extrabold text-[var(--trc-ink)] hover:text-[var(--trc-gold)] hover:underline"
                          >
                            {trader.label}
                          </Link>
                        ) : (
                          <span className="font-display text-lg font-extrabold text-[var(--trc-ink)]">
                            {trader.label}
                          </span>
                        )}
                        <span
                          title="KYC Approved Merchant"
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-blue-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--trc-blue)]"
                        >
                          <BadgeCheck className="h-3 w-3" /> Verified
                        </span>
                      </div>

                      <p className="text-xs text-[var(--trc-ink-muted)]">
                        {getCountryFlag(offer.profile?.country_of_operation)}{" "}
                        {offer.profile?.city ? `${offer.profile.city}, ` : ""}
                        {offer.profile?.country_of_operation || "—"} ·{" "}
                        {offer.profile?.nationality || "—"}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                        Rate per coin
                      </p>
                      <p className="font-display text-2xl font-black text-[var(--trc-gold)] tabular-nums">
                        {formatCurrencyAmount(offer.rate_ngn, currency)}
                      </p>
                      <p className="text-[11px] font-mono text-[var(--trc-ink-muted)]">
                        Window {offer.payment_window_minutes ?? 45}m
                      </p>
                    </div>
                  </div>

                  {/* Stats bar */}
                  <div className="trc-sheet flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs">
                    <span className="font-mono font-semibold text-[var(--trc-ink)]">
                      {offer.side === "sell"
                        ? `Available: ${formatOrderAssetAmount(offer.available_qty || 0, offer.asset_unit)}`
                        : `Buying up to: ${formatOrderAssetAmount(offer.buy_capacity || 0, offer.asset_unit)}`}
                    </span>
                    <span className="text-[var(--trc-ink-muted)]">
                      Limits {offer.min_qty}–{offer.max_qty ?? "∞"}
                    </span>
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-[var(--trc-ink-soft)]">
                      <span>{offer.completed_orders} trades</span>
                      <span>· {Number(offer.completion_percent ?? 100)}%</span>
                      {offer.rating_avg != null ? (
                        <span className="inline-flex items-center gap-0.5 text-[var(--trc-gold)]">
                          <Star className="h-3 w-3 fill-current" />
                          {offer.rating_avg}
                        </span>
                      ) : null}
                      {offer.avg_completion_minutes != null ? (
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-3 w-3" />
                          {Math.round(Number(offer.avg_completion_minutes))}m
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Payment methods badges */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {methods.map((m) => (
                      <span
                        key={m}
                        className="rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-1 text-[11px] font-bold text-[var(--trc-ink-soft)]"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Order Execution Form */}
                <div className="space-y-3 border-t border-[var(--trc-border)] pt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                      <div className="flex items-center justify-between gap-2">
                        <span>Quantity ({isTikTok ? "TikTok Coins" : "TRC"})</span>
                        <span className="flex gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setQtyByOffer((prev) => ({
                                ...prev,
                                [offer.id]: String(offer.min_qty),
                              }))
                            }
                            className="rounded border border-[var(--trc-border)] px-1.5 py-0.5 text-[10px] font-bold hover:border-[var(--trc-gold)] cursor-pointer"
                          >
                            Min
                          </button>
                          {maxAllowed > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setQtyByOffer((prev) => ({
                                  ...prev,
                                  [offer.id]: String(maxAllowed),
                                }))
                              }
                              className="rounded border border-[var(--trc-border)] px-1.5 py-0.5 text-[10px] font-bold hover:border-[var(--trc-gold)] cursor-pointer"
                            >
                              Max
                            </button>
                          ) : null}
                        </span>
                      </div>
                      <input
                        className={fieldClass}
                        inputMode="decimal"
                        max={Number.isFinite(maxAllowed) ? maxAllowed : undefined}
                        step="0.0001"
                        value={currentQty}
                        onChange={(e) => {
                          const value = e.target.value;
                          const parsed = Number(value);
                          const bounded =
                            mode === "sell" &&
                            offer.asset_unit === "trc_coin" &&
                            value.trim() !== "" &&
                            Number.isFinite(parsed) &&
                            parsed > maxAllowed
                              ? String(maxAllowed)
                              : value;
                          setQtyByOffer((prev) => ({
                            ...prev,
                            [offer.id]: bounded,
                          }));
                        }}
                      />
                    </label>

                    <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                      Payment method
                      <select
                        className={fieldClass}
                        aria-label={`Payment method for ${trader.label}`}
                        value={methodByOffer[offer.id] || ""}
                        onChange={(e) =>
                          setMethodByOffer((prev) => ({
                            ...prev,
                            [offer.id]: e.target.value,
                          }))
                        }
                      >
                        <option value="">Select payment method…</option>
                        {methods.map((method) => (
                          <option key={method} value={method}>
                            {method}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {isTikTok ? (
                    <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                      {mode === "buy"
                        ? "Recipient TikTok @Handle (receives the TikTok Coins) *"
                        : "Your TikTok @Handle (sending TikTok Coins) *"}
                      <input
                        className={fieldClass}
                        value={handleValue}
                        onChange={(e) =>
                          setTiktokHandleByOffer((prev) => ({
                            ...prev,
                            [offer.id]: e.target.value,
                          }))
                        }
                        placeholder="@yourtiktokhandle"
                      />
                    </label>
                  ) : null}
                  {!isTikTok ? (
                    <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                      Your WhatsApp number (include country code) *
                      <input
                        className={fieldClass}
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={whatsappNumberByOffer[offer.id] || ""}
                        onChange={(e) =>
                          setWhatsappNumberByOffer((prev) => ({
                            ...prev,
                            [offer.id]: e.target.value,
                          }))
                        }
                        placeholder="+2348012345678"
                      />
                      <span className="mt-1 block text-[10px] text-[var(--trc-ink-muted)]">
                        Shared only with this trader for this order, so both parties can coordinate on WhatsApp.
                      </span>
                    </label>
                  ) : null}

                  {mode === "sell" ? (
                    <div className="grid gap-2.5 rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3 sm:grid-cols-3">
                      <label className="block text-[11px] font-medium text-[var(--trc-ink-soft)]">
                        Your Bank / Wallet *
                        <div className="mt-1">
                          <BankOrWalletSelect
                            value={payoutBankByOffer[offer.id] || ""}
                            onChange={(val) =>
                              setPayoutBankByOffer((prev) => ({
                                ...prev,
                                [offer.id]: val,
                              }))
                            }
                            className="trc-field min-h-10 text-xs"
                            ariaLabel="Your Payout Bank"
                          />
                        </div>
                      </label>
                      <label className="block text-[11px] font-medium text-[var(--trc-ink-soft)]">
                        Account Number / Tag *
                        <input
                          className="mt-1 trc-field min-h-10 text-xs"
                          value={payoutAcctNumByOffer[offer.id] || ""}
                          onChange={(e) =>
                            setPayoutAcctNumByOffer((prev) => ({
                              ...prev,
                              [offer.id]: e.target.value,
                            }))
                          }
                          placeholder="Account / IBAN / OPay"
                        />
                      </label>
                      <label className="block text-[11px] font-medium text-[var(--trc-ink-soft)]">
                        Account Name *
                        <input
                          className="mt-1 trc-field min-h-10 text-xs"
                          value={payoutAcctNameByOffer[offer.id] || ""}
                          onChange={(e) =>
                            setPayoutAcctNameByOffer((prev) => ({
                              ...prev,
                              [offer.id]: e.target.value,
                            }))
                          }
                          placeholder="Name on account"
                        />
                      </label>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-xs text-[var(--trc-ink-muted)]">
                      {mode === "buy" ? "Total to pay:" : "Total you receive:"}{" "}
                      <strong className="font-mono text-sm text-[var(--trc-ink)]">
                        {formatCurrencyAmount(estimatedFiat, currency)}
                      </strong>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setInspectedOffer(offer)}
                        className="trc-btn-quiet px-3 text-xs cursor-pointer"
                      >
                        Trader details
                      </button>
                      <button
                        type="button"
                        disabled={busy === offer.id}
                        onClick={() => void placeOrder(offer)}
                        className="trc-btn-primary rounded-xl px-5 text-sm font-extrabold disabled:opacity-50 cursor-pointer"
                      >
                        {busy === offer.id
                          ? "Opening…"
                          : mode === "buy"
                            ? "Buy"
                            : "Sell"}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {/* Verified Coin Traders Directory (Discovery & Direct Filtering) */}
      <section className="trc-card space-y-4 rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="trc-eyebrow inline-flex items-center gap-1.5">
              <Globe2 className="h-3.5 w-3.5" /> Approved Merchant Network
            </p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
              Verified TRC &amp; TikTok Coin Traders ({filteredTraders.length})
            </h2>
          </div>
          <Link
            href="/traders/apply"
            className="trc-btn-quiet inline-flex items-center gap-1.5 text-xs"
          >
            <span>Apply as Coin Trader</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {filteredTraders.length === 0 ? (
          <p className="text-xs text-[var(--trc-ink-muted)]">
            No approved traders match those location/asset filters right now.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTraders.map((t) => {
              const tMethods = asMethods(t.payment_methods);
              const isSelected = selectedTraderFilter === t.username;
              return (
                <div
                  key={t.id}
                  className={`trc-sheet flex flex-col justify-between gap-3 rounded-2xl p-4 ${
                    isSelected ? "ring-2 ring-[var(--trc-gold)]" : ""
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={`/profile/${t.username}`}
                          className="font-display text-sm font-extrabold text-[var(--trc-ink)] hover:underline"
                        >
                          {t.display_name}
                        </Link>
                        <p className="text-[11px] font-mono text-[var(--trc-ink-muted)]">
                          @{t.username}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-mint-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--trc-mint)]">
                        <BadgeCheck className="h-3 w-3" /> Verified
                      </span>
                    </div>

                    <p className="text-xs text-[var(--trc-ink-muted)]">
                      {getCountryFlag(t.country_of_operation)}{" "}
                      {t.city ? `${t.city}, ` : ""}
                      {t.country_of_operation} · {t.nationality}
                    </p>

                    <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-bold">
                      <span className="rounded-full border border-[var(--trc-border)] px-2 py-0.5 text-[var(--trc-ink-soft)]">
                        TRC Coin ({t.active_trc_offers} active)
                      </span>
                      {t.supports_tiktok_coin || t.active_tiktok_offers > 0 ? (
                        <span className="rounded-full border border-[var(--trc-flame)]/35 bg-[var(--trc-flame)]/10 px-2 py-0.5 text-[var(--trc-flame)]">
                          TikTok Coins ({t.active_tiktok_offers} active)
                        </span>
                      ) : null}
                    </div>

                    {tMethods.length > 0 ? (
                      <p className="text-[11px] text-[var(--trc-ink-muted)]">
                        Rails: {tMethods.join(" · ")}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--trc-border)] pt-2.5 text-xs">
                    <span className="text-[var(--trc-ink-muted)]">
                      {t.completed_orders} completed
                      {t.rating_avg != null ? ` · ★ ${t.rating_avg}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedTraderFilter(isSelected ? "" : t.username)
                      }
                      className="text-xs font-bold text-[var(--trc-blue)] hover:underline cursor-pointer"
                    >
                      {isSelected ? "Clear filter" : "View offers"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {inspectedOffer ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trader-card-title"
        >
          <div className="trc-card w-full max-w-md space-y-4 rounded-3xl p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="trc-eyebrow">Approved Trader Card</p>
                <h2
                  id="trader-card-title"
                  className="mt-1 font-display text-xl font-bold text-[var(--trc-ink)]"
                >
                  {resolveTrader(inspectedOffer).label}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectedOffer(null)}
                className="trc-btn-quiet px-3 py-1 text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-[var(--trc-ink-muted)]">Asset</dt>
                <dd className="mt-0.5 font-semibold text-[var(--trc-ink)]">
                  {inspectedOffer.asset_unit === "tiktok_coin" ? "TikTok Coins" : "TRC Coin"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--trc-ink-muted)]">Nationality</dt>
                <dd className="mt-0.5 font-semibold text-[var(--trc-ink)]">
                  {inspectedOffer.profile?.nationality || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--trc-ink-muted)]">Country of operation</dt>
                <dd className="mt-0.5 font-semibold text-[var(--trc-ink)]">
                  {getCountryFlag(inspectedOffer.profile?.country_of_operation)}{" "}
                  {inspectedOffer.profile?.city ? `${inspectedOffer.profile.city}, ` : ""}
                  {inspectedOffer.profile?.country_of_operation || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--trc-ink-muted)]">Rate</dt>
                <dd className="mt-0.5 font-mono font-semibold text-[var(--trc-gold)]">
                  {formatNgn(inspectedOffer.rate_ngn)}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--trc-ink-muted)]">Completed orders</dt>
                <dd className="mt-0.5 font-semibold text-[var(--trc-ink)]">
                  {inspectedOffer.completed_orders} ({Number(inspectedOffer.completion_percent)}%)
                </dd>
              </div>
              <div>
                <dt className="text-[var(--trc-ink-muted)]">Payment methods</dt>
                <dd className="mt-0.5 font-semibold text-[var(--trc-ink)]">
                  {asMethods(inspectedOffer.payment_methods).join(", ") || "—"}
                </dd>
              </div>
            </dl>
            {inspectedOffer.terms_text ? (
              <div className="trc-sheet rounded-2xl p-3 text-xs text-[var(--trc-ink-soft)]">
                <p className="font-bold text-[var(--trc-ink)] mb-1">Trader Terms</p>
                <p>{inspectedOffer.terms_text}</p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
