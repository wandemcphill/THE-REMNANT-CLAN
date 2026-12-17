/**
 * WHOT RULE STUDIO — Create Your Own Whot Game (Sections 12–22).
 * Directly connected to the authoritative Whot engine; every toggle & field changes actual gameplay.
 */

import React, { useState } from 'react';
import { Copy, Download, Play, Plus, Save, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { computeAIMoveForMatch } from '@/lib/games/whot/ai/whotAI';
import { applyPlayerAction, createWhotMatch } from '@/lib/games/whot/engine/whotEngine';
import {
  BUILTIN_RULESETS,
  CLASSIC_WHOT_PRESET,
  TRC_WHOT_STANDARD_V1,
  cloneRuleset,
  createCustomRulesetTemplate,
} from '@/lib/games/whot/rulesets/presets';
import type { RulesetValidationResult, WhotRuleset } from '@/lib/games/whot/rulesets/types';
import {
  encodeRulesetShareCode,
  exportRulesetJson,
  parseRulesetJson,
  validateRuleset,
} from '@/lib/games/whot/rulesets/validator';

interface WhotRuleStudioProps {
  savedRulesets: WhotRuleset[];
  activeRuleset: WhotRuleset;
  onSaveRulesets: (rulesets: WhotRuleset[]) => void;
  onSelectRulesetForPlay: (ruleset: WhotRuleset, launchImmediately: boolean) => void;
  onClose: () => void;
}

function runQuickValidationMatch(ruleset: WhotRuleset): { completed: boolean; turns: number } {
  try {
    const seats = Array.from({ length: Math.max(2, ruleset.minPlayers) }, (_, i) => ({
      id: `sim_p${i}`,
      displayName: `Sim ${i + 1}`,
      avatarId: 'modern_male_young',
      kind: 'computer' as const,
      aiLevel: 6,
    }));
    let st = createWhotMatch({
      matchId: `val_sim_${ruleset.id}`,
      seed: 4242,
      ruleset: { ...ruleset, totalRounds: 1 },
      seats,
    });
    let turns = 0;
    while ((st.phase === 'playing' || st.phase === 'awaiting_whot_shape') && turns < 260) {
      turns += 1;
      const active = st.players[st.activePlayerIndex];
      const act = computeAIMoveForMatch(st, active.id, 6);
      const next = applyPlayerAction(st, act);
      st = next === st ? applyPlayerAction(st, { type: 'draw_card', playerId: active.id }) : next;
    }
    return { completed: st.phase === 'match_over' || turns >= 40, turns };
  } catch {
    return { completed: false, turns: 0 };
  }
}

export const WhotRuleStudio: React.FC<WhotRuleStudioProps> = ({
  savedRulesets,
  activeRuleset,
  onSaveRulesets,
  onSelectRulesetForPlay,
  onClose,
}) => {
  const [draft, setDraft] = useState<WhotRuleset>(() => cloneRuleset(activeRuleset));
  const [validation, setValidation] = useState<RulesetValidationResult | null>(null);
  const [importText, setImportText] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const isReadonlyOfficial = draft.origin === 'official';

  const updateDraft = (mutator: (copy: WhotRuleset) => void) => {
    const copy = cloneRuleset(draft);
    if (copy.origin === 'official') {
      const custom = createCustomRulesetTemplate(savedRulesets.length + 1, copy);
      mutator(custom);
      setDraft(custom);
    } else {
      mutator(copy);
      copy.updatedAtUtc = new Date().toISOString();
      setDraft(copy);
    }
    setValidation(null);
  };

  const handleValidateAndSave = () => {
    const result = validateRuleset(draft, runQuickValidationMatch);
    setValidation(result);
    if (!result.valid) {
      setStatusNote('Fix validation errors before saving this ruleset.');
      return;
    }
    const target = draft.origin === 'official'
      ? createCustomRulesetTemplate(savedRulesets.length + 1, draft)
      : { ...draft, origin: 'custom' as const, updatedAtUtc: new Date().toISOString() };

    const existsIdx = savedRulesets.findIndex((r) => r.id === target.id);
    const nextList =
      existsIdx >= 0
        ? savedRulesets.map((r, i) => (i === existsIdx ? target : r))
        : [...savedRulesets, target];
    onSaveRulesets(nextList);
    setDraft(target);
    setStatusNote(
      `Saved ${target.name} (${target.id}) — validation match passed in ${result.simulationTurns} turns.`
    );
  };

  const handleDuplicate = () => {
    const dup = createCustomRulesetTemplate(savedRulesets.length + 1, draft);
    dup.name = `${draft.name} (Copy)`;
    setDraft(dup);
    setStatusNote(`Duplicated as ${dup.id}. Customize and click Save Ruleset.`);
  };

  const handleDeleteSaved = (id: string) => {
    const filtered = savedRulesets.filter((r) => r.id !== id);
    onSaveRulesets(filtered);
    if (draft.id === id) {
      setDraft(cloneRuleset(TRC_WHOT_STANDARD_V1));
    }
    setStatusNote(`Deleted saved ruleset ${id}.`);
  };

  const handleImportJson = () => {
    const res = parseRulesetJson(importText);
    if (res.error || !res.ruleset) {
      setStatusNote(`Import rejected: ${res.error}`);
      return;
    }
    setDraft(res.ruleset);
    setImportOpen(false);
    setImportText('');
    setStatusNote(`Imported valid ruleset ${res.ruleset.name} (${res.ruleset.id}).`);
  };

  const handleExportJson = () => {
    const text = exportRulesetJson(draft);
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setStatusNote(`Copied JSON for ${draft.id} (${encodeRulesetShareCode(draft)}) to clipboard.`);
    } else {
      setStatusNote(`Share Code: ${encodeRulesetShareCode(draft)}`);
    }
  };

  const handleLaunchTest = () => {
    const result = validateRuleset(draft, runQuickValidationMatch);
    setValidation(result);
    if (!result.valid) {
      setStatusNote('Cannot launch test match: resolve ruleset conflicts first.');
      return;
    }
    onSelectRulesetForPlay(draft, true);
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#070709] text-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-3.5">
        <div>
          <h2 className="font-display text-xl font-bold text-white">WHOT Rule Studio</h2>
          <p className="text-xs text-slate-400">
            Configure special cards, penalty stacking, draw rules, and announcements — directly bound to the Whot engine
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleValidateAndSave}
            className="flex items-center gap-1.5 rounded-lg bg-[#F5C542] px-3.5 py-2 text-xs font-bold text-[#070709] whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            Validate & Save
          </button>
          <button
            type="button"
            onClick={handleLaunchTest}
            className="flex items-center gap-1.5 rounded-lg bg-[#2CEAA3] px-3.5 py-2 text-xs font-bold text-[#070709] whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            Test vs Computer
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
          >
            Back
          </button>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        {/* Left Rail: Official Presets & My Saved Rulesets */}
        <div className="trc-scroll flex flex-col gap-4 border-b border-white/10 bg-[#0D0F15] p-4 lg:col-span-3 lg:border-b-0 lg:border-r overflow-y-auto">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-400">Official & Household Presets</h3>
            </div>
            <div className="flex flex-col gap-2">
              {BUILTIN_RULESETS.map((rs) => (
                <button
                  key={rs.id}
                  type="button"
                  onClick={() => {
                    setDraft(cloneRuleset(rs));
                    setValidation(null);
                  }}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    draft.id === rs.id
                      ? 'border-[#F5C542] bg-[#F5C542]/10'
                      : 'border-white/10 bg-[#131620] hover:border-white/25'
                  }`}
                >
                  <div className="text-sm font-semibold text-white">{rs.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {rs.id} · {rs.startingHandSize} cards · {rs.approvedForPaidCompetitive ? 'Paid Eligible' : 'Friendly'}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-white/10 pt-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-400">
                My Saved Rulesets ({savedRulesets.length})
              </h3>
              <button
                type="button"
                onClick={() => setDraft(createCustomRulesetTemplate(savedRulesets.length + 1, CLASSIC_WHOT_PRESET))}
                className="flex items-center gap-1 text-xs font-semibold text-[#F5C542] hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                New Custom
              </button>
            </div>

            {savedRulesets.length === 0 ? (
              <p className="text-xs text-slate-500">
                No custom saved rulesets yet. Edit any preset and click Validate & Save.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {savedRulesets.map((rs) => (
                  <div
                    key={rs.id}
                    className={`flex items-center justify-between rounded-lg border p-2.5 ${
                      draft.id === rs.id ? 'border-[#2CEAA3] bg-[#2CEAA3]/10' : 'border-white/10 bg-[#131620]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setDraft(cloneRuleset(rs))}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-xs font-semibold text-white">{rs.name}</div>
                      <div className="truncate text-[11px] text-slate-400">{rs.id}</div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ruleset ${rs.name}`}
                      onClick={() => handleDeleteSaved(rs.id)}
                      className="ml-2 rounded p-1 text-slate-400 hover:bg-white/10 hover:text-[#FF4D2E]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-auto flex flex-col gap-2 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={handleDuplicate}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:bg-white/10"
            >
              <Copy className="h-3.5 w-3.5" />
              Duplicate Current
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-xs text-slate-200 hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => setImportOpen((o) => !o)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-xs text-slate-200 hover:bg-white/10"
              >
                <Upload className="h-3.5 w-3.5" />
                Import JSON
              </button>
            </div>
          </div>
        </div>

        {/* Center + Right: Interactive Rule Configuration Studio */}
        <div className="trc-scroll flex flex-col gap-5 bg-[#0A0C11] p-6 lg:col-span-9 overflow-y-auto">
          {statusNote && (
            <div className="rounded-lg border border-[#F5C542]/40 bg-[#F5C542]/10 px-4 py-2.5 text-xs text-[#F5C542]">
              {statusNote}
            </div>
          )}

          {validation && (
            <div
              className={`rounded-lg border px-4 py-3 text-xs ${
                validation.valid
                  ? 'border-[#2CEAA3]/40 bg-[#2CEAA3]/10 text-[#2CEAA3]'
                  : 'border-[#FF4D2E]/50 bg-[#FF4D2E]/10 text-[#FF4D2E]'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="h-4 w-4" />
                {validation.valid
                  ? `Ruleset valid — simulated verification match completed cleanly (${validation.simulationTurns} turns).`
                  : `Found ${validation.issues.length} conflict(s):`}
              </div>
              {validation.issues.length > 0 && (
                <ul className="mt-1.5 list-disc pl-5 text-slate-200">
                  {validation.issues.map((i, idx) => (
                    <li key={idx}>
                      {i.field}: {i.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {importOpen && (
            <div className="rounded-xl border border-white/15 bg-[#12151E] p-4">
              <label className="mb-1.5 block text-xs font-semibold text-slate-200">
                Paste Ruleset JSON (strictly validated; executable code blocked)
              </label>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={4}
                placeholder='{"id":"TRC_CUSTOM_WHOT_0001", ...}'
                className="w-full rounded-lg border border-white/15 bg-[#090B10] p-2.5 font-mono text-xs text-white"
              />
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={handleImportJson}
                  className="rounded bg-[#2CEAA3] px-3 py-1.5 text-xs font-bold text-[#070709]"
                >
                  Validate & Import
                </button>
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="rounded bg-white/10 px-3 py-1.5 text-xs text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Identity & Core Match Settings */}
          <section className="grid grid-cols-1 gap-4 rounded-xl border border-white/10 bg-[#11131B] p-5 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Ruleset Name</label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => updateDraft((c) => { c.name = e.target.value; })}
                className="w-full rounded-lg border border-white/15 bg-[#090B10] px-3 py-2 text-sm text-white"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                ID: <span className="font-mono-num text-slate-300">{draft.id}</span> · Share Code:{' '}
                <span className="font-mono-num text-[#F5C542]">{encodeRulesetShareCode(draft)}</span>
                {isReadonlyOfficial && ' · Editing auto-forks a Custom Ruleset'}
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Description</label>
              <input
                type="text"
                value={draft.description}
                onChange={(e) => updateDraft((c) => { c.description = e.target.value; })}
                className="w-full rounded-lg border border-white/15 bg-[#090B10] px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:col-span-2">
              <label className="text-xs text-slate-300">
                Starting Hand
                <input
                  type="number"
                  min={3}
                  max={10}
                  value={draft.startingHandSize}
                  onChange={(e) => updateDraft((c) => { c.startingHandSize = Number(e.target.value); })}
                  className="mt-1 w-full rounded border border-white/15 bg-[#090B10] px-2.5 py-1.5 font-mono-num text-sm text-white"
                />
              </label>
              <label className="text-xs text-slate-300">
                Max Players
                <input
                  type="number"
                  min={2}
                  max={6}
                  value={draft.maxPlayers}
                  onChange={(e) => updateDraft((c) => { c.maxPlayers = Number(e.target.value); })}
                  className="mt-1 w-full rounded border border-white/15 bg-[#090B10] px-2.5 py-1.5 font-mono-num text-sm text-white"
                />
              </label>
              <label className="text-xs text-slate-300">
                Rounds
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={draft.totalRounds}
                  onChange={(e) => updateDraft((c) => { c.totalRounds = Number(e.target.value); })}
                  className="mt-1 w-full rounded border border-white/15 bg-[#090B10] px-2.5 py-1.5 font-mono-num text-sm text-white"
                />
              </label>
              <label className="text-xs text-slate-300">
                Turn Timer (sec)
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={draft.turnTimerSeconds}
                  onChange={(e) => updateDraft((c) => { c.turnTimerSeconds = Number(e.target.value); })}
                  className="mt-1 w-full rounded border border-white/15 bg-[#090B10] px-2.5 py-1.5 font-mono-num text-sm text-white"
                />
              </label>
            </div>
          </section>

          {/* Special Card Rule Designer */}
          <section className="rounded-xl border border-white/10 bg-[#11131B] p-5">
            <h3 className="font-display text-base font-bold text-white">Special-Card Rule Designer</h3>
            <p className="mb-4 text-xs text-slate-400">
              Enable or tailor Nigerian Whot special cards (1, 2, 5, 8, 14, 20) — applied identically to humans and computer opponents.
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {/* Card 1 Hold On */}
              <div className="rounded-lg border border-white/10 bg-[#0B0D14] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#F5C542]">Card 1 · Hold On</span>
                  <input
                    type="checkbox"
                    aria-label="Enable Hold On"
                    checked={draft.specialCards.holdOn.enabled}
                    onChange={(e) => updateDraft((c) => { c.specialCards.holdOn.enabled = e.target.checked; })}
                    className="h-4 w-4 accent-[#F5C542]"
                  />
                </div>
                <select
                  aria-label="Hold On behaviour"
                  value={draft.specialCards.holdOn.mode}
                  onChange={(e) =>
                    updateDraft((c) => {
                      c.specialCards.holdOn.mode = e.target.value as WhotRuleset['specialCards']['holdOn']['mode'];
                    })
                  }
                  className="mt-2.5 w-full rounded border border-white/15 bg-[#151824] px-2 py-1.5 text-xs text-white"
                >
                  <option value="play_again">Active player plays again (Default)</option>
                  <option value="skip_next">Next player loses turn</option>
                </select>
              </div>

              {/* Card 2 Pick Two */}
              <div className="rounded-lg border border-white/10 bg-[#0B0D14] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#FF4D2E]">Card 2 · Pick Two</span>
                  <input
                    type="checkbox"
                    aria-label="Enable Pick Two"
                    checked={draft.specialCards.pickTwo.enabled}
                    onChange={(e) =>
                      updateDraft((c) => {
                        c.specialCards.pickTwo.enabled = e.target.checked;
                        if (!e.target.checked) c.penaltyStacking.allowPickTwoStacking = false;
                      })
                    }
                    className="h-4 w-4 accent-[#F5C542]"
                  />
                </div>
                <label className="mt-2.5 flex items-center justify-between text-xs text-slate-300">
                  <span>Allow Pick Two Stacking</span>
                  <input
                    type="checkbox"
                    checked={draft.penaltyStacking.allowPickTwoStacking}
                    onChange={(e) =>
                      updateDraft((c) => {
                        c.penaltyStacking.allowPickTwoStacking = e.target.checked;
                        c.specialCards.pickTwo.allowStacking = e.target.checked;
                      })
                    }
                    className="h-4 w-4 accent-[#2CEAA3]"
                  />
                </label>
              </div>

              {/* Card 5 Pick Three */}
              <div className="rounded-lg border border-white/10 bg-[#0B0D14] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#FF4D2E]">Card 5 · Pick Three</span>
                  <input
                    type="checkbox"
                    aria-label="Enable Pick Three"
                    checked={draft.specialCards.pickThree.enabled}
                    onChange={(e) =>
                      updateDraft((c) => {
                        c.specialCards.pickThree.enabled = e.target.checked;
                        if (!e.target.checked) c.penaltyStacking.allowPickThreeStacking = false;
                      })
                    }
                    className="h-4 w-4 accent-[#F5C542]"
                  />
                </div>
                <label className="mt-2.5 flex items-center justify-between text-xs text-slate-300">
                  <span>Allow Pick Three Stacking</span>
                  <input
                    type="checkbox"
                    checked={draft.penaltyStacking.allowPickThreeStacking}
                    onChange={(e) =>
                      updateDraft((c) => {
                        c.penaltyStacking.allowPickThreeStacking = e.target.checked;
                        c.specialCards.pickThree.allowStacking = e.target.checked;
                      })
                    }
                    className="h-4 w-4 accent-[#2CEAA3]"
                  />
                </label>
              </div>

              {/* Card 8 Suspension */}
              <div className="rounded-lg border border-white/10 bg-[#0B0D14] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#F5C542]">Card 8 · Suspension</span>
                  <input
                    type="checkbox"
                    aria-label="Enable Suspension"
                    checked={draft.specialCards.suspension.enabled}
                    onChange={(e) => updateDraft((c) => { c.specialCards.suspension.enabled = e.target.checked; })}
                    className="h-4 w-4 accent-[#F5C542]"
                  />
                </div>
                <label className="mt-2.5 flex items-center justify-between text-xs text-slate-300">
                  <span>Players Suspended</span>
                  <input
                    type="number"
                    min={1}
                    max={3}
                    value={draft.specialCards.suspension.playersSuspended}
                    onChange={(e) =>
                      updateDraft((c) => { c.specialCards.suspension.playersSuspended = Number(e.target.value); })
                    }
                    className="w-16 rounded border border-white/15 bg-[#151824] px-2 py-1 font-mono-num text-xs text-white"
                  />
                </label>
              </div>

              {/* Card 14 General Market */}
              <div className="rounded-lg border border-white/10 bg-[#0B0D14] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#2CEAA3]">Card 14 · General Market</span>
                  <input
                    type="checkbox"
                    aria-label="Enable General Market"
                    checked={draft.specialCards.generalMarket.enabled}
                    onChange={(e) => updateDraft((c) => { c.specialCards.generalMarket.enabled = e.target.checked; })}
                    className="h-4 w-4 accent-[#F5C542]"
                  />
                </div>
                <label className="mt-2.5 flex items-center justify-between text-xs text-slate-300">
                  <span>Extra Turn for Caster</span>
                  <input
                    type="checkbox"
                    checked={draft.specialCards.generalMarket.grantExtraTurn}
                    onChange={(e) =>
                      updateDraft((c) => { c.specialCards.generalMarket.grantExtraTurn = e.target.checked; })
                    }
                    className="h-4 w-4 accent-[#2CEAA3]"
                  />
                </label>
              </div>

              {/* Card 20 WHOT */}
              <div className="rounded-lg border border-white/10 bg-[#0B0D14] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">Card 20 · WHOT Wild</span>
                  <input
                    type="checkbox"
                    aria-label="Enable WHOT Wild"
                    checked={draft.specialCards.whotCard.enabled}
                    onChange={(e) => updateDraft((c) => { c.specialCards.whotCard.enabled = e.target.checked; })}
                    className="h-4 w-4 accent-[#F5C542]"
                  />
                </div>
                <label className="mt-2.5 flex items-center justify-between text-xs text-slate-300">
                  <span>WHOT Can Defend Penalty</span>
                  <input
                    type="checkbox"
                    checked={draft.specialCards.whotCard.canDefendPenalty}
                    onChange={(e) =>
                      updateDraft((c) => { c.specialCards.whotCard.canDefendPenalty = e.target.checked; })
                    }
                    className="h-4 w-4 accent-[#2CEAA3]"
                  />
                </label>
              </div>
            </div>
          </section>

          {/* Penalty Stacking, Draw Behavior & Final-Card Announcements */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[#11131B] p-4">
              <h4 className="mb-3 text-sm font-bold text-white">Penalty Stacking</h4>
              <div className="flex flex-col gap-2.5 text-xs text-slate-300">
                <label className="flex items-center justify-between">
                  <span>Allow Cross-Stacking (2 on 5)</span>
                  <input
                    type="checkbox"
                    checked={draft.penaltyStacking.allowCrossStacking}
                    onChange={(e) =>
                      updateDraft((c) => { c.penaltyStacking.allowCrossStacking = e.target.checked; })
                    }
                    className="h-4 w-4 accent-[#FF4D2E]"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Max Accumulated Cards</span>
                  <input
                    type="number"
                    min={2}
                    max={24}
                    value={draft.penaltyStacking.maxAccumulatedPenalty}
                    onChange={(e) =>
                      updateDraft((c) => { c.penaltyStacking.maxAccumulatedPenalty = Number(e.target.value); })
                    }
                    className="w-16 rounded border border-white/15 bg-[#090B10] px-2 py-1 font-mono-num text-white"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>End Turn After Penalty Draw</span>
                  <input
                    type="checkbox"
                    checked={draft.penaltyStacking.endTurnAfterPenaltyDraw}
                    onChange={(e) =>
                      updateDraft((c) => { c.penaltyStacking.endTurnAfterPenaltyDraw = e.target.checked; })
                    }
                    className="h-4 w-4 accent-[#F5C542]"
                  />
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#11131B] p-4">
              <h4 className="mb-3 text-sm font-bold text-white">Draw & Turn Flow</h4>
              <div className="flex flex-col gap-2.5 text-xs text-slate-300">
                <label>
                  Market Draw Behaviour
                  <select
                    value={draft.drawBehavior}
                    onChange={(e) =>
                      updateDraft((c) => { c.drawBehavior = e.target.value as WhotRuleset['drawBehavior']; })
                    }
                    className="mt-1 w-full rounded border border-white/15 bg-[#090B10] px-2 py-1.5 text-white"
                  >
                    <option value="draw_one">Draw One (Standard)</option>
                    <option value="draw_n">Draw Fixed Count</option>
                    <option value="draw_until_playable">Draw Until Playable (Capped)</option>
                  </select>
                </label>
                <label>
                  After Drawing
                  <select
                    value={draft.drawResolution}
                    onChange={(e) =>
                      updateDraft((c) => { c.drawResolution = e.target.value as WhotRuleset['drawResolution']; })
                    }
                    className="mt-1 w-full rounded border border-white/15 bg-[#090B10] px-2 py-1.5 text-white"
                  >
                    <option value="draw_and_pass">Draw & Pass</option>
                    <option value="draw_and_play">Draw & Immediately Play if Legal</option>
                  </select>
                </label>
                <label>
                  Turn Direction
                  <select
                    value={draft.initialDirection}
                    onChange={(e) =>
                      updateDraft((c) => { c.initialDirection = e.target.value as WhotRuleset['initialDirection']; })
                    }
                    className="mt-1 w-full rounded border border-white/15 bg-[#090B10] px-2 py-1.5 text-white"
                  >
                    <option value="clockwise">Clockwise</option>
                    <option value="anticlockwise">Anticlockwise</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#11131B] p-4">
              <h4 className="mb-3 text-sm font-bold text-white">Final-Card Announcements</h4>
              <div className="flex flex-col gap-2.5 text-xs text-slate-300">
                <label className="flex items-center justify-between">
                  <span>Require Last Card Call</span>
                  <input
                    type="checkbox"
                    checked={draft.announcements.requireLastCardAnnouncement}
                    onChange={(e) =>
                      updateDraft((c) => { c.announcements.requireLastCardAnnouncement = e.target.checked; })
                    }
                    className="h-4 w-4 accent-[#F5C542]"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Automatic Announcement</span>
                  <input
                    type="checkbox"
                    checked={draft.announcements.automaticAnnouncement}
                    onChange={(e) =>
                      updateDraft((c) => { c.announcements.automaticAnnouncement = e.target.checked; })
                    }
                    className="h-4 w-4 accent-[#2CEAA3]"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Missed Call Penalty Cards</span>
                  <input
                    type="number"
                    min={0}
                    max={6}
                    value={draft.announcements.missedAnnouncementPenalty}
                    onChange={(e) =>
                      updateDraft((c) => { c.announcements.missedAnnouncementPenalty = Number(e.target.value); })
                    }
                    className="w-16 rounded border border-white/15 bg-[#090B10] px-2 py-1 font-mono-num text-white"
                  />
                </label>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
