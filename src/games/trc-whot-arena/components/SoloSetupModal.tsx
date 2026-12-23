/**
 * Play Against Computer (5-Level Ladder) & Friendly Match Setup (Sections 23–29).
 * - Level 1 unlocked initially; defeating level N unlocks N+1 up to Master Level 5.
 * - Supports 1 to 5 computer opponents (2–6 total players around the dynamic 3D table).
 * - Strictly non-monetised (zero coins wagered against computer opponents).
 */

import React, { useState } from 'react';
import { Bot, Lock, Play, Shield, Users, X } from 'lucide-react';
import { AI_LEVEL_SPECS } from '@/lib/games/whot/ai/whotAI';
import type { AIPracticeProgress } from '@/games/trc-whot-arena/game/network/trcNetworkAdapter';
import { CARD_THEMES, type CardThemeId } from '@/lib/games/whot/cards/catalogue';
import type { TableThemeId } from '@/lib/games/whot/marketplace/rooms';
import type { WhotRuleset } from '@/lib/games/whot/rulesets/types';

export interface SoloLaunchConfig {
  mode: 'solo_ai' | 'friendly';
  opponentCount: number; // 1..5 -> 2..6 total players
  aiLevel: number; // 1..5
  ruleset: WhotRuleset;
  cardTheme: CardThemeId;
  tableTheme: TableThemeId;
}

interface SoloSetupModalProps {
  initialMode: 'solo_ai' | 'friendly';
  highestUnlockedAiLevel: number;
  aiPracticeProgress: AIPracticeProgress;
  availableRulesets: readonly WhotRuleset[];
  defaultCardTheme: CardThemeId;
  defaultTableTheme: TableThemeId;
  onStartMatch: (config: SoloLaunchConfig) => void;
  onClose: () => void;
}

const TABLE_THEMES: { id: TableThemeId; label: string }[] = [
  { id: 'obsidian_gold', label: 'Obsidian & Royal Gold' },
  { id: 'lagos_emerald', label: 'Lagos Emerald Felt' },
  { id: 'royal_mahogany', label: 'Royal Mahogany Velvet' },
  { id: 'heritage_indigo', label: 'Adire Heritage Indigo' },
];

