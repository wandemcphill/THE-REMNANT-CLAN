export type BoxingSkillCategory =
  | "attack"
  | "combo"
  | "defence"
  | "footwork"
  | "reaction"
  | "knockdown"
  | "recovery"
  | "stance"
  | "entrance"
  | "celebration";

export type BoxingSkillTier = "basic" | "good" | "exquisite" | "system";
export type BoxingSkillImpact = "routine" | "useful" | "high" | "match_deciding";

export interface BoxingMixamoSkill {
  /** Exact FBX basename from the supplied BOXING SKILLS archive. */
  sourceFile: string;
  /** Ara 3D Gen pack item ID, matching its cleanName + idFrom convention. */
  animationId: string;
  name: string;
  category: BoxingSkillCategory;
  tier: BoxingSkillTier;
  /** Paid move/defence skill price. Basic and system animations are never debited. */
  priceTrc: number;
  impact: BoxingSkillImpact;
}

/** 97 source files from BOXING SKILLS.zip, classified by what the animation does. */
const RAW_SKILLS: Array<{
  file: string;
  category: BoxingSkillCategory;
  tier: BoxingSkillTier;
  price?: number;
  impact?: BoxingSkillImpact;
}> = [
  {file:"4 Punch Combo.fbx",category:"combo",tier:"exquisite",price:5000,impact:"match_deciding"},
  {file:"8 Combo Punch.fbx",category:"combo",tier:"exquisite",price:5000,impact:"match_deciding"},
  {file:"big Head Hit from a left punch.fbx",category:"reaction",tier:"system"},
  {file:"big Head Hit from a right punch.fbx",category:"reaction",tier:"system"},
  {file:"big Head Hit from a straight punch.fbx",category:"reaction",tier:"system"},
  {file:"big hit in the rib.fbx",category:"reaction",tier:"system"},
  {file:"big hit to d body by uppercut.fbx",category:"reaction",tier:"system"},
  {file:"Big Kidney Hit.fbx",category:"reaction",tier:"system"},
  {file:"Big Rib Hit.fbx",category:"reaction",tier:"system"},
  {file:"Big Side Hit.fbx",category:"reaction",tier:"system"},
  {file:"Big Stomach Hit.fbx",category:"reaction",tier:"system"},
  {file:"body hit by straight punch.fbx",category:"reaction",tier:"system"},
  {file:"Body Jab Cross long.fbx",category:"combo",tier:"exquisite",price:4000,impact:"match_deciding"},
  {file:"Body Jab Cross medium.fbx",category:"combo",tier:"good",price:2500,impact:"high"},
  {file:"Body Jab Cross short.fbx",category:"combo",tier:"good",price:1500,impact:"useful"},
  {file:"bouncing boxing idle.fbx",category:"stance",tier:"basic"},
  {file:"Bouncing Fight Idle with guard up.fbx",category:"defence",tier:"basic"},
  {file:"boxing dadge retreat.fbx",category:"defence",tier:"basic"},
  {file:"boxing dodge advance.fbx",category:"defence",tier:"basic"},
  {file:"Crouch To Stand.fbx",category:"recovery",tier:"system"},
  {file:"Defeat (1).fbx",category:"celebration",tier:"system"},
  {file:"Entring ring.fbx",category:"entrance",tier:"system"},
  {file:"Fighting Idle.fbx",category:"stance",tier:"basic"},
  {file:"getting rocked by A Big Uppercut.fbx",category:"reaction",tier:"system"},
  {file:"Getting Up from back.fbx",category:"recovery",tier:"system"},
  {file:"Getting Up from stomach.fbx",category:"recovery",tier:"system"},
  {file:"high Center Block.fbx",category:"defence",tier:"basic"},
  {file:"high Left Block.fbx",category:"defence",tier:"good",price:1500,impact:"useful"},
  {file:"high Left Pivot.fbx",category:"footwork",tier:"good",price:2000,impact:"high"},
  {file:"high Right Block.fbx",category:"defence",tier:"good",price:1500,impact:"useful"},
  {file:"high Right Pivot.fbx",category:"footwork",tier:"good",price:2000,impact:"high"},
  {file:"Hit Reaction.fbx",category:"reaction",tier:"system"},
  {file:"Hit To Body by right uppercut.fbx",category:"reaction",tier:"system"},
  {file:"Hit To Body by straight punch.fbx",category:"reaction",tier:"system"},
  {file:"Hook to body.fbx",category:"attack",tier:"good",price:2500,impact:"high"},
  {file:"Idle.fbx",category:"stance",tier:"basic"},
  {file:"Jab Cross long.fbx",category:"combo",tier:"exquisite",price:4000,impact:"match_deciding"},
  {file:"Kidney Hit.fbx",category:"reaction",tier:"system"},
  {file:"Knocked Out falling on back.fbx",category:"knockdown",tier:"system"},
  {file:"Knocked Out falling on stomach.fbx",category:"knockdown",tier:"system"},
  {file:"left side step walk.fbx",category:"footwork",tier:"basic"},
  {file:"Light Hit To Head from left punch.fbx",category:"reaction",tier:"system"},
  {file:"Light Hit To Head from right punch.fbx",category:"reaction",tier:"system"},
  {file:"Light Hit To Head from straight punch.fbx",category:"reaction",tier:"system"},
  {file:"light hit to the head from a left punch.fbx",category:"reaction",tier:"system"},
  {file:"light hit to the head from a straight punch.fbx",category:"reaction",tier:"system"},
  {file:"Livershot Knockdown.fbx",category:"knockdown",tier:"system"},
  {file:"long body Lead Jab.fbx",category:"attack",tier:"good",price:1500,impact:"useful"},
  {file:"long head jab.fbx",category:"attack",tier:"basic"},
  {file:"long hook punch to body.fbx",category:"attack",tier:"exquisite",price:3500,impact:"high"},
  {file:"long hook punch to the head.fbx",category:"attack",tier:"exquisite",price:4000,impact:"match_deciding"},
  {file:"Long Left Side Step.fbx",category:"footwork",tier:"good",price:1000,impact:"useful"},
  {file:"Long Right Side Step.fbx",category:"footwork",tier:"good",price:1000,impact:"useful"},
  {file:"long Step Backward.fbx",category:"footwork",tier:"basic"},
  {file:"Long Step Forward.fbx",category:"footwork",tier:"basic"},
  {file:"low Center Block.fbx",category:"defence",tier:"basic"},
  {file:"low Left Block.fbx",category:"defence",tier:"good",price:1500,impact:"useful"},
  {file:"low Left Pivot.fbx",category:"footwork",tier:"good",price:2000,impact:"high"},
  {file:"low Right Block.fbx",category:"defence",tier:"good",price:1500,impact:"useful"},
  {file:"low Right Pivot.fbx",category:"footwork",tier:"good",price:2000,impact:"high"},
  {file:"medium Head Hit from straight punch.fbx",category:"reaction",tier:"system"},
  {file:"medium head Jab.fbx",category:"attack",tier:"basic"},
  {file:"Medium Hit To Head from left punch.fbx",category:"reaction",tier:"system"},
  {file:"Medium Hit To Head from right punch.fbx",category:"reaction",tier:"system"},
  {file:"Medium Hit To Head from straight punch.fbx",category:"reaction",tier:"system"},
  {file:"medium hit to the head from a right punch.fbx",category:"reaction",tier:"system"},
  {file:"medium Jab Cross to the head.fbx",category:"combo",tier:"good",price:2500,impact:"high"},
  {file:"Medium Left Side Step.fbx",category:"footwork",tier:"good",price:1000,impact:"useful"},
  {file:"Medium Right Side Step.fbx",category:"footwork",tier:"good",price:1000,impact:"useful"},
  {file:"medium Step Backward.fbx",category:"footwork",tier:"basic"},
  {file:"Medium Step Forward.fbx",category:"footwork",tier:"basic"},
  {file:"mid body jab.fbx",category:"attack",tier:"good",price:1000,impact:"useful"},
  {file:"mid hook punch to the body.fbx",category:"attack",tier:"good",price:2000,impact:"high"},
  {file:"mid hook punch to the head.fbx",category:"attack",tier:"good",price:2500,impact:"high"},
  {file:"Quick Formal Bow.fbx",category:"entrance",tier:"system"},
  {file:"Quick Informal Bow.fbx",category:"entrance",tier:"system"},
  {file:"Receive Stomach Uppercut.fbx",category:"reaction",tier:"system"},
  {file:"Receive Uppercut To The Face.fbx",category:"reaction",tier:"system"},
  {file:"Receiving An Uppercut.fbx",category:"reaction",tier:"system"},
  {file:"Rib Hit.fbx",category:"reaction",tier:"system"},
  {file:"short body jab.fbx",category:"attack",tier:"basic"},
  {file:"short hook punch to body.fbx",category:"attack",tier:"good",price:1500,impact:"useful"},
  {file:"short Jab Cross.fbx",category:"combo",tier:"good",price:1500,impact:"useful"},
  {file:"Short Left Side Step.fbx",category:"footwork",tier:"basic"},
  {file:"Short Right Side Step.fbx",category:"footwork",tier:"basic"},
  {file:"short Step Backward.fbx",category:"footwork",tier:"basic"},
  {file:"Short Step Forward.fbx",category:"footwork",tier:"basic"},
  {file:"Side Hit.fbx",category:"reaction",tier:"system"},
  {file:"stance.fbx",category:"stance",tier:"basic"},
  {file:"Stumble Backwards.fbx",category:"reaction",tier:"system"},
  {file:"Taunt.fbx",category:"celebration",tier:"basic"},
  {file:"uppercut to the body.fbx",category:"attack",tier:"good",price:2500,impact:"high"},
  {file:"Victory (1).fbx",category:"celebration",tier:"system"},
  {file:"Walking advancing forward.fbx",category:"footwork",tier:"basic"},
  {file:"Walking Backwards.fbx",category:"footwork",tier:"basic"},
  {file:"Warming Up.fbx",category:"stance",tier:"basic"},
  {file:"Zombie Punching.fbx",category:"attack",tier:"good",price:2000,impact:"useful"},
];

