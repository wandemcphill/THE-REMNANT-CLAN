import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  EQUALISED_ATTRIBUTES,
  MAX_ATTRIBUTE_VALUE,
  calculateUpgradeCost,
  getFighterStarterTechniqueIds,
  TECHNIQUE_CATALOG,
  UNIVERSAL_STARTER_TECHNIQUE_IDS,
} from "./rules";
import { DEFAULT_BOXING_CATALOG } from "./catalog";
import { BOXING_MIXAMO_SKILLS, BOXING_SKILL_COUNTS } from "./mixamo-skill-catalog";
import { createMemoryBoxingService } from "./service";
import { validateCreateFighterInput, validateRecordMatchInput } from "./validation";

describe("TRC Boxing Championship — persistence, ownership, training, shop & assets", () => {
  it("classifies all 97 Mixamo clips and prices only good/exquisite player skills", () => {
    expect(BOXING_SKILL_COUNTS.total).toBe(97);
    expect(BOXING_MIXAMO_SKILLS).toHaveLength(97);
    expect(new Set(BOXING_MIXAMO_SKILLS.map((skill) => skill.sourceFile)).size).toBe(97);
    expect(new Set(BOXING_MIXAMO_SKILLS.map((skill) => skill.animationId)).size).toBe(97);
    expect(BOXING_SKILL_COUNTS.good + BOXING_SKILL_COUNTS.exquisite).toBe(30);
    expect(BOXING_MIXAMO_SKILLS.filter((skill) => skill.tier === "system").every((skill) => skill.priceTrc === 0)).toBe(true);

    const premium = BOXING_MIXAMO_SKILLS.filter((skill) => skill.tier === "good" || skill.tier === "exquisite");
    expect(premium.every((skill) => skill.priceTrc >= 1000 && skill.priceTrc <= 5000)).toBe(true);
    for (const skill of premium) {
      const id = `tech_${skill.animationId}`;
      expect(TECHNIQUE_CATALOG[id]?.mixamoClipName).toBe(`trc-boxing-mixamo/${skill.animationId}`);
      const shopItem = DEFAULT_BOXING_CATALOG.find((item) => item.id === id);
      expect(shopItem?.priceTrc).toBe(skill.priceTrc);
    }

    const celebrations = DEFAULT_BOXING_CATALOG.filter(
      (item) => item.category === "animation" && item.subType === "victory_dance",
    );
    for (const id of [
      "anim_victory_fist_pump",
      "anim_celebration_groove",
      "anim_celebration_backflip",
      "anim_celebration_bboy_hip_hop_move",
      "anim_celebration_house_dancing",
      "anim_celebration_moonwalk",
      "anim_celebration_robot_hip_hop_dance",
      "anim_celebration_silly_dancing",
      "anim_celebration_tai_chi_dance",
    ]) {
      expect(DEFAULT_BOXING_CATALOG.find((item) => item.id === id)?.priceTrc).toBe(500);
    }
    expect(celebrations.length).toBeGreaterThanOrEqual(9);
  });

  it("grants every new fighter the common basic boxing kit plus their style starters", async () => {
    const { service } = createMemoryBoxingService();
    const parsed = validateCreateFighterInput({
      name: "Basic Skills Boxer",
      gender: "male",
      bodyType: "welter_athletic",
      heightCm: 178,
      fightingStyle: "out_boxer",
      stance: "orthodox",
    });
    if (!parsed.ok) throw new Error(parsed.error);
    const fighter = await service.createFighter("starter-skill-member", parsed.data);
    const owned = new Set(fighter.ownedTechniques.map((skill) => skill.techniqueId));
    for (const skillId of UNIVERSAL_STARTER_TECHNIQUE_IDS) {
      expect(owned.has(skillId)).toBe(true);
    }
    for (const skillId of getFighterStarterTechniqueIds("out_boxer")) {
      expect(owned.has(skillId)).toBe(true);
    }
    expect(fighter.equippedTechniques.length).toBeLessThanOrEqual(fighter.maxTechniqueSlots);
  });
  it("enforces max 3 saved fighters per member, CRUD, and slot reuse on delete", async () => {
    const { service } = createMemoryBoxingService();
    const userA = "user-alpha";

    const createOne = async (name: string, style: "out_boxer" | "slugger" | "swarmer") => {
      const parsed = validateCreateFighterInput({
        name,
        gender: "male",
        bodyType: "welter_athletic",
        heightCm: 178,
        fightingStyle: style,
        stance: "orthodox",
      });
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) throw new Error(parsed.error);
      return service.createFighter(userA, parsed.data);
    };

    const f1 = await createOne("Fighter One", "out_boxer");
    const f2 = await createOne("Fighter Two", "slugger");
    const f3 = await createOne("Fighter Three", "swarmer");
    expect([f1.slot, f2.slot, f3.slot]).toEqual([1, 2, 3]);

    // 4th active fighter must fail cleanly
    await expect(createOne("Fighter Four", "out_boxer")).rejects.toMatchObject({
      code: "MAX_FIGHTERS_REACHED",
      status: 409,
    });

    // Delete slot 2 -> creating a 4th now occupies slot 2
    await service.deleteFighter(userA, f2.id);
    const f4 = await createOne("Fighter Replacement", "out_boxer");
    expect(f4.slot).toBe(2);
    expect((await service.listFighters(userA)).length).toBe(3);
  });

  it("enforces strict ownership isolation across different TRC accounts", async () => {
    const { service } = createMemoryBoxingService();
    const parsed = validateCreateFighterInput({
      name: "Adaeze",
      gender: "female",
      bodyType: "lean_flyweight",
      heightCm: 165,
      fightingStyle: "counter_puncher",
      stance: "southpaw",
    });
    if (!parsed.ok) throw new Error(parsed.error);
    const ada = await service.createFighter("owner-1", parsed.data);

    await expect(service.getFighterOwned("attacker-2", ada.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      service.updateFighterProfile("attacker-2", ada.id, { name: "Hacked" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(service.deleteFighter("attacker-2", ada.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      service.trainAttribute("attacker-2", ada.id, "power", 1),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("enforces technique ownership, 2->3 slot limits, and preserves owned techniques across style switches", async () => {
    const { service, store } = createMemoryBoxingService();
    const uid = "member-tech";
    store.seedTestWalletBalance(uid, 10_000);
    await service.updateSettings("admin-1", {
      enabled: true,
      pricesEnabled: true,
      shopLivePurchasingEnabled: true,
    });

    const parsed = validateCreateFighterInput({
      name: "Kofi Stylist",
      gender: "male",
      bodyType: "middleweight_balanced",
      heightCm: 184,
      fightingStyle: "out_boxer",
      stance: "orthodox",
    });
    if (!parsed.ok) throw new Error(parsed.error);
    const f = await service.createFighter(uid, parsed.data);

    // Reject equipping an unowned shop technique
    await expect(
      service.equipTechniques(uid, f.id, ["tech_snap_jab", "tech_check_hook"]),
    ).rejects.toMatchObject({ code: "TECHNIQUE_NOT_OWNED" });

    // Reject equipping 3 techniques on a 2-slot fighter
    await expect(
      service.equipTechniques(uid, f.id, [
        "tech_snap_jab",
        "tech_perimeter_pivot",
        "tech_long_cross",
      ]),
    ).rejects.toMatchObject({ code: "SLOT_LIMIT_EXCEEDED" });

    // Purchase a shop technique & unlock 3rd slot
    await service.purchaseCatalogItem({
      userId: uid,
      itemId: "tech_check_hook",
      idempotencyKey: "key_tech_buy_001",
      fighterId: f.id,
    });
    await service.purchaseCatalogItem({
      userId: uid,
      itemId: "dev_third_technique_slot",
      idempotencyKey: "key_slot_unlock_001",
      fighterId: f.id,
    });

    // Change fighting style -> must NOT erase purchased technique ownership!
    const afterStyleChange = await service.updateFighterProfile(uid, f.id, {
      fightingStyle: "slugger",
    });
    expect(afterStyleChange.fightingStyle).toBe("slugger");
    expect(
      afterStyleChange.ownedTechniques.some((t) => t.techniqueId === "tech_check_hook"),
    ).toBe(true);

    // Equip 3 owned techniques now succeeds
    const equipped = await service.equipTechniques(uid, f.id, [
      "tech_snap_jab",
      "tech_long_cross",
      "tech_check_hook",
    ]);
    expect(equipped.equippedTechniques).toEqual([
      "tech_snap_jab",
      "tech_long_cross",
      "tech_check_hook",
    ]);
  });

  it("enforces diminishing returns on training upgrades and hard caps every stat at 100", async () => {
    const { service, store } = createMemoryBoxingService();
    const uid = "member-gym";
    store.seedTestWalletBalance(uid, 200);
    await service.updateSettings("admin-1", {
      enabled: true,
      pricesEnabled: true,
      shopLivePurchasingEnabled: true,
    });

    const parsed = validateCreateFighterInput({
      name: "Gym Grinder",
      gender: "male",
      bodyType: "heavyweight_power",
      heightCm: 192,
      fightingStyle: "slugger",
      stance: "orthodox",
    });
    if (!parsed.ok) throw new Error(parsed.error);
    let f = await service.createFighter(uid, parsed.data);

    // Diminishing returns check: slugger power starts at 75 -> costs 3 TP each below 85, more at higher tiers
    expect(calculateUpgradeCost(55, 1)).toBe(1);
    expect(calculateUpgradeCost(75, 1)).toBe(3);
    expect(calculateUpgradeCost(98, 2)).toBe(24);

    // Grant lots of training credits and convert to TP
    for (let i = 0; i < 6; i++) {
      await service.purchaseCatalogItem({
        userId: uid,
        itemId: "dev_training_pack_15",
        idempotencyKey: `gym_pack_${i}_xxxxxxxx`,
        fighterId: f.id,
      });
    }
    f = await service.convertTrainingCredits(uid, f.id, 50);

    // Push power step-by-step up to 100
    while (f.attributes.power < MAX_ATTRIBUTE_VALUE) {
      f = await service.trainAttribute(uid, f.id, "power", 1);
    }
    expect(f.attributes.power).toBe(100);

    // 101 must fail cleanly
    await expect(service.trainAttribute(uid, f.id, "power", 1)).rejects.toMatchObject({
      code: "ATTRIBUTE_CAPPED",
    });
  });

  it("protects TRC Coin shop with feature gate, idempotency, balance checks, and duplicate guards", async () => {
    const { service, store } = createMemoryBoxingService();
    const uid = "shopper-1";
    store.seedTestWalletBalance(uid, 20);

    // 1. Default live purchasing is gated OFF
    await expect(
      service.purchaseCatalogItem({
        userId: uid,
        itemId: "cos_gloves_obsidian_gold",
        idempotencyKey: "shop_gate_test_001",
      }),
    ).rejects.toMatchObject({ code: "PURCHASING_GATED" });
    expect(store.getTestWalletBalance(uid)).toBe(20);

    // Enable live shop gate
    await service.updateSettings("admin-1", {
      enabled: true,
      pricesEnabled: true,
      shopLivePurchasingEnabled: true,
    });

    // 2. Successful purchase debits 8 TRC -> remaining 12 TRC
    const r1 = await service.purchaseCatalogItem({
      userId: uid,
      itemId: "cos_gloves_obsidian_gold",
      idempotencyKey: "shop_buy_gloves_001",
    });
    expect(r1.idempotent).toBe(false);
    expect(r1.remainingTrc).toBe(12);
    expect(store.getTestWalletBalance(uid)).toBe(12);

    // 3. Replaying same idempotencyKey returns cached result WITHOUT double-debiting!
    const r1Retry = await service.purchaseCatalogItem({
      userId: uid,
      itemId: "cos_gloves_obsidian_gold",
      idempotencyKey: "shop_buy_gloves_001",
    });
    expect(r1Retry.idempotent).toBe(true);
    expect(store.getTestWalletBalance(uid)).toBe(12);

    // 4. Different key on already owned non-consumable rejected BEFORE debit
    await expect(
      service.purchaseCatalogItem({
        userId: uid,
        itemId: "cos_gloves_obsidian_gold",
        idempotencyKey: "shop_buy_gloves_002",
      }),
    ).rejects.toMatchObject({ code: "ALREADY_OWNED" });
    expect(store.getTestWalletBalance(uid)).toBe(12);

    // 5. Insufficient spendable balance check (cost 14 > remaining 12)
    await expect(
      service.purchaseCatalogItem({
        userId: uid,
        itemId: "cos_robe_championship",
        idempotencyKey: "shop_buy_robe_fail_001",
      }),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_BALANCE" });
    expect(store.getTestWalletBalance(uid)).toBe(12);
  });

  it("requires purchased celebration ownership before a fighter can equip it", async () => {
    const { service, store } = createMemoryBoxingService();
    const uid = "celebration-owner";
    store.seedTestWalletBalance(uid, 1000);
    await service.updateSettings("admin-1", {
      enabled: true,
      pricesEnabled: true,
      shopLivePurchasingEnabled: true,
    });
    const parsed = validateCreateFighterInput({
      name: "Victory Dancer",
      gender: "male",
      bodyType: "welter_athletic",
      heightCm: 178,
      fightingStyle: "out_boxer",
      stance: "orthodox",
    });
    if (!parsed.ok) throw new Error(parsed.error);
    const fighter = await service.createFighter(uid, parsed.data);

    await expect(
      service.updateFighterProfile(uid, fighter.id, {
        equippedCosmetics: { victoryAnimId: "celebration_backflip" },
      }),
    ).rejects.toMatchObject({ code: "ANIMATION_NOT_OWNED" });

    const purchase = await service.purchaseCatalogItem({
      userId: uid,
      itemId: "anim_celebration_backflip",
      idempotencyKey: "celebration_buy_001",
      fighterId: fighter.id,
    });
    expect(purchase.priceTrc).toBe(500);
    expect(purchase.remainingTrc).toBe(500);

    const equipped = await service.updateFighterProfile(uid, fighter.id, {
      equippedCosmetics: { victoryAnimId: "celebration_backflip" },
    });
    expect(equipped.equippedCosmetics.victoryAnimId).toBe("celebration_backflip");
  });

  it("locks Equalised Championship tournament snapshots and records permanent public fight history", async () => {
    const { service } = createMemoryBoxingService();
    const uid = "tourney-boxer";
    const parsed = validateCreateFighterInput({
      name: "Ngozi Champ",
      gender: "female",
      bodyType: "welter_athletic",
      heightCm: 171,
      fightingStyle: "out_boxer",
      stance: "orthodox",
    });
    if (!parsed.ok) throw new Error(parsed.error);
    const f = await service.createFighter(uid, parsed.data);

    // Register into Equalised Championship -> snapshot freezes all combat stats to 75
    const reg = await service.registerFighterForTournament({
      userId: uid,
      tournamentId: "trc-bx-equalised-championship",
      fighterId: f.id,
    });
    expect(reg.snapshot.equalised).toBe(true);
    expect(reg.snapshot.attributes).toEqual(EQUALISED_ATTRIBUTES);

    // Upgrade fighter stats AFTER registration -> locked snapshot does NOT mutate!
    await service.trainAttribute(uid, f.id, "power", 2);
    expect(reg.snapshot.attributes.power).toBe(75);

    // Record CPU match & verify public profile separates fighter record cleanly without exposing userId
    const matchInput = validateRecordMatchInput({
      fighterId: f.id,
      opponentName: "Musa Anvil",
      opponentStyle: "slugger",
      opponentRating: 72,
      mode: "cpu_bout",
      competitionFormat: "equalised_championship",
      outcome: "win",
      method: "KO",
      endedRound: 2,
      endedTimeSec: 54,
      roundsScheduled: 3,
      knockdownsScored: 2,
      knockdownsSuffered: 0,
      judgeScores: ["20-16", "20-16", "20-16"],
      rounds: [
        {
          roundNumber: 1,
          fighterPoints: 10,
          opponentPoints: 9,
          fighterThrown: 24,
          fighterLanded: 14,
          opponentThrown: 18,
          opponentLanded: 7,
          fighterKnockdowns: 1,
          opponentKnockdowns: 0,
        },
        {
          roundNumber: 2,
          fighterPoints: 10,
          opponentPoints: 8,
          fighterThrown: 19,
          fighterLanded: 12,
          opponentThrown: 11,
          opponentLanded: 3,
          fighterKnockdowns: 1,
          opponentKnockdowns: 0,
        },
      ],
    });
    expect(matchInput.ok).toBe(true);
    if (!matchInput.ok) throw new Error(matchInput.error);

    await service.recordMatch(uid, matchInput.data);
    const pub = await service.getPublicFighterProfile(f.id);
    expect(pub).not.toBeNull();
    expect(pub?.wins).toBe(1);
    expect(pub?.knockouts).toBe(1);
    expect(pub?.knockoutPercentage).toBe(100);
    expect(pub?.recentMatches.length).toBe(1);
    expect((pub as unknown as Record<string, unknown>).userId).toBeUndefined();
  });

  it("verifies all generated 3D GLB assets exist and parse cleanly", async () => {
    const baseDir = path.resolve(process.cwd(), "public", "assets", "boxing");
    const requiredGlbs = [
      "characters/boxer_male_base.glb",
      "characters/boxer_female_base.glb",
      "cosmetics/hair_short.glb",
      "cosmetics/hair_ponytail.glb",
      "cosmetics/hair_afro.glb",
      "cosmetics/hair_bob.glb",
      "cosmetics/hair_mohawk.glb",
      "cosmetics/hair_cornrows.glb",
      "cosmetics/hair_box_braids.glb",
      "cosmetics/entrance_robe.glb",
      "cosmetics/gloves_pack.glb",
      "animations/boxing_core_clips.glb",
      "animations/boxing_showcase_clips.glb",
      "venue/boxing_ring.glb",
      "venue/boxing_arena_shell.glb",
      "venue/crowd_spectators.glb",
      "venue/corner_crew.glb",
      "characters/referee_rig.glb",
    ];
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
    for (const rel of requiredGlbs) {
      const fullPath = path.join(baseDir, rel);
      expect(fs.existsSync(fullPath)).toBe(true);
      const doc = await io.read(fullPath);
      expect(doc.getRoot().listNodes().length).toBeGreaterThan(0);
    }

    const coreAnimDoc = await io.read(
      path.join(baseDir, "animations/boxing_core_clips.glb"),
    );
    const coreClipNames = coreAnimDoc.getRoot().listAnimations().map((a) => a.getName());
    expect(coreClipNames.length).toBeGreaterThanOrEqual(85);
    for (const requiredClip of [
      "bx_pro_idle",
      "bx_guard_high",
      "bx_block_impact",
      "bx_jab_left",
      "bx_cross_right",
      "bx_hook_left_pro",
      "bx_uppercut_right_pro",
      "bx_body_hook_left_pro",
      "bx_knockdown_drop",
      "bx_grounded_down",
      "bx_get_up_fight",
    ]) {
      expect(coreClipNames).toContain(requiredClip);
    }
  });
});
