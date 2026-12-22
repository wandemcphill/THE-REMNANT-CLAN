"use client";

import { useState } from "react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { useRouter } from "next/navigation";
import {
  Gift,
  Lock,
  Ticket,
  Sparkles,
  CheckCircle2,
  Copy,
  Check,
  Plus,
  Trophy,
  Smartphone,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Giveaway, Profile, RechargePin } from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";
import { giveawayDrawMessage, giveawayEnterMessage } from "@/lib/giveaways/result";
import {
  PRODUCT_ROUTES,
  giveawayEmptyStateDescription,
  giveawayEnterCta,
  giveawayRegistrationReason,
  giveawayTypeLabel,
  giveawaysHeaderDisclaimer,
  loyaltyTicketCounterLabel,
  loyaltyTicketCostPlaceholder,
} from "@/lib/giveaways/product-separation";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import { winnerSentence } from "@/lib/clan-desk";

interface WinnerEntry {
  id: string;
  giveaway_id: string;
  created_at?: string | null;
  user?: { username: string; display_name: string };
}

interface GiveawaysClientProps {
  currentUser: Profile | null;
  giveaways: Giveaway[];
  myEnteredIds: string[];
  myWonPins: RechargePin[];
  recentWinners: WinnerEntry[];
}

export function GiveawaysClient({
  currentUser,
  giveaways,
  myEnteredIds: initialEntered,
  myWonPins,
  recentWinners,
}: GiveawaysClientProps) {
  const router = useRouter();
  const [enteredIds, setEnteredIds] = useState<string[]>(initialEntered);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedPinId, setCopiedPinId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [regModalOpen, setRegModalOpen] = useState(false);

  // Admin Create Giveaway + Optional Hidden Recharge PINs
  const [title, setTitle] = useState("");
  const [prizeSummary, setPrizeSummary] = useState("");
  const [giveawayType, setGiveawayType] = useState<
    "lucky_draw" | "recharge_card" | "raffle" | "cash"
  >("recharge_card");
  // giveaway_type "raffle" is legacy ticket giveaway — not the paid TRC Coin raffle board.
  const [audienceScope, setAudienceScope] = useState<"all" | "subscribers_only">("all");
  const [winnerCount, setWinnerCount] = useState("3");
  const [ticketCost, setTicketCost] = useState("0");
  const [description, setDescription] = useState("");
  const [pinNetwork, setPinNetwork] = useState<"MTN" | "Airtel" | "Glo" | "9mobile">("MTN");
  const [pinDenom, setPinDenom] = useState("₦5,000");
  const [pinsMultiline, setPinsMultiline] = useState("");

  async function handleEnterGiveaway(giveawayId: string) {
    if (!currentUser) {
      setRegModalOpen(true);
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);

    const supabase = createClient();
    const { data, error } = await supabase.rpc("enter_clan_giveaway", {
      p_giveaway_id: giveawayId,
    });

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    const result = data as { replayed?: boolean } | null;
    setEnteredIds((prev) => (prev.includes(giveawayId) ? prev : [...prev, giveawayId]));
    setSuccessMsg(giveawayEnterMessage(result));
    router.refresh();
  }

  async function handleRunOfficialDraw(giveawayId: string) {
    setErrorMsg(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("draw_giveaway_winners", {
      p_giveaway_id: giveawayId,
    });
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setSuccessMsg(
      giveawayDrawMessage(data as { winners_selected?: number; replayed?: boolean } | null)
    );
    router.refresh();
  }

  async function handleCreateGiveaway(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || !title.trim() || !prizeSummary.trim()) return;
    setErrorMsg(null);
    const supabase = createClient();

    const { data: ga, error } = await supabase
      .from("giveaways")
      .insert({
        created_by: currentUser.id,
        title: title.trim(),
        description:
          description.trim() ||
          "Official automated giveaway hosted by Mumcy Imisi on TRC.",
        giveaway_type: giveawayType,
        audience_scope: audienceScope,
        prize_summary: prizeSummary.trim(),
        winner_count: Math.max(1, parseInt(winnerCount, 10) || 1),
        ticket_cost: Math.max(0, parseInt(ticketCost, 10) || 0),
        ends_at: new Date(Date.now() + 12 * 3600 * 1000).toISOString(),
        status: "active",
      })
      .select("id")
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    if (giveawayType === "recharge_card" && pinsMultiline.trim()) {
      const pinLines = pinsMultiline
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      if (pinLines.length > 0) {
        const { error: pinErr } = await supabase.from("recharge_pins").insert(
          pinLines.map((pin) => ({
            giveaway_id: ga.id,
            network: pinNetwork,
            denomination: pinDenom,
            secret_pin: pin,
            dial_code: `*311*${pin.replace(/[^0-9]/g, "")}#`,
          }))
        );
        if (pinErr) {
          setErrorMsg(
            `Giveaway created, but secret recharge PINs failed to save: ${pinErr.message}`,
          );
          router.refresh();
          return;
        }
      }
    }

    setTitle("");
    setPrizeSummary("");
    setDescription("");
    setPinsMultiline("");
    setShowCreate(false);
    setSuccessMsg("New Giveaway published live!");
    router.refresh();
  }

  return (
    <div className="space-y-7">
      {/* Header */}
      <section className="trc-sheet trc-texture-studio trc-fade-in rounded-2xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Gift className="h-3.5 w-3.5" /> Giveaways
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Clan giveaways &amp; recharge vault
          </h1>
          <p className="mt-1.5 text-xs text-zinc-300 sm:text-sm">
            {giveawaysHeaderDisclaimer()} on{" "}
            <a
              href={PRODUCT_ROUTES.raffle}
              className="text-amber-300 underline-offset-2 hover:underline"
            >
              {PRODUCT_ROUTES.raffle}
            </a>
            . This page is not the paid TRC Coin raffle.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {currentUser ? (
            <div className="trc-row px-4 py-2.5 text-center">
              <div className="flex items-center justify-center gap-1 text-sm font-black text-amber-300">
                <Ticket className="h-4 w-4" /> {currentUser.raffle_tickets}
              </div>
              <div className="text-[10px] uppercase text-zinc-400">
                {loyaltyTicketCounterLabel()}
              </div>
            </div>
          ) : null}

          {isClanAdmin(currentUser?.role) ? (
            <button
              type="button"
              onClick={() => setShowCreate(!showCreate)}
              className="trc-gold-btn inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs"
            >
              <Plus className="h-4 w-4" />
              <span>Launch giveaway</span>
            </button>
          ) : null}
        </div>
      </section>

      {errorMsg ? (
        <StatusBanner tone="error" title="Giveaway action failed" message={errorMsg} />
      ) : null}
      {successMsg ? <StatusBanner tone="success" message={successMsg} /> : null}

      {/* Winner Private Recharge PIN Vault (Visible ONLY to Drawn Winners or Admin) */}
      {myWonPins.length > 0 && (
        <section className="trc-card space-y-4 rounded-3xl border-2 border-emerald-400/50 p-5 sm:p-6">
          <div className="flex items-center gap-2 text-emerald-300 font-extrabold text-sm">
            <Sparkles className="h-4 w-4" /> Your Private Unlocked Recharge Card Vault
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {myWonPins.map((pin) => (
              <div
                key={pin.id}
                className="trc-row flex items-center justify-between gap-3 p-4"
              >
                <div>
                  <div className="text-xs font-bold text-amber-300">
                    {pin.network} · {pin.denomination} Airtime PIN
                  </div>
                  <code className="mt-1 block text-sm font-black tracking-wider text-white">
                    {pin.secret_pin}
                  </code>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    Dial: {pin.dial_code}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard
                      .writeText(pin.secret_pin)
                      .then(() => {
                        setCopiedPinId(pin.id);
                        setTimeout(() => setCopiedPinId(null), 2000);
                      })
                      .catch(() => {
                        setErrorMsg("Could not access clipboard. Select and copy the PIN manually.");
                      });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-3 py-2 text-xs font-bold text-emerald-200 cursor-pointer"
                >
                  {copiedPinId === pin.id ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy PIN
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Admin Create Giveaway Modal/Form */}
      {showCreate && isClanAdmin(currentUser?.role) && (
        <form
          onSubmit={handleCreateGiveaway}
          className="trc-card trc-fade-in rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <div className="trc-eyebrow">
            Create Official Giveaway or Subscriber-Only Program
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Giveaway Title (e.g. Evening Recharge Card Drop)"
              className="trc-field"
            />
            <input
              type="text"
              required
              value={prizeSummary}
              onChange={(e) => setPrizeSummary(e.target.value)}
              placeholder="Prize Summary (e.g. 5x ₦2,000 MTN/Airtel PINs)"
              className="trc-field"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <select
              value={giveawayType}
              onChange={(e) =>
                setGiveawayType(
                  e.target.value as "lucky_draw" | "recharge_card" | "raffle" | "cash"
                )
              }
              className="trc-field"
            >
              <option value="recharge_card">Recharge Card PINs</option>
              <option value="cash">Cash / Bank Grant</option>
              <option value="raffle">Loyalty-ticket draw (not /raffle)</option>
              <option value="lucky_draw">Instant Lucky Draw</option>
            </select>

            <select
              value={audienceScope}
              onChange={(e) =>
                setAudienceScope(e.target.value as "all" | "subscribers_only")
              }
              className="trc-field"
            >
              <option value="all">All Registered Users</option>
              <option value="subscribers_only">Mumcy Imisi Subscribers Only</option>
            </select>

            <input
              type="number"
              min="1"
              value={winnerCount}
              onChange={(e) => setWinnerCount(e.target.value)}
              placeholder="Winner Count"
              className="trc-field"
            />

            <input
              type="number"
              min="0"
              value={ticketCost}
              onChange={(e) => setTicketCost(e.target.value)}
              placeholder={loyaltyTicketCostPlaceholder()}
              className="trc-field"
            />
          </div>

          {giveawayType === "recharge_card" && (
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] space-y-3 p-4">
              <div className="text-xs font-bold text-[var(--trc-flame)] flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" /> Encrypted Recharge PIN Upload (Hidden Until Drawn)
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={pinNetwork}
                  onChange={(e) =>
                    setPinNetwork(
                      e.target.value as "MTN" | "Airtel" | "Glo" | "9mobile"
                    )
                  }
                  className="trc-field"
                >
                  <option value="MTN">MTN</option>
                  <option value="Airtel">Airtel</option>
                  <option value="Glo">Glo</option>
                  <option value="9mobile">9mobile</option>
                </select>
                <input
                  type="text"
                  value={pinDenom}
                  onChange={(e) => setPinDenom(e.target.value)}
                  placeholder="Denomination (e.g. ₦5,000)"
                  className="trc-field"
                />
              </div>
              <textarea
                rows={3}
                value={pinsMultiline}
                onChange={(e) => setPinsMultiline(e.target.value)}
                placeholder="Paste one recharge PIN per line (stays 100% hidden until winner is drawn)..."
                className="trc-field font-mono"
              />
            </div>
          )}

          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Instructions or notes..."
            className="trc-field"
          />

          <button
            type="submit"
            className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
          >
            Publish Giveaway
          </button>
        </form>
      )}

      <section className="trc-sheet trc-fade-in space-y-3 rounded-2xl p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-white">Open giveaways</h2>
        {giveaways.filter((ga) => ga.status === "active").length === 0 ? (
          <EmptyState
            eyebrow="Giveaways"
            title="No giveaways are open"
            description={giveawayEmptyStateDescription()}
            actionLabel="Open paid raffle board"
            actionHref={PRODUCT_ROUTES.raffle}
          />
        ) : null}
        {giveaways
          .filter((ga) => ga.status === "active")
          .map((ga) => {
          const isEntered = enteredIds.includes(ga.id);
          const isSubsOnly = ga.audience_scope === "subscribers_only";
          const canUserJoin =
            !isSubsOnly ||
            Boolean(currentUser?.is_subscriber) ||
            isClanAdmin(currentUser?.role);

          return (
            <div
              key={ga.id}
              className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase border ${
                      isSubsOnly
                        ? "bg-rose-500/20 text-rose-200 border-rose-400/40"
                        : "bg-emerald-500/15 text-emerald-300 border-emerald-400/35"
                    }`}
                  >
                    {isSubsOnly ? "Subscribers Only" : "All Registered Members"}
                  </span>
                  <span className="text-[10px] font-bold uppercase text-amber-300">
                    {giveawayTypeLabel(ga.giveaway_type)}
                  </span>
                </div>

                <h3 className="font-display text-base font-bold text-white">{ga.title}</h3>
                <div className="mt-1.5 text-sm font-black trc-gold-text">
                  {ga.prize_summary}
                </div>
                <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                  {ga.description}
                </p>

                {ga.giveaway_type === "recharge_card" && (
                  <div className="trc-row mt-3 flex items-center gap-2 text-[11px] text-zinc-300">
                    <Smartphone className="h-4 w-4 text-amber-300 shrink-0" />
                    <span>Secret PINs encrypted · Auto-reveals privately to winners</span>
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between text-[11px] text-zinc-400">
                  <span>{ga.winner_count} Winner(s)</span>
                  <span>{ga.entries_count} Entered</span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-white/10 space-y-2">
                {!currentUser ? (
                  <button
                    type="button"
                    onClick={() => router.push("/auth?mode=register&next=/giveaways")}
                    className="trc-gold-btn w-full min-h-11 cursor-pointer rounded-xl text-xs"
                  >
                    Sign up to enter giveaway
                  </button>
                ) : isEntered ? (
                  <div className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 py-2.5 text-xs font-bold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" /> Entered in Draw
                  </div>
                ) : !canUserJoin ? (
                  <div className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2.5 text-xs font-semibold text-rose-200">
                    <Lock className="h-3.5 w-3.5" /> Verified Subscribers Only
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleEnterGiveaway(ga.id)}
                    className="trc-gold-btn w-full min-h-11 cursor-pointer rounded-xl text-xs"
                  >
                    {giveawayEnterCta(ga.ticket_cost)}
                  </button>
                )}

                {isClanAdmin(currentUser?.role) ? (
                  <button
                    type="button"
                    onClick={() => handleRunOfficialDraw(ga.id)}
                    className="trc-btn-quiet w-full min-h-11 cursor-pointer text-[11px]"
                  >
                    Draw winners now
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </section>

      {giveaways.some((ga) => ga.status === "completed") ? (
        <section className="trc-sheet trc-fade-in space-y-3 rounded-2xl p-5 sm:p-6">
          <h2 className="font-display text-lg font-bold text-white">Completed giveaways</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {giveaways
              .filter((ga) => ga.status === "completed")
              .map((ga) => (
                <div
                  key={ga.id}
                  className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase text-zinc-400">
                    <span>{giveawayTypeLabel(ga.giveaway_type)}</span>
                    <span>Draw Completed</span>
                  </div>
                  <h3 className="font-display text-sm font-bold text-white">{ga.title}</h3>
                  <p className="text-xs font-bold trc-gold-text">{ga.prize_summary}</p>
                  <p className="text-[11px] text-zinc-400">
                    {ga.winner_count} Winner(s) · {ga.entries_count} Entered
                  </p>
                </div>
              ))}
          </div>
        </section>
      ) : null}

      {/* Recent Winners Hall */}
      <section className="trc-sheet trc-texture-studio rounded-2xl p-5 sm:p-6 space-y-4" data-giveaway-winners="plain">
          <div className="flex items-center gap-2 font-display text-sm font-bold text-[var(--trc-ink)]">
            <Trophy className="h-4 w-4 text-[var(--trc-mint)]" /> Who won
          </div>
          {recentWinners.length === 0 ? (
            <EmptyState
              variant="inline"
              eyebrow="Results"
              title="No giveaway winners yet"
              description="Drawn winners appear here. Paid weekday TRC Coin raffle winners settle on /raffle, not on this vault."
            />
          ) : (
          <ul className="trc-hairline-list">
            {recentWinners.map((w) => (
              <li
                key={w.id}
                className="trc-hairline-item flex items-center justify-between px-1 text-xs"
              >
                <span className="font-semibold text-[var(--trc-ink)]">
                  {winnerSentence(
                    w.user?.display_name || `@${w.user?.username || "a member"}`,
                    w.created_at
                  )}
                </span>
              </li>
            ))}
          </ul>
          )}
        </section>

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason={giveawayRegistrationReason()}
      />
    </div>
  );
}
