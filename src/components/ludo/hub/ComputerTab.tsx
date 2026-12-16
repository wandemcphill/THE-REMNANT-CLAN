"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Difficulty, RulesetId } from "@/lib/games/ludo/types";
import type { PublicConfig } from "@/lib/ludo/client/api";
import { Card, DIFFICULTIES, PLAYER_COUNTS, RulesetPicker, Segmented } from "./shared";

/** Offline play against the computer. Runs entirely in the game: no wallet, ranking or statistic is touched. */
export function ComputerTab({ config }: { config: PublicConfig | null }) {
  const router = useRouter();
  const [ruleset, setRuleset] = useState<RulesetId>("naija");
  const [count, setCount] = useState<number>(2);
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");

  const play = () => {
    const q = new URLSearchParams({ ruleset, players: String(count), difficulty });
    router.push(`/ludo/computer?${q.toString()}`);
  };

  return (
    <Card title="Play Computer">
      <p className="text-sm text-[var(--trc-ink-muted)]">Practice against computer players. These games are not ranked and do not appear in your online statistics.</p>
      <RulesetPicker value={ruleset} onChange={setRuleset} config={config} />
      <Segmented label="Players" value={count} options={PLAYER_COUNTS.map((n) => ({ id: n as number, label: `${n} players` }))} onChange={setCount} />
      <Segmented label="Difficulty" value={difficulty} options={DIFFICULTIES} onChange={setDifficulty} />
      <button type="button" className="trc-gold-btn min-h-11 rounded-xl px-5 text-sm font-bold" onClick={play}>
        Start game
      </button>
    </Card>
  );
}