export const SoloSetupModal: React.FC<SoloSetupModalProps> = ({
  initialMode,
  highestUnlockedAiLevel,
  aiPracticeProgress,
  availableRulesets,
  defaultCardTheme,
  defaultTableTheme,
  onStartMatch,
  onClose,
}) => {
  const [mode, setMode] = useState<'solo_ai' | 'friendly'>(initialMode);
  const [opponentCount, setOpponentCount] = useState<number>(initialMode === 'friendly' ? 3 : 1);
  const [selectedLevel, setSelectedLevel] = useState<number>(
    Math.min(highestUnlockedAiLevel, 5)
  );
  const [rulesetId, setRulesetId] = useState<string>(
    availableRulesets[0]?.id ?? 'TRC_WHOT_STANDARD_V1'
  );
  const [cardTheme, setCardTheme] = useState<CardThemeId>(defaultCardTheme);
  const [tableTheme, setTableTheme] = useState<TableThemeId>(defaultTableTheme);

  const activeSpec = AI_LEVEL_SPECS[selectedLevel - 1] ?? AI_LEVEL_SPECS[0];
  const activeRuleset =
    availableRulesets.find((r) => r.id === rulesetId) ?? availableRulesets[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Match Setup"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#F5C542]/35 bg-[#0D0F16] text-[#F6F7F9] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#121520] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#F5C542]/40 bg-[#F5C542]/12 text-[#F5C542]">
              {mode === 'solo_ai' ? <Bot className="h-5 w-5" /> : <Users className="h-5 w-5" />}
            </div>
            <div>
              <h2 className="font-[family-name:var(--font-trc-display)] text-xl font-bold text-white">
                {mode === 'solo_ai' ? 'Play Against Computer (5-Level Ladder)' : 'Friendly Table Match'}
              </h2>
              <p className="text-xs text-[#9EA4B3]">
                Fair-play AI sees only public table state &amp; its own hand · Free play (zero coins staked)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Match Setup"
            className="rounded-lg border border-white/15 bg-white/5 p-2 text-[#C8CDD8] hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {/* Mode Toggle + Table Size */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-[#9EA4B3]">Match Mode</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode('solo_ai');
                    setOpponentCount(1);
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    mode === 'solo_ai'
                      ? 'border-[#F5C542] bg-[#F5C542]/15 text-[#F5C542]'
                      : 'border-white/10 bg-[#131722] text-[#C8CDD8]'
                  }`}
                >
                  AI Ladder (L1–L5)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('friendly');
                    setOpponentCount(3);
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    mode === 'friendly'
                      ? 'border-[#2CEAA3] bg-[#2CEAA3]/15 text-[#2CEAA3]'
                      : 'border-white/10 bg-[#131722] text-[#C8CDD8]'
                  }`}
                >
                  Friendly Table
                </button>
              </div>
            </div>

            {mode === 'friendly' ? (
              <div>
                <span className="mb-1.5 block text-xs font-medium text-[#9EA4B3]">
                  Total Players Around the Table ({opponentCount + 1} Seats)
                </span>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((opps) => (
                    <button
                      key={opps}
                      type="button"
                      onClick={() => setOpponentCount(opps)}
                      className={`rounded-lg border py-2 font-mono text-xs font-bold transition ${
                        opponentCount === opps
                          ? 'border-[#F5C542] bg-[#F5C542]/15 text-[#F5C542]'
                          : 'border-white/10 bg-[#131722] text-[#C8CDD8]'
                      }`}
                    >
                      {opps + 1}P
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-lg border border-[#2CEAA3]/25 bg-[#0F1B1A] px-3 py-3 text-xs text-[#C8CDD8]">
                <Bot className="h-5 w-5 shrink-0 text-[#2CEAA3]" />
                <span><strong className="text-white">One-on-one practice.</strong> You play against one computer opponent. No TRC Coin, entry fee or prize.</span>
              </div>
            )}
          </div>

          {/* Five-game qualification ladder */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                Computer Difficulty Level (Unlocked: 1 – {Math.min(highestUnlockedAiLevel, 5)})
              </span>
              <span className="text-xs text-[#F5C542]">
                Selected: {activeSpec.title} ({activeSpec.tier})
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {AI_LEVEL_SPECS.map((spec) => {
                const locked = mode === 'solo_ai' && spec.level > Math.min(highestUnlockedAiLevel, 5);
                const active = selectedLevel === spec.level;
                return (
                  <button
                    key={spec.level}
                    type="button"
                    disabled={locked}
                    onClick={() => setSelectedLevel(spec.level)}
                    title={
                      locked
                        ? `Beat Level ${spec.level - 1} to unlock ${spec.title}`
                        : `${spec.title}: ${spec.description}`
                    }
                    className={`flex flex-col items-center justify-center rounded-lg border py-2 text-xs font-mono font-bold transition ${
                      active
                        ? 'border-[#F5C542] bg-[#F5C542] text-[#070709]'
                        : locked
                        ? 'cursor-not-allowed border-white/5 bg-[#0A0C12] text-[#555C6E]'
                        : 'border-white/15 bg-[#131722] text-[#E7E9EE] hover:border-[#F5C542]/60'
                    }`}
                  >
                    {locked ? <Lock className="h-3 w-3" /> : <span>L{spec.level}</span>}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 rounded-lg border border-white/10 bg-[#111520] px-3 py-2 text-xs text-[#C8CDD8]">
              <strong className="text-white">{activeSpec.title}:</strong> {activeSpec.description}
              {mode === 'solo_ai' && selectedLevel === highestUnlockedAiLevel && highestUnlockedAiLevel < 5 ? (
                <span className="ml-1.5 text-[#2CEAA3]">Win at least 3 of your next 5 games to unlock Level {highestUnlockedAiLevel + 1}.</span>
              ) : null}
            </p>
            {mode === 'solo_ai' && selectedLevel === highestUnlockedAiLevel && highestUnlockedAiLevel < 5 ? (
              <div className="mt-3 rounded-lg border border-[#2CEAA3]/20 bg-[#0D1716] p-3">
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white">Level {highestUnlockedAiLevel} qualification</span>
                  <span className="font-mono text-[#2CEAA3]">{aiPracticeProgress.wins}/3 wins · {aiPracticeProgress.gamesPlayed}/5 games</span>
                </div>
                <div className="flex gap-1.5">
                  {Array.from({ length: 5 }, (_, i) => (
                    <span key={i} className={`h-2 flex-1 rounded-full ${i < aiPracticeProgress.gamesPlayed ? "bg-[#2CEAA3]" : "bg-white/10"}`} />
                  ))}
                </div>
                <p className="mt-2 text-[10px] text-[#9EA4B3]">Complete five games at this level. Three wins advance you; otherwise a fresh five-game challenge begins.</p>
              </div>
            ) : mode === 'solo_ai' && highestUnlockedAiLevel === 5 ? (
              <p className="mt-2 rounded-lg border border-[#2CEAA3]/20 bg-[#0D1716] px-3 py-2 text-xs text-[#2CEAA3]">Master level unlocked. Play as many free practice games as you like.</p>
            ) : null}
          </div>

          {/* Ruleset, Card Theme, Table Theme */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
            <label>
              <span className="mb-1 block text-[#9EA4B3]">Ruleset</span>
              <select
                value={rulesetId}
                onChange={(e) => setRulesetId(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#131722] px-3 py-2 text-white"
              >
                {availableRulesets.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className="mb-1 block text-[#9EA4B3]">Card Theme (Default: Classic Nigerian)</span>
              <select
                value={cardTheme}
                onChange={(e) => setCardTheme(e.target.value as CardThemeId)}
                className="w-full rounded-lg border border-white/15 bg-[#131722] px-3 py-2 text-white"
              >
                {CARD_THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className="mb-1 block text-[#9EA4B3]">3D Table Felt</span>
              <select
                value={tableTheme}
                onChange={(e) => setTableTheme(e.target.value as TableThemeId)}
                className="w-full rounded-lg border border-white/15 bg-[#131722] px-3 py-2 text-white"
              >
                {TABLE_THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-[#2CEAA3]/25 bg-[#0F1B1A] px-3.5 py-2.5 text-xs text-[#C8CDD8]">
            <Shield className="h-4 w-4 shrink-0 text-[#2CEAA3]" />
            <span>
              Computer opponents are strictly prohibited in paid coin-wagered rooms. This table is a
              free-to-play Nigerian Whot session.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-white/10 bg-[#121520] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-[#C8CDD8] hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() =>
              onStartMatch({
                mode,
                opponentCount,
                aiLevel: selectedLevel,
                ruleset: activeRuleset,
                cardTheme,
                tableTheme,
              })
            }
            className="flex items-center gap-2 rounded-lg bg-[#F5C542] px-5 py-2 text-sm font-bold text-[#070709] transition hover:bg-[#ffd45c]"
          >
            <Play className="h-4 w-4" />
            Start {opponentCount + 1}-Player Game
          </button>
        </div>
      </div>
    </div>
  );
};
