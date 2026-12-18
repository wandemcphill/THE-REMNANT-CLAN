"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Calculator,
  CheckCircle2,
  Download,
  HeartHandshake,
  LayoutDashboard,
  PlusCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import {
  AjoVerificationPill,
  AjoCard,
  GoldButton,
  GreenStarsPill,
  LiveFinancialsNotice,
  MaturityBadge,
  NavyButton,
  RestrictionPill,
  RoomStatusPill,
} from "./DesignSystem";
import { PlannerCompareModal } from "./PlannerCompareModal";
import { ajoFetch, formatShortDate, formatTrcAmount } from "./api";
import {
  ContributionFrequency,
  type AjoNotification,
  type AjoRestriction,
  type AjoRole,
  type ContributionObligation,
  type NotificationPreferences,
  type PublicRoomPreview,
  type PublicUserProfile,
  type RescueSeatMarketplaceItem,
  type RestrictionAppeal,
  type RoomTemplate,
  type WalletAccountSummary,
} from "@/lib/ajo/types";
import { calculatePoolBreakdown } from "@/lib/ajo/financial";

type TabId =
  | "home"
  | "explore"
  | "create"
  | "rescue"
  | "trust"
  | "alerts";

interface OverviewPayload {
  authenticated: boolean;
  featureEnabled: boolean;
  liveFinancialsEnabled: boolean;
  actor: {
    userId: string;
    username: string;
    displayName: string;
    ajoRole: AjoRole;
  } | null;
  templates: RoomTemplate[];
  marketplaceRooms: PublicRoomPreview[];
  myRooms?: PublicRoomPreview[];
  profile?: PublicUserProfile | null;
  wallet?: WalletAccountSummary;
  upcomingObligations?: ContributionObligation[];
  notifications?: AjoNotification[];
  preferences?: NotificationPreferences;
  restrictions?: AjoRestriction[];
  appeals?: RestrictionAppeal[];
  openRescueSeats?: RescueSeatMarketplaceItem[];
}

