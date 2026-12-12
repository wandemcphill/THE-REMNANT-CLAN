import { describe, expect, it } from "vitest";
import { selectPublicHomePeople, type PublicHomeProfile } from "./public-home";

describe("selectPublicHomePeople", () => {
  it("keeps the canonical MUMCY IMISI account as host when another super admin exists", () => {
    const tundeOni: PublicHomeProfile = {
      id: "u-tunde",
      username: "tundeoni",
      display_name: "Tunde Oni",
      tiktok_handle: "@tundeoni",
      role: "mumcy_imisi",
      avatar_url: null,
      bio: null,
      top_gifter_rank: null,
      gifter_coins_manual: 0,
    };
    const founder: PublicHomeProfile = {
      id: "u-founder",
      username: "mumcyimisi",
      display_name: "MUMCY IMISI",
      tiktok_handle: "@mumcyimisi",
      role: "mumcy_imisi",
      avatar_url: null,
      bio: null,
      top_gifter_rank: null,
      gifter_coins_manual: 0,
    };

    const selected = selectPublicHomePeople([tundeOni, founder]);
    expect(selected.host?.username).toBe("mumcyimisi");
    expect(selected.host?.display_name).toBe("MUMCY IMISI");
  });
});
