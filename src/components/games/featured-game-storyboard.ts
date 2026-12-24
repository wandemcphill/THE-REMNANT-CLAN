import type { TrcCharacterAction } from "@/lib/assets/trcLocalCharacterLibrary";

export type FeaturedStoryGameId = "japa" | "danfo";

export interface FeaturedStoryScene {
  readonly title: string;
  readonly caption: string;
  readonly firstSpeaker: string;
  readonly firstLine: string;
  readonly secondSpeaker: string;
  readonly secondLine: string;
  readonly firstAction: TrcCharacterAction;
  readonly secondAction: TrcCharacterAction;
}

export const FEATURED_STORY_SCENE_SECONDS = 4.2;

export const FEATURED_GAME_STORYBOARDS: Record<
  FeaturedStoryGameId,
  readonly FeaturedStoryScene[]
> = {
  japa: [
    {
      title: "Street conversations",
      caption: "Meet people, talk and build relationships.",
      firstSpeaker: "Tobi",
      firstLine: "You dey thinking about japa?",
      secondSpeaker: "Amara",
      secondLine: "Yes. I want a better opportunity.",
      firstAction: "talk",
      secondAction: "talk",
    },
    {
      title: "Explore the city",
      caption: "Move through a living city and find your way.",
      firstSpeaker: "Tobi",
      firstLine: "Have you planned the route?",
      secondSpeaker: "Amara",
      secondLine: "Let's map it out before we move.",
      firstAction: "walk",
      secondAction: "walk",
    },
    {
      title: "A fresh start",
      caption: "Make connections and build your next chapter.",
      firstSpeaker: "Amara",
      firstLine: "A new city, a fresh start.",
      secondSpeaker: "Tobi",
      secondLine: "We'll make this next chapter count.",
      firstAction: "talk",
      secondAction: "point",
    },
  ],
  danfo: [
    {
      title: "Call for passengers",
      caption: "A conductor hails commuters at a Lagos bus stop.",
      firstSpeaker: "Conductor",
      firstLine: "Yaba! Ojuelegba! Enter with your change.",
      secondSpeaker: "Passenger",
      secondLine: "Oga, Yaba. How much be the fare?",
      firstAction: "call_passengers",
      secondAction: "hail",
    },
    {
      title: "Board and collect fares",
      caption: "Handle passengers, conversations and daily fares.",
      firstSpeaker: "Conductor",
      firstLine: "Move inside, make room for others.",
      secondSpeaker: "Passenger",
      secondLine: "I don pay. Where I go sit?",
      firstAction: "talk",
      secondAction: "point",
    },
    {
      title: "Take the Lagos route",
      caption: "Get behind the wheel and move through city traffic.",
      firstSpeaker: "Passenger",
      firstLine: "Oga, na this stop I dey come down.",
      secondSpeaker: "Conductor",
      secondLine: "No wahala. Hold tight, we dey stop.",
      firstAction: "drive",
      secondAction: "hail",
    },
  ],
};

export interface FeaturedBoxingStoryScene {
  readonly title: string;
  readonly caption: string;
  readonly attackerState:
    | "idle"
    | "attack_combo"
    | "attack_uppercut_right"
    | "victory";
  readonly defenderState: "idle" | "hit_head" | "hit_heavy" | "knocked_down";
}

export const FEATURED_BOXING_STORYBOARD: readonly FeaturedBoxingStoryScene[] = [
  {
    title: "Fight night face-off",
    caption: "Two custom TRC fighters enter the championship ring.",
    attackerState: "idle",
    defenderState: "idle",
  },
  {
    title: "Fast combinations",
    caption: "Real TRC punch clips, impact reactions and fight effects.",
    attackerState: "attack_combo",
    defenderState: "hit_head",
  },
  {
    title: "Power shot and victory",
    caption: "Land the big moment, then celebrate the result.",
    attackerState: "attack_uppercut_right",
    defenderState: "hit_heavy",
  },
];

export function getFeaturedStorySceneIndex(
  gameId: FeaturedStoryGameId,
  elapsedSeconds: number,
): number {
  const scenes = FEATURED_GAME_STORYBOARDS[gameId];
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return 0;
  const cycle = FEATURED_STORY_SCENE_SECONDS * scenes.length;
  const normalized = elapsedSeconds % cycle;
  return Math.min(
    scenes.length - 1,
    Math.floor(normalized / FEATURED_STORY_SCENE_SECONDS),
  );
}

export function getFeaturedBoxingSceneIndex(elapsedSeconds: number): number {
  const sceneCount = FEATURED_BOXING_STORYBOARD.length;
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return 0;
  const cycle = FEATURED_STORY_SCENE_SECONDS * sceneCount;
  return Math.min(
    sceneCount - 1,
    Math.floor((elapsedSeconds % cycle) / FEATURED_STORY_SCENE_SECONDS),
  );
}
