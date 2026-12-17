import { beforeEach, describe, expect, it, vi } from "vitest";

type Binding = (message: { event: string; payload: unknown }) => void;

const state = vi.hoisted(() => ({
  channels: [] as { topic: string; binding: Binding | null; subscribed: number; status: ((s: string) => void) | null }[],
  removed: [] as string[],
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    channel(topic: string) {
      const entry = { topic, binding: null as Binding | null, subscribed: 0, status: null as ((s: string) => void) | null };
      state.channels.push(entry);
      const ch = {
        on(_type: string, _filter: unknown, cb: Binding) {
          entry.binding = cb;
          return ch;
        },
        subscribe(cb: (s: string) => void) {
          entry.subscribed += 1;
          entry.status = cb;
          return ch;
        },
      };
      return ch;
    },
    removeChannel(ch: unknown) {
      void ch;
      state.removed.push("removed");
      return Promise.resolve("ok");
    },
  }),
}));

import { __activeArenaHubCount, subscribeArenaPublic } from "./arena-public-hub";

beforeEach(() => {
  state.channels.length = 0;
  state.removed.length = 0;
});

describe("arena public hub", () => {
  it("shares one subscribed channel per topic and fans events out by name", () => {
    const gifts = vi.fn();
    const reactions = vi.fn();
    const offA = subscribeArenaPublic("m1", "match_gift", gifts);
    const offB = subscribeArenaPublic("m1", "match_reaction", reactions);
    expect(state.channels).toHaveLength(1);
    expect(state.channels[0].subscribed).toBe(1);

    state.channels[0].binding!({ event: "match_gift", payload: { id: "g1" } });
    expect(gifts).toHaveBeenCalledWith({ id: "g1" });
    expect(reactions).not.toHaveBeenCalled();

    offA();
    offB();
  });

  it("only removes the channel after the last listener leaves", () => {
    const offA = subscribeArenaPublic("m2", "match_gift", vi.fn());
    const offB = subscribeArenaPublic("m2", "match_reaction", vi.fn());
    offA();
    expect(state.removed).toHaveLength(0);
    expect(__activeArenaHubCount()).toBe(1);
    offB();
    expect(state.removed).toHaveLength(1);
    expect(__activeArenaHubCount()).toBe(0);
  });

  it("keeps topics isolated and ignores unknown events and double unsubscribes", () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = subscribeArenaPublic("m3", "match_gift", a);
    const offB = subscribeArenaPublic("m4", "match_gift", b);
    expect(state.channels).toHaveLength(2);
    state.channels[0].binding!({ event: "match_gift", payload: 1 });
    state.channels[0].binding!({ event: "other", payload: 2 });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
    offA();
    offA();
    offB();
    expect(__activeArenaHubCount()).toBe(0);
  });

  it("reports status to late joiners and isolates a throwing listener", async () => {
    const good = vi.fn();
    const offA = subscribeArenaPublic("m5", "match_gift", () => {
      throw new Error("boom");
    });
    const offB = subscribeArenaPublic("m5", "match_gift", good);
    state.channels[0].binding!({ event: "match_gift", payload: "x" });
    expect(good).toHaveBeenCalledWith("x");

    state.channels[0].status!("SUBSCRIBED");
    const status = vi.fn();
    const offC = subscribeArenaPublic("m5", "match_gift", vi.fn(), status);
    await Promise.resolve();
    expect(status).toHaveBeenCalledWith("SUBSCRIBED");
    offA();
    offB();
    offC();
  });
});