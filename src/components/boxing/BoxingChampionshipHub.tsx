"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import type {
  BoxingCatalogItem,
  BoxingSettings,
  BoxerBodyType,
  BoxerGender,
  BoxerStance,
  CompetitionFormat,
  FighterAppearance,
  FighterRecord,
  FightingStyle,
  MatchSummary,
  SubAttributeKey,
  TournamentSummary,
  UserInventoryItem,
} from "@/lib/boxing/types";
import {
  ATTRIBUTE_GROUPS,
  BODY_TYPE_MODIFIERS,
  FIGHTING_STYLE_INFO,
  MAX_ATTRIBUTE_VALUE,
  MAX_SAVED_FIGHTERS,
  SUB_ATTRIBUTE_LABELS,
  TECHNIQUE_CATALOG,
  calculateUpgradeCost,
  canUnlockThirdSlotViaProgression,
  computeAttributeGroups,
  computeOverallRating,
} from "@/lib/boxing/rules";
import { SKIN_TONES } from "@/lib/boxing/validation";
import type { QualityTier } from "@/games/trc-boxing/engine/QualityManager";
import type {
  BoxingBoutSetup,
  BoxingRingId,
  BoxingMatchResultSubmission,
  TrcBoxingPlatformBridge,
} from "@/games/trc-boxing/integration/TrcBoxingBridge";

const TrcBoxingGame = dynamic(
  () => import("@/games/trc-boxing/TrcBoxingGame").then((m) => m.TrcBoxingGame),
  { ssr: false },
);

const FighterPreviewCanvas = dynamic(
  () =>
    import("@/games/trc-boxing/characters/FighterPreviewCanvas").then(
      (m) => m.FighterPreviewCanvas,
    ),
  { ssr: false },
);

type HubTab = "arena" | "roster" | "gym" | "shop" | "tournaments";

interface CpuChallenger {
  id: string;
  name: string;
  nickname: string;
  gender: BoxerGender;
  heightCm: number;
  bodyType: BoxerBodyType;
  fightingStyle: FightingStyle;
  stance: BoxerStance;
  rating: number;
  rounds: number;
  shortsColor: string;
  glovesColor: string;
  skinHex: string;
  hairId: FighterAppearance["hairId"];
  entranceOutfit: FighterAppearance["entranceOutfit"];
}

const CPU_CHALLENGERS: readonly CpuChallenger[] = [
  {
    id: "cpu_eko_spark",
    name: "Tunde 'Spark' Balogun",
    nickname: "Eko Blitz",
    gender: "male",
    heightCm: 175,
    bodyType: "welter_athletic",
    fightingStyle: "out_boxer",
    stance: "orthodox",
    rating: 62,
    rounds: 3,
    shortsColor: "#0284c7",
    glovesColor: "#1d4ed8",
    skinHex: "#6f412a",
    hairId: "short",
    entranceOutfit: "none",
  },
  {
    id: "cpu_kano_anvil",
    name: "Musa 'Anvil' Danjuma",
    nickname: "Northern Hammer",
    gender: "male",
    heightCm: 192,
    bodyType: "heavyweight_power",
    fightingStyle: "slugger",
    stance: "orthodox",
    rating: 72,
    rounds: 3,
    shortsColor: "#7f1d1d",
    glovesColor: "#991b1b",
    skinHex: "#5a3423",
    hairId: "none",
    entranceOutfit: "none",
  },
  {
    id: "cpu_ada_storm",
    name: "Adaeze 'Tempest' Okafor",
    nickname: "Enugu Cyclone",
    gender: "female",
    heightCm: 168,
    bodyType: "lean_flyweight",
    fightingStyle: "swarmer",
    stance: "southpaw",
    rating: 76,
    rounds: 3,
    shortsColor: "#7e22ce",
    glovesColor: "#a21caf",
    skinHex: "#74452e",
    hairId: "ponytail",
    entranceOutfit: "none",
  },
  {
    id: "cpu_soho_phantom",
    name: "Callum 'Phantom' Ward",
    nickname: "Soho Velvet",
    gender: "male",
    heightCm: 181,
    bodyType: "middleweight_balanced",
    fightingStyle: "counter_puncher",
    stance: "southpaw",
    rating: 82,
    rounds: 5,
    shortsColor: "#065f46",
    glovesColor: "#047857",
    skinHex: "#e9c4ae",
    hairId: "short",
    entranceOutfit: "none",
  },
  {
    id: "cpu_champ_crown",
    name: "Kofi 'Sovereign' Mensah",
    nickname: "Undisputed Boss",
    gender: "male",
    heightCm: 186,
    bodyType: "middleweight_balanced",
    fightingStyle: "boxer_puncher",
    stance: "orthodox",
    rating: 89,
    rounds: 5,
    shortsColor: "#b45309",
    glovesColor: "#ca8a04",
    skinHex: "#5a3423",
    hairId: "afro",
    entranceOutfit: "royal_robe",
  },
];

function newClientIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `trc_bx_${globalThis.crypto.randomUUID()}`;
  }
  return `trc_bx_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function BoxingChampionshipHub() {
  const [tab, setTab] = useState<HubTab>("arena");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const [settings, setSettings] = useState<BoxingSettings | null>(null);
  const [fighters, setFighters] = useState<FighterRecord[]>([]);
  const [selectedFighterId, setSelectedFighterId] = useState<string>("");
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [catalog, setCatalog] = useState<BoxingCatalogItem[]>([]);
  const [inventory, setInventory] = useState<UserInventoryItem[]>([]);
  const [spendableTrc, setSpendableTrc] = useState<number>(0);
  const [livePurchasingEnabled, setLivePurchasingEnabled] = useState(false);
  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);

  // Active 3D Match State
  const [activeBout, setActiveBout] = useState<BoxingBoutSetup | null>(null);
  const [selectedChallengerId, setSelectedChallengerId] = useState<string>(CPU_CHALLENGERS[0].id);
  const [boutFormat, setBoutFormat] = useState<CompetitionFormat>("amateur");
  const [qualityTier, setQualityTier] = useState<QualityTier>("medium");
  const [selectedRingId, setSelectedRingId] = useState<BoxingRingId>("trc_championship");

  // Create Fighter Form State
  const [showCreator, setShowCreator] = useState(false);
  const [cName, setCName] = useState("");
  const [cNickname, setCNickname] = useState("");
  const [cGender, setCGender] = useState<BoxerGender>("male");
  const [cBodyType, setCBodyType] = useState<BoxerBodyType>("welter_athletic");
  const [cHeightCm, setCHeightCm] = useState(178);
  const [cStyle, setCStyle] = useState<FightingStyle>("boxer_puncher");
  const [cStance, setCStance] = useState<BoxerStance>("orthodox");
  const [cSkinId, setCSkinId] = useState<string>(SKIN_TONES[1].id);
  const [cHairId, setCHairId] = useState<FighterAppearance["hairId"]>("short");
  const [cShortsColor, setCShortsColor] = useState("#1d4ed8");
  const [cGlovesColor, setCGlovesColor] = useState("#b91c1c");
  const [cTattooId, setCTattooId] = useState<FighterAppearance["tattooId"]>("none");

  // Shop Confirm Modal
  const [confirmItem, setConfirmItem] = useState<BoxingCatalogItem | null>(null);
  const [confirmTargetTechId, setConfirmTargetTechId] = useState<string>("");

  const activeFighter = useMemo(
    () => fighters.find((f) => f.id === selectedFighterId) ?? fighters[0] ?? null,
    [fighters, selectedFighterId],
  );

  const ownedInventorySet = useMemo(
    () => new Set(inventory.filter((i) => i.quantity > 0).map((i) => i.itemId)),
    [inventory],
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, fightersRes, shopRes, tournRes] = await Promise.all([
        fetch("/api/boxing/config", { cache: "no-store" }),
        fetch("/api/boxing/fighters", { cache: "no-store" }),
        fetch("/api/boxing/shop", { cache: "no-store" }),
        fetch("/api/boxing/tournaments", { cache: "no-store" }),
      ]);
      const [cfgJson, fightersJson, shopJson, tournJson] = await Promise.all([
        cfgRes.json(),
        fightersRes.json(),
        shopRes.json(),
        tournRes.json(),
      ]);

      if (cfgJson.settings) setSettings(cfgJson.settings);
      if (typeof cfgJson.spendableTrcBalance === "number") {
        setSpendableTrc(cfgJson.spendableTrcBalance);
      }
      if (Array.isArray(fightersJson.fighters)) {
        setFighters(fightersJson.fighters);
        setSelectedFighterId((prev) =>
          fightersJson.fighters.some((f: FighterRecord) => f.id === prev)
            ? prev
            : (fightersJson.fighters[0]?.id ?? ""),
        );
      }
      if (Array.isArray(shopJson.items)) {
        setCatalog(shopJson.items);
        setInventory(shopJson.inventory ?? []);
        setLivePurchasingEnabled(Boolean(shopJson.livePurchasingEnabled));
        if (typeof shopJson.spendableTrcBalance === "number") {
          setSpendableTrc(shopJson.spendableTrcBalance);
        }
      }
      if (Array.isArray(tournJson.tournaments)) {
        setTournaments(tournJson.tournaments);
      }
    } catch {
      setBanner({ tone: "err", text: "Could not load TRC Boxing data." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!activeFighter) {
      setMatches([]);
      return;
    }
    fetch(`/api/boxing/fighters/${activeFighter.id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.matches)) setMatches(j.matches);
      })
      .catch(() => {});
  }, [activeFighter?.id]);

  async function handleCreateFighter(e: React.FormEvent) {
    e.preventDefault();
    if (fighters.length >= MAX_SAVED_FIGHTERS) {
      setBanner({ tone: "err", text: "Maximum 3 saved fighters reached." });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/boxing/fighters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cName,
          nickname: cNickname,
          gender: cGender,
          bodyType: cBodyType,
          heightCm: cHeightCm,
          fightingStyle: cStyle,
          stance: cStance,
          appearance: {
            skinToneId: cSkinId,
            hairId: cHairId,
            shortsColor: cShortsColor,
            glovesColor: cGlovesColor,
            tattooId: cTattooId,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ tone: "err", text: json.error ?? "Failed creating fighter." });
      } else {
        setShowCreator(false);
        setCName("");
        setCNickname("");
        setSelectedFighterId(json.fighter.id);
        setBanner({ tone: "ok", text: `${json.fighter.name} joined your TRC stable!` });
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteFighter(fighterId: string) {
    if (!window.confirm("Retire and permanently delete this boxer from your roster slot?")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/boxing/fighters/${fighterId}`, { method: "DELETE" });
      if (res.ok) {
        setBanner({ tone: "ok", text: "Boxer retired and slot freed." });
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleStyleOrStanceUpdate(patch: Partial<{ fightingStyle: FightingStyle; stance: BoxerStance; appearance: Partial<FighterAppearance> }>) {
    if (!activeFighter) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/boxing/fighters/${activeFighter.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ tone: "err", text: json.error ?? "Update rejected." });
      } else {
        setBanner({ tone: "ok", text: "Boxer profile updated (technique ownership preserved)." });
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleTechnique(techId: string) {
    if (!activeFighter) return;
    const current = activeFighter.equippedTechniques;
    const exists = current.includes(techId);
    const next = exists
      ? current.filter((t) => t !== techId)
      : [...current, techId];
    if (next.length > activeFighter.maxTechniqueSlots) {
      setBanner({
        tone: "err",
        text: `Only ${activeFighter.maxTechniqueSlots} technique slots unlocked. Unequip one or unlock the 3rd slot.`,
      });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/boxing/fighters/${activeFighter.id}/equip-techniques`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ techniqueIds: next }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ tone: "err", text: json.error ?? "Could not equip technique." });
      } else {
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleTrainStat(subAttribute: SubAttributeKey) {
    if (!activeFighter) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/boxing/fighters/${activeFighter.id}/train`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "upgrade_attribute", subAttribute, pointsToAdd: 1 }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ tone: "err", text: json.error ?? "Training failed." });
      } else {
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConvertCredits() {
    if (!activeFighter) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/boxing/fighters/${activeFighter.id}/train`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "convert_credits", creditsToSpend: 1 }),
      });
      const json = await res.json();
      if (!res.ok) setBanner({ tone: "err", text: json.error ?? "Credit conversion failed." });
      else {
        setBanner({ tone: "ok", text: "Converted 1 Training Credit -> +5 Training Points & +35 XP!" });
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlockThirdSlotProgression() {
    if (!activeFighter) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/boxing/fighters/${activeFighter.id}/train`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unlock_third_slot" }),
      });
      const json = await res.json();
      if (!res.ok) setBanner({ tone: "err", text: json.error ?? "Progression requirement not met." });
      else {
        setBanner({ tone: "ok", text: "3rd Specialized Technique Slot unlocked via progression!" });
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmPurchase() {
    if (!confirmItem) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/boxing/shop/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: confirmItem.id,
          confirmed: true,
          idempotencyKey: newClientIdempotencyKey(),
          fighterId: activeFighter?.id ?? null,
          targetTechniqueId: confirmTargetTechId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ tone: "err", text: json.error ?? "Purchase could not be completed." });
      } else {
        setBanner({
          tone: "ok",
          text: `Purchased ${confirmItem.name} (${json.priceTrc} TRC). Remaining spendable TRC: ${json.remainingTrc}.`,
        });
        setConfirmItem(null);
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleEquipVictoryAnimation(victoryAnimId: string) {
    if (!activeFighter) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/boxing/fighters/${activeFighter.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ equippedCosmetics: { victoryAnimId } }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ tone: "err", text: json.error ?? "That celebration is not unlocked for this boxer." });
      } else {
        setBanner({ tone: "ok", text: `${activeFighter.name} will use ${victoryAnimId.replaceAll("_", " ")} after a win.` });
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterTournament(tournamentId: string) {
    if (!activeFighter) {
      setBanner({ tone: "err", text: "Create or select a boxer first." });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/boxing/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tournamentId, fighterId: activeFighter.id }),
      });
      const json = await res.json();
      if (!res.ok) setBanner({ tone: "err", text: json.error ?? "Registration failed." });
      else {
        setBanner({
          tone: "ok",
          text: `${activeFighter.name} registered & build snapshot locked (${json.snapshot.equalised ? "Equalised 75 OVR" : "Division Stats"}).`,
        });
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  function launchBout() {
    if (!activeFighter) {
      setTab("roster");
      setShowCreator(true);
      setBanner({ tone: "err", text: "Create a fighter first before stepping into the ring." });
      return;
    }
    const challenger =
      CPU_CHALLENGERS.find((c) => c.id === selectedChallengerId) ?? CPU_CHALLENGERS[0];
    setActiveBout({
      fighter: activeFighter,
      opponent: challenger,
      mode: "cpu_bout",
      competitionFormat: boutFormat,
      roundsScheduled: challenger.rounds,
      roundDurationSec: 90,
      qualityTier,
      ringId: selectedRingId,
    });
  }

  const gameBridge: TrcBoxingPlatformBridge = useMemo(
    () => ({
      settings: settings ?? {
        enabled: true,
        shopLivePurchasingEnabled: false,
        pricesEnabled: false,
        tournamentsEnabled: true,
        paidTournamentsEnabled: false,
        onlinePvpEnabled: false,
        trainingCreditPriceTrc: 5,
        thirdSlotUnlockPriceTrc: 40,
        rulesVersion: "trc-boxing-v1.0",
        pricingVersion: 1,
        updatedAt: "",
      },
      submitMatchResult: async (submission: BoxingMatchResultSubmission) => {
        try {
          const res = await fetch("/api/boxing/matches", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(submission),
          });
          const json = await res.json();
          if (res.ok && json.fighter) {
            await refreshAll();
            return json.fighter as FighterRecord;
          }
        } catch {
          // Handled cleanly in UI
        }
        return null;
      },
      onQualityChange: (t) => setQualityTier(t),
      onExitBout: () => {
        setActiveBout(null);
        refreshAll();
      },
    }),
    [settings, refreshAll],
  );

  // Full-Viewport Playable 3D Arena view during an active bout
  if (activeBout) {
    return (
      <div className="mx-auto w-full max-w-5xl py-2 pb-28 sm:py-4 lg:pb-4">
        <TrcBoxingGame setup={activeBout} bridge={gameBridge} />
      </div>
    );
  }

  const groups = activeFighter ? computeAttributeGroups(activeFighter.attributes) : null;
  const ovr = activeFighter ? computeOverallRating(activeFighter.attributes) : 0;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 py-4 text-slate-100">
      {/* Hero Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 p-4 shadow-xl">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
            The Remnant Clan · 3D Sports Arena
          </p>
          <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">
            TRC Boxing Championship
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Custom male & female fighters (max 3 slots) · Orthodox & Southpaw · Gym Progression · Championship Ring
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5">
            <span className="text-slate-400">Saved Fighters: </span>
            <span className="font-black text-amber-400">
              {fighters.length}/{MAX_SAVED_FIGHTERS}
            </span>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5">
            <span className="text-slate-400">Spendable Wallet: </span>
            <span className="font-black text-emerald-400">{spendableTrc.toFixed(2)} TRC</span>
          </div>
          <Link
            href="/boxing/requests"
            className="rounded-xl border border-sky-500/40 bg-sky-950/50 px-3 py-1.5 font-bold text-sky-300 hover:bg-sky-900/50"
          >
            Fight Requests & Rankings
          </Link>
          <Link
            href="/boxing/rooms"
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-slate-800"
          >
            Live Rooms
          </Link>
          <Link
            href="/boxing/tournaments"
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-slate-800"
          >
            Tournaments
          </Link>
          <Link
            href="/boxing/heavyweight-championship"
            className="rounded-xl border border-amber-500/50 bg-amber-500/15 px-3 py-1.5 font-black text-amber-300 hover:bg-amber-500/25"
          >
            Heavyweight Crown
          </Link>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
            banner.tone === "ok"
              ? "border-emerald-500/40 bg-emerald-950/60 text-emerald-200"
              : "border-rose-500/40 bg-rose-950/60 text-rose-200"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-2" role="tablist">
        {(
          [
            ["arena", "Fight Night"],
            ["roster", `My Boxers (${fighters.length}/3)`],
            ["gym", "Gym & Techniques"],
            ["shop", "TRC Boxing Shop"],
            ["tournaments", "Tournaments & Record"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
              tab === id
                ? "bg-amber-500 text-slate-950 shadow"
                : "bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-8 text-center text-sm text-slate-400">
          Loading TRC Boxing stable & server settings...
        </div>
      ) : null}

      {/* Active Fighter Strip */}
      {!loading && fighters.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-400">Corner Select:</span>
            {fighters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFighterId(f.id)}
                className={`rounded-lg px-2.5 py-1 font-bold ${
                  activeFighter?.id === f.id
                    ? "bg-amber-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                Slot {f.slot}: {f.name} ({f.wins}-{f.losses}-{f.draws})
              </button>
            ))}
          </div>
          {activeFighter && (
            <Link
              href={`/boxing/fighters/${activeFighter.id}`}
              className="font-semibold text-amber-400 underline-offset-2 hover:underline"
            >
              View Public Boxer Celebrity Card →
            </Link>
          )}
        </div>
      )}

      {/* TAB 1: FIGHT NIGHT / BOUT LAUNCHER */}
      {!loading && tab === "arena" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 lg:col-span-5">
            {activeFighter ? (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-black text-white">{activeFighter.name}</h2>
                    <p className="text-xs text-slate-400">
                      {FIGHTING_STYLE_INFO[activeFighter.fightingStyle].label} ·{" "}
                      {activeFighter.stance.toUpperCase()} · {activeFighter.heightCm} cm · OVR {ovr}
                    </p>
                  </div>
                  <span className="rounded-lg bg-amber-500/20 px-2 py-1 text-[11px] font-bold text-amber-300">
                    {activeFighter.careerStage}
                  </span>
                </div>
                <FighterPreviewCanvas
                  gender={activeFighter.gender}
                  heightCm={activeFighter.heightCm}
                  bodyType={activeFighter.bodyType}
                  fightingStyle={activeFighter.fightingStyle}
                  stance={activeFighter.stance}
                  appearance={activeFighter.appearance}
                />
                {groups && (
                  <div className="grid grid-cols-5 gap-1.5 text-center text-[11px]">
                    {(Object.keys(groups) as (keyof typeof groups)[]).map((gk) => (
                      <div key={gk} className="rounded-lg bg-slate-900 p-1.5">
                        <div className="text-[10px] text-slate-400">{ATTRIBUTE_GROUPS[gk].label}</div>
                        <div className="font-black text-white">{groups[gk]}</div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <p className="text-sm font-bold text-white">No Boxer in Your Corner Yet</p>
                <p className="mt-1 text-xs text-slate-400">
                  Create your first Male or Female TRC fighter (up to 3 slots stored across devices).
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTab("roster");
                    setShowCreator(true);
                  }}
                  className="mt-4 rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-slate-950"
                >
                  Create First Fighter
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 lg:col-span-7">
            <h2 className="text-base font-black text-white">Select Championship Bout & Opponent</h2>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400">
                  Competition Format
                </label>
                <select
                  value={boutFormat}
                  onChange={(e) => setBoutFormat(e.target.value as CompetitionFormat)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                >
                  <option value="amateur">Amateur Rules (Personal Stats)</option>
                  <option value="professional">Pro Division (Personal Stats)</option>
                  <option value="open_championship">Open Championship (Personal Stats)</option>
                  <option value="equalised_championship">
                    Equalised Championship (Fixed 75 OVR Pure Skill)
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400">
                  3D Graphics Quality Tier
                </label>
                <select
                  value={qualityTier}
                  onChange={(e) => setQualityTier(e.target.value as QualityTier)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                >
                  <option value="low">Low (Entry Mobile / 1x DPR / Lightest Crowd)</option>
                  <option value="medium">Medium (Balanced Mobile / 512p Shadows)</option>
                  <option value="high">High (60 FPS Capable / Full Crowd & Rim Lights)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400">
                  Championship Ring
                </label>
                <select
                  value={selectedRingId}
                  onChange={(e) => setSelectedRingId(e.target.value as BoxingRingId)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                  data-testid="boxing-ring-selector"
                >
                  <option value="trc_championship">TRC Championship Ring — custom 4-rope ring, corner stairs and gantry</option>
                  <option value="fight_night">Fight Night Ring — Tevy CC0 ring deck and pads</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {CPU_CHALLENGERS.map((cpu) => (
                <button
                  key={cpu.id}
                  type="button"
                  onClick={() => setSelectedChallengerId(cpu.id)}
                  className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
                    selectedChallengerId === cpu.id
                      ? "border-amber-500 bg-amber-500/10"
                      : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
                  }`}
                >
                  <div>
                    <div className="text-xs font-black text-white">
                      {cpu.name} <span className="text-amber-400">· OVR {cpu.rating}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {FIGHTING_STYLE_INFO[cpu.fightingStyle].label} · {cpu.stance.toUpperCase()} ·{" "}
                      {cpu.rounds} Rounds ({cpu.bodyType.replace("_", " ")})
                    </div>
                  </div>
                  <span className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-300">
                    {selectedChallengerId === cpu.id ? "Selected" : "Select"}
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={launchBout}
              data-testid="launch-3d-bout-btn"
              className="mt-1 w-full rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 py-3 text-sm font-black text-slate-950 shadow-lg hover:from-amber-400 hover:to-yellow-400"
            >
              Enter The Ring — Start 3D Championship Bout
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: MY BOXERS (MAX 3 SLOTS) & CREATOR */}
      {!loading && tab === "roster" && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {[1, 2, 3].map((slotNum) => {
              const f = fighters.find((x) => x.slot === slotNum);
              if (!f) {
                return (
                  <div
                    key={slotNum}
                    className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-950/60 p-6 text-center"
                  >
                    <p className="text-xs font-bold text-slate-400">Slot {slotNum} — Open</p>
                    <button
                      type="button"
                      onClick={() => setShowCreator(true)}
                      className="mt-3 rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-slate-950"
                    >
                      + Create Boxer in Slot {slotNum}
                    </button>
                  </div>
                );
              }
              return (
                <div
                  key={f.id}
                  className={`flex flex-col gap-2 rounded-2xl border p-4 ${
                    activeFighter?.id === f.id
                      ? "border-amber-500 bg-slate-900"
                      : "border-slate-800 bg-slate-950"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-amber-400">
                        Slot {f.slot} · {f.careerStage}
                      </span>
                      <h3 className="text-sm font-black text-white">{f.name}</h3>
                      <p className="text-[11px] text-slate-400">
                        {f.gender.toUpperCase()} · {FIGHTING_STYLE_INFO[f.fightingStyle].label} ·{" "}
                        {f.stance.toUpperCase()}
                      </p>
                    </div>
                    <span className="rounded-lg bg-slate-800 px-2 py-0.5 text-xs font-black text-amber-300">
                      {computeOverallRating(f.attributes)} OVR
                    </span>
                  </div>
                  <div className="text-xs text-slate-300">
                    Record: <strong>{f.wins}W-{f.losses}L-{f.draws}D</strong> ({f.knockouts} KO)
                  </div>
                  <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setSelectedFighterId(f.id)}
                      className="flex-1 rounded-lg bg-slate-800 py-1.5 text-xs font-bold hover:bg-slate-700"
                    >
                      Select
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteFighter(f.id)}
                      className="rounded-lg bg-rose-950/70 px-2.5 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-900"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {activeFighter && (
            <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
              <h3 className="text-sm font-black text-white">
                Corner Customization — {activeFighter.name}
              </h3>
              <p className="text-[11px] text-slate-400">
                Switching style preserves all already purchased technique ownership on this fighter.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400">Fighting Style</label>
                  <select
                    value={activeFighter.fightingStyle}
                    disabled={busy}
                    onChange={(e) =>
                      handleStyleOrStanceUpdate({ fightingStyle: e.target.value as FightingStyle })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    {(Object.keys(FIGHTING_STYLE_INFO) as FightingStyle[]).map((st) => (
                      <option key={st} value={st}>
                        {FIGHTING_STYLE_INFO[st].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400">Stance</label>
                  <select
                    value={activeFighter.stance}
                    disabled={busy}
                    onChange={(e) =>
                      handleStyleOrStanceUpdate({ stance: e.target.value as BoxerStance })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="orthodox">Orthodox (Lead Left)</option>
                    <option value="southpaw">Southpaw (Lead Right)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400">Hairstyle</label>
                  <select
                    value={activeFighter.appearance.hairId}
                    disabled={busy}
                    onChange={(e) =>
                      handleStyleOrStanceUpdate({
                        appearance: { hairId: e.target.value as FighterAppearance["hairId"] },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="none">Clean Shaven</option>
                    <option value="short">Short Taper</option>
                    <option value="ponytail">High Ponytail</option>
                    <option value="afro">Natural Afro</option>
                    <option value="bob">Layered Cut</option>
                    {ownedInventorySet.has("cos_hair_cornrows") && (
                      <option value="cornrows">Cornrows (Owned)</option>
                    )}
                    {ownedInventorySet.has("cos_hair_box_braids") && (
                      <option value="box_braids">Box Braids (Owned)</option>
                    )}
                    {ownedInventorySet.has("cos_hair_mohawk") && (
                      <option value="mohawk">Championship Mohawk (Owned)</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400">Walkout Robe</label>
                  <select
                    value={activeFighter.appearance.entranceOutfit}
                    disabled={busy}
                    onChange={(e) =>
                      handleStyleOrStanceUpdate({
                        appearance: {
                          entranceOutfit: e.target.value as FighterAppearance["entranceOutfit"],
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="none">No Walkout Robe</option>
                    {ownedInventorySet.has("cos_robe_championship") && (
                      <option value="royal_robe">TRC Velvet Walkout Robe (Owned)</option>
                    )}
                  </select>
                </div>
              </div>
            </div>
          )}

          {showCreator && (
            <form
              onSubmit={handleCreateFighter}
              className="rounded-2xl border border-amber-500/40 bg-slate-950 p-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-amber-300">Recruit New TRC Boxer</h3>
                <button
                  type="button"
                  onClick={() => setShowCreator(false)}
                  className="text-xs text-slate-400"
                >
                  Close
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] text-slate-400">Fighter Name *</label>
                  <input
                    required
                    minLength={2}
                    maxLength={32}
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="e.g. Chidi Okonkwo"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Ring Nickname</label>
                  <input
                    maxLength={28}
                    value={cNickname}
                    onChange={(e) => setCNickname(e.target.value)}
                    placeholder="e.g. Naija Lightning"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Gender</label>
                  <select
                    value={cGender}
                    onChange={(e) => setCGender(e.target.value as BoxerGender)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="male">Male Fighter</option>
                    <option value="female">Female Fighter</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Body Type & Division</label>
                  <select
                    value={cBodyType}
                    onChange={(e) => setCBodyType(e.target.value as BoxerBodyType)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    {(Object.keys(BODY_TYPE_MODIFIERS) as BoxerBodyType[]).map((bt) => (
                      <option key={bt} value={bt}>
                        {BODY_TYPE_MODIFIERS[bt].label} ({BODY_TYPE_MODIFIERS[bt].division})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">
                    Height ({cHeightCm} cm)
                  </label>
                  <input
                    type="range"
                    min={BODY_TYPE_MODIFIERS[cBodyType].heightRangeCm[0]}
                    max={BODY_TYPE_MODIFIERS[cBodyType].heightRangeCm[1]}
                    value={cHeightCm}
                    onChange={(e) => setCHeightCm(Number(e.target.value))}
                    className="mt-2 w-full"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Archetype Style</label>
                  <select
                    value={cStyle}
                    onChange={(e) => setCStyle(e.target.value as FightingStyle)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    {(Object.keys(FIGHTING_STYLE_INFO) as FightingStyle[]).map((st) => (
                      <option key={st} value={st}>
                        {FIGHTING_STYLE_INFO[st].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Stance</label>
                  <select
                    value={cStance}
                    onChange={(e) => setCStance(e.target.value as BoxerStance)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="orthodox">Orthodox</option>
                    <option value="southpaw">Southpaw</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Skin Tone</label>
                  <select
                    value={cSkinId}
                    onChange={(e) => setCSkinId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    {SKIN_TONES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Starter Hairstyle</label>
                  <select
                    value={cHairId}
                    onChange={(e) => setCHairId(e.target.value as FighterAppearance["hairId"])}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="short">Short Taper</option>
                    <option value="ponytail">Ponytail</option>
                    <option value="afro">Natural Afro</option>
                    <option value="bob">Layered Cut</option>
                    <option value="none">Clean Shaven</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Trunks Colour</label>
                  <input
                    type="color"
                    value={cShortsColor}
                    onChange={(e) => setCShortsColor(e.target.value)}
                    className="mt-1 h-8 w-full rounded bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Gloves Colour</label>
                  <input
                    type="color"
                    value={cGlovesColor}
                    onChange={(e) => setCGlovesColor(e.target.value)}
                    className="mt-1 h-8 w-full rounded bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400">Tattoo Ink</label>
                  <select
                    value={cTattooId}
                    onChange={(e) => setCTattooId(e.target.value as FighterAppearance["tattooId"])}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="none">No Ink</option>
                    <option value="armband">Shoulder Armband</option>
                    <option value="chest_crest">Chest Crest</option>
                    <option value="back_emblem">Back Emblem</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="mt-4 rounded-xl bg-amber-500 px-5 py-2 text-xs font-black text-slate-950"
              >
                {busy ? "Saving..." : "Save Boxer to Stable"}
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: GYM TRAINING & TECHNIQUE SLOTS */}
      {!loading && tab === "gym" && activeFighter && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-white">5 Development Groups</h2>
                <p className="text-xs text-slate-400">
                  Training Points: <strong className="text-amber-400">{activeFighter.trainingPoints} TP</strong> ·
                  Training Credits: <strong className="text-sky-400">{activeFighter.trainingCredits}</strong> ·
                  Level {activeFighter.level} ({activeFighter.xp} XP)
                </p>
              </div>
              {activeFighter.trainingCredits > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConvertCredits}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white"
                >
                  Convert 1 Credit (+5 TP)
                </button>
              )}
            </div>

            <div className="flex flex-col gap-3">
              {(Object.keys(ATTRIBUTE_GROUPS) as (keyof typeof ATTRIBUTE_GROUPS)[]).map((gk) => {
                const groupMeta = ATTRIBUTE_GROUPS[gk];
                return (
                  <div key={gk} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-amber-300">{groupMeta.label}</span>
                      <span className="text-[11px] text-slate-400">{groupMeta.description}</span>
                    </div>
                    <div className="mt-2 flex flex-col gap-2">
                      {groupMeta.keys.map((subKey) => {
                        const val = activeFighter.attributes[subKey];
                        const cost = calculateUpgradeCost(val, 1);
                        const capped = val >= MAX_ATTRIBUTE_VALUE;
                        return (
                          <div key={subKey} className="flex items-center gap-2 text-xs">
                            <span className="w-36 shrink-0 text-slate-300">
                              {SUB_ATTRIBUTE_LABELS[subKey]}
                            </span>
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                              <div
                                className="h-full bg-gradient-to-r from-amber-500 to-yellow-300"
                                style={{ width: `${val}%` }}
                              />
                            </div>
                            <span className="w-10 text-right font-mono font-bold text-white">
                              {val}/100
                            </span>
                            <button
                              type="button"
                              disabled={busy || capped || activeFighter.trainingPoints < cost}
                              onClick={() => handleTrainStat(subKey)}
                              className="w-20 shrink-0 rounded-lg bg-slate-800 py-1 text-[11px] font-bold text-amber-300 disabled:opacity-40"
                            >
                              {capped ? "MAX" : `+1 (${cost} TP)`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-white">
                  Technique Slots ({activeFighter.equippedTechniques.length}/{activeFighter.maxTechniqueSlots})
                </h2>
                <p className="text-xs text-slate-400">
                  Own unlimited techniques; equip up to unlocked slot cap.
                </p>
              </div>
              {canUnlockThirdSlotViaProgression(activeFighter) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleUnlockThirdSlotProgression}
                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  Unlock 3rd Slot (Free Progression)
                </button>
              )}
            </div>

            {activeFighter.maxTechniqueSlots < 3 && !canUnlockThirdSlotViaProgression(activeFighter) && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-[11px] text-slate-300">
                3rd Slot unlocks free at <strong>Fighter Level 10</strong> or <strong>8 Wins</strong>,
                or via License in the TRC Boxing Shop.
              </div>
            )}

            <div className="flex flex-col gap-2">
              {activeFighter.ownedTechniques.map((rec) => {
                const def = TECHNIQUE_CATALOG[rec.techniqueId];
                const equipped = activeFighter.equippedTechniques.includes(rec.techniqueId);
                return (
                  <div
                    key={rec.techniqueId}
                    className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 ${
                      equipped
                        ? "border-amber-500/60 bg-amber-500/10"
                        : "border-slate-800 bg-slate-900/60"
                    }`}
                  >
                    <div>
                      <div className="text-xs font-black text-white">
                        {def?.name ?? rec.techniqueId}{" "}
                        <span className="text-[10px] text-amber-300">· Mastery Lv {rec.masteryLevel}</span>
                      </div>
                      <p className="text-[11px] text-slate-400">{def?.description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleTechnique(rec.techniqueId)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                        equipped ? "bg-amber-500 text-slate-950" : "bg-slate-800 text-slate-200"
                      }`}
                    >
                      {equipped ? "Equipped" : "Equip"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: TRC BOXING SHOP */}
      {!loading && tab === "shop" && (
        <div className="flex flex-col gap-3">
          {!livePurchasingEnabled && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-3 text-xs text-amber-200">
              <strong>Live Shop Feature Gate Active:</strong> Catalogue prices and server-side purchase
              confirmations are visible for review, while live TRC Coin debits stay gated until
              transaction verification is unlocked by TRC Admin in{" "}
              <code className="rounded bg-slate-900 px-1">/admin/boxing</code>.
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.map((item) => {
              const isOwnedNonConsumable = !item.isConsumable && ownedInventorySet.has(item.id);
              const techOwned =
                item.category === "technique" &&
                activeFighter?.ownedTechniques.some(
                  (t) => t.techniqueId === String(item.payload.techniqueId ?? ""),
                );
              const disabledBuy = Boolean(isOwnedNonConsumable || techOwned);
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950 p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                        {item.category}
                      </span>
                      <span className="font-mono text-xs font-black text-emerald-400">
                        {item.priceTrc} TRC
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-black text-white">{item.name}</h3>
                    <p className="mt-1 text-xs text-slate-400">{item.description}</p>
                  </div>

                  <button
                    type="button"
                    disabled={disabledBuy}
                    onClick={() => {
                      setConfirmItem(item);
                      setConfirmTargetTechId(activeFighter?.ownedTechniques[0]?.techniqueId ?? "");
                    }}
                    className="mt-4 w-full rounded-xl bg-amber-500 py-2 text-xs font-black text-slate-950 disabled:bg-slate-800 disabled:text-slate-500"
                  >
                    {disabledBuy ? "Owned" : `Buy for ${item.priceTrc} TRC`}
                  </button>
                </div>
              );
            })}
          </div>

          {activeFighter && (
            <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
              <h3 className="text-sm font-black text-white">Victory Celebration · {activeFighter.name}</h3>
              <p className="mt-1 text-[11px] text-slate-400">
                Buy celebrations for 500 TRC each, then equip one to this fighter. The standard salute is always free.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select
                  aria-label="Equipped victory celebration"
                  value={activeFighter.equippedCosmetics.victoryAnimId}
                  disabled={busy}
                  onChange={(e) => void handleEquipVictoryAnimation(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                  data-testid="victory-celebration-select"
                >
                  <option value="cheer_standard">Standard salute · Free</option>
                  {catalog
                    .filter((item) =>
                      item.category === "animation" &&
                      item.subType === "victory_dance" &&
                      ownedInventorySet.has(item.id),
                    )
                    .map((item) => (
                      <option key={item.id} value={String(item.payload.animationId ?? "")}>
                        {item.name} · Unlocked
                      </option>
                    ))}
                </select>
                <span className="rounded-lg border border-amber-500/25 bg-amber-950/30 px-2.5 py-2 text-[10px] font-black text-amber-300">
                  500 TRC each
                </span>
              </div>
              <p className="mt-2 text-[10px] text-slate-500">
                Premium celebrations are account-owned and fighter-selectable; the server checks ownership when equipped.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: TOURNAMENTS & FIGHT HISTORY */}
      {!loading && tab === "tournaments" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <h2 className="text-base font-black text-white">TRC Championship Tournaments</h2>
            <p className="text-xs text-slate-400">
              Free competition brackets locking fighter build snapshots upon entry. Paid tournaments
              remain disabled until legal/compliance sign-off.
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {tournaments.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3"
                >
                  <div>
                    <div className="text-xs font-black text-white">{t.title}</div>
                    <div className="text-[11px] text-slate-400">
                      Format: {t.format.replace("_", " ").toUpperCase()} · {t.entryCount}/
                      {t.maxParticipants} Entries · Free Entry
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || t.status !== "open"}
                    onClick={() => handleRegisterTournament(t.id)}
                    className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 disabled:opacity-40"
                  >
                    Register & Lock Build
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <h2 className="text-base font-black text-white">
              Fight Ledger {activeFighter ? `— ${activeFighter.name}` : ""}
            </h2>
            {matches.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                No recorded championship bouts yet for this fighter.
              </p>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                {matches.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span
                        className={
                          m.outcome === "win"
                            ? "text-emerald-400"
                            : m.outcome === "loss"
                              ? "text-rose-400"
                              : "text-amber-300"
                        }
                      >
                        {m.outcome.toUpperCase()} ({m.method}) vs {m.opponentName}
                      </span>
                      <span className="text-slate-400">
                        R{m.endedRound}/{m.roundsScheduled}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      Landed {m.landedTotal}/{m.thrownTotal} · Judges: {m.judgeScores.join(" | ")} ·
                      +{m.xpAwarded} XP · +{m.tpAwarded} TP
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Explicit Shop Confirmation Modal */}
      {confirmItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/50 bg-slate-950 p-5 text-white shadow-2xl">
            <h3 className="text-base font-black">Confirm TRC Coin Shop Purchase</h3>
            <p className="mt-1 text-xs text-slate-300">
              Item: <strong>{confirmItem.name}</strong>
            </p>
            <p className="mt-1 text-xs text-emerald-400">
              Authoritative Server Price: <strong>{confirmItem.priceTrc} spendable TRC Coin</strong>
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Debits ordinary spendable TRC Coin only (never promotional or withdrawable prize balances).
            </p>

            {confirmItem.payload?.kind === "mastery_boost" && activeFighter && (
              <div className="mt-3">
                <label className="block text-[11px] text-slate-400">Target Technique</label>
                <select
                  value={confirmTargetTechId}
                  onChange={(e) => setConfirmTargetTechId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                >
                  {activeFighter.ownedTechniques.map((t) => (
                    <option key={t.techniqueId} value={t.techniqueId}>
                      {TECHNIQUE_CATALOG[t.techniqueId]?.name ?? t.techniqueId} (Lv {t.masteryLevel})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmItem(null)}
                className="flex-1 rounded-xl bg-slate-800 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmPurchase}
                className="flex-1 rounded-xl bg-amber-500 py-2 text-xs font-black text-slate-950"
              >
                {busy ? "Processing..." : `Confirm ${confirmItem.priceTrc} TRC`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
