export type FeaturedStoryGameId = "japa" | "danfo";

export interface FeaturedStoryScene {
  readonly title: string;
  readonly caption: string;
  readonly firstAction: "talk" | "walk" | "sit_talk" | "call_passengers" | "drive";
  readonly secondAction: "talk" | "walk" | "point" | "hail" | "wave";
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
      firstAction: "talk",
      secondAction: "talk",
    },
    {
      title: "Explore the city",
      caption: "Move through a living city and find your way.",
      firstAction: "walk",
      secondAction: "walk",
    },
    {
      title: "A fresh start",
      caption: "Make connections and build your next chapter.",
      firstAction: "sit_talk",
      secondAction: "point",
    },
  ],
  danfo: [
    {
      title: "Call for passengers",
      caption: "A conductor hails commuters at a Lagos bus stop.",
      firstAction: "call_passengers",
      secondAction: "hail",
    },
    {
      title: "Board and collect fares",
      caption: "Handle passengers, conversations and daily fares.",
      firstAction: "talk",
      secondAction: "point",
    },
    {
      title: "Take the Lagos route",
      caption: "Get behind the wheel and move through city traffic.",
      firstAction: "drive",
      secondAction: "wave",
    },
  ],
};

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
