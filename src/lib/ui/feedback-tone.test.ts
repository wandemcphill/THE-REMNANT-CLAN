import { describe, expect, it } from "vitest";
import { feedbackTone } from "./feedback-tone";

describe("feedbackTone", () => {
  it("marks failure copy as error", () => {
    expect(feedbackTone("Could not expire stale P2P orders.")).toBe("error");
    expect(feedbackTone("Resolution reason is required.")).toBe("error");
  });

  it("marks success copy as success", () => {
    expect(feedbackTone("✓ Inquiry marked approved")).toBe("success");
    expect(feedbackTone("Provider settings saved.")).toBe("success");
  });

  it("defaults to info", () => {
    expect(feedbackTone("Dry run only. Eligible 3.")).toBe("info");
  });
});
