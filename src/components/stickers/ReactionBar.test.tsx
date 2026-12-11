// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TrcEmojiStickerPicker } from "@/components/stickers/TrcEmojiStickerPicker";
import { ReactionBar } from "@/components/stickers/ReactionBar";

const MOCK_CATALOG = {
  categories: [
    { id: "cat-1", slug: "respect-and-hype", name: "Respect and Hype", description: "" },
    { id: "cat-2", slug: "pidgin-palace", name: "Pidgin Palace", description: "" },
  ],
  packs: [
    {
      id: "pack-free",
      slug: "starter-reactions",
      title: "TRC Starter Reactions",
      description: "",
      category_id: "cat-1",
      cover_asset_url: "/stickers/trc/react-fire.svg",
      price_trc: 0,
      is_free: true,
      is_giftable: false,
      is_limited_edition: false,
    },
    {
      id: "pack-paid",
      slug: "pidgin-palace-vol-1",
      title: "Pidgin Palace Vol. 1",
      description: "",
      category_id: "cat-2",
      cover_asset_url: "/stickers/trc/e-choke.svg",
      price_trc: 250,
      is_free: false,
      is_giftable: true,
      is_limited_edition: false,
    },
  ],
  stickers: [
    {
      id: "stk-1",
      slug: "react-fire",
      phrase: "On Fire!",
      asset_url: "/stickers/trc/react-fire.svg",
      meaning: "Hype reaction",
      example_usage: "",
      language: "English",
      regional_origin: "Nigeria",
      variant_spellings: ["Fire"],
      search_tags: ["hype"],
      category_id: "cat-1",
      pack_id: "pack-free",
      cultural_verification_status: "editorial_verified",
    },
    {
      id: "stk-2",
      slug: "e-choke",
      phrase: "E choke",
      asset_url: "/stickers/trc/e-choke.svg",
      meaning: "Astonishment",
      example_usage: "",
      language: "Nigerian Pidgin",
      regional_origin: "Nigeria",
      variant_spellings: ["E chok"],
      search_tags: ["shock"],
      category_id: "cat-2",
      pack_id: "pack-paid",
      cultural_verification_status: "editorial_verified",
    },
  ],
  ownedPackIds: ["pack-free"],
};

describe("TrcEmojiStickerPicker & ReactionBar", () => {
  it("filters stickers by slang search and blocks sending unowned stickers without purchase", () => {
    const onSelectSticker = vi.fn();
    render(
      <TrcEmojiStickerPicker
        initialCatalog={MOCK_CATALOG}
        onSelectSticker={onSelectSticker}
      />,
    );

    // Search matches Nigerian Pidgin phrase
    fireEvent.change(screen.getByPlaceholderText(/Search Naija slang/i), {
      target: { value: "choke" },
    });
    expect(screen.getByText("E choke")).toBeTruthy();

    // Unowned pack shows lock purchase button and sticker button itself is disabled
    const stickerBtn = screen.getByText("E choke").closest("button")!;
    expect(stickerBtn.disabled).toBe(true);
    expect(onSelectSticker).not.toHaveBeenCalled();

    // Clear search and click free starter sticker
    fireEvent.change(screen.getByPlaceholderText(/Search Naija slang/i), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByText("On Fire!").closest("button")!);
    expect(onSelectSticker).toHaveBeenCalledWith(
      expect.objectContaining({ slug: "react-fire" }),
    );
  });

  it("allows disabling/muting live reactions in-game", () => {
    render(<ReactionBar matchId="m-1" viewerUserId="u-1" />);
    expect(screen.getByLabelText("React with 🔥")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Mute Reactions/i }));
    expect(screen.getByText(/Room reactions are muted/i)).toBeTruthy();
    expect(screen.queryByLabelText("React with 🔥")).toBeNull();
  });
});
