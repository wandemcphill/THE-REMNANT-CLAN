"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { EQUALISED_ATTRIBUTES } from "@/lib/boxing/rules";
import type { QualityTier } from "@/games/trc-boxing/engine/QualityManager";
import type {
  BoxingBoutSetup,
  TrcBoxingPlatformBridge,
} from "@/games/trc-boxing/integration/TrcBoxingBridge";
import { TrcBoxingGame } from "@/games/trc-boxing/TrcBoxingGame";

const DEMO_FIGHTER: BoxingBoutSetup["fighter"] = {
  id: "exhibition_red_corner",
  userId: "guest_exhibition",
  slot: 1,
  name: "Adewale 'Lagos Lion' Ogun",
  nickname: "Lagos Lion",
  gender: "male",
  heightCm: 184,
  bodyType: "middleweight_balanced",
  fightingStyle: "boxer_puncher",
  stance: "orthodox",
  appearance: {
    skinToneId: "deep_mahogany",
    skinHex: "#6f412a",
    facePreset: "sculpted",
    hairId: "short",
    hairColor: "#14110f",
    facialHair: "short_beard",
    shortsColor: "#b91c1c",
    shortsAccent: "#facc15",
    glovesColor: "#dc2626",
    glovesTrim: "#facc15",
    bootsColor: "#111827",
    tattooId: "armband",
    entranceOutfit: "royal_robe",
  },
  attributes: { ...EQUALISED_ATTRIBUTES, power: 82, handSpeed: 80, footwork: 79 },
  equippedTechniques: ["tech_snap_jab", "tech_heavy_cross", "tech_philly_shoulder_roll"],
  ownedTechniques: [],
  equippedCosmetics: {
    glovesStyleId: "default",
    shortsStyleId: "default",
    bootsStyleId: "default",
    hairStyleId: "short",
    tattooStyleId: "armband",
    entranceOutfitId: "royal_robe",
    ringWalkAnimId: "walk_formal_champion",
    victoryAnimId: "victory_fist_pump",
  },
  cosmeticInventoryRefs: [],
  maxTechniqueSlots: 3,
  trainingPoints: 0,
  trainingCredits: 0,
  xp: 0,
  level: 5,
  careerStage: "Contender",
  division: "Middleweight",
  fightsTotal: 12,
  wins: 10,
  losses: 2,
  draws: 0,
  knockouts: 7,
  tournamentsEntered: 2,
  championshipsWon: 1,
  createdAt: "",
  updatedAt: "",
};

const DEMO_OPPONENT: BoxingBoutSetup["opponent"] = {
  id: "exhibition_blue_corner",
  name: "Kofi 'Sovereign' Mensah",
  nickname: "Sovereign",
  gender: "male",
  heightCm: 186,
  bodyType: "middleweight_balanced",
  fightingStyle: "counter_puncher",
  stance: "southpaw",
  rating: 78,
  shortsColor: "#1d4ed8",
  glovesColor: "#2563eb",
  skinHex: "#5a3423",
  hairId: "afro",
  entranceOutfit: "none",
};

export function BoxingExhibitionClient() {
  const [qualityTier, setQualityTier] = useState<QualityTier>("medium");
  const [boutKey, setBoutKey] = useState(0);
  const [acceptanceMode, setAcceptanceMode] = useState(false);

  useEffect(() => {
    setAcceptanceMode(new URLSearchParams(window.location.search).get("trc_accept") === "1");
  }, []);

  const setup = useMemo<BoxingBoutSetup>(
    () => ({
      fighter: DEMO_FIGHTER,
      // The live acceptance scenario uses a real CPU bout with an aggressive
      // opponent so incoming attacks can exercise face/body blocking. Public
      // exhibition remains the original counter-puncher sparring drill.
      opponent: acceptanceMode
        ? { ...DEMO_OPPONENT, fightingStyle: "slugger" }
        : DEMO_OPPONENT,
      mode: acceptanceMode ? "cpu_bout" : "sparring_drill",
      competitionFormat: "equalised_championship",
      roundsScheduled: 3,
      roundDurationSec: 90,
      qualityTier,
    }),
    [qualityTier, acceptanceMode],
  );

  const bridge = useMemo<TrcBoxingPlatformBridge>(
    () => ({
      settings: {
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
      submitMatchResult: async () => null,
      onQualityChange: (tier) => setQualityTier(tier),
      onExitBout: () => setBoutKey((k) => k + 1),
    }),
    [],
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 py-3 pb-28 lg:pb-3 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
        <div>
          <span className="font-black uppercase tracking-widest text-amber-400">
            TRC Boxing · Exhibition Sparring Ring
          </span>
          <p className="text-[11px] text-slate-400">
            Free 3D exhibition bout — sign in for Career, Gym Progression, Fight Rooms &amp; Tournaments.
          </p>
        </div>
        <Link
          href="/games/boxing"
          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 font-bold text-amber-300 hover:bg-amber-500/25"
        >
          Open Career &amp; Roster Hub →
        </Link>
      </div>
      <TrcBoxingGame key={boutKey} setup={setup} bridge={bridge} />
    </div>
  );
}
