/** @vitest-environment jsdom */
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { sceneHooks } = vi.hoisted(() => ({
  sceneHooks: {
    onPlaybackComplete: undefined as ((simulationId: string) => void) | undefined,
    externalTargets: [] as Array<number | null>,
  },
}));
import { createCoinPusherMatch } from "@/lib/games/coin-pusher/match";
import { DROP_ZONE_COMPUTER_ID } from "@/lib/games/coin-pusher/rules";
import { CoinPusherStage } from "./CoinPusherStage";

vi.mock("@/lib/games/coin-pusher/engine/DeterministicSimulationController", () => ({
  DeterministicSimulationController: {
    simulateDrop: () => ({
      collectedCoinIds: ["local-only"],
      frames: [],
      coinEvents: [],
    }),
  },
}));

vi.mock("./DropZoneScene", () => ({
  DropZoneSceneEngine: class {
    constructor(options?: { callbacks?: { onPlaybackComplete?: (simulationId: string) => void } }) {
      sceneHooks.onPlaybackComplete = options?.callbacks?.onPlaybackComplete;
    }
    applyVisualData() {}
    dispose() {}
    setTitleMode() {}
    setPaused() {}
    setCameraPreset() {}
    setShowPodiums() {}
    setExternalTargetPosition(value: number | null) {
      sceneHooks.externalTargets.push(value);
    }
    setCarriageArmed() {}
    triggerPodiumBuzzer() {}
    getCurrentDropPosition() {
      return 0.25;
    }
  },
}));

const human = {
  playerId: "p-ada",
  displayName: "Ada",
  initials: "AD",
  accentColor: "#D4AF37",
  isComputer: false,
};

function soloState() {
  return createCoinPusherMatch({
    matchId: "dz-ui",
    mode: "solo",
    ranked: false,
    nowMs: 1_000,
    rules: { dropsPerTurn: 1, rounds: 1 },
    seats: [
      human,
      {
        playerId: DROP_ZONE_COMPUTER_ID,
        displayName: "NEXUS-9",
        initials: "N9",
        accentColor: "#10B981",
        isComputer: true,
        difficulty: "normal",
      },
    ],
  });
}

