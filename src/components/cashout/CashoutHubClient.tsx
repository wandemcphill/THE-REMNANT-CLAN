"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Banknote,
  Coins,
  ShieldCheck,
  Upload,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  Lock,
  Zap,
  XCircle,
  Ban,
  Landmark,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia } from "@/lib/upload-media";
import type {
  CashoutSettings,
  CashoutStatus,
  CoinCashoutRequest,
  Profile,
} from "@/types/database";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import { memberCashoutLabel } from "@/lib/clan-desk";
import { CASHOUT_PROOF_PURPOSE } from "@/lib/cashout/proof";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { PageHeader } from "@/components/layout/PageChrome";

type Currency = "NGN" | "USD" | "GBP";

const CURRENCY_SYMBOL: Record<Currency, string> = { NGN: "₦", USD: "$", GBP: "£" };

const STATUS_STEPS: { key: CashoutStatus; label: string }[] = [
  { key: "pending_transfer", label: "Awaiting Coins" },
  { key: "verifying", label: "Verifying" },
  { key: "processing_payout", label: "Paying Out" },
  { key: "paid", label: "Paid" },
];

function statusIndex(s: CashoutStatus) {
  return STATUS_STEPS.findIndex((x) => x.key === s);
}

export function CashoutHubClient({
  currentUser,
  settings,
  myRequests: initialRequests,
  stats,
}: {
  currentUser: Profile | null;
  settings: CashoutSettings;
  myRequests: CoinCashoutRequest[];
  stats: { completed_payouts: number; total_coins_converted: number };
}) {
  const router = useRouter();
  const [requests, setRequests] = useState<CoinCashoutRequest[]>(initialRequests);
  const [regOpen, setRegOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const [currency, setCurrency] = useState<Currency>("NGN");
  const [coins, setCoins] = useState("5000");
  const [sourceType, setSourceType] = useState<CoinCashoutRequest["source_type"]>("tiktok_coins");
  const [senderHandle, setSenderHandle] = useState(
    currentUser?.tiktok_handle || (currentUser ? `@${currentUser.username}` : "")
  );
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [note, setNote] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`cashout-${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "coin_cashout_requests",
          filter: `user_id=eq.${currentUser.id}`,
        },
        (payload) => {
          const row = payload.new as CoinCashoutRequest;
          setRequests((prev) => prev.map((r) => (r.id === row.id ? { ...r, ...row } : r)));
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUser]);

  const rate =
    currency === "NGN"
      ? Number(settings.rate_ngn_per_1000_coins)
      : currency === "USD"
      ? Number(settings.rate_usd_per_1000_coins)
      : Number(settings.rate_gbp_per_1000_coins);

  const coinsNum = Math.max(0, parseInt(coins, 10) || 0);
  const gross = (coinsNum / 1000) * rate;
  const fee = gross * (Number(settings.service_fee_percent) / 100);
  const net = gross - fee;
  const fmt = (n: number) =>
    `${CURRENCY_SYMBOL[currency]}${n.toLocaleString(undefined, {
      minimumFractionDigits: currency === "NGN" ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;

  const coinsValid =
    coinsNum >= settings.min_coins && coinsNum <= settings.max_coins;

  async function handleProof(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMsg(null);
    try {
      const res = await uploadClanMedia(file, CASHOUT_PROOF_PURPOSE);
      setProofUrl(res.url);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Upload failed" });
    } finally {
      setUploading(false);
    }
  }

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!currentUser) {
      setRegOpen(true);
      return;
    }
    if (!settings.is_desk_open) {
      setMsg({ type: "err", text: "The Coin Cash Desk is temporarily closed. Please check back soon." });
      return;
    }
    if (!coinsValid) {
      setMsg({
        type: "err",
        text: `Amount must be between ${settings.min_coins.toLocaleString()} and ${settings.max_coins.toLocaleString()} coins.`,
      });
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("submit_coin_cashout", {
        p_source_type: sourceType,
        p_coins_amount: coinsNum,
        p_payout_currency: currency,
        p_sender_tiktok_handle: senderHandle.trim(),
        p_payout_bank_name: bankName.trim(),
        p_payout_account_number: accountNumber.trim(),
        p_payout_account_name: accountName.trim(),
        p_proof_screenshot_url: proofUrl || null,
        p_user_note: note.trim() || null,
      });

      if (error || !data) {
        setMsg({ type: "err", text: error?.message || "Could not submit request" });
        return;
      }
      setRequests((prev) => [data as CoinCashoutRequest, ...prev]);
      setMsg({
        type: "ok",
        text: `Request ${data.reference_code} created! Now send ${coinsNum.toLocaleString()} coins to ${settings.official_receiving_handle} and keep your proof.`,
      });
      setNote("");
      setProofUrl("");
      router.refresh();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function cancelRequest(id: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from("coin_cashout_requests")
      .update({ status: "cancelled" })
      .eq("id", id);
    if (!error) {
      setRequests((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status: "cancelled" } : r))
      );
    }
  }

  async function attachProof(id: string, file: File) {
    try {
      const res = await uploadClanMedia(file, CASHOUT_PROOF_PURPOSE);
      const supabase = createClient();
      const { error } = await supabase
        .from("coin_cashout_requests")
        .update({ proof_screenshot_url: res.url })
        .eq("id", id);
      if (error) {
        setMsg({ type: "err", text: error.message });
        return;
      }
      setRequests((prev) =>
        prev.map((r) => (r.id === id ? { ...r, proof_screenshot_url: res.url } : r))
      );
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Upload failed" });
    }
  }

  if (!settings.is_desk_open) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Legacy TikTok cash desk"
          title="Cash desk frozen"
          description="TikTok coin-to-bank payouts are paused during the TRC Coin economy rollout. Use the ledger wallet and marketplace to fund, enter, and cash out TRC."
        />
        <StatusBanner
          tone="info"
          title="Desk closed"
          message="New TikTok cash-out requests are not accepted. Existing request history below stays visible for tracking."
        />
        <EmptyState
          eyebrow="TRC Coin path"
          title="Cash out through the marketplace"
          description="Convert Withdrawable Prize to Ordinary in your wallet, then sell to a verified trader. Daily promotional claim and raffle entry also live on the wallet path."
          actionLabel="Open TRC Coin wallet"
          actionHref="/wallet"
        />
        <div className="flex flex-wrap gap-2">
          <Link href="/marketplace/sell" className="trc-gold-btn rounded-xl px-4 text-sm">
            Sell TRC / cash out
          </Link>
          <Link href="/marketplace/buy" className="trc-btn-quiet">
            Buy TRC
          </Link>
          <Link href="/wallet/claim" className="trc-btn-quiet">
            Daily claim
          </Link>
          <Link href="/raffle" className="trc-btn-quiet">
            Raffle
          </Link>
        </div>
        {currentUser ? (
          <section className="space-y-3" aria-label="Legacy cash-out request history">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-300" /> Prior cash-out requests (
              {requests.length})
            </h2>
            {requests.length === 0 ? (
              <EmptyState
                title="No prior TikTok cash-out requests"
                description="When the legacy desk reopens, new requests will appear here."
                className="!p-4"
              />
            ) : (
              <ul className="space-y-2">
                {requests.map((r) => (
                  <li key={r.id} className="trc-row flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-mono font-bold text-amber-300">{r.reference_code}</span>
                    <span className="text-zinc-300">
                      {memberCashoutLabel(r.status)} · {r.coins_amount.toLocaleString()} coins
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Hero */}
      <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="trc-eyebrow inline-flex items-center gap-1.5">
              <Banknote className="h-3.5 w-3.5" /> Legacy TikTok Cash Desk
            </div>
            <h1 className="font-display text-2xl font-bold leading-tight text-white sm:text-4xl">
              Turn Your TikTok Coins Into <span className="trc-gold-text">Real Cash</span>
            </h1>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              Convert your TikTok coins to Naira, Dollars or Pounds paid straight to your bank. Transparent live rate, clear fee, trackable status — {settings.payout_sla_text}.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-bold ${
                  settings.is_desk_open
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                    : "border-rose-400/40 bg-rose-500/15 text-rose-300"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    settings.is_desk_open ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
                  }`}
                />
                Desk {settings.is_desk_open ? "OPEN" : "CLOSED"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                {stats.completed_payouts.toLocaleString()} payouts completed
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <Coins className="h-3.5 w-3.5 text-amber-300" />
                {stats.total_coins_converted.toLocaleString()} coins converted
              </span>
            </div>
          </div>

          {/* Live Rate Calculator */}
          <div className="trc-card lg:col-span-5 space-y-4 rounded-3xl p-5 sm:p-6">
            <div className="flex items-center justify-between text-xs font-extrabold text-amber-300">
              <span className="flex items-center gap-1.5">
                <Zap className="h-4 w-4" /> Live Payout Calculator
              </span>
              <span className="text-zinc-400 font-semibold">Fee {Number(settings.service_fee_percent)}%</span>
            </div>

            <div className="trc-chip-row">
              {(["NGN", "USD", "GBP"] as Currency[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCurrency(c)}
                  className={`rounded-xl text-xs font-extrabold cursor-pointer ${
                    currency === c
                      ? "trc-gold-btn"
                      : "trc-btn-quiet"
                  }`}
                >
                  {CURRENCY_SYMBOL[c]} {c}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">TikTok Coins to Cash Out</label>
              <input
                type="number"
                min={settings.min_coins}
                max={settings.max_coins}
                step="100"
                value={coins}
                onChange={(e) => setCoins(e.target.value)}
                className="trc-field font-black"
              />
              <div className="trc-chip-row mt-2">
                {[1000, 2500, 5000, 10000, 25000, 50000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCoins(String(preset))}
                    className={`rounded-xl px-2 text-[10px] font-extrabold transition cursor-pointer ${
                      coins === String(preset)
                        ? "trc-gold-btn"
                        : "trc-btn-quiet"
                    }`}
                  >
                    {preset >= 1000 ? `${preset / 1000}k` : preset}
                  </button>
                ))}
              </div>
              <div className="mt-1 text-[10px] text-zinc-500">
                Min {settings.min_coins.toLocaleString()} · Max {settings.max_coins.toLocaleString()} coins
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>Rate / 1,000 coins</span>
                <span className="font-bold text-white">{fmt(rate)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Gross value</span>
                <span className="font-bold text-white">{fmt(gross)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Service fee</span>
                <span className="font-bold text-rose-300">− {fmt(fee)}</span>
              </div>
              <div className="flex justify-between rounded-xl bg-emerald-500/10 border border-emerald-400/35 px-3 py-2">
                <span className="font-bold text-emerald-300">You receive</span>
                <span className="text-base font-black text-white">{fmt(net)}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="trc-card rounded-3xl p-5 sm:p-6">
        <p className="trc-eyebrow mb-3">How it works</p>
        {[
          { n: 1, t: "Submit Request", d: "Enter your coin amount & bank details below." },
          { n: 2, t: "Send Coins", d: `Gift / transfer the exact coins to ${settings.official_receiving_handle}.` },
          { n: 3, t: "We Verify", d: "Moderators confirm receipt against your reference code." },
          { n: 4, t: "Get Paid", d: `Cash lands in your bank — ${settings.payout_sla_text}.` },
        ].map((s) => (
          <div key={s.n} className="trc-row flex items-start gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-black text-black">
              {s.n}
            </span>
            <div>
              <div className="font-display text-sm font-bold text-white">{s.t}</div>
              <p className="text-sm text-zinc-400">{s.d}</p>
            </div>
          </div>
        ))}
      </section>

      {/* Instructions + Form */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-4">
          <div className="trc-card space-y-4 rounded-3xl p-5 sm:p-6">
            <div className="font-display text-sm font-bold text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" /> TikTok account that receives the coin gift
            </div>
            <div className="trc-row flex items-center justify-between gap-2">
              <code className="text-sm font-black text-amber-300">
                {settings.official_receiving_handle}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(settings.official_receiving_handle);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="trc-btn-quiet cursor-pointer px-2.5 text-[11px]"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Gift the coins to this TikTok account. It is not a bank account.
            </p>
            <p className="text-sm text-zinc-300 leading-relaxed">{settings.transfer_instructions}</p>
            <div className="rounded-xl border border-rose-400/25 bg-rose-500/5 px-3 py-2 text-[11px] text-zinc-300">
              <strong className="text-rose-300">Safety:</strong> Never share your TikTok password. Only send coins AFTER creating a request so we can match your reference code. TRC staff will never DM you asking for login details.
            </div>
          </div>
        </div>

        <form
          onSubmit={submitRequest}
          className="lg:col-span-7 trc-card trc-fade-in rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Landmark className="h-4 w-4 text-amber-300" /> Cash-Out Request
            </div>
            {!currentUser && (
              <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                <Lock className="h-3 w-3" /> Register free to submit
              </span>
            )}
          </div>

          {msg && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                msg.type === "ok"
                  ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-200"
              }`}
            >
              {msg.text}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Coin Source</label>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as CoinCashoutRequest["source_type"])}
                className="trc-field"
              >
                <option value="tiktok_coins">TikTok Coins</option>
                <option value="live_diamonds">LIVE Diamonds (converted)</option>
                <option value="gift_balance">Gift Balance</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Your TikTok @Handle (sender) *</label>
              <input
                required
                value={senderHandle}
                onChange={(e) => setSenderHandle(e.target.value)}
                placeholder="@yourtiktok"
                className="trc-field"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mr-1">
                Quick Bank:
              </span>
              {[
                "OPay",
                "PalmPay",
                "Moniepoint",
                "GTBank",
                "Access Bank",
                "Zenith Bank",
                "UBA",
                "FirstBank",
                "Kuda",
              ].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBankName(b)}
                  className={`rounded-xl px-2 text-[10px] font-bold transition cursor-pointer ${
                    bankName === b
                      ? "trc-gold-btn"
                      : "trc-btn-quiet"
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Bank / Wallet Name *</label>
                <input
                  required
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="GTBank, OPay, Wise..."
                  className="trc-field"
                />
              </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Account Number / IBAN *</label>
              <input
                required
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="Type your own number"
                inputMode="numeric"
                autoComplete="off"
                className="trc-field"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Account Name *</label>
                <input
                  required
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="Exactly as on bank"
                  className="trc-field"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-400/20 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? "Uploading..." : "Attach Proof Screenshot"}</span>
              <input type="file" accept="image/*" onChange={handleProof} className="hidden" />
            </label>
            {proofUrl && <span className="text-xs text-emerald-300 font-semibold">✓ Proof attached</span>}
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note for the desk"
              className="trc-field min-w-[180px] flex-1"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-zinc-400">
              Payout: <strong className="text-white text-sm">{fmt(net)}</strong> for{" "}
              {coinsNum.toLocaleString()} coins
            </div>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs cursor-pointer disabled:opacity-60"
            >
              {!currentUser && <Lock className="h-3.5 w-3.5" />}
              <span>{submitting ? "Submitting..." : "Create Cash-Out Request"}</span>
            </button>
          </div>
        </form>
      </section>

      {/* My requests */}
      {currentUser && (
        <section className="space-y-3">
          <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-300" /> My Cash-Out Requests ({requests.length})
          </h2>
          {requests.length === 0 ? (
            <div className="trc-empty text-center">
              <p className="text-sm text-zinc-400">No requests yet. Create your first one above.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {requests.map((r) => {
                const idx = statusIndex(r.status);
                const dead = r.status === "declined" || r.status === "cancelled";
                const sym = CURRENCY_SYMBOL[r.payout_currency];
                return (
                  <div key={r.id} className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-black text-amber-300">
                          {r.reference_code}
                        </span>
                        <span className="ml-2 text-[11px] text-zinc-400">
                          {new Date(r.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-black text-white">
                          {sym}
                          {Number(r.net_payout_amount).toLocaleString()}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {r.coins_amount.toLocaleString()} coins
                        </div>
                      </div>
                    </div>

                    <p className="text-sm font-semibold text-white" data-cashout-status={memberCashoutLabel(r.status)}>
                      {memberCashoutLabel(r.status) === "paid"
                        ? "Paid"
                        : memberCashoutLabel(r.status) === "rejected"
                          ? "Rejected"
                          : "Pending"}
                      {" · "}
                      Server-calculated amount {sym}
                      {Number(r.net_payout_amount).toLocaleString("en-GB")}
                    </p>
                    {dead ? (
                      <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/10 px-3 py-1 text-xs font-bold text-rose-300">
                        {r.status === "declined" ? <XCircle className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                        {r.status === "declined" ? "Declined" : "Cancelled"}
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 gap-1.5">
                        {STATUS_STEPS.map((s, i) => (
                          <div key={s.key}>
                            <div
                              className={`h-1.5 rounded-full ${
                                i <= idx ? "bg-emerald-400" : "bg-white/15"
                              }`}
                            />
                            <div
                              className={`mt-1 text-[10px] font-bold ${
                                i === idx ? "text-amber-300" : i < idx ? "text-emerald-300" : "text-zinc-500"
                              }`}
                            >
                              {s.label}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {r.admin_note && (
                      <div className="rounded-lg bg-amber-400/10 border border-amber-400/25 px-3 py-1.5 text-[11px] text-amber-200">
                        <strong>Desk note:</strong> {r.admin_note}
                      </div>
                    )}
                    {r.payout_receipt_ref && (
                      <div className="text-[11px] text-emerald-300 font-semibold">
                        Payout receipt: {r.payout_receipt_ref}
                      </div>
                    )}

                    {r.status === "pending_transfer" && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <label className="trc-btn-quiet cursor-pointer text-[11px]">
                          <Upload className="h-3 w-3" />
                          {r.proof_screenshot_url ? "Replace Proof" : "Upload Proof"}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) attachProof(r.id, f);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => cancelRequest(r.id)}
                          className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-[11px] font-bold text-rose-300 cursor-pointer"
                        >
                          Cancel Request
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <RegistrationPromptModal
        open={regOpen}
        onClose={() => setRegOpen(false)}
        reason="submit a coin-to-cash withdrawal and track your payout"
      />
    </div>
  );
}