export function AjoHubClient() {
  const [tab, setTab] = useState<TabId>("home");
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [freqFilter, setFreqFilter] = useState<string>("ALL");
  const [showPlanner, setShowPlanner] = useState(false);

  // Create room form state
  const [roomName, setRoomName] = useState("");
  const [roomDesc, setRoomDesc] = useState("");
  const [category, setCategory] = useState("weekly_savers");
  const [amount, setAmount] = useState(5000);
  const [frequency, setFrequency] = useState<ContributionFrequency>(
    ContributionFrequency.WEEKLY
  );
  const [customDays, setCustomDays] = useState(10);
  const [memberCount, setMemberCount] = useState(5);
  const [graceHours, setGraceHours] = useState(48);
  const [creating, setCreating] = useState(false);

  // Appeal form state
  const [appealRestrId, setAppealRestrId] = useState("");
  const [appealStatement, setAppealStatement] = useState("");
  const [appealEvidence, setAppealEvidence] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await ajoFetch<OverviewPayload>("/overview");
      setData(payload);
      if (
        payload.restrictions &&
        payload.restrictions.length > 0 &&
        !appealRestrId
      ) {
        setAppealRestrId(payload.restrictions[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load TRC Ajo.");
    } finally {
      setLoading(false);
    }
  }, [appealRestrId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleStartDiditVerification() {
    setError(null);
    setNotice(null);
    try {
      const res = await ajoFetch<{ url: string }>("/verification", {
        method: "POST",
        body: { action: "start_didit" },
      });
      if (res.url) window.location.assign(res.url);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Automated verification is currently unavailable."
      );
    }
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await ajoFetch<{ room: { id: string; name: string } }>("/rooms", {
        method: "POST",
        body: {
          name: roomName,
          description: roomDesc,
          category,
          contributionAmountCoins: amount,
          frequency,
          customIntervalDays:
            frequency === ContributionFrequency.CUSTOM ? customDays : undefined,
          maxParticipants: memberCount,
          gracePeriodHours: graceHours,
        },
      });
      setNotice(`Room "${res.room.name}" is now live in the marketplace.`);
      setRoomName("");
      setRoomDesc("");
      setTab("explore");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create room.");
    } finally {
      setCreating(false);
    }
  }

  async function handleSubmitAppeal(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await ajoFetch("/appeals", {
        method: "POST",
        body: {
          restrictionId: appealRestrId,
          statement: appealStatement,
          evidenceSummary: appealEvidence,
        },
      });
      setNotice("Appeal submitted to TRC Operations for audited review.");
      setAppealStatement("");
      setAppealEvidence("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit appeal.");
    }
  }

  async function handleAcceptRescue(listingId: string, settlementCoins: number) {
    setError(null);
    try {
      await ajoFetch(`/rescue-seats/${listingId}/accept`, {
        method: "POST",
        body: { settlementCoins },
      });
      setNotice("Rescue Seat transfer completed cleanly.");
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Rescue Seat transfer could not execute."
      );
    }
  }

  async function handleSavePref(
    key: keyof Omit<NotificationPreferences, "userId">,
    value: boolean
  ) {
    try {
      await ajoFetch("/notifications", {
        method: "PATCH",
        body: { preferences: { [key]: value } },
      });
      await load();
    } catch {
      // handled silently
    }
  }

  const previewPool = calculatePoolBreakdown(
    Math.max(100, Number(amount || 100)),
    Math.max(3, Math.min(24, Number(memberCount || 3)))
  );

  const filteredMarketplace = (data?.marketplaceRooms ?? []).filter((item) => {
    const matchesSearch =
      !searchQuery.trim() ||
      item.room.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.room.roomCode.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFreq =
      freqFilter === "ALL" || item.room.frequency === freqFilter;
    return matchesSearch && matchesFreq;
  });

  if (loading && !data) {
    return (
      <div className="trc-ajo-scope space-y-4">
        <div className="h-32 animate-pulse rounded-2xl bg-[#0E1729]" />
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="h-44 animate-pulse rounded-2xl bg-[#0E1729]" />
          <div className="h-44 animate-pulse rounded-2xl bg-[#0E1729]" />
          <div className="h-44 animate-pulse rounded-2xl bg-[#0E1729]" />
        </div>
      </div>
    );
  }

  return (
    <div className="trc-ajo-scope space-y-5 rounded-3xl bg-[#070D19] p-4 sm:p-6 text-slate-100 border border-[#1E293B]">
      {/* Hero Banner */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E293B] pb-5">
        <div className="space-y-1.5">
          <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[#D4AF37]">
            TRC Native Rotational Savings
          </p>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            TRC Ajo / Isusu Circles
          </h1>
          <p className="max-w-2xl text-xs sm:text-sm text-slate-300">
            Community rotational savings backed directly by your TRC Ordinary
            wallet, automated precommitted rotation, Ajo Flex payout sharing,
            and Rescue Seat safeguards.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <NavyButton onClick={() => setShowPlanner(true)}>
            <Calculator className="h-4 w-4 text-[#D4AF37]" /> Compare Plans
          </NavyButton>
          {data?.actor?.ajoRole === "OPS_AUDITOR" ? (
            <Link
              href="/admin/ajo"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-3.5 py-2 text-xs sm:text-sm font-extrabold text-[#F5D061] hover:bg-[#D4AF37]/25"
            >
              <ShieldAlert className="h-4 w-4" /> Ops Console
            </Link>
          ) : null}
          {!data?.authenticated ? (
            <Link
              href="/auth?mode=login&next=/ajo"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5D061] px-4 py-2 text-xs sm:text-sm font-black text-[#070D19]"
            >
              Sign in with TRC <ArrowRight className="h-4 w-4" />
            </Link>
          ) : null}
        </div>
      </div>

      <LiveFinancialsNotice
        liveFinancialsEnabled={Boolean(data?.liveFinancialsEnabled)}
      />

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

      {/* Navigation Tabs */}
      <nav
        aria-label="TRC Ajo sections"
        className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar"
      >
        {[
          { id: "home" as const, label: "Overview", icon: LayoutDashboard },
          { id: "explore" as const, label: "Room Marketplace", icon: Search },
          {
            id: "create" as const,
            label: "Create Circle",
            icon: PlusCircle,
            auth: true,
          },
          { id: "rescue" as const, label: "Rescue Seats", icon: HeartHandshake },
          { id: "trust" as const, label: "Trust & Appeals", icon: ShieldCheck, auth: true },
          { id: "alerts" as const, label: "Alerts", icon: Bell, auth: true },
        ]
          .filter((t) => !t.auth || data?.authenticated)
          .map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                  active
                    ? "bg-[#D4AF37] text-[#070D19]"
                    : "border border-[#1E293B] bg-[#0E1729] text-slate-300 hover:border-[#D4AF37]/50 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {item.label}
              </button>
            );
          })}
      </nav>

      {/* TAB: HOME / PERSONAL DASHBOARD */}
      {tab === "home" ? (
        <div className="space-y-5">
          {data?.authenticated && data.profile ? (
            <>
              <div className="grid gap-4 md:grid-cols-3">
                <AjoCard>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    TRC Ordinary Wallet
                  </p>
                  <p className="mt-1.5 text-2xl font-black text-[#F5D061]">
                    {formatTrcAmount(data.wallet?.availableCoins)}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Escrow Held:{" "}
                    <span className="text-slate-200 font-semibold">
                      {formatTrcAmount(data.wallet?.reservedCoins)}
                    </span>
                  </p>
                  <div className="mt-3 flex gap-2 text-xs">
                    <Link
                      href="/marketplace/buy"
                      className="text-emerald-300 font-bold hover:underline"
                    >
                      Fund via TRC P2P →
                    </Link>
                  </div>
                </AjoCard>

                <AjoCard>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Trust & Reputation
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <GreenStarsPill stars={data.profile.reputation.greenAjoStars} />
                    <span className="rounded-full border border-slate-700 bg-[#070D19] px-2.5 py-0.5 text-[11px] font-bold text-slate-200">
                      Trust Score {data.profile.reputation.trustScore}/100
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-300">
                    {data.profile.reputation.completedCyclesCount} completed clean cycle(s) ·{" "}
                    {data.profile.reputation.completedCommitmentsCount} paid contributions
                  </p>
                </AjoCard>

                <AjoCard>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    TRC Identity Status
                  </p>
                  <div className="mt-2">
                    <AjoVerificationPill verification={data.profile.verification} />
                  </div>
                  {!data.profile.verification.verified ? (
                    <div className="mt-3">
                      <GoldButton
                        onClick={handleStartDiditVerification}
                        className="w-full !min-h-9"
                      >
                        Verify Identity (Didit Liveness)
                      </GoldButton>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-emerald-300/90">
                      Eligible for room participation according to maturity tier rules.
                    </p>
                  )}
                </AjoCard>
              </div>

              {(data.myRooms?.length ?? 0) > 0 ? (
                <div className="space-y-3">
                  <h2 className="text-base font-extrabold text-white">
                    Your Active & Historical Circles
                  </h2>
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {data.myRooms?.map((item) => (
                      <RoomPreviewCard key={item.room.id} preview={item} />
                    ))}
                  </div>
                </div>
              ) : (
                <AjoCard className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-white">
                      You have not joined an Ajo circle yet
                    </h2>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Browse open TRC Ajo circles or start a new community room with 3% flat pool fee.
                    </p>
                  </div>
                  <GoldButton onClick={() => setTab("explore")}>
                    Browse Marketplace
                  </GoldButton>
                </AjoCard>
              )}

              {(data.upcomingObligations?.length ?? 0) > 0 ? (
                <AjoCard className="space-y-3">
                  <h2 className="text-base font-extrabold text-white">
                    Upcoming Contributions
                  </h2>
                  <div className="divide-y divide-slate-800">
                    {data.upcomingObligations?.slice(0, 5).map((o) => (
                      <div
                        key={o.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-bold text-white">
                            Round #{o.periodIndex} · Cycle {o.cycleNumber}
                          </p>
                          <p className="text-slate-400">
                            Due {formatShortDate(o.dueDate)} · Grace ends{" "}
                            {formatShortDate(o.graceDeadline)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-black text-[#F5D061]">
                            {formatTrcAmount(o.amountCoins)}
                          </span>
                          <Link
                            href={`/ajo/rooms/${o.roomId}`}
                            className="rounded-lg border border-slate-700 px-2.5 py-1 font-bold text-slate-200 hover:border-[#D4AF37]"
                          >
                            Open Room
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                </AjoCard>
              ) : null}
            </>
          ) : (
            <AjoCard className="space-y-4">
              <div className="flex items-center gap-2 text-[#F5D061]">
                <Sparkles className="h-5 w-5" />
                <h2 className="text-base font-black text-white">
                  Transparent Group Savings Native to The Remnant Clan
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Sign in with your existing TRC account to check your verification
                status, join open Ajo rooms using your TRC Ordinary wallet, propose
                turn swaps or Ajo Flex payout sharing, and access cycle-isolated
                member chat. Unauthenticated visitors can inspect safe room previews
                and compare savings plans below.
              </p>
              <div className="grid gap-2.5 sm:grid-cols-3 text-xs pt-1">
                <div className="rounded-xl border border-emerald-500/25 bg-[#070D19] p-3">
                  <p className="font-extrabold text-emerald-300">1. Pick a Circle</p>
                  <p className="mt-0.5 text-slate-400">
                    Compare weekly, bi-weekly, or monthly templates and open public circles.
                  </p>
                </div>
                <div className="rounded-xl border border-[#D4AF37]/25 bg-[#070D19] p-3">
                  <p className="font-extrabold text-[#F5D061]">2. Precommitted Rotation</p>
                  <p className="mt-0.5 text-slate-400">
                    Every cycle locks verifiable payout ordering with transparent 3% pool fee math.
                  </p>
                </div>
                <div className="rounded-xl border border-sky-400/25 bg-[#070D19] p-3">
                  <p className="font-extrabold text-sky-300">3. Flex &amp; Rescue Safety</p>
                  <p className="mt-0.5 text-slate-400">
                    Ajo Flex payout sharing, turn swaps, and Rescue Seat transfers protect groups.
                  </p>
                </div>
              </div>
            </AjoCard>
          )}

          {/* Featured Open Public Marketplace Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-white">
                Public Room Previews
              </h2>
              <button
                type="button"
                onClick={() => setTab("explore")}
                className="text-xs font-bold text-[#F5D061] hover:underline cursor-pointer"
              >
                View All ({data?.marketplaceRooms.length ?? 0}) →
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {(data?.marketplaceRooms ?? []).slice(0, 6).map((item) => (
                <RoomPreviewCard key={item.room.id} preview={item} />
              ))}
              {(data?.marketplaceRooms ?? []).length === 0 ? (
                <AjoCard className="md:col-span-2 lg:col-span-3 text-center py-8 text-xs text-slate-400">
                  No public Ajo circles created yet. Signed-in verified members can
                  create the first circle anytime.
                </AjoCard>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB: EXPLORE MARKETPLACE */}
      {tab === "explore" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <input
              type="search"
              placeholder="Search room name or TRC-AJO code..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1 min-w-52 rounded-xl border border-slate-700 bg-[#0E1729] px-3.5 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500"
            />
            <select
              aria-label="Filter by frequency"
              value={freqFilter}
              onChange={(e) => setFreqFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-[#0E1729] px-3 py-2 text-xs sm:text-sm text-white"
            >
              <option value="ALL">All Cadences</option>
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="BIWEEKLY">Bi-Weekly</option>
              <option value="MONTHLY">Monthly</option>
            </select>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredMarketplace.map((item) => (
              <RoomPreviewCard key={item.room.id} preview={item} />
            ))}
          </div>
        </div>
      ) : null}

      {/* TAB: CREATE CIRCLE */}
      {tab === "create" && data?.authenticated ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <AjoCard className="lg:col-span-2">
            <h2 className="text-lg font-extrabold text-white mb-3">
              Launch a New TRC Ajo Room
            </h2>
            <p className="text-xs text-slate-300 mb-4">
              Creators receive zero special financial powers or payout-order
              overrides. Every rotation is precommitted and shuffled cryptographically
              upon full lock.
            </p>
            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs text-slate-300">
                  Circle Name
                  <input
                    required
                    minLength={3}
                    maxLength={100}
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="e.g. Lagos Traders Weekly Circle"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Category
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-sm text-white"
                  >
                    <option value="weekly_savers">Weekly Savers</option>
                    <option value="monthly_savers">Monthly Savers</option>
                    <option value="business_traders">Business & Traders</option>
                    <option value="salary_earners">Salary Earners</option>
                    <option value="high_value">High-Value Circle</option>
                    <option value="diaspora_circle">Diaspora Circle</option>
                    <option value="starter_newbies">Starter Newbies</option>
                  </select>
                </label>
              </div>

              <label className="block text-xs text-slate-300">
                Description & Rules Summary
                <textarea
                  rows={2}
                  value={roomDesc}
                  onChange={(e) => setRoomDesc(e.target.value)}
                  placeholder="Describe purpose, payout cadence, and expectations..."
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-sm text-white"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block text-xs text-slate-300">
                  Contribution (TRC Coin)
                  <input
                    type="number"
                    min={100}
                    step={500}
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-sm font-bold text-[#F5D061]"
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Seats (3–24)
                  <input
                    type="number"
                    min={3}
                    max={24}
                    value={memberCount}
                    onChange={(e) => setMemberCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-sm font-bold text-white"
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Frequency
                  <select
                    value={frequency}
                    onChange={(e) =>
                      setFrequency(e.target.value as ContributionFrequency)
                    }
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-sm text-white"
                  >
                    <option value={ContributionFrequency.DAILY}>Daily</option>
                    <option value={ContributionFrequency.WEEKLY}>Weekly</option>
                    <option value={ContributionFrequency.BIWEEKLY}>
                      Bi-Weekly
                    </option>
                    <option value={ContributionFrequency.MONTHLY}>Monthly</option>
                    <option value={ContributionFrequency.CUSTOM}>Custom</option>
                  </select>
                </label>
              </div>

              {frequency === ContributionFrequency.CUSTOM ? (
                <label className="block text-xs text-slate-300">
                  Custom Interval Days
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={customDays}
                    onChange={(e) => setCustomDays(Number(e.target.value))}
                    className="mt-1 w-40 rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-sm text-white"
                  />
                </label>
              ) : null}

              <label className="block text-xs text-slate-300">
                Grace Period (Hours before Yellow/Red default evaluation)
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={graceHours}
                  onChange={(e) => setGraceHours(Number(e.target.value))}
                  className="mt-1 w-40 rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-sm text-white"
                />
              </label>

              <div className="rounded-xl border border-slate-800 bg-[#070D19] p-3.5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Gross Pool per Round:</span>
                  <span className="font-bold text-white">
                    {formatTrcAmount(previewPool.grossPoolCoins)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">TRC Service Fee (3% Flat):</span>
                  <span className="font-bold text-amber-300">
                    -{formatTrcAmount(previewPool.serviceFeeCoins)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-800 pt-1">
                  <span className="font-bold text-slate-200">
                    Net Distributable Payout:
                  </span>
                  <span className="font-black text-emerald-300">
                    {formatTrcAmount(previewPool.netPayoutCoins)}
                  </span>
                </div>
              </div>

              <GoldButton type="submit" disabled={creating} className="w-full">
                {creating ? "Creating Permanent Circle..." : "Create Ajo Room"}
              </GoldButton>
            </form>
          </AjoCard>

          <AjoCard className="space-y-3">
            <h3 className="text-sm font-extrabold text-[#F5D061]">
              Quick Starter Templates
            </h3>
            <div className="space-y-2.5">
              {(data.templates ?? []).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setRoomName(tpl.name);
                    setRoomDesc(tpl.description);
                    setAmount(tpl.defaultContributionCoins);
                    setMemberCount(tpl.defaultParticipants);
                    setFrequency(tpl.frequency);
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-[#070D19] p-3 text-left transition hover:border-[#D4AF37]/70 cursor-pointer"
                >
                  <p className="text-xs font-extrabold text-white">{tpl.name}</p>
                  <p className="mt-0.5 text-[11px] text-[#F5D061]">
                    {formatTrcAmount(tpl.defaultContributionCoins)} ·{" "}
                    {tpl.defaultParticipants} seats · {tpl.frequency}
                  </p>
                </button>
              ))}
            </div>
          </AjoCard>
        </div>
      ) : null}

      {/* TAB: RESCUE SEAT MARKETPLACE */}
      {tab === "rescue" ? (
        <div className="space-y-4">
          <AjoCard>
            <h2 className="text-base font-extrabold text-white">
              Ajo Rescue Seat Marketplace
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              Verified eligible members may assume an un-paid active seat with
              transparent settlement economics. Remaining cycle obligations
              transfer cleanly without penalizing existing room members.
            </p>
          </AjoCard>
          <div className="grid gap-4 md:grid-cols-2">
            {(data?.openRescueSeats ?? []).map((item) => (
              <AjoCard key={item.seat.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-black text-[#F5D061]">
                      Turn #{item.seat.payoutPosition} · {item.roomName}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Outgoing: {item.outgoingMemberName} ·{" "}
                      {formatTrcAmount(item.contributionAmountCoins)} /{" "}
                      {item.frequency}
                    </p>
                  </div>
                  <Link
                    href={`/ajo/rooms/${item.roomId}`}
                    className="text-xs font-bold text-slate-300 underline"
                  >
                    Room
                  </Link>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#070D19] p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Settlement Ask:</span>
                    <span className="font-bold text-white">
                      {formatTrcAmount(item.seat.proposedSettlementCoins)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Remaining Future Dues:</span>
                    <span className="text-slate-200">
                      {formatTrcAmount(item.seat.remainingContributionsCoins)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Expected Net Payout:</span>
                    <span className="font-black text-emerald-300">
                      {formatTrcAmount(item.seat.futureNetPayoutCoins)}
                    </span>
                  </div>
                </div>

                {item.viewerEligible ? (
                  <GoldButton
                    onClick={() =>
                      void handleAcceptRescue(
                        item.seat.id,
                        item.seat.proposedSettlementCoins
                      )
                    }
                    className="w-full"
                  >
                    Accept Settlement & Assume Seat
                  </GoldButton>
                ) : (
                  <p className="text-[11px] text-amber-300">
                    {item.viewerIneligibilityReason || "Ineligible for transfer."}
                  </p>
                )}
              </AjoCard>
            ))}
            {(data?.openRescueSeats ?? []).length === 0 ? (
              <AjoCard className="md:col-span-2 text-center py-8 text-xs text-slate-400">
                No open Rescue Seat listings right now.
              </AjoCard>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* TAB: TRUST & APPEALS */}
      {tab === "trust" && data?.authenticated ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <AjoCard className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-white">
                Restrictions & Historical Record
              </h2>
              <a
                href="/api/ajo/statement"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070D19] px-3 py-1.5 text-xs font-bold text-[#F5D061] hover:border-[#D4AF37]"
              >
                <Download className="h-3.5 w-3.5" /> CSV Statement
              </a>
            </div>
            {(data.restrictions ?? []).map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-slate-800 bg-[#070D19] p-3 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <RestrictionPill restriction={r} />
                  <span className="text-[11px] font-bold text-slate-400">
                    {r.active ? "Active" : "Resolved (History Preserved)"}
                  </span>
                </div>
                <p className="text-slate-200">{r.description}</p>
                {r.maxAllowedContributionCoins !== null ? (
                  <p className="text-amber-300">
                    Ceiling: {formatTrcAmount(r.maxAllowedContributionCoins)} / period
                  </p>
                ) : null}
              </div>
            ))}
            {(data.restrictions ?? []).length === 0 ? (
              <p className="text-xs text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> Clean Ajo standing — zero active or
                historical restrictions.
              </p>
            ) : null}
          </AjoCard>

          <AjoCard className="space-y-3">
            <h2 className="text-base font-extrabold text-white">
              Submit Restriction Appeal
            </h2>
            <form onSubmit={handleSubmitAppeal} className="space-y-3">
              <label className="block text-xs text-slate-300">
                Select Restriction
                <select
                  value={appealRestrId}
                  onChange={(e) => setAppealRestrId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-xs text-white"
                >
                  <option value="">Choose restriction...</option>
                  {(data.restrictions ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.severity} — {r.description.slice(0, 48)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-slate-300">
                Statement (min 5 characters)
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={appealStatement}
                  onChange={(e) => setAppealStatement(e.target.value)}
                  placeholder="Explain settlement steps taken or circumstances..."
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="block text-xs text-slate-300">
                Evidence Summary (optional reference note)
                <input
                  value={appealEvidence}
                  onChange={(e) => setAppealEvidence(e.target.value)}
                  placeholder="e.g. TRC Ledger Txn reference or payment note"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-[#070D19] px-3 py-2 text-xs text-white"
                />
              </label>
              <GoldButton
                type="submit"
                disabled={!appealRestrId || appealStatement.trim().length < 5}
                className="w-full"
              >
                Submit Appeal to TRC Ops
              </GoldButton>
            </form>

            {(data.appeals ?? []).length > 0 ? (
              <div className="border-t border-slate-800 pt-3 space-y-2">
                <p className="text-xs font-bold text-slate-400">Submitted Appeals</p>
                {data.appeals?.map((ap) => (
                  <div
                    key={ap.id}
                    className="rounded-lg bg-[#070D19] p-2.5 text-xs space-y-0.5"
                  >
                    <p className="font-bold text-white">Status: {ap.status}</p>
                    <p className="text-slate-300">{ap.statement}</p>
                    {ap.resolutionNotes ? (
                      <p className="text-[#F5D061]">Ops: {ap.resolutionNotes}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </AjoCard>
        </div>
      ) : null}

      {/* TAB: NOTIFICATIONS & PREFERENCES */}
      {tab === "alerts" && data?.authenticated ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <AjoCard className="lg:col-span-2 space-y-2.5">
            <h2 className="text-base font-extrabold text-white">
              Recent Ajo Notifications
            </h2>
            {(data.notifications ?? []).map((n) => (
              <div
                key={n.id}
                className="rounded-xl border border-slate-800 bg-[#070D19] p-3 text-xs space-y-1"
              >
                <div className="flex justify-between gap-2">
                  <p className="font-bold text-white">{n.title}</p>
                  <span className="text-[11px] text-slate-400">
                    {formatShortDate(n.createdAt)}
                  </span>
                </div>
                <p className="text-slate-300">{n.body}</p>
              </div>
            ))}
            {(data.notifications ?? []).length === 0 ? (
              <p className="text-xs text-slate-400">No notifications recorded yet.</p>
            ) : null}
          </AjoCard>

          <AjoCard className="space-y-3">
            <h3 className="text-sm font-extrabold text-white">
              Notification Preferences
            </h3>
            {data.preferences ? (
              <div className="space-y-2.5 text-xs">
                {(
                  [
                    ["contributions", "Contribution reminders & results"],
                    ["payouts", "Payout availability & releases"],
                    ["swapsAndFlex", "Turn swaps, deferrals & Ajo Flex"],
                    ["roomActivity", "Room lock, Rescue Seat & renewals"],
                    ["trustAndAppeals", "Trust standing & appeal updates"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-slate-200">{label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(data.preferences?.[key])}
                      onChange={(e) => void handleSavePref(key, e.target.checked)}
                      className="h-4 w-4 accent-[#D4AF37]"
                    />
                  </label>
                ))}
              </div>
            ) : null}
          </AjoCard>
        </div>
      ) : null}

      {showPlanner ? (
        <PlannerCompareModal onClose={() => setShowPlanner(false)} />
      ) : null}
    </div>
  );
}

function RoomPreviewCard({ preview }: { preview: PublicRoomPreview }) {
  const { room } = preview;
  return (
    <AjoCard className="flex flex-col justify-between gap-4 hover:border-[#D4AF37]/50 transition">
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <RoomStatusPill status={room.recruitmentStatus} />
          <MaturityBadge level={room.reputation.maturityLevel} />
        </div>
        <div>
          <p className="font-mono text-[11px] font-bold text-[#D4AF37]">
            {room.roomCode}
          </p>
          <h3 className="text-base font-extrabold text-white">{room.name}</h3>
          {room.description ? (
            <p className="mt-1 line-clamp-2 text-xs text-slate-400">
              {room.description}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-3">
        <div className="rounded-xl border border-slate-800 bg-[#070D19] p-3 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-slate-400">Contribution</span>
            <span className="font-black text-[#F5D061]">
              {formatTrcAmount(room.contributionAmountCoins)} / {room.frequency}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Net Payout (after 3% fee)</span>
            <span className="font-bold text-emerald-300">
              {formatTrcAmount(preview.netPayoutCoins)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Occupancy</span>
            <span className="font-bold text-slate-200 inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-[#D4AF37]" />
              {preview.occupiedSlots} / {room.maxParticipants}
            </span>
          </div>
        </div>

        <Link
          href={preview.shareUrlPath}
          className="inline-flex w-full min-h-10 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5D061] px-4 py-2 text-xs font-black text-[#070D19] hover:brightness-105"
        >
          Open Permanent Room <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </AjoCard>
  );
}
