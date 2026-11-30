"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldAlert,
  Banknote,
  CheckCircle2,
  Clock,
  Settings2,
  ExternalLink,
  Save,
  XCircle,
  Search,
  Copy,
  Check,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import type {
  CashoutSettings,
  CashoutStatus,
  CoinCashoutRequest,
} from "@/types/database";

const FILTERS: { key: "all" | CashoutStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "pending_transfer", label: "Awaiting Coins" },
  { key: "verifying", label: "Verifying" },
  { key: "processing_payout", label: "Paying Out" },
  { key: "paid", label: "Paid" },
  { key: "declined", label: "Declined" },
];

const SYM: Record<string, string> = { NGN: "₦", USD: "$", GBP: "£" };

export function CashoutDeskAdminClient({
  settings,
  requests: initial,
}: {
  settings: CashoutSettings;
  requests: CoinCashoutRequest[];
}) {
  const router = useRouter();
  const [requests, setRequests] = useState(initial);
  const [filter, setFilter] = useState<"all" | CashoutStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [receipts, setReceipts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});

  const [open, setOpen] = useState(settings.is_desk_open);
  const [ngn, setNgn] = useState(String(settings.rate_ngn_per_1000_coins));
  const [usd, setUsd] = useState(String(settings.rate_usd_per_1000_coins));
  const [gbp, setGbp] = useState(String(settings.rate_gbp_per_1000_coins));
  const [fee, setFee] = useState(String(settings.service_fee_percent));
  const [minC, setMinC] = useState(String(settings.min_coins));
  const [maxC, setMaxC] = useState(String(settings.max_coins));
  const [handle, setHandle] = useState(settings.official_receiving_handle);
  const [instr, setInstr] = useState(settings.transfer_instructions);
  const [sla, setSla] = useState(settings.payout_sla_text);

  const pendingValueNgn = requests
    .filter((r) => ["pending_transfer", "verifying", "processing_payout"].includes(r.status) && r.payout_currency === "NGN")
    .reduce((s, r) => s + Number(r.net_payout_amount), 0);
  const paidCount = requests.filter((r) => r.status === "paid").length;
  const needsAction = requests.filter((r) => ["verifying", "processing_payout"].includes(r.status)).length;
  const coinsInFlight = requests
    .filter((r) => ["pending_transfer", "verifying", "processing_payout"].includes(r.status))
    .reduce((s, r) => s + r.coins_amount, 0);

  const shown = (
    filter === "all" ? requests : requests.filter((r) => r.status === filter)
  ).filter((r) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      r.reference_code.toLowerCase().includes(q) ||
      (r.requester?.username || "").toLowerCase().includes(q) ||
      r.sender_tiktok_handle.toLowerCase().includes(q) ||
      r.payout_account_number.toLowerCase().includes(q) ||
      r.payout_account_name.toLowerCase().includes(q)
    );
  });

  async function setStatus(r: CoinCashoutRequest, status: CashoutStatus) {
    const supabase = createClient();
    const receipt = receipts[r.id]?.trim();
    if (status === "paid" && !receipt) {
      setToast("Enter the payout receipt / transfer reference before marking Paid.");
      return;
    }
    const { data: me } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from("coin_cashout_requests")
      .update({
        status,
        admin_note: notes[r.id]?.trim() || r.admin_note,
        payout_receipt_ref: status === "paid" ? receipt : r.payout_receipt_ref,
        reviewed_by: me.user?.id ?? null,
      })
      .eq("id", r.id)
      .select("*")
      .single();
    if (error) {
      setToast(error.message);
      return;
    }
    setRequests((prev) => prev.map((x) => (x.id === r.id ? { ...x, ...(data as CoinCashoutRequest) } : x)));
    setToast(`${r.reference_code} → ${status.replace("_", " ")}`);
    router.refresh();
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { error } = await supabase
      .from("cashout_settings")
      .update({
        is_desk_open: open,
        rate_ngn_per_1000_coins: parseFloat(ngn) || 0,
        rate_usd_per_1000_coins: parseFloat(usd) || 0,
        rate_gbp_per_1000_coins: parseFloat(gbp) || 0,
        service_fee_percent: Math.min(25, Math.max(0, parseFloat(fee) || 0)),
        min_coins: parseInt(minC, 10) || 100,
        max_coins: parseInt(maxC, 10) || 1000000,
        official_receiving_handle: handle.trim(),
        transfer_instructions: instr.trim(),
        payout_sla_text: sla.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", "trc");
    setToast(error ? error.message : "Cash Desk settings & live rates updated.");
    if (!error) router.refresh();
  }

  const kpis = [
    { label: "Needs Action", value: String(needsAction), icon: Clock, tone: "text-amber-300" },
    { label: "Coins In Flight", value: coinsInFlight.toLocaleString(), icon: Banknote, tone: "text-sky-300" },
    { label: "Open Payout Liability (NGN)", value: `₦${pendingValueNgn.toLocaleString()}`, icon: ShieldAlert, tone: "text-rose-300" },
    { label: "Completed Payouts", value: String(paidCount), icon: CheckCircle2, tone: "text-emerald-300" },
  ];

  return (
    <div className="space-y-6">
      <AdminSubNav />
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-rose-300">
          <ShieldAlert className="h-3.5 w-3.5" /> Staff Only · Coin Cash Desk
        </div>
        <h1 className="mt-1 text-2xl sm:text-3xl font-black text-white">Coin-to-Cash Operations Desk</h1>
        <p className="mt-1 text-xs text-zinc-400">
          Verify received coins, process bank payouts, and control live rates. Bank details are visible to Mumcy Imisi &amp; Chief Moderators only.
        </p>
      </section>

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-200">
          {toast}
        </div>
      )}

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="trc-card rounded-2xl p-4">
              <Icon className={`h-4 w-4 ${k.tone}`} />
              <div className="mt-2 text-lg font-black text-white tabular-nums">{k.value}</div>
              <div className="text-[11px] text-zinc-400">{k.label}</div>
            </div>
          );
        })}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Queue */}
        <section className="xl:col-span-8 space-y-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by TRC-CASH code, @username, TikTok handle, or account number..."
              className="w-full rounded-xl border border-white/15 bg-black/50 pl-10 pr-4 py-2 text-xs text-white"
            />
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border cursor-pointer ${
                  filter === f.key
                    ? "bg-amber-400 text-black border-amber-400"
                    : "border-white/15 bg-white/5 text-zinc-300 hover:border-amber-400/40"
                }`}
              >
                {f.label}
                {f.key !== "all" && (
                  <span className="ml-1 opacity-70">
                    ({requests.filter((r) => r.status === f.key).length})
                  </span>
                )}
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <div className="trc-card rounded-2xl p-8 text-center text-xs text-zinc-400">
              No requests in this view.
            </div>
          ) : (
            shown.map((r) => (
              <div key={r.id} className="trc-card rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-sm font-black text-amber-300">{r.reference_code}</div>
                    <div className="text-[11px] text-zinc-400">
                      @{r.requester?.username} · {new Date(r.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-black text-white">
                      {SYM[r.payout_currency]}{Number(r.net_payout_amount).toLocaleString()}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {r.coins_amount.toLocaleString()} coins · fee {SYM[r.payout_currency]}{Number(r.fee_amount).toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-black/40 border border-white/10 p-3">
                    <div className="text-[10px] uppercase font-bold text-zinc-500">Bank Details</div>
                    <div className="mt-0.5 font-bold text-white">{r.payout_bank_name}</div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="font-mono font-bold text-amber-200">{r.payout_account_number}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(r.payout_account_number).catch(() => {});
                          setCopiedId(r.id);
                          setTimeout(() => setCopiedId(null), 1800);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-zinc-200 hover:text-amber-200 cursor-pointer"
                      >
                        {copiedId === r.id ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        {copiedId === r.id ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <div className="text-zinc-300 mt-0.5">{r.payout_account_name}</div>
                  </div>
                  <div className="rounded-xl bg-black/40 border border-white/10 p-3">
                    <div className="text-[10px] uppercase font-bold text-zinc-500">Coin Sender</div>
                    <div className="mt-0.5 font-bold text-white">{r.sender_tiktok_handle}</div>
                    <div className="text-zinc-400 capitalize">{r.source_type.replace("_", " ")}</div>
                    {r.proof_screenshot_url ? (
                      <a
                        href={r.proof_screenshot_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 hover:underline"
                      >
                        View proof <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <div className="mt-1 text-[11px] text-rose-300">No proof attached</div>
                    )}
                  </div>
                </div>
                {r.user_note && (
                  <p className="text-[11px] text-zinc-300 italic">&ldquo;{r.user_note}&rdquo;</p>
                )}

                {!["paid", "declined", "cancelled"].includes(r.status) && (
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        value={notes[r.id] ?? ""}
                        onChange={(e) => setNotes((p) => ({ ...p, [r.id]: e.target.value }))}
                        placeholder="Note shown to user (optional)"
                        className="rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white"
                      />
                      <input
                        value={receipts[r.id] ?? ""}
                        onChange={(e) => setReceipts((p) => ({ ...p, [r.id]: e.target.value }))}
                        placeholder="Payout receipt / transfer ref (for Paid)"
                        className="rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {r.status === "pending_transfer" && (
                        <button type="button" onClick={() => setStatus(r, "verifying")} className="rounded-lg bg-sky-500/20 border border-sky-400/40 px-3 py-1.5 text-[11px] font-bold text-sky-200 cursor-pointer">
                          Coins Received → Verifying
                        </button>
                      )}
                      {["pending_transfer", "verifying"].includes(r.status) && (
                        <button type="button" onClick={() => setStatus(r, "processing_payout")} className="rounded-lg bg-amber-400/20 border border-amber-400/40 px-3 py-1.5 text-[11px] font-bold text-amber-200 cursor-pointer">
                          Verified → Start Payout
                        </button>
                      )}
                      <button type="button" onClick={() => setStatus(r, "paid")} className="rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-3 py-1.5 text-[11px] font-bold text-emerald-200 cursor-pointer">
                        Mark Paid ✓
                      </button>
                      <button type="button" onClick={() => setStatus(r, "declined")} className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-400/35 px-3 py-1.5 text-[11px] font-bold text-rose-300 cursor-pointer">
                        <XCircle className="h-3 w-3" /> Decline
                      </button>
                    </div>
                  </div>
                )}

                {r.status === "paid" && r.payout_receipt_ref && (
                  <div className="text-[11px] font-semibold text-emerald-300">
                    Paid · receipt {r.payout_receipt_ref}
                  </div>
                )}
              </div>
            ))
          )}
        </section>

        {/* Settings */}
        <form onSubmit={saveSettings} className="xl:col-span-4 trc-card rounded-2xl p-5 space-y-3 xl:sticky xl:top-16">
          <div className="text-sm font-extrabold text-white flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-amber-300" /> Live Rates &amp; Desk Controls
          </div>

          <label className="flex items-center justify-between rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs font-bold text-white cursor-pointer">
            <span>Desk accepting requests</span>
            <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} className="accent-amber-400" />
          </label>

          <div className="grid grid-cols-3 gap-2">
            {[
              { l: "₦ / 1k coins", v: ngn, s: setNgn },
              { l: "$ / 1k coins", v: usd, s: setUsd },
              { l: "£ / 1k coins", v: gbp, s: setGbp },
            ].map((f) => (
              <div key={f.l}>
                <label className="block text-[10px] text-zinc-400 mb-1">{f.l}</label>
                <input type="number" step="0.01" min="0" value={f.v} onChange={(e) => f.s(e.target.value)} className="w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-xs text-white" />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">Fee %</label>
              <input type="number" step="0.1" min="0" max="25" value={fee} onChange={(e) => setFee(e.target.value)} className="w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-xs text-white" />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">Min coins</label>
              <input type="number" value={minC} onChange={(e) => setMinC(e.target.value)} className="w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-xs text-white" />
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">Max coins</label>
              <input type="number" value={maxC} onChange={(e) => setMaxC(e.target.value)} className="w-full rounded-lg border border-white/15 bg-black/50 px-2 py-1.5 text-xs text-white" />
            </div>
          </div>

          <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="Official receiving @handle" className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-xs text-white" />
          <input value={sla} onChange={(e) => setSla(e.target.value)} placeholder="Payout speed text" className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-xs text-white" />
          <textarea rows={3} value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="Transfer instructions shown to users" className="w-full rounded-lg border border-white/15 bg-black/50 p-3 text-xs text-white" />

          <button type="submit" className="w-full trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs cursor-pointer">
            <Save className="h-3.5 w-3.5" /> Save Rates &amp; Settings
          </button>
          <p className="text-[10px] text-zinc-500">
            New requests are priced server-side from these values, so users cannot tamper with amounts.
          </p>
        </form>
      </div>
    </div>
  );
}
