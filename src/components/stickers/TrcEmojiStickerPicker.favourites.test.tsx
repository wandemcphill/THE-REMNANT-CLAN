// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TrcEmojiStickerPicker } from "@/components/stickers/TrcEmojiStickerPicker";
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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubFetch(initial: { favourites?: string[]; recents?: string[] } = {}) {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (method === "GET" && url.includes("favourites")) return new Response(JSON.stringify({ ids: initial.favourites ?? [] }));
      if (method === "GET" && url.includes("recents")) return new Response(JSON.stringify({ ids: initial.recents ?? [] }));
      return new Response(JSON.stringify({ ok: true }));
    }),
  );
  return calls;
}

describe("sticker favourites and recents", () => {
  it("records a sent sticker as a recent and lists it under Recent", async () => {
    const calls = stubFetch();
    const onSelectSticker = vi.fn();
    render(<TrcEmojiStickerPicker initialCatalog={MOCK_CATALOG} onSelectSticker={onSelectSticker} />);

    fireEvent.click(screen.getByText("On Fire!").closest("button")!);
    expect(onSelectSticker).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(calls.some((c) => c.method === "POST" && c.url.includes("recents") && (c.body as { stickerId: string }).stickerId === "stk-1")).toBe(true),
    );

    fireEvent.click(screen.getByRole("button", { name: /Recent/ }));
    expect(screen.getByText("On Fire!")).toBeTruthy();
  });

  it("toggles a favourite and shows it under Favourites", async () => {
    const calls = stubFetch();
    render(<TrcEmojiStickerPicker initialCatalog={MOCK_CATALOG} />);

    fireEvent.click(screen.getAllByLabelText(/Favourite On Fire!/)[0]);
    await waitFor(() =>
      expect(calls.some((c) => c.method === "POST" && c.url.includes("favourites") && (c.body as { favourite: boolean }).favourite === true)).toBe(true),
    );

    fireEvent.click(screen.getByRole("button", { name: /Favourites/ }));
    expect(screen.getByText("On Fire!")).toBeTruthy();
    expect(screen.queryByText("E choke")).toBeNull();
  });

  it("restores saved favourites on load", async () => {
    stubFetch({ favourites: ["stk-2"] });
    render(<TrcEmojiStickerPicker initialCatalog={MOCK_CATALOG} />);
    await waitFor(() => expect(screen.getByLabelText(/Remove E choke from favourites/)).toBeTruthy());
  });
});
