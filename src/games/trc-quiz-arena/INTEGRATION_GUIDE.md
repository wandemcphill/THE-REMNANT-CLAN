# Antigravity & Next.js / React Integration Guide

`src/trc-quiz-arena` is engineered as a portable, host-injectable React + TypeScript game module ready to drop directly into a Next.js App Router or React host application (such as the TRC platform inside Antigravity).

## 1. Copy the Module, Sharded Data & Static Assets

1. Copy `src/trc-quiz-arena/` into your host project (e.g. `src/games/trc-quiz-arena/`).
2. Copy static runtime assets into your host `public/` directory:
   - Sharded question bank & registries: `public/data/trc-quiz-arena/` (`manifest.json`, `countries-registry.json`, `sources-registry.json`, `validation-report.json`, and `shards/*.json` — 22,248 verified unique questions).
   - 195 local vector SVG national flags: `public/flags/{iso2}.svg`.
   - Ara 3D character & host portraits: `src/assets/images/ara_*.jpg` (9 portraits: 5 contestants + 4 hosts: Chidi, Amina, Babatunde, Ngozi).
3. Ensure peer dependencies are installed: `react`, `react-dom`, `lucide-react`, `three`, `@types/three`, and Tailwind CSS v4.

## 2. Mount Inside Next.js (App Router) with TRC Account & Persistence Injection

```tsx
'use client';

import dynamic from 'next/dynamic';
import type {
  QuestionHistoryService,
  QuizSessionResult,
  TrcUserIdentity,
} from '@/games/trc-quiz-arena';

const TrcQuizArena = dynamic(
  () => import('@/games/trc-quiz-arena').then((mod) => mod.TrcQuizArena),
  { ssr: false }
);

export default function QuizArenaPage({
  trcUser,
  historyService,
}: {
  trcUser: TrcUserIdentity;
  historyService?: QuestionHistoryService;
}) {
  const handleComplete = (result: QuizSessionResult) => {
    console.log('Session complete:', result);
  };

  return (
    <main className="min-h-screen bg-[#060a1b]">
      <TrcQuizArena
        currentUser={trcUser}
        questionHistoryService={historyService}
        initialCompetitiveMode="SPEED_CHALLENGE"
        onSessionComplete={handleComplete}
        onExit={() => {
          window.location.href = '/games';
        }}
      />
    </main>
  );
}
```

## 3. Canonical Shareable Tournament Room Routing

Mount the same `TrcQuizArena` client component on both the base route and the dynamic room route:
- `/games/trc-quiz-arena`
- `/games/trc-quiz-arena/tournaments/[publicSlug]` (optional `?spectateToken={token}` for private rooms)

`TrcQuizArena` automatically inspects `window.location.pathname` + `window.location.search` via `parseTournamentLocation()` and opens `DirectRoomEntryScreen` with explicit `JOIN AS CONTESTANT` and `WATCH AS SPECTATOR` actions. Raw 6-digit contestant access codes are never embedded in URLs and any `?code=` query parameter is ignored.

## 4. Embed Props Reference (`TrcQuizArenaProps`)

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `currentUser` | `TrcUserIdentity \| null` | standalone demo/guest | Locks player display name & user history to the authenticated TRC account |
| `questionHistoryService` | `QuestionHistoryService` | `defaultQuestionHistoryService` | Injects backend-backed per-user unseen history & tournament fairness service |
| `initialCompetitiveMode` | `'SPEED_CHALLENGE' \| 'RISK_REWARD' \| 'ELADA_LADDER'` | saved preference | Pre-selects a competitive mode on mount (legacy `'FASTEST_FINGER'` is migrated automatically) |
| `onSessionComplete` | `(result: QuizSessionResult) => void` | `undefined` | Fired once per finished round with full signed standings & mode metrics |
| `onExit` | `() => void` | `undefined` | Renders an Exit button in the lobby header to return to the host platform |
| `initialSeed` | `number` | deterministic | Optional seed for reproducible question order & simulated AI rivals |
| `forceFallbackStage` | `boolean` | `false` | Forces the non-WebGL studio stage for low-power embeds or headless CI |
| `className` | `string` | `''` | Extra className appended to `.trc-quiz-arena` root |

## 5. Pure Logic, Authoritative Timing & Service Contracts for Backend Wiring

Reuse the typed interfaces and pure engines directly on client or server:
- **Universal Speed Scoring**: `TRC_QUIZ_ARENA_SCORING`, `calculateSpeedCorrectPoints`, `applyScoreDelta`, `calculateCompetitiveScore`, `formatSpeedFeedbackLabel`
- **Authoritative Response Timing**: `AuthoritativeTimingService`, `LocalMonotonicTimingService`, `createSharedQuestionTimer`, `acceptContestantTimingEvent`, `buildRelativeSpeedRankings` — swap `LocalMonotonicTimingService` for a server-authoritative WebSocket / Realtime clock in Antigravity so all response timestamps are validated server-side.
- **Question Memory & Fairness**: `QuestionHistoryService`, `LocalQuestionHistoryService` (`getQuestionExposureHistory`, `recordQuestionExposure`, `getUnseenQuestions`, `getFreshQuestionsForMatch`, `recordMatchQuestionExposure`)
- **Tournaments & Room Links**: `TournamentService`, `MockTournamentService`, `buildCanonicalTournamentUrl`, `parseTournamentLocation`, `generateRoomSpectatorToken`
- **Gameplay Engines**: `SpeedChallengeEngine`, `RiskRewardEngine`, `EladaLadderEngine`, `bracketEngine`

## 6. CSS & State Isolation Guarantees

- Every custom CSS selector is scoped strictly under `.trc-quiz-arena` (`styles/trc-quiz-arena.css`).
- All `localStorage` keys are prefixed with `trc-quiz-arena:` or `trc_quiz_arena_`.
- Zero global `window.alert`, zero hardcoded secrets, zero device fingerprinting.
