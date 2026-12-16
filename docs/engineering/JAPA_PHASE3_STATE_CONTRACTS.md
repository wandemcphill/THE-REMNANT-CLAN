# JAPA Phase 3 — Authoritative State Contracts

**Status:** ACCEPTED / MOUNTED (Studio `0.6.0-phase3-identity-careers`)  
**Schema:** `japa.phase3.identity.v1`  
**Source of truth (TypeScript):** `src/lib/japa/phase3/` (aligned to Studio export)  
**Audience:** Google AI Studio + TRC host  
**Isolation:** No TRC Coin, wallet, raffle, salary payout, tuition, or payment fields — ever.

Adult-only: `biography.ageYears` must be ≥ `PHASE3_MIN_ADULT_AGE` (18).

Studio implements presentation + optimistic UX; TRC owns mutation authority via `JapaPhase3HostPort` (currently `TrcPhase3HostPort` local predictive + `saveBlob.phase3Identity` mirror until `/api/japa/identity`).

---

## 1. Identity domains

| Domain | Meaning |
| --- | --- |
| Biography | Preferred name, age, languages, Ara preset, short bio |
| Education | School/course enrollment, progress, exams, credentials |
| Employment | Seeking / employed / shifts, soft `careerStanding` |
| Skills | Eight soft skills 0–100 (`CAREER_SKILL_KEYS`) |
| Timeline | Append-only life events |

---

## 2. Authoritative state

See `IdentityState` in `types.ts`. Persist as `saveBlob.phase3Identity`.

Key fields: `revision`, `biography`, `education` (`stage`: unassigned/enrolled/exam_ready/credentialed), `employment` (`status`: unemployed/seeking/employed), `skills`, `timeline`.

---

## 3. Actions

| `actionType` | Notes |
| --- | --- |
| `tick` | No-op / clock bump |
| `update_biography` | Adult age gate |
| `enroll_course` | One active course |
| `study_session` | Progress + skills; study cooldown |
| `sit_exam` | Progress + skill gates → credential |
| `apply_job` / `accept_job` / `resign_job` | Career board |
| `work_shift` | Standing + skills; 60s cooldown |

Request/result shapes: `Phase3ActionRequest` / `Phase3ActionResult` in `types.ts`.

---

## 4. Catalogues & host port

Schools / courses / exams / credentials / jobs in `catalogues.ts` (Lagos, London, Atlanta + global).  
Host: `JapaPhase3HostPort` + `PHASE3_INTERACTION_IDS` in `hostAdapter.ts`.  
HUD: `toPhase3HudSlice` / `Phase3HudIdentitySlice`.

---

## 5. Planned HTTP

| Method | Path |
| --- | --- |
| `GET` | `/api/japa/identity` |
| `POST` | `/api/japa/identity/action` |

---

## 6. Verification

```bash
npx vitest run src/lib/japa/phase3/phase3.test.ts
```
