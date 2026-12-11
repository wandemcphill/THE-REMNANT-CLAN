import { describe, expect, it } from "vitest";
import { buildAccomplishmentShareTargets } from "@/lib/accomplishments/accomplishment-service";

describe("Accomplishment Share Card & Fallback Links", () => {
  it("generates accurate WhatsApp, X, Telegram, Facebook & TikTok export fallback links without falsely claiming direct TikTok posting", () => {
    const res = buildAccomplishmentShareTargets({
      slug: "win-chase-1234",
      title: "Won CHASE 4-Player Grand Final",
      username: "ada_ng",
      origin: "https://theremnantclan.com",
    });

    expect(res.canonicalUrl).toBe("https://theremnantclan.com/results/win-chase-1234");
    expect(res.imageUrl).toBe(
      "https://theremnantclan.com/api/accomplishments/win-chase-1234/card",
    );
    expect(res.whatsappUrl).toContain("https://wa.me/?text=");
    expect(res.whatsappUrl).toContain("win-chase-1234");
    expect(res.xUrl).toContain("twitter.com/intent/tweet");
    expect(res.telegramUrl).toContain("t.me/share/url");
    expect(res.facebookUrl).toContain("facebook.com/sharer");
    expect(res.supportsDirectTikTokPost).toBe(false);
    expect(res.tiktokCaption).toContain("#TheRemnantClan");
  });
});
