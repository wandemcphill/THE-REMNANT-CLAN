# Studio request: server-claimed quest rewards

**Owner:** Studio (`wandemcphill/JAPA`). **Requested by:** TRC host. **Status:** patched in the TRC vendored copy, needs adopting upstream.

## Why

Quest progress (entering a building, boarding a vehicle, picking a decision option) is seen by the world in the browser. The rewards it pays, Favor, career standing and civic standing, are soft ledgers that TRC holds on the server. Before this change the engine added rewards straight into its in-memory state, so a refresh or the next server response erased them.

## What changed in the vendored copy

- `JapaWorldModule` takes an optional `questHostPort: JapaQuestHostPort` and passes it to `JapaEngine` as the 13th constructor argument.
- `JapaEngine.applyQuestRewardsToHudState(favor, standing, civic, claim?)` returns early when a port is present and calls `claimQuestRewardFromServer(claim)`. It no longer adds amounts locally.
- `claimQuestRewardFromServer` sends `{ questId, kind, choiceId? }`, then replaces `identityState`, `sharedState` and `consequencesState` with the states the server returns, and refreshes the HUD.
- `resolveQuestDecision` sends `{ questId, kind: 'decision', choiceId }`. `processQuestWorldEvent` sends `{ questId, kind: 'complete' }` when a quest finishes on a normal step.
- With no port (local development), behaviour is unchanged.

Types: `JapaQuestHostPort`, `QuestClaimRequest`, `QuestClaimResult` live in `src/lib/japa/quests.ts`.

## Server rules (TRC)

- Amounts come only from `TRC_QUEST_CATALOGUE`. Anything amount-like in the request is ignored.
- Each `(quest, kind)` pays once. A repeat returns `alreadyClaimed` with zero applied.
- A `complete` claim is refused for a quest that ends on a decision.
- Only positive deltas are granted. Career and civic standing cap at 100.

## Known limit

The server cannot see walking or entering a building, so it cannot prove the quest steps happened. This closes duplicate and inflated payouts, not a determined member who fakes the claim for a quest they have not done. Closing that needs the world's step events sent to TRC, which is a larger Studio change.

## Ask

Adopt the same optional port and claim calls in Studio's `JapaEngine` so the next Studio sync does not remove them.