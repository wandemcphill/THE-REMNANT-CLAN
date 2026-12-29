import { describe, expect, it } from "vitest";
import { getHighlightCanvasSize } from "./BoxingHighlightExporter";

describe("TRC Boxing social highlight formats", () => {
  it("exports vertical video for Status, Reels, TikTok and Shorts", () => {
    expect(getHighlightCanvasSize("9:16")).toEqual({ width: 720, height: 1280 });
  });

  it("exports portrait feed video", () => {
    expect(getHighlightCanvasSize("4:5")).toEqual({ width: 864, height: 1080 });
  });

  it("exports square social feed video", () => {
    expect(getHighlightCanvasSize("1:1")).toEqual({ width: 1080, height: 1080 });
  });

  it("exports landscape video for wide social uploads", () => {
    expect(getHighlightCanvasSize("16:9")).toEqual({ width: 1280, height: 720 });
  });
});