function toAraPackItemId(file: string): string {
  return file.replace(/\\.fbx$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48) || "animation";
}

function toDisplayName(file: string): string {
  return file.replace(/\\.fbx$/i, "").replace(/[_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\\s*\\((\\d+)\\)\\s*$/, " $1").replace(/\\s+/g, " ").trim()
    .replace(/^./, (c) => c.toUpperCase());
}

export const BOXING_MIXAMO_SKILLS: readonly BoxingMixamoSkill[] = RAW_SKILLS.map((entry) => ({
  sourceFile: entry.file,
  animationId: toAraPackItemId(entry.file),
  name: toDisplayName(entry.file),
  category: entry.category,
  tier: entry.tier,
  priceTrc: entry.price ?? 0,
  impact: entry.impact ?? "routine",
}));

export const BOXING_SKILLS_BY_ID: ReadonlyMap<string, BoxingMixamoSkill> = new Map(
  BOXING_MIXAMO_SKILLS.map((skill) => [skill.animationId, skill]),
);

export const BOXING_SKILL_COUNTS = {
  total: BOXING_MIXAMO_SKILLS.length,
  basic: BOXING_MIXAMO_SKILLS.filter((skill) => skill.tier === "basic").length,
  good: BOXING_MIXAMO_SKILLS.filter((skill) => skill.tier === "good").length,
  exquisite: BOXING_MIXAMO_SKILLS.filter((skill) => skill.tier === "exquisite").length,
  system: BOXING_MIXAMO_SKILLS.filter((skill) => skill.tier === "system").length,
} as const;
