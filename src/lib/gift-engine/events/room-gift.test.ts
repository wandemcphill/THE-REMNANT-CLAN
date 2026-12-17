import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultGiftCatalog, INITIAL_GIFT_CATALOG } from "../gifts/catalog/giftCatalog";
import { GiftQueueController } from "../gifts/queue/giftQueueController";
import { APEX_MEDIA_ASSETS } from "../apex/apexScene";
import { SIMPLE_GIFT_CATALOG_SEED } from "@/lib/stickers/catalog-seed";
import {
  formatPriceBadge,
  resolveEngineGiftId,
  roomGiftToGiftEvent,
  slugFromAssetUrl,
} from "./room-gift";

const CTX = { contextType: "game" as const, contextId: "match-1" };

describe("room gift -> engine event", () => {
  it("extracts slugs from simple, engine and apex asset URLs", () => {
    expect(slugFromAssetUrl("/gifts/trc/star.svg")).toBe("star");
    expect(slugFromAssetUrl("/gift-engine/gifts/royal-crown.webp?v=2")).toBe("royal-crown");
    expect(slugFromAssetUrl("/gift-stage/gifts/tier4/panda-animal.webp")).toBe("panda");
    expect(slugFromAssetUrl(null)).toBeNull();
  });

  it("maps every live simple gift slug to an engine animation", () => {
    for (const gift of SIMPLE_GIFT_CATALOG_SEED) {
      expect(resolveEngineGiftId({ slug: gift.slug })).toBe(gift.slug);
      expect(resolveEngineGiftId({ assetUrl: gift.assetUrl })).toBe(gift.slug);
    }
  });

  it("keeps server prices out of the client: no catalogue entry carries a price", () => {
    for (const gift of INITIAL_GIFT_CATALOG) {
      expect(Object.keys(gift)).not.toContain("price");
      expect(Object.keys(gift)).not.toContain("defaultPrice");
    }
  });

  it("falls back to the Tier 1 pop for unknown or sticker-pack gifts and never invents a price", () => {
    const unknown = roomGiftToGiftEvent(
      { id: "g1", senderName: "A", recipientName: "B", kind: "simple_appreciation", title: "Mystery", priceTrc: 0, assetUrl: "/gifts/trc/not-a-gift.svg" },
      CTX,
    );
    expect(unknown.giftId).toBe("appreciation");
    expect(unknown.priceDisplay).toBeUndefined();

    const pack = roomGiftToGiftEvent(
      { id: "g2", senderName: "A", recipientName: "B", kind: "sticker_pack_gift", title: "Pack", priceTrc: 1200, assetUrl: "/stickers/studio/packs/x.webp" },
      CTX,
    );
    expect(pack.giftId).toBe("appreciation");
    expect(pack.priceDisplay).toBe("1,200 TRC");
    expect(formatPriceBadge(-5)).toBeUndefined();
  });

  it("carries server-built combo, ids and context onto the event", () => {
    const event = roomGiftToGiftEvent(
      {
        id: "g3",
        senderUserId: "u1",
        recipientUserId: "u2",
        senderName: "Ada",
        recipientName: "Bayo",
        kind: "simple_appreciation",
        title: "Crown",
        priceTrc: 900,
        assetUrl: null,
        giftSlug: "crown",
        comboIndex: 3,
        comboCount: 3,
        quantity: 1,
      },
      CTX,
    );
    expect(event).toMatchObject({
      id: "room-gift-g3",
      giftId: "crown",
      senderId: "u1",
      recipientId: "u2",
      comboIndex: 3,
      contextType: "game",
      contextId: "match-1",
    });
  });

  it("isolates queues per context and dedupes replayed events", () => {
    const a = new GiftQueueController({ contextKey: "game:a" });
    const b = new GiftQueueController({ contextKey: "game:b" });
    const event = roomGiftToGiftEvent(
      { id: "dup", senderName: "A", recipientName: "B", kind: "simple_appreciation", title: "Star", priceTrc: 0, assetUrl: "/gifts/trc/star.svg" },
      { contextType: "game", contextId: "a" },
    );
    expect(a.enqueue(event)).toBe(true);
    expect(a.enqueue(event)).toBe(false);
    expect(b.getSnapshot().activeEvent).toBeNull();
    expect(a.getSnapshot().activeEvent?.id).toBe("room-gift-dup");
    a.dispose();
    b.dispose();
  });

  it("ships art on disk for every engine gift and both layers for apex scenes", () => {
    const pub = path.join(process.cwd(), "public");
    for (const gift of defaultGiftCatalog.getAll()) {
      if (gift.assetPath.startsWith("canvas://")) continue;
      expect(fs.existsSync(path.join(pub, gift.assetPath)), gift.assetPath).toBe(true);
      if (gift.apexScene) {
        const media = APEX_MEDIA_ASSETS[gift.apexScene as keyof typeof APEX_MEDIA_ASSETS];
        expect(media, gift.apexScene).toBeTruthy();
        expect(fs.existsSync(path.join(pub, media.envPath)), media.envPath).toBe(true);
      }
    }
  });
});
