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

  it("marks partial or scheduler warnings as warning", () => {
    expect(
      feedbackTone("Safeguards saved. The scheduler was not registered.")
    ).toBe("warning");
    expect(
      feedbackTone(
        "Safeguards saved and cron jobs registered, but pg_net is not enabled (http_ready is false)."
      )
    ).toBe("warning");
    expect(feedbackTone("Did not queue any recipients.")).toBe("warning");
  });

  it("defaults to info for dry-run and zero-op copy", () => {
    expect(feedbackTone("Dry run only. Eligible 3.")).toBe("info");
    expect(feedbackTone("Nothing was queued.")).toBe("info");
  });
});
