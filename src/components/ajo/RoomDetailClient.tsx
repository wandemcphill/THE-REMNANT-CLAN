"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  GitBranch,
  HeartHandshake,
  Lock,
  MessageCircle,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import {
  AjoCard,
  GoldButton,
  GreenStarsPill,
  LiveFinancialsNotice,
  MaturityBadge,
  NavyButton,
  RoomStatusPill,
} from "./DesignSystem";
import { ShareRoomModal } from "./ShareRoomModal";
import { ajoFetch, formatShortDate, formatTrcAmount } from "./api";
import {
  ContributionFrequency,
  RoomRecruitmentStatus,
  type RoomChatMessage,
  type RoomDetailView,
} from "@/lib/ajo/types";

type RoomTab =
  | "overview"
  | "schedule"
  | "swaps_flex"
  | "rescue_renewal"
  | "chat";

interface VerifyProof {
  verified: boolean;
  precommitmentHash: string | null;
  precommitmentCreatedAt: string | null;
  commitmentHash: string | null;
  algorithm: string | null;
  resultingOrderUserIds: string[];
}

export function RoomDetailClient({ roomId }: { roomId: string }) {
  const [detail, setDetail] = useState<RoomDetailView | null>(null);
  const [liveFinancialsEnabled, setLiveFinancialsEnabled] = useState(false);
  const [tab, setTab] = useState<RoomTab>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [recurringConsent, setRecurringConsent] = useState(true);
  const [showShare, setShowShare] = useState(false);
  const [proof, setProof] = useState<VerifyProof | null>(null);

  // Chat state
  const [chatCycle, setChatCycle] = useState<number>(1);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);

  // Swap & Flex forms
  const [swapTargetId, setSwapTargetId] = useState("");
  const [swapNote, setSwapNote] = useState("");
  const [flexTargetId, setFlexTargetId] = useState("");
  const [flexType, setFlexType] = useState<"RECIPROCAL" | "ONE_SIDED">(
    "RECIPROCAL"
  );
  const [flexReqPct, setFlexReqPct] = useState(40);
  const [flexRecipPct, setFlexRecipPct] = useState(40);
  const [deferralNote, setDeferralNote] = useState("");
  const [rescueAsk, setRescueAsk] = useState<number | undefined>(undefined);
  const [renewalAmount, setRenewalAmount] = useState<number | undefined>(
    undefined
  );
  const [sisterAmount, setSisterAmount] = useState<number>(50000);
  const [sisterName, setSisterName] = useState("");

  const loadRoom = useCallback(
    async (cycleOverride?: number) => {
      setLoading(true);
      setError(null);
      try {
        const qs = cycleOverride ? `?cycle=${cycleOverride}` : "";
        const payload = await ajoFetch<{
          liveFinancialsEnabled: boolean;
          detail: RoomDetailView;
        }>(`/rooms/${roomId}${qs}`);
        setDetail(payload.detail);
        setLiveFinancialsEnabled(payload.liveFinancialsEnabled);
        setChatMessages(payload.detail.chatMessages ?? []);
        setChatCycle(payload.detail.cycle.cycleNumber);
        setRenewalAmount(payload.detail.room.contributionAmountCoins);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Room unavailable.");
      } finally {
        setLoading(false);
      }
    },
    [roomId]
  );

  useEffect(() => {
    void loadRoom();
  }, [loadRoom]);

  // Cycle-isolated Supabase Realtime subscription for authorized cycle members ONLY
  useEffect(() => {
    if (!detail?.isViewerMember || !detail.cycle.id) return;
    const supabase = createBrowserSupabase();
    const channel = supabase
      .channel(`ajo-chat-${detail.cycle.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "ajo_room_messages",
          filter: `cycle_id=eq.${detail.cycle.id}`,
        },
        (payload) => {
          const r = payload.new as Record<string, unknown>;
          if (!r || Number(r.cycle_number) !== chatCycle) return;
          setChatMessages((prev) => {
            const id = String(r.id);
            if (prev.some((m) => m.id === id)) return prev;
            return [
              ...prev,
              {
                id,
                chatRoomId: `room-${detail.room.id}-cycle-${chatCycle}`,
                roomId: detail.room.id,
                cycleId: detail.cycle.id,
                cycleNumber: Number(r.cycle_number),
                senderUserId: r.sender_user_id ? String(r.sender_user_id) : null,
                senderDisplayName: String(r.sender_display_name ?? "Member"),
                messageType:
                  r.message_type === "SYSTEM_EVENT" ? "SYSTEM_GENERAL" : "USER",
                body: String(r.body ?? ""),
                replyToMessageId: null,
                reactions:
                  (r.reactions as Record<string, string[]>) ?? {},
                readByUserIds: [],
                createdAt: String(r.created_at ?? new Date().toISOString()),
              },
            ];
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [detail?.isViewerMember, detail?.cycle.id, detail?.room.id, chatCycle]);

  async function act(fn: () => Promise<void>, okMessage: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(okMessage);
      await loadRoom(chatCycle);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyRotation() {
    try {
      const p = await ajoFetch<VerifyProof>(
        `/rooms/${roomId}/verify-rotation?cycle=${detail?.cycle.cycleNumber ?? 1}`
      );
      setProof(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification unavailable.");
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim() || !detail) return;
    const text = chatInput;
    setChatInput("");
    try {
      await ajoFetch(`/rooms/${detail.room.id}/chat`, {
        method: "POST",
        body: { cycleNumber: chatCycle, body: text },
      });
      await loadRoom(chatCycle);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    }
  }

  async function handleSwitchChatCycle(nextCycle: number) {
    setError(null);
    try {
      const res = await ajoFetch<{ messages: RoomChatMessage[] }>(
        `/rooms/${roomId}/chat?cycle=${nextCycle}`
      );
      setChatCycle(nextCycle);
      setChatMessages(res.messages);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Cycle chat access denied."
      );
    }
  }

  if (loading && !detail) {
    return (
      <div className="trc-ajo-scope h-64 animate-pulse rounded-3xl bg-[#0E1729]" />
    );
  }

  if (!detail) {
    return (
      <div className="trc-ajo-scope rounded-3xl bg-[#070D19] p-6 text-slate-100">
        <p className="text-sm text-rose-300">{error || "Room not found."}</p>
        <Link href="/ajo" className="mt-3 inline-block text-xs text-[#F5D061] underline">
          ← Return to TRC Ajo Marketplace
        </Link>
      </div>
    );
  }

  const { room, cycle } = detail;

  return (
    <div className="trc-ajo-scope space-y-5 rounded-3xl border border-[#1E293B] bg-[#070D19] p-4 sm:p-6 text-slate-100">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E293B] pb-4">
        <div className="space-y-1.5">
          <Link
            href="/ajo"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#F5D061] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All Ajo Circles
          </Link>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="font-mono text-xs font-bold text-[#D4AF37]">
              {room.roomCode}
            </span>
            <RoomStatusPill status={room.recruitmentStatus} />
            <MaturityBadge level={room.reputation.maturityLevel} />
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white">{room.name}</h1>
          <p className="text-xs text-slate-300">
            Cycle #{cycle.cycleNumber} ·{" "}
            {formatTrcAmount(room.contributionAmountCoins)} / {room.frequency} ·{" "}
            {detail.occupiedSlots}/{room.maxParticipants} seats filled
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <NavyButton onClick={() => setShowShare(true)}>
            <Share2 className="h-4 w-4 text-[#D4AF37]" /> Share Permanent URL
          </NavyButton>
          {!detail.isViewerAuthenticated ? (
            <Link
              href={`/auth?mode=login&next=${encodeURIComponent(detail.shareUrlPath)}`}
              className="inline-flex min-h-10 items-center rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5D061] px-4 py-2 text-xs font-black text-[#070D19]"
            >
              Sign in with TRC
            </Link>
          ) : null}
        </div>
      </div>

      <LiveFinancialsNotice liveFinancialsEnabled={liveFinancialsEnabled} />

      {error ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs font-semibold text-rose-200">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-xs font-semibold text-emerald-200">
          {notice}
        </div>
      ) : null}

      {/* Public Sanitized View Guard */}
      {!detail.isViewerAuthenticated ? (
        <AjoCard className="space-y-4">
          <div className="flex items-center gap-2 text-[#F5D061]">
            <Lock className="h-4 w-4" />
            <h2 className="text-base font-extrabold text-white">
              Sanitized Public Room Preview
            </h2>
          </div>
          <p className="text-xs text-slate-300">
            Unauthenticated visitors see safe room statistics only. Private member
            identities, payout recipients, obligations, swaps, and cycle chat require
            signed-in TRC membership.
          </p>
          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl bg-[#070D19] p-3">
              <p className="text-slate-400">Contribution</p>
              <p className="mt-1 font-black text-[#F5D061]">
                {formatTrcAmount(cycle.contributionAmountCoins)}
              </p>
            </div>
            <div className="rounded-xl bg-[#070D19] p-3">
              <p className="text-slate-400">Gross Pool</p>
              <p className="mt-1 font-bold text-white">
                {formatTrcAmount(cycle.grossPoolCoins)}
              </p>
            </div>
            <div className="rounded-xl bg-[#070D19] p-3">
              <p className="text-slate-400">Net Distributable (after 3%)</p>
              <p className="mt-1 font-black text-emerald-300">
                {formatTrcAmount(cycle.netPayoutCoins)}
              </p>
            </div>
            <div className="rounded-xl bg-[#070D19] p-3">
              <p className="text-slate-400">Precommitment Hash</p>
              <p className="mt-1 font-mono text-[10px] text-slate-200 truncate">
                {cycle.precommitmentHash || "Pending"}
              </p>
            </div>
          </div>
        </AjoCard>
      ) : (
        <>
          <nav className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {[
              { id: "overview" as const, label: "Overview & Participation", icon: Users },
              {
                id: "schedule" as const,
                label: "Schedule & Obligations",
                icon: CalendarClock,
              },
              {
                id: "swaps_flex" as const,
                label: "Swaps, Flex & Deferrals",
                icon: RefreshCw,
              },
              {
                id: "rescue_renewal" as const,
                label: "Rescue Seat & Renewal",
                icon: GitBranch,
              },
              {
                id: "chat" as const,
                label: `Cycle #${chatCycle} Chat`,
                icon: MessageCircle,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold cursor-pointer ${
                    tab === item.id
                      ? "bg-[#D4AF37] text-[#070D19]"
                      : "border border-[#1E293B] bg-[#0E1729] text-slate-300 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {item.label}
                </button>
              );
            })}
          </nav>

          {/* TAB: OVERVIEW */}
          {tab === "overview" ? (
            <div className="grid gap-5 lg:grid-cols-3">
              <div className="lg:col-span-2 space-y-4">
                <AjoCard className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-extrabold text-white">
                      Pool Economics & Rotation Proof
                    </h2>
                    <NavyButton onClick={handleVerifyRotation} className="!min-h-8 !text-xs">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> Verify
                      Draw Integrity
                    </NavyButton>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3 text-xs">
                    <div className="rounded-xl bg-[#070D19] p-3">
                      <p className="text-slate-400">Gross Pool / Round</p>
                      <p className="mt-1 font-bold text-white">
                        {formatTrcAmount(cycle.grossPoolCoins)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#070D19] p-3">
                      <p className="text-slate-400">TRC Service Fee (3%)</p>
                      <p className="mt-1 font-bold text-amber-300">
                        {formatTrcAmount(cycle.serviceFeeCoins)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#070D19] p-3">
                      <p className="text-slate-400">Net Distributable</p>
                      <p className="mt-1 font-black text-emerald-300">
                        {formatTrcAmount(cycle.netPayoutCoins)}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#070D19] p-3 text-[11px] text-slate-300 space-y-1">
                    <p className="font-bold text-[#F5D061]">
                      Two-Phase Verifiable Precommitment
                    </p>
                    <p className="font-mono break-all">
                      Precommit: {cycle.precommitmentHash || "Pending"}
                    </p>
                    {proof ? (
                      <p
                        className={
                          proof.verified ? "text-emerald-300 font-bold" : "text-amber-300"
                        }
                      >
                        {proof.verified
                          ? `Verified (${proof.algorithm}): Unbiased Fisher-Yates proof matches precommitment cleanly.`
                          : "Rotation will finalize & verify when all cycle seats lock."}
                      </p>
                    ) : null}
                  </div>
                </AjoCard>

                <AjoCard className="space-y-3">
                  <h2 className="text-base font-extrabold text-white">
                    Participants ({detail.occupiedSlots} / {room.maxParticipants})
                  </h2>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {detail.members.map(({ membership, profile }) => (
                      <div
                        key={membership.id}
                        className="rounded-xl border border-slate-800 bg-[#070D19] p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={`/profile/${profile.username}`}
                            className="font-extrabold text-white hover:text-[#F5D061]"
                          >
                            {profile.displayName} (@{profile.username})
                          </Link>
                          <span className="rounded-md bg-[#132038] px-2 py-0.5 font-mono text-[10px] text-[#F5D061]">
                            {membership.payoutPosition
                              ? `Turn #${membership.payoutPosition}`
                              : membership.status}
                          </span>
                        </div>
                        <GreenStarsPill stars={profile.reputation.greenAjoStars} />
                      </div>
                    ))}
                  </div>
                </AjoCard>
              </div>

              <AjoCard className="space-y-3 self-start">
                <h2 className="text-base font-extrabold text-white">
                  Seat Action & Eligibility
                </h2>
                {detail.viewerEligibility ? (
                  <div className="space-y-2 text-xs">
                    <div
                      className={`rounded-xl border p-3 ${
                        detail.viewerEligibility.eligible
                          ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                          : "border-amber-500/40 bg-amber-950/30 text-amber-200"
                      }`}
                    >
                      <p className="font-bold">
                        {detail.viewerEligibility.eligible
                          ? "Eligible to Join"
                          : detail.viewerEligibility.blockingCode || "Review Reasons"}
                      </p>
                      <ul className="mt-1 list-disc pl-4 space-y-0.5">
                        {detail.viewerEligibility.reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>

                    {detail.openSlots > 0 &&
                    room.recruitmentStatus === RoomRecruitmentStatus.RECRUITING ? (
                      <div className="space-y-2 pt-2">
                        <label className="flex items-start gap-2 text-[11px] text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={recurringConsent}
                            onChange={(e) => setRecurringConsent(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-[#D4AF37]"
                          />
                          I authorize recurring scheduled TRC Ordinary wallet
                          collection for this independent slot across all rounds of this cycle.
                        </label>
                        <GoldButton
                          disabled={
                            busy ||
                            !recurringConsent ||
                            !detail.viewerEligibility.eligible ||
                            detail.openSlots <= 0
                          }
                          onClick={() =>
                            void act(async () => {
                              const freshKey =
                                typeof crypto !== "undefined" && "randomUUID" in crypto
                                  ? `slot-${room.id}-c${detail.cycle.cycleNumber}-${crypto.randomUUID()}`
                                  : `slot-${room.id}-c${detail.cycle.cycleNumber}-${Date.now()}`;
                              await ajoFetch(`/rooms/${room.id}/interest`, {
                                method: "POST",
                                body: {
                                  recurringDebitAuthorized: recurringConsent,
                                  idempotencyKey: freshKey,
                                },
                              });
                            }, "Slot reserved via TRC Coin escrow!")
                          }
                          className="w-full"
                        >
                          {(detail.accountTotals?.ownedSlotCount ?? 0) > 0
                            ? `Reserve Additional Slot #${(detail.accountTotals?.ownedSlotCount ?? 0) + 1} (${formatTrcAmount(room.contributionAmountCoins)})`
                            : `Reserve Slot (${formatTrcAmount(room.contributionAmountCoins)})`}
                        </GoldButton>
                      </div>
                    ) : null}

                    {detail.isViewerMember &&
                    room.recruitmentStatus === RoomRecruitmentStatus.RECRUITING ? (
                      <div className="space-y-2 pt-2 border-t border-slate-800">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Your Pending Slot Holds ({detail.viewerReservations?.filter((r) => r.status === "RESERVED").length ?? 1})
                        </p>
                        {(detail.viewerReservations?.filter((r) => r.status === "RESERVED") ?? []).length > 0 ? (
                          detail.viewerReservations!
                            .filter((r) => r.status === "RESERVED")
                            .map((res, idx) => (
                              <div
                                key={res.id}
                                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#070D19] px-3 py-2 text-xs"
                              >
                                <div>
                                  <p className="font-bold text-white">
                                    Slot Hold #{idx + 1} · {res.slotId ? res.slotId.slice(0, 8) : res.id.slice(0, 8)}
                                  </p>
                                  <p className="text-[11px] text-slate-400">
                                    {formatTrcAmount(res.amountCoins)} held in escrow
                                  </p>
                                </div>
                                <NavyButton
                                  disabled={busy}
                                  onClick={() =>
                                    void act(async () => {
                                      await ajoFetch(`/rooms/${room.id}/cancel`, {
                                        method: "POST",
                                        body: {
                                          reservationId: res.id,
                                          slotId: res.slotId ?? undefined,
                                        },
                                      });
                                    }, "Selected slot reservation released back to wallet.")
                                  }
                                >
                                  Cancel This Slot
                                </NavyButton>
                              </div>
                            ))
                        ) : (
                          <NavyButton
                            disabled={busy}
                            onClick={() =>
                              void act(async () => {
                                await ajoFetch(`/rooms/${room.id}/cancel`, {
                                  method: "POST",
                                  body: {},
                                });
                              }, "Pre-lock reservation released back to wallet.")
                            }
                            className="w-full"
                          >
                            Cancel Reservation Before Lock
                          </NavyButton>
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </AjoCard>
            </div>
          ) : null}

          {/* TAB: SCHEDULE & OBLIGATIONS */}
          {tab === "schedule" ? (
            <div className="space-y-4">
              {detail.accountTotals && detail.accountTotals.ownedSlotCount > 0 ? (
                <AjoCard className="space-y-2">
                  <h2 className="text-base font-extrabold text-white">
                    Your Account-Level Totals ({detail.accountTotals.ownedSlotCount} Slot
                    {detail.accountTotals.ownedSlotCount === 1 ? "" : "s"})
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-xl border border-slate-800 bg-[#070D19] p-3">
                      <p className="text-slate-400">Per Round Total</p>
                      <p className="font-black text-white mt-0.5">
                        {formatTrcAmount(detail.accountTotals.totalContributionPerRoundCoins)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-[#070D19] p-3">
                      <p className="text-slate-400">Paid So Far</p>
                      <p className="font-black text-emerald-300 mt-0.5">
                        {formatTrcAmount(detail.accountTotals.totalPaidCoins)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-[#070D19] p-3">
                      <p className="text-slate-400">Remaining Obligations</p>
                      <p className="font-black text-amber-300 mt-0.5">
                        {formatTrcAmount(detail.accountTotals.totalRemainingObligationsCoins)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-[#070D19] p-3">
                      <p className="text-slate-400">Expected Net Payout</p>
                      <p className="font-black text-[#F5D061] mt-0.5">
                        {formatTrcAmount(detail.accountTotals.totalExpectedNetPayoutCoins)}
                      </p>
                    </div>
                  </div>
                </AjoCard>
              ) : null}

              {detail.payoutEntitlements && detail.payoutEntitlements.length > 0 ? (
                <AjoCard className="space-y-3">
                  <h2 className="text-base font-extrabold text-white">
                    Per-Slot Payout Entitlements (Africa/Lagos)
                  </h2>
                  <div className="space-y-2 text-xs">
                    {detail.payoutEntitlements.map((ent) => (
                      <div
                        key={ent.id}
                        className="rounded-xl border border-slate-800 bg-[#070D19] p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-black text-[#F5D061]">
                            Slot {ent.slotId.slice(0, 8)} · Effective Turn #{ent.effectiveTurn}
                            {ent.originalTurn !== ent.effectiveTurn
                              ? ` (Original #${ent.originalTurn})`
                              : ""}
                          </p>
                          <p className="text-slate-400">
                            Lagos Due Date: {ent.dueLocalDate} (00:00–03:00 WAT) · Fee{" "}
                            {formatTrcAmount(ent.feeAmountCoins)}
                          </p>
                          {ent.lateRecovery ? (
                            <p className="text-amber-300 mt-0.5">
                              Late recovery recorded: {ent.lateRecoveryReason || "Audited"}
                            </p>
                          ) : null}
                        </div>
                        <span className="rounded-full border border-slate-700 px-2.5 py-0.5 font-bold text-slate-200">
                          {ent.status} · Net {formatTrcAmount(ent.netAmountCoins)}
                        </span>
                      </div>
                    ))}
                  </div>
                </AjoCard>
              ) : null}

              <AjoCard className="space-y-3">
                <h2 className="text-base font-extrabold text-white">
                  Published Payout Schedule
                </h2>
                <div className="space-y-2 text-xs">
                  {detail.payoutSchedule.map((slot) => (
                    <div
                      key={slot.id}
                      className="rounded-xl border border-slate-800 bg-[#070D19] p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-black text-[#F5D061]">
                          Round #{slot.periodIndex} · Recipient{" "}
                          {detail.members.find(
                            (m) => m.profile.id === slot.currentRecipientUserId
                          )?.profile.displayName || slot.currentRecipientUserId}
                        </p>
                        <p className="text-slate-400">
                          Due {formatShortDate(slot.dueDate)} · Collected{" "}
                          {formatTrcAmount(slot.collectedAmountCoins)} /{" "}
                          {formatTrcAmount(slot.grossPoolCoins)}
                        </p>
                        {slot.shareAllocations.length > 1 ? (
                          <p className="text-emerald-300 mt-0.5">
                            Ajo Flex active ({slot.shareAllocations.length} split recipients)
                          </p>
                        ) : null}
                      </div>
                      <span className="rounded-full border border-slate-700 px-2.5 py-0.5 font-bold text-slate-200">
                        {slot.status} · Net {formatTrcAmount(slot.netDistributableCoins)}
                      </span>
                    </div>
                  ))}
                  {detail.payoutSchedule.length === 0 ? (
                    <p className="text-slate-400">
                      Payout schedule publishes automatically once all slots fill.
                    </p>
                  ) : null}
                </div>
              </AjoCard>

              <AjoCard className="space-y-3">
                <h2 className="text-base font-extrabold text-white">
                  Your Cycle Obligations (Per Slot)
                </h2>
                <div className="space-y-2 text-xs">
                  {detail.obligations.map((ob) => (
                    <div
                      key={ob.id}
                      className="rounded-xl border border-slate-800 bg-[#070D19] p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-white">
                          Round #{ob.periodIndex} · {ob.status}
                        </p>
                        <p className="text-slate-400">
                          Due {formatShortDate(ob.dueDate)} ·{" "}
                          {formatTrcAmount(ob.amountCoins)}
                        </p>
                      </div>
                      {ob.status !== "PAID" ? (
                        <GoldButton
                          disabled={busy}
                          onClick={() =>
                            void act(async () => {
                              await ajoFetch(`/rooms/${room.id}/collect`, {
                                method: "POST",
                                body: { obligationId: ob.id },
                              });
                            }, `Round #${ob.periodIndex} settled!`)
                          }
                          className="!min-h-8 !text-xs"
                        >
                          Pay Now
                        </GoldButton>
                      ) : (
                        <span className="text-emerald-300 font-bold inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Paid
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </AjoCard>
            </div>
          ) : null}

          {/* TAB: SWAPS, FLEX & DEFERRALS */}
          {tab === "swaps_flex" ? (
            <div className="grid gap-5 lg:grid-cols-2">
              <AjoCard className="space-y-3">
                <h2 className="text-base font-extrabold text-white">
                  1:1 Turn Swaps
                </h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  <select
                    value={swapTargetId}
                    onChange={(e) => setSwapTargetId(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                  >
                    <option value="">Select member turn...</option>
                    {detail.members
                      .filter((m) => m.membership.payoutPosition)
                      .map((m) => (
                        <option key={m.profile.id} value={m.profile.id}>
                          {m.profile.displayName} (Turn #{m.membership.payoutPosition})
                        </option>
                      ))}
                  </select>
                  <input
                    value={swapNote}
                    onChange={(e) => setSwapNote(e.target.value)}
                    placeholder="Reason / note"
                    className="rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                  />
                  <GoldButton
                    disabled={busy || !swapTargetId}
                    onClick={() =>
                      void act(async () => {
                        await ajoFetch(`/rooms/${room.id}/swaps`, {
                          method: "POST",
                          body: { targetUserId: swapTargetId, note: swapNote },
                        });
                      }, "Turn swap proposed.")
                    }
                  >
                    Request Swap
                  </GoldButton>
                </div>

                {detail.swaps.map((sw) => (
                  <div
                    key={sw.id}
                    className="rounded-xl border border-slate-800 bg-[#070D19] p-3 text-xs space-y-2"
                  >
                    <p className="font-bold text-white">
                      Turn #{sw.requesterOriginalPeriod} ↔ Turn #
                      {sw.targetOriginalPeriod} · {sw.status}
                    </p>
                    {sw.status === "PENDING" || sw.status === "COUNTERED" ? (
                      <div className="flex flex-wrap gap-2">
                        <GoldButton
                          disabled={busy}
                          onClick={() =>
                            void act(
                              () =>
                                ajoFetch(`/swaps/${sw.id}/respond`, {
                                  method: "POST",
                                  body: { action: "ACCEPT" },
                                }),
                              "Turn swap accepted!"
                            )
                          }
                          className="!min-h-8"
                        >
                          Accept Swap
                        </GoldButton>
                        <NavyButton
                          disabled={busy}
                          onClick={() =>
                            void act(
                              () =>
                                ajoFetch(`/swaps/${sw.id}/respond`, {
                                  method: "POST",
                                  body: { action: "DECLINE" },
                                }),
                              "Swap declined without penalty."
                            )
                          }
                          className="!min-h-8"
                        >
                          Decline
                        </NavyButton>
                      </div>
                    ) : null}
                  </div>
                ))}
              </AjoCard>

              <AjoCard className="space-y-3">
                <h2 className="text-base font-extrabold text-white">
                  Ajo Flex Payout Sharing
                </h2>
                <div className="space-y-2 text-xs">
                  <select
                    value={flexTargetId}
                    onChange={(e) => setFlexTargetId(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                  >
                    <option value="">Choose partner member...</option>
                    {detail.members
                      .filter((m) => m.membership.payoutPosition)
                      .map((m) => (
                        <option key={m.profile.id} value={m.profile.id}>
                          {m.profile.displayName} (Period #
                          {m.membership.payoutPosition})
                        </option>
                      ))}
                  </select>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={flexType}
                      onChange={(e) =>
                        setFlexType(
                          e.target.value as "RECIPROCAL" | "ONE_SIDED"
                        )
                      }
                      className="rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                    >
                      <option value="RECIPROCAL">Reciprocal Split</option>
                      <option value="ONE_SIDED">One-Sided Share</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={95}
                      value={flexReqPct}
                      onChange={(e) => setFlexReqPct(Number(e.target.value))}
                      className="w-24 rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                    />
                    {flexType === "RECIPROCAL" ? (
                      <input
                        type="number"
                        min={1}
                        max={95}
                        value={flexRecipPct}
                        onChange={(e) => setFlexRecipPct(Number(e.target.value))}
                        className="w-24 rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                      />
                    ) : null}
                    <GoldButton
                      disabled={busy || !flexTargetId}
                      onClick={() =>
                        void act(
                          () =>
                            ajoFetch(`/rooms/${room.id}/flex`, {
                              method: "POST",
                              body: {
                                targetUserId: flexTargetId,
                                agreementType: flexType,
                                requestedPercentOfTarget: flexReqPct,
                                reciprocalPercentOfRequester: flexRecipPct,
                              },
                            }),
                          "Ajo Flex offer sent."
                        )
                      }
                    >
                      Propose Flex
                    </GoldButton>
                  </div>

                  {detail.flexAgreements.map((ag) => (
                    <div
                      key={ag.id}
                      className="rounded-xl border border-slate-800 bg-[#070D19] p-3 space-y-2"
                    >
                      <p className="font-bold text-white">
                        {ag.agreementType} · {ag.requestedPercentOfTarget}% on Round #
                        {ag.targetPeriodIndex} · {ag.status}
                      </p>
                      {ag.status === "PENDING" || ag.status === "COUNTERED" ? (
                        <div className="flex gap-2">
                          <GoldButton
                            disabled={busy}
                            onClick={() =>
                              void act(
                                () =>
                                  ajoFetch(`/flex/${ag.id}/respond`, {
                                    method: "POST",
                                    body: { action: "ACCEPT" },
                                  }),
                                "Ajo Flex agreement locked!"
                              )
                            }
                            className="!min-h-8"
                          >
                            Accept
                          </GoldButton>
                          <NavyButton
                            disabled={busy}
                            onClick={() =>
                              void act(
                                () =>
                                  ajoFetch(`/flex/${ag.id}/respond`, {
                                    method: "POST",
                                    body: { action: "DECLINE" },
                                  }),
                                "Declined."
                              )
                            }
                            className="!min-h-8"
                          >
                            Decline
                          </NavyButton>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </AjoCard>

              <AjoCard className="lg:col-span-2 space-y-3">
                <h2 className="text-base font-extrabold text-white">
                  Voluntary Payout Deferrals
                </h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  <input
                    value={deferralNote}
                    onChange={(e) => setDeferralNote(e.target.value)}
                    placeholder="Reason for offering to defer your payout later..."
                    className="flex-1 min-w-52 rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                  />
                  <NavyButton
                    disabled={busy}
                    onClick={() =>
                      void act(
                        () =>
                          ajoFetch(`/rooms/${room.id}/deferrals`, {
                            method: "POST",
                            body: { note: deferralNote },
                          }),
                        "Deferral request broadcast to volunteers."
                      )
                    }
                  >
                    Request Deferral
                  </NavyButton>
                </div>
                {detail.deferrals.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-xl border border-slate-800 bg-[#070D19] p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      Period #{d.originalPeriodIndex} · {d.status} ({d.note})
                    </span>
                    {d.status === "OPEN" ? (
                      <GoldButton
                        disabled={busy}
                        onClick={() =>
                          void act(
                            () =>
                              ajoFetch(`/deferrals/${d.id}/volunteer`, {
                                method: "POST",
                                body: {},
                              }),
                            "Volunteer swap executed!"
                          )
                        }
                        className="!min-h-8"
                      >
                        Volunteer Turn Swap
                      </GoldButton>
                    ) : null}
                  </div>
                ))}
              </AjoCard>
            </div>
          ) : null}

          {/* TAB: RESCUE SEAT & RENEWAL */}
          {tab === "rescue_renewal" ? (
            <div className="grid gap-5 lg:grid-cols-2">
              <AjoCard className="space-y-3">
                <div className="flex items-center gap-2 text-[#F5D061]">
                  <HeartHandshake className="h-4 w-4" />
                  <h2 className="text-base font-extrabold text-white">
                    Ajo Rescue Seat
                  </h2>
                </div>
                <p className="text-xs text-slate-300">
                  List your un-collected active seat for a verified replacement
                  member with full settlement transparency.
                </p>
                <div className="flex flex-wrap gap-2 text-xs">
                  <input
                    type="number"
                    placeholder="Optional custom settlement ask (TRC)"
                    value={rescueAsk ?? ""}
                    onChange={(e) =>
                      setRescueAsk(
                        e.target.value ? Number(e.target.value) : undefined
                      )
                    }
                    className="flex-1 rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                  />
                  <GoldButton
                    disabled={busy}
                    onClick={() =>
                      void act(
                        () =>
                          ajoFetch(`/rooms/${room.id}/rescue-seat`, {
                            method: "POST",
                            body: { proposedSettlementCoins: rescueAsk },
                          }),
                        "Seat listed on Ajo Rescue Marketplace."
                      )
                    }
                  >
                    List My Seat
                  </GoldButton>
                </div>
              </AjoCard>

              <AjoCard className="space-y-3">
                <div className="flex items-center gap-2 text-[#F5D061]">
                  <Sparkles className="h-4 w-4" />
                  <h2 className="text-base font-extrabold text-white">
                    Cycle Continuation, Renewal & Upgrade
                  </h2>
                </div>
                <p className="text-xs text-slate-300">
                  Even 1 returning member can keep this permanent room identity open
                  for Cycle #{room.currentCycleNumber + 1} while recruiting open seats.
                </p>
                <div className="flex flex-wrap gap-2 text-xs">
                  <input
                    type="number"
                    value={renewalAmount ?? room.contributionAmountCoins}
                    onChange={(e) => setRenewalAmount(Number(e.target.value))}
                    className="w-36 rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                  />
                  <GoldButton
                    disabled={busy}
                    onClick={() =>
                      void act(
                        () =>
                          ajoFetch(`/rooms/${room.id}/renewal`, {
                            method: "POST",
                            body: {
                              continueNextCycle: true,
                              proposedAmountCoins: renewalAmount,
                            },
                          }),
                        "Saved decision to continue."
                      )
                    }
                  >
                    Continue Next Cycle
                  </GoldButton>
                  <NavyButton
                    disabled={busy}
                    onClick={() =>
                      void act(
                        () =>
                          ajoFetch(`/rooms/${room.id}/renewal`, {
                            method: "POST",
                            body: { action: "LAUNCH" },
                          }),
                        "Next cycle launched preserving permanent room history!"
                      )
                    }
                  >
                    Launch Cycle #{room.currentCycleNumber + 1}
                  </NavyButton>
                </div>

                <div className="border-t border-slate-800 pt-3 space-y-2 text-xs">
                  <p className="font-bold text-slate-300">
                    Or Branch Linked Sister Upgrade Circle
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={sisterName}
                      onChange={(e) => setSisterName(e.target.value)}
                      placeholder="Sister room name"
                      className="flex-1 rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                    />
                    <input
                      type="number"
                      value={sisterAmount}
                      onChange={(e) => setSisterAmount(Number(e.target.value))}
                      className="w-28 rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-white"
                    />
                    <NavyButton
                      disabled={busy || !sisterName.trim()}
                      onClick={() =>
                        void act(
                          () =>
                            ajoFetch(`/rooms/${room.id}/renewal`, {
                              method: "POST",
                              body: {
                                action: "CREATE_SISTER_ROOM",
                                name: sisterName,
                                contributionAmountCoins: sisterAmount,
                                frequency: ContributionFrequency.WEEKLY,
                              },
                            }),
                          "Linked sister circle created."
                        )
                      }
                    >
                      Branch Sister Room
                    </NavyButton>
                  </div>
                </div>
              </AjoCard>
            </div>
          ) : null}

          {/* TAB: CYCLE-ISOLATED REALTIME CHAT */}
          {tab === "chat" ? (
            <AjoCard className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-white">
                    Cycle #{chatCycle} Private Room Chat
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Strictly isolated to participants of Cycle #{chatCycle}. Historical
                    cycles remain separate.
                  </p>
                </div>
                {detail.pastCycleNumbers.length > 1 ? (
                  <select
                    aria-label="Select chat cycle"
                    value={chatCycle}
                    onChange={(e) => void handleSwitchChatCycle(Number(e.target.value))}
                    className="rounded-xl border border-slate-700 bg-[#070D19] px-3 py-1.5 text-xs text-white"
                  >
                    {detail.pastCycleNumbers.map((cn) => (
                      <option key={cn} value={cn}>
                        Cycle #{cn}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              {!detail.isViewerMember ? (
                <p className="text-xs text-amber-300 py-4">
                  Private chat is inaccessible unless you participate in this room cycle.
                </p>
              ) : (
                <>
                  <div className="max-h-96 overflow-y-auto space-y-2 rounded-xl bg-[#070D19] p-3">
                    {chatMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl px-3 py-2 text-xs ${
                          m.messageType !== "USER"
                            ? "border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#F5D061]"
                            : "border border-slate-800 bg-[#0E1729] text-slate-100"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className="font-bold">
                            {m.senderDisplayName || "TRC Ajo System"}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {formatShortDate(m.createdAt)}
                          </span>
                        </div>
                        <p>{m.body}</p>
                      </div>
                    ))}
                    {chatMessages.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-6">
                        No messages yet in Cycle #{chatCycle}.
                      </p>
                    ) : null}
                  </div>
                  <form onSubmit={handleSendChat} className="flex gap-2">
                    <input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={`Message Cycle #${chatCycle} members...`}
                      className="flex-1 rounded-xl border border-slate-700 bg-[#070D19] px-3.5 py-2 text-xs sm:text-sm text-white"
                    />
                    <GoldButton type="submit" disabled={!chatInput.trim()}>
                      <Send className="h-3.5 w-3.5" /> Send
                    </GoldButton>
                  </form>
                </>
              )}
            </AjoCard>
          ) : null}
        </>
      )}

      {showShare ? (
        <ShareRoomModal
          roomName={room.name}
          roomCode={room.roomCode}
          shareUrlPath={detail.shareUrlPath}
          onClose={() => setShowShare(false)}
        />
      ) : null}
    </div>
  );
}
