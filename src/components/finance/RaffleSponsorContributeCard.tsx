"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  canonicalPositiveCoin,
  resolveLedgerAttempt,
  type LedgerAttempt,
} from "@/lib/finance/ledger-attempt";
import { formatTrcCoin } from "@/lib/finance/money";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { feedbackTone } from "@/lib/ui/feedback-tone";

const WEEKDAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type RaffleDrawOption = {
  id: string;
  weekday: number;
  ticket_price: number | string;
  status: string;
  sales_close_at: string | null;
};

type SponsorOption = {
  id: string;
  company_name: string;
  slug: string;
  is_active: boolean;
};

/**
 * Sponsorship contribution card invoking `trc_raffle_sponsor_contribute`
 * with deterministic nonces to add verified company treasury or member/gifter prizes to draws.
 */
export function RaffleSponsorContributeCard({
  draws,
  sponsors,
}: {
  draws: RaffleDrawOption[];
  sponsors: SponsorOption[];
}) {
  const router = useRouter();
  const eligibleDraws = useMemo(
    () => draws.filter((d) => ["draft", "scheduled", "open"].includes(d.status)),
    [draws],
  );
  const [drawId, setDrawId] = useState(eligibleDraws[0]?.id ?? "");
  const [sourceKind, setSourceKind] = useState<"company" | "profile">(
    sponsors.length > 0 ? "company" : "profile",
  );
  const [sponsorId, setSponsorId] = useState(sponsors[0]?.id ?? "");
  const [sponsorProfileId, setSponsorProfileId] = useState("");
  const [amount, setAmount] = useState("");
  const [publicAnonymous, setPublicAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const attemptRef = useRef<LedgerAttempt | null>(null);

  // Sync controlled selects whenever draws or sponsors refresh from server
  useEffect(() => {
    if (eligibleDraws.length === 0) {
      if (drawId) setDrawId("");
      return;
    }
    if (!eligibleDraws.some((d) => d.id === drawId)) {
      setDrawId(eligibleDraws[0].id);
    }
  }, [drawId, eligibleDraws]);

  useEffect(() => {
    if (sponsors.length === 0) {
      if (sponsorId) setSponsorId("");
      return;
    }
    if (!sponsors.some((s) => s.id === sponsorId)) {
      setSponsorId(sponsors[0].id);
    }
  }, [sponsorId, sponsors]);

  // Auto-prefill signed-in gifter/member UUID for profile wallet contributions
  useEffect(() => {
    if (sponsorProfileId) return;
    let cancelled = false;
    const supabase = createClient();
    void supabase.auth.getUser().then(({ data }) => {
      if (!cancelled && data.user?.id) {
        setSponsorProfileId((prev) => prev || data.user!.id);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sponsorProfileId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const normalizedAmount = canonicalPositiveCoin(amount);
    if (!drawId) {
      setStatusMsg("Select an eligible draw.");
      return;
    }
    if (!normalizedAmount) {
      setStatusMsg("Enter a positive TRC Coin sponsorship amount.");
      return;
    }
    if (sourceKind === "company" && !sponsorId) {
      setStatusMsg("Select a company sponsor.");
      return;
    }
    if (sourceKind === "profile" && !sponsorProfileId.trim()) {
      setStatusMsg("Enter the sponsor's profile UUID.");
      return;
    }

    const intentId = `raffle-sponsor:${drawId}:${sourceKind}:${
      sourceKind === "company" ? sponsorId : sponsorProfileId.trim()
    }:${normalizedAmount}:${publicAnonymous ? "anon" : "pub"}`;
    const randomSuffix =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
    attemptRef.current = resolveLedgerAttempt(attemptRef.current, intentId, randomSuffix);
    const idempotencyKey = attemptRef.current.key;

    setBusy(true);
    setStatusMsg(null);
    const supabase = createClient();
    const payload: Record<string, unknown> = {
      raffle_draw_id: drawId,
      amount: normalizedAmount,
      public_anonymous: publicAnonymous,
      idempotency_key: idempotencyKey,
    };
    if (sourceKind === "company") {
      payload.sponsor_id = sponsorId;
    } else {
      payload.sponsor_profile_id = sponsorProfileId.trim();
    }

    try {
      const { data, error } = await supabase.rpc("trc_raffle_sponsor_contribute", {
        p_payload: payload,
      });

      if (error) {
        setStatusMsg(error.message);
        return;
      }

      attemptRef.current = null;
      const result = data as {
        reference?: string;
        amount?: number | string;
        funding_account?: string;
      } | null;
      setAmount("");
      setStatusMsg(
        `Posted ${formatTrcCoin(result?.amount ?? normalizedAmount)} TRC sponsorship (${result?.reference || idempotencyKey}).`,
      );
      router.refresh();
    } catch {
      setStatusMsg("Network error while posting raffle sponsorship.");
    } finally {
      setBusy(false);
    }
  }

  const hasCompanySponsors = sponsors.length > 0;

  return (
    <section
      id="raffle-sponsorship"
      className="trc-card scroll-mt-24 rounded-3xl p-5 sm:p-6 space-y-4"
    >
      <div>
        <p className="trc-eyebrow">Sponsorship Ledger</p>
        <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
          Post raffle draw sponsorship
        </h2>
        <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
          Debits an authorised company treasury or gifter/member sponsor wallet into the selected
          draw&apos;s verified prize pool.
        </p>
      </div>

      {statusMsg ? (
        <StatusBanner tone={feedbackTone(statusMsg)} message={statusMsg} />
      ) : null}

      {eligibleDraws.length === 0 ? (
        <EmptyState
          title="No eligible draws for sponsorship"
          description="Upcoming open or scheduled raffle draws will appear here once opened."
          actionLabel={hasCompanySponsors ? "Jump to draw desk" : undefined}
          actionHref={hasCompanySponsors ? "/admin/finance#raffle-draws" : undefined}
        />
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {!hasCompanySponsors && sourceKind === "company" ? (
            <div className="sm:col-span-2 lg:col-span-4">
              <StatusBanner
                tone="warning"
                title="No company sponsors available"
                message="Switch Sponsor source to Member / Gifter wallet to contribute from your own wallet."
              />
            </div>
          ) : null}
          <label className="space-y-1 text-xs text-[var(--trc-ink-soft)]">
            <span className="block font-semibold">Target draw</span>
            <select
              className="trc-field w-full"
              value={drawId}
              onChange={(e) => setDrawId(e.target.value)}
            >
              {eligibleDraws.map((d) => (
                <option key={d.id} value={d.id}>
                  {WEEKDAYS[d.weekday] || "Draw"} · {formatTrcCoin(d.ticket_price)} TRC · {d.status}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs text-[var(--trc-ink-soft)]">
            <span className="block font-semibold">Sponsor source</span>
            <select
              className="trc-field w-full"
              value={sourceKind}
              onChange={(e) =>
                setSourceKind(e.target.value === "profile" ? "profile" : "company")
              }
            >
              {hasCompanySponsors ? (
                <option value="company">Company treasury</option>
              ) : null}
              <option value="profile">Member / Gifter wallet</option>
            </select>
          </label>

          {sourceKind === "company" ? (
            <label className="space-y-1 text-xs text-[var(--trc-ink-soft)]">
              <span className="block font-semibold">Company sponsor</span>
              <select
                className="trc-field w-full"
                value={sponsorId}
                onChange={(e) => setSponsorId(e.target.value)}
              >
                <option value="">Select company...</option>
                {sponsors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.company_name} ({s.is_active ? "active" : "inactive"})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="space-y-1 text-xs text-[var(--trc-ink-soft)]">
              <span className="block font-semibold">Sponsor profile UUID</span>
              <input
                type="text"
                value={sponsorProfileId}
                onChange={(e) => setSponsorProfileId(e.target.value)}
                placeholder="Authorised gifter / helper UUID"
                className="trc-field w-full font-mono text-xs"
              />
            </label>
          )}

          <label className="space-y-1 text-xs text-[var(--trc-ink-soft)]">
            <span className="block font-semibold">Contribution (TRC Coin)</span>
            <input
              type="number"
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 5000"
              className="trc-field w-full"
            />
          </label>

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--trc-ink-soft)]">
              <input
                type="checkbox"
                checked={publicAnonymous}
                onChange={(e) => setPublicAnonymous(e.target.checked)}
              />
              Hide sponsor display name publicly on draw leaderboard
            </label>
            <button
              type="submit"
              disabled={busy}
              className="trc-gold-btn rounded-xl px-4 py-2 text-sm cursor-pointer disabled:opacity-50"
            >
              {busy ? "Posting..." : "Post sponsorship"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
