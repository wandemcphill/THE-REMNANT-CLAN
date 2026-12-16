# JAPA Phase 2 — Authoritative State Contracts

**Status:** READY FOR STUDIO  
**Schema:** `japa.phase2.vitals.v1`  
**Source of truth (TypeScript):** `src/lib/japa/phase2/`  
**Audience:** Google AI Studio (Phase 2 build) + TRC host  
**Isolation:** No TRC Coin, wallet, raffle, or payment fields — ever.

Studio must **not** invent vital formulas, item IDs, thresholds, or action outcomes. Implement presentation + optimistic prediction only; reconcile to TRC results.

---

## 1. Vitals (0–100)

| Vital | Meaning (100 = best) |
| --- | --- |
| `hunger` | Fullness |
| `hydration` | Fluid level |
| `sleep` | Restedness |
| `energy` | Immediate stamina |
| `hygiene` | Cleanliness |
| `fitness` | Conditioning (slow change) |
| `health` | Overall physical integrity |

**Defaults, decay rates, thresholds, locomotion modifiers:** see `src/lib/japa/phase2/types.ts`  
(`DEFAULT_VITALS`, `BASELINE_DECAY_PER_WALL_HOUR`, `VITAL_THRESHOLDS`, `deriveLocomotionModifiers`).

**Decay:** wall-clock based via `tickVitals` / `advanceVitalState` in `decay.ts`. Health drains only when hunger/hydration/sleep are critical.

---

## 2. Authoritative state object

```ts
VitalState {
  schema: 'japa.phase2.vitals.v1'
  revision: number          // monotonic; required on every action
  characterId: string
  cityId: 'lagos' | 'london' | 'atlanta' | 'tokyo'
  vitals: VitalMap
  lastTickAtIso: string
  worldTimeOfDay: number    // 0..24
  fitnessProgress: number   // 0..100 toward +1 fitness
  activeEffects: VitalEffect[]
}
```

Persist inside character `saveBlob.phase2Vitals` (alongside existing `studioSave`).

---

## 3. Actions (client → TRC)

`DailyLifeActionRequest` (`applyAction.ts` reference implementer):

| `actionType` | Required fields | Notes |
| --- | --- | --- |
| `tick` | — | Decay only |
| `eat` / `drink` / `cook` | `itemId` | Catalogue food |
| `sleep` / `rest` | optional `durationSeconds` | Bed / sofa |
| `hygiene` | — | Shower / wash |
| `exercise` / `gym_session` | `activityId`, optional duration | Gym / park |

Every request includes `idempotencyKey`, `expectedRevision`, `clientAtIso`, `worldTimeOfDay`, `cityId`, `districtId`.

**Reject codes:** `revision_conflict` | `unknown_item` | `unknown_activity` | `wrong_city` | `wrong_venue` | `cooldown` | `vitals_blocked` | `invalid_request` | `unauthorized`

---

## 4. Catalogues

| Kind | Module | Cities |
| --- | --- | --- |
| Food | `catalogues.ts` → `PHASE2_FOOD_CATALOGUE` | global + Lagos / London / Atlanta |
| Gym | `PHASE2_GYM_CATALOGUE` | global + city-specific (boxing, yoga, basketball) |

Helpers: `listFoodForCity`, `listGymForCity`, `getFoodItem`, `getGymActivity`.

Studio may skin icons/meshes; **IDs are frozen** unless TRC revises this contract.

---

## 5. Host port (extend adapter)

```ts
interface JapaPhase2HostPort {
  loadVitalState(): Promise<VitalState>
  applyDailyLifeAction(req: DailyLifeActionRequest): Promise<DailyLifeActionResult>
  listFoodCatalogue(cityId): FoodItemDef[]
  listGymCatalogue(cityId): GymActivityDef[]
}
```

Defined in `src/lib/japa/phase2/hostAdapter.ts` with Phase 2 interaction ID helpers  
(`kitchen_stove:use`, `shop_counter:order`, `bed_01:sleep`, `bathroom_shower:use`, `gym_station:use`, …).

---

## 6. Interaction → action mapping (Studio)

| Existing / new interaction | Action |
| --- | --- |
| `…:kitchen_stove:use` | `cook` + `food.global.stove_simple_meal` (or city meal) |
| `…:shop_counter:order` | `eat`/`drink` + city menu pick |
| `…:fridge:take` | `eat` + `food.global.home_leftovers` |
| `…:bed_01:sleep` | `sleep` |
| `…:sofa_01:sit` (long press / Rest) | `rest` |
| `…:bathroom_shower:use` | `hygiene` (**add interactable in Phase 2**) |
| `…:gym_station:use` | `gym_session` |
| `…:park_circuit:use` | `exercise` (Atlanta basketball, etc.) |
| `…:home_mat:use` | `exercise` + `stretch` |

---

## 7. Planned TRC HTTP surface (implement with Phase 2 server)

| Method | Path | Body / result |
| --- | --- | --- |
| `GET` | `/api/japa/vitals` | → `VitalState` |
| `POST` | `/api/japa/vitals/action` | `DailyLifeActionRequest` → `DailyLifeActionResult` |

Until routes ship, Studio may use a **local predictive** port that calls `applyDailyLifeActionLocal`, then switch to TRC without changing UI types.

---

## 8. HUD requirements

Expose on HUD (see `Phase2HudVitalsSlice`):

- All seven vitals  
- `vitalRevision`  
- `locomotionWalkMul` / `sprintAllowed` from `deriveLocomotionModifiers`  
- Soft toast when modifiers change  

---

## 9. Non-goals for Phase 2

- Money, shops with prices, inventory economy  
- Disease trees, permanent disability, death (Phase 8)  
- Employment calories / career XP (Phase 3)  
- Multiplayer shared meals  

---

## 10. Verification

```bash
npx vitest run src/lib/japa/phase2/phase2.test.ts
```

Studio acceptance: import types from this contract (or copy `src/lib/japa/phase2/*`), bind interactions, show vitals HUD, call host port — **no alternate formulas**.
