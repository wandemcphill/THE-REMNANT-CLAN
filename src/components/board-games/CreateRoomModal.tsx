"use client";

import { useEffect, useMemo, useState } from "react";
import { Coins, Globe, Lock, ShieldAlert, X } from "lucide-react";
import { SCRABBLE_RULESETS } from "@/lib/games/scrabble/constants";
import { listEnabledCheckersRulesets } from "@/lib/games/checkers/rulesets";
import { calculatePrizePool, validatePrizeFormula, type PrizeFormula } from "@/lib/board-games/finance";
import type { GameId, GameSettings, RoomVisibility } from "@/lib/board-games/model";

interface CreateRoomModalProps {
  defaultGame: GameId;
  walletBalance: number;
  settings: { scrabble: GameSettings; checkers: GameSettings };
  realValueEnabled: boolean;
  onClose: () => void;
  onCreated: (res: { game: GameId; roomId: string; matchId: string | null; code?: string | null }) => void;
}

export function CreateRoomModal({
  defaultGame,
  walletBalance,
  settings,
  realValueEnabled,
  onClose,
  onCreated,
}: CreateRoomModalProps) {
  const [game, setGame] = useState<GameId>(defaultGame);
  const [name, setName] = useState(
    defaultGame === "scrabble" ? "TRC Scrabble Champions Table" : "TRC Checkers Arena Match",
  );
  const [visibility, setVisibility] = useState<RoomVisibility>("public");
  const [isWagered, setIsWagered] = useState(false);
  const activeSettings = settings[game];
  const [entryFee, setEntryFee] = useState(() => Math.max(activeSettings.minBuyIn, Math.min(500, activeSettings.maxBuyIn)));
  const [maxPlayers, setMaxPlayers] = useState<2 | 4>(2);
  const [ruleset, setRuleset] = useState(
    defaultGame === "scrabble"
      ? activeSettings.rulesets[0] ?? "standard_english"
      : activeSettings.rulesets[0] ?? "english_american",
  );
  const [turnTimerSeconds, setTurnTimerSeconds] = useState(defaultGame === "scrabble" ? 90 : 60);
  const [matchDurationMinutes, setMatchDurationMinutes] = useState(30);
  const [allowSpectators, setAllowSpectators] = useState(activeSettings.spectatorsEnabled);
  const [allowSpectatorChat, setAllowSpectatorChat] = useState(true);
  const [spectatorDelaySeconds, setSpectatorDelaySeconds] = useState(activeSettings.defaultSpectatorDelay);
  const [payoutPreset, setPayoutPreset] = useState<"winner_takes_all" | "top_two_80_20" | "top_three_70_20_10" | "custom">("winner_takes_all");
  const [firstPct, setFirstPct] = useState(100);
  const [secondEnabled, setSecondEnabled] = useState(false);
  const [secondPct, setSecondPct] = useState(0);
  const [thirdEnabled, setThirdEnabled] = useState(false);
  const [thirdPct, setThirdPct] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkersRulesets = useMemo(() => listEnabledCheckersRulesets(), []);
  const availableScrabbleRulesets = useMemo(
    () =>
      SCRABBLE_RULESETS.filter(
        (r) =>
          settings.scrabble.rulesets.includes(r.id) &&
          (r.id !== "nigerian_pack_scrabble" || settings.scrabble.nigerianPackEnabled),
      ),
    [settings.scrabble],
  );
  const availableCheckersRulesets = useMemo(
    () => checkersRulesets.filter((r) => settings.checkers.rulesets.includes(r.id)),
    [checkersRulesets, settings.checkers],
  );

  const wageringAllowed = realValueEnabled && activeSettings.wageringEnabled;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleGameSwitch = (nextGame: GameId) => {
    setGame(nextGame);
    const nextCfg = settings[nextGame];
    if (nextGame === "checkers") {
      setMaxPlayers(2);
      setRuleset(nextCfg.rulesets[0] ?? "english_american");
      setTurnTimerSeconds(Math.max(nextCfg.minTurnTimer, Math.min(nextCfg.maxTurnTimer, 60)));
      if (payoutPreset === "top_three_70_20_10") {
        setPayoutPreset("winner_takes_all");
        setFirstPct(100);
        setSecondEnabled(false);
        setSecondPct(0);
        setThirdEnabled(false);
        setThirdPct(0);
      }
      if (name === "TRC Scrabble Champions Table") setName("TRC Checkers Arena Match");
    } else {
      setRuleset(nextCfg.rulesets[0] ?? "standard_english");
      setTurnTimerSeconds(Math.max(nextCfg.minTurnTimer, Math.min(nextCfg.maxTurnTimer, 90)));
      if (name === "TRC Checkers Arena Match") setName("TRC Scrabble Champions Table");
    }
    setAllowSpectators(nextCfg.spectatorsEnabled);
    setSpectatorDelaySeconds(nextCfg.defaultSpectatorDelay);
    if (!nextCfg.wageringEnabled) setIsWagered(false);
  };

  const handlePresetChange = (preset: typeof payoutPreset) => {
    setPayoutPreset(preset);
    if (preset === "winner_takes_all") {
      setFirstPct(100);
      setSecondEnabled(false);
      setSecondPct(0);
      setThirdEnabled(false);
      setThirdPct(0);
    } else if (preset === "top_two_80_20") {
      setFirstPct(80);
      setSecondEnabled(true);
      setSecondPct(20);
      setThirdEnabled(false);
      setThirdPct(0);
    } else if (preset === "top_three_70_20_10") {
      setFirstPct(70);
      setSecondEnabled(true);
      setSecondPct(20);
      setThirdEnabled(true);
      setThirdPct(10);
    }
  };

  const formula: PrizeFormula = useMemo(
    () => ({
      presetId: payoutPreset,
      firstPlacePercent: firstPct,
      secondPlaceEnabled: secondEnabled,
      secondPlacePercent: secondEnabled ? secondPct : 0,
      thirdPlaceEnabled: thirdEnabled,
      thirdPlacePercent: thirdEnabled ? thirdPct : 0,
    }),
    [payoutPreset, firstPct, secondEnabled, secondPct, thirdEnabled, thirdPct],
  );

  const formulaValidation = useMemo(() => validatePrizeFormula(formula, maxPlayers), [formula, maxPlayers]);

  const previewCalc = useMemo(() => {
    if (!isWagered || !formulaValidation.valid) return null;
    try {
      return calculatePrizePool({
        buyInPerPlayer: entryFee,
        participantCount: maxPlayers,
        formula,
        commissionBps: activeSettings.commissionBps,
      });
    } catch {
      return null;
    }
  }, [isWagered, entryFee, maxPlayers, formula, formulaValidation.valid, activeSettings.commissionBps]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!formulaValidation.valid) {
      setError(formulaValidation.errors.join(" "));
      return;
    }
    if (isWagered && entryFee > walletBalance) {
      setError(`Insufficient TRC Coins. Your spendable balance is ${walletBalance.toLocaleString()} TRC.`);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/board-games/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          game,
          name,
          visibility,
          entryFee: isWagered ? entryFee : 0,
          maxPlayers: game === "checkers" ? 2 : maxPlayers,
          ruleset,
          turnTimerSeconds,
          matchDurationMinutes,
          allowSpectators: activeSettings.spectatorsEnabled ? allowSpectators : false,
          allowSpectatorChat: activeSettings.spectatorsEnabled && allowSpectators ? allowSpectatorChat : false,
          spectatorDelaySeconds: isWagered && allowSpectators ? spectatorDelaySeconds : 0,
          formula,
        }),
      });
      const json = await response.json();
      if (!json.ok) {
        setError(json.error ?? "Could not create the room.");
        setSubmitting(false);
        return;
      }
      onCreated({
        game,
        roomId: json.room.id,
        matchId: json.matchId ?? null,
        code: json.room.code ?? null,
      });
    } catch {
      setError("Network error creating room.");
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-room-title"
        className="my-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#131820] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 id="create-room-title" className="font-display text-lg font-semibold text-white">
              Create Custom Room
            </h2>
            <p className="text-xs text-slate-400">
              Configure ruleset, private/public access, clocks, spectator delay, and TRC Coin prize distribution
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create room modal"
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[82vh] space-y-5 overflow-y-auto p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Game</label>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-1">
                <button
                  type="button"
                  disabled={!settings.scrabble.enabled}
                  onClick={() => handleGameSwitch("scrabble")}
                  className={`rounded-md py-2 text-xs font-medium transition-colors disabled:opacity-40 ${
                    game === "scrabble" ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300 hover:text-white"
                  }`}
                >
                  Scrabble
                </button>
                <button
                  type="button"
                  disabled={!settings.checkers.enabled}
                  onClick={() => handleGameSwitch("checkers")}
                  className={`rounded-md py-2 text-xs font-medium transition-colors disabled:opacity-40 ${
                    game === "checkers" ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300 hover:text-white"
                  }`}
                >
                  Checkers
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="room-name-input" className="mb-1.5 block text-xs font-medium text-slate-300">
                Room Name
              </label>
              <input
                id="room-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={3}
                maxLength={60}
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-white focus:border-[#D4A359] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="room-ruleset" className="mb-1.5 block text-xs font-medium text-slate-300">
                Ruleset
              </label>
              <select
                id="room-ruleset"
                value={ruleset}
                onChange={(e) => setRuleset(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-white"
              >
                {game === "scrabble"
                  ? availableScrabbleRulesets.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))
                  : availableCheckersRulesets.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
              </select>
            </div>

            <div>
              <label htmlFor="room-seats" className="mb-1.5 block text-xs font-medium text-slate-300">
                Players
              </label>
              <select
                id="room-seats"
                value={maxPlayers}
                disabled={game === "checkers"}
                onChange={(e) => {
                  const nextCount = Number(e.target.value) as 2 | 4;
                  setMaxPlayers(nextCount);
                  if (nextCount === 2 && thirdEnabled) {
                    setThirdEnabled(false);
                    setThirdPct(0);
                    setPayoutPreset("winner_takes_all");
                    setFirstPct(100);
                    setSecondEnabled(false);
                    setSecondPct(0);
                  }
                }}
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-sm text-white disabled:opacity-60"
              >
                <option value={2}>2 Players</option>
                {game === "scrabble" ? <option value={4}>4 Players</option> : null}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Access</label>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-1">
                <button
                  type="button"
                  onClick={() => setVisibility("public")}
                  className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-medium ${
                    visibility === "public" ? "bg-white/15 text-white" : "text-slate-400"
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" /> Public
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility("private")}
                  className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-medium ${
                    visibility === "private" ? "bg-white/15 text-white" : "text-slate-400"
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" /> Private
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="turn-timer" className="mb-1.5 block text-xs font-medium text-slate-300">
                Turn Clock ({activeSettings.minTurnTimer}–{activeSettings.maxTurnTimer}s)
              </label>
              <input
                id="turn-timer"
                type="number"
                min={activeSettings.minTurnTimer}
                max={activeSettings.maxTurnTimer}
                value={turnTimerSeconds}
                onChange={(e) => setTurnTimerSeconds(Number(e.target.value))}
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-sm tabular-nums text-white"
              />
            </div>

            <div>
              <label htmlFor="match-duration" className="mb-1.5 block text-xs font-medium text-slate-300">
                Length ({activeSettings.minMatchMinutes}–{activeSettings.maxMatchMinutes}m)
              </label>
              <input
                id="match-duration"
                type="number"
                min={activeSettings.minMatchMinutes}
                max={activeSettings.maxMatchMinutes}
                value={matchDurationMinutes}
                onChange={(e) => setMatchDurationMinutes(Number(e.target.value))}
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-sm tabular-nums text-white"
              />
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-white/10 bg-[#0D1117] p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">Entry Type</p>
                <p className="text-xs text-slate-400">
                  Wagers hold stakes in TRC escrow with {(activeSettings.commissionBps / 100).toFixed(1).replace(/\.0$/, "")}% commission
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#161C26] p-1">
                <button
                  type="button"
                  onClick={() => setIsWagered(false)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                    !isWagered ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  Free Match
                </button>
                <button
                  type="button"
                  disabled={!wageringAllowed}
                  onClick={() => setIsWagered(true)}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-40 ${
                    isWagered ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Coins className="h-3.5 w-3.5" /> Coin Wager
                </button>
              </div>
            </div>

            {!wageringAllowed ? (
              <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  {activeSettings.wageringEnabled
                    ? "Real-value wagering is gated on this deployment. Create a Free Ranked table instead."
                    : "Wagering is currently switched off for this game by TRC staff."}
                </span>
              </div>
            ) : null}

            {isWagered ? (
              <div className="space-y-4 border-t border-white/10 pt-3">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="entry-fee" className="mb-1.5 block text-xs font-medium text-slate-300">
                      Buy-In ({activeSettings.minBuyIn.toLocaleString()}–{activeSettings.maxBuyIn.toLocaleString()} TRC)
                    </label>
                    <input
                      id="entry-fee"
                      type="number"
                      min={activeSettings.minBuyIn}
                      max={activeSettings.maxBuyIn}
                      value={entryFee}
                      onChange={(e) => setEntryFee(Math.floor(Number(e.target.value)))}
                      className="w-full rounded-lg border border-white/10 bg-[#131820] px-3 py-2 font-mono text-sm tabular-nums text-white"
                    />
                    <p className="mt-1 text-[11px] text-slate-400">
                      Your wallet: <span className="font-mono tabular-nums text-[#D4A359]">{walletBalance.toLocaleString()} TRC</span>
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">Prize Split</label>
                    <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#131820] p-1">
                      <button
                        type="button"
                        onClick={() => handlePresetChange("winner_takes_all")}
                        className={`rounded-md py-1.5 text-xs ${payoutPreset === "winner_takes_all" ? "bg-white/15 text-white" : "text-slate-400"}`}
                      >
                        100% 1st
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePresetChange("top_two_80_20")}
                        className={`rounded-md py-1.5 text-xs ${payoutPreset === "top_two_80_20" ? "bg-white/15 text-white" : "text-slate-400"}`}
                      >
                        80 / 20
                      </button>
                      {maxPlayers >= 3 ? (
                        <button
                          type="button"
                          onClick={() => handlePresetChange("top_three_70_20_10")}
                          className={`rounded-md py-1.5 text-xs ${payoutPreset === "top_three_70_20_10" ? "bg-white/15 text-white" : "text-slate-400"}`}
                        >
                          70 / 20 / 10
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handlePresetChange("custom")}
                        className={`rounded-md py-1.5 text-xs ${payoutPreset === "custom" ? "bg-white/15 text-white" : "text-slate-400"}`}
                      >
                        Custom Split
                      </button>
                    </div>
                  </div>
                </div>

                {payoutPreset !== "winner_takes_all" ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor="first-pct" className="mb-1 block text-xs text-slate-400">
                        1st Place (%)
                      </label>
                      <input
                        id="first-pct"
                        type="number"
                        min={1}
                        max={100}
                        value={firstPct}
                        onChange={(e) => setFirstPct(Number(e.target.value))}
                        className="w-full rounded-lg border border-white/10 bg-[#131820] px-3 py-1.5 font-mono text-sm tabular-nums text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="second-pct" className="mb-1 flex items-center gap-1.5 text-xs text-slate-400">
                        <input
                          type="checkbox"
                          checked={secondEnabled}
                          onChange={(e) => {
                            setSecondEnabled(e.target.checked);
                            if (!e.target.checked) {
                              setSecondPct(0);
                              setThirdEnabled(false);
                              setThirdPct(0);
                            }
                          }}
                        />
                        2nd Place (%)
                      </label>
                      <input
                        id="second-pct"
                        type="number"
                        min={0}
                        max={99}
                        disabled={!secondEnabled}
                        value={secondPct}
                        onChange={(e) => setSecondPct(Number(e.target.value))}
                        className="w-full rounded-lg border border-white/10 bg-[#131820] px-3 py-1.5 font-mono text-sm tabular-nums text-white disabled:opacity-40"
                      />
                    </div>
                    {maxPlayers >= 3 ? (
                      <div>
                        <label htmlFor="third-pct" className="mb-1 flex items-center gap-1.5 text-xs text-slate-400">
                          <input
                            type="checkbox"
                            checked={thirdEnabled}
                            disabled={!secondEnabled}
                            onChange={(e) => {
                              setThirdEnabled(e.target.checked);
                              if (!e.target.checked) setThirdPct(0);
                            }}
                          />
                          3rd Place (%)
                        </label>
                        <input
                          id="third-pct"
                          type="number"
                          min={0}
                          max={98}
                          disabled={!thirdEnabled}
                          value={thirdPct}
                          onChange={(e) => setThirdPct(Number(e.target.value))}
                          className="w-full rounded-lg border border-white/10 bg-[#131820] px-3 py-1.5 font-mono text-sm tabular-nums text-white disabled:opacity-40"
                        />
                      </div>
                    ) : null}
                    <p className={`col-span-full text-xs ${formulaValidation.valid ? "text-emerald-400" : "text-rose-400"}`}>
                      {formulaValidation.valid ? "Formula valid (100%)." : formulaValidation.errors.join(" ")}
                    </p>
                  </div>
                ) : null}

                {previewCalc ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-white/5 bg-[#131820] px-3 py-2.5 text-xs text-slate-300">
                    <span>
                      Total Pool: <strong className="font-mono tabular-nums text-white">{previewCalc.grossPool.toLocaleString()} TRC</strong>
                    </span>
                    <span className="text-slate-500">·</span>
                    <span>
                      Platform Fee ({(activeSettings.commissionBps / 100).toFixed(1).replace(/\.0$/, "")}%):{" "}
                      <strong className="font-mono tabular-nums text-slate-200">{previewCalc.houseCommissionAmount.toLocaleString()} TRC</strong>
                    </span>
                    <span className="text-slate-500">·</span>
                    <span>
                      Net Prize Pool: <strong className="font-mono tabular-nums text-[#D4A359]">{previewCalc.netPrizePool.toLocaleString()} TRC</strong>
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={allowSpectators}
                disabled={!activeSettings.spectatorsEnabled}
                onChange={(e) => setAllowSpectators(e.target.checked)}
                className="rounded border-white/20 bg-[#0B0E14] accent-[#D4A359]"
              />
              Allow Spectators
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={allowSpectatorChat}
                disabled={!allowSpectators || !activeSettings.spectatorsEnabled}
                onChange={(e) => setAllowSpectatorChat(e.target.checked)}
                className="rounded border-white/20 bg-[#0B0E14] accent-[#D4A359]"
              />
              Spectator Chat
            </label>
            <div>
              <label htmlFor="spec-delay" className="mb-1 block text-[11px] text-slate-400">
                Broadcast Delay (sec)
              </label>
              <input
                id="spec-delay"
                type="number"
                min={0}
                max={300}
                disabled={!isWagered || !allowSpectators}
                value={isWagered ? spectatorDelaySeconds : 0}
                onChange={(e) => setSpectatorDelaySeconds(Number(e.target.value))}
                className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-white disabled:opacity-40"
              />
            </div>
          </div>

          {error ? (
            <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (isWagered && !formulaValidation.valid)}
              className="rounded-lg bg-[#D4A359] px-5 py-2 text-xs font-semibold text-[#0C0F14] transition-colors hover:bg-[#E2B56E] disabled:opacity-40"
            >
              {submitting ? "Creating Room…" : "Create Room"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
