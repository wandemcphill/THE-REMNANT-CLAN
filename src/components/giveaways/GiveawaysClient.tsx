"use client";

import { useState } from "react";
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
    const { error } = await supabase.rpc("enter_clan_giveaway", {
      p_giveaway_id: giveawayId,
    });

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setEnteredIds((prev) => [...prev, giveawayId]);
    setSuccessMsg("Entry locked in! (+10 Loyalty Points awarded)");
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
      `The draw is finished. ${data?.winners_selected ?? 0} ${
        (data?.winners_selected ?? 0) === 1 ? "person won" : "people won"
      }.`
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
        await supabase.from("recharge_pins").insert(
          pinLines.map((pin) => ({
            giveaway_id: ga.id,
            network: pinNetwork,
            denomination: pinDenom,
            secret_pin: pin,
            dial_code: `*311*${pin.replace(/[^0-9]/g, "")}#`,
          }))
        );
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
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
            <Gift className="h-3.5 w-3.5" /> Giveaways
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-black text-white">
            Giveaways, Raffles &amp; Recharge Card Vault
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300">
            Daily Recharge Card drops (hidden PINs revealed solely to winners), Weekend Raffles, and exclusive{" "}
            <strong className="text-amber-300">Mumcy Imisi Subscribers-Only</strong> appreciation grants.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {currentUser && (
            <div className="rounded-2xl border border-amber-400/35 bg-black/50 px-4 py-2.5 text-center">
              <div className="text-sm font-black text-amber-300 flex items-center justify-center gap-1">
                <Ticket className="h-4 w-4" /> {currentUser.raffle_tickets}
              </div>
              <div className="text-[10px] text-zinc-400 uppercase">My Raffle Tickets</div>
            </div>
          )}

          {isClanAdmin(currentUser?.role) && (
            <button
              type="button"
              onClick={() => setShowCreate(!showCreate)}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Launch Giveaway</span>
            </button>
          )}
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {successMsg}
        </div>
      )}

      {/* Winner Private Recharge PIN Vault (Visible ONLY to Drawn Winners or Admin) */}
      {myWonPins.length > 0 && (
        <section className="rounded-2xl border-2 border-emerald-400/50 bg-emerald-950/20 p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-300 font-extrabold text-sm">
            <Sparkles className="h-4 w-4" /> Your Private Unlocked Recharge Card Vault
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {myWonPins.map((pin) => (
              <div
                key={pin.id}
                className="rounded-xl border border-emerald-400/30 bg-black/60 p-4 flex items-center justify-between gap-3"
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
                    navigator.clipboard.writeText(pin.secret_pin);
                    setCopiedPinId(pin.id);
                    setTimeout(() => setCopiedPinId(null), 2000);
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
          className="trc-card rounded-2xl p-5 sm:p-6 space-y-4 border border-amber-400/40"
        >
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
            Create Official Giveaway or Subscriber-Only Program
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Giveaway Title (e.g. Evening Recharge Card Drop)"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
            />
            <input
              type="text"
              required
              value={prizeSummary}
              onChange={(e) => setPrizeSummary(e.target.value)}
              placeholder="Prize Summary (e.g. 5x ₦2,000 MTN/Airtel PINs)"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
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
              className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
            >
              <option value="recharge_card">Recharge Card PINs</option>
              <option value="cash">Cash / Bank Grant</option>
              <option value="raffle">Raffle Ticket Draw</option>
              <option value="lucky_draw">Instant Lucky Draw</option>
            </select>

            <select
              value={audienceScope}
              onChange={(e) =>
                setAudienceScope(e.target.value as "all" | "subscribers_only")
              }
              className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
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
              className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />

            <input
              type="number"
              min="0"
              value={ticketCost}
              onChange={(e) => setTicketCost(e.target.value)}
              placeholder="Raffle Ticket Cost (0 = Free)"
              className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
          </div>

          {giveawayType === "recharge_card" && (
            <div className="rounded-xl border border-amber-400/25 bg-black/40 p-4 space-y-3">
              <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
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
                  className="rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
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
                  className="rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                />
              </div>
              <textarea
                rows={3}
                value={pinsMultiline}
                onChange={(e) => setPinsMultiline(e.target.value)}
                placeholder="Paste one recharge PIN per line (stays 100% hidden until winner is drawn)..."
                className="w-full rounded-lg border border-white/15 bg-black/50 p-3 text-xs font-mono text-white"
              />
            </div>
          )}

          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Instructions or notes..."
            className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
          />

          <button
            type="submit"
            className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
          >
            Publish Giveaway
          </button>
        </form>
      )}

      {/* Active & Past Giveaways Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {giveaways.map((ga) => {
          const isEntered = enteredIds.includes(ga.id);
          const isSubsOnly = ga.audience_scope === "subscribers_only";
          const canUserJoin =
            !isSubsOnly ||
            Boolean(currentUser?.is_subscriber) ||
            isClanAdmin(currentUser?.role);

          return (
            <div
              key={ga.id}
              className="trc-card rounded-2xl p-5 flex flex-col justify-between"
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
                    {isSubsOnly ? "★ Subscribers Only" : "All Registered Members"}
                  </span>
                  <span className="text-[10px] font-bold uppercase text-amber-300">
                    {ga.giveaway_type.replace("_", " ")}
                  </span>
                </div>

                <h3 className="text-base font-extrabold text-white">{ga.title}</h3>
                <div className="mt-1.5 text-sm font-black trc-gold-text">
                  {ga.prize_summary}
                </div>
                <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                  {ga.description}
                </p>

                {ga.giveaway_type === "recharge_card" && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-black/45 border border-white/10 px-3 py-2 text-[11px] text-zinc-300">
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
                {ga.status === "completed" ? (
                  <div className="w-full rounded-xl bg-zinc-900 py-2.5 text-center text-xs font-bold text-zinc-400">
                    Draw Completed
                  </div>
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
                    className="w-full trc-gold-btn rounded-xl py-2.5 text-xs cursor-pointer"
                  >
                    {ga.ticket_cost > 0
                      ? `Enter Raffle (${ga.ticket_cost} Ticket)`
                      : "Enter Giveaway Free"}
                  </button>
                )}

                {isClanAdmin(currentUser?.role) && ga.status === "active" && (
                  <button
                    type="button"
                    onClick={() => handleRunOfficialDraw(ga.id)}
                    className="w-full rounded-xl border border-amber-400/40 bg-amber-400/10 py-2 text-[11px] font-bold text-amber-200 hover:bg-amber-400/20 cursor-pointer"
                  >
                    Draw winners now
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* Recent Winners Hall */}
      <section className="trc-card rounded-2xl p-5" data-giveaway-winners="plain">
          <div className="flex items-center gap-2 text-sm font-extrabold text-white mb-3">
            <Trophy className="h-4 w-4 text-amber-300" /> Who won
          </div>
          {recentWinners.length === 0 ? (
            <p className="text-sm text-zinc-300">No one has won a giveaway yet.</p>
          ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {recentWinners.map((w) => (
              <div
                key={w.id}
                className="rounded-xl bg-black/40 border border-white/5 px-3.5 py-2.5 text-xs flex items-center justify-between"
              >
                <span className="font-bold text-amber-200">
                  {winnerSentence(
                    w.user?.display_name || `@${w.user?.username || "a member"}`,
                    w.created_at
                  )}
                </span>
              </div>
            ))}
          </div>
          )}
        </section>

      <RegistrationPromptModal
        open={regModalOpen}
        onClose={() => setRegModalOpen(false)}
        reason="partake in Recharge Card Drops, Raffles, and Cash Giveaways"
      />
    </div>
  );
}