describe("CoinPusherStage controls", () => {
  it("sends the buzzer position only for the active human", async () => {
    const onDrop = vi.fn();
    render(
      <CoinPusherStage
        state={soloState()}
        viewerUserId="p-ada"
        onDrop={onDrop}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    const buzzer = screen.getByRole("button", { name: "Drop Coin Buzzer" });
    expect(buzzer).toBeEnabled();
    expect(buzzer).toHaveTextContent("DROP COIN");
    expect(screen.getByText("TIMING RAIL")).toBeTruthy();
    await userEvent.click(buzzer);
    expect(onDrop).toHaveBeenCalledWith(0.25, undefined);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", bubbles: true }));
    });
    expect(screen.queryByRole("dialog", { name: "Game Paused" })).toBeNull();
    expect(screen.getByRole("button", { name: "Drop Coin Buzzer" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Toggle Broadcast Presentation" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Enable Low-Data Mode" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Mute Audio" }));
    expect(screen.getByRole("button", { name: "Unmute Audio" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Toggle Leaderboard" }));
    expect(screen.getByTestId("leaderboard-drawer").className).toContain("absolute");
  });

  it("sends the fixed slot the player selected", async () => {
    const onDrop = vi.fn();
    const state = createCoinPusherMatch({
      matchId: "dz-slots",
      mode: "solo",
      ranked: false,
      nowMs: 1_000,
      rules: { dropsPerTurn: 1, rounds: 1, dropControlMode: "fixed_slots", fixedDropSlots: 5 },
      seats: [
        human,
        {
          playerId: DROP_ZONE_COMPUTER_ID,
          displayName: "NEXUS-9",
          initials: "N9",
          accentColor: "#10B981",
          isComputer: true,
          difficulty: "normal",
        },
      ],
    });
    render(
      <CoinPusherStage
        state={state}
        viewerUserId="p-ada"
        onDrop={onDrop}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Select Drop Position 5" }));
    await userEvent.click(screen.getByRole("button", { name: "Drop Coin Buzzer" }));
    expect(onDrop).toHaveBeenCalledWith(1, 4);
  });

  it("keeps the buzzer disabled for the seated player who is waiting", async () => {
    const onDrop = vi.fn();
    const state = createCoinPusherMatch({
      matchId: "dz-two",
      mode: "public",
      ranked: true,
      nowMs: 1_000,
      rules: { dropsPerTurn: 1, rounds: 1 },
      seats: [
        human,
        {
          playerId: "p-tunde",
          displayName: "Tunde",
          initials: "TU",
          accentColor: "#38BDF8",
          isComputer: false,
        },
      ],
    });
    render(
      <CoinPusherStage
        state={state}
        viewerUserId="p-tunde"
        onDrop={onDrop}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    const buzzer = screen.getByRole("button", { name: "Drop Coin Buzzer" });
    expect(buzzer).toBeDisabled();
    expect(buzzer).toHaveTextContent("WAITING");
    expect(screen.queryByText("TIMING RAIL")).toBeNull();
    await userEvent.click(buzzer);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("holds the buzzer while the first drop is still being accepted", async () => {
    let releaseDrop: (() => void) | undefined;
    const onDrop = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          releaseDrop = resolve;
        }),
    );
    render(
      <CoinPusherStage
        state={soloState()}
        viewerUserId="p-ada"
        onDrop={onDrop}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    const buzzer = screen.getByRole("button", { name: "Drop Coin Buzzer" });
    await userEvent.click(buzzer);
    await userEvent.click(buzzer);
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(buzzer).toBeDisabled();
    releaseDrop?.();
  });

  it("gives a spectator no coin release control", () => {
    render(
      <CoinPusherStage
        state={soloState()}
        viewerUserId="watcher"
        readOnly
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Drop Coin Buzzer" })).toBeNull();
    expect(screen.getByTestId("dropzone-spectator-mode")).toHaveAttribute("data-spectator-readonly", "true");
    expect(screen.getByTestId("broadcast-active-shot")).toHaveTextContent("Active Player Podium");
    const overlay = screen.getByTestId("broadcast-studio-overlay");
    expect(overlay.className).toContain("absolute");
    expect(overlay.className).not.toContain("fixed");
    expect(screen.getByTestId("broadcast-lower-third").parentElement?.className).toContain("absolute");
  });

  it("shows a spectator the committed score after the fall without acknowledging it", async () => {
    const onAck = vi.fn();
    const base = soloState();
    const coin = base.coinToDrop;
    if (!coin) throw new Error("expected a coin to drop");
    sessionStorage.clear();
    const committed = {
      ...base.board,
      coins: base.board.coins.slice(1),
      boardVersion: base.board.boardVersion + 1,
    };
    render(
      <CoinPusherStage
        state={{
          ...base,
          phase: "resolving",
          scores: { ...base.scores, "p-ada": 5 },
          turnPoints: 5,
          board: committed,
          replay: {
            simulationId: "sim-spectator-fall",
            simulationSeed: 7,
            dropId: "drop-spectator-fall",
            dropPosition: 0,
            playerId: "p-ada",
            coinToDrop: coin,
            initialBoard: base.board,
            initialPusher: base.pusher,
            collectedCoinIds: ["local-only"],
            collectedCoins: [],
            pointsEarned: 5,
            finalBoard: committed,
            finalPusher: base.pusher,
          },
        }}
        viewerUserId="watcher"
        readOnly
        onDrop={vi.fn()}
        onAck={onAck}
        onReleaseComputer={vi.fn()}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(screen.getByText("Leader").parentElement?.textContent).toContain("Ada 0");
    expect(screen.getByText("On shelf").parentElement?.textContent).toContain(String(base.board.coins.length));
    expect(sessionStorage.getItem("trc-dz-seen:sim-spectator-fall")).toBeNull();
    expect(onAck).not.toHaveBeenCalled();
    expect(screen.getByTestId("broadcast-active-shot")).toHaveTextContent("Podium Buzzer Close-Up");

    await act(async () => {
      sceneHooks.onPlaybackComplete?.("sim-spectator-fall");
    });

    expect(screen.getByText("Leader").parentElement?.textContent).toContain("Ada 5");
    expect(screen.getByText("On shelf").parentElement?.textContent).toContain(String(committed.coins.length));
    expect(sessionStorage.getItem("trc-dz-seen:sim-spectator-fall")).toBe("1");
    expect(onAck).not.toHaveBeenCalled();
  });

  it("does not let the other seated player acknowledge the drop", async () => {
    const onAck = vi.fn();
    const base = createCoinPusherMatch({
      matchId: "dz-two",
      mode: "public",
      nowMs: 1_000,
      seats: [
        human,
        {
          playerId: "p-tunde",
          displayName: "Tunde",
          initials: "TU",
          accentColor: "#38BDF8",
          isComputer: false,
        },
      ],
    });
    const coin = base.coinToDrop;
    if (!coin) throw new Error("expected a coin to drop");
    render(
      <CoinPusherStage
        state={{
          ...base,
          status: "live",
          phase: "resolving",
          replay: {
            simulationId: "sim-other",
            simulationSeed: 7,
            dropId: "drop-other",
            dropPosition: 0,
            playerId: "p-ada",
            coinToDrop: coin,
            initialBoard: base.board,
            initialPusher: base.pusher,
            collectedCoinIds: ["server-only"],
            collectedCoins: [],
            pointsEarned: 1,
            finalBoard: base.board,
            finalPusher: base.pusher,
          },
        }}
        viewerUserId="p-tunde"
        onDrop={vi.fn()}
        onAck={onAck}
        onReleaseComputer={vi.fn()}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(onAck).not.toHaveBeenCalled();
  });

  it("acknowledges a fall the dropper already watched after a refresh", async () => {
    const onAck = vi.fn();
    const base = soloState();
    const coin = base.coinToDrop;
    if (!coin) throw new Error("expected a coin to drop");
    sessionStorage.setItem("trc-dz-seen:sim-refresh", "1");
    render(
      <CoinPusherStage
        state={{
          ...base,
          phase: "resolving",
          replay: {
            simulationId: "sim-refresh",
            simulationSeed: 7,
            dropId: "drop-refresh",
            dropPosition: 0,
            playerId: "p-ada",
            coinToDrop: coin,
            initialBoard: base.board,
            initialPusher: base.pusher,
            collectedCoinIds: ["local-only"],
            collectedCoins: [],
            pointsEarned: 1,
            finalBoard: base.board,
            finalPusher: base.pusher,
          },
        }}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={onAck}
        onReleaseComputer={vi.fn()}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(onAck).toHaveBeenCalledWith("sim-refresh");
  });

  it("acks when the local replay does not match the committed collection", async () => {
    const onAck = vi.fn();
    const base = soloState();
    const coin = base.coinToDrop;
    if (!coin) throw new Error("expected a coin to drop");
    render(
      <CoinPusherStage
        state={{
          ...base,
          phase: "resolving",
          replay: {
            simulationId: "sim-mismatch",
            simulationSeed: 7,
            dropId: "drop-mismatch",
            dropPosition: 0,
            playerId: "p-ada",
            coinToDrop: coin,
            initialBoard: base.board,
            initialPusher: base.pusher,
            collectedCoinIds: ["server-only"],
            collectedCoins: [],
            pointsEarned: 1,
            finalBoard: base.board,
            finalPusher: base.pusher,
          },
        }}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={onAck}
        onReleaseComputer={vi.fn()}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(onAck).toHaveBeenCalledWith("sim-mismatch");
  });

  it("does not treat a matching fall as finished before the animation is acknowledged", async () => {
    const base = soloState();
    const coin = base.coinToDrop;
    if (!coin) throw new Error("expected a coin to drop");
    sessionStorage.clear();
    render(
      <CoinPusherStage
        state={{
          ...base,
          phase: "resolving",
          replay: {
            simulationId: "sim-match",
            simulationSeed: 7,
            dropId: "drop-match",
            dropPosition: 0,
            playerId: "p-ada",
            coinToDrop: coin,
            initialBoard: base.board,
            initialPusher: base.pusher,
            collectedCoinIds: ["local-only"],
            collectedCoins: [],
            pointsEarned: 1,
            finalBoard: base.board,
            finalPusher: base.pusher,
          },
        }}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(sessionStorage.getItem("trc-dz-seen:sim-match")).toBeNull();
  });

  it("tells the scoreboard to wait until the fall lands", async () => {
    const onOutcomeHold = vi.fn();
    const base = soloState();
    const coin = base.coinToDrop;
    if (!coin) throw new Error("expected a coin to drop");
    sessionStorage.clear();
    render(
      <CoinPusherStage
        state={{
          ...base,
          phase: "resolving",
          scores: { ...base.scores, "p-ada": 5 },
          replay: {
            simulationId: "sim-hold-score",
            simulationSeed: 7,
            dropId: "drop-hold-score",
            dropPosition: 0,
            playerId: "p-ada",
            coinToDrop: coin,
            initialBoard: base.board,
            initialPusher: base.pusher,
            collectedCoinIds: ["local-only"],
            collectedCoins: [],
            pointsEarned: 5,
            finalBoard: base.board,
            finalPusher: base.pusher,
          },
        }}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
        onOutcomeHold={onOutcomeHold}
      />,
    );
    expect(onOutcomeHold).toHaveBeenCalledWith({
      playerId: "p-ada",
      points: 5,
      simulationId: "sim-hold-score",
      dropId: "drop-hold-score",
    });
    await act(async () => {
      sceneHooks.onPlaybackComplete?.("sim-hold-score");
    });
    expect(onOutcomeHold).toHaveBeenLastCalledWith(null);
  });

  it("lists earlier pit results and hides the fall still in the air", async () => {
    const base = soloState();
    const coin = base.coinToDrop;
    if (!coin) throw new Error("expected a coin to drop");
    sessionStorage.clear();
    const { rerender } = render(
      <CoinPusherStage
        state={{
          ...base,
          phase: "resolving",
          scores: { ...base.scores, "p-ada": 46 },
          history: [
            {
              turnId: "old",
              dropId: "drop-old",
              simulationId: "sim-old",
              playerId: "p-ada",
              collectedCoinIds: ["c1", "c5", "c10", "c25"],
              pointValues: [1, 5, 10, 25],
              pointsAwarded: 41,
              boardVersion: 2,
              atMs: 1,
            },
            {
              turnId: base.turnId,
              dropId: "drop-now",
              simulationId: "sim-now",
              playerId: "p-ada",
              collectedCoinIds: ["local-only"],
              pointValues: [5],
              pointsAwarded: 5,
              boardVersion: 3,
              atMs: 2,
            },
          ],
          replay: {
            simulationId: "sim-now",
            simulationSeed: 7,
            dropId: "drop-now",
            dropPosition: 0,
            playerId: "p-ada",
            coinToDrop: coin,
            initialBoard: base.board,
            initialPusher: base.pusher,
            collectedCoinIds: ["local-only"],
            collectedCoins: [],
            pointsEarned: 5,
            finalBoard: base.board,
            finalPusher: base.pusher,
          },
        }}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    expect(screen.getByTestId("drop-log").textContent).toContain("1 + 5 + 10 + 25 = 41");
    expect(screen.getByTestId("drop-log").textContent).not.toContain("5 = 5");

    await act(async () => {
      sceneHooks.onPlaybackComplete?.("sim-now");
    });
    rerender(
      <CoinPusherStage
        state={{
          ...base,
          phase: "resolving",
          scores: { ...base.scores, "p-ada": 46 },
          history: [
            {
              turnId: "old",
              dropId: "drop-old",
              simulationId: "sim-old",
              playerId: "p-ada",
              collectedCoinIds: ["c1", "c5", "c10", "c25"],
              pointValues: [1, 5, 10, 25],
              pointsAwarded: 41,
              boardVersion: 2,
              atMs: 1,
            },
            {
              turnId: base.turnId,
              dropId: "drop-now",
              simulationId: "sim-now",
              playerId: "p-ada",
              collectedCoinIds: ["local-only"],
              pointValues: [5],
              pointsAwarded: 5,
              boardVersion: 3,
              atMs: 2,
            },
          ],
          replay: {
            simulationId: "sim-now",
            simulationSeed: 7,
            dropId: "drop-now",
            dropPosition: 0,
            playerId: "p-ada",
            coinToDrop: coin,
            initialBoard: base.board,
            initialPusher: base.pusher,
            collectedCoinIds: ["local-only"],
            collectedCoins: [],
            pointsEarned: 5,
            finalBoard: base.board,
            finalPusher: base.pusher,
          },
        }}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    expect(screen.getByTestId("drop-log").textContent).toContain("5 = 5");
  });

  it("locks the buzzer when the match is over and keeps the shelf", () => {
    const done = { ...soloState(), status: "completed" as const, phase: "completed" as const, winnerId: "p-ada" };
    const onDrop = vi.fn();
    render(
      <CoinPusherStage
        state={done}
        viewerUserId="p-ada"
        onDrop={onDrop}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    const buzzer = screen.getByRole("button", { name: "Drop Coin Buzzer" });
    expect(buzzer).toBeDisabled();
    expect(buzzer).toHaveTextContent("MATCH OVER");
    expect(screen.queryByText("TIMING RAIL")).toBeNull();
    expect(screen.getByText(/On shelf/i)).toBeTruthy();
    expect(screen.getByText(String(done.board.coins.length))).toBeTruthy();
  });

  it("keeps a waiting public table on the coin bed with the buzzer locked", () => {
    const waiting = createCoinPusherMatch({
      matchId: "dz-waiting",
      mode: "public",
      nowMs: 1_000,
      seats: [human],
    });
    render(
      <CoinPusherStage
        state={waiting}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    expect(screen.queryByRole("dialog", { name: "Game Paused" })).toBeNull();
    const buzzer = screen.getByRole("button", { name: "Drop Coin Buzzer" });
    expect(buzzer).toBeDisabled();
    expect(buzzer).toHaveTextContent("WAITING");
    expect(screen.queryByText("TIMING RAIL")).toBeNull();
    expect(screen.getByText(/coin bed is already set/i)).toBeTruthy();
  });

  it("asks the server to release the computer for the seated player", async () => {
    const onRelease = vi.fn();
    const base = soloState();
    render(
      <CoinPusherStage
        state={{
          ...base,
          phase: "computer_aiming",
          activePlayerIndex: 1,
          computerIntent: { dropPosition: -0.2, reasoning: "center", decisionSeed: 9 },
        }}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={onRelease}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1800));
    });
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("keeps the computer buzzer running when a snapshot arrives mid-aim", async () => {
    const onRelease = vi.fn();
    const base = soloState();
    const aiming = {
      ...base,
      phase: "computer_aiming" as const,
      activePlayerIndex: 1,
      computerIntent: { dropPosition: -0.2, reasoning: "center", decisionSeed: 9 },
    };
    const view = render(
      <CoinPusherStage
        state={aiming}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={onRelease}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 800));
    });
    view.rerender(
      <CoinPusherStage
        state={{
          ...aiming,
          seats: aiming.seats.map((seat) => ({ ...seat })),
          computerIntent: { dropPosition: -0.2, reasoning: "center", decisionSeed: 9 },
        }}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={onRelease}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    });
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("releases the computer again for the next drop in the same turn", async () => {
    const onRelease = vi.fn();
    const base = soloState();
    const aiming = {
      ...base,
      phase: "computer_aiming" as const,
      activePlayerIndex: 1,
      dropsRemaining: 2,
      computerIntent: { dropPosition: -0.2, reasoning: "center", decisionSeed: 9 },
    };
    const view = render(
      <CoinPusherStage
        state={aiming}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={onRelease}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1800));
    });
    view.rerender(
      <CoinPusherStage
        state={{
          ...aiming,
          dropsRemaining: 1,
          dropsUsedThisTurn: 1,
          computerIntent: { dropPosition: 0.4, reasoning: "edge", decisionSeed: 10 },
        }}
        viewerUserId="p-ada"
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={onRelease}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1800));
    });
    expect(onRelease).toHaveBeenCalledTimes(2);
  });

  it("shows a computer aim to spectators without letting them release it", async () => {
    const onRelease = vi.fn();
    const base = soloState();
    render(
      <CoinPusherStage
        state={{
          ...base,
          phase: "computer_aiming",
          activePlayerIndex: 1,
          computerIntent: { dropPosition: 0.4, reasoning: "edge", decisionSeed: 3 },
        }}
        viewerUserId="watcher"
        readOnly
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={onRelease}
      />,
    );
    expect(screen.queryByRole("button", { name: "Drop Coin Buzzer" })).toBeNull();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1800));
    });
    expect(onRelease).not.toHaveBeenCalled();
  });

  it("lets the timing rail move again after the computer finishes aiming", async () => {
    sceneHooks.externalTargets = [];
    const onDrop = vi.fn();
    const base = soloState();
    const view = render(
      <CoinPusherStage
        state={{
          ...base,
          phase: "computer_aiming",
          activePlayerIndex: 1,
          computerIntent: { dropPosition: -0.2, reasoning: "center", decisionSeed: 9 },
        }}
        viewerUserId="p-ada"
        onDrop={onDrop}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    expect(sceneHooks.externalTargets).toContain(-0.2);
    view.rerender(
      <CoinPusherStage
        state={{ ...base, phase: "awaiting_drop", activePlayerIndex: 0, computerIntent: null }}
        viewerUserId="p-ada"
        onDrop={onDrop}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    expect(sceneHooks.externalTargets.at(-1)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Drop Coin Buzzer" }));
    expect(onDrop).toHaveBeenCalledWith(0.25, undefined);
  });

  it("renders Daily Seeded Open badge and delegates mute toggle", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        dailyTournament: {
          dateKey: "2026-12-18",
          tournamentCode: "TRC-20261218",
          title: "Daily Seeded Open · 2026-12-18",
          boardSeed: 123456,
          dropsTotal: 6,
          dropsUsed: 0,
          currentScore: 0,
          coinsCollected: 0,
          bestScore: 40,
          isComplete: false,
          leaderboard: [
            {
              entryId: "run-1",
              playerName: "Tunde",
              initials: "TU",
              score: 40,
              coinsCollected: 5,
              dropsUsed: 6,
              dateKey: "2026-12-18",
              submittedAt: 1000,
              isCurrentUser: false,
            },
          ],
        },
      }),
    } as Response);
    const onToggleMute = vi.fn();
    const daily = createCoinPusherMatch({
      matchId: "dz-daily-ui",
      mode: "daily_tournament",
      dailyDateKey: "2026-12-18",
      nowMs: 1_000,
      seats: [human],
    });
    render(
      <CoinPusherStage
        state={daily}
        viewerUserId="p-ada"
        muted={false}
        onToggleMute={onToggleMute}
        onDrop={vi.fn()}
        onAck={vi.fn()}
        onReleaseComputer={vi.fn()}
      />,
    );
    expect(screen.getByText("DAILY OPEN")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mute Audio" }));
    expect(onToggleMute).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Toggle Leaderboard" }));
    expect(await screen.findByText("DAILY TOURNAMENT LEADERBOARD")).toBeInTheDocument();
    expect(await screen.findByText(/Tunde/)).toBeInTheDocument();
    fetchMock.mockRestore();
  });
});
