import { describe, expect, it } from "vitest";
import {
  FEATURED_GAME_STORYBOARDS,
  FEATURED_STORY_SCENE_SECONDS,
  getFeaturedStorySceneIndex,
} from "@/components/games/featured-game-storyboard";

describe("homepage game storyboards", () => {
  it("gives JAPA three distinct character-led scenes", () => {
    const scenes = FEATURED_GAME_STORYBOARDS.japa;
    expect(scenes).toHaveLength(3);
    expect(scenes.map((scene) => scene.title)).toEqual([
      "Street conversations",
      "Explore the city",
      "A fresh start",
    ]);
    expect(scenes[0].firstAction).toBe("talk");
    expect(scenes[0].secondAction).toBe("talk");
    expect(scenes[1].firstAction).toBe("walk");
    expect(scenes[2].firstAction).toBe("sit_talk");
  });

  it("gives TRC Danfo three distinct bus-life scenes", () => {
    const scenes = FEATURED_GAME_STORYBOARDS.danfo;
    expect(scenes).toHaveLength(3);
    expect(scenes.map((scene) => scene.title)).toEqual([
      "Call for passengers",
      "Board and collect fares",
      "Take the Lagos route",
    ]);
    expect(scenes[0].firstAction).toBe("call_passengers");
    expect(scenes[0].secondAction).toBe("hail");
    expect(scenes[2].firstAction).toBe("drive");
  });

  it("cycles through every scene and wraps back to the first", () => {
    expect(getFeaturedStorySceneIndex("japa", 0)).toBe(0);
    expect(getFeaturedStorySceneIndex("japa", FEATURED_STORY_SCENE_SECONDS)).toBe(1);
    expect(getFeaturedStorySceneIndex("japa", FEATURED_STORY_SCENE_SECONDS * 2)).toBe(2);
    expect(getFeaturedStorySceneIndex("japa", FEATURED_STORY_SCENE_SECONDS * 3)).toBe(0);
    expect(getFeaturedStorySceneIndex("danfo", FEATURED_STORY_SCENE_SECONDS * 2 + 1)).toBe(2);
  });

  it("uses the first scene for invalid or negative elapsed time", () => {
    expect(getFeaturedStorySceneIndex("danfo", -1)).toBe(0);
    expect(getFeaturedStorySceneIndex("japa", Number.NaN)).toBe(0);
  });
});
