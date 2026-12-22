"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import type {
  TrcCoinBuybackOrder,
  TrcCoinPurchaseOrder,
  TrcCoinTreasuryPermission,
  TrcFinanceSettings,
} from "@/lib/finance/types";
import { feedbackTone } from "@/lib/ui/feedback-tone";
import { canMintTrcCoin } from "@/lib/finance/permissions";

type Trader = {
  id: string;
  user_id: string;
  legal_name: string;
  username: string;
  status: string;
  nationality: string;
  country_of_operation: string;
};

type RecipientHit = {
  user_id: string;
  username: string;
  display_name: string;
  role: string;
  is_approved_trader: boolean;
  destination_type: string;
};

type PendingApproval = {
  id: string;
  requested_by?: string;
  to_user_id: string;
  amount: number | string;
  reason: string;
  as_trader: boolean;
  status: string;
  created_at: string;
  decided_by?: string | null;
  decision_note?: string | null;
};

function makeNonce() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Math.random().toString(36).slice(2)}-${Date.now()}`;
}

function figureLabel(key: string) {
  return key.replaceAll("_", " ");
}

function presentSupply(record: Record<string, unknown>) {
  const entries = Object.entries(record);
  const numeric = entries.filter(
    ([, value]) => typeof value === "string" || typeof value === "number"
  );
  const preferred = ["circulating_plus_treasury", "treasury"].filter((key) =>
    numeric.some(([entryKey]) => entryKey === key)
  );
  const calledKeys = (preferred.length > 0 ? preferred : numeric.map(([key]) => key)).slice(0, 2);
  const skip = new Set(calledKeys);
  return {
    called: calledKeys.map((key) => [key, record[key]] as const),
    rows: entries.filter(([key]) => !skip.has(key)),
  };
}

type Props = {
  isOwner: boolean;
  canTransfer: boolean;
  canViewHistory: boolean;
  reconciliation: Record<string, unknown> | null;
  settings: TrcFinanceSettings | null;
  traders: Trader[];
  opening: { quantity: number | string; created_at: string } | null;
  pendingApprovals?: PendingApproval[];
  buybackOrders?: TrcCoinBuybackOrder[];
  manualPurchaseOrders?: TrcCoinPurchaseOrder[];
  treasuryPermissions?: TrcCoinTreasuryPermission[];
  currentUserId: string;
  adminWallets: Array<{ id: string; username: string }>;
};

export function TreasuryAdminClient({
  isOwner,
  canTransfer,
  canViewHistory,
  reconciliation,
  settings,
  traders,
  opening,
  pendingApprovals = [],
  buybackOrders = [],
  manualPurchaseOrders = [],
  treasuryPermissions = [],
  currentUserId,
  adminWallets,
}: Props) {
  const router = useRouter();
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [hits, setHits] = useState<RecipientHit[]>([]);
  const [selected, setSelected] = useState<RecipientHit | null>(null);
  const [destWallet, setDestWallet] = useState<"member" | "trader">("member");
  const [adminSourceWallet, setAdminSourceWallet] = useState<"member" | "trader">("member");
  const [mintAdminId, setMintAdminId] = useState(currentUserId);
  const [mintWallet, setMintWallet] = useState<"member" | "trader">("member");
  const [transferAmt, setTransferAmt] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [transferKey, setTransferKey] = useState<string | null>(null);
  const [mintAmount, setMintAmount] = useState("");
  const [mintReason, setMintReason] = useState("");
  const [mintKey, setMintKey] = useState<string | null>(null);
  const [sellRate, setSellRate] = useState(String(settings?.wholesale_sell_rate_ngn ?? "0.80"));
  const [buybackRate, setBuybackRate] = useState(
    String(settings?.wholesale_buyback_rate_ngn ?? "")
  );
  const [paymentMode, setPaymentMode] = useState(settings?.payment_mode ?? "paused");
  const [promoTopUpAmt, setPromoTopUpAmt] = useState("");
  const [promoTopUpNote, setPromoTopUpNote] = useState("");
  const [promoTopUpKey, setPromoTopUpKey] = useState(() => `promo-topup-${makeNonce()}`);
  const [permSearchQ, setPermSearchQ] = useState("");
  const [permHits, setPermHits] = useState<RecipientHit[]>([]);
  const [permGrantee, setPermGrantee] = useState("");
  const [permTransfer, setPermTransfer] = useState(true);
  const [permViewTreasury, setPermViewTreasury] = useState(true);
  const [permViewHistory, setPermViewHistory] = useState(true);
  const [permMaxTx, setPermMaxTx] = useState("");
  const [permDailyLimit, setPermDailyLimit] = useState("");
  const [permApprovalThreshold, setPermApprovalThreshold] = useState("");
  const [buybackRefs, setBuybackRefs] = useState<Record<string, string>>({});
  const [manualConfirmRefs, setManualConfirmRefs] = useState<Record<string, string>>({});
  const [signedEvidenceUrls, setSignedEvidenceUrls] = useState<Record<string, string>>({});
  const [viewingEvidenceId, setViewingEvidenceId] = useState<string | null>(null);
  const [recoveringWholesale, setRecoveringWholesale] = useState(false);

  async function approveOpening() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/finance/opening-inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity: qty, approvalNote: note }),
      });
      const json = await res.json().catch(() => ({}));
      setMsg(res.ok ? "Opening inventory recorded." : json.error || "Failed");
      if (res.ok) router.refresh();
    } catch {
      setMsg("Network error recording opening inventory.");
    } finally {
      setBusy(false);
    }
  }

  async function searchRecipients() {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_treasury_search_recipients", {
      p_query: searchQ,
      p_limit: 20,
    });
    if (error) {
      setMsg(error.message);
      setHits([]);
      return;
    }
    setHits((data as RecipientHit[]) || []);
  }

  async function searchPermGrantees() {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_treasury_search_recipients", {
      p_query: permSearchQ,
      p_limit: 12,
    });
    if (error) {
      setMsg(error.message);
      setPermHits([]);
      return;
    }
    setPermHits((data as RecipientHit[]) || []);
  }

  async function transfer() {
    if (!selected) {
      setMsg("Select a recipient from search first.");
      return;
    }
    if (destWallet === "trader" && !selected.is_approved_trader) {
      setMsg("Recipient is not an approved trader — cannot credit trader wallet.");
      return;
    }
    if (busy) return;
    setBusy(true);
    const supabase = createClient();
    // Stable key for this intended transfer (retry-safe); regenerate with a fresh nonce when inputs change or after success.
    const nonce = makeNonce();
    const key =
      transferKey ||
      `treasury-xfer:${selected.user_id}:${transferAmt}:${destWallet}:${nonce}`;
    setTransferKey(key);
    try {
      const { data, error } = isOwner
        ? await supabase.rpc("trc_coin_admin_wallet_transfer", {
            p_from_admin_user_id: currentUserId,
            p_from_trader: adminSourceWallet === "trader",
            p_to_user_id: selected.user_id,
            p_amount: transferAmt,
            p_reason: transferReason,
            p_idempotency_key: key,
            p_to_trader: destWallet === "trader",
          })
        : await supabase.rpc("trc_coin_request_high_value_transfer", {
            p_to_user_id: selected.user_id,
            p_amount: transferAmt,
            p_reason: transferReason,
            p_idempotency_key: key,
            p_as_trader: destWallet === "trader",
          });
      if (error) {
        setMsg(error.message);
        return;
      }
      const result = data as { queued?: boolean; status?: string; replayed?: boolean };
      setTransferKey(null);
      setMsg(
        result?.queued
          ? result?.replayed
            ? "Existing high-value request returned (idempotent replay)."
            : "Queued for owner approval (high-value threshold)."
          : `Transfer posted to ${destWallet} wallet.`
      );
      router.refresh();
    } catch {
      setMsg("Network error submitting treasury transfer.");
    } finally {
      setBusy(false);
    }
  }

  async function mintToSelected() {
    if (!canMintTrcCoin(isOwner)) {
      setMsg("Only platform-owner admins can mint TRC Coin.");
      return;
    }
    const mintRecipient = adminWallets.find((admin) => admin.id === mintAdminId);
    if (!mintRecipient) {
      setMsg("Select one of the two admin wallets as the mint destination.");
      return;
    }
    const amount = Number(mintAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setMsg("Enter a positive TRC Coin mint amount.");
      return;
    }
    const decimalPart = mintAmount.trim().split(/[eE]/)[0].split('.')[1] ?? '';
    if (decimalPart.length > 4) {
      setMsg("Mint amounts can have at most four decimal places.");
      return;
    }
    const reason = mintReason.trim();
    if (reason.length < 4 || reason.length > 250) {
      setMsg("Enter a mint reason between 4 and 250 characters.");
      return;
    }
    const confirmed = window.confirm(
      "Mint " + formatTrcCoin(mintAmount) + " NEW TRC Coin supply to admin @" + mintRecipient.username + " in the " + mintWallet + " wallet? This is new issuance, not a purchase or treasury transfer."
    );
    if (!confirmed || busy) return;

    setBusy(true);
    const supabase = createClient();
    const key =
      mintKey ||
      "admin-mint:" + mintAdminId + ":" + mintAmount.trim() + ":" + mintWallet + ":" + makeNonce();
    setMintKey(key);
    try {
      const { data, error } = await supabase.rpc("trc_coin_admin_mint", {
        p_to_user_id: mintAdminId,
        p_amount: mintAmount.trim(),
        p_reason: reason,
        p_idempotency_key: key,
        p_as_trader: mintWallet === "trader",
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      const result = data as { minted_amount?: number | string; replayed?: boolean };
      setMintKey(null);
      setMintAmount("");
      setMintReason("");
      setMsg(
        result?.replayed
          ? "Existing admin mint returned (idempotent replay); no additional coins were issued."
          : formatTrcCoin(String(result?.minted_amount ?? mintAmount)) + " new TRC Coin minted to admin @" + mintRecipient.username + " (" + mintWallet + " wallet)."
      );
      router.refresh();
    } catch {
      setMsg("Network error minting TRC Coin. Retry safely; the same request key will prevent a duplicate mint.");
    } finally {
      setBusy(false);
    }
  }
  async function decidePending(id: string, decision: "approve" | "reject") {
    if (busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_coin_decide_high_value_transfer", {
        p_id: id,
        p_decision: decision,
        p_note: decision === "reject" ? "Rejected by owner" : "Approved",
      });
      setMsg(error ? error.message : `Pending transfer ${decision}d.`);
      if (!error) router.refresh();
    } catch {
      setMsg("Network error deciding pending transfer.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings() {
    if (busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_coin_update_finance_settings", {
        p_patch: {
          wholesale_sell_rate_ngn: sellRate,
          wholesale_buyback_rate_ngn: buybackRate || null,
          payment_mode: paymentMode,
        },
      });
      setMsg(error ? error.message : "Finance settings updated.");
      if (!error) router.refresh();
    } catch {
      setMsg("Network error saving finance settings.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewTrader(id: string, decision: string) {
    if (busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_trader_review_application", {
        p_profile_id: id,
        p_decision: decision,
        p_reason: decision === "reject" ? "Rejected by owner" : null,
      });
      setMsg(error ? error.message : `Trader ${decision}d.`);
      if (!error) router.refresh();
    } catch {
      setMsg("Network error reviewing trader.");
    } finally {
      setBusy(false);
    }
  }

  async function fundPromotionalAllocation() {
    if (!promoTopUpAmt.trim()) {
      setMsg("Enter promotional allocation amount.");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_coin_fund_promotional_allocation", {
        p_amount: promoTopUpAmt.trim(),
        p_idempotency_key: promoTopUpKey,
        p_note: promoTopUpNote.trim() || "Owner promotional pool top-up",
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setPromoTopUpAmt("");
      setPromoTopUpKey(`promo-topup-${makeNonce()}`);
      setMsg("Promotional allocation funded.");
      router.refresh();
    } catch {
      setMsg("Network error funding promotional allocation.");
    } finally {
      setBusy(false);
    }
  }

  async function grantTreasuryPermission() {
    if (!permGrantee.trim()) {
      setMsg("Select a member or enter grantee user UUID.");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_coin_grant_treasury_permission", {
        p_grantee: permGrantee.trim(),
        p_can_transfer: permTransfer,
        p_can_view_treasury: permViewTreasury,
        p_can_view_history: permViewHistory,
        p_max_transaction_amount: permMaxTx.trim() ? Number(permMaxTx) : null,
        p_daily_transfer_limit: permDailyLimit.trim() ? Number(permDailyLimit) : null,
        p_approval_threshold: permApprovalThreshold.trim() ? Number(permApprovalThreshold) : null,
        p_expires_at: null,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setPermGrantee("");
      setPermHits([]);
      setPermSearchQ("");
      setMsg("Treasury permission granted/updated.");
      router.refresh();
    } catch {
      setMsg("Network error granting treasury permission.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeTreasuryPermission(granteeUserId: string) {
    if (busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_coin_revoke_treasury_permission", {
        p_grantee: granteeUserId,
      });
      setMsg(error ? error.message : "Treasury permission revoked.");
      if (!error) router.refresh();
    } catch {
      setMsg("Network error revoking treasury permission.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmBuyback(orderId: string) {
    const ref = (buybackRefs[orderId] || "").trim();
    if (!ref) {
      setMsg("Enter bank payment reference before confirming buyback.");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_coin_confirm_buyback_payment", {
        p_order_id: orderId,
        p_bank_payment_ref: ref,
      });
      setMsg(error ? error.message : "Buyback settled.");
      if (!error) router.refresh();
    } catch {
      setMsg("Network error confirming buyback.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelBuyback(orderId: string) {
    if (busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_coin_cancel_buyback_order", {
        p_order_id: orderId,
        p_reason: "Cancelled from treasury desk",
      });
      setMsg(error ? error.message : "Buyback cancelled and escrow returned.");
      if (!error) router.refresh();
    } catch {
      setMsg("Network error cancelling buyback.");
    } finally {
      setBusy(false);
    }
  }

  async function approveManualWholesale(orderId: string) {
    const ref = (manualConfirmRefs[orderId] || "").trim();
    if (!ref) {
      setMsg("Enter bank confirmation reference before approving manual purchase.");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_coin_approve_manual_purchase", {
        p_order_id: orderId,
        p_bank_confirmation_ref: ref,
      });
      setMsg(error ? error.message : "Manual wholesale order settled.");
      if (!error) router.refresh();
    } catch {
      setMsg("Network error approving manual wholesale order.");
    } finally {
      setBusy(false);
    }
  }

  async function viewWholesaleReceipt(orderId: string) {
    if (viewingEvidenceId) return;
    setViewingEvidenceId(orderId);
    try {
      const res = await fetch("/api/finance/wholesale/evidence-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        setMsg(json.error || "Could not open wholesale receipt.");
        return;
      }
      setSignedEvidenceUrls((prev) => ({ ...prev, [orderId]: json.url! }));
      window.open(json.url, "_blank", "noopener,noreferrer");
    } catch {
      setMsg("Network error opening wholesale receipt.");
    } finally {
      setViewingEvidenceId(null);
    }
  }

  async function recoverStaleWholesale() {
    if (recoveringWholesale) return;
    setRecoveringWholesale(true);
    try {
      const res = await fetch("/api/finance/wholesale/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxAgeHours: 24 }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        recovered?: number;
        released?: number;
        error?: string;
      };
      if (!res.ok) {
        setMsg(json.error || "Could not recover stale wholesale orders.");
        return;
      }
      const count = json.recovered ?? json.released ?? 0;
      setMsg(`Stale wholesale recovery complete (${count} order(s) checked/released).`);
      router.refresh();
    } catch {
      setMsg("Network error recovering stale wholesale orders.");
    } finally {
      setRecoveringWholesale(false);
    }
  }

  const inventoryPrimary = isOwner && !canTransfer;
  const canMint = canMintTrcCoin(isOwner);
  const supply = reconciliation ? presentSupply(reconciliation) : null;
  const inventoryFields = opening ? (
    <p className="trc-row text-sm text-zinc-300">
      Established: {formatTrcCoin(opening.quantity)} on {opening.created_at}
    </p>
  ) : (
    <div className="flex flex-wrap gap-2">
      <input
        className="trc-field max-w-xs font-mono"
        placeholder="Owner-approved quantity"
        value={qty}
        onChange={(e) => setQty(e.target.value)}
      />
      <input
        className="trc-field max-w-xs"
        placeholder="Approval note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button
        type="button"
        className={
          inventoryPrimary ? "trc-gold-btn rounded-xl px-4 text-sm" : "trc-btn-quiet"
        }
        onClick={() => void approveOpening()}
      >
        Approve opening stock
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Treasury desk"
        description="Ledger-backed inventory only. No sample balances."
      />

      {msg ? <StatusBanner tone={feedbackTone(msg)} message={msg} /> : null}

      {canTransfer && (
        <section className="trc-sheet trc-texture-vault rounded-2xl p-6 sm:p-8 space-y-4">
          <div>
            <p className="trc-eyebrow">Movement</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Treasury transfer</h2>
            <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
              Search by username or display name. Confirm wallet type before submit.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              className="trc-field max-w-sm"
              placeholder="Search username / display name"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
            />
            <button
              type="button"
              className="trc-btn-quiet"
              onClick={() => void searchRecipients()}
            >
              Search
            </button>
          </div>
          {hits.length > 0 && (
            <ul className="trc-hairline-list">
              {hits.map((h) => (
                <li key={h.user_id} className="trc-hairline-item flex items-center justify-between gap-2 px-1">
                  <div>
                    <p className="text-sm font-semibold text-[var(--trc-ink)]">
                      {h.display_name} (@{h.username})
                    </p>
                    <p className="text-xs text-[var(--trc-ink-muted)]">
                      {h.destination_type}
                      {h.is_approved_trader ? " · approved trader" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="trc-btn-quiet"
                    onClick={() => {
                      setSelected(h);
                      setDestWallet(h.is_approved_trader ? "trader" : "member");
                      setTransferKey(null);
                      setMintKey(null);
                    }}
                  >
                    Select
                  </button>
                </li>
              ))}
            </ul>
          )}
          {isOwner && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--trc-ink-muted)]">
              <span>Transfer from your admin wallet:</span>
              <select className="trc-field max-w-xs" value={adminSourceWallet} onChange={(e) => { setAdminSourceWallet(e.target.value as "member" | "trader"); setTransferKey(null); }}>
                <option value="member">Member wallet · giveaways / general transfers</option>
                <option value="trader">Trader wallet · buying / selling / trader funding</option>
              </select>
            </div>
          )}
          {selected && (
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4 space-y-3">
              <p className="text-sm font-semibold text-[var(--trc-ink)]">
                To: {selected.display_name} (@{selected.username})
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  className="trc-field max-w-xs"
                  value={destWallet}
                  onChange={(e) => {
                    setDestWallet(e.target.value as "member" | "trader");
                    setTransferKey(null);
                    setMintKey(null);
                  }}
                >
                  <option value="member">Member wallet</option>
                  <option value="trader" disabled={!selected.is_approved_trader}>
                    Approved trader wallet
                  </option>
                </select>
                <input
                  className="trc-field max-w-[10rem] font-mono"
                  placeholder="Amount"
                  value={transferAmt}
                  onChange={(e) => {
                    setTransferAmt(e.target.value);
                    setTransferKey(null);
                  }}
                />
                <input
                  className="trc-field max-w-xs"
                  placeholder="Reason"
                  value={transferReason}
                  onChange={(e) => {
                    setTransferReason(e.target.value);
                    setTransferKey(null);
                  }}
                />
                <button
                  type="button"
                  className="trc-btn-primary rounded-xl px-4 text-sm"
                  onClick={() => void transfer()}
                >
                  Confirm transfer to {destWallet}
                </button>
              </div>

            </div>
          {canMint && (
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-4 space-y-3">
              <div>
                <p className="trc-eyebrow">Admin issuance · New supply</p>
                <h3 className="mt-1 font-display text-base font-bold text-[var(--trc-ink)]">Mint into an admin wallet</h3>
                <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
                  New TRC Coin supply can only be minted into either of the two admin wallets. Use the member wallet for giveaways and general transfers, or the trader wallet for buying, selling and trader funding. Every mint is recorded in the ledger and audit trail.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select className="trc-field max-w-xs" value={mintAdminId} onChange={(e) => { setMintAdminId(e.target.value); setMintKey(null); }}>
                  {adminWallets.map((admin) => <option key={admin.id} value={admin.id}>@{admin.username}</option>)}
                </select>
                <select className="trc-field max-w-xs" value={mintWallet} onChange={(e) => { setMintWallet(e.target.value as "member" | "trader"); setMintKey(null); }}>
                  <option value="member">Admin member wallet · giveaways / transfers</option>
                  <option value="trader">Admin trader wallet · buying / selling</option>
                </select>
                <input className="trc-field max-w-[10rem] font-mono" type="number" inputMode="decimal" min="0.0001" step="0.0001" placeholder="Mint amount" value={mintAmount} onChange={(e) => { setMintAmount(e.target.value); setMintKey(null); }} />
                <input className="trc-field min-w-[14rem] flex-1" maxLength={250} placeholder="Required reason for issuance" value={mintReason} onChange={(e) => { setMintReason(e.target.value); setMintKey(null); }} />
                <button type="button" disabled={busy || !mintAmount.trim() || mintReason.trim().length < 4 || !mintAdminId} className="trc-gold-btn rounded-xl px-4 text-sm disabled:opacity-50" onClick={() => void mintToSelected()}>Mint new TRC Coin</button>
              </div>
            </div>
          )}
          )}
        </section>
      )}

      {isOwner && inventoryPrimary ? (
        <section className="trc-sheet trc-texture-vault rounded-2xl p-6 sm:p-8 space-y-4">
          <div>
            <p className="trc-eyebrow">Inventory</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Opening inventory</h2>
          </div>
          {inventoryFields}
        </section>
      ) : null}

      {(isOwner || canViewHistory) && (
        <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <p className="trc-eyebrow">Supply</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Ledger reconciliation</h2>
          </div>
          {supply ? (
            <>
              {supply.called.length > 0 ? (
                <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
                  {supply.called.map(([key, value]) => (
                    <div key={key}>
                      <p className="trc-eyebrow">{figureLabel(key)}</p>
                      <div className="mt-1 font-display text-4xl font-bold tracking-tight text-[var(--trc-blue)] sm:text-5xl tabular-nums">
                        {formatTrcCoin(String(value))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {supply.rows.length > 0 ? (
                <ul className="trc-hairline-list">
                  {supply.rows.map(([k, v]) => (
                    <li key={k} className="trc-hairline-item flex items-baseline justify-between gap-3 px-1">
                      <p className="trc-eyebrow">{figureLabel(k)}</p>
                      <p className="font-mono text-sm text-[var(--trc-ink)] tabular-nums">
                        {typeof v === "boolean" ? String(v) : formatTrcCoin(String(v))}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <StatusBanner
              tone="error"
              title="Ledger unavailable"
              message="Reconciliation did not return supply figures."
            />
          )}
        </section>
      )}

      {isOwner && !inventoryPrimary ? (
        <details className="trc-sheet rounded-2xl p-5 sm:p-6">
          <summary className="cursor-pointer">
            <span className="trc-eyebrow">Inventory</span>
            <span className="mt-1 block font-display text-lg font-bold text-[var(--trc-ink)]">
              Opening inventory
            </span>
          </summary>
          <div className="mt-4">{inventoryFields}</div>
        </details>
      ) : null}

      {isOwner && (
        <details className="trc-sheet rounded-2xl p-5 sm:p-6">
          <summary className="cursor-pointer">
            <span className="trc-eyebrow">Pricing</span>
            <span className="mt-1 block font-display text-lg font-bold text-[var(--trc-ink)]">
              Wholesale rates and payment mode
            </span>
          </summary>
          <div className="mt-4 flex flex-wrap gap-2">
            <input
              className="trc-field max-w-xs font-mono"
              value={sellRate}
              onChange={(e) => setSellRate(e.target.value)}
              placeholder="Sell rate NGN"
            />
            <input
              className="trc-field max-w-xs font-mono"
              value={buybackRate}
              onChange={(e) => setBuybackRate(e.target.value)}
              placeholder="Buyback rate NGN"
            />
            <select
              className="trc-field max-w-xs"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as typeof paymentMode)}
            >
              <option value="paused">Paused</option>
              <option value="automatic">Automatic gateways</option>
              <option value="manual">Manual trader payment</option>
            </select>
            <button type="button" className="trc-btn-quiet" onClick={() => void saveSettings()}>
              Save
            </button>
          </div>
        </details>
      )}

      {isOwner && pendingApprovals.length > 0 && (
        <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <p className="trc-eyebrow">Queue</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
              High-value pending approvals
            </h2>
          </div>
          <ul className="trc-hairline-list">
            {pendingApprovals.map((p) => (
              <li key={p.id} className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <p className="font-mono text-sm font-semibold text-[var(--trc-ink)]">
                    {formatTrcCoin(p.amount)} → {p.to_user_id.slice(0, 8)}…
                  </p>
                  <p className="text-xs text-[var(--trc-ink-muted)]">
                    requester {p.requested_by ? `${p.requested_by.slice(0, 8)}…` : "unknown"} ·{" "}
                    {p.reason} · {p.as_trader ? "trader wallet" : "member wallet"} · {p.status}
                  </p>
                </div>
                {p.status === "pending" && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="trc-btn-quiet"
                      onClick={() => void decidePending(p.id, "approve")}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="trc-btn-quiet"
                      onClick={() => void decidePending(p.id, "reject")}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isOwner && (
        <details className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <summary className="cursor-pointer">
            <span className="trc-eyebrow">KYC</span>
            <span className="mt-1 block font-display text-lg font-bold text-[var(--trc-ink)]">
              Trader applications
            </span>
          </summary>
          <p className="mt-3 text-sm text-[var(--trc-ink-muted)]">
            Full KYC desk:{" "}
            <a className="text-[var(--trc-blue)] hover:underline" href="/admin/traders">
              /admin/traders
            </a>
          </p>
          {traders.length === 0 ? (
            <EmptyState
              variant="inline"
              title="No trader applications in this view"
              description="KYC submissions appear here for review."
            />
          ) : (
            <ul className="trc-hairline-list">
              {traders.map((t) => (
                <li key={t.id} className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-1">
                  <div>
                    <p className="font-semibold text-[var(--trc-ink)]">
                      {t.legal_name} (@{t.username})
                    </p>
                    <p className="text-xs text-[var(--trc-ink-muted)]">
                      {t.nationality} · {t.country_of_operation} · {t.status}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="trc-btn-quiet"
                      onClick={() => void reviewTrader(t.id, "approve")}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="trc-btn-quiet"
                      onClick={() => void reviewTrader(t.id, "reject")}
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      className="trc-btn-quiet"
                      onClick={() => void reviewTrader(t.id, "suspend")}
                    >
                      Suspend
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
      )}

      {isOwner && (
        <details className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <summary className="cursor-pointer">
            <span className="trc-eyebrow">Promotional Pool</span>
            <span className="mt-1 block font-display text-lg font-bold text-[var(--trc-ink)]">
              Fund promotional allocation
            </span>
          </summary>
          <p className="mt-2 text-xs text-[var(--trc-ink-muted)]">
            Moves TRC Coin from treasury into platform:trc_coin:promotional_allocation for daily 5 TRC claims and promotional campaigns.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              className="trc-field max-w-[10rem] font-mono"
              placeholder="Amount"
              value={promoTopUpAmt}
              onChange={(e) => setPromoTopUpAmt(e.target.value)}
            />
            <input
              className="trc-field max-w-xs"
              placeholder="Allocation note"
              value={promoTopUpNote}
              onChange={(e) => setPromoTopUpNote(e.target.value)}
            />
            <button
              type="button"
              disabled={busy}
              className="trc-gold-btn rounded-xl px-4 text-sm disabled:opacity-50"
              onClick={() => void fundPromotionalAllocation()}
            >
              Fund promo pool
            </button>
          </div>
        </details>
      )}

      {isOwner && (
        <details className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <summary className="cursor-pointer">
            <span className="trc-eyebrow">Delegation</span>
            <span className="mt-1 block font-display text-lg font-bold text-[var(--trc-ink)]">
              Treasury permissions manager
            </span>
          </summary>
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                className="trc-field max-w-xs text-xs"
                placeholder="Search staff by @username..."
                value={permSearchQ}
                onChange={(e) => setPermSearchQ(e.target.value)}
              />
              <button
                type="button"
                className="trc-btn-quiet text-xs"
                onClick={() => void searchPermGrantees()}
              >
                Find member
              </button>
            </div>
            {permHits.length > 0 && (
              <ul className="trc-hairline-list">
                {permHits.map((h) => (
                  <li key={h.user_id} className="trc-hairline-item flex items-center justify-between gap-2 px-1 text-xs">
                    <span className="text-[var(--trc-ink)]">
                      {h.display_name} (@{h.username}) · <span className="text-[var(--trc-ink-muted)]">{h.role}</span>
                    </span>
                    <button
                      type="button"
                      className="trc-btn-quiet !min-h-0 !px-2.5 !py-1 text-xs"
                      onClick={() => {
                        setPermGrantee(h.user_id);
                        setPermHits([]);
                      }}
                    >
                      Use ID
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <input
                className="trc-field max-w-xs font-mono text-xs"
                placeholder="Grantee user UUID"
                value={permGrantee}
                onChange={(e) => setPermGrantee(e.target.value)}
              />
              <input
                className="trc-field max-w-[9rem] font-mono text-xs"
                placeholder="Max tx"
                value={permMaxTx}
                onChange={(e) => setPermMaxTx(e.target.value)}
              />
              <input
                className="trc-field max-w-[9rem] font-mono text-xs"
                placeholder="Daily limit"
                value={permDailyLimit}
                onChange={(e) => setPermDailyLimit(e.target.value)}
              />
              <input
                className="trc-field max-w-[9rem] font-mono text-xs"
                placeholder="Approval threshold"
                value={permApprovalThreshold}
                onChange={(e) => setPermApprovalThreshold(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--trc-ink-soft)]">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={permTransfer}
                  onChange={(e) => setPermTransfer(e.target.checked)}
                />
                Transfer
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={permViewTreasury}
                  onChange={(e) => setPermViewTreasury(e.target.checked)}
                />
                View treasury
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={permViewHistory}
                  onChange={(e) => setPermViewHistory(e.target.checked)}
                />
                View history
              </label>
              <button
                type="button"
                disabled={busy}
                className="trc-btn-quiet text-xs disabled:opacity-50"
                onClick={() => void grantTreasuryPermission()}
              >
                Grant / Update permission
              </button>
            </div>
            {treasuryPermissions.length > 0 ? (
              <ul className="space-y-2 pt-2">
                {treasuryPermissions.map((p) => (
                  <li key={p.id} className="trc-row flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono text-[var(--trc-ink)]">{p.grantee_user_id}</span>
                      <span className="ml-2 text-[var(--trc-ink-muted)]">
                        {p.active && !p.revoked_at ? "active" : "revoked"} · transfer={String(p.can_transfer)}
                        {p.max_transaction_amount != null ? ` · max ${p.max_transaction_amount}` : ""}
                      </span>
                    </div>
                    {p.active && !p.revoked_at ? (
                      <button
                        type="button"
                        disabled={busy}
                        className="trc-btn-quiet text-xs disabled:opacity-50"
                        onClick={() => void revokeTreasuryPermission(p.grantee_user_id)}
                      >
                        Revoke
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </details>
      )}

      {(isOwner || canTransfer) && (
        <details className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <summary className="cursor-pointer">
            <span className="trc-eyebrow">Buybacks</span>
            <span className="mt-1 block font-display text-lg font-bold text-[var(--trc-ink)]">
              Trader buyback desk ({buybackOrders.length})
            </span>
          </summary>
          {buybackOrders.length === 0 ? (
            <EmptyState
              title="No buyback orders"
              description="Trader buyback requests will list here when opened."
            />
          ) : (
            <ul className="mt-3 space-y-2">
              {buybackOrders.map((b) => {
                const canConfirm = ["reserved", "awaiting_bank_payment", "paid"].includes(b.status);
                const canCancel = ["reserved", "awaiting_bank_payment"].includes(b.status);
                return (
                  <li key={b.id} className="trc-row space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[var(--trc-ink)]">
                        {formatTrcCoin(b.coin_qty)} · {formatNgn(b.fiat_amount)}
                      </span>
                      <span className="trc-eyebrow">{b.status}</span>
                    </div>
                    <p className="text-[var(--trc-ink-muted)]">
                      Trader {b.trader_user_id.slice(0, 8)}… · ref {b.bank_payment_ref || "pending"}
                    </p>
                    {(canConfirm || canCancel) && (
                      <div className="flex flex-wrap gap-2">
                        {canConfirm ? (
                          <>
                            <input
                              className="trc-field max-w-xs text-xs"
                              placeholder="Bank payment reference"
                              value={buybackRefs[b.id] ?? ""}
                              onChange={(e) =>
                                setBuybackRefs((prev) => ({ ...prev, [b.id]: e.target.value }))
                              }
                            />
                            <button
                              type="button"
                              disabled={busy}
                              className="trc-gold-btn rounded-xl px-3 py-1.5 text-xs disabled:opacity-50"
                              onClick={() => void confirmBuyback(b.id)}
                            >
                              Confirm payment
                            </button>
                          </>
                        ) : null}
                        {canCancel ? (
                          <button
                            type="button"
                            disabled={busy}
                            className="trc-btn-quiet text-xs disabled:opacity-50"
                            onClick={() => void cancelBuyback(b.id)}
                          >
                            Cancel &amp; refund escrow
                          </button>
                        ) : null}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </details>
      )}

      {isOwner && (
        <details className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <summary className="cursor-pointer">
            <span className="trc-eyebrow">Manual Wholesale</span>
            <span className="mt-1 block font-display text-lg font-bold text-[var(--trc-ink)]">
              Manual purchase review ({manualPurchaseOrders.length})
            </span>
          </summary>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--trc-ink-muted)]">
              Verify uploaded payment proof before settling manual wholesale orders, or release stale reservations older than 24h.
            </p>
            <button
              type="button"
              disabled={recoveringWholesale}
              onClick={() => void recoverStaleWholesale()}
              className="trc-btn-quiet text-xs disabled:opacity-50"
            >
              {recoveringWholesale ? "Recovering..." : "Recover stale wholesale"}
            </button>
          </div>
          {manualPurchaseOrders.length === 0 ? (
            <EmptyState
              title="No manual wholesale orders"
              description="Manual purchase orders awaiting confirmation appear here."
            />
          ) : (
            <ul className="mt-3 space-y-2">
              {manualPurchaseOrders.map((po) => (
                <li key={po.id} className="trc-row space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[var(--trc-blue)]">{po.internal_reference}</span>
                    <span className="trc-eyebrow">{po.status}</span>
                  </div>
                  <p className="text-[var(--trc-ink)]">
                    {formatTrcCoin(po.coin_qty)} · {formatNgn(po.fiat_amount)}
                    {po.transfer_reference ? ` · transfer ${po.transfer_reference}` : ""}
                  </p>
                  {po.evidence_path && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={viewingEvidenceId === po.id}
                        onClick={() => void viewWholesaleReceipt(po.id)}
                        className="trc-btn-quiet !min-h-0 px-2.5 py-1 text-xs disabled:opacity-50"
                      >
                        {viewingEvidenceId === po.id ? "Opening receipt..." : "View Receipt"}
                      </button>
                      {signedEvidenceUrls[po.id] && (
                        <a
                          href={signedEvidenceUrls[po.id]}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-[var(--trc-blue)] hover:underline"
                        >
                          Open signed receipt link
                        </a>
                      )}
                    </div>
                  )}
                  {po.status === "manual_review" ? (
                    <div className="flex flex-wrap gap-2">
                      <input
                        className="trc-field max-w-xs text-xs"
                        placeholder="Bank confirmation reference"
                        value={manualConfirmRefs[po.id] ?? ""}
                        onChange={(e) =>
                          setManualConfirmRefs((prev) => ({ ...prev, [po.id]: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        disabled={busy}
                        className="trc-gold-btn rounded-xl px-3 py-1.5 text-xs disabled:opacity-50"
                        onClick={() => void approveManualWholesale(po.id)}
                      >
                        Approve &amp; settle
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
    </div>
  );
}
