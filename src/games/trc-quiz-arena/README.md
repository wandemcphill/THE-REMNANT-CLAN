# TRC Quiz Arena

A self-contained, broadcast game-show trivia & multiplayer tournament module featuring **Ara 3D character avatars**, **4 permanent selectable broadcast hosts**, **MY QUIZ ARENA PROFILE** with **10 unlockable Studio Outfits & 10 Nameplates**, a **22,248-question verified sharded trivia database**, **per-user question exposure memory**, **canonical shareable tournament room URLs**, a **Three.js 3D television studio**, and procedural **Web Audio API sound effects**.

## Universal Speed-Based Scoring Engine (Zero Buzzers)

All three competitive game modes share **one central scoring engine** (`TRC_QUIZ_ARENA_SCORING`) and a **universal count-up response stopwatch** (`engine/responseTimer.ts`). Buzzer mechanics have been completely removed — every contestant required to answer receives the same question simultaneously and submits independently.

- **Correct Answer**: `max(0, round(200 - 10 × max(0, elapsedSeconds - 5)))`
  - **0–5 seconds**: **+200 — PERFECT SPEED**
  - **After 5 seconds**: continuous **−10 points per second** down to **0 points** at **25s+**
- **Wrong Answer**: **−150 — INCORRECT** (`previousScore - 150`; negative scores allowed, never clamped at `0`, never cancelled by streaks)
- **Skip** (Risk & Reward and Ladder Match Stage 1 only): **0 — SKIPPED** (`0` gained, `0` deducted)
- **Timeout / Unanswered** (default **30s** configurable deadline): **0 — NO RESPONSE** (`0` gained, `0` deducted; exception: Stage 2 nominated rival in Ladder Match suffers a failed challenge: `−150` pts, target `−1` rung, selector `+1` rung)

## Three Official Competitive Modes

1. **MODE 1 — `SPEED_CHALLENGE` (`SPEED CHALLENGE`)**
   - *"Everyone gets the same question. Answer correctly and quickly to earn the highest points. Every second matters."*
   - Simultaneous question reveal for all contestants (`2–4` solo, `2–6` in tournaments) with a shared count-up response timer (default `30s`).
   - Independent locked submissions concealed until every contestant submits or the response deadline expires.
   - **No Skip button.** Legacy `'FASTEST_FINGER'` identifiers automatically migrate to `'SPEED_CHALLENGE'` via `normalizeCompetitiveMode()`.

2. **MODE 2 — `RISK_REWARD` (`RISK & REWARD`)**
   - Identical simultaneous question reveal, shared count-up response stopwatch, configurable response deadline (default `30s`), answer concealment, and universal speed scoring.
   - Adds the prominent **`SKIP THIS QUESTION`** action (`0` gained, `0` deducted) so contestants can protect their lead instead of risking `−150`.

3. **MODE 3 — `ELADA_LADDER` (`ELADA MATCH — LADDER MATCH`)**
   - **Multiplayer ladder climb** for `2`, `3`, `4`, or `6` contestants climbing simultaneous 12-rung vertical ladders (`0..12`) toward a **single suspended TRC Championship Briefcase** (AI Studio local preview runs via clearly labeled Development Simulation).
   - Tracks **BOTH** Ladder Position (`0..12`) **AND** Universal Speed Match Points across all three stages (`+200→0` correct, `−150` wrong). Reaching Rung `12` remains the briefcase victory condition.
   - **Stage 1 — Number Selection & Solo Climb**: `N × 7` tiles (`14/21/28/42`), fair rotating turns, Correct `+1` rung + speed pts, Wrong `−1` rung (min `0`) & `−150` pts, Skip `0` (Stage 1 only), Timeout `0`.
   - **Stage 2 — Rival Challenge & Strategic Climb**: Fresh `N × 5` tiles (`10/15/20/30`), zero Stage 1 repeats, selector nominates any other contestant (NO Skip); Target correct → Target `+1` rung + speed pts; Target wrong OR timeout → Target `−1` rung & `−150` pts, Selector `+1` rung. Immediate win at rung `12`.
   - **Stage 3 — Simultaneous Sudden Death**: Starts only if nobody reached rung `12` in Stage 2; unlimited fresh questions; all eligible contestants answer simultaneously on the shared count-up timer (NO Skip); Correct `+1` rung + speed pts, Wrong `−1` rung & `−150` pts, Timeout `0`. If multiple contestants reach rung `12` on the same question, the fastest accepted correct timestamp wins; exact ties within `1ms` trigger an additional simultaneous sudden-death tie-breaker for only the tied contenders.
   - **Tournaments**: Winner-only briefcase advancement (`advancingPerMatch = 1`) with automatic fair byes ensuring heats always contain `2`, `3`, `4`, or `6` contestants.

## Verified Sharded Global Question Bank (22,248 Unique Questions)

- **13 Verified Category Shards** under `/public/data/trc-quiz-arena/shards/{category}.json` + `manifest.json`, `countries-registry.json`, `sources-registry.json`, and `validation-report.json`:
  - `countries` (**Countries & World Geography**): **2,719** verified questions across all **195 sovereign countries** (`>= 8` Qs per country) and **16 subtopics**.
  - **195 local vector SVG flags** in `/public/flags/{iso2}.svg`.
  - Remaining 12 categories each contain **>= 1,500** verified unique questions (`100%` source provenance, `0` invalid records, `0` duplicates).

## MY QUIZ ARENA PROFILE, TRC Identity & 4 Permanent Hosts

- **TRC Account-Bound Identity**: Players always compete under their authenticated TRC account display name (`currentUser?: TrcUserIdentity | null`), with guests labeled `Guest Player` (preview-only, no persistent unlock entitlements, no multiplayer tournament registration).
- **`CosmeticProfileService`** (`engine/cosmeticProfileService.ts`): Clean backend-ready persistence contract with `MockCosmeticProfileService`, entitlement validation, admin grants, and `createIdentitySnapshot`.
- **4 Permanent Selectable Hosts** (distinct personalities across Solo, Daily, Ladder & Tournament shows; Tournaments lock one Official Tournament Host for all contestants & spectators):
  - **Chidi** — Jovial Entertainer
  - **Amina** — Stern Quizmaster
  - **Babatunde** — Charismatic Showman
  - **Ngozi** — Witty Analyst
- **Unlockable Cosmetics (Zero Paid Store)**: **10 Studio Outfits** (STUDIO WARDROBE) and **10 Nameplates** (NAMEPLATE COLLECTION) with locked-item live preview and 6-context preview switcher.

## User Question Memory, Tournament Fairness & Shareable Room URLs

- **`QuestionHistoryService`** (`engine/questionHistoryService.ts`): Isolates exposure history per user ID, records exposure strictly on reveal, draws tournament matches from the common unseen intersection while excluding `tournament.usedQuestionIds`, and reports insufficient fresh inventory cleanly.
- **Canonical Shareable Room URLs**: `/games/trc-quiz-arena/tournaments/{publicSlug}` (with room-scoped `?spectateToken=` only for private rooms; raw 6-digit contestant access codes are never embedded in URLs).
