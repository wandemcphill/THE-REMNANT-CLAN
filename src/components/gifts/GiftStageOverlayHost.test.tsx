// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const hub = vi.hoisted(() => ({
  listeners: new Map<string, Set<(payload: unknown) => void>>(),
  statuses: new Set<(status: string) => void>(),
}));

vi.mock("@/lib/realtime/arena-public-hub", () => ({
  subscribeArenaPublic: (matchId: string, event: string, fn: (payload: unknown) => void, onStatus?: (s: string) => void) => {
    const key = `${matchId}:${event}`;
    if (!hub.listeners.has(key)) hub.listeners.set(key, new Set());
    hub.listeners.get(key)!.add(fn);
    if (onStatus) hub.statuses.add(onStatus);
    return () => {
      hub.listeners.get(key)?.delete(fn);
      if (onStatus) hub.statuses.delete(onStatus);
    };
  },
}));

vi.mock("@/lib/gift-engine/catalog/server-catalog", () => ({
  hydrateGiftCatalogFromServer: () => Promise.resolve(),
}));

// The renderer is canvas heavy; the host's job is queueing, so the stage shows just the active gift id.
vi.mock("@/lib/gift-engine/gifts/overlays/GiftStageOverlay", () => ({
  GiftStageOverlay: ({ event }: { event: { id: string; giftId: string } | null }) =>
    event ? <div data-testid="active-gift" data-event-id={event.id} data-gift-id={event.giftId} /> : null,
}));

import { GiftStageOverlayHost } from "./GiftStageOverlayHost";
import { defaultGiftQueueManager } from "@/lib/gift-engine/gifts/queue/giftQueueController";

const emit = (matchId: string, payload: unknown) => {
  for (const fn of hub.listeners.get(`${matchId}:match_gift`) ?? []) fn(payload);
};

const gift = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  senderName: "Ada",
  recipientName: "Tobi",
  kind: "simple_appreciation",
  title: "Star",
  priceTrc: 100,
  assetUrl: null,
  giftSlug: "star",
  ...extra,
});

beforeEach(() => {
  vi.useFakeTimers();
  hub.listeners.clear();
  hub.statuses.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ events: [] }))));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  defaultGiftQueueManager.disposeAll();
});

describe("GiftStageOverlayHost", () => {
  it("plays a verified broadcast and reports it through onGift", () => {
    const onGift = vi.fn();
    render(<GiftStageOverlayHost matchId="room-a" onGift={onGift} />);
    act(() => emit("room-a", gift("g1")));
    expect(screen.getByTestId("active-gift").getAttribute("data-event-id")).toBe("room-gift-g1");
    expect(screen.getByTestId("active-gift").getAttribute("data-gift-id")).toBe("star");
    expect(onGift).toHaveBeenCalledTimes(1);
  });

  it("dedupes a replayed gift id", () => {
    render(<GiftStageOverlayHost matchId="room-a" />);
    act(() => {
      emit("room-a", gift("g1"));
      emit("room-a", gift("g1"));
    });
    expect(defaultGiftQueueManager.getQueue("game", "room-a").getSnapshot().queueLength).toBe(0);
    expect(defaultGiftQueueManager.getQueue("game", "room-a").getSnapshot().processedCount).toBeLessThanOrEqual(1);
  });

  it("keeps two stages isolated", () => {
    render(
      <>
        <GiftStageOverlayHost matchId="room-a" />
        <GiftStageOverlayHost matchId="room-b" contextType="live" />
      </>,
    );
    act(() => emit("room-a", gift("g1")));
    expect(screen.getAllByTestId("active-gift")).toHaveLength(1);
    expect(defaultGiftQueueManager.getQueue("live", "room-b").getSnapshot().activeEvent).toBeNull();
    expect(defaultGiftQueueManager.getQueue("game", "room-a").getSnapshot().activeEvent).not.toBeNull();
  });

  it("plays queued gifts in order and leaves nothing on stage once they finish", () => {
    render(<GiftStageOverlayHost matchId="room-a" />);
    act(() => {
      emit("room-a", gift("g1"));
      emit("room-a", gift("g2"));
    });
    expect(screen.getByTestId("active-gift").getAttribute("data-event-id")).toBe("room-gift-g1");
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(screen.getByTestId("active-gift").getAttribute("data-event-id")).toBe("room-gift-g2");
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.queryByTestId("active-gift")).toBeNull();
    expect(defaultGiftQueueManager.getQueue("game", "room-a").getSnapshot().isPlaying).toBe(false);
  });

  it("unsubscribes and drops the backlog on unmount so nothing plays into a dead view", () => {
    const { unmount } = render(<GiftStageOverlayHost matchId="room-a" />);
    act(() => {
      emit("room-a", gift("g1"));
      emit("room-a", gift("g2"));
    });
    unmount();
    expect(hub.listeners.get("room-a:match_gift")?.size ?? 0).toBe(0);
    const snap = defaultGiftQueueManager.getQueue("game", "room-a").getSnapshot();
    expect(snap.activeEvent).toBeNull();
    expect(snap.queueLength).toBe(0);
  });

  it("catches up on gifts missed during a dropped connection", async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ events: [gift("missed")] })));
    vi.stubGlobal("fetch", fetchMock);
    render(<GiftStageOverlayHost matchId="room-a" giftContextType="chase" />);
    await act(async () => {
      for (const s of hub.statuses) s("CHANNEL_ERROR");
      for (const s of hub.statuses) s("SUBSCRIBED");
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/gifts/events?contextType=chase&contextId=room-a");
    expect(screen.getByTestId("active-gift").getAttribute("data-event-id")).toBe("room-gift-missed");
  });
});